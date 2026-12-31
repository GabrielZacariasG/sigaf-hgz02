"use client";

// Fase 3 (30/10/2026) · Contratos: reemplaza las hojas "área médica", "subrogados", "linea am" y "lin sub" de la cédula.
// Una sola pantalla con filtro por capítulo y dos vistas:
//   · Control: mismas columnas de la cédula (máximos, ampliación, enlace, pagos, facturado, devengo, saldo, avance,
//     proyección, sobrante/faltante, pasivo y meses) agrupado por partida con TOTAL / PRESUPUESTO / DIFERENCIA.
//   · Línea mensual: programado (ESC 1 / AMP) contra gasto y devengo, saldo acumulado; aquí se captura el devengo.
// Gasto, pagos y pasivo salen de las facturas de SIGAF; nada se teclea.
import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import * as XLSX from "xlsx";
import { supabase } from "../../../lib/supabaseClient";
import { leerTodo } from "../../../lib/paginar";
import { calcularContrato, calcularDictamen, sumar, ANIO, apoyosPorDictamen } from "../../../lib/contratos";
import { EJERCICIOS } from "../../../lib/ejercicio";

// ¿El contrato estuvo vigente durante ese año? (su vigencia toca el año)
const vigenteEnAnio = (c, anio) =>
  Number(String(c.vigencia_inicio || "9999").slice(0, 4)) <= anio &&
  Number(String(c.vigencia_fin || "0").slice(0, 4)) >= anio;
import { formatCR } from "../../../lib/formatoCR";
import { dictamenDe } from "../../../lib/avisos";
import { saldoAlDia } from "../../../lib/dictamenVivo";
import { leerCrValidados, corteMasViejo } from "../../../lib/crValidados";
import { dibujarCaptura, copiarCaptura } from "../../../lib/capturaContratos";
import { cargarTraslados, clasificar, devengoPorContrato, CUENTAN } from "../../../lib/traslados";
import AvanceTraslados from "../../../lib/AvanceTraslados";
import { sinDuplicadosCDSMS } from "../../../lib/subrogadosComun";
import Icon from "../../components/Icon";

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const money0 = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const pctTxt = (x) => `${Math.round((Number(x) || 0) * 100)}%`;
const fechaTxt = (f) => (f ? new Date(f + "T00:00:00").toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
const MESES = ["", "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
const esGenerico = (c) => /^(CE|CB)-/.test(c.numero_interno || "");

export default function ContratosPage() {
  const [datos, setDatos] = useState(null);
  const [msg, setMsg] = useState("");
  const [capitulo, setCapitulo] = useState("");
  const [vista, setVista] = useState("control");
  const [ejercicioC, setEjercicioC] = useState(ANIO); // ejercicio a ver; "todos" = sin filtro de año
  const [busca, setBusca] = useState("");
  const [abierto, setAbierto] = useState(null);
  const [guardando, setGuardando] = useState("");

  const cargar = async () => {
    const [rC, rF, rA, rP, rD, rR, rCo] = await Promise.all([
      leerTodo((d, h) => supabase.from("contratos").select("*, proveedores ( razon_social ), partidas ( id, cuenta_finat, nombre, capitulos ( nombre ) )").order("numero_interno").range(d, h)),
      leerTodo((d, h) => supabase.from("facturas").select("id, contrato_id, folio_ingreso, folio_proveedor, importe_factura, estatus_general, es_pasivo, anio_presupuestal, mes_presupuestal, periodo_inicio, fecha_factura, cr_contrarecibo, fecha_pago")
        .eq("anulada", false).neq("estatus_general", "devuelta_proveedor").order("id").range(d, h)),
      leerTodo((d, h) => supabase.from("contrato_ampliaciones").select("*").order("id").range(d, h)),
      leerTodo((d, h) => supabase.from("contrato_programado").select("*").order("id").range(d, h)),
      leerTodo((d, h) => supabase.from("ajustes_devengo").select("*").order("id").range(d, h)),
      leerTodo((d, h) => supabase.from("contrato_reservas").select("*, partidas ( cuenta_finat )").order("id").range(d, h)),
      supabase.from("dispo_cortes").select("fecha").order("fecha", { ascending: false }).limit(1),
    ]);
    const err = [rC, rF, rA, rP, rD, rR].find((r) => r.error);
    if (err) { setMsg("No se pudo cargar: " + err.error.message + " (¿ya se corrieron las migraciones 045 y 046?)"); return; }
    let presupuesto = {}; const fechaDispo = rCo.data?.[0]?.fecha || null;
    if (fechaDispo) {
      const rM = await leerTodo((d, h) => supabase.from("dispo_mensual").select("cuenta_finat, presupuesto").eq("fecha", fechaDispo).order("cuenta_finat").range(d, h));
      for (const r of rM.data || []) presupuesto[r.cuenta_finat] = (presupuesto[r.cuenta_finat] || 0) + (Number(r.presupuesto) || 0);
    }
    // Saldos de dictamen (IMKK036, migración 049). Si aún no existe la tabla, la pantalla sigue sin ellos.
    const [rDi, rDs, rLi, rCm, rFo, rAp] = await Promise.all([
      supabase.from("dictamenes").select("*"),
      leerTodo((d, h) => supabase.from("dictamen_saldos").select("dictamen, ui, centro, cuenta, anio, mes, definitivo, pagos, disponible, disponible_acum").order("dictamen").order("ui").order("anio").order("mes").range(d, h)),
      leerTodo((d, h) => supabase.from("contrato_dictamenes").select("contrato_id, dictamen, tipo").order("contrato_id").range(d, h)),
      leerTodo((d, h) => supabase.from("contrato_comentarios").select("id, contrato_id, texto, origen, created_at").order("created_at", { ascending: false }).range(d, h)),
      leerTodo((d, h) => supabase.from("subrogados_folios").select("contrato_id, folio, origen, anio, mes, importe, cancelado, factura_id, factura_txt").not("contrato_id", "is", null).order("clave").range(d, h)),
      leerTodo((d, h) => supabase.from("contrato_apoyos").select("*").order("fecha").order("id").range(d, h)),
    ]);
    // Devengo de folios de subrogados (migración 053): folios sin factura y no cancelados, por contrato y mes.
    // Si el folio viene en el Avance SMS, su copia del CD_SMS no cuenta (no se duplica el devengo)
    const devFolios = {};
    for (const f of rFo.error ? [] : sinDuplicadosCDSMS(rFo.data || [])) {
      const dv = (devFolios[f.contrato_id] ||= Array(13).fill(0));
      if (!f.factura_id && !f.factura_txt && !f.cancelado && Number(f.anio) === ANIO && f.mes >= 1 && f.mes <= 12) dv[f.mes] += Number(f.importe) || 0;
    }
    // Devengo de traslados de pacientes (migración 060): viajes del SCACE sin factura, por contrato y mes DEL VIAJE
    let traslados = null;
    try {
      const t = await cargarTraslados();
      const clasificados = clasificar(t);
      for (const [id, arr] of Object.entries(devengoPorContrato(clasificados, ANIO))) { const dv = (devFolios[id] ||= Array(13).fill(0)); arr.forEach((v, m) => (dv[m] += v)); }
      traslados = { ...t, clasificados };
    } catch { traslados = null; } // sin la migración 060 la pantalla sigue igual
    // Comentarios por contrato (migración 052), el más reciente primero
    const comentarios = {}; for (const k of rCm.error ? [] : rCm.data || []) (comentarios[k.contrato_id] ||= []).push(k);
    const links = {}; for (const l of rLi.error ? [] : rLi.data || []) (links[l.contrato_id] ||= []).push(l);
    const dictamenes = {}; for (const d of rDi.error ? [] : rDi.data || []) dictamenes[d.numero] = d;
    const saldosDic = {}; for (const s of rDs.error ? [] : rDs.data || []) (saldosDic[s.dictamen] ||= []).push(s);
    // Estado presupuestal de los CR de facturas sin pagar (N_AP 1043 guardado en comprobantes_ooad): V validado · E error · N sin validar
    const crs = [...new Set((rF.data || []).filter((f) => f.estatus_general !== "gasto_reflejado" && f.cr_contrarecibo).map((f) => f.cr_contrarecibo))];
    const lineas = {};
    for (let i = 0; i < crs.length; i += 150) {
      const { data, error } = await supabase.from("comprobantes_ooad").select("cbte, estado_ppto, estado_entrada").in("cbte", crs.slice(i, i + 150));
      if (error) break;
      for (const r of data || []) if (r.estado_entrada !== "X") (lineas[r.cbte] ||= []).push((r.estado_ppto || "N").toUpperCase());
    }
    const ppto = {}; // E si alguna línea cayó en error · V si todas están validadas · N lo demás
    for (const [cr, es] of Object.entries(lineas)) ppto[cr] = es.includes("E") ? "E" : es.every((e) => e === "V") ? "V" : "N";
    // CR validados después del corte de cada IMKK036 (todas las unidades): saldo al día del dictamen
    const comprobantes = await leerCrValidados(corteMasViejo(Object.values(dictamenes))).catch(() => []);
    setDatos({ comprobantes, contratos: rC.data || [], facturas: rF.data || [], amp: rA.data || [], prog: rP.data || [], dev: rD.data || [], reservas: rR.data || [], presupuesto, fechaDispo, dictamenes, saldosDic, ppto, links, comentarios, devFolios, apoyos: rAp.error ? [] : rAp.data || [], hayApoyos: !rAp.error, traslados });
  };

  // ---------- Comentarios por contrato ----------
  const [nuevoCom, setNuevoCom] = useState("");
  const guardarComentario = async (contratoId) => {
    const texto = nuevoCom.trim(); if (!texto) return;
    setGuardando(`com|${contratoId}`);
    const { error } = await supabase.from("contrato_comentarios").insert({ contrato_id: contratoId, texto, origen: "captura" });
    setGuardando("");
    if (error) { setMsg("No se pudo guardar el comentario: " + error.message + " (¿ya se corrió la migración 052?)"); return; }
    setNuevoCom(""); await cargar();
  };
  // ---------- Apoyos que damos a otras unidades: primero devengo, después gasto ----------
  const APOYO_VACIO = { dictamen: "", ui: "", factura: "", importe: "", nota: "" };
  const [nuevoApoyo, setNuevoApoyo] = useState(APOYO_VACIO);
  const guardarApoyo = async (contrato, dictamenSug, disponible) => {
    const dictamen = nuevoApoyo.dictamen || dictamenSug, ui = nuevoApoyo.ui.trim(), importe = Number(String(nuevoApoyo.importe).replace(/[^0-9.]/g, ""));
    if (!dictamen) { setMsg("Ese contrato no tiene dictamen para descontar el apoyo."); return; }
    if (!/^\d{6}$/.test(ui) || ui === "010102") { setMsg("Pon la unidad que recibe el apoyo con sus 6 dígitos, p. ej. 010103."); return; }
    if (!(importe > 0)) { setMsg("Pon el importe del apoyo."); return; }
    if (disponible != null && importe > disponible + 0.5 && !window.confirm(`El apoyo de ${money(importe)} rebasa el saldo del dictamen (${money(disponible)}). ¿Registrarlo de todos modos?`)) return;
    setGuardando(`apoyo|${contrato.id}`);
    const { error } = await supabase.from("contrato_apoyos").insert({ contrato_id: contrato.id, dictamen, ui_destino: ui, factura_txt: nuevoApoyo.factura.trim() || null, importe, nota: nuevoApoyo.nota.trim() || null });
    setGuardando("");
    if (error) { setMsg("No se pudo guardar el apoyo: " + error.message + " (¿ya se corrió la migración 054?)"); return; }
    setNuevoApoyo(APOYO_VACIO); await cargar();
  };
  const apoyoAGasto = async (a) => {
    setGuardando(`apoyo|${a.id}`);
    const { error } = await supabase.from("contrato_apoyos").update({ estado: "gasto", fecha_gasto: new Date().toLocaleDateString("en-CA") }).eq("id", a.id);
    setGuardando("");
    if (error) { setMsg("No se pudo registrar el gasto: " + error.message); return; }
    await cargar();
  };
  const borrarApoyo = async (a) => {
    if (!window.confirm(a.tipo === "recibido" ? `¿Borrar el apoyo recibido de ${money(a.importe)} de la UI ${a.ui_destino}? Vuelve a contar como gasto del HGZ 2.` : `¿Borrar el apoyo de ${money(a.importe)} a la UI ${a.ui_destino}? Regresa al saldo del dictamen.`)) return;
    setGuardando(`apoyo|${a.id}`);
    const { error } = await supabase.from("contrato_apoyos").delete().eq("id", a.id);
    setGuardando("");
    if (error) { setMsg("No se pudo borrar el apoyo: " + error.message); return; }
    await cargar();
  };
  useEffect(() => { cargar(); }, []);

  const capitulos = useMemo(() => [...new Set((datos?.contratos || []).filter((c) => !esGenerico(c)).map((c) => c.partidas?.capitulos?.nombre).filter(Boolean))].sort(), [datos]);
  useEffect(() => { if (!capitulo && capitulos.length) setCapitulo(capitulos.includes("Area Medica Ctas") ? "Area Medica Ctas" : capitulos[0]); }, [capitulos, capitulo]);

  // Contratos calculados, agrupados por partida
  const bloques = useMemo(() => {
    if (!datos) return [];
    const por = (arr, k) => { const m = {}; for (const x of arr) (m[x[k]] ||= []).push(x); return m; };
    const fPor = por(datos.facturas, "contrato_id"), aPor = por(datos.amp, "contrato_id"), pPor = por(datos.prog, "contrato_id"), dPor = por(datos.dev, "contrato_id"), apPor = por(datos.apoyos, "contrato_id"), apDic = apoyosPorDictamen(datos.apoyos);
    // Contratos que gastan de cada dictamen (principal y ligados): sus CR validados bajan el saldo al día
    const numsDic = {};
    const agrega = (d, c) => { if (d) (numsDic[d] ||= new Set()).add(c.numero_interno).add(c.numero_alterno); };
    for (const c of datos.contratos) { agrega(c.dictamen_numero, c); for (const l of datos.links[c.id] || []) agrega(l.dictamen, c); }
    const diaDe = (dv) => saldoAlDia({ saldos: datos.saldosDic[dv] || [], corte: datos.dictamenes[dv]?.corte, contratos: [...(numsDic[dv] || [])].filter(Boolean), comprobantes: datos.comprobantes || [], apoyos: apDic[dv] || [] });
    const q = busca.trim().toLowerCase();
    const lista = datos.contratos
      .filter((c) => !esGenerico(c))
      .filter((c) => capitulo === "*" || c.partidas?.capitulos?.nombre === capitulo)
      .map((c) => {
        const x = calcularContrato(c, { facturas: fPor[c.id] || [], ampliaciones: aPor[c.id] || [], devengos: dPor[c.id] || [], programado: pPor[c.id] || [], devengoFolios: datos.devFolios[c.id] || null, apoyos: apPor[c.id] || [] });
        // Dictamen vigente: el de pasivo 2026 si el contrato es de un año anterior y lo tiene ligado; si no, el principal
        const dv = dictamenDe(c, { estatus_general: "pendiente" }, datos.links);
        const fDic = (fPor[c.id] || []).filter((f) => dictamenDe(c, f, datos.links) === dv);
        const dic = dv ? calcularDictamen({ ...c, dictamen_numero: dv, _pasivo: dv !== c.dictamen_numero, _apoyos: apDic[dv] || [], _dia: diaDe(dv) }, datos.saldosDic[dv] || [], fDic, x, datos.dictamenes[dv], datos.ppto) : null;
        if (dic) x.avisos = [...x.avisos, ...dic.avisos];
        // Dinero del dictamen que el contrato en FINAT todavía no trae (IMKK036 pág. 3, migración 061): con saldo en el
        // dictamen NO basta, FINAT valida contra el contrato; esas facturas esperan el convenio modificatorio (17/11/2026)
        const dd = dv ? datos.dictamenes[dv] : null;
        if (dic && dd?.saldo_sin_contrato > 0.5 && dd.importe_contratos != null) {
          dic.saldoContratoFinat = Math.max(0, Number(dd.importe_contratos) - Number(dd.total_pagos || 0));
          dic.sinContrato = Number(dd.saldo_sin_contrato);
          x.avisos = [...x.avisos, { nivel: "ambar", t: `En FINAT el contrato no trae la ampliación: saldo del contrato ${money(dic.saldoContratoFinat)}, ${money(dic.sinContrato)} del dictamen sin contrato. Las facturas esperan el convenio modificatorio aunque haya saldo en el dictamen` }];
        }
        return { c, x, dic, facturas: fPor[c.id] || [], ampliaciones: aPor[c.id] || [] };
      })
      .filter(({ c, x }) => ejercicioC === "todos"
        || vigenteEnAnio(c, ejercicioC)
        || (ejercicioC === ANIO && x.pasivo > 0 && Number(String(c.vigencia_fin || "0").slice(0, 4)) >= ANIO - 1))
      .filter(({ c }) => !q || [c.numero_interno, c.numero_alterno, c.concepto, c.dictamen_numero, c.proveedores?.razon_social].join(" ").toLowerCase().includes(q));
    const g = {};
    for (const it of lista) { const k = it.c.partidas?.cuenta_finat || "—"; (g[k] ||= { cuenta: k, nombre: it.c.partidas?.nombre || "", filas: [], reservas: [] }).filas.push(it); }
    for (const r of datos.reservas) { const k = r.partidas?.cuenta_finat; if (g[k] && !q) g[k].reservas.push(r); }
    return Object.values(g).sort((a, b) => a.cuenta.localeCompare(b.cuenta)).map((b) => ({ ...b, filas: b.filas.sort((p, s) => (p.c.vigencia_inicio || "").localeCompare(s.c.vigencia_inicio || "")) }));
  }, [datos, capitulo, ejercicioC, busca]);

  // ---------- Traslados de pacientes: gasto propio por mes (los contratos de la cuenta 52411011 juntos) ----------
  // Gasto del mes = facturas + devengo de viajes − apoyos a otras unidades. Para que quien manda el correo elija meses.
  const [avanceDe, setAvanceDe] = useState(null);
  const trasIds = useMemo(() => new Set((datos?.traslados?.contratos || []).map((c) => c.id)), [datos]);
  const trasMeses = useMemo(() => {
    if (!datos?.traslados || !trasIds.size) return null;
    const por = (arr, k) => { const m = {}; for (const x of arr) (m[x[k]] ||= []).push(x); return m; };
    const fPor = por(datos.facturas, "contrato_id"), aPor = por(datos.amp, "contrato_id"), pPor = por(datos.prog, "contrato_id"), dPor = por(datos.dev, "contrato_id"), apPor = por(datos.apoyos, "contrato_id");
    const cs = datos.contratos.filter((c) => trasIds.has(c.id));
    const hoy = new Date(), mesHoy = hoy.getFullYear() > ANIO ? 13 : hoy.getMonth() + 1;
    const meses = Array.from({ length: 13 }, (_, m) => ({ m, fact: 0, dev: 0, apoyo: 0, notas: [] }));
    for (const c of cs) {
      const x = calcularContrato(c, { facturas: fPor[c.id] || [], ampliaciones: aPor[c.id] || [], devengos: dPor[c.id] || [], programado: pPor[c.id] || [], devengoFolios: datos.devFolios[c.id] || null, apoyos: apPor[c.id] || [] });
      for (let m = 1; m <= 12; m++) { meses[m].fact += x.mensual[m]; meses[m].dev += x.devengoMes[m]; }
      for (const a of apPor[c.id] || []) {
        if (a.tipo === "recibido") continue; // ya viene restado en x.mensual
        const d = String((a.estado === "gasto" && a.fecha_gasto) || a.fecha || ""), m = Number(d.slice(5, 7));
        if (Number(d.slice(0, 4)) === ANIO && m >= 1 && m <= 12) meses[m].apoyo += Number(a.importe) || 0;
      }
    }
    // Avisos para elegir: facturas de todo el mes sin detalle de viajes junto a otras con detalle (p. ej. viajes de otra
    // unidad que pagó el HGZ 2), cambio de contrato dentro del mes, gasto fuera de lo normal y mes en curso
    const conDet = new Set(datos.traslados.detalle.map((d) => d.factura_id));
    const facMes = {}; for (const f of datos.traslados.facturas) { const m = Number(f.anio_presupuestal) === ANIO ? Number(f.mes_presupuestal) : Number(String(f.periodo_inicio || "").slice(0, 4)) === ANIO ? Number(String(f.periodo_inicio).slice(5, 7)) : 0; if (m) (facMes[m] ||= []).push(f); }
    const lista = [];
    const inicio = cs.map((c) => c.vigencia_inicio).filter((v) => v?.startsWith(String(ANIO))).sort()[0] || `${ANIO}-01-01`;
    for (let m = Number(inicio.slice(5, 7)); m <= Math.min(12, mesHoy); m++) {
      const k = meses[m], gasto = Math.round((k.fact + k.dev - k.apoyo) * 100) / 100;
      const notas = [];
      const fs = facMes[m] || [], sin = fs.filter((f) => !conDet.has(f.id));
      if (sin.length && sin.length < fs.length) notas.push(`${sin.length} factura(s) sin detalle de viajes por ${money(sin.reduce((s, f) => s + Number(f.importe_factura || 0), 0))} (¿viajes de otra unidad?)`);
      const pref = `${ANIO}-${String(m).padStart(2, "0")}`;
      if (cs.some((c) => (c.vigencia_inicio?.startsWith(pref) && !c.vigencia_inicio.endsWith("-01")) || (c.vigencia_fin?.startsWith(pref) && Number(c.vigencia_fin.slice(8)) < new Date(ANIO, m, 0).getDate()))) notas.push("cambio de contrato a medio mes");
      if (m === mesHoy) notas.push("mes en curso");
      lista.push({ m, gasto, notas, enCurso: m === mesHoy });
    }
    const normales = lista.filter((k) => !k.enCurso && k.gasto > 0.5).map((k) => k.gasto).sort((a, b) => a - b);
    const mediana = normales.length ? normales[Math.floor(normales.length / 2)] : 0;
    for (const k of lista) if (mediana && !k.enCurso && k.gasto > 0.5) {
      if (k.gasto > mediana * 1.25) k.notas.push("gasto más alto de lo normal");
      else if (k.gasto < mediana * 0.75 && !k.notas.includes("cambio de contrato a medio mes")) k.notas.push("gasto más bajo de lo normal");
    }
    // Ritmo actual: viajes del contrato (sin FF ni repetidos) del 1 del mes en curso al último viaje cargado
    const delMes = datos.traslados.clasificados.filter((f) => CUENTAN.has(f.estado) && f.anio === ANIO && f.mes === mesHoy);
    let ritmo = null;
    if (delMes.length) {
      const hasta = delMes.map((f) => f.fecha_viaje).sort().pop(), dias = Number(hasta.slice(8));
      const importe = Math.round(delMes.reduce((s, f) => s + f.valor, 0) * 100) / 100;
      ritmo = { desde: `${hasta.slice(0, 8)}01`, hasta, dias, importe, diario: importe / dias, mensual: Math.round((importe / dias) * 30 * 100) / 100 };
    }
    const ultimo = datos.traslados.clasificados.map((f) => f.fecha_viaje).sort().pop() || null;
    return { lista, ritmo, ultimo };
  }, [datos, trasIds]);

  // ---------- Devengo: captura por contrato y mes ----------
  const guardarDevengo = async (contratoId, mes, valor) => {
    const imp = Number(String(valor).replace(/[^0-9.\-]/g, "")) || 0;
    setGuardando(`${contratoId}|${mes}`);
    const { error: e1 } = await supabase.from("ajustes_devengo").delete().eq("contrato_id", contratoId).eq("anio_presupuestal", ANIO).eq("mes_presupuestal", mes).eq("origen", "captura");
    let e2 = null;
    if (!e1 && imp) ({ error: e2 } = await supabase.from("ajustes_devengo").insert({ contrato_id: contratoId, anio_presupuestal: ANIO, mes_presupuestal: mes, importe: imp, origen: "captura", motivo: "Servicio recibido sin factura" }));
    setGuardando("");
    if (e1 || e2) { setMsg("No se pudo guardar el devengo: " + (e1 || e2).message); return; }
    await cargar();
  };

  // ---------- Exportar como la cédula ----------
  const exportar = () => {
    const enc = ["Concepto", "Dictamen", "Tipo", "Contrato", "Contrato alterno", "Partida", "Proveedor", "Vigencia", "Administrador de contrato", "Importe máximo contrato", "Importe asignado/máx unidad", "Amp o red", "Enlace", "Pagos", "Gasto facturado", "Devengo", "Gasto fac + dev", "Saldo devengo", "% Avance", "Gasto promedio mensual", "Proyección", "Sobrante / Faltante", "Pasivo", ...MESES.slice(1), "TOTAL", "Dictamen: asignado HGZ 2", "Dictamen: pagado FINAT", "Dictamen: saldo del mes HGZ 2", "Pendiente de pago SIGAF", "Faltante dictamen", "Corte FINAT", "Cobertura (meses)", "Meses que faltan", "Amp. disponible (20%)", "Comentario"];
    const aoa = [[`CONTROL DE CONTRATOS · ${capitulo === "*" ? "Todos" : capitulo} · SIGAF ${new Date().toLocaleDateString("es-MX")}`], []];
    for (const b of bloques) {
      aoa.push([`${b.cuenta} · ${b.nombre}`]); aoa.push(enc);
      for (const { c, x, dic } of b.filas) aoa.push([c.concepto, c.dictamen_numero, c.dictamen_tipo, c.numero_interno, c.numero_alterno, b.cuenta, c.proveedores?.razon_social, `${fechaTxt(c.vigencia_inicio)} al ${fechaTxt(c.vigencia_fin)}`, c.administrador_contrato,
        x.maxC, x.baseU, x.amp, x.enlace, x.pagos, x.facturado, x.devengo, x.facDev, x.saldo, x.avance, x.promedio, x.proyeccion, x.sobrante, x.pasivo, ...x.mensual.slice(1).map((v, i) => v + x.devengoMes[i + 1]), x.mensual.reduce((s, v) => s + v, 0) + x.devengo,
        ...(dic ? [dic.asignado, dic.pagado, dic.viejo ? "Falta IMKK036 del mes" : dic.disponible, dic.pendiente, Math.max(0, dic.faltante), fechaTxt(dic.corte)] : ["", "", "", "", "", ""]),
        x.cobertura == null ? "" : Math.round(x.cobertura * 10) / 10, x.mesesRestantes, x.maxU && !x.yaAmpliado ? x.ampDisponible : x.yaAmpliado ? "Ya ampliado" : "", (datos.comentarios[c.id] || [])[0]?.texto || ""]);
      for (const r of b.reservas) aoa.push([r.concepto, r.estatus, "", "", "", b.cuenta, r.estatus.toUpperCase(), "", "", "", r.importe]);
      const t = sumar(b.filas.map((f) => f.x)); const res = b.reservas.reduce((s, r) => s + (Number(r.importe) || 0), 0); const pre = datos.presupuesto[b.cuenta] || 0;
      aoa.push(["", "", "", "", "", "", "", "", "TOTAL", t.maxC, t.baseU + res, t.amp, t.enlace + res, t.pagos, t.facturado, t.devengo, t.facDev, t.saldo, t.avance, t.proyeccion, t.sobrante, t.pasivo]);
      aoa.push(["", "", "", "", "", "", "", "", "PRESUPUESTO", "", pre, "", "", "Pte pago", t.facturado - t.pagos]);
      aoa.push(["", "", "", "", "", "", "", "", "DIFERENCIA", "", pre - (t.enlace + res), "", "", "Pte facturar", t.devengo]);
      aoa.push([]);
    }
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "contratos");
    XLSX.writeFile(wb, `CONTRATOS SIGAF ${capitulo === "*" ? "TODOS" : capitulo.toUpperCase()}.xlsx`);
  };

  // ---------- Captura ejecutiva para el correo de los viernes (devengado de subrogados) ----------
  const captura = async () => {
    const filas = bloques.flatMap((b) => b.filas).filter(({ x }) => x.enlace > 0 || x.facDev > 0);
    if (!filas.length) { setMsg("No hay contratos en la vista para la captura."); return; }
    const titulo = capitulo === "*" ? "Saldos de contratos vigentes" : `Saldos de contratos vigentes · ${capitulo}`;
    try {
      const r = await copiarCaptura(dibujarCaptura(filas, { titulo }), `SALDOS CONTRATOS ${new Date().toLocaleDateString("en-CA")}.png`);
      setMsg(r === "copiada" ? "Captura copiada: pégala en el correo con Ctrl+V." : "Tu navegador no dejó copiarla; se descargó como imagen.");
    } catch (e) { setMsg("No se pudo hacer la captura: " + e.message); }
  };

  // ---------- estilos ----------
  const th = { background: "var(--verde)", color: "#fff", fontSize: 11, fontWeight: 700, textTransform: "uppercase", padding: "6px 8px", textAlign: "center", border: "1px solid rgba(255,255,255,.25)", lineHeight: 1.15, position: "sticky", top: 0, zIndex: 2 };
  const td = { padding: "4px 8px", borderBottom: "1px solid var(--borde)", borderRight: "1px solid var(--borde)", fontSize: 12.5, whiteSpace: "nowrap" };
  const tdN = { ...td, textAlign: "right", fontVariantNumeric: "tabular-nums" };
  const ANCHO = [210, 150], IZQ = [0, 210];
  const fija = (i, bg) => ({ position: "sticky", left: IZQ[i], minWidth: ANCHO[i], maxWidth: ANCHO[i], zIndex: 1, background: bg || "var(--blanco)", overflow: "hidden", textOverflow: "ellipsis", boxShadow: i === 1 ? "2px 0 0 var(--borde)" : undefined });
  const thFija = (i) => ({ ...th, left: IZQ[i], zIndex: 3, minWidth: ANCHO[i], maxWidth: ANCHO[i] });
  const colorAvance = (a) => (a >= 1 ? "#dc2626" : a >= 0.8 ? "#d97706" : "var(--verde)");
  const Semaforo = ({ x }) => x.avisos.length ? <span title={x.avisos.map((a) => a.t).join(" · ")} style={{ display: "inline-block", width: 10, height: 10, borderRadius: 99, marginRight: 6, background: x.avisos.some((a) => a.nivel === "rojo") ? "#dc2626" : "#d97706" }} /> : null;
  const ENC = ["Concepto", "Contrato", "Dictamen", "Tipo", "Alterno", "Proveedor", "Vigencia", "Administrador", "Máx. contrato", "Asignado / máx unidad", "Amp o red", "Enlace", "Pagos", "Gasto facturado", "Devengo", "Fac + dev", "Saldo", "% Avance", "Gasto promedio mensual", "Proyección", "Sobrante / Faltante", "Pasivo", ...MESES.slice(1), "Total", "Disponible acumulado HGZ 2", "¿Hay dinero?", "Cobertura (meses que alcanza de los que faltan)", "Amp. disponible (hasta 20%)", "Comentario"];

  if (msg && !datos) return <p style={{ color: "var(--rojo)" }}>{msg}</p>;
  if (!datos) return <p>Cargando contratos…</p>;

  const filaContrato = ({ c, x, dic, facturas, ampliaciones }) => {
    const k = c.id; const sel = abierto === k; const bg = sel ? "#fff7d6" : null;
    return (
      <Fragment key={k}>
        <tr onClick={() => setAbierto(sel ? null : k)} style={{ cursor: "pointer", background: bg || undefined }} title="Clic para ver facturas, ampliaciones y avisos">
          <td style={{ ...td, ...fija(0, bg) }} title={c.concepto}><Semaforo x={x} />{c.concepto || "—"}</td>
          <td style={{ ...td, ...fija(1, bg), fontWeight: 600 }} title={c.numero_interno}>{c.numero_interno}</td>
          <td style={td}>{c.dictamen_numero || ""}</td><td style={td}>{c.dictamen_tipo || ""}</td><td style={td}>{c.numero_alterno || ""}</td>
          <td style={{ ...td, maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis" }} title={c.proveedores?.razon_social}>{c.proveedores?.razon_social}</td>
          <td style={td}>{fechaTxt(c.vigencia_inicio)} al {fechaTxt(c.vigencia_fin)}</td>
          <td style={{ ...td, maxWidth: 170, overflow: "hidden", textOverflow: "ellipsis" }} title={c.administrador_contrato}>{c.administrador_contrato || ""}</td>
          <td style={tdN}>{x.maxC ? money(x.maxC) : ""}</td><td style={tdN} title={x.usaAsignado ? "Importe asignado a la unidad (captado en el catálogo)" : "Monto máximo del contrato (no hay asignado capturado)"}>{money(x.baseU)}{x.usaAsignado ? " *" : ""}</td><td style={tdN}>{x.amp ? money(x.amp) : ""}</td>
          <td style={{ ...tdN, fontWeight: 700 }}>{money(x.enlace)}</td><td style={tdN}>{money(x.pagos)}</td><td style={tdN}>{money(x.facturado)}</td>
          <td style={{ ...tdN, color: x.devengo ? "#7c3aed" : undefined }}>{x.devengo ? money(x.devengo) : ""}</td>
          <td style={tdN}>{money(x.facDev)}</td>
          <td style={{ ...tdN, color: x.saldo < -0.5 ? "var(--rojo)" : undefined }}>{money(x.saldo)}</td>
          <td style={{ ...tdN, color: colorAvance(x.avance), fontWeight: 700 }}>{x.enlace ? pctTxt(x.avance) : ""}</td>
          <td style={tdN} title={x.masAlto ? `Promedio entre los meses con gasto. Para lo que falta se estima con el mes más alto: ${money(x.ritmo)}` : "Gasto ÷ solo los meses donde hubo gasto"}>{x.promedio ? money(x.promedio) : ""}</td>
          <td style={tdN}>{money(x.proyeccion)}</td>
          <td style={{ ...tdN, color: x.sobrante < -0.5 ? "var(--rojo)" : undefined, fontWeight: 600 }}>{money(x.sobrante)}</td>
          <td style={tdN}>{x.pasivo ? money(x.pasivo) : ""}</td>
          {x.mensual.slice(1).map((v, i) => <td key={i} style={tdN}>{v + x.devengoMes[i + 1] ? money0(v + x.devengoMes[i + 1]) : ""}</td>)}
          <td style={{ ...tdN, fontWeight: 700 }}>{money(x.mensual.reduce((s, v) => s + v, 0) + x.devengo)}</td>
          <td style={tdN} title={dic ? `Dictamen ${dic.numero} · FINAT al ${fechaTxt(dic.corte)}` : "Sin saldo de dictamen cargado"}>{!dic ? "" : dic.viejo ? "—" : money(dic.disponible)}</td>
          <td style={{ ...td, fontWeight: 600, color: !dic ? undefined : dic.viejo ? "#b7791f" : dic.faltante > 0.5 ? "var(--rojo)" : "var(--verde)" }}>
            {!dic ? "" : dic.viejo ? `Falta IMKK036 de ${dic.mesNombre}` : dic.faltante > 0.5 ? `No · faltan ${money(dic.faltante)}` : "Sí"}
          </td>
          <td style={{ ...tdN, color: x.cobertura != null && x.cobertura < x.mesesRestantes ? "var(--rojo)" : undefined }}
            title={x.cobertura == null ? "Sin gasto mensual para calcular" : `El saldo alcanza ${x.cobertura.toFixed(1)} meses al ritmo de ${money(x.ritmo)} al mes; faltan ${x.mesesRestantes} meses de vigencia`}>
            {x.cobertura == null ? "" : `${x.cobertura.toFixed(1)} de ${x.mesesRestantes}`}
          </td>
          <td style={tdN} title={`Tope ${c.tope_ampliacion_pct ?? 20}%: ${money(x.tope)} · ampliado por convenio: ${money(x.ampConvenio)}`}>{x.maxU && !x.yaAmpliado ? money(x.ampDisponible) : x.yaAmpliado ? "Ya ampliado" : ""}</td>
          <td style={{ ...td, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", fontSize: 12 }} title={(datos.comentarios[c.id] || [])[0]?.texto || ""}>{(datos.comentarios[c.id] || [])[0]?.texto || ""}</td>
        </tr>
        {sel && (
          <tr><td colSpan={ENC.length} style={{ padding: "10px 14px", background: "#f7f8f7", borderBottom: "2px solid var(--verde)" }}>
            <div style={{ position: "sticky", left: 14, maxWidth: "calc(100vw - 80px)" }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
                <strong>{c.numero_interno}</strong><span>{c.proveedores?.razon_social}</span>
                {x.avisos.map((a, i) => <span key={i} style={{ fontSize: 12, padding: "2px 8px", borderRadius: 99, background: a.nivel === "rojo" ? "#fee2e2" : "#fef3c7", color: a.nivel === "rojo" ? "#b91c1c" : "#92400e" }}>{a.t}</span>)}
                {x.yaAmpliado
                  ? <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>Ya ampliado: {money(x.ampConvenio)}</span>
                  : <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>Tope de ampliación ({c.tope_ampliacion_pct ?? 20}%): {money(x.tope)}</span>}
              </div>
              {dic && (
                <div style={{ fontSize: 12.5, margin: "0 0 8px", padding: "8px 10px", background: "#fff", border: "1px solid var(--borde)", borderRadius: 8, maxWidth: 900 }}>
                  <div style={{ marginBottom: 4 }}><strong>{dic.esPasivo ? "Dictamen de pasivo" : "Dictamen"} {dic.numero}</strong>{dic.origen ? ` (${dic.origen})` : ""} · FINAT IMKK036 al {fechaTxt(dic.corte)}</div>
                  <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
                    <span>Asignado HGZ 2: <strong>{money(dic.asignado)}</strong></span>
                    <span title={dic.gastoPosterior > 0.005 ? `IMKK036 + CR validados después del corte (${dic.aplicados.map((l) => l.cbte).join(", ")})` : "Según el IMKK036"}>Pagado (FINAT, al día): <strong>{money(dic.pagado)}</strong></span>
                    <span>Saldo al día HGZ 2: <strong>{dic.viejo ? "falta IMKK036 del mes" : money(dic.disponible)}</strong>{[dic.gastoPosterior > 0.005 ? `ya descuenta ${money(dic.gastoPosterior)} glosado después del corte` : "", dic.apoyosDesc > 0 ? `${money(dic.apoyosDesc)} de apoyos dados` : ""].filter(Boolean).length ? ` (${[dic.gastoPosterior > 0.005 ? `ya descuenta ${money(dic.gastoPosterior)} glosado después del corte` : "", dic.apoyosDesc > 0 ? `${money(dic.apoyosDesc)} de apoyos dados` : ""].filter(Boolean).join(" y ")})` : ""}</span>
                    <span title={`Sin pagar en SIGAF ${money(dic.sinPagarSigaf)} − ya pagado en FINAT y no marcado en SIGAF ${money(dic.adelantoFinat)}${dic.pendiente > dic.pendFact + 0.5 ? " + devengo" : ""}`}>Pendiente por pagar{dic.pendiente > dic.pendFact + 0.5 ? " + devengo" : ""}: <strong>{money(dic.pendiente)}</strong>{dic.adelantoFinat > 0.5 ? ` (FINAT ya pagó ${money(dic.adelantoFinat)} que SIGAF no marca)` : ""}</span>
                    <span style={{ color: dic.viejo ? "#b7791f" : dic.faltante > 0.5 ? "var(--rojo)" : "var(--verde)", fontWeight: 700 }}>{dic.viejo ? "Sin dato actual" : dic.faltante > 0.5 ? `Faltan ${money(dic.faltante)}` : `Alcanza · sobran ${money(-dic.faltante)}`}</span>
                  </div>
                  {dic.sinContrato > 0.5 && (
                    <div style={{ marginTop: 6, padding: "6px 10px", background: "#f1ebfd", borderRadius: 6, color: "#5b21b6" }}>
                      <strong>En espera de convenio modificatorio.</strong> El dictamen tiene saldo, pero en FINAT el contrato solo tiene <strong>{money(dic.saldoContratoFinat)}</strong> (máximo de los contratos asociados − gastos) y <strong>{money(dic.sinContrato)}</strong> del dictamen están "sin contrato" (IMKK036, página 3).
                      FINAT valida contra el contrato: estas facturas no pasan, aunque se revaliden, hasta que se formalice y se registre el convenio. El saldo del contrato lo comparten las tres unidades.
                    </div>
                  )}
                  {(dic.validadas.length > 0 || dic.enError.length > 0) && <div style={{ marginTop: 4 }}>
                    {dic.validadas.length > 0 && <span style={{ color: "var(--verde)", marginRight: 14 }}>Ya validadas en FINAT (pasaron): {dic.validadas.length} · {money(dic.impValidadas)}</span>}
                    {dic.enError.length > 0 && <span style={{ color: "var(--rojo)", fontWeight: 600 }}>Con error de presupuesto: {dic.enError.map((f) => `CR ${formatCR(f.cr_contrarecibo)} (${money(f.importe_factura)})`).join(" · ")}</span>}
                  </div>}
                  <div style={{ marginTop: 4, color: "var(--texto-suave)" }}>Disponible de cada mes del HGZ 2 (informativo): {Object.entries(dic.porMes).sort(([a], [b]) => a - b).map(([k, v]) => `${MESES[Number(k) % 100].slice(0, 3)} ${money0(v)}`).join(" · ")}</div>
                  {!dic.viejo && dic.otras.length > 0 && <div style={{ marginTop: 4, color: "var(--texto-suave)" }}>Saldo al día en otras unidades del mismo dictamen (para oficio de apoyo): {dic.otras.map((o) => `UI ${o.ui} ${money(o.disponible)}`).join(" · ")}</div>}
                </div>
              )}
              <div style={{ fontSize: 12.5, margin: "0 0 8px", padding: "8px 10px", background: "#fff", border: "1px solid var(--borde)", borderRadius: 8, maxWidth: 900 }}>
                <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 6 }}>
                  <span>Gasto promedio mensual: <strong>{money(x.promedio)}</strong></span>
                  {trasIds.has(c.id) && trasMeses && <button className="boton" style={{ fontSize: 12, padding: "3px 10px" }} onClick={(e) => { e.stopPropagation(); setAvanceDe({ c, x }); }} title="Tabla del avance semanal del contrato de traslados (vigencia, devengo, saldo, promedio, proyección y economía) para pegar en el correo"><Icon name="correo" size={14} /> Avance para correo</button>}
                  <span>El saldo alcanza: <strong>{x.cobertura == null ? "—" : `${x.cobertura.toFixed(1)} meses`}</strong> · faltan {x.mesesRestantes} meses de vigencia</span>
                  {x.maxU > 0 && !x.yaAmpliado && <span>Ampliación todavía posible (hasta {c.tope_ampliacion_pct ?? 20}%): <strong>{money(x.ampDisponible)}</strong></span>}
                </div>
                <strong>Comentarios</strong>
                {(datos.comentarios[c.id] || []).map((k) => (
                  <div key={k.id} style={{ marginTop: 3 }}>
                    <span style={{ color: "var(--texto-suave)" }}>{fechaTxt(String(k.created_at).slice(0, 10))}{k.origen === "avance_sms" ? " · del Avance SMS" : ""}:</span> {k.texto}
                  </div>
                ))}
                <div style={{ display: "flex", gap: 6, marginTop: 6 }} onClick={(e) => e.stopPropagation()}>
                  <input value={nuevoCom} onChange={(e) => setNuevoCom(e.target.value)} placeholder="Agregar comentario o acción (p. ej. pedir oficio de apoyo a H3)…"
                    style={{ flex: 1, padding: "5px 8px", border: "1px solid var(--borde)", borderRadius: 6, fontSize: 12.5 }} />
                  <button className="boton" style={{ fontSize: 12.5, padding: "5px 12px" }} disabled={!nuevoCom.trim() || guardando === `com|${c.id}`} onClick={() => guardarComentario(c.id)}>
                    {guardando === `com|${c.id}` ? "Guardando…" : "Agregar"}
                  </button>
                </div>
              </div>
              {datos.hayApoyos && (() => {
                const propios = datos.apoyos.filter((a) => a.contrato_id === c.id);
                const dics = [...new Set([dic?.numero, c.dictamen_numero, ...(datos.links[c.id] || []).map((l) => l.dictamen)].filter(Boolean))];
                const campo = { padding: "5px 8px", border: "1px solid var(--borde)", borderRadius: 6, fontSize: 12.5 };
                return (
                  <div style={{ fontSize: 12.5, margin: "0 0 8px", padding: "8px 10px", background: "#fff", border: "1px solid var(--borde)", borderRadius: 8, maxWidth: 900 }}>
                    <strong>Apoyos que damos a otras unidades</strong>
                    <span style={{ color: "var(--texto-suave)" }}> · primero en devengo, después el gasto; se descuentan del saldo del dictamen. Los recibidos (otra unidad pagó parte de una factura nuestra) se restan del gasto del HGZ 2</span>
                    {propios.map((a) => (
                      <div key={a.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginTop: 5 }}>
                        <span style={{ fontWeight: 700, color: a.tipo === "recibido" ? "#2b6cb0" : a.estado === "gasto" ? "var(--verde)" : "#7c3aed" }}>{a.tipo === "recibido" ? "Recibido" : a.estado === "gasto" ? "Gasto" : "Devengo"}</span>
                        <span>{a.tipo === "recibido" ? "de la " : ""}UI {a.ui_destino} ·{money(a.importe)}{a.factura_txt ? ` · factura ${a.factura_txt}` : ""} · dictamen {a.dictamen} · {fechaTxt(a.estado === "gasto" ? a.fecha_gasto : a.fecha)}{a.nota ? ` · ${a.nota}` : ""}</span>
                        {a.estado === "devengo" && <button className="boton secundario" style={{ fontSize: 12, padding: "3px 9px" }} disabled={guardando === `apoyo|${a.id}`} onClick={() => apoyoAGasto(a)}>Registrar gasto</button>}
                        <button className="boton secundario" style={{ fontSize: 12, padding: "3px 9px" }} disabled={guardando === `apoyo|${a.id}`} onClick={() => borrarApoyo(a)}>Borrar</button>
                      </div>
                    ))}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 7 }} onClick={(e) => e.stopPropagation()}>
                      {dics.length > 1 && <select aria-label="Dictamen del apoyo" value={nuevoApoyo.dictamen || dics[0]} onChange={(e) => setNuevoApoyo({ ...nuevoApoyo, dictamen: e.target.value })} style={campo}>{dics.map((n) => <option key={n} value={n}>{n}</option>)}</select>}
                      <input aria-label="Unidad que recibe" value={nuevoApoyo.ui} onChange={(e) => setNuevoApoyo({ ...nuevoApoyo, ui: e.target.value })} placeholder="Unidad (010103)" style={{ ...campo, width: 120 }} />
                      <input aria-label="Factura" value={nuevoApoyo.factura} onChange={(e) => setNuevoApoyo({ ...nuevoApoyo, factura: e.target.value })} placeholder="Factura" style={{ ...campo, width: 120 }} />
                      <input aria-label="Importe" type="number" step="0.01" min="0" value={nuevoApoyo.importe} onChange={(e) => setNuevoApoyo({ ...nuevoApoyo, importe: e.target.value })} placeholder="Importe" style={{ ...campo, width: 110 }} />
                      <input aria-label="Nota" value={nuevoApoyo.nota} onChange={(e) => setNuevoApoyo({ ...nuevoApoyo, nota: e.target.value })} placeholder="Oficio o nota" style={{ ...campo, flex: "1 1 150px" }} />
                      <button className="boton" style={{ fontSize: 12.5, padding: "5px 12px" }} disabled={guardando === `apoyo|${c.id}`} onClick={() => guardarApoyo(c, dics[0], dic && !dic.viejo ? dic.disponible : null)}>Capturar en devengo</button>
                    </div>
                  </div>
                );
              })()}
              {ampliaciones.length > 0 && <div style={{ fontSize: 12, marginBottom: 6 }}><strong>Ampliaciones / reducciones:</strong> {ampliaciones.map((a) => `${money(a.importe)}${a.fecha ? " el " + fechaTxt(a.fecha) : ""}${a.convenio ? " (" + a.convenio + ")" : ""}`).join(" · ")}</div>}
              <div style={{ maxHeight: 260, overflow: "auto" }}>
                <table style={{ borderCollapse: "collapse" }}>
                  <thead><tr>{["Folio ingreso", "Factura", "Mes", "Importe", "Pasivo", "Estatus", "CR", "Fecha de pago"].map((h) => <th key={h} style={{ ...th, position: "static", background: "#4b5563" }}>{h}</th>)}</tr></thead>
                  <tbody>{facturas.slice().sort((a, b) => (a.periodo_inicio || "").localeCompare(b.periodo_inicio || "")).map((f) => (
                    <tr key={f.id}><td style={td}><Link href={`/facturas/${f.id}`} style={{ color: "var(--verde)" }}>{f.folio_ingreso}</Link></td><td style={td}>{f.folio_proveedor}</td>
                      <td style={td}>{f.mes_presupuestal ? `${MESES[f.mes_presupuestal]} ${f.anio_presupuestal}` : ""}</td><td style={tdN}>{money(f.importe_factura)}</td><td style={td}>{f.es_pasivo ? "Sí" : ""}</td>
                      <td style={td}>{f.estatus_general === "gasto_reflejado" ? "Pagada" : f.estatus_general}</td><td style={td}>{formatCR(f.cr_contrarecibo)}</td><td style={td}>{f.fecha_pago ? fechaTxt(f.fecha_pago) : ""}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            </div>
          </td></tr>
        )}
      </Fragment>
    );
  };

  const filtros = (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      <select value={capitulo} onChange={(e) => { setCapitulo(e.target.value); setAbierto(null); }} style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 13 }}>
        {capitulos.map((c) => <option key={c} value={c}>{c}</option>)}<option value="*">Todos los capítulos</option>
      </select>
      <button className={vista === "control" ? "boton" : "boton secundario"} onClick={() => setVista("control")} style={{ fontSize: 13, padding: "6px 14px" }}>Control</button>
      <button className={vista === "linea" ? "boton" : "boton secundario"} onClick={() => setVista("linea")} style={{ fontSize: 13, padding: "6px 14px" }}>Línea mensual</button>
      <select value={ejercicioC} onChange={(e) => { setEjercicioC(e.target.value === "todos" ? "todos" : Number(e.target.value)); setAbierto(null); }}
        title="Ejercicio a ver (contratos vigentes en ese año; en el actual también el pasivo)"
        style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--verde)", fontSize: 13, fontWeight: 700, color: "var(--verde)", background: "var(--blanco)" }}>
        {EJERCICIOS.map((a) => <option key={a} value={a}>Ejercicio {a}</option>)}
        <option value="todos">Todos los años</option>
      </select>
      <input placeholder="Buscar contrato, proveedor, dictamen…" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--borde)", minWidth: 220 }} />
      <button className="boton secundario" onClick={exportar} style={{ fontSize: 13 }}><Icon name="exportar" size={14} /> Descargar como cédula</button>
      <button className="boton" onClick={captura} title="Imagen ejecutiva de los contratos que estás viendo (filtro y búsqueda), lista para pegar en el correo de los viernes" style={{ fontSize: 13 }}><Icon name="camara" size={14} /> Captura para correo</button>
    </div>
  );

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
        <div>
          <h1 style={{ fontSize: 22, margin: 0 }}>Contratos {ejercicioC === "todos" ? "(todos los años)" : ejercicioC}</h1>
          <div style={{ fontSize: 13, color: "var(--texto-suave)" }}>Control por contrato como en la cédula · gasto, pagos y pasivo desde las facturas de SIGAF · presupuesto de la dispo del {fechaTxt(datos.fechaDispo)}</div>
        </div>
        {filtros}
      </div>
      {msg && <p style={{ color: msg.startsWith("Captura copiada") ? "var(--verde)" : "var(--rojo)", fontSize: 13 }}>{msg}</p>}

      {vista === "control" && (
        <div style={{ overflow: "auto", maxHeight: "calc(100vh - 170px)", border: "1px solid var(--borde)", borderRadius: 8, background: "var(--blanco)" }}>
          <table style={{ borderCollapse: "separate", borderSpacing: 0 }}>
            <thead><tr>{ENC.map((h, i) => <th key={h} style={i < 2 ? thFija(i) : th}>{h}</th>)}</tr></thead>
            <tbody>
              {bloques.map((b) => {
                const t = sumar(b.filas.map((f) => f.x)); const res = b.reservas.reduce((s, r) => s + (Number(r.importe) || 0), 0);
                const pre = datos.presupuesto[b.cuenta] || 0; const dif = pre - (t.enlace + res);
                const tot = { background: "var(--verde-claro)", fontWeight: 700 };
                return (
                  <Fragment key={b.cuenta}>
                    <tr><td style={{ ...td, ...fija(0, "#e5efe9"), fontWeight: 800 }}>{b.cuenta}</td><td style={{ ...td, ...fija(1, "#e5efe9"), fontWeight: 800 }} title={b.nombre}>{b.nombre}</td><td colSpan={ENC.length - 2} style={{ ...td, background: "#e5efe9" }} /></tr>
                    {b.filas.map(filaContrato)}
                    {/* Las reservas ("aparta presupuesto") ya no se listan por fila (ruido visual);
                        siguen contando en el enlace/diferencia del TOTAL (presupuesto apartado). */}
                    <tr style={tot}><td style={{ ...td, ...fija(0, "var(--verde-claro)") }} /><td style={{ ...td, ...fija(1, "var(--verde-claro)") }}>TOTAL</td><td colSpan={6} style={td} />
                      <td style={tdN}>{money(t.maxC)}</td><td style={tdN}>{money(t.baseU + res)}</td><td style={tdN}>{money(t.amp)}</td><td style={tdN}>{money(t.enlace + res)}</td><td style={tdN}>{money(t.pagos)}</td><td style={tdN}>{money(t.facturado)}</td>
                      <td style={tdN}>{money(t.devengo)}</td><td style={tdN}>{money(t.facDev)}</td><td style={tdN}>{money(t.saldo)}</td><td style={{ ...tdN, color: colorAvance(t.avance) }}>{pctTxt(t.avance)}</td>
                      <td style={tdN}>{money(t.proyeccion)}</td><td style={{ ...tdN, color: t.sobrante < -0.5 ? "var(--rojo)" : undefined }}>{money(t.sobrante)}</td><td style={tdN}>{money(t.pasivo)}</td>
                      {t.mensual.slice(1).map((v, i) => <td key={i} style={tdN}>{money0(v + t.devengoMes[i + 1])}</td>)}<td style={tdN}>{money(t.mensual.reduce((s, v) => s + v, 0) + t.devengo)}</td><td colSpan={5} style={td} /></tr>
                    <tr style={{ fontWeight: 600 }}><td style={{ ...td, ...fija(0) }} /><td style={{ ...td, ...fija(1) }}>PRESUPUESTO</td><td colSpan={7} style={td} /><td style={tdN}>{money(pre)}</td><td colSpan={2} style={td} />
                      <td style={{ ...td, fontSize: 11 }}>Pte pago</td><td style={tdN}>{money(t.facturado - t.pagos)}</td><td colSpan={ENC.length - 14} style={td} /></tr>
                    <tr style={{ fontWeight: 600 }}><td style={{ ...td, ...fija(0) }} /><td style={{ ...td, ...fija(1) }}>DIFERENCIA</td><td colSpan={7} style={td} /><td style={{ ...tdN, color: dif < -0.5 ? "var(--rojo)" : undefined }}>{money(dif)}</td><td colSpan={2} style={td} />
                      <td style={{ ...td, fontSize: 11 }}>Pte facturar</td><td style={tdN}>{money(t.devengo)}</td><td colSpan={ENC.length - 14} style={td} /></tr>
                  </Fragment>
                );
              })}
              {!bloques.length && <tr><td colSpan={ENC.length} style={td}>Sin contratos con ese filtro.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {vista === "linea" && (
        <div style={{ overflow: "auto", maxHeight: "calc(100vh - 170px)", border: "1px solid var(--borde)", borderRadius: 8, background: "var(--blanco)" }}>
          <p style={{ fontSize: 12, color: "var(--texto-suave)", margin: "8px 10px" }}>
            <strong>Devengo</strong> = servicio que ya se recibió y todavía no se factura. Solo se captura en meses que ya pasaron, dentro de la vigencia
            y que aún no tienen factura (renglón morado; Enter o clic fuera para guardar). En gris va la sugerencia: el promedio de los meses facturados (en S6M0048, el mes más alto).
            Cuando llegue la factura de ese mes, el devengo se descuenta solo.
          </p>
          <table style={{ borderCollapse: "separate", borderSpacing: 0 }}>
            <thead><tr><th style={thFija(0)}>Contrato</th><th style={thFija(1)}>Renglón</th>{MESES.slice(1).map((m) => <th key={m} style={th}>{m}</th>)}<th style={th}>TOTAL</th></tr></thead>
            <tbody>
              {bloques.flatMap((b) => b.filas).filter(({ x }) => x.vig.n > 0).map(({ c, x }) => {
                const esc = x.prog["ESC 1"], amp = x.prog.AMP, hayAmp = amp.some((v) => v);
                const gasto = x.mensual;
                let acum = 0; const saldo = [0]; for (let m = 1; m <= 12; m++) { acum += esc[m] + amp[m] - gasto[m] - x.devengoMes[m]; saldo.push(acum); }
                const filaN = (t, arr, estilo = {}) => (
                  <tr style={estilo}><td style={{ ...td, ...fija(0, estilo.background) }} /><td style={{ ...td, ...fija(1, estilo.background) }}>{t}</td>
                    {arr.slice(1).map((v, i) => <td key={i} style={{ ...tdN, color: v < -0.5 ? "var(--rojo)" : undefined }}>{v ? money0(v) : ""}</td>)}
                    <td style={{ ...tdN, fontWeight: 700 }}>{t.startsWith("Saldo") ? money0(arr[12]) : money0(arr.slice(1).reduce((s, v) => s + v, 0))}</td></tr>
                );
                return (
                  <Fragment key={c.id}>
                    <tr><td style={{ ...td, ...fija(0, "#e5efe9"), fontWeight: 800 }} title={c.concepto}>{c.numero_interno}</td><td style={{ ...td, ...fija(1, "#e5efe9"), fontWeight: 700 }} title={c.proveedores?.razon_social}>{c.proveedores?.razon_social}</td>
                      <td colSpan={13} style={{ ...td, background: "#e5efe9", fontSize: 12 }}>{x.usaAsignado ? "Asignado a la unidad" : "Máx. unidad"} {money(x.baseU)}{x.amp ? ` + amp ${money(x.amp)}` : ""} = enlace {money(x.enlace)} · tope ampliación {money(x.tope)} (sobre máx contrato {money(x.maxU)}) · vigencia {fechaTxt(c.vigencia_inicio)} al {fechaTxt(c.vigencia_fin)}</td></tr>
                    {filaN("Programado (ESC 1)", esc)}
                    {hayAmp && filaN("Ampliación (AMP)", amp)}
                    {filaN("Gasto facturado", gasto)}
                    <tr style={{ background: "#f5f3ff" }}><td style={{ ...td, ...fija(0, "#f5f3ff") }} /><td style={{ ...td, ...fija(1, "#f5f3ff"), color: "#7c3aed", fontWeight: 600 }}>{x.conFolios ? "Devengo (folios)" : "Devengo (captura)"}</td>
                      {MESES.slice(1).map((_, i) => {
                        // Devengo solo donde tiene sentido: mes ya transcurrido, dentro de la vigencia y SIN factura todavía
                        // (si ya se había capturado algo, se deja ver para poder corregirlo o borrarlo).
                        const m = i + 1; const cap = x.devCapt[m];
                        // Con folios de subrogados el devengo ya no se captura: sale de los folios sin factura
                        if (x.conFolios) return <td key={m} style={{ ...tdN, color: "#7c3aed" }} title="Folios de subrogados sin factura (sale solo de la carga de CD_SMS)">{x.devengoMes[m] ? money0(x.devengoMes[m]) : ""}</td>;
                        const editable = (m >= x.vig.desde && m <= x.vig.hasta && m <= x.mesHoy && !gasto[m]) || cap;
                        return (
                          <td key={m} style={{ ...td, padding: 2 }}>
                            {editable ? (
                              <input type="number" step="0.01" min="0" defaultValue={cap ? cap.toFixed(2) : ""} placeholder={!gasto[m] && x.sugerido ? Math.round(x.sugerido).toString() : ""}
                                disabled={guardando === `${c.id}|${m}`}
                                onBlur={(e) => { if (Number(e.target.value || 0) !== Number(cap || 0)) guardarDevengo(c.id, m, e.target.value); }}
                                onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                                title={x.devengoMes[m] !== cap && cap ? `Capturado ${money(cap)}; ya facturado ${money(gasto[m])}; queda ${money(x.devengoMes[m])}` : "Servicio recibido sin factura en este mes"}
                                style={{ width: 92, textAlign: "right", fontSize: 12, border: "1px solid #ddd6fe", borderRadius: 4, padding: "2px 4px", background: "#fff" }} />
                            ) : null}
                          </td>
                        );
                      })}
                      <td style={{ ...tdN, color: "#7c3aed", fontWeight: 700 }}>{x.devengo ? money0(x.devengo) : ""}</td></tr>
                    {filaN("Saldo acumulado", saldo, { background: "#f8fafc", fontWeight: 600 })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 8 }}>
        Enlace = importe asignado a la unidad (o máximo del contrato si no se capturó) + ampliaciones. Saldo = enlace − (facturado + devengo). El <strong>*</strong> marca los contratos donde ya se usa el importe asignado a la unidad. Gasto promedio mensual = gasto ÷ solo los meses donde hubo gasto. Proyección = gasto transcurrido + promedio × meses de vigencia que faltan (+ pasivo).
        Semáforo: amarillo al 80% del contrato o a 30 días de vencer; rojo si se rebasa o si la proyección no alcanza.
      </p>
      {avanceDe && trasMeses && (
        <AvanceTraslados c={avanceDe.c} x={avanceDe.x} meses={trasMeses.lista} ritmo={trasMeses.ritmo} ultimoViaje={trasMeses.ultimo} folios={datos.traslados.clasificados.filter((f) => f.contrato_id === avanceDe.c.id)} onCerrar={() => setAvanceDe(null)} />
      )}
    </div>
  );
}
