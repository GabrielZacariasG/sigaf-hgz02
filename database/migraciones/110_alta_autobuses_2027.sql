-- =====================================================================
-- SIGAF · 110 · Alta del contrato de Autobuses 2027
-- >>> NO CORRER TODAVÍA: falta el importe del HGZ 2 (y el dictamen 2027).
-- >>> Si se corre sin ese importe, se detiene solo y no guarda nada.
--
-- AUTOBUSES DE LA PIEDAD, S.A. DE C.V. · 050GYR032N01727-010-00
-- Fuente: acta de fallo IA-50-GYR-050GYR032-N-17-2027, 18/12/2026.
--   Vigencia: 01/01/2027 al 31/12/2027. Firma del contrato: 12/01/2027.
--   Contrato completo (HGZ 1, 2 y 3), antes de IVA: mín $2,499,310.34 · máx $6,248,275.85.
--   Con IVA 16%: mín $2,899,199.99 · máx $7,247,999.99.
--   Precios antes de IVA, viaje redondo.
-- Proveedor, partida (52411011), administradora y concepto se toman del S6M0112: confirmar la
-- administradora con el contrato firmado.
-- monto_maximo = lo asignado al HGZ 2 CON IVA (igual que S6M0022, S6M0030 y S6M0112).
-- Se puede correr dos veces sin duplicar.
-- =====================================================================
begin;

create temp table t110 on commit drop as
select
  null::numeric as max_hgz2,   -- <<< importe asignado al HGZ 2, CON IVA
  null::text    as dictamen,   -- <<< dictamen 2027, p. ej. '0000012345-2027'
  null::text    as sai;        -- <<< registro SAI (S7M....), si ya existe

do $$
declare v t110%rowtype;
begin
  select * into v from t110;
  if v.max_hgz2 is null or v.max_hgz2 <= 0 then
    raise exception 'Falta el importe asignado al HGZ 2. No se guardó nada.';
  end if;
  if v.max_hgz2 > 7247999.99 then
    raise exception 'El importe del HGZ 2 (%) rebasa el contrato completo. No se guardó nada.', v.max_hgz2;
  end if;
  if v.dictamen is null or v.dictamen !~ '^\d{10}-2027$' then
    raise exception 'Falta el dictamen 2027 o está mal escrito (10 dígitos-2027). No se guardó nada.';
  end if;
  if not exists (select 1 from contratos where numero_interno = 'S6M0112') then
    raise exception 'No encontré el S6M0112 para copiar proveedor y partida. No se guardó nada.';
  end if;
end $$;

insert into contratos (numero_interno, numero_alterno, proveedor_id, partida_id, administrador_contrato,
                       adquisicion_servicio, concepto, vigencia_inicio, vigencia_fin,
                       monto_minimo, monto_maximo, importe_maximo_contrato,
                       dictamen_numero, dictamen_tipo, tope_ampliacion_pct, comentarios)
select coalesce(t.sai, '050GYR032N01727-010-00'), '050GYR032N01727-010-00', a.proveedor_id, a.partida_id,
       a.administrador_contrato, a.adquisicion_servicio, a.concepto, date '2027-01-01', date '2027-12-31',
       null, t.max_hgz2, 7247999.99, t.dictamen, 'DEF', 20,
       'Fallo IA-50-GYR-050GYR032-N-17-2027 (18/12/2026). Contrato completo antes de IVA: mín $2,499,310.34, máx $6,248,275.85.'
from contratos a cross join t110 t
where a.numero_interno = 'S6M0112'
  and not exists (select 1 from contratos x where '050GYR032N01727-010-00' in (x.numero_interno, x.numero_alterno));

insert into contrato_servicios (contrato_id, nombre_servicio, precio_unitario, orden)
select c.id, v.nombre, v.precio, v.orden
from contratos c
cross join (values
  ('AGUASCALIENTES - LEÓN, GTO - AGUASCALIENTES',        646.55, 1),
  ('AGUASCALIENTES - GUADALAJARA - AGUASCALIENTES',     1112.07, 2),
  ('AGUASCALIENTES - CD. DE MEXICO - AGUASCALIENTES',   1844.83, 3),
  ('AGUASCALIENTES - MONTERREY - AGUASCALIENTES',       2622.41, 4),
  ('AGUASCALIENTES - SAN LUIS POTOSÍ - AGUASCALIENTES',  672.41, 5)
) as v(nombre, precio, orden)
where c.numero_alterno = '050GYR032N01727-010-00'
on conflict (contrato_id, nombre_servicio) do nothing;

insert into contrato_dictamenes (contrato_id, dictamen, tipo, nota)
select c.id, c.dictamen_numero, 'principal', 'Dictamen del contrato (contratos.dictamen_numero)'
from contratos c where c.numero_alterno = '050GYR032N01727-010-00'
on conflict (contrato_id, dictamen) do nothing;

commit;

-- Debe salir 1 renglón con 5 destinos
select c.numero_interno, c.numero_alterno, p.razon_social, pa.cuenta_finat, c.vigencia_inicio, c.vigencia_fin,
       c.monto_maximo as max_hgz2_con_iva, c.importe_maximo_contrato as max_contrato_con_iva, c.dictamen_numero,
       (select count(*) from contrato_servicios s where s.contrato_id = c.id) as destinos
from contratos c join proveedores p on p.id = c.proveedor_id join partidas pa on pa.id = c.partida_id
where c.numero_alterno = '050GYR032N01727-010-00';
