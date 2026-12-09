-- =====================================================================
-- SIGAF · 090 · Rollup del devengo de víveres → ajustes_devengo
-- Fecha: 09/12/2026
--
-- FASE 2. El devengo capturado en devengo_viveres (producto × semana) se refleja
-- en el tablero de contratos y la cédula vía ajustes_devengo (origen='viveres').
--
-- Cada cambio en devengo_viveres recalcula el total BRUTO del mes del contrato y
-- reescribe su renglón en ajustes_devengo. El tablero ya NETA el devengo contra
-- lo facturado del mes (lib/contratos.js: max(0, devengo − facturado)), así que
-- al capturarse la factura, el devengo baja solo. No toca el devengo manual
-- (origen='captura'); solo administra sus propios renglones (origen='viveres').
--
-- SECURITY DEFINER: corre como dueño (bypassa RLS) para que un jefe de servicio
-- (Nutrición), que no es personal de Presupuesto, pueda disparar el rollup al
-- capturar. Idempotente. Correr en el SQL Editor de Supabase.
-- =====================================================================
create or replace function public.fn_rollup_devengo_viveres()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_total numeric;
begin
  -- cada bucket (contrato, año, mes) tocado por OLD y NEW (insert/update/delete)
  for r in
    select distinct contrato_id, anio, mes from (
      select NEW.contrato_id as contrato_id, NEW.anio as anio,
             extract(month from NEW.semana_inicio)::int as mes
      union all
      select OLD.contrato_id, OLD.anio, extract(month from OLD.semana_inicio)::int
    ) t
    where contrato_id is not null and anio is not null and mes is not null
  loop
    select coalesce(sum(costo), 0) into v_total
    from devengo_viveres
    where contrato_id = r.contrato_id and anio = r.anio
      and extract(month from semana_inicio)::int = r.mes;

    delete from ajustes_devengo
     where contrato_id = r.contrato_id and anio_presupuestal = r.anio
       and mes_presupuestal = r.mes and origen = 'viveres';

    if v_total > 0 then
      insert into ajustes_devengo (contrato_id, anio_presupuestal, mes_presupuestal, importe, origen, motivo)
      values (r.contrato_id, r.anio, r.mes, v_total, 'viveres', 'Devengo de víveres (captura de Nutrición)');
    end if;
  end loop;
  return null;
end $$;

drop trigger if exists trg_rollup_devengo_viveres on devengo_viveres;
create trigger trg_rollup_devengo_viveres
after insert or update or delete on devengo_viveres
for each row execute function public.fn_rollup_devengo_viveres();

-- Backfill: sincroniza lo que ya exista en devengo_viveres (por si se capturó antes del trigger)
delete from ajustes_devengo where origen = 'viveres';
insert into ajustes_devengo (contrato_id, anio_presupuestal, mes_presupuestal, importe, origen, motivo)
select contrato_id, anio, extract(month from semana_inicio)::int as mes, sum(costo), 'viveres',
       'Devengo de víveres (captura de Nutrición)'
from devengo_viveres
group by contrato_id, anio, extract(month from semana_inicio)
having sum(costo) > 0;

-- Verificación: devengo de víveres reflejado por contrato/mes
select c.numero_interno, a.anio_presupuestal, a.mes_presupuestal,
       to_char(a.importe,'FM999,999,999.00') as devengo
from ajustes_devengo a join contratos c on c.id = a.contrato_id
where a.origen = 'viveres'
order by c.numero_interno, a.mes_presupuestal;
