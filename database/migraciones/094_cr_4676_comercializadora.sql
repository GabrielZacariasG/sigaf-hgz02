-- =====================================================================
-- SIGAF · 094 · CR equivocado en la factura 4676 (Comercializadora y Operadora, CE-51251002)
-- Fecha: 15/12/2026 · Propuesta para revisión de Gabriel
-- Hallazgo: cruce de todas las facturas "Pagada" de SIGAF contra los pagos reales
--   de FINAT (N_AP_IMSS_4002 y 4007 del 02/01 al 15/12/2026). Es la ÚNICA pagada
--   en SIGAF cuyo CR no aparece pagado.
--   SIGAF: HGZ2-CE-2026-000412 · factura 4676 · $20,349.00 · CR 00481120 · pagada 28/05/2026
--   El 00481120 es de otra factura (Industria Comercial y Servicios Diaem, (DIC) 677-676, UMF).
--   FINAT 4002: CR 00460502 · Comercializadora y Operadora de Servicio · "(MAR) 4676,4815"
--               $22,273.00 · pagado 28/05/2026  =  4676 $20,349.00 + 4815 $1,924.00
--   La 4815 (HGZ2-CE-2026-000414) ya tiene ese CR en SIGAF (escrito sin ceros: 460502).
-- Solo cambia el CR (y deja la 4815 con el mismo formato de 8 dígitos). No toca estatus ni fecha de pago.
-- SEGURO: exige folio de ingreso, folio del proveedor, importe y el CR actual.
--         Correrlo dos veces no hace nada. Cómo: SQL Editor de Supabase → Run.
-- =====================================================================

-- Debe regresar 2 filas, las dos con 00460502
with nv (folio_ingreso, folio, importe, cr_viejo, cr) as (values
  ('HGZ2-CE-2026-000412', '4676', 20349.00, '00481120', '00460502'),
  ('HGZ2-CE-2026-000414', '4815',  1924.00, '460502',   '00460502'))
update facturas f
   set cr_contrarecibo = nv.cr
  from nv
 where f.folio_ingreso = nv.folio_ingreso
   and upper(btrim(f.folio_proveedor)) = nv.folio
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and btrim(f.cr_contrarecibo) = nv.cr_viejo
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;
