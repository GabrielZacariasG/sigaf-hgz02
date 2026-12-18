-- =====================================================================
-- SIGAF · 067 · Registra como APOYOS (estado gasto) los pagos del 1043 de 2026 donde el HGZ 2 (UI 010102) pagó
-- facturas de otra unidad (las capturó el glosador del HGZ 1 o del HGZ 3) y que no estaban en contrato_apoyos.
-- Fecha: 18/11/2026 · Decisión de Gabriel: las facturas de 2025 del ISSEA salen del dictamen de PASIVO.
-- Importe = solo lo que se cargó a la UI 010102. fecha y fecha_gasto = fecha programada de pago en FINAT.
-- NO incluye (pendientes de confirmar con la jefa, ya hay apoyos del Excel que podrían ser los mismos):
--   · S6M0049 Serv. Ing. en Medicina al HGZ 3: 33002783-2800 $9,237.36 · 33002785-786 $3,393.34 ·
--     33002839-842 $13,981.42 · 33002843-857 $16,966.73 (vs. los 2 apoyos de $30,000 "sin estudio")
--   · S6M0042 Lab. Clínico al HGZ 3: 4229 $12,180 · 4280 $2,900 (vs. KAJ-2 $6,380 y tamiz $2,842 del Excel)
--   · S6M0049 33002858 $1,218: ya está como "Ventilador de traslado" (APOYOS-EXCEL-13NOV #2)
--   · S6M0030 Autobuses 41374 $15,742.38: ya registrado
-- Se marca cada uno con [APOYO-1043 CR ...] en la nota: correrlo dos veces no duplica.
-- Solo inserta si el número de contrato encuentra UN solo contrato y hay dictamen; el SELECT final dice qué quedó.
-- =====================================================================
with v(codigo, pasivo, ui_destino, factura_txt, importe, fecha_pago, cr) as (values
  -- al HGZ 1 (010101)
  ('S7M0163', true,  '010101', '(2025) SP1629',            21655.00, date '2026-04-28', '00457993'),
  ('S7M0163', true,  '010101', '(2025) 1595',              39760.00, date '2026-05-05', '00458952'),
  ('S7M0163', false, '010101', '(ENE) 1638',               12425.00, date '2026-06-22', '00463133'),
  ('S7M0163', false, '010101', '(JUN) 138',                36478.00, date '2026-09-24', '00472039'),
  ('D6M0029', false, '010101', '(ENE-FEB) 3047',            5000.00, date '2026-04-08', '00456206'),
  ('D6M0029', false, '010101', '(ABR) 003188',              3829.00, date '2026-06-01', '00461363'),
  ('D6M0029', false, '010101', '(JUL) 3392',                4688.00, date '2026-09-02', '00470058'),
  ('S6M0017', false, '010101', '(ENE) 4047',                6729.54, date '2026-03-30', '00455161'),
  -- al HGZ 3 (010103)
  ('S7M0163', false, '010103', '(ENE) SP 1637',             7100.00, date '2026-07-06', '00464572'),
  ('S7M0163', true,  '010103', '(2025) SP 1606',            9230.00, date '2026-07-06', '00464568'),
  ('S7M0163', true,  '010103', '(2025) SP 1596',            9940.00, date '2026-07-06', '00464567'),
  ('S7M0163', false, '010103', '(JUN) HA 7099',            96723.00, date '2026-08-26', '00469218'),
  ('S7M0163', false, '010103', '(JUL) HA 7120 (otros $110,000 a la UI 012410)', 124210.00, date '2026-09-07', '00470352'),
  ('S7M0163', false, '010103', '(ABR) SP 1768',            13490.00, date '2026-09-07', '00470420'),
  ('S7M0163', false, '010103', '(MAY) SP 1769',            11715.00, date '2026-09-07', '00470429'),
  ('S7M0163', false, '010103', '(FEB) 1766',               12425.00, date '2026-09-07', '00470446'),
  ('S7M0163', false, '010103', '(JUN) 1770',               14555.00, date '2026-09-07', '00470449'),
  ('S7M0163', false, '010103', '(MAR) 1767',               13490.00, date '2026-09-07', '00470454'),
  ('S7M0163', false, '010103', '(FEB) SPHM 123',           45374.00, date '2026-09-30', '00472766'),
  ('S6M0041', false, '010103', '(AGO-OCT) 1416',           59943.64, date '2026-11-18', '00476857'),
  ('S6M0080', false, '010103', '(SEP) 1284',               46980.00, date '2026-11-03', '00475260'),
  ('S6M0080', false, '010103', '(SEP) 1287',                9396.00, date '2026-11-03', '00475328')
),
con as (
  select v.*,
         (select array_agg(c.id) from contratos c
           where upper(regexp_replace(coalesce(c.numero_interno, ''), '[^A-Za-z0-9]', '', 'g')) like v.codigo || '%'
              or upper(regexp_replace(coalesce(c.numero_alterno, ''), '[^A-Za-z0-9]', '', 'g')) like v.codigo || '%') as ids
  from v
),
res as (
  select con.*,
         case when cardinality(ids) = 1 then ids[1] end as contrato_id,
         case when cardinality(ids) = 1 then
           case when pasivo then (select d.dictamen from contrato_dictamenes d where d.contrato_id = ids[1] and d.tipo = 'pasivo' order by d.dictamen limit 1)
                else coalesce((select c.dictamen_numero from contratos c where c.id = ids[1]),
                              (select d.dictamen from contrato_dictamenes d where d.contrato_id = ids[1] and d.tipo = 'principal' order by d.dictamen limit 1))
           end end as dictamen
  from con
),
ins as (
  insert into contrato_apoyos (contrato_id, dictamen, ui_destino, factura_txt, importe, fecha, estado, fecha_gasto, nota)
  select r.contrato_id, r.dictamen, r.ui_destino, r.factura_txt, r.importe, r.fecha_pago, 'gasto', r.fecha_pago,
         'Pagado por FINAT con presupuesto del HGZ 2 (1043) [APOYO-1043 CR ' || r.cr || ']'
  from res r
  where r.contrato_id is not null and r.dictamen is not null
    and not exists (select 1 from contrato_apoyos a where a.nota like '%[APOYO-1043 CR ' || r.cr || ']%')
  returning nota
)
select r.codigo, r.ui_destino, r.factura_txt, r.importe, r.dictamen,
       case when cardinality(r.ids) is null or cardinality(r.ids) = 0 then 'NO: no encontré el contrato'
            when cardinality(r.ids) > 1 then 'NO: hay ' || cardinality(r.ids) || ' contratos con ese número'
            when r.dictamen is null then 'NO: el contrato no tiene dictamen' || case when r.pasivo then ' de pasivo' else '' end
            when exists (select 1 from ins where ins.nota like '%' || r.cr || ']%') then 'registrado'
            else 'ya estaba' end as resultado
from res r
order by r.codigo, r.ui_destino, r.fecha_pago;
