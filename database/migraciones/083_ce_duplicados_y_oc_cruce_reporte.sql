-- =====================================================================
-- 083 · Compra Emergente: correcciones del cruce "Reporte de solicitudes
--       de compra emergente" (24/11/2026 13:35) contra SIGAF.
-- ---------------------------------------------------------------------
-- YA APLICADA el 24/11/2026 desde la sesión de Gabriel (API de SIGAF).
-- Este archivo queda como bitácora; es idempotente si se vuelve a correr.
--
-- 1) Facturas capturadas dos veces (Laura Martínez Yáñez): la copia con
--    OC "000000" se anula y se liga a la original (sustituida_por_id).
--      001206  F-417  $34,595.10  -> duplicado de 001114 (F417,  OC 2927698)
--      001207  F-419  $10,336.99  -> duplicado de 001109 (F419,  OC 2930515)
--    Mismo proveedor, factura, importe, fecha 31/10/2026 y clave.
--
-- 2) OC mal capturada (un dígito distinto). Se confirmó con el reporte:
--    mismo proveedor e importe (y misma clave en las tres primeras).
--      001117  294417   -> 2943417  (Repr. Médicas B-04156, $1,153.62)
--      001038  2897867  -> 2897863  (Saldívar FSO394, $3,152.88)
--      001033  2383547  -> 2897916  (Repr. Médicas B04073, $6,705.96)
--      000839  12162300 -> 2777204  (Neuroquirúrgica del Bajío, $37,758.00)
-- =====================================================================

begin;

update facturas d
set anulada = true, sustituida_por_id = o.id
from facturas o
where d.folio_ingreso = 'HGZ2-CE-2026-001206' and o.folio_ingreso = 'HGZ2-CE-2026-001114';

update facturas d
set anulada = true, sustituida_por_id = o.id
from facturas o
where d.folio_ingreso = 'HGZ2-CE-2026-001207' and o.folio_ingreso = 'HGZ2-CE-2026-001109';

update facturas set orden_compra = '2943417' where folio_ingreso = 'HGZ2-CE-2026-001117';
update facturas set orden_compra = '2897863' where folio_ingreso = 'HGZ2-CE-2026-001038';
update facturas set orden_compra = '2897916' where folio_ingreso = 'HGZ2-CE-2026-001033';
update facturas set orden_compra = '2777204' where folio_ingreso = 'HGZ2-CE-2026-000839';

commit;

-- Verificación
select folio_ingreso, folio_proveedor, orden_compra, importe_factura, anulada,
       (select s.folio_ingreso from facturas s where s.id = f.sustituida_por_id) as sustituida_por
from facturas f
where folio_ingreso in ('HGZ2-CE-2026-001206','HGZ2-CE-2026-001207','HGZ2-CE-2026-001117',
                        'HGZ2-CE-2026-001038','HGZ2-CE-2026-001033','HGZ2-CE-2026-000839')
order by folio_ingreso;
