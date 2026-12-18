-- =====================================================================
-- SIGAF · 080 · S6M0012 (cateterismos ene–feb), S6M0005 y S5M0005 · 23/11/2026
-- 1) La factura (FEB) 85368-85369 de Promotora, CR 00461372, $143,439.80, está en SIGAF bajo S6M0005, pero es del
--    contrato 050GYR032N13325-194-00 = S6M0012 (dictamen 0000100779-2026). Se pasa a S6M0012.
-- 2) S6M0012 se liga a su dictamen 0000100779-2026 (DEF; HGZ 2 $123,340.83, todo pagado).
-- 3) FINAT repartió ese CR: HGZ 2 $123,340.83 + HGZ 3 $20,098.97 → apoyo RECIBIDO de $20,098.97 (pagado 01/06/2026).
-- 4) S5M0005 (Médica San Juan 2025) se liga a su dictamen de pasivo 0000277104-2026 (HGZ 2 $17,284.00, pagado).
-- Resultado esperado: S6M0005 pagos $1,393,310.80 · saldo $0.00 ; S6M0012 saldo $0.00 (= FINAT).
-- Se puede correr dos veces.
-- =====================================================================
update facturas f
   set contrato_id = c12.id, partida_id = c12.partida_id
  from contratos c5, contratos c12
 where c5.numero_interno = 'S6M0005' and c12.numero_interno = 'S6M0012'
   and f.contrato_id = c5.id
   and ltrim(regexp_replace(coalesce(f.cr_contrarecibo, ''), '\D', '', 'g'), '0') = '461372';

update contratos set dictamen_numero = '0000100779-2026', dictamen_tipo = 'DEF'
 where numero_interno = 'S6M0012' and dictamen_numero is distinct from '0000100779-2026';

insert into contrato_dictamenes (contrato_id, dictamen, tipo, nota)
select id, '0000100779-2026', 'principal', 'Cuadre 080: cateterismos ene–feb' from contratos where numero_interno = 'S6M0012'
on conflict (contrato_id, dictamen) do nothing;

insert into contrato_apoyos (contrato_id, dictamen, ui_destino, factura_txt, importe, fecha, estado, fecha_gasto, nota, tipo)
select c.id, '0000100779-2026', '010103', '(FEB) 85368-85369', 20098.97, date '2026-06-01', 'gasto', date '2026-06-01',
       'Apoyo recibido: la UI 010103 pagó esta parte del CR (1043) [CUADRE-080 CR 00461372 010103]', 'recibido'
  from contratos c
 where c.numero_interno = 'S6M0012'
   and not exists (select 1 from contrato_apoyos x where x.nota like '%[CUADRE-080 CR 00461372 010103]%');

insert into contrato_dictamenes (contrato_id, dictamen, tipo, nota)
select id, '0000277104-2026', 'pasivo', 'Cuadre 080: pasivo 2025 de Médica San Juan' from contratos where numero_interno = 'S5M0005'
on conflict (contrato_id, dictamen) do nothing;

-- Revisión
select c.numero_interno, c.dictamen_numero, f.folio_proveedor, f.importe_factura, f.estatus_general::text, f.cr_contrarecibo
  from facturas f join contratos c on c.id = f.contrato_id
 where c.numero_interno in ('S6M0012', 'S6M0005') and not coalesce(f.anulada, false)
   and ltrim(regexp_replace(coalesce(f.cr_contrarecibo, ''), '\D', '', 'g'), '0') = '461372'
union all
select c.numero_interno, d.dictamen || ' (' || d.tipo || ')', null, null, null, null
  from contrato_dictamenes d join contratos c on c.id = d.contrato_id
 where c.numero_interno in ('S6M0012', 'S5M0005');
