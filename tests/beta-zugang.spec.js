// Beta-Zugang: fester Server (config.js), Anmeldung per Code aus der E-Mail, Daten-Passwort festlegen,
// KI über den eigenen Server mit Kontingent. Der echte KI-Server (supabase/functions/ai) läuft hier mit simulierter
// Datenbank und simuliertem Bedrock; die App spricht ihn wie im Betrieb über /functions/v1/ai an.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { setup } = require('./support/beta');

test('Neue Lehrkraft: Konto mit Zugangscode erstellen, Daten-Passwort, verschlüsselt hochladen', async ({ context, page }) => {
  const { cloud, world } = await setup(context, { seed: { [KEYS.state]: sampleState() } });
  const errors = await openApp(page);
  await page.evaluate(() => openSyncModal());
  await expect(page.locator('#cloudCodeLogin')).toBeVisible();
  await expect(page.locator('#sbUrlInput')).toBeHidden();

  // Ohne Zugangscode kein neues Konto, falscher Code wird abgelehnt
  await page.fill('#tpEmailInput', 'Neu@Schule.de');
  await page.click('#tpSendCodeBtn');
  await expect(page.locator('#cloudErrorBox')).toContainText('Zugangscode eintragen');
  await page.fill('#tpAccessCodeInput', 'TP-FALSCH-1');
  await page.click('#tpSendCodeBtn');
  await expect(page.locator('#cloudErrorBox')).toContainText('ungültig');
  await expect(page.locator('#tpCodeStep')).toBeHidden();

  await page.fill('#tpAccessCodeInput', ' tp-haik-2026 ');
  await page.click('#tpSendCodeBtn');
  await expect(page.locator('#tpCodeStep')).toBeVisible();
  const otp = await page.evaluate(() => window.__otp);
  expect(otp.email).toBe('neu@schule.de');
  expect(otp.options).toEqual({ shouldCreateUser: true, emailRedirectTo: 'https://app.test/index.html' });
  expect(await page.evaluate(() => window.__clientUrl)).toBe('https://beta.supabase.co');

  await page.fill('#tpCodeInput', '000000');
  await page.locator('#tpCodeStep button').click();
  await expect(page.locator('#cloudErrorBox')).toContainText('abgelaufen');
  await page.fill('#tpCodeInput', '123 456');
  await page.locator('#tpCodeStep button').click();

  await expect(page.locator('#cloudKeySetup')).toBeVisible();
  await expect(page.locator('#cloudUserInfo')).toContainText('neu@schule.de');
  await expect(page.locator('#tpQuotaLine')).toContainText('Tarif Beta Haiku · diese Woche: Haiku 0 von 20, Sonnet 0 von 5 Materialien');
  expect(world.accounts['neu@schule.de']).toBe('beta_haiku');   // Code eingelöst
  expect(world.codes['TP-HAIK-2026'].uses).toBe(1);
  expect(cloud.row('neu@schule.de')).toBeUndefined();   // ohne Daten-Passwort geht nichts in die Cloud

  await page.fill('#tpNewKeyInput', 'kurz');
  await page.fill('#tpNewKeyRepeat', 'kurz');
  await page.locator('#cloudKeySetup button').click();
  await expect(page.locator('#cloudErrorBox')).toContainText('mindestens 8');
  await page.fill('#tpNewKeyInput', 'Fuchs-Geheim-7');
  await page.fill('#tpNewKeyRepeat', 'Fuchs-Geheim-7');
  await page.locator('#cloudKeySetup button').click();
  await expect(page.locator('#cloudKeySetup')).toBeHidden();
  await expect.poll(() => cloud.row('neu@schule.de')).toBeTruthy();
  const row = cloud.row('neu@schule.de');
  expect(row.data.e2e).toBe(true);
  expect(JSON.stringify(row.data)).not.toContain('Englisch 7c');
  const saved = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEYS.sb);
  expect(saved).toMatchObject({ url: '', key: '', email: 'neu@schule.de', masterKey: 'Fuchs-Geheim-7' });

  // Neu laden: bleibt angemeldet über den festen Server
  await page.reload();
  await page.waitForFunction(() => typeof currentUser !== 'undefined' && currentUser && currentUser.email === 'neu@schule.de');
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

  expect(world.upstream.length).toBeGreaterThan(0);
  const call = world.upstream[0];
  expect(call.url).toBe('https://bedrock-runtime.eu-central-1.amazonaws.com/model/eu.anthropic.claude-haiku-4-5-20251001-v1%3A0/invoke-with-response-stream');
  expect(call.headers.Authorization).toBe('Bearer bedrock-test');
  expect(JSON.stringify(call.body)).not.toContain('Quirinus');   // Namensfilter gilt auch hier
  const jobs = new Set(world.usage.map(r => r.job));
  expect(jobs.size).toBe(1);                                      // Blatt + Grafik-Nachbesserung = ein Material
  expect([...jobs][0]).toBe(await page.evaluate(() => draftSession.id));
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

test('Konto ohne Tarif: Zugangscode im Cloud-Fenster einlösen', async ({ context, page }) => {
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
  await page.evaluate(() => openSyncModal());
  await expect(page.locator('#tpRedeemBox')).toBeVisible();
  await expect(page.locator('#tpQuotaLine')).toContainText('Zugangscode');
  await page.fill('#tpRedeemInput', 'TP-HAIK-2026');
  await page.locator('#tpRedeemBox button').click();
  await expect(page.locator('#tpRedeemBox')).toBeHidden();
  await expect(page.locator('#tpQuotaLine')).toContainText('Tarif Beta Haiku');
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
  expect(errors).toEqual([]);
});
