-- =====================================================================
-- SIGAF · 084 · Corrige el precio del Gamagrama Perfusorio Miocárdico SPECT en folios de subrogados
-- Fecha: 25/11/2026
-- PROBLEMA: en los folios del Avance SMS, el estudio "GAMAGRAMA PERFUSORIO MIOCÁRDICO SPECT" quedó
--   cargado con importe $17,864 (= 15,400 × 1.16), pero el precio de contrato es $14,500 (= $16,820 con IVA).
--   Son $1,044 de más por estudio. Eso descuadra el selector de folios al capturar la factura
--   (ej. Promotora S6M0047, factura 086493: 3 folios SPECT → +$3,132 de más).
-- NOTA: el importe de los folios se guarda CON IVA (verificado: CPRE 19,000 × 1.16 = 22,040 sí cuadra).
-- SE CORRIGEN SOLO FOLIOS EN DEVENGO (factura_id IS NULL). Los ya FACTURADOS no se tocan: están
--   ligados a facturas ya pagadas; si traen el mismo error se revisan por separado (ver Parte A).
-- Correrlo dos veces no hace daño: el UPDATE solo toca los que siguen con el precio malo ($17,864).
-- =====================================================================

-- ---------------------------------------------------------------------
-- PARTE A · DIAGNÓSTICO  (correr PRIMERO y revisar antes del UPDATE)
-- ---------------------------------------------------------------------

-- A1 · Todos los folios de SPECT (cualquier contrato): precio actual vs precio de contrato.
select
  c.numero_interno                                               as contrato,
  case when sf.factura_id is null and not sf.cancelado then 'DEVENGO'
       when sf.cancelado then 'CANCELADO' else 'FACTURADO' end    as estatus,
  sf.folio, sf.paciente, sf.estudio, coalesce(sf.cantidad,1)      as cant,
  sf.importe                                                     as importe_actual_con_iva,
  cs.precio_unitario                                            as precio_contrato_sin_iva,
  round(cs.precio_unitario * 1.16 * coalesce(sf.cantidad,1), 2)  as importe_correcto_con_iva,
  round(sf.importe - cs.precio_unitario * 1.16 * coalesce(sf.cantidad,1), 2) as diferencia
from subrogados_folios sf
join contratos c on c.id = sf.contrato_id
left join contrato_servicios cs
       on cs.contrato_id = sf.contrato_id
      and cs.nombre_servicio ilike '%PERFUSORIO%MIOC%SPECT%'
where sf.estudio ilike '%PERFUSORIO%MIOC%SPECT%'
order by estatus, contrato, sf.folio;

-- A2 · ¿Existe un folio de US OCULAR MODO B (el que falta en la factura 086493) en cualquier contrato/mes?
select
  c.numero_interno                                               as contrato,
  case when sf.factura_id is null and not sf.cancelado then 'DEVENGO'
       when sf.cancelado then 'CANCELADO' else 'FACTURADO' end    as estatus,
  sf.folio, sf.fecha, sf.paciente, sf.estudio, sf.importe
from subrogados_folios sf
join contratos c on c.id = sf.contrato_id
where sf.estudio ilike '%US OCULAR%' or sf.estudio ilike '%OCULAR MODO B%'
order by estatus, contrato, sf.folio;

-- ---------------------------------------------------------------------
-- PARTE B · CORRECCIÓN  (correr DESPUÉS de revisar la Parte A)
--   Solo folios en DEVENGO del contrato S6M0047 que están al precio malo ($17,864).
--   El guard "sf.importe = 17864.00" evita tocar folios combinados o con cantidad distinta.
-- ---------------------------------------------------------------------
update subrogados_folios sf
set importe        = round(cs.precio_unitario * 1.16 * coalesce(sf.cantidad,1), 2),
    actualizado_at = now()
from contratos c
join contrato_servicios cs
  on cs.contrato_id = c.id
 and cs.nombre_servicio ilike '%PERFUSORIO%MIOC%SPECT%'
where c.numero_interno = 'S6M0047'
  and sf.contrato_id   = c.id
  and sf.estudio ilike '%PERFUSORIO%MIOC%SPECT%'
  and sf.factura_id is null
  and sf.cancelado = false
  and sf.importe = 17864.00;

-- B2 · Verificación: los SPECT en devengo de S6M0047 deben quedar en $16,820.
select sf.folio, sf.paciente, sf.estudio, sf.importe
from subrogados_folios sf
join contratos c on c.id = sf.contrato_id
where c.numero_interno = 'S6M0047'
  and sf.estudio ilike '%PERFUSORIO%MIOC%SPECT%'
  and sf.factura_id is null and not sf.cancelado
order by sf.folio;
