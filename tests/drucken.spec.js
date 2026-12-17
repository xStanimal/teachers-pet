// Drucken-Menü im Editor: Schüler- und Lösungsblatt zusammen, alle Fassungen, PDF-Hinweis, Speichern sichtbar, Word gemeinsam.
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
  // Druckfenster abfangen: festhalten, was im Druckpaket liegt
  await page.evaluate(() => {
    window.__prints = [];
    window.print = () => {
      const b = document.getElementById('lpBundle');
      window.__prints.push({
        bundle: document.body.classList.contains('lp-print-bundle'),
        docTitle: document.title,
        sheets: [...b.children].map(s => ({ sol: !s.classList.contains('hide-solutions'), title: s.querySelector('.ws-h-title')?.textContent || '' }))
      });
      window.dispatchEvent(new Event('afterprint'));
    };
  });
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

const done = (page) => expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });

async function newSheet(page) {
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); runAiGeneration(); });
  await done(page);
  await page.evaluate(() => setSolutionsVisible(false));
}

test('Drucken öffnet ein Menü: Schüler- und Lösungsblatt zusammen in einem Auftrag', async ({ page }) => {
  await newSheet(page);
  await page.locator('#edPrintBtn').click();
  const menu = page.locator('#edPrintMenu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('.ed-pm-chk:has-text("Schülerblatt") input')).toBeChecked();
  await expect(menu.locator('.ed-pm-chk:has-text("Lösungsblatt") input')).not.toBeChecked();
  // gespeichert-Hinweis steht im Menü
  await expect(menu.locator('.ed-pm-save')).toBeVisible();
  await menu.locator('.ed-pm-chk:has-text("Lösungsblatt")').click();
  await expect(menu.locator('.ed-pm-sum')).toContainText('2 Blätter zusammen');
  await menu.getByRole('button', { name: /^Drucken$/ }).click();
  await expect(menu).toBeHidden();
  const prints = await page.evaluate(() => window.__prints);
  expect(prints).toHaveLength(1);
  expect(prints[0].bundle).toBe(true);
  expect(prints[0].sheets.map(s => s.sol)).toEqual([false, true]);
  expect(prints[0].sheets[1].title).toContain('– Lösung');
  // PDF-Dateiname = Name des Materials (ohne Punkte/Sonderzeichen), danach wieder der App-Titel
  const expected = await page.evaluate(() => pdfFileTitle(edTitleText()) + ' mit Lösung');
  expect(prints[0].docTitle).toBe(expected);
  expect(await page.title()).toContain('Teacher’s Pet');
  // Druckpaket ist danach wieder leer, das Material ist an der Stunde gespeichert
  await expect(page.locator('#lpBundle > *')).toHaveCount(0);
  expect(await page.evaluate(() => (state.lessons.find(l => l.id === 'les_1').generatedMaterials || []).length)).toBeGreaterThan(0);
  // Escape schließt das Menü
  await page.locator('#edPrintBtn').click();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('Alle Fassungen auf einmal, PDF zeigt den Hinweis, Word enthält Schüler- und Lösungsblatt', async ({ page }, testInfo) => {
  await newSheet(page);
  // zweite Fassung ohne KI anlegen (Kopie des Originals)
  await page.evaluate(() => {
    wvEnsureState();
    wsVersions.versions.push({ key: 'E', kind: 'easy', label: 'Leichter', symbol: '●', html: document.getElementById('printArea').innerHTML });
    renderWsVersionTabs();
  });
  await page.locator('#edPrintBtn').click();
  const menu = page.locator('#edPrintMenu');
  await expect(menu.locator('.ed-pm-seg button')).toHaveCount(2);
  await menu.locator('.ed-pm-seg button', { hasText: 'Alle 2 Fassungen' }).click();
  await menu.locator('.ed-pm-chk:has-text("Lösungsblatt")').click();
  await expect(menu.locator('.ed-pm-sum')).toContainText('4 Blätter');
  await menu.getByRole('button', { name: /Als PDF speichern/ }).click();
  await expect(page.locator('#toast')).toContainText('Als PDF speichern');
  await expect.poll(() => page.evaluate(() => window.__prints.length)).toBe(1);
  expect(await page.evaluate(() => window.__prints[0].sheets.map(s => s.sol))).toEqual([false, true, false, true]);
  expect(await page.evaluate(() => window.__prints[0].docTitle)).not.toContain('Teacher’s Pet');

  // Word: nur dieses Blatt, Schüler + Lösung → eine Datei, Lösung nur im zweiten Teil
  await page.locator('#edPrintBtn').click();
  await menu.locator('.ed-pm-chk:has-text("Lösungsblatt")').click();
  const dl = page.waitForEvent('download');
  await menu.getByRole('button', { name: /Word/ }).click();
  const file = testInfo.outputPath('zusammen.docx');
  await (await dl).saveAs(file);
  const xml = readZip(fs.readFileSync(file))['word/document.xml'].toString('utf8');
  expect(xml).toContain('– Lösung');
  const parts = xml.split('– Lösung');
  expect(parts[0]).not.toContain('played');
  expect(parts[1]).toContain('played');
});

test('PDF-Dateiname: Punkte und Zeichen, die Dateisysteme nicht mögen, fliegen raus', async ({ page }) => {
  const r = await page.evaluate(() => [
    pdfFileTitle('Brüche Kl. 6.2: Erweitern/Kürzen?'),
    pdfFileTitle('  '),
    pdfFileTitle('Vokabeln Unit 3 – S. 34')
  ]);
  expect(r).toEqual(['Brüche Kl 6 2 Erweitern Kürzen', 'Material', 'Vokabeln Unit 3 – S 34']);
});
