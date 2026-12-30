-- =====================================================================
-- SIGAF · Minutario — acuse del oficio (archivo en Cloudflare R2)
-- =====================================================================
-- Cada folio puede tener su ACUSE (el oficio ya firmado/sellado de recibido)
-- subido a R2 y ligado al folio. En la BD solo guardamos la "llave" (ruta en
-- el bucket), el nombre original y la fecha en que se marcó recibido. El
-- archivo vive en R2 (bucket privado); SIGAF lo sube/ve con una ruta de
-- servidor que firma URLs temporales. No ocupa espacio en Supabase.
-- =====================================================================

alter table minutario add column if not exists acuse_key    text;         -- ruta del archivo en R2 (p.ej. acuses/<id>-<archivo>.pdf)
alter table minutario add column if not exists acuse_nombre text;         -- nombre original del archivo
alter table minutario add column if not exists acuse_fecha  timestamptz;  -- cuándo se subió/marcó el acuse
