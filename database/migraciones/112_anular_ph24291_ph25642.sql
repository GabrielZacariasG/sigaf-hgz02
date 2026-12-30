-- SIGAF · 112 · Anula dos facturas de compra emergente capturadas dos veces
-- (Proveedora Hospitalaria del Bajío) y las liga a la que se queda.
--   001359  PH24291  $410.00     -> se queda 001369 (PH24921, CR 00480872)
--   001384  PH25642  $39,672.00  -> se queda 001385 (enviada con SIGAF-EP-0345/2026)
-- Mismo proveedor, importe, clave, orden de compra y fecha. No borra nada.
-- Se puede correr dos veces.
begin;

do $$
declare r record; v_n int;
begin
  for r in select * from (values
      ('HGZ2-CE-2026-001359', 'HGZ2-CE-2026-001369', 410.00),
      ('HGZ2-CE-2026-001384', 'HGZ2-CE-2026-001385', 39672.00)
    ) as t(sobra, queda, importe)
  loop
    if exists (select 1 from facturas d join facturas o on o.id = d.sustituida_por_id
               where d.folio_ingreso = r.sobra and o.folio_ingreso = r.queda and d.anulada) then
      raise notice '% ya estaba anulada.', r.sobra;
      continue;
    end if;

    update facturas d
    set anulada = true, sustituida_por_id = o.id
    from facturas o
    where d.folio_ingreso = r.sobra and o.folio_ingreso = r.queda
      and d.importe_factura = r.importe and o.importe_factura = r.importe
      and d.proveedor_id = o.proveedor_id and d.clave_cbi = o.clave_cbi
      and d.fecha_factura = o.fecha_factura
      and coalesce(btrim(d.cr_contrarecibo), '') = '' and d.estatus_general = 'en_revision'
      and not d.anulada and not o.anulada;
    get diagnostics v_n = row_count;
    if v_n <> 1 then
      raise exception '% ya no está como se revisó. No se guardó nada.', r.sobra;
    end if;
  end loop;
end $$;

commit;

select f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.cr_contrarecibo, f.anulada,
       (select s.folio_ingreso from facturas s where s.id = f.sustituida_por_id) as sustituida_por
from facturas f
where f.folio_ingreso in ('HGZ2-CE-2026-001359','HGZ2-CE-2026-001369','HGZ2-CE-2026-001384','HGZ2-CE-2026-001385')
order by f.folio_ingreso;
