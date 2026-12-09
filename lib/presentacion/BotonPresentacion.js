"use client";
// Botón "Presentación del comité" (Reportes): junta los datos al momento y baja el PowerPoint.
import { useState } from "react";
import { supabase } from "../supabaseClient";
import { cargarDatosPresentacion } from "./datos";
import { armarPresentacion, IMAGENES } from "./armar";

async function aDataUrl(url) {
  const r = await fetch(url); if (!r.ok) return null;
  const b = await r.blob();
  return await new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
}

export default function BotonPresentacion() {
  const [estado, setEstado] = useState("");
  const [error, setError] = useState("");
  const [comparar, setComparar] = useState("");
  const [cortes, setCortes] = useState(null);
  const [ocupado, setOcupado] = useState(false);

  // TEMPORAL (revisión de cifras): deja leer los datos desde la consola sin bajar el archivo
  const abrirFechas = async () => {
    if (cortes) return;
    const { data } = await supabase.from("dispo_cortes").select("fecha").order("fecha", { ascending: false });
    setCortes((data || []).map((c) => c.fecha));
  };

  const generar = async () => {
    setOcupado(true); setError(""); setEstado("Preparando…");
    try {
      const [{ default: PptxGenJS }, datos] = await Promise.all([
        import("pptxgenjs"),
        cargarDatosPresentacion(supabase, { fechaComparar: comparar || null, onAvance: setEstado }),
      ]);
      setEstado("Cargando la plantilla…");
      const img = {}; await Promise.all(Object.entries(IMAGENES).map(async ([k, f]) => { img[k] = await aDataUrl(`/presentacion/${f}`); }));
      setEstado("Armando las diapositivas…");
      const pptx = armarPresentacion(PptxGenJS, datos, img);
      const f = datos.generado;
      const nombre = `COMITE PRESUPUESTACION HGZ2 ${String(f.getDate()).padStart(2, "0")}-${String(f.getMonth() + 1).padStart(2, "0")}-${f.getFullYear()}.pptx`;
      await pptx.writeFile({ fileName: nombre });
      setEstado(`Listo: ${nombre} (dispo del ${datos.corte.fecha}, variación contra ${datos.comparativo.fecha}).`);
    } catch (e) {
      setError(e?.message || String(e)); setEstado("");
    } finally { setOcupado(false); }
  };

  return (
    <div className="no-print" style={{ border: "1px solid var(--borde)", borderLeft: "4px solid var(--verde)", borderRadius: 10, background: "var(--blanco)", padding: "12px 14px", marginTop: 12, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 320px" }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>Presentación del Comité de Presupuestación</div>
        <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>PowerPoint con las cifras de SIGAF al momento: presupuesto, pasivos, integrales, área médica, subrogados, compra emergente y viáticos.</div>
      </div>
      <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>Variación del presupuesto desde
        <select value={comparar} onFocus={abrirFechas} onMouseDown={abrirFechas} onChange={(e) => setComparar(e.target.value)} style={{ display: "block", marginTop: 2, padding: "5px 8px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 13 }}>
          <option value="">Hace un mes (automático)</option>
          {(cortes || []).map((f) => <option key={f} value={f}>Dispo del {f.split("-").reverse().join("/")}</option>)}
        </select>
      </label>
      <button className="boton" onClick={generar} disabled={ocupado} style={{ fontSize: 13 }}>{ocupado ? "Generando…" : "⬇ Generar presentación"}</button>
      {(estado || error) && <div style={{ flexBasis: "100%", fontSize: 12, color: error ? "var(--rojo)" : "var(--texto-suave)" }}>{error ? "No se pudo generar: " + error : estado}</div>}
    </div>
  );
}
