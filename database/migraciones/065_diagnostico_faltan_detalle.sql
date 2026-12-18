-- =====================================================================
-- SIGAF · 065 · Diagnóstico: los comprobantes vivos del HGZ 2 (2026) que SIGAF no tiene, SOLO de cuentas que
-- SIGAF sí lleva, uno por uno, con la factura de SIGAF que podría ser la misma.
-- Fecha: 18/11/2026 · SOLO LECTURA.
--   candidata_mismo_prov = factura de SIGAF del mismo proveedor (primera palabra) e importe ±1 peso
--   candidata_solo_importe = otras facturas de SIGAF con el mismo importe ±1 (otro proveedor), máx. 3
-- =====================================================================
with cr_sigaf as (
  select distinct ltrim(regexp_replace(cr_contrarecibo, '\D', '', 'g'), '0') as cr
  from facturas where not anulada and coalesce(cr_contrarecibo, '') <> ''
),
lleva as (
  select distinct p.cuenta_finat as cuenta
  from facturas f join partidas p on p.id = f.partida_id where not f.anulada
),
cb as (
  select ltrim(regexp_replace(o.cbte, '\D', '', 'g'), '0') as cr,
         max(o.proveedor) as proveedor, max(o.factura_txt) as factura_txt, min(o.fecha_emision) as emision,
         max(o.importe) as importe, sum(o.importe_cuenta) filter (where o.ui = '010102') as imp_hgz2,
         string_agg(distinct o.cuenta, ',') filter (where o.ui = '010102') as cuentas,
         bool_or(o.estado_pago = 'P') as pagado, max(o.fecha_prog_pago) as fprog,
         bool_and(o.estado_entrada = 'X') as eliminado
  from comprobantes_ooad o
  group by 1
),
falta as (
  select cb.* from cb
  where not cb.eliminado and cb.imp_hgz2 is not null and cb.emision >= date '2026-01-01'
    and not exists (select 1 from cr_sigaf s where s.cr = cb.cr)
    and exists (select 1 from lleva l where l.cuenta = any(string_to_array(cb.cuentas, ',')))
),
fs as (
  select f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo,
         upper(p.razon_social) as prov
  from facturas f left join proveedores p on p.id = f.proveedor_id
  where not f.anulada
)
select fa.cuentas as cuenta, lpad(fa.cr, 8, '0') as cr, fa.proveedor, fa.factura_txt,
       to_char(fa.emision, 'DD/MM/YYYY') as emision, fa.importe, fa.imp_hgz2,
       case when fa.pagado then 'pagado ' || coalesce(to_char(fa.fprog, 'DD/MM/YYYY'), '') else 'sin pagar' end as pago,
       (select string_agg(fs.folio_ingreso || ' · ' || fs.folio_proveedor || ' · ' || fs.estatus_general ||
                          ' · CR ' || coalesce(nullif(fs.cr_contrarecibo, ''), 'ninguno'), ' || ')
        from fs
        where (abs(fs.importe_factura - fa.importe) <= 1 or abs(fs.importe_factura - fa.imp_hgz2) <= 1)
          and split_part(fs.prov, ' ', 1) = split_part(upper(fa.proveedor), ' ', 1)) as candidata_mismo_prov,
       (select string_agg(x, ' || ') from (
          select fs.folio_ingreso || ' · ' || fs.prov || ' · ' || fs.folio_proveedor || ' · CR ' || coalesce(nullif(fs.cr_contrarecibo, ''), 'ninguno') as x
          from fs
          where (abs(fs.importe_factura - fa.importe) <= 1 or abs(fs.importe_factura - fa.imp_hgz2) <= 1)
            and split_part(fs.prov, ' ', 1) <> split_part(upper(fa.proveedor), ' ', 1)
          limit 3) z) as candidata_solo_importe
from falta fa
order by fa.cuentas, fa.emision;
