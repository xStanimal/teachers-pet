// Woche (Material → Woche) und die Stunde als Seitenblatt: schlichte Karten, Stunden aus dem Stundenplan, ⋯-Menü, Handy-Tagesleiste.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

// Woche 7.–11.12.2026: Mo angelegte Stunde (les_1), Mi nur im Stundenplan (tt_2)
function weekState() {
  return sampleState({
    timetable: [
      { id: 'tt_1', dayOfWeek: 1, courseId: 'course_t1', slot: '1. Std.' },
      { id: 'tt_2', dayOfWeek: 3, courseId: 'course_t1', slot: '3./4. Std.' }
    ]
  });
}

async function openWeek(context, page, opts = {}) {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: opts.state || weekState() });
  await page.clock.setFixedTime(new Date('2026-12-09T10:00:00+01:00'));
  const errors = await openApp(page);
  await page.evaluate(() => { switchMainTab('planner'); mtSetMode('week'); });
  await expect(page.locator('#weekGrid')).toBeVisible();
  return errors;
}

test('Karten ohne Knöpfe, Stunde aus dem Stundenplan gestrichelt, Tipp öffnet das Seitenblatt', async ({ context, page }) => {
  const errors = await openWeek(context, page);
  await expect(page.locator('#weekTitleBadge')).toContainText('KW 50');
  const card = page.locator('.wk-les', { hasText: 'Simple Past' });
  await expect(card).toContainText('Englisch 7c');
  await expect(card).toContainText('Access 2, S. 38');
  await expect(card.locator('.wk-st-done')).toBeVisible();          // gehalten
  await expect(card.locator('button')).toHaveCount(0);               // keine Knöpfe mehr in der Karte
  await expect(page.locator('.wk-les.virt')).toHaveCount(1);
  await expect(page.locator('.wk-les.virt')).toContainText('Thema fehlt');

  await card.click();
  const sheet = page.locator('#lessonModal');
  await expect(sheet).toBeVisible();
  await expect(page.locator('#lsMeta')).toHaveText('Englisch 7c · Mo 07.12. · 1. Std. · 08:00');
  await expect(page.locator('#lesTopicInput')).toHaveValue('Simple Past');
  await expect(page.locator('.ls-status button.on')).toHaveText('Gehalten');
  await expect(page.locator('#lsSecContent')).not.toHaveAttribute('open', '');   // eingeklappt mit Vorschau
  await expect(page.locator('#lsSumContent')).toContainText('Quirinus');
  await page.locator('#lesTopicInput').fill('Simple Past – Fragen');
  await sheet.getByRole('button', { name: 'Ausgefallen' }).click();
  await sheet.getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet).toBeHidden();
  const les = await page.evaluate(() => state.lessons.find(l => l.id === 'les_1'));
  expect(les.topic).toBe('Simple Past – Fragen');
  expect(les.status).toBe('cancelled');
  await expect(page.locator('.wk-les', { hasText: 'Simple Past – Fragen' }).locator('.wk-st-off')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Stunde aus dem Stundenplan wird erst beim Speichern angelegt', async ({ context, page }) => {
  const errors = await openWeek(context, page);
  await page.locator('.wk-les.virt').click();
  await expect(page.locator('#lessonModalTitle')).toHaveText('Aus dem Stundenplan');
  await expect(page.locator('#lsMeta')).toContainText('Mi 09.12. · 3./4. Std.');
  await expect(page.locator('#lsMoreWrap')).toBeHidden();             // Verschieben/Löschen erst bei angelegter Stunde
  expect(await page.evaluate(() => state.lessons.length)).toBe(1);
  await page.locator('#lessonModal').getByRole('button', { name: 'Abbrechen' }).click();
  expect(await page.evaluate(() => state.lessons.length)).toBe(1);

  await page.locator('.wk-les.virt').click();
  await page.locator('#lesTopicInput').fill('Past progressive');
  await page.locator('#lessonModal').getByRole('button', { name: 'Speichern' }).click();
  const added = await page.evaluate(() => state.lessons.find(l => l.date === '2026-12-09'));
  expect(added).toMatchObject({ courseId: 'course_t1', slot: '3./4. Std.', topic: 'Past progressive' });
  await expect(page.locator('.wk-les.virt')).toHaveCount(0);
  await expect(page.locator('.wk-les', { hasText: 'Past progressive' }).locator('.wk-st-miss')).toBeVisible();   // Material fehlt
  expect(errors).toEqual([]);
});

test('„+ Stunde“, Kurs-Chips, Suche und das ⋯-Menü', async ({ context, page }) => {
  const errors = await openWeek(context, page);
  await page.locator('#wkChips .mt-chip', { hasText: 'Englisch 7c' }).click();
  await expect(page.locator('#plannerCourseFilter')).toHaveValue('course_t1');
  await page.locator('#wkChips .wk-find').click();
  await page.locator('#plannerTagFilter').fill('zzz');
  await expect(page.locator('.wk-les')).toHaveCount(0);
  await page.locator('#plannerTagFilter').fill('simple');
  await expect(page.locator('.wk-les')).toHaveCount(1);

  await page.locator('#wkMoreBtn').click();
  const menu = page.locator('#wkMoreMenu');
  await expect(menu).toBeVisible();
  await expect(menu).toContainText('Woche aus Stundenplan füllen');
  await expect(menu).toContainText('Schuljahr & Ferien');
  await menu.getByRole('button', { name: /Woche aus Stundenplan/ }).click();
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => state.lessons.filter(l => l.date === '2026-12-09').length)).toBe(1);

  // neue Stunde am Freitag: Kurs, Datum, Stunde stehen oben offen
  await page.locator('#plannerTagFilter').fill('');
  await page.locator('.wk-day').nth(4).getByRole('button', { name: '+ Stunde' }).click();
  await expect(page.locator('#lessonModalTitle')).toHaveText('Neue Stunde');
  await expect(page.locator('#lsBasics')).toHaveAttribute('open', '');
  await expect(page.locator('#lesDateInput')).toHaveValue('2026-12-11');
  expect(errors).toEqual([]);
});

test('„Stunde öffnen“ führt ins Cockpit; Abschnitte zeigen Mitarbeit und Klassenbuch', async ({ context, page }) => {
  const errors = await openWeek(context, page);
  await page.locator('.wk-les', { hasText: 'Simple Past' }).click();
  await page.locator('#lsSecCheck summary').click();
  await page.locator('#newCheckItemInput').fill('HA kontrollieren');
  await page.locator('#newCheckItemInput').press('Enter');
  await expect(page.locator('#lsSumCheck')).toHaveText('1 offen');
  await page.locator('#lsSecPart summary').click();
  await page.locator('#lesParticipationContainer .part-row').first().getByRole('button', { name: '++' }).click();
  await expect(page.locator('#lsSumPart')).toHaveText('1 bewertet');
  await page.locator('#lessonModal').getByRole('button', { name: 'Stunde öffnen' }).click();
  await expect(page.locator('#lessonModal')).toBeHidden();
  await expect(page.locator('#cockpitView')).toBeVisible();
  const les = await page.evaluate(() => state.lessons.find(l => l.id === 'les_1'));
  expect(les.checklist).toEqual([{ text: 'HA kontrollieren', done: false }]);
  expect(Object.values(les.participation).map(p => p.val)).toContain('++');
  expect(errors).toEqual([]);
});

test('Handy: Tagesleiste zeigt einen Tag, Stunde kommt als Blatt von unten', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = await openWeek(context, page);
  await expect(page.locator('.wk-dtab.on')).toContainText('Mi');
  await expect(page.locator('.wk-day.sel')).toHaveCount(1);
  await expect(page.locator('.wk-les:visible')).toHaveCount(1);       // Mittwoch: nur die Stunde aus dem Stundenplan
  await page.locator('.wk-dtab', { hasText: 'Mo' }).click();
  await expect(page.locator('.wk-les:visible')).toContainText('Simple Past');
  await page.locator('.wk-les:visible').click();
  await expect.poll(async () => {                                      // unten angedockt (nach der Einblende-Bewegung)
    const box = await page.locator('#lessonModal .ls-sheet').boundingBox();
    return Math.round(box.y + box.height);
  }).toBe(844);
  expect(errors).toEqual([]);
});
