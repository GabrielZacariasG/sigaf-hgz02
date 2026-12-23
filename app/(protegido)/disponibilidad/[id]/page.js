"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "../../../../lib/supabaseClient";
import { LABEL_GENERAL, LABEL_FIRMAS, LABEL_PEDIDO } from "../../../../lib/estatus";
import { leerTodo } from "../../../../lib/paginar";
import { formatCR } from "../../../../lib/formatoCR";
import { EJERCICIO_ACTUAL } from "../../../../lib/ejercicio";
import { baseUnidad } from "../../../../lib/contratos";

const money = (n) =>
  (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const MESES = ["", "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const mesAnio = (m, a) => (m && a ? `${MESES[m]} ${a}` : "—");
// Integrales y Cuadro Básico se controlan por presupuesto de cuenta (compra vía PREI,
// con CR); Área Médica y Subrogados por saldo de contrato.
const CAP_INTEGRALES = new Set(["Servicios Integrales", "Integrales", "Cuadro Básico", "Compra Emergente"]);

export default function DetalleCuentaPage() {
  const { id } = useParams();
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [partida, setPartida] = useState(null);
  const [capitulo, setCapitulo] = useState("");
  const [disp, setDisp] = useState(null);
  const [facturas, setFacturas] = useState([]);
  const [contratosCat, setContratosCat] = useState([]); // catálogo de contratos de la partida
  const [devengo, setDevengo] = useState(0);

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError("Sesión no iniciada."); setCargando(false); return; }

      const rP = await supabase.from("partidas").select("id, cuenta_finat, nombre, capitulos ( nombre )").eq("id", id).maybeSingle();
      if (rP.error || !rP.data) { setError("No se encontró la cuenta."); setCargando(false); return; }
      setPartida(rP.data);
      setCapitulo(rP.data.capitulos?.nombre || "");
      const cuenta = rP.data.cuenta_finat;

      const [rF, rD, rDev, rC] = await Promise.all([
        // Gasto real: sin anuladas (re-facturadas) ni devueltas; por páginas (51251019 ya pasa de 1,000 facturas).
        leerTodo((d, h) => supabase.from("facturas").select(
          "id, folio_ingreso, folio_proveedor, importe_factura, es_pasivo, mes_presupuestal, anio_presupuestal, tipo_entrega, num_pacientes, cr_contrarecibo, periodo_inicio, periodo_fin, estatus_general, estatus_firmas, estatus_pedido_recepcion, contratos ( numero_interno, vigencia_inicio, vigencia_fin )"
        ).eq("partida_id", id).eq("anulada", false).neq("estatus_general", "devuelta_proveedor").order("id").range(d, h)),
        cuenta ? supabase.from("disponibilidad_presupuestal").select("*").eq("cuenta_prei", cuenta).eq("periodo", String(EJERCICIO_ACTUAL)).maybeSingle() : Promise.resolve({ data: null }),
        supabase.from("ajustes_devengo").select("importe, contratos!inner(partida_id)").eq("contratos.partida_id", id),
        supabase.from("contratos").select("numero_interno, vigencia_inicio, vigencia_fin, monto_maximo, importe_asignado_unidad, proveedores ( razon_social )").eq("partida_id", id),
      ]);

      if (rF.error) { setError("No se pudieron leer las facturas: " + rF.error.message); setCargando(false); return; }
      setFacturas(rF.data || []);
      setDisp(rD.data || null);
      setDevengo((rDev.data || []).reduce((a, x) => a + Number(x.importe || 0), 0));
      setContratosCat(rC.data || []);
      setCargando(false);
    })();
  }, [id]);

  if (cargando) return <p style={{ padding: 8 }}>Cargando…</p>;

  const esIntegrales = CAP_INTEGRALES.has(capitulo);

  const gastoFacturas = facturas.reduce((a, f) => a + Number(f.importe_factura || 0), 0);
  const gastoTotal = gastoFacturas + devengo;
  const pasivo = facturas.filter((f) => f.es_pasivo).reduce((a, f) => a + Number(f.importe_factura || 0), 0);
  const gastoEjercicio = gastoTotal - pasivo;
  const esReflejada = (f) => f.estatus_general === "gasto_reflejado";
  const reflejado = facturas.filter(esReflejada).reduce((a, f) => a + Number(f.importe_factura || 0), 0);
  const finat = disp ? Number(disp.gasto || 0) : null;
  const enTramite = gastoTotal - reflejado;

  // Desglose por contrato: base = importe asignado a la unidad si está capturado; si no, el monto máximo
  // del contrato (misma regla que Contratos/Reportes, vía baseUnidad). + gasto de facturas.
  const porContrato = {};
  for (const c of contratosCat) {
    const techo = baseUnidad(c);
    porContrato[c.numero_interno] = {
      num: c.numero_interno, vig_ini: c.vigencia_inicio, vig_fin: c.vigencia_fin,
      proveedor: c.proveedores?.razon_social || "", maximo: techo > 0 ? techo : null,
      n: 0, gasto: 0, reflejado: 0,
    };
  }
  for (const f of facturas) {
    const num = f.contratos?.numero_interno || "—";
    const c = (porContrato[num] ||= { num, vig_ini: f.contratos?.vigencia_inicio, vig_fin: f.contratos?.vigencia_fin, proveedor: "", maximo: null, n: 0, gasto: 0, reflejado: 0 });
    c.n++; c.gasto += Number(f.importe_factura || 0);
    if (esReflejada(f)) c.reflejado += Number(f.importe_factura || 0);
  }
  const sinReflejar = facturas.filter((f) => !esReflejada(f));
  const sumaSinReflejar = sinReflejar.reduce((a, f) => a + Number(f.importe_factura || 0), 0);

  // Qué está en FINAT lo dice el gasto del reporte dispo, no el estatus: "gasto_reflejado" en SIGAF quiere
  // decir PAGADA (lo pone el 1043 en Comprobantes o el Cierre), y FINAT registra el gasto desde el comprobante,
  // antes del pago. Revisión 18/11/2026: con el estatus, 27 de 33 cuentas marcaban "en trámite" facturas que
  // FINAT ya tenía. Si el gasto de SIGAF y el de FINAT cuadran, todo está reflejado.
  const diferencia = finat != null ? gastoTotal - finat : enTramite;
  const cuadra = finat != null && Math.abs(diferencia) < 0.5;
  if (cuadra) for (const c of Object.values(porContrato)) c.reflejado = c.gasto;
  const contratos = Object.values(porContrato).sort((a, b) => b.gasto - a.gasto);
  const marcarRojo = (f) => !cuadra && !esReflejada(f);

  // Techo por contrato (comprometido) = suma de montos máximos; saldo = techo − gasto.
  const comprometido = contratos.reduce((a, c) => a + (c.maximo || 0), 0);
  const saldoContratos = comprometido - gastoTotal;

  const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "16px 18px" };
  const th = { textAlign: "left", fontSize: 12, color: "var(--texto-suave)", padding: "8px 10px", borderBottom: "1px solid var(--borde)", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", borderBottom: "1px solid var(--borde)", fontSize: 13, verticalAlign: "top" };
  const badge = (txt, bg, col) => <span style={{ fontSize: 11, padding: "2px 7px", borderRadius: 999, background: bg, color: col, whiteSpace: "nowrap" }}>{txt}</span>;

  return (
    <div>
      <div style={{ fontSize: 13, marginBottom: 6 }}>
        <Link href="/disponibilidad" style={{ color: "var(--verde)" }}>← Todas las cuentas</Link>
      </div>
      <h1 style={{ fontSize: 22, margin: 0 }}>Disponibilidad presupuestal</h1>
      <div style={{ fontSize: 13, color: "var(--texto-suave)" }}>
        {capitulo && <strong>{capitulo}</strong>} · Cuenta {partida?.cuenta_finat || "—"} · {partida?.nombre} · ejercicio {EJERCICIO_ACTUAL}
      </div>

      {error && <p style={{ color: "var(--rojo)", fontSize: 13, marginTop: 12 }}>{error}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12, marginTop: 16 }}>
        {esIntegrales ? (
          <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Presupuesto {EJERCICIO_ACTUAL}</div><div style={{ fontSize: 21, fontWeight: 700 }}>{disp ? money(disp.presupuesto) : "—"}</div>{disp && <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 4 }}>Disponible: {money(disp.disponible)}</div>}</div>
        ) : (
          <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Comprometido (contratos)</div><div style={{ fontSize: 21, fontWeight: 700 }}>{comprometido > 0 ? money(comprometido) : "—"}</div><div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 4 }}>Σ asignado a la unidad (o máximo) de {contratos.length} contrato(s)</div></div>
        )}
        <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Gasto total (con devengo)</div><div style={{ fontSize: 21, fontWeight: 700 }}>{money(gastoTotal)}</div><div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 4 }}>{facturas.length} facturas + devengo</div></div>
        {!esIntegrales && (
          <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Saldo de contratos</div><div style={{ fontSize: 21, fontWeight: 700, color: saldoContratos < 0 ? "var(--rojo)" : "var(--verde)" }}>{comprometido > 0 ? money(saldoContratos) : "—"}</div><div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 4 }}>asignado (o máximo) − gasto</div></div>
        )}
        <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Pasivo (periodo anterior)</div><div style={{ fontSize: 21, fontWeight: 700, color: "#B45309" }}>{money(pasivo)}</div><div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 4 }}>{facturas.filter(f => f.es_pasivo).length} facturas</div></div>
        <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Gasto ejercicio {EJERCICIO_ACTUAL}</div><div style={{ fontSize: 21, fontWeight: 700 }}>{money(gastoEjercicio)}</div></div>
        <div style={card}><div style={{ fontSize: 12, color: "var(--texto-suave)" }}>Devengado</div><div style={{ fontSize: 21, fontWeight: 700 }}>{money(devengo)}</div><div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 4 }}>no es factura</div></div>
      </div>

      <h2 style={{ fontSize: 16, marginTop: 26, marginBottom: 8 }}>Desglose por contrato</h2>
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={th}>Contrato</th><th style={th}>Vigencia</th>
              <th style={{ ...th, textAlign: "right" }}>Facturas</th>
              <th style={{ ...th, textAlign: "right" }}>Asignado / máximo</th>
              <th style={{ ...th, textAlign: "right" }}>Gasto</th>
              <th style={{ ...th, textAlign: "right" }}>Saldo</th>
              <th style={{ ...th, textAlign: "right" }}>Reflejado (FINAT)</th>
            </tr></thead>
            <tbody>
              {contratos.map((c) => {
                const saldo = c.maximo != null ? c.maximo - c.gasto : null;
                return (
                  <tr key={c.num}>
                    <td style={td}>{c.num}{c.proveedor ? <div style={{ fontSize: 11, color: "var(--texto-suave)" }}>{c.proveedor}</div> : null}</td>
                    <td style={td}>{c.vig_ini ? `${c.vig_ini} → ${c.vig_fin}` : "—"}</td>
                    <td style={{ ...td, textAlign: "right" }}>{c.n}</td>
                    <td style={{ ...td, textAlign: "right" }}>{c.maximo != null ? money(c.maximo) : "—"}</td>
                    <td style={{ ...td, textAlign: "right" }}>{money(c.gasto)}</td>
                    <td style={{ ...td, textAlign: "right", color: saldo != null ? (saldo < 0 ? "var(--rojo)" : "var(--verde)") : "inherit" }}>{saldo != null ? money(saldo) : "—"}</td>
                    <td style={{ ...td, textAlign: "right" }}>{money(c.reflejado)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <h2 style={{ fontSize: 16, marginTop: 26, marginBottom: 8 }}>Conciliación contra FINAT (dispo)</h2>
      <div style={{ ...card, maxWidth: 580 }}>
        <Row k="Gasto según SIGAF (con devengo)" v={money(gastoTotal)} />
        <Row k="Gasto según FINAT (dispo)" v={finat != null ? money(finat) : "—"} />
        <Row k={finat != null ? "Diferencia (SIGAF − FINAT)" : "En trámite (según estatus de las facturas)"}
             v={cuadra ? "$0.00 · cuadra" : money(diferencia)} bold
             col={cuadra ? "var(--verde)" : diferencia > 0 ? "var(--rojo)" : "#B45309"} />
        {cuadra ? (
          <div style={{ marginTop: 10, fontSize: 12 }}>
            Todo el gasto de SIGAF ya está en FINAT.
            {sinReflejar.length > 0 && (
              <div style={{ marginTop: 4, color: "var(--texto-suave)" }}>
                De ese gasto, {sinReflejar.length} factura(s) todavía no están pagadas (su estatus cambia solo al subir el reporte de comprobantes 1043):
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {sinReflejar.map((f) => (<li key={f.id}>{f.folio_proveedor}: {money(f.importe_factura)} ({LABEL_GENERAL[f.estatus_general] || f.estatus_general})</li>))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <>
            <div style={{ marginTop: 10, fontSize: 12, color: "var(--texto-suave)" }}>
              {finat == null
                ? "No hay reporte dispo de esta cuenta; se usa el estatus de cada factura:"
                : diferencia > 0
                  ? `SIGAF tiene ${money(diferencia)} más de gasto que FINAT. Facturas todavía no pagadas (suman ${money(sumaSinReflejar)}); entre ellas están las que faltan en FINAT:`
                  : `FINAT tiene ${money(-diferencia)} más de gasto que SIGAF: puede haber comprobantes en FINAT que no están capturados en SIGAF.${sinReflejar.length ? " Facturas todavía no pagadas:" : ""}`}
            </div>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: 12 }}>
              {sinReflejar.map((f) => (<li key={f.id}>Factura {f.folio_proveedor}: {money(f.importe_factura)} ({LABEL_GENERAL[f.estatus_general] || f.estatus_general})</li>))}
              {devengo > 0 && <li>Devengo (no es factura): {money(devengo)}</li>}
            </ul>
            {finat != null && diferencia > 0 && sumaSinReflejar + devengo - diferencia >= 0.5 && (
              <div style={{ marginTop: 6, fontSize: 12, color: "#B45309" }}>
                La lista suma más que la diferencia: parte de estas facturas ya está en el gasto de FINAT aunque todavía no esté pagada.
              </div>
            )}
          </>
        )}
      </div>

      <h2 style={{ fontSize: 16, marginTop: 26, marginBottom: 8 }}>Detalle de facturas ({facturas.length})</h2>
      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={th}>Folio prov.</th><th style={{ ...th, textAlign: "right" }}>Importe</th>
              {esIntegrales && <th style={th}>Entrega</th>}
              <th style={{ ...th, textAlign: "right" }}>Pac.</th><th style={th}>Periodo servicio</th><th style={th}>Mes presup.</th>
              <th style={th}>Pasivo</th><th style={th}>General</th><th style={th}>Firmas</th>
              {esIntegrales && <th style={th}>Pedido-recep.</th>}
              {esIntegrales && <th style={th}>CR</th>}
            </tr></thead>
            <tbody>
              {facturas.slice().sort((a, b) => (a.periodo_fin || "").localeCompare(b.periodo_fin || "")).map((f) => (
                <tr key={f.id} style={marcarRojo(f) ? { background: "#fef2f2" } : {}}>
                  <td style={td}>{f.folio_proveedor}</td>
                  <td style={{ ...td, textAlign: "right" }}>{money(f.importe_factura)}</td>
                  {esIntegrales && <td style={td}>{f.tipo_entrega === "FARMACIA" ? badge("Farmacia", "#eef2ff", "#3730a3") : (f.tipo_entrega || "—")}</td>}
                  <td style={{ ...td, textAlign: "right" }}>{f.num_pacientes ?? "—"}</td>
                  <td style={td}>{f.periodo_inicio}{f.periodo_fin && f.periodo_fin !== f.periodo_inicio ? ` → ${f.periodo_fin}` : ""}</td>
                  <td style={td}>{mesAnio(f.mes_presupuestal, f.anio_presupuestal)}</td>
                  <td style={td}>{f.es_pasivo ? badge("Pasivo", "#fffbeb", "#B45309") : "—"}</td>
                  <td style={td}>{LABEL_GENERAL[f.estatus_general] || f.estatus_general}</td>
                  <td style={td}>{LABEL_FIRMAS[f.estatus_firmas] || f.estatus_firmas}</td>
                  {esIntegrales && <td style={td}>{LABEL_PEDIDO[f.estatus_pedido_recepcion] || f.estatus_pedido_recepcion}</td>}
                  {esIntegrales && <td style={td}>{formatCR(f.cr_contrarecibo) || <span style={{ color: "var(--rojo)" }}>sin CR</span>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 12 }}>
        {cuadra ? "El gasto de SIGAF cuadra con FINAT: no hay facturas pendientes de reflejar. " : "Renglones en rojo: facturas todavía no pagadas; entre ellas están las que FINAT todavía no tiene. "}
        {esIntegrales
          ? "El techo es el presupuesto de la cuenta (reporte dispo)."
          : "El techo es el saldo del contrato (monto máximo − gasto); estos capítulos no llevan pedido/recepción ni contra-recibo."}
      </p>
    </div>
  );
}

function Row({ k, v, bold, col }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid var(--borde)" }}>
      <span style={{ fontSize: 13 }}>{k}</span>
      <span style={{ fontSize: 14, fontWeight: bold ? 700 : 500, color: col || "inherit" }}>{v}</span>
    </div>
  );
}
