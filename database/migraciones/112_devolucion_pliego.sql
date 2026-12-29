-- =====================================================================
-- SIGAF · Fondo Fijo — Devolución de pliegos de comisión (oficio JF)
-- =====================================================================
-- Desde la Bandeja de pago se puede DEVOLVER un pliego a Servicios Generales
-- cuando trae incidencias. El pliego sale de la bandeja y pasa a "Devueltos",
-- donde se puede reimprimir su oficio o REINGRESAR cuando regrese corregido.
-- El oficio (formato JF) se arma con el comisionado del pliego, el jefe de
-- Servicios Generales (tabla jefes_servicio) y las incidencias capturadas.
--
-- NOTA folio JF: por ahora el folio del oficio se captura a mano (campo
-- devolucion_folio). Más adelante lo asignará el módulo de Minutario.
-- =====================================================================

alter table ff_gastos add column if not exists devuelto boolean not null default false;
alter table ff_gastos add column if not exists devolucion_folio text;        -- p.ej. 010102/610200/JF180/2026
alter table ff_gastos add column if not exists devolucion_fecha date;
alter table ff_gastos add column if not exists devolucion_incidencias text;  -- una incidencia por renglón (viñetas)
alter table ff_gastos add column if not exists devolucion_plaza text;        -- plaza del comisionado, p.ej. OP. NOM. ORD. EST "A"

comment on column ff_gastos.devuelto is 'Pliego devuelto a Servicios Generales por incidencias; sale de la Bandeja de pago y aparece en Devueltos hasta que se reingrese.';
