/* Worker für die Texterkennung auf dem Gerät (bookpage.js). Bekommt Modelle und Bildpunkte, gibt Textzeilen zurück, kein Netz. */
importScripts('vendor/ocr/ort.wasm.min.js', 'vendor/ocr/esearch-ocr.js', 'ocr-core.js');
onmessage = async e => {
  const { id, cmd, files, img } = e.data;
  try {
    if (cmd === 'init') { await tpOcrInit(files); postMessage({ id, ok: true }); }
    else postMessage({ id, ok: true, lines: await tpOcrRun(img, (n, total) => postMessage({ id, n, total })) });
  } catch (err) { postMessage({ id, error: String(err && err.message || err) }); }
};
