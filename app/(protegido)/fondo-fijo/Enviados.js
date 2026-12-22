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
  const [verPdf, setVerPdf] = useState(null);       // { url, nombre } del escaneo que se está viendo
  const [subiendo, setSubiendo] = useState(null);   // id del reembolso cuyo PDF se está subiendo
  const archivoEsc = useRef(null);                  // input de archivo (escaneo)
  const targetEsc = useRef(null);                   // reembolso al que se le adjunta
  const compsDe = (r) => gastos.filter((g) => g.reembolso_id === r.id && !g.anulado);
  // Comprobantes del fondo fijo: no_proveedor es exactamente "49051". Se usa eq (no ilike '%49051'),
  // para que aproveche el índice idx_comprob_ooad_prov; con el comodín inicial escaneaba toda la tabla
  // y se pasaba del statement timeout ("canceling statement due to statement timeout").
  useEffect(() => { leerTodo(() => supabase.from("comprobantes_ooad").select("cbte, factura_txt, importe, estado_entrada, estado_pago, fecha_prog_pago, fecha_emision").eq("no_proveedor", "49051").order("cbte").order("linea")).then(setComps).catch((e) => setMsg({ error: true, t: e.message })); }, []);
  const ligas = useMemo(() => ligarComprobantes(reembolsos, comps), [reembolsos, comps]);
  // Auto-guardado al cargar los reportes: guarda el CR, el estado de pago y su fecha.
  //  · CR: solo cuando el cruce es limpio (por número de solicitud y sin diferencias de importe);
  //    los que traen algún aviso quedan con su botón "Guardar CR" para revisar a mano.
  //  · Pago y fecha: se guardan en cuanto el reembolso tiene su comprobante ligado (CR guardado,
  //    o cruce limpio), para que el "Pagado" no desaparezca cuando no hay reportes cargados.
  // La referencia de pago (número de cheque) NO viene en los reportes: se captura a mano.
  const ligando = useRef(false);
  const faltaColumnaPago = useRef(false);   // si aún no se corre la migración 098, no reintentar el pago
  useEffect(() => {
    if (ligando.current || !comps.length) return;
    const dISO = (d) => (d ? String(d).slice(0, 10) : null);
    const crUpd = [], pagoUpd = [];
    for (const r of reembolsos) {
      if (r.estatus === "cancelado") continue;
      const c = ligas.get(r.id);
      if (!c) continue;
      // El cruce es firme si ya es por CR guardado, o si es nuevo pero sin avisos.
      const firme = !c.nuevo || !(c.avisos && c.avisos.length);
      if (!r.cr && c.nuevo && firme) crUpd.push([r, c.cbte]);
      if (firme && !faltaColumnaPago.current) {
        const ch = {};
        const pagado = c.pago === "P";
        if (!!r.pagado !== pagado) ch.pagado = pagado;
        const prog = dISO(c.programado);
        if (prog && dISO(r.fecha_prob_pago) !== prog) ch.fecha_prob_pago = prog;
        if (Object.keys(ch).length) pagoUpd.push([r, ch]);
      }
    }
    if (!crUpd.length && !pagoUpd.length) return;
    ligando.current = true;
    (async () => {
      try {
        // 1) CR (limpio): aparte, para que nunca dependa de la columna de pago.
        if (crUpd.length) await Promise.all(crUpd.map(([r, cbte]) => supabase.from("ff_reembolsos").update({ cr: cbte }).eq("id", r.id)));
        // 2) Pago y fecha: si falta la migración 098, se marca y no se reintenta.
        let pagoOk = 0;
        for (const [r, ch] of pagoUpd) {
          const { error } = await supabase.from("ff_reembolsos").update(ch).eq("id", r.id);
          if (error) { if (/pagado/i.test(error.message)) faltaColumnaPago.current = true; }
          else pagoOk++;
        }
        await recargar();
        const partes = [];
        if (crUpd.length) partes.push(`${crUpd.length} CR ligado(s)`);
        if (pagoOk) partes.push(`${pagoOk} con pago actualizado`);
        let t = partes.length ? `Al cargar los reportes: ${partes.join(" · ")}.` : null;
        if (faltaColumnaPago.current) t = `${t ? t + " " : ""}Falta correr la migración 098 para guardar el estado de pago.`;
        if (t) setMsg({ t });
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
  const [cheques, setCheques] = useState({});   // edición de la referencia de pago (cheque) por reembolso
  const guardarCheque = async (r) => {
    const val = (cheques[r.id] ?? r.ref_bancaria ?? "").trim() || null;
    const { error } = await supabase.from("ff_reembolsos").update({ ref_bancaria: val }).eq("id", r.id);
    setMsg(error ? { error: true, t: error.message } : { t: `${r.solicitud}: referencia de pago ${val ? `guardada (${val})` : "borrada"}.` });
    if (!error) { setCheques((s) => { const n = { ...s }; delete n[r.id]; return n; }); await recargar(); }
  };
  // ---- Escaneo (PDF) del reembolso: subir, ver y quitar (bucket 'reembolsos') ----
  const pedirArchivo = (r) => { targetEsc.current = r; archivoEsc.current?.click(); };
  const subirEscaneo = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    const r = targetEsc.current;
    if (!file || !r) return;
    setSubiendo(r.id); setMsg(null);
    try {
      const ext = (file.name.split(".").pop() || "pdf").toLowerCase();
      const path = `${r.id}/${Date.now()}.${ext}`;
      if (r.escaneo_path) await supabase.storage.from("reembolsos").remove([r.escaneo_path]);
      const { error: eUp } = await supabase.storage.from("reembolsos").upload(path, file, { upsert: true, contentType: file.type || undefined });
      if (eUp) throw new Error(/bucket|not found/i.test(eUp.message) ? "Falta crear el almacenamiento: corre la migración 102." : eUp.message);
      const { error: eU } = await supabase.from("ff_reembolsos").update({ escaneo_path: path, escaneo_nombre: file.name, escaneo_subido_at: new Date().toISOString() }).eq("id", r.id);
      if (eU) throw new Error(/escaneo_/i.test(eU.message) ? "Falta la columna del escaneo: corre la migración 102." : eU.message);
      await recargar();
      setMsg({ t: `${r.solicitud}: PDF adjuntado (${file.name}).` });
    } catch (err) { setMsg({ error: true, t: err.message }); }
    finally { setSubiendo(null); }
  };
  const verEscaneo = async (r) => {
    setMsg(null);
    const { data, error } = await supabase.storage.from("reembolsos").createSignedUrl(r.escaneo_path, 3600);
    if (error) { setMsg({ error: true, t: error.message }); return; }
    setVerPdf({ url: data.signedUrl, nombre: r.escaneo_nombre || "documento", solicitud: r.solicitud });
  };
  const quitarEscaneo = async (r) => {
    if (!window.confirm(`¿Quitar el PDF de ${r.solicitud}?`)) return;
    setMsg(null);
    if (r.escaneo_path) await supabase.storage.from("reembolsos").remove([r.escaneo_path]);
    const { error } = await supabase.from("ff_reembolsos").update({ escaneo_path: null, escaneo_nombre: null, escaneo_subido_at: null }).eq("id", r.id);
    setMsg(error ? { error: true, t: error.message } : { t: `${r.solicitud}: PDF quitado.` });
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
        <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>El CR y el pago salen de los reportes cargados en "Cargar reportes" (hoy hay {new Set(comps.map((c) => c.cbte)).size}) y se guardan solos; los que no cuadran quedan con botón <strong>Guardar CR</strong> para revisar. La <strong>referencia de pago (cheque)</strong> se captura a mano: abre la fila (▸) y escríbela.</span>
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
                  {(() => {
                    const cancel = c ? c.pago === "X" : false;
                    // Con reportes cargados manda el comprobante; sin ellos, solo afirmamos "Pagado"
                    // cuando está guardado (nunca "Sin pagar" por un valor por defecto).
                    const pagado = c ? c.pago === "P" : (r.pagado ? true : null);
                    const fecha = c ? c.programado : r.fecha_prob_pago;
                    return (<>
                      {cancel ? <span style={pill("#f1f5f9", "#475569")}>Cancelado</span>
                        : pagado === null ? <span style={{ color: "var(--texto-suave)" }}>—</span>
                        : pagado ? <span style={pill("#dcfce7", "#15803d")}>Pagado</span>
                        : <span style={pill("#fef3c7", "#92400e")}>Sin pagar</span>}
                      {fecha && !cancel && <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 2 }}>{pagado ? "Pago" : "Prog."} {fCorta(fecha)}</div>}
                      {r.ref_bancaria && <div style={{ fontSize: 11, color: "var(--texto-suave)", marginTop: 2 }}>Cheque {r.ref_bancaria}</div>}
                    </>);
                  })()}
                </td>
                <td style={tdm}>
                  {notas.length
                    ? <span style={{ fontSize: 12, color: "#92400e", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 8, padding: "3px 8px", display: "inline-block" }}>⚠ {notas.join(" ")}</span>
                    : <span style={{ color: "var(--texto-suave)" }}>—</span>}
                </td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>
                  <div style={{ display: "flex", gap: 4, justifyContent: "flex-end", flexWrap: "wrap" }}>
                    {r.escaneo_path
                      ? <><button className="boton secundario" style={{ ...miniBtn, borderColor: "var(--verde)", color: "var(--verde-oscuro)" }} onClick={() => verEscaneo(r)}>📄 Ver PDF</button>
                         {r.estatus !== "cancelado" && <button className="boton secundario" style={miniBtn} disabled={subiendo === r.id} onClick={() => pedirArchivo(r)} title="Reemplazar PDF">{subiendo === r.id ? "…" : "⟳"}</button>}
                         {r.estatus !== "cancelado" && <button className="boton secundario" style={{ ...miniBtn, color: "var(--rojo)" }} onClick={() => quitarEscaneo(r)} title="Quitar PDF">🗑</button>}</>
                      : r.estatus !== "cancelado" && <button className="boton secundario" style={miniBtn} disabled={subiendo === r.id} onClick={() => pedirArchivo(r)}>{subiendo === r.id ? "Subiendo…" : "📎 Adjuntar PDF"}</button>}
                    {r.numero != null && r.estatus !== "cancelado" && r.origen === "sigaf" && <button className="boton secundario" style={miniBtn} onClick={() => verFormatos(r)}>Formatos</button>}
                    {c?.nuevo && !r.cr && <button className="boton secundario" style={miniBtn} onClick={() => guardarCR(r, c.cbte)}>Guardar CR</button>}
                    {r.estatus !== "cancelado" && r.origen === "sigaf" && <button className="boton secundario" style={miniBtn} onClick={() => cancelar(r)}>Cancelar</button>}
                  </div>
                </td>
              </tr>
              {expandida && (
                <tr>
                  <td colSpan={8} style={{ ...td, background: "var(--gris-claro, #f7f7f7)" }}>
                    <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 6, display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                      <span>Pliegos/comprobantes de <strong style={{ color: "var(--texto)" }}>{r.solicitud}</strong></span>
                      {r.cr && <span>CR <strong style={{ color: "var(--texto)" }}>{formatCR(r.cr)}</strong></span>}
                      {r.fecha_prob_pago && <span>Pago prob. <strong style={{ color: "var(--texto)" }}>{fCorta(r.fecha_prob_pago)}</strong></span>}
                      {r.estatus !== "cancelado" && (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          Cheque / ref. de pago:
                          <input
                            value={cheques[r.id] ?? r.ref_bancaria ?? ""}
                            onChange={(e) => setCheques((s) => ({ ...s, [r.id]: e.target.value }))}
                            placeholder="Número de cheque"
                            style={{ ...inp, padding: "4px 8px", fontSize: 12, width: 150 }}
                          />
                          {(cheques[r.id] ?? r.ref_bancaria ?? "") !== (r.ref_bancaria ?? "") && (
                            <button className="boton secundario" style={miniBtn} onClick={() => guardarCheque(r)}>Guardar</button>
                          )}
                        </span>
                      )}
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
      <input ref={archivoEsc} type="file" accept="application/pdf,image/*" style={{ display: "none" }} onChange={subirEscaneo} />
      {verDetalle && <DetalleGasto gasto={verDetalle.g} reembolso={verDetalle.r} onClose={() => setVerDetalle(null)} />}
      {verPdf && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", flexDirection: "column", padding: 16 }} onClick={(e) => { if (e.target === e.currentTarget) setVerPdf(null); }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, background: "var(--blanco)", borderRadius: "10px 10px 0 0", padding: "10px 14px" }}>
            <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
              <span style={{ fontSize: 11, color: "var(--texto-suave)", textTransform: "uppercase", letterSpacing: ".04em" }}>Escaneo del reembolso {verPdf.solicitud}</span>
              <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{verPdf.nombre}</span>
            </div>
            <a className="boton secundario" href={verPdf.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none" }}>Abrir en pestaña ↗</a>
            <button className="boton" onClick={() => setVerPdf(null)}>Cerrar</button>
          </div>
          <iframe title="Escaneo del reembolso" src={verPdf.url} style={{ flex: 1, width: "100%", border: "none", borderRadius: "0 0 10px 10px", background: "#fff" }} />
        </div>
      )}
    </div>
  );
}
