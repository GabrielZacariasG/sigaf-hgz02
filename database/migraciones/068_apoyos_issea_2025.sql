-- =====================================================================
-- SIGAF · 068 · Apoyos ISSEA: 4 facturas de 2025 que FINAT pagó en 2026 con presupuesto del HGZ 2
-- Fecha: 18/11/2026 · El ISSEA (S7M0163) no tiene dictamen de pasivo; FINAT las descontó del 0000123587-2026,
-- así que Gabriel decidió ligarlas a ese dictamen. Completa la 067. Se puede correr dos veces.
-- =====================================================================
with v(ui_destino, factura_txt, importe, fecha_pago, cr) as (values
  ('010101', '(2025) SP1629',  21655.00, date '2026-04-28', '00457993'),
  ('010101', '(2025) 1595',    39760.00, date '2026-05-05', '00458952'),
  ('010103', '(2025) SP 1606',  9230.00, date '2026-07-06', '00464568'),
  ('010103', '(2025) SP 1596',  9940.00, date '2026-07-06', '00464567')
),
c as (
  select array_agg(id) as ids from contratos
  where upper(regexp_replace(coalesce(numero_interno, ''), '[^A-Za-z0-9]', '', 'g')) like 'S7M0163%'
     or upper(regexp_replace(coalesce(numero_alterno, ''), '[^A-Za-z0-9]', '', 'g')) like 'S7M0163%'
),
ins as (
  insert into contrato_apoyos (contrato_id, dictamen, ui_destino, factura_txt, importe, fecha, estado, fecha_gasto, nota)
  select c.ids[1], '0000123587-2026', v.ui_destino, v.factura_txt, v.importe, v.fecha_pago, 'gasto', v.fecha_pago,
         'Factura 2025 pagada por FINAT con el dictamen 2026 (no hay pasivo del ISSEA) [APOYO-1043 CR ' || v.cr || ']'
  from v, c
  where cardinality(c.ids) = 1
    and not exists (select 1 from contrato_apoyos a where a.nota like '%[APOYO-1043 CR ' || v.cr || ']%')
  returning nota
)
select v.factura_txt, v.ui_destino, v.importe,
       case when (select cardinality(ids) from c) is distinct from 1 then 'NO: contrato S7M0163 no encontrado o repetido'
            when exists (select 1 from ins where ins.nota like '%' || v.cr || ']%') then 'registrado'
            else 'ya estaba' end as resultado
from v order by v.fecha_pago;
