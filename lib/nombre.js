// Muestra un nombre de persona con formato uniforme (Tipo Título), sin importar
// si se capturó en MAYÚSCULAS, minúsculas o mezclado. Así la pantalla se ve
// pareja aunque cada cuenta se haya dado de alta distinto.
//
//   "MTRA. ALEJANDRA GONZÁLEZ SÁNCHEZ" -> "Mtra. Alejandra González Sánchez"
//   "gabriel zacarias"                 -> "Gabriel Zacarias"
//
// Deja en minúsculas los conectores (de, la, los…) salvo al inicio, y respeta
// los honoríficos abreviados (Mtra., Lic., Dr.) porque se capitaliza solo la
// primera letra de cada palabra.
const CONECTORES = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "do"]);

export function formatNombre(nombre) {
  const s = (nombre || "").trim();
  if (!s) return "";
  return s
    .toLowerCase()
    .split(/\s+/)
    .map((w, i) => (i > 0 && CONECTORES.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}
