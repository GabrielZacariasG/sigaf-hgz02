-- =====================================================================
-- SIGAF · 099 · Regresar a 2026 las forzadas a pasivo 2027 que YA tienen CR
-- =====================================================================
-- El corte del 9-dic empuja a pasivo 2027 toda captura nueva de servicio 2026.
-- Pero si esa factura YA tiene contra-recibo (CR), se va a pagar en 2026: es
-- gasto 2026, no pasivo 2027. Este script la regresa a su ejercicio real:
--   es_pasivo      -> false
--   anio_asignado  -> anio_presupuestal (el año del servicio, 2026)
--   mes_asignado   -> mes_presupuestal
--
-- Solo toca las forzadas por el corte (anio_asignado = 2027). NO toca los
-- pasivos reales de ejercicios anteriores (esos tienen anio_asignado <= 2026).
-- Tampoco las devueltas al proveedor.
--
-- PARÁMETRO ANUAL: el 2027 de abajo = EJERCICIO_PASIVO (igual que migración 070
-- y lib/ejercicio.js). Actualízalo el año que entre.
-- =====================================================================

-- ---------------------------------------------------------------------
-- PASO 1 — PREVISUALIZA (corre esto primero y revisa qué se va a cambiar)
-- ---------------------------------------------------------------------
select
  f.folio_ingreso,
  f.folio_proveedor,
  p.razon_social                                        as proveedor,
  pa.cuenta_finat                                       as cuenta,
  f.anio_presupuestal, f.mes_presupuestal,              -- a dónde regresa
  f.anio_asignado,     f.mes_asignado,                  -- cómo está hoy (2027/1)
  f.cr_contrarecibo,
  f.estatus_general,
  f.importe_factura
from facturas f
left join proveedores p on p.id = f.proveedor_id
left join partidas    pa on pa.id = f.partida_id
where f.es_pasivo = true
  and f.anio_asignado = 2027
  and coalesce(btrim(f.cr_contrarecibo), '') <> ''
  and f.estatus_general is distinct from 'devuelta_proveedor'
order by f.importe_factura desc;

-- ---------------------------------------------------------------------
-- PASO 2 — APLICA (corre esto después de revisar el PASO 1)
-- ---------------------------------------------------------------------
update facturas
set es_pasivo     = false,
    anio_asignado = anio_presupuestal,
    mes_asignado  = mes_presupuestal
where es_pasivo = true
  and anio_asignado = 2027
  and coalesce(btrim(cr_contrarecibo), '') <> ''
  and estatus_general is distinct from 'devuelta_proveedor'
returning folio_ingreso, es_pasivo, anio_presupuestal, mes_presupuestal, anio_asignado, mes_asignado;

-- ---------------------------------------------------------------------
-- PASO 3 — VERIFICA (debe dar 0: ya no quedan forzadas a 2027 con CR)
-- ---------------------------------------------------------------------
select count(*) as quedan_con_cr
from facturas
where es_pasivo = true
  and anio_asignado = 2027
  and coalesce(btrim(cr_contrarecibo), '') <> ''
  and estatus_general is distinct from 'devuelta_proveedor';
