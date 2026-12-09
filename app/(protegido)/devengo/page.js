"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import { cargarJefeContrato, contratoVisible } from "../../../lib/bandejaScope";

// Captura de DEVENGO de víveres (Nutrición): por contrato → semana → producto.
// cantidad × precio del catálogo = costo devengado. Mientras no tenga factura,
// cuenta como devengo pendiente (vista devengo_viveres_mensual). Al enlazarse a
// una factura (fase posterior) pasa a gasto facturado. Tabla: devengo_viveres.

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const num = (v) => { const n = parseFloat(v); return Number.isNaN(n) ? 0 : n; };
const addDias = (iso, d) => { const dt = new Date(iso + "T00:00:00"); dt.setDate(dt.getDate() + d); return dt.toISOString().slice(0, 10); };
const fechaTxt = (iso) => iso ? new Date(iso + "T00:00:00").toLocaleDateString("es-MX", { day: "numeric", month: "short" }) : "";

export default function DevengoPage() {
  const router = useRouter();
  const [contratos, setContratos] = useState([]);
  const [cargandoCat, setCargandoCat] = useState(true);
  const [contratoId, setContratoId] = useState("");

  const [servicios, setServicios] = useState([]);
  const [grupoSel, setGrupoSel] = useState("");
  const [filtro, setFiltro] = useState("");
  const [cargandoServ, setCargandoServ] = useState(false);

  // Semana del devengo
  const hoyLunes = useMemo(() => { const d = new Date(); const g = (d.getDay() + 6) % 7; d.setDate(d.getDate() - g); return d.toISOString().slice(0, 10); }, []);
  const [semanaInicio, setSemanaInicio] = useState(hoyLunes);
  const [esNd15, setEsNd15] = useState(false);
  const semanaFin = useMemo(() => addDias(semanaInicio, 6), [semanaInicio]);

  // cantidades capturadas: servicio_id -> cantidad (string)
  const [cant, setCant] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [acumulado, setAcumulado] = useState(null); // devengo pendiente total del contrato

  // Pestañas y resumen / facturación (Fase 3)
  const [modo, setModo] = useState("capturar"); // "capturar" | "resumen"
  const [detalle, setDetalle] = useState([]);           // todas las entregas del contrato
  const [facturasContrato, setFacturasContrato] = useState([]);
  const [facturaSel, setFacturaSel] = useState("");     // factura a la que se enlaza
  const [sel, setSel] = useState(new Set());            // entregas seleccionadas para enlazar
  const [accion, setAccion] = useState("");             // aviso de enlace

  const contratoSel = useMemo(() => contratos.find((c) => c.id === contratoId) || null, [contratos, contratoId]);

  const [esJefe, setEsJefe] = useState(false);
  const [sinAsignados, setSinAsignados] = useState(false);

  // 1) Contratos capturables = con catálogo (contrato_servicios) Y del propio
  //    jefe de servicio (jefe_proveedor). Cada quien ve solo lo suyo; Presupuesto
  //    ve todos los contratos que algún jefe tiene asignados.
  useEffect(() => {
    (async () => {
      setCargandoCat(true); setSinAsignados(false);
      // ¿quién soy? ¿jefe de servicio?
      const { data: { session } } = await supabase.auth.getSession();
      const email = (session?.user?.email || "").toLowerCase();
      const matricula = email.includes("@") ? email.split("@")[0] : email;
      let miJefeId = null;
      if (email) {
        const { data: js } = await supabase.from("jefes_servicio").select("id")
          .or(`email.eq.${email},matricula.eq.${matricula}`).eq("activo", true).limit(1);
        miJefeId = js?.[0]?.id || null;
      }
      setEsJefe(!!miJefeId);
      // proveedores permitidos
      const qp = supabase.from("jefe_proveedor").select("proveedor_id");
      const { data: jp } = miJefeId ? await qp.eq("jefe_id", miJefeId) : await qp;
      const provSet = new Set((jp || []).map((r) => r.proveedor_id));
      // contratos divididos (jefe_contrato): sobrescriben la regla por proveedor
      const { split, mios } = await cargarJefeContrato(miJefeId);
      const scope = { esJefe: !!miJefeId, prov: provSet, split, mios };

      // contratos con catálogo (paginado: PostgREST corta a 1000 filas)
      const ids = new Set();
      const PAGE = 1000;
      for (let desde = 0; ; desde += PAGE) {
        const { data, error } = await supabase.from("contrato_servicios")
          .select("contrato_id").range(desde, desde + PAGE - 1);
        if (error || !data || !data.length) break;
        for (const r of data) ids.add(r.contrato_id);
        if (data.length < PAGE) break;
      }
      const lista = [...ids];
      if (!lista.length) { setContratos([]); setCargandoCat(false); return; }
      const { data: cons } = await supabase.from("contratos")
        .select("id, numero_interno, adquisicion_servicio, vigencia_inicio, vigencia_fin, proveedor_id, proveedores ( razon_social )")
        .in("id", lista).order("numero_interno", { ascending: true });

      // filtra por la regla de bandeja (contrato dividido → su jefe; si no, por proveedor).
      // Respaldo: si no hay NINGUNA asignación en el sistema, Presupuesto ve todos.
      let filtrados = (cons || []).filter((c) => contratoVisible(scope, c.id, c.proveedor_id));
      if (!filtrados.length && !miJefeId && provSet.size === 0 && split.size === 0) filtrados = cons || [];
      setSinAsignados(!!miJefeId && filtrados.length === 0);
      setContratos(filtrados);
      setCargandoCat(false);
    })();
  }, []);

  // 2) Al elegir contrato: catálogo + devengo ya capturado de la semana + acumulado
  useEffect(() => {
    if (!contratoId) { setServicios([]); setCant({}); setAcumulado(null); return; }
    (async () => {
      setCargandoServ(true);
      const consulta = (cols) => supabase.from("contrato_servicios").select(cols)
        .eq("contrato_id", contratoId)
        .order("orden", { ascending: true, nullsFirst: false })
        .order("nombre_servicio", { ascending: true });
      let { data: servs, error } = await consulta("id, nombre_servicio, precio_unitario, grupo");
      if (error) ({ data: servs } = await consulta("id, nombre_servicio, precio_unitario"));
      setServicios(servs || []);
      setGrupoSel(""); setFiltro("");
      setCargandoServ(false);
      await cargarSemana(contratoId, semanaInicio, esNd15);
      await cargarAcumulado(contratoId);
      await cargarResumen(contratoId);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contratoId]);

  // Recargar cantidades al cambiar semana o tipo (ND15)
  useEffect(() => {
    if (contratoId) cargarSemana(contratoId, semanaInicio, esNd15);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semanaInicio, esNd15]);

  async function cargarSemana(cid, ini, nd15) {
    const { data } = await supabase.from("devengo_viveres")
      .select("servicio_id, cantidad")
      .eq("contrato_id", cid).eq("semana_inicio", ini).eq("es_nd15", nd15);
    const m = {};
    for (const r of data || []) m[r.servicio_id] = String(r.cantidad);
    setCant(m);
  }

  async function cargarAcumulado(cid) {
    const { data } = await supabase.from("devengo_viveres_mensual")
      .select("devengo_pendiente").eq("contrato_id", cid);
    setAcumulado((data || []).reduce((t, r) => t + num(r.devengo_pendiente), 0));
  }

  // Resumen: todas las entregas del contrato + las facturas para enlazar
  async function cargarResumen(cid) {
    const [{ data: det }, { data: facs }] = await Promise.all([
      supabase.from("devengo_viveres")
        .select("id, semana_inicio, semana_fin, es_nd15, cantidad, precio_unitario, costo, factura_id, contrato_servicios ( nombre_servicio, grupo ), facturas ( folio_ingreso, folio_proveedor )")
        .eq("contrato_id", cid).order("semana_inicio", { ascending: true }),
      supabase.from("facturas")
        .select("id, folio_ingreso, folio_proveedor, importe_factura, fecha_factura")
        .eq("contrato_id", cid).order("fecha_factura", { ascending: false }),
    ]);
    setDetalle(det || []); setFacturasContrato(facs || []); setSel(new Set());
  }

  async function enlazar() {
    if (!facturaSel || sel.size === 0) { setAccion("Elige una factura y al menos una entrega."); return; }
    const { error } = await supabase.from("devengo_viveres").update({ factura_id: facturaSel }).in("id", [...sel]);
    if (error) { setAccion("No se pudo enlazar: " + error.message); return; }
    setAccion(`${sel.size} entrega(s) enlazadas a la factura.`);
    await cargarResumen(contratoId); await cargarAcumulado(contratoId);
  }

  async function desenlazar(id) {
    const { error } = await supabase.from("devengo_viveres").update({ factura_id: null }).eq("id", id);
    if (error) { setAccion("No se pudo desenlazar: " + error.message); return; }
    await cargarResumen(contratoId); await cargarAcumulado(contratoId);
  }

  // Totales del resumen
  const resumen = useMemo(() => {
    let dev = 0, pend = 0, fact = 0;
    for (const d of detalle) { const c = num(d.costo); dev += c; if (d.factura_id) fact += c; else pend += c; }
    return { dev, pend, fact };
  }, [detalle]);
  const pendientes = useMemo(() => detalle.filter((d) => !d.factura_id), [detalle]);
  const ligadasAFactura = useMemo(() => detalle.filter((d) => d.factura_id === facturaSel), [detalle, facturaSel]);
  const sumaSel = useMemo(() => pendientes.filter((d) => sel.has(d.id)).reduce((t, d) => t + num(d.costo), 0), [pendientes, sel]);
  const facSelObj = useMemo(() => facturasContrato.find((f) => f.id === facturaSel), [facturasContrato, facturaSel]);

  const grupos = useMemo(() => {
    const set = [];
    for (const s of servicios) if (s.grupo && !set.includes(s.grupo)) set.push(s.grupo);
    return set;
  }, [servicios]);

  const serviciosFiltrados = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    return servicios.filter((s) =>
      (!grupoSel || s.grupo === grupoSel) &&
      (!f || s.nombre_servicio.toLowerCase().includes(f)));
  }, [servicios, filtro, grupoSel]);

  const totalSemana = useMemo(() =>
    servicios.reduce((t, s) => t + num(cant[s.id]) * num(s.precio_unitario), 0),
    [servicios, cant]);
  const renglonesConCantidad = useMemo(() =>
    servicios.filter((s) => num(cant[s.id]) > 0).length, [servicios, cant]);

  async function guardar() {
    if (!contratoId) { setMensaje("Elige un contrato."); return; }
    setGuardando(true); setMensaje("");
    const anio = new Date(semanaInicio + "T00:00:00").getFullYear();
    const upserts = [], borrar = [];
    for (const s of servicios) {
      const c = num(cant[s.id]);
      if (c > 0) {
        upserts.push({
          contrato_id: contratoId, servicio_id: s.id, anio,
          semana_inicio: semanaInicio, semana_fin: semanaFin, es_nd15: esNd15,
          cantidad: c, precio_unitario: num(s.precio_unitario),
        });
      } else {
        borrar.push(s.id); // sin cantidad: quitar si existía
      }
    }
    let err = null;
    if (upserts.length) {
      const { error } = await supabase.from("devengo_viveres")
        .upsert(upserts, { onConflict: "contrato_id,servicio_id,semana_inicio,es_nd15" });
      err = error;
    }
    if (!err && borrar.length) {
      await supabase.from("devengo_viveres").delete()
        .eq("contrato_id", contratoId).eq("semana_inicio", semanaInicio).eq("es_nd15", esNd15)
        .in("servicio_id", borrar);
    }
    setGuardando(false);
    if (err) { setMensaje("No se pudo guardar: " + err.message); return; }
    setMensaje(`Guardado · ${upserts.length} producto(s) · ${money(totalSemana)} esta semana.`);
    await cargarAcumulado(contratoId);
    await cargarResumen(contratoId);
  }

  const card = { background: "#fff", border: "1px solid #e4ebe7", borderRadius: 12, padding: 16, marginBottom: 14 };
  const th = { textAlign: "left", fontSize: 12, color: "#6b776f", padding: "6px 8px", borderBottom: "1px solid #e4ebe7" };
  const td = { padding: "5px 8px", borderBottom: "1px solid #f0f3f1", fontSize: 13 };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
        <button onClick={() => router.back()} style={{ border: "1px solid #cfe0d6", background: "#fff", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>← Regresar</button>
        <h1 style={{ fontSize: 20, margin: 0 }}>Devengo de víveres</h1>
      </div>
      <p style={{ color: "#6b776f", fontSize: 13, marginTop: 4 }}>
        Captura por semana lo que entregó el proveedor. <strong>cantidad × precio = devengo</strong>. Mientras no tenga factura, cuenta como devengo pendiente.
      </p>

      <div style={card}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-end" }}>
          <label style={{ fontSize: 13 }}>
            <div style={{ color: "#6b776f", marginBottom: 3 }}>Contrato</div>
            <select value={contratoId} onChange={(e) => setContratoId(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cfe0d6", minWidth: 340, fontSize: 13 }}>
              <option value="">{cargandoCat ? "Cargando…" : "Elige un contrato…"}</option>
              {contratos.map((c) => (
                <option key={c.id} value={c.id}>{c.numero_interno} — {c.proveedores?.razon_social || c.adquisicion_servicio}</option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 13 }}>
            <div style={{ color: "#6b776f", marginBottom: 3 }}>Semana (inicio)</div>
            <input type="date" value={semanaInicio} onChange={(e) => setSemanaInicio(e.target.value)} style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cfe0d6", fontSize: 13 }} />
          </label>
          <div style={{ fontSize: 13, color: "#6b776f" }}>al <strong style={{ color: "#1c2521" }}>{fechaTxt(semanaFin)}</strong></div>
          <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={esNd15} onChange={(e) => setEsNd15(e.target.checked)} />
            Entrega de quincena (ND15)
          </label>
        </div>
        {sinAsignados && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: "#b7791f", background: "#fff8e6", border: "1px solid #f0e2bd", borderRadius: 8, padding: "8px 10px" }}>
            No tienes contratos asignados. Pide a Presupuesto que te asigne tus proveedores en <strong>Catálogos</strong> para capturar tu devengo.
          </div>
        )}
        {contratoSel && (
          <div style={{ marginTop: 10, fontSize: 12.5, color: "#6b776f" }}>
            Vigencia {fechaTxt(contratoSel.vigencia_inicio)} al {fechaTxt(contratoSel.vigencia_fin)}
            {acumulado != null && <> · Devengo pendiente del contrato: <strong style={{ color: "#6d28d9" }}>{money(acumulado)}</strong></>}
          </div>
        )}
      </div>

      {contratoId && (
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {[["capturar", "✍️ Capturar"], ["resumen", "📋 Resumen y facturar"]].map(([k, t]) => (
            <button key={k} onClick={() => setModo(k)}
              style={{ border: "1px solid " + (modo === k ? "#0e6b44" : "#cfe0d6"), background: modo === k ? "#0e6b44" : "#fff", color: modo === k ? "#fff" : "#1c2521", borderRadius: 8, padding: "8px 16px", fontSize: 13.5, fontWeight: modo === k ? 700 : 400, cursor: "pointer" }}>
              {t}
            </button>
          ))}
        </div>
      )}

      {contratoId && modo === "capturar" && (
        <div style={card}>
          {grupos.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
              {["", ...grupos].map((g) => {
                const n = g ? servicios.filter((s) => s.grupo === g).length : servicios.length;
                const activo = grupoSel === g;
                return (
                  <button key={g || "todos"} onClick={() => setGrupoSel(g)}
                    style={{ border: "1px solid " + (activo ? "#0e6b44" : "#cfe0d6"), background: activo ? "#0e6b44" : "#fff", color: activo ? "#fff" : "#1c2521", borderRadius: 999, padding: "5px 12px", fontSize: 12.5, cursor: "pointer" }}>
                    {g || "Todos"} <span style={{ opacity: 0.7 }}>({n})</span>
                  </button>
                );
              })}
            </div>
          )}
          <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar producto…"
            style={{ width: "100%", maxWidth: 360, padding: "8px 10px", borderRadius: 8, border: "1px solid #cfe0d6", marginBottom: 10, fontSize: 13 }} />

          {cargandoServ ? <p>Cargando catálogo…</p> : (
            <div style={{ maxHeight: 460, overflowY: "auto", border: "1px solid #eef2f0", borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead style={{ position: "sticky", top: 0, background: "#f6faf8" }}>
                  <tr>
                    <th style={th}>Producto</th>
                    <th style={{ ...th, textAlign: "right", width: 100 }}>Precio</th>
                    <th style={{ ...th, width: 110 }}>Cantidad</th>
                    <th style={{ ...th, textAlign: "right", width: 120 }}>Costo</th>
                  </tr>
                </thead>
                <tbody>
                  {serviciosFiltrados.map((s) => {
                    const c = num(cant[s.id]);
                    return (
                      <tr key={s.id} style={c > 0 ? { background: "#f3fbf6" } : {}}>
                        <td style={td}>{s.nombre_servicio}</td>
                        <td style={{ ...td, textAlign: "right", color: "#6b776f" }}>{money(s.precio_unitario)}</td>
                        <td style={td}>
                          <input type="number" min="0" step="any" value={cant[s.id] ?? ""}
                            onChange={(e) => setCant((m) => ({ ...m, [s.id]: e.target.value }))}
                            style={{ width: 90, padding: "5px 7px", borderRadius: 6, border: "1px solid #cfe0d6", fontSize: 13 }} />
                        </td>
                        <td style={{ ...td, textAlign: "right", fontWeight: c > 0 ? 700 : 400 }}>{c > 0 ? money(c * num(s.precio_unitario)) : "—"}</td>
                      </tr>
                    );
                  })}
                  {serviciosFiltrados.length === 0 && <tr><td style={td} colSpan={4}>Sin productos para este filtro.</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, flexWrap: "wrap", gap: 10 }}>
            <div style={{ fontSize: 14 }}>
              <strong>{renglonesConCantidad}</strong> producto(s) · Devengo de la semana: <strong style={{ color: "#0e6b44" }}>{money(totalSemana)}</strong>
            </div>
            <button onClick={guardar} disabled={guardando}
              style={{ background: "#0e6b44", color: "#fff", border: "none", borderRadius: 8, padding: "9px 20px", fontSize: 14, cursor: guardando ? "default" : "pointer", opacity: guardando ? 0.6 : 1 }}>
              {guardando ? "Guardando…" : "Guardar devengo de la semana"}
            </button>
          </div>
          {mensaje && <div style={{ marginTop: 8, fontSize: 13, color: mensaje.startsWith("No se pudo") ? "var(--rojo,#c0392b)" : "#0e6b44" }}>{mensaje}</div>}
        </div>
      )}

      {contratoId && modo === "resumen" && (
        <>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            {[["Devengado total", resumen.dev, "#0e6b44"], ["Pendiente de facturar", resumen.pend, "#6d28d9"], ["Ya facturado", resumen.fact, "#2563eb"]].map(([t, v, color]) => (
              <div key={t} style={{ ...card, flex: 1, minWidth: 180, marginBottom: 0 }}>
                <div style={{ fontSize: 12, color: "#6b776f" }}>{t}</div>
                <div style={{ fontSize: 22, fontWeight: 700, color }}>{money(v)}</div>
              </div>
            ))}
          </div>

          <div style={card}>
            <h3 style={{ margin: "0 0 4px", fontSize: 15 }}>Enlazar entregas a una factura</h3>
            <p style={{ color: "#6b776f", fontSize: 12.5, marginTop: 0 }}>
              Cuando llega la factura, marca qué entregas cubre: dejan de ser devengo y pasan a gasto facturado.
            </p>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
              <select value={facturaSel} onChange={(e) => { setFacturaSel(e.target.value); setSel(new Set()); }}
                style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #cfe0d6", minWidth: 320, fontSize: 13 }}>
                <option value="">Elige la factura…</option>
                {facturasContrato.map((f) => (
                  <option key={f.id} value={f.id}>{f.folio_ingreso} · {f.folio_proveedor || "s/folio prov"} · {money(f.importe_factura)}</option>
                ))}
              </select>
              <button onClick={enlazar} disabled={!facturaSel || sel.size === 0}
                style={{ background: "#0e6b44", color: "#fff", border: "none", borderRadius: 8, padding: "8px 16px", fontSize: 13.5, cursor: (!facturaSel || sel.size === 0) ? "default" : "pointer", opacity: (!facturaSel || sel.size === 0) ? 0.5 : 1 }}>
                Enlazar {sel.size > 0 ? `(${sel.size})` : ""}
              </button>
              {facSelObj && <span style={{ fontSize: 12.5, color: "#6b776f" }}>Seleccionado: <strong>{money(sumaSel)}</strong> · factura <strong>{money(facSelObj.importe_factura)}</strong></span>}
            </div>

            {facturaSel ? (
              <>
                <div style={{ fontSize: 12.5, color: "#6b776f", marginBottom: 4 }}>Entregas pendientes (marca las que cubre esta factura):</div>
                <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid #eef2f0", borderRadius: 8, marginBottom: 10 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <tbody>
                      {pendientes.map((d) => (
                        <tr key={d.id}>
                          <td style={{ ...td, width: 30 }}><input type="checkbox" checked={sel.has(d.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(d.id); else n.delete(d.id); return n; })} /></td>
                          <td style={td}>{d.contrato_servicios?.nombre_servicio}</td>
                          <td style={{ ...td, color: "#6b776f" }}>{fechaTxt(d.semana_inicio)}{d.es_nd15 ? " (ND15)" : ""}</td>
                          <td style={{ ...td, textAlign: "right" }}>{num(d.cantidad)}</td>
                          <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{money(d.costo)}</td>
                        </tr>
                      ))}
                      {pendientes.length === 0 && <tr><td style={td} colSpan={5}>No hay entregas pendientes.</td></tr>}
                    </tbody>
                  </table>
                </div>
                {ligadasAFactura.length > 0 && (
                  <div style={{ fontSize: 12.5, color: "#6b776f" }}>Ya enlazadas a esta factura:
                    <div style={{ marginTop: 4 }}>
                      {ligadasAFactura.map((d) => (
                        <div key={d.id} style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
                          <span>{d.contrato_servicios?.nombre_servicio} · {fechaTxt(d.semana_inicio)} · {money(d.costo)}</span>
                          <button onClick={() => desenlazar(d.id)} style={{ border: "none", background: "transparent", color: "#c0392b", cursor: "pointer", fontSize: 12 }}>Quitar</button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : <div style={{ fontSize: 12.5, color: "#6b776f" }}>Elige una factura para enlazar sus entregas.</div>}
            {accion && <div style={{ marginTop: 8, fontSize: 13, color: accion.startsWith("No se pudo") ? "#c0392b" : "#0e6b44" }}>{accion}</div>}
          </div>

          <div style={card}>
            <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>Detalle del devengo ({detalle.length} entregas)</h3>
            <div style={{ maxHeight: 420, overflowY: "auto", border: "1px solid #eef2f0", borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead style={{ position: "sticky", top: 0, background: "#f6faf8" }}>
                  <tr>
                    <th style={th}>Producto</th>
                    {grupos.length > 0 && <th style={th}>Grupo</th>}
                    <th style={th}>Semana</th>
                    <th style={{ ...th, textAlign: "right" }}>Cant.</th>
                    <th style={{ ...th, textAlign: "right" }}>Costo</th>
                    <th style={th}>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {detalle.map((d) => (
                    <tr key={d.id}>
                      <td style={td}>{d.contrato_servicios?.nombre_servicio}</td>
                      {grupos.length > 0 && <td style={{ ...td, color: "#6b776f" }}>{d.contrato_servicios?.grupo || ""}</td>}
                      <td style={{ ...td, color: "#6b776f" }}>{fechaTxt(d.semana_inicio)}{d.es_nd15 ? " (ND15)" : ""}</td>
                      <td style={{ ...td, textAlign: "right" }}>{num(d.cantidad)}</td>
                      <td style={{ ...td, textAlign: "right", fontWeight: 600 }}>{money(d.costo)}</td>
                      <td style={td}>{d.factura_id ? <span style={{ color: "#2563eb" }}>Facturado · {d.facturas?.folio_ingreso || "✓"}</span> : <span style={{ color: "#6d28d9" }}>Pendiente</span>}</td>
                    </tr>
                  ))}
                  {detalle.length === 0 && <tr><td style={td} colSpan={6}>Aún no hay devengo capturado para este contrato.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
