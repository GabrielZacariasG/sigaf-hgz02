// =====================================================================
// SIGAF · Ejercicio presupuestal — ORIGEN ÚNICO DE VERDAD del año en curso
// =====================================================================
// Todo lo que dependa del año vive aquí (y ya no clavado a mano en cada
// pantalla).
//
//   EJERCICIO_ACTUAL  -> año operativo (presupuesto, cédula, dispo, folios…)
//   EJERCICIO_PASIVO  -> año donde se liquida el pasivo del corte de cierre
//   CORTE_PASIVO      -> fecha desde la cual toda captura de una factura de un
//                        ejercicio ANTERIOR es pasivo del EJERCICIO_PASIVO
//                        (regla reforzada en BD, migración 070)
//   UMA_DIARIA        -> UMA diaria vigente (candado de Compra Emergente;
//                        actualizar cada febrero cuando INEGI la publica)
//   EJERCICIOS        -> años con datos, para el selector de ejercicio.
//
// IMPORTANTE (transición de año): CORTE_PASIVO y EJERCICIO_PASIVO NO se derivan
// de EJERCICIO_ACTUAL. Al pasar a 2027, el año operativo es 2027 PERO el corte
// sigue siendo 9-dic-2026 → pasivo 2027 durante TODO 2027, para que una factura
// rezagada de 2026 capturada en 2027 caiga como pasivo 2027 (no como devengado
// 2026, con los libros de 2026 ya cerrados). Estos dos valores solo cambian en
// el cierre de 2027 (a 2027-12-09 / pasivo 2028), y entonces hay que actualizar
// también v_fecha_corte y v_ejercicio_pasivo en la función
// fn_calcular_mes_y_vigencia (migración 070_corte_pasivo_2027.sql).
// =====================================================================

export const EJERCICIO_ACTUAL = 2027;                   // año operativo

// Corte de cierre 2026→2027 (vigente todo 2027 para rezagadas de 2026).
export const CORTE_PASIVO = "2026-12-09";
// Año del ADEUDO (= año del corte): el "Pasivo 2026" es de servicios de 2026 sin pagar.
// Se nombra por el año del adeudo, NO por el año que lo paga. Se liquida con el
// presupuesto del año siguiente (EJERCICIO_PASIVO + 1 = 2027 = ejercicio en curso).
export const EJERCICIO_PASIVO = Number(CORTE_PASIVO.slice(0, 4)); // 2026
// Ejercicio presupuestal que PAGA ese pasivo (donde cuenta en la cédula).
export const EJERCICIO_PAGA_PASIVO = EJERCICIO_PASIVO + 1;        // 2027

export const UMA_DIARIA = 117.31;                       // UMA 2026; actualizar con la de 2027 (feb-2027, INEGI)

// El escaneo de facturas (adjuntar el PDF) aplica desde el ejercicio 2027 en
// adelante (por fecha de captura). Las de 2026 no se escanearon.
export const EJERCICIO_ESCANEO_DESDE = 2027;

// Años disponibles en el selector de ejercicio (del más nuevo al más viejo).
export const EJERCICIOS = [2027, 2026];

// Helpers de presentación
export const anioTxt = (a) => String(a);                // periodo como texto ("2027")
