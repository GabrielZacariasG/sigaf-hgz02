"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { supabase } from "../../lib/supabaseClient";
import TopNav from "../components/TopNav";

// Layout protegido: envuelve a todas las páginas del grupo (protegido).
// Solo renderiza su contenido si hay una sesión activa; si no, manda al
// login. Incluye el encabezado institucional fijo con el usuario y el
// botón de cerrar sesión.
export default function ProtegidoLayout({ children }) {
  const [estado, setEstado] = useState("verificando"); // 'verificando' | 'ok'
  const [usuario, setUsuario] = useState(null);
  const [esAdmin, setEsAdmin] = useState(null);   // null=desconocido, true/false
  const [nombreAdmin, setNombreAdmin] = useState("");
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    let activo = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!activo) return;
      if (data.session) {
        setUsuario(data.session.user);
        setEstado("ok");
      } else {
        router.replace("/login");
      }
    });

    // Reaccionamos a cambios de sesión. Solo expulsamos al login cuando el
    // usuario CIERRA sesión explícitamente; los estados nulos transitorios
    // (renovación de token, cambio de pestaña) NO deben sacar de la app.
    const { data: sub } = supabase.auth.onAuthStateChange((evento, session) => {
      if (!activo) return;
      if (session) {
        setUsuario(session.user);
        setEstado("ok");
      } else if (evento === "SIGNED_OUT") {
        router.replace("/login");
      }
    });

    return () => {
      activo = false;
      sub.subscription.unsubscribe();
    };
  }, [router]);

  // Mantener la sesión viva: renovar el token periódicamente y al volver a la
  // pestaña, para que NO expire durante trabajos largos (capturas extensas).
  useEffect(() => {
    const refrescar = () => { supabase.auth.refreshSession().catch(() => {}); };
    const id = setInterval(refrescar, 10 * 60 * 1000); // cada 10 minutos
    const onFocus = () => refrescar();
    const onVis = () => { if (document.visibilityState === "visible") refrescar(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // ¿El usuario es un administrador (Subdirector)? Solo puede estar en /admin.
  useEffect(() => {
    if (!usuario) return;
    (async () => {
      try {
        const email = (usuario.email || "").toLowerCase();
        const matricula = email.includes("@") ? email.split("@")[0] : email;
        const { data } = await supabase.from("administradores").select("nombre")
          .or(`email.eq.${email},matricula.eq.${matricula}`).eq("activo", true).limit(1);
        if (data && data.length) { setEsAdmin(true); setNombreAdmin(data[0].nombre || ""); }
        else setEsAdmin(false);
      } catch { setEsAdmin(false); }
    })();
  }, [usuario]);

  // Candado: un administrador solo puede estar en su portal /admin (y subrutas).
  useEffect(() => {
    if (esAdmin === true && pathname && !pathname.startsWith("/admin")) router.replace("/admin");
  }, [esAdmin, pathname, router]);

  async function cerrarSesion() {
    await supabase.auth.signOut();
    router.replace("/login");
  }

  if (estado === "verificando") {
    return <p style={{ padding: 40 }}>Cargando...</p>;
  }

  // Nombre a mostrar: preferimos metadatos, con el correo como respaldo.
  const nombre =
    usuario?.user_metadata?.nombre ||
    usuario?.user_metadata?.full_name ||
    usuario?.user_metadata?.name ||
    usuario?.email ||
    "Usuario";

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <TopNav />

      {/* Las pantallas tipo cédula (tablas anchas) usan todo el ancho del monitor */}
      <main style={["/cedula", "/comprobantes", "/contratos", "/dictamenes", "/minutario", "/fondo-fijo"].some((p) => pathname?.startsWith(p))
        ? { padding: "16px 20px", maxWidth: "none", margin: 0, width: "100%", flex: "1 0 auto" }
        : { padding: 24, maxWidth: 1100, margin: "0 auto", width: "100%", flex: "1 0 auto" }}>
        {children}
      </main>
      <footer className="pie-inst">
        <span>Instituto Mexicano del Seguro Social · HGZ No. 2, Aguascalientes · Oficina de Presupuesto</span>
        <span>SIGAF · Sistema de Gestión Administrativa y Financiera</span>
      </footer>
    </div>
  );
}
