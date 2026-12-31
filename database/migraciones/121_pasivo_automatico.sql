-- =====================================================================
-- SIGAF · 121 · PASIVO AUTOMÁTICO (sin marcar a mano)
-- ---------------------------------------------------------------------
-- Regla (confirmada con Presupuesto): una factura de un servicio de un
-- ejercicio ANTERIOR (p. ej. 2026 cuando el ejercicio en curso es 2027) y
-- SIN contra-recibo es PASIVO: se liquida con el presupuesto en curso. Con
-- contra-recibo ya va a pago (cancha de OOAD) y NO es pasivo.
--
-- Antes: el corte solo forzaba pasivo a las capturas NUEVAS después del 9-dic.
-- Ahora: la clasificación es AUTOMÁTICA para cualquier factura (en INSERT y
-- UPDATE) que cumpla la regla, sin botón ni marcado manual.
--
-- Se EXCLUYEN: subrogados (HGZ2-SS-%), altas/migraciones (origen_migracion),
-- devueltas al proveedor, y las que ya están marcadas pasivo (no se re-tocan).
-- Las pagadas y las que tienen CR quedan fuera por la condición de contra-recibo.
--
-- PARÁMETRO ANUAL (actualizar cada cierre): v_ejercicio_pasivo = 2027
--   = ejercicio presupuestal que PAGA el pasivo (el año en curso). El año del
--     ADEUDO es el anterior (2026). Al cerrar 2027, subir a 2028 y correr de nuevo.
--
-- Correr en Supabase -> SQL Editor. Idempotente (create-or-replace + backfill).
-- =====================================================================
begin;

create or replace function fn_calcular_mes_y_vigencia()
returns trigger as $$
declare
    v_dias_mes_inicio integer;
    v_dias_mes_fin    integer;
    v_fin_mes_inicio  date;
    v_mes  integer;
    v_anio integer;
    v_vig_ini date;
    v_vig_fin date;
    -- Ejercicio que PAGA el pasivo (= año en curso). Parámetro anual.
    v_ejercicio_pasivo constant integer := 2027;
begin
    -- Periodo PRESUPUESTAL (a qué mes pertenece el servicio), por mayoría de días
    v_fin_mes_inicio := (date_trunc('month', new.periodo_inicio) + interval '1 month - 1 day')::date;
    if new.periodo_fin <= v_fin_mes_inicio then
        v_mes  := extract(month from new.periodo_inicio);
        v_anio := extract(year  from new.periodo_inicio);
    else
        v_dias_mes_inicio := v_fin_mes_inicio - new.periodo_inicio + 1;
        v_dias_mes_fin    := new.periodo_fin - (v_fin_mes_inicio + 1) + 1;
        if v_dias_mes_fin >= v_dias_mes_inicio then      -- empate -> mes de término
            v_mes  := extract(month from new.periodo_fin);
            v_anio := extract(year  from new.periodo_fin);
        else
            v_mes  := extract(month from new.periodo_inicio);
            v_anio := extract(year  from new.periodo_inicio);
        end if;
    end if;

    new.mes_presupuestal  := v_mes;
    new.anio_presupuestal := v_anio;

    -- === PASIVO AUTOMÁTICO ================================================
    -- Servicio de un ejercicio anterior + SIN contra-recibo = pasivo. Aplica en
    -- INSERT y UPDATE (sin marcar a mano). Con CR ya va a pago -> no es pasivo.
    if  not coalesce(new.es_pasivo, false)                 -- no re-tocar las ya pasivo
        and new.origen_migracion is null                  -- no altas/migraciones
        and coalesce(new.folio_ingreso, '') not like 'HGZ2-SS-%'  -- no subrogados
        and coalesce(btrim(new.cr_contrarecibo), '') = '' -- SIN contra-recibo
        and coalesce(new.estatus_general::text, '') <> 'devuelta_proveedor'  -- no devueltas (enum -> texto)
        and v_anio < v_ejercicio_pasivo                   -- servicio de ejercicio anterior
    then
        new.es_pasivo     := true;
        new.anio_asignado := v_ejercicio_pasivo;          -- se liquida con el presupuesto en curso
        new.mes_asignado  := 1;                           -- enero del ejercicio que paga
    end if;

    -- Ejercicio normal (no pasivo): mes/año del servicio.
    if not coalesce(new.es_pasivo, false) then
        new.mes_asignado  := v_mes;
        new.anio_asignado := v_anio;
    end if;

    -- Alerta de vigencia (igual que antes)
    select vigencia_inicio, vigencia_fin into v_vig_ini, v_vig_fin
    from contratos where id = new.contrato_id;
    if new.periodo_fin < v_vig_ini or new.periodo_inicio > v_vig_fin then
        new.vigencia_alerta := 'sin_vigencia';
    elsif v_vig_fin - current_date <= 30 then
        new.vigencia_alerta := 'por_vencer';
    else
        new.vigencia_alerta := null;
    end if;

    return new;
end;
$$ language plpgsql;

commit;

-- ---------------------------------------------------------------------
-- LLENADO INICIAL (una sola vez) — marca las facturas YA capturadas que
-- cumplen la regla. De aquí en adelante el trigger las mantiene solas.
--
-- 1) PREVIEW primero (no cambia nada): cuántas y cuánto se marcarían.
--   select count(*) as facturas, coalesce(sum(importe_factura),0) as importe
--   from facturas f
--   where not coalesce(f.es_pasivo, false)
--     and f.origen_migracion is null
--     and coalesce(f.folio_ingreso,'') not like 'HGZ2-SS-%'
--     and coalesce(btrim(f.cr_contrarecibo),'') = ''
--     and coalesce(f.estatus_general::text,'') not in ('gasto_reflejado','devuelta_proveedor')
--     and coalesce(f.anulada, false) = false
--     and coalesce(f.anio_presupuestal, 0) < 2027;
--
-- 2) Si el número cuadra, aplica el UPDATE (quita el comentario y corre):
--   update facturas f
--   set es_pasivo = true, anio_asignado = 2027, mes_asignado = 1
--   where not coalesce(f.es_pasivo, false)
--     and f.origen_migracion is null
--     and coalesce(f.folio_ingreso,'') not like 'HGZ2-SS-%'
--     and coalesce(btrim(f.cr_contrarecibo),'') = ''
--     and coalesce(f.estatus_general::text,'') not in ('gasto_reflejado','devuelta_proveedor')
--     and coalesce(f.anulada, false) = false
--     and coalesce(f.anio_presupuestal, 0) < 2027;
-- ---------------------------------------------------------------------
