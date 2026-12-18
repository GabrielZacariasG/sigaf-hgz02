-- ============================================================================
-- Diagnóstico D6M0034 (Leches, Grupo 5) — ¿hay facturas fuera de la vigencia?
-- La jefa de Nutrición espera un faltante de ~$7,000 pero SIGAF marca $24,107.53.
-- La diferencia son 3 facturas con CR 00480373 rebotadas por "error de presupuesto"
-- ($17,635). Esto comprueba si ese rebote se debe a periodos fuera del contrato.
-- Solo lectura. Correr en el SQL Editor de Supabase.
-- ============================================================================

-- 1) Vigencia del contrato
select numero_interno, dictamen_numero, vigencia_inicio, vigencia_fin
from contratos
where numero_interno = 'D6M0034';

-- 2) Facturas pendientes (no gasto_reflejado) y su posición frente a la vigencia
with c as (
  select id, vigencia_inicio, vigencia_fin
  from contratos where numero_interno = 'D6M0034'
)
select
  f.folio_ingreso,
  f.fecha_factura,
  f.periodo_inicio,
  f.periodo_fin,
  f.importe_factura,
  f.cr_contrarecibo,
  f.estatus_general,
  c.vigencia_inicio,
  c.vigencia_fin,
  case
    when f.periodo_inicio < c.vigencia_inicio or f.periodo_fin > c.vigencia_fin
      then '** FUERA DE VIGENCIA **'
    else 'dentro'
  end as posicion
from facturas f
join c on c.id = f.contrato_id
where f.estatus_general <> 'gasto_reflejado'
order by posicion desc, f.periodo_inicio;

-- 3) Resumen: cuánto del pendiente cae fuera de la vigencia
with c as (
  select id, vigencia_inicio, vigencia_fin
  from contratos where numero_interno = 'D6M0034'
)
select
  case when f.periodo_inicio < c.vigencia_inicio or f.periodo_fin > c.vigencia_fin
       then 'FUERA de vigencia' else 'dentro de vigencia' end as grupo,
  count(*) as facturas,
  sum(f.importe_factura) as importe
from facturas f
join c on c.id = f.contrato_id
where f.estatus_general <> 'gasto_reflejado'
group by 1
order by 1;

-- 4) Las 3 del CR con error, al detalle (¿están fuera de vigencia?)
with c as (
  select id, vigencia_inicio, vigencia_fin
  from contratos where numero_interno = 'D6M0034'
)
select
  f.folio_ingreso, f.fecha_factura, f.periodo_inicio, f.periodo_fin,
  f.importe_factura, f.cr_contrarecibo,
  case when f.periodo_inicio < c.vigencia_inicio or f.periodo_fin > c.vigencia_fin
       then '** FUERA DE VIGENCIA **' else 'dentro' end as posicion
from facturas f
join c on c.id = f.contrato_id
where f.cr_contrarecibo = '00480373'
order by f.periodo_inicio;
