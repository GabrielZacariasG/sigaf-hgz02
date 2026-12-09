// Alcance de bandeja por jefe de servicio, con división fina por contrato.
//
// Regla de visibilidad de un contrato para un jefe:
//   · Si el contrato está en jefe_contrato (está "dividido") → solo lo ven los
//     jefes listados ahí.
//   · Si NO está dividido → se rige por jefe_proveedor (asignación por proveedor).
// Presupuesto (no es jefe) ve todo lo que pertenece a algún jefe: cualquier
// contrato dividido, o cuyo proveedor esté asignado a algún jefe.

import { supabase } from "./supabaseClient";

// Carga jefe_contrato (una sola vez) y arma los conjuntos de contratos divididos.
export async function cargarJefeContrato(jefeId) {
  const { data } = await supabase.from("jefe_contrato").select("jefe_id, contrato_id");
  const split = new Set();   // todos los contratos divididos (de cualquier jefe)
  const mios = new Set();    // los divididos que son de este jefe
  for (const r of data || []) {
    split.add(r.contrato_id);
    if (jefeId && r.jefe_id === jefeId) mios.add(r.contrato_id);
  }
  return { split, mios };
}

// ¿visible este contrato (o la factura con ese contrato) para el alcance dado?
// scope = { esJefe, prov:Set(proveedor_id asignados), split:Set, mios:Set }
export function contratoVisible(scope, contratoId, proveedorId) {
  const { esJefe, prov, split, mios } = scope;
  if (split.has(contratoId)) {
    // contrato dividido: el jefe solo lo ve si es suyo; Presupuesto lo ve siempre
    return esJefe ? mios.has(contratoId) : true;
  }
  // no dividido: por proveedor asignado (para Presupuesto, prov = todos los asignados)
  return prov.has(proveedorId);
}
