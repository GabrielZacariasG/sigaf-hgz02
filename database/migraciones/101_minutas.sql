-- 101 · Minutas de la reunión "Programación y Presupuestación"
-- Guarda el consecutivo de minuta y los acuerdos, para arrastrar los del mes anterior al generar la siguiente.
-- Solo personal de SIGAF (fn_es_personal) lee y escribe, como el resto de los módulos internos.

create table if not exists minutas (
  id              uuid primary key default gen_random_uuid(),
  numero          int  not null,                 -- consecutivo (10°, 11°, …)
  fecha           date not null,
  hora_inicio     text,
  hora_fin        text,
  responsable     text,                           -- responsable de la coordinación
  presidente      text,                           -- firma "Aprobó"
  elaboro         text,                           -- firma "Elaboró"
  cumplidos       int,                            -- acuerdos cumplidos (del periodo anterior)
  porcentaje      text,                           -- % de cumplimiento (texto, p. ej. "90%")
  corte_fecha     date,                           -- foto de la dispo usada para las cifras
  creado_por      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);

create table if not exists minuta_acuerdos (
  id                 uuid primary key default gen_random_uuid(),
  minuta_id          uuid references minutas(id) on delete cascade,
  orden              int,
  acuerdo            text,
  responsable        text,
  fecha_cumplimiento text,
  seguimiento        text,
  cumplido           boolean not null default false
);

create index if not exists idx_minuta_acuerdos_minuta on minuta_acuerdos (minuta_id, orden);
create index if not exists idx_minutas_numero on minutas (numero desc);

do $$
declare t text;
begin
  foreach t in array array['minutas', 'minuta_acuerdos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_personal', t);
    execute format('create policy %I on %I for all using (public.fn_es_personal()) with check (public.fn_es_personal())', t || '_personal', t);
  end loop;
end $$;
