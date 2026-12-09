-- =====================================================================
-- SIGAF · 088 · Devengo de víveres (captura de Nutrición, producto × semana)
-- Fecha: 09/12/2026
--
-- Cada entrega de un producto del contrato en una semana es devengo:
--   · sin factura  → DEVENGO (recibido, aún no se cobra)
--   · con factura  → FACTURADO (factura_id = la factura de SIGAF que lo cobra)
-- El precio se toma del catálogo (contrato_servicios) y se CONGELA al capturar.
-- costo = cantidad × precio_unitario (columna generada).
-- Rollup: el devengo PENDIENTE (factura_id null) por contrato×mes se refleja en el
-- tablero/cédula vía ajustes_devengo (se sincroniza en una fase posterior).
--
-- Arranca con los contratos nuevos (vigencia desde 17-nov): D6M0113 (víveres) y
-- D6M0114 (leches), que ya tienen catálogo con precios y grupos.
-- Idempotente. Correr en el SQL Editor de Supabase. Al final muestra 0 renglones.
-- =====================================================================
create table if not exists devengo_viveres (
  id              uuid primary key default gen_random_uuid(),
  contrato_id     uuid not null references contratos(id) on delete cascade,
  servicio_id     uuid not null references contrato_servicios(id) on delete cascade,
  anio            int  not null,
  semana_inicio   date not null,                 -- inicio del periodo (lunes de la semana)
  semana_fin      date not null,                 -- fin del periodo
  es_nd15         boolean not null default false,-- entrega de quincena (ND15 del Excel)
  cantidad        numeric(14,3) not null default 0 check (cantidad >= 0),
  precio_unitario numeric(14,4) not null,         -- congelado del catálogo al capturar
  costo           numeric(18,4) generated always as (cantidad * precio_unitario) stored,
  factura_id      uuid references facturas(id) on delete set null,  -- null = devengo pendiente
  nota            text,
  capturado_por   uuid default auth.uid(),
  actualizado_at  timestamptz not null default now(),
  -- una cantidad por producto, por semana y por tipo (semana / ND15): permite editar sin duplicar
  unique (contrato_id, servicio_id, semana_inicio, es_nd15)
);
create index if not exists idx_devviv_contrato on devengo_viveres (contrato_id, anio, semana_inicio);
create index if not exists idx_devviv_servicio on devengo_viveres (servicio_id);
create index if not exists idx_devviv_factura  on devengo_viveres (factura_id);

-- Permisos: igual que subrogados_folios (solo personal de SIGAF). Si Nutrición
-- tendrá su propio rol, se ajusta aquí después.
alter table devengo_viveres enable row level security;
drop policy if exists dv_read  on devengo_viveres;
create policy dv_read  on devengo_viveres for select using (public.fn_es_personal());
drop policy if exists dv_write on devengo_viveres;
create policy dv_write on devengo_viveres for all using (public.fn_es_personal()) with check (public.fn_es_personal());

-- Vista de apoyo: devengo PENDIENTE de facturar por contrato × mes (para el rollup y reportes)
create or replace view devengo_viveres_mensual as
select contrato_id,
       anio,
       extract(month from semana_inicio)::int as mes,
       sum(costo) as devengo_pendiente
from devengo_viveres
where factura_id is null
group by contrato_id, anio, extract(month from semana_inicio);

select 'devengo_viveres' as tabla, count(*) as renglones from devengo_viveres;
