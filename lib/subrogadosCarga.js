// Fase B · Guardar folios de subrogados y ligarlos a facturas (30/10/2026).
import { supabase } from "./supabaseClient";
import { leerTodo } from "./paginar";
import { claveContrato, PEDIDO_A_SAI, sinDuplicadosCDSMS } from "./subrogadosComun";
import { conciliarFolios } from "./subrogadosConciliar";

const soloAlnum = (s) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

// Estatus de un folio: facturado (ligado o con número de factura del Excel) · cancelado · devengo
export const estatusFolio = (f) => (f.factura_id || f.factura_txt ? "facturado" : f.cancelado ? "cancelado" : "devengo");

export async function cargarDatosFolios() {
  const [rC, rF, rS] = await Promise.all([
    leerTodo((d, h) => supabase.from("contratos").select("id, numero_interno, numero_alterno").order("id").range(d, h)),
    leerTodo((d, h) => supabase.from("facturas").select("id, contrato_id, folio_ingreso, folio_proveedor, importe_factura").eq("anulada", false).order("id").range(d, h)),
    leerTodo((d, h) => supabase.from("subrogados_folios").select("clave, folio, fecha, contrato_id, contrato_txt, paciente, estudio, importe, motivo, origen, hoja, factura_id, factura_txt, cancelado").order("clave").range(d, h)),
  ]);
  const err = [rC, rF].find((r) => r.error); if (err) throw new Error(err.error.message);
  if (rS.error) throw new Error(rS.error.message + " (¿ya se corrió la migración 053?)");
  return { contratos: rC.data || [], facturas: rF.data || [], existentes: new Map((rS.data || []).map((x) => [x.clave, x])) };
}

// Contrato de SIGAF para el texto del archivo (S6M0047, N12225025 o 050GYR032N12225-025-00)
function mapaContratos(contratos) {
  const m = new Map();
  for (const c of contratos) { m.set(claveContrato(c.numero_interno), c.id); if (c.numero_alterno) m.set(claveContrato(c.numero_alterno), c.id); }
  return (txt) => {
    const k = claveContrato(txt); if (!k) return null;
    if (m.has(k)) return m.get(k);
    const sai = PEDIDO_A_SAI[Object.keys(PEDIDO_A_SAI).find((p) => claveContrato(p) === k)];
    return sai ? m.get(claveContrato(sai)) || null : null;
  };
}

// Factura de SIGAF de ese contrato con ese número (exacto; si no, termina igual y es la única)
function buscadorFacturas(facturas) {
  const por = {}; for (const f of facturas) if (f.contrato_id) (por[f.contrato_id] ||= []).push(f);
  return (contratoId, txt) => {
    const k = soloAlnum(txt); if (!k || !contratoId) return null;
    const fs = por[contratoId] || [];
    // El número de SIGAF puede traer varias facturas: "A1753/A1719" → A1753, A1719
    const partes = (f) => [soloAlnum(f.folio_proveedor), ...String(f.folio_proveedor || "").split(/[\/,;\s]+|\s-\s/).map(soloAlnum)].filter(Boolean);
    const exactas = fs.filter((f) => partes(f).includes(k)); if (exactas.length === 1) return exactas[0];
    const fin = fs.filter((f) => partes(f).some((p) => p.endsWith(k) || k.endsWith(p)));
    return fin.length === 1 ? fin[0] : null;
  };
}

// Prepara lo que se va a guardar y el resumen para la revisión (las reglas están en subrogadosConciliar.js)
export function prepararFolios(filas, datos) {
  const contratoDe = mapaContratos(datos.contratos), facturaDe = buscadorFacturas(datos.facturas);
  const sinContrato = new Set(), facturasNoEncontradas = {};
  const completas = filas.map((f) => {
    const contrato_id = contratoDe(f.contrato_txt); if (!contrato_id) sinContrato.add(f.contrato_txt);
    const it = { ...f, contrato_id };
    if (f.factura_txt) {
      const fac = facturaDe(contrato_id, f.factura_txt);
      if (fac) it.factura_id = fac.id;
      else { const k = `${f.contrato_txt} · factura ${f.factura_txt}`; facturasNoEncontradas[k] = r2((facturasNoEncontradas[k] || 0) + f.importe); }
    }
    return it;
  });
  const nombre = new Map(datos.contratos.map((c) => [c.id, c.numero_interno]));
  const r = conciliarFolios(completas, datos.existentes, (id) => nombre.get(id) || id);
  return { ...r, ligadas: r.items.filter((x) => x.factura_id).length, sinContrato: [...sinContrato], facturasNoEncontradas };
}

// Retirar renglones viejos: quedan CANCELADOS con su motivo (no se borran). Lo que se facturó mientras tanto no se toca.
export async function retirarFolios(lista) {
  const grupos = {}; for (const x of lista) (grupos[`${x.facturado ? 1 : 0}|${x.motivo}`] ||= []).push(x);
  let n = 0;
  for (const g of Object.values(grupos)) for (let i = 0; i < g.length; i += 50) {
    let q = supabase.from("subrogados_folios").update({ cancelado: true, factura_id: null, factura_txt: null, motivo: g[0].motivo, actualizado_at: new Date().toISOString() })
      .in("clave", g.slice(i, i + 50).map((x) => x.clave));
    if (!g[0].facturado) q = q.is("factura_id", null);
    const { data, error } = await q.select("clave");
    if (error) throw new Error("No se pudieron retirar los folios repetidos: " + error.message);
    n += (data || []).length;
  }
  return n;
}

// Guarda en lotes. Solo manda las columnas que trae cada renglón: así una liga hecha a mano no se borra
// cuando se vuelve a subir el CD_SMS (que no trae factura).
export async function guardarFolios(items, onAvance = () => {}) {
  const grupos = {};
  for (const it of items) {
    const fila = { ...it, actualizado_at: new Date().toISOString() };
    for (const k of Object.keys(fila)) if (fila[k] === undefined) delete fila[k];
    const forma = Object.keys(fila).sort().join(",");
    (grupos[forma] ||= []).push(fila);
  }
  let hechos = 0;
  for (const lista of Object.values(grupos)) {
    for (let i = 0; i < lista.length; i += 500) {
      const { error } = await supabase.from("subrogados_folios").upsert(lista.slice(i, i + 500), { onConflict: "clave" });
      if (error) throw new Error("Folios de subrogados: " + error.message);
      hechos += Math.min(500, lista.length - i); onAvance(`Guardando folios de subrogados… ${hechos} de ${items.length}`);
    }
  }
  return hechos;
}

// ---------- Uso desde la factura (captura y detalle) ----------
export async function foliosDelContrato(contratoId) {
  if (!contratoId) return [];
  const r = await leerTodo((d, h) => supabase.from("subrogados_folios")
    .select("clave, folio, fecha, anio, mes, paciente, estudio, cantidad, importe, cancelado, factura_id, factura_txt, origen")
    .eq("contrato_id", contratoId).order("fecha").order("folio").range(d, h));
  return r.error ? [] : sinDuplicadosCDSMS(r.data || []);
}
export async function ligarFolios(claves, facturaId) {
  if (!claves.length) return;
  const { data: { user } } = await supabase.auth.getUser();
  for (let i = 0; i < claves.length; i += 200) {
    const { error } = await supabase.from("subrogados_folios").update({ factura_id: facturaId, ligado_por: user?.id || null, ligado_at: new Date().toISOString() }).in("clave", claves.slice(i, i + 200));
    if (error) throw new Error("No se pudieron ligar los folios: " + error.message);
  }
}
export async function desligarFolios(claves) {
  if (!claves.length) return;
  for (let i = 0; i < claves.length; i += 200) {
    const { error } = await supabase.from("subrogados_folios").update({ factura_id: null, factura_txt: null, ligado_por: null, ligado_at: null }).in("clave", claves.slice(i, i + 200));
    if (error) throw new Error("No se pudieron quitar los folios: " + error.message);
  }
}

// Liberar TODOS los folios de una factura (devolución al proveedor, anulación, re-factura, eliminación).
// Vuelven a DEVENGO y quedan disponibles para la nueva factura. Devuelve cuántos se liberaron.
export async function liberarFoliosDeFactura(facturaId) {
  if (!facturaId) return 0;
  const { data, error } = await supabase.from("subrogados_folios")
    .update({ factura_id: null, factura_txt: null, ligado_por: null, ligado_at: null })
    .eq("factura_id", facturaId).select("clave");
  if (error) throw new Error("No se pudieron liberar los folios: " + error.message);
  return (data || []).length;
}

// Alternar un folio entre DEVENGO y CANCELADO. Solo folios NO facturados (candado por factura_id).
export async function marcarCancelado(claves, cancelado) {
  if (!claves.length) return;
  for (let i = 0; i < claves.length; i += 200) {
    const { error } = await supabase.from("subrogados_folios")
      .update({ cancelado: !!cancelado, actualizado_at: new Date().toISOString() })
      .in("clave", claves.slice(i, i + 200))
      .is("factura_id", null);
    if (error) throw new Error("No se pudo cambiar el folio: " + error.message);
  }
}
