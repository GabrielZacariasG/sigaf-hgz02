-- =====================================================================
-- SIGAF · Columna 'grupo' en contrato_servicios
--   Permite agrupar los conceptos de un contrato (p. ej. las partidas del
--   contrato de víveres D6M0113: Abarrotes, Carnes, Frutas y Verduras,
--   Derivados Lácteos, Varios) para filtrar en la captura de facturas.
--   Nullable: los contratos que no usan grupos quedan con grupo = NULL y la
--   captura se comporta igual que antes.
-- Idempotente. Correr en el SQL Editor de Supabase (antes de recargar los
-- conceptos de D6M0113 con sigaf_d6m0113_conceptos.sql).
-- =====================================================================
alter table contrato_servicios add column if not exists grupo text;

create index if not exists idx_contrato_servicios_grupo
  on contrato_servicios (contrato_id, grupo);
