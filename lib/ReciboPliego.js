// Recibo ("BUENO POR") que firma el operador al cobrar sus viáticos en el fondo fijo.
// Se imprime DOS veces en la hoja (una para el expediente, otra para el operador),
// con el membrete del Departamento de Finanzas. Replica el formato en Word.
import { pesosALetras } from "./numeroALetras";

const money = (n) => (Number(n) || 0).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const MESES_ABR = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];
// "2026-12-03" -> "03 DIC 2026"
const fComision = (iso) => { const [a, m, d] = String(iso || "").split("-"); return a && m && d ? `${d} ${MESES_ABR[Number(m) - 1]} ${a}` : "—"; };
// "2026-12-04" -> "04 DE DICIEMBRE DEL 2026"
const fLargaPago = (iso) => { const [a, m, d] = String(iso || "").split("-"); return a && m && d ? `${d} DE ${MESES[Number(m) - 1]} DEL ${a}` : "—"; };

function Copia({ lineas, total, persona, matricula, fechaPago }) {
  return (
    <div className="recibo-copia">
      <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 10 }}>BUENO POR {money(total)}</div>
      <p style={{ fontSize: 12.5, textAlign: "justify", lineHeight: 1.6, margin: "0 0 14px" }}>
        Recibí del Dpto. Finanzas del H.G.Z. No. 2, la cantidad de <strong>{money(total)}</strong> ({pesosALetras(total)}) por concepto del pago de viáticos por necesidades del servicio se desplazan a diversos lugares del sistema, en base a lo establecido en el Contrato Colectivo vigente en la cláusula 100 primer párrafo.
      </p>
      <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
        <thead>
          <tr>{["FOLIO PLIEGO", "FECHA COMISIÓN", "DESTINO", "IMPORTE"].map((t, i) => (
            <th key={t} style={{ fontSize: 10.5, fontWeight: 700, border: "1px solid #333", padding: "4px 6px", background: "#f2f2f2", textAlign: i === 3 ? "right" : "left" }}>{t}</th>
          ))}</tr>
        </thead>
        <tbody>
          {lineas.map((l, i) => (
            <tr key={i}>
              <td style={{ fontSize: 11, border: "1px solid #333", padding: "4px 6px" }}>{l.folio}</td>
              <td style={{ fontSize: 11, border: "1px solid #333", padding: "4px 6px" }}>{fComision(l.fecha)}</td>
              <td style={{ fontSize: 11, border: "1px solid #333", padding: "4px 6px" }}>{(l.destino || "").toUpperCase()}</td>
              <td style={{ fontSize: 11, border: "1px solid #333", padding: "4px 6px", textAlign: "right", whiteSpace: "nowrap" }}>{money(l.importe)}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={3} style={{ fontSize: 11, fontWeight: 700, border: "1px solid #333", padding: "4px 6px", textAlign: "right" }}>TOTAL</td>
            <td style={{ fontSize: 11, fontWeight: 700, border: "1px solid #333", padding: "4px 6px", textAlign: "right", whiteSpace: "nowrap" }}>{money(total)}</td>
          </tr>
        </tbody>
      </table>
      <div style={{ fontSize: 12.5, marginBottom: 46 }}>AGUASCALIENTES, AGS., A {fLargaPago(fechaPago)}</div>
      <div style={{ textAlign: "center" }}>
        <div style={{ borderTop: "1px solid #000", width: "72%", margin: "0 auto 4px" }} />
        <div style={{ fontWeight: 700, fontSize: 12.5 }}>{(persona || "").toUpperCase()}</div>
        <div style={{ fontSize: 12 }}>EMPLEADO COMISIONADO</div>
        <div style={{ fontSize: 12 }}>MATRÍCULA: {matricula || "—"}</div>
      </div>
    </div>
  );
}

export default function ReciboPliego({ pliego }) {
  const total = Number(pliego?.total) || 0;
  const lineas = [{ folio: pliego?.folio, fecha: pliego?.fecha, destino: pliego?.destino, importe: total }];
  const datos = { lineas, total, persona: pliego?.persona, matricula: pliego?.matricula, fechaPago: pliego?.fecha_pago };
  return (
    <div className="recibo-hoja">
      <table className="recibo-wrap">
        <thead><tr><td className="recibo-thc"><img src="/mem-encabezado.png" alt="" className="recibo-mem" /></td></tr></thead>
        <tfoot><tr><td className="recibo-tfc"><img src="/mem-pie.png" alt="" className="recibo-mem" /></td></tr></tfoot>
        <tbody><tr><td className="recibo-cuerpo">
          <Copia {...datos} />
          <div className="recibo-corte">— — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — — —</div>
          <Copia {...datos} />
        </td></tr></tbody>
      </table>
      <style>{`
        .recibo-hoja { background:#fff; color:#111; box-sizing:border-box; width:21.6cm; max-width:100%; min-height:27.9cm; margin:0 auto 20px; padding:0.5cm 1.2cm; border:1px solid var(--borde); border-radius:4px; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .recibo-wrap { width:100%; border-collapse:collapse; }
        .recibo-mem { display:block; width:100%; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .recibo-thc, .recibo-tfc { padding:0; }
        .recibo-cuerpo { vertical-align:top; padding:0.4cm 0.6cm; color:#111; }
        .recibo-copia { break-inside:avoid; }
        .recibo-corte { color:#999; font-size:11px; text-align:center; margin:26px 0; letter-spacing:1px; }
        @page { size: letter; margin: 0.5cm 1.2cm; }
        @media print {
          .recibo-hoja { border:none !important; margin:0 !important; border-radius:0 !important; width:100%; max-width:none; min-height:0 !important; padding:0 !important; }
          thead { display:table-header-group; }
          tfoot { display:table-footer-group; }
        }
      `}</style>
    </div>
  );
}
