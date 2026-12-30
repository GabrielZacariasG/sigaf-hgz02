// Ruta de servidor para subir y ver archivos en Cloudflare R2 (almacenamiento
// de objetos, S3-compatible). Sirve para los ACUSES del minutario y, más
// adelante, para facturas y reembolsos (por eso es genérica, con "carpeta").
//
// Por qué del lado del servidor: las llaves de R2 (R2_ACCESS_KEY_ID /
// R2_SECRET_ACCESS_KEY) NUNCA pueden estar en el navegador. Aquí viven seguras
// como variables de entorno del servidor en Vercel. El bucket es PRIVADO: para
// ver un archivo se firma una URL temporal (expira en minutos).
//
// Flujo:
//   POST  (multipart: file + carpeta)  -> sube el PDF a R2 y devuelve su "key".
//   GET   (?key=...)                   -> devuelve una URL temporal para abrirlo.
// Ambos exigen sesión válida de SIGAF (token de Supabase en Authorization).
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Carpetas (prefijos) permitidas dentro del bucket.
const CARPETAS = ["acuses", "facturas", "reembolsos"];
const MAX_MB = 20; // tope por archivo

const err = (msg, code = 400) => NextResponse.json({ error: msg }, { status: code });

function clienteServicio() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

function r2() {
  const acc = process.env.R2_ACCOUNT_ID;
  const id = process.env.R2_ACCESS_KEY_ID;
  const secret = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  if (!acc || !id || !secret || !bucket) return null;
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${acc}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: id, secretAccessKey: secret },
  });
  return { client, bucket };
}

// Verifica el token de sesión de SIGAF; devuelve el usuario o null.
async function quienPide(req) {
  const sb = clienteServicio();
  if (!sb) return { error: "El servidor no tiene configurada la llave de servicio.", code: 500 };
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return { error: "No autenticado.", code: 401 };
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data?.user) return { error: "Sesión inválida o expirada.", code: 401 };
  return { user: data.user };
}

// Deja un nombre de archivo seguro (sin rutas, acentos ni caracteres raros).
function limpiarNombre(nombre) {
  return String(nombre || "archivo")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_").replace(/^[_.]+|[_.]+$/g, "")
    .slice(0, 120) || "archivo";
}

// ---- Subir ----
export async function POST(req) {
  const r = r2();
  if (!r) return err("El servidor no tiene configurado R2 (variables R2_*).", 500);
  const auth = await quienPide(req);
  if (auth.error) return err(auth.error, auth.code);

  let form;
  try { form = await req.formData(); } catch { return err("Envío inválido."); }
  const file = form.get("file");
  const carpeta = String(form.get("carpeta") || "").trim();
  const ref = String(form.get("ref") || "").trim(); // id/folio para nombrar el archivo (opcional)
  if (!file || typeof file.arrayBuffer !== "function") return err("Falta el archivo.");
  if (!CARPETAS.includes(carpeta)) return err("Carpeta no permitida.");

  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length === 0) return err("El archivo está vacío.");
  if (buf.length > MAX_MB * 1024 * 1024) return err(`El archivo supera ${MAX_MB} MB.`);

  const prefijo = ref ? `${limpiarNombre(ref)}-` : "";
  const key = `${carpeta}/${prefijo}${Date.now()}-${limpiarNombre(file.name)}`;

  try {
    await r.client.send(new PutObjectCommand({
      Bucket: r.bucket, Key: key, Body: buf,
      ContentType: file.type || "application/octet-stream",
    }));
  } catch (e) {
    return err("No se pudo subir el archivo: " + (e?.message || "error de R2"), 502);
  }
  return NextResponse.json({ ok: true, key, nombre: file.name, bytes: buf.length });
}

// ---- Ver (URL temporal) ----
export async function GET(req) {
  const r = r2();
  if (!r) return err("El servidor no tiene configurado R2 (variables R2_*).", 500);
  const auth = await quienPide(req);
  if (auth.error) return err(auth.error, auth.code);

  const key = (new URL(req.url)).searchParams.get("key") || "";
  if (!key || !CARPETAS.some((c) => key.startsWith(c + "/"))) return err("Llave inválida.");

  try {
    const url = await getSignedUrl(r.client, new GetObjectCommand({ Bucket: r.bucket, Key: key }), { expiresIn: 300 });
    return NextResponse.json({ url });
  } catch (e) {
    return err("No se pudo generar el enlace: " + (e?.message || "error de R2"), 502);
  }
}

// ---- Borrar (al reemplazar un acuse) ----
export async function DELETE(req) {
  const r = r2();
  if (!r) return err("El servidor no tiene configurado R2 (variables R2_*).", 500);
  const auth = await quienPide(req);
  if (auth.error) return err(auth.error, auth.code);

  const key = (new URL(req.url)).searchParams.get("key") || "";
  if (!key || !CARPETAS.some((c) => key.startsWith(c + "/"))) return err("Llave inválida.");
  try {
    await r.client.send(new DeleteObjectCommand({ Bucket: r.bucket, Key: key }));
  } catch (e) {
    return err("No se pudo borrar: " + (e?.message || "error de R2"), 502);
  }
  return NextResponse.json({ ok: true });
}
