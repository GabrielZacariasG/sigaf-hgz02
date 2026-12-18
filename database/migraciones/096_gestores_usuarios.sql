-- =====================================================================
-- SIGAF · 096 · Gestores de usuarios (quienes pueden dar de alta en /usuarios)
-- ---------------------------------------------------------------------
-- La pantalla /usuarios y su candado de servidor (app/api/usuarios/crear)
-- autorizan SOLO a usuarios cuyo renglon en la tabla `usuarios` tenga rol
-- 'jefe_presupuesto' o 'jefa_finanzas'.
--
-- La Jefa de Finanzas ya quedo sembrada en sigaf_cuentas_nuevas.sql
-- (99013207@hgz02.sigaf.mx -> 'jefa_finanzas'). Este script asegura que el
-- Jefe de Presupuesto tambien tenga su renglon con el rol correcto.
-- Correr en Supabase -> SQL Editor. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) DIAGNOSTICO: quien existe hoy y con que rol.
--    Si ya apareces con rol 'jefe_presupuesto', NO necesitas el paso 2.
-- ---------------------------------------------------------------------
select u.email, us.nombre, us.rol, us.activo
from auth.users u
left join usuarios us on us.auth_id = u.id
order by us.rol nulls first, u.email;

-- ---------------------------------------------------------------------
-- 2) ALTA / CORRECCION del Jefe de Presupuesto.
--    >>> Reemplaza  EMAIL_DEL_JEFE  por el correo con el que TU inicias
--        sesion en SIGAF (tu  matricula@hgz02.sigaf.mx  o tu correo real).
--    Enlaza por correo, no necesitas copiar ningun UUID.
-- ---------------------------------------------------------------------
insert into usuarios (auth_id, nombre, rol)
select u.id, 'L.A.E. GABRIEL ALEJANDRO ZACARIAS GIRON', 'jefe_presupuesto'::rol_usuario
from auth.users u
where lower(u.email) = lower('EMAIL_DEL_JEFE')
on conflict (auth_id) do update
  set rol = excluded.rol, nombre = excluded.nombre, activo = true;

-- ---------------------------------------------------------------------
-- 3) VERIFICACION: deben salir TU y TU JEFA como gestores.
-- ---------------------------------------------------------------------
select u.email, us.nombre, us.rol
from usuarios us
join auth.users u on u.id = us.auth_id
where us.rol in ('jefe_presupuesto', 'jefa_finanzas')
order by us.rol;
