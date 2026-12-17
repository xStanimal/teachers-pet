// Stunden-Cockpit: Plan/Material, Anwesenheit, mündliche Noten (fließen in die Notenberechnung), Notizen, Folgestunde.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

// Mittwoch, 16.12.2026, 1. Std. (08:00–08:45) Englisch 7c mit Verlaufsplan und Tafelbild; Folgestunde laut Vorlage Freitag
function cockpitState(extra = {}) {
  const st = sampleState({
    timetable: [
      { id: 'tt_a', dayOfWeek: 3, courseId: 'course_t1', slot: '1. Std.' },
      { id: 'tt_b', dayOfWeek: 5, courseId: 'course_t1', slot: '3. Std.' }
    ],
    lessons: [
      { id: 'les_old', courseId: 'course_t1', date: '2026-12-14', slot: '2. Std.', topic: 'Signal words', status: 'done', tags: '', bookInfo: '', cloudLink: '',
        content: '', handover: 'Übung 3 offen', reflection: '', checklist: [], attachments: [], generatedMaterials: [],
        participationMode: 'symbols', participation: { stu_1: { val: '-', note: '' } } },   // alter Wert, zählt nicht automatisch
      { id: 'les_a', courseId: 'course_t1', date: '2026-12-16', slot: '1. Std.', topic: 'Past progressive', status: 'planned', tags: '', bookInfo: 'Access 2, S. 42', cloudLink: '',
        content: 'Einstieg mit Bild', handover: '', reflection: '', checklist: [], attachments: [],
        generatedMaterials: [
          { id: 'm_plan', kind: 'lessonplan', title: 'Verlaufsplan: Past progressive', html: '', plan: { title: 'Past progressive', phases: [
            { minutes: 5, phase: 'Einstieg', teacher: 'Bildimpuls', students: '', socialForm: 'UG', media: 'Beamer', material: '' },
            { minutes: 25, phase: 'Erarbeitung', teacher: 'AB', students: '', socialForm: 'EA', media: '', material: 'M1' },
            { minutes: 15, phase: 'Sicherung', teacher: 'Tafel', students: '', socialForm: 'UG', media: 'Tafel', material: '' }
          ], materials: [{ id: 'M1', title: 'Signal words', brief: '', minutes: 20, html: '<p>x</p>' }] } },
          { id: 'm_board', kind: 'board', title: 'Tafelbild', html: '<div class="tb-wrap"><div class="tb-canvas tb-dark"></div></div>' }
        ],
        participationMode: 'symbols', participation: {} }
    ],
    ...extra
  });
  st.courses[0].students.push({ id: 'stu_3', name: 'Ahrendt, Bela', subClass: '', grades: {} });
  return st;
}

async function openCockpitAt(context, page, iso, st = cockpitState()) {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: st });
  await page.clock.setFixedTime(new Date(iso));
  const errors = await openApp(page);
  await page.locator('.tp-hero').getByRole('button', { name: /Stunde starten/ }).click();
  await expect(page.locator('#cockpitView')).toBeVisible();
  return errors;
}

test('zeigt Kopf, Restzeit, Phasen des Verlaufsplans und Material', async ({ context, page }) => {
  const errors = await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00');
  await expect(page.locator('.ck-head h1')).toContainText('Englisch 7c');
  await expect(page.locator('#ckTopic')).toHaveValue('Past progressive');
  await expect(page.locator('.ck-ring-in b')).toHaveText('25′');
  await expect(page.locator('.ck-phase')).toHaveCount(3);
  await expect(page.locator('.ck-phase.past')).toHaveCount(1);                 // Einstieg 08:00–08:05 vorbei
  await expect(page.locator('.ck-phase.cur')).toContainText('Erarbeitung');     // 08:05–08:30
  await expect(page.locator('.ck-phase.cur')).toContainText('M1 · Signal words');
  await expect(page.locator('.ck-plan')).toContainText('Tafelbild zeigen');
  await expect(page.locator('.ck-plan')).toContainText('Übung 3 offen');       // Übergabe der letzten Stunde
  await expect(page.locator('.tp-nav-btn.active')).toHaveAttribute('data-nav', 'today');
  expect(errors).toEqual([]);
});

test('Anwesenheit: nur Fehlende antippen, zweimal = verspätet', async ({ context, page }) => {
  await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00');
  await expect(page.locator('.ck-pill')).toHaveText('3 von 3 da');
  const kid = page.locator('.ck-kid', { hasText: 'Quirinus Z.' });
  await kid.click();
  await expect(page.locator('.ck-pill')).toHaveText('2 von 3 da');
  await expect(page.locator('.ck-kid.absent')).toContainText('fehlt');
  await page.locator('.ck-kid', { hasText: 'Quirinus Z.' }).click();
  await expect(page.locator('.ck-kid.late')).toContainText('spät');
  await expect(page.locator('.ck-pill')).toHaveText('3 von 3 da');
  const abs = await page.evaluate(() => state.lessons.find(l => l.id === 'les_a').absent);
  expect(abs).toEqual({ stu_1: 'late' });
  await page.locator('.ck-kid', { hasText: 'Quirinus Z.' }).click();
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_a').absent)).toEqual({});
});

test('mündliche Noten per Tipp fließen in die Notenberechnung', async ({ context, page }) => {
  await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00');
  const before = await page.evaluate(() => { const c = state.courses[0]; return computeStudentResults(c, c.students[1]).total; });
  const row = page.locator('.ck-orow', { hasText: 'Philippa W.' });
  await row.getByRole('button', { name: '++' }).click();
  await expect(page.locator('.ck-orow', { hasText: 'Philippa W.' }).locator('.ck-sym.on')).toHaveText('++');

  const res = await page.evaluate(() => {
    const c = state.courses[0];
    const ass = c.assessments.find(a => a.id === 'ass_mdl_course_t1');
    return { ass, grade: c.students[1].grades.ass_mdl_course_t1, quirinus: c.students[0].grades.ass_mdl_course_t1,
      total: computeStudentResults(c, c.students[1]).total, part: state.lessons.find(l => l.id === 'les_a').participation.stu_2 };
  });
  expect(res.ass.categoryId).toBe('cat_m');
  expect(res.ass.title).toBe('Mitarbeit (aus den Stunden)');
  expect(res.grade).toBe('1,0');
  expect(res.quirinus).toBeUndefined();          // alte Bewertung ohne Freigabe zählt nicht
  expect(res.part.val).toBe('++');
  expect(res.total).toBeLessThan(before);         // bessere Gesamtnote

  // zweite Stunde mit „o“ → Schnitt 2,0; abwählen nimmt den Wert wieder heraus
  await page.evaluate(() => { const l = state.lessons.find(x => x.id === 'les_old'); l.participation.stu_2 = { val: 'o', note: '' }; l.partToGrades = true; olSyncGrades('course_t1'); });
  expect(await page.evaluate(() => state.courses[0].students[1].grades.ass_mdl_course_t1)).toBe('2,0');
  await page.locator('.ck-orow', { hasText: 'Philippa W.' }).getByRole('button', { name: '++' }).click();
  expect(await page.evaluate(() => state.courses[0].students[1].grades.ass_mdl_course_t1)).toBe('3,0');

  // Spalte steht im Notenrechner
  await page.evaluate(() => switchMainTab('grades'));
  await expect(page.locator('#gradesView')).toContainText('Mitarbeit (aus den Stunden)');
});

test('Notizen zur Stunde und zum Klassengeschehen, mit Namen beim Kind', async ({ context, page }) => {
  await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00');
  await expect(page.locator('.ck-note-list')).toContainText('Einstieg mit Bild');
  await page.fill('#ckNoteInput', 'Signalwörter gingen schnell');
  await page.getByRole('button', { name: /Notieren/ }).click();
  await expect(page.locator('.ck-note-list')).toContainText('08:20 Signalwörter gingen schnell');

  await page.getByRole('tab', { name: 'Klassengeschehen' }).click();
  await page.fill('#ckNoteInput', 'Gruppe sehr unruhig');
  await page.press('#ckNoteInput', 'Enter');
  await page.locator('#ckNoteInput').pressSequentially('Philippa hat super erklärt');
  await expect(page.locator('#ckNoteKid')).toHaveValue('stu_2');           // Name erkannt
  await page.getByRole('button', { name: /Notieren/ }).click();
  await expect(page.locator('.ck-note.kid')).toContainText('Philippa W.');

  const les = await page.evaluate(() => state.lessons.find(l => l.id === 'les_a'));
  expect(les.content).toBe('Einstieg mit Bild\n🗒 08:20 Signalwörter gingen schnell');
  expect(les.classLog).toBe('08:20 Gruppe sehr unruhig');
  expect(les.participation.stu_2.note).toBe('08:20 Philippa hat super erklärt');

  // Notiz direkt am Namen in „Mündlich“
  await page.locator('.ck-oname', { hasText: 'Bela A.' }).click();
  await page.fill('#ckKidNote_stu_3', 'Brille vergessen');
  await expect.poll(() => page.evaluate(() => state.lessons.find(l => l.id === 'les_a').participation.stu_3.note)).toBe('Brille vergessen');
});

test('Folgestunde: Vorschlag aus der Stoffverteilung übernehmen, Stunde beenden', async ({ context, page }) => {
  const st = cockpitState();
  st.courses[0].curriculum = {
    toc: { source: '', items: [{ id: 't1', unit: 'Unit 3', title: 'Unit 3: Stories', topics: 'Past progressive, while & when, Story writing', pages: '40-55' }] },
    plan: { from: '2026-12-01', to: '2027-01-31', items: [{ id: 'p1', kind: 'unit', title: 'Unit 3: Stories', from: '2026-12-07', to: '2027-01-29' }] }
  };
  await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00', st);
  const bar = page.locator('.ck-next');
  await expect(bar).toContainText('Folgestunde · Fr 18.12. · 3. Stunde');
  await expect(bar).toContainText('Vorschlag: while & when');
  await page.fill('#ckHandover', 'HA: S. 43 Nr. 2');
  await page.press('#ckHandover', 'Enter');
  await bar.getByRole('button', { name: 'Thema übernehmen' }).click();
  await expect(bar).toContainText('Geplant: while & when');
  const next = await page.evaluate(() => state.lessons.find(l => l.date === '2026-12-18'));
  expect(next.topic).toBe('while & when');
  expect(next.slot).toBe('3. Std.');
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_a').handover)).toBe('HA: S. 43 Nr. 2');

  await page.getByRole('button', { name: /Stunde beenden/ }).click();
  await expect(page.locator('#todayView')).toBeVisible();
  expect(await page.evaluate(() => state.lessons.find(l => l.id === 'les_a').status)).toBe('done');
});

test('Folgestunde planen öffnet den KI-Assistenten für die nächste Stunde', async ({ context, page }) => {
  await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00');
  await expect(page.locator('.ck-next')).toContainText('Vorschlag: Past progressive – Fortsetzung');
  await page.getByRole('button', { name: /Folgestunde planen/ }).click();
  await expect(page.locator('#aiAssistantModal')).toBeVisible();
  const next = await page.evaluate(() => state.lessons.find(l => l.date === '2026-12-18'));
  expect(next.topic).toBe('Past progressive – Fortsetzung');
});

test('Nachbereiten öffnet das Cockpit; alter Dialog über ⋯ rechnet Mitarbeit mit', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: cockpitState() });
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00+01:00'));
  await openApp(page);
  await page.locator('.tp-mint').getByRole('button', { name: 'Nachbereiten' }).click();
  await expect(page.locator('#cockpitView')).toBeVisible();
  await expect(page.locator('.ck-end')).toContainText('Als gehalten speichern');
  await expect(page.locator('.ck-ring')).toHaveCount(0);

  await page.locator('.ck-orow', { hasText: 'Bela A.' }).getByRole('button', { name: '+', exact: true }).click();
  await page.locator('.ck-more').click();
  await expect(page.locator('#lessonModal')).toBeVisible();
  await page.locator('#lsSecPart summary').click();             // Mitarbeit ist eingeklappt
  await page.locator('#lesParticipationContainer .part-row', { hasText: 'Ahrendt' }).getByRole('button', { name: '--' }).click();
  await page.locator('#lessonModal').getByRole('button', { name: 'Speichern' }).click();
  expect(await page.evaluate(() => state.courses[0].students[2].grades.ass_mdl_course_t1)).toBe('5,0');
  await expect(page.locator('.ck-orow', { hasText: 'Bela A.' }).locator('.ck-sym.on')).toHaveText('−−');
});

// Fehler von Stan: Nach jedem Tipp sprang die Liste „Mündlich“ wieder zum ersten Kind.
for (const [device, size] of [['Handy', { width: 390, height: 844 }], ['Tablet', { width: 820, height: 1180 }], ['Laptop', { width: 1440, height: 900 }]]) {
  test(`Mündlich: Liste bleibt nach dem Bewerten an ihrer Stelle (${device})`, async ({ context, page }) => {
    const st = cockpitState();
    for (let i = 10; i < 40; i++) st.courses[0].students.push({ id: 'stu_x' + i, name: `Kind${i}, Vorname${i}`, subClass: '', grades: {} });
    await page.setViewportSize(size);
    await openCockpitAt(context, page, '2026-12-16T08:20:00+01:00', st);
    // wer scrollt: die Liste selbst (Tablet/Laptop) oder die Seite (Handy)
    const row = page.locator('.ck-orow', { hasText: 'Vorname35' });
    await row.scrollIntoViewIfNeeded();
    const pos = () => page.evaluate(() => ({ list: document.querySelector('.ck-olist').scrollTop, win: window.scrollY,
      top: Math.round([...document.querySelectorAll('.ck-orow')].find(r => r.textContent.includes('Vorname35')).getBoundingClientRect().top) }));
    const before = await pos();
    expect(before.list + before.win).toBeGreaterThan(100);
    await row.getByRole('button', { name: '++' }).click();
    await expect(page.locator('.ck-orow', { hasText: 'Vorname35' }).locator('.ck-sym.on')).toHaveText('++');
    await row.getByRole('button', { name: '++' }).focus();
    const after = await pos();
    expect(after).toEqual(before);
    // Fokus bleibt am Knopf des Kindes (Tastatur)
    await page.locator('.ck-orow', { hasText: 'Vorname36' }).getByRole('button', { name: '+', exact: true }).click();
    expect(await page.evaluate(() => document.activeElement?.closest('.ck-orow')?.textContent.includes('Vorname36'))).toBe(true);
    expect(Math.abs((await pos()).top - before.top)).toBeLessThan(2);
    // Anwesenheit springt auch nicht
    await page.locator('.ck-kid', { hasText: 'Vorname30' }).click();
    await expect(page.locator('.ck-kid.absent', { hasText: 'Vorname30' })).toBeVisible();
    // (die Seite darf sich bewegen, wenn Playwright den Knopf erst in Sicht holt; danach bleibt alles stehen)
    const mid = await page.evaluate(() => ({ k: document.querySelector('.ck-kids').scrollTop, w: window.scrollY }));
    await page.locator('.ck-kid', { hasText: 'Vorname30' }).click();
    await expect(page.locator('.ck-kid.late', { hasText: 'Vorname30' })).toBeVisible();
    expect(await page.evaluate(() => ({ k: document.querySelector('.ck-kids').scrollTop, w: window.scrollY }))).toEqual(mid);
  });
}
