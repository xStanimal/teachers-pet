// Cloud-Sync mit zwei Geräten: Verschlüsselung, Zusammenführen statt Überschreiben, nichts geht verloren.
const { test, expect, chromium } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { sampleState, ROOT } = require('./support/app');
const { FakeCloud, openDevice, settle, resume } = require('./support/cloud');

let browser;
test.beforeAll(async () => { browser = await chromium.launch(); });
test.afterAll(async () => { await browser.close(); });

const grade = (page, stu, ass) => page.evaluate(([s, a]) => state.courses[0].students.find(x => x.id === s)?.grades[a], [stu, ass]);
const setGrade = (page, stu, ass, v) => page.evaluate(([s, a, val]) => {
  state.activeCourseId = 'course_t1';
  handleGradeInput(s, a, val);
}, [stu, ass, v]);

test('in der Cloud liegt nur der verschlüsselte Umschlag', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  const row = cloud.row();
  expect(row).toBeTruthy();
  expect(Object.keys(row.data).sort()).toEqual(['ciphertext', 'e2e', 'iv', 'salt', 'updatedAt', 'v']);
  expect(row.data.e2e).toBe(true);
  expect(row.data.v).toBe(1);
  const raw = JSON.stringify(row);
  for (const secret of ['Zebrowski', 'Quirinus', 'Philippa', 'Englisch', 'Simple Past', 'grades']) expect(raw).not.toContain(secret);
  // Jeder Upload mit neuem Salz und IV
  await a.page.evaluate(() => { state.courses[0].name = 'Englisch 7d'; commitChange(true); });
  await settle(a.page);
  const [u1, u2] = cloud.uploads.slice(-2);
  expect(u1.data.iv).not.toBe(u2.data.iv);
  expect(u1.data.salt).not.toBe(u2.data.salt);
  expect(a.errors).toEqual([]);
  await a.context.close();
});

test('Verschlüsselung: hin und zurück, alter Umschlag bleibt lesbar, falscher Schlüssel scheitert', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  const fixture = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/envelope-v1.json'), 'utf8'));
  const r = await a.page.evaluate(async (env) => {
    const obj = { updatedAt: 5, courses: [{ id: 'x', name: 'Äöü ß 😀' }] };
    const enc = await encryptStateObject(obj, 'pw-1');
    const back = await decryptStateObject(enc, 'pw-1');
    let wrong = 'ok';
    try { await decryptStateObject(enc, 'pw-2'); } catch (e) { wrong = 'Fehler'; }
    const old = await decryptStateObject(env, 'Fixture-Schlüssel-123');
    return { back, wrong, old: old.courses[0].name, ivLen: atob(enc.iv).length, saltLen: atob(enc.salt).length };
  }, fixture);
  expect(r.back.courses[0].name).toBe('Äöü ß 😀');
  expect(r.wrong).toBe('Fehler');
  expect(r.old).toBe('Fixture-Kurs Mathe 5b');
  expect(r.ivLen).toBe(12);
  expect(r.saltLen).toBe(16);
  await a.context.close();
});

test('zwei Geräte ändern verschiedene Noten: beide Änderungen bleiben', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  const b = await openDevice(browser, cloud, {});
  await settle(b.page);
  expect(await b.page.evaluate(() => state.courses[0].name)).toBe('Englisch 7c');   // Gerät B holt den Stand

  // Gerät A und B sind beide offen; A ändert Quirinus, danach ändert B Philippa (ohne vorher neu abzugleichen)
  await setGrade(a.page, 'stu_1', 'ass_2', '1');
  await settle(a.page);
  await setGrade(b.page, 'stu_2', 'ass_2', '3');
  await settle(b.page);
  await resume(a.page);

  for (const p of [a.page, b.page]) {
    expect(await grade(p, 'stu_1', 'ass_2')).toBe('1');
    expect(await grade(p, 'stu_2', 'ass_2')).toBe('3');
  }
  expect(a.errors.concat(b.errors)).toEqual([]);
  await a.context.close(); await b.context.close();
});

test('offline auf zwei Geräten: neue Stunde hier, neuer Schüler dort, gelöschte Spalte bleibt gelöscht', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  const b = await openDevice(browser, cloud, {});
  await settle(b.page);

  // „Offline“: Hochladen auf beiden Geräten kurz abschalten
  for (const d of [a, b]) await d.page.evaluate(() => { window.__origPush = pushStateToCloud; pushStateToCloud = async () => {}; });
  await a.page.evaluate(() => {
    state.lessons.push({ id: 'les_neu', courseId: 'course_t1', date: '2026-12-14', topic: 'Neue Stunde A', status: 'planned', attachments: [], generatedMaterials: [] });
    state.courses[0].assessments = state.courses[0].assessments.filter(x => x.id !== 'ass_2');
    commitChange();
  });
  await b.page.evaluate(() => {
    state.courses[0].students.push({ id: 'stu_3', name: 'Neu, Nora', subClass: '', grades: { ass_1: '30' } });
    commitChange();
  });
  for (const d of [a, b]) await d.page.evaluate(() => { flushLocalSave(); pushStateToCloud = window.__origPush; });

  await resume(a.page);
  await resume(b.page);
  await resume(a.page);

  for (const p of [a.page, b.page]) {
    const s = await p.evaluate(() => ({
      lessons: state.lessons.map(l => l.id),
      students: state.courses[0].students.map(x => x.id),
      ass: state.courses[0].assessments.map(x => x.id)
    }));
    expect(s.lessons).toEqual(['les_1', 'les_neu']);
    expect(s.students).toEqual(['stu_1', 'stu_2', 'stu_3']);
    expect(s.ass).toEqual(['ass_1']);
  }
  await a.context.close(); await b.context.close();
});

test('beide ändern dieselbe Note: der neuere Stand gewinnt, sonst nichts verloren', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  const b = await openDevice(browser, cloud, {});
  await settle(b.page);
  for (const d of [a, b]) await d.page.evaluate(() => { window.__origPush = pushStateToCloud; pushStateToCloud = async () => {}; });
  await setGrade(a.page, 'stu_1', 'ass_1', '10');
  await a.page.waitForTimeout(50);
  await setGrade(b.page, 'stu_1', 'ass_1', '20');           // später = neuer
  await b.page.evaluate(() => { state.courses[0].name = 'Englisch 7c (B)'; commitChange(); });
  for (const d of [a, b]) await d.page.evaluate(() => { flushLocalSave(); pushStateToCloud = window.__origPush; });
  await resume(b.page);
  await resume(a.page);
  await resume(b.page);
  for (const p of [a.page, b.page]) {
    expect(await grade(p, 'stu_1', 'ass_1')).toBe('20');
    expect(await p.evaluate(() => state.courses[0].name)).toBe('Englisch 7c (B)');
  }
  await a.context.close(); await b.context.close();
});

test('Änderung während des Hochladens wird nachgeschickt', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  cloud.uploadDelayMs = 700;
  await a.page.evaluate(() => { state.courses[0].name = 'Version 1'; commitChange(true); });
  await a.page.waitForFunction(() => isSyncing);
  await a.page.evaluate(() => { state.courses[0].name = 'Version 2'; commitChange(true); });
  await settle(a.page);
  cloud.uploadDelayMs = 0;
  const b = await openDevice(browser, cloud, {});
  await settle(b.page);
  expect(await b.page.evaluate(() => state.courses[0].name)).toBe('Version 2');
  await expect(a.page.locator('#syncStatusPill')).toContainText('Gesichert');
  await a.context.close(); await b.context.close();
});

test('neues Gerät mit unberührten Beispieldaten übernimmt die Cloud ohne Max Mustermann', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  const b = await openDevice(browser, cloud, {});   // erster Start: Beispieldaten
  await settle(b.page);
  await resume(a.page);
  for (const p of [a.page, b.page]) {
    const json = await p.evaluate(() => JSON.stringify(state.courses));
    expect(json).not.toContain('Mustermann');
    expect(json).toContain('Zebrowski');
  }
  await a.context.close(); await b.context.close();
});

test('Cloud-Stand aus einer neueren App-Fassung wird nicht überschrieben', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  // Ein „neueres“ Gerät legt einen Stand mit schemaVersion 99 ab
  await a.page.evaluate(async () => {
    const st = JSON.parse(JSON.stringify(state));
    st.schemaVersion = 99; st.updatedAt = Date.now(); st.courses[0].name = 'aus neuer App';
    const env = await encryptStateObject(st, masterKey);
    await supabaseClient.from('notenmanager_data').upsert({ user_id: currentUser.id, data: env, updated_at: new Date(st.updatedAt).toISOString() });
  });
  const before = cloud.uploads.length;
  await a.page.evaluate(() => { state.courses[0].name = 'alt'; commitChange(true); });
  await a.page.waitForTimeout(1500);
  expect(cloud.uploads.length).toBe(before);
  await expect(a.page.locator('#syncStatusPill')).toContainText('bitte neu laden');
  await a.context.close();
});

test('„Hochladen“ und „Laden“ überschreiben bewusst ohne Zusammenführen', async () => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: sampleState() });
  await settle(a.page);
  const b = await openDevice(browser, cloud, {});
  await settle(b.page);
  // B: Stunden löschen und die Cloud bewusst überschreiben → A übernimmt das beim nächsten Abgleich
  await b.page.evaluate(async () => { state.lessons = []; await forcePushToCloud(); });
  await settle(b.page);
  await resume(a.page);
  expect(await a.page.evaluate(() => state.lessons.length)).toBe(0);
  // A: lokal etwas ändern und dann bewusst den Cloud-Stand laden → die lokale Änderung ist weg
  await a.page.evaluate(async () => { state.courses[0].name = 'nur lokal'; commitChange(); await forcePullFromCloud(); });
  await settle(a.page);
  expect(await a.page.evaluate(() => state.courses[0].name)).toBe('Englisch 7c');
  expect(cloud.row().data.e2e).toBe(true);
  await a.context.close(); await b.context.close();
});
