-- =====================================================================
-- SIGAF · 120 · Emisión de oficios ATÓMICA (folio + registro en una sola op)
-- ---------------------------------------------------------------------
-- BUG: al generar un oficio desde Seguimiento, la app (1) tomaba el folio del
-- minutario y (2) insertaba el oficio en la tabla `oficios`. Si el paso (2)
-- fallaba, el folio ya había quedado tomado en el minutario (huérfano, visible
-- en la bandeja) pero el oficio no se podía guardar ni imprimir.
--
-- CAUSA del fallo del insert: la tabla `oficios` tiene un candado viejo
--   unique (tipo, anio, consecutivo)
-- que esperaba numeración POR TIPO (de antes del minutario). Hoy el consecutivo
-- viene del minutario (serie GLOBAL del año), y al chocar con ese candado el
-- insert truena. El `folio` ya es único por sí solo, así que ese candado sobra.
--
-- SOLUCIÓN:
--   1) Quitar el candado redundante unique (tipo, anio, consecutivo).
--      Se conserva `oficios_folio_key` (folio unique), que es el real.
--   2) fn_emitir_oficio(): toma el folio del minutario Y registra el oficio en
--      UNA sola transacción (SECURITY DEFINER / plpgsql). Si el insert falla,
--      TODO se revierte, incluido el folio -> nunca más huérfanos.
--
-- Correr en Supabase -> SQL Editor. Idempotente.
-- =====================================================================
begin;

-- 1) Quitar el candado redundante (si existe, con su nombre autogenerado).
alter table oficios drop constraint if exists oficios_tipo_anio_consecutivo_key;

-- 2) Emisión atómica: folio del minutario + registro del oficio.
create or replace function public.fn_emitir_oficio(
  p_tipo        text,
  p_destinatario text,
  p_total       numeric,
  p_factura_ids uuid[],
  p_motivo      text,
  p_area        text,
  p_asunto      text
) returns oficios
language plpgsql
security definer
set search_path = public
as $$
declare
  v_min minutario;
  v_ofi oficios;
begin
  -- fn_minutario_tomar valida que sea personal y toma el folio de forma atómica
  -- (serie de Finanzas 610200/JF). Corre en ESTA transacción: si lo de abajo
  -- falla, el folio se revierte con el resto.
  v_min := public.fn_minutario_tomar(
    p_oficina      := 'Departamento de Finanzas',
    p_destinatario := coalesce(p_destinatario, '—'),
    p_area         := p_area,
    p_asunto       := p_asunto,
    p_origen       := p_tipo,
    p_referencia   := null,
    p_elaboro      := null
  );

  insert into oficios (tipo, folio, anio, consecutivo, destinatario, total, factura_ids, motivo)
  values (p_tipo, v_min.folio, v_min.anio, v_min.folio_num,
          coalesce(p_destinatario, '—'), p_total, coalesce(p_factura_ids, '{}'), p_motivo)
  returning * into v_ofi;

  return v_ofi;
end $$;

grant execute on function public.fn_emitir_oficio(text, text, numeric, uuid[], text, text, text) to authenticated;

commit;

-- ---------------------------------------------------------------------
-- LIMPIEZA de folios huérfanos ya tomados (del/los intento(s) fallido(s)).
-- Son renglones del minutario de tipo oficio (envio_pago / devolucion /
-- envio_servicio) que NO tienen un oficio real con ese folio. Los manuales
-- (origen = 'manual') NO se tocan.
--
-- 1) Primero MÍRALOS (no borra nada):
--   select m.anio, m.folio, m.origen, m.destinatario, m.asunto, m.created_at
--   from minutario m
--   where m.origen in ('envio_pago','devolucion','envio_servicio')
--     and not exists (select 1 from oficios o where o.folio = m.folio)
--   order by m.anio desc, m.folio_num desc;
--
-- 2) Si son los esperados, BÓRRALOS (quita el comentario y corre):
--   delete from minutario m
--   where m.origen in ('envio_pago','devolucion','envio_servicio')
--     and not exists (select 1 from oficios o where o.folio = m.folio);
-- ---------------------------------------------------------------------
