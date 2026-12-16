// Startet die App fehlerfrei? Öffnet sich jeder Dialog? Lädt sie ohne fremde Server?
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

test('erster Start: Beispieldaten, keine Fehler, keine fremden Server', async ({ context, page }) => {
  const external = [];
  context.on('request', r => { if (!r.url().startsWith('https://app.test/')) external.push(r.url()); });
  await serveApp(context);
  const errors = await openApp(page);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  const st = await page.evaluate(() => ({ n: state.courses.length, v: state.schemaVersion }));
  expect(st.n).toBe(1);
  expect(st.v).toBe(1);
  await expect(page.locator('#syncStatusPill')).toContainText('Cloud nicht eingerichtet');
});

test('jeder Dialog lässt sich öffnen und schließen', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState() });
  const errors = await openApp(page);
  const ids = await page.$$eval('.modal-backdrop', els => els.map(e => e.id));
  expect(ids.length).toBeGreaterThan(20);
  for (const id of ids) {
    await page.evaluate(i => openModal(i), id);
    await expect(page.locator('#' + id)).toBeVisible();
    await page.evaluate(i => closeModal(i), id);
    await expect(page.locator('#' + id)).toBeHidden();
  }
  expect(errors).toEqual([]);
});

test('alle Hauptbereiche zeichnen sich ohne Fehler', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState() });
  const errors = await openApp(page);
  await expect(page.locator('#navToday')).toHaveClass(/active/);
  await expect(page.locator('#todayView')).toBeVisible();
  await page.click('#tabBtnGrades');
  await expect(page.locator('#tabBtnGrades')).toHaveClass(/active/);
  await page.locator('.cs-tile', { hasText: 'Englisch' }).click();
  await expect(page.locator('.cs-class')).toContainText('Quirinus Z.');
  await page.getByRole('button', { name: /Volle Notentabelle/ }).click();
  await expect(page.getByText('Zebrowski, Quirinus').first()).toBeVisible();
  await page.click('#tabBtnPlanner');
  await expect(page.locator('#tabBtnPlanner')).toHaveClass(/active/);
  await expect(page.locator('#mtRoot')).toBeVisible();
  await page.locator('.mt-seg button', { hasText: 'Woche' }).click();
  await expect(page.locator('#weekGrid')).toBeVisible();
  await page.click('#navMore');
  await expect(page.locator('#moreView')).toBeVisible();
  await page.click('#navToday');
  await expect(page.locator('#todayView')).toBeVisible();
  expect(errors).toEqual([]);
});
