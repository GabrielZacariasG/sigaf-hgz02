-- SIGAF · 109 · Dos apoyos dados al HGZ 1 (UI 010101) que FINAT ya pagó con presupuesto del HGZ 2. 28/12/2026
-- Fuente: 1043 (CR capturados por el HGZ 1). Importe = solo lo cargado a la UI 010102. Correrlo dos veces no duplica.
with v(cto, factura_txt, importe, fecha_pago, cr) as (values
  ('D6M0033', '(NOV) 10049', 68228.60::numeric, date '2026-12-16', '00481420'),
  ('S6M0030', '(SEP) 40669', 44856.16::numeric, date '2026-12-10', '00478907')
), ins as (
  insert into contrato_apoyos (contrato_id, dictamen, ui_destino, factura_txt, importe, fecha, estado, fecha_gasto, nota, tipo)
  select c.id, c.dictamen_numero, '010101', v.factura_txt, v.importe, v.fecha_pago, 'gasto', v.fecha_pago,
         'Pagado por FINAT con presupuesto del HGZ 2 (1043) [APOYO-1043 CR ' || v.cr || ']', 'dado'
    from v join contratos c on c.numero_interno = v.cto
   where c.dictamen_numero is not null
     and not exists (select 1 from contrato_apoyos a where a.nota like '%[APOYO-1043 CR ' || v.cr || ']%')
  returning contrato_id, nota
)
select v.cto as contrato, v.factura_txt as factura, v.importe, v.cr,
       case when exists (select 1 from ins where ins.nota like '%CR ' || v.cr || ']%') then 'REGISTRADO'
            when exists (select 1 from contrato_apoyos a where a.nota like '%[APOYO-1043 CR ' || v.cr || ']%') then 'ya estaba'
            else 'NO: revisar contrato o dictamen' end as resultado
  from v order by v.cto;
