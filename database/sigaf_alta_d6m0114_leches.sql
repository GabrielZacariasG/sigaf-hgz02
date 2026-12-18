-- =====================================================================
-- SIGAF · Alta del contrato D6M0114 (Víveres 2026 · PARTIDA GRUPO 5 LECHE)
--   Núm. contrato : 050GYR032N09826-175-00 · Registro SAI: D6M0114
--   Proveedor     : C. Ana Karen Pérez Álvarez (persona física)
--                   — ya existe (misma de D6M0034 leches); se reutiliza.
--   Administrador : Dra. Hilda Mónica López Cervantes (declaración I.3).
--   Vigencia      : 17/nov/2026 – 31/dic/2026 (cláusula VIGENCIA).
--   Procedimiento : Licitación Pública Nacional LA-50-GYR-050GYR032-N-98-2026.
--   Montos        : IVA 0% (alimentos, art. 2°-A LIVA) — van tal cual, SIN ×1.16.
--                     mínimo  $110,800.00
--                     máximo  $277,000.00
--   Tope ampliación: 20%.
--   Conceptos     : 5 renglones del Anexo 1 (precios unitarios, páginas 24-28).
--                   Σ precios validados contra el PDF. grupo = 'Leche'.
--   Proveedor, partida (cuenta) y administrador se heredan del contrato
--   anterior D6M0034 (misma proveedora, misma cuenta de leches).
-- Idempotente: no duplica si ya existe. Correr en el SQL Editor de Supabase.
-- =====================================================================
begin;

-- 1) Contrato D6M0114 (hereda proveedor_id, partida_id y administrador de D6M0034)
insert into contratos (numero_interno, numero_alterno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, tope_ampliacion_pct, comentarios)
select 'D6M0114', '050GYR032N09826-175-00', a.proveedor_id, a.partida_id,
       coalesce(a.administrador_contrato, 'DRA. HILDA MÓNICA LÓPEZ'),
       'Adquisición de víveres 2026 (Partida Grupo 5 Leche) · contrato 050GYR032N09826-175-00',
       date '2026-11-17', date '2026-12-31',
       110800.00, 277000.00, 20,
       'Licitación Pública Nacional LA-50-GYR-050GYR032-N-98-2026. '
       || 'IVA 0% (alimentos, art. 2°-A LIVA): montos y precios tal cual. '
       || '5 conceptos del Anexo 1 (leche). Proveedora y cuenta heredadas de D6M0034. '
       || 'Alta ' || to_char(current_date,'DD/MM/YYYY') || ' con el PDF del contrato formalizado.'
from contratos a
where a.numero_interno = 'D6M0034'
  and not exists (select 1 from contratos where numero_interno = 'D6M0114');

-- 2) Conceptos (5 leches del Anexo 1, con grupo para el filtro de captura)
insert into contrato_servicios (contrato_id, nombre_servicio, grupo, precio_unitario, orden)
select c.id, v.nombre, v.grupo, v.precio, v.orden
from contratos c
cross join (values
  ('LECHE ENTERA DESLACTOSADA ULTRAPASTEURIZADA', 'Leche', 29.00, 1),
  ('LECHE ENTERA ULTRAPASTEURIZADA', 'Leche', 29.00, 2),
  ('LECHE ENTERA PASTEURIZADA', 'Leche', 13.00, 3),
  ('LECHE DESCREMADA ULTRAPASTEURIZADA', 'Leche', 29.00, 4),
  ('LECHE ULTRAPASTEURIZADA PARCIALMENTE DESCREMADA', 'Leche', 29.00, 5)
) as v(nombre, grupo, precio, orden)
where c.numero_interno = 'D6M0114'
on conflict (contrato_id, nombre_servicio) do nothing;

-- 3) Verificación (debe salir 1 fila con conceptos = 5)
select c.numero_interno, c.numero_alterno, p.razon_social, pa.cuenta_finat,
       c.administrador_contrato, c.vigencia_inicio, c.vigencia_fin,
       to_char(c.monto_minimo,'FM999,999,999.00') as minimo,
       to_char(c.monto_maximo,'FM999,999,999.00') as maximo,
       (select count(*) from contrato_servicios cs where cs.contrato_id = c.id) as conceptos
from   contratos c
join   proveedores p on p.id = c.proveedor_id
join   partidas pa   on pa.id = c.partida_id
where  c.numero_interno = 'D6M0114';

commit;
