-- 105 · Importe asignado a la unidad (HGZ 02) por contrato
--
-- El cálculo del control de contratos (saldo, % de avance, proyección) debe hacerse sobre
-- el IMPORTE ASIGNADO A LA UNIDAD — lo que al HGZ 02 le toca de ese contrato, igual que la
-- línea del HGZ 2 en el dictamen de FINAT — y no sobre el máximo del contrato.
--
-- 'monto_maximo' sigue siendo el máximo CONTRACTUAL (lo que se cargó del PDF, antes de IVA) y
-- se conserva para el tope de ampliación del 20%. El cálculo usa 'importe_asignado_unidad'
-- cuando está capturado; si está vacío, usa 'monto_maximo' como siempre (así nada se mueve
-- hasta que se capture el asignado, contrato por contrato).
alter table contratos add column if not exists importe_asignado_unidad numeric;
comment on column contratos.importe_asignado_unidad is
  'Importe del contrato asignado al HGZ 02 (como la línea del HGZ 2 en el dictamen de FINAT). '
  'Base del cálculo de saldo/avance/proyección; si es NULL se usa monto_maximo.';
