-- =====================================================================
-- SIGAF · Convenio 050GYR032T10126-168-01 (20% adicional) · Osteosíntesis BIODIST · cuenta 51251019
-- Origen: correo de Nayeli 07/12/2026 15:57 ("agrega el 20% al importe asignado en SIGAF") con el saldo
--         que mandó Biodist (Rosalina Lara, 07/12/2026): convenio -01 del 23/11, 20% = $4,051,459.20 sin IVA.
--
-- 1) CORRIGE LA BASE. En el alta del 01/12 se capturó el máximo de las TRES unidades ($20,257,296.02 sin IVA),
--    pero en SIGAF monto_maximo es el de la UNIDAD y el delegacional va en importe_maximo_contrato.
--    Importe asignado al HGZ 2 según la tabla de Biodist (OC 10751): $6,752,432.01 sin IVA (1/3 del total).
--      máximo HGZ 2   6,752,432.01 × 1.16 = 7,832,821.13 con IVA
--      mínimo HGZ 2   8,102,918.41 / 3 = 2,700,972.80 × 1.16 = 3,133,128.45 con IVA   (PROBABLE: mismo reparto
--                     en tercios que el máximo; ni el contrato ni el correo dan el mínimo por unidad)
--      delegacional   20,257,296.02 × 1.16 = 23,498,463.38 con IVA → importe_maximo_contrato
-- 2) AMPLIACIÓN del convenio -01 para el HGZ 2:
--      4,051,459.20 / 3 = 1,350,486.40 sin IVA × 1.16 = 1,566,564.22 con IVA
--      Máximo + ampliación (enlace) HGZ 2 = 9,399,385.35 con IVA  (= 8,102,918.41 sin IVA, el 120%)
-- Idempotente: se puede correr dos veces. SQL Editor → Run.
-- =====================================================================
begin;

update contratos
set monto_maximo            = 7832821.13,
    monto_minimo            = 3133128.45,
    importe_maximo_contrato = 23498463.38,
    comentarios = comentarios
      || ' | 07/12/2026: monto_maximo/minimo pasan a lo ASIGNADO AL HGZ 2 (OC 10751: $6,752,432.01 sin IVA; '
      || 'mínimo = 1/3 del mínimo del contrato); el máximo del contrato (3 unidades) queda en importe_maximo_contrato.'
where numero_interno = '050GYR032T10126-168-00'
  and monto_maximo = 23498463.38;          -- solo si sigue con el máximo de las 3 unidades

insert into contrato_ampliaciones (contrato_id, fecha, importe, convenio, nota)
select c.id, date '2026-11-23', 1566564.22, '050GYR032T10126-168-01',
       'Convenio 20% adicional (Biodist: $4,051,459.20 sin IVA para las 3 unidades; HGZ 2 = 1/3 = $1,350,486.40 sin IVA). '
       || 'Correo de Nayeli 07/12/2026.'
from contratos c
where c.numero_interno = '050GYR032T10126-168-00'
  and not exists (select 1 from contrato_ampliaciones a
                  where a.contrato_id = c.id and a.convenio = '050GYR032T10126-168-01');

-- Verificación: debe dar máximo 7,832,821.13 · ampliación 1,566,564.22 · enlace 9,399,385.35
select c.numero_interno,
       to_char(c.monto_minimo, 'FM999,999,999.00')            as minimo_hgz2,
       to_char(c.monto_maximo, 'FM999,999,999.00')            as maximo_hgz2,
       to_char(c.importe_maximo_contrato, 'FM999,999,999.00') as maximo_contrato,
       to_char(coalesce(sum(a.importe), 0), 'FM999,999,999.00') as ampliaciones,
       to_char(c.monto_maximo + coalesce(sum(a.importe), 0), 'FM999,999,999.00') as enlace,
       c.tope_ampliacion_pct
from contratos c
left join contrato_ampliaciones a on a.contrato_id = c.id
where c.numero_interno = '050GYR032T10126-168-00'
group by c.id;

commit;
