/* =========================================================
   MATERIAL (library.js): Bibliothek mit Vorschaubildern, Filtern (Kurs, Art), Suche (Thema, Titel) und
   den ungespeicherten Entwürfen als eigene Zeile oben; „+ Erstellen“ öffnet den 3-Schritt-Assistenten (studio.js).
   Die bisherige Wochenansicht (#mtWeek, planner.js) ist über den Umschalter „Woche“ erreichbar.
   Alles wird lokal aus den Stunden gelesen (generatedMaterials), nichts Neues gespeichert. Wird nach studio.js geladen.
   ========================================================= */

let mtMode = 'lib';                       // lib | week (nur im Speicher)
let mtFilter = { course: '', kind: '', q: '' };
let mtLimit = 40;

const MT_KINDS = [
  { id: '', name: 'Alle' },
  { id: 'worksheet', name: 'Arbeitsblätter' },
  { id: 'quicktest', name: 'Kurztests' },
  { id: 'exam', name: 'Klassenarbeiten' },
  { id: 'vocab', name: 'Vokabellisten' },
  { id: 'cards', name: 'Merkkarten' },
  { id: 'board', name: 'Tafelbilder' },
  { id: 'lessonplan', name: 'Stundenmaterial' }
];

function mtKindOf(mat) {
  if (mat.kind && mat.kind !== 'versions') return mat.kind;
  return 'worksheet';
}

/* Alle gespeicherten Materialien, neueste Stunde zuerst */
function mtItems() {
  const out = [];
  (state.lessons || []).forEach(les => {
    const course = state.courses.find(c => c.id === les.courseId);
    if (!course) return;
    (les.generatedMaterials || []).forEach(mat => out.push({ les, mat, course, kind: mtKindOf(mat) }));
  });
  out.sort((a, b) => (b.les.date || '').localeCompare(a.les.date || '') || String(b.mat.createdAt || '').localeCompare(String(a.mat.createdAt || '')));
  return out;
}

function mtMatches(it) {
  if (mtFilter.course && it.course.id !== mtFilter.course) return false;
  if (mtFilter.kind && it.kind !== mtFilter.kind) return false;
  const q = mtFilter.q.trim().toLowerCase();
  if (!q) return true;
  return [it.mat.title, it.les.topic, it.course.name, it.mat.summary, it.les.tags].some(x => String(x || '').toLowerCase().includes(q));
}

/* Vorschaubild: verkleinerte Druckkopie des Schülerblatts (ohne IDs, ohne Bedienelemente) */
function mtThumbHtml(mat) {
  let html = mat.html || (mat.variants && mat.variants[0] && mat.variants[0].html) || '';
  if (!html && mat.kind === 'lessonplan') {
    const m = (mat.plan && mat.plan.materials || []).find(x => x.html);
    if (m) html = m.html;
  }
  if (!html) return '';
  try {
    const sheet = wdSheetCopy(html, { className: 'a4-sheet ws-fs-m', solutions: false, points: true, selfCheck: true, theme: true });
    sheet.classList.remove('print-measure', 'wd-sheet');
    sheet.classList.add('mt-mini');
    sheet.querySelectorAll('.no-print, .ws-block-controls, figure svg').forEach(el => el.remove());
    if (sheet.querySelector('.tb-canvas')) sheet.classList.add('mt-mini-board');
    return sheet.outerHTML;
  } catch (e) {
    return '';
  }
}

function mtWhen(iso) {
  if (!iso) return '';
  const d = parseISODate(iso);
  return `${TD_DAY_SHORT[d.getDay()]} ${formatGermanDate(iso).slice(0, 6)}`;
}

function mtSetMode(mode) {
  mtMode = mode === 'week' ? 'week' : 'lib';
  renderLibrary();
  if (mtMode === 'week') renderPlanner();
}

function renderLibrary() {
  const root = document.getElementById('mtRoot');
  const week = document.getElementById('mtWeek');
  if (!root || !week || !state) return;
  document.querySelectorAll('.mt-seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === mtMode));
  root.style.display = mtMode === 'lib' ? '' : 'none';
  week.style.display = mtMode === 'week' ? '' : 'none';
  root.closest('.mt-page')?.classList.toggle('mt-week-on', mtMode === 'week');
  if (typeof tdView !== 'undefined' && tdView === 'planner') tdSetTop('', mtMode === 'lib' ? 'Material' : 'Woche');
  if (mtMode !== 'lib') return;
  if (mtFilter.course && !state.courses.some(c => c.id === mtFilter.course)) mtFilter.course = '';

  const all = mtItems();
  const list = all.filter(mtMatches);
  const drafts = typeof liveDrafts === 'function' ? liveDrafts().filter(d => !mtFilter.course || d.courseId === mtFilter.course) : [];

  const courseOpts = `<option value="">Alle Kurse</option>` + state.courses.map(c => `<option value="${c.id}"${c.id === mtFilter.course ? ' selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
  const counts = {};
  all.filter(it => !mtFilter.course || it.course.id === mtFilter.course).forEach(it => { counts[it.kind] = (counts[it.kind] || 0) + 1; });
  const kindChips = MT_KINDS.filter(k => !k.id || counts[k.id] || mtFilter.kind === k.id).map(k =>
    `<button class="mt-chip${mtFilter.kind === k.id ? ' on' : ''}" onclick="mtSetKind('${k.id}')">${escapeHtml(k.name)}${k.id && counts[k.id] ? `<em>${counts[k.id]}</em>` : ''}</button>`).join('');

  const draftRow = drafts.length ? `
    <section class="mt-drafts">
      <div class="mt-sec-h"><h2 class="tp-h">Entwürfe</h2><span class="tp-meta">Noch an keiner Stunde, automatisch gesichert (14 Tage, alle Geräte)</span></div>
      <div class="mt-draft-row">${drafts.map(d => {
        const course = state.courses.find(c => c.id === d.courseId);
        return `<div class="tp-card mt-draft">
          <span class="mt-draft-ic">${crIcon(d.kind === 'board' ? 'board' : d.kind === 'lessonplan' ? 'cal' : 'file')}</span>
          <span class="mt-draft-t"><b>${escapeHtml(d.title || 'KI-Material')}</b><small>${escapeHtml([DRAFT_KIND_NAMES[d.kind] || 'Material', course ? course.name : ''].filter(Boolean).join(' · '))} · ${escapeHtml(new Date(d.updatedAt).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }))}</small></span>
          <span class="mt-draft-a">
            <button class="tp-btn tp-btn-plain tp-btn-small" onclick="openDraft('${d.id}')">Öffnen</button>
            <button class="tp-link" onclick="saveDraftToLesson('${d.id}')" title="An die Stunde des Auftrags bzw. die letzte Stunde des Kurses">An Stunde</button>
          </span></div>`;
      }).join('')}</div>
    </section>` : '';

  const shown = list.slice(0, mtLimit);
  const rows = shown.map(it => {
    const thumb = mtThumbHtml(it.mat);
    const nVer = (it.mat.versions || []).length ? it.mat.versions.length + 1 : (it.mat.variants || []).length > 1 ? it.mat.variants.length : 0;
    return `<article class="tp-card mt-item" style="--c:${tdCourseColor(it.course)}">
      <button class="mt-open" onclick="mtOpen('${it.les.id}', '${escapeHtml(it.mat.id)}')" aria-label="${escapeHtml(it.mat.title || 'Material')} öffnen">
        <span class="mt-thumb">${thumb || `<span class="mt-thumb-ic">${crIcon(it.kind === 'board' ? 'board' : it.kind === 'lessonplan' ? 'cal' : 'file')}</span>`}</span>
        <span class="mt-item-t">
          <span class="mt-kind">${escapeHtml(tdMatKindName(it.kind))}${nVer ? ` · ${nVer} ${it.mat.versions ? 'Fassungen' : 'Versionen'}` : ''}</span>
          <b>${escapeHtml(it.mat.title || 'Material')}</b>
          <small>${escapeHtml(it.course.name)} · ${escapeHtml(mtWhen(it.les.date))}${it.les.topic ? ' · ' + escapeHtml(it.les.topic) : ''}</small>
        </span>
      </button>
      <span class="mt-item-a">
        <button class="tp-btn tp-btn-plain tp-btn-small" onclick="exportStoredWorksheet('${it.les.id}', '${escapeHtml(it.mat.id)}')" title="Als Word-Datei">Word</button>
        <button class="tp-btn tp-btn-plain tp-btn-small tp-btn-square" onclick="openLessonModal('${it.les.id}')" title="Zur Stunde">${crIcon('cal')}</button>
      </span>
    </article>`;
  }).join('');

  const empty = !all.length
    ? `<section class="tp-card mt-empty"><h2 class="tp-h">Noch kein Material</h2><p class="tp-meta">Erstelle dein erstes Arbeitsblatt, einen Kurztest oder ein Tafelbild. Es landet an der Stunde und hier in der Bibliothek.</p>
        <button class="tp-btn tp-btn-fox" onclick="mtCreate()">${crIcon('plus')} Erstellen</button></section>`
    : !list.length ? `<p class="tp-empty">Nichts gefunden. Filter oder Suche ändern.</p>` : '';

  root.innerHTML = `
    <div class="mt-bar">
      <label class="mt-search">${crIcon('search')}<input id="mtSearch" type="search" placeholder="Thema oder Titel suchen" value="${escapeHtml(mtFilter.q)}" oninput="mtSetQuery(this.value)" /></label>
      <select id="mtCourse" class="mt-select" onchange="mtSetCourse(this.value)" aria-label="Kurs">${courseOpts}</select>
      <span class="tp-sp"></span>
      <button class="tp-btn tp-btn-fox mt-create" onclick="mtCreate()">${crIcon('plus')} Erstellen</button>
    </div>
    <div class="mt-chips">${kindChips}</div>
    ${draftRow}
    <section class="mt-list-sec">
      ${all.length ? `<div class="mt-sec-h"><h2 class="tp-h">Gespeichert</h2><span class="tp-meta">${list.length} ${list.length === 1 ? 'Material' : 'Materialien'}</span></div>` : ''}
      <div class="mt-list">${rows}</div>
      ${empty}
      ${list.length > shown.length ? `<button class="tp-btn tp-btn-plain mt-moreb" onclick="mtLimit += 40; renderLibrary()">Mehr anzeigen (${list.length - shown.length})</button>` : ''}
    </section>`;
}

let mtQueryTimer = null;
function mtSetQuery(v) {
  mtFilter.q = v;
  clearTimeout(mtQueryTimer);
  mtQueryTimer = setTimeout(() => {
    const pos = document.getElementById('mtSearch')?.selectionStart;
    renderLibrary();
    const inp = document.getElementById('mtSearch');
    if (inp) { inp.focus(); if (pos !== undefined && pos !== null) inp.setSelectionRange(pos, pos); }
  }, 180);
}
function mtSetCourse(id) { mtFilter.course = id; mtLimit = 40; renderLibrary(); }
function mtSetKind(id) { mtFilter.kind = id; mtLimit = 40; renderLibrary(); }

function mtCreate() {
  openAiAssistantModal(mtFilter.course || null, null);
}

/* Gespeichertes Material direkt im Editor öffnen (wie aus dem Stunden-Dialog) */
function mtOpen(lessonId, matId) {
  const les = state.lessons.find(l => l.id === lessonId);
  const mat = les && (les.generatedMaterials || []).find(m => m.id === matId);
  if (!mat) return showToast('Material nicht gefunden.');
  if (!closeWsVersions()) return;
  openAiAssistantModal(les.courseId, les.id);
  if (!openMaterialInEditor(mat, les.id)) return;
  draftNewSession({ baseline: true });
  edSyncChrome();
}

