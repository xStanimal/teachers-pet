// Mindestprüfung: zu dünne KI-Blätter werden genau einmal neu erstellt.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi, sampleWorksheet } = require('./support/ai');
const { setup } = require('./support/beta');

const info = { label: 'Merkkasten', type: 'info', points: 0, html: '<p>Nomen schreibt man groß.</p>', lines: 0, minutes: 3, solutionHtml: '' };
const onlyInfo = () => ({ title: 'Nomen', notes: '', selfCheck: [], blocks: [info] });
const good = () => { const w = sampleWorksheet(); w.blocks.forEach(b => delete b.figure); return w; };

let answers, requests;
test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  requests = await fakeAi(context, () => answers.length > 1 ? answers.shift() : answers[0]);
  await seedStorage(context, {
    [KEYS.state]: sampleState(), [KEYS.privacy]: '2026-12-01T10:00:00.000Z', [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' }
  });
  page.__errors = await openApp(page);
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

const run = async (page, kind, minutes) => {
  await page.evaluate(([k, m]) => { openAiForLessonId('les_1'); crPick(k); setAiDuration(m); runAiGeneration(); }, [kind, minutes]);
  await expect(page.locator('#aiStatusBanner')).toContainText('✅', { timeout: 20000 });
};

test('nur Merkkasten: zweiter Versuch liefert das Blatt, ohne Warnung', async ({ page }) => {
  answers = [{ json: onlyInfo() }, { json: good() }];
  await run(page, 'worksheet', 20);
  expect(requests.length).toBe(2);
  expect(JSON.stringify(requests[1].body)).toContain('zu dünn (keine Aufgaben)');
  await expect(page.locator('#wsBlocksContainer')).toContainText('Schreibe drei Sätze');
  await expect(page.locator('#aiStatusBanner')).not.toContainText('Wenig Inhalt');
});

test('gutes Blatt: nur ein Aufruf', async ({ page }) => {
  answers = [{ json: good() }];
  await run(page, 'worksheet', 20);
  expect(requests.length).toBe(1);
});

test('bleibt dünn: nach zwei Aufrufen ist Schluss, mit Hinweis', async ({ page }) => {
  answers = [{ json: onlyInfo() }];
  await run(page, 'worksheet', 20);
  expect(requests.length).toBe(2);
  await expect(page.locator('#aiStatusBanner')).toContainText('Wenig Inhalt: keine Aufgaben');
});

test('zweiter Versuch schlägt fehl: das erste Ergebnis bleibt mit Hinweis', async ({ page }) => {
  answers = [{ json: onlyInfo() }, { status: 400 }];
  await run(page, 'worksheet', 20);
  await expect(page.locator('#aiStatusBanner')).toContainText('Ein zweiter Versuch ist fehlgeschlagen');
  await expect(page.locator('#wsBlocksContainer')).toContainText('Nomen schreibt man groß');
});

test('Grenzen von aiThinProblem', async ({ page }) => {
  const r = await page.evaluate(() => {
    const b = (type, points, minutes) => ({ type, points, minutes, html: '<p>x</p>' });
    const p = (goal, ...blocks) => aiThinProblem({ blocks }, goal);
    const sheet = { kind: 'sheet', minutes: 30 }, upper = { kind: 'test', minutes: 45, pointsMin: 25 };
    return [
      p(sheet, b('luecke', 0, 7), b('luecke', 0, 7)),       // 14 von 30
      p(sheet, b('luecke', 0, 8), b('luecke', 0, 7)),       // 15 von 30: reicht
      p(sheet, b('luecke', 0, 30)),                         // ein einzelner Lückentext
      p(sheet, b('freitext', 0, 30)),                       // eine Schreibaufgabe darf
      p({ kind: 'sheet', minutes: 0 }, b('luecke', 0, 5)),  // keine Zeit vorgegeben
      p(upper, b('zuordnung', 4, 40)),                      // Geschichte-Test aus der Testreihe
      p(upper, b('freitext', 13, 40)),
      p({ kind: 'test', minutes: 10 }, b('luecke', 0, 10)),
      p({ kind: 'test', minutes: 10 }, b('luecke', 5, 10))
    ];
  });
  expect(r).toEqual(['nur etwa 14 von 30 Minuten gefüllt', '', 'nur eine Aufgabe', '', '', 'nur 4 statt mindestens 25 Punkte', '', 'keine Punkte', '']);
});

test('KI von Teacher’s Pet: zwei Versuche zählen als ein Material', async ({ browser }) => {
  const context = await browser.newContext();
  const { world } = await setup(context, {
    seed: {
      [KEYS.state]: sampleState(),
      [KEYS.sb]: { url: '', key: '', email: 'kollegin@schule.de', masterKey: 'Fuchs-Geheim-7' },
      __fakeSession: { user: { id: 'user-kollegin@schule.de', email: 'kollegin@schule.de' }, access_token: 'token-kollegin@schule.de' }
    }
  });
  const page = await context.newPage();
  const list = [onlyInfo(), good()];
  world.respond = () => ({ json: list.shift() });
  await openApp(page);
  await page.waitForFunction(() => currentUser && !isSyncing);
  await run(page, 'worksheet', 20);
  expect(world.upstream).toHaveLength(2);
  expect(new Set(world.usage.map(r => r.job)).size).toBe(1);
  expect(await page.evaluate(() => tpUsage.haiku.used)).toBe(1);
  await context.close();
});
