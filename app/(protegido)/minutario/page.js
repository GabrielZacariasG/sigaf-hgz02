"use client";
// Minutario (correspondencia): fuente única de folios de oficios de la unidad.
// Se "toma" un folio (010102/610200/JF0001/{año}) capturando destinatario, área,
// asunto y oficina; destinatarios y áreas salen de un catálogo (autocompletar)
// para que queden UNIFICADOS. También se consulta el listado de folios generados.
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { subirArchivo, abrirArchivo } from "../../../lib/archivoR2";
import Icon from "../../components/Icon";

const OFICINAS = ["Oficina de Presupuesto", "Oficina de Contabilidad", "Departamento de Finanzas"];
const ANIO_ACTUAL = new Date().getFullYear();

const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 12, padding: "16px 18px" };
const et = { fontSize: 12, color: "var(--texto-suave)", display: "block", marginBottom: 4 };
const inp = { width: "100%", padding: "9px 11px", border: "1px solid var(--borde)", borderRadius: 8, fontSize: 14, fontFamily: "inherit", boxSizing: "border-box" };
const th = { textAlign: "left", fontSize: 11.5, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)", whiteSpace: "nowrap" };
const td = { padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13, verticalAlign: "top" };

// Combobox con autocompletar: sugiere de `opciones` (strings) para unificar.
function Combo({ value, onChange, onPick, opciones, placeholder }) {
  const [open, setOpen] = useState(false);
  const k = value.trim().toLowerCase();
  const filtered = opciones.filter((o) => o.toLowerCase().includes(k)).slice(0, 8);
  const exacto = opciones.some((o) => o.toLowerCase() === k);
  return (
    <div style={{ position: "relative" }}>
      <input style={inp} value={value} placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && k && (filtered.length > 0 || !exacto) && (
        <div style={{ position: "absolute", top: "100%", left: 0, right: 0, background: "#fff", border: "1px solid var(--borde)", borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,.14)", zIndex: 30, maxHeight: 220, overflow: "auto", marginTop: 2 }}>
          {filtered.map((o) => (
            <div key={o} onMouseDown={() => { onPick(o); setOpen(false); }} style={{ padding: "8px 10px", fontSize: 13.5, cursor: "pointer" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "#eef7f1")} onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}>{o}</div>
          ))}
          {!exacto && value.trim() && (
            <div style={{ padding: "8px 10px", fontSize: 12.5, color: "var(--verde-oscuro)", borderTop: filtered.length ? "1px solid var(--borde)" : "none" }}>Nuevo: se agregará “{value.trim()}” al catálogo</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function MinutarioPage() {
  const [nombre, setNombre] = useState("");
  const [lista, setLista] = useState([]);
  const [destinatarios, setDestinatarios] = useState([]); // [{nombre, area}]
  const [areas, setAreas] = useState([]); // [nombre]
  const [cargando, setCargando] = useState(true);
  const [msg, setMsg] = useState(null);
  const [form, setForm] = useState({ destinatario: "", area: "", asunto: "", oficina: OFICINAS[0] });
  const [generando, setGenerando] = useState(false);
  const [ultimo, setUltimo] = useState(null);
  const [anio, setAnio] = useState(ANIO_ACTUAL);
  const [busca, setBusca] = useState("");
  const [soloMios, setSoloMios] = useState(false);
  const [miId, setMiId] = useState(null);
  const [subiendo, setSubiendo] = useState(null); // id del folio cuyo acuse se está subiendo

  const cargar = async () => {
    const { data, error } = await supabase.from("minutario").select("*").eq("anio", anio).order("folio_num", { ascending: false });
    if (error) setMsg({ error: true, t: /minutario|does not exist|relation/i.test(error.message) ? "Falta preparar la base: corre las migraciones 113 y 114." : error.message });
    else setLista(data || []);
    setCargando(false);
  };
  const cargarCatalogos = async () => {
    const [d, a] = await Promise.all([
      supabase.from("minutario_destinatarios").select("nombre, area").eq("activo", true).order("nombre"),
      supabase.from("minutario_areas").select("nombre").eq("activo", true).order("nombre"),
    ]);
    setDestinatarios(d.data || []);
    setAreas((a.data || []).map((x) => x.nombre));
  };
  useEffect(() => { cargar(); /* eslint-disable-next-line */ }, [anio]);
  useEffect(() => {
    cargarCatalogos().catch(() => {});
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setMiId(session?.user?.id || null);
      const email = (session?.user?.email || "").toLowerCase();
      const matricula = email.includes("@") ? email.split("@")[0] : email;
      let nom = "";
      if (email) {
        const { data: adm } = await supabase.from("administradores").select("nombre").or(`email.eq.${email},matricula.eq.${matricula}`).eq("activo", true).limit(1);
        if (adm?.length) nom = adm[0].nombre;
        if (!nom) { const { data: u } = await supabase.from("usuarios").select("nombre").eq("auth_id", session?.user?.id).maybeSingle(); nom = u?.nombre || ""; }
      }
      setNombre(nom);
    })();
  }, []);

  const setF = (k, v) => { setMsg(null); setForm((f) => ({ ...f, [k]: v })); };
  const pickDest = (nom) => {
    const d = destinatarios.find((x) => x.nombre === nom);
    setForm((f) => ({ ...f, destinatario: nom, area: d?.area || f.area }));
  };

  const tomarFolio = async () => {
    const dest = form.destinatario.trim(), area = form.area.trim();
    if (!dest) { setMsg({ error: true, t: "Captura el destinatario." }); return; }
    if (!area) { setMsg({ error: true, t: "Captura el área / departamento del destinatario." }); return; }
    if (!form.asunto.trim()) { setMsg({ error: true, t: "Captura el asunto." }); return; }
    setGenerando(true); setMsg(null);
    const { data, error } = await supabase.rpc("fn_minutario_tomar", {
      p_oficina: form.oficina, p_destinatario: dest, p_area: area || null,
      p_asunto: form.asunto.trim(), p_origen: "manual", p_referencia: null, p_elaboro: nombre || null,
    });
    if (error) { setGenerando(false); setMsg({ error: true, t: /fn_minutario_tomar|does not exist|function/i.test(error.message) ? "Falta preparar la base: corre las migraciones 113 y 114." : error.message }); return; }
    const row = Array.isArray(data) ? data[0] : data;
    // Unificar: si el destinatario / área son nuevos, agrégalos al catálogo.
    try {
      if (dest && !destinatarios.some((d) => d.nombre.toLowerCase() === dest.toLowerCase())) await supabase.from("minutario_destinatarios").insert({ nombre: dest, area: area || null });
      if (area && !areas.some((a) => a.toLowerCase() === area.toLowerCase())) await supabase.from("minutario_areas").insert({ nombre: area });
    } catch { /* duplicado: ya existe, no pasa nada */ }
    setGenerando(false);
    setUltimo(row);
    setForm({ destinatario: "", area: "", asunto: "", oficina: form.oficina });
    await cargarCatalogos().catch(() => {});
    if (Number(row?.anio) !== Number(anio)) setAnio(Number(row.anio)); else await cargar();
  };

  // --- Acuse (archivo del oficio firmado, en R2) ---
  const subirAcuse = async (r, file) => {
    if (!file) return;
    if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) { setMsg({ error: true, t: "El acuse debe ser un PDF." }); return; }
    setSubiendo(r.id); setMsg(null);
    try {
      const up = await subirArchivo(file, "acuses", r.folio);
      const fecha = new Date().toISOString();
      const { error } = await supabase.from("minutario").update({ acuse_key: up.key, acuse_nombre: up.nombre, acuse_fecha: fecha }).eq("id", r.id);
      if (error) throw new Error(error.message);
      setLista((prev) => prev.map((x) => x.id === r.id ? { ...x, acuse_key: up.key, acuse_nombre: up.nombre, acuse_fecha: fecha } : x));
      setMsg({ error: false, t: `Acuse del folio ${r.folio} subido.` });
    } catch (e) { setMsg({ error: true, t: e.message || "No se pudo subir el acuse." }); }
    setSubiendo(null);
  };
  const verAcuse = async (r) => { try { await abrirArchivo(r.acuse_key); } catch (e) { setMsg({ error: true, t: e.message || "No se pudo abrir el acuse." }); } };

  // Exportar a Excel el minutario (lo que esté filtrado) con la columna Adjunto (Sí/No),
  // para revisar de vez en cuando qué folios aún no tienen su acuse en SIGAF.
  const exportarExcel = async () => {
    const mod = await import("xlsx");
    const XLSX = mod.default || mod;
    const cols = ["Folio", "Fecha", "Oficina", "Destinatario", "Área", "Asunto", "Tipo", "Elaboró", "Adjunto", "Fecha del acuse"];
    const cuerpo = filtradas.map((r) => [
      r.folio,
      r.fecha ? new Date(r.fecha + "T00:00:00").toLocaleDateString("es-MX") : "",
      r.oficina || "", r.destinatario || "", r.area || "", r.asunto || "",
      origenTxt(r.origen), r.elaboro_nombre || "",
      r.acuse_key ? "Sí" : "No",
      r.acuse_fecha ? new Date(r.acuse_fecha).toLocaleDateString("es-MX") : "",
    ]);
    const aoa = [[`Minutario ${anio}`], [], cols, ...cuerpo];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 26 }, { wch: 12 }, { wch: 22 }, { wch: 26 }, { wch: 20 }, { wch: 42 }, { wch: 20 }, { wch: 24 }, { wch: 9 }, { wch: 14 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `Minutario ${anio}`);
    XLSX.writeFile(wb, `Minutario_${anio}.xlsx`);
  };

  const filtradas = useMemo(() => {
    const k = busca.trim().toLowerCase();
    return lista.filter((r) => {
      if (soloMios && miId && r.creado_por !== miId) return false;
      if (!k) return true;
      return `${r.folio} ${r.destinatario || ""} ${r.area || ""} ${r.asunto || ""} ${r.oficina || ""}`.toLowerCase().includes(k);
    });
  }, [lista, busca, soloMios, miId]);

  const anios = useMemo(() => {
    const s = new Set([ANIO_ACTUAL, anio]);
    lista.forEach((r) => s.add(r.anio));
    return [...s].sort((a, b) => b - a);
  }, [lista, anio]);

  const origenTxt = (o) => ({ manual: "Manual", devolucion_pliego: "Devolución de pliego", reembolso: "Reembolso", envio_pago: "Envío a pago", envio_servicio: "Envío a servicio", devolucion: "Devolución al proveedor", cumplimiento: "Cumplimiento", incumplimiento: "Incumplimiento", devolucion_servicio: "Devolución (servicio)" }[o] || o || "—");
  const completo = form.destinatario.trim() && form.area.trim() && form.asunto.trim() && form.oficina;
  const sinAcuse = useMemo(() => filtradas.filter((r) => !r.acuse_key).length, [filtradas]);

  return (
    <div style={{ maxWidth: "min(1500px, 100%)", margin: "0 auto" }}>
      <h1 style={{ fontSize: 24, margin: "4px 0 2px" }}>Minutario</h1>
      <p style={{ fontSize: 13.5, color: "var(--texto-suave)", marginTop: 0 }}>Correspondencia de la unidad. Toma un folio para tus oficios; el consecutivo es único por año: <strong>010102/610200/JF0001/{ANIO_ACTUAL}</strong>.</p>

      {msg && <div style={{ background: msg.error ? "var(--rojo-claro)" : "var(--verde-claro)", color: msg.error ? "var(--rojo)" : "var(--verde-oscuro)", borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12 }}>{msg.t}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,320px) 1fr", gap: 16, alignItems: "start" }}>
        {/* Tomar folio */}
        <div style={{ ...card, display: "grid", gap: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="minutario" size={17} style={{ color: "var(--verde)" }} />Tomar folio</div>
          <div><span style={et}>Destinatario <span style={{ color: "var(--rojo)" }}>*</span></span>
            <Combo value={form.destinatario} onChange={(v) => setF("destinatario", v)} onPick={pickDest} opciones={destinatarios.map((d) => d.nombre)} placeholder="A quién va dirigido" />
          </div>
          <div><span style={et}>Área / departamento del destinatario <span style={{ color: "var(--rojo)" }}>*</span></span>
            <Combo value={form.area} onChange={(v) => setF("area", v)} onPick={(v) => setF("area", v)} opciones={areas} placeholder="Jefatura / departamento / área" />
          </div>
          <label><span style={et}>Asunto <span style={{ color: "var(--rojo)" }}>*</span></span><textarea style={{ ...inp, minHeight: 70, resize: "vertical" }} value={form.asunto} onChange={(e) => setF("asunto", e.target.value)} placeholder="Asunto del oficio" /></label>
          <label><span style={et}>Oficina (quién emite) <span style={{ color: "var(--rojo)" }}>*</span></span>
            <select style={inp} value={form.oficina} onChange={(e) => setF("oficina", e.target.value)}>{OFICINAS.map((o) => <option key={o} value={o}>{o}</option>)}</select>
          </label>
          <div style={{ fontSize: 11.5, color: "var(--texto-suave)", marginTop: -4 }}>Todos los campos son obligatorios para tomar folio.</div>
          <button className="boton" style={{ marginTop: 4, opacity: (generando || !completo) ? 0.6 : 1 }} disabled={generando || !completo} onClick={tomarFolio}>{generando ? "Asignando…" : "Tomar folio"}</button>
          {ultimo && (
            <div style={{ background: "var(--verde-claro)", border: "1px solid var(--verde-oscuro)", borderRadius: 10, padding: "12px 14px", marginTop: 4 }}>
              <div style={{ fontSize: 11.5, color: "var(--verde-oscuro)", textTransform: "uppercase", letterSpacing: 0.4 }}>Folio asignado</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: "var(--verde-oscuro)", fontFamily: "monospace", marginTop: 2 }}>{ultimo.folio}</div>
              <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 4 }}>Para: {ultimo.destinatario}{ultimo.asunto ? ` · ${ultimo.asunto}` : ""}</div>
            </div>
          )}
        </div>

        {/* Listado / buscar */}
        <div style={{ ...card, padding: 0, overflow: "hidden" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "12px 14px", borderBottom: "1px solid var(--borde)" }}>
            <div style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><Icon name="minutario" size={17} style={{ color: "var(--verde)" }} />Minutario {anio}</div>
            {!cargando && sinAcuse > 0 && <span title="Folios sin su acuse (PDF) en SIGAF" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#b45309", background: "var(--ambar-claro)", border: "1px solid #EACB97", borderRadius: 6, padding: "3px 9px", fontWeight: 600 }}><Icon name="alerta" size={13} />{sinAcuse} sin acuse</span>}
            {!cargando && filtradas.length > 0 && sinAcuse === 0 && <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--ok)", background: "var(--ok-claro)", border: "1px solid #AFD8BE", borderRadius: 6, padding: "3px 9px", fontWeight: 600 }}><Icon name="check" size={13} />todos con acuse</span>}
            <span style={{ marginRight: "auto" }} />
            <select style={{ ...inp, width: "auto" }} value={anio} onChange={(e) => setAnio(Number(e.target.value))}>{anios.map((a) => <option key={a} value={a}>{a}</option>)}</select>
            <input style={{ ...inp, width: 220 }} placeholder="Buscar folio, destinatario, asunto…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <label style={{ fontSize: 13, display: "inline-flex", alignItems: "center", gap: 5 }}><input type="checkbox" checked={soloMios} onChange={(e) => setSoloMios(e.target.checked)} /> Solo los míos</label>
            <button className="boton secundario" style={{ fontSize: 13, padding: "7px 12px" }} onClick={exportarExcel} disabled={filtradas.length === 0} title="Descargar el minutario en Excel (incluye columna Adjunto Sí/No)"><Icon name="exportar" size={15} />Excel</button>
          </div>
          <div style={{ overflowX: "auto", maxHeight: 560 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{["Folio", "Fecha", "Oficina", "Destinatario", "Área", "Asunto", "Tipo", "Adjunto", "Acuse"].map((t) => <th key={t} style={th}>{t}</th>)}</tr></thead>
              <tbody>
                {cargando ? <tr><td style={td} colSpan={9}>Cargando…</td></tr>
                  : filtradas.length === 0 ? <tr><td style={td} colSpan={9}>No hay folios{busca ? " que coincidan" : ""}.</td></tr>
                  : filtradas.map((r) => (
                    <tr key={r.id}>
                      <td style={{ ...td, fontFamily: "monospace", fontWeight: 700, whiteSpace: "nowrap" }}>{r.folio}</td>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>{r.fecha ? new Date(r.fecha + "T00:00:00").toLocaleDateString("es-MX") : "—"}</td>
                      <td style={td}>{r.oficina || "—"}</td>
                      <td style={td}>{r.destinatario || "—"}</td>
                      <td style={td}>{r.area || "—"}</td>
                      <td style={{ ...td, maxWidth: 280 }}>{r.asunto || "—"}{r.referencia ? <div style={{ fontSize: 11.5, color: "var(--texto-suave)" }}>Ref: {r.referencia}</div> : null}</td>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>{origenTxt(r.origen)}</td>
                      <td style={{ ...td, whiteSpace: "nowrap", textAlign: "center" }}>
                        {r.acuse_key
                          ? <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d", background: "#dcfce7", borderRadius: 6, padding: "2px 9px" }}>Sí</span>
                          : <span style={{ fontSize: 12, fontWeight: 700, color: "#b45309", background: "#fef3c7", borderRadius: 6, padding: "2px 9px" }}>No</span>}
                      </td>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>
                        {r.acuse_key ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                            <button onClick={() => verAcuse(r)} style={{ background: "none", border: "none", color: "var(--verde)", fontWeight: 700, cursor: "pointer", padding: 0, fontSize: 13, textAlign: "left", display: "inline-flex", alignItems: "center", gap: 6 }}><Icon name="documento" size={14} />Ver acuse</button>
                            <label style={{ fontSize: 10.5, color: "var(--texto-suave)", cursor: "pointer" }}>
                              {r.acuse_fecha ? new Date(r.acuse_fecha).toLocaleDateString("es-MX") : ""} · <span style={{ textDecoration: "underline" }}>{subiendo === r.id ? "subiendo…" : "reemplazar"}</span>
                              <input type="file" accept="application/pdf" style={{ display: "none" }} disabled={subiendo === r.id} onChange={(e) => { subirAcuse(r, e.target.files?.[0]); e.target.value = ""; }} />
                            </label>
                          </div>
                        ) : (
                          <label style={{ fontSize: 12.5, color: subiendo === r.id ? "var(--texto-suave)" : "var(--verde)", cursor: subiendo === r.id ? "default" : "pointer", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <Icon name="subir" size={14} />{subiendo === r.id ? "subiendo…" : "Subir acuse"}
                            <input type="file" accept="application/pdf" style={{ display: "none" }} disabled={subiendo === r.id} onChange={(e) => { subirAcuse(r, e.target.files?.[0]); e.target.value = ""; }} />
                          </label>
                        )}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
