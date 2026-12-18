-- =====================================================================
-- SIGAF · Corte de cierre — capturas desde el 9-dic-2026 = PASIVO 2027
-- =====================================================================
-- Regla FORZADA: toda factura CAPTURADA en la app (ventanilla) a partir de
-- la fecha de corte se registra como pasivo del ejercicio siguiente. No se
-- puede dejar como devengado del año en curso (el corte vive en la BD, no en
-- la app, para que ninguna captura lo pueda saltar).
--
-- Qué hace cuando aplica:
--   es_pasivo      -> true
--   anio_asignado  -> 2027   (ejercicio donde se liquida)
--   mes_asignado   -> 1      (enero del nuevo ejercicio)
--   mes/anio_presupuestal (periodo del SERVICIO) NO cambian: conservan su mes
--   real de 2026. Así el check chk_facturas_pasivo_anterior (servicio < ejercicio)
--   siempre se cumple y la cédula lo muestra como pasivo con su periodo real.
--
-- Se EXCLUYEN (siguen como devengado normal):
--   · Subrogados           -> folio HGZ2-SS-%  (área con su propio flujo)
--   · Altas / migraciones  -> origen_migracion NO nulo (no son captura de
--                             ventanilla; evita reclasificar un backfill de 2026
--                             que se corra después del corte)
--   · Ya marcadas pasivo    -> es_pasivo = true de origen (respeta su ejercicio)
--   · Servicio ya de 2027+  -> un servicio 2027 es devengado 2027, no un pasivo
--
-- Alcance confirmado: SOLO captura de facturas (Integrales, Área Médica,
-- Compra Emergente). No toca Subrogados ni Fondo Fijo.
--
-- Se integra en fn_calcular_mes_y_vigencia (trigger before insert/update ya
-- existente: trg_calcular_mes_y_vigencia). El corte SOLO corre en INSERT.
-- create-or-replace: el trigger sigue apuntando a esta función, no se toca.
-- No re-migra filas existentes (un trigger solo afecta inserciones nuevas).
--
-- PARÁMETROS ANUALES (actualizar cada cierre, igual que UMA_DIARIA en código):
--   v_fecha_corte      = 2026-12-09
--   v_ejercicio_pasivo = 2027
-- Para cambiarlos el año que entra: edita estos dos valores y vuelve a correr
-- este archivo (basta un create-or-replace).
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
    -- Corte de cierre (parámetros anuales)
    v_fecha_corte      constant date    := date '2026-12-09';
    v_ejercicio_pasivo constant integer := 2027;
    v_fecha_captura    date;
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

    -- === CORTE DE CIERRE (solo captura nueva de ventanilla) ===============
    -- Fecha de captura en zona horaria local (Aguascalientes / CDMX), para que
    -- "capturada el 9-dic" se mida por el día en México y no en UTC.
    if tg_op = 'INSERT' then
        v_fecha_captura := (coalesce(new.created_at, now())
                              at time zone 'America/Mexico_City')::date;
        if  v_fecha_captura >= v_fecha_corte                       -- capturada en/after el corte
            and not coalesce(new.es_pasivo, false)                 -- no viene ya marcada pasivo
            and new.origen_migracion is null                       -- captura real, no alta/migración
            and coalesce(new.folio_ingreso, '') not like 'HGZ2-SS-%'  -- no subrogados
            and v_anio < v_ejercicio_pasivo                        -- servicio de un ejercicio anterior
        then
            new.es_pasivo     := true;
            new.anio_asignado := v_ejercicio_pasivo;
            new.mes_asignado  := 1;   -- se liquida en el nuevo ejercicio (enero)
        end if;
    end if;

    -- Ejercicio: normal = presupuestal; pasivo = se respeta lo asignado (posterior)
    if not coalesce(new.es_pasivo, false) then
        new.mes_asignado  := v_mes;
        new.anio_asignado := v_anio;
    end if;

    -- Alerta de vigencia (igual que el trigger original)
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
-- POST-CHECK (opcional, correr después del commit)
-- ---------------------------------------------------------------------
-- (a) La función quedó actualizada (debe listar el bloque del corte):
--   select pg_get_functiondef('fn_calcular_mes_y_vigencia'::regproc);
--
-- (b) Prueba en seco SIN guardar (rollback al final): captura ficticia
--     con fecha de hoy debe salir es_pasivo=t, anio_asignado=2027, mes=1,
--     conservando el periodo del servicio. Ajusta los *_id a unos reales.
--   begin;
--     insert into facturas (folio_ingreso, folio_proveedor, capitulo_id,
--       partida_id, contrato_id, proveedor_id, periodo_inicio, periodo_fin,
--       mes_asignado, anio_asignado, importe_factura, estatus_general)
--     select 'HGZ2-INT-2026-999999', 'PRUEBA-CORTE', f.capitulo_id, f.partida_id,
--       f.contrato_id, f.proveedor_id, date '2026-11-01', date '2026-11-30',
--       11, 2026, 1.00, 'capturada'
--     from facturas f where f.folio_ingreso like 'HGZ2-INT-%' limit 1;
--     select folio_ingreso, es_pasivo, mes_presupuestal, anio_presupuestal,
--            mes_asignado, anio_asignado
--     from facturas where folio_ingreso = 'HGZ2-INT-2026-999999';
--   rollback;
-- ---------------------------------------------------------------------
