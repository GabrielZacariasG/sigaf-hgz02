"use client";
// Botón "Presentación del comité" (Reportes): junta los datos al momento y baja el PowerPoint.
// Permite elegir la FOTO (corte) —para ver cómo íbamos en un mes pasado— y la base de la variación.
// Además arma una vista imprimible (PDF) con las mismas cifras.
import { useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "../supabaseClient";
import { cargarDatosPresentacion, BLOQUE_CE } from "./datos";
import { armarPresentacion, IMAGENES } from "./armar";

const money0 = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const fMX = (f) => (f ? f.split("-").reverse().join("/") : "—");
const MESES = ["", "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

async function aDataUrl(url) {
  const r = await fetch(url); if (!r.ok) return null;
  const b = await r.blob();
  return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
}

export default function BotonPresentacion() {
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");
  const [comparar, setComparar] = useState("");
  const [corteSel, setCorteSel] = useState("");  // "" = el más reciente
  const [cortes, setCortes] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [pdf, setPdf] = useState(null);           // datos para la vista imprimible

  const abrirFechas = async () => {
    if (cortes) return;
    const { data } = await supabase.from("dispo_cortes").select("fecha").order("fecha", { ascending: false });
    setCortes((data || []).map((c) => c.fecha));
  };

  // Para comparar solo tienen sentido cortes ANTERIORES a la foto elegida.
  const corteFoto = corteSel || (cortes && cortes[0]) || "";
  const cortesComparar = useMemo(() => (cortes || []).filter((f) => !corteFoto || f < corteFoto), [cortes, corteFoto]);

  const onCorte = (f) => {
    setCorteSel(f);
    if (f && comparar && comparar >= f) setComparar(""); // la comparación no puede ser posterior a la foto
  };

  const juntarDatos = async () => {
    await abrirFechas();
    return cargarDatosPresentacion(supabase, { fechaComparar: comparar || null, fechaCorte: corteSel || null, onAvance: setEstado });
  };

  const generar = async () => {
    setOcupado(true); setError(""); setEstado("Preparando…");
    try {
      const [{ default: PptxGenJS }, datos] = await Promise.all([import("pptxgenjs"), juntarDatos()]);
      setEstado("Cargando la plantilla…");
      const img = {}; await Promise.all(Object.entries(IMAGENES).map(async ([k, f]) => { img[k] = await aDataUrl(`/presentacion/${f}`); }));
      setEstado("Armando las diapositivas…");
      const pptx = armarPresentacion(PptxGenJS, datos, img);
      const f = datos.corte.fecha.split("-");
      const nombre = `COMITE PRESUPUESTACION HGZ2 ${f[2]}-${f[1]}-${f[0]}${datos.esHistorico ? " (historico)" : ""}.pptx`;
      await pptx.writeFile({ fileName: nombre });
      setEstado(`Listo: ${nombre} (foto del ${fMX(datos.corte.fecha)}, variación contra ${fMX(datos.comparativo.fecha)}).`);
    } catch (e) {
      setError(e?.message || String(e)); setEstado("");
    } finally { setOcupado(false); }
  };

  const verPDF = async () => {
    setOcupado(true); setError(""); setEstado("Preparando vista imprimible…");
    try { setPdf(await juntarDatos()); setEstado(""); }
    catch (e) { setError(e?.message || String(e)); setEstado(""); }
    finally { setOcupado(false); }
  };

  return (
    <>
      <div className="no-print" style={{ border: "1px solid var(--borde)", borderLeft: "4px solid var(--verde)", borderRadius: 10, background: "var(--blanco)", padding: "12px 14px", marginTop: 12, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 280px" }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Presentación del Comité de Presupuestación</div>
          <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>PowerPoint (o PDF) con las cifras de SIGAF: presupuesto, pasivos, integrales, área médica, subrogados, compra emergente y viáticos.</div>
        </div>
        <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>
          <span>📸 Foto: ¿de qué día los números?</span>
          <select title="Qué día retrata la presentación. Déjalo en 'Más reciente' para la de hoy." value={corteSel} onFocus={abrirFechas} onMouseDown={abrirFechas} onChange={(e) => onCorte(e.target.value)} style={selStyle}>
            <option value="">Más reciente (hoy)</option>
            {(cortes || []).map((f) => <option key={f} value={f}>Dispo del {fMX(f)}</option>)}
          </select>
          <div style={{ fontSize: 10.5, marginTop: 2, maxWidth: 200, lineHeight: 1.3 }}>Qué día retrata la presentación. Para un mes pasado, elige esa dispo.</div>
        </div>
        <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>
          <span>↔ Comparar presupuesto contra</span>
          <select title="Solo cambia el dato de 'variación' del presupuesto (cuánto subió o bajó)." value={comparar} onFocus={abrirFechas} onMouseDown={abrirFechas} onChange={(e) => setComparar(e.target.value)} style={selStyle}>
            <option value="">Un mes antes (automático)</option>
            {cortesComparar.map((f) => <option key={f} value={f}>Dispo del {fMX(f)}</option>)}
          </select>
          <div style={{ fontSize: 10.5, marginTop: 2, maxWidth: 200, lineHeight: 1.3 }}>Solo afecta el dato de “variación”. Normalmente déjalo automático.</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="boton" onClick={generar} disabled={ocupado} style={{ fontSize: 13 }}>{ocupado ? "Generando…" : "⬇ PowerPoint"}</button>
          <button className="boton secundario" onClick={verPDF} disabled={ocupado} style={{ fontSize: 13 }}>⬇ PDF</button>
          <Link href="/minuta" className="boton secundario" style={{ fontSize: 13, textDecoration: "none" }}>📝 Minuta</Link>
        </div>
        {(estado || error) && <div style={{ flexBasis: "100%", fontSize: 12, color: error ? "var(--rojo)" : "var(--texto-suave)" }}>{error ? "No se pudo generar: " + error : estado}</div>}
      </div>

      {pdf && <VistaImprimible d={pdf} onCerrar={() => setPdf(null)} />}
    </>
  );
}

const selStyle = { display: "block", marginTop: 2, padding: "5px 8px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 13 };

// ---------------- Vista imprimible (PDF por "Guardar como PDF") ----------------
function VistaImprimible({ d, onCerrar }) {
  const k = d.corte;
  const per = d.personal || { presupuesto: 0, gasto: 0, disponible: 0, variacion: 0 };
  const vt = d.variacion.reduce((t, v) => t + v.variacion, 0);
  const sinPer = { presupuesto: k.presupuesto - per.presupuesto, gasto: k.gasto - per.gasto, disponible: k.disponible - per.disponible };
  const avSin = sinPer.presupuesto ? sinPer.gasto / sinPer.presupuesto : 0;
  const pasivos = d.pasivo2025.filter((r) => r.cap !== "Compra Emergente" && r.bloque !== BLOQUE_CE);
  const totPas = pasivos.reduce((t, r) => ({ importe: t.importe + r.importe, pagado: t.pagado + r.pagado, pendiente: t.pendiente + r.pendiente }), { importe: 0, pagado: 0, pendiente: 0 });
  const ce = d.compraEmergente || [];
  const totCE = ce.reduce((a, r) => ({ presupuesto: a.presupuesto + r.presupuesto, total: a.total + r.total, cxp: a.cxp + r.cxp }), { presupuesto: 0, total: 0, cxp: 0 });
  const v = d.viaticos || { meses: [], presupuesto: 0, gasto: 0, disponible: 0, pasivo: 0 };

  const card = { border: "1px solid #cfd8d4", borderRadius: 8, padding: "8px 10px", background: "#fff" };
  const th = { textAlign: "left", fontSize: 10.5, color: "#51605c", padding: "5px 8px", borderBottom: "2px solid #cfd8d4", textTransform: "uppercase", letterSpacing: ".3px" };
  const thR = { ...th, textAlign: "right" };
  const td = { padding: "4px 8px", borderBottom: "1px solid #e4e9e7", fontSize: 11.5 };
  const tdR = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const h2 = { fontSize: 15, fontWeight: 800, color: "#1E5B4F", margin: "18px 0 8px", borderBottom: "2px solid #1E5B4F", paddingBottom: 3 };
  const Tar = ({ et, val, pie, col }) => (
    <div style={card}><div style={{ fontSize: 10.5, color: "#51605c" }}>{et}</div><div style={{ fontSize: 18, fontWeight: 800, color: col || "#1F2A28" }}>{val}</div>{pie && <div style={{ fontSize: 10, color: "#51605c" }}>{pie}</div>}</div>
  );

  return (
    <div className="pdf-presentacion" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#f3f4f2", overflow: "auto" }}>
      <div className="no-print" style={{ position: "sticky", top: 0, display: "flex", gap: 10, padding: "10px 14px", background: "#fff", borderBottom: "1px solid #cfd8d4" }}>
        <button className="boton" onClick={() => window.print()}>⬇ Imprimir / Guardar PDF</button>
        <button className="boton secundario" onClick={onCerrar}>Cerrar</button>
        <span style={{ fontSize: 12, color: "#51605c", alignSelf: "center" }}>En el diálogo de impresión elige “Guardar como PDF”.</span>
      </div>

      <div id="pdf-hoja" style={{ maxWidth: 1000, margin: "0 auto", padding: "18px 24px 40px", color: "#1F2A28", fontFamily: "Arial, sans-serif" }}>
        <div style={{ textAlign: "center", borderBottom: "3px solid #1E5B4F", paddingBottom: 10, marginBottom: 6 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#13322B" }}>COMITÉ DE PRESUPUESTACIÓN · HGZ No. 2</div>
          <div style={{ fontSize: 12.5, color: "#51605c" }}>Departamento de Finanzas · Disponibilidad FINAT al <b>{fMX(k.fecha)}</b> · Variación desde {fMX(d.comparativo.fecha)}</div>
          {d.esHistorico && <div style={{ marginTop: 6, display: "inline-block", background: "#fff4d6", color: "#8a6400", border: "1px solid #e4c25a", borderRadius: 6, padding: "4px 10px", fontSize: 11 }}>⚠️ FOTO HISTÓRICA: presupuesto y disponible a la fecha del corte. El pasivo, la compra emergente y el avance de contratos reflejan el estatus <b>actual</b> de las facturas.</div>}
        </div>

        <div style={h2}>Resumen ejecutivo</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
          <Tar et="Presupuesto modificado" val={money0(k.presupuesto)} pie={`personal ${money0(per.presupuesto)}`} />
          <Tar et="Gasto" val={money0(k.gasto)} pie={`sin personal ${pct(sinPer.gasto, sinPer.presupuesto)}`} />
          <Tar et="Comprometido + precomp." val={money0(k.comprometido + k.precomprometido)} />
          <Tar et="Disponible" val={money0(k.disponible)} col={k.disponible < -0.5 ? "#B42318" : "#1E5B4F"} />
          <Tar et={`Variación desde ${fMX(d.comparativo.fecha)}`} val={money0(vt)} col={vt < -0.5 ? "#B42318" : "#1E5B4F"} />
        </div>

        <div style={h2}>Presupuesto · variación por bloque</div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Bloque de la cédula</th><th style={thR}>Antes ({fMX(d.comparativo.fecha)})</th><th style={thR}>Ahora ({fMX(k.fecha)})</th><th style={thR}>Variación</th></tr></thead>
          <tbody>
            {d.variacion.filter((x) => Math.abs(x.variacion) >= 0.5).map((x) => (
              <tr key={x.bloque}><td style={td}>{x.bloque.replace(/^TOTAL\s+/i, "")}</td><td style={tdR}>{money0(x.antes)}</td><td style={tdR}>{money0(x.ahora)}</td><td style={{ ...tdR, color: x.variacion < 0 ? "#B42318" : "#1E5B4F", fontWeight: 700 }}>{money0(x.variacion)}</td></tr>
            ))}
            <tr><td style={{ ...td, fontWeight: 800 }}>Variación neta</td><td style={td} /><td style={td} /><td style={{ ...tdR, fontWeight: 800, color: vt < 0 ? "#B42318" : "#1E5B4F" }}>{money0(vt)}</td></tr>
          </tbody>
        </table>

        <div style={h2}>Pasivos 2025 (integrales, área médica y subrogados)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 8 }}>
          <Tar et="Total pasivo 2025" val={money0(totPas.importe)} />
          <Tar et="Pagado" val={money0(totPas.pagado)} />
          <Tar et="Pendiente" val={money0(totPas.pendiente)} col={totPas.pendiente > 0.5 ? "#C58B1B" : "#1E5B4F"} />
          <Tar et="Avance de pago" val={pct(totPas.pagado, totPas.importe)} />
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Cuenta</th><th style={th}>Servicio / capítulo</th><th style={thR}>Importe</th><th style={thR}>Pendiente</th><th style={th}>Estatus</th></tr></thead>
          <tbody>
            {pasivos.sort((a, b) => b.pendiente - a.pendiente || b.importe - a.importe).map((r) => (
              <tr key={r.cuenta}><td style={td}>{r.cuenta}</td><td style={td}>{r.nombre || r.cap}</td><td style={tdR}>{money0(r.importe)}</td><td style={{ ...tdR, color: r.pendiente > 0.5 ? "#B42318" : "#51605c", fontWeight: r.pendiente > 0.5 ? 700 : 400 }}>{r.pendiente > 0.5 ? money0(r.pendiente) : "—"}</td><td style={{ ...td, fontSize: 10 }}>{r.estatus?.texto || (r.pendiente <= 0.5 ? "PAGADO" : "EN TRÁMITE")}</td></tr>
            ))}
          </tbody>
        </table>

        {ce.length > 0 && <>
          <div style={h2}>Compra emergente (cuentas 42)</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={th}>Cuenta</th><th style={thR}>Presupuesto</th><th style={thR}>Gasto devengado</th><th style={thR}>Avance</th><th style={thR}>Por pagar</th></tr></thead>
            <tbody>
              {ce.map((r) => (
                <tr key={r.cuenta}><td style={td}>{r.nombre}</td><td style={tdR}>{money0(r.presupuesto)}</td><td style={tdR}>{money0(r.total)}</td><td style={{ ...tdR, fontWeight: 700 }}>{r.modo === "vacio" ? "—" : pct(r.total, r.presupuesto)}</td><td style={tdR}>{money0(r.cxp)}</td></tr>
              ))}
              <tr><td style={{ ...td, fontWeight: 800 }}>TOTAL</td><td style={{ ...tdR, fontWeight: 800 }}>{money0(totCE.presupuesto)}</td><td style={{ ...tdR, fontWeight: 800 }}>{money0(totCE.total)}</td><td style={{ ...tdR, fontWeight: 800 }}>{pct(totCE.total, totCE.presupuesto)}</td><td style={{ ...tdR, fontWeight: 800 }}>{money0(totCE.cxp)}</td></tr>
            </tbody>
          </table>
        </>}

        <div style={h2}>Viáticos nacionales ({v.cuenta})</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginBottom: 8 }}>
          <Tar et="Presupuesto modificado" val={money0(v.presupuesto)} />
          <Tar et="Gasto registrado" val={money0(v.gasto)} />
          <Tar et="Disponible" val={money0(v.disponible)} col={v.disponible < -0.5 ? "#B42318" : "#1E5B4F"} />
          <Tar et="Pasivo" val={money0(v.pasivo)} />
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>{MESES.slice(1).map((m) => <th key={m} style={thR}>{m}</th>)}</tr></thead>
          <tbody><tr>{v.meses.slice(1).map((x, i) => <td key={i} style={tdR}>{x > 0.5 ? money0(x) : "—"}</td>)}</tr></tbody>
        </table>

        <div style={{ marginTop: 18, fontSize: 10, color: "#51605c", borderTop: "1px solid #cfd8d4", paddingTop: 6 }}>
          Fuente: SIGAF · disponibilidad FINAT (IMKK022) del {fMX(k.fecha)} · generado el {new Date().toLocaleString("es-MX")}.
        </div>
      </div>

      <style>{`
        @media print {
          @page { size: portrait; margin: 1cm; }
          body * { visibility: hidden !important; }
          .pdf-presentacion, .pdf-presentacion * { visibility: visible !important; }
          .pdf-presentacion { position: absolute !important; inset: auto; left: 0; top: 0; width: 100%; background: #fff !important; }
          .pdf-presentacion .no-print { display: none !important; }
        }
      `}</style>
    </div>
  );
}
