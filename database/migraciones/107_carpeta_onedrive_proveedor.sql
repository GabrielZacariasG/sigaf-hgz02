-- =====================================================================
-- SIGAF · Carpeta de OneDrive por proveedor (factura escaneada, opción "abrir carpeta")
-- =====================================================================
-- En lugar de pegar la liga de cada PDF, cada proveedor tiene UNA carpeta en
-- OneDrive/SharePoint del IMSS. Desde cada factura, SIGAF abre esa carpeta
-- (para subir el PDF o para consultarlo); el usuario busca el archivo por el
-- folio. SIGAF no guarda nada por factura: solo la liga de la carpeta aquí.
--
-- Captura la liga en: Catálogos → Proveedores → columna "Carpeta de OneDrive".
-- =====================================================================

alter table proveedores add column if not exists carpeta_onedrive text;

comment on column proveedores.carpeta_onedrive is
  'Liga de la carpeta de OneDrive/SharePoint del proveedor donde se suben y consultan sus facturas escaneadas. SIGAF abre esta carpeta desde cada factura (no guarda la liga de cada PDF).';
