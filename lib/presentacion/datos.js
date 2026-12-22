// Presentación del Comité de Presupuestación (9/12/2026) · junta los datos al momento de generarla.
// Todo sale de lo que ya vive en SIGAF, con los mismos cálculos de las pantallas:
//   · Presupuesto, gasto y disponible: dispo IMKK022 cargada (dispo_cortes / dispo_mensual), unidad 10102.
//   · Avance de contratos: lib/contratos.js · calcularContrato (igual que la pantalla Contratos), con devengo de
//     folios de subrogados y de viajes de traslados.
//   · Compra emergente: misma lógica que la Cédula (bloque "TOTAL CONSUMO DE BIENES CTAS 42").
//   · Pasivo 2025: facturas marcadas como pasivo.
// Solo lee; no escribe nada.
import { leerTodo } from "../paginar";
import { calcularContrato, ANIO } from "../contratos";
import { cargarTraslados, clasificar, devengoPorContrato } from "../traslados";
import { sinDuplicadosCDSMS } from "../subrogadosComun";

const num = (v) => Number(v) || 0;
const esGenerico = (c) => /^(CE|CB)-/.test(c.numero_interno || "");
const CAMPOS_DISPO = ["presupuesto", "gasto", "comprometido", "precomprometido", "disponible"];
import { BLOQUE_CE, CUENTA_VIATICOS } from "./constantes";
export { BLOQUE_CE, CUENTA_VIATICOS };

async function leerMensual(supabase, fecha) {
  const r = await leerTodo((d, h) => supabase.from("dispo_mensual").select("cuenta_finat, periodo, presupuesto, gasto, comprometido, precomprometido, disponible").eq("fecha", fecha).order("cuenta_finat").order("periodo").range(d, h));
  if (r.error) throw new Error("Dispo del " + fecha + ": " + r.error.message);
  return r.data || [];
}

// fechaComparar: corte contra el que se mide la variación del presupuesto (p. ej. el del comité anterior).
// Si no viene, se toma el corte más cercano a un mes antes del último.
export async function cargarDatosPresentacion(supabase, { fechaComparar = null, fechaCorte = null, onAvance = () => {} } = {}) {
  onAvance("Leyendo disponibilidad…");
  const rC = await supabase.from("dispo_cortes").select("fecha, presupuesto, gasto, comprometido, precomprometido, disponible, cargado_at").order("fecha", { ascending: false });
  if (rC.error) throw new Error("Cortes de dispo: " + rC.error.message);
  const cortes = rC.data || [];
  if (!cortes.length) throw new Error("No hay disponibilidad cargada en SIGAF.");
  // Corte = la "foto" de la presentación. Por defecto el más reciente, pero puede pedirse uno pasado
  // (p. ej. ver cómo íbamos a fin de noviembre). OJO: el presupuesto/gasto/disponible SÍ es histórico
  // (se guarda por corte en dispo_cortes/dispo_mensual); en cambio el pasivo, la compra emergente y el
  // avance de contratos se calculan del estatus ACTUAL de las facturas (SIGAF no guarda su historia).
  const corte = (fechaCorte && cortes.find((c) => c.fecha === fechaCorte)) || cortes[0];
  const esHistorico = corte.fecha !== cortes[0].fecha;
  // Para la comparación y la evolución solo se usan cortes hasta la fecha de la foto.
  const cortesHasta = cortes.filter((c) => c.fecha <= corte.fecha);
  let comp = fechaComparar ? cortesHasta.find((c) => c.fecha === fechaComparar) : null;
  if (!comp) {
    const objetivo = new Date(corte.fecha + "T00:00:00"); objetivo.setMonth(objetivo.getMonth() - 1);
    const obj = objetivo.toLocaleDateString("en-CA");
    comp = cortesHasta.find((c) => c.fecha <= obj) || cortesHasta[cortesHasta.length - 1];
  }

  const [mensual, mensualComp] = await Promise.all([leerMensual(supabase, corte.fecha), comp.fecha === corte.fecha ? Promise.resolve(null) : leerMensual(supabase, comp.fecha)]);

  onAvance("Leyendo contratos y facturas…");
  const [rCo, rF, rA, rP, rD, rB, rPa, rFo, rAp] = await Promise.all([
    leerTodo((d, h) => supabase.from("contratos").select("*, proveedores ( razon_social ), partidas ( id, cuenta_finat, nombre, capitulos ( nombre ) )").order("numero_interno").range(d, h)),
    leerTodo((d, h) => supabase.from("facturas").select("id, contrato_id, folio_proveedor, cr_contrarecibo, importe_factura, estatus_general, es_pasivo, anio_presupuestal, mes_presupuestal, periodo_inicio, fecha_factura, partidas ( cuenta_finat, nombre, capitulos ( nombre ) )")
      .eq("anulada", false).neq("estatus_general", "devuelta_proveedor").order("id").range(d, h)),
    leerTodo((d, h) => supabase.from("contrato_ampliaciones").select("*").order("id").range(d, h)),
    leerTodo((d, h) => supabase.from("contrato_programado").select("*").order("id").range(d, h)),
    leerTodo((d, h) => supabase.from("ajustes_devengo").select("*, contratos ( partidas ( cuenta_finat ) )").order("id").range(d, h)),
    supabase.from("cedula_bloques").select("*").order("orden"),
    leerTodo((d, h) => supabase.from("partidas").select("cuenta_finat, cuenta_prei, nombre").order("id").range(d, h)),
    leerTodo((d, h) => supabase.from("subrogados_folios").select("contrato_id, folio, origen, anio, mes, importe, cancelado, factura_id, factura_txt").not("contrato_id", "is", null).order("clave").range(d, h)),
    leerTodo((d, h) => supabase.from("contrato_apoyos").select("*").order("fecha").order("id").range(d, h)),
  ]);
  const err = [rCo, rF, rA, rP, rD, rB, rPa].find((r) => r.error);
  if (err) throw new Error("No se pudo leer SIGAF: " + err.error.message);

  // Devengo de folios de subrogados y de viajes de traslados (igual que la pantalla Contratos)
  const devFolios = {};
  for (const f of rFo.error ? [] : sinDuplicadosCDSMS(rFo.data || [])) {
    const dv = (devFolios[f.contrato_id] ||= Array(13).fill(0));
    if (!f.factura_id && !f.factura_txt && !f.cancelado && Number(f.anio) === ANIO && f.mes >= 1 && f.mes <= 12) dv[f.mes] += num(f.importe);
  }
  try {
    onAvance("Leyendo traslados…");
    const t = await cargarTraslados();
    for (const [id, arr] of Object.entries(devengoPorContrato(clasificar(t), ANIO))) { const dv = (devFolios[id] ||= Array(13).fill(0)); arr.forEach((v, m) => (dv[m] += v)); }
  } catch { /* sin traslados cargados la presentación sigue */ }

  onAvance("Calculando contratos…");
  const por = (arr, k) => { const m = {}; for (const x of arr) (m[x[k]] ||= []).push(x); return m; };
  const facturas = rF.data || [];
  const fPor = por(facturas, "contrato_id"), aPor = por(rA.data || [], "contrato_id"), pPor = por(rP.data || [], "contrato_id"), dPor = por(rD.data || [], "contrato_id"), apPor = por(rAp.error ? [] : rAp.data || [], "contrato_id");
  const hoy = new Date();
  const contratos = (rCo.data || [])
    .filter((c) => !esGenerico(c))
    .map((c) => ({ c, x: calcularContrato(c, { facturas: fPor[c.id] || [], ampliaciones: aPor[c.id] || [], devengos: dPor[c.id] || [], programado: pPor[c.id] || [], devengoFolios: devFolios[c.id] || null, apoyos: apPor[c.id] || [] }, hoy) }))
    .filter(({ c, x }) => (c.vigencia_fin || "9999") >= `${ANIO}-01-01` || x.pasivo > 0);

  // ----- Presupuesto: totales, por mes y variación por bloque de la cédula -----
  const prei2finat = {}; const nombreCuenta = {};
  for (const p of rPa.data || []) { if (p.cuenta_prei && p.cuenta_finat) prei2finat[p.cuenta_prei] = p.cuenta_finat; if (p.cuenta_finat && !nombreCuenta[p.cuenta_finat]) nombreCuenta[p.cuenta_finat] = p.nombre; }
  const bloques = (rB.data || []).map((b) => ({ ...b, finat: b.cuenta_finat || prei2finat[b.cuenta_prei] || "" }));
  const bloqueDe = {}; for (const b of bloques) if (b.finat && !bloqueDe[b.finat]) bloqueDe[b.finat] = b.bloque;
  // Personal (511…) se muestra aparte en los totales (Gabriel 9/12/2026: "considerar todas las cuentas, pero mencionar el importe de personal")
  const esPersonal = (c) => /^511/.test(c || "");
  const bloqueVar = (c) => (esPersonal(c) ? "SERVICIOS PERSONALES (511)" : bloqueDe[c] || (/^12/.test(c) ? "BIENES MUEBLES E INMUEBLES (12)" : "OTRAS CUENTAS"));
  // Cuentas que lleva la unidad: las de la cédula que no están en modo "vacío" (Gabriel 9/12/2026).
  // Fuera quedan nómina y prestaciones (511…, 515…), bienes muebles e inversión (12…) y las demás de TOTAL OTROS.
  // Las vacías que sí son operación (p. ej. 51331029 apnea del sueño, INFRA) también cuentan; nunca personal (511), bienes muebles (12) ni provisiones (22).
  const llevadas = new Set(bloques.filter((b) => b.finat && !/^(511|12|22)/.test(b.finat) && ((b.modo || "facturas") !== "vacio" || b.bloque !== "TOTAL OTROS" || /^5[123]/.test(b.finat))).map((b) => b.finat));

  const porCuenta = (rows) => { const m = {}; for (const r of rows || []) { const o = (m[r.cuenta_finat] ||= Object.fromEntries(CAMPOS_DISPO.map((k) => [k, 0]))); for (const k of CAMPOS_DISPO) o[k] += num(r[k]); } return m; };
  const ctaHoy = porCuenta(mensual), ctaComp = porCuenta(mensualComp || mensual);
  const porMes = Array.from({ length: 13 }, () => ({ presupuesto: 0, gasto: 0 }));
  for (const r of mensual) { const m = Number(String(r.periodo).slice(-2)); if (m >= 1 && m <= 12) { porMes[m].presupuesto += num(r.presupuesto); porMes[m].gasto += num(r.gasto); } }

  // Evolución: último corte de cada mes, todas las cuentas con el personal aparte
  const ultimoDelMes = {}; for (const c of [...cortesHasta].reverse()) ultimoDelMes[c.fecha.slice(0, 7)] = c.fecha;
  onAvance("Leyendo cortes de cada mes…");
  const sumaLlevadas = (rows) => { const o = { presupuesto: 0, gasto: 0, personal: 0 }; for (const r of rows || []) { o.presupuesto += num(r.presupuesto); o.gasto += num(r.gasto); if (esPersonal(r.cuenta_finat)) o.personal += num(r.presupuesto); } return o; };
  const evolucion = await Promise.all(Object.values(ultimoDelMes).map(async (f) => ({ fecha: f, ...sumaLlevadas(f === corte.fecha ? mensual : f === comp.fecha && mensualComp ? mensualComp : await leerMensual(supabase, f)) })));

  const varBloque = {};
  for (const cta of new Set([...Object.keys(ctaHoy), ...Object.keys(ctaComp)])) {
    const b = bloqueVar(cta);
    const o = (varBloque[b] ||= { bloque: b, antes: 0, ahora: 0, cuentas: [] });
    const a = num(ctaComp[cta]?.presupuesto), h = num(ctaHoy[cta]?.presupuesto);
    o.antes += a; o.ahora += h;
    if (Math.abs(h - a) >= 0.5) o.cuentas.push({ cuenta: cta, nombre: nombreCuenta[cta] || "", antes: a, ahora: h, variacion: h - a });
  }
  const variacion = Object.values(varBloque).map((o) => ({ ...o, variacion: o.ahora - o.antes, cuentas: o.cuentas.sort((p, s) => Math.abs(s.variacion) - Math.abs(p.variacion)), personal: o.bloque === "SERVICIOS PERSONALES (511)" }))
    .sort((p, s) => Math.abs(s.variacion) - Math.abs(p.variacion));

  // ----- Compra emergente (bloque CTAS 42 de la cédula) -----
  const factCta = {};
  for (const f of facturas) { const c = f.partidas?.cuenta_finat; if (!c) continue; const o = (factCta[c] ||= { pasivo: 0, devengado: 0 }); if (f.es_pasivo) o.pasivo += num(f.importe_factura); else o.devengado += num(f.importe_factura); }
  for (const a of rD.data || []) { const c = a.contratos?.partidas?.cuenta_finat; if (c) (factCta[c] ||= { pasivo: 0, devengado: 0 }).devengado += num(a.importe); }
  const filaCedula = (b) => {
    const d = ctaHoy[b.finat] || {}; const modo = b.modo || "facturas"; const f = factCta[b.finat] || { pasivo: 0, devengado: 0 };
    const pasivo = modo === "facturas" ? f.pasivo : 0, devengado = modo === "facturas" ? f.devengado : modo === "sistema" ? num(d.gasto) : 0;
    return { cuenta: b.finat, nombre: b.nombre, bloque: b.bloque, modo, presupuesto: num(d.presupuesto), gasto: num(d.gasto), disponible: num(d.disponible), pasivo, devengado, total: pasivo + devengado, cxp: modo === "vacio" ? 0 : pasivo + devengado - num(d.gasto) };
  };
  const cedula = {}; for (const b of bloques) if (b.finat && !cedula[b.finat]) cedula[b.finat] = filaCedula(b);
  const compraEmergente = bloques.filter((b) => b.bloque === BLOQUE_CE).map(filaCedula).filter((r) => Math.abs(r.presupuesto) >= 0.5 || Math.abs(r.total) >= 0.5);

  // ----- Pasivo 2025 por cuenta -----
  // Lo no reflejado en SIGAF se cruza con los comprobantes de OOAD (1043): CR, pago programado o ya pagado.
  const cr8 = (v) => { const s = String(v || "").replace(/D/g, ""); return s ? s.padStart(8, "0") : ""; };
  const pendPas = facturas.filter((f) => f.es_pasivo && f.estatus_general !== "gasto_reflejado");
  const crs = [...new Set(pendPas.map((f) => cr8(f.cr_contrarecibo)).filter(Boolean))];
  const cbte = {};
  if (crs.length) {
    const r = await supabase.from("comprobantes_ooad").select("cbte, estado_pago, fecha_prog_pago, corte").in("cbte", crs);
    for (const x of r.data || []) { const o = (cbte[x.cbte] ||= { pagado: false, prog: null, corte: "" }); if (x.estado_pago === "P") o.pagado = true; if (x.corte > o.corte) { o.corte = x.corte; o.prog = x.fecha_prog_pago; } }
  }
  const ultimoCorte1043 = Object.values(cbte).reduce((m, o) => (o.corte > m ? o.corte : m), "");
  const pas = {};
  for (const f of facturas) if (f.es_pasivo) {
    const c = f.partidas?.cuenta_finat || "—";
    const o = (pas[c] ||= { cuenta: c, cap: f.partidas?.capitulos?.nombre || "", bloque: bloqueDe[c] || "", nombre: f.partidas?.nombre || nombreCuenta[c] || "", importe: 0, pagado: 0, n: 0, pend: [] });
    const imp = num(f.importe_factura); o.importe += imp; o.n++;
    if (f.estatus_general === "gasto_reflejado") { o.pagado += imp; continue; }
    const cr = cr8(f.cr_contrarecibo), k = cr ? cbte[cr] : null;
    if (k?.pagado) { o.pagado += imp; continue; }
    o.pend.push({ folio: f.folio_proveedor, importe: imp, cr, prog: k?.prog || null, vigente: !!k && k.corte >= ultimoCorte1043 });
  }
  const estatusPasivo = (p) => {
    if (!p.length) return { texto: "PAGADO", tono: "ok" };
    const sinCr = p.filter((x) => !x.cr), conProg = p.filter((x) => x.cr && x.vigente), viejos = p.filter((x) => x.cr && !x.vigente);
    if (sinCr.length === p.length) return { texto: "EN TRÁMITE OOAD · SIN CR", tono: "amb" };
    if (conProg.length === p.length) { const f = conProg.map((x) => x.prog).filter(Boolean).sort().pop(); return { texto: `CR ${[...new Set(conProg.map((x) => x.cr))].join(", ")}${f ? ` · PAGO ${f.slice(8, 10)}/${f.slice(5, 7)}` : ""}`, tono: "amb" }; }
    if (viejos.length === p.length) return { texto: `CR ${[...new Set(viejos.map((x) => x.cr))].join(", ")} · SIN PAGO, REVISAR`, tono: "mal" };
    return { texto: `${p.filter((x) => x.cr).length} CON CR · ${sinCr.length} SIN CR`, tono: "amb" };
  };
  const pasivo2025 = Object.values(pas).map((o) => ({ ...o, pendiente: o.importe - o.pagado, disponible: num(ctaHoy[o.cuenta]?.disponible), estatus: estatusPasivo(o.pend) })).sort((a, b) => b.pendiente - a.pendiente || b.importe - a.importe);

  // ----- Viáticos nacionales: gasto por mes -----
  const viaticos = { cuenta: CUENTA_VIATICOS, nombre: nombreCuenta[CUENTA_VIATICOS] || "Viáticos nacionales", meses: Array(13).fill(0), presupuesto: num(ctaHoy[CUENTA_VIATICOS]?.presupuesto), gasto: num(ctaHoy[CUENTA_VIATICOS]?.gasto), disponible: num(ctaHoy[CUENTA_VIATICOS]?.disponible), pasivo: num(factCta[CUENTA_VIATICOS]?.pasivo) };
  for (const r of mensual) if (r.cuenta_finat === CUENTA_VIATICOS) { const m = Number(String(r.periodo).slice(-2)); if (m >= 1 && m <= 12) viaticos.meses[m] += num(r.gasto); }

  // ----- Operación: sin servicios personales (511…, nómina pagada a nivel central: la unidad no registra gasto)
  // ni bienes muebles/inversión (12…). Es lo que da el avance real del gasto de la unidad.
  const operacion = Object.fromEntries(CAMPOS_DISPO.map((k2) => [k2, 0]));
  for (const [cta, v] of Object.entries(ctaHoy)) if (llevadas.has(cta)) for (const k2 of CAMPOS_DISPO) operacion[k2] += v[k2];
  operacion.cuentas = [...llevadas].filter((c) => ctaHoy[c]).length;

  // ----- Personal (511…) hoy y en el comparativo
  const personal = Object.fromEntries(CAMPOS_DISPO.map((k2) => [k2, 0])); let personalComp = 0;
  for (const [cta, v] of Object.entries(ctaHoy)) if (esPersonal(cta)) for (const k2 of CAMPOS_DISPO) personal[k2] += v[k2];
  for (const [cta, v] of Object.entries(ctaComp)) if (esPersonal(cta)) personalComp += v.presupuesto;
  personal.variacion = personal.presupuesto - personalComp;

  // ----- Disponible negativo (alerta) -----
  const negativos = Object.entries(ctaHoy).filter(([c, v]) => v.disponible < -0.5 && llevadas.has(c)).map(([cuenta, v]) => ({ cuenta, nombre: nombreCuenta[cuenta] || "", disponible: v.disponible })).sort((a, b) => a.disponible - b.disponible);

  return { generado: new Date(), corte, comparativo: comp, esHistorico, cortes: cortes.map((c) => c.fecha), porMes, evolucion, cedula, operacion, personal, variacion, contratos, compraEmergente, pasivo2025, viaticos, negativos };
}
