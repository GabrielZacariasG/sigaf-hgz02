-- =====================================================================
-- SIGAF · 063 · Corrige 14 facturas que tenían el CR de OTRA factura
-- Fecha: 18/11/2026 · Hallado con el diagnóstico 062 y el 1043 de todo 2026 (FINAT, por fecha de emisión).
-- En cada caso dos facturas de SIGAF compartían un CR; en FINAT ese CR es solo de una, y la otra tiene su
-- propio CR (mismo proveedor, mismo folio, mismo importe, pagado). Todas ya están pagadas.
--   factura (folio SIGAF)                     CR que tenía (de quién es)          CR correcto
--   BIODIST 4686    HGZ2-AM-HIST-000545       452078 (BIODIST 4689)               453980
--   RELIABLE FAC23281 HGZ2-INT-HIST-112       453748 (RELIABLE FAC23329)          457027
--   IGSA FVR202901  HGZ2-INT-HIST-037         453750 (IGSA FVR202465)             453751
--   BIODIST 5786    HGZ2-AM-HIST-000660       453840 (BIODIST 6188)               453833
--   BIODIST 6502    HGZ2-AM-HIST-000801       454039 (BIODIST 6500)               454311
--   BIODIST 6546    HGZ2-AM-HIST-000821       454397 (BIODIST 6236)               461822
--   BIODIST 6926    HGZ2-AM-HIST-000844       454553 (BIODIST 6913)               461820
--   BIODIST 6927    HGZ2-AM-HIST-000845       457755 (BIODIST 6928)               463776
--   B. IBARRA 4139  HGZ2-CE-2026-000393       458839 (B. IBARRA 4135)             459790
--   BIODIST 7591    HGZ2-AM-HIST-000018       465292 (BIODIST 7590)               466995
--   PISA 64012714   HGZ2-INT-HIST-034         468534 (PISA 64012719)              468530
--   BIODIST 8994    HGZ2-AM-HIST-000435       469572 (BIODIST 8626)               469239
--   BIODIST HD-8604 HGZ2-AM-HIST-000318       470085 (IGSA 725, $3,080,720.63)    470083
--   U.M. PILAR 1847 HGZ2-SS-HIST-000222       471420 (BIODIST 8014)               471720
-- Solo cambia el CR, y solo si la factura todavía tiene el CR equivocado y el folio coincide
-- (se puede correr dos veces). No toca estatus, fecha de pago ni pedido: el SELECT final los muestra
-- junto a lo que dice FINAT del CR correcto, para revisarlos.
-- =====================================================================
update facturas f set cr_contrarecibo = v.cr_nuevo
from (values
  ('HGZ2-AM-HIST-000545', '4686',     '452078', '00453980'),
  ('HGZ2-INT-HIST-112',   '23281',    '453748', '00457027'),
  ('HGZ2-INT-HIST-037',   '202901',   '453750', '00453751'),
  ('HGZ2-AM-HIST-000660', '5786',     '453840', '00453833'),
  ('HGZ2-AM-HIST-000801', '6502',     '454039', '00454311'),
  ('HGZ2-AM-HIST-000821', '6546',     '454397', '00461822'),
  ('HGZ2-AM-HIST-000844', '6926',     '454553', '00461820'),
  ('HGZ2-AM-HIST-000845', '6927',     '457755', '00463776'),
  ('HGZ2-CE-2026-000393', '4139',     '458839', '00459790'),
  ('HGZ2-AM-HIST-000018', '7591',     '465292', '00466995'),
  ('HGZ2-INT-HIST-034',   '64012714', '468534', '00468530'),
  ('HGZ2-AM-HIST-000435', '8994',     '469572', '00469239'),
  ('HGZ2-AM-HIST-000318', '8604',     '470085', '00470083'),
  ('HGZ2-SS-HIST-000222', '1847',     '471420', '00471720')
) as v(folio_ingreso, folio, cr_viejo, cr_nuevo)
where f.folio_ingreso = v.folio_ingreso
  and ltrim(regexp_replace(coalesce(f.cr_contrarecibo, ''), '\D', '', 'g'), '0') = v.cr_viejo
  and regexp_replace(f.folio_proveedor, '\D', '', 'g') like '%' || v.folio;

-- Revisión: deben salir las 14 con su CR nuevo, importe igual al de FINAT y pagadas en FINAT
select f.folio_ingreso, f.folio_proveedor, f.importe_factura, f.cr_contrarecibo, f.estatus_general,
       f.fecha_pago, f.numero_pedido, f.numero_recepcion,
       c.importe as importe_finat, c.estado_pago as pago_finat, c.fecha_prog_pago as fecha_prog_finat,
       c.pedido as pedido_finat, c.recepcion as recepcion_finat
from facturas f
left join lateral (select max(importe) importe, max(estado_pago) estado_pago, max(fecha_prog_pago) fecha_prog_pago,
                          max(pedido) pedido, max(recepcion) recepcion
                   from comprobantes_ooad o
                   where ltrim(o.cbte, '0') = ltrim(regexp_replace(f.cr_contrarecibo, '\D', '', 'g'), '0')) c on true
where f.folio_ingreso in ('HGZ2-AM-HIST-000545', 'HGZ2-INT-HIST-112', 'HGZ2-INT-HIST-037', 'HGZ2-AM-HIST-000660',
  'HGZ2-AM-HIST-000801', 'HGZ2-AM-HIST-000821', 'HGZ2-AM-HIST-000844', 'HGZ2-AM-HIST-000845', 'HGZ2-CE-2026-000393',
  'HGZ2-AM-HIST-000018', 'HGZ2-INT-HIST-034', 'HGZ2-AM-HIST-000435', 'HGZ2-AM-HIST-000318', 'HGZ2-SS-HIST-000222')
order by f.folio_ingreso;
