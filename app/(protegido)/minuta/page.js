"use client";
// Minuta de la reunión "Programación y Presupuestación": pre-llena las cifras de SIGAF y baja el Word.
// Arrastra el consecutivo y los acuerdos de la minuta anterior (tabla minutas / minuta_acuerdos).
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import { cargarDatosPresentacion } from "../../../lib/presentacion/datos";
import Icon from "../../components/Icon";

const inp = { padding: "7px 9px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 13, width: "100%", boxSizing: "border-box" };
const lbl = { fontSize: 12, color: "var(--texto-suave)", display: "block", marginBottom: 2 };
const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px" };
const th = { textAlign: "left", fontSize: 11.5, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "2px solid var(--borde)" };
const td = { padding: "4px 6px", borderBottom: "1px solid var(--borde)", verticalAlign: "top" };
const ta = { ...inp, minHeight: 46, resize: "vertical", fontFamily: "inherit" };

const hoyISO = () => new Date().toLocaleDateString("en-CA");
const ACUERDO_VACIO = () => ({ acuerdo: "", responsable: "", fecha_cumplimiento: "", seguimiento: "", cumplido: false });

export default function MinutaPage() {
  const router = useRouter();
  const [meta, setMeta] = useState({ numero: 11, fecha: hoyISO(), horaInicio: "11:00", horaFin: "11:30", responsable: "", presidente: "", elaboro: "", cumplidos: "", porcentaje: "" });
  const [acuerdos, setAcuerdos] = useState([ACUERDO_VACIO()]);
  const [pliegos, setPliegos] = useState([]);
  const [cortes, setCortes] = useState([]);
  const [corteSel, setCorteSel] = useState("");
  const [cargando, setCargando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [rM, rC, rP] = await Promise.all([
          supabase.from("minutas").select("*").order("numero", { ascending: false }).limit(1).maybeSingle(),
          supabase.from("dispo_cortes").select("fecha").order("fecha", { ascending: false }),
          supabase.from("ff_gastos").select("folio, fecha, matricula, persona, turno, destino").eq("tipo", "PLIEGO").eq("anulado", false).is("recibido", null).order("fecha"),
        ]);
        const last = rM.data;
        if (last) {
          setMeta((m) => ({ ...m, numero: Number(last.numero) + 1, responsable: last.responsable || "", presidente: last.presidente || "", elaboro: last.elaboro || "" }));
          const { data: acs } = await supabase.from("minuta_acuerdos").select("*").eq("minuta_id", last.id).order("orden");
          if (acs && acs.length) setAcuerdos(acs.map((a) => ({ acuerdo: a.acuerdo || "", responsable: a.responsable || "", fecha_cumplimiento: a.fecha_cumplimiento || "", seguimiento: a.seguimiento || "", cumplido: false })));
        }
        setCortes((rC.data || []).map((c) => c.fecha));
        setPliegos(rP.data || []);
      } catch (e) { setError(e?.message || String(e)); }
      finally { setCargando(false); }
    })();
  }, []);

  const setM = (k, v) => setMeta((p) => ({ ...p, [k]: v }));
  const setAc = (i, k, v) => setAcuerdos((p) => p.map((a, j) => (j === i ? { ...a, [k]: v } : a)));
  const addAc = () => setAcuerdos((p) => [...p, ACUERDO_VACIO()]);
  const delAc = (i) => setAcuerdos((p) => p.filter((_, j) => j !== i));

  const fMX = (f) => (f ? f.split("-").reverse().join("/") : "—");

  async function generar() {
    setOcupado(true); setError(""); setEstado("Juntando las cifras de SIGAF…");
    try {
      const acs = acuerdos.filter((a) => a.acuerdo.trim());
      const cumplidos = acs.filter((a) => a.cumplido).length;
      const metaFull = { ...meta, numero: Number(meta.numero), acuerdos: acs, cumplidos: meta.cumplidos === "" ? cumplidos : Number(meta.cumplidos) };

      const datos = await cargarDatosPresentacion(supabase, { fechaCorte: corteSel || null, onAvance: setEstado });
      setEstado("Cargando el membrete…");
      const membretePng = await fetch("/minuta/membrete.png").then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
      setEstado("Armando el Word…");
      const [docx, { generarMinutaBlob }] = await Promise.all([import("docx"), import("../../../lib/minuta/generarMinuta")]);
      const blob = await generarMinutaBlob(docx, { datos, meta: metaFull, pliegos, membretePng: membretePng ? new Uint8Array(membretePng) : null });

      // Descargar el Word primero (lo importante).
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `Minuta ${metaFull.numero} ${meta.fecha}.docx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);

      // Guardar la minuta y sus acuerdos (para arrastrar el consecutivo y los acuerdos el próximo mes).
      // No bloquea la descarga: si la tabla aún no existe, solo se avisa.
      let aviso = "";
      try {
        const { data: ins, error: eIns } = await supabase.from("minutas").insert({
          numero: metaFull.numero, fecha: meta.fecha, hora_inicio: meta.horaInicio, hora_fin: meta.horaFin,
          responsable: meta.responsable, presidente: meta.presidente, elaboro: meta.elaboro,
          cumplidos: metaFull.cumplidos, porcentaje: meta.porcentaje || null, corte_fecha: datos.corte.fecha,
        }).select("id").single();
        if (eIns) throw eIns;
        if (acs.length) {
          const filas = acs.map((a2, i) => ({ minuta_id: ins.id, orden: i + 1, acuerdo: a2.acuerdo, responsable: a2.responsable, fecha_cumplimiento: a2.fecha_cumplimiento, seguimiento: a2.seguimiento, cumplido: !!a2.cumplido }));
          await supabase.from("minuta_acuerdos").insert(filas);
        }
      } catch (eSave) {
        aviso = " (no se guardó el consecutivo: corre la migración 101_minutas.sql)";
      }
      setEstado(`Listo: Minuta ${metaFull.numero}° descargada (cifras al ${fMX(datos.corte.fecha)}). Edita en Word los textos marcados en rojo.${aviso}`);
    } catch (e) { setError(e?.message || String(e)); setEstado(""); }
    finally { setOcupado(false); }
  }

  if (cargando) return <p style={{ padding: 8 }}>Cargando…</p>;

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "4px 2px 40px" }}>
      <div style={{ fontSize: 13, marginBottom: 6 }}><Link href="/reportes" style={{ color: "var(--verde)", textDecoration: "none" }}>← Reportes</Link></div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <button onClick={() => router.back()} style={{ border: "1px solid var(--borde)", background: "var(--blanco)", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>← Regresar</button>
        <h1 style={{ fontSize: 21, margin: 0 }}>Generar minuta (borrador)</h1>
      </div>
      <p style={{ fontSize: 13, color: "var(--texto-suave)", margin: "6px 0 14px" }}>
        Pre-llena el Word de la minuta con las cifras de SIGAF (presupuesto, pasivos, avance, compra emergente, viáticos y pliegos pendientes). Lo que es criterio tuyo queda marcado <b style={{ color: "var(--rojo, #b42318)" }}>[en rojo entre corchetes]</b> para que lo edites en Word.
      </p>

      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>Datos de la reunión</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
          <div><label style={lbl}>No. de minuta</label><input style={inp} type="number" value={meta.numero} onChange={(e) => setM("numero", e.target.value)} /></div>
          <div><label style={lbl}>Fecha</label><input style={inp} type="date" value={meta.fecha} onChange={(e) => setM("fecha", e.target.value)} /></div>
          <div><label style={lbl}>Hora inicio</label><input style={inp} value={meta.horaInicio} onChange={(e) => setM("horaInicio", e.target.value)} /></div>
          <div><label style={lbl}>Hora término</label><input style={inp} value={meta.horaFin} onChange={(e) => setM("horaFin", e.target.value)} /></div>
          <div><label style={lbl}>% de cumplimiento</label><input style={inp} value={meta.porcentaje} onChange={(e) => setM("porcentaje", e.target.value)} placeholder="90%" /></div>
          <div><label style={lbl}>Responsable de la coordinación</label><input style={inp} value={meta.responsable} onChange={(e) => setM("responsable", e.target.value)} placeholder="Nombre" /></div>
          <div><label style={lbl}>Aprobó (presidente)</label><input style={inp} value={meta.presidente} onChange={(e) => setM("presidente", e.target.value)} placeholder="Nombre" /></div>
          <div><label style={lbl}>Elaboró (Jefa de Finanzas)</label><input style={inp} value={meta.elaboro} onChange={(e) => setM("elaboro", e.target.value)} placeholder="Nombre" /></div>
          <div><label style={lbl}>Cifras al corte (foto)</label>
            <select style={inp} value={corteSel} onChange={(e) => setCorteSel(e.target.value)}>
              <option value="">Más reciente</option>
              {cortes.map((f) => <option key={f} value={f}>Dispo del {fMX(f)}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Acuerdos y compromisos <span style={{ fontWeight: 400, color: "var(--texto-suave)", fontSize: 12 }}>(se arrastran de la minuta anterior; ajústalos)</span></div>
          <button onClick={addAc} style={{ border: "1px solid var(--verde)", background: "var(--verde-claro)", color: "var(--verde-oscuro)", borderRadius: 8, padding: "5px 10px", cursor: "pointer", fontSize: 13 }}>+ Agregar acuerdo</button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
            <thead><tr>
              <th style={{ ...th, width: 28 }}><Icon name="check" size={13} /></th><th style={th}>Acuerdo / compromiso</th><th style={th}>Responsable</th>
              <th style={th}>Fecha de cumplimiento</th><th style={th}>Seguimiento / acción de mejora</th><th style={{ ...th, width: 28 }}></th>
            </tr></thead>
            <tbody>
              {acuerdos.map((a, i) => (
                <tr key={i}>
                  <td style={{ ...td, textAlign: "center" }}><input type="checkbox" checked={a.cumplido} onChange={(e) => setAc(i, "cumplido", e.target.checked)} title="Cumplido" /></td>
                  <td style={td}><textarea style={ta} value={a.acuerdo} onChange={(e) => setAc(i, "acuerdo", e.target.value)} /></td>
                  <td style={td}><textarea style={{ ...ta, minHeight: 46 }} value={a.responsable} onChange={(e) => setAc(i, "responsable", e.target.value)} /></td>
                  <td style={td}><input style={inp} value={a.fecha_cumplimiento} onChange={(e) => setAc(i, "fecha_cumplimiento", e.target.value)} placeholder="Permanente / 30/11/2026…" /></td>
                  <td style={td}><textarea style={ta} value={a.seguimiento} onChange={(e) => setAc(i, "seguimiento", e.target.value)} /></td>
                  <td style={{ ...td, textAlign: "center" }}><button onClick={() => delAc(i)} title="Quitar" style={{ border: "none", background: "transparent", color: "var(--rojo, #b42318)", cursor: "pointer", fontSize: 16 }}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ ...card, marginBottom: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Pliegos de comisión pendientes de presentar a Finanzas <span style={{ fontWeight: 400, color: "var(--texto-suave)", fontSize: 12 }}>(Fondo Fijo · sin fecha de recibido)</span></div>
        {pliegos.length === 0 ? <div style={{ fontSize: 13, color: "var(--texto-suave)" }}>Al corte no hay pliegos pendientes.</div> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Folio</th><th style={th}>Fecha</th><th style={th}>Matrícula</th><th style={th}>Nombre</th><th style={th}>Turno</th><th style={th}>Lugar</th></tr></thead>
              <tbody>{pliegos.map((p, i) => (
                <tr key={i}><td style={td}>{p.folio}</td><td style={td}>{fMX(p.fecha)}</td><td style={td}>{p.matricula || "—"}</td><td style={td}>{p.persona || "—"}</td><td style={td}>{p.turno ?? "—"}</td><td style={td}>{p.destino || "—"}</td></tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <div style={{ fontSize: 11.5, color: "var(--texto-suave)", marginTop: 6 }}>Esta tabla se inserta tal cual en la sección de Viáticos de la minuta.</div>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button className="boton" onClick={generar} disabled={ocupado} style={{ fontSize: 14 }}>{ocupado ? "Generando…" : <><Icon name="exportar" size={14} /> Generar y descargar Word</>}</button>
        {(estado || error) && <span style={{ fontSize: 12.5, color: error ? "var(--rojo, #b42318)" : "var(--texto-suave)" }}>{error ? "Error: " + error : estado}</span>}
      </div>
    </div>
  );
}
