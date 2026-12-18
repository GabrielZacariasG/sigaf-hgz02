-- =====================================================================
-- SIGAF · 100 · Regla: forzada a pasivo + CR  ->  regresa al ejercicio en curso
-- =====================================================================
-- A futuro: cuando a una factura FORZADA a pasivo del ejercicio siguiente
-- (es_pasivo = true, anio_asignado = EJERCICIO_PASIVO) se le registre su
-- contra-recibo (CR), ya se va a pagar en el año en curso -> deja de ser
-- pasivo y regresa a su ejercicio real (anio/mes_presupuestal del servicio).
--
-- NO toca los pasivos reales de ejercicios anteriores: esos tienen
-- anio_asignado distinto de EJERCICIO_PASIVO, así que la regla los ignora.
-- Tampoco las devueltas al proveedor.
--
-- Complementa el corte (migración 070): el corte las empuja a pasivo al
-- capturarlas; esta regla las regresa si luego reciben su CR.
--
-- Orden de triggers: 'calcular' < 'revertir' (orden alfabético), así que
-- fn_calcular_mes_y_vigencia ya dejó anio/mes_presupuestal al día antes.
--
-- PARÁMETRO ANUAL: v_ejercicio_pasivo (igual que 070 y lib/ejercicio.js).
-- =====================================================================
begin;

create or replace function fn_revertir_pasivo_con_cr()
returns trigger as $$
declare
    v_ejercicio_pasivo constant integer := 2027;
begin
    if new.es_pasivo
       and new.anio_asignado = v_ejercicio_pasivo
       and coalesce(btrim(new.cr_contrarecibo), '') <> ''
       and new.estatus_general is distinct from 'devuelta_proveedor'
    then
        new.es_pasivo     := false;
        new.anio_asignado := new.anio_presupuestal;  -- not null (restricción)
        new.mes_asignado  := new.mes_presupuestal;   -- not null (restricción)
    end if;
    return new;
end;
$$ language plpgsql;

drop trigger if exists trg_revertir_pasivo_con_cr on facturas;
create trigger trg_revertir_pasivo_con_cr
    before update on facturas
    for each row
    execute function fn_revertir_pasivo_con_cr();

commit;

-- ---------------------------------------------------------------------
-- POST-CHECK (opcional): prueba en seco con rollback.
-- Toma una factura forzada a 2027 sin CR, le pone un CR y verifica que
-- quedó es_pasivo=false y anio_asignado = su anio_presupuestal.
-- ---------------------------------------------------------------------
-- begin;
--   update facturas set cr_contrarecibo = '00999999'
--    where id = (select id from facturas
--                where es_pasivo and anio_asignado = 2027
--                  and coalesce(btrim(cr_contrarecibo),'') = '' limit 1)
--   returning folio_ingreso, es_pasivo, anio_asignado, mes_asignado,
--             anio_presupuestal, mes_presupuestal;
-- rollback;
