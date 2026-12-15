// PDF- und Word-Leser (aus vendor/, erst bei Bedarf geladen) lesen Text aus Dateien.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

test('PDF- und Word-Leser werden erst bei Bedarf geladen und lesen Text', async ({ context, page, browser }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
  expect(await page.evaluate(() => ({ pdf: !!window.pdfjsLib, word: !!window.mammoth }))).toEqual({ pdf: false, word: false });

  // Ein kleines PDF erzeugen (Chromium kann drucken) und in der App auslesen
  const tmp = await browser.newPage();
  await tmp.setContent('<p>Unit 3: The Simple Past – Seite 42</p>');
  const pdf = (await tmp.pdf()).toString('base64');
  await tmp.close();
  const pdfText = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    return extractTextFromPDF(new File([bytes], 'test.pdf', { type: 'application/pdf' }));
  }, pdf);
  expect(pdfText).toContain('Simple Past');

  // Word: die App erzeugt selbst eine .docx (über wdZip aus docx.js) und liest sie mit dem Word-Leser zurück
  const wordText = await page.evaluate(async () => {
    const zip = wdZip([
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>' },
      { name: 'word/document.xml', data: '<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Vokabeln Unit 3</w:t></w:r></w:p></w:body></w:document>' }
    ]);
    return extractTextFromDocx(new File([zip], 'test.docx'));
  });
  expect(wordText).toContain('Vokabeln Unit 3');
});

test('Fotos hochladen: höchstens 4, verkleinert, einzeln entfernbar', async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
  await page.evaluate(() => openCurriculumModal('course_t1', 'comp'));

  // Fünf große Bilder über ein echtes Datei-Feld geben (wie beim Hochladen)
  const result = await page.evaluate(async () => {
    const dt = new DataTransfer();
    for (let i = 0; i < 5; i++) {
      const c = document.createElement('canvas');
      c.width = 3000; c.height = 1500;
      const g = c.getContext('2d');
      g.fillStyle = ['#c33', '#3c3', '#33c', '#cc3', '#3cc'][i];
      g.fillRect(0, 0, 3000, 1500);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      dt.items.add(new File([blob], `seite${i + 1}.png`, { type: 'image/png' }));
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.files = dt.files;
    await cuAddPhotos('comp', input);
    const img = new Image();
    img.src = 'data:image/jpeg;base64,' + cuPhotos.comp[0].b64;
    await img.decode();
    return { count: cuPhotos.comp.length, width: img.naturalWidth, inputCleared: input.value === '' };
  });
  expect(result).toEqual({ count: 4, width: 2000, inputCleared: true });
  await expect(page.locator('#cuCompPhotos .qt-thumb')).toHaveCount(4);
  await expect(page.locator('#cuCompReadBtn')).toHaveText('🔍 4 Fotos auslesen');

  await page.locator('#cuCompPhotos .qt-thumb-del').nth(1).click();
  await expect(page.locator('#cuCompPhotos .qt-thumb')).toHaveCount(3);
  await expect(page.locator('#cuCompReadBtn')).toHaveText('🔍 3 Fotos auslesen');
});
