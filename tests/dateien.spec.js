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
