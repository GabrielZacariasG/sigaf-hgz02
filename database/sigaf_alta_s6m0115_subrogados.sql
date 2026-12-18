-- =====================================================================
-- SIGAF · Alta del contrato S6M0115 (Servicios Médicos Subrogados 2026)
--   Núm. contrato : 050GYR032N10926-177-00 · Reg. SAI: S6M0115
--   Objeto        : Servicios médicos subrogados 2026 (PARTIDAS 46 A LA 118).
--   Proveedor     : PROMOTORA MEDICA AGUASCALIENTES, S.A. DE C.V. — ya existe.
--   Administrador : Dra. Hilda Mónica López Cervantes.
--   Vigencia      : 26/nov/2026 – 31/dic/2026 (cláusula VIGENCIA).
--   Montos (ANTES de IVA, cláusula SEGUNDA):
--                     mínimo  $974,978.00
--                     máximo  $2,102,349.00   (con IVA 16% = $2,438,724.84)
--   Tope ampliación: 20%.
--   Conceptos     : 73 estudios del Anexo 1 (precio unitario ANTES de IVA).
--                   Σ importes validados al centavo contra los totales del contrato:
--                     Σ precio×cant_min = $974,978.00 (= mínimo del contrato)
--                     Σ precio×cant_max = $2,102,349.00 (= máximo del contrato)
--   Proveedor, partida (cuenta) y administrador se heredan del contrato de
--   Promotora más reciente ya registrado.
--
--   NOTA: el número de dictamen (IMKK036) y el reparto HGZ 2 no vienen en el
--   PDF del contrato. Si los montos de arriba son del OOAD completo, ajustar
--   monto_maximo al tramo del HGZ 2 y ligar el dictamen cuando se cargue el
--   IMKK036 (igual que los demás subrogados). Los folios ya operan aparte.
-- Idempotente: no duplica si ya existe. Correr en el SQL Editor de Supabase.
-- =====================================================================
begin;

-- 1) Contrato S6M0115 (hereda proveedor_id, partida_id y administrador de la
--    última alta de Promotora Médica)
insert into contratos (numero_interno, numero_alterno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, importe_maximo_contrato, tope_ampliacion_pct, comentarios)
select 'S6M0115', '050GYR032N10926-177-00', a.proveedor_id, a.partida_id,
       coalesce(a.administrador_contrato, 'DRA. HILDA MÓNICA LÓPEZ'),
       'Servicios médicos subrogados 2026 (Partidas 46 a 118) · contrato 050GYR032N10926-177-00',
       date '2026-11-26', date '2026-12-31',
       974978.00, 2102349.00, 2438724.84, 20,
       'Montos ANTES de IVA 16% (cláusula SEGUNDA): mín $974,978.00, máx $2,102,349.00; '
       || 'importe_maximo_contrato = máx con IVA ($2,438,724.84). '
       || '73 conceptos del Anexo 1 (precio unitario antes de IVA), validados: '
       || 'Σ precio×cant_min = mínimo y Σ precio×cant_max = máximo del contrato. '
       || 'Proveedor y cuenta heredados del contrato de Promotora más reciente. '
       || 'Falta ligar dictamen/IMKK036 y, si el monto es del OOAD, el tramo HGZ 2. '
       || 'Alta ' || to_char(current_date,'DD/MM/YYYY') || ' con el PDF del contrato formalizado.'
from contratos a
where a.proveedor_id = (select id from proveedores where razon_social ilike 'PROMOTORA MEDICA AGUASCALIENTES%' limit 1)
  and a.numero_interno like 'S6M%'
  and not exists (select 1 from contratos where numero_interno = 'S6M0115')
order by a.vigencia_inicio desc nulls last
limit 1;

-- 2) Conceptos (73 estudios del Anexo 1; orden = número de partida 46..118)
insert into contrato_servicios (contrato_id, nombre_servicio, precio_unitario, orden)
select c.id, v.nombre, v.precio, v.orden
from contratos c
cross join (values
  ('ANGIORESONANCIA MAGNETICA CON ANESTESIA', 6510.00, 46),
  ('CAMPIMETRÍA', 1799.00, 47),
  ('CPRE CON LITOTRIPSIA CON ASISTENCIA DE ANESTECIA', 6700.00, 48),
  ('CPRE CON PROTESIS BILIAR METALICA CON ASISTENCIA DE ANESTECIA', 1500.00, 49),
  ('COLANGIORESONANCIA', 6510.00, 50),
  ('COLANGIORESONANCIA CON ANESTESIA', 6510.00, 51),
  ('CPRE CON PROTESIS BILIAR CON ASISTENCIA DE ANESTESIA', 12200.00, 52),
  ('CPRE CON TOMA DE BIOPSIA CON ASISTENCIA DE ANESTESIA', 14200.00, 53),
  ('CPRE CON TOMA DE BIOPSIA Y PROTESIS BILIAR CON ASISTENCIA DE ANESTESIA', 14700.00, 54),
  ('CPRE SIMPLE CON ASISTENCIA DE ANESTESIA', 19000.00, 55),
  ('CPRE SIMPLE PORTATIL CON ASISTENCIA DE ANESTESIA', 1150.00, 56),
  ('DOSIS DE YODO DE 10 A 200 MC', 20000.00, 57),
  ('DOSIS TERAPEUTICA (10 - 100MCI)', 20000.00, 58),
  ('ECOCARDIOGRAMA ADULTO Y PEDIATRICO (INCLUYE NEONATOS) PORTATIL', 1600.00, 59),
  ('ECOCARDIOGRAMA CON DOBUTAMINA', 4800.00, 60),
  ('ECOCARDIOGRAMA CONVENCIONAL ADULTO Y PEDIATRICO (INCLUYE NEONATOS)', 1650.00, 61),
  ('ECOCARDIOGRAMA TRANSESOFAGICO', 2700.00, 62),
  ('ENDOSCOPIA GASTROESOFAGICA MAS ESCLEROTERAPIA CON POLIDOCANOL Y ASISTENCIA ANESTESICA', 4450.00, 63),
  ('ENDOSCOPIAS ALTAS PEDIATRICAS CON ANESTESIA', 5800.00, 64),
  ('ENDOSCOPIAS ALTAS PORTATIL CON ANESTESIA ADULTO Y PEDIATRICO', 500.00, 65),
  ('ENDOSCOPIAS ALTAS PORTATIL CON ANESTESIA ADULTO Y PEDIATRICO CON TOMA DE BIOPSIA', 500.00, 66),
  ('FLUORANGIOGRAFÍA RETINIANA', 1799.00, 67),
  ('GAMAGRAMA DE GLÁNDULAS SALIVALES', 2000.00, 68),
  ('GAMAGRAMA HEPATICO', 3000.00, 69),
  ('GAMAGRAMA OSEO (RASTREO)', 5000.00, 70),
  ('GAMAGRAMA OSEO CON UBIQUISIDINA', 2000.00, 71),
  ('GAMAGRAMA OSEO GENERAL', 5000.00, 72),
  ('GAMAGRAMA PARATIROIDEO CON MIBI', 3000.00, 73),
  ('GAMAGRAMA PERFUSORIO CON TECNECIO 99', 14500.00, 74),
  ('GAMAGRAMA PERFUSORIO MIOCARDICO SPECT', 14500.00, 75),
  ('GAMAGRAMA PULMONAR PERFUSORIO Y VENTILATORIO', 1000.00, 76),
  ('GAMAGRAMA RENAL DINÁMICO Y SECUENCIAL', 4000.00, 77),
  ('GAMAGRAMA RENAL MAG3 CON DIURETICO', 4500.00, 78),
  ('GAMAGRAMA TIROIDEO', 3000.00, 79),
  ('HOLTER', 1950.00, 80),
  ('PRUEBA DE ESFUERZO', 1000.00, 81),
  ('RASTREO CORPORAL CON IODO 131', 2000.00, 82),
  ('RASTREO TIROIDEO CON I131', 3400.00, 83),
  ('REHABILITACION CARDIACA', 280.00, 84),
  ('RESONANCIA CONTRASTADA DOS REGIONES', 6045.00, 85),
  ('RESONANCIA MAGENTICA CONTRASTADA 1 REGION CON APOYO DE ANESTESIA', 6510.00, 86),
  ('RESONANCIA MAGNETICA PROSTATA', 6510.00, 87),
  ('RESONANCIA SIMPLE DOS REGIONES', 6045.00, 88),
  ('RM ABDOMEN INFERIOR CONTRASTADO', 2325.00, 89),
  ('RM ANGIO CRANEO CONTRASTADA', 4185.00, 90),
  ('RM ANGIO CRANEO SIMPLE', 6510.00, 91),
  ('RM CADERAS CONTRASTADA', 2325.00, 92),
  ('RM COLUMNA CERVICAL SIMPLE', 6510.00, 93),
  ('RM COLUMNA DORSAL CONTRASTADA', 4185.00, 94),
  ('RM COLUMNA DORSAL SIMPLE', 4185.00, 95),
  ('RM COLUMNA LUMBAR CONTRASTADA', 4185.00, 96),
  ('RM CRANEO SIMPLE', 7440.00, 97),
  ('RM CUELLO CONTRASTADA', 2325.00, 98),
  ('RM CUELLO SIMPLE', 2325.00, 99),
  ('RM HOMBRO SIMPLE', 6510.00, 100),
  ('RM PIE SIMPLE', 10.00, 101),
  ('RM TOBILLO SIMPLE', 4185.00, 102),
  ('TAC OPTICA COHERENTE DE MACULA', 1999.00, 103),
  ('TAC OPTICA COHERENTE DE NERVIO OPTICO', 1999.00, 104),
  ('TC ANGIO CORAZON', 3255.00, 105),
  ('US OCULAR MODO B (OJO IZQUIERDO, OJO DERECHO)', 349.00, 106),
  ('YAG LASER', 1799.00, 107),
  ('CAPSULA ENDOSCOPICA', 5600.00, 108),
  ('CPRE CON TOMA DE BIOPSIA Y PROTESIS BILIAR PORTATIL CON ASISTENCIA DE ANESTESIA', 1150.00, 109),
  ('CPRE para retiro de Protesis con Asistencia de Anestesia', 1700.00, 110),
  ('PANANGIOGRAFIA CEREBRAL CON ASISTENCIA DE ANESTESIA', 36270.00, 111),
  ('PRUEBA DE INCLINACION', 800.00, 112),
  ('RESONANCIA CONTRASTADA UNA REGION', 4650.00, 113),
  ('RESONANCIA MAGNETICA SIMPLE UNA REGION CON APOYO DE ANESTESIA CONTRASTADA', 6510.00, 114),
  ('RM COLUMNA CERVICAL CONTRASTADA', 4185.00, 115),
  ('RM COLUMNA LUMBAR SIMPLE', 7440.00, 116),
  ('RM CRANEO CONTRASTADA', 6510.00, 117),
  ('GAMAGRAMA CON UBICIDINA DOSIS DE 10 A 200 MC', 10.00, 118)
) as v(nombre, precio, orden)
where c.numero_interno = 'S6M0115'
on conflict (contrato_id, nombre_servicio) do nothing;

-- 3) Verificación (debe salir 1 fila con conceptos = 73)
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
where  c.numero_interno = 'S6M0115';

commit;
