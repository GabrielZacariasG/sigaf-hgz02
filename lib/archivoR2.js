// Ayudante del cliente para subir/ver archivos en R2 a través de la ruta de
// servidor /api/archivo (que es quien tiene las llaves). Manda el token de
// sesión de SIGAF para que el servidor autorice.
import { supabase } from "./supabaseClient";

async function token() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token || "";
}

// Sube un archivo. carpeta: "acuses" | "facturas" | "reembolsos". ref: id/folio
// para nombrar el archivo. Devuelve { key, nombre, bytes }.
export async function subirArchivo(file, carpeta, ref) {
  const t = await token();
  if (!t) throw new Error("Sesión no iniciada.");
  const fd = new FormData();
  fd.append("file", file);
  fd.append("carpeta", carpeta);
  if (ref) fd.append("ref", ref);
  const r = await fetch("/api/archivo", { method: "POST", headers: { Authorization: `Bearer ${t}` }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "No se pudo subir el archivo.");
  return j;
}

// Abre un archivo (URL temporal firmada) en una pestaña nueva.
export async function abrirArchivo(key) {
  const t = await token();
  if (!t) throw new Error("Sesión no iniciada.");
  const r = await fetch(`/api/archivo?key=${encodeURIComponent(key)}`, { headers: { Authorization: `Bearer ${t}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "No se pudo abrir el archivo.");
  window.open(j.url, "_blank", "noopener");
}

// Borra un archivo (al reemplazar un acuse).
export async function borrarArchivo(key) {
  const t = await token();
  if (!t) throw new Error("Sesión no iniciada.");
  const r = await fetch(`/api/archivo?key=${encodeURIComponent(key)}`, { method: "DELETE", headers: { Authorization: `Bearer ${t}` } });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "No se pudo borrar el archivo."); }
}
