"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { supabase } from "../../../../lib/supabaseClient";
import {
  FLUJO_GENERAL, LABEL_GENERAL,
  FLUJO_FIRMAS, LABEL_FIRMAS,
  FLUJO_PEDIDO, LABEL_PEDIDO,
  puedeEnviarOoad, flujoFirmasDe, generaPedidoRecepcion,
} from "../../../../lib/estatus";
import { insertarFacturaConFolio } from "../../../../lib/folios";
import { cargarContrato, semaforoDe } from "../../../../lib/avisos";
import SemaforoDictamen from "../../../../lib/SemaforoDictamen";
import SelectorFolios from "../../../../lib/SelectorFolios";
import SelectorFoliosTraslado from "../../../../lib/SelectorFoliosTraslado";
import { foliosDelContrato, ligarFolios, desligarFolios, estatusFolio, liberarFoliosDeFactura } from "../../../../lib/subrogadosCarga";
import { foliosTrasladoDelContrato, ligarFoliosTraslado, desligarFoliosTraslado, estatusFolioTraslado, liberarFoliosTrasladoDeFactura } from "../../../../lib/trasladosCarga";
import { formatCR } from "../../../../lib/formatoCR";
import { EJERCICIO_ESCANEO_DESDE } from "../../../../lib/ejercicio";

// Prefijo de folio de ingreso por capítulo (igual que en captura).
const PREFIJO_CAPITULO = { "Integrales": "INT", "Servicios Integrales": "INT", "Área Médica": "AM", "Subrogados": "SS", "Cuadro Básico": "CB", "Compra Emergente": "CE" };
function prefijoDe(nombre) {
  if (PREFIJO_CAPITULO[nombre]) return PREFIJO_CAPITULO[nombre];
  const s = (nombre || "GEN").normalize("NFD").replace(/[^\w\s]/g, "").trim().toUpperCase();
  return s.split(/\s+/).map((w) => w[0]).join("").slice(0, 3) || "GEN";
}

const money = (n) =>
  (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const fechaCorta = (d) =>
  new Date(d).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
const diasEntre = (desde) =>
  Math.max(0, Math.floor((Date.now() - new Date(desde).getTime()) / 86400000));

// Stepper de un eje/circuito. El ✓ se basa en el historial real (no en la
// posición): una etapa está "hecha" solo si existe su renglón en el historial.
function Stepper({ titulo, flujo, labels, actual, historial, circuito, alertasMap }) {
  const fechaEntrada = {};
  const quienDe = {};
  historial
    .filter((h) => h.circuito === circuito)
    .forEach((h) => {
      if (!(h.estatus in fechaEntrada)) {
        fechaEntrada[h.estatus] = h.fecha;
        quienDe[h.estatus] = h.usuarios?.nombre;
      }
    });

  const idxActual = flujo.indexOf(actual);
  const entradaActual = fechaEntrada[actual];
  const dias = entradaActual != null ? diasEntre(entradaActual) : null;
  const lim = alertasMap[`${circuito}:${actual}`];
  const estancada = lim != null && dias != null && dias > lim;

  return (
    <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px", flex: 1, minWidth: 240 }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 2 }}>{titulo}</div>
      {dias != null && (
        <div style={{ fontSize: 12, color: estancada ? "var(--rojo)" : "var(--texto-suave)", fontWeight: estancada ? 700 : 400, marginBottom: 10 }}>
          {dias} día(s) en etapa{lim != null ? ` (umbral ${lim})` : ""}{estancada ? " ⚠️ estancada" : ""}
        </div>
      )}
      {flujo.map((st, i) => {
        const registrada = fechaEntrada[st] != null;
        const actualEt = i === idxActual;
        const done = registrada && !actualEt;
        const omitida = !registrada && i < idxActual;
        const color = actualEt ? "var(--verde)" : done ? "var(--verde-oscuro)" : omitida ? "var(--ambar)" : "var(--borde)";
        return (
          <div key={st} style={{ display: "flex", gap: 10, paddingBottom: i < flujo.length - 1 ? 12 : 0, position: "relative" }}>
            {i < flujo.length - 1 && (
              <div style={{ position: "absolute", left: 8, top: 18, bottom: 0, width: 2, background: done ? "var(--verde-oscuro)" : "var(--borde)" }} />
            )}
            <div style={{ width: 18, height: 18, borderRadius: "50%", background: done || actualEt ? color : "var(--blanco)", border: `2px solid ${color}`, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: done ? "#fff" : "var(--ambar)", fontSize: 11, fontWeight: 700, zIndex: 1 }}>
              {done ? "✓" : omitida ? "!" : ""}
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 13, fontWeight: actualEt ? 700 : 400, color: actualEt || done ? "var(--texto)" : omitida ? "var(--ambar)" : "var(--texto-suave)" }}>
                {labels[st]}
                {actualEt && <span style={{ fontSize: 10, color: "var(--verde)", marginLeft: 6 }}>● actual</span>}
                {omitida && <span style={{ fontSize: 10, color: "var(--ambar)", marginLeft: 6 }}>omitida</span>}
              </div>
              {registrada && (
                <div style={{ fontSize: 11, color: "var(--texto-suave)" }}>
                  {fechaCorta(fechaEntrada[st])}{quienDe[st] ? ` · ${quienDe[st]}` : ""}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Control guiado de un eje: solo permite AVANZAR o RETROCEDER un paso (candado),
// para seguir el ciclo correcto sin saltos. Muestra la etapa actual y, si aplica,
// el botón para imprimir el oficio de esa etapa.
function GuidedControl({ label, flujo, labels, actual, onSet, guardando, avanzarBloqueado, hint, oficio }) {
  const idx = flujo.indexOf(actual);
  const next = idx >= 0 && idx < flujo.length - 1 ? flujo[idx + 1] : null;
  const prev = idx > 0 ? flujo[idx - 1] : null;
  return (
    <div style={{ borderTop: "1px solid var(--borde)", paddingTop: 12, marginTop: 12 }}>
      <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{labels[actual] || actual}</span>
        {next ? (
          <button className="boton" disabled={guardando || avanzarBloqueado}
            onClick={() => { if (window.confirm(`¿Seguro que deseas avanzar a "${labels[next]}"?`)) onSet(next); }}>
            {guardando ? "Guardando…" : `Avanzar → ${labels[next]}`}
          </button>
        ) : (
          <span style={{ fontSize: 12, color: "var(--verde-oscuro)", fontWeight: 600 }}>✓ etapa final</span>
        )}
        {prev && (
          <button className="boton secundario" style={{ fontSize: 12, padding: "6px 10px" }} disabled={guardando}
            onClick={() => { if (window.confirm(`¿Regresar a "${labels[prev]}"?`)) onSet(prev); }}>
            ↩ Retroceder
          </button>
        )}
      </div>
      {avanzarBloqueado && next && hint && (
        <div style={{ fontSize: 12, color: "var(--ambar)", marginTop: 6 }}>🔒 {hint}</div>
      )}
      {oficio && <div style={{ marginTop: 8 }}>{oficio}</div>}
    </div>
  );
}

// Botón-enlace para imprimir el oficio de ESTA factura (reusa la generación de la lista).
function BotonOficio({ href, texto }) {
  return (
    <Link href={href} className="boton secundario" style={{ display: "inline-block", fontSize: 13, textDecoration: "none" }}>
      📄 {texto}
    </Link>
  );
}

export default function FacturaEstatusPage() {
  const facturaId = useParams().id;
  const router = useRouter();

  const [factura, setFactura] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [alertasMap, setAlertasMap] = useState({});
  const [detalle, setDetalle] = useState([]);   // servicios capturados (desglose)
  const [claveInfo, setClaveInfo] = useState(null); // cruce de la clave (compra emergente)

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(null); // qué eje se está guardando
  const [mensaje, setMensaje] = useState("");
  const [rol, setRol] = useState(null);              // rol del usuario (para permiso de eliminar)
  const [eliminando, setEliminando] = useState(false);
  // Escaneo (PDF) de la factura (tabla factura_adjuntos + bucket 'facturas')
  const [adjunto, setAdjunto] = useState(null);      // { path, nombre, subido_at } o null
  const [subiendoAdj, setSubiendoAdj] = useState(false);
  const [verAdj, setVerAdj] = useState(null);        // { url, nombre }
  const archivoAdj = useRef(null);

  // Resolución de devolución
  const [accionDev, setAccionDev] = useState(null); // null | 'refactura'
  const [rfFolio, setRfFolio] = useState("");       // nuevo folio del proveedor
  const [rfImporte, setRfImporte] = useState("");   // nuevo importe (total con IVA)
  const [rfIni, setRfIni] = useState("");
  const [rfFin, setRfFin] = useState("");
  // edición de fechas (corregir captura)
  const [editFechas, setEditFechas] = useState(false);
  const [fFact, setFFact] = useState("");
  const [fIni, setFIni] = useState("");
  const [fFin, setFFin] = useState("");
  const [guardandoFechas, setGuardandoFechas] = useState(false);
  const [oficiosFac, setOficiosFac] = useState([]); // oficios (envío a pago, devolución, servicio) que incluyen esta factura
  const [semDic, setSemDic] = useState(null); // semáforo de dictamen del contrato (lib/avisos)
  // Folios de subrogados: los ligados a esta factura + los pendientes (devengo) del contrato
  const [folios, setFolios] = useState({ lista: [], ligados: new Set() });
  const [selFol, setSelFol] = useState(new Set());
  const [guardandoFol, setGuardandoFol] = useState(false);
  const cargarFolios = async (fac) => {
    if (!fac?.contrato_id) { setFolios({ lista: [], ligados: new Set() }); return; }
    const fs = await foliosDelContrato(fac.contrato_id);
    const lista = fs.filter((f) => f.factura_id === fac.id || estatusFolio(f) === "devengo");
    const ligados = new Set(lista.filter((f) => f.factura_id === fac.id).map((f) => f.clave));
    setFolios({ lista, ligados }); setSelFol(new Set(ligados));
  };
  const guardarFolios = async () => {
    setGuardandoFol(true);
    try {
      const agregar = [...selFol].filter((k) => !folios.ligados.has(k));
      const quitar = [...folios.ligados].filter((k) => !selFol.has(k));
      await ligarFolios(agregar, factura.id); await desligarFolios(quitar);
      setMensaje(`Folios guardados: ${agregar.length} ligados${quitar.length ? `, ${quitar.length} quitados` : ""}.`);
      await cargarFolios(factura);
    } catch (e) { setMensaje(e.message); }
    setGuardandoFol(false);
  };
  // Folios de traslado (autobuses): los ligados a esta factura + los pendientes (devengo) del contrato
  const [foliosT, setFoliosT] = useState({ lista: [], ligados: new Set() });
  const [selFolT, setSelFolT] = useState(new Set());
  const [guardandoFolT, setGuardandoFolT] = useState(false);
  const cargarFoliosTras = async (fac) => {
    if (!fac?.contrato_id) { setFoliosT({ lista: [], ligados: new Set() }); return; }
    const fs = await foliosTrasladoDelContrato(fac.contrato_id);
    const lista = fs.filter((f) => f.factura_id === fac.id || estatusFolioTraslado(f) === "devengo");
    const ligados = new Set(lista.filter((f) => f.factura_id === fac.id).map((f) => f.folio));
    setFoliosT({ lista, ligados }); setSelFolT(new Set(ligados));
  };
  const guardarFoliosTras = async () => {
    setGuardandoFolT(true);
    try {
      const agregar = [...selFolT].filter((k) => !foliosT.ligados.has(k));
      const quitar = [...foliosT.ligados].filter((k) => !selFolT.has(k));
      await ligarFoliosTraslado(agregar, factura.id); await desligarFoliosTraslado(quitar);
      setMensaje(`Folios de traslado guardados: ${agregar.length} ligados${quitar.length ? `, ${quitar.length} quitados` : ""}.`);
      await cargarFoliosTras(factura);
    } catch (e) { setMensaje(e.message); }
    setGuardandoFolT(false);
  };

  async function cargar() {
    const [rFac, rHist, rAlertas, rDet, rOfi] = await Promise.all([
      supabase.from("facturas").select(
        "id, created_at, folio_ingreso, folio_proveedor, importe_factura, validacion_ok, diferencia_importe, fecha_factura, periodo_inicio, periodo_fin, vigencia_alerta, estatus_general, estatus_firmas, estatus_pedido_recepcion, cr_contrarecibo, fecha_pago, clave_cbi, centro_costo, numero_pedido, numero_recepcion, capitulo_id, partida_id, contrato_id, proveedor_id, orden_compra, motivo_devolucion, fecha_devolucion, reingresos, anulada, sustituida_por_id, sustituye_a_id, contratos ( numero_interno ), proveedores ( razon_social ), capitulos ( nombre ), partidas ( cuenta_finat, cuenta_prei, centro_costo, nombre )"
      ).eq("id", facturaId).single(),
      supabase.from("factura_estatus_historial").select("circuito, estatus, fecha, usuarios ( nombre )").eq("factura_id", facturaId).order("fecha", { ascending: true }),
      supabase.from("alertas_config").select("circuito, estatus, dias_umbral"),
      supabase.from("factura_detalle").select("cantidad, num_pacientes, num_acompanantes, contrato_servicios ( nombre_servicio, precio_unitario )").eq("factura_id", facturaId),
      supabase.from("oficios").select("tipo, folio, created_at, motivo").contains("factura_ids", [facturaId]).order("created_at", { ascending: true }),
    ]);
    setOficiosFac((rOfi && rOfi.data) || []);

    if (rFac.error || !rFac.data) {
      setMensaje("No se pudo cargar la factura: " + (rFac.error?.message || "no existe"));
      setCargando(false);
      return;
    }
    setFactura(rFac.data);
    setHistorial(rHist.data || []);
    // Escaneo adjunto de la factura (si la tabla aún no existe, queda en null sin romper)
    supabase.from("factura_adjuntos").select("path, nombre, subido_at").eq("factura_id", facturaId).maybeSingle().then(({ data }) => setAdjunto(data || null)).catch(() => setAdjunto(null));
    // Semáforo de dictamen (solo facturas sin pagar con contrato); no detiene la pantalla
    if (rFac.data.contrato_id && rFac.data.estatus_general !== "gasto_reflejado" && !rFac.data.anulada)
      cargarContrato(rFac.data.contrato_id).then((d) => setSemDic(semaforoDe(d))).catch(() => setSemDic(null));
    else setSemDic(null);
    cargarFolios(rFac.data).catch(() => {});
    cargarFoliosTras(rFac.data).catch(() => {});
    const m = {};
    (rAlertas.data || []).forEach((a) => (m[`${a.circuito}:${a.estatus}`] = a.dias_umbral));
    setAlertasMap(m);
    setDetalle((rDet.data || []).map((d) => {
      const precio = Number(d.contrato_servicios?.precio_unitario) || 0;
      const cant = Number(d.cantidad) || 0;
      return { nombre: d.contrato_servicios?.nombre_servicio || "—", cant, precio, importe: cant * precio, pacientes: d.num_pacientes, acompanantes: d.num_acompanantes };
    }));
    // Cruce de la clave (compra emergente): descripción + cuenta desde cb_claves.
    const clave = String(rFac.data.clave_cbi ?? "").trim();
    if (clave) {
      const { data: ci } = await supabase.from("cb_claves")
        .select("descripcion, cuenta_prei, centro_costo, precio").eq("clave", clave).maybeSingle();
      setClaveInfo(ci ? { ...ci, clave } : { clave, centro_costo: rFac.data.centro_costo || null });
    } else {
      setClaveInfo(null);
    }
    // Rol del usuario (para el permiso de eliminar)
    try {
      const { data: userData } = await supabase.auth.getUser();
      const authId = userData?.user?.id;
      if (authId) {
        const { data: perfil } = await supabase.from("usuarios").select("rol").eq("auth_id", authId).maybeSingle();
        setRol(perfil?.rol || null);
      }
    } catch { /* sin perfil */ }
    setCargando(false);
  }

  useEffect(() => {
    let activo = true;
    (async () => { await cargar(); if (!activo) return; })();
    return () => { activo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facturaId]);

  async function cambiar(campo, valor) {
    setMensaje("");
    const { data: sesion } = await supabase.auth.getSession();
    if (!sesion?.session) {
      setMensaje("Tu sesión no es válida. Vuelve a iniciar sesión e inténtalo de nuevo.");
      return;
    }
    // Al marcar GASTO REFLEJADO es OBLIGATORIO el contra-recibo (CR).
    const extra = {};
    if (campo === "estatus_general" && valor === "gasto_reflejado") {
      let cr = String(factura?.cr_contrarecibo ?? "").trim();
      if (!cr) {
        cr = (window.prompt("Para marcar GASTO REFLEJADO es obligatorio el contra-recibo (CR).\n\nCaptura el número de CR:", "") || "").trim();
        if (!cr) { setMensaje("No se marcó gasto reflejado: es obligatorio capturar el contra‑recibo (CR)."); return; }
        extra.cr_contrarecibo = cr;
      }
      if (!factura?.fecha_pago) extra.fecha_pago = new Date().toISOString().slice(0, 10);
    }
    // Al marcar P&R como RECIBIDO, capturar número de pedido y de recepción.
    if (campo === "estatus_pedido_recepcion" && valor === "generado") {
      let ped = String(factura?.numero_pedido ?? "").trim();
      let rec = String(factura?.numero_recepcion ?? "").trim();
      if (!ped) {
        ped = (window.prompt("Llegó el Pedido y Recepción.\n\nNúmero de PEDIDO:", "") || "").trim();
        if (!ped) { setMensaje("No se registró: falta el número de pedido."); return; }
        extra.numero_pedido = ped;
      }
      if (!rec) {
        rec = (window.prompt("Número de RECEPCIÓN:", "") || "").trim();
        if (!rec) { setMensaje("No se registró: falta el número de recepción."); return; }
        extra.numero_recepcion = rec;
      }
    }
    setGuardando(campo);
    try {
      const { data, error } = await supabase
        .from("facturas")
        .update({ [campo]: valor, ...extra })
        .eq("id", facturaId)
        .select("id");
      if (error) {
        setMensaje("No se pudo cambiar el estatus: " + error.message);
      } else if (!data || data.length === 0) {
        setMensaje("El cambio NO se guardó (0 filas afectadas). Puede ser sesión o permisos; recarga o vuelve a iniciar sesión.");
      } else {
        await cargar();
      }
    } catch (err) {
      setMensaje("Error al cambiar el estatus: " + err.message);
    } finally {
      setGuardando(null);
    }
  }

  // Reingreso: la MISMA factura vuelve a "en_revision" (editable) y se cuenta.
  async function reingresar() {
    if (!window.confirm("¿Reingresar la MISMA factura? Volverá a 'En revisión' y podrás corregir su detalle.")) return;
    setMensaje(""); setGuardando("dev");
    try {
      const { error } = await supabase.from("facturas").update({
        estatus_general: "en_revision",
        reingresos: (factura.reingresos || 0) + 1,
        fecha_reingreso: new Date().toISOString(),
      }).eq("id", facturaId);
      if (error) throw error;
      await cargar();
      setMensaje("");
    } catch (err) { setMensaje("No se pudo reingresar: " + err.message); }
    finally { setGuardando(null); }
  }

  // Re-factura: se crea una factura NUEVA (folio nuevo) enlazada; la original se anula.
  async function crearRefactura() {
    setMensaje("");
    if (!rfFolio.trim()) { setMensaje("Captura el folio de la NUEVA factura del proveedor."); return; }
    const imp = parseFloat(rfImporte);
    if (Number.isNaN(imp) || imp <= 0) { setMensaje("Captura el importe de la nueva factura."); return; }
    if (!rfIni || !rfFin) { setMensaje("Indica el periodo de la nueva factura."); return; }
    if (rfFin < rfIni) { setMensaje("La fecha fin no puede ser anterior a la inicio."); return; }
    setGuardando("dev");
    try {
      const { data: userData } = await supabase.auth.getUser();
      const authId = userData?.user?.id ?? null;
      let createdBy = null;
      if (authId) { const { data: perfil } = await supabase.from("usuarios").select("id").eq("auth_id", authId).maybeSingle(); createdBy = perfil?.id ?? null; }
      if (!createdBy) { setMensaje("Tu usuario no está dado de alta en 'usuarios'."); setGuardando(null); return; }

      const anio = new Date(rfIni + "T00:00:00").getFullYear();
      // El folio de ingreso se asigna al guardar (reintenta si choca con otra captura simultánea).
      const { data: nueva, error: eIns } = await insertarFacturaConFolio({
        folio_proveedor: rfFolio.trim(),
        capitulo_id: factura.capitulo_id,
        partida_id: factura.partida_id,
        contrato_id: factura.contrato_id,
        proveedor_id: factura.proveedor_id,
        orden_compra: factura.orden_compra || null,
        periodo_inicio: rfIni,
        periodo_fin: rfFin,
        importe_factura: imp,
        estatus_general: "capturada",
        sustituye_a_id: factura.id,
        created_by: createdBy,
      }, prefijoDe(factura.capitulos?.nombre), anio);
      if (eIns) throw eIns;

      // Anular la original y enlazarla a la re-factura
      const { error: eUpd } = await supabase.from("facturas").update({
        anulada: true, sustituida_por_id: nueva.id,
      }).eq("id", factura.id);
      if (eUpd) throw eUpd;

      // Liberar sus folios de subrogados: vuelven a devengo para que la NUEVA factura los ampare.
      try { await liberarFoliosDeFactura(factura.id); } catch { /* no bloquea la re-factura */ }
      try { await liberarFoliosTrasladoDeFactura(factura.id); } catch { /* no bloquea la re-factura */ }

      router.push(`/facturas/${nueva.id}/detalle`);
    } catch (err) { setMensaje("No se pudo crear la re-factura: " + err.message); setGuardando(null); }
  }

  const puedeEliminar = rol === "jefe_presupuesto" || rol === "jefa_finanzas";
  async function eliminarFactura() {
    if (!factura) return;
    if (!window.confirm(`¿Eliminar DEFINITIVAMENTE la factura ${factura.folio_ingreso} (folio ${factura.folio_proveedor})?\n\nEsta acción NO se puede deshacer.`)) return;
    setEliminando(true); setMensaje("");
    // Liberar sus folios de subrogados antes de eliminar (vuelven a devengo).
    try { await liberarFoliosDeFactura(factura.id); } catch { /* no bloquea la eliminación */ }
    try { await liberarFoliosTrasladoDeFactura(factura.id); } catch { /* no bloquea la eliminación */ }
    const { error } = await supabase.rpc("fn_eliminar_factura", { p_factura_id: factura.id });
    if (error) { setMensaje("No se pudo eliminar: " + error.message); setEliminando(false); return; }
    router.push("/facturas");
  }

  // Corregir fechas de captura (fecha de factura / periodo)
  const puedeEditar = ["auo", "jefe_presupuesto", "jefa_finanzas"].includes(rol);
  function abrirEditFechas() {
    setFFact(factura.fecha_factura || "");
    setFIni(factura.periodo_inicio || "");
    setFFin(factura.periodo_fin || "");
    setEditFechas(true);
  }
  async function guardarFechas() {
    setGuardandoFechas(true); setMensaje("");
    const { error } = await supabase.from("facturas").update({
      fecha_factura: fFact || null,
      periodo_inicio: fIni || factura.periodo_inicio,
      periodo_fin: fFin || factura.periodo_fin,
    }).eq("id", factura.id);
    if (error) { setMensaje("No se pudo actualizar la fecha: " + error.message); setGuardandoFechas(false); return; }
    setEditFechas(false); setGuardandoFechas(false);
    await cargar();
  }

  // ---- Escaneo (PDF) de la factura: subir, ver, quitar ----
  const subirAdjunto = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    setSubiendoAdj(true); setMensaje("");
    try {
      const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
      const path = `${facturaId}/${Date.now()}.${ext}`;
      if (adjunto?.path) await supabase.storage.from("facturas").remove([adjunto.path]);
      const { error: eUp } = await supabase.storage.from("facturas").upload(path, file, { upsert: true, contentType: file.type || undefined });
      if (eUp) throw new Error(/bucket|not found/i.test(eUp.message) ? "Falta crear el almacenamiento: corre la migración 103." : eUp.message);
      const { error: eU } = await supabase.from("factura_adjuntos").upsert({ factura_id: facturaId, path, nombre: file.name, subido_at: new Date().toISOString() }, { onConflict: "factura_id" });
      if (eU) throw new Error(/factura_adjuntos|does not exist|relation/i.test(eU.message) ? "Falta la tabla del escaneo: corre la migración 103." : eU.message);
      setAdjunto({ path, nombre: file.name, subido_at: new Date().toISOString() });
    } catch (err) { setMensaje("No se pudo adjuntar el PDF: " + err.message); }
    finally { setSubiendoAdj(false); }
  };
  const verAdjunto = async () => {
    setMensaje("");
    const { data, error } = await supabase.storage.from("facturas").createSignedUrl(adjunto.path, 3600);
    if (error) { setMensaje("No se pudo abrir el PDF: " + error.message); return; }
    setVerAdj({ url: data.signedUrl, nombre: adjunto.nombre || "documento" });
  };
  const quitarAdjunto = async () => {
    if (!window.confirm("¿Quitar el PDF escaneado de esta factura?")) return;
    setMensaje("");
    if (adjunto?.path) await supabase.storage.from("facturas").remove([adjunto.path]);
    const { error } = await supabase.from("factura_adjuntos").delete().eq("factura_id", facturaId);
    if (error) { setMensaje("No se pudo quitar: " + error.message); return; }
    setAdjunto(null);
  };

  if (cargando) return <p style={{ padding: 8 }}>Cargando…</p>;
  if (!factura) {
    return (
      <div>
        <p style={{ color: "var(--rojo)" }}>{mensaje || "Factura no encontrada."}</p>
        <Link href="/facturas">← Todas las facturas</Link>
      </div>
    );
  }

  // Genera pedido-recepción: Integrales + cuentas de Área Médica 51251019/06/18.
  const cuentaFactura = factura.partidas?.cuenta_finat || factura.partidas?.cuenta_prei;
  // Codificación: centro de costos de la factura (o, si no se guardó, el de la cuenta).
  const ccFactura = String(factura.centro_costo || factura.partidas?.centro_costo || "").trim();
  // Traslado de pacientes: hay captura de pacientes/acompañantes en algún renglón.
  const hayTraslado = detalle.some((d) => d.pacientes != null || d.acompanantes != null);
  const generaPR = generaPedidoRecepcion(factura.capitulos?.nombre, cuentaFactura);
  // Candado cruzado: solo se puede AVANZAR general a "enviada_ooad" si firmas (y pedido en Integrales) están completos.
  const idxGen = FLUJO_GENERAL.indexOf(factura.estatus_general);
  const nextGen = idxGen >= 0 && idxGen < FLUJO_GENERAL.length - 1 ? FLUJO_GENERAL[idxGen + 1] : null;
  const capNombre = factura.capitulos?.nombre;
  const sinAdminContrato = capNombre === "Compra Emergente";
  // El escaneo de factura aplica desde el ejercicio 2027 (por fecha de captura) y no en Compra Emergente.
  const aplicaEscaneo = capNombre !== "Compra Emergente" && Number(String(factura.created_at || "").slice(0, 4)) >= EJERCICIO_ESCANEO_DESDE;
  const flujoFirmas = flujoFirmasDe(capNombre); // circuito corto en CE (sin admin de contrato)
  const bloqueoOoad = nextGen === "enviada_ooad" && !puedeEnviarOoad(factura.estatus_firmas, generaPR ? factura.estatus_pedido_recepcion : "generado", capNombre);

  return (
    <div style={{ maxWidth: 900, margin: "0 auto" }}>
      <nav style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 8 }}>
        <Link href="/" style={{ color: "var(--verde)" }}>Inicio</Link> › <Link href="/facturas" style={{ color: "var(--verde)" }}>Facturas</Link> › <span>Folio {factura.folio_proveedor}</span>
      </nav>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 4, flexWrap: "wrap" }}>
        <button type="button" className="boton secundario" onClick={() => { if (typeof window !== "undefined" && window.history.length > 1) router.back(); else router.push("/facturas"); }} style={{ fontSize: 13 }}>← Regresar</button>
        {puedeEliminar && (
          <button type="button" onClick={eliminarFactura} disabled={eliminando}
            style={{ marginLeft: "auto", fontSize: 13, background: "transparent", color: "var(--rojo)", border: "1px solid var(--rojo)", borderRadius: 8, padding: "6px 12px", cursor: "pointer" }}>
            {eliminando ? "Eliminando…" : "🗑 Eliminar factura"}
          </button>
        )}
      </div>
      <h1 style={{ fontSize: 22, margin: "6px 0 2px" }}>{factura.folio_ingreso}</h1>
      <p style={{ fontSize: 13, color: "var(--texto-suave)", marginTop: 0 }}>Folio proveedor {factura.folio_proveedor}</p>
      {factura.orden_compra && (
        <div style={{ display: "inline-flex", alignItems: "center", gap: 8, background: "var(--verde-claro)", color: "var(--verde-oscuro)", border: "1px solid var(--verde-oscuro)", borderRadius: 8, padding: "6px 12px", fontSize: 13.5, margin: "2px 0 4px" }}>
          <span style={{ textTransform: "uppercase", fontSize: 11, letterSpacing: 0.4, opacity: 0.85 }}>Orden de Compra</span>
          <strong style={{ fontFamily: "monospace", fontSize: 15 }}>{factura.orden_compra}</strong>
        </div>
      )}

      {semDic && (() => { const s = semDic.sem.get(factura.id); return <SemaforoDictamen s={s} disponible={semDic.disponibleDe(s?.dictamen)} resumen={semDic.resumenDe(s?.dictamen)} />; })()}

      {/* Resumen */}
      <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px", margin: "12px 0", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 14 }}>
        <div><strong>Proveedor:</strong> {factura.proveedores?.razon_social ?? "—"}</div>
        <div><strong>Contrato:</strong> {factura.contratos?.numero_interno ?? "—"}</div>
        <div>
          <strong>Fecha de factura:</strong> {factura.fecha_factura || "—"}
          {puedeEditar && !editFechas && (
            <button type="button" onClick={abrirEditFechas} style={{ marginLeft: 8, fontSize: 12, padding: "1px 8px", border: "1px solid var(--borde)", borderRadius: 6, background: "var(--blanco)", cursor: "pointer" }}>✏️ editar</button>
          )}
          <div style={{ marginTop: 2 }}><strong>Periodo:</strong> {factura.periodo_inicio} → {factura.periodo_fin}</div>
        </div>
        <div><strong>Importe:</strong> {money(factura.importe_factura)}</div>
        {editFechas && (
          <div style={{ gridColumn: "1 / -1", marginTop: 4, padding: "12px", border: "1px solid var(--borde)", borderRadius: 8, background: "var(--fondo, #f8f8f8)", display: "flex", gap: 14, alignItems: "flex-end", flexWrap: "wrap" }}>
            <label style={{ fontSize: 12.5 }}>Fecha de factura<br /><input type="date" value={fFact} onChange={(e) => setFFact(e.target.value)} /></label>
            <label style={{ fontSize: 12.5 }}>Periodo inicio<br /><input type="date" value={fIni} onChange={(e) => setFIni(e.target.value)} /></label>
            <label style={{ fontSize: 12.5 }}>Periodo fin<br /><input type="date" value={fFin} onChange={(e) => setFFin(e.target.value)} /></label>
            <button type="button" className="boton" onClick={guardarFechas} disabled={guardandoFechas}>{guardandoFechas ? "Guardando…" : "Guardar fechas"}</button>
            <button type="button" className="boton secundario" onClick={() => setEditFechas(false)} disabled={guardandoFechas}>Cancelar</button>
          </div>
        )}
        <div><strong>Validación:</strong>{" "}
          {factura.validacion_ok === true ? <span style={{ color: "var(--verde-oscuro)" }}>✓ dentro de tolerancia</span>
            : factura.validacion_ok === false ? <span style={{ color: "var(--rojo)" }}>✗ dif. {money(factura.diferencia_importe)}</span>
            : <span style={{ color: "var(--texto-suave)" }}>sin detalle capturado</span>}
        </div>
        {(factura.estatus_general === "gasto_reflejado" || String(factura.cr_contrarecibo ?? "").trim()) && (
          <div style={{ gridColumn: "1 / -1", marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--borde)", display: "flex", gap: 24, flexWrap: "wrap" }}>
            <div><strong>Contra‑recibo (CR):</strong>{" "}
              {String(factura.cr_contrarecibo ?? "").trim()
                ? <span style={{ fontFamily: "monospace", fontWeight: 700 }}>{formatCR(factura.cr_contrarecibo)}</span>
                : <span style={{ color: "var(--texto-suave)" }}>—</span>}
            </div>
            {factura.fecha_pago && <div><strong>Gasto reflejado:</strong> {factura.fecha_pago}</div>}
          </div>
        )}
        {generaPR && (
          <div style={{ gridColumn: "1 / -1", marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--borde)", display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--texto-suave)" }}>Pedido‑recepción</span>
            {(String(factura.numero_pedido ?? "").trim() || String(factura.numero_recepcion ?? "").trim()) ? (
              <>
                <div><strong>Pedido:</strong> <span style={{ fontFamily: "monospace", fontWeight: 700 }}>{factura.numero_pedido || "—"}</span></div>
                <div><strong>Recepción:</strong> <span style={{ fontFamily: "monospace", fontWeight: 700 }}>{factura.numero_recepcion || "—"}</span></div>
              </>
            ) : (
              <span style={{ color: "var(--ambar)", fontWeight: 600 }}>Aún sin asignar · {LABEL_PEDIDO[factura.estatus_pedido_recepcion] || factura.estatus_pedido_recepcion}</span>
            )}
          </div>
        )}
        {oficiosFac.length > 0 && (
          <div style={{ gridColumn: "1 / -1", marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--borde)" }}>
            <span style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4, color: "var(--texto-suave)" }}>Oficios de esta factura</span>
            <div style={{ display: "grid", gap: 4, marginTop: 5 }}>
              {oficiosFac.map((o) => {
                const lbl = o.tipo === "envio_pago" ? "📨 Envío a pago (OOAD)" : o.tipo === "devolucion" ? "↩️ Devolución al proveedor" : o.tipo === "envio_servicio" ? "✔️ Envío a servicio" : o.tipo;
                return (
                  <div key={o.folio} style={{ fontSize: 13.5 }}>
                    <strong>{lbl}:</strong> <span style={{ fontFamily: "monospace", fontWeight: 700 }}>{o.folio}</span>
                    {o.created_at && <span style={{ color: "var(--texto-suave)", fontSize: 12 }}> · {new Date(o.created_at).toLocaleDateString("es-MX")}</span>}
                    {o.motivo && <span style={{ color: "var(--texto-suave)", fontSize: 12 }}> · {o.motivo}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <div style={{ gridColumn: "1 / -1" }}><Link href={`/facturas/${factura.id}/detalle`}>Ver / capturar detalle de servicios →</Link></div>
      </div>

      {/* Factura escaneada (PDF) — desde el ejercicio 2027, menos Compra Emergente */}
      {aplicaEscaneo && (
        <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px", margin: "12px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>📄 Factura escaneada</h2>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {adjunto ? (
                <>
                  <button className="boton secundario" style={{ fontSize: 13, borderColor: "var(--verde)", color: "var(--verde-oscuro)" }} onClick={verAdjunto}>📄 Ver PDF</button>
                  {puedeEditar && <button className="boton secundario" style={{ fontSize: 13 }} disabled={subiendoAdj} onClick={() => archivoAdj.current?.click()}>{subiendoAdj ? "…" : "Reemplazar"}</button>}
                  {puedeEditar && <button className="boton secundario" style={{ fontSize: 13, color: "var(--rojo)" }} onClick={quitarAdjunto}>Quitar</button>}
                </>
              ) : puedeEditar ? (
                <button className="boton" style={{ fontSize: 13 }} disabled={subiendoAdj} onClick={() => archivoAdj.current?.click()}>{subiendoAdj ? "Subiendo…" : "📎 Adjuntar PDF"}</button>
              ) : (
                <span style={{ fontSize: 13, color: "var(--texto-suave)" }}>Sin escaneo</span>
              )}
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginTop: 6 }}>
            {adjunto
              ? <>{adjunto.nombre}{adjunto.subido_at ? ` · ${new Date(adjunto.subido_at).toLocaleDateString("es-MX")}` : ""}</>
              : "Adjunta aquí el PDF escaneado de la factura para consultarlo después en SIGAF."}
          </div>
          <input ref={archivoAdj} type="file" accept="application/pdf,image/*" style={{ display: "none" }} onChange={subirAdjunto} />
        </div>
      )}

      {/* Clave de cuadro básico (compra emergente): producto, cuenta y centro de costos */}
      {claveInfo && (
        <div style={{ background: "var(--verde-claro)", border: "1px solid var(--verde-oscuro)", borderRadius: 10, padding: "12px 16px", margin: "12px 0", color: "var(--verde-oscuro)" }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4, opacity: 0.8, marginBottom: 4 }}>Clave del producto</div>
          <div style={{ fontFamily: "monospace", fontWeight: 700, fontSize: 15 }}>{claveInfo.clave}</div>
          {claveInfo.descripcion && <div style={{ fontSize: 13.5, marginTop: 4 }}><strong>{claveInfo.descripcion}</strong></div>}
          <div style={{ fontSize: 13, marginTop: 6, display: "flex", gap: 18, flexWrap: "wrap" }}>
            {claveInfo.cuenta_prei && <span>Cuenta <strong>{claveInfo.cuenta_prei}</strong></span>}
            {claveInfo.centro_costo && <span>Centro de costos <strong>{claveInfo.centro_costo}</strong></span>}
            {claveInfo.precio != null && <span>Precio ref. <strong>{money(claveInfo.precio)}</strong></span>}
          </div>
        </div>
      )}

      {/* Codificación (cuenta contable + centro de costos) — para toda factura con contrato */}
      {!claveInfo && cuentaFactura && (
        <div style={{ background: "var(--verde-claro)", border: "1px solid var(--verde-oscuro)", borderRadius: 10, padding: "12px 16px", margin: "12px 0", color: "var(--verde-oscuro)" }}>
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 0.4, opacity: 0.8, marginBottom: 6 }}>Codificación</div>
          <div style={{ fontSize: 13.5, display: "flex", gap: 20, flexWrap: "wrap", alignItems: "baseline" }}>
            {factura.capitulos?.nombre && <span>Capítulo <strong>{factura.capitulos.nombre}</strong></span>}
            <span>Cuenta <strong>{cuentaFactura}</strong></span>
            {ccFactura
              ? <span>Centro de costos <strong>{ccFactura}</strong></span>
              : <span style={{ color: "var(--ambar)", fontWeight: 600 }}>Centro de costos sin asignar</span>}
          </div>
          {factura.partidas?.nombre && <div style={{ fontSize: 13, marginTop: 4, opacity: 0.9 }}>{factura.partidas.nombre}</div>}
        </div>
      )}

      {/* Folios de subrogados que cobra esta factura. Al estar PAGADA quedan atrapados (solo lectura). */}
      {folios.lista.length > 0 && !factura.anulada && (
        <div>
          <SelectorFolios folios={folios.lista} seleccion={selFol} onCambio={setSelFol} importeFactura={factura.importe_factura}
            bloqueado={factura.estatus_general === "gasto_reflejado"}
            titulo={`Folios de subrogados de esta factura (${folios.ligados.size} ligados)`} />
          {factura.estatus_general !== "gasto_reflejado" && (selFol.size !== folios.ligados.size || [...selFol].some((k) => !folios.ligados.has(k))) && (
            <button className="boton" onClick={guardarFolios} disabled={guardandoFol} style={{ marginBottom: 10 }}>{guardandoFol ? "Guardando…" : "Guardar folios"}</button>
          )}
        </div>
      )}

      {/* Folios de traslado (autobuses) que cobra esta factura. Al estar PAGADA quedan atrapados (solo lectura). */}
      {foliosT.lista.length > 0 && !factura.anulada && (
        <div>
          <SelectorFoliosTraslado folios={foliosT.lista} seleccion={selFolT} onCambio={setSelFolT} importeFactura={factura.importe_factura}
            bloqueado={factura.estatus_general === "gasto_reflejado"}
            titulo={`Folios de traslado de esta factura (${foliosT.ligados.size} ligados)`} />
          {factura.estatus_general !== "gasto_reflejado" && (selFolT.size !== foliosT.ligados.size || [...selFolT].some((k) => !foliosT.ligados.has(k))) && (
            <button className="boton" onClick={guardarFoliosTras} disabled={guardandoFolT} style={{ marginBottom: 10 }}>{guardandoFolT ? "Guardando…" : "Guardar folios"}</button>
          )}
        </div>
      )}

      {/* Servicios capturados (desglose) */}
      <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px", margin: "12px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <h2 style={{ fontSize: 15, margin: 0 }}>Servicios capturados</h2>
          <Link href={`/facturas/${factura.id}/detalle`} style={{ fontSize: 12 }}>Editar desglose →</Link>
        </div>
        {detalle.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--texto-suave)", margin: "10px 0 0" }}>Esta factura no tiene desglose de servicios capturado.</p>
        ) : (
          <div style={{ overflowX: "auto", marginTop: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <th style={{ textAlign: "left", fontSize: 12, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)" }}>Concepto</th>
                <th style={{ textAlign: "right", fontSize: 12, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)" }}>Cantidad</th>
                {hayTraslado && <th style={{ textAlign: "right", fontSize: 12, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)" }}>Pacientes</th>}
                {hayTraslado && <th style={{ textAlign: "right", fontSize: 12, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)" }}>Acompañantes</th>}
                <th style={{ textAlign: "right", fontSize: 12, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)" }}>Precio</th>
                <th style={{ textAlign: "right", fontSize: 12, color: "var(--texto-suave)", padding: "6px 8px", borderBottom: "1px solid var(--borde)" }}>Importe</th>
              </tr></thead>
              <tbody>
                {detalle.map((d, i) => (
                  <tr key={i}>
                    <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13.5 }}>{d.nombre}</td>
                    <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13.5, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{d.cant}</td>
                    {hayTraslado && <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13.5, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{d.pacientes ?? "—"}</td>}
                    {hayTraslado && <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13.5, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{d.acompanantes ?? "—"}</td>}
                    <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13.5, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(d.precio)}</td>
                    <td style={{ padding: "6px 8px", borderBottom: "1px solid var(--borde)", fontSize: 13.5, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(d.importe)}</td>
                  </tr>
                ))}
                <tr>
                  <td style={{ padding: "8px", borderTop: "2px solid #333", fontWeight: 700 }} colSpan={hayTraslado ? 2 : 3}>Total del desglose</td>
                  {hayTraslado && <td style={{ padding: "8px", borderTop: "2px solid #333", fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{detalle.reduce((s, d) => s + (Number(d.pacientes) || 0), 0)}</td>}
                  {hayTraslado && <td style={{ padding: "8px", borderTop: "2px solid #333", fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{detalle.reduce((s, d) => s + (Number(d.acompanantes) || 0), 0)}</td>}
                  {hayTraslado && <td style={{ padding: "8px", borderTop: "2px solid #333" }}></td>}
                  <td style={{ padding: "8px", borderTop: "2px solid #333", fontWeight: 700, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{money(detalle.reduce((s, d) => s + d.importe, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {factura.vigencia_alerta === "sin_vigencia" && (
        <div style={{ background: "var(--rojo-claro)", color: "var(--rojo)", padding: "8px 12px", borderRadius: 8, fontSize: 13, marginBottom: 10 }}>⚠️ El periodo cae fuera de la vigencia del contrato.</div>
      )}
      {factura.vigencia_alerta === "por_vencer" && (
        <div style={{ background: "var(--ambar-claro)", color: "var(--ambar)", padding: "8px 12px", borderRadius: 8, fontSize: 13, marginBottom: 10 }}>⚠️ La vigencia del contrato está por vencer.</div>
      )}

      {/* Enlaces de re-factura */}
      {factura.anulada && (
        <div style={{ background: "var(--ambar-claro)", color: "var(--ambar)", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 10 }}>
          🚫 Esta factura fue <strong>anulada</strong> (re-facturada). No cuenta en montos.
          {factura.sustituida_por_id && <> Sustituida por <Link href={`/facturas/${factura.sustituida_por_id}`}>la nueva factura →</Link></>}
        </div>
      )}
      {factura.sustituye_a_id && (
        <div style={{ background: "var(--verde-claro)", color: "var(--verde-oscuro)", padding: "8px 12px", borderRadius: 8, fontSize: 13, marginBottom: 10 }}>
          🔁 Esta factura <strong>sustituye</strong> a una devuelta. <Link href={`/facturas/${factura.sustituye_a_id}`}>Ver la factura original →</Link>
        </div>
      )}

      {/* Panel: RESOLVER DEVOLUCIÓN (solo si está devuelta y no anulada) */}
      {factura.estatus_general === "devuelta_proveedor" && !factura.anulada && (
        <div style={{ background: "var(--blanco)", border: "2px solid var(--ambar)", borderRadius: 10, padding: "14px 16px", marginBottom: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 700 }}>↩ Resolver devolución</div>
          <div style={{ fontSize: 13, color: "var(--texto-suave)", marginTop: 2 }}>
            Devuelta el {factura.fecha_devolucion ? fechaCorta(factura.fecha_devolucion) : "—"}
            {factura.reingresos > 0 ? ` · ${factura.reingresos} reingreso(s) previo(s)` : ""}.
          </div>
          {factura.motivo_devolucion && <div style={{ fontSize: 13, marginTop: 6 }}><strong>Motivo:</strong> {factura.motivo_devolucion}</div>}

          {accionDev !== "refactura" ? (
            <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
              <button className="boton" onClick={reingresar} disabled={guardando === "dev"}>
                {guardando === "dev" ? "Aplicando…" : "Reingreso (misma factura)"}
              </button>
              <button className="boton secundario" disabled={guardando === "dev"}
                onClick={() => { setAccionDev("refactura"); setRfFolio(""); setRfImporte(String(factura.importe_factura || "")); setRfIni(factura.periodo_inicio || ""); setRfFin(factura.periodo_fin || ""); }}>
                Re-factura (CFDI nuevo)
              </button>
            </div>
          ) : (
            <div style={{ marginTop: 12, borderTop: "1px solid var(--borde)", paddingTop: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Nueva factura (sustituye a {factura.folio_ingreso})</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>Folio del proveedor (nuevo)
                  <input type="text" value={rfFolio} onChange={(e) => setRfFolio(e.target.value)} style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid var(--borde)", marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>Importe (total con IVA)
                  <input type="number" step="0.01" min="0" value={rfImporte} onChange={(e) => setRfImporte(e.target.value)} style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid var(--borde)", marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>Periodo — inicio
                  <input type="date" value={rfIni} onChange={(e) => setRfIni(e.target.value)} style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid var(--borde)", marginTop: 4 }} />
                </label>
                <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>Periodo — fin
                  <input type="date" value={rfFin} onChange={(e) => setRfFin(e.target.value)} style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid var(--borde)", marginTop: 4 }} />
                </label>
              </div>
              <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 8 }}>Se creará con folio de ingreso nuevo; esta factura quedará anulada y enlazada. Luego capturarás su subtotal/desglose.</div>
              <div style={{ display: "flex", gap: 10, marginTop: 10 }}>
                <button className="boton" onClick={crearRefactura} disabled={guardando === "dev"}>{guardando === "dev" ? "Creando…" : "Crear re-factura"}</button>
                <button className="boton secundario" onClick={() => setAccionDev(null)} disabled={guardando === "dev"}>Cancelar</button>
              </div>
            </div>
          )}
          {mensaje && <p style={{ fontSize: 13, color: "var(--rojo)", marginTop: 10 }}>{mensaje}</p>}
        </div>
      )}

      {/* Aviso de la etapa en que se encuentra la factura */}
      {(() => {
        const g = factura.estatus_general, f = factura.estatus_firmas;
        let msg = null;
        if (g === "gasto_reflejado") msg = "✅ Esta factura ya tiene el gasto reflejado (pagada).";
        else if (g === "en_tramite_ooad") msg = "🏛️ Esta factura está en trámite en la OOAD.";
        else if (g === "enviada_ooad") msg = "📤 Esta factura fue enviada a la OOAD para su pago.";
        else if (f === "autorizada_admin_contrato") msg = "✍️ Autorizada por el Administrador del Contrato.";
        else if (f === "envio_firmas_admin_contrato") msg = "📤 Enviada a firma del Administrador del Contrato.";
        else if (f === "autorizada_servicio") msg = "✍️ Validada por el servicio.";
        else if (f === "envio_firmas_servicio") msg = "📤 Esta factura se encuentra en validación por el servicio.";
        return msg ? (
          <div style={{ background: "var(--verde-claro)", color: "var(--verde-oscuro)", padding: "8px 12px", borderRadius: 8, fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{msg}</div>
        ) : null;
      })()}

      {/* Eje general */}
      <div style={{ marginTop: 6 }}>
        <Stepper titulo="Estatus general" flujo={FLUJO_GENERAL} labels={LABEL_GENERAL} actual={factura.estatus_general} historial={historial} circuito="general" alertasMap={alertasMap} />
      </div>

      {/* Circuitos en paralelo */}
      <div style={{ display: "flex", gap: 14, marginTop: 14, flexWrap: "wrap" }}>
        <Stepper titulo="Circuito de firmas" flujo={flujoFirmas} labels={LABEL_FIRMAS} actual={factura.estatus_firmas} historial={historial} circuito="firmas" alertasMap={alertasMap} />
        {generaPR && <Stepper titulo="Circuito de pedido-recepción" flujo={FLUJO_PEDIDO} labels={LABEL_PEDIDO} actual={factura.estatus_pedido_recepcion} historial={historial} circuito="pedido_recepcion" alertasMap={alertasMap} />}
      </div>

      {/* Avance guiado (candados: solo un paso a la vez) */}
      <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "14px 16px", marginTop: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Avanzar la factura</div>
        <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 2 }}>Sigue el ciclo paso a paso. Cada eje solo avanza (o retrocede) una etapa a la vez.</div>

        <GuidedControl
          label="Estatus general"
          flujo={FLUJO_GENERAL} labels={LABEL_GENERAL} actual={factura.estatus_general}
          onSet={(v) => cambiar("estatus_general", v)} guardando={guardando === "estatus_general"}
          avanzarBloqueado={bloqueoOoad}
          hint={sinAdminContrato ? "Compra Emergente: requiere solo la validación del servicio para enviar a OOAD" : generaPR ? "Requiere firmas y pedido-recepción completos para enviar a OOAD" : "Requiere firmas completas para enviar a OOAD"}
          oficio={factura.estatus_general === "enviada_ooad"
            ? <BotonOficio href={`/facturas?accion=pago&id=${factura.id}`} texto="Imprimir oficio de envío a pago (OOAD)" />
            : null}
        />

        <GuidedControl
          label="Circuito de firmas"
          flujo={flujoFirmas} labels={LABEL_FIRMAS} actual={factura.estatus_firmas}
          onSet={(v) => cambiar("estatus_firmas", v)} guardando={guardando === "estatus_firmas"}
          oficio={factura.estatus_firmas === "envio_firmas_servicio"
            ? <BotonOficio href={`/facturas?accion=memo&id=${factura.id}`} texto="Imprimir memo de envío al servicio" />
            : null}
        />

        {generaPR ? (
          <GuidedControl
            label="Circuito de pedido-recepción"
            flujo={FLUJO_PEDIDO} labels={LABEL_PEDIDO} actual={factura.estatus_pedido_recepcion}
            onSet={(v) => cambiar("estatus_pedido_recepcion", v)} guardando={guardando === "estatus_pedido_recepcion"}
          />
        ) : (
          <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 12, borderTop: "1px solid var(--borde)", paddingTop: 12 }}>Este capítulo no genera pedido-recepción (no aplica módulo de compras / PREI II).</p>
        )}

        {mensaje && <p style={{ fontSize: 13, color: "var(--rojo)", marginTop: 10 }}>{mensaje}</p>}
      </div>

      {/* Visor del escaneo de la factura dentro de SIGAF */}
      {verAdj && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", flexDirection: "column", padding: 16 }} onClick={(e) => { if (e.target === e.currentTarget) setVerAdj(null); }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--blanco)", borderRadius: "10px 10px 0 0", padding: "10px 14px" }}>
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: 11, color: "var(--texto-suave)", textTransform: "uppercase", letterSpacing: ".04em" }}>Factura escaneada · {factura.folio_ingreso}</span>
              <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{verAdj.nombre}</span>
            </div>
            <a className="boton secundario" href={verAdj.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>Abrir en pestaña ↗</a>
            <button className="boton" onClick={() => setVerAdj(null)}>Cerrar</button>
          </div>
          <iframe title="Factura escaneada" src={verAdj.url} style={{ flex: 1, width: "100%", border: "none", borderRadius: "0 0 10px 10px", background: "#fff" }} />
        </div>
      )}
    </div>
  );
}
