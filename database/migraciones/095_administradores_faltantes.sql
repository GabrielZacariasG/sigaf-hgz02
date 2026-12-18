-- =====================================================================
-- SIGAF · 095 · Administrador de contrato en los 9 contratos que no lo tenían
-- Fecha: 15/12/2026 · Propuesta para revisión de Gabriel
-- El administrador firma el acto conciliatorio; sin él, el acta sale con la firma en blanco.
--
-- A) Los dio Gabriel (check list de conciliaciones, 15/12/2026):
--    988T0823-036            Biodist · banco de sangre        → Lic. Rubén Pizaña González
--    050GYR032N05725-092-00  Reliable · digitalización        → Ing. Aldo Gabriel Ponce Serna
--    D6M0019                 Ana Karen Pérez · víveres        → Dra. Hilda Mónica López Cervantes
--    D6M0029                 Medina León · víveres            → Ing. Julio Cesar Moreno Ortega
--    (nombres escritos igual que en los otros contratos de SIGAF que ya los tienen)
--
-- B) PROBABLES, deducidos de SIGAF (confírmalos antes de correr; si alguno no es, borra su renglón):
--    050GYR988T00525-020-00  PISA · DPCA       → Dra. María Josefina Rodal Díaz  (los otros 3 contratos PISA y
--    050GYR988T01924-001-00  PISA · DPA        → Dra. María Josefina Rodal Díaz   todos los de diálisis y
--    050GYR988T02024-001-00  PISA · DPCA       → Dra. María Josefina Rodal Díaz   hemodiálisis intramuros la tienen)
--    050GYR032N09825-108-00  UCN · hemodiálisis extramuros → Dra. María Josefina Rodal Díaz (mismo criterio;
--                            es el único subrogado de hemodiálisis, es el menos seguro)
--    050GYR988N00125-001-00  Productos Hospitalarios · mezclas → Dra. Lourdes Andrade Navarro
--                            (los otros 3 contratos de Productos Hospitalarios, misma cuenta 51331024)
--
-- SEGURO: solo llena contratos que hoy NO tienen administrador. Correrlo dos veces no hace nada.
-- Cómo: SQL Editor de Supabase → Run. Debe regresar 9 filas (menos las que borres del bloque B).
-- =====================================================================

with nv (numero_interno, administrador) as (values
  -- A) Dados por Gabriel
  ('988T0823-036',           'Lic. Rubén Pizaña González'),
  ('050GYR032N05725-092-00', 'Ing. Aldo Gabriel Ponce Serna'),
  ('D6M0019',                'Dra. Hilda Mónica López Cervantes'),
  ('D6M0029',                'Ing. Julio Cesar Moreno Ortega'),
  -- B) Probables (confirmar)
  ('050GYR988T00525-020-00', 'Dra. María Josefina Rodal Díaz'),
  ('050GYR988T01924-001-00', 'Dra. María Josefina Rodal Díaz'),
  ('050GYR988T02024-001-00', 'Dra. María Josefina Rodal Díaz'),
  ('050GYR032N09825-108-00', 'Dra. María Josefina Rodal Díaz'),
  ('050GYR988N00125-001-00', 'Dra. Lourdes Andrade Navarro'))
update contratos c
   set administrador_contrato = nv.administrador
  from nv
 where c.numero_interno = nv.numero_interno
   and coalesce(btrim(c.administrador_contrato), '') = ''
returning c.numero_interno, c.administrador_contrato;
