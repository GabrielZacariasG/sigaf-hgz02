-- 102 · Escaneo (PDF) del reembolso enviado a OOAD
-- Permite adjuntar el PDF escaneado del paquete de reembolso ya enviado a pago y consultarlo en SIGAF.
-- El archivo vive en Supabase Storage (bucket privado 'reembolsos'); en ff_reembolsos solo guardamos la ruta.

alter table ff_reembolsos add column if not exists escaneo_path     text;
alter table ff_reembolsos add column if not exists escaneo_nombre   text;
alter table ff_reembolsos add column if not exists escaneo_subido_at timestamptz;

-- Bucket privado para los escaneos (solo PDF e imágenes).
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('reembolsos', 'reembolsos', false, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set allowed_mime_types = excluded.allowed_mime_types, public = false;

-- Solo el personal de SIGAF (fn_es_personal) sube, lee, reemplaza y borra objetos de este bucket.
drop policy if exists "reembolsos_escaneo_personal" on storage.objects;
create policy "reembolsos_escaneo_personal" on storage.objects
  for all
  using (bucket_id = 'reembolsos' and public.fn_es_personal())
  with check (bucket_id = 'reembolsos' and public.fn_es_personal());
