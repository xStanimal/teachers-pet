// Datenschutz: Was geht an die KI? Nie Schülernamen, Noten oder Förderhinweise.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');

const AI_TYPES = ['worksheet', 'diff_worksheet', 'test', 'exam', 'full_lesson', 'lesson_phase', 'vocab_list', 'rule_card', 'board'];
// Eindeutige Werte, die nie in einer Anfrage stehen dürfen
const SECRETS = ['Zebrowski', 'Quirinus', 'Wolkenstein', 'Philippa', 'GEHEIME-NOTIZ', 'Lupe-Spezial', '37.5', '21.25'];

function privacyState() {
  const st = sampleState();
  st.courses[0].students[0].grades = { ass_1: '37.5', ass_2: '2+' };
  st.courses[0].students[1].grades = { ass_1: '21.25', ass_2: '4-' };
  st.lessons[0].content = 'Quirinus Zebrowski hat heute die Regel erklärt. Philippa fehlte.';
  st.lessons[0].reflection = 'Mit Wolkenstein nochmal üben.';
  st.lessons[0].participation = { stu_1: '++', stu_2: '-' };
  return st;
}

for (const provider of ['gemini', 'anthropic']) {
  test(`${provider}: keine Namen, Noten oder Förderhinweise in Anfragen (alle Materialarten)`, async ({ context, page }) => {
    await serveApp(context);
    const requests = await fakeAi(context);
    await seedStorage(context, {
      [KEYS.state]: privacyState(),
      [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
      [KEYS.ai]: provider === 'gemini' ? { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' } : { anthropicKey: 'test-claude', model: 'claude-sonnet-5-5' }
    });
    const errors = await openApp(page);
    await page.evaluate(() => setStudentSupport('stu_1', { needs: [], m: { time: 25, aids: 'Lupe-Spezial' }, note: 'GEHEIME-NOTIZ' }));

    for (const type of AI_TYPES) {
      const before = requests.length;
      await page.evaluate((t) => {
        openAiForLessonId('les_1');
        document.getElementById('aiPresetType').value = t;
        document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
        document.getElementById('aiCustomPrompt').value = 'Bitte an Philippa Wolkenstein denken.';
      }, type);
      await page.evaluate(() => { runAiGeneration(); });
      await expect.poll(() => requests.length, { message: 'Anfrage für ' + type }).toBeGreaterThan(before);
      await page.waitForFunction(() => !document.getElementById('aiGenerateBtn').disabled, null, { timeout: 20000 }).catch(() => {});
      const raw = requests.slice(before).map(r => JSON.stringify(r.body)).join('\n');
      for (const s of SECRETS) expect(raw, `${type}: „${s}“ darf nicht an die KI`).not.toContain(s);
      expect(raw, `${type}: Stundeninhalt kommt mit Kürzel an`).toMatch(/\[S\d+\] hat heute die Regel/);
      expect(raw, `${type}: Thema der Stunde ist im Kontext`).toContain('Simple Past');
      await page.evaluate(() => { closeModal('aiAssistantModal'); });
    }
    // Schlüssel nur im Header, nie in der Adresse
    for (const r of requests) {
      expect(r.url).not.toContain('test-gemini');
      if (r.provider === 'gemini') expect(r.headers['x-goog-api-key']).toBe('test-gemini');
      else expect(r.headers['x-api-key']).toBe('test-claude');
    }
    expect(errors).toEqual([]);
  });
}

test('ohne bestätigten Datenschutzhinweis geht keine Anfrage raus', async ({ context, page }) => {
  await serveApp(context);
  const requests = await fakeAi(context);
  await seedStorage(context, { [KEYS.state]: privacyState(), [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' } });
  await openApp(page);
  await page.evaluate(() => { openAiForLessonId('les_1'); runAiGeneration(); });
  await expect(page.locator('#privacyModal')).toBeVisible();
  await page.waitForTimeout(500);
  expect(requests.length).toBe(0);
});

test('Namen in der Antwort der KI werden lokal wieder eingesetzt', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: privacyState() });
  await openApp(page);
  const r = await page.evaluate(() => {
    const p = privacyPseudonymize(['Quirinus Zebrowski und Philippa. Der Bauer bleibt.']);
    return { text: p.texts[0], back: privacyRestore(p.texts[0].replace('und', 'sowie'), p.tokens, false) };
  });
  expect(r.text).not.toContain('Quirinus');
  expect(r.text).toContain('Der Bauer bleibt.');
  expect(r.back).toBe('Quirinus Zebrowski sowie Philippa. Der Bauer bleibt.');
});
