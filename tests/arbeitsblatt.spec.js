// Arbeitsblatt mit simulierter KI: erstellen, Grafik zeichnen, an der Stunde speichern, drucken, als Word exportieren.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi, sampleWorksheet } = require('./support/ai');
const { readZip } = require('./support/zip');

test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  await fakeAi(context, () => ({ json: sampleWorksheet() }));
  await seedStorage(context, {
    [KEYS.state]: sampleState(),
    [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
    [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' }
  });
  const errors = await openApp(page);
  page.__errors = errors;
  await page.evaluate(() => {
    openAiForLessonId('les_1');
    document.getElementById('aiPresetType').value = 'worksheet';
    document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
    runAiGeneration();
  });
  await expect(page.locator('#aiStatusBanner')).toContainText('Fertig', { timeout: 20000 });
});

test('Blatt erscheint im Editor mit Aufgaben, Grafik und Punkten', async ({ page }) => {
  await expect(page.locator('#printArea .ws-block:not(.ws-deco)')).toHaveCount(5);   // 4 Aufgaben + Selbstcheck
  await expect(page.locator('#printArea figure.ws-figure svg')).toHaveCount(1);
  const pages = await page.evaluate(() => estimateWorksheetPages());
  expect(pages.student).toBeGreaterThan(0);
  expect(pages.student).toBeLessThanOrEqual(2);
  expect(page.__errors).toEqual([]);
});

test('Druck: nur das Blatt, ohne Editor-Rahmen, A4 ohne Leerseiten', async ({ page }) => {
  const est = await page.evaluate(() => estimateWorksheetPages());
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('header')).toBeHidden();
  const border = await page.locator('#printArea .ws-block').first().evaluate(el => getComputedStyle(el).borderTopStyle);
  expect(border).toBe('none');
  const pdf = await page.pdf({ preferCSSPageSize: true });
  const nPages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  expect(nPages).toBeGreaterThanOrEqual(1);
  expect(nPages).toBeLessThanOrEqual(Math.ceil(est.withSolutions) + 1);
});

test('Word-Export ist eine gültige .docx mit dem Inhalt des Blatts', async ({ page }, testInfo) => {
  const dl = page.waitForEvent('download');
  await page.evaluate(() => exportWorksheetDoc());
  const download = await dl;
  const file = testInfo.outputPath('blatt.docx');
  await download.saveAs(file);
  const bytes = fs.readFileSync(file);
  expect(bytes.slice(0, 2).toString('latin1')).toBe('PK');   // echte .docx (Zip), nicht das alte HTML-.doc
  const zip = readZip(bytes);
  expect(Object.keys(zip)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'word/document.xml', '_rels/.rels']));
  const docXml = zip['word/document.xml'].toString('utf8');
  expect(docXml).toContain('Lückentext');
  expect(docXml).toContain('Schreibe drei Sätze');
  // Alle XML-Teile müssen wohlgeformt sein, sonst meldet Word eine beschädigte Datei
  const xmlParts = Object.entries(zip).filter(([n]) => /\.(xml|rels)$/.test(n)).map(([n, b]) => [n, b.toString('utf8')]);
  const bad = await page.evaluate(parts => parts.filter(([, x]) => new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')).map(([n]) => n), xmlParts);
  expect(bad).toEqual([]);
  expect(Object.keys(zip).some(n => /^word\/media\/image\d+\.png$/.test(n))).toBe(true);   // Grafik als Bild
});

test('an der Stunde speichern und wieder öffnen: gleiche Aufgaben, Grafik neu gezeichnet', async ({ page }) => {
  await page.evaluate(() => saveWorksheetToLesson());
  const saved = await page.evaluate(() => state.lessons[0].generatedMaterials.length);
  expect(saved).toBe(1);
  const stored = await page.evaluate(() => state.lessons[0].generatedMaterials[0].html);
  expect(stored).not.toMatch(/<figure[^>]*ws-figure[^>]*>\s*<svg/);   // Grafiken werden ohne SVG gespeichert
  await page.evaluate(() => { closeModal('aiAssistantModal'); openLessonModal('les_1'); loadSavedMaterialIntoEditor(0); });
  await expect(page.locator('#printArea .ws-block:not(.ws-deco)')).toHaveCount(5);
  await expect(page.locator('#printArea figure.ws-figure svg')).toHaveCount(1);
});
