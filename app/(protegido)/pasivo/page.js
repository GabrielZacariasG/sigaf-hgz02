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
import { EJERCICIO_ACTUAL, EJERCICIO_PASIVO } from "../../../lib/ejercicio";

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const money0 = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
// Años candidatos a pasivo del siguiente ejercicio: el año en curso y el anterior.
const ANIOS_CAND = [EJERCICIO_ACTUAL - 1, EJERCICIO_ACTUAL];
const ANIOS_TXT = ANIOS_CAND.join(" / ");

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

function Tabla({ rows, mostrarAnio }) {
  if (!rows.length) return <p style={{ fontSize: 13, color: "var(--texto-suave)", padding: "6px 2px" }}>Sin facturas en este grupo. ✅</p>;
  const total = rows.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={th}>Folio ingreso</th>
            <th style={th}>Proveedor</th>
            <th style={th}>Capítulo</th>
            <th style={th}>Cuenta</th>
            {mostrarAnio && <th style={{ ...th, textAlign: "center" }}>Año</th>}
            <th style={{ ...th, textAlign: "right" }}>Importe</th>
            <th style={th}>CR</th>
            <th style={th}>Etapa</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((f) => (
            <tr key={f.id}>
              <td style={td}><Link href={`/facturas/${f.id}`} style={{ color: "var(--verde)", fontWeight: 600, textDecoration: "none" }}>{f.folio_ingreso}</Link>{f.folio_proveedor ? <div style={{ fontSize: 11, color: "var(--texto-suave)" }}>{f.folio_proveedor}</div> : null}</td>
              <td style={{ ...td, maxWidth: 220 }}>{f.proveedores?.razon_social || "—"}</td>
              <td style={{ ...td, maxWidth: 150, fontSize: 12.5 }}>{f.capitulos?.nombre || "—"}</td>
              <td style={{ ...td, fontVariantNumeric: "tabular-nums", fontSize: 12.5 }}>{f.partidas?.cuenta_finat || "—"}</td>
              {mostrarAnio && <td style={{ ...td, textAlign: "center" }}>{f.anio_asignado || "—"}</td>}
              <td style={tdN}>{money(f.importe_factura)}</td>
              <td style={{ ...td, fontVariantNumeric: "tabular-nums" }}>{sinCR(f) ? <span style={{ color: "var(--texto-suave)" }}>sin CR</span> : formatCR(f.cr_contrarecibo)}</td>
              <td style={td}><Pill etapa={etapaDe(f)} /></td>
            </tr>
          ))}
          <tr style={{ fontWeight: 800 }}>
            <td style={{ ...td, borderBottom: "none" }} colSpan={mostrarAnio ? 5 : 4}>Total ({rows.length})</td>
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
  const [vista, setVista] = useState("forzadas"); // 'forzadas' | 'sincr'

  useEffect(() => {
    (async () => {
      const r = await leerTodo((d, h) => supabase.from("facturas")
        .select("id, folio_ingreso, folio_proveedor, importe_factura, es_pasivo, anio_asignado, estatus_general, estatus_firmas, cr_contrarecibo, fecha_pago, proveedores ( razon_social ), partidas ( cuenta_finat ), capitulos ( nombre )")
        .eq("anulada", false).order("anio_asignado", { ascending: true }).order("id").range(d, h));
      setFacturas(r.error ? [] : (r.data || []));
    })();
  }, []);

  const d = useMemo(() => {
    if (!facturas) return null;
    // Forzadas a pasivo: es_pasivo y que SIGUEN siendo obligación nuestra. Se excluyen
    // las que ya tienen CR (contra-recibo = van a pago, ya salieron de nuestra cancha),
    // las pagadas y las devueltas al proveedor.
    const forzadas = facturas.filter((f) => f.es_pasivo && sinCR(f) && !["pagada", "devuelta"].includes(etapaDe(f)))
      .sort((a, b) => (Number(b.importe_factura) || 0) - (Number(a.importe_factura) || 0));
    // Candidatas: vivas (no pagadas ni devueltas), de 2025/2026, sin CR, no marcadas ya como pasivo.
    const vivas = (f) => !["pagada", "devuelta"].includes(etapaDe(f));
    const cand = facturas.filter((f) => !f.es_pasivo && vivas(f) && sinCR(f) && ANIOS_CAND.includes(Number(f.anio_asignado)))
      .sort((a, b) => (Number(b.importe_factura) || 0) - (Number(a.importe_factura) || 0));
    const sum = (arr) => arr.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
    const porAnio = {};
    for (const f of cand) { const y = Number(f.anio_asignado); (porAnio[y] = porAnio[y] || { n: 0, m: 0 }); porAnio[y].n++; porAnio[y].m += Number(f.importe_factura) || 0; }
    // Desglose por cuenta (cuenta_finat) de las candidatas: cuántas y cuánto hay que contemplar por cada cuenta.
    const porCuentaMap = {};
    for (const f of cand) {
      const c = f.partidas?.cuenta_finat || "Sin cuenta";
      const cap = f.capitulos?.nombre || "";
      (porCuentaMap[c] = porCuentaMap[c] || { cuenta: c, capitulo: cap, n: 0, m: 0 });
      porCuentaMap[c].n++; porCuentaMap[c].m += Number(f.importe_factura) || 0;
    }
    const porCuenta = Object.values(porCuentaMap).sort((a, b) => b.m - a.m);
    return { forzadas, cand, forzadasM: sum(forzadas), candM: sum(cand), porAnio, porCuenta };
  }, [facturas]);

  const tab = (id, label, n, m, color) => {
    const on = vista === id;
    return (
      <button onClick={() => setVista(id)} style={{ cursor: "pointer", textAlign: "left", flex: "1 1 240px", background: on ? "var(--blanco)" : "#f7f8f6", border: `1px solid ${on ? color : "var(--borde)"}`, borderBottom: on ? `3px solid ${color}` : "1px solid var(--borde)", borderRadius: 10, padding: "11px 14px" }}>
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
        Las facturas que el corte del cierre empujó al ejercicio {EJERCICIO_PASIVO}, y las de {ANIOS_TXT} que siguen sin contra-recibo y habría que contemplar para el próximo año.
      </p>

      {!d ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando facturas…</p> : (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
            {tab("forzadas", `Forzadas a pasivo ${EJERCICIO_PASIVO} (corte 9-dic)`, d.forzadas.length, d.forzadasM, "#ba7517")}
            {tab("sincr", `Sin contra-recibo ${ANIOS_TXT} — a contemplar`, d.cand.length, d.candM, "#2563eb")}
          </div>

          {vista === "forzadas" && (
            <div style={card}>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 2 }}>Forzadas a pasivo {EJERCICIO_PASIVO}</div>
              <p style={{ fontSize: 12.5, color: "var(--texto-suave)", margin: "0 0 10px" }}>
                Capturadas a partir del corte del 9-dic-{EJERCICIO_ACTUAL}: no cuentan al presupuesto del año en curso y conservan el periodo real del servicio.
              </p>
              <Tabla rows={d.forzadas} mostrarAnio={false} />
            </div>
          )}

          {vista === "sincr" && (
            <div style={card}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 2 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>Sin contra-recibo ({ANIOS_TXT})</div>
                <div style={{ fontSize: 12.5, color: "var(--texto-suave)" }}>
                  {ANIOS_CAND.filter((y) => d.porAnio[y]).map((y) => `${y}: ${d.porAnio[y].n} · ${money0(d.porAnio[y].m)}`).join("   ·   ")}
                </div>
              </div>
              <p style={{ fontSize: 12.5, color: "var(--texto-suave)", margin: "0 0 10px" }}>
                Facturas vivas (en trámite, sin pagar y sin CR). Si no se pagan antes del cierre, se vuelven pasivo del siguiente ejercicio. No incluye devueltas, pagadas ni las ya forzadas a {EJERCICIO_PASIVO}.
              </p>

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
              <Tabla rows={d.cand} mostrarAnio={true} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
