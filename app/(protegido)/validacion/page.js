"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import { siguienteFolioSerie, FOLIO_PENDIENTE } from "../../../lib/folios";
import { cargarJefeContrato } from "../../../lib/bandejaScope";
import Icon from "../../components/Icon";

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const hoy = () => new Date().toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" });

export default function ValidacionServicioPage() {
  const [jefes, setJefes] = useState([]);
  const [jefeId, setJefeId] = useState("");
  const [asignados, setAsignados] = useState(null); // set de proveedor_id del jefe (null = sin cargar)
  const [divididos, setDivididos] = useState({ split: new Set(), mios: new Set() }); // contratos divididos (jefe_contrato)
  const [facturas, setFacturas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [fProv, setFProv] = useState("");
  const [sel, setSel] = useState({});         // facturaId -> bool
  const [dictamen, setDictamen] = useState("cumplimiento");
  const [motivo, setMotivo] = useState("");
  const [oficio, setOficio] = useState(null); // { jefe, dictamen, motivo, filas, folio }
  const [guardando, setGuardando] = useState(false);
  const [avisoNoConfirmado, setAvisoNoConfirmado] = useState(false); // imprimió borrador sin confirmar
  const [esJefeSesion, setEsJefeSesion] = useState(false); // el usuario logueado ES un jefe (bloquea a él)
  const [deepHecho, setDeepHecho] = useState(false); // reimpresión por enlace ?accion=oficio&id=
  const [deepOrigenId, setDeepOrigenId] = useState(null); // factura de origen para "Volver"
  const [detAbierto, setDetAbierto] = useState(null);   // factura con su detalle de servicios desplegado
  const [detData, setDetData] = useState({});           // factura_id -> filas | "load"
  const [vista, setVista] = useState("pendientes");      // 'pendientes' | 'todas'
  const [validadas, setValidadas] = useState(null);      // facturas ya validadas por este jefe (con su oficio)
  const router = useRouter();

  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      const email = (session?.user?.email || "").toLowerCase();
      const [rJ, rF] = await Promise.all([
        supabase.from("jefes_servicio").select("id, nombre, jefatura, cargo, email, matricula, codigo").eq("activo", true).order("nombre"),
        supabase.from("facturas")
          .select("id, folio_ingreso, folio_proveedor, importe_factura, periodo_inicio, periodo_fin, proveedor_id, contrato_id, estatus_firmas, ce_destino, contratos ( numero_interno, adquisicion_servicio, administrador_contrato ), proveedores ( razon_social ), capitulos ( nombre )")
          .eq("estatus_firmas", "envio_firmas_servicio"),
      ]);
      if (rJ.error) setMensaje("No pude cargar jefes: " + rJ.error.message + " (¿ya corriste sigaf_jefes_servicio.sql?)");
      const lista = rJ.data || [];
      setJefes(lista);
      setFacturas(rF.data || []);
      // Si quien inició sesión es un jefe (por correo o matrícula), se bloquea a su vista.
      const matricula = email.includes("@") ? email.split("@")[0] : email;
      const mio = lista.find((j) =>
        (j.email && j.email.toLowerCase() === email) ||
        (j.matricula && String(j.matricula).toLowerCase() === matricula));
      if (mio) { setJefeId(mio.id); setEsJefeSesion(true); }
      setCargando(false);
    })();
  }, []);

  // al elegir jefe, cargar sus proveedores asignados
  useEffect(() => {
    if (!jefeId) { setAsignados(null); setDivididos({ split: new Set(), mios: new Set() }); return; }
    (async () => {
      const { data } = await supabase.from("jefe_proveedor").select("proveedor_id").eq("jefe_id", jefeId);
      setAsignados(new Set((data || []).map((r) => r.proveedor_id)));
      setDivididos(await cargarJefeContrato(jefeId));
    })();
  }, [jefeId]);

  // Facturas YA validadas por este jefe (con el oficio que usaron), para el apartado "Todas".
  useEffect(() => {
    if (!jefeId) { setValidadas(null); return; }
    (async () => {
      const { data, error } = await supabase
        .from("validaciones_servicio")
        .select("factura_id, dictamen, motivo, oficio_folio, created_at, facturas ( id, folio_ingreso, folio_proveedor, importe_factura, periodo_inicio, periodo_fin, proveedor_id, estatus_firmas, contratos ( numero_interno, adquisicion_servicio, administrador_contrato ), proveedores ( razon_social ) )")
        .eq("jefe_id", jefeId)
        .order("created_at", { ascending: false });
      if (error) { setValidadas([]); return; }
      setValidadas((data || [])
        .filter((v) => v.facturas)
        .map((v) => ({ ...v.facturas, _val: { dictamen: v.dictamen, motivo: v.motivo, oficio_folio: v.oficio_folio, created_at: v.created_at } })));
    })();
  }, [jefeId]);

  const jefe = useMemo(() => jefes.find((j) => j.id === jefeId), [jefes, jefeId]);
  const sinAsignacion = jefeId && asignados && asignados.size === 0;

  // Enlace desde el detalle: /validacion?accion=oficio&id=<facturaId> → reimprime el oficio al Adm de Contrato de esa factura.
  useEffect(() => {
    if (deepHecho || cargando || !jefes.length) return;
    const q = new URLSearchParams(window.location.search);
    if (q.get("accion") !== "oficio") return;
    const id = q.get("id");
    if (!id) return;
    setDeepHecho(true);
    setDeepOrigenId(id);
    (async () => {
      const [rVal, rFac] = await Promise.all([
        supabase.from("validaciones_servicio").select("dictamen, motivo, oficio_folio, jefe_id").eq("factura_id", id).maybeSingle(),
        supabase.from("facturas").select("id, folio_ingreso, folio_proveedor, importe_factura, periodo_inicio, periodo_fin, proveedor_id, contratos ( numero_interno, adquisicion_servicio, administrador_contrato ), proveedores ( razon_social )").eq("id", id).maybeSingle(),
      ]);
      const fac = rFac.data;
      if (!fac) { setMensaje("No se encontró la factura del enlace."); return; }
      const val = rVal.data;
      // El oficio al Adm de Contrato lo genera ÚNICAMENTE el servicio: solo se reimprime si ya existe.
      if (!val) { setMensaje("Esta factura aún no tiene oficio del servicio (el jefe de servicio debe generarlo primero)."); return; }
      let jefeObj = val.jefe_id ? jefes.find((j) => j.id === val.jefe_id) : null;
      if (!jefeObj) {
        const { data: jp } = await supabase.from("jefe_proveedor").select("jefe_id").eq("proveedor_id", fac.proveedor_id).limit(1);
        if (jp?.[0]) jefeObj = jefes.find((j) => j.id === jp[0].jefe_id) || null;
      }
      const folio = val.oficio_folio || "SIN FOLIO";
      if (val.jefe_id) setJefeId(val.jefe_id);
      // Reimprimir el oficio COMPLETO: todas las facturas que comparten ese folio.
      const filas = await facturasDeOficio(val.oficio_folio, [fac]);
      setOficio({ jefe: jefeObj, dictamen: val.dictamen, motivo: val.motivo || "", filas, folio, reimpresion: true });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando, jefes, deepHecho]);

  // ¿Este jefe es la Jefatura de Abastecimiento (Lic. Juan Ramón)? Recibe las CE
  // que Presupuesto le haya dirigido (ce_destino='abastecimiento').
  const esAbasto = /abast/i.test(jefe?.jefatura || "");
  const pendientes = useMemo(() => {
    const esCE = (f) => (f.capitulos?.nombre || "") === "Compra Emergente";
    const visible = (f) => {
      if (esCE(f)) return f.ce_destino === "abastecimiento" && esAbasto; // CE solo si va a Abasto y este jefe ES Abasto
      // Contrato dividido (jefe_contrato): solo lo ve el jefe dueño, sin importar el proveedor
      if (divididos.split.has(f.contrato_id)) return divididos.mios.has(f.contrato_id);
      if (asignados && asignados.size > 0) return asignados.has(f.proveedor_id); // no-CE: por proveedor asignado
      return true; // sin asignación: todas las no-CE
    };
    let base = facturas.filter(visible);
    const q = busqueda.trim().toLowerCase();
    const pv = fProv.trim().toLowerCase();
    return base.filter((f) => {
      if (pv && !(f.proveedores?.razon_social || "").toLowerCase().includes(pv)) return false;
      if (q) {
        const blob = `${f.folio_ingreso} ${f.folio_proveedor} ${f.proveedores?.razon_social ?? ""} ${f.contratos?.numero_interno ?? ""}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    });
  }, [facturas, jefeId, asignados, divididos, busqueda, fProv, esAbasto]);

  // "Todas las enviadas": pendientes (⏳) + validadas (✓/✗), con su oficio.
  const todas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const pv = fProv.trim().toLowerCase();
    const pasa = (f) => {
      if (pv && !(f.proveedores?.razon_social || "").toLowerCase().includes(pv)) return false;
      if (q) {
        const blob = `${f.folio_ingreso} ${f.folio_proveedor} ${f.proveedores?.razon_social ?? ""} ${f.contratos?.numero_interno ?? ""} ${f._val?.oficio_folio ?? ""}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    };
    const pend = pendientes.map((f) => ({ ...f, _estado: "pendiente" }));
    const idsP = new Set(pend.map((f) => f.id));
    const val = (validadas || []).filter((f) => !idsP.has(f.id)).map((f) => ({ ...f, _estado: "validada" }));
    return [...pend, ...val].filter(pasa);
  }, [pendientes, validadas, busqueda, fProv]);

  // Facturas que comparten un mismo folio de oficio (para reimprimir el oficio
  // COMPLETO, con todas sus facturas — no solo la que se abrió).
  const facturasDeOficio = async (oficioFolio, respaldo) => {
    if (!oficioFolio) return respaldo;
    const { data } = await supabase.from("validaciones_servicio")
      .select("facturas ( id, folio_ingreso, folio_proveedor, importe_factura, periodo_inicio, periodo_fin, proveedor_id, contrato_id, contratos ( numero_interno, adquisicion_servicio, administrador_contrato ), proveedores ( razon_social ), capitulos ( nombre ) )")
      .eq("oficio_folio", oficioFolio);
    const fs = (data || []).map((r) => r.facturas).filter(Boolean);
    return fs.length ? fs : respaldo;
  };

  // Reimprimir el oficio/acuse con el que se dictaminó una factura.
  const verOficioValidacion = async (f) => {
    if (!f._val) return;
    const filas = await facturasDeOficio(f._val.oficio_folio, [f]);
    const base = { jefe, dictamen: f._val.dictamen, motivo: f._val.motivo || "", filas, folio: f._val.oficio_folio, reimpresion: true };
    setOficio(f._val.dictamen === "devolucion" ? { ...base, tipoDoc: "devolucion_solicitud" } : base);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const proveedores = useMemo(() => [...new Set(pendientes.map((f) => f.proveedores?.razon_social).filter(Boolean))].sort(), [pendientes]);
  const seleccionadas = useMemo(() => pendientes.filter((f) => sel[f.id]), [pendientes, sel]);
  // Candado: un oficio = un solo contrato. La clave del contrato agrupa la selección.
  // Compra Emergente se agrupa como una sola llave "CE" (no lleva Adm de Contrato,
  // así que varias CE pueden ir juntas en una remisión a Finanzas).
  const esCEf = (f) => (f?.capitulos?.nombre || "") === "Compra Emergente";
  const contratoKey = (f) => esCEf(f) ? "CE" : (f?.contrato_id ?? f?.contratos?.numero_interno ?? null);
  const contratoLabel = (f) => esCEf(f) ? "Compra Emergente" : (f?.contratos?.numero_interno ?? "(sin contrato)");
  // Contrato "activo": el de la primera factura seleccionada (si hay selección).
  const contratoActivo = useMemo(() => {
    const first = pendientes.find((f) => sel[f.id]);
    return first ? contratoKey(first) : null;
  }, [pendientes, sel]);
  // Grupo sobre el que actúa "seleccionar todas": el contrato activo, o el del primer renglón.
  const grupoContrato = contratoActivo != null ? contratoActivo : (pendientes[0] ? contratoKey(pendientes[0]) : null);
  const grupo = useMemo(() => pendientes.filter((f) => contratoKey(f) === grupoContrato), [pendientes, grupoContrato]);
  const bloqueada = (f) => contratoActivo != null && contratoKey(f) !== contratoActivo; // de otro contrato → no seleccionable
  const toggle = (id) => setSel((p) => ({ ...p, [id]: !p[id] }));
  const toggleTodas = () => { const all = grupo.length > 0 && grupo.every((f) => sel[f.id]); const n = { ...sel }; grupo.forEach((f) => (n[f.id] = !all)); setSel(n); };
  const verDetalle = async (f) => {
    if (detAbierto === f.id) { setDetAbierto(null); return; }
    setDetAbierto(f.id);
    if (detData[f.id] == null) {
      setDetData((p) => ({ ...p, [f.id]: "load" }));
      const { data } = await supabase.from("factura_detalle").select("cantidad, contrato_servicios ( nombre_servicio, precio_unitario )").eq("factura_id", f.id);
      const filas = (data || []).map((d) => { const pr = Number(d.contrato_servicios?.precio_unitario) || 0; const c = Number(d.cantidad) || 0; return { nombre: d.contrato_servicios?.nombre_servicio || "—", cant: c, precio: pr, importe: c * pr }; });
      setDetData((prev) => ({ ...prev, [f.id]: filas }));
    }
  };

  const generar = () => {
    if (!jefeId) { setMensaje("Elige el jefe de servicio."); return; }
    if (!seleccionadas.length) { setMensaje("Selecciona al menos una factura."); return; }
    if ((dictamen === "incumplimiento" || dictamen === "devolucion") && !motivo.trim()) { setMensaje("Captura el motivo."); return; }
    // Candado: un oficio no puede mezclar contratos (va dirigido a un solo Administrador del Contrato).
    const contratos = new Set(seleccionadas.map(contratoKey));
    if (contratos.size > 1) {
      setMensaje("Un oficio no puede mezclar contratos. Selecciona facturas de un solo contrato y genera un oficio por cada uno.");
      return;
    }
    setMensaje("");
    if (dictamen === "devolucion") {
      // El folio consecutivo se pide al guardar (no se gastan números en borradores).
      setOficio({ jefe, dictamen: "devolucion", motivo, filas: seleccionadas, folio: FOLIO_PENDIENTE, serie: "ACU-DEV", tipoDoc: "devolucion_solicitud" });
      return;
    }
    setOficio({ jefe, dictamen, motivo, filas: seleccionadas, folio: FOLIO_PENDIENTE, serie: dictamen === "cumplimiento" ? "OF-CUM" : "OF-INC" });
  };
  // Folio definitivo: lo asigna el MINUTARIO con el código (Centro de Costos) del
  // servicio que emite → 010102/{codigo}/JF####/año. Si el jefe no tiene código,
  // usa la numeración anterior (OF-CUM/OF-INC/ACU-DEV) para no romper.
  const asignarFolio = async () => {
    let folio;
    const codigo = jefe?.codigo;
    if (codigo) {
      const asunto = { "OF-CUM": "Dictamen de cumplimiento del servicio", "OF-INC": "Dictamen de incumplimiento del servicio", "ACU-DEV": "Solicitud de devolución al proveedor" }[oficio.serie] || "Oficio de validación del servicio";
      const origen = { "OF-CUM": "cumplimiento", "OF-INC": "incumplimiento", "ACU-DEV": "devolucion_servicio" }[oficio.serie] || "validacion";
      const nFac = (oficio.filas || []).length;
      const { data, error } = await supabase.rpc("fn_minutario_tomar", {
        p_oficina: jefe?.jefatura || "Servicio", p_destinatario: "Oficina de Presupuesto HGZ No. 2",
        p_area: "Presupuesto", p_asunto: `${asunto}${nFac ? ` · ${nFac} factura(s)` : ""}`,
        p_origen: origen, p_referencia: nFac ? `${nFac} factura(s)` : null, p_elaboro: jefe?.nombre || null,
        p_codigo: codigo, p_prefijo: "JF",
      });
      if (error) throw new Error(/fn_minutario_tomar|function|does not exist/i.test(error.message) ? "Falta el minutario: corre las migraciones 113 a 116." : error.message);
      folio = (Array.isArray(data) ? data[0] : data)?.folio;
    } else {
      folio = await siguienteFolioSerie(oficio.serie);
    }
    flushSync(() => setOficio((o) => o && { ...o, folio }));
    return folio;
  };

  const confirmar = async (imprimir = false) => {
    setGuardando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Sesión no iniciada.");
      const ids0 = oficio.filas.map((f) => f.id);
      // --- Solicitud de DEVOLUCIÓN al proveedor: se guarda en validaciones_servicio
      // (que el jefe SÍ puede escribir); el trigger marca dev_solicitada en la factura. ---
      if (oficio.tipoDoc === "devolucion_solicitud") {
        const folio = await asignarFolio();
        const rows = ids0.map((id) => ({ factura_id: id, jefe_id: jefeId, dictamen: "devolucion", motivo: oficio.motivo || null, oficio_folio: folio }));
        const { error: eDev } = await supabase.from("validaciones_servicio").upsert(rows, { onConflict: "factura_id" });
        if (eDev) throw new Error(eDev.message);
        setFacturas((prev) => prev.filter((f) => !ids0.includes(f.id)));
        if (imprimir) window.print();
        setSel({}); setOficio(null); setMotivo(""); setAvisoNoConfirmado(false);
        setMensaje(`Solicitud de devolución ${folio} registrada · ${ids0.length} factura(s) regresada(s) a Presupuesto.`);
        setGuardando(false); return;
      }
      const folio = await asignarFolio();
      const rows = oficio.filas.map((f) => ({ factura_id: f.id, jefe_id: jefeId, dictamen: oficio.dictamen, motivo: oficio.motivo || null, oficio_folio: folio }));
      const { error: e1 } = await supabase.from("validaciones_servicio").upsert(rows, { onConflict: "factura_id" });
      if (e1) throw new Error(e1.message);
      // cumplimiento => avanza firmas a autorizada_servicio
      const nuevoFirmas = oficio.dictamen === "cumplimiento" ? "autorizada_servicio" : "pendiente";
      const ids = oficio.filas.map((f) => f.id);
      const fallas = [];
      for (let i = 0; i < ids.length; i += 25) {
        const lote = ids.slice(i, i + 25);
        const res = await Promise.all(lote.map((id) => supabase.from("facturas").update({ estatus_firmas: nuevoFirmas }).eq("id", id)));
        res.forEach((r, k) => { if (r.error) fallas.push(`${oficio.filas.find((f) => f.id === lote[k])?.folio_proveedor || lote[k]}: ${r.error.message}`); });
      }
      setFacturas((prev) => prev.filter((f) => !ids.includes(f.id)));
      if (imprimir) window.print();
      setSel({}); setOficio(null); setMotivo(""); setAvisoNoConfirmado(false);
      setMensaje(`Oficio ${folio} registrado · ${ids.length} factura(s) ${oficio.dictamen === "cumplimiento" ? "validadas (cumplimiento)" : "marcadas por incumplimiento"}.`
        + (fallas.length ? ` — No se pudo actualizar el estatus de ${fallas.length}: ${fallas.join(" · ")}` : ""));
    } catch (e) { setMensaje("No se pudo guardar: " + e.message); }
    setGuardando(false);
  };

  if (cargando) return <p style={{ padding: 8 }}>Cargando…</p>;

  const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px" };
  const inp = { padding: "9px 12px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 14 };
  const th = { textAlign: "left", fontSize: 12, color: "var(--texto-suave)", padding: "8px 10px", borderBottom: "1px solid var(--borde)", whiteSpace: "nowrap" };
  const td = { padding: "8px 10px", borderBottom: "1px solid var(--borde)", fontSize: 13 };

  // ---- ACUSE de solicitud de DEVOLUCIÓN al proveedor (imprimible) ----
  if (oficio && oficio.tipoDoc === "devolucion_solicitud") {
    const totD = oficio.filas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
    const tblH = { textAlign: "left", fontSize: 12, padding: "8px 12px", borderBottom: "2px solid #333", textTransform: "uppercase", letterSpacing: 0.4, color: "#333" };
    const tblD = { padding: "8px 12px", borderBottom: "1px solid #ddd", fontSize: 13 };
    return (
      <div>
        <div className="no-print" style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
          <button className="boton secundario" onClick={() => { setOficio(null); setAvisoNoConfirmado(false); }}>← Volver</button>
          {oficio.reimpresion ? (
            <button className="boton secundario" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
          ) : (
            <>
              <button className="boton" onClick={() => confirmar(true)} disabled={guardando}>{guardando ? "Guardando…" : <><Icon name="imprimir" size={14} /> Imprimir y enviar a Presupuesto</>}</button>
              <button className="boton secundario" onClick={() => { setAvisoNoConfirmado(true); window.print(); }} disabled={guardando} title="Solo imprime; NO registra la solicitud">Solo imprimir (borrador)</button>
            </>
          )}
        </div>
        {avisoNoConfirmado && (
          <div className="no-print" style={{ background: "var(--rojo-claro)", color: "var(--rojo)", border: "1px solid var(--rojo)", borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
            <Icon name="alerta" size={14} style={{ verticalAlign: "-2px" }} /> Imprimiste un <strong>borrador</strong>: la solicitud <strong>todavía NO se envió a Presupuesto</strong>. Usa <strong>«Imprimir y enviar a Presupuesto»</strong>.
          </div>
        )}
        <div className="hoja">
          <div className="doc-hoja">
            <table className="wrap">
              <thead><tr><td className="thc"><img src="/mem-encabezado.png" alt="" className="mem-h" /></td></tr></thead>
              <tfoot><tr><td className="tfc"><img src="/mem-pie.png" alt="" className="mem-f" /></td></tr></tfoot>
              <tbody><tr><td className="cuerpo">
                <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35, color: "#222" }}>
                  ÓRGANO DE OPERACIÓN ADMINISTRATIVA DESCONCENTRADA ESTATAL EN AGUASCALIENTES<br />
                  HOSPITAL GENERAL DE ZONA NO. 2
                </div>
                <div style={{ textAlign: "right", marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
                  <div>Acuse N° <strong>{oficio.folio}</strong></div>
                  <div>Aguascalientes, Ags., a {hoy()}.</div>
                </div>
                <div style={{ marginTop: 8, fontSize: 14 }}>
                  <div style={{ fontWeight: 700 }}>L.A. Nayeli Alonso Orozco</div>
                  <div>Jefa del Departamento de Finanzas del HGZ No. 02</div>
                  <div style={{ marginTop: 16 }}>Presente</div>
                </div>
                <p style={{ marginTop: 26, textAlign: "justify", fontSize: 15, lineHeight: 1.75 }}>
                  Por medio del presente, el <strong>Servicio de {oficio.jefe?.jefatura || "—"}</strong> solicita la <strong>DEVOLUCIÓN AL PROVEEDOR</strong> de la(s) siguiente(s) factura(s), por el motivo que a continuación se indica, para que por su conducto se realice el trámite correspondiente:
                </p>
                <div style={{ margin: "14px 0", padding: "10px 14px", border: "1px solid #333", borderRadius: 4, fontSize: 14 }}>
                  <strong>Motivo:</strong> {oficio.motivo || "—"}
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12 }}>
                  <thead><tr><th style={tblH}>FACTURA</th><th style={tblH}>PROVEEDOR</th><th style={tblH}>PERIODO</th><th style={{ ...tblH, textAlign: "right" }}>IMPORTE</th></tr></thead>
                  <tbody>
                    {oficio.filas.map((f) => (
                      <tr key={f.id}><td style={tblD}>{f.folio_proveedor}</td><td style={tblD}>{f.proveedores?.razon_social}</td><td style={tblD}>{f.periodo_inicio} → {f.periodo_fin}</td><td style={{ ...tblD, textAlign: "right" }}>{money(f.importe_factura)}</td></tr>
                    ))}
                    <tr><td style={{ ...tblD, borderTop: "2px solid #333", borderBottom: "2px solid #333" }} colSpan={3}><strong>TOTAL</strong></td><td style={{ ...tblD, textAlign: "right", fontWeight: 700, borderTop: "2px solid #333", borderBottom: "2px solid #333" }}>{money(totD)}</td></tr>
                  </tbody>
                </table>
                <div className="firma-bloque" style={{ marginTop: 60, textAlign: "center" }}>
                  <div style={{ fontWeight: 700 }}>Atentamente</div>
                  <div style={{ fontStyle: "italic", fontSize: 12, color: "#555", marginBottom: 44 }}>&ldquo;Seguridad y Solidaridad Social&rdquo;</div>
                  <div style={{ borderTop: "1px solid #333", width: 320, margin: "0 auto", paddingTop: 6, fontSize: 13 }}>
                    <div style={{ fontWeight: 700 }}>{[oficio.jefe?.cargo, oficio.jefe?.nombre].filter(Boolean).join(" ") || "Jefe(a) de Servicio"}</div>
                    <div>{oficio.jefe?.jefatura ? `Jefe(a) del Servicio de ${oficio.jefe.jefatura}` : "Jefe(a) de Servicio"}</div>
                  </div>
                </div>
              </td></tr></tbody>
            </table>
          </div>
        </div>
        <style>{`
          .doc-hoja { background:#fff; color:#111; box-sizing:border-box; width:21.6cm; min-height:27.9cm; margin:0 auto 20px; padding:0.5cm 1.2cm; border:1px solid var(--borde); border-radius:4px; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .wrap { width:100%; border-collapse:collapse; }
          .mem-h, .mem-f { display:block; width:100%; }
          .thc, .tfc { padding:0; }
          .cuerpo { vertical-align:top; padding:0.25cm 0.8cm; }
          .firma-bloque { break-inside:avoid; }
          @page { size: letter; margin: 0.5cm 1.2cm; }
          @media print {
            body * { visibility: hidden !important; }
            .hoja, .hoja * { visibility: visible !important; }
            .hoja { position:static !important; width:100%; }
            .no-print { display:none !important; }
            .doc-hoja { border:none !important; border-radius:0 !important; margin:0 !important; width:100%; min-height:0 !important; padding:0 !important; }
            thead { display:table-header-group; } tfoot { display:table-footer-group; }
          }
        `}</style>
      </div>
    );
  }

  // ---- Vista del OFICIO (formato real, imprimible) ----
  if (oficio) {
    const esCum = oficio.dictamen === "cumplimiento";
    // Compra Emergente: la remisión va SOLO a Finanzas (sin hoja de Adm de Contrato).
    const esCE = oficio.filas.length > 0 && oficio.filas.every((f) => (f.capitulos?.nombre || "") === "Compra Emergente");
    const f0 = oficio.filas[0] || {};
    const admin = f0.contratos?.administrador_contrato || "(administrador del contrato)";
    const proveedor = f0.proveedores?.razon_social || "(proveedor)";
    const servicio = f0.contratos?.adquisicion_servicio || "(servicio)";
    const contratoNum = f0.contratos?.numero_interno || "(contrato)";
    const variosProv = new Set(oficio.filas.map((f) => f.proveedor_id)).size > 1;
    const tblH = { textAlign: "left", fontSize: 12, padding: "8px 12px", borderBottom: "2px solid #333", textTransform: "uppercase", letterSpacing: 0.4, color: "#333" };
    const tblD = { padding: "8px 12px", borderBottom: "1px solid #ddd", fontSize: 13 };
    const actTh = { border: "1px solid #333", padding: "5px 8px", fontSize: 11.5, fontWeight: 700, textAlign: "left" };
    const actTd = { border: "1px solid #333", padding: "6px 8px", fontSize: 11.5, verticalAlign: "top" };
    const tot = oficio.filas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
    return (
      <div>
        <div className="no-print" style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
          <button className="boton secundario" onClick={() => { const d = deepOrigenId; setOficio(null); setAvisoNoConfirmado(false); if (d) router.push(`/facturas/${d}`); }}>← Volver{deepOrigenId ? " a la factura" : ""}</button>
          {oficio.reimpresion ? (
            <button className="boton secundario" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
          ) : (
            <>
              <button className="boton" onClick={() => confirmar(true)} disabled={guardando}>{guardando ? "Guardando…" : <><Icon name="imprimir" size={14} /> Imprimir y registrar</>}</button>
              <button className="boton secundario" onClick={() => { setAvisoNoConfirmado(true); window.print(); }} disabled={guardando} title="Solo imprime para revisar; NO registra el oficio ni cambia el estatus">Solo imprimir (borrador)</button>
            </>
          )}
          {variosProv && <span style={{ fontSize: 12, color: "var(--ambar)", display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="alerta" size={13} /> Varios proveedores; el encabezado usa el primero. Ideal: un oficio por proveedor.</span>}
        </div>
        {avisoNoConfirmado && !oficio.reimpresion && (
          <div className="no-print" style={{ background: "var(--rojo-claro)", color: "var(--rojo)", border: "1px solid var(--rojo)", borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
            <Icon name="alerta" size={14} style={{ verticalAlign: "-2px" }} /> Imprimiste un <strong>borrador</strong>: el oficio <strong>todavía NO está registrado</strong> ni cambió el estatus. Usa <strong>«Imprimir y registrar»</strong> para dejarlo asentado.
          </div>
        )}
        <div className="hoja">
          {/* HOJA 1 — Oficio de remisión: la jefatura del servicio envía a Finanzas las facturas validadas, adjuntando el oficio de cumplimiento/incumplimiento */}
          <div className="doc-hoja">
            <table className="wrap">
              <thead><tr><td className="thc"><img src="/mem-encabezado.png" alt="" className="mem-h" /></td></tr></thead>
              <tfoot><tr><td className="tfc"><img src="/mem-pie.png" alt="" className="mem-f" /></td></tr></tfoot>
              <tbody><tr><td className="cuerpo">
                <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35, color: "#222" }}>
                  ÓRGANO DE OPERACIÓN ADMINISTRATIVA DESCONCENTRADA ESTATAL EN AGUASCALIENTES<br />
                  HOSPITAL GENERAL DE ZONA NO. 2
                </div>
                <div style={{ textAlign: "right", marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
                  <div>Of. N° <strong>{oficio.folio}</strong></div>
                  <div>Aguascalientes, Ags., a {hoy()}.</div>
                </div>
                <div style={{ marginTop: 8, fontSize: 14 }}>
                  <div style={{ fontWeight: 700 }}>L.A. Nayeli Alonso Orozco</div>
                  <div>Jefa del Departamento de Finanzas del HGZ No. 02</div>
                  <div style={{ marginTop: 16 }}>Presente</div>
                </div>
                <p style={{ marginTop: 26, textAlign: "justify", fontSize: 15, lineHeight: 1.75 }}>
                  {esCE
                    ? <>Por medio del presente le remito las siguientes facturas de <strong>Compra Emergente</strong> del proveedor <strong>{proveedor}</strong>, debidamente <strong>validadas por este servicio</strong>, para su trámite de pago.</>
                    : <>Por medio del presente le remito las siguientes facturas del proveedor <strong>{proveedor}</strong>, debidamente <strong>validadas por este servicio</strong>, adjuntando el <strong>oficio de {esCum ? "cumplimiento" : "incumplimiento"}</strong> dirigido al <strong>Administrador del Contrato</strong> {contratoNum}, para que por su conducto se realice el envío correspondiente.</>}
                </p>
                <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 22 }}>
                  <thead><tr><th style={tblH}>FACTURA</th><th style={tblH}>PROVEEDOR</th><th style={tblH}>PERIODO</th><th style={{ ...tblH, textAlign: "right" }}>IMPORTE</th></tr></thead>
                  <tbody>
                    {oficio.filas.map((f) => (
                      <tr key={f.id}><td style={tblD}>{f.folio_proveedor}</td><td style={tblD}>{f.proveedores?.razon_social}</td><td style={tblD}>{f.periodo_inicio} → {f.periodo_fin}</td><td style={{ ...tblD, textAlign: "right" }}>{money(f.importe_factura)}</td></tr>
                    ))}
                    <tr><td style={{ ...tblD, borderTop: "2px solid #333", borderBottom: "2px solid #333" }} colSpan={3}><strong>TOTAL</strong></td><td style={{ ...tblD, textAlign: "right", fontWeight: 700, borderTop: "2px solid #333", borderBottom: "2px solid #333" }}>{money(tot)}</td></tr>
                  </tbody>
                </table>
                <p style={{ marginTop: 26 }}>Sin otro particular, me es grato enviarle un cordial saludo.</p>
                <div className="firma-bloque" style={{ marginTop: 18 }}>
                  <div style={{ fontWeight: 700 }}>Atentamente</div>
                  <div style={{ fontStyle: "italic", fontSize: 12, color: "#555" }}>&ldquo;Seguridad y Solidaridad Social&rdquo;</div>
                  <div style={{ marginTop: 40 }}>
                    <div style={{ borderTop: "1px solid #333", width: 340, paddingTop: 6 }}>
                      <strong>{[oficio.jefe?.cargo, oficio.jefe?.nombre].filter(Boolean).join(" ") || "(jefe(a) de servicio)"}</strong><br />
                      <span style={{ fontSize: 12.5, color: "#444" }}>{oficio.jefe?.jefatura ? `Jefe(a) del Servicio de ${oficio.jefe.jefatura} · HGZ No. 2` : "Jefe(a) de Servicio · HGZ No. 2"}</span>
                    </div>
                  </div>
                </div>
                {!esCE && (<>
                {/* Salto de página: la HOJA 2 (oficio al Adm de Contrato) empieza en hoja nueva */}
                <div className="salto" />
                {/* Encabezado institucional (arriba a la izquierda) */}
                <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35, color: "#222" }}>
                  ÓRGANO DE OPERACIÓN ADMINISTRATIVA DESCONCENTRADA ESTATAL EN AGUASCALIENTES<br />
                  HOSPITAL GENERAL DE ZONA NO. 2
                </div>
                {/* Of. N° y fecha — arriba a la derecha */}
                <div style={{ textAlign: "right", marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
                  <div>Of. N° <strong>{oficio.folio}</strong></div>
                  <div>Aguascalientes, Ags., a {hoy()}.</div>
                </div>
                {/* Destinatario */}
                <div style={{ marginTop: 8, fontSize: 14 }}>
                  <div style={{ fontWeight: 700 }}>{admin}</div>
                  <div>Administrador del contrato {contratoNum}</div>
                  <div style={{ marginTop: 16 }}>Presente</div>
                </div>
                {/* Cuerpo */}
                {esCum ? (
                  <p style={{ marginTop: 26, textAlign: "justify", fontSize: 15, lineHeight: 1.75 }}>
                    Se adjunta al presente las siguientes facturas del proveedor <strong>{proveedor}</strong>, por concepto de pago de <strong>{servicio}</strong>.
                    Al respecto me permito informar que, a la fecha de la prestación de la presente factura, <strong>NO EXISTE INCUMPLIMIENTO</strong> del
                    contrato antes referido en ninguno de los términos y condiciones que amparan cada una de las cláusulas del mismo, ni penas
                    convencionales pendientes de aplicar al proveedor en cita.
                  </p>
                ) : (
                  <p style={{ marginTop: 26, textAlign: "justify", fontSize: 15, lineHeight: 1.75 }}>
                    Por medio del presente envío a Usted informe de las incidencias ocurridas en la prestación de <strong>{servicio}</strong> del proveedor{" "}
                    <strong>{proveedor}</strong>{f0.periodo_inicio ? `, durante el periodo del ${f0.periodo_inicio} al ${f0.periodo_fin}` : ""}; por
                    <strong> incumplimiento</strong> a las cláusulas de <em>Lugar, plazos y condiciones para la entrega de los bienes/servicios</em>, siendo procedente
                    la cláusula de <strong>Penas Convencionales</strong>. Motivo: <strong>{oficio.motivo}</strong>.
                  </p>
                )}
                {/* Tabla de facturas */}
                <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 22 }}>
                  <thead><tr><th style={tblH}>FACTURA</th><th style={tblH}>PROVEEDOR</th><th style={tblH}>PERIODO</th><th style={{ ...tblH, textAlign: "right" }}>IMPORTE</th></tr></thead>
                  <tbody>
                    {oficio.filas.map((f) => (
                      <tr key={f.id}><td style={tblD}>{f.folio_proveedor}</td><td style={tblD}>{f.proveedores?.razon_social}</td><td style={tblD}>{f.periodo_inicio} → {f.periodo_fin}</td><td style={{ ...tblD, textAlign: "right" }}>{money(f.importe_factura)}</td></tr>
                    ))}
                    <tr><td style={{ ...tblD, borderTop: "2px solid #333", borderBottom: "2px solid #333" }} colSpan={3}><strong>TOTAL</strong></td><td style={{ ...tblD, textAlign: "right", fontWeight: 700, borderTop: "2px solid #333", borderBottom: "2px solid #333" }}>{money(tot)}</td></tr>
                  </tbody>
                </table>
                <p style={{ marginTop: 26 }}>Sin otro particular, me es grato enviarle un cordial saludo.</p>
                {/* Firma principal (solo el Director firma en grande) + tabla Autorizó/Validó */}
                <div className="firma-bloque" style={{ marginTop: 18 }}>
                  <div style={{ fontWeight: 700 }}>Atentamente:</div>
                  <div style={{ marginTop: 30 }}>
                    <div style={{ fontWeight: 700 }}>DR. YAMID BRAJIN SÁNCHEZ RODRÍGUEZ</div>
                    <div style={{ fontSize: 12.5, color: "#333" }}>Auxiliar en la Administración del contrato número {contratoNum}</div>
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 14 }}>
                    <thead>
                      <tr>
                        <th style={actTh}>Actividad</th>
                        <th style={actTh}>Nombre del Servidor Público</th>
                        <th style={actTh}>Cargo</th>
                        <th style={{ ...actTh, width: 130 }}>Firma</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td style={actTd}>Autorizó</td>
                        <td style={actTd}>Lic. José Cortez González</td>
                        <td style={actTd}>Subdirector Administrativo</td>
                        <td style={actTd}></td>
                      </tr>
                      <tr>
                        <td style={actTd}>Validó</td>
                        <td style={actTd}>{[oficio.jefe?.cargo, oficio.jefe?.nombre].filter(Boolean).join(" ") || "(jefe(a) de servicio)"}</td>
                        <td style={actTd}>{oficio.jefe?.jefatura ? `Jefe(a) del Servicio de ${oficio.jefe.jefatura}` : "Jefe(a) de Servicio"}</td>
                        <td style={actTd}></td>
                      </tr>
                    </tbody>
                  </table>
                  <div style={{ marginTop: 12, fontSize: 11, color: "#555" }}>
                    Se revisó conforme a los requisitos indicados en el Artículo 29-A del Código Fiscal de la Federación, requisitos de la Normativa de Pago de las cuentas contables (Anexo 2) y requisitos para pago incluidos en el Instrumento Legal.
                  </div>
                </div>
                </>)}
              </td></tr></tbody>
            </table>
          </div>
        </div>
        <style>{`
          /* Membrete que se repite por hoja: encabezado en <thead>, pie en <tfoot>. Sin alturas forzadas (evita hojas vacías). */
          .doc-hoja { background:#fff; color:#111; box-sizing:border-box; width:21.6cm; min-height:27.9cm; margin:0 auto 20px; padding:0.5cm 1.2cm; border:1px solid var(--borde); border-radius:4px; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .wrap { width:100%; border-collapse:collapse; }
          .mem-h, .mem-f { display:block; width:100%; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .thc, .tfc { padding:0; }
          .cuerpo { vertical-align:top; padding:0.25cm 0.8cm; }
          .cuerpo table tr { break-inside:avoid; }
          .firma-bloque { break-inside:avoid; }
          .cuerpo p { margin-top: 16px; }
          /* Salto de página entre oficios dentro de la misma tabla (así el membrete se repite en cada hoja) */
          .salto { break-before: page; page-break-before: always; height: 0; overflow: hidden; }
          @page { size: letter; margin: 0.5cm 1.2cm; }
          @media print {
            body * { visibility: hidden !important; }
            .hoja, .hoja * { visibility: visible !important; }
            .hoja { position:static !important; width:100%; }
            .no-print { display:none !important; }
            .doc-hoja { border:none !important; border-radius:0 !important; margin:0 !important; width:100%; min-height:0 !important; padding:0 !important; }
            thead { display:table-header-group; }
            tfoot { display:table-footer-group; }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize: 13, marginBottom: 6 }}><Link href="/" style={{ color: "var(--verde)" }}>← Panel</Link></div>
      <h1 style={{ fontSize: 22, margin: 0 }}>Validación del servicio</h1>
      <p style={{ fontSize: 13, color: "var(--texto-suave)", maxWidth: 760 }}>
        Aquí el jefe de servicio ve las facturas que Presupuesto le <strong>envió a validar</strong>, revisa por proveedor/contrato,
        selecciona una o varias y <strong>genera el oficio de cumplimiento o incumplimiento</strong>.
      </p>

      {esJefeSesion ? (
        <div style={{ ...card, marginTop: 12 }}>
          <div style={{ fontSize: 13, color: "var(--texto-suave)" }}>Sesión de:</div>
          <div style={{ fontSize: 16, fontWeight: 700 }}>{[jefe?.cargo, jefe?.nombre].filter(Boolean).join(" ")}</div>
          <div style={{ fontSize: 13, color: "var(--texto-suave)" }}>Jefatura de {jefe?.jefatura}</div>
        </div>
      ) : (
        <div style={{ ...card, marginTop: 12, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Jefe de servicio:</label>
          <select value={jefeId} onChange={(e) => { setJefeId(e.target.value); setSel({}); }} style={{ ...inp, minWidth: 280 }}>
            <option value="">— Elige —</option>
            {jefes.map((j) => <option key={j.id} value={j.id}>{[j.cargo, j.nombre].filter(Boolean).join(" ")} · {j.jefatura}</option>)}
          </select>
          <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>(vista de Presupuesto; cada jefe entra con su propio usuario y ve solo lo suyo)</span>
        </div>
      )}

      {jefeId && (
        <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
          {[
            { n: pendientes.length, t: "por validar", c: "#7c3aed" },
            { n: (validadas || []).filter((v) => { const d = new Date(v._val?.created_at); const h = new Date(); return d.getMonth() === h.getMonth() && d.getFullYear() === h.getFullYear(); }).length, t: "validadas este mes", c: "var(--verde)" },
            { n: new Set((validadas || []).map((v) => v._val?.oficio_folio).filter(Boolean)).size, t: "oficios generados", c: "#2b6cb0" },
          ].map((k) => (
            <div key={k.t} style={{ flex: "1 1 160px", background: "var(--blanco)", border: "1px solid var(--borde)", borderLeft: `5px solid ${k.c}`, borderRadius: 11, padding: "11px 14px" }}>
              <div style={{ fontSize: 23, fontWeight: 800, color: k.c }}>{k.n}</div>
              <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>{k.t}</div>
            </div>
          ))}
        </div>
      )}

      {mensaje && <p style={{ fontSize: 13, color: mensaje.startsWith("Oficio") ? "var(--verde)" : "var(--rojo)", marginTop: 10, fontWeight: 600 }}>{mensaje}</p>}

      {!jefeId ? (
        <p style={{ color: "var(--texto-suave)", marginTop: 16 }}>Elige un jefe de servicio para ver sus facturas por validar.</p>
      ) : (
        <>
          {sinAsignacion && (
            <div style={{ background: "var(--ambar-claro)", color: "var(--ambar)", padding: "8px 12px", borderRadius: 8, fontSize: 13, marginTop: 12 }}>
<Icon name="alerta" size={14} style={{ verticalAlign: "-2px" }} /> Este jefe aún no tiene proveedores asignados (pendiente tu Excel proveedor→jefe). Mientras, se muestran <strong>todas</strong> las facturas enviadas al servicio.
            </div>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
            <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar folio, contrato…" style={{ ...inp, flex: 1, minWidth: 200 }} />
            <input value={fProv} onChange={(e) => setFProv(e.target.value)} placeholder="Proveedor…" list="lp" style={{ ...inp, flex: 1, minWidth: 180 }} />
            <datalist id="lp">{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
          </div>

          {/* Pestañas: pendientes por validar / todas las enviadas */}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            {[["pendientes", `Pendientes de validar (${pendientes.length})`], ["todas", `Todas las enviadas (${todas.length})`]].map(([v, txt]) => (
              <button key={v} type="button" onClick={() => setVista(v)}
                style={{ padding: "8px 14px", borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: vista === v ? 700 : 400,
                  border: `1px solid ${vista === v ? "var(--verde)" : "var(--borde)"}`, background: vista === v ? "var(--verde-claro)" : "#fff", color: vista === v ? "var(--verde-oscuro)" : "var(--texto)" }}>
                {txt}
              </button>
            ))}
          </div>

          {vista === "pendientes" && (<>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{pendientes.length} por validar · {seleccionadas.length} seleccionada(s)</div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <select value={dictamen} onChange={(e) => setDictamen(e.target.value)} style={{ ...inp, padding: "7px 10px" }}>
                <option value="cumplimiento">Cumplimiento</option>
                <option value="incumplimiento">Incumplimiento</option>
                <option value="devolucion">Devolución al proveedor</option>
              </select>
              <button className="boton" onClick={generar} disabled={!seleccionadas.length}>{dictamen === "devolucion" ? "Solicitar devolución" : "Generar oficio"}</button>
            </div>
          </div>
          {contratoActivo != null ? (
            <p style={{ fontSize: 12, color: "var(--verde-oscuro)", marginTop: 6 }}>
<Icon name="candado" size={13} style={{ verticalAlign: "-2px" }} /> Oficio del contrato <strong>{contratoLabel(seleccionadas[0])}</strong>. Las facturas de otros contratos quedan bloqueadas; para otro contrato genera un oficio aparte.
            </p>
          ) : (
            <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 6 }}>
              Un oficio = un solo contrato. Al elegir la primera factura, las de otros contratos se bloquean.
            </p>
          )}
          {(dictamen === "incumplimiento" || dictamen === "devolucion") && (
            <input value={motivo} onChange={(e) => setMotivo(e.target.value)}
              placeholder={dictamen === "devolucion" ? "Motivo de la devolución al proveedor (qué no está bien)…" : "Motivo del incumplimiento…"}
              style={{ ...inp, width: "100%", marginTop: 8 }} />
          )}
          {dictamen === "devolucion" && (
            <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 6 }}>
              Se imprime un <strong>acuse de solicitud de devolución</strong> y la(s) factura(s) <strong>regresan a Presupuesto</strong> para que ahí generen el oficio de devolución al proveedor.
            </p>
          )}

          {pendientes.length === 0 ? (
            <p style={{ color: "var(--texto-suave)", fontSize: 13, marginTop: 12 }}>No hay facturas por validar con estos filtros.</p>
          ) : (
            <div style={{ ...card, padding: 0, marginTop: 10, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead><tr>
                    <th style={{ ...th, width: 34 }}><input type="checkbox" checked={grupo.length > 0 && grupo.every((f) => sel[f.id])} onChange={toggleTodas} title="Seleccionar todas las de este contrato" /></th>
                    <th style={th}>Factura</th><th style={th}>Proveedor</th><th style={th}>Contrato</th><th style={th}>Periodo</th><th style={{ ...th, textAlign: "right" }}>Importe</th>
                  </tr></thead>
                  <tbody>
                    {pendientes.map((f) => (
                      <Fragment key={f.id}>
                      <tr style={sel[f.id] ? { background: "var(--verde-claro)" } : bloqueada(f) ? { opacity: 0.45 } : {}}>
                        <td style={td}><input type="checkbox" checked={!!sel[f.id]} disabled={bloqueada(f)} onChange={() => toggle(f.id)} title={bloqueada(f) ? "Otro contrato: un oficio no puede mezclar contratos" : ""} /></td>
                        <td style={td}>
                          <span style={{ fontWeight: 600 }}>{f.folio_ingreso}</span>
                          <div style={{ fontSize: 11, color: "var(--texto-suave)" }}>{f.folio_proveedor}</div>
                          <button className="boton secundario" style={{ fontSize: 11, padding: "3px 8px", marginTop: 4 }} onClick={() => verDetalle(f)}>
                            {detAbierto === f.id ? "Ocultar detalle" : "Ver detalle de servicios"}
                          </button>
                        </td>
                        <td style={{ ...td, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.proveedores?.razon_social ?? "—"}</td>
                        <td style={{ ...td, fontSize: 12, color: "var(--texto-suave)" }}>{f.contratos?.numero_interno ?? "—"}</td>
                        <td style={{ ...td, fontSize: 12 }}>{f.periodo_inicio} → {f.periodo_fin}</td>
                        <td style={{ ...td, textAlign: "right" }}>{money(f.importe_factura)}</td>
                      </tr>
                      {detAbierto === f.id && (
                        <tr>
                          <td style={{ ...td, background: "var(--fondo)" }} colSpan={6}>
                            {detData[f.id] === "load" || detData[f.id] == null ? (
                              <span style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando detalle…</span>
                            ) : detData[f.id].length === 0 ? (
                              <span style={{ fontSize: 13, color: "var(--ambar)", display: "inline-flex", alignItems: "center", gap: 5 }}><Icon name="alerta" size={13} /> Esta factura no tiene desglose de servicios capturado en el sistema.</span>
                            ) : (
                              <div>
                                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Detalle de servicios en sistema (coteje contra la factura en papel)</div>
                                <table style={{ width: "100%", borderCollapse: "collapse", maxWidth: 640 }}>
                                  <thead><tr>
                                    <th style={{ ...th, borderBottom: "1px solid var(--borde)" }}>Concepto</th>
                                    <th style={{ ...th, textAlign: "right", borderBottom: "1px solid var(--borde)" }}>Cantidad</th>
                                    <th style={{ ...th, textAlign: "right", borderBottom: "1px solid var(--borde)" }}>Precio</th>
                                    <th style={{ ...th, textAlign: "right", borderBottom: "1px solid var(--borde)" }}>Importe</th>
                                  </tr></thead>
                                  <tbody>
                                    {detData[f.id].map((d, i) => (
                                      <tr key={i}>
                                        <td style={{ ...td, fontSize: 13 }}>{d.nombre}</td>
                                        <td style={{ ...td, textAlign: "right", fontSize: 13 }}>{d.cant}</td>
                                        <td style={{ ...td, textAlign: "right", fontSize: 13 }}>{money(d.precio)}</td>
                                        <td style={{ ...td, textAlign: "right", fontSize: 13 }}>{money(d.importe)}</td>
                                      </tr>
                                    ))}
                                    {(() => {
                                      const tot = detData[f.id].reduce((s, d) => s + d.importe, 0);
                                      const total = Number(f.importe_factura) || 0;
                                      const conIva = Math.abs(tot - total) <= 1;          // precios ya con IVA
                                      const sinIva = Math.abs(tot * 1.16 - total) <= 1;   // precios sin IVA (suma = subtotal)
                                      const ok = conIva || sinIva;
                                      return (<>
                                      <tr>
                                        <td style={{ ...td, fontWeight: 700, borderTop: "2px solid #333" }} colSpan={3}>Total en sistema{sinIva && !conIva ? " (subtotal, sin IVA)" : ""}</td>
                                        <td style={{ ...td, fontWeight: 700, textAlign: "right", borderTop: "2px solid #333", color: ok ? "var(--verde-oscuro)" : "var(--rojo)" }}>{money(tot)} {ok ? <Icon name="check" size={13} style={{ verticalAlign: "-2px" }} /> : <Icon name="equis" size={13} style={{ verticalAlign: "-2px" }} />}</td>
                                      </tr>
                                      {sinIva && !conIva && (
                                        <tr>
                                          <td style={{ ...td, color: "var(--texto-suave)", fontSize: 12 }} colSpan={3}>+ IVA (×1.16) = total</td>
                                          <td style={{ ...td, textAlign: "right", fontSize: 12, color: "var(--verde-oscuro)" }}>{money(tot * 1.16)} <Icon name="check" size={12} style={{ verticalAlign: "-2px" }} /></td>
                                        </tr>
                                      )}
                                      <tr>
                                        <td style={{ ...td, color: "var(--texto-suave)", fontSize: 12 }} colSpan={3}>Importe de la factura (capturado)</td>
                                        <td style={{ ...td, textAlign: "right", fontSize: 12, color: "var(--texto-suave)" }}>{money(f.importe_factura)}</td>
                                      </tr>
                                      </>);
                                    })()}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          </>)}

          {vista === "todas" && (
            <div style={{ ...card, padding: 0, marginTop: 12, overflow: "hidden" }}>
              {validadas == null ? (
                <div style={{ padding: 14, fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</div>
              ) : todas.length === 0 ? (
                <div style={{ padding: 14, fontSize: 13, color: "var(--texto-suave)" }}>No hay facturas enviadas con estos filtros.</div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr>
                      <th style={th}>Estado</th><th style={th}>Factura</th><th style={th}>Proveedor</th>
                      <th style={{ ...th, textAlign: "right" }}>Importe</th><th style={th}>Oficio de validación</th>
                    </tr></thead>
                    <tbody>
                      {todas.map((f) => (
                        <tr key={f.id}>
                          <td style={td}>
                            {f._estado === "validada"
                              ? (f._val?.dictamen === "devolucion"
                                  ? <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ambar)" }}>↩ Devolución solicitada</span>
                                  : <span style={{ fontSize: 12, fontWeight: 700, color: f._val?.dictamen === "incumplimiento" ? "var(--rojo)" : "var(--verde-oscuro)", display: "inline-flex", alignItems: "center", gap: 4 }}>{f._val?.dictamen === "incumplimiento" ? <><Icon name="equis" size={12} /> Incumplimiento</> : <><Icon name="check" size={12} /> Validada</>}</span>)
                              : <span style={{ fontSize: 12, fontWeight: 700, color: "var(--ambar)", display: "inline-flex", alignItems: "center", gap: 4 }}><Icon name="reloj" size={12} /> Pendiente</span>}
                          </td>
                          <td style={td}><span style={{ fontWeight: 600 }}>{f.folio_ingreso}</span><div style={{ fontSize: 11, color: "var(--texto-suave)" }}>{f.folio_proveedor}</div></td>
                          <td style={{ ...td, maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.proveedores?.razon_social ?? "—"}</td>
                          <td style={{ ...td, textAlign: "right" }}>{money(f.importe_factura)}</td>
                          <td style={td}>
                            {f._estado === "validada" && f._val?.oficio_folio
                              ? <button className="boton secundario" style={{ fontSize: 12, padding: "5px 10px" }} onClick={() => verOficioValidacion(f)}><Icon name="imprimir" size={13} /> Ver oficio {f._val.oficio_folio}</button>
                              : <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
