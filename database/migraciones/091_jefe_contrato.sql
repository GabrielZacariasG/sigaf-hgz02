-- =====================================================================
-- SIGAF · 091 · Asignación por CONTRATO (dividir bandejas de proveedores compartidos)
-- Fecha: 09/12/2026
--
-- Problema: la asignación jefe↔proveedor (jefe_proveedor) es muy gruesa. Cuando un
-- proveedor atiende a varios servicios, TODOS esos jefes ven TODOS sus contratos.
-- Solución: jefe_contrato (jefe↔contrato). Regla de visibilidad:
--   · Si un contrato aparece en jefe_contrato → SOLO lo ven los jefes ahí listados.
--   · Si NO aparece → sigue la regla por proveedor (jefe_proveedor), como hoy.
-- Así solo dividimos los contratos compartidos; el resto queda igual (compartido).
--
-- División acordada (09/12/2026):
--   BIODIST  · banco de sangre      → Laboratorio (Hugo Álvarez)
--   BIODIST  · osteosíntesis/endop. → Traumatología TYO (Adrián Martell)
--   PROMOTORA· cirugía (cateterismo/angio/oftalmo) S5M0009, S6M0012 → Cirugía (Roberto Díaz)
--   Promotora mixtos de imagen+especialidad (S6M0005/0047/0115, S6M0010/0046, S5M0007/0008)
--     e ISSEA S7M0163 → SE QUEDAN COMPARTIDOS (no se dividen).
-- Idempotente. Correr en el SQL Editor de Supabase.
-- =====================================================================
create table if not exists jefe_contrato (
  jefe_id     uuid not null references jefes_servicio(id) on delete cascade,
  contrato_id uuid not null references contratos(id) on delete cascade,
  nota        text,
  creado_por  uuid default auth.uid(),
  creado_at   timestamptz not null default now(),
  primary key (jefe_id, contrato_id)
);
alter table jefe_contrato enable row level security;
drop policy if exists jc_read  on jefe_contrato;
create policy jc_read  on jefe_contrato for select using (auth.uid() is not null);
drop policy if exists jc_write on jefe_contrato;
create policy jc_write on jefe_contrato for all using (public.fn_es_admin()) with check (public.fn_es_admin());

-- BIODIST · banco de sangre → Laboratorio (Hugo)
insert into jefe_contrato (jefe_id, contrato_id, nota)
select j.id, c.id, 'BIODIST banco de sangre'
from jefes_servicio j, contratos c
where j.activo and j.jefatura ilike '%Laboratorio%'
  and c.numero_interno in ('050GYR032N06426-130-00','050GYR032N13625-179-00','050GYR032N13625-179-01','988T0823-036')
on conflict do nothing;

-- BIODIST · osteosíntesis/endoprótesis → Traumatología (TYO · Adrián)
insert into jefe_contrato (jefe_id, contrato_id, nota)
select j.id, c.id, 'BIODIST osteosíntesis/endoprótesis'
from jefes_servicio j, contratos c
where j.activo and j.jefatura ilike '%TYO%'
  and c.numero_interno in ('050GYR032T00126-016-00','050GYR032T00425-002-00','050GYR032T07726-135-00',
                           '050GYR032T08425-098-00','050GYR032T10126-168-00','050GYR032T10425-121-00',
                           '050GYR032T14024-433-00','050GYR032T14225-187-00')
on conflict do nothing;

-- PROMOTORA · cirugía (cateterismos/angio/oftalmo) → Cirugía (Roberto)
insert into jefe_contrato (jefe_id, contrato_id, nota)
select j.id, c.id, 'Promotora cirugía'
from jefes_servicio j, contratos c
where j.activo and j.jefatura ilike '%Cirug%'
  and c.numero_interno in ('S5M0009','S6M0012')
on conflict do nothing;

-- Verificación: qué contratos quedaron divididos y a quién
select j.nombre as jefe, j.jefatura, c.numero_interno, jc.nota
from jefe_contrato jc
join jefes_servicio j on j.id = jc.jefe_id
join contratos c on c.id = jc.contrato_id
order by j.jefatura, c.numero_interno;
