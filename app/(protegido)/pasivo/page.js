"use client";

// Pasivo 2027 — detalle de la tarjeta del tablero (17/12/2026).
// Dos vistas:
//   · "Forzadas a pasivo 2027"  → facturas es_pasivo que aún no se pagan (el corte del 9-dic las empujó a 2027).
//     Es exactamente lo que cuenta la tarjeta del tablero (f.es_pasivo && etapa !== "pagada").
//   · "Sin contra-recibo 2025/2026" → facturas vivas de 2025 y 2026 sin CR: lo que habrá que
//     contemplar como pasivo del siguiente ejercicio si no se pagan antes del cierre.
// Cada folio baja al detalle de la factura.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import { leerTodo } from "../../../lib/paginar";
import { formatCR } from "../../../lib/formatoCR";
import { EJERCICIO_ACTUAL, EJERCICIO_PASIVO, EJERCICIO_PAGA_PASIVO } from "../../../lib/ejercicio";

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const money0 = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

// Etapa del proceso (misma lógica que /admin, Seguimiento y el Tablero).
function etapaDe(f) {
  if (f.estatus_general === "gasto_reflejado") return "pagada";
  if (f.estatus_general === "devuelta_proveedor") return "devuelta";
  if (["enviada_ooad", "en_tramite_ooad"].includes(f.estatus_general)) return "ooad";
  if (["envio_firmas_admin_contrato", "autorizada_admin_contrato"].includes(f.estatus_firmas)) return "adm_contrato";
  if (["envio_firmas_servicio", "autorizada_servicio"].includes(f.estatus_firmas)) return "servicio";
  return "finanzas";
}
const ETAPA_LABEL = { finanzas: "En Finanzas", servicio: "En Servicio", adm_contrato: "En Adm. de Contrato", ooad: "En OOAD", pagada: "Pagada", devuelta: "Devuelta" };
const ETAPA_COLOR = { finanzas: "#b45309", servicio: "#0e7490", adm_contrato: "#7c3aed", ooad: "#2563eb", pagada: "#15803d", devuelta: "#b91c1c" };
const sinCR = (f) => !String(f.cr_contrarecibo ?? "").trim();

const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 12, padding: "14px 16px" };
const th = { textAlign: "left", fontSize: 11.5, color: "var(--texto-suave)", padding: "8px 10px", borderBottom: "2px solid var(--borde)", whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: ".3px" };
const td = { padding: "7px 10px", borderBottom: "1px solid var(--borde)", fontSize: 13, verticalAlign: "top" };
const tdN = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

function Pill({ etapa }) {
  const c = ETAPA_COLOR[etapa] || "#64748b";
  return <span style={{ fontSize: 11, fontWeight: 700, color: c, background: c + "1a", padding: "2px 8px", borderRadius: 999, whiteSpace: "nowrap" }}>{ETAPA_LABEL[etapa] || etapa}</span>;
}

function Tabla({ rows, mostrarAnio, seleccion }) {
  if (!rows.length) return <p style={{ fontSize: 13, color: "var(--texto-suave)", padding: "6px 2px" }}>Sin facturas en este grupo.</p>;
  const total = rows.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
  const sel = seleccion?.sel;
  const todasSel = sel && rows.length > 0 && rows.every((f) => sel.has(f.id));
  const colSpanTot = (seleccion ? 1 : 0) + (mostrarAnio ? 5 : 4);
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {seleccion && <th style={{ ...th, width: 28 }}><input type="checkbox" checked={!!todasSel} onChange={() => seleccion.setTodas(!todasSel, rows)} title="Seleccionar todas" /></th>}
            <th style={th}>Folio ingreso</th>
            <th style={th}>Proveedor</th>
            <th style={th}>Capítulo</th>
            <th style={th}>Cuenta</th>
            {mostrarAnio && <th style={{ ...th, textAlign: "center" }}>Año servicio</th>}
            <th style={{ ...th, textAlign: "right" }}>Importe</th>
            <th style={th}>CR</th>
            <th style={th}>Etapa</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.id} style={sel?.has(f.id) ? { background: "#fff7ed" } : undefined}>
              {seleccion && <td style={{ ...td, textAlign: "center" }}><input type="checkbox" checked={sel.has(f.id)} onChange={() => seleccion.toggle(f.id)} /></td>}
              <td style={td}><Link href={`/facturas/${f.id}`} style={{ color: "var(--verde)", fontWeight: 600, textDecoration: "none" }}>{f.folio_ingreso}</Link>{f.folio_proveedor ? <div style={{ fontSize: 11, color: "var(--texto-suave)" }}>{f.folio_proveedor}</div> : null}</td>
              <td style={{ ...td, maxWidth: 220 }}>{f.proveedores?.razon_social || "—"}</td>
              <td style={{ ...td, maxWidth: 150, fontSize: 12.5 }}>{f.capitulos?.nombre || "—"}</td>
              <td style={{ ...td, fontVariantNumeric: "tabular-nums", fontSize: 12.5 }}>{f.partidas?.cuenta_finat || "—"}</td>
              {mostrarAnio && <td style={{ ...td, textAlign: "center" }}>{f.anio_presupuestal || f.anio_asignado || "—"}</td>}
              <td style={tdN}>{money(f.importe_factura)}</td>
              <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{sinCR(f) ? <span style={{ color: "var(--texto-suave)" }}>sin CR</span> : formatCR(f.cr_contrarecibo)}</td>
              <td style={td}><Pill etapa={etapaDe(f)} /></td>
            </tr>
          ))}
          <tr style={{ fontWeight: 800 }}>
            <td style={{ ...td, borderBottom: "none" }} colSpan={colSpanTot}>Total ({rows.length})</td>
            <td style={{ ...tdN, borderBottom: "none" }}>{money(total)}</td>
            <td style={{ ...td, borderBottom: "none" }} colSpan={2}></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export default function PasivoPage() {
  const router = useRouter();
  const [facturas, setFacturas] = useState(null);
  const [vista, setVista] = useState("marcadas"); // 'marcadas' | 'pormarcar'
  const [sel, setSel] = useState(() => new Set()); // ids seleccionados para marcar
  const [aplicando, setAplicando] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    (async () => {
      const r = await leerTodo((d, h) => supabase.from("facturas")
        .select("id, folio_ingreso, folio_proveedor, importe_factura, es_pasivo, anio_asignado, anio_presupuestal, estatus_general, estatus_firmas, cr_contrarecibo, fecha_pago, proveedores ( razon_social ), partidas ( cuenta_finat ), capitulos ( nombre )")
        .eq("anulada", false).order("anio_presupuestal", { ascending: true }).order("id").range(d, h));
      setFacturas(r.error ? [] : (r.data || []));
    })();
  }, []);

  // Año del SERVICIO (adeudo) de la factura; cae a anio_asignado si faltara.
  const anioServ = (f) => Number(f.anio_presupuestal || f.anio_asignado) || 0;

  const d = useMemo(() => {
    if (!facturas) return null;
    const vivas = (f) => !["pagada", "devuelta"].includes(etapaDe(f));
    // Ya en pasivo: es_pasivo y SIN contra-recibo (si tiene CR ya va a pago → cancha de OOAD),
    // no pagadas ni devueltas. Son las que el corte forzó o que se marcaron a mano.
    const marcadas = facturas.filter((f) => f.es_pasivo && sinCR(f) && vivas(f))
      .sort((a, b) => (Number(b.importe_factura) || 0) - (Number(a.importe_factura) || 0));
    // Por marcar: NO pasivo todavía, vivas, SIN contra-recibo, de un servicio de EJERCICIO_PASIVO o antes.
    // Regla (confirmada): solo las SIN CR son pasivo; con CR ya no es nuestra cancha.
    const cand = facturas.filter((f) => !f.es_pasivo && vivas(f) && sinCR(f) && anioServ(f) > 0 && anioServ(f) <= EJERCICIO_PASIVO)
      .sort((a, b) => (Number(b.importe_factura) || 0) - (Number(a.importe_factura) || 0));
    const sum = (arr) => arr.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
    const porAnio = {};
    for (const f of cand) { const y = anioServ(f); (porAnio[y] = porAnio[y] || { n: 0, m: 0 }); porAnio[y].n++; porAnio[y].m += Number(f.importe_factura) || 0; }
    const aniosCand = Object.keys(porAnio).map(Number).sort();
    // Desglose por cuenta (cuenta_finat) de las candidatas.
    const porCuentaMap = {};
    for (const f of cand) {
      const c = f.partidas?.cuenta_finat || "Sin cuenta";
      const cap = f.capitulos?.nombre || "";
      (porCuentaMap[c] = porCuentaMap[c] || { cuenta: c, capitulo: cap, n: 0, m: 0 });
      porCuentaMap[c].n++; porCuentaMap[c].m += Number(f.importe_factura) || 0;
    }
    const porCuenta = Object.values(porCuentaMap).sort((a, b) => b.m - a.m);
    return { marcadas, cand, marcadasM: sum(marcadas), candM: sum(cand), porAnio, aniosCand, porCuenta };
  }, [facturas]);

  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const setTodas = (on, rows) => setSel(on ? new Set(rows.map((f) => f.id)) : new Set());

  // Marca las facturas dadas como PASIVO del año del adeudo (es_pasivo), a liquidar con el
  // presupuesto del año siguiente (anio_asignado = EJERCICIO_PAGA_PASIVO), mes de arranque = enero.
  async function marcarPasivo(ids) {
    if (!ids.length || aplicando || !d) return;
    const rows = d.cand.filter((f) => ids.includes(f.id));
    const total = rows.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
    if (!window.confirm(`¿Marcar ${ids.length} factura(s) por ${money(total)} como PASIVO ${EJERCICIO_PASIVO}?\n\nSe liquidarán con el presupuesto ${EJERCICIO_PAGA_PASIVO} (dejan de ser devengado ${EJERCICIO_ACTUAL} y cuentan como pasivo). Solo se incluyen las que NO tienen contra-recibo.`)) return;
    setAplicando(true); setMsg("");
    const fallas = [];
    for (let i = 0; i < ids.length; i += 25) {
      const lote = ids.slice(i, i + 25);
      const res = await Promise.all(lote.map((id) => supabase.from("facturas")
        .update({ es_pasivo: true, anio_asignado: EJERCICIO_PAGA_PASIVO, mes_asignado: 1 }).eq("id", id).select("id")));
      res.forEach((r, k) => { if (r.error || !r.data?.length) fallas.push({ id: lote[k], e: r.error?.message || "sin permiso" }); });
    }
    const okIds = new Set(ids.filter((id) => !fallas.some((f) => f.id === id)));
    setFacturas((prev) => prev.map((f) => (okIds.has(f.id) ? { ...f, es_pasivo: true, anio_asignado: EJERCICIO_PAGA_PASIVO } : f)));
    setSel(new Set());
    setAplicando(false);
    setMsg(fallas.length
      ? `Se marcaron ${okIds.size}; no se pudieron ${fallas.length} (${fallas[0].e}).`
      : `✓ ${okIds.size} factura(s) marcadas como pasivo ${EJERCICIO_PASIVO}.`);
  }

  const tab = (id, label, n, m, color) => {
    const on = vista === id;
    return (
      <button onClick={() => { setVista(id); setSel(new Set()); }} style={{ cursor: "pointer", textAlign: "left", flex: "1 1 240px", background: on ? "var(--blanco)" : "#f7f8f6", border: `1px solid ${on ? color : "var(--borde)"}`, borderBottom: on ? `3px solid ${color}` : "1px solid var(--borde)", borderRadius: 10, padding: "11px 14px" }}>
        <div style={{ fontSize: 12.5, color: "var(--texto-suave)", fontWeight: 600 }}>{label}</div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 2 }}>
          <span style={{ fontSize: 22, fontWeight: 800, color: on ? color : "var(--texto)" }}>{n}</span>
          <span style={{ fontSize: 13, color: "var(--texto-suave)" }}>factura(s) · {money0(m)}</span>
        </div>
      </button>
    );
  };

  return (
    <div style={{ maxWidth: 1060, margin: "0 auto", padding: "4px 2px 40px" }}>
      <div style={{ fontSize: 13, marginBottom: 6 }}>
        <Link href="/" style={{ color: "var(--verde)", textDecoration: "none" }}>← Inicio</Link>
        <span style={{ color: "var(--texto-suave)" }}> › Presupuesto › Pasivo {EJERCICIO_PASIVO}</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
        <button onClick={() => router.back()} style={{ border: "1px solid var(--borde)", background: "var(--blanco)", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>← Regresar</button>
        <h1 style={{ fontSize: 21, margin: 0 }}>Pasivo {EJERCICIO_PASIVO}</h1>
      </div>
      <p style={{ fontSize: 13, color: "var(--texto-suave)", margin: "6px 0 14px" }}>
        Adeudos de servicios de {EJERCICIO_PASIVO} (sin contra-recibo) que se liquidan con el presupuesto {EJERCICIO_PAGA_PASIVO}. Con contra-recibo ya van a pago (cancha de OOAD) y no son pasivo.
        <br /><strong>La clasificación es automática</strong>: toda factura de servicio {EJERCICIO_PASIVO} sin CR se marca sola como pasivo.
      </p>

      {msg && <p style={{ fontSize: 13, fontWeight: 600, color: msg.startsWith("✓") ? "var(--verde-oscuro)" : "var(--rojo)", margin: "0 0 10px" }}>{msg}</p>}

      {!d ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando facturas…</p> : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
            {tab("marcadas", `Pasivo ${EJERCICIO_PASIVO}`, d.marcadas.length, d.marcadasM, "#ba7517")}
            {tab("pormarcar", `Pendientes de clasificar (auto)`, d.cand.length, d.candM, "#2563eb")}
          </div>

          {vista === "marcadas" && (
            <div style={card}>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 2 }}>Pasivo {EJERCICIO_PASIVO} — ya marcadas</div>
              <p style={{ fontSize: 12.5, color: "var(--texto-suave)", margin: "0 0 10px" }}>
                Adeudos de {EJERCICIO_PASIVO} sin contra-recibo, ya reconocidos como pasivo: se liquidan con el presupuesto {EJERCICIO_PAGA_PASIVO}. El corte del 9-dic-{EJERCICIO_PASIVO} fuerza las nuevas capturas; las ya capturadas se marcan en la otra pestaña.
              </p>
              <Tabla rows={d.marcadas} mostrarAnio={false} />
            </div>
          )}

          {vista === "pormarcar" && (
            <div style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 2 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>Por marcar como pasivo {EJERCICIO_PASIVO}</div>
                <div style={{ fontSize: 12.5, color: "var(--texto-suave)" }}>
                  {d.aniosCand.map((y) => `${y}: ${d.porAnio[y].n} · ${money0(d.porAnio[y].m)}`).join("   ·   ")}
                </div>
              </div>
              <p style={{ fontSize: 12.5, color: "var(--texto-suave)", margin: "0 0 10px" }}>
                Facturas de servicios de {EJERCICIO_PASIVO} o antes, sin contra-recibo, que aún no quedaron clasificadas como pasivo. <strong>Normalmente esto está vacío</strong>: el sistema las clasifica solo. El botón es solo un respaldo manual si quedó alguna pendiente.
              </p>

              {d.cand.length > 0 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
                  <button onClick={() => marcarPasivo(d.cand.map((f) => f.id))} disabled={aplicando}
                    style={{ background: "var(--verde)", color: "#fff", border: "none", borderRadius: 9, padding: "9px 16px", fontSize: 13.5, fontWeight: 700, cursor: aplicando ? "default" : "pointer", opacity: aplicando ? 0.6 : 1 }}>
                    {aplicando ? "Marcando…" : `Marcar TODAS como pasivo ${EJERCICIO_PASIVO} (${d.cand.length} · ${money0(d.candM)})`}
                  </button>
                  {sel.size > 0 && (
                    <button onClick={() => marcarPasivo([...sel])} disabled={aplicando}
                      style={{ background: "var(--blanco)", color: "var(--verde-oscuro)", border: "1px solid var(--verde)", borderRadius: 9, padding: "9px 16px", fontSize: 13.5, fontWeight: 700, cursor: aplicando ? "default" : "pointer" }}>
                      Marcar solo las {sel.size} seleccionadas
                    </button>
                  )}
                  <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>Usa las casillas para elegir, o marca todas de una vez.</span>
                </div>
              )}

              {d.porCuenta.length > 0 && (
                <div style={{ background: "#f7f8f6", border: "1px solid var(--borde)", borderRadius: 10, padding: "10px 12px", marginBottom: 14 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>Desglose por cuenta</div>
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                      <thead>
                        <tr>
                          <th style={th}>Cuenta</th>
                          <th style={th}>Capítulo</th>
                          <th style={{ ...th, textAlign: "right" }}>Facturas</th>
                          <th style={{ ...th, textAlign: "right" }}>Importe</th>
                          <th style={{ ...th, textAlign: "right" }}>% del total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {d.porCuenta.map((c) => (
                          <tr key={c.cuenta}>
                            <td style={{ ...td, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{c.cuenta}</td>
                            <td style={{ ...td, fontSize: 12.5, maxWidth: 260 }}>{c.capitulo || "—"}</td>
                            <td style={tdN}>{c.n}</td>
                            <td style={tdN}>{money(c.m)}</td>
                            <td style={tdN}>{d.candM ? ((c.m / d.candM) * 100).toFixed(1) + "%" : "—"}</td>
                          </tr>
                        ))}
                        <tr style={{ fontWeight: 800 }}>
                          <td style={{ ...td, borderBottom: "none" }}>Total ({d.porCuenta.length} cuentas)</td>
                          <td style={{ ...td, borderBottom: "none" }}></td>
                          <td style={{ ...tdN, borderBottom: "none" }}>{d.cand.length}</td>
                          <td style={{ ...tdN, borderBottom: "none" }}>{money(d.candM)}</td>
                          <td style={{ ...tdN, borderBottom: "none" }}>100%</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div style={{ fontSize: 13, fontWeight: 700, margin: "0 0 6px" }}>Detalle de facturas</div>
              <Tabla rows={d.cand} mostrarAnio={true} seleccion={{ sel, toggle, setTodas }} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
