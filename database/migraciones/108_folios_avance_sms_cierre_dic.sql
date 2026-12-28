-- 108 · Folios de subrogados al dia con el Avance SMS "CIERRE DICIEMBRE 2026" (Excel del 23/12/2026)
-- Correr DESPUES de la carga del Avance hecha el 28/12/2026 (3,045 folios). No borra nada: cancela duplicados, liga y agrega.
-- Guarda como estaban los renglones en subrogados_folios_resp_108. Si los totales no cuadran, se deshace todo.
begin;

create table if not exists subrogados_folios_resp_108 (
  clave text primary key, contrato_id uuid, cancelado boolean, factura_id uuid, factura_txt text, motivo text, guardado_at timestamptz default now());
alter table subrogados_folios_resp_108 enable row level security;

create temp table t108_c on commit drop as
select id, numero_interno as sai from contratos where numero_interno in ('S6M0040','S6M0041','S6M0042','S6M0043','S6M0047','S6M0049','S6M0115');

-- Renglones que se cancelan, con su motivo
create temp table t108_x on commit drop as
-- a) Version vieja de un folio que el Avance del 28/12 volvio a traer con otro texto
select f.clave, 'Duplicado: lo reemplaza el Avance SMS del 23/12/2026' as nota
from subrogados_folios f join t108_c c on c.id = f.contrato_id
where f.origen = 'avance_sms' and f.actualizado_at < '2026-12-28' and not f.cancelado
union
-- b) S6M0115: cancelados en el Excel, o que ya no estan ni en el Excel ni en CD_SMS
select f.clave, 'Cancelado segun Avance SMS del 23/12/2026'
from subrogados_folios f join t108_c c on c.id = f.contrato_id and c.sai = 'S6M0115'
where f.origen = 'cd_sms' and f.folio in (
    '1781/2026','1782/2026','1783/2026','1784/2026','1787/2026','1792/2026','1808/2026','1809/2026','1810/2026','1811/2026',
    '1812/2026','1814/2026','1816/2026','1819/2026','1820/2026','1822/2026','1823/2026','1824/2026','1825/2026','1827/2026',
    '1829/2026','1830/2026','1831/2026','1832/2026','1833/2026','1845/2026','1852/2026','1853/2026','1861/2026','1863/2026',
    '1762/2026','1766/2026','1767/2026','1828/2026','1848/2026','1849/2026','1855/2026')
union
-- c) S6M0115: ya facturados en el contrato anterior S6M0047 (86546 y 86552)
select f.clave, 'Duplicado: facturado en S6M0047'
from subrogados_folios f join t108_c c on c.id = f.contrato_id and c.sai = 'S6M0115'
where f.origen = 'cd_sms' and f.folio in ('1679/2026','1942/2026')
union
-- d) S6M0040: la dosimetria ya viene en el Avance como renglon mensual sin folio
select f.clave, 'Duplicado: ya viene en el Avance SMS sin folio'
from subrogados_folios f join t108_c c on c.id = f.contrato_id and c.sai = 'S6M0040'
where f.origen = 'cd_sms' and f.folio in ('1451/2026','1592/2026','1593/2026','1740/2026')
union
-- e) S6M0049: el traslado 1745/2026 viene dos veces en el Excel
select f.clave, 'Duplicado: el mismo folio viene dos veces en el Avance SMS'
from subrogados_folios f join t108_c c on c.id = f.contrato_id and c.sai = 'S6M0049'
where f.folio = '1745/2026' and f.origen = 'avance_sms' and f.estudio like '%+ 1218%'
union
-- f) S6M0047: 1618/2026 ya no esta ni en el Excel ni en CD_SMS, y no cabe en la factura 86552
select f.clave, 'Cancelado: no esta en el Avance SMS ni en CD_SMS'
from subrogados_folios f join t108_c c on c.id = f.contrato_id and c.sai = 'S6M0047'
where f.origen = 'cd_sms' and f.folio = '1618/2026';

insert into subrogados_folios_resp_108 (clave, contrato_id, cancelado, factura_id, factura_txt, motivo)
select f.clave, f.contrato_id, f.cancelado, f.factura_id, f.factura_txt, f.motivo
from subrogados_folios f
where f.clave in (select clave from t108_x)
   or (f.origen = 'cd_sms' and f.folio in ('1656/2026','1662/2026','1683/2026','1701/2026','1737/2026','1738/2026','1741/2026','1949/2026'))
on conflict (clave) do nothing;

update subrogados_folios f
set cancelado = true, factura_id = null, factura_txt = null, motivo = x.nota, actualizado_at = now()
from t108_x x where x.clave = f.clave;

-- S6M0115: dos folios que el Excel ya pasa al contrato nuevo
update subrogados_folios f
set contrato_id = (select id from t108_c where sai = 'S6M0115'), contrato_txt = 'S6M0115', actualizado_at = now()
where f.origen = 'cd_sms' and f.contrato_id = (select id from t108_c where sai = 'S6M0047')
  and (f.folio = '1701/2026' or (f.folio = '1656/2026' and f.estudio ilike 'ECOCARDIOGRAMA%'));

-- S6M0115: folios de la factura B-086556 ($30,276.00)
update subrogados_folios f
set factura_id = fa.id, ligado_at = coalesce(f.ligado_at, now()), actualizado_at = now()
from facturas fa
where fa.folio_proveedor = 'B-086556' and not fa.anulada and fa.contrato_id = (select id from t108_c where sai = 'S6M0115')
  and f.contrato_id = fa.contrato_id and f.origen = 'cd_sms'
  and f.folio in ('1662/2026','1683/2026','1701/2026','1737/2026','1738/2026','1741/2026','1949/2026');

-- S6M0115: folios del Excel que SIGAF no tenia (sin datos del paciente)
insert into subrogados_folios (clave, folio, fecha, anio, mes, contrato_id, contrato_txt, estudio, cantidad, importe, cancelado, origen, hoja)
select v.clave, v.folio, v.fecha::date, 2026, v.mes, (select id from t108_c where sai = 'S6M0115'), 'S6M0115', v.estudio, v.cantidad, v.importe, false, 'cd_sms', 'PROMOTORA (3)'
from (values
  ('1646/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1646/2026', '2026-12-08', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1648/2026|HOLTER|1', '1648/2026', '2026-12-11', 12, 'HOLTER', 1, 2262),
  ('1718/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1718/2026', '2026-12-08', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1894/2026|HOLTER|1', '1894/2026', '2026-12-14', 12, 'HOLTER', 1, 2262),
  ('1898/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1898/2026', '2026-12-14', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1903/2026|ENDOSCOPIAS ALTAS PORTATIL CON ANESTESIA ADULTO Y PEDIATRICO|1', '1903/2026', '2026-12-14', 12, 'ENDOSCOPIAS ALTAS PORTATIL CON ANESTESIA ADULTO Y PEDIATRICO', 1, 580),
  ('1906/2026|ENDOSCOPIAS ALTAS PORTATIL CON ANESTESIA ADULTO Y PEDIATRICO CON TOMA DE BIOPSIA|1', '1906/2026', '2026-12-14', 12, 'ENDOSCOPIAS ALTAS PORTATIL CON ANESTESIA ADULTO Y PEDIATRICO CON TOMA DE BIOPSIA', 1, 580),
  ('1945/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1945/2026', '2026-12-16', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1964/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1964/2026', '2026-12-21', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1966/2026|HOLTER|1', '1966/2026', '2026-12-21', 12, 'HOLTER', 1, 2262),
  ('1967/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1967/2026', '2026-12-21', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1968/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1968/2026', '2026-12-21', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1969/2026|ECOCARDIOGRAMA CON DOBUTAMINA|1', '1969/2026', '2026-12-22', 12, 'ECOCARDIOGRAMA CON DOBUTAMINA', 1, 5568),
  ('1971/2026|ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)|1', '1971/2026', '2026-12-22', 12, 'ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1, 1914),
  ('1972/2026|HOLTER|1', '1972/2026', '2026-12-23', 12, 'HOLTER', 1, 2262),
  ('SIN FOLIO S6M0115 12/2026 CPRE 1|CPRE SIMPLE CON ASISTENCIA DE ANESTESIA|1', 'SIN FOLIO S6M0115 12/2026 CPRE 1', null, 12, 'CPRE SIMPLE CON ASISTENCIA DE ANESTESIA', 1, 22040),
  ('SIN FOLIO S6M0115 12/2026 CPRE 2|CPRE SIMPLE CON ASISTENCIA DE ANESTESIA|1', 'SIN FOLIO S6M0115 12/2026 CPRE 2', null, 12, 'CPRE SIMPLE CON ASISTENCIA DE ANESTESIA', 1, 22040),
  ('SIN FOLIO S6M0115 12/2026 CPRE 3|CPRE SIMPLE CON ASISTENCIA DE ANESTESIA|1', 'SIN FOLIO S6M0115 12/2026 CPRE 3', null, 12, 'CPRE SIMPLE CON ASISTENCIA DE ANESTESIA', 1, 22040)
) as v(clave, folio, fecha, mes, estudio, cantidad, importe)
on conflict (clave) do nothing;

-- Totales por contrato con la misma regla de SIGAF (si el folio viene en el Avance, la copia de CD_SMS no cuenta)
create temp table t108_t on commit drop as
select c.sai,
  coalesce(sum(f.importe) filter (where f.factura_id is not null or f.factura_txt is not null), 0) as facturado,
  coalesce(sum(f.importe) filter (where f.factura_id is null and f.factura_txt is null and not f.cancelado), 0) as devengo
from t108_c c join subrogados_folios f on f.contrato_id = c.id
where f.origen <> 'cd_sms' or not exists (
  select 1 from subrogados_folios a where a.contrato_id = f.contrato_id and a.origen = 'avance_sms'
    and regexp_replace(upper(a.folio), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(f.folio), '[^A-Z0-9]', '', 'g'))
group by c.sai;

do $$
declare r record;
begin
  for r in
    select e.sai, e.fac, e.dev, t.facturado, t.devengo
    from (values ('S6M0040', 63926.40, 7273.20), ('S6M0041', 182700.00, 0), ('S6M0042', 301374.96, 0), ('S6M0043', 382407.12, 9204.60),
                 ('S6M0047', 8693993.52, 6728.00), ('S6M0049', 270813.17, 6568.67), ('S6M0115', 30276.00, 824655.60)) as e(sai, fac, dev)
    left join t108_t t on t.sai = e.sai
  loop
    if r.facturado is null or abs(r.facturado - r.fac) > 1 or abs(r.devengo - r.dev) > 1 then
      raise exception 'No cuadra %: facturado % (esperado %), devengo % (esperado %). No se guardo nada.', r.sai, r.facturado, r.fac, r.devengo, r.dev;
    end if;
  end loop;
end $$;

commit;

-- Deben salir 7 contratos; S6M0115 con devengo 824,655.60
select c.numero_interno,
  sum(f.importe) filter (where f.factura_id is not null or f.factura_txt is not null) as facturado,
  sum(f.importe) filter (where f.factura_id is null and f.factura_txt is null and not f.cancelado) as devengo
from contratos c join subrogados_folios f on f.contrato_id = c.id
where c.numero_interno in ('S6M0040','S6M0041','S6M0042','S6M0043','S6M0047','S6M0049','S6M0115')
  and (f.origen <> 'cd_sms' or not exists (select 1 from subrogados_folios a where a.contrato_id = f.contrato_id and a.origen = 'avance_sms'
    and regexp_replace(upper(a.folio), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(f.folio), '[^A-Z0-9]', '', 'g')))
group by 1 order by 1;
