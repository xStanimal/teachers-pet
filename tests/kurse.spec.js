// Kurse: Übersicht als Kacheln, Kursseite (Kopf, Chips, Kennzahlen, Klassenliste), Seitenblatt je Kind,
// Mitarbeit aus den Stunden ausklappbar zu allen einzelnen Stunden (Kursseite und volle Notentabelle).
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

function lesson(id, date, topic, extra = {}) {
  return { id, courseId: 'course_t1', date, slot: '1. Std.', topic, status: 'done', tags: '', bookInfo: '', cloudLink: '', content: '', handover: '',
    reflection: '', checklist: [], attachments: [], generatedMaterials: [], participationMode: 'symbols', participation: {}, ...extra };
}

function kursState() {
  const st = sampleState({
    timetable: [{ id: 'tt_1', dayOfWeek: 4, courseId: 'course_t1', slot: '3. Std.' }],
    lessons: [
      lesson('les_1', '2026-12-07', 'Simple Past', { participation: { stu_1: { val: '-', note: '' } } }),     // vor dem Cockpit: zählt nicht
      lesson('les_2', '2026-12-09', 'Irregular verbs', { partToGrades: true, absent: { stu_2: 'absent' },
        participation: { stu_1: { val: '++', note: 'Super Erklärung an der Tafel' } } }),
      lesson('les_3', '2026-12-14', 'Past progressive', { partToGrades: true, absent: { stu_2: 'late' },
        participation: { stu_1: { val: '+', note: '' }, stu_2: { val: 'o', note: '' } },
        generatedMaterials: [{ id: 'm1', kind: 'worksheet', title: 'AB Past progressive', html: '<p>x</p>' }] }),
      lesson('les_c', '2026-12-15', 'Ausfall', { status: 'cancelled' })
    ]
  });
  const c = st.courses[0];
  c.assessments.push({ id: 'ass_3', title: 'Vokabeltest', categoryId: 'cat_m', weight: 1, date: '2026-12-01', mode: 'direct', maxPoints: 0 });
  c.students[0].grades.ass_3 = '1';                 // bei Philippa fehlt der Vokabeltest = eine offene Note
  c.assessments.push({ id: 'ass_mdl_course_t1', title: 'Mitarbeit (aus den Stunden)', categoryId: 'cat_m', weight: 1, date: '2026-12-14', mode: 'direct', maxPoints: 0, auto: 'lessons' });
  c.students[0].grades.ass_mdl_course_t1 = '1,5';
  c.students[1].grades.ass_mdl_course_t1 = '3,0';
  st.courses.push({ id: 'course_t2', name: 'Geschichte 9a', term: '', scale: '1-6', profile: {}, categories: [{ id: 'g', name: 'Mündlich', weight: 100, color: '#16a34a' }],
    assessments: [], students: [] });
  return st;
}

async function openKurse(context, page, { support } = {}) {
  await serveApp(context);
  const seed = { [KEYS.state]: kursState() };
  if (support) seed[KEYS.support] = support;
  await seedStorage(context, seed);
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00+01:00'));
  const errors = await openApp(page);
  await page.click('#tabBtnGrades');
  return errors;
}

test('Übersicht zeigt je Kurs eine Kachel mit nächster Stunde und Kennzahlen', async ({ context, page }) => {
  const errors = await openKurse(context, page);
  await expect(page.locator('#topTitle')).toHaveText('Kurse');
  await expect(page.locator('.cs-tile:not(.cs-tile-add)')).toHaveCount(2);
  const tile = page.locator('.cs-tile', { hasText: 'Englisch' });
  await expect(tile.locator('.cs-tile-num')).toHaveText('7c');
  await expect(tile).toContainText('Morgen · 3. Stunde');
  await expect(tile).toContainText('1offene Noten');
  await expect(page.locator('.cs-tile-add')).toContainText('Neuer Kurs');
  expect(errors).toEqual([]);
});

test('Kursseite: Kopf, Chips, Kennzahlen und sortierbare Klassenliste', async ({ context, page }) => {
  const errors = await openKurse(context, page);
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await expect(page.locator('.cs-name')).toHaveText('Englisch 7c');
  await expect(page.locator('.cs-next')).toContainText('Morgen');
  await expect(page.locator('.cs-next')).toContainText('Noch kein Thema');
  await expect(page.locator('.cs-chip')).toHaveText([/Stunden\s*3/, /Stoff/, /Material\s*1/, /Klassenarbeiten/, /Rückblick/]);
  const kpis = page.locator('.cs-kpi');
  await expect(kpis.nth(1)).toContainText('1');                       // offene Note: Vokabeltest bei Philippa
  await expect(kpis.nth(2)).toContainText('16,7 %');                  // 1 Fehlstunde bei 2 Kindern × 3 gehaltenen Stunden
  const names = page.locator('.cs-tr .cs-td-name');
  await expect(names).toHaveText(['Philippa W.', 'Quirinus Z.']);
  await page.getByRole('button', { name: 'Sortieren nach Name' }).click();
  await expect(names).toHaveText(['Quirinus Z.', 'Philippa W.']);
  await page.getByRole('button', { name: 'Sortieren nach Fehlst.' }).click();
  await expect(names.first()).toHaveText('Philippa W.');
  await expect(page.locator('.cs-tr', { hasText: 'Quirinus' }).locator('.cs-dot-note')).toHaveCount(1);   // neue Notiz
  expect(errors).toEqual([]);
});

test('Seitenblatt eines Kindes: Noten, Mitarbeit, Fehlstunden, Notizen, Förderhinweis', async ({ context, page }) => {
  const errors = await openKurse(context, page, { support: { v: 1, students: { stu_2: { needs: ['lrs'], m: { time: 25 }, note: '' } } } });
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await expect(page.locator('.cs-tr', { hasText: 'Philippa' }).locator('.cs-dot-sp')).toHaveCount(1);
  await page.locator('.cs-tr', { hasText: 'Philippa' }).click();
  const sheet = page.locator('#csSheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('h2')).toHaveText('Philippa W.');
  await expect(sheet.locator('.cs-sp')).toContainText('LRS');
  await expect(sheet.locator('.cs-sp')).toContainText('nur lokal');
  await expect(sheet).toContainText('Vokabeltest');
  await expect(sheet.locator('.cs-grow', { hasText: 'Vokabeltest' })).toContainText('offen');
  await expect(sheet.locator('.cs-abs-num')).toHaveText('1');
  await expect(sheet).toContainText('dazu 1× verspätet');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.locator('.cs-tr', { hasText: 'Quirinus' }).click();
  await expect(sheet).toContainText('Super Erklärung an der Tafel');
  await expect(sheet).toContainText('Ø 1,5 aus 2 Stunden');
  await expect(sheet.locator('.cs-mark.off')).toHaveCount(1);            // alte Bewertung zählt nicht
  await sheet.getByRole('button', { name: /Rückblick/ }).click();
  await expect(page.locator('#reviewModal')).toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test('Mitarbeit lässt sich zu allen einzelnen Stunden ausklappen (Kursseite und Notentabelle)', async ({ context, page }) => {
  const errors = await openKurse(context, page);
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await page.getByRole('button', { name: /Alle Stunden ausklappen/ }).click();
  const om = page.locator('.cs-om');
  await expect(om.locator('thead th')).toHaveCount(2 + 3);              // Name, Ø und drei Stunden (ausgefallene nicht)
  await expect(om.locator('thead th.cs-om-off')).toHaveCount(1);       // 07.12. zählt nicht
  const quirinus = om.locator('tbody tr', { hasText: 'Quirinus' });
  await expect(quirinus.locator('td')).toHaveText([/1,5\s*2×/, '−', '++', '+']);
  const philippa = om.locator('tbody tr', { hasText: 'Philippa' });
  await expect(philippa.locator('td').nth(2)).toContainText('fehlt');
  await expect(philippa.locator('td').nth(3)).toContainText('spät');

  await page.getByRole('button', { name: /Volle Notentabelle/ }).click();
  await expect(page.locator('#csTableView')).toBeVisible();
  await expect(page.locator('#topTitle')).toHaveText('Notentabelle');
  await page.locator('.cs-gt-toggle').click();
  await expect(page.locator('#gradeTableHead th.cs-gt-les')).toHaveCount(3);
  const zebRow = page.locator('#gradeTableBody tr', { hasText: 'Zebrowski' });
  await expect(zebRow.locator('td.cs-gt-les input')).toHaveCount(3);
  expect(await zebRow.locator('td.cs-gt-les input').evaluateAll(els => els.map(e => e.value))).toEqual(['−', '++', '+']);
  await page.locator('.cs-gt-toggle').click();
  await expect(page.locator('#gradeTableHead th.cs-gt-les')).toHaveCount(0);

  await page.getByRole('button', { name: /Zur Kursseite/ }).click();
  await expect(page.locator('.cs-name')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Chips öffnen Stunden, Stoff, Material und Klassenarbeiten', async ({ context, page }) => {
  const errors = await openKurse(context, page);
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await page.locator('.cs-chip', { hasText: 'Stunden' }).click();
  const sheet = page.locator('#csSheet');
  await expect(sheet.locator('.cs-lrow')).toHaveCount(4);
  await expect(sheet.locator('.cs-lrow').first()).toContainText('Ausfall');
  await sheet.locator('.cs-lrow', { hasText: 'Irregular verbs' }).click();
  await expect(page.locator('#cockpitView')).toBeVisible();
  await expect(page.locator('#ckTopic')).toHaveValue('Irregular verbs');
  await expect(sheet).toBeHidden();

  await page.click('#tabBtnGrades');
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await page.locator('.cs-chip', { hasText: 'Stoff' }).click();
  await expect(page.locator('#curriculumModal')).toHaveClass(/open/);
  await page.evaluate(() => closeModal('curriculumModal'));
  await page.locator('.cs-chip', { hasText: 'Klassenarbeiten' }).click();
  await expect(sheet).toContainText('Neue Klassenarbeit');
  await page.locator('.cs-sheet-x').click();
  await page.locator('.cs-chip', { hasText: 'Material' }).click();
  await expect(page.locator('#plannerView')).toBeVisible();
  await expect(page.locator('#plannerCourseFilter')).toHaveValue('course_t1');
  expect(errors).toEqual([]);
});

test('Aus dem Cockpit führt „Klassenliste anlegen“ auf die Kursseite', async ({ context, page }) => {
  await openKurse(context, page);
  await page.evaluate(() => { openCockpit('les_3'); ckOpenCourse(); });
  await expect(page.locator('.cs-name')).toHaveText('Englisch 7c');
  await expect(page.locator('#tabBtnGrades')).toHaveClass(/active/);
});

test('Kursseite und Notentabelle bleiben beim Neuzeichnen an ihrer Stelle', async ({ context, page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  const errors = await openKurse(context, page);
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await page.getByRole('button', { name: /Alle Stunden ausklappen/ }).click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(100);
  await page.evaluate(() => renderAll());                               // z. B. nach dem Sync
  expect(await page.evaluate(() => window.scrollY)).toBe(y);

  await page.getByRole('button', { name: /Volle Notentabelle/ }).click();
  await page.locator('.cs-gt-toggle').click();
  const inp = page.locator('#gradeTableBody td.cs-gt-les input').nth(2);   // erstes Kind, Stunde 14.12.
  const key = await inp.getAttribute('data-gkey');
  await inp.fill('−');
  await inp.press('Enter');                                             // springt ins Feld darunter, nicht nach oben
  await page.waitForTimeout(50);
  const next = await page.evaluate(() => document.activeElement?.dataset.gkey || '');
  expect(next).toMatch(/\|les:les_3$/);
  expect(next).not.toBe(key);
  const [stu] = key.split('|');
  expect(await page.evaluate(id => state.lessons.find(l => l.id === 'les_3').participation[id].val, stu)).toBe('-');
  expect(errors).toEqual([]);
});
