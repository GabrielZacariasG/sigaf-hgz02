"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";
import Icon from "../../components/Icon";
import {
  FLUJO_GENERAL, LABEL_GENERAL,
  FLUJO_FIRMAS, LABEL_FIRMAS,
  FLUJO_PEDIDO, LABEL_PEDIDO,
  puedeEnviarOoad, generaPedidoRecepcion, periodoTxt, pasivosPrimero,
  FIRMAS_COMPLETO, SIN_ADMIN_CONTRATO,
} from "../../../lib/estatus";
import { leerTodo } from "../../../lib/paginar";
import { liberarFoliosDeFactura } from "../../../lib/subrogadosCarga";
import { liberarFoliosTrasladoDeFactura } from "../../../lib/trasladosCarga";
import { formatCR } from "../../../lib/formatoCR";
import { EJERCICIO_ACTUAL, EJERCICIOS } from "../../../lib/ejercicio";
import ResumenServicios from "./ResumenServicios";

// Estatus generales desde los que una factura puede salir a pago con oficio EP.
const ORIGEN_OOAD = ["capturada", "en_revision", "enviada_ooad"];
// ¿Puede ir en un oficio de envío a pago? (mismas reglas que el candado de la BD)
function motivoNoOoad(f) {
  if (!ORIGEN_OOAD.includes(f.estatus_general)) return `ya está en "${LABEL_GENERAL[f.estatus_general] || f.estatus_general}"`;
  const pr = generaPedidoRecepcion(f.capNom, f.partidas?.cuenta_finat || f.partidas?.cuenta_prei);
  if (!puedeEnviarOoad(f.estatus_firmas, pr ? f.estatus_pedido_recepcion : "generado", f.capNom)) {
    return pr && f.estatus_pedido_recepcion !== "generado" ? "le faltan firmas o el pedido-recepción" : "le faltan firmas";
  }
  return null;
}

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const moneyK = (n) => { const v = Number(n) || 0; return v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(0)}k` : money(v); };
const diasEntre = (desde) => Math.max(0, Math.floor((Date.now() - new Date(desde).getTime()) / 86400000));

function ejeInfo(hist, circuito, flujo, valor, alertasMap) {
  const propias = hist.filter((h) => h.circuito === circuito && h.estatus === valor);
  const entrada = propias.length ? propias.reduce((m, h) => (h.fecha > m ? h.fecha : m), propias[0].fecha) : null;
  const dias = entrada != null ? diasEntre(entrada) : null;
  const lim = alertasMap[`${circuito}:${valor}`];
  const estancada = lim != null && dias != null && dias > lim;
  return { entrada, dias, lim, estancada, idx: flujo.indexOf(valor), total: flujo.length - 1 };
}

const ESTATUS_COLOR = {
  capturada: "#6b7280", en_revision: "#b45309", enviada_ooad: "#7c3aed",
  en_tramite_ooad: "#2563eb", gasto_reflejado: "#15803d",
};

// Etapa del PROCESO (combina estatus general + circuito de firmas) para la vista ejecutiva.
function etapaDe(f) {
  if (f.estatus_general === "gasto_reflejado") return "pagada";
  if (f.estatus_general === "devuelta_proveedor") return "devuelta";
  if (["enviada_ooad", "en_tramite_ooad"].includes(f.estatus_general)) return "ooad";
  if (["envio_firmas_admin_contrato", "autorizada_admin_contrato"].includes(f.estatus_firmas)) return "adm_contrato";
  if (["envio_firmas_servicio", "autorizada_servicio"].includes(f.estatus_firmas)) return "servicio";
  return "finanzas"; // capturada / en_revision, firmas pendiente
}
const ETAPAS = [
  { key: "finanzas", label: "En Finanzas", sub: "captura / revisión", color: "#b45309" },
  { key: "servicio", label: "En Servicio", sub: "validación del servicio", color: "#0e7490" },
  { key: "adm_contrato", label: "En Adm. de Contrato", sub: "firma del administrador", color: "#7c3aed" },
  { key: "ooad", label: "En OOAD", sub: "trámite de pago", color: "#2563eb" },
  { key: "pagada", label: "Pagadas", sub: "gasto reflejado", color: "#15803d" },
];
const ETAPA_LABEL = Object.fromEntries(ETAPAS.map((e) => [e.key, e.label]));

export default function FacturasListaPage() {
  const [facturas, setFacturas] = useState([]);
  const [ejercicio, setEjercicio] = useState(EJERCICIO_ACTUAL); // año a seguir; "todos" = sin filtro
  const [cargando, setCargando] = useState(true);
  const [mensaje, setMensaje] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [fProv, setFProv] = useState("");
  const [fContrato, setFContrato] = useState("");
  const [fEstatus, setFEstatus] = useState(null);
  const [fEtapa, setFEtapa] = useState(null);       // etapa del proceso (pipeline ejecutivo)
  const [fCapitulo, setFCapitulo] = useState(null);
  const [soloCR, setSoloCR] = useState(false);
  const [soloDevSolic, setSoloDevSolic] = useState(false); // devoluciones solicitadas por el servicio
  const [soloEstancadas, setSoloEstancadas] = useState(false);
  const [soloDiscrep, setSoloDiscrep] = useState(false);
  const [ocultarCompl, setOcultarCompl] = useState(false);
  const [agrupar, setAgrupar] = useState("none");
  const [verTodo, setVerTodo] = useState(false);   // mostrar la lista completa sin filtro
  const [abiertos, setAbiertos] = useState({});
  const [sel, setSel] = useState({});         // facturaId -> bool (para enviar al servicio)
  const [memo, setMemo] = useState(null);      // { grupos: [{ jefe, jefatura, filas, folio }] }
  const [ceEnvio, setCeEnvio] = useState(null); // { items } — Compra Emergente esperando elegir destino
  const [oficio, setOficio] = useState(null);  // { tipo:'pago'|'devolucion', docs:[{ prov?, filas, folio, motivo? }] }
  const [enviando, setEnviando] = useState(false);
  const [avisoNoConfirmado, setAvisoNoConfirmado] = useState(false); // imprimieron borrador sin confirmar
  const [provJefes, setProvJefes] = useState({}); // proveedor_id -> [{nombre, jefatura}]
  const [verResumenServ, setVerResumenServ] = useState(false); // resumen de facturas en servicio (reuniones)
  const [deepHecho, setDeepHecho] = useState(false); // enlace ?accion=memo|pago&id= (desde el detalle)
  const [deepOrigenId, setDeepOrigenId] = useState(null); // factura de la que vino el enlace, para "Volver" al detalle
  const router = useRouter();
  const filtrosRestaurados = useRef(false); // no persistir hasta terminar de restaurar

  // Restaurar la búsqueda/filtros al volver (p. ej. desde el detalle de una
  // factura), para no perder lo que ya se había filtrado.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("sigaf_facturas_filtros");
      if (raw) {
        const d = JSON.parse(raw);
        if (d.busqueda != null) setBusqueda(d.busqueda);
        if (d.fProv != null) setFProv(d.fProv);
        if (d.fContrato != null) setFContrato(d.fContrato);
        if (d.fEstatus !== undefined) setFEstatus(d.fEstatus);
        if (d.fEtapa !== undefined) setFEtapa(d.fEtapa);
        if (d.fCapitulo !== undefined) setFCapitulo(d.fCapitulo);
        if (d.soloCR != null) setSoloCR(d.soloCR);
        if (d.soloEstancadas != null) setSoloEstancadas(d.soloEstancadas);
        if (d.soloDiscrep != null) setSoloDiscrep(d.soloDiscrep);
        if (d.ocultarCompl != null) setOcultarCompl(d.ocultarCompl);
        if (d.agrupar != null) setAgrupar(d.agrupar);
        if (d.verTodo != null) setVerTodo(d.verTodo);
      }
    } catch { /* sessionStorage no disponible */ }
    filtrosRestaurados.current = true;
  }, []);

  // Guardar la búsqueda/filtros cada vez que cambian, para restaurarlos al volver.
  useEffect(() => {
    if (!filtrosRestaurados.current) return;
    try {
      sessionStorage.setItem("sigaf_facturas_filtros", JSON.stringify({
        busqueda, fProv, fContrato, fEstatus, fEtapa, fCapitulo,
        soloCR, soloEstancadas, soloDiscrep, ocultarCompl, agrupar, verTodo,
      }));
    } catch { /* noop */ }
  }, [busqueda, fProv, fContrato, fEstatus, fEtapa, fCapitulo, soloCR, soloEstancadas, soloDiscrep, ocultarCompl, agrupar, verTodo]);

  useEffect(() => {
    (async () => {
      const [jp, js, pr] = await Promise.all([
        supabase.from("jefe_proveedor").select("proveedor_id, jefe_id"),
        supabase.from("jefes_servicio").select("id, nombre, jefatura, cargo"),
        supabase.from("proveedores").select("id, razon_social"),
      ]);
      const jmap = {}; (js.data || []).forEach((j) => (jmap[j.id] = j));
      const pmap = {}; (pr.data || []).forEach((p) => (pmap[p.id] = p.razon_social));
      const nk = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, ""); // clave por nombre (robusta a duplicados)
      const m = {}; // razonNormalizada -> [{nombre, jefatura}]
      (jp.data || []).forEach((r) => {
        const j = jmap[r.jefe_id]; const rz = pmap[r.proveedor_id];
        if (!j || !rz) return;
        const k = nk(rz);
        const arr = (m[k] ||= []);
        if (!arr.some((x) => x.nombre === j.nombre)) arr.push({ nombre: [j.cargo, j.nombre].filter(Boolean).join(" "), jefatura: j.jefatura });
      });
      setProvJefes(m);
    })();
  }, []);

  useEffect(() => {
    let activo = true;
    async function cargar() {
      // Todo por páginas: Supabase corta en 1,000 filas y el historial (3 ejes) ya pasa de eso.
      const [rFac, a, h] = await Promise.all([
        leerTodo((d, hst) => supabase.from("facturas").select(
          "id, created_at, folio_ingreso, folio_proveedor, importe_factura, validacion_ok, cr_contrarecibo, orden_compra, estatus_general, estatus_firmas, estatus_pedido_recepcion, ce_destino, dev_solicitada, dev_solicitada_motivo, dev_solicitada_jefe_id, es_pasivo, anio_asignado, anio_presupuestal, periodo_inicio, periodo_fin, contratos ( numero_interno ), proveedores ( razon_social ), capitulos ( nombre ), partidas ( cuenta_prei, cuenta_finat )"
        ).eq("anulada", false).order("id").range(d, hst)),
        leerTodo((d, hst) => supabase.from("alertas_config").select("circuito, estatus, dias_umbral").range(d, hst)),
        leerTodo((d, hst) => supabase.from("factura_estatus_historial").select("factura_id, circuito, estatus, fecha").order("id").range(d, hst)),
      ]);
      if (!activo) return;
      if (rFac.error) { setMensaje("No se pudieron cargar las facturas: " + rFac.error.message); setCargando(false); return; }
      if (h.error) setMensaje("Aviso: no se pudo leer todo el historial de estatus (" + h.error.message + "); los días en cada etapa pueden salir incompletos.");
      const todas = rFac.data, rAlertas = a.data, rHist = h.data;
      const alertasMap = {};
      (rAlertas || []).forEach((a) => (alertasMap[`${a.circuito}:${a.estatus}`] = a.dias_umbral));
      const histPorFactura = {};
      (rHist || []).forEach((h) => (histPorFactura[h.factura_id] ||= []).push(h));
      const filas = todas.map((f) => {
        const hist = histPorFactura[f.id] || [];
        const gen = ejeInfo(hist, "general", FLUJO_GENERAL, f.estatus_general, alertasMap);
        const fir = ejeInfo(hist, "firmas", FLUJO_FIRMAS, f.estatus_firmas, alertasMap);
        const generaPR = ["Integrales", "Servicios Integrales"].includes(f.capitulos?.nombre);
        const ped = ejeInfo(hist, "pedido_recepcion", FLUJO_PEDIDO, f.estatus_pedido_recepcion, alertasMap);
        // Una factura ya reflejada (pagada) está COMPLETADA: no puede estar estancada.
        const completada = f.estatus_general === "gasto_reflejado";
        const estancada = !completada && (gen.estancada || fir.estancada || (generaPR && ped.estancada));
        return {
          ...f, capNom: f.capitulos?.nombre || "—", prov: f.proveedores?.razon_social || "—",
          contrato: f.contratos?.numero_interno || "—", tieneCR: !!String(f.cr_contrarecibo ?? "").trim(),
          devSolic: !!f.dev_solicitada, devSolicMotivo: f.dev_solicitada_motivo || "",
          pp: f.partidas?.cuenta_finat || f.partidas?.cuenta_prei || "—",
          gen, fir, ped, generaPR, estancada, etapa: etapaDe(f),
        };
      });
      setFacturas(filas);
      setCargando(false);
    }
    cargar();
    return () => { activo = false; };
  }, []);

  // El aviso de éxito (✅) se oculta solo a los 5 segundos.
  useEffect(() => {
    if (!mensaje || !mensaje.startsWith("✅")) return;
    const t = setTimeout(() => setMensaje(""), 5000);
    return () => clearTimeout(t);
  }, [mensaje]);

  // Facturas del ejercicio elegido (por anio_asignado = año en que se liquidan).
  // El pasivo 2026 (anio_asignado 2027) cuenta en 2027; lo pagado en 2026 queda en 2026.
  const facturasEj = useMemo(
    () => (ejercicio === "todos" ? facturas : facturas.filter((f) => Number(f.anio_asignado) === ejercicio)),
    [facturas, ejercicio]
  );

  const resumen = useMemo(() => {
    const porEstatus = {}, porCapitulo = {}, porEtapa = {};
    let estancadas = 0, montoTotal = 0, conCR = 0, devueltas = 0, devSolic = 0;
    for (const f of facturasEj) {
      const e = (porEstatus[f.estatus_general] ||= { n: 0, monto: 0 });
      e.n++; e.monto += Number(f.importe_factura) || 0;
      const et = (porEtapa[f.etapa] ||= { n: 0, monto: 0 });
      et.n++; et.monto += Number(f.importe_factura) || 0;
      const c = (porCapitulo[f.capNom] ||= { n: 0, monto: 0, refl: 0, etapas: {} });
      c.n++; c.monto += Number(f.importe_factura) || 0;
      c.etapas[f.etapa] = (c.etapas[f.etapa] || 0) + 1;
      if (f.estatus_general === "gasto_reflejado") c.refl++;
      if (f.etapa === "devuelta") devueltas++;
      if (f.estancada) estancadas++;
      if (f.tieneCR) conCR++;
      if (f.devSolic && f.estatus_general !== "devuelta_proveedor") devSolic++;
      montoTotal += Number(f.importe_factura) || 0;
    }
    return { porEstatus, porCapitulo, porEtapa, estancadas, montoTotal, conCR, devueltas, devSolic };
  }, [facturasEj]);

  const capitulos = useMemo(() => Object.keys(resumen.porCapitulo).sort(), [resumen]);
  const proveedores = useMemo(() => [...new Set(facturasEj.map((f) => f.prov))].sort(), [facturasEj]);
  const contratos = useMemo(() => [...new Set(facturasEj.map((f) => f.contrato))].sort(), [facturasEj]);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const pv = fProv.trim().toLowerCase();
    const ct = fContrato.trim().toLowerCase();
    return facturasEj.filter((f) => {
      if (fEstatus && f.estatus_general !== fEstatus) return false;
      if (fEtapa && f.etapa !== fEtapa) return false;
      if (fCapitulo && f.capNom !== fCapitulo) return false;
      if (soloCR && !f.tieneCR) return false;
      if (soloDevSolic && (!f.devSolic || f.estatus_general === "devuelta_proveedor")) return false;
      if (soloEstancadas && !f.estancada) return false;
      if (soloDiscrep && f.validacion_ok !== false) return false;
      if (ocultarCompl && f.estatus_general === "gasto_reflejado") return false;
      if (pv && !f.prov.toLowerCase().includes(pv)) return false;
      if (ct && !f.contrato.toLowerCase().includes(ct)) return false;
      if (q) {
        const blob = `${f.folio_ingreso} ${f.folio_proveedor} ${f.prov} ${f.contrato} ${f.cr_contrarecibo ?? ""} ${f.orden_compra ?? ""} ${f.importe_factura}`.toLowerCase();
        if (!blob.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => (a.estancada !== b.estancada ? (a.estancada ? -1 : 1)
      : (a.estatus_general === "gasto_reflejado") !== (b.estatus_general === "gasto_reflejado") ? (a.estatus_general === "gasto_reflejado" ? 1 : -1)
      : (b.gen.dias ?? -1) - (a.gen.dias ?? -1)));
  }, [facturasEj, busqueda, fProv, fContrato, fEstatus, fEtapa, fCapitulo, soloCR, soloDevSolic, soloEstancadas, soloDiscrep, ocultarCompl]);

  // Agrupación
  const grupos = useMemo(() => {
    if (agrupar === "none") return null;
    const key = agrupar === "prov" ? "prov" : agrupar === "contrato" ? "contrato" : "capNom";
    const g = {};
    for (const f of filtradas) { (g[f[key]] ||= { filas: [], monto: 0 }); g[f[key]].filas.push(f); g[f[key]].monto += Number(f.importe_factura) || 0; }
    return Object.entries(g).sort((a, b) => b[1].filas.length - a[1].filas.length);
  }, [filtradas, agrupar]);

  const hayFiltro = fEstatus || fEtapa || fCapitulo || busqueda || fProv || fContrato || soloCR || soloDevSolic || soloEstancadas || soloDiscrep || ocultarCompl;
  // La lista solo aparece cuando el usuario entra a algo (etapa/capítulo/estatus/búsqueda/chip) o pide ver todo.
  const mostrarLista = hayFiltro || verTodo;
  const montoFiltrado = useMemo(() => filtradas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0), [filtradas]);
  const seleccionadas = useMemo(() => filtradas.filter((f) => sel[f.id]), [filtradas, sel]);
  const toggleSel = (id) => setSel((p) => ({ ...p, [id]: !p[id] }));

  const enviarServicio = async (lista) => {
    const items = lista && lista.length ? lista : seleccionadas;
    if (!items.length) return;
    // Compra Emergente tiene destino propio (Abastecimiento o Administrador):
    // se pregunta a quién va antes de mandarla.
    const ce = items.filter((f) => f.capNom === "Compra Emergente");
    const noCE = items.filter((f) => f.capNom !== "Compra Emergente");
    if (ce.length && noCE.length) {
      setMensaje("Envía las de Compra Emergente por separado de las demás: tienen destino propio (Abastecimiento o Administrador).");
      return;
    }
    if (ce.length) { setMensaje(""); setCeEnvio({ items: ce }); return; }
    const g = new Map();
    const nk = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    for (const f of items) {
      const jefes = provJefes[nk(f.prov)] || [];
      if (!jefes.length) {
        const k = "__sin__"; const grp = g.get(k) || { jefe: "Jefe(a) de Servicio correspondiente", jefatura: "(sin proveedor asignado)", filas: [] };
        grp.filas.push(f); g.set(k, grp);
      } else for (const j of jefes) {
        const grp = g.get(j.nombre) || { jefe: j.nombre, jefatura: j.jefatura, filas: [] };
        grp.filas.push(f); g.set(j.nombre, grp);
      }
    }
    const anio = new Date().getFullYear();
    const grupos = [...g.values()].map((x) => ({ ...x, tipoDb: "envio_servicio", anio, folio: FOLIO_PREVIEW }));
    setMemo({ grupos });
  };

  // Compra Emergente: arma el memorándum de envío al destino elegido
  // (Abastecimiento / Administrador). Se confirma en la vista del memo, donde
  // además se marca ce_destino en las facturas.
  const enviarServicioCE = async (destino) => {
    const items = ceEnvio?.items || [];
    if (!items.length) return;
    setCeEnvio(null); setMensaje("");
    const dest = destino === "abastecimiento"
      ? { jefe: "Lic. Juan Ramón", jefatura: "Abasto", destLinea: "Jefatura de Abastecimiento · HGZ No. 02" }
      : { jefe: "Subdirector Administrativo", jefatura: null, destLinea: "Subdirección Administrativa · HGZ No. 02" };
    const anio = new Date().getFullYear();
    const grupo = { ...dest, filas: [...items], esCE: true, tipoDb: "envio_servicio", anio, folio: FOLIO_PREVIEW };
    setMemo({ grupos: [grupo], ceDestino: destino, esCE: true });
  };

  // Enviar al Adm. de Contrato: solo AVANZA el estatus de firmas (el oficio ya
  // lo generó el servicio al validar). Solo aplica a las ya validadas por servicio.
  const enviarAdmContrato = async () => {
    // Compra Emergente NO ocupa firma del Adm. de Contrato: se excluye.
    const elegibles = seleccionadas.filter((f) => f.estatus_firmas === "autorizada_servicio" && f.capNom !== "Compra Emergente");
    const noAplica = seleccionadas.length - elegibles.length;
    if (elegibles.length === 0) {
      setMensaje("Solo se pueden enviar al Adm. de Contrato las facturas ya validadas por el servicio (y que NO sean Compra Emergente, que no requiere esa firma). Ninguna de las seleccionadas aplica.");
      return;
    }
    setEnviando(true); setMensaje("");
    try {
      const ids = elegibles.map((f) => f.id);
      for (let i = 0; i < ids.length; i += 25) {
        const lote = ids.slice(i, i + 25);
        await Promise.all(lote.map((id) => supabase.from("facturas").update({ estatus_firmas: "envio_firmas_admin_contrato" }).eq("id", id)));
      }
      setFacturas((prev) => prev.map((f) => (ids.includes(f.id)
        ? { ...f, estatus_firmas: "envio_firmas_admin_contrato", etapa: etapaDe({ ...f, estatus_firmas: "envio_firmas_admin_contrato" }) }
        : f)));
      setSel({});
      setMensaje(`✅ ${ids.length} factura(s) enviadas a firma del Adm. de Contrato${noAplica > 0 ? ` · ${noAplica} no aplicaba(n) (no estaban validadas por servicio)` : ""}.`);
    } catch (e) { setMensaje("No se pudo enviar al Adm. de Contrato: " + e.message); }
    setEnviando(false);
  };

  // Marca varias facturas como AUTORIZADAS por el Adm. de Contrato (firma ya realizada).
  const autorizarAdmContrato = async () => {
    const elegibles = seleccionadas.filter((f) => f.capNom !== "Compra Emergente" && f.estatus_firmas !== "autorizada_admin_contrato");
    const noAplica = seleccionadas.length - elegibles.length;
    if (elegibles.length === 0) {
      setMensaje("Ninguna de las seleccionadas aplica (Compra Emergente no usa esta firma, o ya estaban autorizadas por el Adm. de Contrato).");
      return;
    }
    if (!window.confirm(`¿Marcar ${elegibles.length} factura(s) como AUTORIZADAS por el Administrador de Contrato?`)) return;
    setEnviando(true); setMensaje("");
    try {
      const ids = elegibles.map((f) => f.id);
      for (let i = 0; i < ids.length; i += 25) {
        const lote = ids.slice(i, i + 25);
        await Promise.all(lote.map((id) => supabase.from("facturas").update({ estatus_firmas: "autorizada_admin_contrato" }).eq("id", id)));
      }
      setFacturas((prev) => prev.map((f) => (ids.includes(f.id)
        ? { ...f, estatus_firmas: "autorizada_admin_contrato", etapa: etapaDe({ ...f, estatus_firmas: "autorizada_admin_contrato" }) }
        : f)));
      setSel({});
      setMensaje(`✅ ${ids.length} factura(s) marcadas como autorizadas por el Adm. de Contrato${noAplica > 0 ? ` · ${noAplica} no aplicaba(n)` : ""}.`);
    } catch (e) { setMensaje("No se pudo autorizar: " + e.message); }
    setEnviando(false);
  };

  const confirmarEnvio = async (imprimir = false) => {
    setEnviando(true);
    try {
      const foliosFinales = {}; // índice de grupo -> folio definitivo
      for (let gi = 0; gi < memo.grupos.length; gi++) {
        const gr = memo.grupos[gi];
        // Folio atómico al guardar (reintenta si choca con otro emitido a la vez).
        const { folio } = await insertarOficioUnico({
          tipo: "envio_servicio", anio: gr.anio, destinatario: gr.jefe,
          total: gr.filas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0),
          factura_ids: gr.filas.map((f) => f.id),
        });
        foliosFinales[gi] = folio;
      }
      const ids = [...new Set(memo.grupos.flatMap((gr) => gr.filas.map((f) => f.id)))];
      const patch = { estatus_firmas: "envio_firmas_servicio" };
      if (memo.ceDestino) patch.ce_destino = memo.ceDestino; // Compra Emergente: destino elegido
      for (let i = 0; i < ids.length; i += 25) {
        const lote = ids.slice(i, i + 25);
        await Promise.all(lote.map((id) => supabase.from("facturas").update(patch).eq("id", id)));
      }
      setFacturas((prev) => prev.map((f) => (ids.includes(f.id) ? { ...f, ...patch } : f)));
      if (imprimir) {
        flushSync(() => setMemo((m) => m && ({ ...m, grupos: m.grupos.map((g, i) => ({ ...g, folio: foliosFinales[i] || g.folio })) })));
        window.print();
      }
      const d = deepOrigenId;
      setSel({}); setMemo(null); setAvisoNoConfirmado(false);
      setMensaje(`✅ ${ids.length} factura(s) cambiaron de estatus · ahora en "${LABEL_FIRMAS.envio_firmas_servicio}" (en validación por el servicio).`);
      if (d) router.push(`/facturas/${d}`);
    } catch (e) { setMensaje("No se pudo enviar: " + e.message); }
    setEnviando(false);
  };

  // ---- Oficios (envío a pago OOAD / devolución / envío a servicio), firma de la jefa ----
  // El FOLIO lo asigna el MINUTARIO (010102/610200/JF####/año), consecutivo único de la unidad.
  const FOLIO_PREVIEW = "(folio al confirmar)"; // en la vista previa; el definitivo se estampa al confirmar
  const OFI_ASUNTO = { envio_servicio: "Envío a validación del servicio", envio_pago: "Envío a trámite de pago (OOAD)", devolucion: "Devolución de factura(s) al proveedor" };
  const OFI_AREA = { envio_servicio: "Jefatura de servicio", envio_pago: "OOAD · Presupuesto, Contabilidad y Erogaciones", devolucion: "Proveedor" };
  // Emisión ATÓMICA: toma el folio del minutario Y registra el oficio en una sola
  // operación (fn_emitir_oficio, migración 120). Si algo falla, se revierte TODO,
  // incluido el folio, así nunca quedan folios huérfanos en el minutario.
  const insertarOficioUnico = async (base) => {
    const nFac = (base.factura_ids || []).length;
    const { data, error } = await supabase.rpc("fn_emitir_oficio", {
      p_tipo: base.tipo,
      p_destinatario: base.destinatario || "—",
      p_total: base.total ?? null,
      p_factura_ids: base.factura_ids || [],
      p_motivo: base.motivo || null,
      p_area: OFI_AREA[base.tipo] || null,
      p_asunto: `${OFI_ASUNTO[base.tipo] || "Oficio"}${nFac ? ` · ${nFac} factura(s)` : ""}`,
    });
    if (error) throw new Error(/fn_emitir_oficio|function|does not exist/i.test(error.message) ? "Falta la migración de oficios/minutario: corre 113, 114 y 120 en Supabase." : error.message);
    const row = Array.isArray(data) ? data[0] : data;
    return { folio: row?.folio, consecutivo: row?.consecutivo ?? row?.folio_num ?? null };
  };
  // Al FORZAR una factura a pago (el jefe confirma que ya tiene las firmas físicas),
  // se marcan las firmas (y el pedido-recepción cuando aplica) como completas en el
  // MISMO update que la manda a pago: así el trigger fn_bloqueo_envio_ooad las lee ya
  // completas y las deja pasar, sin tocar la base ni debilitar el candado.
  const patchForzarFirmas = (f) => {
    const esCE = SIN_ADMIN_CONTRATO.includes(f.capNom);
    const p = { estatus_firmas: esCE ? "autorizada_servicio" : FIRMAS_COMPLETO };
    const pr = generaPedidoRecepcion(f.capNom, f.partidas?.cuenta_finat || f.partidas?.cuenta_prei);
    if (pr && f.estatus_pedido_recepcion !== "generado") p.estatus_pedido_recepcion = "generado";
    return p;
  };
  const enviarOOAD = async (lista) => {
    // (el botón pasa el evento del clic: solo se toma `lista` si de verdad es un arreglo)
    const todas = Array.isArray(lista) && lista.length ? lista : seleccionadas;
    if (!todas.length) return;
    // Candado: solo facturas con firmas completas (y P&R cuando aplica) y que aún no estén en OOAD.
    const conMotivo = todas.map((f) => ({ f, m: motivoNoOoad(f) }));
    const items = conMotivo.filter((x) => !x.m).map((x) => x.f);
    // "Forzables": bloqueadas SOLO por falta de firmas / pedido-recepción (NO las que ya están en OOAD o pagadas).
    const forzables = conMotivo.filter((x) => x.m && /firma|pedido-recepci/i.test(x.m)).map((x) => x.f);
    const yaEnFlujo = conMotivo.filter((x) => x.m && !/firma|pedido-recepci/i.test(x.m));
    let forzadas = [];
    if (forzables.length) {
      const txt = forzables.slice(0, 10).map((f) => `• ${f.folio_proveedor || f.folio_ingreso} — ${f.prov || ""} — ${money(f.importe_factura)}`).join("\n")
        + (forzables.length > 10 ? `\n… y ${forzables.length - 10} más` : "");
      const ok = window.confirm(
        `Atención: ${forzables.length} factura(s) NO tienen las firmas registradas en SIGAF:\n\n${txt}\n\n`
        + `¿Estás seguro de enviarlas a pago? ¿YA tienen las firmas físicas?\n\n`
        + `Si aceptas, se marcarán como firmadas en SIGAF y se incluirán en el oficio de pago.`
      );
      if (ok) forzadas = forzables;
    }
    if (yaEnFlujo.length) {
      const txt = yaEnFlujo.slice(0, 8).map((x) => `${x.f.folio_proveedor || x.f.folio_ingreso} (${x.m})`).join(" · ") + (yaEnFlujo.length > 8 ? ` y ${yaEnFlujo.length - 8} más` : "");
      setMensaje(`⚠️ ${yaEnFlujo.length} factura(s) no se incluyen en el oficio (no se pueden reenviar): ${txt}.`);
    }
    const todosItems = [...items, ...forzadas];
    if (!todosItems.length) {
      if (!yaEnFlujo.length) setMensaje("No hay facturas que enviar a pago.");
      return;
    }
    const forzadasIds = new Set(forzadas.map((f) => f.id));
    const anio = new Date().getFullYear();
    setOficio({ tipo: "pago", docs: [{ filas: [...todosItems], forzadasIds, tipoDb: "envio_pago", anio, folio: FOLIO_PREVIEW }] });
  };
  const devolverProveedor = async () => {
    if (!seleccionadas.length) return;
    const g = new Map();
    for (const f of seleccionadas) { const grp = g.get(f.prov) || { prov: f.prov, filas: [] }; grp.filas.push(f); g.set(f.prov, grp); }
    const anio = new Date().getFullYear();
    const docs = [...g.values()].map((x) => {
      // Prellenar el motivo con el(los) que puso el jefe de servicio (si la devolución la solicitó el servicio).
      const motivos = [...new Set(x.filas.map((f) => f.devSolicMotivo).filter(Boolean))];
      return { ...x, tipoDb: "devolucion", anio, folio: FOLIO_PREVIEW, motivo: motivos.join(" · ") };
    });
    setOficio({ tipo: "devolucion", docs });
  };

  // Enlace desde el detalle de una factura: /facturas?accion=memo|pago&id=<facturaId>
  // Abre el oficio (memo al servicio / envío a pago) SOLO de esa factura.
  useEffect(() => {
    if (deepHecho || cargando || !facturas.length) return;
    const q = new URLSearchParams(window.location.search);
    const accion = q.get("accion");
    const id = q.get("id");
    if (!accion || !id) return;
    // El memo agrupa por jefe (provJefes): esperar a que cargue ese catálogo.
    if (accion === "memo" && Object.keys(provJefes).length === 0) return;
    const f = facturas.find((x) => x.id === id);
    setDeepHecho(true);
    if (!f) { setMensaje("No se encontró la factura del enlace."); return; }
    setDeepOrigenId(id);
    if (accion === "memo") enviarServicio([f]);
    else if (accion === "pago") enviarOOAD([f]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando, facturas, provJefes, deepHecho]);
  // Reimpresión de un oficio YA emitido (mismo folio, sin volver a insertar).
  // Enlace desde /oficios: /facturas?reimprimir=<oficioId>
  const [reHecho, setReHecho] = useState(false);
  useEffect(() => {
    if (reHecho) return;
    const rid = new URLSearchParams(window.location.search).get("reimprimir");
    if (!rid) return;
    setReHecho(true);
    (async () => {
      const { data: o } = await supabase.from("oficios")
        .select("tipo, folio, destinatario, factura_ids, motivo, created_at").eq("id", rid).maybeSingle();
      if (!o) { setMensaje("No se encontró el oficio a reimprimir."); return; }
      const ids = (o.factura_ids && o.factura_ids.length) ? o.factura_ids : ["00000000-0000-0000-0000-000000000000"];
      const { data: fs } = await supabase.from("facturas")
        .select("id, folio_proveedor, importe_factura, es_pasivo, periodo_inicio, periodo_fin, contratos ( numero_interno ), proveedores ( razon_social ), partidas ( cuenta_finat, cuenta_prei )")
        .in("id", ids);
      const fil = (fs || []).map((f) => ({ ...f, prov: f.proveedores?.razon_social || "—", contrato: f.contratos?.numero_interno || "—", pp: f.partidas?.cuenta_finat || f.partidas?.cuenta_prei || "—" }));
      const fecha = o.created_at ? new Date(o.created_at).toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" }) : null;
      if (o.tipo === "envio_servicio") {
        setMemo({ reimpresion: true, fecha, grupos: [{ jefe: o.destinatario || "Jefe(a) de Servicio", jefatura: null, filas: fil, folio: o.folio }] });
      } else {
        setOficio({ tipo: o.tipo === "envio_pago" ? "pago" : "devolucion", reimpresion: true, fecha, docs: [{ filas: fil, folio: o.folio, prov: o.destinatario, motivo: o.motivo || "" }] });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reHecho]);

  const setDoc = (i, campo, val) => setOficio((o) => ({ ...o, docs: o.docs.map((d, idx) => (idx === i ? { ...d, [campo]: val } : d)) }));
  const confirmarOficio = async (imprimir = false) => {
    setEnviando(true);
    try {
      const patchBase = oficio.tipo === "pago"
        ? { estatus_general: "en_tramite_ooad" }
        : { estatus_general: "devuelta_proveedor", fecha_devolucion: new Date().toISOString() };
      const foliosFinales = {}; // índice de doc -> folio definitivo
      const allIds = new Set();  // facturas que SÍ cambiaron de estatus
      const extraFirmas = {};    // id -> patch de firmas/P&R aplicado a las forzadas (para reflejarlo en pantalla)
      const fallas = [];         // facturas que la base de datos rechazó (candado) o no pudo actualizar
      for (let di = 0; di < oficio.docs.length; di++) {
        const d = oficio.docs[di];
        const dest = oficio.tipo === "pago" ? "Mtra. Farlyn Isabel Hernández Arias (Depto. Presupuesto, Contabilidad y Erogaciones)" : d.prov;
        // Patch por factura: devolución lleva el motivo; pago normal solo cambia el general;
        // pago FORZADO (jefe confirmó firmas) marca además firmas/P&R completas para pasar el candado de BD.
        const patchDeFila = (f) =>
          oficio.tipo === "devolucion"
            ? { ...patchBase, motivo_devolucion: d.motivo || null, dev_solicitada: false }
            : d.forzadasIds?.has(f.id)
              ? { ...patchBase, ...patchForzarFirmas(f) }
              : patchBase;
        // 1) Primero se cambia el estatus de cada factura y se revisa el resultado: el candado de la BD
        //    puede rechazar alguna. El oficio solo lleva las que sí cambiaron.
        const okFilas = [];
        for (let i = 0; i < d.filas.length; i += 25) {
          const lote = d.filas.slice(i, i + 25);
          const res = await Promise.all(lote.map((f) => supabase.from("facturas").update(patchDeFila(f)).eq("id", f.id).select("id")));
          res.forEach((r, k) => {
            const f = lote[k];
            if (r.error || !r.data?.length) fallas.push(`${f.folio_proveedor || f.folio_ingreso}: ${r.error ? r.error.message : "sin permiso para modificarla"}`);
            else okFilas.push(f);
          });
        }
        if (!okFilas.length) continue;
        // Devolución al proveedor: liberar los folios (subrogados y traslados) de esas facturas (vuelven a devengo).
        if (oficio.tipo === "devolucion") {
          for (const f of okFilas) {
            try { await liberarFoliosDeFactura(f.id); } catch { /* no bloquea el oficio */ }
            try { await liberarFoliosTrasladoDeFactura(f.id); } catch { /* no bloquea el oficio */ }
          }
        }
        // 2) Folio atómico al guardar (reintenta si choca con otro emitido a la vez).
        try {
          const totalDoc = okFilas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
          const { folio } = await insertarOficioUnico({ tipo: d.tipoDb, anio: d.anio, destinatario: dest, total: totalDoc, factura_ids: okFilas.map((f) => f.id), motivo: d.motivo || null });
          foliosFinales[di] = { folio, filas: okFilas };
          okFilas.forEach((f) => { allIds.add(f.id); if (d.forzadasIds?.has(f.id)) extraFirmas[f.id] = patchForzarFirmas(f); });
        } catch (e) {
          // 3) Sin oficio no puede quedar el estatus cambiado: se regresa cada factura a como estaba.
          await Promise.all(okFilas.map((f) => supabase.from("facturas").update({ estatus_general: f.estatus_general }).eq("id", f.id)));
          throw new Error(`no se registró el oficio (${e.message}); las facturas se dejaron como estaban`);
        }
      }
      if (!allIds.size) throw new Error("ninguna factura cambió de estatus. " + fallas.join(" · "));
      setFacturas((prev) => prev.map((f) => (allIds.has(f.id) ? { ...f, estatus_general: patchBase.estatus_general, ...(extraFirmas[f.id] || {}) } : f)));
      if (imprimir) {
        // Estampar el folio DEFINITIVO en la hoja antes de imprimir; solo oficios registrados y con sus facturas reales.
        flushSync(() => setOficio((o) => o && ({ ...o, docs: o.docs.map((d, i) => (foliosFinales[i] ? { ...d, folio: foliosFinales[i].folio, filas: foliosFinales[i].filas } : null)).filter(Boolean) })));
        window.print();
      }
      const d = deepOrigenId;
      setSel({}); setOficio(null); setAvisoNoConfirmado(false);
      // Con rechazos el aviso empieza con ⚠️ para que NO se oculte solo a los 5 segundos.
      setMensaje((fallas.length ? "⚠️ " : "✅ ") + (oficio.tipo === "pago"
        ? `${allIds.size} factura(s) cambiaron de estatus · ahora en "${LABEL_GENERAL.en_tramite_ooad}" (enviadas a OOAD para pago).`
        : `${allIds.size} factura(s) devueltas al proveedor para corrección.`)
        + (fallas.length ? ` No se incluyeron ${fallas.length}: ${fallas.join(" · ")}` : ""));
      if (d) router.push(`/facturas/${d}`);
    } catch (e) { setMensaje("No se pudo aplicar: " + e.message); }
    setEnviando(false);
  };

  if (cargando) return <p style={{ padding: 8 }}>Cargando…</p>;

  // ---- OFICIO(s) en hoja membretada (envío a pago / devolución) ----
  if (oficio) {
    const esPago = oficio.tipo === "pago";
    const hoy = oficio.fecha || new Date().toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" });
    const fFact = (f) => (f.periodo_fin ? new Date(f.periodo_fin + "T00:00:00").toLocaleDateString("es-MX") : "—");
    const inp = { padding: "9px 12px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 14 };
    const oTh = { fontSize: 11, textAlign: "left", padding: "5px 7px", border: "1px solid #333", background: "#f2f2f2", fontWeight: 700 };
    const oTd = { fontSize: 11, padding: "4px 7px", border: "1px solid #333" };
    return (
      <div>
        <div className="no-print" style={{ display: "flex", gap: 10, marginBottom: 12, flexWrap: "wrap", alignItems: "center" }}>
          <button className="boton secundario" onClick={() => { const d = deepOrigenId; setOficio(null); setAvisoNoConfirmado(false); if (d) router.push(`/facturas/${d}`); else if (oficio.reimpresion) router.push("/oficios"); }}>← Volver{deepOrigenId ? " a la factura" : oficio.reimpresion ? " a oficios" : ""}</button>
          {oficio.reimpresion ? (
            <button className="boton secundario" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
          ) : (
            <>
              <button className="boton" onClick={() => confirmarOficio(true)} disabled={enviando}>
                {enviando ? "Aplicando…" : <><Icon name="imprimir" size={14} /> {esPago ? "Imprimir y confirmar envío a OOAD" : "Imprimir y confirmar devolución"}</>}
              </button>
              <button className="boton secundario" onClick={() => { setAvisoNoConfirmado(true); window.print(); }} disabled={enviando} title="Solo imprime para revisar; NO registra el oficio ni cambia el estatus">Solo imprimir (borrador)</button>
            </>
          )}
          <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>{oficio.reimpresion ? "Reimpresión" : `${oficio.docs.length} oficio(s)`} · hoja membretada</span>
        </div>
        {avisoNoConfirmado && !oficio.reimpresion && (
          <div className="no-print" style={{ background: "var(--rojo-claro)", color: "var(--rojo)", border: "1px solid var(--rojo)", borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
<Icon name="alerta" size={14} style={{ verticalAlign: "-2px" }} /> Imprimiste un <strong>borrador</strong>: el oficio <strong>todavía NO está confirmado</strong> ni cambió el estatus. Usa <strong>«{esPago ? "Imprimir y confirmar envío a OOAD" : "Imprimir y confirmar devolución"}»</strong> para dejarlo registrado.
          </div>
        )}
        {/* Controles editables (no se imprimen) */}
        {!oficio.reimpresion && (
        <div className="no-print" style={{ display: "grid", gap: 10, marginBottom: 14 }}>
          {oficio.docs.map((d, i) => (
            <div key={i} style={{ border: "1px solid var(--borde)", borderRadius: 6, padding: 10, display: "grid", gap: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Oficio {i + 1}{d.prov ? ` · ${d.prov}` : ""} ({d.filas.length} factura{d.filas.length !== 1 ? "s" : ""})</div>
              <div style={{ fontSize: 12 }}>No. de oficio (automático): <strong>{d.folio}</strong></div>
              {esPago && d.forzadasIds?.size > 0 && (
                <div style={{ fontSize: 12, color: "var(--rojo)", background: "var(--rojo-claro)", border: "1px solid var(--rojo)", borderRadius: 6, padding: "6px 9px", fontWeight: 600 }}>
<Icon name="alerta" size={13} style={{ verticalAlign: "-2px" }} /> {d.forzadasIds.size} factura(s) se envían a pago SIN firmas registradas (forzadas): {d.filas.filter((f) => d.forzadasIds.has(f.id)).map((f) => f.folio_proveedor || f.folio_ingreso).join(", ")}. Al confirmar se marcarán como firmadas en SIGAF.
                </div>
              )}
              {!esPago && (
                <label style={{ fontSize: 12 }}>Causa de la devolución:
                  <textarea value={d.motivo} onChange={(e) => setDoc(i, "motivo", e.target.value)} rows={2} placeholder="Ej. La factura 21100 cobra 42 jamón y 19 pechuga, debiendo ser 47 jamón y 14 pechuga…" style={{ ...inp, width: "100%", display: "block", marginTop: 4 }} />
                </label>
              )}
            </div>
          ))}
        </div>
        )}
        <div className="hoja">
          {/* oficio de pago/devolución — membrete por hoja (thead/tfoot); varios docs = salto entre ellos */}
          <div className="doc-hoja">
          <table className="wrap">
            <thead><tr><td className="thc"><img src="/mem-encabezado.png" alt="" className="mem-h" /></td></tr></thead>
            <tfoot><tr><td className="tfc"><img src="/mem-pie.png" alt="" className="mem-f" /></td></tr></tfoot>
            <tbody><tr><td className="cuerpo">
          {oficio.docs.map((d, di) => {
            const total = d.filas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
            // Servicio(s) que validaron (jefatura ligada al proveedor de cada factura)
            const nkr = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
            const servicios = [...new Set(d.filas.flatMap((f) => (provJefes[nkr(f.prov)] || []).map((j) => j.jefatura)).filter(Boolean))];
            const servicioTxt = servicios.length === 1
              ? `el Servicio de ${servicios[0]}`
              : servicios.length > 1
                ? `los servicios de ${servicios.slice(0, -1).join(", ")} y ${servicios[servicios.length - 1]}`
                : "el servicio correspondiente";
            return (
              <div key={di}>
                {di > 0 && <div className="salto" />}
                  {/* Encabezado institucional (arriba a la izquierda) — formato unificado */}
                  <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35, color: "#222" }}>
                    ÓRGANO DE OPERACIÓN ADMINISTRATIVA DESCONCENTRADA ESTATAL EN AGUASCALIENTES<br />
                    HOSPITAL GENERAL DE ZONA NO. 2
                  </div>
                  {/* Of. N° y fecha — arriba a la derecha */}
                  <div style={{ textAlign: "right", marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
                    <div>Of. N° <strong>{d.folio}</strong></div>
                    <div>Aguascalientes, Ags., a {hoy}</div>
                  </div>
                  {/* Destinatario en bloque */}
                  <div style={{ marginTop: 8, fontSize: 14 }}>
                    <div style={{ fontWeight: 700 }}>{esPago ? "Mtra. Farlyn Isabel Hernández Arias" : d.prov}</div>
                    <div>{esPago ? "Departamento de Presupuesto, Contabilidad y Erogaciones" : "Estimado proveedor"}</div>
                    <div style={{ marginTop: 16 }}>Presente</div>
                  </div>
                  <p style={{ marginTop: 18, fontSize: 12.5, textAlign: "justify", lineHeight: 1.55 }}>
                    {esPago
                      ? <>Por medio del presente envío a usted, facturas <strong>validadas por {servicioTxt}</strong>, para trámite de pago, mismas que a continuación se relacionan:</>
                      : "Por medio del presente se devuelven a usted las siguientes facturas para su corrección, mismas que a continuación se relacionan:"}
                  </p>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12 }}>
                    <thead><tr><th style={oTh}>Cuenta (P.P.)</th><th style={oTh}>Contrato</th><th style={oTh}>Fecha Fact.</th><th style={oTh}>Periodo</th><th style={oTh}>Folio</th><th style={{ ...oTh, textAlign: "right" }}>Importe</th><th style={oTh}>Proveedor</th></tr></thead>
                    <tbody>
                      {pasivosPrimero(d.filas).map((f) => (
                        <tr key={f.id}><td style={oTd}>{f.pp}</td><td style={oTd}>{f.contrato}</td><td style={oTd}>{fFact(f)}</td><td style={oTd}>{periodoTxt(f)}{f.es_pasivo ? <strong> · PASIVO</strong> : null}</td><td style={oTd}>{f.folio_proveedor}</td><td style={{ ...oTd, textAlign: "right" }}>{money(f.importe_factura)}</td><td style={oTd}>{f.prov}</td></tr>
                      ))}
                      <tr><td style={{ ...oTd, fontWeight: 700 }} colSpan={5}>Total ({d.filas.length})</td><td style={{ ...oTd, textAlign: "right", fontWeight: 700 }}>{money(total)}</td><td style={oTd}></td></tr>
                    </tbody>
                  </table>
                  {!esPago && (
                    <p style={{ marginTop: 14, fontSize: 12.5, textAlign: "justify", lineHeight: 1.55 }}><strong>Motivo de la devolución:</strong> {d.motivo || "____________________________________________"}</p>
                  )}
                  <p style={{ marginTop: 14, fontSize: 12.5, textAlign: "justify", lineHeight: 1.55 }}>
                    Lo anterior para su trámite correspondiente, sin otro particular de momento, me despido enviando un cordial saludo.
                  </p>
                  <div style={{ marginTop: 40, textAlign: "left" }}>
                    <div style={{ fontWeight: 700, letterSpacing: 3 }}>ATENTAMENTE</div>
                    <div style={{ fontStyle: "italic", fontSize: 12, color: "#444" }}>&ldquo;SEGURIDAD Y SOLIDARIDAD SOCIAL&rdquo;</div>
                    <div style={{ marginTop: 56 }}>
                      <strong>L.A. Nayeli Alonso Orozco</strong><br />
                      <span style={{ fontSize: 12.5 }}>Jefa del Departamento de Finanzas del HGZ No. 02</span>
                    </div>
                    <div style={{ marginTop: 18, fontSize: 12 }}>c.c.p. Expediente</div>
                    <div style={{ marginTop: 14, fontSize: 10.5, color: "#666", lineHeight: 1.4 }}>
                      Revisó: L.A.E. Gabriel Alejandro Zacarías Girón<br />
                      Jefe de la Oficina de Presupuesto · HGZ No. 02
                    </div>
                  </div>
              </div>
            );
          })}
            </td></tr></tbody>
          </table>
          </div>
        </div>
        <style>{`
          /* Membrete que se repite por hoja: encabezado en <thead>, pie en <tfoot>. Sin alturas forzadas. */
          .doc-hoja { background:#fff; color:#111; box-sizing:border-box; width:21.6cm; min-height:27.9cm; margin:0 auto 20px; padding:0.5cm 1.2cm; border:1px solid var(--borde); border-radius:4px; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .wrap { width:100%; border-collapse:collapse; }
          .mem-h, .mem-f { display:block; width:100%; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .thc, .tfc { padding:0; }
          .cuerpo { vertical-align:top; padding:0.25cm 0.8cm; color:#111; }
          .cuerpo table tr { break-inside:avoid; }
          .of-datos { margin-top:14px; font-size:12.5px; line-height:1.6; }
          .of-datos > div { padding:2px 0; }
          .salto { break-before: page; page-break-before: always; height: 0; overflow: hidden; }
          @page { size: letter; margin: 0.5cm 1.2cm; }
          @media print {
            body * { visibility: hidden !important; }
            .hoja, .hoja * { visibility: visible !important; }
            .no-print { display:none !important; }
            .doc-hoja { border:none !important; margin:0 !important; border-radius:0 !important; width:100%; min-height:0 !important; padding:0 !important; }
            thead { display:table-header-group; }
            tfoot { display:table-footer-group; }
          }
        `}</style>
      </div>
    );
  }


  if (verResumenServ) return <ResumenServicios facturas={facturas} provJefes={provJefes} onCerrar={() => setVerResumenServ(false)} />;

  // ---- MEMORÁNDUM(s) de envío al servicio, uno por jefe (hoja carta, limpio) ----
  if (memo) {
    const mH = { textAlign: "left", fontSize: 12, padding: "8px 12px", borderBottom: "2px solid #333", textTransform: "uppercase", letterSpacing: 0.4, color: "#333" };
    const mD = { padding: "8px 12px", borderBottom: "1px solid #ddd", fontSize: 13 };
    return (
      <div>
        <div className="no-print" style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
          <button className="boton secundario" onClick={() => { const d = deepOrigenId; setMemo(null); setAvisoNoConfirmado(false); if (d) router.push(`/facturas/${d}`); else if (memo.reimpresion) router.push("/oficios"); }}>← Volver{deepOrigenId ? " a la factura" : memo.reimpresion ? " a oficios" : ""}</button>
          {memo.reimpresion ? (
            <button className="boton secundario" onClick={() => window.print()}>Imprimir / Guardar PDF</button>
          ) : (
            <>
              <button className="boton" onClick={() => confirmarEnvio(true)} disabled={enviando}>{enviando ? "Enviando…" : <><Icon name="imprimir" size={14} /> Imprimir y confirmar envío al servicio</>}</button>
              <button className="boton secundario" onClick={() => { setAvisoNoConfirmado(true); window.print(); }} disabled={enviando} title="Solo imprime para revisar; NO registra el memo ni cambia el estatus">Solo imprimir (borrador)</button>
            </>
          )}
          <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>{memo.reimpresion ? "Reimpresión" : `${memo.grupos.length} memo(s)`} · un jefe por hoja carta</span>
        </div>
        {avisoNoConfirmado && !memo.reimpresion && (
          <div className="no-print" style={{ background: "var(--rojo-claro)", color: "var(--rojo)", border: "1px solid var(--rojo)", borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
<Icon name="alerta" size={14} style={{ verticalAlign: "-2px" }} /> Imprimiste un <strong>borrador</strong>: el memo <strong>todavía NO está confirmado</strong> ni cambió el estatus. Usa <strong>«Imprimir y confirmar envío al servicio»</strong> para dejarlo registrado.
          </div>
        )}
        <div className="hoja">
          <div className="doc-hoja">
          <table className="wrap">
            <thead><tr><td className="thc"><img src="/mem-encabezado.png" alt="" className="mem-h" /></td></tr></thead>
            <tfoot><tr><td className="tfc"><img src="/mem-pie.png" alt="" className="mem-f" /></td></tr></tfoot>
            <tbody><tr><td className="cuerpo">
          {memo.grupos.map((g, gi) => {
            const total = g.filas.reduce((s, f) => s + (Number(f.importe_factura) || 0), 0);
            return (
              <div key={gi}>
                {gi > 0 && <div className="salto" />}
                  {/* Encabezado institucional (arriba a la izquierda) — formato unificado */}
                  <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35, color: "#222" }}>
                    ÓRGANO DE OPERACIÓN ADMINISTRATIVA DESCONCENTRADA ESTATAL EN AGUASCALIENTES<br />
                    HOSPITAL GENERAL DE ZONA NO. 2
                  </div>
                  {/* Memorándum N° y fecha — arriba a la derecha */}
                  <div style={{ textAlign: "right", marginTop: 16, fontSize: 13.5, lineHeight: 1.7 }}>
                    <div>Memorándum N° <strong>{g.folio}</strong></div>
                    <div>Aguascalientes, Ags., a {memo.fecha || new Date().toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" })}.</div>
                  </div>
                  {/* Destinatario en bloque */}
                  <div style={{ marginTop: 8, fontSize: 14 }}>
                    <div style={{ fontWeight: 700 }}>{g.jefe}</div>
                    <div>{g.destLinea ? g.destLinea : (g.jefatura ? `Jefatura de ${g.jefatura}` : "Jefe(a) de Servicio")}</div>
                    <div style={{ marginTop: 16 }}>Presente</div>
                  </div>
                  <p style={{ marginTop: 30, textAlign: "justify", fontSize: 15, lineHeight: 1.7 }}>
                    {g.esCE
                      ? <>Por este medio se remiten las siguientes facturas de <strong>Compra Emergente</strong> <strong>para su validación</strong>. Se solicita atentamente devolver el <strong>oficio de remisión a Finanzas</strong> con las facturas validadas.</>
                      : <>Por este medio se remiten las siguientes facturas <strong>para su validación</strong>. Se solicita atentamente devolver, según sea el caso, el <strong>oficio de cumplimiento o de incumplimiento</strong> dirigido al <strong>administrador del contrato</strong>.</>}
                  </p>
                  <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 22 }}>
                    <thead><tr><th style={mH}>Folio</th><th style={mH}>Proveedor</th><th style={mH}>Contrato</th><th style={mH}>Periodo</th><th style={{ ...mH, textAlign: "right" }}>Importe</th></tr></thead>
                    <tbody>
                      {g.filas.map((f) => (
                        <tr key={f.id}><td style={mD}>{f.folio_proveedor}</td><td style={mD}>{f.prov}</td><td style={mD}>{f.contrato}</td><td style={mD}>{f.periodo_inicio ?? "—"} → {f.periodo_fin ?? "—"}</td><td style={{ ...mD, textAlign: "right" }}>{money(f.importe_factura)}</td></tr>
                      ))}
                      <tr><td style={{ ...mD, borderBottom: "2px solid #333", borderTop: "2px solid #333" }} colSpan={4}><strong>Total ({g.filas.length} factura{g.filas.length !== 1 ? "s" : ""})</strong></td><td style={{ ...mD, textAlign: "right", fontWeight: 700, borderBottom: "2px solid #333", borderTop: "2px solid #333" }}>{money(total)}</td></tr>
                    </tbody>
                  </table>
                {/* firma al fondo de la hoja */}
                <div style={{ marginTop: 48, textAlign: "left" }}>
                  <div style={{ fontWeight: 700, marginBottom: 4 }}>ATENTAMENTE</div>
                  <div style={{ fontSize: 12, fontStyle: "italic", color: "#555", marginBottom: 56 }}>&ldquo;Seguridad y Solidaridad Social&rdquo;</div>
                  <div style={{ borderTop: "1px solid #333", width: 320, margin: "0", paddingTop: 6 }}>
                    <strong>L.A. Nayeli Alonso Orozco</strong><br />
                    <span style={{ fontSize: 13, color: "#444" }}>Jefa del Departamento de Finanzas · HGZ No. 2</span>
                  </div>
                  <div style={{ marginTop: 22, fontSize: 10.5, color: "#666", lineHeight: 1.4 }}>
                    Revisó: L.A.E. Gabriel Alejandro Zacarías Girón<br />
                    Jefe de la Oficina de Presupuesto · HGZ No. 02
                  </div>
                </div>
              </div>
            );
          })}
            </td></tr></tbody>
          </table>
          </div>
        </div>
        <style>{`
          /* Membrete que se repite por hoja: encabezado en <thead>, pie en <tfoot>. Sin alturas forzadas. */
          .doc-hoja { background:#fff; color:#111; box-sizing:border-box; width:21.6cm; min-height:27.9cm; margin:0 auto 20px; padding:0.5cm 1.2cm; border:1px solid var(--borde); border-radius:4px; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .wrap { width:100%; border-collapse:collapse; }
          .mem-h, .mem-f { display:block; width:100%; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
          .thc, .tfc { padding:0; }
          .cuerpo { vertical-align:top; padding:0.25cm 0.8cm; }
          .cuerpo table tr { break-inside:avoid; }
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

  const th = { textAlign: "left", fontSize: 12, color: "var(--texto-suave)", padding: "9px 12px", borderBottom: "1px solid var(--borde)", whiteSpace: "nowrap" };
  const td = { padding: "9px 12px", borderBottom: "1px solid var(--borde)", fontSize: 14, verticalAlign: "top" };
  const inp = { padding: "9px 12px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 14 };
  const celdaCircuito = (eje, label) => (
    <div><div>{label}</div><div style={{ fontSize: 11, color: eje.estancada ? "var(--rojo)" : "var(--texto-suave)", fontWeight: eje.estancada ? 700 : 400 }}>{eje.idx}/{eje.total}{eje.estancada && <> · {eje.dias}d <Icon name="alerta" size={11} style={{ verticalAlign: "-1px" }} /></>}</div></div>
  );
  const chipBtn = (activo, color) => ({
    cursor: "pointer", border: `1px solid ${activo ? (color || "var(--verde)") : "var(--borde)"}`,
    background: activo ? (color ? `color-mix(in srgb, ${color} 14%, transparent)` : "var(--verde-claro)") : "var(--blanco)",
    borderRadius: 10, padding: "8px 12px", minWidth: 118, textAlign: "left",
  });
  const filtroChip = (activo) => ({
    cursor: "pointer", fontSize: 12, padding: "6px 11px", borderRadius: 999,
    border: `1px solid ${activo ? "var(--verde)" : "var(--borde)"}`,
    background: activo ? "var(--verde-claro)" : "var(--blanco)", color: activo ? "var(--verde-oscuro)" : "var(--texto)",
  });

  const Tabla = ({ filas }) => (
    <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, overflow: "hidden", marginTop: 8 }}>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>
            <th style={{ ...th, width: 30 }}></th>
            <th style={th}>Folio / CR</th><th style={th}>Proveedor</th><th style={th}>Contrato</th>
            <th style={th}>General</th><th style={th}>Firmas</th><th style={th}>Pedido-recep.</th>
            <th style={{ ...th, textAlign: "right" }}>Importe</th><th style={th}>Valid.</th>
          </tr></thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id} style={sel[f.id] ? { background: "var(--verde-claro)" } : f.estancada ? { background: "var(--rojo-claro)" } : f.estatus_general === "gasto_reflejado" ? { opacity: 0.72 } : {}}>
                <td style={{ ...td, textAlign: "center" }}><input type="checkbox" checked={!!sel[f.id]} onChange={() => toggleSel(f.id)} /></td>
                <td style={td}>
                  <Link href={`/facturas/${f.id}`} style={{ color: "var(--verde)", fontWeight: 600 }}>{f.folio_proveedor || "(sin folio)"}</Link>
                  <div style={{ fontSize: 12, color: "var(--texto-suave)" }}>{f.folio_ingreso}{f.tieneCR ? <span style={{ color: "var(--verde-oscuro)" }}> · CR {formatCR(f.cr_contrarecibo)}</span> : ""}</div>
                </td>
                <td style={{ ...td, maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.prov}</td>
                <td style={{ ...td, fontSize: 12, color: "var(--texto-suave)", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.contrato}<div>{f.capNom}</div></td>
                <td style={td}>
                  <span style={{ fontSize: 12, padding: "3px 8px", borderRadius: 999, background: "color-mix(in srgb, " + (ESTATUS_COLOR[f.estatus_general] || "#888") + " 16%, transparent)", color: ESTATUS_COLOR[f.estatus_general] || "#555", whiteSpace: "nowrap" }}>{LABEL_GENERAL[f.estatus_general] || f.estatus_general}</span>
                  <div style={{ fontSize: 11, color: f.gen.estancada ? "var(--rojo)" : "var(--texto-suave)", fontWeight: f.gen.estancada ? 700 : 400, marginTop: 3 }}>{f.gen.dias == null ? "—" : `${f.gen.dias}d`}{f.gen.lim != null ? ` / ${f.gen.lim}` : ""}{f.gen.estancada && <> <Icon name="alerta" size={11} style={{ verticalAlign: "-1px" }} /></>}</div>
                </td>
                <td style={td}>{celdaCircuito(f.fir, LABEL_FIRMAS[f.estatus_firmas])}</td>
                <td style={td}>{f.generaPR ? celdaCircuito(f.ped, LABEL_PEDIDO[f.estatus_pedido_recepcion]) : <span style={{ color: "var(--texto-suave)", fontSize: 12 }}>no aplica</span>}</td>
                <td style={{ ...td, textAlign: "right" }}>{money(f.importe_factura)}</td>
                <td style={td}>{f.validacion_ok === true ? <span style={{ color: "var(--verde-oscuro)", display: "inline-flex" }}><Icon name="check" size={16} /></span> : f.validacion_ok === false ? <span style={{ color: "var(--rojo)", display: "inline-flex" }}><Icon name="equis" size={16} /></span> : <span style={{ color: "var(--texto-suave)" }}>—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Seguimiento de facturas</h1>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <select value={ejercicio} onChange={(e) => setEjercicio(e.target.value === "todos" ? "todos" : Number(e.target.value))}
            title="Ejercicio a seguir (por año de liquidación)"
            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--verde)", fontSize: 13, fontWeight: 700, color: "var(--verde)", background: "var(--blanco)" }}>
            {EJERCICIOS.map((a) => <option key={a} value={a}>Ejercicio {a}</option>)}
            <option value="todos">Todos los años</option>
          </select>
          <div style={{ fontSize: 13, color: "var(--texto-suave)" }}>
            {facturasEj.length} facturas · {money(resumen.montoTotal)} · {resumen.conCR} con CR
            {resumen.estancadas > 0 && <span style={{ color: "var(--rojo)", fontWeight: 600 }}>{" · "}{resumen.estancadas} estancada(s)</span>}
          </div>
          <button className="boton secundario" onClick={() => setVerResumenServ(true)} disabled={cargando}>Resumen fact. en servicio</button>
        </div>
      </div>
      {mensaje && (
        mensaje.startsWith("✅")
          ? <div style={{ background: "var(--verde-claro)", color: "var(--verde-oscuro)", border: "1px solid var(--verde)", padding: "10px 14px", borderRadius: 8, fontSize: 14, fontWeight: 600, margin: "8px 0", display: "flex", alignItems: "center", gap: 7 }}><Icon name="check" size={16} />{mensaje.replace(/^\u2705\s*/, "")}</div>
          : <p style={{ color: "var(--rojo)", fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}><Icon name="alerta" size={14} />{mensaje.replace(/^(\u26A0\uFE0F?|\u274C)\s*/, "")}</p>
      )}

      {/* PIPELINE DEL PROCESO (vista ejecutiva) */}
      <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 16, marginBottom: 6 }}>Flujo del proceso — clic en una etapa para ver sus facturas</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {ETAPAS.map((e) => {
          const r = resumen.porEtapa[e.key] || { n: 0, monto: 0 };
          const activo = fEtapa === e.key;
          return (
            <button key={e.key} onClick={() => { setFEtapa(activo ? null : e.key); setFCapitulo(null); setFEstatus(null); }}
              style={{ flex: "1 1 165px", minWidth: 150, textAlign: "left", cursor: "pointer",
                border: `1px solid ${activo ? e.color : "var(--borde)"}`,
                background: activo ? `color-mix(in srgb, ${e.color} 12%, transparent)` : "var(--blanco)",
                borderRadius: 12, padding: "12px 14px" }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: e.color }}>{e.label}</div>
              <div style={{ fontSize: 10.5, color: "var(--texto-suave)", marginBottom: 6 }}>{e.sub}</div>
              <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1 }}>{r.n}</div>
              <div style={{ fontSize: 11.5, color: "var(--texto-suave)", marginTop: 3 }}>{moneyK(r.monto)}</div>
            </button>
          );
        })}
      </div>
      {/* Chips de excepción */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button style={filtroChip(fEtapa === "devuelta")} onClick={() => { setFEtapa(fEtapa === "devuelta" ? null : "devuelta"); setFCapitulo(null); }}>↩ Devueltas ({resumen.devueltas})</button>
        <button style={{ ...filtroChip(soloEstancadas), display: "inline-flex", alignItems: "center", gap: 5 }} onClick={() => setSoloEstancadas((v) => !v)}><Icon name="alerta" size={13} /> Estancadas ({resumen.estancadas})</button>
        <button style={filtroChip(soloCR)} onClick={() => setSoloCR((v) => !v)}>Con contrarecibo ({resumen.conCR})</button>
        <button style={{ ...filtroChip(soloDiscrep), display: "inline-flex", alignItems: "center", gap: 5 }} onClick={() => setSoloDiscrep((v) => !v)}>Con discrepancia <Icon name="equis" size={13} /></button>
        {resumen.devSolic > 0 && (
          <button style={{ ...filtroChip(soloDevSolic), borderColor: "var(--ambar)", color: soloDevSolic ? "#fff" : "var(--ambar)", background: soloDevSolic ? "var(--ambar)" : "transparent", fontWeight: 700 }}
            onClick={() => setSoloDevSolic((v) => !v)}>↩ Devoluciones solicitadas por el servicio ({resumen.devSolic})</button>
        )}
      </div>

      {/* CAPÍTULOS */}
      <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 16, marginBottom: 6 }}>Por capítulo — clic para ver su detalle</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {capitulos.map((c) => {
          const r = resumen.porCapitulo[c];
          const pct = r.n ? Math.round((100 * r.refl) / r.n) : 0;
          return (
            <button key={c} style={chipBtn(fCapitulo === c)} onClick={() => { setFCapitulo(fCapitulo === c ? null : c); setFEtapa(null); setFEstatus(null); }}>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{c}</div>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{r.n} <span style={{ fontSize: 11, fontWeight: 400, color: "var(--texto-suave)" }}>{moneyK(r.monto)}</span></div>
              <div style={{ height: 5, background: "var(--borde)", borderRadius: 3, marginTop: 4, overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: "var(--verde)" }} /></div>
              <div style={{ fontSize: 10, color: "var(--texto-suave)", marginTop: 2 }}>{pct}% pagadas</div>
            </button>
          );
        })}
      </div>

      {/* Mini-resumen por etapa del capítulo seleccionado */}
      {fCapitulo && resumen.porCapitulo[fCapitulo] && (
        <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "12px 16px", marginTop: 10 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Resumen de “{fCapitulo}” por etapa</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {ETAPAS.map((e) => {
              const n = resumen.porCapitulo[fCapitulo].etapas[e.key] || 0;
              const activo = fEtapa === e.key;
              return (
                <button key={e.key} onClick={() => setFEtapa(activo ? null : e.key)}
                  style={{ cursor: "pointer", textAlign: "center", minWidth: 100,
                    border: `1px solid ${activo ? e.color : "var(--borde)"}`,
                    background: activo ? `color-mix(in srgb, ${e.color} 12%, transparent)` : "var(--blanco)",
                    borderRadius: 8, padding: "6px 12px" }}>
                  <div style={{ fontSize: 11, color: e.color, fontWeight: 600 }}>{e.label}</div>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>{n}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* BUSCADOR (siempre visible) */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 16 }}>
        <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar folio, CR, orden de compra, importe…" style={{ ...inp, flex: 2, minWidth: 200 }} />
        <input value={fProv} onChange={(e) => setFProv(e.target.value)} placeholder="Proveedor…" list="lst-prov" style={{ ...inp, flex: 1, minWidth: 160 }} />
        <datalist id="lst-prov">{proveedores.map((p) => <option key={p} value={p} />)}</datalist>
        <input value={fContrato} onChange={(e) => setFContrato(e.target.value)} placeholder="Contrato…" list="lst-cont" style={{ ...inp, flex: 1, minWidth: 150 }} />
        <datalist id="lst-cont">{contratos.map((c) => <option key={c} value={c} />)}</datalist>
      </div>

      {/* LISTA — solo aparece al entrar a una etapa/capítulo, buscar o pedir "ver todo" */}
      {!mostrarLista ? (
        <div style={{ textAlign: "center", color: "var(--texto-suave)", padding: "26px 10px", marginTop: 8 }}>
          <div style={{ fontSize: 14 }}>Elige una <strong>etapa</strong> o un <strong>capítulo</strong> de arriba, o usa el buscador, para ver las facturas.</div>
          <button className="boton secundario" style={{ marginTop: 12 }} onClick={() => setVerTodo(true)}>Ver todo el listado ({facturasEj.length})</button>
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
            <button style={filtroChip(ocultarCompl)} onClick={() => setOcultarCompl((v) => !v)}>Ocultar pagadas</button>
            <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--texto-suave)" }}>Agrupar por:</span>
            <select value={agrupar} onChange={(e) => { setAgrupar(e.target.value); setAbiertos({}); }} style={{ ...inp, padding: "7px 10px" }}>
              <option value="none">Ninguno</option>
              <option value="prov">Proveedor</option>
              <option value="contrato">Contrato</option>
              <option value="capNom">Capítulo</option>
            </select>
            <button className="boton secundario" onClick={() => { setFEstatus(null); setFEtapa(null); setFCapitulo(null); setBusqueda(""); setFProv(""); setFContrato(""); setSoloCR(false); setSoloEstancadas(false); setSoloDiscrep(false); setOcultarCompl(false); setVerTodo(false); }}>Limpiar / cerrar</button>
          </div>

          <div style={{ marginTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 700 }}>{filtradas.length} factura(s) · {money(montoFiltrado)}</span>
            {seleccionadas.length > 0 && (
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: 13, color: "var(--texto-suave)" }}>{seleccionadas.length} seleccionada(s)</span>
                <button className="boton secundario" onClick={() => setSel({})}>Quitar</button>
                <button className="boton secundario" onClick={enviarServicio}>Enviar al servicio →</button>
                <button className="boton secundario" onClick={enviarAdmContrato} disabled={enviando}>Enviar al Adm. de Contrato →</button>
                <button className="boton secundario" onClick={autorizarAdmContrato} disabled={enviando}><Icon name="check" size={14} /> Autorizar (Adm. de Contrato)</button>
                <button className="boton secundario" onClick={devolverProveedor}>Devolver al proveedor →</button>
                <button className="boton" onClick={enviarOOAD}>Enviar a OOAD (pago) →</button>
              </div>
            )}
          </div>

          {ceEnvio && (
            <div onClick={() => !enviando && setCeEnvio(null)}
              style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 16 }}>
              <div onClick={(e) => e.stopPropagation()}
                style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 12, padding: 20, maxWidth: 460, width: "100%", boxShadow: "0 10px 40px rgba(0,0,0,0.2)" }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>Enviar Compra Emergente a validación</div>
                <div style={{ fontSize: 13, color: "var(--texto-suave)", marginTop: 4 }}>
                  {ceEnvio.items.length} factura(s). ¿A qué bandeja la(s) mandas?
                </div>
                <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
                  <button className="boton" disabled={enviando} onClick={() => enviarServicioCE("abastecimiento")}
                    style={{ textAlign: "left", padding: "12px 14px" }}>
<Icon name="institucion" size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} />Jefatura de Abastecimiento
                    <div style={{ fontSize: 12, fontWeight: 400, opacity: 0.85 }}>Lic. Juan Ramón · valida en su portal</div>
                  </button>
                  <button className="boton" disabled={enviando} onClick={() => enviarServicioCE("administrador")}
                    style={{ textAlign: "left", padding: "12px 14px" }}>
<Icon name="institucion" size={15} style={{ verticalAlign: "-2px", marginRight: 5 }} />El Administrador
                    <div style={{ fontSize: 12, fontWeight: 400, opacity: 0.85 }}>Subdirector Administrativo · panel /admin</div>
                  </button>
                </div>
                <button className="boton secundario" disabled={enviando} onClick={() => setCeEnvio(null)}
                  style={{ marginTop: 14, fontSize: 13 }}>Cancelar</button>
              </div>
            </div>
          )}

          {filtradas.length === 0 ? (
            <p style={{ color: "var(--texto-suave)", fontSize: 13, marginTop: 8 }}>Ninguna factura con estos filtros. <Link href="/facturas/nueva">Capturar una</Link>.</p>
          ) : grupos ? (
            <div style={{ marginTop: 8 }}>
              {grupos.map(([nombre, g]) => {
                const open = abiertos[nombre];
                return (
                  <div key={nombre} style={{ marginTop: 8 }}>
                    <button onClick={() => setAbiertos((p) => ({ ...p, [nombre]: !p[nombre] }))}
                      style={{ width: "100%", textAlign: "left", cursor: "pointer", background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 8, padding: "10px 14px", display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ fontWeight: 600, fontSize: 14 }}>{open ? "▾" : "▸"} {nombre}</span>
                      <span style={{ fontSize: 13, color: "var(--texto-suave)" }}>{g.filas.length} · {money(g.monto)}</span>
                    </button>
                    {open && <Tabla filas={g.filas} />}
                  </div>
                );
              })}
            </div>
          ) : (
            <Tabla filas={filtradas} />
          )}

          <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 14 }}>
            Nada se borra: las pagadas se atenúan pero siguen aquí (y buscables por CR). Renglones en rojo = algún eje supera su umbral.
          </p>
        </>
      )}
    </div>
  );
}
