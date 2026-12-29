-- =====================================================================
-- SIGAF · Minutario — mejoras: folio con ceros (JF0001) + catálogo de destinatarios
-- =====================================================================
-- 1) El folio ahora lleva el consecutivo a 4 dígitos con ceros a la izquierda:
--    010102/610200/JF0001/{año} (en vez de JF1).
-- 2) Catálogo de destinatarios para UNIFICAR a quién va dirigido (que no haya
--    "Mtra. Farlyn", "Farlyn", "Far"…): al tomar folio se sugieren los que ya
--    existen (con su área), y si es nuevo se agrega al catálogo.
-- =====================================================================

-- 1) Función con ceros a la izquierda en el consecutivo.
create or replace function public.fn_minutario_tomar(
  p_oficina text, p_destinatario text, p_area text, p_asunto text,
  p_origen text default 'manual', p_referencia text default null, p_elaboro text default null
) returns minutario
language plpgsql security definer set search_path = public as $$
declare v_anio int := extract(year from current_date)::int; v_n int; v_row minutario;
begin
  if not public.fn_es_personal() then raise exception 'no autorizado'; end if;
  perform pg_advisory_xact_lock(hashtext('minutario:' || v_anio::text));
  select coalesce(max(folio_num), 0) + 1 into v_n from minutario where anio = v_anio;
  insert into minutario (anio, folio_num, folio, oficina, destinatario, area, asunto, origen, referencia, elaboro_nombre)
  values (v_anio, v_n, '010102/610200/JF' || lpad(v_n::text, 4, '0') || '/' || v_anio, p_oficina, p_destinatario, p_area, p_asunto, coalesce(p_origen, 'manual'), p_referencia, p_elaboro)
  returning * into v_row;
  return v_row;
end $$;

-- 2) Catálogos unificados: destinatarios y áreas/departamentos.
create table if not exists minutario_destinatarios (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  area       text,
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists ux_minutario_dest_nombre on minutario_destinatarios (lower(nombre));

create table if not exists minutario_areas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null,
  activo     boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists ux_minutario_area_nombre on minutario_areas (lower(nombre));

do $$
declare t text;
begin
  foreach t in array array['minutario_destinatarios', 'minutario_areas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_personal', t);
    execute format('create policy %I on %I for all using (public.fn_es_personal()) with check (public.fn_es_personal())', t || '_personal', t);
  end loop;
end $$;
