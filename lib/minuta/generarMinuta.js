// Minuta de reunión "Programación y Presupuestación" (HGZ No. 2) · genera el Word (.docx).
// Reusa las MISMAS cifras de la presentación (lib/presentacion/datos.js · cargarDatosPresentacion)
// y las deja pre-llenadas en el formato institucional. Lo que es criterio de quien redacta va
// marcado [entre corchetes y en rojo] para que se edite en Word.
//
// Función pura: recibe la clase de docx ya importada, los datos, la meta de la reunión, los pliegos
// pendientes y (opcional) el PNG del membrete; así sirve igual en el navegador que en una prueba node.
import { BLOQUE_CE } from "../presentacion/constantes";
import { NOMBRES_INTEGRALES } from "../presentacion/armar";

const VERDE = "1E5B4F", GUINDA = "691831", GRIS = "5F6B6D", ROJO = "B42318", GRISF = "EEF2F0";
const num = (v) => Number(v) || 0;
const money0 = (n) => (num(n) < 0 ? "-" : "") + "$" + Math.round(Math.abs(num(n))).toLocaleString("es-MX");
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const fMX = (f) => (f ? String(f).split("-").reverse().join("/") : "—");
const MESES = ["", "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ordinal = (n) => `${n}°`;

export function construirMinuta(docx, { datos, meta = {}, pliegos = [], membretePng = null }) {
  const {
    Document, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle,
    AlignmentType, ImageRun, Header, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom, ShadingType,
  } = docx;

  const d = datos;
  const k = d.corte;
  const per = d.personal || { presupuesto: 0, gasto: 0, disponible: 0, variacion: 0 };
  const vt = d.variacion.reduce((t, v) => t + v.variacion, 0);
  const sinPer = { presupuesto: k.presupuesto - per.presupuesto, gasto: k.gasto - per.gasto, disponible: k.disponible - per.disponible };
  const pasivos = d.pasivo2025.filter((r) => r.cap !== "Compra Emergente" && r.bloque !== BLOQUE_CE);
  const totPas = pasivos.reduce((t, r) => ({ importe: t.importe + r.importe, pagado: t.pagado + r.pagado, pendiente: t.pendiente + r.pendiente }), { importe: 0, pagado: 0, pendiente: 0 });
  const pasPend = pasivos.filter((r) => r.pendiente > 0.5).sort((a, b) => b.pendiente - a.pendiente);
  const ce = d.compraEmergente || [];
  const totCE = ce.reduce((a, r) => ({ presupuesto: a.presupuesto + r.presupuesto, total: a.total + r.total, cxp: a.cxp + r.cxp }), { presupuesto: 0, total: 0, cxp: 0 });
  const v = d.viaticos || { meses: [], presupuesto: 0, gasto: 0, disponible: 0, pasivo: 0, cuenta: "" };
  // Integrales (como en la lámina SMI): presupuesto vs gasto devengado por las cuentas de integrales
  const intCtas = Object.keys(NOMBRES_INTEGRALES);
  const intRows = intCtas.map((c) => d.cedula?.[c]).filter((r) => r && (r.presupuesto > 0.5 || r.total > 0.5));
  const totInt = intRows.reduce((o, r) => ({ ppto: o.ppto + r.presupuesto, pasivo: o.pasivo + r.pasivo, total: o.total + r.total }), { ppto: 0, pasivo: 0, total: 0 });

  const fechaReunion = meta.fecha || new Date().toISOString().slice(0, 10);
  const mesNom = MESES[Number(fechaReunion.slice(5, 7))];
  const anio = fechaReunion.slice(0, 4);

  // ---------- helpers de formato ----------
  const A = "Arial";
  const partes = (text) => String(text).split(/(\[[^\]]*\])/g).filter((p) => p !== "");
  const runs = (text, o = {}) => partes(text).map((p) => (p.startsWith("[") && p.endsWith("]"))
    ? new TextRun({ text: p, italics: true, bold: true, color: ROJO, font: A, size: o.size || 20 })
    : new TextRun({ text: p, bold: o.bold, color: o.color, font: A, size: o.size || 20 }));
  const P = (text, o = {}) => new Paragraph({ children: runs(text, o), alignment: o.align || AlignmentType.JUSTIFIED, spacing: { after: o.after ?? 120, line: 264 }, indent: o.indent });
  const H = (text) => new Paragraph({ spacing: { before: 200, after: 90 }, border: { bottom: { style: BorderStyle.SINGLE, size: 10, color: VERDE } }, children: [new TextRun({ text: text, bold: true, color: VERDE, font: A, size: 24 })] });
  const bullet = (text) => new Paragraph({ bullet: { level: 0 }, spacing: { after: 60, line: 264 }, children: runs(text) });

  const noBorder = { style: BorderStyle.SINGLE, size: 2, color: "CFD8D4" };
  const cellBorders = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder };
  const cell = (text, o = {}) => new TableCell({
    width: o.width ? { size: o.width, type: WidthType.PERCENTAGE } : undefined,
    shading: o.fill ? { type: ShadingType.CLEAR, color: "auto", fill: o.fill } : undefined,
    verticalAlign: "center", margins: { top: 40, bottom: 40, left: 90, right: 90 }, borders: cellBorders,
    columnSpan: o.span,
    children: (Array.isArray(text) ? text : [text]).map((t) => new Paragraph({ alignment: o.align || AlignmentType.LEFT, spacing: { after: 0, line: 240 }, children: runs(t, { size: o.size || 16, bold: o.bold, color: o.color }) })),
  });
  const headCell = (text, o = {}) => cell(text, { ...o, bold: true, color: "FFFFFF", fill: VERDE, size: o.size || 16 });
  const table = (rows, colW) => new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, columnWidths: colW, rows });

  // ---------- encabezado (datos de la reunión) ----------
  const numMin = meta.numero != null ? ordinal(meta.numero) : "[No.]";
  const encab = table([
    new TableRow({ children: [cell("OOAD/UMAE:", { bold: true, fill: GRISF, width: 25 }), cell("AGUASCALIENTES, Ags.", { width: 25 }), cell("Minuta No.:", { bold: true, fill: GRISF, width: 25 }), cell(numMin, { width: 25 })] }),
    new TableRow({ children: [cell("Unidad médica:", { bold: true, fill: GRISF }), cell("HOSPITAL GENERAL DE ZONA No. 2"), cell("Fecha:", { bold: true, fill: GRISF }), cell(`${Number(fechaReunion.slice(8, 10))} de ${mesNom} ${anio}`)] }),
    new TableRow({ children: [cell("Hora de inicio y término:", { bold: true, fill: GRISF }), cell(`${meta.horaInicio || "[hh:mm]"} a ${meta.horaFin || "[hh:mm]"} h`), cell("Responsable de la coordinación:", { bold: true, fill: GRISF }), cell(meta.responsable || "[nombre]")] }),
    new TableRow({ children: [cell("Acuerdos emitidos:", { bold: true, fill: GRISF }), cell(String((meta.acuerdos || []).length)), cell("Cumplidos / % de cumplimiento:", { bold: true, fill: GRISF }), cell(`${meta.cumplidos ?? "[n]"} / ${meta.porcentaje ?? "[%]"}`)] }),
  ], [25, 25, 25, 25]);

  // ---------- tabla de acuerdos / compromisos ----------
  const acuerdos = meta.acuerdos && meta.acuerdos.length ? meta.acuerdos : [];
  const acuerdosHead = new TableRow({ tableHeader: true, children: [
    headCell("No.", { align: AlignmentType.CENTER, width: 5 }), headCell("Acuerdos / compromisos", { width: 35 }),
    headCell("Responsable", { width: 22 }), headCell("Fecha de cumplimiento", { width: 15 }), headCell("Seguimiento / acción de mejora", { width: 23 }),
  ] });
  const acuerdosRows = acuerdos.length ? acuerdos.map((a, i) => new TableRow({ children: [
    cell(String(i + 1), { align: AlignmentType.CENTER }), cell(a.acuerdo || "[acuerdo]"),
    cell(a.responsable || "[responsable]"), cell(a.fecha_cumplimiento || "[fecha]"), cell(a.seguimiento || ""),
  ] })) : [new TableRow({ children: [cell("1", { align: AlignmentType.CENTER }), cell("[Capturar los acuerdos de la reunión]", { span: 4 })] })];
  const acuerdosTabla = table([acuerdosHead, ...acuerdosRows], [5, 35, 22, 15, 23]);

  // ---------- pliegos de comisión pendientes (viáticos) ----------
  const pliegosTabla = () => {
    const head = new TableRow({ tableHeader: true, children: [
      headCell("Folio", { width: 16 }), headCell("Fecha", { width: 13 }), headCell("Matrícula", { width: 14 }),
      headCell("Nombre", { width: 33 }), headCell("Turno", { align: AlignmentType.CENTER, width: 10 }), headCell("Lugar", { width: 14 }),
    ] });
    const rows = pliegos.map((p) => new TableRow({ children: [
      cell(p.folio || "—"), cell(fMX(p.fecha)), cell(p.matricula || "—"),
      cell(p.persona || "—"), cell(String(p.turno ?? "—"), { align: AlignmentType.CENTER }), cell(p.destino || p.lugar || "—"),
    ] }));
    return table([head, ...rows], [16, 13, 14, 33, 10, 14]);
  };

  // ---------- cuerpo ----------
  const hijos = [];
  // Título
  hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 40 }, children: [new TextRun({ text: 'MINUTA DE REUNIÓN "PROGRAMACIÓN Y PRESUPUESTACIÓN"', bold: true, color: VERDE, font: A, size: 26 })] }));
  hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 160 }, children: [new TextRun({ text: `${numMin} reunión · ${Number(fechaReunion.slice(8, 10))} de ${mesNom} de ${anio}`, color: GUINDA, font: A, size: 18, bold: true })] }));
  hijos.push(encab);

  hijos.push(new Paragraph({ spacing: { before: 160, after: 60 }, children: [new TextRun({ text: "TEMAS PARA TRATAR", bold: true, color: VERDE, font: A, size: 20 })] }));
  ["Presupuesto", "Pasivos del ejercicio anterior", "Avance del gasto", "Viáticos", "Devengo"].forEach((t, i) => hijos.push(new Paragraph({ spacing: { after: 20 }, children: runs(`${i + 1}.  ${t}`, { size: 20 }) })));

  hijos.push(new Paragraph({ spacing: { before: 160, after: 60 }, children: [new TextRun({ text: "ACUERDOS Y COMPROMISOS", bold: true, color: VERDE, font: A, size: 20 })] }));
  hijos.push(acuerdosTabla);

  // --- Presupuesto ---
  hijos.push(H("PRESUPUESTO"));
  hijos.push(P(`Se da a conocer al comité el presupuesto modificado ${anio} del Hospital General de Zona No. 2, que al corte del ${fMX(k.fecha)} asciende a ${money0(k.presupuesto)} (incluye servicios personales 511 por ${money0(per.presupuesto)}). El gasto registrado es de ${money0(k.gasto)} y el disponible de ${money0(k.disponible)}. Respecto del corte del ${fMX(d.comparativo.fecha)}, el presupuesto ${vt >= 0 ? "se incrementó" : "disminuyó"} en ${money0(Math.abs(vt))}.`));
  const topVar = d.variacion.filter((x) => Math.abs(x.variacion) >= 0.5).slice(0, 4);
  if (topVar.length) hijos.push(P(`Los movimientos más relevantes del periodo: ${topVar.map((x) => `${x.bloque.replace(/^TOTAL\s+/i, "").toLowerCase()} ${money0(x.variacion)}`).join("; ")}.`));
  hijos.push(P("Se difunde la liga para consulta y descarga de la disponibilidad presupuestal: [pegar liga de Disponibilidad Presupuestal - HGZ No. 02]."));

  // --- Pasivos ---
  hijos.push(H("PASIVOS DE CONTRATOS (EJERCICIO ANTERIOR)"));
  hijos.push(P(`El pasivo de integrales, área médica y subrogados suma ${money0(totPas.importe)}, de los cuales se han pagado ${money0(totPas.pagado)} (${pct(totPas.pagado, totPas.importe)}) y quedan pendientes ${money0(totPas.pendiente)}.`));
  if (pasPend.length) {
    hijos.push(P("Cuentas con saldo pendiente:"));
    pasPend.forEach((r) => hijos.push(bullet(`${r.cuenta} ${NOMBRES_INTEGRALES[r.cuenta] || r.nombre || r.cap}: ${money0(r.pendiente)} — ${r.estatus?.texto || "en trámite"}.`)));
    hijos.push(P("[Narrar el seguimiento del trámite: acto conciliatorio con el proveedor, inconsistencias detectadas y gestiones con el área responsable del gasto.]"));
  } else {
    hijos.push(P("No hay saldos pendientes de pago en el pasivo de estas cuentas."));
  }

  // --- Avance de contratos: integrales ---
  hijos.push(H("AVANCE DE CONTRATOS — SERVICIOS MÉDICOS INTEGRALES (SMI)"));
  hijos.push(P(`El presupuesto asignado a los Servicios Médicos Integrales es de ${money0(totInt.ppto)}; el gasto devengado ${anio} (pasivo + facturas del ejercicio) suma ${money0(totInt.total)}, un avance del ${pct(totInt.total, totInt.ppto)}.`));
  const intAlto = intRows.filter((r) => r.presupuesto > 0.5 && r.total / r.presupuesto > 1.0001).sort((a, b) => b.total / b.presupuesto - a.total / a.presupuesto).slice(0, 4);
  if (intAlto.length) hijos.push(P(`Servicios con gasto devengado por arriba del presupuesto: ${intAlto.map((r) => `${NOMBRES_INTEGRALES[r.cuenta] || r.nombre} ${pct(r.total, r.presupuesto)}`).join("; ")}.`));
  hijos.push(P("[Observaciones del área: retrasos en facturación de laboratorio, banco de sangre y hemodiálisis interna; notificación de incidencias al administrador del contrato.]"));

  // --- Área médica (osteosíntesis, víveres, fórmulas) ---
  const rubro = (titulo, ctas) => {
    const rows = ctas.map((c) => d.cedula?.[c]).filter(Boolean);
    const t = rows.reduce((o, r) => ({ ppto: o.ppto + r.presupuesto, total: o.total + r.total, disp: o.disp + r.disponible }), { ppto: 0, total: 0, disp: 0 });
    if (t.ppto < 0.5 && t.total < 0.5) return;
    hijos.push(P(`${titulo}: presupuesto ${money0(t.ppto)}, gasto devengado ${money0(t.total)} (${pct(t.total, t.ppto)}), disponible ${money0(t.disp)}.`));
  };
  hijos.push(H("AVANCE DE CONTRATOS — ÁREA MÉDICA"));
  rubro("Osteosíntesis y endoprótesis (51251019)", ["51251019"]);
  rubro("Víveres (51221001)", ["51221001"]);
  rubro("Fórmulas magistrales y órtesis/prótesis (51251006, 51251018)", ["51251006", "51251018"]);
  hijos.push(P("[Notas de gestión del área médica: nuevas adjudicaciones, apoyos requeridos y coordinación con áreas homólogas.]"));

  // --- Subrogados ---
  hijos.push(H("SERVICIOS MÉDICOS SUBROGADOS (SMS)"));
  hijos.push(P("[Narrar ampliaciones y nuevas contrataciones del periodo (cuenta 51331003 u otras), montos asignados y presión financiera estimada al cierre.]"));
  hijos.push(P("Se continuará con el seguimiento puntual del comportamiento del gasto y de los servicios subrogados otorgados, atendiendo las solicitudes de información de las áreas normativas. Asimismo, se da difusión al uso de la nueva plataforma CD_SMS y del sistema SIGAF para agilizar la validación y seguimiento de la facturación."));

  // --- Compra emergente ---
  if (ce.length) {
    hijos.push(H("COMPRA EMERGENTE"));
    hijos.push(P(`El capítulo de compra emergente (cuentas 42) presenta un presupuesto de ${money0(totCE.presupuesto)} y un gasto devengado de ${money0(totCE.total)} (${pct(totCE.total, totCE.presupuesto)}), con ${money0(totCE.cxp)} por pagar.`));
    const ceAlto = ce.filter((r) => r.modo !== "vacio" && r.presupuesto > 0.5 && r.total / r.presupuesto > 1.0001).sort((a, b) => b.total / b.presupuesto - a.total / a.presupuesto).slice(0, 4);
    if (ceAlto.length) hijos.push(P(`Cuentas por arriba de su presupuesto: ${ceAlto.map((r) => `${r.nombre} ${pct(r.total, r.presupuesto)}`).join("; ")}.`));
  }

  // --- Viáticos ---
  hijos.push(H("CUENTA DE VIÁTICOS NACIONALES"));
  hijos.push(P(`La cuenta de viáticos nacionales (${v.cuenta || "51371007"}) tiene un presupuesto modificado de ${money0(v.presupuesto)}, un gasto registrado de ${money0(v.gasto)} y un disponible de ${money0(v.disponible)}.`));
  hijos.push(P("Se reitera que el trámite de pago es personal, conforme al procedimiento 1270-003-014 y la Norma 7000-001-003; el Departamento de Finanzas recibe los pliegos de comisión del interesado, cubriendo lo señalado en la normativa para la asignación de comisiones, viáticos y pasajes (clave 1000-001-024) y la cláusula 100 del CCT IMSS-SNTSS, incluyendo el otorgamiento de anticipo antes de la comisión."));
  if (pliegos.length) {
    hijos.push(P(`A continuación se informa a la Jefatura de Servicios Generales los ${pliegos.length} pliego(s) de comisión que, según el devengo reportado, no han sido presentados al Departamento de Finanzas:`));
    hijos.push(pliegosTabla());
    hijos.push(P("[Solicitar atención prioritaria a los pliegos más antiguos y a los que tengan anticipo del Subfondo Fijo pendiente de recuperar (numeral 3.20 del procedimiento 1270-003-014).]", { after: 60 }));
  } else {
    hijos.push(P("Al corte no se tienen pliegos de comisión pendientes de presentar al Departamento de Finanzas."));
  }

  // --- Devengo ---
  hijos.push(H("DEVENGO"));
  hijos.push(P("Se reitera la importancia de mantener actualizada la información del presupuesto devengado, con reporte semanal (martes) en la carpeta compartida, a fin de reportar a CAOA en tiempo y forma y evitar subejercicios por facturación no requisitada. [Adjuntar oficio correspondiente si aplica.]"));

  // --- Cierre ---
  hijos.push(new Paragraph({ spacing: { before: 200, after: 200 }, alignment: AlignmentType.JUSTIFIED, children: runs(`Sin otro asunto que tratar, se da cierre a las ${meta.horaFin || "[hh:mm]"} h a la sesión con los acuerdos establecidos, los cuales se dará seguimiento en la siguiente reunión.`) }));

  // --- Firmas ---
  const firma = (titulo, nombre, cargo) => new TableCell({ width: { size: 50, type: WidthType.PERCENTAGE }, borders: { top: cellBorders.top, bottom: cellBorders.bottom, left: cellBorders.left, right: cellBorders.right }, children: [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 40 }, children: [new TextRun({ text: titulo, bold: true, font: A, size: 18 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 420, after: 0 }, border: { top: { style: BorderStyle.SINGLE, size: 6, color: "000000" } }, children: [new TextRun({ text: nombre || "[Nombre]", bold: true, font: A, size: 18 })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: cargo, font: A, size: 16, color: GRIS })] }),
  ] });
  hijos.push(new Paragraph({ spacing: { before: 240 }, children: [] }));
  hijos.push(table([new TableRow({ children: [firma("Aprobó", meta.presidente, "Presidente"), firma("Elaboró", meta.elaboro, "Jefa del Departamento de Finanzas")] })], [50, 50]));

  // ---------- membrete (fondo de página en el header) ----------
  let header;
  if (membretePng) {
    header = new Header({ children: [new Paragraph({ children: [new ImageRun({
      type: "png", data: membretePng, transformation: { width: 816, height: 1056 },
      floating: {
        horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 },
        verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 },
        behindDocument: true, allowOverlap: true,
      },
    })] })] });
  } else {
    header = new Header({ children: [
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [new TextRun({ text: "INSTITUTO MEXICANO DEL SEGURO SOCIAL", bold: true, font: A, size: 16, color: VERDE })] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 80 }, children: [new TextRun({ text: "OOAD Aguascalientes · Hospital General de Zona No. 2 · Departamento de Finanzas", font: A, size: 14, color: GRIS })] }),
    ] });
  }

  return new Document({
    creator: "SIGAF · HGZ No. 2", title: `Minuta ${numMin} · ${mesNom} ${anio}`,
    sections: [{
      // Márgenes amplios para que el cuerpo no se encime con el membrete (banda superior) ni el pie institucional.
      properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 2520, right: 1701, bottom: 1760, left: 1701, header: 709, footer: 300 } } },
      headers: { default: header },
      children: hijos,
    }],
  });
}

// Conveniencia para el navegador: arma el documento y devuelve un Blob descargable.
export async function generarMinutaBlob(docx, args) {
  const doc = construirMinuta(docx, args);
  return docx.Packer.toBlob(doc);
}
