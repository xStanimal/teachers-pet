// Bilder der Lehrkraft: ausschneiden, beschreiben, ins Blatt setzen, abgleichen. Das Bild geht nie an die KI.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi, sampleWorksheet } = require('./support/ai');
const { readZip } = require('./support/zip');
const { FakeCloud, openDevice, settle, resume } = require('./support/cloud');

const PNG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/yQALCAABAAEBAREA/8wABgAQEAX/2gAIAQEAAD8A0s8g/9k=';
const pic = (over = {}) => ({ id: 'pic_1', title: 'Der Lotse geht von Bord', source: 'Punch, 1890', desc: 'Bismarck steigt eine Treppe am Schiff hinab, der Kaiser schaut zu.', dim: [300, 200], marks: [{ label: 'Bismarck', pos: [30, 50] }, { label: 'Wilhelm II.', pos: [70, 20] }], createdAt: 1, ...over });
const withPic = () => { const s = sampleState({ pictures: [pic()] }); s.lessons[0].pictures = [{ id: 'pic_1' }]; return s; };

/* Zweiseitiges PDF: Seite 2 trägt links oben ein rotes Feld (x 50–250, y 600–750 von unten) */
function pdfFile() {
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 5 0 R>>'];
  const c = '1 0 0 rg 50 600 200 150 re f';
  objs.push(`<</Length ${c.length}>>stream\n${c}\nendstream`);
  let out = '%PDF-1.4\n'; const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj${o}endobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map(a => String(a).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;
  return { name: 'Geschichte 9.pdf', mimeType: 'application/pdf', buffer: Buffer.from(out) };
}

async function start(context, page, state, answer) {
  await serveApp(context);
  const requests = await fakeAi(context, () => ({ json: answer }));
  await seedStorage(context, { [KEYS.state]: state, [KEYS.privacy]: '2026-12-01T10:00:00.000Z', [KEYS.ai]: { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' } });
  page.__errors = await openApp(page);
  return requests;
}
const putPic = (page) => page.evaluate(async url => { await pcStore({ id: 'pic_1', url, up: '' }); }, PNG);
const generate = async (page) => {
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); setAiDuration(20); runAiGeneration(); });
  await expect(page.locator('#aiStatusBanner')).toContainText('✅', { timeout: 20000 });
};

test('PDF: Seite wählen, ausschneiden, beschreiben, KI bekommt nur den Text', async ({ context, page }) => {
  const sheet = sampleWorksheet();
  sheet.blocks[2].figure = { kind: 'picture', size: 'large', caption: '', specJson: '{"bild":"B1","beschriften":true}' };
  const requests = await start(context, page, sampleState(), sheet);
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('worksheet'); });
  await page.click('#crLessonBox button:has-text("Bild fürs Blatt")');
  await page.setInputFiles('#pcFile', pdfFile());
  await expect(page.locator('#pcStage canvas')).toBeVisible();
  await page.click('.pc-nav button[aria-label="Weiter"]');
  await expect(page.locator('#pcPageNo')).toHaveValue('2');
  await page.waitForFunction(() => { const c = document.querySelector('#pcStage canvas'); const d = c.getContext('2d').getImageData(c.width * 0.25, c.height * 0.15, 1, 1).data; return d[0] > 200 && d[1] < 60; });
  const box = await page.locator('#pcStage').boundingBox();
  const at = (x, y) => [box.x + box.width * x / 600, box.y + box.height * y / 800];
  await page.mouse.move(...at(60, 60)); await page.mouse.down(); await page.mouse.move(...at(150, 120)); await page.mouse.move(...at(240, 190)); await page.mouse.up();
  await page.click('#pcCutBtn');
  await expect(page.locator('#pcInSource')).toHaveValue('Geschichte 9, S. 2');
  await page.click('#pcSaveBtn');
  await expect(page.locator('#pcStatus')).toContainText('Titel');
  await page.fill('#pcInTitle', 'Rotes Feld');
  await page.fill('#pcInDesc', 'Quirinus Zebrowski hält eine rote Fahne.');
  await page.locator('#pcMarkStage img').click({ position: { x: 40, y: 40 } });
  await page.fill('#pcMarkList input', 'Fahne');
  await page.click('#pcSaveBtn');
  await expect(page.locator('#crLessonBox')).toContainText('Rotes Feld');
  // nur Rot im Ausschnitt
  const px = await page.evaluate(async () => { const i = await pcLoadImg(pcUrl(state.pictures[0].id)); const c = pcCanvas(i.naturalWidth, i.naturalHeight, g => g.drawImage(i, 0, 0)); const g = c.getContext('2d'); return [[5, 5], [c.width - 5, c.height - 5]].map(p => Array.from(g.getImageData(...p, 1, 1).data)); });
  px.forEach(p => { expect(p[0]).toBeGreaterThan(200); expect(p[1]).toBeLessThan(60); });

  await generate(page);
  const sent = JSON.stringify(requests[0].body);
  expect(sent).toContain('B1: „Rotes Feld“');
  expect(sent).toContain('1 = Fahne');
  expect(sent).not.toContain('Zebrowski');
  expect(sent).not.toMatch(/data:image|inlineData|inline_data/);
  await expect(page.locator('#printArea figure image')).toHaveCount(1);
  await expect(page.locator('#printArea figure')).toContainText('Quelle: Geschichte 9, S. 2');
  await page.evaluate(() => draftSaveNow());
  const saved = await page.evaluate(() => JSON.stringify(state));
  expect(saved).not.toContain('data:image');
  expect(saved).toContain('picture');
  expect(page.__errors).toEqual([]);
});

test('ungenutztes Bild steht als Material oben, Lösung nur im Lösungsblatt, erfundenes Bild fällt weg', async ({ context, page }, testInfo) => {
  const sheet = sampleWorksheet();
  sheet.blocks[2].figure = { kind: 'picture', size: 'large', caption: '', specJson: '{"bild":"B7"}' };
  const requests = await start(context, page, withPic(), sheet);
  await putPic(page);
  await generate(page);
  expect(requests.length).toBe(1);   // keine Nachbesserung für Bilder
  await expect(page.locator('#aiStatusBanner')).toContainText('nicht in eine Aufgabe eingebaut');
  await expect(page.locator('#printArea figure image')).toHaveCount(1);
  await expect(page.locator('#wsBlocksContainer .ws-block').first()).toContainText('Der Lotse geht von Bord');
  const sol = page.locator('#printArea figure .fig-sol', { hasText: 'Bismarck' });
  await page.evaluate(() => setSolutionsVisible(false));
  await expect(sol).toBeHidden();
  await page.evaluate(() => setSolutionsVisible(true));
  await expect(sol).toBeVisible();
  // Word: das Bild ist in der Datei (PNG-Medien), ohne Fehler
  const download = page.waitForEvent('download');
  await page.evaluate(() => exportWorksheetDoc());
  const file = testInfo.outputPath('bild.docx');
  await (await download).saveAs(file);
  expect(Object.keys(readZip(fs.readFileSync(file))).filter(n => n.startsWith('word/media/')).length).toBeGreaterThan(1);
  // dieselbe Word-Datei wieder öffnen: ihre Bilder lassen sich ausschneiden
  await page.evaluate(() => pcOpen('create'));
  await page.setInputFiles('#pcFile', { name: 'bild.docx', mimeType: 'application/octet-stream', buffer: fs.readFileSync(file) });
  await expect(page.locator('#pcStage canvas')).toBeVisible();
  await expect(page.locator('.pc-nav')).toContainText('Bild');
  expect(page.__errors).toEqual([]);
});

test('Bild ohne Stunde: Aufgaben dazu, kein Eintrag an einer Stunde', async ({ context, page }) => {
  const sheet = sampleWorksheet();
  sheet.blocks[2].figure = { kind: 'picture', size: 'large', caption: '', specJson: '{"bild":"B1"}' };
  const s = withPic();
  s.lessons[0].pictures = [];
  const requests = await start(context, page, s, sheet);
  await putPic(page);
  await page.evaluate(() => { openAiForLessonId(null); crPick('worksheet'); document.getElementById('crLessonSelect').value = ''; crLessonChanged(); setAiDuration(20); });
  await page.click('#crLessonBox button:has-text("Bild fürs Blatt")');
  await page.click('#pictureModal .pc-card-main');
  await expect(page.locator('#crLessonBox')).toContainText('Der Lotse geht von Bord');
  await page.locator('#aiGenerateBtn').click();
  await expect(page.locator('#aiStatusBanner')).toContainText('✅', { timeout: 20000 });
  expect(JSON.stringify(requests[0].body)).toContain('B1: „Der Lotse geht von Bord“');
  await expect(page.locator('#aiStatusBanner')).not.toContainText('nicht in eine Aufgabe');
  await expect(page.locator('#printArea figure image')).toHaveCount(1);
  expect(await page.evaluate(() => state.lessons.some(l => (l.pictures || []).length))).toBe(false);
  await page.evaluate(() => { crOpen(2); pcUnlink('create', 'pic_1'); });
  await expect(page.locator('#crLessonBox')).not.toContainText('Der Lotse');
  expect(page.__errors).toEqual([]);
});

test('Bild im Editor einsetzen, ohne Bilddaten bleibt ein Hinweis', async ({ context, page }) => {
  await start(context, page, withPic(), (() => { const s = sampleWorksheet(); return s; })());
  await generate(page);
  await expect(page.locator('#printArea figure.ws-figure-error')).toContainText('noch nicht auf diesem Gerät');
  await putPic(page);
  await page.evaluate(() => { pcRedraw(); pcOpen('editor'); });
  await page.click('#pictureModal .pc-card-main');
  await expect(page.locator('#printArea figure image')).toHaveCount(2);
  expect(page.__errors).toEqual([]);
});

test('Abgleich: zweites Gerät bekommt das Bild, in der Cloud liegt nur Verschlüsseltes, Löschen räumt auf', async ({ browser }) => {
  const cloud = new FakeCloud();
  const a = await openDevice(browser, cloud, { state: withPic() });
  await a.page.evaluate(async url => { await pcStore({ id: 'pic_1', url, up: '' }); commitChange(true); }, PNG);
  await settle(a.page);
  await expect.poll(() => cloud.pictures.size).toBe(1);
  const row = [...cloud.pictures.values()][0];
  expect(Object.keys(row.data).sort()).toEqual(['ciphertext', 'e2e', 'iv', 'salt', 'updatedAt', 'v']);
  expect(JSON.stringify(row)).not.toContain('data:image');
  expect(JSON.stringify(cloud.row())).not.toContain('Lotse');

  const b = await openDevice(browser, cloud);
  await settle(b.page);
  await expect.poll(() => b.page.evaluate(() => pcUrl('pic_1'))).toBe(PNG);
  // neues Daten-Passwort: Bild wird neu verschlüsselt
  const before = row.data.ciphertext;
  await a.page.evaluate(() => { document.getElementById('e2ePassConnectedInput').value = 'Neu-98765'; return updateMasterKeyAndSync(); });
  await expect.poll(() => [...cloud.pictures.values()][0].data.ciphertext !== before).toBe(true);
  const plain = await a.page.evaluate(d => decryptStateObject(d, 'Neu-98765'), [...cloud.pictures.values()][0].data);
  expect(plain.url).toBe(PNG);

  await a.page.evaluate(() => pcDelete('pic_1'));
  await settle(a.page);
  await expect.poll(() => cloud.pictures.size).toBe(0);
  expect([...a.errors, ...b.errors]).toEqual([]);
});

test('Server ohne Bilder-Tabelle: Abgleich der Daten läuft weiter', async ({ browser }) => {
  const cloud = new FakeCloud();
  cloud.pictures = null;
  const a = await openDevice(browser, cloud, { state: withPic() });
  await a.page.evaluate(async url => { await pcStore({ id: 'pic_1', url, up: '' }); commitChange(true); }, PNG);
  await settle(a.page);
  await expect(a.page.locator('#syncStatusPill')).toHaveClass(/synced/);
  expect(await a.page.evaluate(() => pcCloudMissing)).toBe(true);
  expect(a.errors).toEqual([]);
});

test('Sicherung als Datei nimmt die Bilder mit', async ({ context, page }) => {
  await start(context, page, withPic(), {});
  await putPic(page);
  const r = await page.evaluate(async () => {
    const data = await pcBackupPayload();
    pcMem.clear();
    await pcDb('readwrite', s => s.clear());
    await pcRestoreFromBackup(data);
    return pcUrl('pic_1');
  });
  expect(r).toBe(PNG);
  await page.reload();
  await expect.poll(() => page.evaluate(() => pcUrl('pic_1'))).toBe(PNG);
});
