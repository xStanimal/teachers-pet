// Befunde aus Stans Test nach dem Umbau: Cursor bleibt beim Noteneintragen, Pfeiltasten, Speicher-Häkchen, KI-Meldung klein,
// Passwortmanager nur beim Cloud-Login.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

async function start(context, page, st = sampleState()) {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: st });
  return openApp(page);
}

test('Notentabelle: nach einer Note bleibt der Cursor im nächsten Feld, Pfeiltasten und Enter springen', async ({ context, page }) => {
  const errors = await start(context, page);
  await page.evaluate(() => { switchMainTab('grades'); csOpenTable(); });
  const cell = (stu, ass) => page.locator(`.grade-input[data-gkey="${stu}|${ass}"]`);

  // Sortierung nach Name: erst Wolkenstein (stu_2), dann Zebrowski (stu_1)
  await cell('stu_2', 'ass_2').click();
  await page.keyboard.press('ArrowLeft');            // Cursor im Text: bleibt im Feld
  await expect(cell('stu_2', 'ass_2')).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowLeft');            // am Anfang: Feld links
  await expect(cell('stu_2', 'ass_1')).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowRight');
  await expect(cell('stu_2', 'ass_2')).toBeFocused();

  // Note ändern, Enter: neu gezeichnet, Cursor steht in der Zeile darunter
  await page.keyboard.press('Control+A');
  await page.keyboard.type('1');
  await page.keyboard.press('Enter');
  await expect(cell('stu_1', 'ass_2')).toBeFocused();
  expect(await page.evaluate(() => state.courses[0].students[1].grades.ass_2)).toBe('1');
  await page.keyboard.press('ArrowUp');
  await expect(cell('stu_2', 'ass_2')).toBeFocused();

  // Klick in ein anderes Feld nach einer Änderung: Fokus bleibt dort
  await page.keyboard.press('Control+A');
  await page.keyboard.type('3');
  await cell('stu_1', 'ass_1').click();
  await page.waitForTimeout(50);
  await expect(cell('stu_1', 'ass_1')).toBeFocused();
  await expect(cell('stu_2', 'ass_2')).toHaveValue('3');
  expect(errors).toEqual([]);
});

test('Cockpit: direkte mündliche Noten ohne Zurückspringen, Enter geht zum nächsten Kind', async ({ context, page }) => {
  const st = sampleState({
    timetable: [{ id: 'tt_a', dayOfWeek: 3, courseId: 'course_t1', slot: '1. Std.' }],
    lessons: [{ id: 'les_a', courseId: 'course_t1', date: '2026-12-16', slot: '1. Std.', topic: 'Past progressive', status: 'planned',
      tags: '', bookInfo: '', cloudLink: '', content: '', handover: '', reflection: '', checklist: [], attachments: [], generatedMaterials: [],
      participationMode: 'grades', participation: {} }]
  });
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: st });
  await page.clock.setFixedTime(new Date('2026-12-16T08:20:00+01:00'));
  const errors = await openApp(page);
  await page.evaluate(() => openCockpit('les_a'));
  const inputs = page.locator('.ck-oral .ck-val');
  await expect(inputs).toHaveCount(2);
  await inputs.nth(0).click();
  await page.keyboard.type('2+');
  await page.keyboard.press('Enter');
  await expect(inputs.nth(1)).toBeFocused();
  await page.keyboard.type('3');
  await page.keyboard.press('Tab');
  await expect(page.locator('#ckRatedCount')).toHaveText('2 bewertet');
  const grades = await page.evaluate(() => state.courses[0].students.map(s => s.grades.ass_mdl_course_t1));
  expect(grades.every(Boolean)).toBe(true);
  expect(errors).toEqual([]);
});

test('Speichern zeigt nur ein Häkchen, Hinweise bleiben als Text', async ({ context, page }) => {
  await start(context, page);
  await page.evaluate(() => showToast('Stunde gespeichert.'));
  await expect(page.locator('#syncStatusPill')).toHaveClass(/just-saved/);
  await expect(page.locator('#toast')).not.toHaveClass(/show/);
  await expect(page.locator('#savedLive')).toHaveText('Stunde gespeichert.');
  // mit offenem Dialog: kleiner Kreis statt Pille
  await page.evaluate(() => { openModal('syncModal'); showToast('Kurs und Klassenprofil gespeichert.'); });
  await expect(page.locator('#savedFlash')).toHaveClass(/just-saved/);
  await page.evaluate(() => showToast('Gespeichert. Im Klassenprofil fehlt noch: Fach.'));
  await expect(page.locator('#toast')).toHaveClass(/show/);
  await page.evaluate(() => showToast('⚠️ Nicht gespeichert! Speicher voll'));
  await expect(page.locator('#toast')).toContainText('Nicht gespeichert');
});

test('KI-Meldung: klein, ganzer Text auf Antippen, Fehler bleiben offen', async ({ context, page }) => {
  await start(context, page);
  await page.evaluate(() => { openAiAssistantModal(); edSetMode('edit'); });
  await page.evaluate(() => {
    const b = document.getElementById('aiStatusBanner');
    b.style.display = 'block';
    b.textContent = '✅ Fertig! Umfang: ca. 2 A4-Seite(n) als Schülerblatt, ca. 2 mit Lösungen. Du kannst jetzt direkt im Blatt klicken.';
  });
  const chip = page.locator('#aiStatusChip');
  await expect(chip).toBeVisible();
  await expect(chip).toContainText('✅ Fertig!');
  await expect(page.locator('#aiStatusBanner')).toBeHidden();
  await chip.click();
  await expect(page.locator('#aiStatusBanner')).toBeVisible();
  await chip.click();
  await expect(page.locator('#aiStatusBanner')).toBeHidden();
  await page.evaluate(() => { document.getElementById('aiStatusBanner').textContent = '❌ Fehler: Zeitüberschreitung'; });
  await expect(page.locator('#aiStatusBanner')).toBeVisible();
  await expect(chip).toBeHidden();
});

test('Passwortmanager: nur das Cloud-Login ist ein Passwortfeld, normale Felder ohne Autofill', async ({ context, page }) => {
  await start(context, page);
  const pw = await page.evaluate(() => [...document.querySelectorAll('input[type=password]')].map(i => i.id));
  expect(pw).toEqual(['sbPassInput']);
  await expect(page.locator('#sbEmailInput')).toHaveAttribute('autocomplete', 'username');
  await expect(page.locator('#anthropicApiKeyInput')).toHaveAttribute('autocomplete', 'off');
  await page.evaluate(() => switchMainTab('more'));
  const nameField = page.locator('#moreView input[type=text]').first();
  await expect(nameField).toHaveAttribute('autocomplete', 'off');
});
