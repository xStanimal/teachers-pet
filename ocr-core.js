/* Texterkennung auf dem Gerät: PP-OCRv6 tiny (PaddleOCR, Apache-2.0) über ONNX Runtime Web (MIT) und esearch-ocr (Apache-2.0).
   Läuft im Worker, notfalls auf der Seite selbst. Lädt nur eigene Dateien, schickt nichts ins Netz. */
let tpEngine = null;
async function tpOcrInit(files) {
  const g = globalThis;
  g.ort.env.wasm.numThreads = 1;
  g.ort.env.wasm.wasmPaths = files.base;
  g.ort.env.wasm.wasmBinary = files.wasm;
  let onRec = null;
  const engine = await g['esearch-ocr'].init({
    ort: g.ort, det: { input: files.det.buffer },   // ArrayBuffer statt Uint8Array: esearch-ocr fragt sonst nach SharedArrayBuffer, das hier fehlt
    rec: { input: files.rec.buffer, decodeDic: files.dic.join('\n'), optimize: { space: false }, on: (i, r, total) => onRec && onRec(i + 1, total) }
  });
  tpEngine = { run: async (img, cb) => {
    onRec = cb;
    const r = await engine.ocr(img);
    return r.src.map(x => ({ t: x.text, c: x.mean, b: x.box }));
  } };
}
async function tpOcrRun(img, cb) { return tpEngine.run(img, cb); }
