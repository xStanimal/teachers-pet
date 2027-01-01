// Grafiken im Arbeitsblatt: Beschriftungen mit den richtigen Nachkommastellen.
const { test, expect } = require('@playwright/test');
const { serveApp, openApp } = require('./support/app');

test.beforeEach(async ({ context, page }) => { await serveApp(context); await openApp(page); });

const labels = (page, kind, spec) => page.evaluate(([k, sp]) => {
  const fig = document.createElement('figure');
  fig.className = 'ws-figure';
  fig.dataset.figure = JSON.stringify({ kind: k, size: 'medium', caption: '', spec: sp });
  document.body.appendChild(fig);
  renderFigureInto(fig);
  const t = Array.from(fig.querySelectorAll('svg text')).map(x => x.textContent);
  fig.remove();
  return t;
}, [kind, spec]);

test('Zahlenstrahl in Vierteln: 0,25 und 0,75 statt 0,3 und 0,8', async ({ page }) => {
  const t = await labels(page, 'numberline', { min: 0, max: 1, step: 0.25 });
  expect(t).toEqual(expect.arrayContaining(['0', '0,25', '0,5', '0,75', '1']));
  expect(t).not.toContain('0,3');
});

test('Zahlenstrahl in Zehnteln und ganzen Zahlen', async ({ page }) => {
  expect(await labels(page, 'numberline', { min: 0, max: 1, step: 0.1 })).toEqual(expect.arrayContaining(['0,1', '0,3', '0,7']));
  expect(await labels(page, 'numberline', { min: -5, max: 5, step: 1 })).toEqual(expect.arrayContaining(['−5', '0', '5']));
});

test('Koordinatensystem mit Achteln: 0,125 bleibt 0,125', async ({ page }) => {
  const t = await labels(page, 'coordinates', { xMin: 0, xMax: 0.5, yMin: 0, yMax: 1, xStep: 0.125, yStep: 0.25 });
  expect(t).toEqual(expect.arrayContaining(['0,125', '0,375', '0,75']));
});

test('Langer Achsentitel steht nicht auf der letzten Zahl', async ({ page }) => {
  const problems = (spec) => page.evaluate((sp) => {
    const sheet = document.createElement('div');
    sheet.className = 'a4-sheet';
    document.body.prepend(sheet);
    const fig = createFigureElement({ kind: 'coordinates', size: 'medium', caption: '', spec: sp });
    sheet.append(fig);
    renderFigureInto(fig);
    const t = [...fig.querySelectorAll('svg text')];
    const box = (s) => t.find(x => x.textContent === s).getBoundingClientRect();
    const a = box(sp.xLabel), b = box('5'), svg = fig.querySelector('svg').getBoundingClientRect();
    const r = { hit: a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom, out: a.bottom > svg.bottom + 1 };
    sheet.remove();
    return r;
  }, spec);
  const ok = { hit: false, out: false };
  expect(await problems({ xMin: 0, xMax: 5, yMin: -100, yMax: 60, xStep: 1, yStep: 20, xLabel: 'Zeit (ms)' })).toEqual(ok);
  expect(await problems({ xMin: 0, xMax: 5, yMin: 0, yMax: 60, xStep: 1, yStep: 20, xLabel: 'Zeit (ms)' })).toEqual(ok);
  expect(await problems({ xMin: -5, xMax: 5, yMin: -5, yMax: 5, xStep: 1, yStep: 1, xLabel: 'x' })).toEqual(ok);
});

test('Hilfsfunktion Nachkommastellen', async ({ page }) => {
  const r = await page.evaluate(() => [0.25, 0.5, 0.1, 0.125, 2, 1, 0.3 - 0.1, 0.0001].map(figStepDecimals));
  expect(r).toEqual([2, 1, 1, 3, 0, 0, 1, 3]);
});

/* Zeichnet eine Grafik im farbigen Schülerblatt und liefert, was check daraus abliest */
const draw = (page, kind, spec, check) => page.evaluate(async ([k, sp, fn]) => {
  await ensureFigureAssets([k]);
  const sheet = document.createElement('div');
  sheet.className = 'a4-sheet ws-color hide-solutions';
  document.body.prepend(sheet);
  const fig = createFigureElement({ kind: k, size: 'large', caption: '', spec: sp });
  sheet.appendChild(fig);
  renderFigureInto(fig);
  const r = new Function('fig', 'return (' + fn + ')(fig)')(fig);
  sheet.remove();
  return r;
}, [kind, spec, check.toString()]);

test('Farbmodus: Graphen und Liniendiagramme sind Linien, keine Flächen', async ({ page }) => {
  const fill = (fig) => Array.from(fig.querySelectorAll('.fig-plot, .fig-line')).map(el => getComputedStyle(el).fill);
  expect(await draw(page, 'coordinates', { xMin: -3, xMax: 3, yMin: -4, yMax: 4, functions: [{ expr: 'x^3-3*x' }, { expr: 'x^2' }] }, fill)).toEqual(['none', 'none']);
  expect(await draw(page, 'chart', { type: 'line', categories: ['A', 'B', 'C'], series: [{ name: 's', values: [1, 5, 2] }] }, fill)).toEqual(['none']);
});

test('Karte mit Gradnetz: Linien und Gradzahlen, ohne grid unverändert', async ({ page }) => {
  const read = (fig) => ({ lines: fig.querySelectorAll('.fig-map-grid').length, main: fig.querySelectorAll('.fig-map-grid-main').length, t: Array.from(fig.querySelectorAll('text')).map(x => x.textContent) });
  const world = await draw(page, 'map', { region: 'world', grid: true, gridNames: true }, read);
  expect(world.main).toBe(2);
  expect(world.t).toEqual(expect.arrayContaining(['30° N', '30° S', '0°', '60° W', '150° O', 'Äquator', 'Nullmeridian']));
  expect((await draw(page, 'map', { region: 'europe', grid: 10 }, read)).t).toEqual(expect.arrayContaining(['50° N', '10° O', '20° W']));
  expect((await draw(page, 'map', { region: 'world' }, read)).lines).toBe(0);
});

/* Kästen, Ränder und Linien eines Schaubilds */
const boxes = (fig) => {
  const nodes = Array.from(fig.querySelectorAll('.fig-node')).map(n => n.getBBox());
  const hit = (a, b) => a.x < b.x + b.width - 1 && a.x + a.width > b.x + 1 && a.y < b.y + b.height - 1 && a.y + a.height > b.y + 1;
  const covers = Array.from(fig.querySelectorAll('.fig-edge-label-bg, .fig-edge-num')).map(n => n.getBBox());
  return {
    minX: Math.min(...nodes.map(b => b.x)), maxX: Math.max(...nodes.map(b => b.x + b.width)),
    overlaps: nodes.filter((a, i) => nodes.some((b, j) => j > i && hit(a, b))).length,
    covered: covers.filter(c => nodes.some(n => hit(c, n))).length,
    numbers: fig.querySelectorAll('.fig-edge-num').length,
    warn: !!fig.querySelector('.ws-figure-warn')
  };
};
const chain = (names, labels = []) => ({
  layout: 'left-right', nodes: names.map((label, i) => ({ id: 'n' + i, label })),
  edges: names.slice(1).map((_, i) => ({ from: 'n' + i, to: 'n' + (i + 1), label: labels[i] || '', blankLabel: !!labels[i] }))
});

test('Ablauf mit langen Lücken an den Pfeilen: nichts liegt über den Kästen', async ({ page }) => {
  const r = await draw(page, 'diagram', chain(['Kessel', 'Turbine', 'Generator', 'Transformator', 'Stromnetz'],
    ['Wärme', 'Bewegungsenergie des Dampfes', 'Drehbewegung', 'elektrische Energie']), boxes);
  expect(r).toMatchObject({ overlaps: 0, covered: 0, numbers: 8, warn: false });   // je Lücke eine Nummer am Pfeil und eine in der Liste
  expect(await draw(page, 'diagram', chain(['Sonne', 'Pflanze', 'Maus'], ['Licht', 'Nahrung']), boxes)).toMatchObject({ covered: 0, numbers: 0 });
});

test('Breite Schaubilder bleiben auf der Seite und überlappen nicht', async ({ page }) => {
  const leaves = ['Ständegesellschaft', 'Menschenrechte (26.8.1789)', 'Verfassung 1791', 'Monarchie abschaffen', 'Republik ausgerufen', 'Terror: ca. 16.000 Hinrichtungen', 'Ziel: Stabilität', 'Fünf Direktoren, Korruption', 'Staatsstreich Napoleons'];
  const tree = { layout: 'top-down', nodes: [{ id: 'r', label: 'Revolution' }, ...leaves.map((label, i) => ({ id: 'l' + i, label, shape: i % 2 ? 'box' : 'ellipse' }))], edges: leaves.map((_, i) => ({ from: 'r', to: 'l' + i })) };
  const flow = chain(['Rohstoffgewinnung', 'Transport', 'Verarbeitung', 'Zwischenlagerung', 'Qualitätskontrolle', 'Verpackung', 'Auslieferung', 'Einzelhandel', 'Verbraucher']);
  for (const spec of [tree, flow]) {
    const r = await draw(page, 'diagram', spec, boxes);
    expect(r).toMatchObject({ overlaps: 0, warn: false });
    expect(r.minX).toBeGreaterThanOrEqual(0);
    expect(r.maxX).toBeLessThanOrEqual(700);
  }
});

test('Kurztest-Vorgaben: Oberstufe über 20 Minuten wie eine kleine Klausur, sonst wie bisher', async ({ page }) => {
  const r = await page.evaluate(() => {
    const ask = (grade, courseType, minutes) => {
      setAiDuration(minutes);
      const course = { id: 'x', name: 'K', profile: { grade, courseType } };
      return quickTestSystemInstruction(course) + quickTestContextLines(course);
    };
    return { lk45: ask('13', 'Leistungskurs', 45), e45: ask('11', '', 45), q15: ask('12', 'Grundkurs', 15), q20: ask('12', '', 20), sek45: ask('8', '', 45) };
  });
  for (const t of [r.lk45, r.e45]) {
    expect(t).toContain('Material M1');
    expect(t).toContain('25 bis 35 Punkte');
    expect(t).not.toContain('Schnell zu korrigieren');
    expect(t).not.toContain('Höchstens EINE offene');
  }
  for (const t of [r.q15, r.q20]) { expect(t).toContain('Schnell zu korrigieren'); expect(t).toContain('OBERSTUFE:'); }
  expect(r.sek45).toContain('Schnell zu korrigieren');
  expect(r.sek45).not.toMatch(/OBERSTUFE|Material M1/);
});
