-- =====================================================================
-- SIGAF · 064 · Diagnóstico: comprobantes vivos del HGZ 2 (UI 010102) de 2026 que SIGAF no tiene, por CUENTA
-- Fecha: 18/11/2026 · SOLO LECTURA. Sirve para separar lo que SIGAF sí debería tener (cuentas que se llevan
-- factura por factura) de lo que no se captura en SIGAF (servicios, viáticos, etc.).
-- sigaf_lleva = cuántas facturas tiene SIGAF en esa cuenta (0 = SIGAF no lleva esa cuenta).
-- =====================================================================
with cr_sigaf as (
  select distinct ltrim(regexp_replace(cr_contrarecibo, '\D', '', 'g'), '0') as cr
  from facturas where not anulada and coalesce(cr_contrarecibo, '') <> ''
),
vivos as (
  select ltrim(regexp_replace(cbte, '\D', '', 'g'), '0') as cr
  from comprobantes_ooad group by 1 having bool_or(estado_entrada <> 'X')
),
lin as (
  select o.cuenta, ltrim(regexp_replace(o.cbte, '\D', '', 'g'), '0') as cr, o.proveedor, o.importe_cuenta, o.estado_pago
  from comprobantes_ooad o
  join vivos v on v.cr = ltrim(regexp_replace(o.cbte, '\D', '', 'g'), '0')
  where o.ui = '010102' and o.estado_entrada <> 'X' and o.fecha_emision >= date '2026-01-01'
    and not exists (select 1 from cr_sigaf s where s.cr = ltrim(regexp_replace(o.cbte, '\D', '', 'g'), '0'))
),
lleva as (
  select p.cuenta_finat as cuenta, count(*) as n
  from facturas f join partidas p on p.id = f.partida_id
  where not f.anulada group by 1
)
select l.cuenta,
       coalesce(max(ll.n), 0) as sigaf_lleva,
       count(distinct l.cr) as comprobantes,
       round(sum(l.importe_cuenta), 2) as importe_hgz2,
       count(distinct l.cr) filter (where l.estado_pago = 'P') as pagados,
       left(string_agg(distinct l.proveedor, ' | '), 220) as proveedores
from lin l left join lleva ll on ll.cuenta = l.cuenta
group by l.cuenta
order by (coalesce(max(ll.n), 0) > 0) desc, sum(l.importe_cuenta) desc;
