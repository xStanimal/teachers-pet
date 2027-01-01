// Heute-Seite: aktuelle Stunde, Tagesweg, To-dos, Notiz, Stundenzeiten, freie Tage.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

// Mittwoch, 16.12.2026: 1. Std. als angelegte Stunde (mit Material), 2. Std. nur in der Vorlage, 4. Std. ohne Material
function dayState() {
  return sampleState({
    timetable: [
      { id: 'tt_a', dayOfWeek: 3, courseId: 'course_t1', slot: '1. Std.' },
      { id: 'tt_b', dayOfWeek: 3, courseId: 'course_t1', slot: '2. Std.' },
      { id: 'tt_c', dayOfWeek: 3, courseId: 'course_t1', slot: '4. Std.' }
    ],
    lessons: [
      { id: 'les_a', courseId: 'course_t1', date: '2026-12-16', slot: '1. Std.', topic: 'Past progressive', status: 'planned', tags: '', bookInfo: '', cloudLink: '',
        content: '', handover: 'HA S. 42 kontrollieren', reflection: '', checklist: [], attachments: [],
        generatedMaterials: [{ id: 'm1', kind: 'worksheet', title: 'Signal words', html: '<p>x</p>' }], participationMode: 'symbols', participation: {} }
    ]
  });
}

async function openAt(context, page, iso, st = dayState()) {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: st });
  await page.clock.setFixedTime(new Date(iso));
  return openApp(page);
}

test('zeigt die laufende Stunde mit Restzeit und den Tagesweg', async ({ context, page }) => {
  const errors = await openAt(context, page, '2026-12-16T08:20:00+01:00');
  const hero = page.locator('.tp-hero');
  await expect(hero).toContainText('Jetzt');
  await expect(hero.locator('.tp-hero-num')).toHaveText('7c');
  await expect(hero.locator('.tp-ring-in b')).toHaveText('25');            // 08:00–08:45, jetzt 08:20
  await expect(hero).toContainText('HA S. 42 kontrollieren');
  await expect(hero).toContainText('Signal words');
  await expect(page.locator('.tp-stop')).toHaveCount(3);
  await expect(page.locator('.tp-stop .tp-badge-miss')).toHaveCount(2);     // 2. und 4. Std. ohne Thema
  await expect(page.locator('.tp-next')).toContainText('08:50');
  expect(errors).toEqual([]);
});

test('Stunde starten legt eine Stunde aus der Vorlage an und öffnet das Cockpit', async ({ context, page }) => {
  await openAt(context, page, '2026-12-16T09:00:00+01:00');
  await expect(page.locator('.tp-hero')).toContainText('Jetzt · 2. Stunde');
  await page.locator('.tp-hero').getByRole('button', { name: /Stunde starten/ }).click();
  await expect(page.locator('#cockpitView')).toBeVisible();
  await expect(page.locator('.ck-head')).toContainText('Englisch 7c');
  const les = await page.evaluate(() => state.lessons.filter(l => l.date === '2026-12-16').map(l => l.slot).sort());
  expect(les).toEqual(['1. Std.', '2. Std.']);
});

test('eigene To-dos anlegen und abhaken, automatische ausblenden', async ({ context, page }) => {
  await openAt(context, page, '2026-12-16T09:00:00+01:00');
  await page.fill('#tdTodoInput', 'Elternbrief kopieren');
  await page.press('#tdTodoInput', 'Enter');
  const own = page.locator('.tp-todo.own');
  await expect(own).toContainText('Elternbrief kopieren');
  await own.locator('.tp-ck').click();
  await expect(page.locator('.tp-todo.own')).toHaveCount(0);
  const todo = await page.evaluate(() => state.todos[0]);
  expect(todo.done).toBe(true);
  // 1. Std. ist vorbei und nicht als gehalten markiert → Nachbereiten; Abhaken markiert sie als gehalten
  const nb = page.locator('.tp-todo[data-key="nb:les_a"]');
  await expect(nb).toBeVisible();
  await nb.locator('.tp-ck').click();
  await expect(nb).toHaveCount(0);
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_a').status)).toBe('done');
});

test('Notiz landet mit Uhrzeit im Verlauf der laufenden Stunde', async ({ context, page }) => {
  await openAt(context, page, '2026-12-16T08:20:00+01:00');
  await page.click('.tp-top-note');
  await expect(page.locator('#quickNoteModal')).toBeVisible();
  await expect(page.locator('#qnTarget')).toHaveValue('les_a');
  await page.fill('#qnText', 'Gruppenarbeit lief gut');
  await page.click('#quickNoteModal .btn-primary');
  await expect(page.locator('#quickNoteModal')).toBeHidden();
  const content = await page.evaluate(() => state.lessons.find(l => l.id === 'les_a').content);
  expect(content).toBe('🗒 08:20 Gruppenarbeit lief gut');
});

test('Stundenzeiten ändern verschiebt die laufende Stunde', async ({ context, page }) => {
  await openAt(context, page, '2026-12-16T07:50:00+01:00');
  await expect(page.locator('.tp-hero')).toContainText('Als Nächstes');
  await page.evaluate(() => openPeriodTimesModal());
  await page.locator('#periodTimesList [data-k="from"]').first().fill('07:45');
  await page.click('#periodTimesModal .btn-primary');
  await expect(page.locator('.tp-hero')).toContainText('Jetzt · 1. Stunde');
  const pt = await page.evaluate(() => state.periodTimes[0]);
  expect(pt).toMatchObject({ n: 1, from: '07:45', to: '08:45' });
  expect(await page.evaluate(() => tdSlotRange('3./4. Std.'))).toMatchObject({ from: 9 * 60 + 55, to: 11 * 60 + 30 });
  expect(await page.evaluate(() => tdSlotRange('10:15–11:00'))).toMatchObject({ from: 615, to: 660 });
});

test('Wochenende: nächster Schultag, keine Fehler ohne Stundenplan', async ({ context, page }) => {
  const errors = await openAt(context, page, '2026-12-12T10:00:00+01:00');
  await expect(page.locator('.tp-hero')).toContainText('Schönes Wochenende');
  await expect(page.locator('.tp-trail-card h2')).toContainText('Mittwoch, 16. Dezember');
  await page.evaluate(() => { state.timetable = []; state.lessons = []; renderToday(); });
  await expect(page.locator('.tp-hero')).toContainText('Stundenplan anlegen');
  expect(errors).toEqual([]);
});

test('Handy: Leiste unten, Notiz-Knopf in der Leiste', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAt(context, page, '2026-12-16T08:20:00+01:00');
  const box = await page.locator('#appNav').boundingBox();
  expect(box.y).toBeGreaterThan(700);
  await expect(page.locator('.tp-nav-note')).toBeVisible();
  await expect(page.locator('.tp-top-note')).toBeHidden();
  await page.click('.tp-nav-note');
  await expect(page.locator('#quickNoteModal')).toBeVisible();
});

test('Drei Stunden am Stück zählen als drei (Heute, Woche, Stundenplan)', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState({
    lessons: [],
    timetable: [
      { id: 'tt_1', dayOfWeek: 3, courseId: 'course_t1', slot: '1./3. Std.' },
      { id: 'tt_2', dayOfWeek: 4, courseId: 'course_t1', slot: '5. Std.' }
    ]
  }) });
  await page.clock.setFixedTime(new Date('2026-12-09T07:00:00+01:00'));   // Mittwoch
  const errors = await openApp(page);
  await expect(page.locator('.tp-trail-card .tp-meta')).toContainText('3 Stunden · 3 offen');
  await expect(page.locator('.tp-stop')).toHaveCount(1);
  await expect(page.locator('.tp-bar-col').nth(2)).toHaveAttribute('title', '3 Stunden, 3 offen');
  await expect(page.locator('.tp-bar-col').nth(3)).toHaveAttribute('title', /^1 Stunde,/);
  await page.evaluate(() => switchMainTab('plan'));
  await expect(page.locator('.sch-kpis .stat-pill').first()).toHaveText('4 Stunden pro Woche');
  const counts = await page.evaluate(() => ['3./4./5. Std.', '3./4. Std.', '2. Std.', '08:00', '08:00–09:30', '18:00–19:30', ''].map(tdSlotCount));
  expect(counts).toEqual([3, 2, 1, 1, 2, 2, 1]);
  expect(errors).toEqual([]);
});
