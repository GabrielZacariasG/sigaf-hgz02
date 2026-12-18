-- =====================================================================
-- SIGAF · 097 · Nuevo rol: Técnico en Información Contable
-- ---------------------------------------------------------------------
-- Agrega el valor 'tecnico_info_contable' al enum rol_usuario para poder
-- dar de alta ese perfil desde la pantalla /usuarios. Tiene acceso completo
-- (como Presupuesto/Finanzas) pero NO puede crear usuarios.
-- Correr en Supabase -> SQL Editor. Idempotente.
-- =====================================================================

alter type rol_usuario add value if not exists 'tecnico_info_contable';

-- Verificación (deben aparecer los 4 valores):
select unnest(enum_range(null::rol_usuario)) as roles_disponibles;
