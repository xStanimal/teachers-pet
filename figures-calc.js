/* =========================================================
   BERECHNETE GRAFIKEN: Strahlengang (rays), Schalenmodell (atom), Kreuzungsschema (punnett),
   Uhr (clock), Brüche (fraction), Zahlenmauer (numberwall), Zwanzigerfeld (dotfield), Körper (solid), Dreieck (triangle)
   Die KI nennt nur die Angaben (z. B. f und g). Alles, was sich daraus ergibt (Bildweite, Zeigerstellung, Steine der Mauer,
   Verhältnisse), rechnet die App; die Ergebnisse stehen nur in der Lösung (.fig-sol).
   show: "full" = alles sichtbar, "construct" = Ergebnis nur in der Lösung, weitere Werte je Typ.
   ========================================================= */

const CA_INK = '#1f2937', CA_SOL = '#15803d';

const caNum = (v, d) => { const n = typeof v === 'number' ? v : parseFloat(figStr(v).replace(',', '.')); return Number.isFinite(n) ? n : d; };
const caInt = (v, d, min, max) => Math.min(max, Math.max(min, Math.round(caNum(v, d))));
const caSol = (g) => svgEl('g', { class: 'fig-sol' }, g);
const caStu = (g) => svgEl('g', { class: 'fig-stu' }, g);
const caPath = (g, d, w = 1.5, color = CA_INK, dash, fill = 'none') => svgEl('path', { d, style: `fill:${fill};stroke:${color};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round${dash ? ';stroke-dasharray:' + dash : ''}` }, g);
const caLine = (g, x1, y1, x2, y2, w, color, dash) => caPath(g, `M${x1} ${y1}L${x2} ${y2}`, w, color, dash);
const caProblem = (svg, text) => { svg.dataset.figProblem = text; };
const caBlankKeys = (v) => new Set(figArr(v).map(x => figStr(x).toLowerCase()));

/* Linie mit Pfeilspitze in der Mitte (Lichtstrahl) */
function caRay(g, x1, y1, x2, y2, color, w = 1.8) {
  caLine(g, x1, y1, x2, y2, w, color);
  const an = Math.atan2(y2 - y1, x2 - x1), t = 0.55;
  svgArrowHead(g, x1 + (x2 - x1) * t + 5 * Math.cos(an), y1 + (y2 - y1) * t + 5 * Math.sin(an), an, 9, 'sk-head').setAttribute('style', `fill:${color};stroke:none`);
}
function caArrow(g, x1, y1, x2, y2, color, w = 3) {
  const an = Math.atan2(y2 - y1, x2 - x1), s = Math.min(11, Math.hypot(x2 - x1, y2 - y1) * 0.5);
  caLine(g, x1, y1, x2 - s * 0.7 * Math.cos(an), y2 - s * 0.7 * Math.sin(an), w, color);
  svgArrowHead(g, x2, y2, an, s, 'sk-head').setAttribute('style', `fill:${color};stroke:none`);
}

/* gleich große Felder nebeneinander, mehrere Reihen, letzte Reihe mittig; draw(g, item, i) zeichnet um x = 0 */
function caGrid(svg, items, cellW, cellH, draw) {
  const per = Math.max(1, Math.min(items.length, Math.floor(FIG_W / cellW)));
  items.forEach((it, i) => {
    const row = Math.floor(i / per), inRow = Math.min(per, items.length - row * per), w = FIG_W / per;
    const x = FIG_W / 2 + ((i % per) - (inRow - 1) / 2) * w;
    draw(svgEl('g', { transform: `translate(${x} ${row * cellH + 4})` }, svg), it, i);
  });
  return Math.ceil(items.length / per) * cellH + 6;
}
function caItems(spec, key, max) {
  const list = figArr(spec[key]).filter(x => x && typeof x === 'object').slice(0, max);
  return list.length ? list : [spec];
}

/* ---------- Strahlengang ---------- */

const CA_MEDIA = { luft: ['Luft', 1], wasser: ['Wasser', 1.33], glas: ['Glas', 1.52], plexiglas: ['Plexiglas', 1.49], diamant: ['Diamant', 2.42], eis: ['Eis', 1.31] };

/* Linsengleichung: Bildweite b und Bildgröße B (negativ = virtuell bzw. aufrecht wird getrennt gemeldet); null = kein Bild */
function caLens(type, f, g, G) {
  const F = type === 'concave' ? -Math.abs(f) : Math.abs(f);
  if (Math.abs(g - F) < 1e-9) return { F, b: null, B: null };
  const b = F * g / (g - F);
  return { F, b, B: Math.abs(b) / g * G, real: b > 0 };
}
/* Brechung: Winkel im zweiten Stoff in Grad, null = Totalreflexion */
function caSnell(n1, n2, alpha) {
  const s = n1 * Math.sin(alpha * Math.PI / 180) / n2;
  return s > 1 ? null : Math.asin(s) * 180 / Math.PI;
}

function renderRaysFigure(spec, ctx) {
  const svg = ctx.svg, type = figStr(spec.type).toLowerCase();
  if (type === 'refraction' || type === 'reflection') return caRefraction(spec, svg, type);
  const concave = type === 'concave' || figStr(spec.lens).toLowerCase() === 'concave';
  const f = Math.abs(caNum(spec.f, 0)), g = Math.abs(caNum(spec.g, 0)), G = Math.abs(caNum(spec.G, 0)) || 2;
  if (!f || !g) throw new Error('Strahlengang: Brennweite f und Gegenstandsweite g fehlen.');
  const r = caLens(concave ? 'concave' : 'convex', f, g, G), construct = figStr(spec.show) === 'construct', label = figStr(spec.show) === 'label';
  const left = Math.max(g, f * 1.1, !r.real && r.b ? -r.b : 0) * 1.08, right = Math.max(r.real ? r.b * 1.12 : f * 1.6, f * 1.15);
  const top = Math.max(G, !r.real && r.B || 0), bottom = r.real ? r.B : 0;
  if (r.B && r.B / G > 5) caProblem(svg, 'Das Bild ist mehr als fünfmal so groß wie der Gegenstand, g weiter von f weg wählen');
  const sx = 660 / (left + right);
  let sy = sx, note = '';
  if ((top + bottom) * sx > 250) sy = 250 / (top + bottom);
  else if (G * sx < 34) sy = Math.min(34 / G, 250 / (top + bottom));
  if (Math.abs(sy / sx - 1) > 0.02) note = 'Höhen und Längen sind nicht im gleichen Maßstab gezeichnet.';
  const X = v => 20 + (left + v) * sx, lensH = Math.max(top, bottom, G) * sy + 22, y0 = Math.max(lensH, top * sy + 22) + 24, Y = v => y0 - v * sy;
  const bot = y0 + Math.max(lensH, bottom * sy + 20);
  // Achse, Skala, Linse, Brennpunkte
  caLine(svg, 12, y0, 688, y0, 1.2, CA_INK);
  const step = figNiceStep(left + right, 14);
  for (let v = -Math.floor(left / step) * step; v <= right; v += step) caLine(svg, X(v), y0 - 3, X(v), y0 + 3, 1, CA_INK);
  const lx = X(0), lt = y0 - lensH, lb = y0 + lensH;
  caPath(svg, concave ? `M${lx - 11} ${lt}H${lx + 11}Q${lx - 3} ${y0} ${lx + 11} ${lb}H${lx - 11}Q${lx + 3} ${y0} ${lx - 11} ${lt}Z` : `M${lx} ${lt}Q${lx + 22} ${y0} ${lx} ${lb}Q${lx - 22} ${y0} ${lx} ${lt}Z`, 1.3, '#3b3630', null, 'var(--sa-sky)');
  caLine(svg, lx, lt, lx, lb, 1, CA_INK, '5 4');
  const text = (gr, x, y, t, o) => svgLabel(gr, x, y, t, { size: 13, anchor: 'middle', ...o });
  text(svg, lx, lt - 8, concave ? 'Zerstreuungslinse' : 'Sammellinse', { blank: label });
  [[-f, 'F'], [f, 'F′']].forEach(([v, n]) => { svgEl('circle', { cx: X(v), cy: y0, r: 3.2, style: `fill:${CA_INK}` }, svg); svgText(svg, X(v) + (v < 0 ? -7 : 14), v < 0 ? y0 + 18 : y0 - 7, n, { size: 14, weight: 700, anchor: 'middle' }); });
  // Gegenstand
  caArrow(svg, X(-g), y0, X(-g), Y(G), 'var(--sa-pin)', 3.6);
  const below = r.b !== null && !r.real;
  text(svg, Math.max(48, X(-g)), below && !concave ? y0 + 34 : Y(G) - 8, 'Gegenstand', { blank: label });
  // Strahlen und Bild
  const out = construct ? caSol(svg) : svg, c1 = '#c2410c', c2 = '#1d4ed8', c3 = CA_SOL, xr = right * 0.995;
  const slope1 = -G / r.F, s2 = -G / g;
  const clip = (x, y, s) => { const lim = (s < 0 ? -(lensH / sy) : lensH / sy); const xe = s ? Math.min(xr, x + (lim - y) / s) : xr; return [xe, y + s * (xe - x)]; };
  caRay(out, X(-g), Y(G), X(0), Y(G), c1); { const [x, y] = clip(0, G, slope1); caRay(out, X(0), Y(G), X(x), Y(y), c1); }
  caRay(out, X(-g), Y(G), X(0), Y(0), c2); { const [x, y] = clip(0, 0, s2); caRay(out, X(0), Y(0), X(x), Y(y), c2); }
  if (r.real) { caRay(out, X(-g), Y(G), X(0), Y(-r.B), c3); caRay(out, X(0), Y(-r.B), X(xr), Y(-r.B), c3); }
  if (r.b !== null) {
    if (!r.real) {
      caLine(out, X(0), Y(G), X(concave ? -f : r.b), concave ? y0 : Y(r.B), 1.3, c1, '6 5');
      if (!concave) caLine(out, X(-g), Y(G), X(r.b), Y(r.B), 1.3, c2, '6 5');
    }
    caArrow(out, X(r.b), y0, X(r.b), Y(r.real ? -r.B : r.B), r.real ? CA_INK : '#6b7280', 3.6);
    const bx = Math.min(650, Math.max(46, X(r.b)));
    text(out, bx, r.real ? Y(-r.B) + 17 : concave ? y0 + 34 : Y(r.B) - 8, r.real ? 'Bild' : 'virtuelles Bild', { blank: label });
  }
  let y = bot + 16;
  const given = `f = ${figNum(f)} cm,  g = ${figNum(g)} cm,  G = ${figNum(G)} cm` + (spec.scale === false ? '' : `  (Skala: 1 Strich = ${figNum(step)} cm)`);
  svgText(svg, FIG_W / 2, y, given, { size: 12.5, anchor: 'middle' });
  if (note) svgText(svg, FIG_W / 2, y += 16, note, { size: 11, anchor: 'middle' });
  y += 18;
  const res = r.b === null ? 'Der Gegenstand steht im Brennpunkt: Die Strahlen verlaufen hinter der Linse parallel, es entsteht kein Bild.'
    : `b = ${figNum(Math.abs(r.b), 1)} cm${r.real ? '' : ' (auf der Seite des Gegenstands)'}, B = ${figNum(r.B, 1)} cm; Bild: ${r.real ? 'reell, umgekehrt' : 'virtuell, aufrecht'}, ${Math.abs(r.B - G) < 0.005 ? 'gleich groß' : r.B > G ? 'vergrößert' : 'verkleinert'}`;
  svgText(caSol(svg), FIG_W / 2, y, res, { size: 12.5, anchor: 'middle', cls: 'fig-sol-text' });
  return { height: y + 8 };
}

function caRefraction(spec, svg, type) {
  const medium = (v, d) => CA_MEDIA[figStr(v).toLowerCase().trim()] || (caNum(v, 0) >= 1 ? [`n = ${figNum(caNum(v))}`, caNum(v)] : CA_MEDIA[d]);
  const m1 = medium(spec.from, 'luft'), m2 = medium(spec.to, 'glas'), refl = type === 'reflection';
  const a = Math.min(85, Math.max(0, caNum(spec.angle, 40))), beta = refl ? a : caSnell(m1[1], m2[1], a);
  const construct = figStr(spec.show) === 'construct', label = figStr(spec.show) === 'label', blankA = construct || !!spec.blankAngle;
  const cx = 350, cy = 158, R = 142, h = refl ? 196 : 310, rad = d => d * Math.PI / 180;
  if (refl) {
    svgEl('rect', { x: 130, y: cy, width: 440, height: 9, class: 'sa sa-sky' }, svg);
    for (let x = 138; x < 570; x += 14) caLine(svg, x, cy + 20, x + 9, cy + 9, 1, CA_INK);
  } else {
    svgEl('rect', { x: 130, y: 6, width: 440, height: cy - 6, class: 'sa sa-none' }, svg);
    svgEl('rect', { x: 130, y: cy, width: 440, height: h - cy - 6, class: 'sa ' + (m2[1] > m1[1] ? 'sa-sky' : 'sa-none') }, svg);
    if (m1[1] > m2[1]) svg.insertBefore(svgEl('rect', { x: 130, y: 6, width: 440, height: cy - 6, class: 'sa sa-sky' }, svg), svg.firstChild);
    svgText(svg, 560, 24, m1[0], { size: 13.5, weight: 700, anchor: 'end' });
    svgText(svg, 560, h - 16, m2[0], { size: 13.5, weight: 700, anchor: 'end' });
  }
  caLine(svg, cx, 12, cx, refl ? cy : h - 12, 1.2, CA_INK, '7 5');
  svgLabel(svg, 122, 24, 'Lot', { size: 13, anchor: 'end', blank: label });
  caLine(svg, 128, 20, cx - 3, 20, 0.8, '#4b5563');
  const ray = (gr, deg, down, color) => [cx + R * Math.sin(rad(deg)), cy + (down ? 1 : -1) * R * Math.cos(rad(deg))].concat(gr, color);
  const arc = (gr, from, to, r0, sym) => {
    if (Math.abs(to - from) < 4) return;
    const p = d => [cx + r0 * Math.sin(rad(d)), cy - r0 * Math.cos(rad(d))], [x1, y1] = p(from), [x2, y2] = p(to), [tx, ty] = (d => [cx + (r0 + 14) * Math.sin(rad(d)), cy - (r0 + 14) * Math.cos(rad(d))])((from + to) / 2);
    caPath(gr, `M${x1} ${y1}A${r0} ${r0} 0 0 ${to > from ? 1 : 0} ${x2} ${y2}`, 1.3);
    svgText(gr, tx, ty + 5, sym, { size: 14, weight: 700, anchor: 'middle' });
  };
  const [ix, iy] = ray(svg, -a, false);
  caRay(svg, ix, iy, cx, cy, '#c2410c', 2.4);
  arc(svg, 0, -a, 44, 'α');
  svgLabel(svg, 122, Math.max(56, Math.min(cy - 12, iy + 24)), 'einfallender Strahl', { size: 13, anchor: 'end', blank: label, maxWidth: 110 });
  const out = construct ? caSol(svg) : svg, total = !refl && beta === null;
  if (refl || total) {
    const [x, y] = ray(out, a, false);
    caRay(out, cx, cy, x, y, '#c2410c', 2.4); arc(out, 0, a, 44, refl ? 'β' : 'α′');
    svgLabel(out, 578, Math.max(56, Math.min(cy - 12, y + 24)), 'reflektierter Strahl', { size: 13, blank: label, maxWidth: 110 });
  } else {
    const [x, y] = ray(out, beta, true);
    caRay(out, cx, cy, x, y, '#c2410c', 2.4); arc(out, 180, 180 - beta, 56, 'β');
    svgLabel(out, 578, y - 20, 'gebrochener Strahl', { size: 13, blank: label, maxWidth: 110 });
  }
  let y = h + 14;
  const res = total ? 'Totalreflexion: Das Licht wird vollständig zurückgeworfen.' : `β = ${figNum(beta, refl ? 1 : 0)}°`;
  svgText(svg, blankA ? 230 : 350, y, `α = ${figNum(a)}°` + (blankA ? '' : total ? '; ' + res : `,  ${res}`), { size: 13, anchor: 'middle' });
  if (blankA) {
    svgText(caStu(svg), 330, y, 'β = ______', { size: 13 });
    svgText(caSol(svg), 330, y, res, { size: 13, cls: 'fig-sol-text' });
  }
  return { height: y + 8 };
}

/* ---------- Schalenmodell ---------- */

const CA_ELEMENTS = [['H', 'Wasserstoff'], ['He', 'Helium'], ['Li', 'Lithium'], ['Be', 'Beryllium'], ['B', 'Bor'], ['C', 'Kohlenstoff'], ['N', 'Stickstoff'], ['O', 'Sauerstoff'],
  ['F', 'Fluor'], ['Ne', 'Neon'], ['Na', 'Natrium'], ['Mg', 'Magnesium'], ['Al', 'Aluminium'], ['Si', 'Silicium'], ['P', 'Phosphor'], ['S', 'Schwefel'], ['Cl', 'Chlor'], ['Ar', 'Argon'], ['K', 'Kalium'], ['Ca', 'Calcium']];

const CA_ANIONS = { H: 'Hydrid', N: 'Nitrid', O: 'Oxid', F: 'Fluorid', P: 'Phosphid', S: 'Sulfid', Cl: 'Chlorid' };

function caShells(electrons) {
  const out = [];
  for (const cap of [2, 8, 8, 2]) { if (electrons <= 0) break; out.push(Math.min(cap, electrons)); electrons -= cap; }
  return out;
}

function renderAtomFigure(spec, ctx) {
  const items = caItems(spec, 'atoms', 6).map(it => {
    const key = figStr(it.element).trim(), z = CA_ELEMENTS.findIndex(([s, n], i) => s === key || n.toLowerCase() === key.toLowerCase() || String(i + 1) === key) + 1;
    if (!z) throw new Error(`Schalenmodell: „${key}" geht nicht, möglich sind die Elemente 1 bis 20 (Wasserstoff bis Calcium).`);
    const charge = caInt(it.charge, 0, -4, 4), e = z - charge;
    if (e < 0) throw new Error('Schalenmodell: Die Ladung ist größer als die Zahl der Elektronen.');
    if (charge && ![0, 2, 10, 18].includes(e)) caProblem(ctx.svg, `Ein ${CA_ELEMENTS[z - 1][1]}-Ion mit dieser Ladung ist unüblich, Ladung prüfen`);
    return { z, charge, e, shells: caShells(e), rings: Math.max(1, caShells(z).length, caShells(e).length), show: figStr(it.show || spec.show), sym: CA_ELEMENTS[z - 1][0], name: CA_ELEMENTS[z - 1][1] };
  });
  const maxR = 30 + Math.max(...items.map(i => i.rings)) * 21, cellW = items.length > 3 ? Math.max(230, maxR * 2 + 20) : Math.max(228, maxR * 2 + 20), cellH = maxR * 2 + 62;
  const h = caGrid(ctx.svg, items, cellW, cellH, (g, a) => {
    const cy = maxR + 8, sup = a.charge ? (Math.abs(a.charge) > 1 ? FIG_SUP[Math.abs(a.charge)] : '') + (a.charge > 0 ? '⁺' : '⁻') : '';
    a.shells.concat(Array(Math.max(0, a.rings - a.shells.length)).fill(0)).forEach((n, s) => { if (n || a.show === 'construct') svgEl('circle', { cx: 0, cy, r: 30 + (s + 1) * 21 - 6, style: `fill:none;stroke:${CA_INK};stroke-width:1.2` }, g); });
    svgEl('circle', { cx: 0, cy, r: 22, class: 'sa sa-orange' }, g);
    svgLabel(g, 0, cy + 5, a.z + '+', { size: 15, weight: 700, anchor: 'middle', blank: a.show === 'core', minWidth: 30 });
    const eg = a.show === 'construct' ? caSol(g) : g;
    a.shells.forEach((n, s) => {
      const r = 30 + (s + 1) * 21 - 6;
      for (let i = 0; i < n; i++) {
        // ab 5 Elektronen paarweise, wie im Schulbuch
        const ang = n <= 4 ? -90 + i * 360 / Math.max(n, 1) : -90 + (i % 4) * 90 + (i >= 4 ? 9 : (i < n - 4 ? -9 : 0));
        svgEl('circle', { cx: (r * Math.cos(ang * Math.PI / 180)).toFixed(1), cy: (cy + r * Math.sin(ang * Math.PI / 180)).toFixed(1), r: 4.6, class: 'sa sa-navy' }, eg);
      }
    });
    svgLabel(g, 0, cy + maxR + 16, `${a.charge < 0 && CA_ANIONS[a.sym] || a.name}-${a.charge ? 'Ion' : 'Atom'} (${a.sym}${sup})`, { size: 13.5, weight: 700, anchor: 'middle', blank: a.show === 'name', minWidth: 130 });
    svgText(caSol(g), 0, cy + maxR + 34, a.e ? `${a.z} Protonen, ${a.e} Elektronen (${a.shells.join(' | ')})` : `${a.z} Proton${a.z > 1 ? 'en' : ''}, keine Elektronen`, { size: 12, anchor: 'middle', cls: 'fig-sol-text' });
  });
  return { height: h };
}

/* ---------- Kreuzungsschema ---------- */

function caGametes(gt) {
  const pairs = gt.match(/../g);
  return pairs.reduce((list, p) => list.flatMap(x => [x + p[0], x + p[1]]), ['']);
}
function caCross(p1, p2) {
  const a = caGametes(p1), b = caGametes(p2);
  const join = (x, y) => [...x].map((c, i) => [c, y[i]].sort((m, n) => (m === m.toUpperCase() ? 0 : 1) - (n === n.toUpperCase() ? 0 : 1)).join('')).join('');
  return { a, b, cells: a.map(x => b.map(y => join(x, y))) };
}
function caRatio(list) {
  const m = new Map(); list.forEach(x => m.set(x, (m.get(x) || 0) + 1));
  const e = [...m.entries()].sort((x, y) => y[1] - x[1]), gcd = (x, y) => y ? gcd(y, x % y) : x, d = e.reduce((s, x) => gcd(s, x[1]), 0) || 1;
  return e.map(([k, n]) => [k, n / d]);
}

function renderPunnettFigure(spec, ctx) {
  const svg = ctx.svg, ok = /^([A-Za-z]{2}){1,2}$/;
  const clean = v => figStr(v).replace(/[^A-Za-z]/g, '');
  const p1 = clean(spec.parent1), p2 = clean(spec.parent2);
  const loci = s => (s.match(/../g) || []).map(p => p[0].toLowerCase() === p[1].toLowerCase() ? p[0].toLowerCase() : '?').join('');
  if (!ok.test(p1) || !ok.test(p2) || loci(p1) !== loci(p2) || loci(p1).includes('?')) throw new Error('Kreuzungsschema: Genotypen wie "Aa" oder "AaBb" angeben, bei beiden Eltern dieselben Buchstaben.');
  const { a, b, cells } = caCross(p1, p2), n = a.length, cw = n > 2 ? 84 : 110, ch = n > 2 ? 30 : 40, x0 = (FIG_W - cw * (n + 1)) / 2, construct = figStr(spec.show) === 'construct', hideG = construct && !!spec.blankGametes;
  let y = 20;
  svgText(svg, FIG_W / 2, y, `Eltern (P):  ${p1}  ×  ${p2}`, { size: 14, weight: 700, anchor: 'middle' });
  y += 14;
  const cell = (r, c, t, head, sol) => {
    svgEl('rect', { x: x0 + c * cw, y: y + r * ch, width: cw, height: ch, class: 'sa ' + (head ? 'sa-sky' : 'sa-none') }, svg);
    if (t) svgText(sol ? caSol(svg) : svg, x0 + (c + 0.5) * cw, y + (r + 0.5) * ch + 5, t, { size: 14.5, weight: head ? 700 : undefined, anchor: 'middle', cls: sol ? 'fig-sol-text' : undefined });
  };
  cell(0, 0, 'Keimzellen', true); b.forEach((t, i) => cell(0, i + 1, t, true, hideG));
  a.forEach((t, r) => { cell(r + 1, 0, t, true, hideG); cells[r].forEach((c, i) => cell(r + 1, i + 1, c, false, construct)); });
  y += (n + 1) * ch + 18;
  const traits = spec.traits && typeof spec.traits === 'object' ? Object.fromEntries(Object.entries(spec.traits).map(([k, v]) => [k, figStr(v)]).filter(([k, v]) => v && /^[A-Za-z]{1,2}$/.test(k))) : {};
  const T = Object.entries(traits);
  if (T.length) { const r = svgText(svg, FIG_W / 2, y, T.map(([k, v]) => `${k} = ${v}`).join('   '), { size: 12.5, anchor: 'middle', maxWidth: 660 }); y += r.height + 3; }
  const all = cells.flat(), pheno = gt => gt.match(/../g).map(p => traits[p] || traits[p[0]]).join(', ');
  const sol = caSol(svg), say = (t) => { const r = svgText(sol, FIG_W / 2, y, t, { size: 12.5, anchor: 'middle', cls: 'fig-sol-text', maxWidth: 660 }); y += r.height + 3; };
  const fmt = l => l.map(x => x[0]).join(' : ') + (l.length > 1 ? ' = ' + l.map(x => x[1]).join(' : ') : ' (100 %)');
  say('Genotypen: ' + fmt(caRatio(all)));
  if (loci(p1).split('').every(l => traits[l] && traits[l.toUpperCase()])) say('Phänotypen: ' + fmt(caRatio(all.map(pheno))));
  return { height: y + 2 };
}

/* ---------- Uhr ---------- */

const CA_EN = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const CA_DE = ['', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
const caEnNum = n => n <= 20 ? CA_EN[n] : 'twenty-' + CA_EN[n - 20];

/* Uhrzeit in Worten (de, en), sonst null */
function caTimeWords(h, m, lang) {
  const H = ((h + 11) % 12) + 1, next = (H % 12) + 1;
  if (lang === 'en') {
    if (!m) return `${CA_EN[H]} o’clock`;
    if (m === 30) return `half past ${CA_EN[H]}`;
    const k = m < 30 ? m : 60 - m, unit = k === 15 ? 'quarter' : caEnNum(k) + (k % 5 ? (k === 1 ? ' minute' : ' minutes') : '');
    return `${unit} ${m < 30 ? 'past' : 'to'} ${CA_EN[m < 30 ? H : next]}`;
  }
  if (lang === 'de') {
    if (!m) return H === 1 ? 'ein Uhr' : `${CA_DE[H]} Uhr`;
    const w = { 5: ['fünf nach', H], 10: ['zehn nach', H], 15: ['Viertel nach', H], 20: ['zwanzig nach', H], 25: ['fünf vor halb', next], 30: ['halb', next], 35: ['fünf nach halb', next], 40: ['zwanzig vor', next], 45: ['Viertel vor', next], 50: ['zehn vor', next], 55: ['fünf vor', next] }[m];
    return w ? `${w[0]} ${CA_DE[w[1]]}` : null;
  }
  return null;
}

function renderClockFigure(spec, ctx) {
  const lang = figStr(spec.lang).toLowerCase() || 'de';
  const items = caItems(spec, 'clocks', 12).map(it => {
    const m = figStr(it.time).match(/(\d{1,2})\s*[:.h]\s*(\d{2})/);
    if (!m || +m[1] > 24 || +m[2] > 59) throw new Error('Uhr: Uhrzeit als "14:30" angeben.');
    return { h: +m[1] % 24, m: +m[2], show: figStr(it.show || spec.show) };
  });
  const words = !!spec.words, cellW = items.length === 1 ? 300 : 172;
  const h = caGrid(ctx.svg, items, cellW, words ? 196 : 184, (g, t) => {
    const cy = 72, R = 66, draw = t.show === 'draw', full = t.show === 'full';
    svgEl('circle', { cx: 0, cy, r: R, class: 'sa sa-white' }, g);
    for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30, r1 = i % 5 ? R - 4 : R - 8; caLine(g, r1 * Math.sin(a), cy - r1 * Math.cos(a), (R - 1) * Math.sin(a), cy - (R - 1) * Math.cos(a), i % 5 ? 0.8 : 1.8); }
    for (let i = 1; i <= 12; i++) { const a = i * Math.PI / 6; svgText(g, (R - 18) * Math.sin(a), cy - (R - 18) * Math.cos(a) + 4.5, String(i), { size: 13, weight: 700, anchor: 'middle' }); }
    const hands = draw ? caSol(g) : g, hand = (deg, len, w, c) => { const a = deg * Math.PI / 180; caLine(hands, 0, cy, len * Math.sin(a), cy - len * Math.cos(a), w, c); };
    hand((t.h % 12) * 30 + t.m / 2, 25, 5, draw ? CA_SOL : CA_INK); hand(t.m * 6, 39, 3, draw ? CA_SOL : '#c2410c');
    svgEl('circle', { cx: 0, cy, r: 4, style: `fill:${CA_INK}` }, g);
    const digital = `${t.h}:${String(t.m).padStart(2, '0')}` + (lang === 'de' ? ' Uhr' : ''), w = words ? caTimeWords(t.h, t.m, lang) : null;
    svgLabel(g, 0, 160, w || digital, { size: 14, anchor: 'middle', blank: !draw && !full, minWidth: w ? 150 : 90 });
  });
  return { height: h };
}

/* ---------- Brüche ---------- */

function caFractionText(g, cx, cy, n, d, opts) {
  const o = { size: 16, anchor: 'middle', ...opts };
  svgText(g, cx, cy - 6, String(n), o); caLine(g, cx - 13, cy, cx + 13, cy, 1.4, opts?.cls ? CA_SOL : CA_INK); svgText(g, cx, cy + 17, String(d), o);
}

function renderFractionFigure(spec, ctx) {
  const items = caItems(spec, 'items', 12).map(it => {
    const d = caInt(it.parts, 4, 1, 24), n = caInt(it.shaded, 1, 0, d * 3);
    return { d, n, wholes: Math.max(1, Math.ceil(n / d)), bar: figStr(it.shape) === 'bar', show: figStr(it.show || spec.show) };
  });
  const maxW = Math.max(...items.map(i => i.wholes)), cellW = Math.max(170, maxW * 96 + 20);
  const h = caGrid(ctx.svg, items, cellW, 160, (g, it) => {
    const full = it.show === 'full';
    for (let w = 0; w < it.wholes; w++) {
      const cx = (w - (it.wholes - 1) / 2) * 96, cy = 50, R = 42;
      const piece = (i, parent, cls) => {
        if (it.bar) return svgEl('rect', { x: cx - 44 + i * 88 / it.d, y: cy - 24, width: 88 / it.d, height: 48, class: cls }, parent);
        if (it.d === 1) return svgEl('circle', { cx, cy, r: R, class: cls }, parent);
        const p = k => { const a = k / it.d * 2 * Math.PI; return `${(cx + R * Math.sin(a)).toFixed(2)} ${(cy - R * Math.cos(a)).toFixed(2)}`; };
        return svgEl('path', { d: `M${cx} ${cy}L${p(i)}A${R} ${R} 0 ${it.d < 2 ? 1 : 0} 1 ${p(i + 1)}Z`, class: cls }, parent);
      };
      for (let i = 0; i < it.d; i++) piece(i, g, 'sa sa-white');
      const shade = it.show === 'shade' ? caSol(g) : g;   // erst nach den weißen Teilen, sonst verdeckt
      for (let i = 0; i < it.d; i++) if (w * it.d + i < it.n) piece(i, shade, 'sa sa-orange');
    }
    if (it.show === 'shade' || full) return caFractionText(g, 0, 124, it.n, it.d);
    const stu = caStu(g), sol = caSol(g), gcd = (a, b) => b ? gcd(b, a % b) : a, k = gcd(it.n, it.d) || 1;
    caLine(stu, -16, 124, 16, 124, 1.4); [-20, 6].forEach(dy => caPath(stu, `M-11 ${124 + dy - 2}h22v18h-22z`, 0.9, '#9ca3af'));
    caFractionText(sol, k > 1 && it.n ? -22 : 0, 124, it.n, it.d, { cls: 'fig-sol-text' });
    if (k > 1 && it.n) { svgText(sol, 0, 129, '=', { size: 15, anchor: 'middle', cls: 'fig-sol-text' }); it.n % it.d ? caFractionText(sol, 22, 124, it.n / k, it.d / k, { cls: 'fig-sol-text' }) : svgText(sol, 20, 129, String(it.n / it.d), { size: 16, anchor: 'middle', cls: 'fig-sol-text' }); }
  });
  return { height: h };
}

/* ---------- Zahlenmauer ---------- */

/* Mauer aus der Grundreihe; op "+" oder "·" */
function caWall(base, op) {
  const rows = [base];
  while (rows[rows.length - 1].length > 1) { const r = rows[rows.length - 1]; rows.push(r.slice(1).map((v, i) => op === '·' ? r[i] * v : r[i] + v)); }
  return rows;
}
/* Lässt sich die Mauer aus den bekannten Steinen Schritt für Schritt ausfüllen? known = Menge "reihe,stelle" */
function caWallSolvable(rows, known) {
  const k = new Set(known), total = rows.length * (rows.length + 1) / 2;
  for (let again = true; again;) {
    again = false;
    for (let r = 1; r < rows.length; r++) rows[r].forEach((_, i) => {
      const t = [`${r},${i}`, `${r - 1},${i}`, `${r - 1},${i + 1}`], miss = t.filter(x => !k.has(x));
      if (miss.length === 1) { k.add(miss[0]); again = true; }
    });
  }
  return k.size === total;
}
/* welche Steine gedruckt werden: "base" = nur unten, "mixed" = verteilt, immer genau lösbar */
function caWallGiven(rows, mode) {
  const all = rows.flatMap((r, i) => r.map((_, j) => `${i},${j}`));
  if (mode === 'full') return new Set(all);
  if (mode !== 'mixed') return new Set(rows[0].map((_, j) => `0,${j}`));
  const known = new Set(all);
  let seed = rows.flat().reduce((s, v) => (s * 31 + Math.abs(Math.round(v)) + 7) % 2147483647, 17);
  const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647;
  all.map(k => [rnd() - (k.startsWith('0,') ? 0.35 : 0), k]).sort((a, b) => a[0] - b[0]).forEach(([, k]) => { known.delete(k); if (!caWallSolvable(rows, known)) known.add(k); });
  return known;
}

function renderNumberWallFigure(spec, ctx) {
  const items = caItems(spec, 'walls', 9).map(w => {
    const base = figArr(w.base).map(v => caNum(v, NaN)).filter(Number.isFinite).slice(0, 6), op = /[·*x]|mal/i.test(figStr(w.op || spec.op)) ? '·' : '+';
    if (base.length < 2) throw new Error('Zahlenmauer: "base" braucht mindestens zwei Zahlen.');
    const rows = caWall(base, op);
    return { rows, op, given: caWallGiven(rows, figStr(w.show || spec.show)) };
  });
  const longest = Math.max(...items.flatMap(i => i.rows.flat().map(v => figNum(v).length))), n = Math.max(...items.map(i => i.rows.length));
  const sw = Math.max(46, longest * 9 + 16), sh = 34;
  const h = caGrid(ctx.svg, items, Math.min(FIG_W, n * sw + 24), n * sh + 26, (g, it) => {
    const N = it.rows.length, top = (n - N) * sh + 6;
    it.rows.forEach((row, r) => row.forEach((v, i) => {
      const x = (i - row.length / 2) * sw, y = top + (N - 1 - r) * sh, known = it.given.has(`${r},${i}`);
      svgEl('rect', { x, y, width: sw, height: sh, class: 'sa ' + (known ? 'sa-sand' : 'sa-white') }, g);
      svgText(known ? g : caSol(g), x + sw / 2, y + sh / 2 + 5.5, figNum(v), { size: 15, weight: known ? 700 : undefined, anchor: 'middle', cls: known ? undefined : 'fig-sol-text' });
    }));
    if (it.op === '·') svgText(g, -N * sw / 2 + 8, top + 18, 'mal', { size: 13, weight: 700, anchor: 'middle' });
  });
  return { height: h };
}

/* ---------- Zehner-, Zwanziger-, Hunderterfeld ---------- */

function renderDotFieldFigure(spec, ctx) {
  const items = caItems(spec, 'fields', 9).map(f => {
    const a = caInt(f.count, 5, 0, 100), b = caInt(f.second, 0, 0, 100 - a), size = [10, 20, 100].find(s => s >= Math.max(a + b, caNum(f.size, 10))) || 100;
    return { a, b, size, show: figStr(f.show || spec.show) };
  });
  const big = items.some(i => i.size === 100), cs = big ? 17 : 19;
  const maxRows = Math.max(...items.map(i => i.size === 10 ? 2 : i.size / 10)), ch = maxRows * (cs + 2) + 62;
  const h = caGrid(ctx.svg, items, 228, ch, (g, it) => {
    const cols = it.size === 10 ? 5 : 10, rows = it.size / cols, gap = 7, x0 = -(cols * cs + (cols > 5 ? gap : 0)) / 2, draw = it.show === 'draw';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, cx = x0 + c * cs + cs / 2 + (c > 4 ? gap : 0), cy = 12 + r * (cs + 1) + (r > 4 ? gap : 0);
      svgEl('circle', { cx, cy, r: cs / 2 - 2, style: 'fill:#fff;stroke:#9ca3af;stroke-width:1' }, g);
      if (i < it.a + it.b) svgEl('circle', { cx, cy, r: cs / 2 - 2, class: 'sa ' + (i < it.a ? 'sa-pin' : 'sa-blue') }, draw ? caSol(g) : g);
    }
    const y = 12 + rows * (cs + 1) + (rows > 5 ? gap : 0) + 20, task = it.b ? `${it.a} + ${it.b} = ` : '';
    if (!it.b) return svgLabel(g, 0, y, String(it.a), { size: 16, anchor: 'middle', blank: !draw && it.show !== 'full', minWidth: 46 });
    if (it.show === 'full') return svgText(g, 0, y, task + (it.a + it.b), { size: 16, anchor: 'middle' });
    svgText(caStu(g), 0, y, (draw ? task : '___ + ___ = ') + '___', { size: 16, anchor: 'middle' });
    svgText(caSol(g), 0, y, task + (it.a + it.b), { size: 16, anchor: 'middle', cls: 'fig-sol-text' });
  });
  return { height: h };
}

/* ---------- Körper ---------- */

const CA_SOLIDS = {
  cuboid: { name: 'Quader', dims: ['a', 'b', 'c'], V: d => d.a * d.b * d.c, O: d => 2 * (d.a * d.b + d.a * d.c + d.b * d.c) },
  cube: { name: 'Würfel', dims: ['a'], V: d => d.a ** 3, O: d => 6 * d.a ** 2 },
  cylinder: { name: 'Zylinder', dims: ['r', 'h'], V: d => Math.PI * d.r ** 2 * d.h, O: d => 2 * Math.PI * d.r * (d.r + d.h) },
  cone: { name: 'Kegel', dims: ['r', 'h'], V: d => Math.PI * d.r ** 2 * d.h / 3, O: d => Math.PI * d.r * (d.r + Math.hypot(d.r, d.h)) },
  pyramid: { name: 'quadratische Pyramide', dims: ['a', 'h'], V: d => d.a ** 2 * d.h / 3, O: d => d.a ** 2 + 2 * d.a * Math.hypot(d.a / 2, d.h) },
  sphere: { name: 'Kugel', dims: ['r'], V: d => 4 / 3 * Math.PI * d.r ** 3, O: d => 4 * Math.PI * d.r ** 2 }
};

function renderSolidFigure(spec, ctx) {
  const items = caItems(spec, 'items', 6).map(it => {
    const type = figStr(it.type).toLowerCase(), S = CA_SOLIDS[type];
    if (!S) throw new Error(`Körper „${type}" gibt es nicht. Möglich: ${Object.keys(CA_SOLIDS).join(', ')}.`);
    const d = Object.fromEntries(S.dims.map(k => [k, caNum(it[k], 0)]));
    if (S.dims.some(k => !(d[k] > 0))) throw new Error(`Körper ${S.name}: Maße ${S.dims.join(', ')} angeben.`);
    return { type, S, d, unit: figStr(it.unit || spec.unit) || 'cm', blank: caBlankKeys(it.blank), label: figStr(it.label), solve: figStr(it.solve || spec.solve) };
  });
  const H = 150;
  const h = caGrid(ctx.svg, items, 226, H + 58, (g, it) => {
    const d = it.d, t = it.type, lab = (k, x, y, anchor = 'middle') => {
      if (it.blank.has(k)) svgText(caStu(g), x, y, `${k} = ______`, { size: 12.5, anchor });
      svgText(it.blank.has(k) ? caSol(g) : g, x, y, `${k} = ${figNum(d[k])} ${it.unit}`, { size: 12.5, anchor, cls: it.blank.has(k) ? 'fig-sol-text' : undefined });
    };
    const box = (w, hh, dep) => { const s = Math.min(120 / (w + dep * 0.35), (H - 34) / (hh + dep * 0.35)); return [Math.max(26, w * s), Math.max(22, hh * s), Math.max(14, dep * s * 0.35)]; };
    const dash = '5 4';
    if (t === 'cuboid' || t === 'cube') {
      const [w, hh, q] = box(d.a, d.c || d.a, d.b || d.a), x = -(w + q) / 2 - 14, y = H - 20;
      svgEl('path', { d: `M${x} ${y}V${y - hh}L${x + q} ${y - hh - q}H${x + w + q}V${y - q}L${x + w} ${y}Z`, class: 'sa sa-sky' }, g);
      caPath(g, `M${x} ${y - hh}H${x + w}V${y}M${x + w} ${y - hh}L${x + w + q} ${y - hh - q}`, 1.5, '#3b3630');
      caPath(g, `M${x} ${y}L${x + q} ${y - q}H${x + w + q}M${x + q} ${y - q}V${y - hh - q}`, 1.1, '#3b3630', dash);
      lab('a', x + w / 2, y + 16);
      if (t === 'cuboid') { lab('b', x + w + q / 2 + 7, y - q / 2 + 8, 'start'); lab('c', x + w + q + 7, y - q - hh / 2 + 2, 'start'); }
    } else if (t === 'cylinder' || t === 'cone') {
      const s = Math.min(55 / d.r, (H - 64) / d.h), r = Math.max(20, d.r * s), hh = Math.max(24, d.h * s), e = r * 0.28, x = -26, y = H - 14 - e;
      if (t === 'cylinder') {
        svgEl('path', { d: `M${x - r} ${y - hh}V${y}A${r} ${e} 0 0 0 ${x + r} ${y}V${y - hh}Z`, class: 'sa sa-sky' }, g);
        svgEl('ellipse', { cx: x, cy: y - hh, rx: r, ry: e, class: 'sa sa-white' }, g);
        caLine(g, x, y - hh, x + r, y - hh, 1.4, '#c2410c'); lab('r', x + r / 2, y - hh - e - 7);
      } else {
        svgEl('path', { d: `M${x - r} ${y}L${x} ${y - hh}L${x + r} ${y}A${r} ${e} 0 0 1 ${x - r} ${y}Z`, class: 'sa sa-sky' }, g);
        caLine(g, x, y, x + r, y, 1.4, '#c2410c'); lab('r', x + r + 6, y + 8, 'start');
      }
      caPath(g, `M${x - r} ${y}A${r} ${e} 0 0 1 ${x + r} ${y}`, 1.1, '#3b3630', dash);
      if (t === 'cone') { caLine(g, x, y, x, y - hh, 1.3, '#c2410c', dash); lab('h', x + r * 0.55 + 10, y - hh / 2 - 4, 'start'); }
      else { caArrow(g, x + r + 10, y - hh / 2, x + r + 10, y - hh, '#c2410c', 1.3); caArrow(g, x + r + 10, y - hh / 2, x + r + 10, y, '#c2410c', 1.3); lab('h', x + r + 17, y - hh / 2 + 4, 'start'); }
    } else if (t === 'pyramid') {
      const s = Math.min(100 / (d.a * 1.35), (H - 40) / (d.h + d.a * 0.17)), w = Math.max(40, d.a * s), q = w * 0.35, hh = Math.max(28, d.h * s), x = -(w + q) / 2 - 18, y = H - 20, mx = x + (w + q) / 2, my = y - q / 2, ty = my - hh;
      svgEl('path', { d: `M${x} ${y}H${x + w}L${x + w + q} ${y - q}L${mx} ${ty}Z`, class: 'sa sa-sky' }, g);
      caPath(g, `M${x + w} ${y}L${mx} ${ty}`, 1.5, '#3b3630'); caPath(g, `M${x} ${y}L${x + q} ${y - q}H${x + w + q}M${x + q} ${y - q}L${mx} ${ty}`, 1.1, '#3b3630', dash);
      caLine(g, mx, my, mx, ty, 1.4, '#c2410c', dash); lab('a', x + w / 2, y + 16); lab('h', mx + (w + q) * 0.3 + 8, my - hh * 0.6, 'start');
    } else {
      const r = 52, cy = H - 70;
      svgEl('circle', { cx: 0, cy, r, class: 'sa sa-sky' }, g);
      caPath(g, `M${-r} ${cy}A${r} 14 0 0 0 ${r} ${cy}`, 1.3, '#3b3630'); caPath(g, `M${-r} ${cy}A${r} 14 0 0 1 ${r} ${cy}`, 1.1, '#3b3630', dash);
      caLine(g, 0, cy, r, cy, 1.5, '#c2410c'); lab('r', r + 6, cy + 4, 'start');
    }
    if (it.label) svgText(g, 0, H + 14, it.label, { size: 13, weight: 700, anchor: 'middle' });
    if (it.solve) {
      const u = it.unit, parts = [];
      if (it.solve !== 'surface') parts.push(`V ${Number.isInteger(+it.S.V(d).toFixed(6)) ? '=' : '≈'} ${figNum(it.S.V(d), 1)} ${u}³`);
      if (it.solve !== 'volume') parts.push(`O ${Number.isInteger(+it.S.O(d).toFixed(6)) ? '=' : '≈'} ${figNum(it.S.O(d), 1)} ${u}²`);
      svgText(caSol(g), 0, H + 32, parts.join(', '), { size: 12.5, anchor: 'middle', cls: 'fig-sol-text' });
    }
  });
  return { height: h };
}

/* ---------- Dreieck ---------- */

/* fehlende Seiten und Winkel aus drei Angaben (SSS, SWS, WSW, SWW); null = nicht eindeutig oder unmöglich */
function caSolveTriangle(t) {
  const S = ['a', 'b', 'c'], W = ['alpha', 'beta', 'gamma'], r = Object.fromEntries([...S, ...W].map(k => [k, t[k] > 0 ? t[k] : 0]));
  const rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
  const sides = S.filter(k => r[k]).length, angles = W.filter(k => r[k]).length;
  if (angles >= 2) {
    const m = W.find(k => !r[k]); if (m) r[m] = 180 - W.reduce((s, k) => s + r[k], 0);
    if (W.some(k => r[k] <= 0) || Math.abs(W.reduce((s, k) => s + r[k], 0) - 180) > 0.5 || !sides) return null;
    const i = S.findIndex(k => r[k]), q = r[S[i]] / Math.sin(rad(r[W[i]]));
    const given = { ...r }; S.forEach((k, j) => { r[k] = q * Math.sin(rad(r[W[j]])); });
    return S.some(k => given[k] && Math.abs(given[k] - r[k]) > 0.06 * r[k]) ? null : r;
  }
  if (sides === 2 && angles === 1) {
    const i = S.findIndex(k => !r[k]);
    if (!r[W[i]]) {                                   // Winkel gegenüber einer gegebenen Seite: nur mit rechtem Winkel bzw. längerer Seite eindeutig
      const w = W.findIndex(k => r[k]), o = S.findIndex((k, j) => j !== w && r[k]), s = r[S[o]] * Math.sin(rad(r[W[w]])) / r[S[w]];
      if (r[S[w]] < r[S[o]] || s > 1) return null;
      r[W[o]] = deg(Math.asin(s)); return caSolveTriangle({ [S[w]]: r[S[w]], [W[w]]: r[W[w]], [W[o]]: r[W[o]] });
    }
    const [x, y] = S.filter((_, j) => j !== i);
    r[S[i]] = Math.sqrt(r[x] ** 2 + r[y] ** 2 - 2 * r[x] * r[y] * Math.cos(rad(r[W[i]])));
  } else if (sides !== 3) return null;
  if (S.some((k, i) => r[k] >= r[S[(i + 1) % 3]] + r[S[(i + 2) % 3]] - 1e-9)) return null;
  const given = W.map(k => r[k]);
  S.forEach((k, i) => { const x = r[S[(i + 1) % 3]], y = r[S[(i + 2) % 3]]; r[W[i]] = deg(Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - r[k] * r[k]) / (2 * x * y))))); });
  return given.some((g, i) => g && Math.abs(g - r[W[i]]) > 1.5) ? null : r;
}

const CA_TRI_SYM = { a: 'a', b: 'b', c: 'c', alpha: 'α', beta: 'β', gamma: 'γ' };

function renderTriangleFigure(spec, ctx) {
  const keys = Object.keys(CA_TRI_SYM);
  const items = caItems(spec, 'items', 6).map(it => {
    const given = Object.fromEntries(keys.map(k => [k, caNum(it[k], 0)]).filter(([, v]) => v > 0)), r = caSolveTriangle(given);
    if (!r) throw new Error('Dreieck: Die Angaben passen nicht zusammen oder reichen nicht (drei Angaben, davon mindestens eine Seite).');
    return { r, given, find: figArr(it.find).map(k => keys.find(x => x === figStr(k).toLowerCase() || CA_TRI_SYM[x] === figStr(k))).filter(k => k && !given[k]), unit: figStr(it.unit || spec.unit) || 'cm', label: figStr(it.label) };
  });
  const big = items.length < 3, W = big ? 190 : 130, HH = big ? 130 : 100;
  const h = caGrid(ctx.svg, items, big ? 340 : 226, HH + 92 + 18 * Math.max(1, ...items.map(i => Math.ceil(i.find.length / 2))), (g, it) => {
    const { r } = it, cx = r.b * Math.cos(r.alpha * Math.PI / 180), cy = r.b * Math.sin(r.alpha * Math.PI / 180), x1 = Math.min(0, cx), x2 = Math.max(r.c, cx), s = Math.min(W / (x2 - x1), HH / cy);
    const top = 26 + (HH - cy * s) / 2, by = top + cy * s, ox = -((x2 + x1) / 2) * s, P = { A: [ox, by], B: [ox + r.c * s, by], C: [ox + cx * s, top] };
    svgEl('path', { d: `M${P.A}L${P.B}L${P.C}Z`, class: 'sa sa-sky' }, g);
    const M = [(P.A[0] + P.B[0] + P.C[0]) / 3, (P.A[1] + P.B[1] + P.C[1]) / 3];
    [['A', 'B', 'C', 'alpha'], ['B', 'C', 'A', 'beta'], ['C', 'A', 'B', 'gamma']].forEach(([v, p, q, w]) => {
      const [x, y] = P[v], a1 = Math.atan2(P[p][1] - y, P[p][0] - x), a2 = Math.atan2(P[q][1] - y, P[q][0] - x), R = Math.min(22, Math.hypot(P[p][0] - x, P[p][1] - y) * 0.3, Math.hypot(P[q][0] - x, P[q][1] - y) * 0.3), m = Math.atan2(M[1] - y, M[0] - x);
      svgText(g, x - 13 * Math.cos(m), y - 13 * Math.sin(m) + 5, v, { size: 13.5, weight: 700, anchor: 'middle' });
      if (Math.abs(r[w] - 90) < 0.05) { const k = 10, u = [Math.cos(a1) * k, Math.sin(a1) * k], z = [Math.cos(a2) * k, Math.sin(a2) * k]; caPath(g, `M${x + u[0]} ${y + u[1]}L${x + u[0] + z[0]} ${y + u[1] + z[1]}L${x + z[0]} ${y + z[1]}`, 1.3); return; }
      let da = a2 - a1; while (da <= -Math.PI) da += 2 * Math.PI; while (da > Math.PI) da -= 2 * Math.PI;
      caPath(g, `M${x + R * Math.cos(a1)} ${y + R * Math.sin(a1)}A${R} ${R} 0 0 ${da > 0 ? 1 : 0} ${x + R * Math.cos(a2)} ${y + R * Math.sin(a2)}`, 1.2);
    });
    // Seiten außen beschriften, Winkel und Gesuchtes in die Zeile darunter
    const side = (k, p, q) => {
      const x = (P[p][0] + P[q][0]) / 2, y = (P[p][1] + P[q][1]) / 2, nx = x - M[0], ny = y - M[1], n = Math.hypot(nx, ny) || 1, dx = nx / n;
      const t = it.given[k] ? `${k} = ${figNum(it.given[k])} ${it.unit}` : k;
      k === 'c' ? svgText(g, x, y + 18, t, { size: 13, anchor: 'middle' }) : svgText(g, x + (dx >= 0 ? 10 : -11), y - 2, t, { size: 13, anchor: dx >= 0 ? 'start' : 'end' });
    };
    side('a', 'B', 'C'); side('b', 'C', 'A'); side('c', 'A', 'B');
    let y = 26 + HH + 38;
    const ang = ['alpha', 'beta', 'gamma'].filter(k => it.given[k]).map(k => `${CA_TRI_SYM[k]} = ${figNum(it.given[k])}°`).join(', ');
    if (ang) { svgText(g, 0, y, ang, { size: 13, anchor: 'middle' }); y += 18; }
    for (let i = 0; i < it.find.length; i += 2) {
      const part = it.find.slice(i, i + 2), val = k => k.length > 1 ? `${figNum(r[k], 1)}°` : `${figNum(r[k], 1)} ${it.unit}`, isInt = k => Math.abs(r[k] * 10 - Math.round(r[k] * 10)) < 1e-6;
      svgText(caStu(g), 0, y, part.map(k => `${CA_TRI_SYM[k]} = ________`).join('   '), { size: 13, anchor: 'middle' });
      svgText(caSol(g), 0, y, part.map(k => `${CA_TRI_SYM[k]} ${isInt(k) ? '=' : '≈'} ${val(k)}`).join('   '), { size: 13, anchor: 'middle', cls: 'fig-sol-text' });
      y += 18;
    }
    if (it.label) svgText(g, 0, 10, it.label, { size: 13, weight: 700, anchor: 'middle' });
  });
  return { height: h };
}

/* ---------- Anmeldung ---------- */

Object.assign(FIGURE_KINDS, {
  rays: { label: 'Strahlengang', render: renderRaysFigure, minSize: 'medium', sizes: { small: 75, medium: 95, large: 120 } },
  atom: { label: 'Schalenmodell', render: renderAtomFigure, sizes: { small: 60, medium: 90, large: 130 } },
  punnett: { label: 'Kreuzungsschema', render: renderPunnettFigure },
  clock: { label: 'Uhr', render: renderClockFigure, sizes: { small: 60, medium: 100, large: 150 } },
  fraction: { label: 'Brüche', render: renderFractionFigure, sizes: { small: 60, medium: 100, large: 140 } },
  numberwall: { label: 'Zahlenmauer', render: renderNumberWallFigure, sizes: { small: 60, medium: 100, large: 150 } },
  dotfield: { label: 'Punktefeld', render: renderDotFieldFigure, sizes: { small: 60, medium: 100, large: 150 } },
  solid: { label: 'Körper', render: renderSolidFigure, sizes: { small: 60, medium: 95, large: 130 } },
  triangle: { label: 'Dreieck', render: renderTriangleFigure, sizes: { small: 60, medium: 95, large: 130 } }
});

Object.assign(FIG_FIELD_NAMES, {
  f: 'Brennweite f (cm)', g: 'Gegenstandsweite g (cm)', G: 'Gegenstandsgröße G (cm)', angle: 'Einfallswinkel α (°)', element: 'Element', charge: 'Ladung', blankAngle: 'β als Lücke',
  parent1: 'Genotyp Elternteil 1', parent2: 'Genotyp Elternteil 2', blankGametes: 'Keimzellen als Lücke', time: 'Uhrzeit', words: 'in Worten bzw. mit Wortliste', parts: 'Teile', shaded: 'gefärbte Teile',
  base: 'untere Reihe', op: 'Rechenzeichen', count: 'Punkte (1. Farbe)', second: 'Punkte (2. Farbe)', size: 'Feldgröße (10, 20, 100)', a: 'a', b: 'b', c: 'c', r: 'Radius r', h: 'Höhe h',
  alpha: 'Winkel α', beta: 'Winkel β', gamma: 'Winkel γ', find: 'gesucht', solve: 'Ergebnis in der Lösung (volume, surface, both)'
});
Object.assign(FIG_GROUP_NAMES, { atoms: 'Atom', clocks: 'Uhr', walls: 'Mauer', fields: 'Feld', traits: 'Merkmale' });

/* for = Fächer (wie WS_SUBJECTS, dazu sachunterricht), min/max = Jahrgang (nur wenn bekannt) */
const CA_PROMPTS = [
  { for: ['physik'], text: `kind "rays" (Optik: Strahlengang, wird berechnet und gezeichnet): Linse {"type":"convex"|"concave","f":cm,"g":cm,"G":cm,"show":"full"|"construct"|"label"} | Brechung {"type":"refraction","from":"Luft","to":"Wasser"|"Glas"|"Plexiglas"|"Diamant","angle":Einfallswinkel zum Lot,"show":…,"blankAngle":false} | Reflexion {"type":"reflection","angle":…,"show":…}
  "construct" druckt nur die Angaben, Strahlen und Bild stehen in der Lösung; "label" lässt die Beschriftungen leer. Bildweite, Bildgröße und Brechungswinkel rechnet die App und schreibt sie in die Lösung; übernimm in solutionHtml dieselben Werte (1/f = 1/g + 1/b; n: Wasser 1,33, Glas 1,52). Wähle g nicht zu nah an f.` },
  { for: ['chemie', 'physik'], text: `kind "atom" (Schalenmodell, Elemente 1 bis 20, auch Ionen): {"atoms":[{"element":"Na","charge":0|1|-1|2|-2,"show":"full"|"construct"|"name"|"core"}]} (bis 6; z. B. Natrium-Atom und Natrium-Ion nebeneinander)
  "construct": Elektronen selbst einzeichnen, "name": Name gesucht, "core": Kernladung gesucht. Die Verteilung auf die Schalen rechnet die App.` },
  { for: ['bio'], min: 8, text: `kind "punnett" (Kreuzungsschema nach Mendel): {"parent1":"Aa","parent2":"aa" (auch dihybrid "AaBb"),"traits":{"A":"rote Blüte","a":"weiße Blüte","Aa":"rosa Blüte (nur bei intermediärem Erbgang)"},"show":"full"|"construct","blankGametes":false}
  Die App füllt das Schema und rechnet die Verhältnisse; bei "construct" stehen sie nur in der Lösung. Keine eigene Tabelle für das Kreuzungsschema bauen.` },
  { for: ['mathe', 'deutsch', 'englisch', 'franzoesisch', 'spanisch', 'sachunterricht'], max: 7, text: `kind "clock" (Uhren mit Zeigern): {"lang":"de"|"en"|…,"words":false|true (Uhrzeit in Worten, nur de und en, z. B. "half past two"),"clocks":[{"time":"14:30","show":"read"|"draw"|"full"}]} (bis 12)
  "read": Uhrzeit ablesen (Antwortlinie darunter), "draw": Zeiger einzeichnen, "full": fertiges Beispiel.` },
  { for: ['mathe'], max: 8, text: `kind "fraction" (Bruchteile färben oder ablesen): {"items":[{"shape":"circle"|"bar","parts":4,"shaded":3,"show":"read"|"shade"|"full"}]} (bis 12; shaded größer als parts = unechter Bruch). "read": Bruch aufschreiben, "shade": Bruch ist gegeben, Kind färbt.` },
  { for: ['mathe', 'sachunterricht'], max: 6, text: `kind "numberwall" (Zahlenmauern): {"op":"+"|"·","walls":[{"base":[3,5,2],"show":"base"|"mixed"}]} (bis 9; "base" ist die untere Reihe, den Rest rechnet die App). "base": nur unten gegeben, "mixed": Steine verteilt gegeben, immer eindeutig lösbar.` },
  { for: ['mathe', 'sachunterricht'], max: 3, text: `kind "dotfield" (Zehner-, Zwanziger-, Hunderterfeld): {"fields":[{"size":10|20|100,"count":7,"second":5 optional (zweite Farbe, Aufgabe 7 + 5),"show":"read"|"draw"|"full"}]} (bis 9)` },
  { for: ['mathe'], min: 4, text: `kind "solid" (Körper im Schrägbild): {"items":[{"type":"cuboid" (a, b, c)|"cube" (a)|"cylinder" (r, h)|"cone" (r, h)|"pyramid" (a, h)|"sphere" (r),"a":5,"b":3,"c":4,"unit":"cm","label":"Körper 1","blank":["c"],"solve":"volume"|"surface"|"both"}]} (bis 6). "solve" schreibt Volumen bzw. Oberfläche in die Lösung, übernimm dort dieselben Werte.` },
  { for: ['mathe'], min: 6, text: `kind "triangle" (Dreieck maßstäblich, Ecken A, B, C; a liegt A gegenüber): {"items":[{"a":3,"b":4,"gamma":90,"unit":"cm","find":["c","alpha"],"label":"a)"}]} (bis 6). Gib genau drei Werte an (Seiten oder Winkel, mindestens eine Seite), die zusammenpassen; gesuchte Größen in "find" rechnet die App für die Lösung aus. Für Pythagoras, Trigonometrie und Konstruktionen.` }
];

function caPromptText(subject, course) {
  const grade = course ? parseInt(courseProfile(course).grade, 10) || 0 : 0, keys = skSubjectKeys(subject, course);
  return CA_PROMPTS.filter(p => (!keys || p.for.some(f => keys.includes(f))) && (!grade || (grade >= (p.min || 0) && grade <= (p.max || 99)))).map(p => p.text).join('\n');
}
FIGURE_PROMPT_PARTS.push(caPromptText);
