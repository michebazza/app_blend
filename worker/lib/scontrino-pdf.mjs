// PDF dello scontrino per stampante termica da 80 mm, scritto a mano senza librerie
// (il server di Cloudflare non ha moduli esterni). Una sola pagina, alta quanto serve.
// Caratteri Helvetica e Helvetica-Bold (già presenti in ogni lettore PDF), codifica WinAnsi:
// lettere accentate, € e • ci sono; le emoji vengono tolte.

const MM = 72 / 25.4;
export const PAGE_W = 80 * MM;          // larghezza carta: 80 mm
const MARGIN_X = 4 * MM;                // 80 - 72 = 8 mm non stampabili, 4 per lato
const AREA_W = 72 * MM;                 // area di stampa utile: 72 mm (576 punti a 203 dpi)
const TOP = 3 * MM;
const BOTTOM = 10 * MM;                 // margine finale: il taglio non sfiora il testo

// Larghezze dei caratteri (unità per 1000), dal codice 32 al 255 in WinAnsi
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584,761,556,0,222,556,333,1000,556,556,333,1000,667,333,1000,0,611,0,0,222,222,333,333,350,556,1000,333,1000,500,333,944,0,500,667,278,333,556,556,556,556,260,556,333,737,370,556,584,333,737,333,400,584,333,333,333,556,537,278,333,333,365,556,834,834,834,611,667,667,667,667,667,667,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,500,556,556,556,556,278,278,278,278,556,556,556,556,556,556,556,584,611,556,556,556,556,500,556,500];
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584,761,556,0,278,556,500,1000,556,556,333,1000,667,333,1000,0,611,0,0,278,278,500,500,350,556,1000,333,1000,556,333,944,0,500,667,278,333,556,556,556,556,280,556,333,737,370,556,584,333,737,333,400,584,333,333,333,611,556,278,333,333,365,556,834,834,834,611,722,722,722,722,722,722,1000,722,667,667,667,667,278,278,278,278,722,722,778,778,778,778,778,584,778,722,722,722,722,667,667,611,556,556,556,556,556,556,889,556,556,556,556,556,278,278,278,278,611,611,611,611,611,611,611,584,611,611,611,611,611,556,611,556];

const CP1252 = {
  0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88,
  0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93,
  0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B,
  0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F
};
function code1252(c) {
  if (c >= 32 && c <= 126) return c;
  if (c >= 0xA0 && c <= 0xFF) return c;
  return CP1252[c] || 0;
}

// Testo → codici WinAnsi. A capo = 10. Lettere non disponibili: senza accento o "?"; emoji e simboli: tolti.
export function encode(str) {
  const out = [];
  for (const ch of String(str || "").normalize("NFC")) {
    const c = ch.codePointAt(0);
    if (c === 10) { out.push(10); continue; }
    if (c === 9 || c === 13 || c === 0x202F || c === 0x2009) { out.push(32); continue; }
    const k = code1252(c);
    if (k) { out.push(k); continue; }
    const base = ch.normalize("NFD").replace(/[\u0300-\u036F]/g, "");
    if (base && base !== ch && [...base].every(x => code1252(x.codePointAt(0)))) { for (const x of base) out.push(code1252(x.codePointAt(0))); continue; }
    if (/[\p{L}\p{N}]/u.test(ch)) out.push(63);   // "?"
  }
  // niente spazi doppi lasciati dalle emoji tolte
  return out.filter((b, i) => !(b === 32 && out[i - 1] === 32));
}

const glyphW = (b, bold, size) => (b < 32 ? 0 : (bold ? W_BOLD : W_REG)[b - 32]) * size / 1000;
const runsOf = (x) => typeof x === "string" ? [{ s: x }] : x;

// Divide il testo in righe che stanno nella larghezza data (va a capo tra le parole)
function wrap(runs, size, width, hang = 0) {
  const g = [];
  runsOf(runs).forEach(r => encode(r.s).forEach(by => g.push({ by, b: !!r.b })));
  const lines = [];
  let start = 0;
  while (start < g.length) {
    while (start < g.length && g[start].by === 32) start++;
    if (start >= g.length) break;
    const avail = width - (lines.length ? hang : 0);
    let w = 0, i = start, lastSpace = -1, forced = false;
    while (i < g.length) {
      if (g[i].by === 10) { forced = true; break; }
      const gw = glyphW(g[i].by, g[i].b, size);
      if (g[i].by === 32) lastSpace = i;
      if (w + gw > avail && i > start) break;
      w += gw; i++;
    }
    let end = i, next = i;
    if (forced) next = i + 1;
    else if (i < g.length && lastSpace > start) { end = lastSpace; next = lastSpace + 1; }
    while (end > start && g[end - 1].by === 32) end--;
    lines.push({ glyphs: g.slice(start, end), indent: lines.length ? hang : 0 });
    start = next;
  }
  return lines.map(l => {
    const segs = [];
    let x = l.indent;
    for (const gl of l.glyphs) {
      const last = segs[segs.length - 1];
      if (last && last.b === gl.b) last.bytes.push(gl.by);
      else segs.push({ b: gl.b, x, bytes: [gl.by] });
      x += glyphW(gl.by, gl.b, size);
    }
    return { segs, w: x };
  });
}
const textW = (runs, size) => wrap(runs, size, 1e9).reduce((m, l) => Math.max(m, l.w), 0);

// Impaginazione: blocchi uno sotto l'altro, y misurata dall'alto
function layout(blocks, left, width, ops, y) {
  for (const bl of blocks) {
    const size = bl.size || 10.5;
    const lh = size * (bl.lh || 1.24);
    if (bl.gap) y += bl.gap;
    if (bl.t === "space") { y += bl.h; continue; }
    if (bl.t === "rule") {
      y += bl.pad == null ? 4 : bl.pad;
      const lw = bl.w || 0.8;
      ops.push({ k: "line", x1: left, x2: left + width, y, w: lw, dash: bl.dash });
      if (bl.double) { y += lw + 1.6; ops.push({ k: "line", x1: left, x2: left + width, y, w: lw }); }
      y += (bl.pad == null ? 4 : bl.pad) + lw;
      continue;
    }
    if (bl.t === "box") {
      const p = bl.p || 5, top = y;
      y = layout(bl.children, left + p, width - 2 * p, ops, y + p) + p - 2;
      ops.push({ k: "rect", x: left, y: top, w: width, h: y - top, lw: bl.w || 1.4 });
      y += 2;
      continue;
    }
    if (bl.t === "row") {                       // testo a sinistra, importo allineato a destra
      const rw = textW(bl.right, size);
      const ind = bl.indent || 0;
      const lines = wrap(bl.left, size, width - ind - rw - 8, bl.hang || 0);
      lines.forEach((ln, i) => {
        const base = y + size * 0.82;
        ln.segs.forEach(s => ops.push({ k: "text", x: left + ind + s.x, y: base, size, b: s.b, bytes: s.bytes }));
        if (i === 0) wrap(bl.right, size, 1e9)[0].segs.forEach(s => ops.push({ k: "text", x: left + width - rw + s.x, y: base, size, b: s.b, bytes: s.bytes }));
        y += lh;
      });
      continue;
    }
    // testo semplice (a sinistra, al centro o a destra), con rientro e rientro sospeso
    const ind = bl.indent || 0;
    for (const ln of wrap(bl.text, size, width - ind, bl.hang || 0)) {
      const base = y + size * 0.82;
      const x0 = bl.align === "center" ? left + (width - ln.w) / 2 : bl.align === "right" ? left + width - ln.w : left + ind;
      ln.segs.forEach(s => ops.push({ k: "text", x: x0 + s.x, y: base, size, b: s.b, bytes: s.bytes }));
      y += lh;
    }
  }
  return y;
}

const num = (n) => (Math.round(n * 100) / 100).toFixed(2).replace(/\.?0+$/, "") || "0";
function pdfString(bytes) {
  let s = "(";
  for (const b of bytes) {
    if (b === 40 || b === 41 || b === 92) s += "\\" + String.fromCharCode(b);
    else if (b < 32 || b > 126) s += "\\" + b.toString(8).padStart(3, "0");
    else s += String.fromCharCode(b);
  }
  return s + ")";
}

// blocks → file PDF (Uint8Array)
export function receiptPdf(blocks, title = "Scontrino") {
  const ops = [];
  const end = layout(blocks, MARGIN_X, AREA_W, ops, TOP);
  const H = Math.ceil(end + BOTTOM);
  const Y = (y) => num(H - y);
  const c = ["0 g 0 G"];
  for (const o of ops) {
    if (o.k === "text") c.push(`BT /${o.b ? "F2" : "F1"} ${num(o.size)} Tf ${num(o.x)} ${Y(o.y)} Td ${pdfString(o.bytes)} Tj ET`);
    else if (o.k === "line") c.push(`${o.dash ? "[2.2 1.8] 0 d " : ""}${num(o.w)} w ${num(o.x1)} ${Y(o.y)} m ${num(o.x2)} ${Y(o.y)} l S${o.dash ? " [] 0 d" : ""}`);
    else if (o.k === "rect") c.push(`${num(o.lw)} w ${num(o.x)} ${Y(o.y + o.h)} ${num(o.w)} ${num(o.h)} re S`);
  }
  const content = c.join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${H}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Title ${pdfString(encode(title))} /Producer (BLEND ordina online) >>`
  ];
  let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, "0") + " 00000 n \n").join("");
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  const bytes = new Uint8Array(out.length);
  for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;
  return bytes;
}
