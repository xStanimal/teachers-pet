// Erstellen mit der Stunde zusammen: Buchseiten und Anhänge direkt in Schritt 2, gespeichert an der Stunde, im Prompt dabei.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');
const { autoResponder } = require('./support/ai-responses');

test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  await fakeAi(context, autoResponder);
  const st = sampleState();
  st.lessons[0].handover = 'Übung 3 offen';
  await seedStorage(context, {
    [KEYS.state]: st,
    [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
    [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' }
  });
  page.__errors = await openApp(page);
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

test('Schritt 2 zeigt die Stunde: Buchseiten und Datei anhängen, gespeichert an der Stunde, im Prompt', async ({ page }) => {
  // neue Stunde nach les_1, ohne Thema
  await page.evaluate(() => {
    state.lessons.push(blankLesson({ id: 'les_new', courseId: 'course_t1', date: '2026-12-09', slot: '2. Std.' }));
    commitChange(true);
    openAiForLessonId('les_new');
    crPick('worksheet');
  });
  const box = page.locator('#crLessonBox');
  await expect(box).toContainText('Zur Stunde');
  await expect(box.locator('.cr-les-prev')).toContainText('Übung 3 offen');

  await page.fill('#crBookInfo', 'Green Line 3, S. 42');
  await page.locator('#crBookInfo').press('Enter');
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_new').bookInfo)).toBe('Green Line 3, S. 42');

  await box.locator('input[type=file][multiple]').setInputFiles({ name: 'vokabeln.txt', mimeType: 'text/plain', buffer: Buffer.from('to swim – schwimmen\nto ride – reiten') });
  await page.locator('#bpBody').getByRole('button', { name: /Eigenes Material/ }).click();
  await expect(box.locator('.cr-att')).toContainText('vokabeln.txt');
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_new').attachments.map(a => a.text))).toEqual(['to swim – schwimmen\nto ride – reiten']);

  // im Prompt dabei
  const ctx = await page.evaluate(() => buildAiPromptPayload().contextText);
  expect(ctx).toContain('Lehrwerk/Seiten: Green Line 3, S. 42');
  expect(ctx).toContain('to swim – schwimmen');

  // Thema geht beim Erstellen an die Stunde, wenn sie noch keines hat
  await page.fill('#aiTopic', 'Freizeit');
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_new').topic)).toBe('Freizeit');
});

test('Ohne Stunde: Buch und Datei gehen in den Auftrag, eine später gewählte Stunde übernimmt sie', async ({ page }) => {
  await page.evaluate(() => { openAiForLessonId(null); crPick('worksheet'); document.getElementById('crLessonSelect').value = ''; crLessonChanged(); });
  const before = await page.evaluate(() => JSON.stringify(state.lessons));
  await page.fill('#crBookInfo', 'Green Line 3, S. 77');
  await page.locator('#crBookInfo').press('Enter');
  await page.locator('#crLessonBox input[type=file][multiple]').setInputFiles({ name: 'vokabeln.txt', mimeType: 'text/plain', buffer: Buffer.from('to dive – tauchen') });
  await page.locator('#bpBody').getByRole('button', { name: /Eigenes Material/ }).click();
  await expect(page.locator('#crLessonBox .cr-att')).toContainText('vokabeln.txt');
  await expect(page.locator('#crBookInfo')).toHaveValue('Green Line 3, S. 77');
  expect(await page.evaluate(() => JSON.stringify(state.lessons))).toBe(before);
  const count = () => page.evaluate(() => buildAiPromptPayload().contextText.split('to dive').length - 1);
  expect(await count()).toBe(1);
  await page.evaluate(() => { document.getElementById('crLessonSelect').value = 'les_1'; crLessonChanged(); });
  await expect(page.locator('#crLessonBox .cr-att')).toContainText('vokabeln.txt');
  expect(await page.evaluate(() => JSON.stringify(state.lessons))).toBe(before);   // erst beim Erstellen
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });
  expect(await page.evaluate(() => { const l = state.lessons.find(x => x.id === 'les_1'); return [l.bookInfo, l.attachments.length]; })).toEqual(['Access 2, S. 38; Green Line 3, S. 77', 1]);
  expect(await count()).toBe(1);
  await page.evaluate(() => openAiForLessonId(null));
  expect(await page.evaluate(() => crLoose.attachments.length)).toBe(0);
});

test('Ohne Stunde: Hinweis; Stunde aus der Vorlage wird erst beim Anhängen angelegt', async ({ page }) => {
  await page.evaluate(() => { openAiForLessonId(null); crPick('worksheet'); document.getElementById('crLessonSelect').value = ''; crLessonChanged(); });
  await expect(page.locator('#crLessonBox')).toContainText('auch ohne Stunde');
  const ttKey = await page.evaluate(() => {
    const o = [...document.querySelectorAll('#crLessonSelect option')].find(x => /^tt:/.test(x.value));
    return o ? o.value : null;
  });
  test.skip(!ttKey, 'keine Stunde aus der Vorlage in den nächsten Tagen');
  const before = await page.evaluate(() => state.lessons.length);
  await page.selectOption('#crLessonSelect', ttKey);
  await expect(page.locator('#crLessonBox')).toContainText('Zur Stunde');
  expect(await page.evaluate(() => state.lessons.length)).toBe(before);
  await page.fill('#crBookInfo', 'S. 50');
  await page.locator('#crBookInfo').press('Enter');
  expect(await page.evaluate(() => state.lessons.length)).toBe(before + 1);
  expect(await page.evaluate(() => state.lessons.find(l => l.id === activeAiLessonId).bookInfo)).toBe('S. 50');
  await expect(page.locator('#crLessonSelect')).not.toHaveValue('');
});
