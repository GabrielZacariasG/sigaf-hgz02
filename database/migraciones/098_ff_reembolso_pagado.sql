-- 098: Fondo fijo — guardar el estado de pago del reembolso.
--
-- El CR, el estado de pago y su fecha salen de los reportes cargados en "Cargar reportes"
-- (reporte 1043). Antes solo se guardaba el CR; el "Pagado" se recalculaba en vivo y
-- desaparecia cuando no habia reportes cargados en la sesion. Con esta columna el pago
-- se persiste en el reembolso, igual que el CR, y se queda fijo.
--
-- La referencia de pago (para el hospital, el numero de cheque) ya existe como
-- ff_reembolsos.ref_bancaria; ningun reporte la trae, asi que se captura a mano en
-- "Enviados a OOAD".

alter table ff_reembolsos add column if not exists pagado boolean not null default false;

-- Verificacion
select count(*) filter (where pagado) as pagados, count(*) as total from ff_reembolsos;
