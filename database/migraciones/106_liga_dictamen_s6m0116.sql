-- 106 · Liga el dictamen 0000596821-2026 al contrato S6M0116 (Yadira Angelica Landeros Lomeli)
-- Identificado en el Ejecutivo de Dictamenes del 23/12/2026: laboratorio subrogado, cuenta 51331003,
-- definitivo $142,268 = maximo del contrato con IVA ($142,267.60). No cambia montos.
-- Correr ANTES de cargar el PDF del IMKK036. Solo actua si el contrato aun no tiene dictamen.
update contratos
set    dictamen_numero = '0000596821-2026', dictamen_tipo = 'DEF'
where  numero_interno = 'S6M0116'
  and  numero_alterno = '050GYR032N11026-179-00'
  and  dictamen_numero is null;

-- Debe salir 1 fila con 0000596821-2026 y DEF
select numero_interno, numero_alterno, dictamen_numero, dictamen_tipo, monto_maximo
from   contratos
where  numero_interno = 'S6M0116';
