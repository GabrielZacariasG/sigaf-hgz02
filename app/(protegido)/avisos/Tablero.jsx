"use client";

// Tablero directivo de la bandeja de avisos (4/12/2026): el vistazo ejecutivo que va ARRIBA de la bandeja.
// Paneles con semáforo, números en círculo y barras de avance. Todo con datos reales:
//   · Embudo del proceso y Por capítulo  → facturas activas (misma lógica de etapa que /admin y Seguimiento).
//   · Estado de presupuesto / Alertas / Hacia OOAD  → del objeto `a` que arma cargarAvisos().
//   · Pasivo 2027  → facturas marcadas es_pasivo (corte de pasivo, migración 070).
// Cada número es clickeable al detalle: baja a la sección de la bandeja (ancla) o abre /admin.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "../../../lib/supabaseClient";
import { leerTodo } from "../../../lib/paginar";

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });
const suma = (items) => items.reduce((t, x) => t + (Number(x.f?.importe_factura) || 0), 0);

// Misma etapa que /admin y Seguimiento (mantener en sincronía).
function etapaDe(f) {
  if (f.estatus_general === "gasto_reflejado") return "pagada";
  if (f.estatus_general === "devuelta_proveedor") return "devuelta";
  if (["enviada_ooad", "en_tramite_ooad"].includes(f.estatus_general)) return "ooad";
  if (["envio_firmas_admin_contrato", "autorizada_admin_contrato"].includes(f.estatus_firmas)) return "adm_contrato";
  if (["envio_firmas_servicio", "autorizada_servicio"].includes(f.estatus_firmas)) return "servicio";
  return "finanzas";
}
const EMBUDO = [
  { key: "finanzas", label: "En Finanzas", color: "#b45309" },
  { key: "servicio", label: "En Servicio", color: "#0e7490" },
  { key: "adm_contrato", label: "En Adm. de Contrato", color: "#7c3aed" },
  { key: "ooad", label: "En OOAD", color: "#2563eb" },
  { key: "pagada", label: "Pagadas", color: "#15803d" },
];

// --- piezas visuales ---
const COL = { good: "#1d9e75", warn: "#ba7517", bad: "#d03b3b", neutral: "#64748b" };
const Badge = ({ nivel, children }) => {
  const c = COL[nivel] || COL.neutral;
  const bg = { good: "#e3f5ee", warn: "#faeeda", bad: "#fbebeb", neutral: "#eef0ee" }[nivel] || "#eef0ee";
  return <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, fontWeight: 700, padding: "3px 9px", borderRadius: 5, textTransform: "uppercase", letterSpacing: ".4px", background: bg, color: c }}>{children}</span>;
};
const Panel = ({ titulo, badge, children, span = 4, href }) => {
  const inner = (
    <div style={{ gridColumn: href ? undefined : `span ${span}`, height: href ? "100%" : undefined, boxSizing: "border-box", background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "13px 15px", ...(href ? { textDecoration: "none", color: "inherit", display: "block", transition: "border-color .12s, box-shadow .12s", cursor: "pointer" } : {}) }}
      {...(href ? { onMouseEnter: (e) => { e.currentTarget.style.borderColor = "#cbd5c6"; e.currentTarget.style.boxShadow = "0 1px 6px rgba(0,0,0,.06)"; }, onMouseLeave: (e) => { e.currentTarget.style.borderColor = "var(--borde)"; e.currentTarget.style.boxShadow = "none"; } } : {})}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{titulo}</span>{badge}
      </div>
      {children}
    </div>
  );
  return href
    ? <Link href={href} style={{ gridColumn: `span ${span}`, textDecoration: "none" }}>{inner}</Link>
    : inner;
};
const Fila = ({ n, nivel = "neutral", titulo, sub, href }) => {
  const c = COL[nivel] || COL.neutral;
  const inner = (
    <>
      <span style={{ width: 40, height: 40, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 800, border: `2.5px solid ${c}`, color: c, flexShrink: 0 }}>{n}</span>
      <span style={{ flex: 1, fontSize: 12.5, color: "var(--texto-suave)", lineHeight: 1.3 }}><b style={{ color: "var(--texto)", fontWeight: 600, fontSize: 13 }}>{titulo}</b>{sub ? <><br />{sub}</> : null}</span>
      {href && <span style={{ color: "#94a3b8", fontSize: 16 }}>→</span>}
    </>
  );
  const estilo = { display: "flex", alignItems: "center", gap: 11, padding: "8px 2px", borderTop: "1px solid #f1f2ef", textDecoration: "none", color: "inherit" };
  return href ? <Link href={href} style={estilo}>{inner}</Link> : <div style={estilo}>{inner}</div>;
};
const Barra = ({ label, valor, max, color, suf }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
    <span style={{ width: 118, fontSize: 12, color: "var(--texto-suave)", flexShrink: 0 }}>{label}</span>
    <div style={{ flex: 1, background: "#edefeb", borderRadius: 5, height: 17, overflow: "hidden" }}>
      <div style={{ height: "100%", borderRadius: 5, background: color, width: `${max > 0 ? Math.min(100, Math.round((valor / max) * 100)) : 0}%`, minWidth: valor > 0 ? 3 : 0 }} />
    </div>
    <span style={{ width: 52, fontSize: 12, fontWeight: 600, textAlign: "right", flexShrink: 0 }}>{suf || valor}</span>
  </div>
);

export default function Tablero({ a }) {
  const [facturas, setFacturas] = useState(null);
  const [capRows, setCapRows] = useState(null);

  useEffect(() => {
    (async () => {
      const r = await leerTodo((d, h) => supabase.from("facturas")
        .select("id, importe_factura, es_pasivo, estatus_general, estatus_firmas, capitulos ( nombre )")
        .eq("anulada", false).order("id").range(d, h));
      setFacturas(r.error ? [] : (r.data || []));
    })();
  }, []);

  // Capturas de ventanilla de hoy y ayer (created_at = fecha de alta; created_by = quién capturó).
  // Solo capturas reales de ventanilla: se excluyen migraciones/cargas (created_by nulo).
  useEffect(() => {
    (async () => {
      const ahora = new Date();
      const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
      const inicioAyer = new Date(inicioHoy.getTime() - 86400000);
      const r = await supabase.from("facturas")
        .select("id, importe_factura, created_at, created_by, usuarios ( nombre )")
        .eq("anulada", false)
        .not("created_by", "is", null)
        .gte("created_at", inicioAyer.toISOString())
        .order("created_at", { ascending: false });
      setCapRows(r.error ? [] : (r.data || []));
    })();
  }, []);

  const agg = useMemo(() => {
    if (!facturas) return null;
    const porEtapa = {}, porCap = {};
    let total = 0, pagado = 0, tramite = 0, pasivoN = 0, pasivoM = 0;
    for (const f of facturas) {
      const imp = Number(f.importe_factura) || 0, e = etapaDe(f);
      (porEtapa[e] = porEtapa[e] || { n: 0, monto: 0 }); porEtapa[e].n++; porEtapa[e].monto += imp;
      const cap = f.capitulos?.nombre || "—";
      const c = (porCap[cap] = porCap[cap] || { n: 0, total: 0, pagado: 0 }); c.n++; c.total += imp;
      if (e === "pagada") { pagado += imp; c.pagado += imp; }
      else if (e !== "devuelta") tramite += imp;
      total += imp;
      if (f.es_pasivo && e !== "pagada") { pasivoN++; pasivoM += imp; }
    }
    const caps = Object.entries(porCap).map(([cap, v]) => ({ cap, ...v })).sort((x, y) => y.total - x.total).slice(0, 5);
    return { porEtapa, caps, total, pagado, tramite, pasivoN, pasivoM };
  }, [facturas]);

  const cap = useMemo(() => {
    if (!capRows) return null;
    const ahora = new Date();
    const inicioHoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    const inicioAyer = new Date(inicioHoy.getTime() - 86400000);
    const porVent = {};
    let hoyN = 0, hoyM = 0, ayerN = 0, ayerM = 0;
    for (const f of capRows) {
      const t = new Date(f.created_at);
      const esHoy = t >= inicioHoy;
      const esAyer = !esHoy && t >= inicioAyer;
      if (!esHoy && !esAyer) continue;
      const nom = f.usuarios?.nombre || ("Ventanilla " + String(f.created_by).slice(0, 8));
      const v = (porVent[nom] = porVent[nom] || { hoyN: 0, hoyM: 0, ayerN: 0, ayerM: 0 });
      const imp = Number(f.importe_factura) || 0;
      if (esHoy) { v.hoyN++; v.hoyM += imp; hoyN++; hoyM += imp; }
      else { v.ayerN++; v.ayerM += imp; ayerN++; ayerM += imp; }
    }
    const vents = Object.entries(porVent).map(([nom, v]) => ({ nom, ...v }))
      .sort((x, y) => (y.hoyN + y.ayerN) - (x.hoyN + x.ayerN));
    return { vents, hoyN, hoyM, ayerN, ayerM };
  }, [capRows]);

  const P = a?.presupuesto;
  const cu = a?.cuentas || {};
  const maxEtapa = agg ? Math.max(1, ...EMBUDO.map((e) => agg.porEtapa[e.key]?.n || 0)) : 1;
  const maxCap = agg ? Math.max(1, ...agg.caps.map((c) => c.total)) : 1;

  const wrap = { display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 12, marginBottom: 18 };

  return (
    <div style={{ marginBottom: 6 }}>
      {/* KPIs */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {[
          { l: "Facturado activo", v: agg ? money(agg.total) : "…" },
          { l: "Pagado", v: agg ? money(agg.pagado) : "…", s: agg && agg.total ? `${Math.round((agg.pagado / agg.total) * 100)}% del total` : "" },
          { l: "En trámite", v: agg ? money(agg.tramite) : "…" },
          { l: "Cuentas en error", v: a ? (cu.enError || 0) : "…", alerta: (cu.enError || 0) > 0 },
        ].map((k) => (
          <div key={k.l} style={{ flex: "1 1 150px", background: k.alerta ? "#fbebeb" : "var(--blanco)", border: `1px solid ${k.alerta ? "#f3cfcf" : "var(--borde)"}`, borderRadius: 9, padding: "8px 13px" }}>
            <div style={{ fontSize: 11, color: k.alerta ? COL.bad : "var(--texto-suave)" }}>{k.l}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: k.alerta ? COL.bad : "var(--texto)" }}>{k.v}</div>
            {k.s && <div style={{ fontSize: 11, color: "var(--texto-suave)" }}>{k.s}</div>}
          </div>
        ))}
      </div>

      <div style={wrap}>
        {/* Capturado hoy / ayer por ventanilla */}
        <Panel span={12} titulo="Capturado hoy / ayer por ventanilla"
          badge={cap ? (cap.hoyN ? <Badge nivel="good">{cap.hoyN} hoy · {money(cap.hoyM)}</Badge> : <Badge nivel="neutral">sin captura hoy</Badge>) : undefined}>
          {!cap ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> :
            cap.vents.length === 0 ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Sin capturas de ventanilla hoy ni ayer.</p> : (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "var(--texto-suave)", fontSize: 11, textTransform: "uppercase", letterSpacing: ".3px" }}>
                    <th style={{ padding: "4px 6px" }}>Ventanilla</th>
                    <th style={{ padding: "4px 6px", textAlign: "right" }}>Hoy</th>
                    <th style={{ padding: "4px 6px", textAlign: "right" }}>$ hoy</th>
                    <th style={{ padding: "4px 6px", textAlign: "right" }}>Ayer</th>
                    <th style={{ padding: "4px 6px", textAlign: "right" }}>$ ayer</th>
                  </tr>
                </thead>
                <tbody>
                  {cap.vents.map((v) => (
                    <tr key={v.nom} style={{ borderTop: "1px solid #f1f2ef" }}>
                      <td style={{ padding: "6px", fontWeight: 600 }}>{v.nom}</td>
                      <td style={{ padding: "6px", textAlign: "right", fontWeight: 800, color: v.hoyN ? COL.good : "#cbd5e1" }}>{v.hoyN || "·"}</td>
                      <td style={{ padding: "6px", textAlign: "right" }}>{v.hoyN ? money(v.hoyM) : "·"}</td>
                      <td style={{ padding: "6px", textAlign: "right", color: "var(--texto-suave)" }}>{v.ayerN || "·"}</td>
                      <td style={{ padding: "6px", textAlign: "right", color: "var(--texto-suave)" }}>{v.ayerN ? money(v.ayerM) : "·"}</td>
                    </tr>
                  ))}
                  <tr style={{ borderTop: "2px solid var(--borde)", fontWeight: 800 }}>
                    <td style={{ padding: "6px" }}>Total</td>
                    <td style={{ padding: "6px", textAlign: "right" }}>{cap.hoyN}</td>
                    <td style={{ padding: "6px", textAlign: "right" }}>{money(cap.hoyM)}</td>
                    <td style={{ padding: "6px", textAlign: "right" }}>{cap.ayerN}</td>
                    <td style={{ padding: "6px", textAlign: "right" }}>{money(cap.ayerM)}</td>
                  </tr>
                </tbody>
              </table>
            )}
          <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 7 }}>Facturas por fecha de alta (created_at) y usuario que capturó. Excluye migraciones y cargas directas.</div>
        </Panel>

        {/* Embudo del proceso */}
        <Panel span={5} titulo="Embudo del proceso — dónde está todo"
          badge={agg && <Badge nivel="warn">{(agg.porEtapa.servicio?.n || 0)} en servicio</Badge>}>
          {!agg ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> :
            EMBUDO.map((e) => <Barra key={e.key} label={e.label} valor={agg.porEtapa[e.key]?.n || 0} max={maxEtapa} color={e.color} />)}
          <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 7 }}>
            Facturas activas en cada etapa. <Link href="/admin" style={{ color: "var(--verde)" }}>Ver detalle →</Link>
          </div>
        </Panel>

        {/* Estado de presupuesto */}
        <Panel span={4} titulo="Estado de presupuesto"
          badge={P && (P.gestion.length || cu.enError) ? <Badge nivel="bad">atención</Badge> : <Badge nivel="good">al día</Badge>}>
          {!P ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> : <>
            <Fila n={P.presupuesto.length} nivel="good" titulo="Tienen presupuesto" sub={`${money(suma(P.presupuesto))} · se pueden trabajar`} href="/avisos#p-presupuesto" />
            <Fila n={P.oficio.length} nivel="warn" titulo="Con oficio de apoyo" sub="mandar la propuesta" href="/avisos#p-oficio" />
            <Fila n={P.gestion.length} nivel="bad" titulo="No van a pasar" sub="ampliación / otra gestión" href="/avisos#p-gestion" />
            <Fila n={P.aclarar.length} nivel="neutral" titulo="Por aclarar" sub="FINAT trae pagos de más" href="/avisos#p-aclarar" />
          </>}
        </Panel>

        {/* Alertas críticas */}
        <Panel span={3} titulo="Alertas críticas"
          badge={a && (a.enError.length || a.ooadSinPR.length) ? <Badge nivel="bad">revisar</Badge> : <Badge nivel="good">ok</Badge>}>
          {!a ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> : <>
            <Fila n={a.enError.length} nivel={a.enError.length ? "bad" : "good"} titulo="CR en error en FINAT" href="/avisos#error" />
            <Fila n={a.ooadSinPR.length} nivel={a.ooadSinPR.length ? "bad" : "good"} titulo="En OOAD sin candado" href="/avisos#sin-pr" />
            <Fila n={cu.porActualizar || 0} nivel={cu.porActualizar ? "warn" : "good"} titulo="IMKK036 de mes anterior" href="/avisos#dictamen" />
          </>}
        </Panel>

        {/* Por capítulo */}
        <Panel span={5} titulo="Ejercido por capítulo"
          badge={agg && <Badge nivel="neutral">top 5</Badge>}>
          {!agg ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> :
            agg.caps.map((c) => <Barra key={c.cap} label={c.cap} valor={c.pagado} max={maxCap}
              color={c.total && c.pagado / c.total >= 0.9 ? COL.good : "#2563eb"}
              suf={`${c.total ? Math.round((c.pagado / c.total) * 100) : 0}%`} />)}
          <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 7 }}>% pagado del total facturado de cada capítulo.</div>
        </Panel>

        {/* Hacia OOAD */}
        <Panel span={4} titulo="Hacia OOAD"
          badge={<Badge nivel="good">al día</Badge>}>
          {!a ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> : <>
            <Fila n={a.conPR.length} nivel="good" titulo="Pedido-recepción que llegaron" sub={cu.prNuevos ? `${cu.prNuevos} nuevo(s)` : "listas para armar"} href="/avisos#pr" />
            <Fila n={a.listasOOAD.length} nivel="neutral" titulo="Listas para mandar a OOAD" sub={cu.listasSinDinero ? `${cu.listasSinDinero} sin dinero` : "firmas + PR completos"} href="/avisos#ooad" />
            <Fila n={a.folios?.n || 0} nivel="neutral" titulo="Folios de subrogados sin facturar" sub={a.folios?.tocaCorte ? "ya toca corte" : "en devengo"} href="/avisos#folios" />
          </>}
        </Panel>

        {/* Pasivo 2027 */}
        <Panel span={3} titulo="Pasivo 2027" href="/pasivo"
          badge={<Badge nivel="warn">cierre</Badge>}>
          {!agg ? <p style={{ fontSize: 13, color: "var(--texto-suave)" }}>Cargando…</p> : <>
            <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1 }}>{money(agg.pasivoM)}</div>
            <div style={{ fontSize: 11.5, color: "var(--texto-suave)", marginTop: 3 }}>{agg.pasivoN} factura(s) forzadas a pasivo (corte 9-dic)</div>
            <div style={{ fontSize: 11.5, color: "var(--verde)", fontWeight: 600, marginTop: 8 }}>Ver facturas y candidatas 2025/26 →</div>
          </>}
        </Panel>
      </div>
    </div>
  );
}
