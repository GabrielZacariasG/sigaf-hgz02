// =====================================================================
// SIGAF · Ejercicio presupuestal — ORIGEN ÚNICO DE VERDAD del año en curso
// =====================================================================
// Todo lo que dependa del año vive aquí (y ya no clavado a mano en cada
// pantalla). Para cambiar de ejercicio el año que entra, edita SOLO este
// archivo (y corre de nuevo el trigger de BD con los mismos valores, ver nota).
//
//   EJERCICIO_ACTUAL  -> año operativo (presupuesto, cédula, dispo, folios…)
//   EJERCICIO_PASIVO  -> año donde se liquida el pasivo del corte de cierre
//   CORTE_PASIVO      -> fecha desde la cual toda captura nueva es pasivo del
//                        ejercicio siguiente (regla reforzada en BD, migr. 070)
//   UMA_DIARIA        -> UMA diaria vigente (candado de Compra Emergente;
//                        actualizar cada febrero cuando INEGI la publica)
//   EJERCICIOS        -> años con datos, para el selector de ejercicio. Agrega
//                        el nuevo año aquí cuando arranque (p. ej. [2026, 2027]).
//
// NOTA BD: el corte vive también en la función fn_calcular_mes_y_vigencia
// (migración 070_corte_pasivo_2027.sql). Al cambiar el año, actualiza ahí
// v_fecha_corte y v_ejercicio_pasivo y vuelve a correr ese archivo.
// =====================================================================

export const EJERCICIO_ACTUAL = 2026;
export const EJERCICIO_PASIVO = EJERCICIO_ACTUAL + 1;            // 2027
export const CORTE_PASIVO = `${EJERCICIO_ACTUAL}-12-09`;         // "2026-12-09"
export const UMA_DIARIA = 117.31;                               // vigente 01-feb-2026 (INEGI)

// El escaneo de facturas (adjuntar el PDF) arranca con el ejercicio 2027: solo aplica a las
// facturas CAPTURADAS desde este año en adelante (por fecha de captura, created_at). Así el
// control "sin escaneo" no marca las de 2026 (que no se escanearon). Compra Emergente queda fuera.
export const EJERCICIO_ESCANEO_DESDE = 2026; // TEMPORAL: prueba del vínculo de escaneo (regresar a 2027)

// Años disponibles en el selector de ejercicio (del más nuevo al más viejo).
// Agrega el año nuevo cuando empiece a tener datos.
export const EJERCICIOS = [EJERCICIO_ACTUAL];

// Helpers de presentación
export const anioTxt = (a) => String(a);                        // periodo como texto ("2026")
