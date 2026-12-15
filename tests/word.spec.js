// Word-Export (.docx) für Verlaufsplan und Begleitblatt: echte Datei, Querformat nur beim Plan, Inhalt vollständig.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');
const { autoResponder } = require('./support/ai-responses');
const { readZip } = require('./support/zip');

test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  await fakeAi(context, autoResponder);
  await seedStorage(context, {
    [KEYS.state]: sampleState(),
    [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
    [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' }
  });
  page.__errors = await openApp(page);
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

const start = (page, type, visit) => page.evaluate(([t, v]) => {
  openAiForLessonId('les_1');
  document.getElementById('aiPresetType').value = t;
  document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
  if (v) document.querySelector('input[name="aiPlanMode"][value="visit"]').checked = true;
  runAiGeneration();
}, [type, visit]);

async function docxFrom(page, testInfo, fn) {
  const dl = page.waitForEvent('download');
  await page.evaluate(fn);
  const file = testInfo.outputPath('export.docx');
  await (await dl).saveAs(file);
  const bytes = fs.readFileSync(file);
  expect(bytes.slice(0, 2).toString('latin1')).toBe('PK');   // echte .docx, nicht das alte HTML-.doc
  const zip = readZip(bytes);
  const xmlParts = Object.entries(zip).filter(([n]) => /\.(xml|rels)$/.test(n)).map(([n, b]) => [n, b.toString('utf8')]);
  const bad = await page.evaluate(parts => parts.filter(([, x]) => new DOMParser().parseFromString(x, 'application/xml').querySelector('parsererror')).map(([n]) => n), xmlParts);
  expect(bad).toEqual([]);
  return zip['word/document.xml'].toString('utf8');
}

test('Verlaufsplan (Unterrichtsbesuch) als .docx: Plan quer, Material hoch', async ({ page }, testInfo) => {
  await start(page, 'full_lesson', true);
  await expect.poll(() => page.evaluate(() => activeLessonPlan && activeLessonPlan.materials.filter(m => m.html).length), { timeout: 20000 }).toBe(1);
  expect(await page.evaluate(() => activeLessonPlan.landscape)).toBe(true);
  const xml = await docxFrom(page, testInfo, () => exportLessonPlanDoc());
  expect(xml).toContain('Erarbeitung');
  expect(xml).toContain('Bildimpuls');
  const sections = xml.match(/<w:sectPr>.*?<\/w:sectPr>/g);
  expect(sections.length).toBe(2);                         // Abschnitt 1 = Plan, Abschnitt 2 = Material
  expect(sections[0]).toContain('w:orient="landscape"');
  expect(sections[1]).not.toContain('landscape');
});

test('Begleitblatt der Klassenarbeit als .docx mit Erwartungshorizont', async ({ page }, testInfo) => {
  await start(page, 'exam');
  await expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });
  const xml = await docxFrom(page, testInfo, () => exportExamCompanionDoc());
  for (const t of ['Begleitblatt zur Klassenarbeit', 'Aufgaben im Überblick', 'Erwartungshorizont', 'je Lücke 1 P.', 'Englisch 7c']) expect(xml).toContain(t);
  expect(xml).toMatch(/<w:tbl>/);                         // Tabellen bleiben Tabellen
  expect(xml.toLowerCase()).toContain('w:color w:val="08606f"');   // Überschriften in Petrol wie im Druck
  expect(xml).not.toContain('landscape');
  // Die Begleitblatt-Regeln gelten nur für die Word-Kopie, nicht für die App
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('h2') || document.body).color)).not.toBe('rgb(8, 96, 111)');
});
