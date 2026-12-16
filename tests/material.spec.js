// Material-Bereich (Etappe 4): Bibliothek, Erstellen in 3 Schritten, Editor mit Schaltern, Lösungen im Antwortfeld, Autospeichern.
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

const done = (page) => expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });
const materials = (page) => page.evaluate(() => state.lessons.find(l => l.id === 'les_1').generatedMaterials.map(m => m.kind || 'worksheet'));

async function docxText(page, testInfo, name) {
  const dl = page.waitForEvent('download');
  await page.evaluate(() => exportWorksheetDoc());
  const file = testInfo.outputPath(name);
  await (await dl).saveAs(file);
  const bytes = fs.readFileSync(file);
  expect(bytes.slice(0, 2).toString('latin1')).toBe('PK');
  return readZip(bytes)['word/document.xml'].toString('utf8');
}

test('Bibliothek → Erstellen in Schritten → Editor', async ({ page }) => {
  await page.locator('[data-nav="planner"]').first().click();
  await expect(page.locator('#mtRoot')).toBeVisible();
  await page.locator('#mtRoot .mt-create').click();
  await expect(page.locator('#aiAssistantModal')).toHaveAttribute('data-step', '1');
  await expect(page.locator('#crTiles .cr-tile')).toHaveCount(6);
  await page.locator('#crTiles .cr-tile[data-type="worksheet"]').click();
  await expect(page.locator('#aiAssistantModal')).toHaveAttribute('data-step', '2');
  await expect(page.locator('#aiCourseSelect')).toHaveValue('course_t1');
  await page.fill('#aiTopic', 'Simple Past');
  await page.locator('#aiGenerateBtn').click();
  await done(page);
  await expect(page.locator('#aiAssistantModal')).toHaveClass(/ed-edit/);
  await expect(page.locator('#edTitle')).not.toHaveText('');
  // Kopf: nur Drucken, Word, ⋯ plus die zwei Schalter
  await expect(page.locator('.ed-actions > .tp-btn')).toHaveCount(3);
  await expect(page.locator('#edSolSwitch')).toBeAttached();
  await expect(page.locator('#edExSwitch')).toBeAttached();
  // zurück zur Bibliothek
  await page.locator('.ed-back').click();
  await expect(page.locator('#aiAssistantModal')).not.toHaveClass(/open/);
});

test('Lösungen stehen im Antwortfeld: Schülerblatt leer, Lösungsblatt rot, auch in Word', async ({ page }, testInfo) => {
  await page.evaluate(() => {
    openAiForLessonId('les_1');
    crPick('worksheet');
    runAiGeneration();
  });
  await done(page);
  const fill = page.locator('#printArea .blank-inline .ws-fill').first();
  await expect(fill).toHaveText('played');
  await expect(page.locator('#printArea .ws-mark')).toHaveCount(1);
  await page.evaluate(() => setSolutionsVisible(false));
  await expect(fill).toHaveCSS('visibility', 'hidden');
  expect(await page.isChecked('#edSolSwitch')).toBe(false);
  // Lückentext ohne Lösungskasten darunter
  const ans = await page.evaluate(() => [...document.querySelectorAll('#printArea .ws-block')].filter(b => b.querySelector('.ws-fill')).map(b => b.classList.contains('ws-ans-in')));
  expect(ans.length).toBeGreaterThan(0);
  expect(ans.every(Boolean)).toBe(true);
  const stu = await docxText(page, testInfo, 'schueler.docx');
  expect(stu).not.toContain('played');

  await page.locator('label.ed-switch:has(#edSolSwitch)').click();
  expect(await page.isChecked('#edSolSwitch')).toBe(true);
  await expect(fill).toHaveCSS('visibility', 'visible');
  // Musterlösung zu den Schreiblinien steht auf den Linien
  await expect(page.locator('#printArea .writing-lines-wrap .ws-sol-lines').first()).toBeVisible();
  const sol = await docxText(page, testInfo, 'loesung.docx');
  expect(sol).toContain('played');
  expect(sol).toContain('Segoe Print');
});

test('Beispiele-Schalter gilt für das ganze Material', async ({ page }) => {
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); runAiGeneration(); });
  await done(page);
  await page.evaluate(() => {
    const b = document.querySelector('#printArea .ws-block .ws-block-body');
    b.insertAdjacentHTML('afterbegin', '<p class="ws-ex">Beispiel: I played.</p>');
    edSyncSwitches();
  });
  await page.evaluate(() => edSetExamples(false));
  await expect(page.locator('#printArea .ws-ex').first()).toBeHidden();
  await page.evaluate(() => edSetExamples(true));
  await expect(page.locator('#printArea .ws-ex').first()).toBeVisible();
});

test('Material einer Stunde wird automatisch an der Stunde gespeichert, ohne Doppelte', async ({ page }) => {
  expect(await materials(page)).toEqual([]);
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); runAiGeneration(); });
  await done(page);
  await expect.poll(() => materials(page), { timeout: 10000 }).toEqual(['worksheet']);
  await expect(page.locator('#edSub')).toContainText('7c');
  // Änderung im Blatt → derselbe Eintrag wird aktualisiert
  await page.evaluate(() => {
    const b = document.querySelector('#printArea .ws-block .ws-block-body');
    b.focus();
    b.insertAdjacentHTML('beforeend', '<p>Zusatz von Hand</p>');
    b.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => page.evaluate(() => state.lessons[0].generatedMaterials[0].html.includes('Zusatz von Hand')), { timeout: 10000 }).toBe(true);
  expect(await materials(page)).toEqual(['worksheet']);
  expect(await page.evaluate(() => stateDrafts().length)).toBe(0);

  // in der Bibliothek sichtbar und wieder zu öffnen
  await page.evaluate(() => { closeModal('aiAssistantModal'); switchMainTab('planner'); });
  await expect(page.locator('#mtRoot .mt-item')).toHaveCount(1);
  await page.locator('#mtRoot .mt-item .mt-open').click();
  await expect(page.locator('#aiAssistantModal')).toHaveClass(/ed-edit/);
  await expect(page.locator('#printArea')).toContainText('Zusatz von Hand');
});
