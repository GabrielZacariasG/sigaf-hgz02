-- =====================================================================
-- SIGAF · Minutario (correspondencia) — fuente única de folios de oficios
-- =====================================================================
-- Un solo consecutivo por AÑO para todos los oficios: 010102/610200/JF{N}/{año}.
-- Se "toma" un folio (manual desde el menú, o automático al generar un oficio
-- en SIGAF: devolución de pliego, reembolso, envío a pago, etc.). La función
-- fn_minutario_tomar asigna el siguiente número de forma atómica y registra
-- el oficio. Solo personal (fn_es_personal) lee/escribe.
-- =====================================================================

create table if not exists minutario (
  id             uuid primary key default gen_random_uuid(),
  anio           int  not null,
  folio_num      int  not null,                 -- consecutivo del año
  folio          text not null,                 -- 010102/610200/JF{N}/{año}
  fecha          date not null default current_date,
  oficina        text,                          -- Presupuesto / Contabilidad / Departamento
  destinatario   text,
  area           text,                          -- área del destinatario
  asunto         text,
  origen         text not null default 'manual',-- manual | devolucion_pliego | reembolso | envio_pago | ...
  referencia     text,                          -- folio del pliego/factura, etc.
  elaboro_nombre text,
  creado_por     uuid default auth.uid(),
  created_at     timestamptz not null default now(),
  unique (anio, folio_num)
);
create index if not exists idx_minutario_anio_num on minutario (anio, folio_num desc);
create index if not exists idx_minutario_dest on minutario (lower(destinatario));

alter table minutario enable row level security;
drop policy if exists minutario_personal on minutario;
create policy minutario_personal on minutario for all using (public.fn_es_personal()) with check (public.fn_es_personal());

-- Toma el siguiente folio del año en curso (atómico con advisory lock) y registra el oficio.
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
  values (v_anio, v_n, '010102/610200/JF' || v_n || '/' || v_anio, p_oficina, p_destinatario, p_area, p_asunto, coalesce(p_origen, 'manual'), p_referencia, p_elaboro)
  returning * into v_row;
  return v_row;
end $$;

grant execute on function public.fn_minutario_tomar(text, text, text, text, text, text, text) to authenticated;
