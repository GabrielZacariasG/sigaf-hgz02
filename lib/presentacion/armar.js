// Presentación del Comité de Presupuestación (9/12/2026) · arma el PowerPoint con pptxgenjs.
// Diseño ejecutivo sobre el fondo institucional de la presentación mensual (fondos y logos en /public/presentacion):
//   indicadores arriba, barras de avance con semáforo (verde < 80 %, ámbar 80–100 %, guinda > 100 %) y tablas cortas.
// Solo cifras de SIGAF (Gabriel 9/12/2026): sin diapositivas de texto ni capturas de la presentación anterior.
// Función pura: recibe la clase PptxGenJS, los datos (lib/presentacion/datos.js) y las imágenes ya en dataURL,
// así sirve igual en el navegador que en una prueba con node.
import { ANIO } from "../contratos";
import { BLOQUE_CE } from "./constantes";

const C = { verde: "1E5B4F", verdeOsc: "13322B", guinda: "691831", dorado: "A57F2C", gris: "5F6B6D", grisClaro: "E6EAE8", texto: "1F2A28", blanco: "FFFFFF", ok: "2E7D5B", amb: "C58B1B", mal: "B42318" };
const FUENTE = "Noto Sans";
const MESES = ["", "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const MESES_L = ["", "enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const num = (v) => Number(v) || 0;
const $0 = (n) => (num(n) < 0 ? "-" : "") + "$" + Math.round(Math.abs(num(n))).toLocaleString("es-MX");
const $M = (n) => { const a = Math.abs(num(n)); const s = num(n) < 0 ? "-" : ""; return a >= 1e6 ? `${s}$${(a / 1e6).toLocaleString("es-MX", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${s}$${Math.round(a / 1e3).toLocaleString("es-MX")} mil` : `${s}$${Math.round(a)}`; };
const pct = (x) => `${Math.round(num(x) * 100)}%`;
const fechaLarga = (f) => { const d = typeof f === "string" ? new Date(f + "T00:00:00") : f; return `${d.getDate()} de ${MESES_L[d.getMonth() + 1]} de ${d.getFullYear()}`; };
const fechaCorta = (f) => { const d = typeof f === "string" ? new Date(f + "T00:00:00") : f; return d.toLocaleDateString("es-MX", { day: "2-digit", month: "2-digit", year: "numeric" }); };
const colorAvance = (a) => (a > 1.0001 ? C.mal : a >= 0.8 ? C.amb : C.ok);
const corto = (s, n) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
// Razón social sin "S.A. de C.V." y similares, para que quepa
const prov = (s) => String(s || "").replace(/,?\s*(S\.?\s*A\.?(\s*P\.?\s*I\.?)?|S\.?\s*de\s*R\.?\s*L\.?|S\.?\s*C\.?)(\s*de\s*C\.?\s*V\.?)?\.?\s*$/i, "").trim();

export const NOMBRES_INTEGRALES = {
  // Nombres según la cédula (cedula_bloques), verificados el 09/12/2026.
  51251012: "Diálisis peritoneal automatizada (DPA)", 51251013: "Diálisis peritoneal continua (DPCA)",
  51331002: "Subrog. hemodiálisis extramuros", 51331012: "Ventilación mecánica", 51331013: "Laboratorio clínico",
  51331014: "Hemodiálisis intramuros", 51331015: "Cirugía de mínima invasiva", 51331017: "Digitalización e imagen",
  51331018: "Oftalmología", 51331020: "Banco de sangre", 51331023: "Anestesia", 51331024: "Centro de mezclas",
};

export function armarPresentacion(PptxGenJS, d, img = {}) {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5 in, igual que la presentación mensual (16:9)
  pptx.author = "SIGAF · HGZ No. 2";
  pptx.company = "IMSS · HGZ No. 2 · Departamento de Finanzas";
  pptx.title = `Comité de Presupuestación · ${fechaLarga(d.generado)}`;
  const avisoHist = d.esHistorico ? " · FOTO HISTÓRICA: pasivo, compra emergente y avance de contratos reflejan el estatus ACTUAL de las facturas, no el de esa fecha" : "";
  const nota = `Fuente: SIGAF · disponibilidad FINAT (IMKK022) del ${fechaCorta(d.corte.fecha)} · generado el ${fechaCorta(d.generado)} ${d.generado.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}${avisoHist}`;

  // ---------- bloques de diseño ----------
  const base = (titulo, sub) => {
    const s = pptx.addSlide();
    if (img.contenido) s.background = { data: img.contenido }; else s.background = { color: "F3F4F2" };
    s.addText(titulo, { x: 0.45, y: 0.28, w: 9.6, h: 0.7, fontFace: FUENTE, fontSize: 30, bold: true, color: C.verde, margin: 0 });
    if (sub) s.addText(sub, { x: 0.47, y: 0.95, w: 9.6, h: 0.4, fontFace: FUENTE, fontSize: 15, bold: true, color: C.guinda, margin: 0 });
    s.addText(nota, { x: 2.6, y: 6.5, w: 10.3, h: 0.25, fontFace: FUENTE, fontSize: 8, color: C.gris, align: "right", margin: 0 });
    return s;
  };
  const tarjetas = (s, items, { y = 1.5, h = 1.05, x0 = 0.45, w = 12.45 } = {}) => {
    const gap = 0.18, cw = (w - gap * (items.length - 1)) / items.length;
    items.forEach((it, i) => {
      const x = x0 + i * (cw + gap);
      s.addShape(pptx.ShapeType.roundRect, { x, y, w: cw, h, fill: { color: C.blanco }, line: { color: "D5DDDA", width: 0.75 }, rectRadius: 0.08 });
      s.addShape(pptx.ShapeType.rect, { x, y: y + 0.12, w: 0.06, h: h - 0.24, fill: { color: it.color || C.verde }, line: { type: "none" } });
      s.addText(it.etiqueta, { x: x + 0.18, y: y + 0.08, w: cw - 0.26, h: 0.3, fontFace: FUENTE, fontSize: 10, color: C.gris, margin: 0 });
      s.addText(it.valor, { x: x + 0.18, y: y + 0.36, w: cw - 0.26, h: 0.42, fontFace: FUENTE, fontSize: it.chico ? 16 : 20, bold: true, color: it.colorValor || C.texto, margin: 0, fit: "shrink" });
      if (it.pie) s.addText(it.pie, { x: x + 0.18, y: y + h - 0.3, w: cw - 0.26, h: 0.24, fontFace: FUENTE, fontSize: 8.5, color: C.gris, margin: 0 });
    });
  };
  // Filas de avance: nombre · barra (100 % = importe máximo / enlace) · % · gastado de enlace
  const barras = (s, filas, { y = 2.75, hMax = 3.55, x = 0.45, w = 12.45, leyenda = "Gasto + devengo contra importe máximo de la unidad (incluye ampliaciones)" } = {}) => {
    if (!filas.length) { s.addText("Sin contratos con importe para mostrar.", { x, y, w, h: 0.4, fontFace: FUENTE, fontSize: 12, color: C.gris }); return; }
    const rh = Math.min(0.5, hMax / filas.length), wNom = 3.6, wBar = w - wNom - 3.3, xBar = x + wNom + 0.1;
    s.addText(leyenda, { x, y: y - 0.32, w, h: 0.26, fontFace: FUENTE, fontSize: 9, italic: true, color: C.gris, margin: 0 });
    filas.forEach((f, i) => {
      const yy = y + i * rh, bh = Math.min(0.26, rh * 0.55), yb = yy + (rh - bh) / 2;
      s.addText([{ text: corto(f.nombre, 42), options: { bold: true, color: C.texto, fontSize: 10.5 } }, ...(f.detalle ? [{ text: "\n" + corto(f.detalle, 74), options: { color: C.gris, fontSize: 8 } }] : [])],
        { x, y: yy, w: wNom, h: rh, fontFace: FUENTE, valign: "middle", margin: 0 });
      s.addShape(pptx.ShapeType.rect, { x: xBar, y: yb, w: wBar, h: bh, fill: { color: C.grisClaro }, line: { type: "none" } });
      if (!(f.enlace > 0.5)) {
        s.addText("Sin importe máximo de la unidad capturado en SIGAF", { x: xBar + 0.1, y: yb, w: wBar - 0.2, h: bh, fontFace: FUENTE, fontSize: 8.5, italic: true, color: C.gris, valign: "middle", margin: 0 });
        s.addText([{ text: $M(f.gasto), options: { bold: true, color: C.texto } }, { text: " gastado", options: { color: C.gris } }], { x: xBar + wBar + 0.85, y: yy, w: 2.3, h: rh, fontFace: FUENTE, fontSize: 10, valign: "middle", margin: 0 });
        return;
      }
      const a = f.enlace ? f.gasto / f.enlace : 0;
      const wf = Math.max(0.02, Math.min(1, a) * wBar);
      s.addShape(pptx.ShapeType.rect, { x: xBar, y: yb, w: wf, h: bh, fill: { color: colorAvance(a) }, line: { type: "none" } });
      if (a > 1.0001) s.addShape(pptx.ShapeType.rect, { x: xBar + wBar - 0.04, y: yb - 0.04, w: 0.04, h: bh + 0.08, fill: { color: C.texto }, line: { type: "none" } });
      s.addText(pct(a), { x: xBar + wBar + 0.08, y: yy, w: 0.75, h: rh, fontFace: FUENTE, fontSize: 13, bold: true, color: colorAvance(a), valign: "middle", margin: 0 });
      s.addText([{ text: $M(f.gasto), options: { bold: true, color: C.texto } }, { text: ` de ${$M(f.enlace)}`, options: { color: C.gris } }, ...(f.extra ? [{ text: "\n" + f.extra, options: { color: f.extraColor || C.gris, fontSize: 8 } }] : [])],
        { x: xBar + wBar + 0.85, y: yy, w: 2.3, h: rh, fontFace: FUENTE, fontSize: 10, valign: "middle", margin: 0 });
    });
  };
  const semaforoLeyenda = (s, y = 6.25) => {
    [["Menos de 80 %", C.ok], ["80 % a 100 %", C.amb], ["Rebasa el 100 %", C.mal]].forEach(([t, col], i) => {
      s.addShape(pptx.ShapeType.rect, { x: 2.6 + i * 1.9, y: y + 0.06, w: 0.16, h: 0.12, fill: { color: col }, line: { type: "none" } });
      s.addText(t, { x: 2.8 + i * 1.9, y, w: 1.6, h: 0.24, fontFace: FUENTE, fontSize: 8.5, color: C.gris, margin: 0 });
    });
  };
  const fila = (it, nombre, detalle) => ({ nombre, detalle, enlace: it.x.enlace, gasto: it.x.facDev, extra: it.x.sobrante < -0.5 && it.x.vig.n ? `proyección rebasa por ${$M(-it.x.sobrante)}` : it.x.saldo >= 0.5 ? `saldo ${$M(it.x.saldo)}` : "", extraColor: it.x.sobrante < -0.5 && it.x.vig.n ? C.mal : C.gris });
  const sumaX = (lista) => lista.reduce((t, { x }) => ({ enlace: t.enlace + x.enlace, gasto: t.gasto + x.facDev, saldo: t.saldo + x.saldo, sobrante: t.sobrante + (x.vig.n ? x.sobrante : 0), facturado: t.facturado + x.facturado, devengo: t.devengo + x.devengo }), { enlace: 0, gasto: 0, saldo: 0, sobrante: 0, facturado: 0, devengo: 0 });
  const vig = (c) => (c.vigencia_inicio && c.vigencia_fin ? `${fechaCorta(c.vigencia_inicio)} al ${fechaCorta(c.vigencia_fin)}` : "");
  const conImporte = (lista) => lista.filter(({ c, x }) => (c.vigencia_fin || "9999") >= `${ANIO}-01-01` && (x.enlace > 0.5 || x.facDev > 0.5));
  // Totales solo de contratos con importe máximo (los que no lo tienen se avisan aparte)
  const sumaConMax = (lista) => sumaX(lista.filter(({ x }) => x.enlace > 0.5));
  // Diapositiva de avance por contrato (Gabriel 9/12/2026: solo lo que se mueve).
  //   · Contratos VIGENTES al corte, ordenados por movimiento (gasto + devengo de los últimos 3 meses).
  //   · Hasta 10 renglones, cada vigente por separado.
  //   · Los concluidos en el año van en un solo renglón de resumen; los de años anteriores, en Pasivos.
  const mesCorte = Number(String(d.corte.fecha).slice(5, 7));
  const movimiento = (x) => { let s = 0; for (let m = Math.max(1, mesCorte - 2); m <= mesCorte; m++) s += num(x.mensual?.[m]) + num(x.devengoMes?.[m]); return s; };
  const resumenFila = (nombre, arr, detalle) => { const t = sumaX(arr), tm = sumaConMax(arr); return { nombre, detalle, enlace: tm.enlace, gasto: tm.enlace > 0.5 ? tm.gasto : t.gasto, mov: arr.reduce((s, { x }) => s + movimiento(x), 0), extra: "" }; };
  const conMov = (f, mov) => ({ ...f, mov, detalle: f.detalle + (mov > 0.5 ? ` · 3 meses: ${$M(mov)}` : " · sin mov. en 3 meses") });
  const numCorto = (n) => String(n || "").replace(/^050GYR[0-9]{3}/, "");
  const fCorta = (f) => (f ? `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}` : "");
  const avanceContratos = (titulo, sub, lista, { porProveedor = false } = {}) => {
    lista = conImporte(lista);
    const vigentes = lista.filter(({ c }) => (c.vigencia_fin || "9999") >= d.corte.fecha);
    const concluidos = lista.filter(({ c }) => (c.vigencia_fin || "9999") < d.corte.fecha);
    let filas;
    if (porProveedor) {
      const g = {}; for (const it of vigentes) (g[it.c.proveedores?.razon_social || "—"] ||= []).push(it);
      filas = Object.entries(g).map(([p, arr]) => { const t = sumaX(arr), mov = arr.reduce((s, { x }) => s + movimiento(x), 0);
        return conMov({ nombre: prov(p), detalle: arr.length > 1 ? `${arr.length} contratos` : numCorto(arr[0].c.numero_interno), enlace: t.enlace, gasto: t.gasto, extra: t.sobrante < -0.5 ? `proyección rebasa por ${$M(-t.sobrante)}` : t.saldo >= 0.5 ? `saldo ${$M(t.saldo)}` : "", extraColor: t.sobrante < -0.5 ? C.mal : C.gris }, mov); });
    } else filas = vigentes.map((it) => conMov(fila(it, prov(it.c.proveedores?.razon_social) || it.c.numero_interno, `${numCorto(it.c.numero_interno)} · ${it.c.vigencia_inicio ? fechaCorta(it.c.vigencia_inicio) + " al " : "vence "}${fechaCorta(it.c.vigencia_fin)}`), movimiento(it.x)));
    filas.sort((a, b) => b.mov - a.mov || b.gasto - a.gasto);
    let mostrar = filas;
    // Cada vigente en su renglón (Gabriel 9/12/2026: no resumir "otros"); solo si no caben se juntan, nombrándolos
    if (filas.length > 10) {
      const resto = filas.slice(9);
      mostrar = [...filas.slice(0, 9), { nombre: `Otros ${resto.length} vigentes`, detalle: resto.map((f) => corto(f.nombre, 18)).join(", "), enlace: resto.reduce((s, f) => s + (f.enlace > 0.5 ? f.enlace : 0), 0), gasto: resto.reduce((s, f) => s + (f.enlace > 0.5 ? f.gasto : 0), 0), extra: "" }];
    }
    if (concluidos.length) mostrar.push({ ...resumenFila(`Concluidos en ${ANIO} (${concluidos.length})`, concluidos, (() => { const l = concluidos.map(({ c }) => numCorto(c.numero_interno)); return l.length > 3 ? l.slice(0, 3).join(", ") + ` y ${l.length - 3} más` : l.join(", "); })()), extra: "ya terminaron", extraColor: C.gris });
    const t = sumaConMax(vigentes), sinMax = vigentes.filter(({ x }) => !(x.enlace > 0.5));
    const s = base(titulo, sub);
    tarjetas(s, [
      { etiqueta: `Importe máximo HGZ 2 · ${vigentes.length} vigente(s)`, valor: $0(t.enlace) },
      { etiqueta: "Facturado", valor: $0(t.facturado) },
      { etiqueta: "Devengo sin factura", valor: $0(t.devengo) },
      { etiqueta: "Avance de los vigentes", valor: pct(t.enlace ? t.gasto / t.enlace : 0), colorValor: colorAvance(t.enlace ? t.gasto / t.enlace : 0), pie: t.sobrante < -0.5 ? `Proyección al cierre rebasa por ${$0(-t.sobrante)}` : `Saldo ${$0(t.saldo)}` },
    ], { y: 1.45, h: 0.95 });
    barras(s, mostrar, { y: 2.85, hMax: 2.95, leyenda: "Vigentes ordenados por movimiento de los últimos 3 meses · gasto + devengo contra importe máximo de la unidad" + (sinMax.length ? ` · ${sinMax.length} sin importe máximo en SIGAF` : "") });
    semaforoLeyenda(s);
    return t;
  };

  // Tabla por contrato, como el "Avance de contratos" en Excel de la oficina (Gabriel 9/12/2026):
  // cada contrato en su renglón (sin agrupar ni "otros"), con máximo, ampliación, enlace, facturado, devengo, apoyos, saldo y avance.
  const tablaContratos = (titulo, sub, lista, { notaExtra = "" } = {}) => {
    lista = [...lista].sort((a, b) => String(a.c.partidas?.cuenta_finat).localeCompare(String(b.c.partidas?.cuenta_finat)) || b.x.enlace - a.x.enlace);
    const t = sumaX(lista), conMax = sumaConMax(lista), ap = lista.reduce((s2, { x }) => s2 + num(x.apoyoGasto) + num(x.apoyoDevengo), 0);
    const s = base(titulo, sub);
    tarjetas(s, [
      { etiqueta: `Enlace HGZ 2 · ${lista.length} contrato(s)`, valor: $0(t.enlace) },
      { etiqueta: "Facturado", valor: $0(t.facturado) },
      { etiqueta: "Devengo sin factura", valor: $0(t.devengo) },
      { etiqueta: `Avance · saldo ${$0(t.saldo)}`, valor: pct(conMax.enlace ? conMax.gasto / conMax.enlace : 0), colorValor: colorAvance(conMax.enlace ? conMax.gasto / conMax.enlace : 0) },
    ], { y: 1.4, h: 0.8 });
    const h = (tx, al) => ({ text: tx, options: { bold: true, color: C.blanco, fill: { color: C.verde }, align: al || "right", valign: "middle", fontSize: 7.5 } });
    const rows = [[h("Cuenta", "left"), h("Contrato", "left"), h("Proveedor · servicio", "left"), h("Vigencia", "center"), h("Máx. HGZ 2"), h("Amp./Red."), h("Enlace"), h("Facturado"), h("Devengo"), h("Apoyos"), h("Total gasto"), h("Saldo"), h("Avance", "center")]];
    const n = (v, o = {}) => ({ text: Math.abs(num(v)) < 0.5 ? "—" : $0(v), options: { align: "right", ...o } });
    for (const { c, x } of lista) {
      const a = x.enlace ? x.facDev / x.enlace : 0, sinMax = !(x.enlace > 0.5);
      const serv = corto(c.concepto || c.adquisicion_servicio || c.partidas?.nombre || "", 44);
      rows.push([
        c.partidas?.cuenta_finat || "",
        { text: [{ text: c.numero_interno, options: { bold: true } }, ...(c.numero_alterno ? [{ text: "\n" + numCorto(c.numero_alterno), options: { fontSize: 6, color: C.gris } }] : [])] },
        { text: [{ text: corto(prov(c.proveedores?.razon_social), 34), options: { bold: true } }, ...(serv ? [{ text: "\n" + serv, options: { fontSize: 6, color: C.gris } }] : [])] },
        { text: `${fCorta(c.vigencia_inicio)}\n${fCorta(c.vigencia_fin)}`, options: { align: "center", fontSize: 6.5 } },
        n(x.baseU), n(x.amp, { color: x.amp < -0.5 ? C.mal : C.texto }), n(x.enlace, { bold: true }), n(x.facturado), n(x.devengo), n(num(x.apoyoGasto) + num(x.apoyoDevengo)), n(x.facDev, { bold: true }),
        n(x.saldo, { bold: x.saldo < -0.5, color: x.saldo < -0.5 ? C.mal : C.texto }),
        { text: sinMax ? "s/máx." : pct(a), options: { align: "center", bold: true, color: sinMax ? C.gris : C.blanco, fill: { color: sinMax ? C.blanco : colorAvance(a) } } },
      ]);
    }
    const tf = (o = {}) => ({ bold: true, fill: { color: "DCEBE6" }, ...o });
    rows.push([{ text: "TOTAL", options: tf({ colspan: 4 }) }, n(lista.reduce((s2, { x }) => s2 + x.baseU, 0), tf()), n(lista.reduce((s2, { x }) => s2 + x.amp, 0), tf()), n(t.enlace, tf()), n(t.facturado, tf()), n(t.devengo, tf()), n(ap, tf()), n(t.gasto, tf()), n(t.saldo, tf({ color: t.saldo < -0.5 ? C.mal : C.texto })),
      { text: pct(conMax.enlace ? conMax.gasto / conMax.enlace : 0), options: tf({ align: "center" }) }]);
    const rh = Math.min(0.3, 3.42 / rows.length);
    s.addTable(rows, { x: 0.45, y: 2.3, w: 12.45, colW: [0.72, 0.95, 2.5, 0.8, 0.92, 0.78, 0.92, 0.92, 0.82, 0.72, 0.92, 0.88, 0.6], fontFace: FUENTE, fontSize: rows.length > 14 ? 7 : 7.5, color: C.texto, border: { type: "solid", pt: 0.5, color: "D5DDDA" }, fill: { color: C.blanco }, rowH: rh, margin: 0.03, valign: "middle" });
    s.addText(`Enlace = máximo HGZ 2 + ampliación/reducción. Total gasto = facturado + devengo; los apoyos a otras unidades ya van incluidos.${notaExtra}`, { x: 2.6, y: 6.27, w: 10.3, h: 0.2, fontFace: FUENTE, fontSize: 7.5, italic: true, color: C.gris, align: "right", margin: 0 });
  };

  const porCuenta = (ctas) => d.contratos.filter(({ c }) => ctas.includes(c.partidas?.cuenta_finat));
  const capitulo = (n) => d.contratos.filter(({ c }) => c.partidas?.capitulos?.nombre === n);

  // ================= 1. Portada =================
  {
    const s = pptx.addSlide();
    if (img.portada) s.background = { data: img.portada }; else s.background = { color: C.verdeOsc };
    s.addText("COMITÉ DE PRESUPUESTACIÓN", { x: 2.64, y: 1.4, w: 10.2, h: 1.0, fontFace: FUENTE, fit: "shrink", fontSize: 40, bold: true, color: C.blanco, align: "center", margin: 0 });
    s.addText(fechaLarga(d.generado), { x: 1.0, y: 3.85, w: 11.3, h: 0.5, fontFace: FUENTE, fontSize: 24, color: C.blanco, align: "center", margin: 0 });
    s.addText("Hospital General de Zona No. 2 · Departamento de Finanzas", { x: 1.0, y: 4.4, w: 11.3, h: 0.4, fontFace: FUENTE, fontSize: 15, color: "D9C48F", align: "center", margin: 0 });
    s.addText(`Cifras de SIGAF con disponibilidad FINAT al ${fechaLarga(d.corte.fecha)}${d.esHistorico ? " · FOTO HISTÓRICA" : ""}`, { x: 1.0, y: 4.85, w: 11.3, h: 0.35, fontFace: FUENTE, fontSize: 11, color: "C9D6D2", align: "center", margin: 0 });
  }

  // ================= 2. Resumen ejecutivo =================
  // Totales de TODAS las cuentas, iguales a la dispo del día (Gabriel 9/12/2026), con el importe de personal (511) aparte.
  const k = d.corte;
  const op = d.operacion || k;
  const per = d.personal || { presupuesto: 0, gasto: 0, comprometido: 0, precomprometido: 0, disponible: 0, variacion: 0 };
  const vt = d.variacion.reduce((t, v) => t + v.variacion, 0);
  // Pasivo 2025 sin compra emergente (Gabriel 9/12/2026): integrales, área médica y subrogados
  const pasivos = d.pasivo2025.filter((r) => r.cap !== "Compra Emergente" && r.bloque !== BLOQUE_CE);
  const sinPer = { presupuesto: k.presupuesto - per.presupuesto, gasto: k.gasto - per.gasto, disponible: k.disponible - per.disponible };
  const avSin = sinPer.presupuesto ? sinPer.gasto / sinPer.presupuesto : 0;
  {
    const s = base("RESUMEN EJECUTIVO", `Presupuesto ${ANIO} · HGZ No. 2 al ${fechaLarga(k.fecha)}`);
    const avOp = op.presupuesto ? op.gasto / op.presupuesto : 0;
    tarjetas(s, [
      { etiqueta: "Presupuesto modificado", valor: $0(k.presupuesto), pie: `incluye personal (511) ${$M(per.presupuesto)}` },
      { etiqueta: "Gasto", valor: $0(k.gasto), pie: `sin personal ${$M(sinPer.gasto)} · ${pct(avSin)} ejercido` },
      { etiqueta: "Comprometido y precomprometido", valor: $0(k.comprometido + k.precomprometido) },
      { etiqueta: "Disponible", valor: $0(k.disponible), colorValor: k.disponible < -0.5 ? C.mal : C.verde, pie: `personal ${$M(per.disponible)} · resto ${$M(sinPer.disponible)}` },
      { etiqueta: `Variación desde el ${fechaCorta(d.comparativo.fecha)}`, valor: $0(vt), colorValor: vt < -0.5 ? C.mal : C.verde, pie: Math.abs(per.variacion) >= 0.5 ? `personal ${$M(per.variacion)} · resto ${$M(vt - per.variacion)}` : "sin cambios en personal" },
    ], { y: 1.45, h: 1.0 });

    const vivos = conImporte(d.contratos).filter(({ c }) => (c.vigencia_fin || "9999") >= k.fecha);
    const conMax = vivos.filter(({ x }) => x.enlace > 0.5);
    // ---- Lo positivo ----
    const pos = [];
    const pasPend = pasivos.reduce((t, r) => t + r.pendiente, 0), pasTot = pasivos.reduce((t, r) => t + r.importe, 0);
    if (pasTot > 0.5 && pasPend / pasTot <= 0.1) pos.push({ t: `Pasivo 2025 pagado al ${pct((pasTot - pasPend) / pasTot)}`, d: `Integrales, área médica y subrogados: ${$0(pasTot - pasPend)} de ${$0(pasTot)}; quedan ${$0(pasPend)}` });
    if (avOp >= 0.85) pos.push({ t: `Cuentas de operación de la cédula ejercidas al ${pct(avOp)}`, d: `${$0(op.gasto)} de ${$0(op.presupuesto)} (sin personal ni bienes muebles)` });
    if (vt > 0.5) { const top = d.variacion.filter((v) => v.variacion > 0.5 && !v.personal).slice(0, 2).map((v) => `${v.bloque.replace(/^TOTAL\s+/i, "").toLowerCase()} ${$M(v.variacion)}`).join(", "); pos.push({ t: `El presupuesto creció ${$0(vt)} desde el ${fechaCorta(d.comparativo.fecha)}`, d: top ? `Principalmente ${top}` : "" }); }
    const sanos = conMax.filter(({ x }) => x.avance <= 1.0001 && !(x.vig.n && x.sobrante < -0.5));
    if (conMax.length) pos.push({ t: `${sanos.length} de ${conMax.length} contratos vigentes alcanzan al cierre`, d: "Sin rebasar su importe máximo ni con proyección en contra" });
    if (!d.negativos.length) pos.push({ t: "Ninguna cuenta de la cédula con disponible negativo", d: `Corte FINAT del ${fechaCorta(k.fecha)}` });
    const ceBien = d.compraEmergente.filter((r) => r.modo !== "vacio" && r.presupuesto > 0.5 && r.total / r.presupuesto <= 1.0001);
    if (ceBien.length) pos.push({ t: `Compra emergente: ${ceBien.length} de ${d.compraEmergente.length} cuentas dentro de su presupuesto`, d: ceBien.slice(0, 3).map((r) => `${corto(r.nombre, 24)} ${pct(r.total / r.presupuesto)}`).join(" · ") });
    // ---- Puntos de atención ----
    const at = [];
    const rebasan = conMax.filter(({ x }) => x.avance > 1.0001).sort((a, b) => b.x.avance - a.x.avance);
    if (rebasan.length) at.push({ c: C.mal, t: `${rebasan.length} contrato(s) vigentes rebasan su importe máximo`, d: rebasan.slice(0, 3).map(({ c, x }) => `${corto(prov(c.proveedores?.razon_social), 26)} ${pct(x.avance)}`).join(" · ") });
    const faltan = conMax.filter(({ x }) => x.vig.n && x.sobrante < -0.5 && x.avance <= 1.0001).sort((a, b) => a.x.sobrante - b.x.sobrante);
    if (faltan.length) at.push({ c: C.amb, t: `${faltan.length} contrato(s) no alcanzan al cierre (faltan ${$0(-faltan.reduce((t, { x }) => t + x.sobrante, 0))})`, d: faltan.slice(0, 3).map(({ c, x }) => `${corto(prov(c.proveedores?.razon_social), 26)} ${$M(-x.sobrante)}`).join(" · ") });
    const ceRebasa = d.compraEmergente.filter((r) => r.modo !== "vacio" && r.presupuesto > 0.5 && r.total / r.presupuesto > 1.0001);
    if (ceRebasa.length) at.push({ c: C.amb, t: `Compra emergente: ${ceRebasa.length} cuenta(s) arriba de su presupuesto`, d: ceRebasa.slice(0, 3).map((r) => `${corto(r.nombre, 24)} ${pct(r.total / r.presupuesto)}`).join(" · ") });
    const smiRebasa = Object.values(d.cedula || {}).filter((r) => NOMBRES_INTEGRALES[r.cuenta] && r.presupuesto > 0.5 && r.total / r.presupuesto > 1.0001);
    if (smiRebasa.length) at.push({ c: C.amb, t: `Integrales: ${smiRebasa.length} servicio(s) con gasto devengado arriba del presupuesto`, d: smiRebasa.slice(0, 3).map((r) => `${corto(NOMBRES_INTEGRALES[r.cuenta], 26)} ${pct(r.total / r.presupuesto)}`).join(" · ") });
    if (pasPend > 0.5) at.push({ c: C.amb, t: `Pasivo 2025 por pagar: ${$0(pasPend)}`, d: pasivos.filter((r) => r.pendiente > 0.5).slice(0, 3).map((r) => `${r.cuenta} ${$M(r.pendiente)} (${r.estatus?.texto || "en trámite"})`).join(" · ") });
    if (d.negativos.length) at.push({ c: C.mal, t: `${d.negativos.length} cuenta(s) con disponible negativo`, d: d.negativos.slice(0, 3).map((n) => `${n.cuenta} ${$M(n.disponible)}`).join(" · ") });
    const vence = vivos.filter(({ c, x }) => x.diasVence != null && x.diasVence >= 0 && x.diasVence <= 30 && c.vigencia_fin < `${ANIO}-12-31`);
    if (vence.length) at.push({ c: C.gris, t: `${vence.length} contrato(s) vencen antes del cierre`, d: vence.slice(0, 3).map(({ c }) => `${corto(prov(c.proveedores?.razon_social), 22)} ${fechaCorta(c.vigencia_fin)}`).join(" · ") });

    const columna = (x, titulo, color, items, icono) => {
      s.addShape(pptx.ShapeType.roundRect, { x, y: 2.65, w: 6.1, h: 3.2, fill: { color: C.blanco }, line: { color: "D5DDDA", width: 0.75 }, rectRadius: 0.08 });
      s.addShape(pptx.ShapeType.rect, { x, y: 2.65, w: 6.1, h: 0.42, fill: { color }, line: { type: "none" } });
      s.addText(titulo, { x: x + 0.18, y: 2.65, w: 5.8, h: 0.42, fontFace: FUENTE, fontSize: 13, bold: true, color: C.blanco, valign: "middle", margin: 0 });
      const lista = items.slice(0, 5), rh = Math.min(0.54, 2.65 / Math.max(1, lista.length));
      lista.forEach((p, i) => {
        const y = 3.17 + i * rh;
        s.addText(icono, { x: x + 0.15, y, w: 0.3, h: 0.28, fontFace: FUENTE, fontSize: 12, bold: true, color: p.c || color, margin: 0 });
        s.addText([{ text: p.t, options: { bold: true, color: C.texto, fontSize: 11 } }, ...(p.d ? [{ text: "\n" + corto(p.d, 88), options: { color: C.gris, fontSize: 8.5 } }] : [])], { x: x + 0.45, y, w: 5.5, h: rh, fontFace: FUENTE, valign: "top", margin: 0 });
      });
      if (!lista.length) s.addText("Sin puntos que destacar.", { x: x + 0.45, y: 3.2, w: 5.5, h: 0.3, fontFace: FUENTE, fontSize: 11, color: C.gris, margin: 0 });
    };
    columna(0.45, "Lo positivo", C.ok, pos, "✓");
    columna(6.8, "Puntos de atención", C.guinda, at, "!");
  }

  // ================= 3. Presupuesto 2026 =================
  {
    const s = base(`PRESUPUESTO ${ANIO}`, "Disponibilidad presupuestal · HGZ No. 2");
    tarjetas(s, [
      { etiqueta: "Presupuesto modificado", valor: $0(k.presupuesto), pie: `personal ${$M(per.presupuesto)} · resto de cuentas ${$M(sinPer.presupuesto)}` },
      { etiqueta: `Variación desde el ${fechaCorta(d.comparativo.fecha)}`, valor: $0(vt), colorValor: vt < -0.5 ? C.mal : C.verde, pie: Math.abs(per.variacion) >= 0.5 ? `personal ${$M(per.variacion)} · resto ${$M(vt - per.variacion)}` : "" },
      { etiqueta: "Gasto", valor: $0(k.gasto), pie: `sin personal ${$0(sinPer.gasto)} (${pct(avSin)}) · disponible ${$0(k.disponible)}` },
    ], { y: 1.45, h: 0.95, w: 12.45 });
    // Evolución: último corte de dispo de cada mes, todas las cuentas; personal y resto apilados
    const ev = d.evolucion || [];
    const etq = ev.map((e) => `${MESES[Number(e.fecha.slice(5, 7))]} ${e.fecha.slice(8)}`);
    const maxV = ev.length ? Math.max(...ev.map((e) => e.presupuesto)) : 0;
    s.addChart(pptx.ChartType.bar, [
      { name: "Personal (511)", labels: etq, values: ev.map((e) => Math.round(num(e.personal))) },
      { name: "Resto de cuentas", labels: etq, values: ev.map((e) => Math.round(e.presupuesto - num(e.personal))) },
    ], { x: 0.45, y: 2.5, w: 6.75, h: 3.85, barDir: "col", barGrouping: "stacked", chartColors: ["9AA9A5", C.verde], showLegend: true, legendPos: "b", legendFontSize: 9, legendFontFace: FUENTE,
        showValue: true, dataLabelFontSize: 8, dataLabelFormatCode: '#,##0.0,,"M"', dataLabelColor: C.blanco,
        catAxisLabelFontSize: 9, catAxisLabelFontFace: FUENTE, valAxisLabelFontSize: 8, valAxisLabelFormatCode: '#,##0,,"M"',
        valAxisMinVal: 0, valAxisMaxVal: Math.ceil((maxV * 1.05) / 1e8) * 1e8,
        valGridLine: { color: "E3E7E5", size: 0.5 }, catGridLine: { style: "none" },
        showTitle: true, title: "Presupuesto al cierre de cada mes (millones)", titleFontSize: 11, titleFontFace: FUENTE, titleColor: C.texto, barGapWidthPct: 45 });
    const vs = d.variacion.filter((v) => Math.abs(v.variacion) >= 0.5);
    const rows = [[{ text: "Bloque de la cédula", options: { bold: true, color: C.blanco, fill: { color: C.verde } } }, { text: "Variación", options: { bold: true, color: C.blanco, fill: { color: C.verde }, align: "right" } }]];
    for (const v of vs.slice(0, 9)) rows.push([{ text: corto(v.bloque.replace(/^TOTAL\s+/i, ""), 34) }, { text: $0(v.variacion), options: { align: "right", color: v.variacion < 0 ? C.mal : C.verde, bold: true } }]);
    rows.push([{ text: "Variación neta", options: { bold: true, fill: { color: "DCEBE6" } } }, { text: $0(vt), options: { bold: true, align: "right", fill: { color: "DCEBE6" }, color: vt < 0 ? C.mal : C.verde } }]);
    s.addText(`Cambios al presupuesto del ${fechaCorta(d.comparativo.fecha)} al ${fechaCorta(k.fecha)}`, { x: 7.45, y: 2.55, w: 5.45, h: 0.3, fontFace: FUENTE, fontSize: 11, bold: true, color: C.texto, margin: 0 });
    s.addTable(rows, { x: 7.45, y: 2.9, w: 5.45, colW: [3.65, 1.8], fontFace: FUENTE, fontSize: 10, color: C.texto, border: { type: "solid", pt: 0.5, color: "D5DDDA" }, fill: { color: C.blanco }, rowH: 0.3, margin: 0.05 });
    if (!vs.length) s.addText("Sin cambios al presupuesto en el periodo.", { x: 7.45, y: 3.3, w: 5.4, h: 0.3, fontFace: FUENTE, fontSize: 10, color: C.gris });
  }

  // ================= 4. Pasivos 2025 =================
  {
    // Por capítulo: integrales, área médica y subrogados; sin compra emergente (Gabriel 9/12/2026)
    const s = base("PASIVOS 2025", "Integrales, área médica y subrogados · facturas del ejercicio anterior");
    const tot = pasivos.reduce((t, r) => ({ importe: t.importe + r.importe, pagado: t.pagado + r.pagado, pendiente: t.pendiente + r.pendiente }), { importe: 0, pagado: 0, pendiente: 0 });
    tarjetas(s, [
      { etiqueta: "Total de pasivo 2025", valor: $0(tot.importe) },
      { etiqueta: "Pagado", valor: $0(tot.pagado) },
      { etiqueta: "Pendiente de pago", valor: $0(tot.pendiente), colorValor: tot.pendiente > 0.5 ? C.amb : C.verde, pie: (() => { const p = pasivos.flatMap((r) => r.pend || []); const cc = p.filter((x) => x.cr).length; return p.length ? `${p.length} factura(s): ${cc} con CR, ${p.length - cc} sin CR` : ""; })() },
      { etiqueta: "Avance de pago", valor: pct(tot.importe ? tot.pagado / tot.importe : 0), colorValor: C.verde },
    ], { y: 1.45, h: 0.95 });
    const GRUPOS = [["Integrales", "Servicios médicos integrales"], ["Area Medica Ctas", "Área médica"], ["Capitulo De Subrogados", "Servicios médicos subrogados"]];
    const grupo = (cap) => pasivos.filter((r) => r.cap === cap).sort((a, b) => b.pendiente - a.pendiente || b.importe - a.importe);
    const otros = pasivos.filter((r) => !GRUPOS.some(([g]) => g === r.cap));
    const tabla = (x, y, titulo, rs) => {
      if (!rs.length) return y;
      const t = rs.reduce((o, r) => ({ importe: o.importe + r.importe, pendiente: o.pendiente + r.pendiente }), { importe: 0, pendiente: 0 });
      const h = (tx, al) => ({ text: tx, options: { bold: true, color: C.texto, fill: { color: "DCEBE6" }, align: al || "left", fontSize: 8 } });
      const rows = [
        [{ text: `${titulo.toUpperCase()}   ${$0(t.importe)}${t.pendiente > 0.5 ? ` · pendiente ${$0(t.pendiente)}` : " · pagado"}`, options: { colspan: 5, bold: true, color: C.blanco, fill: { color: C.verde }, fontSize: 9.5 } }],
        [h("Cuenta"), h("Servicio"), h("Importe", "right"), h("Pendiente", "right"), h("Estatus", "center")],
      ];
      for (const r of rs) {
        const est = r.estatus?.texto || (r.pendiente <= 0.5 ? "PAGADO" : "EN TRÁMITE"), tono = r.estatus?.tono || (r.pendiente <= 0.5 ? "ok" : "amb");
        rows.push([r.cuenta, corto(NOMBRES_INTEGRALES[r.cuenta] || r.nombre, 30), { text: $0(r.importe), options: { align: "right" } },
          { text: r.pendiente > 0.5 ? $0(r.pendiente) : "—", options: { align: "right", bold: r.pendiente > 0.5, color: r.pendiente > 0.5 ? C.mal : C.gris } },
          { text: est, options: { align: "center", bold: true, fontSize: 7, color: C[tono] } }]);
      }
      const rh = 0.25;
      s.addTable(rows, { x, y, w: 6.1, colW: [0.85, 2.3, 1.05, 0.9, 1.0], fontFace: FUENTE, fontSize: 8.5, color: C.texto, border: { type: "solid", pt: 0.5, color: "D5DDDA" }, fill: { color: C.blanco }, rowH: rh, margin: 0.04, valign: "middle" });
      return y + rows.length * rh + 0.15;
    };
    tabla(0.45, 2.6, GRUPOS[0][1], grupo(GRUPOS[0][0]));
    let y2 = tabla(6.8, 2.6, GRUPOS[1][1], grupo(GRUPOS[1][0]));
    y2 = tabla(6.8, y2, GRUPOS[2][1], grupo(GRUPOS[2][0]));
    if (otros.length) tabla(6.8, y2, "Otras cuentas", otros);
  }

  // ================= 5. Servicios médicos integrales =================
  {
    // Como en la cédula: presupuesto de la cuenta (dispo) contra gasto devengado (pasivo + facturas 2026 + devengo).
    // No se usa el importe máximo de los contratos: varios integrales no lo tienen capturado en SIGAF.
    const ctas = [...new Set(capitulo("Integrales").map(({ c }) => c.partidas?.cuenta_finat).filter(Boolean))];
    const provDe = (cta) => [...new Set(conImporte(capitulo("Integrales")).filter(({ c }) => c.partidas?.cuenta_finat === cta).map(({ c }) => prov(c.proveedores?.razon_social)))].join(", ");
    const rs = ctas.map((cta) => d.cedula?.[cta]).filter((r) => r && (r.presupuesto > 0.5 || r.total > 0.5));
    const filas = rs.map((r) => ({ nombre: NOMBRES_INTEGRALES[r.cuenta] || corto(r.nombre, 40), detalle: `${r.cuenta}${provDe(r.cuenta) ? " · " + provDe(r.cuenta) : ""}`, enlace: r.presupuesto, gasto: r.total,
      extra: r.pasivo > 0.5 ? `incluye pasivo ${$M(r.pasivo)} · disp. ${$M(r.disponible)}` : `disponible ${$M(r.disponible)}`, extraColor: r.disponible < -0.5 ? C.mal : C.gris })).sort((a, b) => b.enlace - a.enlace);
    const t = rs.reduce((o, r) => ({ ppto: o.ppto + r.presupuesto, pasivo: o.pasivo + r.pasivo, dev: o.dev + r.devengado, total: o.total + r.total }), { ppto: 0, pasivo: 0, dev: 0, total: 0 });
    const s = base("AVANCE DE GASTO", "Servicios Médicos Integrales (SMI)");
    tarjetas(s, [
      { etiqueta: "Presupuesto asignado a la unidad", valor: $0(t.ppto) },
      { etiqueta: "Pasivo 2025 (cargado a 2026)", valor: $0(t.pasivo) },
      { etiqueta: "Gasto devengado 2026", valor: $0(t.dev) },
      { etiqueta: "Avance del gasto devengado", valor: pct(t.ppto ? t.total / t.ppto : 0), colorValor: colorAvance(t.ppto ? t.total / t.ppto : 0) },
    ], { y: 1.45, h: 0.95 });
    barras(s, filas.slice(0, 9), { y: 2.85, hMax: 2.95, leyenda: "Por servicio: gasto devengado (pasivo + 2026) contra presupuesto de la cuenta, como en la cédula" });
    semaforoLeyenda(s);
  }

  // ================= 6. Área médica =================
  avanceContratos("AVANCE DE GASTO", "Servicios de área médica · Material de osteosíntesis y endoprótesis", porCuenta(["51251019"]));
  avanceContratos("AVANCE DE GASTO", "Servicios de área médica · Víveres", porCuenta(["51221001"]));
  avanceContratos("AVANCE DE GASTO", "Servicios de área médica · Fórmulas magistrales y órtesis y prótesis", porCuenta(["51251006", "51251018"]));

  // ================= 7. Subrogados =================
  const ctaTras = ["52411011", "52411024"];
  {
    const subr = conImporte(capitulo("Capitulo De Subrogados").filter(({ c }) => !ctaTras.includes(c.partidas?.cuenta_finat)));
    tablaContratos("AVANCE DE CONTRATO Y GASTO", "Servicios médicos subrogados · contratos vigentes", subr.filter(({ c }) => (c.vigencia_fin || "9999") >= d.corte.fecha));
    const concl = subr.filter(({ c }) => (c.vigencia_fin || "9999") < d.corte.fecha);
    if (concl.length) tablaContratos("AVANCE DE CONTRATO Y GASTO", `Servicios médicos subrogados · concluidos en ${ANIO}`, concl);
  }
  avanceContratos("AVANCE DE CONTRATO Y GASTO", "Traslado de pacientes en autobús", porCuenta(["52411011"]));

  // ================= 8. Compra emergente =================
  {
    const s = base("COMPRA EMERGENTE", "Consumo de bienes · cuentas 42");
    const rs = d.compraEmergente;
    const t = rs.reduce((a, r) => { for (const k2 of ["presupuesto", "gasto", "disponible", "pasivo", "devengado", "total", "cxp"]) a[k2] += r[k2]; return a; }, { presupuesto: 0, gasto: 0, disponible: 0, pasivo: 0, devengado: 0, total: 0, cxp: 0 });
    tarjetas(s, [
      { etiqueta: "Presupuesto", valor: $0(t.presupuesto) },
      { etiqueta: "Gasto devengado (pasivo + 2026)", valor: $0(t.total) },
      { etiqueta: "Avance del gasto devengado", valor: pct(t.presupuesto ? t.total / t.presupuesto : 0), colorValor: colorAvance(t.presupuesto ? t.total / t.presupuesto : 0) },
      { etiqueta: "Cuentas por pagar", valor: $0(t.cxp) },
    ], { y: 1.45, h: 0.95 });
    const h = (x, al) => ({ text: x, options: { bold: true, color: C.blanco, fill: { color: C.verde }, align: al || "right", valign: "middle" } });
    const rows = [[h("Cuenta", "left"), h("Presupuesto"), h("Gasto"), h("Disponible"), h("Pasivo"), h("Devengado 2026"), h("Total gasto"), h("Avance", "center"), h("Por pagar")]];
    const n = (v, o = {}) => ({ text: $0(v), options: { align: "right", ...o } });
    for (const r of rs) {
      const a = r.presupuesto ? r.total / r.presupuesto : 0;
      rows.push([corto(r.nombre, 30), n(r.presupuesto), n(r.gasto), n(r.disponible), n(r.pasivo), n(r.devengado), n(r.total, { bold: true }), { text: r.modo === "vacio" ? "—" : pct(a), options: { align: "center", bold: true, color: r.modo === "vacio" ? C.gris : colorAvance(a) } }, n(r.cxp)]);
    }
    rows.push([{ text: "TOTAL", options: { bold: true, fill: { color: "DCEBE6" } } }, ...["presupuesto", "gasto", "disponible", "pasivo", "devengado", "total"].map((k2) => n(t[k2], { bold: true, fill: { color: "DCEBE6" } })),
      { text: pct(t.presupuesto ? t.total / t.presupuesto : 0), options: { align: "center", bold: true, fill: { color: "DCEBE6" } } }, n(t.cxp, { bold: true, fill: { color: "DCEBE6" } })]);
    const rh = Math.min(0.26, 3.2 / rows.length);
    s.addTable(rows, { x: 0.45, y: 2.55, w: 12.45, colW: [2.55, 1.3, 1.3, 1.15, 1.15, 1.35, 1.35, 0.9, 1.4], fontFace: FUENTE, fontSize: rows.length > 13 ? 7.5 : 9, color: C.texto, border: { type: "solid", pt: 0.5, color: "D5DDDA" }, fill: { color: C.blanco }, rowH: rh, margin: 0.03 });
    if (!rs.length) s.addText(`No se encontró el bloque "${BLOQUE_CE}" en la cédula de SIGAF.`, { x: 0.45, y: 3, w: 12, h: 0.4, fontFace: FUENTE, fontSize: 12, color: C.mal });
  }

  // ================= 9. Viáticos nacionales =================
  {
    const v = d.viaticos;
    const s = base(`${v.cuenta} VIÁTICOS NACIONALES`, "Gasto mensual y proyección al cierre");
    const mesCorte = Number(String(k.fecha).slice(5, 7));
    const cerrados = v.meses.slice(1, mesCorte).filter((x) => x > 0.5);
    const prom = cerrados.length ? cerrados.reduce((a, b) => a + b, 0) / cerrados.length : 0;
    const proy = Array(13).fill(0); for (let m = mesCorte; m <= 12; m++) proy[m] = Math.max(0, prom - (m === mesCorte ? v.meses[m] : 0));
    const totalProy = proy.reduce((a, b) => a + b, 0);
    const cierre = v.gasto + totalProy;
    const nec = v.presupuesto - cierre;
    tarjetas(s, [
      { etiqueta: "Presupuesto modificado", valor: $0(v.presupuesto) },
      { etiqueta: "Gasto registrado", valor: $0(v.gasto) },
      { etiqueta: mesCorte >= 12 ? `Proyección resto de diciembre (prom. ${$M(prom)}/mes)` : `Proyección ${MESES[mesCorte]}–Dic (prom. ${$M(prom)}/mes)`, valor: $0(totalProy), chico: true },
      { etiqueta: nec < -0.5 ? "Necesidad al cierre" : "Sobrante al cierre", valor: $0(nec), colorValor: nec < -0.5 ? C.mal : C.verde },
    ], { y: 1.45, h: 0.95 });
    const meses = Array.from({ length: 12 }, (_, i) => MESES[i + 1]);
    s.addChart(pptx.ChartType.bar, [
      { name: "Gasto", labels: meses, values: v.meses.slice(1).map((x) => Math.round(x)) },
      { name: "Proyección", labels: meses, values: proy.slice(1).map((x) => Math.round(x)) },
    ], { x: 2.2, y: 2.5, w: 10.7, h: 3.85, barDir: "col", barGrouping: "stacked", chartColors: [C.verde, "C58B1B"], showLegend: true, legendPos: "t", legendFontSize: 9, legendFontFace: FUENTE,
      showValue: true, dataLabelFontSize: 8, dataLabelFormatCode: '#,##0;;;', dataLabelColor: C.blanco, catAxisLabelFontSize: 10, catAxisLabelFontFace: FUENTE, valAxisLabelFontSize: 8, valAxisLabelFormatCode: '#,##0', valGridLine: { color: "E3E7E5", size: 0.5 }, barGapWidthPct: 50 });
  }

  // ================= 10. Cierre =================
  {
    const s = pptx.addSlide();
    if (img.seccion) s.background = { data: img.seccion }; else s.background = { color: C.verdeOsc };
    s.addText("GRACIAS POR SU ATENCIÓN", { x: 5.6, y: 2.75, w: 7.2, h: 0.9, fontFace: FUENTE, fontSize: 28, fit: "shrink", bold: true, color: C.blanco, align: "center", margin: 0 });
    s.addText("Departamento de Finanzas · HGZ No. 2", { x: 5.6, y: 3.95, w: 7.2, h: 0.4, fontFace: FUENTE, fontSize: 14, color: "D9C48F", align: "center", margin: 0 });
  }
  return pptx;
}

// Imágenes de la plantilla (public/presentacion) que usa la presentación
export const IMAGENES = { portada: "fondo-portada.jpg", contenido: "fondo-contenido.jpg", seccion: "fondo-seccion.jpg" };
