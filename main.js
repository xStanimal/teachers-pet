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

function exportJSONBackup() {
  // Förderhinweise liegen nur lokal (support.js) und kommen nur in diese Datei, damit man sie mitnehmen kann
  const support = supportBackupPayload();
  const data = support ? { ...state, supportLocal: support } : state;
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
      state = { ...state, ...imported };
      ensureStateCollections();
      if (localSaveLock === 'broken') localSaveLock = '';   // Sicherung ersetzt den unlesbaren Stand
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

function openModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function showToast(msg) {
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

loadLocalState();
renderAll();
showLocalLoadProblem();
initSupabase();
