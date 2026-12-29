-- =====================================================================
-- SIGAF · Minutario por área — Centro de Costos de cada jefe de servicio
-- =====================================================================
-- Guarda el código (Centro de Costos) de cada jefe/servicio. Se captura en
-- Catálogos → Jefes de servicio eligiendo el área (del catálogo minutario_areas),
-- que trae su código. Los oficios de validación del servicio tomarán su folio
-- del minutario con ese código (010102/{codigo}/JF####/año).
-- =====================================================================

alter table jefes_servicio add column if not exists codigo text;
