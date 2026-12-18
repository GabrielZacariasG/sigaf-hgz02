-- =====================================================================
-- SIGAF · 086 · CR de Comercializadora Neuroquirúrgica del Bajío (compra emergente 51251017)
-- Fecha: 27/11/2026 · Pedido por Gabriel
-- Fuente: N_AP_IMSS_1043 (16–30/11), glosó BMADRID01, UI 010102, C.C. 200217, fecha ppto 25/11/2026,
--         Estado Pago N (no pagado), fecha prog. de pago 15/12/2026.
--
--   CR 00479458  "(NOV) 2DC54F, EC5848, 6C2F6F"  $85,711.24
--        2DC54F96 (HGZ2-CE-2026-001189) $39,393.60 + EC584858 (001193) $6,941.44 + 6C2F6F4D (001191) $39,376.20 = 85,711.24
--   CR 00479462  "(NOV) EED800, 536AE9, F7F5D5"  $85,521.00
--        EED800CE (001190) $36,192.00 [ya tiene el CR] + 536AE9E2 (001186) $10,440.00 + F7F5D552 (001192) $38,889.00 = 85,521.00
--
-- Por qué no se aplicó: en FINAT capturan solo los primeros 6 caracteres del folio (2DC54F de 2DC54F96) y SIGAF no
-- compara folios por inicio. Solo EED800 coincidió por sus dígitos (800 = 800).
-- Las facturas ya están "En trámite OOAD": solo se pone el CR. No se toca fecha de pago (no están pagadas).
-- SEGURO: solo cambia facturas vivas de ese proveedor, con ese folio y SIN CR; correrlo dos veces no hace nada.
-- =====================================================================

with nv (folio, cr, importe) as (values
  ('2DC54F96', '00479458', 39393.60),
  ('EC584858', '00479458',  6941.44),
  ('6C2F6F4D', '00479458', 39376.20),
  ('536AE9E2', '00479462', 10440.00),
  ('F7F5D552', '00479462', 38889.00))
update facturas f
   set cr_contrarecibo = nv.cr
  from nv, proveedores p
 where p.id = f.proveedor_id
   and p.razon_social ilike '%NEUROQUIR%'
   and upper(f.folio_proveedor) = nv.folio
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and coalesce(f.cr_contrarecibo, '') = ''
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;

-- Revisión: cada CR debe sumar lo del 1043 (00479458 = 85,711.24 · 00479462 = 85,521.00), 3 facturas cada uno
select f.cr_contrarecibo, count(*) as facturas, sum(f.importe_factura) as importe
  from facturas f
 where f.cr_contrarecibo in ('00479458', '00479462') and f.anulada = false
 group by f.cr_contrarecibo order by 1;
