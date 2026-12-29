-- =====================================================================
-- SIGAF · Minutario — Centro de Costos por área (para el minutario por área)
-- =====================================================================
-- Agrega el código (Centro de Costos) a cada área del catálogo. Sirve para el
-- minutario POR ÁREA (cada servicio tiene su propio código de folio).
-- El catálogo de destinatarios y áreas de HGZ 2 se SIEMBRA desde el directorio
-- de personal DIRECTO en la base (no en el repo: son datos personales).
-- =====================================================================

alter table minutario_areas add column if not exists codigo text;
