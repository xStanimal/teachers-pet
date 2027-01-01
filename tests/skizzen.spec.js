// Gezeichnete Vorlagen (figures-sketches.js) und berechnete Grafiken (figures-calc.js).
const { test, expect } = require('@playwright/test');
const { serveApp, openApp } = require('./support/app');

test.beforeEach(async ({ context, page }) => { await serveApp(context); await openApp(page); });

const draw = (page, kind, spec, solution = false) => page.evaluate(([k, sp, sol]) => {
  const sheet = document.createElement('div');
  sheet.className = 'a4-sheet ws-color' + (sol ? '' : ' hide-solutions');
  document.body.prepend(sheet);
  const fig = createFigureElement(normalizeAiFigure({ kind: k, size: 'medium', caption: '', specJson: JSON.stringify(sp) }));
  sheet.appendChild(fig);
  renderFigureInto(fig);
  refreshFigureWarnings(sheet);
  const seen = (sel) => [...fig.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(e => e.textContent.replace(/\s+/g, ' ').trim());
  const r = { texts: seen('svg text'), warn: seen('.ws-figure-warn').join(), error: seen('.ws-figure-errmsg').join(), note: seen('.ws-figure-note').join(), bad: /NaN|undefined|Infinity/.test(fig.querySelector('svg')?.outerHTML || '') };
  sheet.remove();
  return r;
}, [kind, spec, solution]);

test('alle Vorlagen zeichnen ohne Hinweis, auch mit allen Lücken', async ({ page }) => {
  const lib = await page.evaluate(() => Object.entries(FIG_SKETCHES).map(([k, t]) => [k, Object.keys(t.parts), Object.values(t.parts).map(p => p.name), t.for.length > 0]));
  expect(lib.length).toBeGreaterThanOrEqual(39);
  for (const [k, parts, names, hasSubject] of lib) {
    const full = await draw(page, 'sketch', { template: k });
    expect([k, full.warn, full.error, full.note, full.bad, hasSubject]).toEqual([k, '', '', '', false, true]);
    const stu = await draw(page, 'sketch', { template: k, labels: parts.map(part => ({ part, blank: true })) });
    expect([k, stu.warn, stu.texts.filter(t => names.includes(t))]).toEqual([k, '', []]);
  }
});

test('Skizze in der Fremdsprache: eigener Text statt des deutschen Namens', async ({ page }) => {
  const r = await draw(page, 'sketch', { template: 'koerper', labels: [{ part: 'kopf', text: 'head' }, { part: 'arm', text: 'arm', blank: true }] });
  expect(r.texts).toEqual(['head']);
});

test('KI-Auftrag: nur Vorlagen und Grafiken, die zu Fach und Jahrgang passen', async ({ page }) => {
  const guide = (subject, grade = '') => page.evaluate(([s, g]) => getFigurePromptGuide({ id: 'x', name: s, profile: { subject: s, grade: g } }), [subject, grade]);
  const physik = await guide('Physik', '8'), bio5 = await guide('Biologie', '5'), bio9 = await guide('Biologie', '9'), su = await guide('Sachunterricht', '3'), gesch = await guide('Geschichte', '9'), nawi = await guide('Naturwissenschaften', '6');
  expect(physik).toContain('flaschenzug'); expect(physik).toContain('kind "rays"'); expect(physik).not.toContain('bluete (');
  expect(bio5).toContain('pflanzenzelle'); expect(bio5).not.toContain('kind "punnett"'); expect(bio9).toContain('kind "punnett"');
  expect(su).toContain('fahrrad'); expect(su).toContain('kind "clock"'); expect(su).not.toContain('synapse, ');
  expect(gesch).not.toContain('kind "sketch"'); expect(gesch).not.toContain('kind "clock"');
  expect(nawi).toContain('destillation'); expect(nawi).toContain('hebel'); expect(nawi).toContain('insekt');
  expect(await guide('Mathematik', '2')).toContain('kind "dotfield"');
  expect(await guide('Mathematik', '9')).not.toContain('kind "dotfield"');
  // jeder Typ im Auftrag ist auch angemeldet und umgekehrt
  const kinds = await page.evaluate(() => { const t = getFigurePromptGuide(null); return Object.keys(FIGURE_KINDS).filter(k => k !== 'picture' && !t.includes(`kind "${k}"`)); });
  expect(kinds).toEqual([]);
});

test('Strahlengang: Bildweite, Bildart und Brechung stimmen', async ({ page }) => {
  const v = await page.evaluate(() => [caLens('convex', 4, 10, 3), caLens('convex', 10, 6, 3), caLens('concave', 6, 10, 4), caLens('convex', 5, 5, 2).b, caSnell(1, 1.33, 45), caSnell(1.52, 1, 50)]);
  expect(v[0].b).toBeCloseTo(20 / 3); expect(v[0].B).toBeCloseTo(2); expect(v[0].real).toBe(true);
  expect(v[1].b).toBeCloseTo(-15); expect(v[1].B).toBeCloseTo(7.5); expect(v[1].real).toBe(false);
  expect(v[2].b).toBeCloseTo(-3.75); expect(v[2].B).toBeCloseTo(1.5);
  expect(v[3]).toBeNull(); expect(v[4]).toBeCloseTo(32.1, 1); expect(v[5]).toBeNull();
  const stu = await draw(page, 'rays', { type: 'convex', f: 4, g: 10, G: 3, show: 'construct' }), sol = await draw(page, 'rays', { type: 'convex', f: 4, g: 10, G: 3, show: 'construct' }, true);
  expect(stu.texts.join()).not.toContain('Bild'); expect(sol.texts.join()).toContain('b = 6,7 cm, B = 2 cm; Bild: reell, umgekehrt, verkleinert');
  for (const s of [{ type: 'convex', f: 5, g: 5 }, { type: 'convex', f: 5, g: 10 }, { type: 'concave', f: 3, g: 40, G: 1 }, { type: 'refraction', from: 'Glas', to: 'Luft', angle: 60 }, { type: 'reflection', angle: 80 }, { type: 'refraction', angle: 0 }]) {
    const r = await draw(page, 'rays', s, true);
    expect([s, r.warn, r.error, r.bad]).toEqual([s, '', '', false]);
  }
});

test('Schalenmodell: Verteilung, Ionen, unübliche Ladung', async ({ page }) => {
  expect(await page.evaluate(() => [1, 2, 10, 11, 17, 18, 19, 20].map(n => caShells(n).join()))).toEqual(['1', '2', '2,8', '2,8,1', '2,8,7', '2,8,8', '2,8,8,1', '2,8,8,2']);
  const sol = await draw(page, 'atom', { atoms: [{ element: 'Natrium', charge: 1 }, { element: 'Cl', charge: -1, show: 'name' }] }, true);
  expect(sol.texts.join()).toContain('11 Protonen, 10 Elektronen (2 | 8)'); expect(sol.texts.join()).toContain('Chlorid-Ion (Cl⁻)'); expect(sol.warn).toBe('');
  expect((await draw(page, 'atom', { atoms: [{ element: 'Cl', show: 'name' }] })).texts.join()).not.toContain('Chlor');
  expect((await draw(page, 'atom', { atoms: [{ element: 'Na', charge: 3 }] })).warn).toContain('unüblich');
  expect((await draw(page, 'atom', { atoms: [{ element: 'Fe' }] })).error).toContain('1 bis 20');
});

test('Kreuzungsschema: Verhältnisse mono-, dihybrid und intermediär', async ({ page }) => {
  const sol = async (spec) => (await draw(page, 'punnett', spec, true)).texts.join(' | ');
  expect(await sol({ parent1: 'Aa', parent2: 'Aa', traits: { A: 'rot', a: 'weiß' } })).toContain('rot : weiß = 3 : 1');
  expect(await sol({ parent1: 'Aa', parent2: 'aa', traits: { A: 'rot', a: 'weiß' } })).toContain('= 1 : 1');
  expect(await sol({ parent1: 'RR', parent2: 'rr', traits: { R: 'rot', r: 'weiß', Rr: 'rosa' } })).toContain('rosa (100 %)');
  expect(await sol({ parent1: 'AaBb', parent2: 'AaBb', traits: { A: 'gelb', a: 'grün', B: 'rund', b: 'runzlig' } })).toContain('= 9 : 3 : 3 : 1');
  expect((await draw(page, 'punnett', { parent1: 'Aa', parent2: 'Bb' })).error).toContain('dieselben Buchstaben');
  const stu = await draw(page, 'punnett', { parent1: 'Aa', parent2: 'aa', show: 'construct' });
  expect(stu.texts).not.toContain('aa'); expect(stu.warn).toBe('');
});

test('Uhr: Zeiten in Worten, Ablesen und Einzeichnen', async ({ page }) => {
  expect(await page.evaluate(() => [[14, 30, 'de'], [14, 45, 'de'], [0, 25, 'de'], [13, 0, 'de'], [2, 30, 'en'], [12, 45, 'en'], [9, 12, 'en'], [0, 1, 'en'], [7, 35, 'en'], [7, 12, 'de'], [7, 15, 'fr']].map(a => caTimeWords(...a))))
    .toEqual(['halb drei', 'Viertel vor drei', 'fünf vor halb eins', 'ein Uhr', 'half past two', 'quarter to one', 'twelve minutes past nine', 'one minute past twelve', 'twenty-five to eight', null, null]);
  const spec = { clocks: [{ time: '14:30', show: 'read' }, { time: '8:05', show: 'draw' }] };
  expect((await draw(page, 'clock', spec)).texts).not.toContain('14:30 Uhr'); expect((await draw(page, 'clock', spec)).texts).toContain('8:05 Uhr');
  expect((await draw(page, 'clock', spec, true)).texts).toContain('14:30 Uhr');
  expect((await draw(page, 'clock', { clocks: [{ time: '25:70' }] })).error).toContain('14:30');
});

test('Zahlenmauer: gegebene Steine reichen immer genau aus', async ({ page }) => {
  expect(await page.evaluate(() => [[[3, 5, 2], '+'], [[4, 1, 6, 2], '+'], [[7, 8, 9, 3, 11], '+'], [[2, 3, 4], '·'], [[12, 30], '+']].map(([b, op]) => {
    const rows = caWall(b, op), g = caWallGiven(rows, 'mixed');
    return [rows.at(-1)[0], caWallSolvable(rows, g), [...g].every(k => !caWallSolvable(rows, [...g].filter(x => x !== k))), g.size === b.length];
  }))).toEqual([[15, true, true, true], [27, true, true, true], [116, true, true, true], [72, true, true, true], [42, true, true, true]]);
  const stu = await draw(page, 'numberwall', { walls: [{ base: [3, 5, 2] }] });
  expect(stu.texts).toEqual(['3', '5', '2']);
});

test('Brüche, Punktefelder, Körper und Dreiecke: Ergebnis nur in der Lösung', async ({ page }) => {
  const both = async (kind, spec) => { const a = await draw(page, kind, spec), b = await draw(page, kind, spec, true); expect([kind, a.warn, a.error, b.warn, b.bad]).toEqual([kind, '', '', '', false]); return [a.texts.join(' '), b.texts.join(' ')]; };
  let [a, b] = await both('fraction', { items: [{ parts: 8, shaded: 6 }] }); expect(a).toBe(''); expect(b).toBe('6 8 = 3 4');
  [a, b] = await both('dotfield', { fields: [{ size: 20, count: 7, second: 5 }] }); expect(a).not.toContain('12'); expect(b).toBe('7 + 5 = 12');
  [a, b] = await both('solid', { items: [{ type: 'cuboid', a: 5, b: 3, c: 4, solve: 'both', blank: ['c'] }, { type: 'cylinder', r: 3, h: 7, solve: 'volume' }, { type: 'pyramid', a: 6, h: 5 }, { type: 'cone', r: 3, h: 5 }, { type: 'sphere', r: 4 }, { type: 'cube', a: 2 }] });
  expect(a).not.toContain('V'); expect(a).toContain('c = ___'); expect(b).toContain('V = 60 cm³, O = 94 cm²'); expect(b).toContain('V ≈ 197,9 cm³');
  [a, b] = await both('triangle', { items: [{ a: 3, b: 4, gamma: 90, find: ['c', 'α'] }] }); expect(a).not.toContain('36'); expect(b).toContain('c = 5 cm'); expect(b).toContain('α ≈ 36,9°');
  expect(await page.evaluate(() => [{ a: 1, b: 1, c: 5 }, { alpha: 40, beta: 60, gamma: 80 }, { a: 3, b: 5, alpha: 30 }, { a: 3, b: 4, c: 5, gamma: 60 }].map(caSolveTriangle))).toEqual([null, null, null, null]);
  const t = await page.evaluate(() => caSolveTriangle({ c: 10, b: 6, gamma: 90 })); expect(t.a).toBeCloseTo(8);
});

test('Hochgestelltes als HTML wird in Grafiken zu Zeichen', async ({ page }) => {
  expect(await page.evaluate(() => ['x<sup>2</sup>', 'H<sub>2</sub>O', '<b>fett</b>', 'a < b'].map(figPlainText))).toEqual(['x²', 'H₂O', 'fett', 'a < b']);
});

test('Bearbeiten-Dialog: Vorlage der Skizze als Auswahlliste', async ({ page }) => {
  const html = await page.evaluate(() => skTemplateOptions('vulkan'));
  expect(html).toContain('value="vulkan" selected'); expect(html).toContain('value="tierzelle"');
});

test('Bruch färben: die Färbung der Lösung liegt über den weißen Teilen', async ({ page }) => {
  const r = await page.evaluate(() => {
    const svg = svgEl('svg', {}); renderFractionFigure({ items: [{ shape: 'bar', parts: 6, shaded: 5, show: 'shade' }, { parts: 4, shaded: 6, show: 'shade' }] }, { svg });
    return [...svg.querySelectorAll('.sa-orange')].map(o => !!o.closest('.fig-sol') && [...svg.querySelectorAll('.sa-white')].filter(w => w.getAttribute('d') === o.getAttribute('d') && w.getAttribute('x') === o.getAttribute('x')).every(w => w.compareDocumentPosition(o) & 4 || w.closest('g[transform]') !== o.closest('g[transform]')));
  });
  expect(r).toEqual(Array(11).fill(true));
});
