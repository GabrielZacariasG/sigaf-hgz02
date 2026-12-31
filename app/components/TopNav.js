"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { supabase } from "../../lib/supabaseClient";
import Icon from "./Icon";
import { formatNombre } from "../../lib/nombre";

// Navegación unificada de SIGAF. Se usa igual en la home y en todas las
// pantallas internas. Detecta el rol y muestra SOLO lo que le toca a cada
// quien (Presupuesto/Finanzas, AUO/ventanilla, Jefe de servicio, Dirección).

const CARGO = {
  jefa_finanzas: "Jefa del Departamento de Finanzas",
  jefe_presupuesto: "Jefe de la Oficina de Presupuesto",
  tecnico_info_contable: "Técnico en Información Contable",
  jefa_contabilidad: "Jefa de la Oficina de Contabilidad",
  auo: "Ventanilla de facturación",
};

// Menús por rol. Un item con `items` es un desplegable.
function menuPara(perfil, jefatura) {
  if (perfil === "admin") return [{ label: "Panel de dirección", href: "/admin", icon: "panel" }];
  if (perfil === "jefe") {
    const items = [{ label: "Validación del servicio", href: "/validacion", icon: "validacion" }];
    // El devengo de víveres solo lo captura Nutrición; el resto de jefes no lo ve.
    if (/nutri/i.test(jefatura || "")) items.push({ label: "Devengo de víveres", href: "/devengo", icon: "devengo" });
    return items;
  }
  if (perfil === "auo") return [
    { label: "Inicio", href: "/", icon: "inicio" },
    { label: "Facturas", icon: "facturas", items: [
      { label: "Capturar factura", href: "/facturas/nueva", desc: "Ingreso de ventanilla" },
      { label: "Seguimiento", href: "/facturas", desc: "Dónde va cada factura" },
    ] },
    { label: "Oficios", href: "/oficios", icon: "oficios" },
  ];
  // Jefa de la Oficina de Contabilidad: solo consulta (menú recortado) + Minutario,
  // que sí usa para tomar folios. No ve captura, validación, catálogos, reportes ni usuarios.
  if (perfil === "contabilidad") return [
    { label: "Inicio", href: "/", icon: "inicio" },
    { label: "Presupuesto", icon: "presupuesto", items: [
      { label: "Cédula de gasto", href: "/cedula", desc: "Avance presupuestal (solo consulta)" },
      { label: "Contratos", href: "/contratos", desc: "Cédula de contratos y saldos" },
      { label: "Pasivo", href: "/pasivo", desc: "Corte de pasivo / adeudos" },
      { label: "Devengo de víveres", href: "/devengo", desc: "Consulta del devengo semanal" },
      { label: "Dictámenes", href: "/dictamenes", desc: "Suficiencia FINAT (IMKK036)" },
      { label: "Fondo fijo", href: "/fondo-fijo", desc: "Pliegos, reembolsos y resumen (consulta)" },
    ] },
    { label: "Seguimiento", href: "/facturas", icon: "facturas" },
    { label: "Minutario", href: "/minutario", icon: "minutario" },
  ];
  // Presupuesto / Finanzas (completo)
  return [
    { label: "Inicio", href: "/", icon: "inicio" },
    { label: "Facturas", icon: "facturas", items: [
      { label: "Seguimiento", href: "/facturas", desc: "Estatus y circuitos de firmas" },
      { label: "Capturar factura", href: "/facturas/nueva", desc: "Ingreso de ventanilla" },
      { label: "Validación del servicio", href: "/validacion", desc: "Cumplimiento / incumplimiento" },
      { label: "Oficios emitidos", href: "/oficios", desc: "Buscar por folio" },
    ] },
    { label: "Presupuesto", icon: "presupuesto", items: [
      { label: "Cédula de gasto", href: "/cedula", desc: "Avance presupuestal (lo que se usa)" },
      { label: "Contratos", href: "/contratos", desc: "Cédula de contratos y apoyos" },
      { label: "Folios de subrogados", href: "/subrogados", desc: "Devengo, facturados y cancelados por contrato" },
      { label: "Devengo de víveres", href: "/devengo", desc: "Captura semanal de Nutrición (producto × cantidad)" },
      { label: "Dictámenes", href: "/dictamenes", desc: "Suficiencia FINAT (IMKK036)" },
      { label: "Fondo fijo", href: "/fondo-fijo", desc: "Pliegos, otras cuentas y reembolsos" },
    ] },
    { label: "Catálogos", href: "/catalogos", icon: "catalogos" },
    { label: "Reportes", icon: "reportes", items: [
      { label: "Cargar reportes", href: "/comprobantes", desc: "OOAD / FINAT + disponibilidad" },
      { label: "Exportar reportes", href: "/reportes", desc: "Consultas en Excel o PDF" },
    ] },
    { label: "Minutario", href: "/minutario", icon: "minutario" },
  ];
}

export default function TopNav() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [perfil, setPerfil] = useState("full");
  const [rolExacto, setRolExacto] = useState(null); // rol crudo de la tabla usuarios
  const [nombre, setNombre] = useState("");
  const [cargo, setCargo] = useState("");
  const [jefatura, setJefatura] = useState(""); // jefatura del jefe de servicio (para gatear Devengo)
  const [abierto, setAbierto] = useState(null); // índice del desplegable abierto
  const ref = useRef(null);

  useEffect(() => {
    (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const email = (session?.user?.email || "").toLowerCase();
        const matricula = email.includes("@") ? email.split("@")[0] : email;
        if (email) {
          const { data: adm } = await supabase.from("administradores").select("nombre, cargo")
            .or(`email.eq.${email},matricula.eq.${matricula}`).eq("activo", true).limit(1);
          if (adm && adm.length) { setPerfil("admin"); setNombre(adm[0].nombre || ""); setCargo(adm[0].cargo || ""); return; }
          const { data: js } = await supabase.from("jefes_servicio").select("nombre, cargo, jefatura")
            .or(`email.eq.${email},matricula.eq.${matricula}`).eq("activo", true).limit(1);
          if (js && js.length) {
            setPerfil("jefe");
            setNombre([js[0].cargo, js[0].nombre].filter(Boolean).join(" "));
            setCargo(js[0].jefatura ? `Jefatura de ${js[0].jefatura}` : "Jefe(a) de servicio");
            setJefatura(js[0].jefatura || "");
            return;
          }
        }
        const { data: u } = await supabase.from("usuarios").select("nombre, rol")
          .eq("auth_id", session?.user?.id).maybeSingle();
        setRolExacto(u?.rol || null);
        setPerfil(u?.rol === "auo" ? "auo" : u?.rol === "jefa_contabilidad" ? "contabilidad" : "full");
        setNombre(u?.nombre || session?.user?.email || "Usuario");
        setCargo(CARGO[u?.rol] || "");
      } catch { setPerfil("full"); }
    })();
  }, []);

  // Cerrar el desplegable al hacer clic fuera.
  useEffect(() => {
    const fuera = (e) => { if (ref.current && !ref.current.contains(e.target)) setAbierto(null); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);
  // Cerrar al cambiar de ruta.
  useEffect(() => { setAbierto(null); }, [pathname]);

  async function salir() { await supabase.auth.signOut(); router.replace("/login"); }

  const menu = menuPara(perfil, jefatura);
  // Solo Presupuesto/Finanzas pueden dar de alta usuarios.
  if (perfil === "full" && ["jefe_presupuesto", "jefa_finanzas"].includes(rolExacto)) {
    menu.push({ label: "Usuarios", href: "/usuarios", icon: "usuarios" });
  }
  const activo = (m) => {
    if (m.href) return m.href === "/" ? pathname === "/" : pathname.startsWith(m.href);
    return (m.items || []).some((it) => pathname.startsWith(it.href));
  };

  const linkBase = { color: "#eafff4", textDecoration: "none", fontSize: 14, padding: "0 16px", height: 46, borderRadius: 0, display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer", border: "none", borderBottom: "3px solid transparent", background: "transparent", fontFamily: "inherit", whiteSpace: "nowrap" };
  const linkAct = { color: "#fff", fontWeight: 700, borderBottom: "3px solid var(--oro)", background: "rgba(255,255,255,0.08)" };

  const inicioHref = perfil === "admin" ? "/admin" : perfil === "jefe" ? "/validacion" : "/";
  return (
    <header ref={ref} style={{ position: "sticky", top: 0, zIndex: 20, borderTop: "3px solid var(--oro)", boxShadow: "0 2px 6px rgba(0,0,0,0.12)" }}>
      {/* Nivel 1 — Identidad institucional */}
      <div style={{ background: "var(--verde)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 22px", height: 56 }}>
        <Link href={inicioHref} style={{ color: "#fff", textDecoration: "none", display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ width: 44, height: 44, borderRadius: 8, background: "#fff", border: "1px solid rgba(255,255,255,.4)", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", padding: 5 }}>
            <img src="/imss-escudo.png" alt="IMSS" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
          </span>
          <span>
            <strong style={{ fontSize: 19, fontWeight: 800, letterSpacing: 1, display: "block", lineHeight: 1.1 }}>SIGAF</strong>
            <span style={{ fontSize: 11, opacity: 0.82, letterSpacing: 0.2 }}>IMSS · HGZ No. 2 · Aguascalientes</span>
          </span>
        </Link>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ textAlign: "right", lineHeight: 1.25 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{formatNombre(nombre) || "Usuario"}</div>
            {cargo && <div style={{ fontSize: 10.5, opacity: 0.82 }}>{cargo}</div>}
          </div>
          <button onClick={salir} style={{ background: "transparent", color: "#fff", border: "1px solid rgba(255,255,255,0.5)", borderRadius: 8, padding: "7px 13px", fontSize: 12.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit" }}><Icon name="salir" size={14} />Salir</button>
        </div>
      </div>
      {/* Nivel 2 — Navegación */}
      <nav style={{ background: "var(--verde-oscuro)", display: "flex", alignItems: "stretch", padding: "0 10px", gap: 2, flexWrap: "wrap" }}>
        {menu.map((m, i) => m.items ? (
          <div key={m.label} style={{ position: "relative", display: "flex" }}>
            <button onClick={() => setAbierto(abierto === i ? null : i)} style={{ ...linkBase, ...(activo(m) ? linkAct : {}) }}>
              <Icon name={m.icon} size={17} />{m.label}<Icon name="chevron" size={13} style={{ opacity: 0.7 }} />
            </button>
            {abierto === i && (
              <div style={{ position: "absolute", top: 46, left: 0, background: "#fff", border: "1px solid #e2e7e4", borderRadius: 12, boxShadow: "0 14px 40px rgba(0,0,0,0.18)", padding: 8, width: 288, zIndex: 30 }}>
                {m.items.map((it) => (
                  <Link key={it.href} href={it.href} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", borderRadius: 9, textDecoration: "none", color: "#1c2521", background: pathname.startsWith(it.href) ? "#eef7f1" : "transparent" }}>
                    <span style={{ fontSize: 13.5 }}>
                      <b style={{ display: "block" }}>{it.label}</b>
                      {it.desc && <span style={{ fontSize: 11.5, color: "#6b776f" }}>{it.desc}</span>}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          <Link key={m.label} href={m.href} style={{ ...linkBase, ...(activo(m) ? linkAct : {}) }}>
            <Icon name={m.icon} size={17} />{m.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
