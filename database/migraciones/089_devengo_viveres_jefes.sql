-- =====================================================================
-- SIGAF · 089 · Devengo de víveres — acceso para jefes de servicio
-- Fecha: 09/12/2026
--
-- La jefa de Nutrición entra como JEFE DE SERVICIO (fn_es_validador), no como
-- personal de Presupuesto. Para que capture su devengo desde su propia bandeja,
-- se amplía la RLS de devengo_viveres: leer y escribir también para validadores
-- (jefes de servicio / administradores activos), igual que validaciones_servicio.
-- Idempotente. Correr en el SQL Editor de Supabase.
-- =====================================================================
drop policy if exists dv_read  on devengo_viveres;
create policy dv_read  on devengo_viveres for select
  using (public.fn_es_personal() or public.fn_es_validador());

drop policy if exists dv_write on devengo_viveres;
create policy dv_write on devengo_viveres for all
  using (public.fn_es_personal() or public.fn_es_validador())
  with check (public.fn_es_personal() or public.fn_es_validador());

select policyname, cmd from pg_policies where tablename = 'devengo_viveres' order by policyname;
