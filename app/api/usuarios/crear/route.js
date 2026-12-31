// Ruta de servidor para dar de alta usuarios de SIGAF desde el propio sistema.
//
// Por qué del lado del servidor: crear la cuenta de acceso (Supabase Auth) requiere
// la llave de servicio (service_role), que NUNCA puede estar en el navegador porque
// se salta toda la seguridad (RLS). Aquí vive segura como variable de entorno del
// servidor (SUPABASE_SERVICE_ROLE_KEY) y nunca se envía al cliente.
//
// Flujo:
//   1) Identifica a quien pide (por su token de sesión) y verifica que sea
//      jefe_presupuesto o jefa_finanzas (los únicos autorizados a crear usuarios).
//   2) Crea la cuenta de acceso ya confirmada (email_confirm:true → sin correo de
//      verificación, porque los correos internos @hgz02.sigaf.mx no reciben nada).
//   3) Inserta el renglón de rol en la tabla que corresponda (usuarios /
//      jefes_servicio / administradores). Si eso falla, revierte la cuenta creada.
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Roles autorizados a dar de alta usuarios (= "yo y mi jefa").
const ROLES_QUE_ADMINISTRAN = ["jefe_presupuesto", "jefa_finanzas"];
// Roles de Presupuesto/Finanzas con acceso completo (no AUO).
const ROLES_PRESUPUESTO = ["jefe_presupuesto", "jefa_finanzas", "tecnico_info_contable"];
// Roles válidos en la tabla usuarios (acceso + ventanilla + contabilidad solo consulta).
const ROLES_USUARIOS = ["auo", "jefa_contabilidad", ...ROLES_PRESUPUESTO];

function clienteServicio() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

const err = (msg, code = 400) => NextResponse.json({ error: msg }, { status: code });

export async function POST(req) {
  const sb = clienteServicio();
  if (!sb) return err("El servidor no tiene configurada la llave de servicio (SUPABASE_SERVICE_ROLE_KEY).", 500);

  // 1) ¿Quién pide? — validar el token de sesión.
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return err("No autenticado.", 401);
  const { data: ud, error: uErr } = await sb.auth.getUser(token);
  if (uErr || !ud?.user) return err("Sesión inválida o expirada.", 401);
  const quien = ud.user;

  // 2) Autorización: debe ser jefe_presupuesto o jefa_finanzas y estar activo.
  const { data: perfil } = await sb.from("usuarios").select("rol, activo, nombre").eq("auth_id", quien.id).maybeSingle();
  if (!perfil || perfil.activo === false || !ROLES_QUE_ADMINISTRAN.includes(perfil.rol)) {
    return err("No tienes permiso para crear usuarios.", 403);
  }

  // 3) Datos del nuevo usuario.
  let body;
  try { body = await req.json(); } catch { return err("Datos inválidos."); }
  const tipo = String(body.tipo || "");
  const nombre = String(body.nombre || "").trim();
  const password = String(body.password || "");
  const matricula = String(body.matricula || "").trim().replace(/\s+/g, "");
  const correo = String(body.correo || "").trim().toLowerCase();
  const rol = String(body.rol || "").trim();
  const jefatura = String(body.jefatura || "").trim();
  const cargo = String(body.cargo || "").trim();

  const TIPOS = ["presupuesto", "auo", "jefe", "contabilidad", "admin"];
  if (!TIPOS.includes(tipo)) return err("Tipo de usuario inválido.");
  if (!nombre) return err("El nombre completo es obligatorio.");
  if (password.length < 8) return err("La contraseña debe tener al menos 8 caracteres.");

  // El correo de acceso: real si lo traen; si no, matrícula → correo interno.
  const email = correo.includes("@") ? correo : (matricula ? `${matricula}@hgz02.sigaf.mx` : "");
  if (!email) return err("Indica una matrícula o un correo para el acceso.");

  if (tipo === "presupuesto" && !ROLES_PRESUPUESTO.includes(rol)) {
    return err("Elige un rol válido de Presupuesto/Finanzas.");
  }

  // 4) Crear la cuenta de acceso (Supabase Auth), ya confirmada.
  const { data: creado, error: cErr } = await sb.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre },
  });
  if (cErr) {
    const msg = /already|exists|registered/i.test(cErr.message || "")
      ? "Ya existe un usuario con ese correo o matrícula."
      : (cErr.message || "No se pudo crear la cuenta de acceso.");
    return err(msg);
  }
  const nuevoId = creado.user.id;

  // 5) Insertar el renglón de rol. Si falla, revertir la cuenta para no dejar huérfanos.
  let rErr = null;
  if (tipo === "presupuesto" || tipo === "auo" || tipo === "contabilidad") {
    const rolFinal = tipo === "auo" ? "auo" : tipo === "contabilidad" ? "jefa_contabilidad" : rol;
    if (!ROLES_USUARIOS.includes(rolFinal)) rErr = { message: "Rol inválido." };
    else ({ error: rErr } = await sb.from("usuarios").insert({ auth_id: nuevoId, nombre, rol: rolFinal, activo: true }));
  } else if (tipo === "jefe") {
    ({ error: rErr } = await sb.from("jefes_servicio").insert({
      nombre, jefatura: jefatura || null, email, matricula: matricula || null, cargo: cargo || null, activo: true,
    }));
  } else if (tipo === "admin") {
    ({ error: rErr } = await sb.from("administradores").insert({
      nombre, cargo: cargo || "Subdirector Administrativo", email, matricula: matricula || null, activo: true,
    }));
  }

  if (rErr) {
    await sb.auth.admin.deleteUser(nuevoId).catch(() => {});
    const dup = /duplicate|unique/i.test(rErr.message || "");
    return err(dup
      ? "Ya existe un registro con ese nombre en la tabla de roles. Se revirtió la cuenta."
      : "Se creó el acceso pero falló el alta del rol: " + (rErr.message || "") + ". Se revirtió la cuenta.");
  }

  return NextResponse.json({ ok: true, email, tipo });
}
