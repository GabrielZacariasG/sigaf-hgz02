"use client";
// Pliegos: por llegar (lo que manda Servicios Generales), captura con filtros y lista de capturados.
import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { supabase } from "../../../lib/supabaseClient";
import { DESTINOS, GRUPOS, TIPOS_CONTRATACION, esTransportes, revisarPliego, tablaDe } from "../../../lib/pliegos";
import { compararConPrecarga, folioNorm, leerControl, leerInforme, unirPrecarga } from "../../../lib/pliegosPrecarga";
import { TIPOS_GASTO } from "../../../lib/reembolsos";
import { claveGasto, deducirImportes, hoyLocal, mesDeFecha, money, pliegoParaFiltro } from "../../../lib/fondoFijo";
import { Mensaje, chico, dos, et, fCorta, iconoBtn, inp, miniBtn, pestana, pill, rejilla, tarjeta, td, tdm, th, titulo } from "./comun";
import DetalleGasto from "./DetalleGasto";
import ReciboPliego from "../../../lib/ReciboPliego";
import OficioDevolucionPliego from "../../../lib/OficioDevolucionPliego";
import Icon from "../../components/Icon";

// Folio del oficio de devolución (JF). Por ahora se teclea el número; más adelante
// lo asignará el Minutario. Las partes fijas del folio van prellenadas.
const PLAZA_DEFAULT = 'OP. NOM. ORD. EST "A"';

const VACIO = { folio: "", fecha: "", matricula: "", tc: "", gj: "", calidad: "", folioChofer: "", destino: "", unidad: "", salida: "", llegada: "", salidaDestino: "", regreso: "", importe: "", casetas: "", boletos: "", anticipo: "", motivo: "", infarto: "NO", paciente: "", tp01: "", recibido: "", pago: "" };
const NOMBRE_TABLA = { BASE: "personal de base", OPER: "operativo y Estatuto A", PK: "grupo P/K", JG: "grupo J-G" };
const num = (v) => Number(v) || 0;

export default function Pliegos({ gastos, precarga, comisionados, reembolsos = [], recargar, armarCon }) {
  const [vista, setVista] = useState("porLlegar");
  const [p, setP] = useState(VACIO);
  const [enEdicion, setEnEdicion] = useState(null);
  const [item, setItem] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busca, setBusca] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [verDetalle, setVerDetalle] = useState(null);
  const [sel, setSel] = useState({});        // selección en la bandeja para armar reembolso
  const [filtroPago, setFiltroPago] = useState("todos"); // todos | pagado | pendiente
  const [reciboDe, setReciboDe] = useState(null); // pliego cuyo recibo se está viendo
  const archivo = useRef(null);
  // Devolución del pliego (oficio JF a Servicios Generales)
  const [devolviendo, setDevolviendo] = useState(null); // pliego al que se le captura la devolución
  const [devInc, setDevInc] = useState("");   // incidencias (una por renglón)
  const [devPlaza, setDevPlaza] = useState(PLAZA_DEFAULT);
  const [oficioDev, setOficioDev] = useState(null); // pliego cuyo oficio de devolución se está viendo/imprimiendo
  const [jefeSG, setJefeSG] = useState(null); // jefe de Servicios Generales (destinatario fijo)
  useEffect(() => {
    supabase.from("jefes_servicio").select("nombre, cargo, jefatura").ilike("jefatura", "%general%").eq("activo", true).limit(1)
      .then(({ data }) => { if (data?.length) setJefeSG(data[0]); });
  }, []);
  const pliegos = useMemo(() => gastos.filter((g) => g.tipo === "PLIEGO" && !g.anulado), [gastos]);
  const capturados = useMemo(() => pliegos.filter((g) => g.id !== enEdicion).map(pliegoParaFiltro), [pliegos, enEdicion]);
  const persona = comisionados.find((c) => c.matricula === p.matricula);
  const destino = DESTINOS.find((x) => x.nombre === p.destino);
  const r = useMemo(() => revisarPliego(p, persona, destino, capturados, hoyLocal()), [p, persona, destino, capturados]);
  // El importe a pagar se autollena con la cuota calculada; si el usuario lo cambia a mano, se respeta.
  const importeAuto = useRef("");
  useEffect(() => {
    if (r.cuota == null) return;
    const s = String(r.cuota);
    setP((x) => {
      if (x.importe === "" || x.importe === importeAuto.current) { importeAuto.current = s; return x.importe === s ? x : { ...x, importe: s }; }
      return x;
    });
  }, [r.cuota]);
  const bloqueos = r.avisos.filter((a) => a.nivel === "bloquea"), avisos = r.avisos.filter((a) => a.nivel === "avisa");
  const contraRelacion = useMemo(() => compararConPrecarga(item && { ...item, importe: item.importe == null ? null : Number(item.importe), casetas: Number(item.casetas) }, p), [item, p]);
  const porLlegar = precarga.filter((x) => !x.gasto_id);
  const pon = (c) => (e) => { setMsg(null); setP((x) => ({ ...x, [c]: e.target.value })); };
  // Horas: teclea solo números y el ":" se pone solo. Los 2 últimos dígitos son los minutos
  // (1355 -> 13:55, 700 -> 7:00), así funciona igual con horas de 1 o 2 dígitos.
  const ponHora = (c) => (e) => {
    const d = e.target.value.replace(/\D/g, "").slice(0, 4);
    const v = d.length <= 2 ? d : `${d.slice(0, d.length - 2)}:${d.slice(-2)}`;
    setMsg(null); setP((x) => ({ ...x, [c]: v }));
  };
  // El pliego físico manda: esto solo sugiere tipo de contratación, grupo y calidad al elegir a la persona.
  const sugerir = (matricula) => { const c = comisionados.find((x) => x.matricula === matricula); return c ? { tc: c.tc || "02", gj: c.gj || "", calidad: esTransportes(c.categoria) ? "CHOFER" : "ACOMPANANTE" } : {}; };
  const llego = (it) => {
    setMsg(null); setItem(it); setEnEdicion(null); setVista("captura"); importeAuto.current = "";
    setP({ ...VACIO, ...sugerir(it.matricula), matricula: it.matricula || "", folio: it.folio, fecha: it.fecha || "", destino: it.destino || "", unidad: it.unidad || "", importe: it.importe == null ? "" : String(it.importe), casetas: Number(it.casetas) ? String(it.casetas) : "", recibido: hoyLocal() });
  };
  const nueva = () => { setMsg(null); setItem(null); setEnEdicion(null); setP({ ...VACIO, recibido: hoyLocal() }); setVista("captura"); importeAuto.current = ""; };
  const editar = (g) => {
    setMsg(null); setItem(null); setEnEdicion(g.id); setVista("captura"); importeAuto.current = "";
    setP({ ...VACIO, folio: g.folio, fecha: g.fecha || "", matricula: g.matricula || "", tc: g.tc || sugerir(g.matricula).tc || "", gj: g.gj || "", calidad: g.calidad || sugerir(g.matricula).calidad || "", folioChofer: g.folio_chofer || "", destino: g.destino || "", unidad: g.unidad || "", salida: g.salida || "", llegada: g.llegada || "", salidaDestino: g.salida_destino || "", regreso: g.regreso || "", importe: String(g.importe ?? ""), casetas: Number(g.casetas) ? String(g.casetas) : "", boletos: Number(g.boletos) ? String(g.boletos) : "", anticipo: Number(g.anticipo) ? String(g.anticipo) : "", motivo: g.motivo || "", infarto: g.infarto || "NO", paciente: g.paciente || "", tp01: g.tp01 || "", recibido: g.recibido || "", pago: g.fecha_pago || "" });
  };
  const guardar = async () => {
    setOcupado(true); setMsg(null);
    const anio = Number(p.fecha.slice(0, 4));
    const fila = {
      clave: claveGasto("PLIEGO", p.folio, anio), tipo: "PLIEGO", folio: p.folio.trim().toUpperCase().split("/")[0], anio, fecha: p.fecha, mes_gasto: mesDeFecha(p.fecha),
      importe: num(p.importe), casetas: num(p.casetas), boletos: num(p.boletos), anticipo: num(p.anticipo), total: r.total, cuenta: TIPOS_GASTO.PLIEGO.cuenta, cc: TIPOS_GASTO.PLIEGO.cc,
      matricula: p.matricula, persona: persona.nombre, turno: r.turno, tc: p.tc, gj: p.gj || null, calidad: p.calidad || null, folio_chofer: p.folioChofer || null, destino: p.destino, unidad: p.unidad || null,
      salida: p.salida, llegada: p.llegada, salida_destino: p.salidaDestino, regreso: p.regreso, cuota: r.cuota, motivo: p.motivo || null, infarto: p.infarto, paciente: p.paciente || null, tp01: p.tp01 || null,
      recibido: p.recibido || null, fecha_pago: p.pago || null, avisos: r.avisos.length || contraRelacion.length ? [...r.avisos.map((a) => a.t), ...contraRelacion] : null, actualizado_at: new Date().toISOString(),
    };
    const { data, error } = enEdicion ? await supabase.from("ff_gastos").update(fila).eq("id", enEdicion).select("id").single() : await supabase.from("ff_gastos").insert(fila).select("id").single();
    if (error) { setOcupado(false); setMsg({ error: true, t: /ux_ff_gasto_clave|duplicate/i.test(error.message) ? `El folio ${p.folio} ya está capturado.` : error.message }); return; }
    if (item) {
      const { error: e2 } = await supabase.from("ff_precarga").update({ gasto_id: data.id, llego_at: new Date().toISOString() }).eq("clave", item.clave);
      if (e2) { setOcupado(false); setMsg({ error: true, t: `Se guardó el pliego, pero no se marcó su llegada: ${e2.message}` }); return; }
    }
    await recargar();
    setOcupado(false); setMsg({ t: `Folio ${fila.folio} guardado.` }); setP({ ...VACIO, recibido: hoyLocal() }); setEnEdicion(null); importeAuto.current = "";
    if (item) { setItem(null); setVista("porLlegar"); }
  };
  const anular = async (g) => {
    if (!window.confirm(`¿Anular el pliego ${g.folio}? Deja de contar en reembolsos y resumen.`)) return;
    const { error } = await supabase.from("ff_gastos").update({ anulado: true, clave: `${g.clave}|ANULADO|${g.id.slice(0, 4)}`, actualizado_at: new Date().toISOString() }).eq("id", g.id);
    setMsg(error ? { error: true, t: error.message } : { t: `Folio ${g.folio} anulado.` });
    if (!error) await recargar();
  };
  // Pago: guardar/quitar la fecha de pago. Con fecha = Pagado; sin fecha = Pendiente de pago.
  const marcarPago = async (g, fecha) => {
    setMsg(null);
    const { error } = await supabase.from("ff_gastos").update({ fecha_pago: fecha || null, actualizado_at: new Date().toISOString() }).eq("id", g.id);
    if (error) { setMsg({ error: true, t: error.message }); return; }
    await recargar();
  };
  // ---- Devolución del pliego a Servicios Generales (oficio JF) ----
  const abrirDevolver = (g) => { setMsg(null); setDevInc(""); setDevPlaza(PLAZA_DEFAULT); setDevolviendo(g); };
  const guardarDevolucion = async () => {
    if (!devInc.trim()) { setMsg({ error: true, t: "Captura al menos una incidencia." }); return; }
    const g = devolviendo;
    setOcupado(true); setMsg(null);
    // Folio AUTOMÁTICO del minutario (010102/610200/JF####/año) — ya no se teclea.
    const jefe = jefeSG ? `${jefeSG.cargo ? jefeSG.cargo + " " : ""}${jefeSG.nombre}` : "Jefatura de Servicios Generales";
    const { data: fol, error: eFol } = await supabase.rpc("fn_minutario_tomar", {
      p_oficina: "Departamento de Finanzas", p_destinatario: jefe, p_area: jefeSG?.jefatura || "Servicios Generales",
      p_asunto: `Devolución del pliego de comisión ${g.folio}/${g.anio}${g.persona ? ` (${g.persona})` : ""}`,
      p_origen: "devolucion_pliego", p_referencia: `${g.folio}/${g.anio}`, p_elaboro: null,
    });
    if (eFol) { setOcupado(false); setMsg({ error: true, t: /fn_minutario_tomar|function|does not exist/i.test(eFol.message) ? "Falta el minutario: corre las migraciones 113 y 114." : eFol.message }); return; }
    const folio = (Array.isArray(fol) ? fol[0] : fol)?.folio || null;
    const patch = { devuelto: true, devolucion_folio: folio, devolucion_fecha: hoyLocal(), devolucion_incidencias: devInc.trim(), devolucion_plaza: devPlaza.trim() || null, actualizado_at: new Date().toISOString() };
    const { error } = await supabase.from("ff_gastos").update(patch).eq("id", g.id);
    setOcupado(false);
    if (error) { setMsg({ error: true, t: /devuelto|devolucion_/i.test(error.message) ? "Falta preparar la base: corre la migración 112." : error.message }); return; }
    setDevolviendo(null);
    await recargar();
    setOficioDev({ ...g, ...patch });
    setMsg({ t: `Pliego ${g.folio} devuelto a Servicios Generales. Folio de oficio: ${folio || "—"}.` });
  };
  const reingresar = async (g) => {
    if (!window.confirm(`¿Reingresar el pliego ${g.folio}? Vuelve a la Bandeja de pago (se conserva el registro de su devolución).`)) return;
    setMsg(null);
    const { error } = await supabase.from("ff_gastos").update({ devuelto: false, actualizado_at: new Date().toISOString() }).eq("id", g.id);
    setMsg(error ? { error: true, t: error.message } : { t: `Pliego ${g.folio} reingresado a la Bandeja de pago.` });
    if (!error) await recargar();
  };
  // Mandar los seleccionados a "Armar reembolso" ya marcados.
  const irAReembolso = () => {
    const ids = Object.keys(sel).filter((id) => sel[id]);
    if (!ids.length) return;
    setSel({});
    if (armarCon) armarCon(ids);
  };
  const subir = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setOcupado(true); setMsg(null);
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { cellDates: false });
      let control = [], informe = [];
      wb.SheetNames.forEach((n) => { const g = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "" }); control = control.concat(leerControl(g) || []); informe = informe.concat(leerInforme(g) || []); });
      if (!control.length && !informe.length) throw new Error("El archivo no parece Control ni Informe de pliegos.");
      const ya = new Set(pliegos.map((x) => `${folioNorm(x.folio)}|${x.anio}`));
      const nuevos = deducirImportes(unirPrecarga(control, informe).filter((x) => x.clave), pliegos);
      const filas = nuevos.filter((x) => !ya.has(`${x.clave}|${x.anio}`) && !precarga.some((c) => c.clave === `${x.clave}|${x.anio}` && c.gasto_id)).map((x) => ({
        clave: `${x.clave}|${x.anio}`, folio: x.folio, anio: x.anio, fecha: x.fecha || null, matricula: x.matricula || null, nombre: x.nombre || null, turno_sg: x.turnoSG || null, lugar: x.lugar || null, destino: x.destino || null,
        importe: x.importe, casetas: x.casetas || 0, unidad: x.unidad || null, estatus_sg: x.estatusSG || null, obs_sg: x.obsSG || null, fuentes: x.fuentes.join(" + "), total_persona: x.totalPersona ?? null, folios_persona: x.foliosPersona ?? null, deducido: x.deducido || null, archivo: f.name, actualizado_at: new Date().toISOString(),
      }));
      if (filas.length) { const { error } = await supabase.from("ff_precarga").upsert(filas, { onConflict: "clave" }); if (error) throw error; }
      await recargar();
      setMsg({ t: `${f.name}: ${filas.length} folio(s) en la lista; ${nuevos.length - filas.length} ya estaban capturados.` });
    } catch (err) { setMsg({ error: true, t: err.message }); }
    setOcupado(false);
  };
  const enBandeja = useMemo(() => pliegos.filter((g) => !g.devuelto), [pliegos]);
  const devueltos = useMemo(() => pliegos.filter((g) => g.devuelto), [pliegos]);
  const nPagados = useMemo(() => enBandeja.filter((g) => g.fecha_pago).length, [enBandeja]);
  const nPendientes = enBandeja.length - nPagados;
  const lista = useMemo(() => {
    const k = busca.trim().toUpperCase();
    let arr = enBandeja;
    if (filtroPago === "pagado") arr = arr.filter((g) => g.fecha_pago);
    else if (filtroPago === "pendiente") arr = arr.filter((g) => !g.fecha_pago);
    if (k) arr = arr.filter((g) => `${g.folio} ${g.persona} ${g.matricula} ${g.destino}`.toUpperCase().includes(k));
    return arr.slice(0, 60);
  }, [enBandeja, busca, filtroPago]);
  const selCount = Object.values(sel).filter(Boolean).length;
  // Suma en vivo del total de los pliegos seleccionados (en toda la bandeja, no solo lo visible).
  const selTotal = useMemo(() => enBandeja.reduce((s, g) => (sel[g.id] ? s + num(g.total) : s), 0), [enBandeja, sel]);
  const ok = !r.avisos.length && !contraRelacion.length;
  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <button style={pestana(vista === "porLlegar")} onClick={() => { setMsg(null); setVista("porLlegar"); }}>Por capturar ({porLlegar.length})</button>
        <button style={pestana(vista === "captura" && !item && !enEdicion)} onClick={nueva}>+ Nueva captura</button>
        <button style={pestana(vista === "lista")} onClick={() => { setMsg(null); setVista("lista"); }}>Bandeja de pago ({enBandeja.length})</button>
        {devueltos.length > 0 && <button style={pestana(vista === "devueltos")} onClick={() => { setMsg(null); setVista("devueltos"); }}>↩ Devueltos ({devueltos.length})</button>}
        <button className="boton secundario" style={{ marginLeft: "auto" }} disabled={ocupado} onClick={() => archivo.current?.click()}>Subir relación de Servicios Generales</button>
        <input ref={archivo} type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={subir} />
      </div>
      <Mensaje msg={msg} />
      {vista === "porLlegar" && (
        <div style={{ ...tarjeta, overflowX: "auto" }}>
          <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 8 }}>Pliegos de la relación de Servicios Generales que <strong>aún no se capturan</strong> en el fondo. La columna "Estatus en Serv. Grales." es el estatus que ellos le tienen; cuando el pliego llegue, dale <strong>Capturar</strong>.</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["Folio", "Comisionado", "Fecha", "Destino", "Importe", "Casetas", "Viene de", "Estatus en Serv. Grales.", ""].map((t) => <th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>
              {porLlegar.map((it) => (
                <tr key={it.clave}>
                  <td style={{ ...td, fontWeight: 600 }}>{it.folio}</td><td style={td}>{it.nombre}</td>
                  <td style={td}>{it.fecha ? fCorta(it.fecha) : <span style={{ color: "var(--rojo)" }}>falta</span>}</td>
                  <td style={td}>{it.destino || it.lugar || <span style={{ color: "var(--rojo)" }}>falta</span>}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{it.importe == null ? <span style={{ color: "var(--rojo)" }}>falta</span> : money(it.importe)}{it.deducido && <div style={{ fontSize: 11, color: "var(--texto-suave)" }} title={it.deducido}>deducido</div>}</td>
                  <td style={td}>{Number(it.casetas) ? money(it.casetas) : "—"}</td><td style={td}>{it.fuentes}</td><td style={td}>{it.estatus_sg || "—"}</td>
                  <td style={td}><button className="boton" style={chico} onClick={() => llego(it)}>Capturar</button></td>
                </tr>
              ))}
              {!porLlegar.length && <tr><td colSpan={9} style={td}>No hay folios por capturar. Sube el Control o el Informe de Servicios Generales.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {vista === "lista" && (
        <div style={{ ...tarjeta, overflowX: "auto" }}>
          <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 8 }}>Pliegos capturados. Cuando le pagues al operador, dale <strong>Marcar pagado</strong> y podrás <strong>descargar su recibo</strong>. Palomea los que quieras y arma su reembolso.</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <input style={{ ...inp, maxWidth: 260 }} placeholder="Buscar folio, persona o destino" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <div style={{ display: "inline-flex", border: "1px solid var(--borde)", borderRadius: 8, overflow: "hidden" }}>
              {[["todos", "Todos", pliegos.length], ["pendiente", "Pendientes", nPendientes], ["pagado", "Pagados", nPagados]].map(([k, t, n], i) => (
                <button key={k} onClick={() => setFiltroPago(k)} style={{ padding: "6px 11px", fontSize: 13, cursor: "pointer", border: "none", borderLeft: i ? "1px solid var(--borde)" : "none", background: filtroPago === k ? "var(--verde)" : "var(--blanco)", color: filtroPago === k ? "#fff" : "var(--texto)", fontWeight: filtroPago === k ? 700 : 400 }}>{t} ({n})</button>
              ))}
            </div>
            <button className="boton secundario" style={{ padding: "6px 10px", fontSize: 13 }} onClick={() => setSel((s) => ({ ...s, ...Object.fromEntries(lista.filter((g) => !g.reembolso_id).map((g) => [g.id, true])) }))}>Palomear todos</button>
            {selCount > 0 && <button className="boton secundario" style={{ padding: "6px 10px", fontSize: 13 }} onClick={() => setSel({})}>Limpiar</button>}
            <button className="boton" style={{ marginLeft: "auto", opacity: selCount ? 1 : 0.5 }} disabled={!selCount} onClick={irAReembolso}>Armar reembolso con estos ({selCount}){selCount ? ` · ${money(selTotal)}` : ""}</button>
          </div>
          <table className="ff-bandeja" style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {["", "Folio", "Viaje", "Comisionado", "Destino"].map((t) => <th key={t} style={th}>{t}</th>)}
                <th style={{ ...th, textAlign: "right" }}>Total</th>
                <th style={th}>Pago</th>
                <th style={{ ...th, textAlign: "center" }}>Reembolso</th>
                <th style={{ ...th, textAlign: "right" }}>Acciones</th>
              </tr>
            </thead>
            <tbody>{lista.map((g) => (
              <tr key={g.id}>
                <td style={tdm}><input type="checkbox" aria-label={`Elegir ${g.folio}`} disabled={!!g.reembolso_id} checked={!!sel[g.id]} onChange={() => { setMsg(null); setSel((s) => ({ ...s, [g.id]: !s[g.id] })); }} /></td>
                <td style={{ ...tdm, fontWeight: 600, whiteSpace: "nowrap" }}><button onClick={() => setVerDetalle(g)} style={{ background: "none", border: "none", padding: 0, color: "var(--verde-oscuro)", fontWeight: 600, cursor: "pointer", textDecoration: "underline", fontSize: 13 }}>{g.folio}</button></td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>{fCorta(g.fecha)}</td>
                <td style={tdm}>{g.persona}</td>
                <td style={tdm}>{g.destino}</td>
                <td style={{ ...tdm, textAlign: "right", whiteSpace: "nowrap", fontWeight: 600 }}>{money(g.total)}</td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>
                  {g.fecha_pago ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                      <span style={pill("#dcfce7", "#15803d")}>Pagado</span>
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input type="date" value={g.fecha_pago} onChange={(e) => marcarPago(g, e.target.value)} style={{ ...inp, padding: "3px 6px", fontSize: 12, width: 118 }} title="Fecha de pago (editable)" />
                        <button className="boton secundario" style={{ ...iconoBtn, color: "var(--rojo)" }} onClick={() => marcarPago(g, null)} title="Quitar pago"><Icon name="equis" size={14} /></button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start" }}>
                      <span style={pill("#fef3c7", "#92400e")}>Pendiente</span>
                      <button className="boton secundario" style={miniBtn} onClick={() => marcarPago(g, hoyLocal())}>Marcar pagado</button>
                    </div>
                  )}
                </td>
                <td style={{ ...tdm, textAlign: "center" }}>
                  {g.reembolso_id ? <span style={pill("color-mix(in srgb, var(--verde) 16%, transparent)", "var(--verde-oscuro)")}>Sí</span> : <span style={{ color: "var(--texto-suave)" }}>—</span>}
                </td>
                <td style={{ ...tdm, whiteSpace: "nowrap" }}>
                  <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                    {g.fecha_pago && <button className="boton secundario" style={miniBtn} onClick={() => setReciboDe(g)}><Icon name="recibo" size={14} /> Recibo</button>}
                    <button className="boton secundario" style={miniBtn} onClick={() => setVerDetalle(g)}>Ver</button>
                    {!g.reembolso_id && <button className="boton secundario" style={{ ...miniBtn, borderColor: "var(--ambar)", color: "#92400e" }} onClick={() => abrirDevolver(g)} title="Devolver el pliego a Servicios Generales (genera oficio)">↩ Devolver</button>}
                    {!g.reembolso_id && <><button className="boton secundario" style={iconoBtn} onClick={() => editar(g)} title="Editar"><Icon name="editar" size={14} /></button><button className="boton secundario" style={{ ...iconoBtn, color: "var(--rojo)" }} onClick={() => anular(g)} title="Anular"><Icon name="basura" size={14} /></button></>}
                  </div>
                </td>
              </tr>
            ))}</tbody>
          </table>
          <style>{`.ff-bandeja tbody tr:nth-child(even){background:color-mix(in srgb, var(--verde) 3%, transparent);} .ff-bandeja tbody tr:hover{background:color-mix(in srgb, var(--verde) 8%, transparent);}`}</style>
          {enBandeja.length > lista.length && <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 6 }}>Se muestran {lista.length}; usa la búsqueda para ver los demás.</div>}
        </div>
      )}
      {vista === "devueltos" && (
        <div style={{ ...tarjeta, overflowX: "auto" }}>
          <div style={{ fontSize: 12.5, color: "var(--texto-suave)", marginBottom: 8 }}>Pliegos devueltos a Servicios Generales por incidencias. Reimprime su oficio o <strong>reingrésalo</strong> cuando regrese corregido (vuelve a la Bandeja de pago).</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["Folio", "Fecha dev.", "Comisionado", "Oficio JF", "Incidencias", "Acciones"].map((t) => <th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>
              {devueltos.map((g) => (
                <tr key={g.id}>
                  <td style={{ ...tdm, fontWeight: 600, whiteSpace: "nowrap" }}>{g.folio}</td>
                  <td style={{ ...tdm, whiteSpace: "nowrap" }}>{g.devolucion_fecha ? fCorta(g.devolucion_fecha) : "—"}</td>
                  <td style={tdm}>{g.persona}</td>
                  <td style={{ ...tdm, fontSize: 12 }}>{g.devolucion_folio || <span style={{ color: "var(--texto-suave)" }}>sin folio</span>}</td>
                  <td style={{ ...tdm, fontSize: 12, maxWidth: 320, whiteSpace: "pre-wrap" }}>{g.devolucion_incidencias || "—"}</td>
                  <td style={{ ...tdm, whiteSpace: "nowrap" }}>
                    <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
                      <button className="boton secundario" style={miniBtn} onClick={() => setOficioDev(g)}><Icon name="documento" size={14} /> Oficio</button>
                      <button className="boton secundario" style={{ ...miniBtn, borderColor: "var(--verde)", color: "var(--verde-oscuro)" }} onClick={() => reingresar(g)}>↩ Reingresar</button>
                    </div>
                  </td>
                </tr>
              ))}
              {!devueltos.length && <tr><td colSpan={6} style={td}>No hay pliegos devueltos.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {vista === "captura" && item && <div style={{ background: "var(--verde-claro)", color: "var(--verde-oscuro)", borderRadius: 8, padding: "8px 12px", fontSize: 13, marginBottom: 12 }}><strong>{item.folio} precargado</strong> desde {item.fuentes}. Verifica contra el pliego físico y captura las horas. {item.deducido && <em>Importe deducido: {item.deducido}.</em>}</div>}
      {vista === "captura" && (
        <div style={dos}>
          <div style={{ ...tarjeta, display: "grid", gap: 12 }}>
            <div style={rejilla(130)}>
              <label><span style={et}>Folio</span><input style={inp} value={p.folio} onChange={pon("folio")} placeholder="FP-0000" /></label>
              <label><span style={et}>Fecha del viaje</span><input type="date" style={inp} value={p.fecha} onChange={pon("fecha")} /></label>
              <label><span style={et}>Unidad</span><input style={inp} value={p.unidad} onChange={pon("unidad")} placeholder="A-000" /></label>
            </div>
            <label><span style={et}>Comisionado (matrícula)</span>
              <select style={inp} value={p.matricula} onChange={(e) => { setMsg(null); const matricula = e.target.value; setP((x) => ({ ...x, ...sugerir(matricula), matricula })); }}><option value="">Elige…</option>{comisionados.filter((c) => c.activo || c.matricula === p.matricula).map((c) => <option key={c.matricula} value={c.matricula}>{c.matricula} · {c.nombre}</option>)}</select>
              {persona && <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>{persona.categoria} · {persona.jornada} · {persona.horario}</span>}
            </label>
            <div style={rejilla(150)}>
              <label><span style={et}>Tipo de contratación (TC del pliego)</span><select style={inp} value={p.tc} onChange={pon("tc")}><option value="">Elige…</option>{TIPOS_CONTRATACION.map((t) => <option key={t.clave} value={t.clave}>{t.nombre}</option>)}</select></label>
              {p.tc && !["02", "03", "08"].includes(p.tc) && <label><span style={et}>Grupo jerárquico</span><select style={inp} value={p.gj} onChange={pon("gj")}><option value="">Elige…</option>{GRUPOS.map((g) => <option key={g.clave} value={g.clave}>{g.nombre}</option>)}</select></label>}
              <label><span style={et}>Va como</span><select style={inp} value={p.calidad} onChange={pon("calidad")}><option value="">Elige…</option><option value="CHOFER">Chofer</option><option value="ACOMPANANTE">Acompañante</option></select></label>
              {p.calidad === "ACOMPANANTE" && <label><span style={et}>Folio del pliego del chofer</span><input style={inp} value={p.folioChofer} onChange={pon("folioChofer")} placeholder="FP-0000" /></label>}
            </div>
            {p.tc && <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: -6 }}>Tabla que se usará: {NOMBRE_TABLA[tablaDe(p.tc, p.gj)] || "falta el grupo jerárquico"}</div>}
            <label><span style={et}>Destino</span><select style={inp} value={p.destino} onChange={pon("destino")}><option value="">Elige…</option>{DESTINOS.map((x) => <option key={x.nombre} value={x.nombre}>{x.nombre}</option>)}</select></label>
            <div style={rejilla(105)}>{[["salida", "Salida"], ["llegada", "Llegada destino"], ["salidaDestino", "Salida destino"], ["regreso", "Regreso"]].map(([c, t]) => <label key={c}><span style={et}>{t}</span><input style={inp} value={p[c]} onChange={ponHora(c)} inputMode="numeric" placeholder="hh:mm" /></label>)}</div>
            <div style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: -6 }}>Teclea solo números: <strong>1355</strong> se vuelve <strong>13:55</strong> (los 2 últimos son minutos).</div>
            <div style={rejilla(120)}>
              <label><span style={et}>Importe a pagar</span><input style={inp} inputMode="decimal" value={p.importe} onChange={pon("importe")} /></label>
              <label><span style={et}>Casetas</span><input style={inp} inputMode="decimal" value={p.casetas} onChange={pon("casetas")} /></label>
              <label><span style={et}>Boletos de autobús</span><input style={inp} inputMode="decimal" value={p.boletos} onChange={pon("boletos")} /></label>
              <label><span style={et}>Anticipo (ya entregado)</span><input style={inp} inputMode="decimal" value={p.anticipo} onChange={pon("anticipo")} placeholder="0.00" /></label>
            </div>
            <label><span style={et}>Motivo, si el importe difiere de la cuota</span><input style={inp} value={p.motivo} onChange={pon("motivo")} /></label>
            <div style={rejilla(130)}>
              <label><span style={et}>Código infarto</span><select style={inp} value={p.infarto} onChange={pon("infarto")}><option>NO</option><option>SI</option></select></label>
              <label><span style={et}>Paciente</span><input style={inp} value={p.paciente} onChange={pon("paciente")} /></label>
              <label><span style={et}>Folio TP01</span><input style={inp} value={p.tp01} onChange={pon("tp01")} /></label>
            </div>
            <div style={rejilla(130)}>
              <label><span style={et}>Recibido en Finanzas</span><input type="date" style={inp} value={p.recibido} onChange={pon("recibido")} /></label>
              <label><span style={et}>Fecha de pago</span><input type="date" style={inp} value={p.pago} onChange={pon("pago")} /></label>
            </div>
          </div>
          <div style={{ display: "grid", gap: 14 }}>
            <div style={tarjeta}>
              <div style={titulo}>CUOTA CALCULADA</div>
              <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2 }}>{r.cuota != null ? money(r.cuota) : "—"}</div>
              <div style={{ fontSize: 13, color: "var(--texto-suave)", minHeight: 18 }}>{r.detalle || "Se calcula al elegir comisionado y destino, y capturar el regreso."}</div>
              {r.cuota != null && Number(p.importe) !== r.cuota && <button className="boton secundario" style={{ marginTop: 8, fontSize: 13 }} onClick={() => setP((x) => ({ ...x, importe: String(r.cuota), motivo: "" }))}>Usar esta cuota</button>}
              <div style={{ marginTop: 12, borderTop: "1px solid var(--borde)", paddingTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "3px 0" }}><span style={{ color: "var(--texto-suave)" }}>Importe a pagar</span><strong>{money(Number(p.importe) || 0)}</strong></div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "3px 0" }}><span style={{ color: "var(--texto-suave)" }}>+ Casetas (peaje)</span><strong>{money(Number(p.casetas) || 0)}</strong></div>
                {Number(p.boletos) > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "3px 0" }}><span style={{ color: "var(--texto-suave)" }}>+ Boletos de autobús</span><strong>{money(Number(p.boletos) || 0)}</strong></div>}
                {Number(p.anticipo) > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "3px 0" }}><span style={{ color: "var(--texto-suave)" }}>− Anticipo (ya entregado)</span><strong style={{ color: "#b45309" }}>−{money(Number(p.anticipo) || 0)}</strong></div>}
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 15, padding: "6px 0 0", marginTop: 4, borderTop: "1px solid var(--borde)" }}><span style={{ fontWeight: 700 }}>Total del pliego{Number(p.anticipo) > 0 ? " (neto)" : ""}</span><strong style={{ fontSize: 17 }}>{money(r.total)}</strong></div>
              </div>
            </div>
            <div style={tarjeta}>
              <div style={titulo}>FILTROS</div>
              {bloqueos.map((a) => <div key={a.t} style={{ background: "var(--rojo-claro)", color: "var(--rojo)", borderRadius: 8, padding: "7px 10px", fontSize: 13, marginBottom: 6 }}><strong>No deja guardar:</strong> {a.t}</div>)}
              {avisos.map((a) => <div key={a.t} style={{ background: "#fef3c7", color: "#92400e", borderRadius: 8, padding: "7px 10px", fontSize: 13, marginBottom: 6 }}><strong>Aviso:</strong> {a.t}</div>)}
              {contraRelacion.map((t) => <div key={t} style={{ background: "#fef3c7", color: "#92400e", borderRadius: 8, padding: "7px 10px", fontSize: 13, marginBottom: 6 }}><strong>Contra la relación:</strong> {t}</div>)}
              {ok && <div style={{ background: "var(--verde-claro)", color: "var(--verde-oscuro)", borderRadius: 8, padding: "7px 10px", fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Todo cuadra.</div>}
              <button className="boton" style={{ width: "100%", marginTop: 4, opacity: r.puedeGuardar && !ocupado ? 1 : 0.5 }} disabled={!r.puedeGuardar || ocupado} onClick={guardar}>{enEdicion ? "Guardar cambios" : item ? "Confirmar llegada y guardar" : "Guardar pliego"}</button>
            </div>
          </div>
        </div>
      )}
      {verDetalle && <DetalleGasto gasto={verDetalle} reembolso={reembolsos.find((r) => r.id === verDetalle.reembolso_id)} onClose={() => setVerDetalle(null)} onEditar={() => { const g = verDetalle; setVerDetalle(null); setVista("lista"); editar(g); }} />}
      {reciboDe && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.35)", zIndex: 1000, overflow: "auto", padding: "16px 0" }} onClick={(e) => { if (e.target === e.currentTarget) setReciboDe(null); }}>
          <div className="recibo-modal" style={{ maxWidth: "23cm", margin: "0 auto" }}>
            <div
              className="no-print"
              style={{
                position: "sticky",
                top: 0,
                zIndex: 2,
                display: "flex",
                alignItems: "center",
                gap: 12,
                margin: "0 auto 14px",
                maxWidth: "21.6cm",
                padding: "10px 14px",
                background: "var(--blanco)",
                border: "1px solid var(--borde)",
                borderRadius: 12,
                boxShadow: "0 6px 20px rgba(0,0,0,.18)",
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: 11, color: "var(--texto-suave)", textTransform: "uppercase", letterSpacing: ".04em" }}>Recibo de pago</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "var(--texto)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {reciboDe.folio} · {reciboDe.persona}
                </span>
              </div>
              <button className="boton secundario" onClick={() => setReciboDe(null)}>← Cerrar</button>
              <button className="boton" onClick={() => window.print()}><Icon name="imprimir" size={14} /> Imprimir / Guardar PDF</button>
            </div>
            <ReciboPliego pliego={reciboDe} />
          </div>
          <style>{`@media print { body * { visibility: hidden !important; } .recibo-hoja, .recibo-hoja * { visibility: visible !important; } .recibo-hoja { position: absolute; left: 0; top: 0; width: 100%; } .no-print { display: none !important; } }`}</style>
        </div>
      )}
      {devolviendo && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 1100, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "24px 12px", overflow: "auto" }} onClick={(e) => { if (e.target === e.currentTarget) setDevolviendo(null); }}>
          <div style={{ ...tarjeta, maxWidth: 560, width: "100%", display: "grid", gap: 12 }}>
            <div style={{ fontSize: 16, fontWeight: 700 }}>↩ Devolver pliego {devolviendo.folio}</div>
            <div style={{ fontSize: 12.5, color: "var(--texto-suave)" }}>Se genera el oficio de devolución a <strong>Servicios Generales</strong>{jefeSG ? ` (${jefeSG.cargo ? jefeSG.cargo + " " : ""}${jefeSG.nombre})` : ""}. Comisionado: <strong>{devolviendo.persona}</strong>.</div>
            <label><span style={et}>Incidencias (una por renglón)</span>
              <textarea style={{ ...inp, minHeight: 110, fontFamily: "inherit", resize: "vertical" }} value={devInc} onChange={(e) => setDevInc(e.target.value)} placeholder={"En pliego falta fecha en certificaciones del origen de salida de la comisión.\nFalta firma del comisionado."} />
            </label>
            <label><span style={et}>Plaza del comisionado</span><input style={inp} value={devPlaza} onChange={(e) => setDevPlaza(e.target.value)} /></label>
            <div style={{ fontSize: 11.5, color: "var(--texto-suave)" }}>El folio del oficio (JF) se asigna <strong>automáticamente</strong> desde el minutario al generarlo.</div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button className="boton secundario" onClick={() => setDevolviendo(null)} disabled={ocupado}>Cancelar</button>
              <button className="boton" onClick={guardarDevolucion} disabled={ocupado || !devInc.trim()}>{ocupado ? "Guardando…" : "Devolver y generar oficio"}</button>
            </div>
          </div>
        </div>
      )}
      {oficioDev && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.35)", zIndex: 1000, overflow: "auto", padding: "16px 0" }} onClick={(e) => { if (e.target === e.currentTarget) setOficioDev(null); }}>
          <div className="recibo-modal" style={{ maxWidth: "23cm", margin: "0 auto" }}>
            <div className="no-print" style={{ position: "sticky", top: 0, zIndex: 2, display: "flex", alignItems: "center", gap: 12, margin: "0 auto 14px", maxWidth: "21.6cm", padding: "10px 14px", background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 12, boxShadow: "0 6px 20px rgba(0,0,0,.18)" }}>
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: 11, color: "var(--texto-suave)", textTransform: "uppercase", letterSpacing: ".04em" }}>Oficio de devolución</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: "var(--texto)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{oficioDev.folio} · {oficioDev.persona}</span>
              </div>
              <button className="boton secundario" onClick={() => setOficioDev(null)}>← Cerrar</button>
              <button className="boton" onClick={() => window.print()}><Icon name="imprimir" size={14} /> Imprimir / Guardar PDF</button>
            </div>
            <div className="oficio-hoja"><OficioDevolucionPliego pliego={oficioDev} jefe={jefeSG} /></div>
          </div>
          <style>{`@media print { body * { visibility: hidden !important; } .oficio-hoja, .oficio-hoja * { visibility: visible !important; } .oficio-hoja { position: absolute; left: 0; top: 0; width: 100%; } .no-print { display: none !important; } }`}</style>
        </div>
      )}
    </div>
  );
}
