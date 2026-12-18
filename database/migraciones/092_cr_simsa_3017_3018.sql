-- =====================================================================
-- SIGAF · 092 · CR de Servicios de Ingeniería en Medicina 33003017 y 33003018 (S6M0049)
-- Fecha: 14/12/2026 · Pedido por Gabriel
-- Fuente: N_AP_IMSS_1043 UN 00001, del 01/12 al 11/12/2026:
--   00480441 · SERVICIOS DE INGENIERIA EN MEDICINA SA D · "(NOV) 3017, 3018" · $14,791.39
--              (un solo CR para las 2 facturas: 1,218.00 + 13,573.39) · Ppto V · Aprobado · sin pagar
--   El 00480160 ("(NOV) 3017, 3018", $1,218.00, entrada X) parece anulado: NO es el bueno.
-- Solo se pone el CR. No se toca estatus ni fecha de pago.
-- SEGURO: exige folio de ingreso, folio del proveedor e importe, que esté viva y SIN CR.
--         Correrlo dos veces no hace nada. Cómo: SQL Editor de Supabase → Run.
-- =====================================================================

-- Poner el CR (debe regresar 2 filas)
with nv (folio_ingreso, folio, importe, cr) as (values
  ('HGZ2-CDS-2026-000096', '33003017',  1218.00, '00480441'),
  ('HGZ2-CDS-2026-000097', '33003018', 13573.39, '00480441'))
update facturas f
   set cr_contrarecibo = nv.cr
  from nv
 where f.folio_ingreso = nv.folio_ingreso
   and btrim(f.folio_proveedor) = nv.folio
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;
