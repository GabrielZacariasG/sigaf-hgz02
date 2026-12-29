// Oficio de DEVOLUCIÓN de pliego de comisión (formato JF): mismo membrete que los demás
// oficios de SIGAF (mem-encabezado/pie), dirigido al comisionado y al jefe de Servicios
// Generales, con las incidencias capturadas y firma de la Jefatura de Finanzas.
const fLarga = (iso) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("es-MX", { day: "2-digit", month: "long", year: "numeric" }) : "—");
const titulo = (s) => String(s || "").toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase());
// Comisionado guardado como "APELLIDO/APELLIDO/NOMBRE" → "Nombre Apellido Apellido".
function nombreComisionado(raw) {
  const p = String(raw || "").split("/").map((s) => s.trim()).filter(Boolean);
  if (p.length >= 3) return titulo(`${p.slice(2).join(" ")} ${p[0]} ${p[1]}`);
  if (p.length === 2) return titulo(`${p[1]} ${p[0]}`);
  return titulo(raw);
}

export default function OficioDevolucionPliego({ pliego: g, jefe }) {
  const incidencias = String(g.devolucion_incidencias || "").split("\n").map((s) => s.trim()).filter(Boolean);
  const jefeNom = jefe ? `${jefe.cargo ? jefe.cargo + " " : ""}${jefe.nombre}` : "—";
  const jefatura = jefe?.jefatura || "Servicios Generales";
  const folioPliego = `${g.folio}/${g.anio}`;
  return (
    <div className="doc-hoja">
      <table className="wrap">
        <thead><tr><td className="thc"><img src="/mem-encabezado.png" alt="" className="mem-h" /></td></tr></thead>
        <tfoot><tr><td className="tfc"><img src="/mem-pie.png" alt="" className="mem-f" /></td></tr></tfoot>
        <tbody><tr><td className="cuerpo">
          <div style={{ fontSize: 12, fontWeight: 700, lineHeight: 1.35, color: "#222", textAlign: "center" }}>
            JEFATURA DE SERVICIOS DE FINANZAS<br />
            HOSPITAL GENERAL DE ZONA NO. 2 · DEPARTAMENTO DE FINANZAS
          </div>
          <div style={{ textAlign: "right", marginTop: 14, fontSize: 13.5, lineHeight: 1.7 }}>
            <div>Of. N° <strong>{g.devolucion_folio || "—"}</strong></div>
            <div>Aguascalientes, Ags., a {fLarga(g.devolucion_fecha)}</div>
          </div>
          <div style={{ marginTop: 14, fontSize: 13.5, lineHeight: 1.55 }}>
            <div style={{ fontWeight: 700 }}>C. {nombreComisionado(g.persona)}</div>
            {g.devolucion_plaza && <div>{g.devolucion_plaza}</div>}
            <div style={{ marginTop: 10, fontWeight: 700 }}>{jefeNom}</div>
            <div>Jefatura de {jefatura} HGZ No. 2</div>
            <div style={{ marginTop: 14, fontWeight: 700 }}>PRESENTE</div>
          </div>
          <p style={{ marginTop: 16, fontSize: 12.5, textAlign: "justify", lineHeight: 1.55 }}>
            Por este conducto me permito devolver a usted la documentación original y copia del pliego de comisión <strong>{folioPliego}</strong>, toda vez que, derivado de su revisión, se detectaron las siguientes incidencias que impiden continuar con su trámite:
          </p>
          <ul style={{ marginTop: 6, fontSize: 12.5, lineHeight: 1.6, paddingLeft: 24 }}>
            {incidencias.length ? incidencias.map((x, i) => <li key={i} style={{ marginBottom: 2 }}>{x}</li>) : <li>—</li>}
          </ul>
          <p style={{ marginTop: 12, fontSize: 12.5, textAlign: "justify", lineHeight: 1.55 }}>En virtud de lo anterior, solicito atentamente su intervención para la debida solventación de las observaciones señaladas y la presentación de la documentación completa y correcta.</p>
          <p style={{ marginTop: 8, fontSize: 12.5, textAlign: "justify", lineHeight: 1.55 }}>Sin otro particular, quedo a sus órdenes para cualquier aclaración al respecto y le envío un cordial saludo.</p>
          <div style={{ marginTop: 36, textAlign: "center" }}>
            <div style={{ fontWeight: 700, letterSpacing: 3 }}>A T E N T A M E N T E</div>
            <div style={{ fontStyle: "italic", fontSize: 12, color: "#444", marginTop: 4 }}>&ldquo;SEGURIDAD Y SOLIDARIDAD SOCIAL&rdquo;</div>
            <div style={{ marginTop: 64 }}>_______________________________________</div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>Lic. Nayeli Alonso Orozco</div>
            <div style={{ fontSize: 12.5 }}>Jefatura del Departamento de Finanzas HGZ No. 2</div>
          </div>
        </td></tr></tbody>
      </table>
      <style>{`
        .doc-hoja { background:#fff; color:#111; box-sizing:border-box; width:21.6cm; max-width:100%; min-height:27.9cm; margin:0 auto 20px; padding:0.5cm 1.2cm; border:1px solid var(--borde); border-radius:4px; line-height:1.5; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .wrap { width:100%; border-collapse:collapse; }
        .mem-h, .mem-f { display:block; width:100%; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
        .thc, .tfc { padding:0; }
        .cuerpo { vertical-align:top; padding:0.25cm 0.8cm; color:#111; }
        @page { size: letter; margin: 0.5cm 1.2cm; }
        @media print {
          .doc-hoja { border:none !important; margin:0 !important; border-radius:0 !important; width:100%; max-width:none; min-height:0 !important; padding:0 !important; }
          thead { display:table-header-group; }
          tfoot { display:table-footer-group; }
        }
      `}</style>
    </div>
  );
}
