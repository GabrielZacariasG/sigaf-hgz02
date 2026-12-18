-- =====================================================================
-- SIGAF · 066 · Diagnóstico: apoyos registrados en SIGAF (contrato_apoyos) de los contratos donde el 1043
-- muestra facturas de otras unidades pagadas con presupuesto del HGZ 2 (UI 010102).
-- Fecha: 18/11/2026 · SOLO LECTURA.
-- =====================================================================
select c.numero_interno, c.numero_alterno, a.dictamen, a.ui_destino, a.factura_txt, a.importe, a.estado,
       a.fecha, a.fecha_gasto, a.nota
from contrato_apoyos a
join contratos c on c.id = a.contrato_id
where c.numero_interno ~* '(S7M0163|S6M0049|S6M0042|S6M0041|S6M0017|D6M0029|S6M0030|S6M0080)'
   or c.numero_alterno ~* '(S7M0163|S6M0049|S6M0042|S6M0041|S6M0017|D6M0029|S6M0030|S6M0080)'
order by c.numero_interno, a.fecha;
