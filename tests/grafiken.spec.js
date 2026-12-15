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

test('Hilfsfunktion Nachkommastellen', async ({ page }) => {
  const r = await page.evaluate(() => [0.25, 0.5, 0.1, 0.125, 2, 1, 0.3 - 0.1, 0.0001].map(figStepDecimals));
  expect(r).toEqual([2, 1, 1, 3, 0, 0, 1, 3]);
});
