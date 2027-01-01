// „Problem melden“: gesendet wird genau das, was die Vorschau zeigt. Keine Noten, Kursnamen, Schülernamen; Materialtext nur mit Haken.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { setup } = require('./support/beta');

const MAIL = 'kollegin@schule.de';
const signedIn = () => ({
  [KEYS.sb]: { url: '', key: '', email: MAIL, masterKey: 'Fuchs-Geheim-7' },
  __fakeSession: { user: { id: 'user-' + MAIL, email: MAIL }, access_token: 'token-' + MAIL }
});
const sheet = {
  id: 'mat_1', kind: 'worksheet', title: 'Simple Past', createdAt: '2026-12-07T10:00:00.000Z', summary: 'Blatt',
  html: '<div class="a4-header-box"><h1 id="wsHeaderTitle">Simple Past</h1></div><div id="wsBlocksContainer"><div class="ws-block"><div class="ws-block-body"><p>Quirinus went to school yesterday.</p></div></div></div>'
};

async function start(context, page) {
  const st = sampleState();
  st.lessons[0].generatedMaterials = [sheet];
  const { world } = await setup(context, { seed: { [KEYS.state]: st, ...signedIn() } });
  await openApp(page);
  await page.waitForFunction(() => !!currentUser);
  return world;
}

test('Meldung aus „Mehr“: Vorschau = gesendeter Inhalt, Namen ersetzt, nichts Vertrauliches', async ({ context, page }) => {
  const world = await start(context, page);
  await page.evaluate(() => switchMainTab('more'));
  await page.getByRole('button', { name: /Problem melden/ }).click();
  await expect(page.locator('#fbSendBtn')).toBeDisabled();
  await expect(page.locator('#fbMaterialRow')).toBeHidden();
  await page.getByText('Wunsch', { exact: true }).click();
  await page.locator('#fbText').fill('Bei Quirinus Zebrowski fehlt ein Feld.');
  const preview = await page.locator('#fbPreview').textContent();
  expect(preview).toContain('Absender: ' + MAIL);
  expect(preview).toContain('Bei [Name] fehlt ein Feld.');
  expect(preview).toContain('Bereich: Mehr');
  await page.locator('#fbSendBtn').click();
  await expect(page.locator('#feedbackModal')).not.toHaveClass(/open/);
  await expect(page.locator('#toast')).toContainText('angekommen');

  expect(world.reports).toHaveLength(1);
  const r = world.reports[0];
  expect(r).toMatchObject({ email: MAIL, p_kind: 'idea', p_text: 'Bei [Name] fehlt ein Feld.', p_material: null });
  for (const v of Object.values(r.p_info).flat()) expect(preview).toContain(v);
  expect(JSON.stringify(r)).not.toMatch(/Zebrowski|Quirinus|Wolkenstein|7c|Access 2/);
});

test('Material nur mit Haken, technische Angaben abwählbar', async ({ context, page }) => {
  const world = await start(context, page);
  await page.evaluate(() => mtOpen('les_1', 'mat_1'));
  await expect(page.locator('#aiAssistantModal.ed-edit.open')).toHaveCount(1);
  await page.locator('#edMoreBtn').click();
  await page.getByRole('button', { name: /Problem mit diesem Material/ }).click();
  await expect(page.locator('#edMore')).toBeHidden();
  await expect(page.locator('input[name="fbKind"][value="material"]')).toBeChecked();
  await page.locator('#fbText').fill('Zu wenig Aufgaben');
  await expect(page.locator('#fbPreview')).not.toContainText('yesterday');
  await expect(page.locator('#fbPreview')).toContainText('Bereich: Material-Editor');
  await expect(page.locator('#fbPreview')).toContainText('Fach: Englisch, Jahrgang 7');
  await page.locator('#fbMaterial').check();
  await page.locator('#fbTech').uncheck();
  await expect(page.locator('#fbPreview')).toContainText('[Name] went to school yesterday.');
  await expect(page.locator('#fbPreview')).not.toContainText('Gerät');
  await page.locator('#fbSendBtn').click();
  await expect.poll(() => world.reports.length).toBe(1);
  expect(world.reports[0].p_info).toEqual({});
  expect(world.reports[0].p_material).toBe('Simple Past\n[Name] went to school yesterday.');
  // beim nächsten Öffnen wird wieder gefragt
  await page.evaluate(() => openFeedback());
  await expect(page.locator('#fbMaterial')).not.toBeChecked();
});

test('Letzte Fehler gehen mit, aber ohne zitierte Inhalte', async ({ context, page }) => {
  await start(context, page);
  await page.evaluate(() => {
    fbLogError('KI', 'Unexpected token \'N\', "Note 5 für Quirinus" is not valid JSON');
    fbLogError('KI', 'Unexpected token \'N\', "Note 5 für Quirinus" is not valid JSON');
    fbLogError('app.js:1', "Cannot read properties of undefined (reading 'students') bei Philippa");
    openFeedback();
  });
  const p = page.locator('#fbPreview');
  await expect(p).toContainText('KI: Unexpected token …, … is not valid JSON (2×)');
  await expect(p).toContainText('(reading students) bei [Name]');
  await expect(p).not.toContainText('Note 5');
});

test('Echte Skriptfehler werden mit Datei und Zeile bemerkt', async ({ context, page }) => {
  await start(context, page);
  await page.evaluate(() => { setTimeout(() => closeModal('gibtsnicht'), 0); Promise.resolve().then(() => openModal('auchnicht')); });
  await expect.poll(() => page.evaluate(() => fbErrors().filter(e => /^main\.js:\d+$/.test(e.where)).length)).toBe(2);
});

test('Server lehnt ab: Text bleibt stehen', async ({ context, page }) => {
  const world = await start(context, page);
  world.reportError = 'Could not find the function public.tp_send_report';
  await page.evaluate(() => openFeedback());
  await page.locator('#fbText').fill('Mein Text');
  await page.locator('#fbSendBtn').click();
  await expect(page.locator('#fbStatus')).toContainText('nicht geklappt');
  await expect(page.locator('#fbText')).toHaveValue('Mein Text');
  await expect(page.locator('#fbSendBtn')).toBeEnabled();
});

test('Ohne Konto: kopieren statt senden, auch aus der Anmeldemaske', async ({ context, page }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setup(context, { seed: { [KEYS.state]: sampleState() } });
  await openApp(page);
  await page.locator('#tpAuthModal').getByText('Problem melden').click();
  await expect(page.locator('#fbSendBtn')).toBeHidden();
  await expect(page.locator('#fbNoAccount')).toBeVisible();
  await page.locator('#fbText').fill('Anmelden geht nicht');
  await page.locator('#fbCopyBtn').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('Text: Anmelden geht nicht');
});

test('Nach einem KI-Fehler steht „Problem melden“ unter der Meldung', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await expect(page.locator('.fb-after-error')).toBeHidden();
  await page.evaluate(() => { const b = document.getElementById('crError'); b.textContent = '❌ Fehler'; b.hidden = false; });
  await page.locator('.fb-after-error').click();
  await expect(page.locator('#fbPreview')).toContainText('Bereich: Material erstellen');
});
