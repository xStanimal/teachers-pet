// Buchseiten auf dem Gerät auslesen: echte Texterkennung mit selbst geschriebenen Seiten, an die KI gehen nur gewählte Stichworte, nie Foto oder Sätze.
const path = require('path');
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');
const { autoResponder } = require('./support/ai-responses');

const MAP = path.join(__dirname, 'fixtures', 'schatzkarte.jpg');
const TOC = path.join(__dirname, 'fixtures', 'inhalt.jpg');
let requests;

test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  requests = await fakeAi(context, autoResponder);
  await seedStorage(context, {
    [KEYS.state]: sampleState(),
    [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
    [KEYS.ai]: { anthropicKey: 'test-claude', model: 'claude-sonnet-5-5' }
  });
  page.__errors = await openApp(page);
});
test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

/* Erkannte Zeilen vorgeben: [Text, x, y, Breite], damit die übrigen Tests ohne Modell laufen */
const stubLines = (page, rows) => page.evaluate(rs => {
  bpReadPages = async photos => { window.__photos = photos.length; return [rs.map(([t, x, y, w]) => ({ t, c: 0.98, b: [[x, y], [x + w, y], [x + w, y + 24], [x, y + 24]] }))]; };
}, rows);
const VOCAB = [['Vocabulary', 80, 60, 300], ['treasure', 80, 140, 120], ['der Schatz', 500, 140, 140], ['island', 80, 180, 90], ['die Insel', 500, 180, 120],
  ['to dig', 80, 220, 90], ['graben', 500, 220, 100], ['cave', 80, 260, 70], ['die Höhle', 500, 260, 120], ['bridge', 80, 300, 90], ['die Brücke', 500, 300, 130]];
const PHOTO = { name: 'seite.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('x') };

test('Stunde: Seite mit Schatzkarte wird auf dem Gerät gelesen, nur Stichworte gehen an die KI', async ({ page }) => {
  test.setTimeout(120000);
  await page.evaluate(() => { openLessonModal('les_1'); document.getElementById('lesTopicInput').value = ''; });
  await page.locator('#lesAttachmentsList .ls-tile-add', { hasText: 'Buchseite' }).locator('input').setInputFiles(MAP);
  await expect(page.locator('#bpSend')).toContainText('Begriffe', { timeout: 90000 });
  await expect(page.locator('[data-bp="labels"] .bp-chip').first()).toBeVisible();
  await expect(page.locator('[data-bp="terms"]')).toContainText('Wegbeschreibung');
  expect(requests.length).toBe(0);
  const chip = page.locator('[data-bp="terms"] .bp-chip').last();
  const off = await chip.textContent();
  await chip.click();
  await page.fill('#bpPicture', 'Schatzkarte einer Insel');
  const shown = await page.locator('#bpSend').textContent();
  expect(shown).toContain('Schatzkarte einer Insel');
  expect(shown.split('\n').find(l => l.startsWith('Begriffe')).split(/[:,] /)).not.toContain(off);
  await page.click('#bpGo');
  await expect(page.locator('#bpTopic')).toHaveValue('Wegbeschreibung mit einer Schatzkarte');
  expect(requests.length).toBe(1);
  const msg = requests[0].body.messages[0].content;
  expect(msg.map(c => c.type)).toEqual(['text']);                       // kein Bild
  expect(msg[0].text).toBe('STICHWORTE\n' + shown);                     // genau das Angezeigte
  await page.locator('#bpBody').getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.locator('#lesTopicInput')).toHaveValue('Wegbeschreibung mit einer Schatzkarte');
  await page.evaluate(() => saveLesson());
  const les = await page.evaluate(() => state.lessons.find(l => l.id === 'les_1'));
  expect(les.topic).toBe('Wegbeschreibung mit einer Schatzkarte');
  expect(les.attachments.length).toBe(1);
  expect(les.attachments[0].text).toContain('Fachbegriffe: treasure map, turn left/right');
});

test('Kurztest: Vokabelpaare kommen ohne KI in die Kontrollliste', async ({ page }) => {
  await stubLines(page, VOCAB);
  await page.evaluate(() => { openAiForLessonId('les_1'); crPick('test'); qtPhotos.push({ b64: 'AAAA', name: 'seite.jpg' }); renderQuickTestPhotos(); readQuickTestPhotos(); });
  await page.getByRole('button', { name: 'Nur die Vokabeln übernehmen' }).click();
  await expect(page.locator('#aiStatusBanner')).toContainText('5 Vokabeln');
  const list = await page.evaluate(() => qtList);
  expect(list.leftLabel).toBe('Englisch');
  expect(list.pairs[0]).toEqual({ left: 'treasure', right: 'der Schatz', on: true });
  expect(await page.evaluate(() => qtPhotos.length)).toBe(0);
  expect(requests.length).toBe(0);
});

test('Erstellen: Abbrechen legt nichts an, ohne KI übernehmen füllt das Thema nur bei leerem Feld', async ({ page }) => {
  await stubLines(page, [['Die Fotosynthese', 80, 60, 400], ['Pflanzen bilden im Chloroplast aus Wasser und Kohlenstoffdioxid Traubenzucker.', 80, 120, 900], ['Dabei entsteht Sauerstoff. Das Chlorophyll nimmt Licht auf.', 80, 160, 900]]);
  await page.evaluate(() => { openAiForLessonId(null); crPick('worksheet'); document.getElementById('crLessonSelect').value = ''; crLessonChanged(); document.getElementById('aiTopic').value = 'Mein Thema'; });
  const input = page.locator('#crLessonBox input[capture]');
  await input.setInputFiles(PHOTO);
  await expect(page.locator('#bpSend')).toContainText('Chlorophyll');
  await page.locator('#bookPageModal').getByRole('button', { name: 'Schließen' }).click();
  await expect(page.locator('#bookPageModal')).not.toHaveClass(/open/);
  await expect(page.locator('#crAttBusy')).toBeHidden();
  await expect(page.locator('#crLessonBox .cr-att')).toHaveCount(0);
  await input.setInputFiles(PHOTO);
  await page.getByRole('button', { name: 'Ohne KI übernehmen' }).click();
  await page.fill('#bpTopic', 'Fotosynthese');
  await page.locator('#bpBody').getByRole('button', { name: 'Übernehmen' }).click();
  await expect(page.locator('#crLessonBox .cr-att')).toContainText('Buchseite: Fotosynthese');
  await expect(page.locator('#aiTopic')).toHaveValue('Mein Thema');
  expect(requests.length).toBe(0);
});

test('Allgemeiner Anhang fragt nach: Buchseite bleibt auf dem Gerät, nur eigenes Material geht als Foto an die KI', async ({ page }) => {
  await page.evaluate(() => { openLessonModal('les_1'); extractOwnPhotoText = async () => 'Mein Tafelbild'; });
  await page.locator('#lesAttachmentsList .ls-tile-add', { hasText: 'Anhang' }).locator('input').setInputFiles(PHOTO);
  await expect(page.locator('#bpBody')).toContainText('Seite aus einem Buch');
  expect(requests.length).toBe(0);
  await page.getByRole('button', { name: /Eigenes Tafelbild/ }).click();
  await expect(page.locator('#lesAttachmentsList')).toContainText('Eigenes Foto');
});

test('Kein Text auf dem Foto: verständliche Meldung', async ({ page }) => {
  await stubLines(page, []);
  await page.evaluate(() => openLessonModal('les_1'));
  await page.locator('#lesAttachmentsList .ls-tile-add', { hasText: 'Buchseite' }).locator('input').setInputFiles(PHOTO);
  await expect(page.locator('#bpBody')).toContainText('kein Text erkannt');
});

/* Echte Dateien: PDF aus dem Browser gedruckt, Word aus der eigenen Ausgabe der App */
const SHEET = `<h1>Die Fotosynthese</h1><p>Pflanzen bilden im Chloroplast aus Wasser und Kohlenstoffdioxid Traubenzucker. Das nennt man Fotosynthese. Dabei entsteht Sauerstoff.</p>
  <p>Das Chlorophyll in den Blättern nimmt das Licht auf. Über die Spaltöffnungen gelangt das Kohlenstoffdioxid in das Blatt.</p>
  <h2>Aufgaben</h2><p>1 Erkläre, warum Pflanzen ohne Licht keinen Geheimsatz bilden können.</p>`;
async function makePdf(context, html) {
  const p = await context.newPage();
  await p.setContent(html);
  const buffer = await p.pdf({ format: 'A4' });
  await p.close();
  return buffer;
}
const attach = (page, file) => page.locator('#lesAttachmentsList .ls-tile-add', { hasText: 'Anhang' }).locator('input').setInputFiles(file);

test('PDF vom Verlag: nur Stichworte gehen an die KI, kein Satz', async ({ page, context }) => {
  const buffer = await makePdf(context, SHEET);
  await page.evaluate(() => openLessonModal('les_1'));
  await attach(page, { name: 'kopie.pdf', mimeType: 'application/pdf', buffer });
  await expect(page.locator('#bpBody')).toContainText('kopie.pdf');
  await page.getByRole('button', { name: /Aus Schulbuch oder Verlag/ }).click();
  await expect(page.locator('#bpSend')).toContainText('Chlorophyll');
  await expect(page.locator('#bpSend')).toContainText('Kohlenstoffdioxid');
  await expect(page.locator('#bpSend')).not.toContainText('Geheimsatz');
  expect(requests.length).toBe(0);
  const shown = await page.locator('#bpSend').textContent();
  await page.click('#bpGo');
  await page.locator('#bpBody').getByRole('button', { name: 'Übernehmen' }).click();
  expect(requests.length).toBe(1);
  expect(requests[0].body.messages[0].content[0].text).toBe('STICHWORTE\n' + shown);
  await expect(page.locator('#lesAttachmentsList')).toContainText('Verlagsmaterial (Stichworte)');
  const text = await page.evaluate(() => editingLessonDraft.attachments.map(a => a.text).join());
  expect(text).not.toContain('Pflanzen bilden im');
});

test('Eigenes PDF: ganzer Text wird wie bisher angehängt, ohne KI-Aufruf; Abbrechen hängt nichts an', async ({ page, context }) => {
  const buffer = await makePdf(context, SHEET);
  await page.evaluate(() => openLessonModal('les_1'));
  await attach(page, { name: 'meins.pdf', mimeType: 'application/pdf', buffer });
  await page.locator('#bookPageModal').getByRole('button', { name: 'Schließen' }).click();
  expect(await page.evaluate(() => (editingLessonDraft.attachments || []).length)).toBe(0);
  await attach(page, { name: 'meins.pdf', mimeType: 'application/pdf', buffer });
  await page.getByRole('button', { name: /Eigenes Material/ }).click();
  await expect(page.locator('#lesAttachmentsList')).toContainText('meins.pdf');
  expect(await page.evaluate(() => editingLessonDraft.attachments[0].text)).toContain('Geheimsatz');
  expect(requests.length).toBe(0);
});

test('Langes PDF fragt nach den Seiten und liest nur diese', async ({ page, context }) => {
  const buffer = await makePdf(context, Array.from({ length: 10 }, (_, i) => `<div style="break-after:page"><p>In diesem Abschnitt geht es um die ${['Osmose', 'Zellatmung', 'Mitose'][i] || 'Gärung'} und ihre Bedeutung für die Zelle.</p></div>`).join(''));
  await page.evaluate(() => openLessonModal('les_1'));
  await attach(page, { name: 'kapitel.pdf', mimeType: 'application/pdf', buffer });
  await page.getByRole('button', { name: /Aus Schulbuch oder Verlag/ }).click();
  await page.fill('#bpPages', '1-10');
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page.locator('#bpPagesErr')).toContainText('höchstens 8');
  await page.fill('#bpPages', '2-3');
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await expect(page.locator('#bpSend')).toContainText('Zellatmung');
  await expect(page.locator('#bpSend')).toContainText('Mitose');
  await expect(page.locator('#bpSend')).not.toContainText('Osmose');
});

test('Word vom Verlag und gescanntes PDF: Word als Stichworte, Seite ohne Text geht durch die Texterkennung auf dem Gerät', async ({ page, context }) => {
  const scan = await makePdf(context, '<svg width="300" height="300"><rect width="300" height="300" fill="teal"/></svg>');
  const word = await page.evaluate(async html => {
    const blob = await wdBuildDocx([html]);
    return Array.from(new Uint8Array(await (blob.blob || blob).arrayBuffer()));
  }, SHEET);
  await stubLines(page, [['Die Zellatmung', 80, 60, 400], ['In den Mitochondrien läuft die Zellatmung ab und liefert Energie.', 80, 120, 900]]);
  await page.evaluate(() => openLessonModal('les_1'));
  await attach(page, [{ name: 'kopie.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(word) }, { name: 'scan.pdf', mimeType: 'application/pdf', buffer: scan }]);
  await expect(page.locator('#bpBody')).toContainText('gilt für alle Dateien');
  await page.getByRole('button', { name: /Aus Schulbuch oder Verlag/ }).click();
  await expect(page.locator('#bpSend')).toContainText('Chlorophyll');
  await expect(page.locator('#bpSend')).toContainText('Mitochondrien');
  await expect(page.locator('#bpSend')).not.toContainText('Geheimsatz');
  expect(await page.evaluate(() => window.__photos)).toBe(1);
  expect(requests.length).toBe(0);
});

test('Inhaltsverzeichnis: echtes Foto, ganz ohne KI', async ({ page }) => {
  test.setTimeout(120000);
  await page.evaluate(() => openCurriculumModal('course_t1', 'toc'));
  await page.locator('[data-pane="toc"] input[type=file][multiple]').setInputFiles(TOC);
  await page.click('#cuTocReadBtn');
  await expect(page.locator('#cuTocStatus')).toContainText('3 Einheiten', { timeout: 90000 });
  const items = await page.evaluate(() => courseCurriculum(state.courses[0]).toc.items.map(({ unit, title, topics, pages }) => ({ unit, title, topics, pages })));
  expect(items[0]).toEqual({ unit: 'Unit 1', title: 'My new town', topics: 'Simple present; Asking the way', pages: 'S. 10–27' });
  expect(items[2].pages).toBe('S. 46');
  expect(requests.length).toBe(0);
});
