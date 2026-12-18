-- =====================================================================
-- SIGAF · 089 · CR de Galbeni F-GP-81 y Mercedes Díaz Cano 10022 (08/12/2026)
-- Fecha: 08/12/2026 · Pedido por Gabriel
-- Fuente: reporte FINAT CR de UN 00001 que mandó Gabriel el 08/12:
--   00479407 · GALBENI PHARMA SA DE CV · factura "(NOV) 81" · ZOLVERA01
--   00481289 · DIAZ CANO MERCEDES ADRIANA · factura "(NOV) 10022" · contrato D6M0033-26 · YMOLINA01
-- Solo se pone el CR. No se toca estatus ni fecha de pago.
-- SEGURO: exige folio de ingreso, folio del proveedor e importe, que esté viva y SIN CR.
--         Correrlo dos veces no hace nada. Cómo: SQL Editor de Supabase → Run.
-- =====================================================================

-- Poner el CR (debe regresar 2 filas)
with nv (folio_ingreso, folio, importe, cr) as (values
  ('HGZ2-CE-2026-001238',  'F-GP-81', 12074.99, '00479407'),   -- GALBENI PHARMA · EP-0252 (25/11)
  ('HGZ2-AMC-2026-000234', '10022',    5611.50, '00481289'))   -- MERCEDES ADRIANA DIAZ CANO · EP-0272 (01/12)
update facturas f
   set cr_contrarecibo = nv.cr
  from nv
 where f.folio_ingreso = nv.folio_ingreso
   and upper(f.folio_proveedor) = upper(nv.folio)
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;

-- Revisión (solo lectura): si nada más cambió desde el 088 (76 por $5,060,167.62),
-- deben quedar 74 facturas en OOAD sin CR por $5,042,481.13
select count(*) as en_ooad_sin_cr, sum(f.importe_factura) as importe
  from facturas f
 where f.anulada = false
   and f.estatus_general in ('enviada_ooad', 'en_tramite_ooad')
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null;
