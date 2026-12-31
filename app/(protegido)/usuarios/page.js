"use client";

// Alta de usuarios de SIGAF desde el propio sistema (sin Supabase ni intervención externa).
// Solo visible y utilizable por jefe_presupuesto y jefa_finanzas; el permiso real se
// verifica en el servidor (app/api/usuarios/crear). Aquí solo se gestiona la forma.
//
// Un "usuario" = cuenta de acceso (correo + contraseña) + renglón de rol. La ruta de
// servidor crea ambas cosas con la llave de servicio; esta pantalla nunca la toca.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabaseClient";

const ROLES_QUE_ADMINISTRAN = ["jefe_presupuesto", "jefa_finanzas"];

const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 12, padding: "18px 20px" };
const label = { display: "block", fontSize: 12.5, fontWeight: 600, color: "var(--texto-suave)", marginBottom: 4 };
const input = { width: "100%", boxSizing: "border-box", border: "1px solid var(--borde)", borderRadius: 8, padding: "9px 11px", fontSize: 14, background: "var(--blanco)", color: "var(--texto)" };
const campo = { marginBottom: 14 };

const TIPOS = [
  { v: "presupuesto", label: "Presupuesto / Finanzas (acceso completo)" },
  { v: "auo", label: "Ventanilla / AUO (captura y seguimiento)" },
  { v: "jefe", label: "Jefe(a) de servicio (validación y devengo)" },
  { v: "contabilidad", label: "Contabilidad (solo consulta + minutario)" },
  { v: "admin", label: "Administrador (Subdirector — panel de dirección)" },
];

// Genera una contraseña temporal legible y robusta.
function generarPassword() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const num = "23456789";
  const min = "abcdefghijkmnpqrstuvwxyz";
  const pick = (s) => s[Math.floor(Math.random() * s.length)];
  let p = pick(abc) + pick(min) + pick(min) + pick(min) + pick(num) + pick(num) + pick(abc) + pick(min);
  return p.split("").sort(() => Math.random() - 0.5).join("") + "-" + pick(num) + pick(num);
}

export default function UsuariosPage() {
  const router = useRouter();
  const [autorizado, setAutorizado] = useState(null); // null=verificando, true/false
  const [tipo, setTipo] = useState("presupuesto");
  const [nombre, setNombre] = useState("");
  const [matricula, setMatricula] = useState("");
  const [correo, setCorreo] = useState("");
  const [rol, setRol] = useState("jefe_presupuesto");
  const [jefatura, setJefatura] = useState("");
  const [cargo, setCargo] = useState("");
  const [password, setPassword] = useState("");
  const [verPass, setVerPass] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null); // { ok, email } | { error }

  useEffect(() => {
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) { setAutorizado(false); return; }
        const { data: u } = await supabase.from("usuarios").select("rol, activo").eq("auth_id", session.user.id).maybeSingle();
        setAutorizado(!!u && u.activo !== false && ROLES_QUE_ADMINISTRAN.includes(u.rol));
      } catch { setAutorizado(false); }
    })();
  }, []);

  const email = useMemo(() => {
    const c = correo.trim().toLowerCase();
    if (c.includes("@")) return c;
    const m = matricula.trim().replace(/\s+/g, "");
    return m ? `${m}@hgz02.sigaf.mx` : "";
  }, [correo, matricula]);

  async function enviar(e) {
    e.preventDefault();
    setResultado(null);
    if (!nombre.trim()) return setResultado({ error: "Escribe el nombre completo." });
    if (!email) return setResultado({ error: "Indica una matrícula o un correo." });
    if (password.length < 8) return setResultado({ error: "La contraseña debe tener al menos 8 caracteres." });
    setEnviando(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const resp = await fetch("/api/usuarios/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token || ""}` },
        body: JSON.stringify({ tipo, nombre: nombre.trim(), matricula: matricula.trim(), correo: correo.trim(), rol, jefatura: jefatura.trim(), cargo: cargo.trim(), password }),
      });
      const j = await resp.json();
      if (!resp.ok || j.error) setResultado({ error: j.error || "No se pudo crear el usuario." });
      else {
        setResultado({ ok: true, email: j.email, password });
        // Limpia los campos de identidad, deja el tipo por si crea varios del mismo.
        setNombre(""); setMatricula(""); setCorreo(""); setJefatura(""); setCargo(""); setPassword("");
      }
    } catch (e) {
      setResultado({ error: "Error de red o del servidor: " + (e?.message || "") });
    } finally {
      setEnviando(false);
    }
  }

  if (autorizado === null) return <p style={{ fontSize: 13, color: "var(--texto-suave)", padding: 8 }}>Verificando permisos…</p>;

  if (autorizado === false) {
    return (
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ fontSize: 13, marginBottom: 10 }}>
          <Link href="/" style={{ color: "var(--verde)", textDecoration: "none" }}>← Inicio</Link>
        </div>
        <div style={card}>
          <h1 style={{ fontSize: 18, margin: "0 0 6px" }}>Alta de usuarios</h1>
          <p style={{ fontSize: 13.5, color: "var(--texto-suave)", margin: 0 }}>
            Esta sección es exclusiva de la Jefatura de Presupuesto y la Jefatura de Finanzas.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 680, margin: "0 auto", padding: "4px 2px 40px" }}>
      <div style={{ fontSize: 13, marginBottom: 6 }}>
        <Link href="/" style={{ color: "var(--verde)", textDecoration: "none" }}>← Inicio</Link>
        <span style={{ color: "var(--texto-suave)" }}> › Administración › Usuarios</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
        <button onClick={() => router.back()} style={{ border: "1px solid var(--borde)", background: "var(--blanco)", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontSize: 13 }}>← Regresar</button>
        <h1 style={{ fontSize: 21, margin: 0 }}>Alta de usuarios</h1>
      </div>
      <p style={{ fontSize: 13, color: "var(--texto-suave)", margin: "6px 0 14px" }}>
        Crea la cuenta de acceso y asigna el rol en un solo paso. El usuario entra con su matrícula (o correo) y la contraseña que le des aquí.
      </p>

      <form onSubmit={enviar} style={card}>
        <div style={campo}>
          <label style={label}>Tipo de usuario</label>
          <select style={input} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            {TIPOS.map((t) => <option key={t.v} value={t.v}>{t.label}</option>)}
          </select>
        </div>

        <div style={campo}>
          <label style={label}>Nombre completo</label>
          <input style={input} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. LIC. MARÍA LÓPEZ GARCÍA" />
        </div>

        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div style={{ ...campo, flex: "1 1 220px" }}>
            <label style={label}>Matrícula</label>
            <input style={input} value={matricula} onChange={(e) => setMatricula(e.target.value)} placeholder="Ej. 99887766" />
          </div>
          <div style={{ ...campo, flex: "1 1 220px" }}>
            <label style={label}>Correo (opcional, si usa correo real)</label>
            <input style={input} value={correo} onChange={(e) => setCorreo(e.target.value)} placeholder="nombre.apellido@imss.gob.mx" />
          </div>
        </div>
        {email ? <p style={{ fontSize: 12, color: "var(--texto-suave)", margin: "-6px 0 12px" }}>Iniciará sesión con: <b>{email}</b></p> : null}

        {tipo === "presupuesto" && (
          <div style={campo}>
            <label style={label}>Rol</label>
            <select style={input} value={rol} onChange={(e) => setRol(e.target.value)}>
              <option value="jefe_presupuesto">Jefe de la Oficina de Presupuesto</option>
              <option value="jefa_finanzas">Jefa del Departamento de Finanzas</option>
              <option value="tecnico_info_contable">Técnico en Información Contable</option>
            </select>
          </div>
        )}
        {tipo === "jefe" && (
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ ...campo, flex: "1 1 220px" }}>
              <label style={label}>Jefatura / servicio</label>
              <input style={input} value={jefatura} onChange={(e) => setJefatura(e.target.value)} placeholder="Ej. Nutrición" />
            </div>
            <div style={{ ...campo, flex: "1 1 220px" }}>
              <label style={label}>Cargo (opcional)</label>
              <input style={input} value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Ej. DRA." />
            </div>
          </div>
        )}
        {tipo === "admin" && (
          <div style={campo}>
            <label style={label}>Cargo</label>
            <input style={input} value={cargo} onChange={(e) => setCargo(e.target.value)} placeholder="Subdirector Administrativo" />
          </div>
        )}
        {tipo === "contabilidad" && (
          <p style={{ fontSize: 12.5, color: "var(--texto-suave)", background: "#f4f8f6", border: "1px solid var(--borde)", borderRadius: 8, padding: "9px 12px", margin: "-4px 0 14px" }}>
            Verá solo pantallas de <b>consulta</b> (cédula, contratos, pasivo, devengo, dictámenes, fondo fijo y seguimiento de facturas) y el <b>Minutario</b>. No captura facturas, ni edita catálogos, ni da de alta usuarios.
          </p>
        )}

        <div style={campo}>
          <label style={label}>Contraseña temporal</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input style={{ ...input, flex: "1 1 220px", fontFamily: "monospace" }} type={verPass ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="mínimo 8 caracteres" autoComplete="new-password" />
            <button type="button" onClick={() => { setPassword(generarPassword()); setVerPass(true); }} style={{ border: "1px solid var(--borde)", background: "#f7f8f6", borderRadius: 8, padding: "0 12px", cursor: "pointer", fontSize: 13 }}>Generar</button>
            <button type="button" onClick={() => setVerPass((v) => !v)} style={{ border: "1px solid var(--borde)", background: "#f7f8f6", borderRadius: 8, padding: "0 12px", cursor: "pointer", fontSize: 13 }}>{verPass ? "Ocultar" : "Ver"}</button>
          </div>
          <p style={{ fontSize: 11.5, color: "var(--texto-suave)", margin: "6px 0 0" }}>Entrégasela al usuario; podrá cambiarla después.</p>
        </div>

        <button type="submit" disabled={enviando} style={{ marginTop: 6, background: "var(--verde)", color: "#fff", border: "none", borderRadius: 9, padding: "11px 20px", fontSize: 14.5, fontWeight: 700, cursor: enviando ? "default" : "pointer", opacity: enviando ? 0.6 : 1 }}>
          {enviando ? "Creando…" : "Crear usuario"}
        </button>

        {resultado?.error && (
          <div style={{ marginTop: 14, background: "#fbebeb", border: "1px solid #f3c6c6", color: "#b91c1c", borderRadius: 9, padding: "10px 12px", fontSize: 13 }}>{resultado.error}</div>
        )}
        {resultado?.ok && (
          <div style={{ marginTop: 14, background: "#e3f5ee", border: "1px solid #b7e2cf", color: "#15803d", borderRadius: 9, padding: "12px 14px", fontSize: 13.5 }}>
            <b>Usuario creado.</b> Ya puede iniciar sesión con:
            <div style={{ marginTop: 6, fontFamily: "monospace", color: "var(--texto)" }}>Acceso: {resultado.email}</div>
            {resultado.password ? <div style={{ fontFamily: "monospace", color: "var(--texto)" }}>Contraseña: {resultado.password}</div> : null}
            <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 6 }}>Anótala ahora; por seguridad no se vuelve a mostrar.</div>
          </div>
        )}
      </form>
    </div>
  );
}
