-- =====================================================================
-- SIGAF · Alta del contrato D6M0113 (Víveres 2026 · multipartida)
--   Núm. contrato : 050GYR032N09826-174-00 · Reg. SAI: D6M0113
--   Proveedor     : C. Jesús Manuel Romo Alba (persona física, RFC ROAJ600629RQ5)
--                   — ya existe en el catálogo (mismo de D6M0107 jugos); se reutiliza.
--   Capítulo      : Área Médica · cuenta 51221001 (víveres) — ya existe.
--   Objeto        : Adquisición de víveres 2026, partidas 1 Abarrotes, 2 Carnes,
--                   3 Frutas y Verduras, 4 Derivados Lácteos y 6 Varios.
--   Administrador : Dra. Hilda Mónica López Cervantes, Coordinadora de Prevención
--                   y Atención a la Salud (declaración I.3).
--   Vigencia      : 17/nov/2026 – 31/dic/2026 (cláusula SEXTA).
--   Procedimiento : Licitación Pública Nacional LA-50-GYR-050GYR032-N-98-2026,
--                   fallo del 10/11/2026. CDP cuenta 51221001, folios
--                   0000423626-2026 y 0000423630-2026 (01/09/2026) y
--                   0000522582-2026 (20/10/2026).
--   Montos        : IVA 0% (alimentos, art. 2°-A LIVA) — van tal cual, SIN ×1.16.
--                     mínimo  $1,025,582.63
--                     máximo  $2,563,956.57
--   Tope ampliación: 20% (cláusula SÉPTIMA).
--
--   CONCEPTOS / PRECIOS POR SKU: NO se cargan aquí. El anexo económico son cientos
--   de claves en 5 partidas y en el PDF viene mezclado con el anexo técnico, por lo
--   que no es extraíble de forma confiable. Como en víveres las facturas se capturan
--   por importe mensual (igual que D6M0029), el catálogo por renglón es opcional; si
--   se requiere, se agrega después con la propuesta económica en lista limpia.
--
-- Idempotente: no duplica si ya existe. Correr en el SQL Editor de Supabase.
-- =====================================================================
begin;

-- 1) Proveedor (si no existe) — se reutiliza el ya registrado en víveres
insert into proveedores (razon_social)
select 'Jesús Manuel Romo Alba'
where not exists (select 1 from proveedores where razon_social = 'Jesús Manuel Romo Alba');

-- 2) Partida cuenta 51221001 (Área Médica · víveres) — normalmente ya existe
insert into partidas (capitulo_id, cuenta_finat, nombre)
select (select id from capitulos where nombre = 'Área Médica'),
       '51221001', 'Víveres (Abarrotes, Leches, Frutas y Verduras)'
where not exists (select 1 from partidas where cuenta_finat = '51221001');

-- 3) Contrato D6M0113 (si no existe)
insert into contratos (numero_interno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, tope_ampliacion_pct, comentarios)
select 'D6M0113',
       (select id from proveedores where razon_social = 'Jesús Manuel Romo Alba' limit 1),
       (select id from partidas where cuenta_finat = '51221001' limit 1),
       'DRA. HILDA MÓNICA LÓPEZ',
       'Adquisición de víveres 2026 (Partidas 1 Abarrotes, 2 Carnes, 3 Frutas y Verduras, 4 Derivados Lácteos, 6 Varios) · contrato 050GYR032N09826-174-00',
       date '2026-11-17', date '2026-12-31',
       1025582.63, 2563956.57, 20,
       'Licitación Pública Nacional LA-50-GYR-050GYR032-N-98-2026 (fallo 10/11/2026). '
       || 'CDP 51221001 folios 0000423626-2026 y 0000423630-2026 (01/09/2026) y 0000522582-2026 (20/10/2026). '
       || 'IVA 0% (alimentos, art. 2°-A LIVA): montos tal cual. Partidas 1,2,3,4,6. '
       || 'Conceptos por SKU no cargados (anexo económico no extraíble; víveres se factura por importe). '
       || 'Alta ' || to_char(current_date,'DD/MM/YYYY') || ' con el PDF del contrato formalizado.'
where not exists (select 1 from contratos where numero_interno = 'D6M0113');

-- 4) Verificación (debe salir 1 fila)
select c.numero_interno, p.razon_social, pa.cuenta_finat, ca.nombre as capitulo,
       c.administrador_contrato, c.vigencia_inicio, c.vigencia_fin,
       to_char(c.monto_minimo,'FM999,999,999.00') as minimo,
       to_char(c.monto_maximo,'FM999,999,999.00') as maximo,
       c.tope_ampliacion_pct,
       (select count(*) from contrato_servicios cs where cs.contrato_id = c.id) as conceptos
from   contratos c
join   proveedores p on p.id = c.proveedor_id
join   partidas pa   on pa.id = c.partida_id
join   capitulos ca  on ca.id = pa.capitulo_id
where  c.numero_interno = 'D6M0113';

commit;
