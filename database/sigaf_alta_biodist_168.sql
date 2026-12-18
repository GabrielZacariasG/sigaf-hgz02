-- =====================================================================
-- SIGAF · Alta del contrato 050GYR032T10126-168-00 (Osteosíntesis y Endoprótesis 2026)
--   Proveedor : BIODIST, S.A. de C.V.  (ya existe en catálogo — se reutiliza)
--   Objeto    : Adquisición de material de OSTEOSÍNTESIS Y ENDOPRÓTESIS (incluye
--               instrumental, capacitación y apoyo técnico).
--   Cuenta    : 51251019 · capítulo "Area Medica Ctas"  (partida ya existe).
--   Admin.    : Dra. María Josefina Rodal Díaz.
--   Vigencia  : 21/octubre/2026 – 31/diciembre/2026  (cláusula SEXTA del contrato).
--   Procedim. : Adjudicación Directa Internacional bajo TLC, No. AA-50-GYR-050GYR032-T-101-2026
--               (notificada 20/octubre/2026). CDP cuenta 51251019, solicitud 0000020756-2026.
--
--   MONTOS (cláusula SEGUNDA — el contrato los da ANTES de IVA):
--     mínimo  $ 8,102,918.41  sin IVA  → × 1.16 =  $ 9,399,385.36  con IVA
--     máximo  $20,257,296.02  sin IVA  → × 1.16 =  $23,498,463.38  con IVA
--   En SIGAF los montos se guardan CON IVA (así el techo compara contra el gasto,
--   que también es con IVA) — igual que los demás contratos de la cuenta 51251019.
--
--   Sin catálogo de conceptos: osteosíntesis se factura por CLAVE (igual que los
--   otros contratos BIODIST de esta cuenta). No se cargan precios por servicio.
--
-- Idempotente (no duplica si ya existe). Correr en el SQL Editor de Supabase.
-- =====================================================================
begin;

-- 1) Proveedor (ya existe; se reutiliza. Solo lo crea si faltara).
insert into proveedores (razon_social)
select 'BIODIST, S.A. de C.V.'
where not exists (select 1 from proveedores where razon_social = 'BIODIST, S.A. de C.V.');

-- 2) La partida de la cuenta 51251019 ya existe (la usan decenas de contratos), así que
--    NO se crea nada aquí. Si por algo faltara, el insert del contrato (paso 3) fallaría
--    solo por el NOT NULL de partida_id, sin dejar datos a medias.

-- 3) Contrato (encabezado + montos con IVA).
insert into contratos (numero_interno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, comentarios)
select '050GYR032T10126-168-00',
       (select id from proveedores where razon_social = 'BIODIST, S.A. de C.V.' limit 1),
       (select id from partidas where cuenta_finat = '51251019' limit 1),
       'Dra. María Josefina Rodal Díaz',
       'Adquisición de material de osteosíntesis y endoprótesis (instrumental, capacitación y apoyo técnico)',
       '2026-10-21'::date, '2026-12-31'::date,
       9399385.36, 23498463.38,
       'Adjudicación Directa Internacional bajo TLC No. AA-50-GYR-050GYR032-T-101-2026 (notif. 20/10/2026). '
       || 'Montos del contrato antes de IVA: mín $8,102,918.41 / máx $20,257,296.02; aquí capturados CON IVA (×1.16). '
       || 'Se factura por clave (sin catálogo de conceptos). Alta 01/12/2026 con el contrato PDF.'
where not exists (
  select 1 from contratos
  where numero_interno = '050GYR032T10126-168-00'
    and vigencia_inicio = '2026-10-21'::date
);

-- 4) Verificación
select ct.numero_interno, p.razon_social, pa.cuenta_finat, ca.nombre as capitulo,
       ct.administrador_contrato, ct.vigencia_inicio, ct.vigencia_fin,
       ct.monto_minimo, ct.monto_maximo
from   contratos ct
join   proveedores p on p.id = ct.proveedor_id
join   partidas pa   on pa.id = ct.partida_id
join   capitulos ca  on ca.id = pa.capitulo_id
where  ct.numero_interno = '050GYR032T10126-168-00';

commit;
