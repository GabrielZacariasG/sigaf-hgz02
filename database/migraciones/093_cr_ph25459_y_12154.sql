-- =====================================================================
-- SIGAF · 093 · CR nuevo de PH25459 y 12154 (el sistema eliminó el que tenían)
-- Fecha: 14/12/2026 · Propuesta para revisión de Gabriel
-- Fuente: N_AP_IMSS_1043 UN 00001, corte 14/12/2026 (9:05):
--   00480916 · "(OCT) 25459" · entrada X (eliminado 08/12) → 00481221 · "(OCT) 25459-25458" · $10,140.72
--              (1,127.52 + 9,013.20; la PH25458 ya tiene el 00481221 en SIGAF) · Ppto V · Aprobado · UI 010102
--   00481517 · "(NOV) 12154" · entrada X (eliminado) → 00480612 · "(NOV) 12153, 12154" · $31,755.00
--              (30,450.00 + 1,305.00; la 12153 ya tiene el 00480612 en SIGAF) · Ppto V · sin aprobar · UI 010103
-- Solo cambia el CR. No se toca estatus ni fecha de pago.
-- SEGURO: exige folio de ingreso, folio del proveedor, importe y que siga con el CR eliminado.
--         Correrlo dos veces no hace nada. Cómo: SQL Editor de Supabase → Run.
-- =====================================================================

-- Cambiar el CR (debe regresar 2 filas)
with nv (folio_ingreso, folio, importe, cr_viejo, cr) as (values
  ('HGZ2-CE-2026-001329', 'PH25459', 1127.52, '00480916', '00481221'),
  ('HGZ2-CE-2026-001316', '12154',   1305.00, '00481517', '00480612'))
update facturas f
   set cr_contrarecibo = nv.cr
  from nv
 where f.folio_ingreso = nv.folio_ingreso
   and upper(btrim(f.folio_proveedor)) = nv.folio
   and abs(f.importe_factura - nv.importe) < 0.01
   and f.anulada = false
   and btrim(f.cr_contrarecibo) = nv.cr_viejo
returning f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo;
