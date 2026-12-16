// Stundenplan als eigener Bereich: Raster antippen, Doppelstunden, Zeiten & Pausen, Länge fließt in die Planung ganzer Stunden.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

async function openPlan(context, page, st = sampleState({ timetable: [], lessons: [] })) {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: st });
  await page.clock.setFixedTime(new Date('2026-12-16T07:30:00+01:00'));
  const errors = await openApp(page);
  await page.locator('#navPlan').click();
  await expect(page.locator('#planView')).toBeVisible();
  await expect(page.locator('#topTitle')).toHaveText('Stundenplan');
  return errors;
}

test('Zelle antippen, Kurs wählen; gleicher Kurs danach wird Doppelstunde', async ({ context, page }) => {
  const errors = await openPlan(context, page);
  await page.locator('.sch-cell[data-cell="1:3"]').click();
  await page.locator('#schPicker button', { hasText: 'Englisch 7c' }).click();
  await page.locator('.sch-cell[data-cell="1:4"]').click();
  await page.locator('#schPicker button', { hasText: 'Englisch 7c' }).click();
  let tt = await page.evaluate(() => state.timetable.map(t => ({ d: t.dayOfWeek, s: t.slot })));
  expect(tt).toEqual([{ d: 1, s: '3./4. Std.' }]);
  await expect(page.locator('.sch-cell[data-cell="1:3"]')).toContainText('Doppelstunde · 90 Min.');
  await expect(page.locator('.sch-cell[data-cell="1:4"]')).toHaveCount(0);     // gehört zur Doppelstunde (rowspan)
  // trennen
  await page.locator('.sch-cell[data-cell="1:3"]').click();
  await expect(page.locator('#schPicker')).toContainText('Doppelstunde');
  await page.keyboard.press('Escape');
  await page.evaluate(() => schToggleSplit(1, 4));
  tt = await page.evaluate(() => state.timetable.map(t => t.slot).sort());
  expect(tt).toEqual(['3. Std.', '4. Std.']);
  // entfernen
  await page.locator('.sch-cell[data-cell="1:4"]').click();
  await page.locator('#schPicker .sch-free', { hasText: 'Frei' }).click();
  tt = await page.evaluate(() => state.timetable.map(t => t.slot));
  expect(tt).toEqual(['3. Std.']);
  expect(errors).toEqual([]);
});

test('Zeiten & Pausen: Stundendauer und Pausen ergeben die Stundenzeiten, Länge fließt in die Planung', async ({ context, page }) => {
  const st = sampleState({ timetable: [{ id: 'tt_x', dayOfWeek: 3, courseId: 'course_t1', slot: '1./2. Std.' }], lessons: [] });
  const errors = await openPlan(context, page, st);
  await page.getByRole('button', { name: /Zeiten & Pausen/ }).click();
  await page.locator('#schSettings [data-k="start"]').fill('07:45');
  await page.locator('#schSettings [data-k="duration"]').fill('60');
  await page.locator('#schSettings [data-k="gap"]').fill('0');
  await page.getByRole('button', { name: 'Zeiten übernehmen' }).click();
  const pts = await page.evaluate(() => periodTimes().slice(0, 3).map(p => p.from + '-' + p.to));
  expect(pts).toEqual(['07:45-08:45', '08:45-09:45', '10:05-11:05']);      // nach der 2. Stunde 20 Min. Pause
  await expect(page.locator('.sch-cell[data-cell="3:1"]')).toContainText('120 Min.');
  // Ganze Stunde planen: Länge aus dem Stundenplan
  const len = await page.evaluate(() => { activeAiLessonId = 'tt:tt_x:2026-12-16'; return lessonPlanContextLines('full_lesson', false, 0); });
  expect(len).toContain('STUNDENLÄNGE: 120 Minuten');
  // Heute: kleiner Weg zum Stundenplan
  await page.locator('#navToday').click();
  await page.locator('.tp-week-plan').click();
  await expect(page.locator('#planView')).toBeVisible();
  expect(errors).toEqual([]);
});
