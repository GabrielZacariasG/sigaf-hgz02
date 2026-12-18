-- =====================================================================
-- SIGAF · 090 · CR de Grupo Emequr (974 y 975 juntas) y Beatriz Ibarra B4962 (08/12/2026)
-- Fecha: 08/12/2026 · Pedido por Gabriel
-- Fuente: N_AP_IMSS_1043 UN 00001, del 25/11 al 08/12/2026:
--   00480670 · GRUPO EMEQUR SA DE CV · "(DIC)974-975" · 04/12 · $56,382.12 (un solo CR para las 2 facturas;
--              en SIGAF suman $56,382.11, 1 centavo de redondeo)
--   00481374 · IBARRA RODRIGUEZ BEATRIZ · "(NOV) B4962" · 08/12 · $4,036.80
-- Solo se pone el CR. No se toca estatus ni fecha de pago.
-- SEGURO: exige folio de ingreso, folio del proveedor e importe, que esté viva y SIN CR.
--         Correrlo dos veces no hace nada. Cómo: SQL Editor de Supabase → Run.
-- =====================================================================

-- Poner el CR (debe regresar 3 filas)
with nv (folio_ingreso, folio, importe, cr) as (values
  ('HGZ2-CE-2026-001355', 'ALPF110100974', 28191.05, '00480670'),   -- GRUPO EMEQUR · EP-0291 (03/12)
  ('HGZ2-CE-2026-001356', 'ALPF110100975', 28191.06, '00480670'),   -- GRUPO EMEQUR · EP-0291 (03/12)
  ('HGZ2-CE-2026-001258', 'B4962',          4036.80, '00481374'))   -- BEATRIZ IBARRA · EP-0288 (03/12)
update facturas f
   set cr_contrarecibo = nv.cr
  from nv
 where f.folio_ingreso = nv.folio_ingreso
   and upper(f.folio_proveedor) = upper(nv.folio)
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;

-- Revisión (solo lectura): si nada más cambió desde el 089 (74 por $5,042,481.13),
-- deben quedar 71 facturas en OOAD sin CR por $4,982,062.22
select count(*) as en_ooad_sin_cr, sum(f.importe_factura) as importe
  from facturas f
 where f.anulada = false
   and f.estatus_general in ('enviada_ooad', 'en_tramite_ooad')
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null;
