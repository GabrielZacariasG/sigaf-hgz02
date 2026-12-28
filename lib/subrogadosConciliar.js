// Conciliar lo que trae el archivo (Avance SMS o CD_SMS) con los folios que SIGAF ya tiene (28/12/2026).
// Sin conexión a la base: recibe datos y dice qué se guarda, qué se retira y qué hay que revisar. No borra nada.
// Reglas:
//   1. El Excel manda sobre CD_SMS: CD_SMS no cambia origen, importe ni cancelación de un folio que viene del Excel.
//   2. Un folio cancelado en SIGAF no revive al subir otra vez el archivo (solo si el Excel ya trae su factura).
//   3. Si el Excel trae el mismo folio con otro texto ("HOLTER + 2262" → "HOLTER + 0"), el renglón viejo se retira.
//   4. Un folio facturado en SIGAF nunca se retira ni cambia de contrato solo: si no cuadra, se avisa.
//   5. Lo que ya no viene en el archivo solo se avisa; no se cancela sin que el usuario lo marque.
import { folioNum, sinDuplicadosCDSMS } from "./subrogadosComun";

const N = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/\s+/g, " ").trim();
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const conFactura = (f) => !!(f.factura_id || f.factura_txt);
const vivo = (f) => conFactura(f) || !f.cancelado;
const enDevengo = (f) => !conFactura(f) && !f.cancelado;
const esSinFolio = (f) => String(f.folio).startsWith("SIN FOLIO");
const delExcel = (f) => f.origen === "avance_sms" || !!f.hoja;
const lleno = (v) => v !== null && v !== undefined && v !== "";
// "HOLTER + 2262 (2262)" y "HOLTER" son el mismo estudio
const estudioBase = (s) => N(s).replace(/\s*\+\s*[\d.,]+(?=\s|$)/g, "").replace(/\s*\([\d.,]+\)/g, "").trim();
const sinRepeticion = (clave) => String(clave).replace(/\|\d+$/, "");

export function conciliarFolios(filas, existentes, nombreContrato = (id) => id) {
  const cf = (f) => `${f.contrato_id ?? f.contrato_txt ?? ""}|${folioNum(f.folio)}`;
  const claveAlterna = (f) => `${sinRepeticion(f.clave)}|${nombreContrato(f.contrato_id)}|${f.clave.split("|").pop()}`;
  const excel = filas.filter(delExcel), cdsms = filas.filter((f) => !delExcel(f));

  // ---------- Juntar los archivos de esta carga: primero el Excel, CD_SMS solo completa ----------
  const carga = new Map();
  for (const f of excel) {
    const otro = carga.get(f.clave);
    // La clave no lleva contrato: el mismo folio puede venir cancelado en el contrato viejo y vivo en el nuevo
    const clave = otro && otro.contrato_id !== f.contrato_id ? claveAlterna(f) : f.clave;
    carga.set(clave, { ...f, clave });
  }
  const foliosExcel = new Set([...carga.values()].map(cf));
  // El Excel ya decidió este folio en este contrato, en esta carga o en una anterior
  const decididos = new Set([...foliosExcel, ...[...existentes.values()].filter(delExcel).map(cf)]);
  let tapados = 0;
  for (const f of cdsms) {
    const otro = carga.get(f.clave);
    if (otro && !delExcel(otro)) { carga.set(f.clave, f); continue; } // dos CD_SMS: vale el último
    if (otro) {
      const extra = Object.fromEntries(Object.entries(f).filter(([k, v]) => !lleno(otro[k]) && lleno(v) && k !== "hoja"));
      if (otro.contrato_id === f.contrato_id || decididos.has(cf(f))) { carga.set(f.clave, { ...otro, ...extra }); continue; }
      const clave = claveAlterna(f); carga.set(clave, { ...f, clave }); continue;
    }
    if (decididos.has(cf(f)) && !existentes.has(f.clave)) { tapados++; continue; }
    carga.set(f.clave, f);
  }

  // ---------- Renglones "SIN FOLIO" del Excel que CD_SMS ya trae con folio ----------
  const llaveSF = (f) => `${f.contrato_id}|${r2(f.importe)}`;
  const yaCancelado = (f) => { const e = existentes.get(f.clave); return !!e && !vivo(e); }; // se va a quedar cancelado (regla 2)
  const candidatos = {};
  const candidato = (f) => { if (f.origen === "cd_sms" && !f.hoja && !esSinFolio(f) && enDevengo(f) && !foliosExcel.has(cf(f)) && !yaCancelado(f)) (candidatos[llaveSF(f)] ||= []).push(f); };
  for (const f of carga.values()) candidato(f);
  for (const [k, f] of existentes) if (!carga.has(k)) candidato(f);
  let sinFolioDuplicados = 0;
  for (const [k, f] of carga) {
    if (!esSinFolio(f) || conFactura(f)) continue;
    const lista = candidatos[llaveSF(f)] || [];
    const i = lista.findIndex((c) => !lleno(f.paciente) || N(c.paciente) === N(f.paciente));
    if (i >= 0) { lista.splice(i, 1); carga.delete(k); sinFolioDuplicados++; }
  }

  // ---------- Comparar contra lo que ya está en SIGAF ----------
  const items = [], presentes = new Set(), respetados = [], revisar = [];
  let nuevos = 0, actualizados = 0;
  const avisar = (f, motivo) => revisar.push({ folio: f.folio, contrato: f.contrato_id ? nombreContrato(f.contrato_id) : f.contrato_txt, estudio: f.estudio, importe: r2(f.importe), motivo });
  for (const f0 of carga.values()) {
    let f = f0, prev = existentes.get(f.clave);
    if (prev && prev.contrato_id && f.contrato_id && prev.contrato_id !== f.contrato_id) {
      const alt = claveAlterna(f), deExcel = delExcel(f);
      if (!deExcel && (prev.factura_id || prev.hoja || decididos.has(cf(f)))) f = { ...f, contrato_id: prev.contrato_id, contrato_txt: prev.contrato_txt };
      else if (existentes.has(alt) || vivo(prev) !== vivo(f) || (prev.factura_id && !conFactura(f))) { f = { ...f, clave: alt }; prev = existentes.get(alt); }
      else if (prev.factura_id) { presentes.add(f.clave); avisar(prev, `facturado en SIGAF, pero el archivo lo trae en ${nombreContrato(f.contrato_id)}: no se movió`); continue; }
    }
    presentes.add(f.clave);
    if (!prev) { nuevos++; items.push(f); continue; }
    // Regla 2: lo cancelado se queda cancelado
    if (!conFactura(prev) && prev.cancelado && vivo(f) && (!f.factura_txt || /^DUPLICADO/.test(N(prev.motivo)))) { respetados.push(prev); continue; }
    // Regla 4: facturado en SIGAF y cancelado en el archivo
    if (prev.factura_id && !vivo(f)) { avisar(prev, "facturado en SIGAF, pero cancelado en el archivo: no se cambió"); continue; }
    actualizados++;
    // Regla 1: CD_SMS solo completa datos de un renglón del Excel
    if (!delExcel(f) && delExcel(prev)) {
      const it = { clave: f.clave, folio: prev.folio, importe: prev.importe };
      for (const k of ["diagnostico", "estatus_sistema", "costo_unitario"]) if (lleno(f[k])) it[k] = f[k];
      items.push(it); continue;
    }
    items.push(f);
  }

  // ---------- Retirar renglones viejos ----------
  const retirar = [], noVienen = [], porFolio = new Map();
  for (const it of items) if (it.contrato_id) { const k = cf(it); if (!porFolio.has(k)) porFolio.set(k, []); porFolio.get(k).push(it); }
  const contratosExcel = new Set(excel.map((f) => f.contrato_id).filter(Boolean));
  const hojasFormatoCD = new Set(excel.filter((f) => f.origen === "cd_sms").map((f) => f.contrato_id));
  const contratosCD = new Set(cdsms.map((f) => f.contrato_id).filter(Boolean)), foliosCD = new Set(cdsms.map(cf)), numerosCD = new Set(cdsms.map((f) => folioNum(f.folio)));
  const fechas = cdsms.map((f) => f.fecha).filter(Boolean).sort(), desde = fechas[0], hasta = fechas[fechas.length - 1];
  const quitar = (e, motivo) => retirar.push({ clave: e.clave, folio: e.folio, contrato_id: e.contrato_id, importe: e.importe, facturado: !!e.factura_id, motivo });
  for (const e of existentes.values()) {
    if (presentes.has(e.clave) || !e.contrato_id || !vivo(e)) continue;
    const k = cf(e);
    if (contratosExcel.has(e.contrato_id) && (delExcel(e) || hojasFormatoCD.has(e.contrato_id))) {
      if (foliosExcel.has(k)) {
        const nuevas = porFolio.get(k) || [];
        if (!e.factura_id || nuevas.some(conFactura)) { quitar(e, "Duplicado: lo reemplaza el Avance SMS más reciente"); continue; }
        // SIGAF ya lo tenía ligado y el Excel todavía no trae la factura: la liga pasa al renglón nuevo
        const iguales = nuevas.filter((n) => vivo(n) && r2(n.importe) === r2(e.importe) && !existentes.get(n.clave)?.factura_id);
        if (iguales.length === 1) { iguales[0].factura_id = e.factura_id; quitar(e, "Duplicado: lo reemplaza el Avance SMS más reciente"); }
        else avisar(e, "facturado en SIGAF y el Excel lo trae distinto: no se cambió");
        continue;
      }
      if (delExcel(e) && !conFactura(e)) {
        if (esSinFolio(e)) quitar(e, "Duplicado: el Excel ya no trae este renglón sin folio"); else noVienen.push(e);
        continue;
      }
    }
    if (contratosCD.has(e.contrato_id) && !conFactura(e)) {
      if (esSinFolio(e)) {
        if (lleno(e.paciente) && items.some((n) => !delExcel(n) && n.contrato_id === e.contrato_id && r2(n.importe) === r2(e.importe) && N(n.paciente) === N(e.paciente))) quitar(e, "Duplicado: CD_SMS ya lo trae con folio");
      } else if (!delExcel(e) && foliosCD.has(k)) quitar(e, "Duplicado: CD_SMS trae el folio con otro estudio");
    }
  }
  // Pendientes de CD_SMS que el sistema ya no trae, dentro de las fechas del archivo
  const desaparecidos = !cdsms.length ? [] : sinDuplicadosCDSMS([...existentes.values()]).filter((e) => !delExcel(e) && enDevengo(e) && !esSinFolio(e)
    && contratosCD.has(e.contrato_id) && e.fecha && e.fecha >= desde && e.fecha <= hasta && !numerosCD.has(folioNum(e.folio)) && !foliosExcel.has(cf(e)));

  // ---------- Cómo queda ----------
  const final = new Map(existentes);
  for (const it of items) final.set(it.clave, { ...(existentes.get(it.clave) || {}), ...it });
  for (const x of retirar) final.set(x.clave, { ...final.get(x.clave), cancelado: true, factura_id: null, factura_txt: null });
  const tocados = new Set(filas.map((f) => f.contrato_id || f.contrato_txt));
  const devengoDe = (mapa) => {
    const d = {};
    for (const f of sinDuplicadosCDSMS([...mapa.values()])) {
      const c = f.contrato_id || f.contrato_txt; if (!tocados.has(c) || !enDevengo(f)) continue;
      const n = f.contrato_id ? nombreContrato(f.contrato_id) : f.contrato_txt; d[n] = r2((d[n] || 0) + Number(f.importe || 0));
    }
    return d;
  };
  // Mismo folio, estudio e importe contado dos veces (en dos contratos o repetido en el Excel)
  const grupos = {}, numerosCarga = new Set(filas.map((f) => folioNum(f.folio)));
  for (const f of sinDuplicadosCDSMS([...final.values()])) if (vivo(f) && Number(f.importe) > 0 && !esSinFolio(f) && numerosCarga.has(folioNum(f.folio)))
    (grupos[`${folioNum(f.folio)}|${estudioBase(f.estudio).slice(0, 30)}|${r2(f.importe)}`] ||= []).push(f);
  const dobles = Object.values(grupos).filter((g) => g.length > 1 && new Set(g.map((f) => `${f.contrato_id}|${sinRepeticion(f.clave)}`)).size > 1 && g.some(enDevengo))
    .map((g) => ({ folio: g[0].folio, importe: r2(g[0].importe), contratos: g.map((f) => `${f.contrato_id ? nombreContrato(f.contrato_id) : f.contrato_txt} (${conFactura(f) ? "facturado" : "devengo"})`) }));

  // Servicio mensual sin folio en el Excel (dosimetría) que CD_SMS también trae con folio
  const mensuales = [...final.values()].filter((f) => esSinFolio(f) && vivo(f) && (f.origen === "avance_sms" || lleno(f.paciente)));
  for (const f of final.values()) if (!delExcel(f) && !esSinFolio(f) && enDevengo(f) && f.fecha && tocados.has(f.contrato_id)) {
    const s = mensuales.find((x) => x.contrato_id === f.contrato_id && r2(x.importe) === r2(f.importe) && x.folio.includes(` ${f.fecha.slice(5, 7)}/${f.fecha.slice(0, 4)}`) && (!lleno(x.paciente) || N(x.paciente) === N(f.paciente)));
    if (s) dobles.push({ folio: f.folio, importe: r2(f.importe), contratos: [`${nombreContrato(f.contrato_id)} (devengo)`, `${s.folio} (${conFactura(s) ? "facturado" : "devengo"})`] });
  }

  return { items, nuevos, actualizados, retirar, respetados, noVienen, desaparecidos, dobles, revisar, tapados, sinFolioDuplicados, corteCD: hasta || null,
    devengoAntes: devengoDe(existentes), devengo: devengoDe(final) };
}
