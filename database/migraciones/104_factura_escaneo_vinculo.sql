-- 104 · Escaneo de la factura por VÍNCULO (OneDrive/SharePoint) en lugar de archivo subido
--
-- Para no llenar el almacenamiento de SIGAF, la factura escaneada ya no se sube al sistema:
-- se guarda solo el VÍNCULO al archivo en OneDrive/SharePoint del IMSS. El PDF vive allá
-- (espacio institucional, sin tope práctico) y SIGAF guarda nada más la liga para consultarla.
--
-- Reutiliza la tabla factura_adjuntos de la migración 103:
--   · se agrega la columna 'url' (el vínculo de OneDrive).
--   · 'path' deja de ser obligatorio (los registros por vínculo no tienen archivo en el bucket).
-- El bucket 'facturas' de la 103 queda sin uso (no estorba); no se borra por si acaso.
alter table factura_adjuntos add column if not exists url text;
alter table factura_adjuntos alter column path drop not null;
