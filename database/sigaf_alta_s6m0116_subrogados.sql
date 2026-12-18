-- =====================================================================
-- SIGAF · Alta del contrato S6M0116 (Servicios Médicos Subrogados 2026)
--   Núm. contrato : 050GYR032N11026-179-00 · Reg. SAI: S6M0116
--   Objeto        : Servicios médicos subrogados 2026 — estudios de laboratorio
--                   (PARTIDAS 5,6,7,8,9,11,12,13,14,15,16,17,18,20,21,23,24,25,
--                    27,28,30,32,33,34,35,36,37,38,39,119,120,121,122).
--   Proveedor     : C. YADIRA ANGÉLICA LANDEROS LOMELÍ ("Laboratorios YALAB")
--                   RFC LALY710514LQ8 — NUEVO proveedor, se da de alta aquí.
--   Administrador : Dra. Hilda Mónica López Cervantes.
--   Vigencia      : 26/nov/2026 – 31/dic/2026.
--   Montos (ANTES de IVA, cláusula SEGUNDA):
--                     mínimo  $74,344.48
--                     máximo  $122,644.48   (con IVA 16% = $142,267.60)
--   Tope ampliación: 20%.
--   Conceptos     : 33 estudios del Anexo 1 (precio unitario ANTES de IVA).
--                   Σ importes validados al centavo contra los totales del contrato:
--                     Σ precio×cant_min = $74,344.48  (= mínimo del contrato)
--                     Σ precio×cant_max = $122,644.48 (= máximo del contrato)
--                     (los máximos difieren solo en las partidas 119 cant_max=4
--                      y 121 cant_max=2; el resto cant_max=1.)
--   Partida (cuenta): se hereda del contrato de subrogados S6M más reciente
--                   (S6M0116 en cuenta 51331003). CONFIRMAR con el dictamen
--                   del OOAD cuando llegue (igual que el S6M0115); si el
--                   laboratorio va a otra cuenta, ajustar partida_id después.
-- Idempotente: no duplica si ya existe. Correr en el SQL Editor de Supabase.
-- =====================================================================
begin;

-- 1) Proveedor nuevo (YADIRA ANGÉLICA LANDEROS LOMELÍ)
insert into proveedores (razon_social)
select 'YADIRA ANGELICA LANDEROS LOMELI'
where not exists (
  select 1 from proveedores
  where razon_social ilike '%LANDEROS%LOMEL%' or razon_social ilike '%YADIRA%LANDEROS%'
);

-- 2) Contrato S6M0116 (hereda partida_id del contrato de subrogados S6M más
--    reciente ya registrado; proveedor = Yadira Angélica Landeros Lomelí)
insert into contratos (numero_interno, numero_alterno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, importe_maximo_contrato, tope_ampliacion_pct, comentarios)
select 'S6M0116', '050GYR032N11026-179-00',
       (select id from proveedores
          where razon_social ilike '%LANDEROS%LOMEL%' or razon_social ilike '%YADIRA%LANDEROS%'
          limit 1),
       a.partida_id,
       'DRA. HILDA MÓNICA LÓPEZ CERVANTES',
       'Servicios médicos subrogados 2026 — laboratorio (33 partidas) · contrato 050GYR032N11026-179-00',
       date '2026-11-26', date '2026-12-31',
       74344.48, 122644.48, 142267.60, 20,
       'Montos ANTES de IVA 16% (cláusula SEGUNDA): mín $74,344.48, máx $122,644.48; '
       || 'importe_maximo_contrato = máx con IVA ($142,267.60). '
       || '33 conceptos del Anexo 1 (precio unitario antes de IVA), validados: '
       || 'Σ precio×cant_min = mínimo y Σ precio×cant_max = máximo del contrato. '
       || 'Cuenta heredada del contrato de subrogados S6M más reciente; CONFIRMAR con '
       || 'el dictamen del OOAD y ajustar partida_id si el laboratorio va a otra cuenta. '
       || 'Alta ' || to_char(current_date,'DD/MM/YYYY') || ' con el PDF del contrato formalizado.'
from contratos a
where a.numero_interno like 'S6M%'
  and a.numero_interno <> 'S6M0116'
  and a.partida_id is not null
  and not exists (select 1 from contratos where numero_interno = 'S6M0116')
order by a.vigencia_inicio desc nulls last, a.numero_interno desc
limit 1;

-- 3) Conceptos (33 estudios del Anexo 1; orden = número de partida/renglón)
insert into contrato_servicios (contrato_id, nombre_servicio, precio_unitario, orden)
select c.id, v.nombre, v.precio, v.orden
from contratos c
cross join (values
  ('AC. ANTI FOSFOLIPIDOS IgM', 900.00, 5),
  ('AC. ANTI - MUSCULO ESTRIADO', 1500.00, 6),
  ('AC. ANTI - RECEPTOR DE TSH', 2100.00, 7),
  ('AC. ANTI - SLA', 5500.00, 8),
  ('AC. ANTI - TIROIDEOS', 800.00, 9),
  ('ACETAMINOFEM', 700.00, 11),
  ('ACIDO FOLICO INTRAERITROCITARIO', 1100.00, 12),
  ('ACIDO LACTICO EN LCR', 850.00, 13),
  ('ADA PARA TUBERCULOSIS', 1400.00, 14),
  ('ADENOSIN AMINO DE AMINASA (ADA) SUERO, LCR, LIQUIDO PERITONEAL, SANGRE O LIQUIDO BRONQUIAL', 1400.00, 15),
  ('ALDOSTERONA EN ORINA DE 24HRS', 400.00, 16),
  ('ANTICUERPOS ANTITRANSGLUTAMINASA IgA', 784.48, 17),
  ('BARBITURICOS', 180.00, 18),
  ('CRIOGLOBULINA', 400.00, 20),
  ('DIACEPAM', 400.00, 21),
  ('FISH CROMOSOMA FILADELFIA t(9;22)bcr/abl EN SANGRE', 6300.00, 23),
  ('FRAGILIDAD GLOBULAR OSMOTICA', 350.00, 24),
  ('GONADOTROFINAS HIPOFISIARIAS', 500.00, 25),
  ('INMUNOFIJACION DE PROTEINAS EN SANGRE', 2400.00, 27),
  ('INMUNOGLOBULINA IgG TIPO 4', 1300.00, 28),
  ('MARIHUANA', 180.00, 30),
  ('PCR PARA EPSTEIN BARR', 5200.00, 32),
  ('PCR PROTROMBINA 20210 G-A', 5000.00, 33),
  ('PPD', 900.00, 34),
  ('PRECIPITINAS AVIARES', 1500.00, 35),
  ('SUBPOBLACION DE LINFOCITOS (CITOMETRIA DE FLUJO) (LINFOCITOS T SUPRESORES, CD4, CD8 Y CD3, NATURAL KILLER CD16, CD56, CD57, LINFOCITOS B CD19 Y CD20)', 5600.00, 36),
  ('TAMIZ NEONATAL AMPLIADO', 2500.00, 37),
  ('V.D.R.L. EN LCR', 300.00, 38),
  ('ZINC EN SANGRE', 800.00, 39),
  ('CARIOTIPO EN SANGRE PERIFERICA PARA ENFERMEDADES ONCOHEMATOLOGICAS SERIE LINFOIDE CON CROMOSOMA FILADELPHIA TRANSLOCACION 9:22', 14000.00, 119),
  ('CLONACEPAM', 2300.00, 120),
  ('CROMOSOMA DE FILADELFIA (CUANTITATIVO) POR PCR EN TIEMPO REAL EN MEDULA OSEA', 6300.00, 121),
  ('DIHIDROTESTOSTERONA', 500.00, 122)
) as v(nombre, precio, orden)
where c.numero_interno = 'S6M0116'
on conflict (contrato_id, nombre_servicio) do nothing;

-- 4) Verificación (debe salir 1 fila con conceptos = 33 y suma_precios = 74,344.48)
select c.numero_interno, c.numero_alterno, p.razon_social, pa.cuenta_finat,
       c.administrador_contrato, c.vigencia_inicio, c.vigencia_fin,
       to_char(c.monto_minimo,'FM999,999,999.00') as minimo,
       to_char(c.monto_maximo,'FM999,999,999.00') as maximo_antes_iva,
       to_char(c.importe_maximo_contrato,'FM999,999,999.00') as maximo_con_iva,
       (select count(*) from contrato_servicios cs where cs.contrato_id = c.id) as conceptos,
       (select to_char(sum(precio_unitario),'FM999,999,999.00') from contrato_servicios cs where cs.contrato_id = c.id) as suma_precios_unitarios
from   contratos c
join   proveedores p on p.id = c.proveedor_id
join   partidas pa   on pa.id = c.partida_id
where  c.numero_interno = 'S6M0116';

commit;
