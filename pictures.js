/* =========================================================
   Bilder der Lehrkraft (nach figures-subjects.js, vor app.js geladen)
   Karikaturen, Fotos und Zeichnungen aus PDF, Word oder Foto ausschneiden und ins Blatt setzen.
   - Das Bild selbst geht NIE an die KI: sie bekommt nur Titel, Beschreibung und Nummern als Text.
   - Angaben: state.pictures [{ id, title, source, desc, dim: [w, h], marks: [{ label, pos: [x %, y %] }], createdAt }],
     an der Stunde nur lesson.pictures [{ id }].
   - Bilddaten: IndexedDB dieses Geräts (localStorage hat nur rund 5 MB), in der Cloud je Bild eine Zeile in tp_pictures,
     verschlüsselt wie der übrige Stand (encryptStateObject). Ohne die Tabelle (eigener Server) bleiben Bilder auf dem Gerät.
   - Im Blatt: Grafik kind "picture", im gespeicherten HTML steht nur die Bild-id (data-figure).
   ========================================================= */

const PC_DB_NAME = 'notenmanager_pictures_v1';
const PC_DB_STORE = 'pics';
const PC_TABLE = 'tp_pictures';
const PC_DELETED_KEY = 'notenmanager_pictures_deleted';   // in der Cloud noch zu löschen
const PC_MAX_EDGE = 1400;
const PC_MAX_CHARS = 700000;      // ≈ 500 KB je Bild
const PC_MAX_MARKS = 12;
const PC_IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const pcMem = new Map();          // id → { id, url, up } (up = mit welchem Konto und Daten-Passwort schon in der Cloud)
let pcLoaded = null;              // Promise: lokale Bilder aus IndexedDB gelesen
let pcCloudMissing = false;       // Server ohne Tabelle tp_pictures
let pcAliases = {};               // B1 → Bild-id, aus dem letzten Prompt

/* ---------- Speicher auf diesem Gerät ---------- */
function pcDb(mode, fn) {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('IndexedDB fehlt'));
    const req = indexedDB.open(PC_DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(PC_DB_STORE, { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(PC_DB_STORE, mode);
      const r = fn(tx.objectStore(PC_DB_STORE));
      tx.oncomplete = () => { db.close(); resolve(r && r.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}

function pcInit() {
  if (!pcLoaded) {
    pcLoaded = pcDb('readonly', s => s.getAll()).then(list => {
      (list || []).forEach(r => { if (r && PC_IMG_RE.test(r.url) && !pcMem.has(r.id)) pcMem.set(r.id, r); });
    }).catch(() => {});
  }
  return pcLoaded;
}

/* Liefert false, wenn das Bild nur bis zum Schließen der Seite im Speicher bleibt */
async function pcStore(rec) {
  pcMem.set(rec.id, rec);
  try { await pcDb('readwrite', s => s.put(rec)); return true; } catch (e) { return false; }
}

function pcList() { return Array.isArray(state.pictures) ? state.pictures : (state.pictures = []); }
function pcGet(id) { return pcList().find(p => p.id === id) || null; }
function pcUrl(id) { return pcMem.get(id)?.url || ''; }
function pcOfLesson(les) { return ((les && les.pictures) || []).map(x => pcGet(x.id)).filter(Boolean); }

/* ---------- Cloud: je Bild ein verschlüsselter Umschlag ---------- */
async function pcTag() {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${currentUser.id}|${cloudConn.url}|${masterKey}`));
  return bufToBase64(buf);
}

function pcDeletedIds() {
  try { const a = JSON.parse(localStorage.getItem(PC_DELETED_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

function pcTableMissing(error) {
  return ['42P01', 'PGRST205'].includes(error && error.code) || /falsche Tabelle|could not find the table|does not exist/i.test((error && error.message) || '');
}

let pcSyncRunning = null;
let pcSyncAgain = false;
/* Läuft nur nach einem gelungenen Abgleich (setSyncPill 'synced'): dann passt das Daten-Passwort sicher zur Cloud. */
function pcSync() {
  if (pcSyncRunning) { pcSyncAgain = true; return pcSyncRunning; }
  pcSyncRunning = pcSyncInner().catch(e => console.warn('Bilder-Abgleich:', e.message || e)).finally(() => {
    pcSyncRunning = null;
    if (pcSyncAgain) { pcSyncAgain = false; pcSync(); }
  });
  return pcSyncRunning;
}

async function pcSyncInner() {
  if (!supabaseClient || !currentUser || !masterKey || pcCloudMissing) return;
  const deleted = pcDeletedIds();
  if (!pcList().length && !deleted.length) return;
  await pcInit();
  const client = supabaseClient, user = currentUser.id, key = masterKey, tag = await pcTag();
  const same = () => supabaseClient === client && currentUser && currentUser.id === user && masterKey === key;
  const check = (error) => {
    if (!error) return;
    if (pcTableMissing(error)) pcCloudMissing = true;
    throw error;
  };
  for (const id of deleted) {
    if (!pcGet(id)) {
      const { error } = await client.from(PC_TABLE).delete().eq('user_id', user).eq('id', id);
      check(error);
    }
    localStorage.setItem(PC_DELETED_KEY, JSON.stringify(pcDeletedIds().filter(x => x !== id)));
  }
  let got = 0;
  for (const p of [...pcList()]) {
    if (!same()) return;
    const rec = pcMem.get(p.id);
    if (rec && rec.up === tag) continue;
    if (rec) {
      const data = await encryptStateObject({ id: p.id, url: rec.url }, key);
      if (!same()) return;
      const { error } = await client.from(PC_TABLE).upsert({ user_id: user, id: p.id, data, updated_at: new Date().toISOString() }, { onConflict: 'user_id,id' });
      check(error);
      await pcStore({ ...rec, up: tag });
      continue;
    }
    const { data, error } = await client.from(PC_TABLE).select('data').eq('user_id', user).eq('id', p.id).maybeSingle();
    check(error);
    if (!data) continue;
    let plain = null;
    try { plain = await decryptStateObject(data.data, key); } catch (e) { continue; }   // altes Daten-Passwort
    if (plain && PC_IMG_RE.test(plain.url)) { await pcStore({ id: p.id, url: plain.url, up: tag }); got++; }
  }
  if (got) pcRedraw();
}

/* Nachgeladene Bilder in offene Blätter zeichnen */
function pcRedraw() {
  document.querySelectorAll('figure.ws-figure[data-figure]').forEach(el => {
    if (readFigureData(el)?.kind === 'picture' && !el.querySelector('image')) renderFigureInto(el);
  });
  if (document.getElementById('pictureModal')?.classList.contains('open')) pcRender();
}

/* ---------- Sicherung als Datei ---------- */
async function pcBackupPayload() {
  await pcInit();
  const out = {};
  pcList().forEach(p => { if (pcUrl(p.id)) out[p.id] = pcUrl(p.id); });
  return Object.keys(out).length ? out : null;
}

async function pcRestoreFromBackup(data) {
  if (!data || typeof data !== 'object') return;
  await pcInit();
  for (const [id, url] of Object.entries(data)) {
    if (typeof url === 'string' && PC_IMG_RE.test(url) && !pcMem.has(id)) await pcStore({ id, url, up: '' });
  }
  pcRedraw();
  pcSync();
}

/* ---------- Auftrag an die KI: nur Text, nie das Bild ---------- */
function pcPromptText(lessons, type) {
  const pics = [...new Map(lessons.flatMap(pcOfLesson).map(p => [p.id, p])).values()].slice(0, 6);
  pcAliases = {};
  if (!pics.length || isMaterialType(type)) return '';
  let t = `\n--- BILDER DER LEHRKRAFT ---\nDie Lehrkraft hat diese Bilder bereitgestellt. Du siehst sie nicht, sondern nur die Beschreibung. Stelle nur Aufgaben, die sich mit Beschreibung und sicherem Fachwissen beantworten lassen, und behaupte keine weiteren Einzelheiten über das Bild.\n`;
  pics.forEach((p, i) => {
    const key = 'B' + (i + 1);
    pcAliases[key] = p.id;
    t += `${key}: „${p.title}“${p.source ? ` (Quelle: ${p.source})` : ''}. Zu sehen: ${p.desc || 'keine Beschreibung'}\n`;
    if ((p.marks || []).length) t += `  Nummern im Bild: ${p.marks.map((m, n) => `${n + 1} = ${m.label || 'ohne Namen'}`).join(', ')}\n`;
  });
  if (LP_TYPES.includes(type)) return t + 'Plane die passenden Bilder in der Stunde ein und nenne im Auftrag des jeweiligen Materials das Kürzel, z. B. „Bild B1“.\n';
  return t + `So setzt du ein Bild in eine Aufgabe: figure.kind "picture", figure.specJson {"bild":"B1","beschriften":true|false}, caption leer. Titel und Quelle druckt die App. "beschriften": true = unter dem Bild stehen zu den Nummern Schreiblinien, die Lösung druckt die App; false = die Namen zu den Nummern stehen ausgefüllt darunter. Verwende jedes thematisch passende Bild genau einmal und beziehe die Aufgabe ausdrücklich darauf. Bei Karikaturen und Bildquellen: beschreiben, deuten, historisch bzw. politisch einordnen. Die Kürzel B1, B2 … nie in Aufgabentexte schreiben, sondern den Titel nennen.\n`;
}

/* { bild: 'B1' } bzw. { pic: id } → vollständige Grafikdaten aus state.pictures, sonst null */
function pcSpecFromAi(spec) {
  const ref = figStr(spec.bild || spec.pic).trim();
  const p = pcGet(pcAliases[ref.toUpperCase()] || ref);
  if (!p) return null;
  const blank = typeof spec.beschriften === 'boolean' ? spec.beschriften
    : Array.isArray(spec.marks) ? spec.marks.some(m => m && m.blank) : true;
  return pcSpec(p, blank);
}

function pcSpec(p, blank = true) {
  return {
    pic: p.id, dim: [...p.dim], title: p.title || '', source: p.source || '',
    marks: (p.marks || []).map(m => ({ label: m.label || '', pos: [...m.pos], blank: !!blank && !!m.label }))
  };
}

/* Bilder zum Auftrag (gewählte Stunde oder ohne Stunde), die die KI nicht verwendet hat, kommen als Materialkasten an den Anfang */
function pcEnsureUsed(parsed) {
  const blocks = Array.isArray(parsed.blocks) ? parsed.blocks : (parsed.blocks = []);
  const own = pcOfLesson(crOwn());
  const used = new Set(blocks.map(b => normalizeAiFigure(b && b.figure)).filter(f => f && f.kind === 'picture').map(f => f.spec.pic));
  const missing = own.filter(p => !used.has(p.id));
  blocks.unshift(...missing.map(p => ({
    label: 'Material: ' + p.title, type: 'info', points: 0, html: '<p></p>', lines: 0, minutes: 0, level: 0, tip: '', solutionHtml: '',
    figure: { kind: 'picture', size: 'large', caption: '', spec: pcSpec(p) }
  })));
  return missing.length ? ` ${missing.length === 1 ? 'Ein Bild hat' : missing.length + ' Bilder hat'} die KI nicht in eine Aufgabe eingebaut, ${missing.length === 1 ? 'es steht' : 'sie stehen'} oben als Material.` : '';
}

/* ---------- Zeichnen im Blatt ---------- */
function renderPictureFigure(spec, ctx) {
  const url = pcUrl(spec.pic);
  if (!url) {
    if (!pcReady) {
      const err = new Error('Bild wird geladen…');
      err.figLoading = pcInit().then(() => { pcReady = true; });
      throw err;
    }
    throw new Error(pcGet(spec.pic) ? 'das Bild liegt noch nicht auf diesem Gerät' : 'das Bild wurde gelöscht');
  }
  const svg = ctx.svg;
  const dim = figArr(spec.dim).map(v => figToNumber(v, 0));
  const ratio = dim[0] > 0 && dim[1] > 0 ? dim[0] / dim[1] : 1.5;
  const marks = figArr(spec.marks).filter(m => m && Array.isArray(m.pos)).slice(0, PC_MAX_MARKS);
  const shown = marks.map((m, i) => ({ ...m, n: i + 1 })).filter(m => figStr(m.label).trim());
  const cols = shown.some(m => figTextWidth(figStr(m.label)) > 180) ? 2 : 3;
  const colW = FIG_W / cols;
  // Höhe der Zeilen nach dem längsten Text je Zeile
  const rowH = [];
  shown.forEach((m, i) => {
    const r = Math.floor(i / cols);
    rowH[r] = Math.max(rowH[r] || 0, figWrap(figStr(m.label), colW - 44).length * 16 + 14);
  });
  const legendH = rowH.reduce((a, b) => a + b, 0) + (shown.length ? 8 : 0);
  const info = [figStr(spec.title), figStr(spec.source) ? 'Quelle: ' + figStr(spec.source) : ''].filter(Boolean).join('. ');
  const infoLines = info ? figWrap(info, FIG_W - 10, 10.5).length : 0;
  const infoH = infoLines ? infoLines * 12.6 + 8 : 0;
  const maxH = Math.max(120, ctx.maxHeightUnits - legendH - infoH - 4);
  const h = Math.min(FIG_W / ratio, maxH);
  const w = h * ratio;
  const x0 = (FIG_W - w) / 2;
  svgEl('rect', { x: x0 - 2, y: 0, width: w + 4, height: h + 4, fill: '#ffffff', stroke: 'none' }, svg);   // sonst grauer Rand beim Rastern für Word
  svgEl('image', { href: url, x: x0, y: 2, width: w, height: h, preserveAspectRatio: 'none' }, svg);
  const badge = (x, y, n) => {
    svgEl('circle', { cx: x, cy: y, r: 11, fill: '#ffffff', stroke: '#111111', 'stroke-width': 1.6 }, svg);
    svgText(svg, x, y, String(n), { anchor: 'middle', valign: 'middle', size: 12.5, weight: 700 });
  };
  marks.forEach((m, i) => badge(x0 + w * figToNumber(m.pos[0], 0) / 100, 2 + h * figToNumber(m.pos[1], 0) / 100, i + 1));
  let y = h + 2;
  if (infoLines) { svgText(svg, FIG_W / 2, y + 13, info, { anchor: 'middle', size: 10.5, maxWidth: FIG_W - 10 }); y += infoH; }
  y += shown.length ? 8 : 0;
  shown.forEach((m, i) => {
    const r = Math.floor(i / cols), x = (i % cols) * colW + 12;
    const cy = y + rowH.slice(0, r).reduce((a, b) => a + b, 0) + rowH[r] / 2;
    badge(x, cy, m.n);
    svgLabel(svg, x + 18, cy, figStr(m.label), { valign: 'middle', blank: !!m.blank, maxWidth: colW - 44, minWidth: colW - 50 });
  });
  return { height: y + rowH.reduce((a, b) => a + b, 0) + 4 };
}
let pcReady = false;

FIGURE_KINDS.picture = { label: 'Bild', render: renderPictureFigure };
['pic', 'pos', 'dim'].forEach(k => FIG_HIDDEN_KEYS.add(k));

/* ---------- Dialog: Datei öffnen → ausschneiden → Angaben ----------
   pcDlg { mode: 'create'|'lesson'|'editor', step: 'pick'|'crop'|'info', doc, page, canvas, sel, draft, editId } */
let pcDlg = null;

function pcOpen(mode, editId) {
  const p = editId ? pcGet(editId) : null;
  pcDlg = { mode, step: p ? 'info' : 'pick', editId: p ? p.id : '', doc: null, page: 1, sel: null,
    draft: p ? { ...p, marks: (p.marks || []).map(m => ({ ...m, pos: [...m.pos] })), url: pcUrl(p.id) } : null };
  openModal('pictureModal');
  pcRender();
  if (!pcReady) pcInit().then(() => { if (pcDlg && pcDlg.step === 'pick') pcRender(); });
}

function pcClose() {
  closeModal('pictureModal');
  if (pcDlg && pcDlg.doc && pcDlg.doc.close) pcDlg.doc.close();
  pcDlg = null;
  document.getElementById('pcBody').innerHTML = '';
}

/* Seiten einer Datei: { name, count, unit, size(n) → [w, h], draw(n, rect, scale) → canvas } */
async function pcReadFile(file) {
  const lower = (file.name || 'Foto').toLowerCase();
  const fromImages = async (urls, name, unit) => {
    const imgs = [];
    for (const u of urls) { try { imgs.push(await pcLoadImg(u)); } catch (e) { /* Format kennt der Browser nicht */ } }
    if (!imgs.length) return null;
    return {
      name, unit, count: imgs.length,
      size: async n => [imgs[n - 1].naturalWidth, imgs[n - 1].naturalHeight],
      draw: async (n, r, scale) => pcCanvas(r.w * scale, r.h * scale, (c, W, H) => c.drawImage(imgs[n - 1], r.x, r.y, r.w, r.h, 0, 0, W, H)),
      close: () => urls.forEach(u => u.startsWith('blob:') && URL.revokeObjectURL(u))
    };
  };
  if (lower.endsWith('.pdf')) {
    await ensurePdfJs();
    const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
    return {
      name: file.name, unit: 'Seite', count: pdf.numPages,
      size: async n => { const v = (await pdf.getPage(n)).getViewport({ scale: 1 }); return [v.width, v.height]; },
      draw: async (n, r, scale) => {
        const page = await pdf.getPage(n);
        const c = pcCanvas(r.w * scale, r.h * scale);
        const viewport = page.getViewport({ scale, offsetX: -r.x * scale, offsetY: -r.y * scale });
        await page.render({ canvasContext: c.getContext('2d'), viewport }).promise;
        return c;
      },
      close: () => pdf.destroy()
    };
  }
  if (lower.endsWith('.docx')) {
    await ensureMammoth();
    const urls = [];
    await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, {
      convertImage: mammoth.images.imgElement(img => img.read('base64').then(b64 => {
        if (/^image\/(png|jpe?g|gif|webp|bmp)$/.test(img.contentType)) urls.push(`data:${img.contentType};base64,${b64}`);
        return { src: '' };
      }))
    });
    const doc = await fromImages(urls, file.name, 'Bild');
    if (!doc) throw new Error('In dieser Word-Datei sind keine lesbaren Bilder.');
    return doc;
  }
  const doc = await fromImages([URL.createObjectURL(file)], file.name || 'Foto', 'Bild');
  if (!doc) throw new Error('Dieses Bildformat kann der Browser nicht öffnen. Bitte als JPG oder PNG versuchen.');
  return doc;
}

function pcLoadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Bild nicht lesbar'));
    img.src = src;
  });
}

function pcCanvas(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  if (paint) paint(g, c.width, c.height);
  return c;
}

/* JPEG, das sicher unter PC_MAX_CHARS bleibt */
function pcExport(canvas) {
  let c = canvas, q = 0.86;
  let url = c.toDataURL('image/jpeg', q);
  while (url.length > PC_MAX_CHARS && c.width > 200) {
    if (q > 0.62) q -= 0.08;
    else { const prev = c; c = pcCanvas(prev.width * 0.8, prev.height * 0.8, (g, W, H) => g.drawImage(prev, 0, 0, W, H)); }
    url = c.toDataURL('image/jpeg', q);
  }
  return { url, dim: [c.width, c.height] };
}

async function pcFileChosen(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file || !pcDlg) return;
  const dlg = pcDlg;
  pcStatus('⏳ Datei wird geöffnet …');
  try {
    const doc = await pcReadFile(file);
    if (pcDlg !== dlg) { doc.close(); return; }
    Object.assign(dlg, { doc, page: 1, sel: null, step: 'crop' });
    pcRender();
  } catch (e) {
    pcStatus('⚠️ Die Datei ließ sich nicht öffnen: ' + (e.message || e));
  }
}

function pcStatus(text) { const s = document.getElementById('pcStatus'); if (s) { s.textContent = text || ''; s.hidden = !text; } }

function pcRender() {
  const body = document.getElementById('pcBody');
  if (!pcDlg || !body) return;
  document.getElementById('pcTitle').textContent = pcDlg.editId ? 'Bild bearbeiten' : { pick: 'Bild übernehmen', crop: 'Bild ausschneiden', info: 'Angaben zum Bild' }[pcDlg.step];
  if (pcDlg.step === 'pick') body.innerHTML = pcPickHtml();
  if (pcDlg.step === 'crop') { body.innerHTML = pcCropHtml(); pcShowPage(); }
  if (pcDlg.step === 'info' && !body.querySelector('#pcInfo')) { body.innerHTML = pcInfoHtml(); pcRenderMarks(); }
}

function pcPickHtml() {
  const list = [...pcList()].reverse();
  const verb = pcDlg.mode === 'editor' ? 'ins Blatt setzen' : pcDlg.mode === 'create' && !crLessonMeta() ? 'für dieses Material nehmen' : 'für die Stunde nehmen';
  return `<p class="hint">Schneide eine Karikatur, ein Foto oder eine Zeichnung aus deinem Material aus. Das Bild geht nicht an die KI, sie liest nur deine Beschreibung.</p>
    <div class="pc-open">
      <label class="tp-btn tp-btn-petrol cr-file">📎 PDF, Word oder Bild öffnen<input type="file" id="pcFile" accept=".pdf,.docx,image/*" onchange="pcFileChosen(this)" /></label>
      <label class="tp-btn tp-btn-white cr-file">📷 Fotografieren<input type="file" accept="image/*" capture="environment" onchange="pcFileChosen(this)" /></label>
    </div>
    <div id="pcStatus" class="pc-status" role="status" hidden></div>
    ${list.length ? `<h3 class="tp-h">Meine Bilder</h3><div class="pc-grid">${list.map(p => `
      <div class="pc-card"><button type="button" class="pc-card-main" onclick="pcUse('${escapeHtml(p.id)}')" title="${verb}">
        ${pcUrl(p.id) ? `<img src="${pcUrl(p.id)}" alt="" />` : '<span class="pc-noimg">noch nicht auf diesem Gerät</span>'}<b>${escapeHtml(p.title)}</b></button>
        <div class="pc-card-tools"><button type="button" class="tp-link" onclick="pcOpen('${pcDlg.mode}', '${escapeHtml(p.id)}')">Bearbeiten</button>
        <button type="button" class="tp-link" onclick="pcDelete('${escapeHtml(p.id)}')">Löschen</button></div></div>`).join('')}</div>` : ''}`;
}

function pcCropHtml() {
  const d = pcDlg.doc;
  return `<div class="pc-nav">
      ${d.count > 1 ? `<button type="button" class="tp-btn tp-btn-white tp-btn-small" onclick="pcGoPage(-1)" aria-label="Zurück">‹</button>
      <label>${d.unit} <input id="pcPageNo" class="form-control" type="number" min="1" max="${d.count}" value="${pcDlg.page}" onchange="pcGoPage(0, this.value)" /> von ${d.count}</label>
      <button type="button" class="tp-btn tp-btn-white tp-btn-small" onclick="pcGoPage(1)" aria-label="Weiter">›</button>` : ''}
      <span class="hint">Ziehe einen Rahmen um das Bild.</span>
    </div>
    <div id="pcStatus" class="pc-status" role="status" hidden></div>
    <div class="pc-stagewrap"><div id="pcStage" class="pc-stage"><div id="pcSel" class="pc-sel" hidden></div></div></div>
    <div class="modal-footer"><button type="button" class="tp-btn tp-btn-plain" onclick="pcBackToPick()">Andere Datei</button>
      <button type="button" class="tp-btn tp-btn-white" onclick="pcCut(true)">Alles nehmen</button>
      <button type="button" class="tp-btn tp-btn-petrol" id="pcCutBtn" onclick="pcCut(false)" disabled>Ausschneiden</button></div>`;
}

function pcBackToPick() {
  if (pcDlg.doc) pcDlg.doc.close();
  Object.assign(pcDlg, { doc: null, step: 'pick', sel: null });
  pcRender();
}

function pcGoPage(delta, value) {
  const n = Math.min(pcDlg.doc.count, Math.max(1, value !== undefined ? parseInt(value, 10) || 1 : pcDlg.page + delta));
  document.getElementById('pcPageNo').value = n;
  if (n === pcDlg.page) return;
  pcDlg.page = n;
  pcShowPage();
}

async function pcShowPage() {
  const dlg = pcDlg, n = dlg.page;
  dlg.sel = null;
  pcDrawSel();
  const stage = document.getElementById('pcStage');
  try {
    const [w, h] = await dlg.doc.size(n);
    const canvas = await dlg.doc.draw(n, { x: 0, y: 0, w, h }, Math.min(1600 / Math.max(w, h), 4));
    if (pcDlg !== dlg || dlg.page !== n || !stage.isConnected) return;
    stage.querySelector('canvas')?.remove();
    stage.prepend(canvas);
    pcBindStage(stage);
  } catch (e) { pcStatus('⚠️ Diese Seite lässt sich nicht anzeigen: ' + (e.message || e)); }
}

/* Rahmen ziehen mit Maus, Stift oder Finger; Auswahl in Anteilen 0–1 der Seite */
function pcBindStage(stage) {
  let from = null;
  const at = e => {
    const r = stage.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  stage.onpointerdown = e => { e.preventDefault(); stage.setPointerCapture(e.pointerId); from = at(e); pcDlg.sel = null; pcDrawSel(); };
  stage.onpointermove = e => {
    if (!from) return;
    const to = at(e);
    pcDlg.sel = { x: Math.min(from[0], to[0]), y: Math.min(from[1], to[1]), w: Math.abs(to[0] - from[0]), h: Math.abs(to[1] - from[1]) };
    pcDrawSel();
  };
  stage.onpointerup = stage.onpointercancel = () => {
    from = null;
    if (pcDlg.sel && (pcDlg.sel.w < 0.02 || pcDlg.sel.h < 0.02)) pcDlg.sel = null;   // nur getippt
    pcDrawSel();
  };
}

function pcDrawSel() {
  const box = document.getElementById('pcSel'), btn = document.getElementById('pcCutBtn'), s = pcDlg.sel;
  if (!box) return;
  box.hidden = !s;
  if (btn) btn.disabled = !s;
  if (s) Object.assign(box.style, { left: s.x * 100 + '%', top: s.y * 100 + '%', width: s.w * 100 + '%', height: s.h * 100 + '%' });
}

async function pcCut(whole) {
  const dlg = pcDlg, s = whole ? { x: 0, y: 0, w: 1, h: 1 } : dlg.sel;
  if (!s) return;
  pcStatus('⏳ Wird ausgeschnitten …');
  try {
    const [W, H] = await dlg.doc.size(dlg.page);
    const rect = { x: s.x * W, y: s.y * H, w: s.w * W, h: s.h * H };
    const pdf = dlg.doc.unit === 'Seite';
    const scale = Math.min(PC_MAX_EDGE / Math.max(rect.w, rect.h), pdf ? 6 : 1);   // Fotos nie vergrößern
    const { url, dim } = pcExport(await dlg.doc.draw(dlg.page, rect, scale));
    if (pcDlg !== dlg) return;
    const name = dlg.doc.name.replace(/\.(pdf|docx|jpe?g|png|webp|heic|heif)$/i, '');
    dlg.draft = { title: '', source: name + (pdf ? `, S. ${dlg.page}` : ''), desc: '', marks: [], url, dim };
    dlg.step = 'info';
    document.getElementById('pcBody').innerHTML = '';
    pcRender();
  } catch (e) { pcStatus('⚠️ Das Ausschneiden hat nicht geklappt: ' + (e.message || e)); }
}

function pcInfoHtml() {
  const d = pcDlg.draft;
  return `<div id="pcInfo" class="pc-info">
    <div><div id="pcMarkStage" class="pc-mark-stage" onclick="pcAddMark(event)">${d.url ? `<img src="${d.url}" alt="Ausschnitt" />` : '<span class="pc-noimg">Bild noch nicht auf diesem Gerät</span>'}<div id="pcMarks"></div></div>
      <div class="hint">Tippe ins Bild, um Nummern zum Beschriften zu setzen.</div></div>
    <div>
      <div class="form-group"><label for="pcInTitle">Titel</label><input id="pcInTitle" class="form-control" maxlength="120" value="${escapeHtml(d.title)}" placeholder="z. B. Der Lotse geht von Bord" oninput="pcDlg.draft.title = this.value" /></div>
      <div class="form-group"><label for="pcInSource">Quelle (steht unter dem Bild)</label><input id="pcInSource" class="form-control" maxlength="200" value="${escapeHtml(d.source)}" placeholder="Zeichner, Buch, Verlag, Jahr, Seite" oninput="pcDlg.draft.source = this.value" /></div>
      <div class="form-group"><label for="pcInDesc">Was ist zu sehen?</label><textarea id="pcInDesc" class="form-control" rows="4" maxlength="800" placeholder="Personen, Handlung, Symbole. Je genauer, desto besser die Aufgaben." oninput="pcDlg.draft.desc = this.value">${escapeHtml(d.desc)}</textarea>
        <div class="hint">Nur dieser Text, Titel, Quelle und Nummern gehen an die KI, nicht das Bild.</div></div>
      <div id="pcMarkList"></div>
      <div class="hint">Abbildungen aus Schulbüchern: höchstens 15 % des Werks und 20 Seiten je Klasse und Schuljahr, immer mit Quelle.</div>
    </div></div>
    <div id="pcStatus" class="pc-status" role="status" hidden></div>
    <div class="modal-footer"><button type="button" class="tp-btn tp-btn-plain" onclick="pcClose()">Abbrechen</button>
      <button type="button" class="tp-btn tp-btn-petrol" id="pcSaveBtn" onclick="pcSave()">${pcDlg.editId ? 'Speichern' : pcDlg.mode === 'editor' ? 'Ins Blatt setzen' : 'Übernehmen'}</button></div>`;
}

function pcAddMark(e) {
  const d = pcDlg.draft;
  const img = e.currentTarget.querySelector('img');
  if (!img || e.target.closest('.pc-mark')) return;
  if (d.marks.length >= PC_MAX_MARKS) return showToast(`Höchstens ${PC_MAX_MARKS} Nummern je Bild.`);
  const r = img.getBoundingClientRect();
  const pct = (v, size) => Math.round(Math.min(98, Math.max(2, v / size * 100)) * 10) / 10;
  d.marks.push({ label: '', pos: [pct(e.clientX - r.left, r.width), pct(e.clientY - r.top, r.height)] });
  pcRenderMarks();
  document.querySelector('#pcMarkList .pc-mark-row:last-child input')?.focus();
}

function pcRemoveMark(i) { pcDlg.draft.marks.splice(i, 1); pcRenderMarks(); }

function pcRenderMarks() {
  const marks = pcDlg.draft.marks;
  document.getElementById('pcMarks').innerHTML = marks.map((m, i) => `<span class="pc-mark" style="left:${Number(m.pos[0])}%;top:${Number(m.pos[1])}%">${i + 1}</span>`).join('');
  document.getElementById('pcMarkList').innerHTML = marks.map((m, i) => `<div class="pc-mark-row"><b>${i + 1}</b>
    <input class="form-control" maxlength="60" value="${escapeHtml(m.label)}" placeholder="Lösung zu Nummer ${i + 1}" aria-label="Lösung zu Nummer ${i + 1}" oninput="pcDlg.draft.marks[${i}].label = this.value" />
    <button type="button" class="tp-link" onclick="pcRemoveMark(${i})" aria-label="Nummer ${i + 1} entfernen">✕</button></div>`).join('');
}

async function pcSave() {
  const dlg = pcDlg, d = dlg.draft;
  const title = d.title.trim(), desc = d.desc.trim();
  if (!title) return pcStatus('Bitte einen Titel eintragen.');
  if (!desc && dlg.mode !== 'editor') return pcStatus('Bitte kurz beschreiben, was zu sehen ist. Sonst weiß die KI nicht, worum es geht.');
  const meta = { title, source: d.source.trim(), desc, dim: d.dim, marks: d.marks.map(m => ({ label: m.label.trim(), pos: m.pos })) };
  document.getElementById('pcSaveBtn').disabled = true;
  if (dlg.editId) {
    const p = pcGet(dlg.editId);
    if (p) Object.assign(p, meta);
    commitChange();
    pcClose();
    pcRefreshLists();
    return flashSaved();
  }
  const id = uid('pic');
  const stored = await pcStore({ id, url: d.url, up: '' });
  pcList().push({ id, ...meta, createdAt: Date.now() });
  commitChange();
  if (!stored) showToast('⚠️ Der Browser konnte das Bild nicht dauerhaft speichern. Nach dem Schließen der Seite fehlt es.');
  pcUse(id);
}

/* Vorhandenes oder neues Bild verwenden: an die Stunde bzw. den Auftrag hängen oder in die angetippte Aufgabe setzen */
function pcUse(id) {
  const mode = pcDlg.mode, p = pcGet(id);
  if (!p) return;
  if (mode === 'editor') {
    const bodies = document.querySelectorAll('#wsBlocksContainer .ws-block:not(.ws-deco):not(.ws-selfcheck) .ws-block-body');
    const body = (edCurBlock && edCurBlock.isConnected && edCurBlock.querySelector('.ws-block-body')) || bodies[bodies.length - 1];
    if (!body) return showToast('Bitte zuerst eine Aufgabe anlegen.');
    const el = createFigureElement({ kind: 'picture', size: 'medium', caption: '', spec: pcSpec(p) });
    body.insertBefore(el, body.querySelector('.ws-fox-tip') || body.querySelector('.writing-lines-wrap'));
    refreshFigureWarnings(body);
    edTouched();
    return pcClose();
  }
  const les = mode === 'lesson' ? editingLessonDraft : crEnsureLesson() || crLoose;
  if (!Array.isArray(les.pictures)) les.pictures = [];
  if (!les.pictures.some(x => x.id === id)) les.pictures.push({ id });
  if (mode === 'create') commitChange();
  pcClose();
  pcRefreshLists();
}

function pcRefreshLists() {
  if (document.getElementById('lessonModal')?.classList.contains('open')) renderLessonAttachments();
  if (document.getElementById('aiAssistantModal')?.classList.contains('open')) crRenderLessonBox();
}

function pcUnlink(mode, id) {
  if (mode === 'create') crLoose.pictures = crLoose.pictures.filter(x => x.id !== id);
  const les = mode === 'lesson' ? editingLessonDraft : crLesson();
  if (les) les.pictures = (les.pictures || []).filter(x => x.id !== id);
  if (les && mode === 'create') commitChange();
  pcRefreshLists();
}

async function pcDelete(id) {
  const p = pcGet(id);
  if (!p || !confirm(`„${p.title}“ endgültig löschen? Auf allen Blättern, die das Bild verwenden, fehlt es dann.`)) return;
  state.pictures = pcList().filter(x => x.id !== id);
  state.lessons.forEach(l => { if (l.pictures) l.pictures = l.pictures.filter(x => x.id !== id); });
  crLoose.pictures = crLoose.pictures.filter(x => x.id !== id);
  pcMem.delete(id);
  try { localStorage.setItem(PC_DELETED_KEY, JSON.stringify([...pcDeletedIds(), id])); } catch (e) {}
  commitChange();
  pcRender();
  pcRefreshLists();
  try { await pcDb('readwrite', s => s.delete(id)); } catch (e) {}
}

/* Kacheln im Stunden-Dialog bzw. Chips beim Erstellen */
function pcTilesHtml(les) {
  return pcOfLesson(les).map(p => `<div class="ls-tile"><button type="button" class="ls-tile-main" onclick="pcOpen('lesson', '${escapeHtml(p.id)}')" title="Angaben bearbeiten">
      <span class="ls-tile-ic">${pcUrl(p.id) ? `<img class="pc-mini" src="${pcUrl(p.id)}" alt="" />` : '🖼'}</span><span><b>${escapeHtml(p.title)}</b><small>Bild fürs Blatt</small></span></button>
      <button type="button" class="ls-tile-x" onclick="pcUnlink('lesson', '${escapeHtml(p.id)}')" aria-label="Entfernen">✕</button></div>`).join('') +
    `<button type="button" class="ls-tile ls-tile-add pc-add" onclick="pcOpen('lesson')"><span class="ls-tile-ic">🖼</span><span><b>Bild fürs Blatt</b><small>Karikatur, Foto, Zeichnung</small></span></button>`;
}

function pcChipsHtml(les) {
  return pcOfLesson(les).map(p => `<span class="cr-att">🖼 <button type="button" class="pc-chip" onclick="pcOpen('create', '${escapeHtml(p.id)}')">${escapeHtml(p.title)}</button><button type="button" onclick="pcUnlink('create', '${escapeHtml(p.id)}')" aria-label="${escapeHtml(p.title)} entfernen">✕</button></span>`).join('') +
    `<button type="button" class="tp-btn tp-btn-white tp-btn-small" onclick="pcOpen('create')">🖼 Bild fürs Blatt</button>`;
}
