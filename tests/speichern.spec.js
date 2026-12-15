// Speichern und Laden im Browser: nie echte Daten überschreiben, Sicherung als Datei, Wiederherstellungspunkte.
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

const readStored = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), KEYS.state);

test.beforeEach(async ({ context }) => { await serveApp(context); });

test('unlesbarer Stand: Kopie bleibt, keine Beispieldaten', async ({ context, page }) => {
  const broken = '{"courses":[{"id":"c1","name":"Echte Daten" ABGESCHNITTEN';
  await seedStorage(context, { [KEYS.state]: broken });
  const errors = await openApp(page);
  expect(errors).toEqual([]);
  const r = await page.evaluate((k) => ({ rescue: localStorage.getItem(k), courses: state.courses.length }), KEYS.rescue);
  expect(r.rescue).toBe(broken);
  expect(r.courses).toBe(0);
  expect(await page.evaluate(() => JSON.stringify(state).includes('Mustermann'))).toBe(false);
});

test('unlesbarer Stand ohne Platz für eine Kopie: Speichern gesperrt, Original bleibt', async ({ context, page }) => {
  const broken = '{"courses": [ kaputt';
  await seedStorage(context, { [KEYS.state]: broken });
  await context.addInitScript((rescueKey) => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === rescueKey) throw new DOMException('voll', 'QuotaExceededError');
      return orig.call(this, k, v);
    };
  }, KEYS.rescue);
  await openApp(page);
  await expect(page.locator('#storageWarningBanner')).toBeVisible();
  await page.evaluate(() => { state.courses.push({ id: 'x', name: 'Neu', categories: [], assessments: [], students: [] }); commitChange(true); });
  expect(await page.evaluate((k) => localStorage.getItem(k), KEYS.state)).toBe(broken);
});

test('alle Kurse gelöscht: nach dem Neuladen bleibt es leer (keine Beispieldaten)', async ({ context, page }) => {
  await seedStorage(context, { [KEYS.state]: sampleState({ courses: [], lessons: [], timetable: [], activeCourseId: null }) });
  const errors = await openApp(page);
  await page.reload();
  await page.waitForFunction(() => typeof renderAll === 'function');
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => state.courses.length)).toBe(0);
});

test('Stand aus einer neueren App-Fassung wird nicht überschrieben', async ({ context, page }) => {
  const newer = sampleState({ schemaVersion: 99 });
  await seedStorage(context, { [KEYS.state]: newer });
  await openApp(page);
  await expect(page.locator('#storageWarningBanner')).toContainText('neueren Fassung');
  await page.evaluate(() => { state.courses[0].name = 'geändert'; commitChange(true); });
  expect((await readStored(page)).courses[0].name).toBe('Englisch 7c');
});

test('alter Stand ohne Versionsnummer wird beim Laden umgewandelt', async ({ context, page }) => {
  const old = sampleState();
  delete old.schemaVersion;
  delete old.drafts;
  delete old.timetable;
  await seedStorage(context, { [KEYS.state]: old });
  const errors = await openApp(page);
  expect(errors).toEqual([]);
  const r = await page.evaluate(() => ({ v: state.schemaVersion, d: Array.isArray(state.drafts), t: Array.isArray(state.timetable) }));
  expect(r).toEqual({ v: 1, d: true, t: true });
});

test('Noteneingabe wird gebündelt gespeichert und beim Verlassen sofort', async ({ context, page }) => {
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
  const writes = await page.evaluate(async (k) => {
    let n = 0;
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, v) { if (key === k) n++; return orig.call(this, key, v); };
    ['1', '1-', '1-'].forEach(v => handleGradeInput('stu_2', 'ass_2', v));
    const before = n;
    await new Promise(r => setTimeout(r, 600));
    return { before, after: n };
  }, KEYS.state);
  expect(writes.before).toBe(0);
  expect(writes.after).toBe(1);
  expect((await readStored(page)).courses[0].students[1].grades.ass_2).toBe('1-');

  await page.evaluate(() => { handleGradeInput('stu_2', 'ass_2', '2'); window.dispatchEvent(new Event('pagehide')); });
  expect((await readStored(page)).courses[0].students[1].grades.ass_2).toBe('2');
});

test('Sicherung als Datei: hin und zurück, Förderhinweise bleiben nur lokal', async ({ context, page }, testInfo) => {
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
  await page.evaluate(() => setStudentSupport('stu_1', { needs: [], m: { time: 25, aids: 'Wörterbuch' }, note: 'GEHEIME-NOTIZ' }));
  const dl = page.waitForEvent('download');
  await page.evaluate(() => exportJSONBackup());
  const file = testInfo.outputPath('backup.json');
  await (await dl).saveAs(file);
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  expect(backup.supportLocal.students.stu_1.note).toBe('GEHEIME-NOTIZ');
  expect(backup.courses[0].students.length).toBe(2);

  // Alles löschen, dann die Datei wieder einlesen
  await page.evaluate((k) => { localStorage.removeItem(k); state.courses = []; commitChange(true); }, KEYS.support);
  await page.locator('#syncModal input[type=file]').setInputFiles(file);
  await expect.poll(() => page.evaluate(() => state.courses.length)).toBe(1);
  const r = await page.evaluate(() => ({
    note: studentSupport('stu_1') && studentSupport('stu_1').note,
    inState: JSON.stringify(state).includes('GEHEIME-NOTIZ'),
    grade: state.courses[0].students[0].grades.ass_1
  }));
  expect(r).toEqual({ note: 'GEHEIME-NOTIZ', inState: false, grade: '37' });
});

test('Wiederherstellungspunkt laden behält die aktuellen Entwürfe', async ({ context, page }) => {
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
  await page.evaluate(() => { lastSnapshotTime = 0; state.courses[0].name = 'Stand A'; commitChange(true); });
  await page.evaluate(() => {
    state.courses[0].name = 'Stand B';
    state.drafts = [{ id: 'd1', title: 'Entwurf', updatedAt: Date.now(), createdAt: Date.now(), enc: 'json', z: '{}' }];
    commitChange(true);
  });
  await page.evaluate(() => restoreSnapshot(0));
  const r = await page.evaluate(() => ({ name: state.courses[0].name, drafts: state.drafts.length }));
  expect(r).toEqual({ name: 'Stand A', drafts: 1 });
});
