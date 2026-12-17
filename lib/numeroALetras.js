// Número a letras en español (para recibos del fondo fijo).
// pesosALetras(2840.81) -> "DOS MIL OCHOCIENTOS CUARENTA PESOS 81/100 M.N."
const UNIDADES = ["", "UNO", "DOS", "TRES", "CUATRO", "CINCO", "SEIS", "SIETE", "OCHO", "NUEVE", "DIEZ", "ONCE", "DOCE", "TRECE", "CATORCE", "QUINCE", "DIECISEIS", "DIECISIETE", "DIECIOCHO", "DIECINUEVE", "VEINTE"];
const DECENAS = ["", "", "VEINTE", "TREINTA", "CUARENTA", "CINCUENTA", "SESENTA", "SETENTA", "OCHENTA", "NOVENTA"];
const CENTENAS = ["", "CIENTO", "DOSCIENTOS", "TRESCIENTOS", "CUATROCIENTOS", "QUINIENTOS", "SEISCIENTOS", "SETECIENTOS", "OCHOCIENTOS", "NOVECIENTOS"];

function hasta999(n) {
  if (n === 0) return "";
  if (n === 100) return "CIEN";
  let t = "";
  const c = Math.floor(n / 100), resto = n % 100;
  if (c) t += CENTENAS[c] + " ";
  if (resto <= 20) {
    t += UNIDADES[resto];
  } else if (resto < 30) {
    t += "VEINTI" + UNIDADES[resto - 20]; // VEINTIUNO, VEINTIDOS, ... VEINTINUEVE
  } else {
    const d = Math.floor(resto / 10), u = resto % 10;
    t += DECENAS[d] + (u ? " Y " + UNIDADES[u] : "");
  }
  return t.trim();
}

// Apócope del "uno" final cuando precede a un sustantivo o a MIL/MILLONES.
// VEINTIUNO -> VEINTIÚN, ...UNO -> ...UN
function apocope(t) {
  if (t.endsWith("VEINTIUNO")) return t.slice(0, -9) + "VEINTIÚN";
  if (t.endsWith("UNO")) return t.slice(0, -3) + "UN";
  return t;
}

function enteroALetras(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return "CERO";
  let palabras = "";
  const millones = Math.floor(n / 1000000);
  const miles = Math.floor((n % 1000000) / 1000);
  const resto = n % 1000;
  if (millones) palabras += (millones === 1 ? "UN MILLÓN" : apocope(hasta999(millones)) + " MILLONES") + " ";
  if (miles) palabras += (miles === 1 ? "MIL" : apocope(hasta999(miles)) + " MIL") + " ";
  if (resto) palabras += apocope(hasta999(resto));
  return palabras.trim().replace(/\s+/g, " ");
}

export function pesosALetras(valor) {
  const n = Math.round((Number(valor) || 0) * 100) / 100;
  const entero = Math.floor(n);
  const centavos = Math.round((n - entero) * 100);
  const cc = String(centavos).padStart(2, "0");
  const letrasEntero = enteroALetras(entero);
  const unPeso = entero === 1;
  return `${letrasEntero} ${unPeso ? "PESO" : "PESOS"} ${cc}/100 M.N.`;
}
