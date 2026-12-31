"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "../../../../../lib/supabaseClient";
import Icon from "../../../../components/Icon";

const TOLERANCIA = 1.0; // $1.00 MXN
// Traslado de pacientes por contrato (autobuses): se capturan pacientes/acompañantes por renglón.
const CUENTA_TRASLADOS = "52411011";
const enteroONulo = (v) => { const n = parseInt(v, 10); return Number.isNaN(n) ? null : n; };

const money = (n) =>
  (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });

export default function DetalleFacturaPage() {
  const params = useParams();
  const facturaId = params.id;
  const router = useRouter();

  const [factura, setFactura] = useState(null);
  const [servicios, setServicios] = useState([]);
  const [cantidades, setCantidades] = useState({});
  const [pacientes, setPacientes] = useState({});       // traslados: # de pacientes por renglón
  const [acompanantes, setAcompanantes] = useState({}); // traslados: # de acompañantes por renglón
  const [subtotal, setSubtotal] = useState("");   // SUBTOTAL capturado (antes de IVA)
  const [iva, setIva] = useState("");              // MONTO de IVA tal como viene en la factura (editable)
  const [filtro, setFiltro] = useState("");

  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const [resultado, setResultado] = useState(null);

  useEffect(() => {
    let activo = true;
    async function cargar() {
      const { data: fac, error: errFac } = await supabase
        .from("facturas")
        .select(
          "id, folio_ingreso, folio_proveedor, contrato_id, importe_factura, tasa_iva, subtotal_calculado, iva_calculado, vigencia_alerta, contratos ( numero_interno, adquisicion_servicio, partidas ( cuenta_finat ) )"
        )
        .eq("id", facturaId)
        .single();
      if (!activo) return;
      if (errFac || !fac) {
        setMensaje("No se pudo cargar la factura: " + (errFac?.message || "no existe"));
        setCargando(false);
        return;
      }
      setFactura(fac);
      if (fac.subtotal_calculado != null && Number(fac.subtotal_calculado) > 0) {
        setSubtotal(String(fac.subtotal_calculado));
        // IVA guardado, o el que se deriva del total menos el subtotal
        const ivaGuardado = fac.iva_calculado != null ? Number(fac.iva_calculado)
          : (Number(fac.importe_factura) || 0) - Number(fac.subtotal_calculado);
        if (ivaGuardado >= 0) setIva(String(Math.round(ivaGuardado * 100) / 100));
      }

      const { data: servs } = await supabase
        .from("contrato_servicios")
        .select("id, nombre_servicio, precio_unitario")
        .eq("contrato_id", fac.contrato_id)
        .order("orden", { ascending: true, nullsFirst: false })
        .order("nombre_servicio", { ascending: true });
      if (!activo) return;
      setServicios(servs || []);

      // Precargar el desglose ya guardado (si lo hay) para poder verlo/editarlo.
      const { data: det } = await supabase
        .from("factura_detalle")
        .select("contrato_servicio_id, cantidad, num_pacientes, num_acompanantes")
        .eq("factura_id", facturaId);
      if (!activo) return;
      if (det && det.length > 0) {
        const mapa = {}, mp = {}, ma = {};
        for (const d of det) {
          mapa[d.contrato_servicio_id] = String(d.cantidad);
          if (d.num_pacientes != null) mp[d.contrato_servicio_id] = String(d.num_pacientes);
          if (d.num_acompanantes != null) ma[d.contrato_servicio_id] = String(d.num_acompanantes);
        }
        setCantidades(mapa); setPacientes(mp); setAcompanantes(ma);
      }
      setCargando(false);
    }
    cargar();
    return () => { activo = false; };
  }, [facturaId]);

  // Validación principal: SUBTOTAL + IVA (montos de la factura) debe = TOTAL capturado.
  const calc = useMemo(() => {
    const sub = parseFloat(subtotal) || 0;
    const ivaAmt = parseFloat(iva) || 0;
    const total = sub + ivaAmt;
    const totalFactura = Number(factura?.importe_factura) || 0;
    const diferencia = total - totalFactura;
    const tasaImplicita = sub > 0 ? ivaAmt / sub : 0; // solo informativa (~0.16 o 0)
    return { sub, iva: ivaAmt, total, totalFactura, diferencia, tasaImplicita, ok: sub > 0 && Math.abs(diferencia) <= TOLERANCIA };
  }, [subtotal, iva, factura]);

  // Suma de servicios (opcional): ayuda a llenar el subtotal.
  const sumaServicios = useMemo(() => {
    let s = 0;
    for (const sv of servicios) {
      const c = parseFloat(cantidades[sv.id]);
      if (!Number.isNaN(c) && c > 0) s += c * Number(sv.precio_unitario);
    }
    return s;
  }, [servicios, cantidades]);

  // El desglose puede cuadrar de dos formas según cómo estén cargados los
  // precios del contrato:
  //   • precios CON IVA  → la suma del desglose = TOTAL de la factura
  //   • precios SIN IVA  → la suma del desglose = SUBTOTAL (suma × 1.16 = TOTAL)
  // Aceptamos ambas para no marcar error donde no lo hay.
  const desglose = useMemo(() => {
    const total = Number(factura?.importe_factura) || 0;
    const suma = sumaServicios;
    const conIva = suma > 0 && Math.abs(suma - total) <= TOLERANCIA;         // precios ya con IVA
    const sinIva = suma > 0 && Math.abs(suma * 1.16 - total) <= TOLERANCIA;  // precios sin IVA
    return { total, suma, conIva, sinIva, ok: conIva || sinIva };
  }, [sumaServicios, factura]);

  const serviciosFiltrados = useMemo(() => {
    const f = filtro.trim().toLowerCase();
    if (!f) return servicios;
    return servicios.filter((s) => s.nombre_servicio.toLowerCase().includes(f));
  }, [servicios, filtro]);

  const esTraslados = (factura?.contratos?.partidas?.cuenta_finat || "") === CUENTA_TRASLADOS;

  async function guardar() {
    setMensaje(""); setResultado(null); setGuardando(true);
    try {
      const sub = parseFloat(subtotal);
      if (Number.isNaN(sub) || sub <= 0) { setMensaje("Captura el subtotal de la factura."); setGuardando(false); return; }
      const ivaAmt = Math.round((parseFloat(iva) || 0) * 100) / 100;
      const total = Math.round((sub + ivaAmt) * 100) / 100;
      const tasa = sub > 0 ? Math.round((ivaAmt / sub) * 10000) / 10000 : 0;
      const ok = Math.abs(total - (Number(factura.importe_factura) || 0)) <= TOLERANCIA;

      // Reemplazar el desglose por servicio (para que el jefe pueda verlo).
      const detalleRows = servicios
        .map((s) => ({ sid: s.id, cant: parseFloat(cantidades[s.id]) }))
        .filter((r) => !Number.isNaN(r.cant) && r.cant > 0)
        .map((r) => ({ factura_id: facturaId, contrato_servicio_id: r.sid, cantidad: r.cant, ...(esTraslados ? { num_pacientes: enteroONulo(pacientes[r.sid]), num_acompanantes: enteroONulo(acompanantes[r.sid]) } : {}) }));
      await supabase.from("factura_detalle").delete().eq("factura_id", facturaId);
      if (detalleRows.length > 0) {
        const { error: eDet } = await supabase.from("factura_detalle").insert(detalleRows);
        if (eDet) throw new Error("Al guardar el desglose: " + eDet.message);
      }

      // Un trigger de factura_detalle recalcula subtotal/IVA/total; se hace la
      // actualización DESPUÉS del desglose para que manden los montos capturados.
      const { error } = await supabase
        .from("facturas")
        .update({
          subtotal_calculado: sub,
          iva_calculado: ivaAmt,
          total_calculado: total,
          tasa_iva: tasa,
          validacion_ok: ok,
        })
        .eq("id", facturaId);
      if (error) throw new Error("Al guardar: " + error.message);
      setResultado({ subtotal_calculado: sub, iva_calculado: ivaAmt, total_calculado: total, validacion_ok: ok, diferencia: total - Number(factura.importe_factura) });
    } catch (err) {
      setMensaje(err.message);
    } finally {
      setGuardando(false);
    }
  }

  if (cargando) return <p style={{ padding: 8 }}>Cargando…</p>;
  if (!factura) {
    return (
      <div>
        <p style={{ color: "var(--rojo)" }}>{mensaje || "Factura no encontrada."}</p>
        <button className="boton secundario" onClick={() => router.push("/")}>Volver al panel</button>
      </div>
    );
  }

  const card = { background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, padding: "16px 18px", margin: "12px 0" };
  const th = { textAlign: "left", fontSize: 12, color: "var(--texto-suave)", padding: "8px 10px", borderBottom: "1px solid var(--borde)" };
  const td = { padding: "6px 10px", borderBottom: "1px solid var(--borde)", fontSize: 14 };
  const bigInput = { width: "100%", padding: "12px 14px", borderRadius: 8, border: "1px solid var(--borde)", fontSize: 18, textAlign: "right" };

  return (
    <div style={{ maxWidth: 720, margin: "0 auto" }}>
      <p style={{ fontSize: 12, color: "var(--texto-suave)", margin: 0 }}>Paso 2 de 2</p>
      <h1 style={{ fontSize: 22, margin: "2px 0 4px" }}>Validación de la factura</h1>

      {/* Resumen */}
      <div style={{ ...card, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 14 }}>
        <div><strong>Folio de ingreso:</strong> {factura.folio_ingreso}</div>
        <div><strong>Folio proveedor:</strong> {factura.folio_proveedor}</div>
        <div style={{ gridColumn: "1 / -1" }}><strong>Contrato:</strong> {factura.contratos?.numero_interno} — {factura.contratos?.adquisicion_servicio}</div>
        <div style={{ gridColumn: "1 / -1", marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--borde)" }}>
          <strong>Total de la factura (capturado):</strong>{" "}
          <span style={{ fontSize: 18, fontWeight: 700 }}>{money(factura.importe_factura)}</span>{" "}
          <span style={{ fontSize: 12, color: "var(--texto-suave)" }}>(con IVA)</span>
        </div>
      </div>

      {factura.vigencia_alerta === "sin_vigencia" && (
        <div style={{ background: "var(--rojo-claro)", color: "var(--rojo)", padding: "10px 14px", borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
<Icon name="alerta" size={14} style={{ verticalAlign: "-2px" }} /> El periodo de la factura cae <strong>fuera de la vigencia</strong> del contrato.
        </div>
      )}

      {/* Captura de subtotal + IVA (montos de la factura) + validación */}
      <div style={card}>
        <label style={{ fontSize: 13, fontWeight: 600, display: "block", marginBottom: 6 }}>
          Captura el SUBTOTAL y el IVA tal como vienen en la factura
        </label>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>Subtotal (antes de IVA)</label>
            <input type="number" step="0.01" min="0" value={subtotal} placeholder="0.00"
              onChange={(e) => { setResultado(null); setSubtotal(e.target.value); }} style={bigInput} />
          </div>
          <div style={{ flex: 1, minWidth: 180 }}>
            <label style={{ fontSize: 12, color: "var(--texto-suave)" }}>IVA (monto)</label>
            <input type="number" step="0.01" min="0" value={iva} placeholder="0.00"
              onChange={(e) => { setResultado(null); setIva(e.target.value); }} style={bigInput} />
          </div>
        </div>
        {/* Botones rápidos para llenar el IVA */}
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <button className="boton secundario" style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => { const s = parseFloat(subtotal) || 0; setResultado(null); setIva(String(Math.round(s * 0.16 * 100) / 100)); }}>IVA 16%</button>
          <button className="boton secundario" style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => { setResultado(null); setIva("0"); }}>Sin IVA (0%)</button>
          <button className="boton secundario" style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => { const s = parseFloat(subtotal) || 0; const t = Number(factura.importe_factura) || 0; setResultado(null); setIva(String(Math.round((t - s) * 100) / 100)); }}>
            Ajustar al total (IVA = total − subtotal)</button>
        </div>

        {/* Cálculo en vivo */}
        <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "1fr auto", gap: 4, fontSize: 14, maxWidth: 400, marginLeft: "auto" }}>
          <span style={{ color: "var(--texto-suave)" }}>Subtotal</span>
          <span style={{ textAlign: "right" }}>{money(calc.sub)}</span>
          <span style={{ color: "var(--texto-suave)" }}>IVA{calc.sub > 0 ? ` (≈${(calc.tasaImplicita * 100).toFixed(1)}%)` : ""}</span>
          <span style={{ textAlign: "right" }}>{money(calc.iva)}</span>
          <span style={{ fontWeight: 700 }}>Total calculado</span>
          <span style={{ textAlign: "right", fontWeight: 700 }}>{money(calc.total)}</span>
          <span style={{ color: "var(--texto-suave)" }}>Total de la factura</span>
          <span style={{ textAlign: "right" }}>{money(calc.totalFactura)}</span>
        </div>

        <div style={{ marginTop: 10, padding: "10px 14px", borderRadius: 8, fontSize: 13,
          background: calc.ok ? "var(--verde-claro)" : "var(--rojo-claro)",
          color: calc.ok ? "var(--verde-oscuro)" : "var(--rojo)", maxWidth: 400, marginLeft: "auto" }}>
          {calc.sub <= 0
            ? "Captura el subtotal (y el IVA) para validar."
            : calc.ok
              ? `Cuadra: subtotal + IVA = ${money(calc.total)} (diferencia ${money(calc.diferencia)}).`
              : `No cuadra por ${money(calc.diferencia)}. Si es redondeo del CFDI, usa "Ajustar al total".`}
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
        <button className="boton" onClick={guardar} disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar y validar"}
        </button>
        <button className="boton secundario" onClick={() => router.push(`/facturas/${facturaId}`)} disabled={guardando}>Ver factura</button>
        <button className="boton secundario" onClick={() => router.push("/facturas/nueva")} disabled={guardando}>Capturar otra</button>
      </div>

      {resultado && (
        <div style={{ marginTop: 16, padding: "12px 16px", borderRadius: 8, fontSize: 14,
          background: resultado.validacion_ok ? "var(--verde-claro)" : "var(--rojo-claro)",
          color: resultado.validacion_ok ? "var(--verde-oscuro)" : "var(--rojo)" }}>
          <strong>{resultado.validacion_ok ? <>Guardado y validado <Icon name="check" size={14} style={{ verticalAlign: "-2px" }} /></> : <>Guardado — con discrepancia <Icon name="equis" size={14} style={{ verticalAlign: "-2px" }} /></>}</strong>
          <div style={{ marginTop: 6, fontSize: 13 }}>
            Subtotal {money(resultado.subtotal_calculado)} · IVA {money(resultado.iva_calculado)} ·
            Total {money(resultado.total_calculado)} · Diferencia {money(resultado.diferencia)}
          </div>
        </div>
      )}

      {mensaje && <p style={{ fontSize: 13, color: "var(--rojo)", marginTop: 14 }}>{mensaje}</p>}

      {/* Desglose de servicios (OPCIONAL) — ayuda a calcular el subtotal */}
      {servicios.length > 0 && (
        <div style={{ marginTop: 26 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Desglose por servicio <span style={{ fontSize: 12, color: "var(--texto-suave)", fontWeight: 400 }}>(opcional)</span></h2>
            <div style={{ fontSize: 13 }}>
              Suma del desglose: <strong>{money(sumaServicios)}</strong>{" "}
              {sumaServicios > 0 && (
                <button className="boton secundario" style={{ padding: "4px 10px", fontSize: 12 }}
                  onClick={() => {
                    setResultado(null);
                    const t = Number(factura.importe_factura) || 0;
                    if (desglose.sinIva && !desglose.conIva) {
                      // precios SIN IVA: la suma es el subtotal; el IVA es lo que falta para el total
                      const sub = Math.round(sumaServicios * 100) / 100;
                      setSubtotal(String(sub));
                      setIva(String(Math.round((t - sub) * 100) / 100));
                    } else {
                      // precios CON IVA: la suma es el total; se despeja el subtotal ÷ 1.16
                      const sub = Math.round((sumaServicios / 1.16) * 100) / 100;
                      setSubtotal(String(sub));
                      setIva(String(Math.round((sumaServicios - sub) * 100) / 100));
                    }
                  }}>
                  Usar desglose para llenar subtotal + IVA
                </button>
              )}
            </div>
          </div>
          {/* Validación 2: el desglose cuadra con el TOTAL (precios con IVA) o con el SUBTOTAL (precios sin IVA) */}
          {sumaServicios > 0 && (
            <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 8, fontSize: 13,
              background: desglose.ok ? "var(--verde-claro)" : "var(--rojo-claro)",
              color: desglose.ok ? "var(--verde-oscuro)" : "var(--rojo)" }}>
              {desglose.conIva
                ? `La suma del desglose (${money(sumaServicios)}) coincide con el TOTAL de la factura (precios con IVA).`
                : desglose.sinIva
                  ? `La suma del desglose (${money(sumaServicios)}) coincide con el SUBTOTAL — los precios de este contrato son sin IVA; con IVA (×1.16) = ${money(sumaServicios * 1.16)} = el TOTAL de la factura.`
                  : `La suma del desglose (${money(sumaServicios)}) no cuadra: ni con el TOTAL (dif. ${money(sumaServicios - desglose.total)}) ni como SUBTOTAL + IVA (dif. ${money(sumaServicios * 1.16 - desglose.total)}).`}
            </div>
          )}
          <input type="text" placeholder="Buscar servicio…" value={filtro} onChange={(e) => setFiltro(e.target.value)}
            style={{ width: "100%", padding: "9px 12px", borderRadius: 6, border: "1px solid var(--borde)", margin: "8px 0" }} />
          <div style={{ background: "var(--blanco)", border: "1px solid var(--borde)", borderRadius: 10, overflow: "hidden" }}>
            <div style={{ maxHeight: 320, overflowY: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>
                  <th style={th}>Servicio</th>
                  <th style={{ ...th, textAlign: "right" }}>Precio</th>
                  <th style={{ ...th, textAlign: "right", width: 100 }}>Cantidad</th>
                  {esTraslados && <th style={{ ...th, textAlign: "right", width: 90 }}>Pacientes</th>}
                  {esTraslados && <th style={{ ...th, textAlign: "right", width: 100 }}>Acompañantes</th>}
                  <th style={{ ...th, textAlign: "right" }}>Importe</th>
                </tr></thead>
                <tbody>
                  {serviciosFiltrados.map((s) => {
                    const cant = parseFloat(cantidades[s.id]);
                    const imp = !Number.isNaN(cant) && cant > 0 ? cant * Number(s.precio_unitario) : 0;
                    return (
                      <tr key={s.id}>
                        <td style={td}>{s.nombre_servicio}</td>
                        <td style={{ ...td, textAlign: "right" }}>{money(s.precio_unitario)}</td>
                        <td style={{ ...td, textAlign: "right" }}>
                          <input type="number" min="0" step="0.01" value={cantidades[s.id] ?? ""}
                            onChange={(e) => setCantidades((p) => ({ ...p, [s.id]: e.target.value }))}
                            style={{ width: 80, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--borde)", textAlign: "right" }} />
                        </td>
                        {esTraslados && <td style={{ ...td, textAlign: "right" }}>
                          <input type="number" min="0" step="1" value={pacientes[s.id] ?? ""}
                            onChange={(e) => setPacientes((p) => ({ ...p, [s.id]: e.target.value }))}
                            style={{ width: 70, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--borde)", textAlign: "right" }} />
                        </td>}
                        {esTraslados && <td style={{ ...td, textAlign: "right" }}>
                          <input type="number" min="0" step="1" value={acompanantes[s.id] ?? ""}
                            onChange={(e) => setAcompanantes((p) => ({ ...p, [s.id]: e.target.value }))}
                            style={{ width: 70, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--borde)", textAlign: "right" }} />
                        </td>}
                        <td style={{ ...td, textAlign: "right" }}>{money(imp)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <p style={{ fontSize: 12, color: "var(--texto-suave)", marginTop: 6 }}>
            El desglose se da por bueno si la suma cuadra con el <strong>TOTAL</strong> (contratos con precios que ya incluyen IVA) o con el <strong>SUBTOTAL</strong> (contratos con precios sin IVA; la suma × 1.16 = el total). El botón llena el subtotal y el IVA según el caso.
          </p>
        </div>
      )}
    </div>
  );
}
