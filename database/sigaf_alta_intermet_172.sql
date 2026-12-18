-- =====================================================================
-- SIGAF · Alta del contrato 050GYR032N10626-172-00
--   Proveedor : INTERMET S.A. DE C.V. (no. 30058, ya existe en el catálogo; se reutiliza)
--   Objeto    : Servicio Médico Integral de Procedimientos de Mínima Invasión (Paquete 1)
--   Cuenta    : 51331015 (misma partida y proveedor que el contrato base 988T01723-022)
--   Admin.    : Dra. Hilda Mónica López Cervantes, Coordinadora de Prevención y Atención
--               a la Salud (declaración I.3).
--   Vigencia  : 01/noviembre/2026 – 31/diciembre/2026 (cláusula SEXTA).
--   Procedim. : Invitación a cuando menos tres personas nacional electrónica
--               IA-50-GYR-050GYR032-N-106-2026, fallo del 30/10/2026. CDP de la cuenta 51331015,
--               solicitud 0000020526-2026 del 04/09/2026. Firmado el 20/11/2026.
--   Fuente    : PDF reenviado por Nayeli el 03/12/2026 ("para carga en sigaf").
--
--   MONTOS (cláusula SEGUNDA; el contrato los da ANTES de IVA, IVA 16%):
--     mínimo  $1,551,724.14 sin IVA  × 1.16 = $1,800,000.00 con IVA
--     máximo  $3,879,310.34 sin IVA  × 1.16 = $4,500,000.00 con IVA
--   En SIGAF los montos van CON IVA (como los demás contratos).
--
--   CONCEPTOS: solo los renglones del HGZ No. 2 (en el contrato también vienen HGZ 1,
--   HGZ 3 y UMAA). Precios unitarios SIN IVA, igual que en el CM3:
--     · 15 procedimientos: renglones 42 a 56.
--     ·  13 bienes de consumo complementarios: renglones 34 a 46.
--
-- Es idempotente: no duplica si ya existe. Se corre en el SQL Editor de Supabase.
-- =====================================================================
begin;

-- 1) Contrato
insert into contratos (numero_interno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, tope_ampliacion_pct, comentarios)
select '050GYR032N10626-172-00',
       (select proveedor_id from contratos where numero_interno = '988T01723-022' limit 1),
       (select partida_id   from contratos where numero_interno = '988T01723-022' limit 1),
       'Dra. Hilda Mónica López Cervantes',
       'Servicio Médico Integral de Procedimientos de Mínima Invasión (Paquete 1)',
       date '2026-11-01', date '2026-12-31',
       1800000.00, 4500000.00, 20,
       'Invitación a cuando menos tres personas nacional electrónica IA-50-GYR-050GYR032-N-106-2026 (fallo 30/10/2026). '
       || 'CDP 51331015 solicitud 0000020526-2026. Montos del contrato antes de IVA: mín $1,551,724.14 / máx $3,879,310.34; '
       || 'aquí van CON IVA (×1.16). Conceptos: solo renglones del HGZ 2 (procedimientos 42-56 y BCC 34-46), precios SIN IVA. '
       || 'Alta 03/12/2026 con el PDF que reenvió Nayeli.'
where not exists (select 1 from contratos where numero_interno = '050GYR032N10626-172-00');

-- 2) Conceptos del HGZ 2 (precio unitario sin IVA)
insert into contrato_servicios (contrato_id, nombre_servicio, precio_unitario, orden)
select c.id, v.nombre, v.precio, v.orden
from contratos c
cross join (values
  -- Procedimientos (renglones 42-56)
  ( 1, '10.02.003 Cirugía funcional endoscópica de nariz, senos paranasales y estructuras anexas adulto', 7062.00),
  ( 2, '10.02.004 Cirugía endoscópica de oído medio adulto', 4927.00),
  ( 3, '10.03.001 Histeroscopía básica', 3611.00),
  ( 4, '10.06.002 Apendicectomía laparoscópica adulto', 6987.00),
  ( 5, '10.06.004 Cirugía de hiato esofágico adulto', 8729.00),
  ( 6, '10.06.006 Cirugía de quiste hepático adulto', 5049.00),
  ( 7, '10.06.010 Colecistectomía laparoscópica adulto', 6644.00),
  ( 8, '10.06.011 Colecistectomía con exploración de vía biliar adulto', 5425.00),
  ( 9, '10.06.017 Esplenectomía no asistida adulto', 18323.00),
  (10, '10.06.024 Laparoscopía con toma de biopsia adulto', 3509.00),
  (11, '10.06.025 Laparoscopía de ovario', 4976.00),
  (12, '10.06.044 Plastía inguinal por laparoscopía con prótesis', 8095.00),
  (13, '10.06.058 Plastia de hernia diafragmática adulto', 20542.00),
  (14, '10.06.102 Apendicectomía laparoscópica pediátrica', 5591.00),
  (15, '10.06.110 Colecistectomía laparoscópica pediátrica', 5856.00),
  -- Bienes de consumo complementarios (renglones 34-46)
  (16, '10.02.901 Sonda de canal independiente hemostática universal de doble balón para control de epistaxis', 4200.00),
  (17, '10.02.902 Fresa cortante o esférica o cilíndrica para hueso duro y cartílago de 3.0 a 4.0 mm', 4836.00),
  (18, '10.02.903 Fresa para hueso de 4.0 a 4.5 mm de diámetro, angulación de 45° a 70°', 5278.00),
  (19, '10.04.912 Dilatador ureteral de balón, hidráulico de 6 mm X 10 cm, incluye sistema de inflado', 6800.00),
  (20, '10.06.902 Engrapadora articulada lineal laparoscópica con corte y cartuchos de 30 a 60 mm', 6600.00),
  (21, '10.06.903 Cartucho 30 a 35, 45, 60 mm de longitud con grapas de 1.0 a 4.5 mm de altura', 3990.00),
  (22, '10.06.906 Sistema de fijación biodegradable para fijación de malla', 11118.00),
  (23, '10.06.907 Sistema de fijación helicoidal de aleación de titanio para malla laparoscópica / o biodegradable', 8640.00),
  (24, '10.06.908 Clip vascular polímero mediano/largo, largo o extralargo', 1190.00),
  (25, '10.06.910 Drenaje flexible con diseño de 4 canales, 10 fr y 19 fr, con reservorio', 1354.00),
  (26, '10.06.911 Paquete de clips para cirugía laparoscópica de titanio, mediano o mediano/largo', 242.00),
  (27, '10.06.915 Bolsa colectora de espécimen pequeña o grande', 900.00),
  (28, '10.06.916 Pinza para bisturí ultrasónico compatible con equipo ofertado', 10920.00)
) as v(orden, nombre, precio)
where c.numero_interno = '050GYR032N10626-172-00'
  and not exists (select 1 from contrato_servicios cs where cs.contrato_id = c.id);

-- 3) Verificación (debe salir 1 fila: 28 conceptos, suma de precios $181,394.00)
select c.numero_interno, p.razon_social, pa.cuenta_finat, c.administrador_contrato,
       c.vigencia_inicio, c.vigencia_fin,
       to_char(c.monto_minimo,'FM999,999,999.00') as minimo_con_iva,
       to_char(c.monto_maximo,'FM999,999,999.00') as maximo_con_iva,
       (select count(*) from contrato_servicios cs where cs.contrato_id = c.id) as conceptos,
       (select sum(precio_unitario) from contrato_servicios cs where cs.contrato_id = c.id) as suma_precios
from contratos c
join proveedores p on p.id = c.proveedor_id
join partidas pa on pa.id = c.partida_id
where c.numero_interno = '050GYR032N10626-172-00';

commit;
