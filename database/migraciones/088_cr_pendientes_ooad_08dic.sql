-- =====================================================================
-- SIGAF · 088 · CR que ya existen en FINAT + factura devuelta (cruce del 08/12/2026)
-- Fecha: 08/12/2026 · Pedido por Gabriel
-- Fuente: N_AP_IMSS_1043 UN 00001 del 01/10 al 08/12/2026 (6,926 CR) y N_AP_IMSS_1009_DET del 15/10 al 08/12.
--         Cruce por proveedor + folio de factura + importe contra las 81 facturas "Enviada/En trámite OOAD" sin CR.
--
-- Bloque 1: 10 facturas que en FINAT YA tienen CR vivo (no eliminado, sin pagar). Solo se pone el CR.
--           No se toca estatus ni fecha de pago.
-- Bloque 2: Saldívar FSO398: su CR 00480492 (03/12) lo ELIMINÓ ECARDENAS01 el 04/12/2026,
--           motivo "Factura Devuelta al Proveedor". Se pasa a "devuelta_proveedor".
--           (Si prefieres generar el oficio de devolución desde la app, NO corras el bloque 2 y hazlo en SIGAF.)
-- Fuera: IGSA A3839 ($13,800). En FINAT el CR 00480674 tiene el mismo folio e importe, pero el proveedor es
--        MDSC PROJECT SAPI DE CV. Se revisa antes de poner nada.
--
-- SEGURO: cada cambio exige el folio de ingreso, el folio del proveedor y el importe, que esté viva y SIN CR.
--         Correrlo dos veces no hace nada. Cómo: SQL Editor de Supabase → Run.
-- =====================================================================

-- Bloque 1 · poner el CR (debe regresar 10 filas)
with nv (folio_ingreso, folio, importe, cr) as (values
  ('HGZ2-SG-2026-000025',  'MAN/2026/00644',  204474.57, '00480414'),   -- MANPREC (NOV) 644 · 03/12
  ('HGZ2-SG-2026-000026',  'MAN/2026/00645',  204474.57, '00480418'),   -- MANPREC (DIC) 645 · 03/12
  ('HGZ2-SG-2026-000018',  'MAN/2026/00548',  204474.57, '00479092'),   -- MANPREC (OCT) 548 · 23/11
  ('HGZ2-SG-2026-000027',  'INV/2026/00771',  220400.00, '00480510'),   -- STÄDEL (NOV) 771 · 03/12
  ('HGZ2-SG-2026-000028',  'INV/2026/00774',  220400.00, '00480506'),   -- STÄDEL (DIC) 774 · 03/12
  ('HGZ2-SG-2026-000019',  'INV/2026/00699',  220400.00, '00478854'),   -- STÄDEL (OCT) 699 · 19/11
  ('HGZ2-INT-2026-000043', '64294503',         11361.42, '00481167'),   -- PISA · 08/12
  ('HGZ2-CE-2026-001214',  '1880',             14094.00, '00479559'),   -- TÉCNIGRAFÍAS (ABR) 1880 · 26/11
  ('HGZ2-CDS-2026-000091', '33003012',         18663.41, '00480135'),   -- SERV. INGENIERÍA EN MEDICINA (OCT) · 02/12
  ('HGZ2-CE-2026-001325',  'PH25458',           9013.20, '00481221'))   -- PROV. HOSP. DEL BAJÍO (OCT) 25459-25458 · 08/12
update facturas f
   set cr_contrarecibo = nv.cr
  from nv
 where f.folio_ingreso = nv.folio_ingreso
   and upper(f.folio_proveedor) = upper(nv.folio)
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;

-- Bloque 2 · FSO398 devuelta (debe regresar 1 fila)
update facturas f
   set estatus_general   = 'devuelta_proveedor',
       fecha_devolucion  = '2026-12-04',
       motivo_devolucion = 'OOAD eliminó el CR 00480492 el 04/12/2026 (ECARDENAS01): Factura Devuelta al Proveedor'
 where f.folio_ingreso = 'HGZ2-CE-2026-001371'
   and upper(f.folio_proveedor) = 'FSO398'
   and abs(f.importe_factura - 6345.20) < 0.01
   and f.anulada = false
   and f.estatus_general in ('enviada_ooad', 'en_tramite_ooad')
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.fecha_devolucion;

-- Revisión (solo lectura): deben quedar 70 facturas en OOAD sin CR por $4,921,836.22
-- (las 69 a reclamar por $4,908,036.22 + IGSA A3839 $13,800 que sigue en revisión)
select count(*) as en_ooad_sin_cr, sum(f.importe_factura) as importe
  from facturas f
 where f.anulada = false
   and f.estatus_general in ('enviada_ooad', 'en_tramite_ooad')
   and nullif(btrim(coalesce(f.cr_contrarecibo, '')), '') is null;
