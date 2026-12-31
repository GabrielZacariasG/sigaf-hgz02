-- =====================================================================
-- SIGAF · 119 · Nuevo rol: Jefa de la Oficina de Contabilidad
-- ---------------------------------------------------------------------
-- Agrega el valor 'jefa_contabilidad' al enum rol_usuario para poder dar
-- de alta ese perfil desde la pantalla /usuarios.
--
-- Perfil "solo consulta" (menú recortado en la app: cédula, contratos,
-- pasivo, devengo, dictámenes, fondo fijo, seguimiento de facturas) + el
-- Minutario, que sí usa (toma folios).
--
-- NOTA: este rol es la SEMILLA del área de Contabilidad. Hoy SIGAF está
-- hecho para Presupuesto; el candado estricto de "solo lectura" a nivel de
-- base de datos (que no pueda ESCRIBIR en ningún módulo salvo Minutario) se
-- hará en una migración aparte (Fase 2), porque toca una regla compartida
-- por todos los usuarios (fn_es_personal) y conviene hacerlo con cuidado.
--
-- Correr en Supabase -> SQL Editor. Idempotente.
-- =====================================================================

alter type rol_usuario add value if not exists 'jefa_contabilidad';

-- Verificación (deben aparecer los 5 valores):
select unnest(enum_range(null::rol_usuario)) as roles_disponibles;
