"use client";
// Reembolsos enviados a OOAD: su CR, su estado de pago y lo que no cuadra con los comprobantes cargados.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../lib/supabaseClient";
import { armarReembolso, TIPOS_GASTO } from "../../../lib/reembolsos";
import { gastoParaReembolso, leerTodo, ligarComprobantes, money } from "../../../lib/fondoFijo";
import { Mensaje, fCorta, inp, miniBtn, pill, tarjeta, td, tdm, th } from "./comun";
import Formatos from "./Formatos";
import { formatCR } from "../../../lib/formatoCR";
import DetalleGasto from "./DetalleGasto";
import { folioOficio } from "./Reembolsos";

export default function Enviados({ gastos, reembolsos, recargar }) {
  const [comps, setComps] = useState([]);
  const [msg, setMsg] = useState(null);
  const [formato, setFormato] = useState(null);
  const [busca, setBusca] = useState("");
  const [cancelados, setCancelados] = useState(false);
  const [abierto, setAbierto] = useState(null);     // relación expandida (ver sus pliegos)
  const [verDetalle, setVerDetalle] = useState(null);
  const compsDe = (r) => gastos.filter((g) => g.reembolso_id === r.id && !g.anulado);
  useEffect(() => { leerTodo(() => supabase.from("comprobantes_ooad").select("cbte, factura_txt, importe, estado_entrada, estado_pago, fecha_prog_pago, fecha_emision").ilike("no_proveedor", "%49051").order("cbte").order("linea")).then(setComps).catch((e) => setMsg({ error: true, t: e.message })); }, []);
  const ligas = useMemo(() => ligarComprobantes(reembolsos, comps), [reembolsos, comps]);
  // Auto-ligado: al cargar los reportes, guarda solo el CR de los reembolsos que cuadran
  // limpio (detectado por número de solicitud y sin diferencias). Los que traen algún aviso
  // (p. ej. importe distinto) NO se guardan solos: se dejan con su botón para revisar.
  const ligando = useRef(false);
  useEffect(() => {
    if (ligando.current || !comps.length) return;
    const porLigar = reembolsos.filter((r) => {
      if (r.cr || r.estatus === "cancelado") return false;
      const c = ligas.get(r.id);
      return c && c.nuevo && !(c.avisos && c.avisos.length);
    });
    if (!porLigar.length) return;
    ligando.current = true;
    (async () => {
      try {
        await Promise.all(porLigar.map((r) => supabase.from("ff_reembolsos").update({ cr: ligas.get(r.id).cbte }).eq("id", r.id)));
        await recargar();
        setMsg({ t: `Se ligaron automáticamente ${porLigar.length} reembolso(s) a su CR al cargar los reportes.` });
      } catch (e) { setMsg({ error: true, t: e.message }); }
      finally { ligando.current = false; }
    })();
  }, [ligas, comps, reembolsos, recargar]);
  const lista = useMemo(() => {
    const k = busca.trim().toUpperCase();
    return [...reembolsos].reverse().filter((r) => (cancelados || r.estatus !== "cancelado") && (!k || `${r.solicitud} ${r.cr || ""}`.toUpperCase().includes(k)));
  }, [reembolsos, busca, cancelados]);
  const verFormatos = (r) => {
    const suyos = gastos.filter((g) => g.reembolso_id === r.id && !g.anulado).map((g) => ({ ...gastoParaReembolso(g), reembolso: null }));
    setFormato({ r, datos: armarReembolso(suyos, { numero: r.numero, anio: r.anio, fecha: r.fecha, acumuladoAnterior: r.acumulado_anterior }) });
  };
  const guardarCR = async (r, cbte) => {
    const { error } = await supabase.from("ff_reembolsos").update({ cr: cbte }).eq("id", r.id);
    setMsg(error ? { error: true, t: error.message } : { t: `${r.solicitud} ligado al CR ${cbte}.` });
    if (!error) await recargar();
  };
  const cancelar = async (r) => {
    if (!window.confirm(`¿Cancelar ${r.solicitud}? Sus comprobantes vuelven a quedar por reembolsar.`)) return;
    const { error } = await supabase.rpc("ff_cancelar_reembolso", { p_id: r.id });
    setMsg(error ? { error: true, t: error.message } : { t: `${r.solicitud} cancelado.` });
    if (!error) await recargar();
  };
  if (formato) return <Formatos reembolso={formato.datos} folio={formato.r.folio_oficio || folioOficio(formato.r.numero, formato.r.anio)} acciones={<><button className="boton secundario" onClick={() => setFormato(null)}>← Volver</button><button className="boton secundario" onClick={() => window.print()}>Imprimir / Guardar PDF</button></>} />;
  return (
    <div style={{ ...tarjeta, overflowX: "auto" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
        <input style={{ ...inp, maxWidth: 260 }} placeholder="Buscar solicitud o CR" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <label style={{ fontSize: 13 }}><input type="checkbox" checked={cancelados} onChange={(e) => setCancelados(e.target.checked)} /> Ver cancelados</label>
        <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>El CR y el pago salen de los reportes cargados en "Cargar reportes" (hoy hay {new Set(comps.map((c) => c.cbte)).size}). Los que cuadran se ligan solos; los que no cuadran quedan con botón <strong>Guardar CR</strong> para revisar.</span>
      </div>
      <Mensaje msg={msg} />
      <table className="ff-enviados" style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={th}>Solicitud</th>
            <th style={th}>Fecha</th>
            <th style={{ ...th, textAlign: "center" }}>Compr.</th>
            <th style={{ ...th, textAlign: "right" }}>Total</th>
            <th style={th}>CR</th>
            <th style={th}>Pago</th>
            <th style={th}>Observación</th>
            <th style={{ ...th, textAlign: "right" }}>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {lista.map((r) => {
            const c = ligas.get(r.id);
            const notas = [...(c?.avisos || [])];
            if (r.total_excel != null && Number(r.total_excel) && Math.abs(Number(r.total_excel) - Number(r.total)) > 0.01) notas.push(`El Excel decía ${money(r.total_excel)}.`);
            const expandida = abierto === r.id;
            const linkBtn = { background: "none", border: "none", padding: 0, color: "var(--verde-oscuro)", fontWeight: 600, cursor: "pointer", textDecoration: "underline", fontSize: 13 };
            return (
              <Fragment key={r.id}>
              <tr style={{ opacity: r.estatus === "cancelado" ? 0.55 : 1 }}>
                <td style={{ ...tdm, fontWeight: 600 }}>{r.solicitud}{c?.texto && <div style={{ fontSize: 11, fontWeight: 400, color: "var(--texto-suave)" }}>{c.texto}</div>}</td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>{fCorta(r.fecha)}</td>
                <td style={{ ...tdm, textAlign: "center" }}><button onClick={() => setAbierto(expandida ? null : r.id)} style={linkBtn} title="Ver qué pliegos la componen">{r.comprobantes} {expandida ? "▾" : "▸"}</button></td>
                <td style={{ ...tdm, textAlign: "right", whiteSpace: "nowrap", fontWeight: 600 }}>{money(r.total)}</td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>
                  {r.cr
                    ? <span style={{ fontWeight: 600 }}>{formatCR(r.cr)}</span>
                    : c
                      ? <span style={{ display: "inline-flex", flexDirection: "column", gap: 2, alignItems: "flex-start" }}>
                          <span style={pill("#fef3c7", "#92400e")}>{formatCR(c.cbte)}</span>
                          <span style={{ fontSize: 10, color: "var(--texto-suave)" }}>sin guardar</span>
                        </span>
                      : r.estatus === "cancelado"
                        ? <span style={{ color: "var(--texto-suave)" }}>—</span>
                        : <span style={pill("#f1f5f9", "#475569")}>Esperando</span>}
                </td>
                <td style={tdm}>
                  {c
                    ? (c.pago === "P" ? <span style={pill("#dcfce7", "#15803d")}>Pagado</span>
                      : c.pago === "X" ? <span style={pill("#f1f5f9", "#475569")}>Cancelado</span>
                      : <span style={pill("#fef3c7", "#92400e")}>Sin pagar</span>)
                    : <span style={{ color: "var(--texto-suave)" }}>—</span>}
                  {c?.programado && c.pago !== "P" && <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 2 }}>Prog. {fCorta(c.programado)}</div>}
                </td>
                <td style={tdm}>
                  {notas.length
                    ? <span style={{ fontSize: 12, color: "#92400e", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 8, padding: "3px 8px", display: "inline-block" }}>⚠ {notas.join(" ")}</span>
                    : <span style={{ color: "var(--texto-suave)" }}>—</span>}
                </td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>
                  <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                    {r.numero != null && r.estatus !== "cancelado" && r.origen === "sigaf" && <button className="boton secundario" style={miniBtn} onClick={() => verFormatos(r)}>Formatos</button>}
                    {c?.nuevo && !r.cr && <button className="boton secundario" style={miniBtn} onClick={() => guardarCR(r, c.cbte)}>Guardar CR</button>}
                    {r.estatus !== "cancelado" && r.origen === "sigaf" && <button className="boton secundario" style={miniBtn} onClick={() => cancelar(r)}>Cancelar</button>}
                  </div>
                </td>
              </tr>
              {expandida && (
                <tr>
                  <td colSpan={8} style={{ ...td, background: "var(--gris-claro, #f7f7f7)" }}>
                    <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 6, display: "flex", gap: 14, flexWrap: "wrap" }}>
                      <span>Pliegos/comprobantes de <strong style={{ color: "var(--texto)" }}>{r.solicitud}</strong></span>
                      {r.cr && <span>CR <strong style={{ color: "var(--texto)" }}>{formatCR(r.cr)}</strong></span>}
                      {r.ref_bancaria && <span>Ref. de pago <strong style={{ color: "var(--texto)" }}>{r.ref_bancaria}</strong></span>}
                      {r.fecha_prob_pago && <span>Pago prob. <strong style={{ color: "var(--texto)" }}>{fCorta(r.fecha_prob_pago)}</strong></span>}
                    </div>
                    {compsDe(r).length === 0 ? <div style={{ fontSize: 13 }}>No hay comprobantes ligados a esta relación.</div> : (
                      <table style={{ width: "100%", borderCollapse: "collapse" }}>
                        <thead><tr>{["Folio", "Tipo", "Comisionado / proveedor", "Fecha", "Importe"].map((t) => <th key={t} style={{ ...th, fontSize: 11 }}>{t}</th>)}</tr></thead>
                        <tbody>{compsDe(r).map((g) => (
                          <tr key={g.id}>
                            <td style={td}><button onClick={() => setVerDetalle({ g, r })} style={linkBtn}>{g.folio}</button></td>
                            <td style={td}>{TIPOS_GASTO[g.tipo]?.nombre || g.tipo}</td>
                            <td style={td}>{g.persona || g.proveedor || g.paciente || "—"}</td>
                            <td style={td}>{fCorta(g.fecha)}</td>
                            <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{money(g.total)}</td>
                          </tr>
                        ))}
                          <tr><td colSpan={4} style={{ ...td, fontWeight: 700, textAlign: "right" }}>Suma</td><td style={{ ...td, fontWeight: 700, textAlign: "right" }}>{money(compsDe(r).reduce((s, g) => s + Number(g.total), 0))}</td></tr>
                        </tbody>
                      </table>
                    )}
                  </td>
                </tr>
              )}
              </Fragment>
            );
          })}
          {!lista.length && <tr><td colSpan={8} style={td}>No hay reembolsos.</td></tr>}
        </tbody>
      </table>
      <style>{`.ff-enviados > tbody > tr:hover{background:color-mix(in srgb, var(--verde) 6%, transparent);}`}</style>
      {verDetalle && <DetalleGasto gasto={verDetalle.g} reembolso={verDetalle.r} onClose={() => setVerDetalle(null)} />}
    </div>
  );
}
