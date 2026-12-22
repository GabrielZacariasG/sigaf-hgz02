-- 103 · Escaneo (PDF) de la factura
-- Las áreas que capturan facturas (menos Compra Emergente) escanean la factura y la adjuntan en SIGAF
-- para consultarla después. El archivo vive en Supabase Storage (bucket privado 'facturas');
-- el vínculo con la factura se guarda en la tabla factura_adjuntos (una por factura).

create table if not exists factura_adjuntos (
  id          uuid primary key default gen_random_uuid(),
  factura_id  uuid not null unique references facturas(id) on delete cascade,
  path        text not null,          -- ruta del objeto en el bucket 'facturas'
  nombre      text,                   -- nombre original del archivo
  subido_por  uuid default auth.uid(),
  subido_at   timestamptz not null default now()
);
create index if not exists idx_factura_adjuntos_factura on factura_adjuntos (factura_id);

alter table factura_adjuntos enable row level security;
drop policy if exists factura_adjuntos_personal on factura_adjuntos;
create policy factura_adjuntos_personal on factura_adjuntos for all
  using (public.fn_es_personal()) with check (public.fn_es_personal());

-- Bucket privado para los escaneos de facturas (solo PDF e imágenes).
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('facturas', 'facturas', false, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set allowed_mime_types = excluded.allowed_mime_types, public = false;

drop policy if exists "facturas_escaneo_personal" on storage.objects;
create policy "facturas_escaneo_personal" on storage.objects
  for all
  using (bucket_id = 'facturas' and public.fn_es_personal())
  with check (bucket_id = 'facturas' and public.fn_es_personal());
