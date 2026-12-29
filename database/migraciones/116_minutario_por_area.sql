-- =====================================================================
-- SIGAF · Minutario POR ÁREA — cada área toma su folio de su propia serie
-- =====================================================================
-- Generaliza fn_minutario_tomar para aceptar el CÓDIGO (Centro de Costos) y el
-- PREFIJO del área. El consecutivo es por (año, código). Folio:
--   010102/{codigo}/{prefijo}####/{año}
-- Finanzas sigue igual por defecto: codigo=610200, prefijo=JF.
-- Los oficios que emiten los servicios usarán su propio código (su Centro de
-- Costos), con su propio consecutivo.
-- =====================================================================

alter table minutario add column if not exists codigo  text not null default '610200';
alter table minutario add column if not exists prefijo text not null default 'JF';

-- El consecutivo ahora es por (año, código): se quita el único viejo (año, folio_num).
alter table minutario drop constraint if exists minutario_anio_folio_num_key;
create unique index if not exists ux_minutario_anio_codigo_num on minutario (anio, codigo, folio_num);

-- Reemplaza la función por la versión por área (misma firma + p_codigo/p_prefijo al final).
drop function if exists public.fn_minutario_tomar(text, text, text, text, text, text, text);
create or replace function public.fn_minutario_tomar(
  p_oficina text, p_destinatario text, p_area text, p_asunto text,
  p_origen text default 'manual', p_referencia text default null, p_elaboro text default null,
  p_codigo text default '610200', p_prefijo text default 'JF'
) returns minutario
language plpgsql security definer set search_path = public as $$
declare v_anio int := extract(year from current_date)::int; v_n int; v_row minutario; v_cod text := coalesce(nullif(p_codigo, ''), '610200'); v_pre text := coalesce(nullif(p_prefijo, ''), 'JF');
begin
  if not public.fn_es_personal() then raise exception 'no autorizado'; end if;
  perform pg_advisory_xact_lock(hashtext('minutario:' || v_cod || ':' || v_anio::text));
  select coalesce(max(folio_num), 0) + 1 into v_n from minutario where anio = v_anio and codigo = v_cod;
  insert into minutario (anio, folio_num, folio, oficina, destinatario, area, asunto, origen, referencia, elaboro_nombre, codigo, prefijo)
  values (v_anio, v_n, '010102/' || v_cod || '/' || v_pre || lpad(v_n::text, 4, '0') || '/' || v_anio, p_oficina, p_destinatario, p_area, p_asunto, coalesce(p_origen, 'manual'), p_referencia, p_elaboro, v_cod, v_pre)
  returning * into v_row;
  return v_row;
end $$;
grant execute on function public.fn_minutario_tomar(text, text, text, text, text, text, text, text, text) to authenticated;
