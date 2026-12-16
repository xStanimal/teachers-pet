/* =========================================================
   WORD-EXPORT ALS ECHTE .DOCX (Office Open XML, ohne Bibliothek)
   Das Blatt wird wie beim Drucken aufgebaut (unsichtbare Kopie in Satzbreite 186 mm, Klasse
   print-measure) und Element für Element nach Word übertragen. Farben, Rahmen, Schriftgrößen und
   Abstände kommen aus den berechneten Stilen, also genau aus dem, was auch gedruckt wird:
   - Text bleibt Text (bearbeitbar), Lücken = unterstrichene Leerzeichen, Schreiblinien = Absätze mit Linie.
   - Kästen mit Fläche oder Rahmen (Merkkasten, Lösung, Fuchs-Sprechblase) = Tabellenzelle mit Schattierung.
   - Nebeneinander (Kopf, Name/Klasse/Datum, halbe Kästen, Merkkarten) = Tabelle ohne Rahmen.
   - Grafiken (SVG), Fuchs, Logo, Schullogo und das Tafelbild = eingebettete PNG-Bilder.
   Nichts davon verlässt den Browser. Klappt etwas nicht, fällt der Export auf das alte .doc zurück.
   ========================================================= */

const WD_EMU_PX = 9525;     // EMU je CSS-Pixel (96 dpi)
const WD_TW_PX = 15;        // Twips je CSS-Pixel
const WD_RASTER = 2.5;      // Auflösung der Bilder (≈ 240 dpi)
const WD_INLINE_TAGS = /^(SPAN|STRONG|B|I|EM|U|A|SMALL|SUB|SUP|MARK|CODE|IMG|SVG|BR|S|LABEL|FONT|Q|ABBR|KBD|TIME)$/;
const WD_SKIP = '.no-print, .ws-block-controls, button, input, select, textarea, script, style, template, .mk-controls, .mk-warn, .tb-tools, .tb-resize';
const WD_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const WD_PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture';

/* ---------- Zip (ohne Kompression, reicht für Word) ---------- */

const WD_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function wdCrc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = WD_CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function wdZip(files) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let offset = 0;
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  files.forEach(f => {
    const name = enc.encode(f.name);
    const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = wdCrc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(10, 0, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint16(30, 0, true); ch.setUint16(32, 0, true); ch.setUint16(34, 0, true); ch.setUint16(36, 0, true);
    ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  });
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)],
    { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}

/* ---------- Kleine Helfer ---------- */

function wdEsc(s) {
  return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* CSS-Farbe → "RRGGBB" (halbtransparent auf Weiß gemischt), null = keine Farbe */
function wdHex(css) {
  const s = String(css || '').trim();
  let r, g, b, a = 1;
  let m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/);
  if (m) { r = +m[1]; g = +m[2]; b = +m[3]; if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4]; }
  else {
    m = s.match(/^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/);
    if (!m) return null;
    r = m[1] * 255; g = m[2] * 255; b = m[3] * 255;
    if (m[4] !== undefined) a = m[4].endsWith('%') ? parseFloat(m[4]) / 100 : +m[4];
  }
  if (a <= 0.02) return null;
  return [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v * a + 255 * (1 - a)))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

const wdTw = (px) => Math.max(0, Math.round(px * WD_TW_PX));

function wdBorderOf(cs, side) {
  const w = parseFloat(cs[`border${side}Width`]) || 0;
  const st = cs[`border${side}Style`];
  if (w <= 0 || st === 'none' || st === 'hidden') return null;
  const color = wdHex(cs[`border${side}Color`]);
  if (!color) return null;
  return { val: { dashed: 'dashed', dotted: 'dotted', double: 'double' }[st] || 'single', sz: Math.max(2, Math.min(96, Math.round(w * 6))), color };
}

function wdOutlineBorder(cs) {
  const w = parseFloat(cs.outlineWidth) || 0;
  if (w <= 0 || cs.outlineStyle === 'none') return null;
  const color = wdHex(cs.outlineColor);
  if (!color) return null;
  return { val: cs.outlineStyle === 'dashed' ? 'dashed' : cs.outlineStyle === 'dotted' ? 'dotted' : 'single', sz: Math.max(2, Math.round(w * 6)), color };
}

const wdBdr = (tag, b, space = 0) => b
  ? `<w:${tag} w:val="${b.val}" w:sz="${b.sz}" w:space="${Math.max(0, Math.min(31, Math.round(space)))}" w:color="${b.color}"/>`
  : `<w:${tag} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;

function wdShown(el) {
  if (!el || el.nodeType !== 1) return false;
  if (el.matches(WD_SKIP)) return false;
  return getComputedStyle(el).display !== 'none';
}

function wdHasSize(el) {
  const r = el.getBoundingClientRect();
  return r.width > 0.5 && r.height > 0.5;
}

/* ---------- Runs und Absätze ---------- */

function wdRunStyle(cs, ctx) {
  const st = {};
  if ((parseInt(cs.fontWeight, 10) || 400) >= 600) st.b = true;
  if (cs.fontStyle === 'italic' || cs.fontStyle === 'oblique') st.i = true;
  const deco = cs.textDecorationLine || '';
  if (/underline/.test(deco)) st.u = 'single';
  if (/line-through/.test(deco)) st.strike = true;
  const c = wdHex(cs.color);
  if (c && c !== '000000') st.color = c;
  const px = parseFloat(cs.fontSize) || ctx.basePx;
  st.sz = Math.max(8, Math.round(px * 1.5));
  if (cs.textTransform === 'uppercase') st.caps = true;
  if (cs.verticalAlign === 'super') st.vert = 'superscript';
  else if (cs.verticalAlign === 'sub') st.vert = 'subscript';
  if (/Segoe UI|Lucida Sans Unicode/.test(cs.fontFamily) && !/^\s*Arial/.test(cs.fontFamily)) st.font = 'Segoe UI';
  // Lehrerschrift der Lösungen: Caveat gibt es in Word nicht, Segoe Print ist breiter → etwas kleiner
  if (/^\s*"?Caveat/.test(cs.fontFamily)) { st.font = 'Segoe Print'; st.sz = Math.max(8, Math.round(st.sz * 0.78)); }
  return st;
}

function wdRun(text, st = {}) {
  let rPr = '';
  if (st.font) rPr += `<w:rFonts w:ascii="${st.font}" w:hAnsi="${st.font}" w:cs="${st.font}"/>`;
  if (st.b) rPr += '<w:b/><w:bCs/>';
  if (st.i) rPr += '<w:i/><w:iCs/>';
  if (st.caps) rPr += '<w:caps/>';
  if (st.strike) rPr += '<w:strike/>';
  if (st.color) rPr += `<w:color w:val="${st.color}"/>`;
  if (st.sz) rPr += `<w:sz w:val="${st.sz}"/><w:szCs w:val="${st.sz}"/>`;
  if (st.u) rPr += `<w:u w:val="${st.u}"${st.uColor ? ` w:color="${st.uColor}"` : ''}/>`;
  if (st.bdr) rPr += wdBdr('bdr', st.bdr);
  if (st.shd) rPr += `<w:shd w:val="clear" w:color="auto" w:fill="${st.shd}"/>`;
  if (st.vert) rPr += `<w:vertAlign w:val="${st.vert}"/>`;
  const t = `<w:t xml:space="preserve">${wdEsc(text)}</w:t>`;
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}${t}</w:r>`;
}

/* Stücke einer Zeile → Runs. Leerraum wie im Browser zusammenfassen, am Rand abschneiden. */
function wdPiecesToRuns(pieces) {
  const out = [];
  let lastSpace = true;
  pieces.forEach(p => {
    if (p.t === 'text') {
      let s = p.keep ? p.s : p.s.replace(/[ \t\r\n]+/g, ' ');
      if (!p.keep && lastSpace) s = s.replace(/^ /, '');
      if (!s) return;
      out.push({ ...p, s });
      lastSpace = !p.keep && s.endsWith(' ');
    } else {
      out.push(p);
      lastSpace = p.t === 'br' || p.t === 'tab';
    }
  });
  for (let i = out.length - 1; i >= 0; i--) {
    const p = out[i];
    if (p.t !== 'text' || p.keep) break;
    p.s = p.s.replace(/ $/, '');
    if (p.s) break;
    out.splice(i, 1);
  }
  return out.map(p => p.t === 'text' ? wdRun(p.s, p.st)
    : p.t === 'br' ? '<w:r><w:br/></w:r>'
    : p.t === 'tab' ? `<w:r>${p.st && p.st.sz ? `<w:rPr><w:sz w:val="${p.st.sz}"/></w:rPr>` : ''}<w:tab/></w:r>`
    : p.x).join('');
}

const wdHasContent = (pieces) => pieces.some(p => p.t !== 'text' || /[^ \t\r\n]/.test(p.s));

function wdPara(runs, p = {}, ctx = {}) {
  let pPr = '';
  if (p.keepNext || ctx.keep) pPr += '<w:keepNext/>';
  if (p.keepLines) pPr += '<w:keepLines/>';
  if (p.pageBreakBefore) pPr += '<w:pageBreakBefore/>';
  if (p.bdr) {
    const b = p.bdr;
    pPr += `<w:pBdr>${b.top ? wdBdr('top', b.top, b.spaceTop || 1) : ''}${b.left ? wdBdr('left', b.left, 4) : ''}${b.bottom ? wdBdr('bottom', b.bottom, b.spaceBottom || 1) : ''}${b.right ? wdBdr('right', b.right, 4) : ''}${b.between ? wdBdr('between', b.between, 0) : ''}</w:pBdr>`;
  }
  if (p.shd) pPr += `<w:shd w:val="clear" w:color="auto" w:fill="${p.shd}"/>`;
  if (p.tabs && p.tabs.length) pPr += `<w:tabs>${p.tabs.map(t => `<w:tab w:val="${t.val}" w:pos="${Math.round(t.pos)}"/>`).join('')}</w:tabs>`;
  const sp = [];
  if (p.before !== undefined) sp.push(`w:before="${Math.round(p.before)}"`);
  if (p.after !== undefined) sp.push(`w:after="${Math.round(p.after)}"`);
  if (p.line) sp.push(`w:line="${Math.round(p.line)}" w:lineRule="${p.lineRule || 'auto'}"`);
  if (sp.length) pPr += `<w:spacing ${sp.join(' ')}/>`;
  if (p.ind) {
    const i = p.ind;
    const a = [];
    if (i.left) a.push(`w:left="${Math.round(i.left)}"`);
    if (i.right) a.push(`w:right="${Math.round(i.right)}"`);
    if (i.hanging) a.push(`w:hanging="${Math.round(i.hanging)}"`);
    if (a.length) pPr += `<w:ind ${a.join(' ')}/>`;
  }
  if (p.jc && p.jc !== 'left') pPr += `<w:jc w:val="${p.jc}"/>`;
  if (p.sz) pPr += `<w:rPr><w:sz w:val="${p.sz}"/><w:szCs w:val="${p.sz}"/></w:rPr>`;
  if (p.sectPr) pPr += p.sectPr;
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
}

/* Leerer Absatz als Abstand (genaue Höhe) */
function wdSpacer(px, ctx = {}) {
  if (!(px > 0.5)) return '';
  return wdPara('', { line: Math.max(20, Math.round(px * WD_TW_PX)), lineRule: 'exact', before: 0, after: 0, sz: 2 }, ctx);
}

/* Absatz-Eigenschaften aus den Stilen eines Elements */
function wdParaProps(el, cs, ctx, own) {
  const p = {};
  const fs = parseFloat(cs.fontSize) || ctx.basePx;
  p.sz = Math.max(8, Math.round(fs * 1.5));
  const lh = parseFloat(cs.lineHeight);
  const ratio = lh > 0 ? lh / fs : 1.2;
  p.line = Math.max(200, Math.round(ratio / 1.15 * 240));
  const ta = cs.textAlign;
  p.jc = ta === 'center' ? 'center' : (ta === 'right' || ta === 'end') ? 'right' : ta === 'justify' ? 'both' : 'left';
  const r = el.getBoundingClientRect();
  // schmale Kinder von Flex-/Grid-Containern (z. B. Logo über „Teacher’s Pet“) über ihre Lage ausrichten
  const par = el.parentElement;
  const pcs = par ? getComputedStyle(par) : null;
  if (pcs && /flex|grid/.test(pcs.display)) {
    const pr = par.getBoundingClientRect();
    const cl = pr.left + (parseFloat(pcs.paddingLeft) || 0) + (parseFloat(pcs.borderLeftWidth) || 0);
    const cr = pr.right - (parseFloat(pcs.paddingRight) || 0) - (parseFloat(pcs.borderRightWidth) || 0);
    if (r.width < cr - cl - 6) {
      const l = r.left - cl, rr = cr - r.right;
      if (Math.abs(l - rr) < 4 && l > 4) p.jc = 'center';
      else if (rr < 3 && l > 12) p.jc = 'right';
    }
  }
  const left = r.left + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0) - ctx.leftPx;
  if (left > 2 && p.jc === 'left') p.ind = { left: wdTw(left) };
  if (own) {
    p.before = wdTw(parseFloat(cs.marginTop) || 0);
    p.after = wdTw(parseFloat(cs.marginBottom) || 0);
    const top = wdBorderOf(cs, 'Top'), bottom = wdBorderOf(cs, 'Bottom');
    if (top || bottom) {
      p.bdr = { top, bottom, spaceTop: (parseFloat(cs.paddingTop) || 0) * 0.75, spaceBottom: (parseFloat(cs.paddingBottom) || 0) * 0.75 };
    }
  }
  return p;
}

/* ---------- Tabellen ---------- */

function wdCellXml(c) {
  let tcPr = `<w:tcW w:w="${Math.round(c.w)}" w:type="dxa"/>`;
  if (c.span > 1) tcPr += `<w:gridSpan w:val="${c.span}"/>`;
  if (c.vMerge) tcPr += c.vMerge === 'restart' ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>';
  if (c.borders) {
    const b = c.borders;
    tcPr += `<w:tcBorders>${wdBdr('top', b.top)}${wdBdr('left', b.left)}${wdBdr('bottom', b.bottom)}${wdBdr('right', b.right)}</w:tcBorders>`;
  }
  if (c.shd) tcPr += `<w:shd w:val="clear" w:color="auto" w:fill="${c.shd}"/>`;
  if (c.mar) {
    const m = c.mar;
    tcPr += `<w:tcMar><w:top w:w="${Math.round(m.top || 0)}" w:type="dxa"/><w:left w:w="${Math.round(m.left || 0)}" w:type="dxa"/><w:bottom w:w="${Math.round(m.bottom || 0)}" w:type="dxa"/><w:right w:w="${Math.round(m.right || 0)}" w:type="dxa"/></w:tcMar>`;
  }
  if (c.vAlign && c.vAlign !== 'top') tcPr += `<w:vAlign w:val="${c.vAlign}"/>`;
  let content = c.content || '';
  if (!/<\/w:p>$/.test(content)) content += wdPara('', { before: 0, after: 0, line: 20, lineRule: 'exact', sz: 2 });
  return `<w:tc><w:tcPr>${tcPr}</w:tcPr>${content}</w:tc>`;
}

/* rows: [{ cells: [...], height, hRule, header, cantSplit }] */
function wdTableXml(cols, rows, o = {}) {
  const total = cols.reduce((s, w) => s + w, 0);
  const b = o.borders || {};
  let tblPr = `<w:tblW w:w="${Math.round(total)}" w:type="dxa"/>`;
  if (o.jc && o.jc !== 'left') tblPr += `<w:jc w:val="${o.jc}"/>`;
  if (o.ind && (!o.jc || o.jc === 'left')) tblPr += `<w:tblInd w:w="${Math.round(o.ind)}" w:type="dxa"/>`;
  tblPr += `<w:tblBorders>${wdBdr('top', b.top)}${wdBdr('left', b.left)}${wdBdr('bottom', b.bottom)}${wdBdr('right', b.right)}${wdBdr('insideH', b.insideH)}${wdBdr('insideV', b.insideV)}</w:tblBorders>`;
  tblPr += '<w:tblLayout w:type="fixed"/>';
  tblPr += '<w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar>';
  tblPr += '<w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="1" w:noVBand="1"/>';
  const grid = `<w:tblGrid>${cols.map(w => `<w:gridCol w:w="${Math.max(1, Math.round(w))}"/>`).join('')}</w:tblGrid>`;
  const body = rows.map(r => {
    let trPr = '';
    if (r.cantSplit !== false) trPr += '<w:cantSplit/>';
    if (r.height) trPr += `<w:trHeight w:val="${Math.round(r.height)}" w:hRule="${r.hRule || 'atLeast'}"/>`;
    if (r.header) trPr += '<w:tblHeader/>';
    return `<w:tr>${trPr ? `<w:trPr>${trPr}</w:trPr>` : ''}${r.cells.map(wdCellXml).join('')}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr>${tblPr}</w:tblPr>${grid}${body}</w:tbl>`;
}

function wdCellBorders(cs) {
  return { top: wdBorderOf(cs, 'Top'), left: wdBorderOf(cs, 'Left'), bottom: wdBorderOf(cs, 'Bottom'), right: wdBorderOf(cs, 'Right') };
}

function wdCellMar(cs) {
  return { top: wdTw(parseFloat(cs.paddingTop) || 0), left: wdTw(parseFloat(cs.paddingLeft) || 0), bottom: wdTw(parseFloat(cs.paddingBottom) || 0), right: wdTw(parseFloat(cs.paddingRight) || 0) };
}

const wdContentLeft = (el, cs) => el.getBoundingClientRect().left + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0);

/* ---------- Bilder ---------- */

function wdCanvasPng(canvas) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(b => b ? b.arrayBuffer().then(ab => resolve(new Uint8Array(ab)), reject) : reject(new Error('Bild leer')), 'image/png');
    } catch (e) { reject(e); }
  });
}

async function wdLoadImg(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/* Bild in Zielgröße auf weiß/transparent rastern; fit = contain (Seitenverhältnis bleibt) */
async function wdRasterSrc(src, w, h) {
  const img = await wdLoadImg(src);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * WD_RASTER));
  c.height = Math.max(1, Math.round(h * WD_RASTER));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return wdCanvasPng(c);
}

async function wdImagePiece(ctx, key, make, w, h) {
  const doc = ctx.doc;
  let media = doc.cache.get(key);
  if (!media) {
    const bytes = await make();
    if (!bytes) return null;
    const n = doc.media.length + 1;
    media = { name: `image${n}.png`, rId: `rIdImg${n}`, bytes };
    doc.media.push(media);
    doc.cache.set(key, media);
  }
  const cx = Math.max(1, Math.round(w * WD_EMU_PX)), cy = Math.max(1, Math.round(h * WD_EMU_PX));
  const id = doc.pic++;
  return { t: 'xml', x: `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Bild ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${WD_A}" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="${WD_A}"><a:graphicData uri="${WD_PIC}"><pic:pic xmlns:pic="${WD_PIC}"><pic:nvPicPr><pic:cNvPr id="${id}" name="${media.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${media.rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>` };
}

async function wdImgPiece(img, ctx) {
  const src = img.currentSrc || img.getAttribute('src');
  if (!src) return null;
  const r = img.getBoundingClientRect();
  return wdSrcPiece(src, r.width, r.height, ctx);
}

/* Schullogo: im Blatt nur ein Kasten mit CSS-Hintergrund (--ws-school-logo), in Word ein Bild in derselben Größe */
async function wdSchoolLogoPiece(el, ctx) {
  const logo = typeof schoolInfo === 'function' ? schoolInfo().logo : '';
  if (!logo) return null;
  const r = el.getBoundingClientRect();
  return wdSrcPiece(logo, r.width, r.height, ctx);
}

/* Bild aus einer Adresse in einem Kasten w × h (wie object-fit: contain) */
async function wdSrcPiece(src, w, h, ctx) {
  if (!(w > 0) || !(h > 0)) return null;
  let loaded;
  try { loaded = await wdLoadImg(src); } catch (e) { return null; }
  // object-fit: contain → tatsächlich sichtbare Größe
  if (loaded.naturalWidth && loaded.naturalHeight) {
    const s = Math.min(w / loaded.naturalWidth, h / loaded.naturalHeight);
    w = loaded.naturalWidth * s;
    h = loaded.naturalHeight * s;
  }
  return wdImagePiece(ctx, `img|${src.slice(0, 300)}|${src.length}|${Math.round(w)}x${Math.round(h)}`, () => wdRasterSrc(src, w, h), w, h);
}

const WD_SVG_PROPS = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset',
  'stroke-linecap', 'stroke-linejoin', 'opacity', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-anchor',
  'dominant-baseline', 'letter-spacing', 'paint-order', 'visibility'];

/* SVG mit berechneten Stilen (Fachfarbe, Lösung ein/aus) als PNG */
async function wdSvgPiece(svg, ctx) {
  const r = svg.getBoundingClientRect();
  if (!(r.width > 0.5) || !(r.height > 0.5)) return null;
  const clone = svg.cloneNode(true);
  const src = [svg, ...svg.querySelectorAll('*')];
  const dst = [clone, ...clone.querySelectorAll('*')];
  const drop = [];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none') { drop.push(dst[i]); return; }
    dst[i].setAttribute('style', WD_SVG_PROPS.map(p => `${p}:${cs.getPropertyValue(p)}`).join(';'));
  });
  drop.forEach(el => el.remove());
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(r.width));
  clone.setAttribute('height', String(r.height));
  const xml = new XMLSerializer().serializeToString(clone);
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  return wdImagePiece(ctx, 'svg|' + xml, () => wdRasterSrc(url, r.width, r.height), r.width, r.height);
}

/* Fachsymbol im Kopf: Kreis mit Symbol, als ein Bild */
async function wdHeadArtPiece(art, ctx) {
  const r = art.getBoundingClientRect();
  if (!(r.width > 0)) return null;
  const cs = getComputedStyle(art);
  const svg = art.querySelector('svg');
  const iw = svg ? svg.getBoundingClientRect().width : r.width * 0.63;
  const s = iw / 24;
  const bg = wdHex(cs.backgroundColor) || 'F3F4F6';
  const fg = wdHex(cs.color) || '4B5563';
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" width="${r.width}" height="${r.height}" viewBox="0 0 ${r.width} ${r.height}"><circle cx="${r.width / 2}" cy="${r.height / 2}" r="${Math.min(r.width, r.height) / 2}" fill="#${bg}"/><g transform="translate(${(r.width - iw) / 2} ${(r.height - iw) / 2}) scale(${s})" fill="none" stroke="#${fg}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svg ? new XMLSerializer().serializeToString(svg).replace(/^<svg[^>]*>|<\/svg>$/g, '') : ''}</g></svg>`;
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  return wdImagePiece(ctx, 'art|' + xml, () => wdRasterSrc(url, r.width, r.height), r.width, r.height);
}

/* HTML-Bereich (Tafelbild) als Bild: Kopie mit allen berechneten Stilen in einem SVG-foreignObject */
async function wdHtmlPng(el, w, h) {
  const clone = el.cloneNode(true);
  const src = [el, ...el.querySelectorAll('*')];
  const dst = [clone, ...clone.querySelectorAll('*')];
  const drop = [];
  src.forEach((s, i) => {
    if (s.nodeType !== 1) return;
    if (s.matches(WD_SKIP)) { drop.push(dst[i]); return; }
    const cs = getComputedStyle(s);
    let css = '';
    for (let k = 0; k < cs.length; k++) {
      const p = cs[k];
      if (p.startsWith('--')) continue;
      css += `${p}:${cs.getPropertyValue(p)};`;
    }
    dst[i].setAttribute('style', css);
    dst[i].removeAttribute('contenteditable');
  });
  drop.forEach(x => x.remove());
  clone.style.transform = 'none';
  clone.style.margin = '0';
  clone.style.left = '0';
  clone.style.top = '0';
  clone.style.position = 'relative';
  const xhtml = new XMLSerializer().serializeToString(clone);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">${xhtml}</foreignObject></svg>`;
  return wdRasterSrc('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), w, h);
}

/* ---------- Inline-Inhalt ---------- */

function wdDecoSt(deco) {
  const st = {};
  if (deco.shd) st.shd = deco.shd;
  if (deco.bdr) st.bdr = deco.bdr;
  return st;
}

function wdTextPieces(node, parent, ctx, deco = {}) {
  const s = node.nodeValue;
  if (!s) return [];
  const cs = getComputedStyle(parent);
  if (cs.visibility === 'hidden') return [];
  return [{ t: 'text', s, st: { ...wdRunStyle(cs, ctx), ...wdDecoSt(deco) }, keep: /^pre/.test(cs.whiteSpace) }];
}

/* ::before/::after mit festem Text (z. B. „Bsp.“ und „Beispiel“ vor vorgelösten Beispielen) */
function wdPseudoPieces(el, which, ctx, deco = {}) {
  const ps = getComputedStyle(el, which);
  const c = ps.content;
  if (!c || c === 'none' || c === 'normal' || ps.display === 'none' || ps.position === 'absolute' || ps.position === 'fixed') return [];
  const m = c.match(/^"((?:[^"\\]|\\.)*)"$/);
  if (!m || !m[1].trim()) return [];
  const text = m[1].replace(/\\(.)/g, '$1');
  const st = { ...wdRunStyle(ps, ctx), ...wdDecoSt(deco) };
  const bg = wdHex(ps.backgroundColor);
  if (bg && bg !== 'FFFFFF') st.shd = bg;
  const out = [{ t: 'text', s: bg ? ` ${text} ` : text, st, keep: true }];
  if (which === '::before' && (parseFloat(ps.marginRight) || 0) > 1) out.push({ t: 'text', s: ' ', st: wdRunStyle(getComputedStyle(el), ctx) });
  return out;
}

/* Lücke: unterstrichene geschützte Leerzeichen in der Breite der Lücke, ein Beispiel steht mittig darin */
function wdBlankPieces(el, ctx) {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const px = parseFloat(cs.fontSize) || ctx.basePx;
  const spaceW = px * 0.278;
  const st = { ...wdRunStyle(cs, ctx), u: 'single', uColor: wdHex(cs.borderBottomColor) || undefined };
  // Lösung in der Lücke (.ws-fill): auf dem Schülerblatt unsichtbar = leere Lücke, sonst in Lehrerschrift
  const fill = el.querySelector('.ws-fill');
  const fillShown = fill && getComputedStyle(fill).visibility !== 'hidden';
  if (fillShown) Object.assign(st, wdRunStyle(getComputedStyle(fill), ctx), { u: 'single', uColor: st.uColor });
  const text = (fill ? (fillShown ? fill.textContent : '') : (el.textContent || '')).replace(/\s+/g, ' ').trim();
  // U+2060 (Wortverbinder, unsichtbar) dahinter: Am Zeilenende unterstreicht LibreOffice Leerzeichen sonst nicht
  if (!text) {
    const n = Math.max(4, Math.round(r.width / spaceW));
    return [{ t: 'text', s: ' '.repeat(n) + '\u2060', st, keep: true }];
  }
  const range = document.createRange();
  range.selectNodeContents(fill || el);
  const tw = range.getBoundingClientRect().width;
  const pad = Math.max(1, Math.round((r.width - tw) / spaceW / 2));
  return [
    { t: 'text', s: ' '.repeat(pad), st, keep: true },
    { t: 'text', s: text, st, keep: true },
    { t: 'text', s: ' '.repeat(pad) + '\u2060', st, keep: true }
  ];
}

async function wdInline(el, ctx, inh = {}) {
  const tag = el.tagName.toUpperCase();
  if (tag === 'BR') return [{ t: 'br' }];
  if (el.classList.contains('ws-school-logo')) return [await wdSchoolLogoPiece(el, ctx)].filter(Boolean);
  if (tag === 'IMG') return [await wdImgPiece(el, ctx)].filter(Boolean);
  if (tag === 'SVG') return [await wdSvgPiece(el, ctx)].filter(Boolean);
  if (el.classList.contains('ws-head-art')) return [await wdHeadArtPiece(el, ctx)].filter(Boolean);
  if (el.classList.contains('blank-inline')) return wdBlankPieces(el, ctx);
  if (el.classList.contains('ws-mark')) {
    const after = getComputedStyle(el, '::after').content;
    const csM = getComputedStyle(el);
    if (after && after !== 'none' && after !== 'normal') return [{ t: 'text', s: '☒', st: { ...wdRunStyle(csM, ctx), color: wdHex(getComputedStyle(el, '::after').color) || 'C8102E', b: true } }];
    return [{ t: 'text', s: el.textContent || '☐', st: wdRunStyle(csM, ctx) }];
  }
  const cs = getComputedStyle(el);
  if (cs.visibility === 'hidden') return [];
  const deco = { ...inh };
  const bg = wdHex(cs.backgroundColor);
  if (bg && bg !== 'FFFFFF') deco.shd = bg;
  const sides = ['Top', 'Right', 'Bottom', 'Left'].map(s => wdBorderOf(cs, s));
  if (sides.every(Boolean)) deco.bdr = sides[0];
  const boxed = deco.shd !== inh.shd || deco.bdr !== inh.bdr;
  const padSt = { ...wdRunStyle(cs, ctx), ...wdDecoSt(deco) };
  const out = [];
  if (boxed && (parseFloat(cs.paddingLeft) || 0) >= 2) out.push({ t: 'text', s: ' ', st: padSt, keep: true });
  out.push(...wdPseudoPieces(el, '::before', ctx, deco));
  for (const node of el.childNodes) {
    if (node.nodeType === 3) out.push(...wdTextPieces(node, el, ctx, deco));
    else if (node.nodeType === 1 && wdShown(node)) out.push(...await wdInline(node, ctx, deco));
  }
  out.push(...wdPseudoPieces(el, '::after', ctx, deco));
  if (boxed && (parseFloat(cs.paddingRight) || 0) >= 2) out.push({ t: 'text', s: ' ', st: padSt, keep: true });
  return out;
}

function wdIsInline(el, parentCs) {
  const tag = el.tagName.toUpperCase();
  if (parentCs && /flex|grid/.test(parentCs.display)) return WD_INLINE_TAGS.test(tag) && !el.classList.contains('ws-head-art');
  const d = getComputedStyle(el).display;
  return /^inline/.test(d) || (d === 'contents');
}

/* ---------- Blöcke ---------- */

/* Kasten mit Fläche oder Rahmen → Tabellenzelle */
function wdIsBox(el, cs) {
  if (el.matches('.ws-block:not([data-type="info"]), .ws-task-head, .writing-line, .writing-lines-wrap, .a4-meta-grid > div, .a4-header-box, .grid-box-area, table, tr, td, th, ul, ol, li, figure')) return false;
  const bg = wdHex(cs.backgroundColor);
  const sides = ['Top', 'Right', 'Bottom', 'Left'].filter(s => wdBorderOf(cs, s));
  return !!(bg && bg !== 'FFFFFF') || sides.length >= 2 || (sides.length === 1 && sides[0] === 'Left');
}

async function wdBox(el, cs, ctx) {
  const r = el.getBoundingClientRect();
  const sub = { ...ctx, leftPx: wdContentLeft(el, cs) };
  const content = await wdBlocks(el, sub);
  // etwas Luft, weil Word Text minimal breiter setzt (volle Breite bleibt volle Breite)
  const w = Math.min(wdTw(r.width + 10), wdTw(ctx.widthPx));
  const ind = Math.max(0, r.left - ctx.leftPx);
  const bg = wdHex(cs.backgroundColor);
  const cell = { w, shd: bg && bg !== 'FFFFFF' ? bg : null, borders: wdCellBorders(cs), mar: wdCellMar(cs), content };
  return wdSpacer(parseFloat(cs.marginTop) || 0, ctx)
    + wdTableXml([w], [{ cells: [cell] }], { ind: wdTw(ind) })
    + wdSpacer(Math.max(2, parseFloat(cs.marginBottom) || 0), ctx);
}

/* Schreiblinien: Absätze mit genauer Höhe und Linie dazwischen und darunter */
/* Lösung auf den Linien: Zeilen so umbrechen wie im Browser (Wörter nach ihrer Höhe gruppieren) */
function wdVisualLines(el) {
  const lines = [];
  const label = el.querySelector(':scope > strong:first-child');
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let n;
  while ((n = walker.nextNode())) {
    const p = n.parentElement;
    if (!p || (label && label.contains(n)) || getComputedStyle(p).display === 'none') continue;
    const re = /\S+/g;
    let m;
    while ((m = re.exec(n.nodeValue))) {
      range.setStart(n, m.index);
      range.setEnd(n, m.index + m[0].length);
      const r = range.getClientRects()[0];
      if (!r) continue;
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.top - r.top) < r.height * 0.5) last.words.push(m[0]);
      else lines.push({ top: r.top, words: [m[0]] });
    }
  }
  return lines.map(l => l.words.join(' '));
}

function wdSolutionLines(wrap, sol, ctx) {
  const cs = getComputedStyle(sol);
  const h = parseFloat(cs.lineHeight) || 30;
  const n = Math.max(parseInt(getComputedStyle(wrap).getPropertyValue('--n'), 10) || 1, 1);
  const texts = wdVisualLines(sol);
  const st = wdRunStyle(cs, ctx);
  const b = { val: 'single', sz: 6, color: '64748B' };
  const count = Math.max(n, texts.length);
  const top = parseFloat(getComputedStyle(wrap).marginTop) || 0;
  let out = '';
  for (let i = 0; i < count; i++) {
    out += wdPara(texts[i] ? wdRun(texts[i], st) : '', {
      line: Math.round(h * WD_TW_PX), lineRule: 'exact', before: i === 0 ? wdTw(top) : 0, after: 0,
      bdr: { bottom: b, between: b }, sz: st.sz
    }, ctx);
  }
  return out;
}

function wdWritingLines(wrap, ctx) {
  const solLines = wrap.querySelector(':scope > .ws-sol-lines');
  if (solLines && wdShown(solLines) && wdHasSize(solLines)) return wdSolutionLines(wrap, solLines, ctx);
  const lines = wrap.classList.contains('writing-line') ? [wrap] : Array.from(wrap.querySelectorAll('.writing-line')).filter(wdShown);
  if (!lines.length) return '';
  const cs = getComputedStyle(lines[0]);
  const h = lines[0].getBoundingClientRect().height || 30;
  const b = wdBorderOf(cs, 'Bottom') || { val: 'single', sz: 6, color: '64748B' };
  const top = parseFloat(getComputedStyle(wrap).marginTop) || 0;
  return lines.map((l, i) => wdPara('', {
    line: Math.round(h * WD_TW_PX), lineRule: 'exact', before: i === 0 ? wdTw(top) : 0, after: 0,
    bdr: { bottom: b, between: b }, sz: Math.round((parseFloat(cs.fontSize) || ctx.basePx) * 1.5)
  }, ctx)).join('');
}

/* Karo-Feld: Tabelle mit feinen Linien (Kästchen wie im Druck) */
function wdGridBox(el, ctx) {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const size = 16;
  const cols = Math.max(1, Math.floor(r.width / size));
  const rows = Math.max(1, Math.round(r.height / size));
  const tw = size * WD_TW_PX;
  const outer = wdBorderOf(cs, 'Top') || { val: 'single', sz: 6, color: '94A3B8' };
  const inner = { val: 'single', sz: 4, color: 'E2E8F0' };
  const emptyP = wdPara('', { before: 0, after: 0, line: 20, lineRule: 'exact', sz: 2 });
  const rowXml = { cells: Array.from({ length: cols }, () => ({ w: tw, content: emptyP })), height: tw, hRule: 'exact' };
  return wdSpacer(parseFloat(cs.marginTop) || 0, ctx)
    + wdTableXml(Array(cols).fill(tw), Array(rows).fill(rowXml), { borders: { top: outer, left: outer, bottom: outer, right: outer, insideH: inner, insideV: inner } })
    + wdSpacer(4, ctx);
}

/* Aufgabenkopf: Nummer, Symbol, Titel links, Sterne/Punkte per Tabulator rechts */
async function wdTaskHead(head, cs, ctx) {
  const pieces = [];
  let tabbed = false;
  const gapSt = { sz: Math.round((parseFloat(cs.fontSize) || ctx.basePx) * 1.5) };
  for (const node of head.childNodes) {
    if (node.nodeType === 3) { pieces.push(...wdTextPieces(node, head, ctx)); continue; }
    if (!wdShown(node) || !wdHasSize(node)) continue;
    if (!tabbed && pieces.length && node.matches('.ws-level, .ws-points-tag, .ws-afb, .qt-pts')) {
      pieces.push({ t: 'tab', st: gapSt });
      tabbed = true;
    } else if (pieces.length) {
      pieces.push({ t: 'text', s: '  ', st: gapSt, keep: true });
    }
    pieces.push(...await wdInline(node, ctx, {}));
  }
  const r = head.getBoundingClientRect();
  const p = wdParaProps(head, cs, ctx, true);
  p.tabs = [{ val: 'right', pos: wdTw(r.right - ctx.leftPx) }];
  p.keepNext = true;
  return wdPara(wdPiecesToRuns(pieces), p, ctx);
}

async function wdList(list, ctx) {
  const lcs = getComputedStyle(list);
  let n = parseInt(list.getAttribute('start'), 10) || 1;
  let out = wdSpacer(parseFloat(lcs.marginTop) || 0, ctx);
  for (const li of Array.from(list.children)) {
    if (li.tagName !== 'LI' || !wdShown(li)) continue;
    const cs = getComputedStyle(li);
    const type = cs.listStyleType;
    const num = n++;
    let marker = '';
    if (type === 'disc') marker = '•';
    else if (type === 'circle') marker = '◦';
    else if (type === 'square') marker = '▪';
    else if (type === 'decimal' || (type !== 'none' && list.tagName === 'OL' && !/alpha|roman/.test(type))) marker = num + '.';
    else if (type === 'lower-alpha' || type === 'lower-latin') marker = String.fromCharCode(96 + ((num - 1) % 26) + 1) + ')';
    else if (type === 'upper-alpha' || type === 'upper-latin') marker = String.fromCharCode(64 + ((num - 1) % 26) + 1) + ')';
    else if (type === 'lower-roman') marker = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][num - 1] || num + '.';
    const left = Math.max(18, li.getBoundingClientRect().left - ctx.leftPx);
    const indTw = wdTw(left);
    const hang = marker ? Math.min(indTw, 300) : 0;
    const prefix = marker ? [{ t: 'text', s: marker, st: wdRunStyle(cs, ctx), keep: true }, { t: 'tab' }] : [];
    prefix.push(...wdPseudoPieces(li, '::before', ctx));
    out += await wdBlocks(li, { ...ctx }, { prefix, para: { ind: { left: indTw, hanging: hang }, tabs: [{ val: 'left', pos: indTw }], jc: 'left' }, own: true });
  }
  return out + wdSpacer(parseFloat(lcs.marginBottom) || 0, ctx);
}

/* Datentabelle (Aufgabentabellen, Vokabelliste, Selbstcheck, Notenschlüssel, Erwartungshorizont) */
async function wdDataTable(table, ctx) {
  const rows = Array.from(table.rows).filter(tr => wdShown(tr) && wdHasSize(tr));
  if (!rows.length) return '';
  const tRect = table.getBoundingClientRect();
  const xs = [];
  const addX = (x) => { if (!xs.some(v => Math.abs(v - x) < 1.5)) xs.push(x); };
  rows.forEach(tr => Array.from(tr.cells).filter(wdShown).forEach(td => { const r = td.getBoundingClientRect(); addX(r.left); addX(r.right); }));
  xs.sort((a, b) => a - b);
  const idx = (x) => xs.reduce((best, v, i) => Math.abs(v - x) < Math.abs(xs[best] - x) ? i : best, 0);
  const widthsPx = xs.slice(1).map((x, i) => x - xs[i]);
  const totalPx = widthsPx.reduce((s, w) => s + w, 0) || 1;
  const scale = Math.min(1, ctx.widthPx / totalPx);
  // Schmale Tabellen (Notenschlüssel, Selbstcheck): etwas Luft, damit „11,5“ in Word nicht umbricht
  const extra = Math.max(0, Math.min(6, (ctx.widthPx - totalPx) / widthsPx.length));
  const cols = widthsPx.map(w => wdTw(w * scale + extra));
  const occupied = {};   // "row,col" → { span, borders, shd } für rowspan
  const tableCs = getComputedStyle(table);
  const outRows = [];
  for (let ri = 0; ri < rows.length; ri++) {
    const tr = rows[ri];
    const trCs = getComputedStyle(tr);
    const cells = [];
    let col = 0;
    const fill = (until) => {
      while (col < until) {
        const occ = occupied[`${ri},${col}`];
        if (occ) { cells.push({ w: cols.slice(col, col + occ.span).reduce((s, w) => s + w, 0), span: occ.span, vMerge: 'continue', borders: occ.borders, shd: occ.shd }); col += occ.span; }
        else { cells.push({ w: cols[col], span: 1 }); col++; }
      }
    };
    for (const td of Array.from(tr.cells)) {
      if (!wdShown(td)) continue;
      const r = td.getBoundingClientRect();
      const start = idx(r.left), end = Math.max(start + 1, idx(r.right));
      fill(start);
      const cs = getComputedStyle(td);
      const span = end - start;
      const bg = wdHex(cs.backgroundColor) || wdHex(trCs.backgroundColor);
      const borders = wdCellBorders(cs);
      const sub = { ...ctx, leftPx: r.left + (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.borderLeftWidth) || 0), widthPx: r.width };
      const content = await wdBlocks(td, sub);
      const va = cs.verticalAlign === 'middle' ? 'center' : cs.verticalAlign === 'bottom' ? 'bottom' : 'top';
      const cell = { w: cols.slice(start, end).reduce((s, w) => s + w, 0), span, borders, shd: bg && bg !== 'FFFFFF' ? bg : null, mar: wdCellMar(cs), vAlign: va, content };
      const rs = parseInt(td.getAttribute('rowspan'), 10) || 1;
      if (rs > 1) {
        cell.vMerge = 'restart';
        for (let k = 1; k < rs; k++) occupied[`${ri + k},${start}`] = { span, borders, shd: cell.shd };
      }
      cells.push(cell);
      col = end;
    }
    fill(cols.length);
    outRows.push({ cells, header: tr.parentElement && tr.parentElement.tagName === 'THEAD' });
  }
  const ind = Math.max(0, tRect.left - ctx.leftPx);
  return wdSpacer(parseFloat(tableCs.marginTop) || 0, ctx)
    + wdTableXml(cols, outRows, { ind: wdTw(ind) })
    + wdSpacer(Math.max(3, parseFloat(tableCs.marginBottom) || 0), ctx);
}

/* Nebeneinander (Flex/Grid): Zeilen nach Lage bilden, je Zeile eine Tabelle ohne Rahmen */
async function wdFlex(el, cs, ctx, o = {}) {
  const nodes = Array.from(el.childNodes).filter(n => (n.nodeType === 3 && /\S/.test(n.nodeValue)) || (n.nodeType === 1 && wdShown(n) && wdHasSize(n)));
  if (!nodes.length) return '';
  const column = /flex/.test(cs.display) && /^column/.test(cs.flexDirection);
  const allInline = nodes.every(n => n.nodeType === 3 || wdIsInline(n, cs));
  if (allInline && !column) {
    const pieces = [...(o.prefix || [])];
    for (const n of nodes) {
      if (n.nodeType === 3) pieces.push(...wdTextPieces(n, el, ctx));
      else {
        if (pieces.length && /flex/.test(cs.display) && (parseFloat(cs.columnGap) || 0) > 2) pieces.push({ t: 'text', s: ' ', st: wdRunStyle(cs, ctx) });
        pieces.push(...await wdInline(n, ctx, {}));
      }
    }
    const p = { ...wdParaProps(el, cs, ctx, true), ...(o.para || {}) };
    if (/flex/.test(cs.display)) {
      if (/center/.test(cs.justifyContent)) p.jc = 'center';
      else if (/end|right/.test(cs.justifyContent)) p.jc = 'right';
    }
    return wdHasContent(pieces) ? wdPara(wdPiecesToRuns(pieces), p, ctx) : wdPara('', p, ctx);
  }
  const els = nodes.filter(n => n.nodeType === 1);
  let out = '';
  if (column) {
    for (const k of els) out += await wdChildBlock(k, el, cs, ctx);
    return out;
  }
  // Zeilen nach oberer Kante
  const rows = [];
  els.forEach(k => {
    const r = k.getBoundingClientRect();
    const row = rows.find(x => Math.abs(x.top - r.top) < 4 || (r.top < x.bottom - 4 && r.bottom > x.top + 4));
    if (row) { row.items.push(k); row.bottom = Math.max(row.bottom, r.bottom); }
    else rows.push({ top: r.top, bottom: r.bottom, items: [k] });
  });
  const ownBottom = wdBorderOf(cs, 'Bottom');
  let prevBottom = null;
  for (const [ri, row] of rows.entries()) {
    if (prevBottom !== null) out += wdSpacer(row.top - prevBottom, ctx);
    prevBottom = row.bottom;
    const lastRow = ri === rows.length - 1;
    if (row.items.length === 1 && !(lastRow && ownBottom)) {
      out += await wdChildBlock(row.items[0], el, cs, ctx);
      continue;
    }
    out += await wdLayoutTable(row.items, el, cs, ctx, lastRow ? ownBottom : null);
  }
  return out;
}

/* Kind eines Flex-Containers als eigener Block (Inline-Kinder bekommen einen eigenen Absatz) */
async function wdChildBlock(k, parent, pcs, ctx) {
  if (wdIsInline(k, pcs)) {
    const pieces = await wdInline(k, ctx, {});
    const p = wdParaProps(k, getComputedStyle(k), ctx, false);
    return wdHasContent(pieces) ? wdPara(wdPiecesToRuns(pieces), { ...p, before: 0, after: 0 }, ctx) : '';
  }
  return wdBlock(k, ctx);
}

async function wdLayoutTable(items, el, cs, ctx, bottomBorder) {
  const rects = items.map(k => k.getBoundingClientRect());
  const order = rects.map((r, i) => i).sort((a, b) => rects[a].left - rects[b].left);
  const its = order.map(i => items[i]), rs = order.map(i => rects[i]);
  const widthsPx = rs.map((r, i) => i < rs.length - 1 ? rs[i + 1].left - r.left : r.width);
  const elRect = el.getBoundingClientRect();
  const contentRight = elRect.right - (parseFloat(cs.paddingRight) || 0) - (parseFloat(cs.borderRightWidth) || 0);
  const contentLeft = wdContentLeft(el, cs);
  const groupLeft = rs[0].left, groupRight = rs[rs.length - 1].right;
  // Word setzt Text etwas breiter: schmale Gruppen (Fuchs mit Sprechblase) bekommen etwas Luft
  const slack = Math.max(0, (contentRight - contentLeft) - (groupRight - groupLeft));
  if (slack > 8) {
    const add = Math.min(slack - 4, widthsPx.length * 14);
    widthsPx.forEach((w, i) => { widthsPx[i] = w + add / widthsPx.length; });
  }
  const cols = widthsPx.map(w => Math.max(60, wdTw(w)));
  const rightAligned = contentRight - groupRight < 3 && groupLeft - contentLeft > 20;
  const va = /center/.test(cs.alignItems) ? 'center' : /end/.test(cs.alignItems) ? 'bottom' : 'top';
  const cells = [];
  let rowHeight = 0;
  for (const [i, k] of its.entries()) {
    const kcs = getComputedStyle(k);
    const sub = { ...ctx, leftPx: rs[i].left, widthPx: widthsPx[i] };
    const cell = { w: cols[i], vAlign: va, content: await wdChildBlock(k, el, cs, sub) };
    if (k.classList.contains('mk-card')) {
      const ob = wdOutlineBorder(kcs) || { val: 'dashed', sz: 6, color: '94A3B8' };
      cell.borders = { top: ob, left: ob, bottom: ob, right: ob };
      cell.vAlign = 'top';
      cell.content = await wdBlocks(k, { ...sub, leftPx: wdContentLeft(k, kcs) });
      cell.mar = wdCellMar(kcs);
      rowHeight = Math.max(rowHeight, rs[i].height);
    }
    cells.push(cell);
  }
  const borders = {};
  if (bottomBorder) borders.bottom = bottomBorder;
  if (bottomBorder) cells.forEach(c => { c.mar = { ...(c.mar || {}), bottom: Math.max((c.mar || {}).bottom || 0, wdTw(parseFloat(cs.paddingBottom) || 0)) }; });
  const ind = rightAligned ? 0 : Math.max(0, groupLeft - ctx.leftPx);
  return wdTableXml(cols, [{ cells, height: rowHeight ? wdTw(rowHeight) : 0, cantSplit: true }], { borders, jc: rightAligned ? 'right' : 'left', ind: wdTw(ind) })
    + wdSpacer(Math.max(2, parseFloat(cs.marginBottom) || 0), ctx);
}

function wdHasBlockChildren(el, cs) {
  return Array.from(el.children).some(k => wdShown(k) && !wdIsInline(k, cs));
}

async function wdBlock(el, ctx, o = {}) {
  if (!wdShown(el)) return '';
  const cs = getComputedStyle(el);
  const tag = el.tagName.toUpperCase();
  if (el.matches('.writing-lines-wrap, .writing-line')) return wdWritingLines(el, ctx);
  if (el.matches('.grid-box-area')) return wdGridBox(el, ctx);
  if (el.matches('.ws-task-head')) return wdTaskHead(el, cs, ctx);
  if (el.matches('.tb-wrap')) return wdBoardImage(el, ctx);
  if (el.matches('.ws-head-art')) {
    const pic = await wdHeadArtPiece(el, ctx);
    return pic ? wdPara(pic.x, { before: 0, after: 0 }, ctx) : '';
  }
  if (tag === 'TABLE') return wdDataTable(el, ctx);
  if (tag === 'UL' || tag === 'OL') return wdList(el, ctx);
  if (tag === 'IMG' || tag === 'SVG' || el.classList.contains('ws-school-logo')) {
    const pic = el.classList.contains('ws-school-logo') ? await wdSchoolLogoPiece(el, ctx) : tag === 'IMG' ? await wdImgPiece(el, ctx) : await wdSvgPiece(el, ctx);
    if (!pic) return '';
    const p = wdParaProps(el, cs, ctx, false);
    const pr = el.parentElement.getBoundingClientRect(), r = el.getBoundingClientRect();
    if (Math.abs((r.left - pr.left) - (pr.right - r.right)) < 6 && r.left - pr.left > 6) p.jc = 'center';
    return wdPara(pic.x, { jc: p.jc, before: wdTw(parseFloat(cs.marginTop) || 0), after: wdTw(parseFloat(cs.marginBottom) || 0) }, ctx);
  }
  // Aufgabenkasten: zusammenhalten (Word: „Absatz mit nächstem zusammenhalten“, außer am Ende)
  if (el.matches('.ws-block')) {
    const keepCtx = { ...ctx, keep: !el.matches('.ws-vocab-block') };
    let xml = wdIsBox(el, cs) ? await wdBox(el, cs, keepCtx) : (await wdBlocks(el, keepCtx)) + wdSpacer(Math.max(2, parseFloat(cs.marginBottom) || 0));
    const i = xml.lastIndexOf('<w:keepNext/>');
    if (i > -1) xml = xml.slice(0, i) + xml.slice(i + '<w:keepNext/>'.length);
    return xml;
  }
  if (wdIsBox(el, cs)) return wdBox(el, cs, ctx);
  if (/flex|grid/.test(cs.display)) {
    return wdSpacer(parseFloat(cs.marginTop) || 0, ctx) + await wdFlex(el, cs, ctx, o)
      + (wdBorderOf(cs, 'Bottom') ? '' : wdSpacer(parseFloat(cs.marginBottom) || 0, ctx));
  }
  if (wdHasBlockChildren(el, cs)) {
    return wdSpacer(parseFloat(cs.marginTop) || 0, ctx) + await wdBlocks(el, ctx, o) + wdSpacer(parseFloat(cs.marginBottom) || 0, ctx);
  }
  // Fließtext: ein Absatz
  const pieces = [...(o.prefix || []), ...wdPseudoPieces(el, '::before', ctx)];
  for (const node of el.childNodes) {
    if (node.nodeType === 3) pieces.push(...wdTextPieces(node, el, ctx));
    else if (node.nodeType === 1 && wdShown(node)) pieces.push(...await wdInline(node, ctx, {}));
  }
  pieces.push(...wdPseudoPieces(el, '::after', ctx));
  if (!wdHasContent(pieces) && !wdHasSize(el)) return '';
  return wdPara(wdPiecesToRuns(pieces), { ...wdParaProps(el, cs, ctx, true), ...(o.para || {}) }, ctx);
}

/* Inhalt eines Block-Elements in Lesereihenfolge: Text sammeln, bei Blöcken Absatz abschließen */
async function wdBlocks(container, ctx, o = {}) {
  const cs = getComputedStyle(container);
  if (/flex|grid/.test(cs.display) && !o.own) return wdFlex(container, cs, ctx, o);
  let out = '';
  let pieces = [...(o.prefix || [])];
  let prefixPending = !!(o.prefix && o.prefix.length);
  const base = wdParaProps(container, cs, ctx, false);
  const flush = () => {
    if (wdHasContent(pieces) && !(prefixPending && pieces.length === o.prefix.length && !o.prefix.some(p => p.t === 'text' && /\S/.test(p.s)))) {
      out += wdPara(wdPiecesToRuns(pieces), { ...base, before: 0, after: 0, ...(o.para || {}) }, ctx);
      prefixPending = false;
    } else if (prefixPending && wdHasContent(pieces)) {
      out += wdPara(wdPiecesToRuns(pieces), { ...base, before: 0, after: 0, ...(o.para || {}) }, ctx);
      prefixPending = false;
    }
    pieces = [];
  };
  for (const node of container.childNodes) {
    if (node.nodeType === 3) { pieces.push(...wdTextPieces(node, container, ctx)); continue; }
    if (node.nodeType !== 1 || !wdShown(node)) continue;
    if (wdIsInline(node, cs)) { pieces.push(...await wdInline(node, ctx, {})); continue; }
    if (prefixPending && pieces.length === o.prefix.length) {
      // Aufzählungszeichen vor den ersten Absatz im Listenpunkt setzen
      out += await wdBlock(node, ctx, { prefix: pieces, para: o.para });
      pieces = [];
      prefixPending = false;
      continue;
    }
    flush();
    out += await wdBlock(node, ctx);
  }
  flush();
  return out;
}

/* Tafelbild als ein Bild (Querformat) */
async function wdBoardImage(wrap, ctx) {
  const canvas = wrap.querySelector('.tb-canvas');
  if (!canvas) return '';
  canvas.style.transform = '';
  wrap.style.height = '';
  if (typeof tbDrawArrows === 'function') tbDrawArrows(canvas);
  const w = canvas.offsetWidth, h = canvas.offsetHeight;
  if (!w || !h) return '';
  const pic = await wdImagePiece(ctx, 'board|' + Math.random(), () => wdHtmlPng(canvas, w, h), w, h);
  if (!pic) throw new Error('Tafelbild ließ sich nicht als Bild einfügen');
  ctx.doc.landscape = true;
  return wdPara(pic.x, { jc: 'center', before: 0, after: 0 }, ctx);
}

/* ---------- Paket bauen ---------- */

function wdApplyTheme(sheet) {
  const mode = getWorksheetColorMode();
  const subjectEl = sheet.querySelector('[data-wd-id="wsHeaderSubject"]');
  if (!subjectEl) return;
  const subject = wsSubjectFromHeader(subjectEl);
  WS_THEME_VARS.forEach(v => sheet.style.removeProperty(v));
  sheet.classList.toggle('ws-color', mode !== 'bw');
  if (mode === 'bw') return;
  const c = mode === 'petrol' ? WS_PETROL : subject.color;
  sheet.style.setProperty('--ws-accent', c);
  sheet.style.setProperty('--ws-accent-ink', wsMixColor(c, -0.25));
  sheet.style.setProperty('--ws-accent-soft', wsMixColor(c, 0.9));
  sheet.style.setProperty('--ws-accent-line', wsMixColor(c, 0.55));
  sheet.style.setProperty('--ws-info-bg', wsMixColor(c, 0.9));
  sheet.style.setProperty('--ws-ex', wsMixColor(c, -0.25));
}

/* Unsichtbare Druck-Kopie eines Blatts. o: { className, style, solutions, points, selfCheck, theme } */
function wdSheetCopy(html, o) {
  const sheet = document.createElement('div');
  sheet.innerHTML = html;
  let cls = String(o.className || 'a4-sheet ws-color ws-fs-m').replace(/\b(hide-solutions|hide-points|hide-selfcheck|ws-board-mode|ws-cards-mode)\b/g, ' ');
  if (!o.solutions) cls += ' hide-solutions';
  if (!o.points) cls += ' hide-points';
  if (!o.selfCheck) cls += ' hide-selfcheck';
  if (sheet.querySelector('.tb-canvas')) cls += ' ws-board-mode';
  else if (sheet.querySelector('.mk-card')) cls += ' ws-cards-mode';
  if (o.detectTest && sheet.querySelector('.ws-test-meta .qt-topic')) cls += ' ws-test';
  sheet.className = cls.replace(/\s+/g, ' ').trim() + ' print-measure wd-sheet';
  if (o.style) sheet.setAttribute('style', o.style);
  sheet.querySelectorAll('[id]').forEach(el => {
    el.dataset.wdId = el.id;
    if (el.id === 'wsHeaderSubject') el.classList.add('ws-h-subject');
    if (el.id === 'wsHeaderTitle') el.classList.add('ws-h-title');
    el.removeAttribute('id');
  });
  sheet.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
  if (o.theme) wdApplyTheme(sheet);
  if (sheet.querySelector('.tb-canvas')) sheet.style.setProperty('width', '273mm', 'important');
  return sheet;
}

/* Seitenformat eines Abschnitts (A4 hoch oder quer, Rand 12 mm wie im Druck) */
function wdSectPr(landscape) {
  const pg = landscape
    ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>'
    : '<w:pgSz w:w="11906" w:h="16838"/>';
  return `<w:sectPr>${pg}<w:pgMar w:top="680" w:right="680" w:bottom="680" w:left="680" w:header="0" w:footer="0" w:gutter="0"/><w:cols w:space="708"/></w:sectPr>`;
}

function wdDocumentXml(body, landscape) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="${WD_A}" xmlns:pic="${WD_PIC}"><w:body>${body}${wdSectPr(landscape)}</w:body></w:document>`;
}

function wdStylesXml(basePx) {
  const sz = Math.round(basePx * 1.5);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="de-DE" w:eastAsia="de-DE" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Standard"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="table" w:default="1" w:styleId="NormaleTabelle"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>`;
}

const WD_SETTINGS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:zoom w:percent="100"/><w:defaultTabStop w:val="708"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:ulTrailSpace/><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`;

function wdPackage(body, doc, title, basePx) {
  const rels = doc.media.map(m => `<Relationship Id="${m.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('');
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${wdEsc(title)}</dc:title><dc:creator>Teacher’s Pet</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>` },
    { name: 'word/document.xml', data: wdDocumentXml(body, doc.landscape) },
    { name: 'word/styles.xml', data: wdStylesXml(basePx) },
    { name: 'word/settings.xml', data: WD_SETTINGS_XML },
    { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rIdSettings" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>${rels}</Relationships>` },
    ...doc.media.map(m => ({ name: `word/media/${m.name}`, data: m.bytes }))
  ];
  return wdZip(files);
}

/* Fertiges Element (Verlaufsplan, Begleitblatt) als unsichtbare Druckkopie vorbereiten; quer = Satzbreite 273 mm */
function wdPrepareCopy(el, landscape) {
  el.classList.add('print-measure', 'wd-sheet');
  if (landscape) {
    el.dataset.wdLandscape = '1';
    el.style.setProperty('width', '273mm', 'important');
  }
  return el;
}

/* sheets: HTML der Blätter (je eins pro Seite bzw. Fassung, opts wie wdSheetCopy) oder fertige Elemente
   aus wdPrepareCopy. Wechselt Hoch-/Querformat, beginnt in Word ein neuer Abschnitt. */
async function wdBuildDocx(sheets, opts = {}) {
  const doc = { media: [], pic: 1, cache: new Map(), landscape: false };
  const copies = sheets.map(x => (typeof x === 'string' ? wdSheetCopy(x, opts) : x));
  copies.forEach(s => document.body.appendChild(s));
  try {
    copies.forEach(s => {
      if (typeof rerenderAllFigures === 'function') rerenderAllFigures(s);
    });
    await Promise.all(copies.flatMap(s => Array.from(s.querySelectorAll('img')).map(img => img.decode().catch(() => {}))));
    const basePx = parseFloat(getComputedStyle(copies[0]).fontSize) || 15;
    let body = '';
    let prevLandscape = null;
    for (const s of copies) {
      const r = s.getBoundingClientRect();
      const ctx = { doc, basePx, leftPx: r.left, widthPx: r.width, keep: false };
      doc.landscape = false;
      const xml = await wdBlocks(s, ctx);
      const landscape = doc.landscape || s.dataset.wdLandscape === '1';   // Tafelbild setzt doc.landscape selbst
      if (prevLandscape !== null) {
        body += landscape === prevLandscape
          ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
          : `<w:p><w:pPr>${wdSectPr(prevLandscape)}</w:pPr></w:p>`;
      }
      body += xml;
      prevLandscape = landscape;
    }
    doc.landscape = !!prevLandscape;
    return wdPackage(body, doc, opts.title || 'Arbeitsblatt', basePx);
  } finally {
    copies.forEach(s => s.remove());
  }
}

function wdDownload(blob, title) {
  downloadBlob(blob, `${safeFileName(title || 'Arbeitsblatt')}.docx`);
}

/* ---------- Einstieg aus dem Editor und aus der Speicherübersicht ---------- */

let wdBusy = false;

async function exportWorksheetDocx() {
  if (wdBusy) return;
  const ws = document.getElementById('printArea');
  let sheets;
  if (typeof wvActive === 'function' && wvActive()) { wvStoreCurrent(); sheets = wsVersions.versions.map(v => v.html); }
  else sheets = [ws.innerHTML];
  const boardTitle = ws.querySelector('.tb-title')?.textContent.trim();
  const title = (ws.classList.contains('ws-board-mode') && boardTitle ? 'Tafelbild ' + boardTitle : '')
    || (document.getElementById('wsHeaderTitle')?.textContent || '').trim() || 'Arbeitsblatt';
  wdBusy = true;
  showToast('Word-Datei wird erstellt …');
  try {
    const blob = await wdBuildDocx(sheets, {
      title, className: ws.className, style: ws.getAttribute('style'),
      solutions: showSolutions, points: showPoints, selfCheck: showSelfCheck
    });
    wdDownload(blob, title);
    showToast(sheets.length > 1 ? `Word-Datei mit ${sheets.length} Fassungen erstellt.` : 'Word-Datei (.docx) erstellt.');
  } catch (err) {
    console.warn('docx-Export', err);
    showToast('Die .docx-Datei ließ sich nicht erstellen. Du bekommst das einfache Word-Format.');
    exportWorksheetDocLegacy();
  } finally {
    wdBusy = false;
  }
}

/* Gespeichertes Material (Speicherübersicht): alle Fassungen bzw. Versionen, mit Lösungen und Punkten */
async function exportStoredWorksheetDocx(mat) {
  const sheets = (mat.variants && mat.variants.length ? mat.variants.map(v => v.html) : [mat.html])
    .concat((mat.versions || []).map(v => v.html)).filter(Boolean);
  const title = mat.title || 'Arbeitsblatt';
  const blob = await wdBuildDocx(sheets, {
    title, className: 'a4-sheet ws-fs-m', solutions: true, points: true, selfCheck: true, theme: true, detectTest: true
  });
  wdDownload(blob, title);
}

/* ---------- Verlaufsplan (lessonplan.js) und Begleitblatt (exam.js) ---------- */

async function wdExportWithFallback(build, title, fallback) {
  if (wdBusy) return;
  wdBusy = true;
  showToast('Word-Datei wird erstellt …');
  try {
    wdDownload(await build(), title);
    showToast('Word-Datei (.docx) erstellt.');
  } catch (err) {
    console.warn('docx-Export', err);
    showToast('Die .docx-Datei ließ sich nicht erstellen. Du bekommst das einfache Word-Format.');
    fallback();
  } finally {
    wdBusy = false;
  }
}

/* Plan (quer beim Unterrichtsbesuch), dann jedes Material, auf Wunsch mit Lösungsblatt – wie das Druckpaket */
function exportLessonPlanDocx() {
  const plan = activeLessonPlan;
  if (!plan) return;
  storeCurrentPlanMaterial();
  renderLessonPlanSheet();
  const area = document.getElementById('planArea');
  const ws = document.getElementById('printArea');
  const build = () => {
    const sheets = [wdPrepareCopy(lpSheetCopy(area.innerHTML, area.className, area.getAttribute('style')), plan.landscape)];
    plan.materials.filter(m => m.html).forEach(m => {
      [false, ...(plan.bundleSolutions ? [true] : [])].forEach(withSol => {
        const cls = ws.className.replace(/\bhide-solutions\b/g, '') + (withSol ? '' : ' hide-solutions');
        const sheet = lpSheetCopy(m.html, cls, ws.getAttribute('style'));
        if (withSol) sheet.querySelector('.ws-h-title')?.insertAdjacentText('beforeend', ' – Lösung');
        sheets.push(wdPrepareCopy(sheet, false));
      });
    });
    return wdBuildDocx(sheets, { title: plan.title });
  };
  return wdExportWithFallback(build, plan.title, exportLessonPlanDocLegacy);
}

/* CSS des Begleitblatts (für den Druck im eigenen Fenster geschrieben) auf .wd-companion begrenzen */
function wdScopedCss(css, scope) {
  return css.replace(/@page\s*\{[^}]*\}/g, '').replace(/([^{}]+)\{/g, (m, sel) =>
    sel.split(',').map(x => {
      x = x.trim();
      return x === 'body' ? scope : `${scope} ${x}`;
    }).join(', ') + '{');
}

function exportExamCompanionDocx() {
  const doc = examCompanionHtml();
  if (!doc) return showToast('Bitte zuerst eine Klassenarbeit erstellen oder öffnen.');
  if (!document.getElementById('wdCompanionCss')) {
    const st = document.createElement('style');
    st.id = 'wdCompanionCss';
    st.textContent = wdScopedCss(EX_COMPANION_CSS, '.wd-companion');
    document.head.appendChild(st);
  }
  const build = () => {
    const el = document.createElement('div');
    el.className = 'wd-companion';
    el.innerHTML = doc.body;
    return wdBuildDocx([wdPrepareCopy(el, false)], { title: doc.title });
  };
  return wdExportWithFallback(build, doc.title, exportExamCompanionDocLegacy);
}
