-- =====================================================================
-- SIGAF · 085 · Cuadre de víveres (51221001) contra FINAT
-- Fecha: 27/11/2026 · Pedido por Gabriel
-- Fuente: N_AP_IMSS_1043 de todo 2026 (22 quincenas, 01/01–27/11, completas) cruzado CR por CR con el reporte
-- "Acto conciliatorio" de SIGAF. D6M0019, D6M0033, D6M0034 y D6M0107 ya cuadran al centavo. Aquí van:
--
-- 1) D6M0018 (Romo Alba, ene–feb, dictamen 0000059287-2026): la factura (FEB) 20178 por $22,288.30,
--    CR 00462802, es del HGZ 2 (glosó YMOLINA01) pero FINAT la cargó COMPLETA a la UI 010103 (HGZ 3):
--    $18,171.54 + $4,116.76. Es un apoyo RECIBIDO. Pagado (programado 04/06/2026).
--    Resultado esperado: gasto y pagos del HGZ 2 en D6M0018 = $1,456,446.00 = enlace → saldo $0.00
--    (hoy SIGAF marca −$22,288.30, que no es rebase).
--
-- 2) D6M0029 (Medina León, agua en garrafones, dictamen 0000056673-2026): FINAT trae $54,987.00 con UI 010102 y
--    SIGAF $32,019.00. Faltan 8 facturas propias del HGZ 2 (UI 010102, C.C. 200217, una sola UI cada una).
--    (Las 3047, 3188 y 3392 son facturas repartidas entre unidades; SIGAF ya tiene su parte como apoyo dado.)
--      CR 00459342 (FEB) 03049    $3,586.00  factura 03/03/2026  pagada (prog. 11/05/2026)
--      CR 00458281 (MARZO) 3128   $2,266.00  factura 02/04/2026  pagada (prog. 30/04/2026)
--      CR 00461282 (ABR) 3191     $2,552.00  factura 05/05/2026  pagada (prog. 01/06/2026)
--      CR 00463761 (MAY) 3254     $2,288.00  factura 02/06/2026  pagada (prog. 29/06/2026)
--      CR 00466877 (JUN) 3325     $2,354.00  factura 02/07/2026  pagada (prog. 30/07/2026)
--      CR 00471467 (JUL) 3393     $2,794.00  factura 05/08/2026  pagada (prog. 17/09/2026)
--      CR 00472852 (AGO) 3505     $2,112.00  factura 10/09/2026  pagada (prog. 01/10/2026)
--      CR 00478359 (OCT) 3674     $5,016.00  factura 10/11/2026  SIN PAGAR (prog. 02/12/2026) → en trámite OOAD
--    Total $22,968.00. Fecha de pago = fecha programada del 1043 (el 1043 no trae la fecha real de pago).
--    La 3049 tuvo 3 CR eliminados (00456161, 00456415, 00457348, como "(ENE)"); el vigente dice (FEB): se registra en febrero.
--    Resultado esperado: gasto facturado D6M0029 = $54,987.00 (= FINAT).
--
-- 3) D6M0032: la A-21538 ($3,058.83) tiene el CR 00479188, que FINAT ELIMINÓ el 24/11/2026 (Estado Ppto N).
--    No hay CR nuevo en el 1043 al 27/11. NO se cambia nada: SIGAF ya lo marca en Comprobantes ("CR eliminados,
--    buscar el nuevo"). Revisar el motivo en FINAT: Cuentas a Pagar > Comprobantes > Mantenimiento >
--    Bitácora Cbtes. Eliminados (UN 00001, comprobante 00479188). Abajo solo una consulta de revisión.
--
-- SEGURO: correrlo dos veces no duplica (marca [CUADRE-085 ...] en apoyos; en facturas no da de alta si ya existe
-- una factura viva de ese proveedor con ese folio). Cómo: SQL Editor → Run.
-- =====================================================================

-- 1) D6M0018: apoyo recibido del HGZ 3
insert into contrato_apoyos (contrato_id, dictamen, ui_destino, factura_txt, importe, fecha, estado, fecha_gasto, nota, tipo)
select c.id, '0000059287-2026', '010103', '(FEB) 20178', 22288.30, date '2026-06-04', 'gasto', date '2026-06-04',
       'Apoyo recibido: la UI 010103 pagó todo el CR (1043) [CUADRE-085 CR 00462802 010103]', 'recibido'
  from contratos c
 where c.numero_interno = 'D6M0018'
   and not exists (select 1 from contrato_apoyos x where x.nota like '%[CUADRE-085 CR 00462802 010103]%');

-- 2) D6M0029: 8 facturas del HGZ 2 que faltan en SIGAF
with nv (n, folio, f_factura, p_ini, p_fin, importe, gen, cr, f_pago) as (values
  (1, '3049', date '2026-03-03', date '2026-02-01', date '2026-02-28', 3586.00, 'gasto_reflejado', '00459342', date '2026-05-11'),
  (2, '3128', date '2026-04-02', date '2026-03-01', date '2026-03-31', 2266.00, 'gasto_reflejado', '00458281', date '2026-04-30'),
  (3, '3191', date '2026-05-05', date '2026-04-01', date '2026-04-30', 2552.00, 'gasto_reflejado', '00461282', date '2026-06-01'),
  (4, '3254', date '2026-06-02', date '2026-05-01', date '2026-05-31', 2288.00, 'gasto_reflejado', '00463761', date '2026-06-29'),
  (5, '3325', date '2026-07-02', date '2026-06-01', date '2026-06-30', 2354.00, 'gasto_reflejado', '00466877', date '2026-07-30'),
  (6, '3393', date '2026-08-05', date '2026-07-01', date '2026-07-31', 2794.00, 'gasto_reflejado', '00471467', date '2026-09-17'),
  (7, '3505', date '2026-09-10', date '2026-08-01', date '2026-08-31', 2112.00, 'gasto_reflejado', '00472852', date '2026-10-01'),
  (8, '3674', date '2026-11-10', date '2026-10-01', date '2026-10-31', 5016.00, 'en_tramite_ooad', '00478359', null::date)),
con as (
  select nv.*, c.id as contrato_id, c.partida_id, c.proveedor_id, pa.capitulo_id
    from nv
    join contratos c on c.numero_interno = 'D6M0029'
    join partidas pa on pa.id = c.partida_id
   where not exists (select 1 from facturas f where f.proveedor_id = c.proveedor_id and f.anulada = false
                       and ltrim(regexp_replace(f.folio_proveedor, '\D', '', 'g'), '0') = ltrim(nv.folio, '0'))
),
num as (
  select con.*, (select coalesce(max(substring(f.folio_ingreso from '(\d+)$')::int), 0) from facturas f where f.folio_ingreso like 'HGZ2-AMC-2026-%')
                + row_number() over (order by con.n) as consecutivo
    from con
),
ins as (
  insert into facturas (
    folio_ingreso, folio_proveedor, fecha_factura, capitulo_id, partida_id, contrato_id, proveedor_id,
    periodo_inicio, periodo_fin, importe_factura, tasa_iva,
    estatus_general, estatus_firmas, estatus_pedido_recepcion, cr_contrarecibo, fecha_pago, origen_migracion, created_by
  )
  select 'HGZ2-AMC-2026-' || lpad(num.consecutivo::text, 6, '0'), num.folio, num.f_factura, num.capitulo_id, num.partida_id,
         num.contrato_id, num.proveedor_id, num.p_ini, num.p_fin, num.importe,
         coalesce((select f.tasa_iva from facturas f where f.contrato_id = num.contrato_id and f.anulada = false limit 1), 0),
         num.gen::estatus_general, 'autorizada_admin_contrato', 'generado', num.cr, num.f_pago,
         'Alta 27/11/2026 cuadre víveres vs 1043 de todo 2026 [CUADRE-085]: N_AP_IMSS_1043 cbte ' || num.cr,
         (select id from usuarios where nombre = 'Gabriel Zacarias' limit 1)
    from num
  returning folio_ingreso, folio_proveedor, importe_factura, estatus_general, cr_contrarecibo, fecha_pago
)
select * from ins order by folio_ingreso;

-- Revisión 1: apoyo de D6M0018
select c.numero_interno, a.tipo, a.ui_destino, a.importe, a.fecha_gasto, a.factura_txt
  from contrato_apoyos a join contratos c on c.id = a.contrato_id
 where c.numero_interno = 'D6M0018' and a.tipo = 'recibido';

-- Revisión 2: facturas de D6M0029 (debe sumar 54,987.00 sumando las 3 partes de apoyo dado: 5,000 + 3,829 + 4,688)
select count(*) as facturas, sum(importe_factura) as importe_facturas
  from facturas f join contratos c on c.id = f.contrato_id
 where c.numero_interno = 'D6M0029' and f.anulada = false;

-- Revisión 3 (solo lectura): A-21538 con CR eliminado
select f.folio_proveedor, f.importe_factura, f.estatus_general, f.cr_contrarecibo
  from facturas f join contratos c on c.id = f.contrato_id
 where c.numero_interno = 'D6M0032' and f.cr_contrarecibo in ('00479188', '479188');
