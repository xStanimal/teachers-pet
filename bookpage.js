/* Buchseiten auf dem Gerät auslesen (bp…)
   Foto → Text wird im Browser erkannt (ocr-worker.js, vendor/ocr/) → nur Stichworte (keywords.js), die die Lehrkraft auswählt, gehen an die KI.
   Foto und Seitentext gehen NIE an die KI und werden nach dem Lesen verworfen. Gespeichert wird nur das Ergebnis.
   - bpOpen({ mode: 'lesson', photos, course, choose }) → { topic, text } für die Stunde (Anhang) oder null
   - bpOpen({ mode: 'list', photos, course, purpose }) → Rohliste wie QT_SOURCE_SCHEMA für die Kontrollliste (quicktest.js) oder null
   - bpFilesToAttachments(files) → Anhänge für lesson.attachments (Stunden-Dialog, Erstellen). PDF, Word und Textdateien fragen zuerst, woher das
     Material ist: eigenes geht als ganzer Text mit, Verlagsmaterial (docs) nur als Stichworte, wie eine Buchseite.
   - bpReadToc(photos) → Inhaltsverzeichnis, ganz ohne KI (curriculum.js)
   Eigenes Material (Tafelbild, selbst geschriebenes Blatt) darf auf Wunsch weiter direkt von der KI gelesen werden (bpOwn).
   Wird vor app.js geladen. */

const BP_MAX_PHOTOS = 4;
const BP_MAX_DOC_PAGES = 8;             // Verlagsmaterial als PDF: so viele Seiten je Datei, sonst fragt der Dialog
const BP_MAX_TERMS = 60;
const BP_MAX_EDGE = 2016;
const BP_CACHE = 'tp-ocr-v1';            // neue Modelle in vendor/ocr/ = Nummer hochzählen
const BP_LOAD_BYTES = 21.1e6;
const BP_COPY_NOTE = 'Aus Schulbüchern darfst du für deinen Unterricht höchstens 15 % eines Werks kopieren, maximal 20 Seiten je Klasse und Schuljahr, und nur aus Büchern ab 2005.';
const BP_KEYS = ['terms', 'formulas', 'labels', 'skills', 'heads'];

const BP_SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    topic: { type: 'string', description: 'Ein Thema der Stunde, höchstens 8 Wörter, deutsch.' },
    terms: { type: 'array', items: { type: 'string' }, description: 'Die 5 bis 12 wichtigsten Fachbegriffe.' },
    rules: { type: 'array', items: { type: 'string' }, description: '1 bis 5 Regeln, Merksätze oder Formeln, selbst formuliert.' },
    unsure: { type: 'string', description: 'Kurzer Hinweis auf Unklares, sonst leer.' }
  },
  required: ['topic', 'terms', 'rules', 'unsure']
};

const BP_LIST_SYSTEM = `Du hilfst einer Lehrkraft, eine Inhaltsliste für einen Test, Merkkarten oder eine Lernliste vorzubereiten. Du bekommst nur Stichworte, die ein Gerät aus einer Buchseite gezogen hat: Begriffe, Beschriftungen aus Abbildungen, Formeln, manchmal Überschriften. Den Buchtext und die Bilder kennst du nicht. Die Lehrkraft prüft dein Ergebnis danach in einer Liste.

REGELN
- Formuliere alles selbst, kurz und altersgerecht, aus gesichertem Fachwissen. Nenne nichts, worauf kein Stichwort hindeutet. Offensichtliche Lesefehler berichtigst du.
- Sachfächer: pairKind "terms", leftLabel "Begriff", rightLabel "Erklärung". Die wichtigsten Fachbegriffe mit einer eigenen Erklärung, höchstens etwa 20 Wörter. Alltagswörter weglassen.
- Fremdsprachen: pairKind "vocab", leftLabel die Fremdsprache, rightLabel "Deutsch". Wichtige Wörter und Redemittel aus den Stichworten mit deutscher Bedeutung.
- Ohne passende Paare: pairKind "none", leftLabel und rightLabel leer, pairs leer.
- rules: Grammatik (kind "grammar": Name, Bildung, Signalwörter, eigener Beispielsatz), Merksätze (kind "rule") und Formeln (kind "formula", einfache Textschreibweise mit Bedeutung der Zeichen und Einheiten), die zu den Stichworten gehören.
- hasCalculations ist true, sobald Formeln oder Rechenverfahren vorkommen.
- title: kurzer Titel zum Thema. notes: kurzer Hinweis auf Unklares, sonst leer.`;

let bp = null;            // offener Vorgang { opts, resolve, step, sel, vocab, stats, result, … }, nur im Speicher
let bpEngine = null;      // geladene Texterkennung (Promise)

/* ---------- Texterkennung ---------- */

/* Datei laden, mit Fortschritt; bleibt im Browser-Speicher, damit sie nur einmal geladen wird */
async function bpFetch(url, add) {
  let cache = null;
  try {
    cache = await caches.open(BP_CACHE);
    const hit = await cache.match(url);
    if (hit) { const b = new Uint8Array(await hit.arrayBuffer()); add(b.length); return b; }
  } catch (e) { cache = null; }
  const r = await fetch(url);
  if (!r.ok) throw new Error('Die Texterkennung ließ sich nicht laden. Bitte prüfe die Internetverbindung.');
  const parts = [];
  let n = 0;
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); n += value.length; add(value.length);
  }
  const out = new Uint8Array(n);
  let o = 0;
  parts.forEach(p => { out.set(p, o); o += p.length; });
  if (cache) cache.put(url, new Response(out.slice())).catch(() => {});   // kein Platz: beim nächsten Mal neu laden
  return out;
}

function bpScript(src) {
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => no(new Error('Die Texterkennung ließ sich nicht starten.'));
    document.head.append(s);
  });
}

function bpWorkerEngine() {
  const w = new Worker('ocr-worker.js');
  const wait = new Map();
  let n = 0;
  const failAll = msg => { wait.forEach(q => q.no(new Error(msg))); wait.clear(); };
  w.onmessage = e => {
    const q = wait.get(e.data.id);
    if (!q) return;
    if (e.data.total) { if (q.cb) q.cb(e.data.n, e.data.total); return; }
    wait.delete(e.data.id);
    if (e.data.error) q.no(new Error(e.data.error)); else q.ok(e.data);
  };
  w.onerror = e => failAll(e.message || 'Texterkennung abgebrochen');
  const call = (msg, cb) => new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no, cb }); w.postMessage({ id, ...msg }); });
  return {
    init: files => call({ cmd: 'init', files }),
    run: async (img, cb) => (await call({ cmd: 'run', img }, cb)).lines,
    end: () => { w.terminate(); failAll('abgebrochen'); }
  };
}

function bpPageEngine() {
  return {
    init: async files => {
      if (typeof tpOcrInit !== 'function') for (const s of ['vendor/ocr/ort.wasm.min.js', 'vendor/ocr/esearch-ocr.js', 'ocr-core.js']) await bpScript(s);
      await tpOcrInit(files);
    },
    run: (img, cb) => tpOcrRun(img, cb),
    end() {}
  };
}

function bpLoadEngine(say) {
  if (bpEngine) return bpEngine;
  const mine = (async () => {
    let got = 0;
    const text = 'Texterkennung wird geladen (nur beim ersten Mal, etwa 21 MB) …';
    const add = n => { got += n; say(text, Math.min(got / BP_LOAD_BYTES, 1)); };
    say(text, 0);
    const [wasm, det, rec, dic] = await Promise.all(['ort-wasm-simd-threaded.wasm', 'det.onnx', 'rec.onnx', 'dictionary.json'].map(f => bpFetch('vendor/ocr/' + f, add)));
    const files = { base: new URL('vendor/ocr/', location.href).href, wasm, det, rec, dic: JSON.parse(new TextDecoder().decode(dic)) };
    say('Texterkennung startet …');
    let e = null;
    try { e = bpWorkerEngine(); await e.init(files); return e; }
    catch (err) { console.warn('Worker geht nicht, Erkennung läuft auf der Seite', err); if (e) e.end(); }
    e = bpPageEngine();
    await e.init(files);
    return e;
  })();
  bpEngine = mine;
  mine.catch(() => { if (bpEngine === mine) bpEngine = null; });
  return mine;
}

/* Speicher freigeben, sobald nichts mehr gelesen wird (das Modell braucht am Handy viel Arbeitsspeicher) */
function bpEndEngine() {
  const e = bpEngine;
  bpEngine = null;
  if (e) e.then(x => x.end(), () => {});
}

/* Foto (Datei, { b64 } oder gezeichnete PDF-Seite als canvas) → Bildpunkte */
async function bpPixels(photo) {
  if (photo instanceof HTMLCanvasElement) return photo.getContext('2d').getImageData(0, 0, photo.width, photo.height);
  const url = photo.b64 ? `data:image/jpeg;base64,${photo.b64}` : URL.createObjectURL(photo);
  try {
    const im = new Image();
    im.src = url;
    try { await im.decode(); } catch (e) { throw new Error('Das Bild ließ sich nicht öffnen. Bitte als JPG oder PNG versuchen.'); }
    const f = Math.min(1, BP_MAX_EDGE / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * f); c.height = Math.round(im.naturalHeight * f);
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0, c.width, c.height);
    return x.getImageData(0, 0, c.width, c.height);
  } finally {
    if (!photo.b64) URL.revokeObjectURL(url);
  }
}

/* Fotos → erkannte Zeilen je Seite. say(Text, Anteil) meldet den Fortschritt, alive() = false bricht ab (null). */
async function bpReadPages(photos, say, alive = () => true) {
  const e = await bpLoadEngine(say);
  const pages = [];
  for (let i = 0; i < photos.length; i++) {
    if (!alive()) return null;
    const p = photos.length > 1 ? `Seite ${i + 1} von ${photos.length}: ` : '';
    say(p + 'Textzeilen werden gesucht …');
    pages.push(await e.run(await bpPixels(photos[i]), (n, total) => { if (alive()) say(`${p}Zeile ${n} von ${total} wird gelesen …`, n / total); }));
  }
  return alive() ? pages : null;
}

/* ---------- PDF, Word, Textdatei: Zeilen mit Lage wie aus der Texterkennung, damit Stichworte.extract sie versteht ---------- */

const bpBox = (t, x, y, w, h) => ({ t, c: 1, b: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });

/* Textstücke einer PDF-Seite → Zeilen; große Lücken trennen Spalten */
function bpPdfLines(items, viewport) {
  const out = [];
  let cur = null;
  items.forEach(it => {
    if (!it.str || !it.str.trim()) { if (cur && it.str) cur.t += ' '; return; }
    const m = pdfjsLib.Util.transform(viewport.transform, it.transform);
    const h = Math.hypot(m[2], m[3]) || 20, x = m[4], y = m[5], w = it.width * viewport.scale;
    if (cur && Math.abs(y - cur.y) < h * 0.4 && x - cur.x1 < h * 1.5 && x > cur.x1 - h) {
      cur.t += (x - cur.x1 > h * 0.15 && !/\s$/.test(cur.t) ? ' ' : '') + it.str;
      cur.x1 = Math.max(cur.x1, x + w); cur.h = Math.max(cur.h, h);
    } else out.push(cur = { t: it.str, x0: x, x1: x + w, y, h });
  });
  return out.map(l => bpBox(l.t, l.x0, l.y - l.h, l.x1 - l.x0, l.h * 1.2));
}

/* Zeilen [{ cells: [Text], head }] ohne Lage (Word, Textdatei) → Seite */
function bpTextLines(rows) {
  return rows.flatMap((r, i) => r.cells.map((t, c) => ({ t: t.replace(/\s+/g, ' ').trim(), c })).filter(x => x.t)
    .map(x => { const h = r.head ? 32 : 24; return bpBox(x.t, 80 + x.c * 600, 60 + i * 56 - h / 2, Math.min(560, x.t.length * 12), h); }));
}

function bpHtmlRows(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,li,tr')].filter(el => !el.parentElement.closest('tr') && !(el.tagName === 'LI' && el.querySelector('p')))
    .map(el => {
      if (el.tagName === 'TR') return { cells: [...el.children].map(td => td.textContent) };
      const own = el.cloneNode(true);
      own.querySelectorAll('ul,ol').forEach(x => x.remove());
      return { cells: [own.textContent], head: /^H/.test(el.tagName) };
    }).filter(r => r.cells.some(t => t.trim()));
}

/* Datei → { pages: Zeilen je Seite, scans: Seiten ohne Text als Bild } oder { total }, wenn erst Seiten gewählt werden müssen */
async function bpDocPages(d) {
  const name = (d.file.name || '').toLowerCase();
  if (name.endsWith('.docx')) {
    await ensureMammoth();
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await d.file.arrayBuffer() }, { convertImage: mammoth.images.imgElement(async () => ({ src: '' })) });
    return { pages: [bpTextLines(bpHtmlRows(value))], scans: [] };
  }
  if (!name.endsWith('.pdf')) return { pages: [bpTextLines((await d.file.text()).split(/\r?\n/).filter(t => t.trim()).map(t => ({ cells: t.split('\t') })))], scans: [] };
  await ensurePdfJs();
  const pdf = await pdfjsLib.getDocument({ data: await d.file.arrayBuffer() }).promise;
  try {
    const nums = d.pick || Array.from({ length: pdf.numPages }, (_, i) => i + 1);
    if (nums.length > BP_MAX_DOC_PAGES) return { total: pdf.numPages };
    const pages = [], scans = [];
    for (const n of nums) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      if (items.map(it => it.str).join('').replace(/[^\p{L}]/gu, '').length >= 20) { pages.push(bpPdfLines(items, page.getViewport({ scale: 2 }))); continue; }
      const v = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: BP_MAX_EDGE / Math.max(v.width, v.height) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext('2d', { willReadFrequently: true }), viewport }).promise;
      scans.push(canvas);
    }
    return { pages, scans };
  } finally {
    pdf.destroy();
  }
}

/* ---------- Dialog ---------- */

function bpOpen(opts) {
  if (bp) bpFinish(null);
  return new Promise(resolve => {
    bp = { opts, resolve, photos: opts.photos.slice(0, BP_MAX_PHOTOS), docs: (opts.docs || []).map(file => ({ file })), step: '', picture: '' };
    if (opts.photos.length > BP_MAX_PHOTOS) showToast(`Nur die ersten ${BP_MAX_PHOTOS} Fotos werden genommen.`);
    openModal('bookPageModal');
    if (opts.choose) bpRender('choose'); else bpStart();
  });
}

function bpFinish(value) {
  const s = bp;
  if (!s) return;
  bp = null;
  bpEndEngine();
  closeModal('bookPageModal');
  document.getElementById('bpBody').innerHTML = '';
  s.resolve(value);
}

function bpSay(text, part) {
  const t = document.getElementById('bpBusyText');
  const bar = document.getElementById('bpBar');
  if (!t || !bar) return;
  t.textContent = text;
  if (part === undefined) bar.removeAttribute('value'); else bar.value = part;
}

async function bpStart() {
  const s = bp;
  if (!s) return;
  bpRender('busy');
  try {
    const pages = [], images = [...s.photos];
    for (const d of s.docs) {
      bpSay(`„${d.file.name}“ wird gelesen …`);
      const r = await bpDocPages(d);
      if (bp !== s) return;
      if (r.total) { d.total = r.total; s.ask = d; return bpRender('pages'); }
      pages.push(...r.pages); images.push(...r.scans);
    }
    if (images.length) {
      const read = await bpReadPages(images, (t, v) => { if (bp === s) bpSay(t, v); }, () => bp === s);
      if (!read) return;
      pages.push(...read);
    }
    s.photos = [];                      // Foto und Datei verwerfen, der Seitentext lebt nur in dieser Funktion
    s.docs = [];
    if (!pages.flat().length) throw new Error(s.opts.photos.length ? 'Auf dem Foto wurde kein Text erkannt. Versuch es näher dran und mit mehr Licht.' : 'In der Datei wurde kein Text erkannt.');
    const found = pages.map(p => Stichworte.extract(p));
    const all = k => [...new Set(found.flatMap(x => x[k]))];
    s.sel = {};
    if (found.length > 1) {             // mehrere Seiten: die wichtigsten Begriffe jeder Seite zuerst, zusammen begrenzt
      const mixed = Array.from({ length: 36 }, (_, i) => found.map(x => x.terms[i]).filter(Boolean)).flat();
      found.forEach((x, i) => { x.terms = i ? [] : [...new Set(mixed)].slice(0, BP_MAX_TERMS); });
    }
    BP_KEYS.forEach(k => { s.sel[k] = all(k).map(t => ({ t, on: k !== 'heads' })); });   // Überschriften stehen wörtlich im Buch: nur auf Wunsch
    s.vocab = found.flatMap(x => x.vocab).map(v => ({ left: bpCleanVocab(v.l), right: bpCleanVocab(v.r) })).filter(v => v.left && v.right);
    s.lines = pages.flat().length;
    bpRender('found');
  } catch (err) {
    if (bp !== s) return;
    s.error = (err && err.message) || String(err);
    bpRender('error');
  }
}

/* Langes PDF: erst die behandelten Seiten wählen */
function bpPagesDone() {
  const pick = cuParsePages(document.getElementById('bpPages').value, bp.ask.total);
  if (!pick.length || pick.length > BP_MAX_DOC_PAGES) {
    document.getElementById('bpPagesErr').textContent = pick.length ? `Das sind ${pick.length} Seiten, höchstens ${BP_MAX_DOC_PAGES} gehen.` : `Bitte Seiten zwischen 1 und ${bp.ask.total} angeben, z. B. 3-5.`;
    return;
  }
  bp.ask.pick = pick;
  bpStart();
}

/* Lautschrift und Seitenverweise weg */
function bpCleanVocab(t) { return String(t || '').replace(/\[[^\]]*\]?|\/[^/]*\/|\(?\bS\.\s*\d+\)?/g, ' ').replace(/\s+/g, ' ').trim(); }

function bpPayload() {
  const on = k => bp.sel[k].filter(o => o.on).map(o => o.t);
  const p = bp.opts.course ? courseProfile(bp.opts.course) : {};
  return Stichworte.payload({ heads: on('heads'), terms: on('terms'), formulas: on('formulas'), labels: on('labels'), skills: on('skills'), picture: bp.picture.trim(), subject: p.subject || '', grade: p.grade || '' });
}

function bpHasContent() { return !!bp.picture.trim() || ['heads', 'terms', 'formulas', 'labels'].some(k => bp.sel[k].some(o => o.on)); }

function bpChips(k) {
  return `<div class="bp-chips" data-bp="${k}">${bp.sel[k].map((o, i) => `<button type="button" class="bp-chip" aria-pressed="${o.on}" onclick="bpToggle('${k}', ${i}, this)">${escapeHtml(o.t)}</button>`).join('')}</div>`;
}

function bpToggle(k, i, btn) {
  const o = bp.sel[k][i];
  o.on = !o.on;
  btn.setAttribute('aria-pressed', o.on);
  bpSyncSend();
}

function bpSyncSend() {
  const has = bpHasContent();
  document.getElementById('bpSend').textContent = has ? bpPayload() : 'Noch nichts ausgewählt.';
  document.querySelectorAll('#bookPageModal [data-bp-need]').forEach(b => { b.disabled = !has; });
}

function bpAddOwn() {
  const inp = document.getElementById('bpExtra');
  const t = inp.value.trim();
  if (!t) return;
  bp.sel.terms.push({ t, on: true });
  bpRender('found');
  document.getElementById('bpExtra').focus();
}

function bpRender(step) {
  bp.step = step;
  const list = bp.opts.mode === 'list';
  const body = document.getElementById('bpBody');
  const docs = !!(bp.opts.docs || []).length;
  const many = bp.opts.photos.length + (bp.opts.docs || []).length > 1;
  const html = {
    choose: () => docs ? `
      <p class="bp-files">${[...bp.opts.docs, ...bp.opts.photos].map(f => escapeHtml(f.name || 'Foto')).join(', ')}</p>
      <div class="bp-choice">
        <button type="button" class="bp-pick" onclick="bpOwn()"><b>Eigenes Material</b><span>Die KI bekommt den ganzen Text${bp.photos.length ? ' und die Fotos' : ''}. Nur für Texte, die du selbst geschrieben hast oder frei nutzen darfst.</span></button>
        <button type="button" class="bp-pick" onclick="bpStart()"><b>Aus Schulbuch oder Verlag</b><span>Wird auf deinem Gerät gelesen. An die KI gehen nur Stichworte, die du vorher siehst.</span></button>
      </div>
      <p class="hint">Hast du in dein eigenes Blatt Texte aus einem Buch kopiert, wähle „Aus Schulbuch oder Verlag“.${many ? ' Deine Wahl gilt für alle Dateien. Gemischtes hängst du am besten nacheinander an.' : ''}</p>` : `
      <p>Was hast du fotografiert?</p>
      <div class="bp-choice">
        <button type="button" class="bp-pick" onclick="bpStart()"><b>Seite aus einem Buch oder Arbeitsheft</b><span>Wird auf deinem Gerät gelesen. An die KI gehen nur Stichworte.</span></button>
        <button type="button" class="bp-pick" onclick="bpOwn()"><b>Eigenes Tafelbild oder eigenes Blatt</b><span>Die KI liest das ganze Foto, auch Handschrift. Nur für Material, das du selbst gemacht hast, und ohne Schülernamen.</span></button>
      </div>`,
    busy: () => `
      <p id="bpBusyText" role="status">Einen Moment …</p>
      <progress id="bpBar" class="bp-bar" max="1"></progress>
      <p class="hint">${docs ? 'Datei' : 'Foto'} und Seitentext bleiben auf deinem Gerät und werden nach dem Lesen verworfen. ${BP_COPY_NOTE}</p>`,
    pages: () => `
      <p>„${escapeHtml(bp.ask.file.name)}“ hat ${bp.ask.total} Seiten. Welche brauchst du?</p>
      <div class="form-group"><label for="bpPages">Seiten im PDF <span class="tp-meta">(höchstens ${BP_MAX_DOC_PAGES})</span></label>
        <input type="text" id="bpPages" class="form-control" maxlength="40" placeholder="z. B. 3-5" aria-describedby="bpPagesErr" onkeydown="if(event.key==='Enter'){event.preventDefault();bpPagesDone();}" />
        <p id="bpPagesErr" class="hint" role="alert"></p></div>
      <div class="modal-footer"><button type="button" class="tp-btn tp-btn-petrol tp-btn-small" onclick="bpPagesDone()">Weiter</button></div>`,
    error: () => `<p class="bp-err" role="alert">${escapeHtml(bp.error)}</p>
      <div class="modal-footer"><button type="button" class="tp-btn tp-btn-white tp-btn-small" onclick="bpFinish(null)">Schließen</button></div>`,
    found: () => {
      const s = bp.sel;
      const sec = (k, title, note = '') => s[k].length ? `<section><h3>${title}</h3>${note ? `<p class="hint">${note}</p>` : ''}${bpChips(k)}</section>` : '';
      const voc = bp.vocab.length;
      return `
      <p class="hint">${bp.lines} Textzeilen gelesen. Tippe an, was nicht passt.</p>
      ${list && voc ? `<section class="bp-voc"><h3>${voc} Vokabelpaare</h3><p class="hint">Kommen direkt in deine Kontrollliste. Dort wählst du aus, was abgefragt wird.</p>
        <button type="button" class="tp-btn tp-btn-petrol tp-btn-small" onclick="bpListDone(null)">Nur die Vokabeln übernehmen</button></section>` : ''}
      ${sec('terms', 'Begriffe')}
      <div class="bp-add"><input type="text" id="bpExtra" class="form-control" maxlength="80" placeholder="Eigenes Stichwort" aria-label="Eigenes Stichwort" onkeydown="if(event.key==='Enter'){event.preventDefault();bpAddOwn();}" /><button type="button" class="tp-btn tp-btn-white tp-btn-small" onclick="bpAddOwn()">Dazu</button></div>
      ${sec('formulas', 'Formeln', 'Bitte kurz ansehen: Hochgestellte Zahlen und Pfeile werden manchmal falsch gelesen.')}
      ${sec('labels', 'Beschriftungen im Bild')}
      <section><label for="bpPicture">Was ist abgebildet? <span class="tp-meta">(optional)</span></label>
        <input type="text" id="bpPicture" class="form-control" maxlength="120" value="${escapeHtml(bp.picture)}" placeholder="z. B. Schatzkarte einer Insel" oninput="bp.picture = this.value; bpSyncSend()" />
        <p class="hint">Die App liest nur Text. Ein paar eigene Worte zum Bild helfen der KI.</p></section>
      ${sec('skills', 'Arbeitsformen')}
      ${sec('heads', 'Überschriften', 'Stehen so im Original und gehen nur mit, wenn du sie antippst.')}
      ${!list && voc ? `<p class="hint">${voc} Vokabelpaare erkannt. Die Liste wird hier nicht übernommen. Für einen Vokabeltest oder eine Lernliste fotografiere die Seite dort.</p>` : ''}
      <section><h3>Genau das geht an die KI</h3><div id="bpSend" class="bp-send"></div></section>
      <p id="bpAiState" class="bp-state" role="status"></p>
      <div class="modal-footer">
        ${list ? '' : '<button type="button" class="tp-btn tp-btn-white tp-btn-small" data-bp-need onclick="bpWithoutAi()">Ohne KI übernehmen</button>'}
        <button type="button" id="bpGo" class="tp-btn tp-btn-fox tp-btn-small" data-bp-need onclick="bpAsk()">${list ? 'Liste erstellen' : 'Zusammenfassen'}</button>
      </div>`;
    },
    result: () => `
      <div class="form-group"><label for="bpTopic">Thema</label><input type="text" id="bpTopic" class="form-control" maxlength="160" value="${escapeHtml(bp.result.topic)}" /></div>
      <div class="form-group"><label for="bpTerms">Fachbegriffe</label><textarea id="bpTerms" class="form-control" rows="3">${escapeHtml(bp.result.terms)}</textarea></div>
      <div class="form-group"><label for="bpRules">Regeln</label><textarea id="bpRules" class="form-control" rows="7">${escapeHtml(bp.result.rules)}</textarea></div>
      ${bp.result.unsure ? `<p class="hint">Hinweis der KI: ${escapeHtml(bp.result.unsure)}</p>` : ''}
      ${bp.result.ai ? '<p class="hint">Die Regeln hat die KI selbst formuliert. Sie können vom Buch abweichen, also bitte kurz gegenlesen.</p>' : ''}
      <div class="modal-footer">
        <button type="button" class="tp-btn tp-btn-white tp-btn-small" onclick="bpRender('found')">Zurück</button>
        <button type="button" class="tp-btn tp-btn-petrol tp-btn-small" onclick="bpTake()">Übernehmen</button>
      </div>`
  }[step]();
  body.innerHTML = html;
  document.getElementById('bpTitle').textContent = (docs ? { choose: 'Woher ist das Material?', result: 'Aus dem Material' }[step] || 'Material auslesen'
    : { choose: 'Foto auslesen', result: 'Aus der Buchseite' }[step] || 'Buchseite auslesen');
  if (step === 'found') bpSyncSend();
  body.closest('.modal').scrollTop = 0;
}

/* ---------- KI: bekommt nur bpPayload() ---------- */

async function bpAsk() {
  const s = bp;
  const ai = aiPrepare();
  if (!ai || !s) return;
  const list = s.opts.mode === 'list';
  const say = t => { const el = bp === s && document.getElementById('bpAiState'); if (el) el.textContent = t; };
  const btns = document.querySelectorAll('#bpBody button, #bpBody input');
  btns.forEach(b => { b.disabled = true; });
  say('⏳ Die KI fasst zusammen …');
  try {
    const { text, usedFallback } = await aiGenerate({
      cfg: ai.aiCfg, model: ai.model, system: list ? BP_LIST_SYSTEM : Stichworte.SYSTEM,
      userText: `${list ? `Erstelle die Inhaltsliste für ${s.opts.purpose || 'einen Test'}.\n\n` : ''}STICHWORTE\n${bpPayload()}`,
      schema: list ? QT_SOURCE_SCHEMA : BP_SUMMARY_SCHEMA, effort: list ? 'medium' : 'low', timeoutMs: aiTimeoutMs(ai.model, 'quick'), onStatus: say, onProgress: say
    });
    if (bp !== s) return;
    const r = parseAiJson(text);
    if (usedFallback) showToast(aiFallbackNote(true, true));
    if (list) return bpListDone(r);
    const arr = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : [];
    s.result = { ai: true, topic: String(r.topic || ''), terms: arr(r.terms).join(', '), rules: arr(r.rules).map(t => '• ' + t).join('\n'), unsure: String(r.unsure || '') };
    bpRender('result');
  } catch (err) {
    if (bp !== s) return;
    btns.forEach(b => { b.disabled = false; });
    say('❌ ' + aiErrorText(err));
  }
}

function bpWithoutAi() {
  const on = k => bp.sel[k].filter(o => o.on).map(o => o.t);
  bp.result = { ai: false, topic: on('heads')[0] || '', terms: [...on('terms'), ...on('labels')].join(', '), rules: on('formulas').map(t => '• ' + t).join('\n'), unsure: '' };
  bpRender('result');
}

/* Ergebnis für die Kontrollliste: Vokabelpaare vom Gerät gehen vor, sonst die Paare der KI */
function bpListDone(r) {
  const voc = bp.vocab;
  const out = { title: '', pairKind: 'none', leftLabel: '', rightLabel: '', pairs: [], rules: [], hasCalculations: false, notes: '', ...(r || {}) };
  if (voc.length) {
    const subject = bp.opts.course ? courseProfile(bp.opts.course).subject || '' : '';
    Object.assign(out, { pairKind: 'vocab', leftLabel: /sch$|latein/i.test(subject) && !/deutsch/i.test(subject) ? subject : 'Fremdsprache', rightLabel: 'Deutsch', pairs: voc });
  }
  if (!out.title) out.title = voc.length ? 'Vokabeln' : '';
  bpFinish(out);
}

function bpTake() {
  const val = id => document.getElementById(id).value.trim();
  const topic = val('bpTopic'), terms = val('bpTerms'), rules = val('bpRules'), picture = bp.picture.trim();
  const text = [topic && `Thema: ${topic}`, terms && `Fachbegriffe: ${terms}`, rules && `Regeln:\n${rules}`, picture && `Abbildung: ${picture}`].filter(Boolean).join('\n');
  if (!text) return showToast('Es ist noch nichts eingetragen.');
  bpFinish({ topic, text });
}

/* Eigenes Material: Die Lehrkraft hat bestätigt, dass es von ihr ist, dann liest die KI das Foto wie bisher */
async function bpOwn() {
  const s = bp;
  if (!s.photos.length) return bpFinish({ own: true, topic: '', text: '' });   // nur Dateien: liest bpFilesToAttachments auf dem Gerät
  bpRender('busy');
  document.querySelector('#bpBody .hint').textContent = 'Das Foto geht an die KI. Gespeichert wird nur der Text.';
  try {
    const out = [];
    for (let i = 0; i < s.photos.length; i++) {
      if (bp !== s) return;
      bpSay(s.photos.length > 1 ? `Die KI liest Foto ${i + 1} von ${s.photos.length} …` : 'Die KI liest das Foto …');
      out.push(await extractOwnPhotoText(s.photos[i]));
    }
    if (bp !== s) return;
    const text = out.join('\n\n').replace(/\s+\n/g, '\n').trim();
    if (!text) throw new Error('Auf dem Foto wurde kein Text erkannt.');
    bpFinish({ own: true, topic: '', text });
  } catch (err) {
    if (bp !== s) return;
    s.error = aiErrorText(err);
    bpRender('error');
  }
}

/* ---------- Anhänge (Stunden-Dialog und Erstellen) ---------- */

const bpIsImage = f => (f.type || '').startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name || '');

/* Dateien → { atts: Anhänge, topic }. Alles über einen Dialog: eigenes Material als ganzer Text (materialFileToAttachment bzw. bpOwn), Verlagsmaterial als Stichworte. */
async function bpFilesToAttachments(files, { course = null, book = false } = {}) {
  const atts = [];
  const photos = files.filter(bpIsImage), docs = files.filter(f => !bpIsImage(f));
  const r = await bpOpen({ mode: 'lesson', photos, docs, course, choose: !book || docs.length > 0 });
  if (!r) return { atts, topic: '' };
  const att = (name, kind) => atts.push({ id: uid('att'), name, kind, text: r.text.slice(0, 12000) });
  if (!r.own) {
    const what = docs.length ? 'Verlagsmaterial' : 'Buchseite';
    att(`${what}${r.topic ? ': ' + cuShort(r.topic, 60) : ''}`, `${what} (Stichworte)`);
    return { atts, topic: r.topic };
  }
  for (const file of docs) {
    try {
      const a = await materialFileToAttachment(file);
      if (a) atts.push(a);
    } catch (err) {
      showToast(`„${file.name}“ ließ sich nicht auslesen: ${err.message || err}`);
    }
  }
  if (r.text) att(photos[0].name || 'Foto', 'Eigenes Foto');
  return { atts, topic: '' };
}

/* ---------- Inhaltsverzeichnis ohne KI ---------- */

const BP_UNIT_RE = /^((?:unit|unité|unidad|kapitel|lektion|lección|leçon|module|modul|chapter|theme|thema|themenfeld|teil|dossier|einheit)\s*[\dIVX]+|\d{1,2}(?=[.\s]\s*\p{L}))[.:)\s–-]*(.*)$/iu;

/* Textzeilen → Einheiten { unit, title, topics, pages } */
function bpTocUnits(rows) {
  const items = rows.map(t => {
    const m = /^(.*?\p{L}.*?)[\s.·…_]*?[\s.·…]+(?:S\.\s*)?(\d{1,3})(?:\s*[-–]\s*\d{1,3})?$/u.exec(t.trim());
    return { t: (m ? m[1] : t).replace(/[\s.·…_]{2,}$/, '').trim(), page: m ? Number(m[2]) : 0 };
  }).filter(x => x.t.length > 1 && /\p{L}/u.test(x.t) && !/^(inhalt(sverzeichnis)?|contents|seite|page|sommaire|índice)$/i.test(x.t));
  const units = [];
  const marked = items.filter(x => BP_UNIT_RE.test(x.t)).length >= 2;
  items.forEach(x => {
    const m = marked && BP_UNIT_RE.exec(x.t);
    const last = units[units.length - 1];
    if (m) units.push({ unit: /^\d/.test(m[1]) ? `Kapitel ${m[1]}` : m[1], title: m[2].trim(), list: [], page: x.page });
    else if (marked && last) {
      if (!last.page) last.page = x.page;
      if (!last.title) last.title = x.t; else last.list.push(x.t.replace(/^\d+(\.\d+)+\s*/, ''));
    } else if (!marked && x.page) units.push({ unit: '', title: x.t, list: [], page: x.page });
  });
  return units.map((u, i) => {
    const next = units[i + 1] && units[i + 1].page;
    return { unit: u.unit, title: u.title, topics: u.list.join('; '), pages: u.page ? `S. ${u.page}${next > u.page + 1 ? `–${next - 1}` : ''}` : '' };
  });
}

/* Erkannte Zeilen → Textzeilen; eine einzelne Seitenzahl oder Nummer auf gleicher Höhe gehört zur Zeile daneben */
function bpTocRows(lines) {
  const ls = Stichworte.prepare(lines).map(l => ({ ...l }));
  const isNum = t => /^[\s.·…]*(S\.\s*)?\d{1,3}$/.test(t);
  ls.filter(l => isNum(l.t)).forEach(n => {
    const near = ls.filter(l => !isNum(l.t) && Math.abs(l.y - n.y) < n.h * 0.7);
    const left = near.filter(l => l.x0 < n.x0).sort((a, b) => b.x1 - a.x1)[0];
    const right = near.filter(l => l.x0 > n.x0).sort((a, b) => a.x0 - b.x0)[0];
    if (left) left.t += ' … ' + n.t; else if (right) right.t = n.t + ' ' + right.t;
  });
  return ls.filter(l => !isNum(l.t)).map(l => l.t);
}

async function bpReadToc(photos, say) {
  try {
    const pages = await bpReadPages(photos, say);
    return bpTocUnits(pages.flatMap(bpTocRows));
  } finally {
    bpEndEngine();
  }
}
