// Beta-Zugang: fester Server (config.js), Anmeldung per Code aus der E-Mail, Daten-Passwort festlegen,
// KI über den eigenen Server mit Kontingent. Der echte KI-Server (supabase/functions/ai) läuft hier mit simulierter
// Datenbank und simuliertem Bedrock; die App spricht ihn wie im Betrieb über /functions/v1/ai an.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { setup } = require('./support/beta');

test('Neue Lehrkraft: Konto mit Passwort + Zugangscode, Daten-Passwort, Wiederherstellungs-Code', async ({ context, page }) => {
  const { cloud, world } = await setup(context, { seed: { [KEYS.state]: sampleState() } });
  const errors = await openApp(page);
  // Beim ersten Start erscheint die eigene Anmeldemaske
  await expect(page.locator('#tpAuthModal')).toHaveClass(/open/);
  await expect(page.locator('#tpAuthTitle')).toHaveText('Willkommen bei Teacher’s Pet');
  await expect(page.locator('#tpPlanPill')).toHaveText('Anmelden');
  await page.getByText('Neues Konto erstellen').click();

  // Ohne Zugangscode kein neues Konto, falscher Code wird abgelehnt
  await page.fill('#tpSignupEmail', 'Neu@Schule.de');
  await page.fill('#tpSignupPass', 'Login-Pass-99');
  await page.click('#tpSignupBtn');
  await expect(page.locator('#tpAuthError')).toContainText('Zugangscode eintragen');
  await page.fill('#tpSignupCode', 'TP-FALSCH-1');
  await page.click('#tpSignupBtn');
  await expect(page.locator('#tpAuthError')).toContainText('ungültig');
  expect(world.auth['neu@schule.de']).toBeUndefined();

  await page.fill('#tpSignupCode', ' tp-haik-2026 ');
  await page.click('#tpSignupBtn');
  await expect(page.locator('#tpAuthTitle')).toHaveText('E-Mail bestätigen');
  expect(await page.evaluate(() => window.__signup)).toEqual({ email: 'neu@schule.de', options: { emailRedirectTo: 'https://app.test/index.html' } });
  expect(await page.evaluate(() => window.__clientUrl)).toBe('https://beta.supabase.co');
  expect(world.auth['neu@schule.de'].password).toBe('Login-Pass-99');

  await page.fill('#tpConfirmCode', '000000');
  await page.locator('.tp-auth-step[data-for="confirm"] button[type=submit]').click();
  await expect(page.locator('#tpAuthError')).toContainText('abgelaufen');
  await page.fill('#tpConfirmCode', '123 456');
  await page.locator('.tp-auth-step[data-for="confirm"] button[type=submit]').click();

  // Daten-Passwort: getrennt vom Anmelde-Passwort, einmal festlegen
  await expect(page.locator('#tpAuthTitle')).toHaveText('Daten-Passwort festlegen');
  expect(world.accounts['neu@schule.de']).toBe('beta_haiku');   // Code als Gutschein eingelöst
  expect(world.codes['TP-HAIK-2026'].uses).toBe(1);
  expect(cloud.row('neu@schule.de')).toBeUndefined();   // ohne Daten-Passwort geht nichts in die Cloud
  await page.fill('#tpNewKeyInput', 'kurz');
  await page.fill('#tpNewKeyRepeat', 'kurz');
  await page.locator('.tp-auth-step[data-for="key"] button[type=submit]').click();
  await expect(page.locator('#tpAuthError')).toContainText('mindestens 8');
  await page.fill('#tpNewKeyInput', 'Fuchs-Geheim-7');
  await page.fill('#tpNewKeyRepeat', 'Fuchs-Geheim-7');
  await page.locator('.tp-auth-step[data-for="key"] button[type=submit]').click();

  // Danach der Wiederherstellungs-Code: in der Datenbank liegt nur das verschlüsselte Daten-Passwort
  await expect(page.locator('#tpAuthTitle')).toHaveText('Dein Wiederherstellungs-Code');
  const code = (await page.locator('#tpRescueCode').textContent()).trim();
  expect(code).toMatch(/^[2-9A-HJ-NP-Z]{5}(-[2-9A-HJ-NP-Z]{5}){3}$/);
  const backup = world.backups['user-neu@schule.de'];
  expect(backup.data.e2e).toBe(true);
  expect(JSON.stringify(backup)).not.toContain('Fuchs-Geheim-7');
  expect(JSON.stringify(backup)).not.toContain(code.replace(/-/g, ''));
  expect(await page.evaluate(([env, c]) => decryptStateObject(env, c.replace(/-/g, '')).then(o => o.k), [backup.data, code])).toBe('Fuchs-Geheim-7');
  await expect(page.locator('#tpRescueDone')).toBeDisabled();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Als Datei speichern' }).click();
  expect((await download).suggestedFilename()).toBe('Teachers-Pet-Notfallblatt.txt');
  await page.check('#tpRescueOk');
  await page.click('#tpRescueDone');
  await expect(page.locator('#tpAuthModal')).not.toHaveClass(/open/);

  await expect.poll(() => cloud.row('neu@schule.de')).toBeTruthy();
  const row = cloud.row('neu@schule.de');
  expect(row.data.e2e).toBe(true);
  expect(JSON.stringify(row.data)).not.toContain('Englisch 7c');
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEYS.sb);
  expect(saved).toMatchObject({ url: '', key: '', email: 'neu@schule.de', masterKey: 'Fuchs-Geheim-7' });

  // Pille oben: Tarif und was noch übrig ist; „Konto & Abo“ mit Kontingent je Modell
  await expect(page.locator('#tpPlanPill')).toHaveText('Beta Haiku · noch 20');
  await page.click('#tpPlanPill');
  await expect(page.locator('#tpAccEmail')).toHaveText('neu@schule.de');
  await expect(page.locator('#tpAccPlan')).toHaveText('Beta Haiku');
  await expect(page.locator('#tpAccQuota')).toContainText('Claude Haiku0 von 20 genutzt');
  await expect(page.locator('#tpAccQuota')).toContainText('Claude Sonnet0 von 5 genutzt');
  await expect(page.locator('#tpAccPeriod')).toContainText('neu ab Montag');
  await expect(page.locator('#tpAccRescueState')).toContainText('Angelegt am');

  // Neu laden: bleibt angemeldet über den festen Server, keine Anmeldemaske
  await page.reload();
  await page.waitForFunction(() => typeof currentUser !== 'undefined' && currentUser && currentUser.email === 'neu@schule.de');
  await expect(page.locator('#tpAuthModal')).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});

test('Neues Gerät: Passwort vergessen, Daten-Passwort per Wiederherstellungs-Code zurückholen', async ({ context, page }) => {
  const { cloud, world } = await setup(context, { seed: { [KEYS.state]: sampleState() } });
  const errors = await openApp(page);
  // Konto aus der Code-Zeit (ohne Passwort) mit verschlüsselten Daten und Sicherung des Daten-Passworts
  const code = 'ABCDE-FGH23-JKLMN-PQRST';
  const envs = await page.evaluate(async (c) => ({
    data: await encryptStateObject({ ...state, courses: [...state.courses, { ...state.courses[0], id: 'c_cloud', name: 'Aus der Cloud 9b' }], updatedAt: 5000 }, 'Altes-Daten-PW-1'),
    backup: await encryptStateObject({ k: 'Altes-Daten-PW-1' }, c.replace(/-/g, ''))
  }), code);
  world.auth['alt@schule.de'] = { password: undefined, confirmed: true };
  world.accounts['alt@schule.de'] = 'beta_haiku';
  cloud.rows.set('user-alt@schule.de', { user_id: 'user-alt@schule.de', data: envs.data, updated_at: new Date(5000).toISOString() });
  world.backups['user-alt@schule.de'] = { user_id: 'user-alt@schule.de', data: envs.backup, updated_at: '2026-12-20T10:00:00Z' };

  await page.fill('#tpLoginEmail', 'alt@schule.de');
  await page.fill('#tpLoginPass', 'irgendwas');
  await page.click('#tpLoginBtn');
  await expect(page.locator('#tpAuthError')).toContainText('Passwort vergessen');

  await page.getByRole('link', { name: 'Passwort vergessen?' }).click();
  await expect(page.locator('#tpForgotEmail')).toHaveValue('alt@schule.de');
  await page.click('#tpForgotBtn');
  expect(await page.evaluate(() => window.__reset)).toEqual({ email: 'alt@schule.de', options: { redirectTo: 'https://app.test/index.html' } });
  await expect(page.locator('#tpAuthTitle')).toHaveText('Neues Passwort');
  await page.fill('#tpResetCode', '123456');
  await page.fill('#tpResetPass', 'Neues-Login-1');
  await page.locator('.tp-auth-step[data-for="reset"] button[type=submit]').click();
  await expect(page.locator('#tpAuthModal')).not.toHaveClass(/open/);
  expect(world.verified).toContain('recovery');
  expect(world.auth['alt@schule.de'].password).toBe('Neues-Login-1');

  // Daten liegen in der Cloud, dieses Gerät kennt das Daten-Passwort nicht
  await expect(page.locator('#unlockModal')).toHaveClass(/open/);
  await page.locator('#unlockRescue summary').click();
  await page.fill('#unlockRescueInput', 'ABCDE-FGH23-JKLMN-PQRSZ');
  await page.getByRole('button', { name: 'Wiederherstellen' }).click();
  await expect(page.locator('#unlockRescueResult')).toContainText('stimmt nicht');
  await page.fill('#unlockRescueInput', 'abcde fgh23 jklmn pqrst');
  await page.getByRole('button', { name: 'Wiederherstellen' }).click();
  await expect(page.locator('#unlockRescueResult')).toContainText('Altes-Daten-PW-1');
  await expect(page.locator('#unlockKeyInput')).toHaveValue('Altes-Daten-PW-1');
  await page.getByRole('button', { name: 'Entschlüsseln' }).click();
  await expect(page.locator('#unlockModal')).not.toHaveClass(/open/);
  await page.waitForFunction(() => state.courses.some(c => c.name === 'Aus der Cloud 9b'));
  expect(await page.evaluate(() => masterKey)).toBe('Altes-Daten-PW-1');

  // Danach normal mit dem neuen Passwort anmelden
  await page.evaluate(() => cloudLogout());
  await expect(page.locator('#tpPlanPill')).toHaveText('Anmelden');
  await page.click('#tpPlanPill');
  await page.fill('#tpLoginEmail', 'alt@schule.de');
  await page.fill('#tpLoginPass', 'Neues-Login-1');
  await page.click('#tpLoginBtn');
  await page.waitForFunction(() => currentUser && currentUser.email === 'alt@schule.de' && !isSyncing);
  await expect(page.locator('#unlockModal')).not.toHaveClass(/open/);   // gleiches Konto: Daten-Passwort bleibt gemerkt
  expect(errors).toEqual([]);
});

test('Konto erstellen mit vorhandener E-Mail: Hinweis statt neuem Konto', async ({ context, page }) => {
  const { world } = await setup(context, { seed: { [KEYS.state]: sampleState() } });
  world.auth['da@schule.de'] = { password: 'x', confirmed: true };
  const errors = await openApp(page);
  await page.evaluate(() => tpAuthStep('signup'));
  await page.fill('#tpSignupEmail', 'da@schule.de');
  await page.fill('#tpSignupPass', 'Login-Pass-99');
  await page.fill('#tpSignupCode', 'TP-HAIK-2026');
  await page.click('#tpSignupBtn');
  await expect(page.locator('#tpAuthError')).toContainText('schon ein Konto');
  expect(world.codes['TP-HAIK-2026'].uses).toBe(0);
  // „Erst einmal ohne Konto“ schließt die Maske und sie kommt beim Neuladen nicht wieder
  await page.click('#tpAuthSkip');
  await expect(page.locator('#tpAuthModal')).not.toHaveClass(/open/);
  await page.reload();
  await page.waitForFunction(() => typeof renderAll === 'function' && document.readyState === 'complete');
  await page.waitForTimeout(300);
  await expect(page.locator('#tpAuthModal')).not.toHaveClass(/open/);

  // Link „Passwort zurücksetzen“ aus der E-Mail: supabase-js meldet PASSWORD_RECOVERY, kein Code nötig
  await page.evaluate(() => {
    const user = { id: 'user-da@schule.de', email: 'da@schule.de' };
    localStorage.setItem('__fakeSession', JSON.stringify({ user, access_token: 'token-da@schule.de' }));
    window.__authCb('PASSWORD_RECOVERY', { user });
  });
  await expect(page.locator('#tpAuthTitle')).toHaveText('Neues Passwort');
  await expect(page.locator('#tpResetCode')).toBeHidden();
  await page.fill('#tpResetPass', 'Ganz-Neu-123');
  await page.locator('.tp-auth-step[data-for="reset"] button[type=submit]').click();
  await expect(page.locator('#tpAuthTitle')).toHaveText('Daten-Passwort festlegen');   // noch keine Daten in der Cloud
  expect(world.auth['da@schule.de'].password).toBe('Ganz-Neu-123');
  expect(errors).toEqual([]);
});

test('KI über Teacher’s Pet: ohne Schlüssel, Modell des Tarifs, Zählung je Material', async ({ context, page }) => {
  const { world } = await setup(context, {
    seed: {
      [KEYS.state]: sampleState(),
      [KEYS.sb]: { url: '', key: '', email: 'kollegin@schule.de', masterKey: 'Fuchs-Geheim-7' },
      __fakeSession: { user: { id: 'user-kollegin@schule.de', email: 'kollegin@schule.de' }, access_token: 'token-kollegin@schule.de' }
    }
  });
  const errors = await openApp(page);
  await page.waitForFunction(() => currentUser && !isSyncing);
  expect(await page.evaluate(() => resolveAiModel(getAiConfig()))).toBe('tp-included');

  await page.evaluate(() => openAiSettingsModal());
  await expect(page.locator('#aiTpBox')).toBeVisible();
  await expect(page.locator('#aiTpQuota')).toContainText('Haiku 0 von 20');
  // Keine Schlüsselfelder sichtbar: eigener Schlüssel nur eingeklappt
  await expect(page.locator('#anthropicApiKeyInput')).toBeHidden();
  await expect(page.locator('#geminiApiKeyInput')).toBeHidden();
  await expect(page.locator('#aiKeysHint')).not.toContainText('Schlüssel');
  await page.click('#aiOwnKeySummary');
  await expect(page.locator('#anthropicApiKeyInput')).toBeVisible();
  await page.selectOption('#geminiModelSelect', 'claude-sonnet-5-5');
  await page.click('#aiOwnKeySummary');   // zuklappen = zurück zur KI im Konto
  await expect(page.locator('#geminiModelSelect')).toHaveValue('tp-included');   // toggle-Ereignis kommt asynchron
  await page.evaluate(() => closeModal('aiSettingsModal'));
  await page.evaluate(() => openSyncModal());
  await expect(page.locator('#e2ePassConnectedInput')).toBeHidden();
  await page.evaluate(() => closeModal('syncModal'));

  await page.evaluate(() => {
    openAiForLessonId('les_1');
    document.getElementById('aiPresetType').value = 'worksheet';
    document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
    runAiGeneration();
  });
  await expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });
  await expect(page.locator('#printArea .ws-block').first()).toBeVisible();

  // Haiku läuft auf dem Server ohne einstellbare Denktiefe: das steht im Auftrag, bei der Klassenarbeit (Sonnet) nicht
  const hint = (type) => page.evaluate((t) => { const el = document.getElementById('aiPresetType'), old = el.value; el.value = t; updateAiThinkingHint(); const h = document.getElementById('aiThinkingHint').textContent; el.value = old; updateAiThinkingHint(); return h; }, type);
  expect(await hint('worksheet')).toContain('dort wirkt die Denktiefe nicht');
  expect(await hint('exam')).not.toContain('dort wirkt die Denktiefe nicht');

  expect(world.upstream.length).toBeGreaterThan(0);
  const call = world.upstream[0];
  expect(call.url).toBe('https://bedrock-runtime.eu-central-1.amazonaws.com/model/eu.anthropic.claude-haiku-4-5-20251001-v1%3A0/invoke-with-response-stream');
  expect(call.headers.Authorization).toBe('Bearer bedrock-test');
  expect(JSON.stringify(call.body)).not.toContain('Quirinus');   // Namensfilter gilt auch hier
  const jobs = new Set(world.usage.map(r => r.job));
  expect(jobs.size).toBe(1);                                      // Blatt + Grafik-Nachbesserung = ein Material
  expect([...jobs][0]).toBe(await page.evaluate(() => draftSession.job));
  expect(world.usage.every(r => r.status === 'ok')).toBe(true);
  expect(world.usage.every(r => r.tier === 'haiku')).toBe(true);
  expect(await page.evaluate(() => tpUsage.haiku.used)).toBe(1);

  // Klassenarbeit: springt auf Sonnet und zählt dort
  await page.evaluate(() => {
    openAiForLessonId('les_1');
    document.getElementById('aiPresetType').value = 'exam';
    document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#crTpModel')).toContainText('Läuft mit Claude Sonnet (anspruchsvoller Auftrag) · noch 5 diese Woche');
  await page.evaluate(() => { document.getElementById('aiPresetType').value = 'worksheet'; crSyncType(); });
  await expect(page.locator('#crTpModel')).toContainText('Läuft mit Claude Haiku · noch 19 diese Woche');

  // Kurztest: Sonnet nur in der Oberstufe und nur über 20 Minuten
  const testModel = (grade, minutes) => page.evaluate(([g, m]) => {
    const c = state.courses.find(x => x.id === document.getElementById('aiCourseSelect').value);
    c.profile = { ...(c.profile || {}), grade: g, courseType: '' };
    document.getElementById('aiPresetType').value = 'test';
    crSyncType();
    const d = document.getElementById('aiDurationInput');
    d.value = m;
    d.dispatchEvent(new Event('input', { bubbles: true }));
    return [tpWantSonnet(), document.getElementById('crTpModel').textContent.includes('Sonnet')];
  }, [grade, minutes]);
  expect(await testModel('12', '45')).toEqual([true, true]);
  expect(await testModel('12', '20')).toEqual([false, false]);
  expect(await testModel('8', '45')).toEqual([false, false]);
  expect(errors).toEqual([]);
});

test('Lehreransicht (ganze Stunde) läuft über Sonnet, zählt als 3 Materialien, Material dazu nicht extra', async ({ context, page }) => {
  const { world } = await setup(context, {
    seed: {
      [KEYS.state]: sampleState(),
      [KEYS.sb]: { url: '', key: '', email: 'kollegin@schule.de', masterKey: 'Fuchs-Geheim-7' },
      __fakeSession: { user: { id: 'user-kollegin@schule.de', email: 'kollegin@schule.de' }, access_token: 'token-kollegin@schule.de' }
    }
  });
  const errors = await openApp(page);
  await page.waitForFunction(() => currentUser && !isSyncing);
  await page.evaluate(() => {
    // Wie im echten Betrieb: Das Autospeichern an der Stunde greift, während die Materialien entstehen (wechselt die Entwurfs-id)
    const orig = generatePlanMaterial;
    window.generatePlanMaterial = async (...a) => { draftOnSaved(); return orig(...a); };
    openAiForLessonId('les_1');
    document.getElementById('aiPresetType').value = 'full_lesson';
    document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
    runAiGeneration();
  });
  await expect.poll(() => world.usage.length, { timeout: 20000 }).toBeGreaterThan(1);
  await expect.poll(() => world.usage.every(r => r.status !== 'started'), { timeout: 20000 }).toBe(true);
  expect(world.upstream.every(c => c.url.includes('/model/eu.anthropic.claude-sonnet-4-6/'))).toBe(true);
  expect(new Set(world.usage.map(r => r.job)).size).toBe(1);
  expect(world.usage.every(r => r.units === 3)).toBe(true);
  expect(world.quota('user-kollegin@schule.de').sonnet.used).toBe(3);
  // Material zum Plan mit höchstens mittlerer Denktiefe (Laufzeitgrenze des Servers)
  const efforts = world.upstream.map(c => c.body.output_config && c.body.output_config.effort);
  expect(efforts.slice(1).every(e => e === 'medium' || e === 'low')).toBe(true);
  expect(errors).toEqual([]);
});

test('Konto ohne Tarif: Code unter „Konto & Abo“ einlösen', async ({ context, page }) => {
  const { world } = await setup(context, {
    accounts: { 'spaet@schule.de': 'none' },
    seed: {
      [KEYS.state]: sampleState(),
      [KEYS.sb]: { url: '', key: '', email: 'spaet@schule.de', masterKey: 'Fuchs-Geheim-7' },
      __fakeSession: { user: { id: 'user-spaet@schule.de', email: 'spaet@schule.de' }, access_token: 'token-spaet@schule.de' }
    }
  });
  const errors = await openApp(page);
  await page.waitForFunction(() => currentUser && !isSyncing);
  await expect(page.locator('#tpPlanPill')).toHaveText('Code einlösen');
  await page.evaluate(() => switchMainTab('more'));
  await page.click('#moreAccountTile');
  await expect(page.locator('#tpAccQuota')).toContainText('Zugangscode');
  await expect(page.locator('#tpAccRescueState')).toContainText('Noch keiner');
  await page.fill('#tpAccCode', 'TP-NIX');
  await page.locator('#tpAccIn').getByRole('button', { name: 'Einlösen' }).click();
  await expect(page.locator('#tpAccError')).toContainText('ungültig');
  await page.fill('#tpAccCode', 'TP-HAIK-2026');
  await page.locator('#tpAccIn').getByRole('button', { name: 'Einlösen' }).click();
  await expect(page.locator('#tpAccPlan')).toHaveText('Beta Haiku');
  await expect(page.locator('#tpPlanPill')).toHaveText('Beta Haiku · noch 20');
  // Nachträglich einen Wiederherstellungs-Code anlegen
  await page.click('#tpAccRescueBtn');
  await expect(page.locator('#tpAuthTitle')).toHaveText('Dein Wiederherstellungs-Code');
  expect(world.backups['user-spaet@schule.de']).toBeTruthy();
  expect(world.accounts['spaet@schule.de']).toBe('beta_haiku');
  expect(errors).toEqual([]);
});

test('Kontingent aufgebraucht: klare Meldung, nichts gespeichert', async ({ context, page }) => {
  const { world } = await setup(context, {
    quotaFor: () => ({ account: true, plan: 'beta_haiku', planLabel: 'Beta Haiku', model: 'haiku', period: 'week', admin: false, enabled: true,
      haiku: { used: 20, limit: 20 }, sonnet: { used: 5, limit: 5 } }),
    seed: {
      [KEYS.state]: sampleState(),
      [KEYS.sb]: { url: '', key: '', email: 'kollegin@schule.de', masterKey: 'Fuchs-Geheim-7' },
      __fakeSession: { user: { id: 'user-kollegin@schule.de', email: 'kollegin@schule.de' }, access_token: 'token-kollegin@schule.de' }
    }
  });
  const errors = await openApp(page);
  await page.waitForFunction(() => currentUser && !isSyncing);
  await page.evaluate(() => {
    openAiForLessonId('les_1');
    document.getElementById('aiPresetType').value = 'worksheet';
    document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
    runAiGeneration();
  });
  await expect(page.locator('#crError')).toContainText('aufgebraucht', { timeout: 20000 });
  expect(world.upstream).toHaveLength(0);
  expect(await page.evaluate(() => state.drafts.length)).toBe(0);
  expect(errors).toEqual([]);
});

test('Ohne festen Server bleibt alles wie bisher (eigener Schlüssel, Passwort-Anmeldung)', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState(), [KEYS.ai]: { anthropicKey: 'sk-test' } });
  const errors = await openApp(page);
  expect(await page.evaluate(() => resolveAiModel(getAiConfig()))).toBe('claude-sonnet-5-5');
  await page.evaluate(() => openAiSettingsModal());
  expect(await page.locator('#geminiModelSelect option[value="tp-included"]').count()).toBe(0);
  await expect(page.locator('#anthropicApiKeyInput')).toBeVisible();
  await expect(page.locator('#aiOwnKeySummary')).toBeHidden();
  await page.evaluate(() => { closeModal('aiSettingsModal'); openSyncModal(); });
  await expect(page.locator('#sbUrlInput')).toBeVisible();
  await expect(page.locator('#cloudCodeLogin')).toBeHidden();
  await expect(page.locator('#tpPlanPill')).toBeHidden();
  await expect(page.locator('#tpAuthModal')).not.toHaveClass(/open/);
  expect(errors).toEqual([]);
});
