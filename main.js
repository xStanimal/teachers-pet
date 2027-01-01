/* Sync-Dialog, Sicherungen, kleine Helfer und der Start der App (loadLocalState, renderAll, initSupabase).
   Wird nach editor.js und vor lessonplan.js geladen. */

/* =========================================================
   SYNC MODAL, BACKUPS & HELPERS
   ========================================================= */
/* Hinweis nach dem Start, wenn der gespeicherte Stand nicht lesbar war (loadLocalState) */
function showLocalLoadProblem() {
  if (localSaveLock) reportLocalSaveFailure({ lockText: LOCAL_LOCK_TEXT[localSaveLock] });
  else if (localLoadProblem === 'rescued') {
    showToast('⚠️ Die gespeicherten Daten ließen sich nicht lesen. Eine Kopie bleibt im Browser erhalten. Bitte eine Sicherung importieren oder aus der Cloud laden.');
  }
}

function openSyncModal() {
  updateCloudModalUI();
  renderSnapshotsList();
  openModal('syncModal');
}

async function exportJSONBackup() {
  // Förderhinweise liegen nur lokal (support.js) und kommen nur in diese Datei, damit man sie mitnehmen kann
  const support = supportBackupPayload();
  const pictures = await pcBackupPayload();   // Bilddaten liegen nicht im state (pictures.js)
  const data = { ...state, ...(support && { supportLocal: support }), ...(pictures && { picturesLocal: pictures }) };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  downloadBlob(blob, 'teachers-pet_komplett_backup.json');
}

function importJSONBackup(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const parsed = JSON.parse(e.target.result);
      if (stateIsFromNewerApp(parsed)) return showToast('Diese Sicherung stammt aus einer neueren Fassung der App. Bitte die Seite neu laden und noch einmal importieren.');
      const imported = migrateState(parsed);
      if (!imported || !Array.isArray(imported.courses)) throw new Error();
      // Förderhinweise nie in den state (sonst gingen sie in den Cloud-Sync), sondern in den lokalen Speicher
      const support = imported.supportLocal;
      delete imported.supportLocal;
      const pictures = imported.picturesLocal;
      delete imported.picturesLocal;
      state = { ...state, ...imported };
      ensureStateCollections();
      if (localSaveLock === 'broken') localSaveLock = '';   // Sicherung ersetzt den unlesbaren Stand
      pcRestoreFromBackup(pictures);
      const nSupport = restoreSupportFromBackup(support);
      commitChange(true);
      renderAll();
      closeModal('syncModal');
      showToast('Backup geladen & synchronisiert.' + (nSupport ? ` Förderhinweise für ${nSupport} Schüler nur auf diesem Gerät übernommen.` : ''));
    } catch (err) {
      showToast('Ungültige Backup-Datei.');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function renderSnapshotsList() {
  const container = document.getElementById('snapshotsList');
  let snaps = [];
  try { snaps = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]'); } catch (e) {}
  if (snaps.length === 0) {
    container.innerHTML = '<p class="hint">Noch keine lokalen Wiederherstellungspunkte vorhanden.</p>';
    return;
  }
  container.innerHTML = snaps.map((s, idx) => `
    <div class="snapshot-item">
      <span>🕒 ${escapeHtml(s.label)}</span>
      <button class="btn btn-sm" onclick="restoreSnapshot(${idx})">Wiederherstellen</button>
    </div>
  `).join('');
}

function restoreSnapshot(index) {
  if (!confirm('Diesen Wiederherstellungspunkt laden?')) return;
  try {
    const snaps = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]');
    if (snaps[index]) {
      const drafts = state.drafts;   // Entwürfe stehen nicht in den Punkten (drafts.js), die aktuellen bleiben
      const restored = migrateState(JSON.parse(snaps[index].data));
      if (!restored) throw new Error('Punkt unlesbar');
      // Bilder bleiben, auch wenn sie erst nach dem Punkt dazukamen
      restored.pictures = [...pcList().filter(p => !(restored.pictures || []).some(x => x.id === p.id)), ...(restored.pictures || [])];
      state = restored;
      if (!Array.isArray(state.drafts) || !state.drafts.length) state.drafts = drafts;
      if (localSaveLock === 'broken') localSaveLock = '';
      ensureStateCollections();
      commitChange(true);
      renderAll();
      closeModal('syncModal');
      showToast('Wiederherstellungspunkt aktiv.');
    }
  } catch (e) {}
}

function exportCourseCSV() {
  const course = getActiveCourse();
  const orderedAss = [];
  course.categories.forEach(cat => {
    course.assessments.filter(a => a.categoryId === cat.id).forEach(a => orderedAss.push(a));
  });

  const headers = [
    'Name', 'Stammklasse',
    ...orderedAss.map(a => `${a.title} (Gew. ${a.weight}x)`),
    ...course.categories.map(c => `Schnitt ${c.name} (${c.weight}%)`),
    'Gesamtnote'
  ];

  const rows = course.students.map(stu => {
    const res = computeStudentResults(course, stu);
    return [
      stu.name, stu.subClass || '',
      ...orderedAss.map(a => stu.grades[a.id] || ''),
      ...course.categories.map(c => formatGrade(res.catAverages[c.id], course.scale)),
      formatGrade(res.total, course.scale)
    ];
  });

  const csvContent = '\uFEFF' + [headers, ...rows]
    .map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(';'))
    .join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${safeFileName(course.name)}_Noten.csv`);
}

/* Datei herunterladen (Backup, CSV, Word, Vorlagen): Link kurz einhängen, Adresse erst später freigeben,
   sonst bricht mancher Browser den Download ab. */
function safeFileName(name) {
  return String(name || 'Datei').replace(/[^a-z0-9äöüß_-]/gi, '_');
}

/* Name der PDF-Datei: Der Browser schlägt beim Drucken document.title als Dateinamen vor („… .pdf“).
   Deshalb für die Dauer des Drucks den Namen des Materials setzen, danach den alten Titel zurück. Punkte und
   Zeichen wie / : ? fliegen raus: Wer den Namen im Speichern-Dialog ändert, bekommt sonst leicht „Kl. 7“ als
   Endung „. 7“ statt „.pdf“, und die Datei öffnet nicht mehr als PDF. */
function pdfFileTitle(name) {
  return String(name || '').replace(/[\\/:*?"<>|.\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100) || 'Material';
}

let printTitleKeep = null;
function setPrintTitle(name) {
  if (printTitleKeep === null) printTitleKeep = document.title;
  document.title = pdfFileTitle(name);
  const done = () => {
    window.removeEventListener('afterprint', done);
    if (printTitleKeep !== null) { document.title = printTitleKeep; printTitleKeep = null; }
  };
  window.addEventListener('afterprint', done);
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* Bildlauf beim Neuzeichnen per innerHTML erhalten: merkt sich die Position der Seite und aller
   inneren Listen (je Selektor in Dokument-Reihenfolge) und gibt eine Funktion zurück, die sie wiederherstellt.
   Sonst springt z. B. die Schülerliste im Cockpit nach jedem Tipp wieder nach oben. */
function keepScroll(root, selectors = []) {
  const winX = window.scrollX, winY = window.scrollY;
  const saved = root ? selectors.map(sel => [...root.querySelectorAll(sel)].map(el => [el.scrollTop, el.scrollLeft])) : [];
  return () => {
    if (root) selectors.forEach((sel, i) => {
      const els = root.querySelectorAll(sel);
      saved[i].forEach(([top, left], j) => { const el = els[j]; if (el) { el.scrollTop = top; el.scrollLeft = left; } });
    });
    if (window.scrollX !== winX || window.scrollY !== winY) window.scrollTo(winX, winY);
  };
}
function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

/* Reine Speicher-Bestätigungen („… gespeichert.“) zeigen nur ein kurzes Häkchen statt einer Textmeldung.
   Meldungen mit Hinweis (fehlt, nicht, ⚠️, Anleitung danach) bleiben Text. */
const SAVE_ONLY_RE = /(gespeichert|aktualisiert|gesichert)(\s+und als gehalten markiert)?[.!]?$/i;
function isSaveOnlyMessage(msg) {
  const m = String(msg || '').trim();
  return m.length < 160 && !/⚠️|❌|fehlt|nicht|Fehler/i.test(m) && SAVE_ONLY_RE.test(m);
}
function flashSaved(msg) {
  const live = document.getElementById('savedLive');
  if (live) live.textContent = String(msg || 'Gespeichert');
  const pill = document.getElementById('syncStatusPill');
  const modalOpen = !!document.querySelector('.modal-backdrop.open');
  const pillVisible = pill && !modalOpen && pill.offsetParent !== null && pill.getBoundingClientRect().width > 0;
  const el = pillVisible ? pill : document.getElementById('savedFlash');
  if (!el) return;
  el.dataset.savedMsg = String(msg || '');
  if (pillVisible) pill.title = `${String(msg || 'Gespeichert')} – klicken für sofortigen Cloud-Abgleich`;
  el.classList.remove('just-saved');
  void el.offsetWidth;   // Animation neu starten
  el.classList.add('just-saved');
  clearTimeout(el._savedTimer);
  el._savedTimer = setTimeout(() => el.classList.remove('just-saved'), 1600);
}

function showToast(msg) {
  if (isSaveOnlyMessage(msg)) return flashSaved(msg);
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 3000);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* Passwortmanager nur beim Cloud-Login: normale Felder ohne eigenes autocomplete bekommen „off“ */
function noAutofill(el) {
  if (!el || el.tagName !== 'INPUT' || el.hasAttribute('autocomplete')) return;
  const type = (el.getAttribute('type') || 'text').toLowerCase();
  if (['text', 'search', 'number', 'tel', 'url', 'email', ''].includes(type)) el.setAttribute('autocomplete', 'off');
}
document.querySelectorAll('input').forEach(noAutofill);
document.addEventListener('focusin', ev => noAutofill(ev.target), true);

loadLocalState();
renderAll();
showLocalLoadProblem();
pcInit().then(() => { pcReady = true; pcRedraw(); });   // Bilder der Lehrkraft (pictures.js)
initSupabase();
