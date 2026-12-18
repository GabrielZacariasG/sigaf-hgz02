-- =====================================================================
-- SIGAF · 069 · Número corto de FINAT (numero_alterno) para los 6 contratos de servicios generales 2826
-- Fecha: 18/11/2026 · El número sale del 1043: es el "Contrato" de los CR de las facturas de cada contrato.
-- Solo llena numero_alterno si está vacío. Se puede correr dos veces. Falta el dictamen de cada uno (lo da Gabriel).
-- =====================================================================
update contratos c set numero_alterno = v.alterno
from (values
  ('050GYR032N02826-078-00', 'S6M0085'),
  ('050GYR032N02826-080-00', 'S6M0087'),
  ('050GYR032N02826-081-00', 'S6M0084'),
  ('050GYR032N02826-083-00', 'S6M0081'),
  ('050GYR032N02826-084-00', 'S6M0080'),
  ('050GYR032N2826-085-00',  'S6M0083')
) as v(numero, alterno)
where c.numero_interno = v.numero and coalesce(c.numero_alterno, '') = '';

select c.numero_interno, c.numero_alterno, c.dictamen_numero, p.razon_social
from contratos c join proveedores p on p.id = c.proveedor_id
where c.numero_interno ilike '050GYR032N%2826%'
order by c.numero_interno;
