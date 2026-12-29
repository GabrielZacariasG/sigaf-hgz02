-- SIGAF · 111 · Factura A3839 (HGZ2-CE-2026-001354): el proveedor es MDSC PROJECT, no IGSA.
-- Fuente: 1043 de FINAT, CR 00480674, proveedor 0000152562, factura (NOV)3839, $13,800.00.
-- Solo toca esa factura y el número de proveedor de MDSC. Se puede correr dos veces.
begin;

do $$
declare v_mdsc uuid; v_igsa uuid; v_n int;
begin
  select id into strict v_mdsc from proveedores where razon_social = 'MDSC PROJECT SAPI DE CV';
  select id into strict v_igsa from proveedores where no_proveedor = '133957';

  if exists (select 1 from facturas where folio_ingreso = 'HGZ2-CE-2026-001354'
             and proveedor_id = v_mdsc and cr_contrarecibo = '00480674') then
    raise notice 'Ya estaba corregida.';
    return;
  end if;

  update proveedores set no_proveedor = '152562' where id = v_mdsc and no_proveedor is null;

  update facturas set proveedor_id = v_mdsc, cr_contrarecibo = '00480674'
  where folio_ingreso = 'HGZ2-CE-2026-001354' and folio_proveedor = 'A3839' and importe_factura = 13800
    and proveedor_id = v_igsa and cr_contrarecibo is null and not anulada;
  get diagnostics v_n = row_count;
  if v_n <> 1 then
    raise exception 'La factura ya no está como se revisó (% renglones). No se guardó nada.', v_n;
  end if;
end $$;

commit;

select f.folio_ingreso, f.folio_proveedor, p.razon_social, p.no_proveedor, f.importe_factura,
       f.cr_contrarecibo, f.estatus_general
from facturas f join proveedores p on p.id = f.proveedor_id
where f.folio_ingreso = 'HGZ2-CE-2026-001354';
