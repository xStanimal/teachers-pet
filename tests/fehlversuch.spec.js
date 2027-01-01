// Fehlgeschlagene KI-Aufträge: nichts wird gespeichert, die Meldung gehört nur zum Versuch.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');
const { autoResponder } = require('./support/ai-responses');

const savedSheet = {
  id: 'mat_alt', kind: 'worksheet', title: 'Altes Blatt', createdAt: '2026-12-07T10:00:00.000Z', summary: 'Altes Blatt mit Aufgaben',
  html: '<div class="a4-header-box"><h1 id="wsHeaderTitle">Altes Blatt</h1></div><div id="wsBlocksContainer"><div class="ws-block"><div class="ws-block-body"><p>Aufgabe aus dem alten Blatt, schon gespeichert.</p></div></div></div>'
};

let mode;   // 'ok' | 'error' | 'offline'
test.beforeEach(async ({ context, page }) => {
  mode = 'error';
  await serveApp(context);
  await fakeAi(context, (r) => mode === 'ok' ? autoResponder(r) : { status: 400 });
  // „Load failed“ in Safari = Verbindung abgebrochen: hier per abort nachgestellt
  await context.route(/^https:\/\/generativelanguage\.googleapis\.com\//, route => mode === 'offline' ? route.abort('failed') : route.fallback());
  const st = sampleState();
  st.lessons[0].generatedMaterials = [savedSheet];
  await seedStorage(context, {
    [KEYS.state]: st, [KEYS.privacy]: '2026-12-01T10:00:00.000Z', [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' }
  });
  page.__errors = await openApp(page);
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

const stored = (page) => page.evaluate(() => ({
  drafts: state.drafts.length,
  mats: state.lessons.flatMap(l => (l.generatedMaterials || []).map(m => m.title))
}));

for (const kind of ['worksheet', 'test', 'vocab_list', 'full_lesson']) {
  test(`${kind}: fehlgeschlagener Versuch speichert nichts und führt zurück zum Auftrag`, async ({ page }) => {
    await page.evaluate(() => openAiForLessonId('les_1'));
    await page.evaluate((k) => crPick(k), kind);
    await page.locator('#aiGenerateBtn').click();
    await expect(page.locator('#aiStatusBanner')).toContainText('❌', { timeout: 20000 });
    // zurück bei „Wofür ist es?“, Meldung sichtbar
    await expect(page.locator('#aiAssistantModal.ed-create')).toHaveCount(1);
    await expect(page.locator('#crError')).toContainText('❌');
    // kein leeres Blatt zum Weiterarbeiten, kein Entwurf, nichts Neues an der Stunde
    await expect(page.locator('#crToSheetBtn')).toBeHidden();
    await page.waitForTimeout(3600);
    expect(await stored(page)).toEqual({ drafts: 0, mats: ['Altes Blatt'] });
  });
}

test('Verbindungsabbruch: verständliche Meldung, nichts gespeichert', async ({ page }) => {
  mode = 'offline';
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#crError')).toContainText('Keine Verbindung zur KI', { timeout: 20000 });
  await page.waitForTimeout(3600);
  expect(await stored(page)).toEqual({ drafts: 0, mats: ['Altes Blatt'] });
});

test('Fehlschlag beim Neu-Erstellen: das offene Blatt bleibt an seiner Stunde, keine Doppelten', async ({ page }) => {
  mode = 'ok';
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('Fertig', { timeout: 20000 });
  await expect.poll(() => stored(page), { timeout: 8000 }).toEqual({ drafts: 0, mats: ['Altes Blatt', 'Simple Past – Übung'] });
  // „Auftrag ändern und neu erstellen“ – diesmal schlägt es fehl
  mode = 'error';
  await page.evaluate(() => crOpen(2));
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('❌', { timeout: 20000 });
  await expect(page.locator('#aiAssistantModal.ed-create')).toHaveCount(1);
  // zurück zum offenen Blatt und dort weiterarbeiten: es aktualisiert den gespeicherten Eintrag
  await page.locator('#crToSheetBtn').click();
  await page.locator('#printArea .ws-block-body p').first().click();
  await page.keyboard.type(' geändert');
  await expect.poll(() => page.evaluate(() => state.lessons[0].generatedMaterials.map(m => m.html.includes('geändert'))), { timeout: 8000 }).toEqual([false, true]);
  expect(await stored(page)).toEqual({ drafts: 0, mats: ['Altes Blatt', 'Simple Past – Übung'] });
});

test('Fehlermeldung erscheint nicht bei schon erstelltem Material', async ({ page }) => {
  // ein echtes, gespeichertes Blatt anlegen
  mode = 'ok';
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('Fertig', { timeout: 20000 });
  await expect.poll(() => stored(page), { timeout: 8000 }).toEqual({ drafts: 0, mats: ['Altes Blatt', 'Simple Past – Übung'] });
  const matId = await page.evaluate(() => state.lessons[0].generatedMaterials[1].id);
  await page.evaluate(() => closeModal('aiAssistantModal'));
  // neuer Versuch schlägt fehl
  mode = 'error';
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('❌', { timeout: 20000 });
  await page.evaluate(() => closeModal('aiAssistantModal'));
  // aus der Material-Galerie öffnen
  await page.evaluate((id) => { switchMainTab('planner'); mtOpen('les_1', id); }, matId);
  await expect(page.locator('#printArea')).toContainText('Yesterday I');
  await expect(page.locator('#aiStatusBanner')).toBeHidden();
  await expect(page.locator('#aiStatusChip')).toBeHidden();
  // Assistent neu öffnen: auch keine alte Meldung
  await page.evaluate(() => { closeModal('aiAssistantModal'); openAiForLessonId('les_1'); crPick('worksheet'); });
  await expect(page.locator('#aiStatusBanner')).toBeHidden();
  await expect(page.locator('#crError')).toBeHidden();
});

test('Gelungener Versuch nach einem Fehlschlag wird wie gewohnt an der Stunde gespeichert', async ({ page }) => {
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('❌', { timeout: 20000 });
  mode = 'ok';
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('Fertig', { timeout: 20000 });
  await expect(page.locator('#aiAssistantModal.ed-edit')).toHaveCount(1);
  await expect(page.locator('#crError')).toBeHidden();
  await expect.poll(() => stored(page), { timeout: 8000 }).toEqual({ drafts: 0, mats: ['Altes Blatt', 'Simple Past – Übung'] });
});

test('Assistent schon für eine andere Stunde offen: das alte Blatt landet nicht an der neuen Stunde', async ({ page }) => {
  mode = 'ok';
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('Fertig', { timeout: 20000 });
  const r = await page.evaluate(() => {
    state.lessons.push({ ...structuredClone(state.lessons[0]), id: 'les_neu', generatedMaterials: [] });
    wsSavedTo = null;
    activeAiLessonId = 'les_neu';
    const saved = edAutoSaveToLesson();
    return [saved, state.lessons.find(l => l.id === 'les_neu').generatedMaterials.length];
  });
  expect(r).toEqual([false, 0]);
});
