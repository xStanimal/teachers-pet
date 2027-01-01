// Editor: Schreiblinien mit Löschtaste und Knopf entfernen, alte Knöpfe (Höher/Kompakter/Breite) verschwinden auch an gespeicherten Blättern.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');
const { autoResponder } = require('./support/ai-responses');

test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  await fakeAi(context, autoResponder);
  await seedStorage(context, {
    [KEYS.state]: sampleState(),
    [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
    [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' }
  });
  page.__errors = await openApp(page);
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); runAiGeneration(); });
  await expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });
  // eigene Aufgabe mit drei Linien und Musterlösung
  await page.evaluate(() => {
    addWorksheetBlock('Aufgabe 9: Schreiben', '<p>Schreibe einen Satz.</p>', 3, 'I played football.');
    const b = [...document.querySelectorAll('#wsBlocksContainer .ws-block')].find(x => x.querySelector('.ws-num')?.textContent === '9');
    b.id = 'tb';
    ensureWorksheetDecor();
  });
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

const lines = page => page.locator('#tb .writing-line');

test('Löschtaste auf einer Linie, auch bis zur letzten', async ({ page }) => {
  await page.evaluate(() => setSolutionsVisible(false));
  await expect(lines(page)).toHaveCount(3);
  await lines(page).nth(1).click();
  await page.keyboard.press('Backspace');
  await expect(lines(page)).toHaveCount(2);
  await page.keyboard.press('Delete');
  await expect(lines(page)).toHaveCount(1);
  await page.keyboard.press('Backspace');
  await expect(page.locator('#tb .writing-lines-wrap')).toHaveCount(0);
  // Aufgabentext und Lösung bleiben
  await expect(page.locator('#tb .ws-block-body')).toContainText('Schreibe einen Satz.');
  await page.evaluate(() => setSolutionsVisible(true));
  await expect(page.locator('#tb > .ws-solution-box')).toContainText('I played football.');
  await expect(page.locator('#tb > .ws-solution-box')).toBeVisible();
});

test('Eingefügte Linien gehen mit der Rücktaste wieder weg, Text davor bleibt löschbar', async ({ page }) => {
  await page.evaluate(() => { setSolutionsVisible(false); document.querySelector('#tb .writing-lines-wrap').remove(); });
  await page.locator('#tb .ws-block-body p').first().click();
  await page.keyboard.press('End');
  await page.locator('#edTaskBar').getByRole('button', { name: '+ 3 Linien' }).click();
  await expect(lines(page)).toHaveCount(3);
  for (const n of [2, 1, 0]) {
    await page.keyboard.press('Backspace');
    await expect(lines(page)).toHaveCount(n);
  }
  await page.locator('#tb .ws-block-body p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(page.locator('#tb .ws-block-body p').first()).toHaveText('Schreibe einen Satz');
});

test('Mit sichtbarer Lösung: Rücktaste am Anfang der Lösung und Knopf „− Linie“', async ({ page }) => {
  const sol = page.locator('#tb .ws-sol-lines');
  const n = () => page.locator('#tb .writing-lines-wrap').evaluate(w => w.style.getPropertyValue('--n'));
  await sol.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');            // mitten im Text: nur ein Zeichen
  await expect(sol).toContainText('I played football');
  await expect(lines(page)).toHaveCount(3);
  await page.keyboard.press('Home');
  await page.keyboard.press('Backspace');
  await expect(lines(page)).toHaveCount(2);
  await expect(sol).toContainText('I played football');
  await page.locator('#edTaskBar').getByRole('button', { name: '− Linie' }).click();
  await expect(lines(page)).toHaveCount(1);
  expect(await n()).toBe('1');
  await page.locator('#edTaskBar').getByRole('button', { name: '+ Linie' }).click();
  await expect(lines(page)).toHaveCount(2);
  expect(await n()).toBe('2');
  await page.locator('#tb .ws-block-controls').getByRole('button', { name: '− Linie' }).click();
  await expect(lines(page)).toHaveCount(1);
});

test('Höher, Kompakter und Breite sind weg, auch an älteren Blättern', async ({ page }) => {
  await expect(page.locator('#printArea').getByText(/Höher|Kompakter|Breite/)).toHaveCount(0);
  const left = await page.evaluate(() => {
    const old = '<button onclick="resizeWsBlock(this, 36)">+ Höher</button><button onclick="resizeWsBlock(this, -36)">- Kompakter</button><button onclick="toggleBlockHalfWidth(this)">↔ Breite</button>';
    const bar = document.querySelector('#tb .ws-block-controls > div');
    bar.querySelector('[onclick^="removeLineFromBlock"]').remove();
    bar.insertAdjacentHTML('afterbegin', old);
    ensureWorksheetDecor();
    const normal = bar.textContent;
    document.getElementById('tb').classList.add('half-width');
    bar.insertAdjacentHTML('afterbegin', old);
    ensureWorksheetDecor();
    return { normal, half: bar.textContent };
  });
  expect(left.normal).not.toMatch(/Höher|Kompakter|Breite/);
  expect(left.normal).toContain('− Linie');
  expect(left.half).toContain('Breite');   // Kasten in halber Breite: Weg zurück bleibt
  expect(left.half).not.toMatch(/Höher|Kompakter/);
});
