/* =========================================================
   ENTWÜRFE: KI-Material automatisch sichern (drafts.js)
   ---------------------------------------------------------
   Jedes KI-Ergebnis im Editor (Arbeitsblatt, Kurztest, Klassenarbeit, Verlaufsplan, Vokabelliste, Merkkarten,
   Tafelbild, Fassungen) wird ohne Zutun als Entwurf gesichert, ebenso spätere Änderungen. Wer an der Stunde
   speichert, räumt den Entwurf ab. Entwürfe liegen in state.drafts: lokal und über den normalen, Ende-zu-Ende
   verschlüsselten Cloud-Sync auf allen Geräten. Damit das wenig Platz braucht:
   - gespeichert wird derselbe Eintrag wie an der Stunde (Grafiken ohne SVG, Fotos nie), gzip-komprimiert,
   - höchstens DRAFT_MAX Entwürfe, höchstens DRAFT_MAX_DAYS Tage, zusammen höchstens DRAFT_MAX_CHARS Zeichen,
   - nicht in den Wiederherstellungspunkten.
   Entwürfe enthalten nur, was auch gespeichertes Material enthält: keine Noten, Schülerlisten oder Förderhinweise
   (Förderfassungen tragen wie gespeichert nur die Maßnahmen).
   ========================================================= */
const DRAFT_MAX = 25;
const DRAFT_MAX_DAYS = 14;
const DRAFT_MAX_CHARS = 1500000;     // ≈ 3 MB im Browser, gzip macht ein Blatt meist 5–8× kleiner
const DRAFT_DEBOUNCE_MS = 3000;

let draftSession = { id: null, armed: false, baseline: '' };
let draftTimer = null;
let draftSaving = 0;                 // laufende Sicherungen (Komprimieren ist asynchron)
let draftUserTouch = 0;              // letzte Eingabe/Klick im Editor

function stateDrafts() {
  if (!Array.isArray(state.drafts)) state.drafts = [];
  return state.drafts;
}

/* Abgelaufene ausblenden (gelöscht wird erst beim nächsten Sichern, damit der Start nichts am Stand ändert) */
function liveDrafts() {
  const min = Date.now() - DRAFT_MAX_DAYS * 86400000;
  return stateDrafts().filter(d => d && d.id && (d.updatedAt || 0) >= min).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

/* ---------- Sitzung: welches Material gerade im Editor liegt ---------- */

/* Neues Material im Editor (KI-Auftrag startet, gespeichertes Material geöffnet).
   baseline: aktueller Inhalt ist schon gesichert, erst Änderungen zählen. */
function draftNewSession(opts = {}) {
  if (draftTimer) draftSaveNow();   // offene Änderungen des vorigen Materials zuerst sichern
  // KI-Auftrag: bis zum fertigen Ergebnis wird nichts gesichert (draftAiFinished). Schlägt er fehl,
  // gilt wieder das Material von vorher – sonst landet das leere bzw. alte Blatt als „Ergebnis“ an der Stunde.
  const prev = opts.ai ? { session: draftSession, wsSavedTo } : null;
  const id = opts.id || uid('drf');
  // job = Auftragsnummer für das KI-Kontingent (account.js). Bleibt, wenn das Autospeichern die Entwurfs-id wechselt,
  // sonst zählen Material 2 und Grafik-Nachbesserungen einer ganzen Stunde als eigene Aufträge.
  draftSession = { id, job: id, armed: false, baseline: '', pending: !!opts.ai, prev };
  if (!opts.baseline) wsSavedTo = null;   // neues KI-Material: noch an keiner Stunde
  if (typeof edOnNewSession === 'function') edOnNewSession(opts);   // Editor zeigen (studio.js)
  if (opts.baseline) setTimeout(() => { draftSession.baseline = draftSignature(draftBuildPayload()); }, 0);
}

/* KI-Auftrag zu Ende. ok: das Ergebnis steht im Editor und wird ab jetzt gesichert.
   Fehlgeschlagen: nichts sichern, die Sitzung von vorher gilt wieder (gleiches Material, gleiche Stunde). */
function draftAiFinished(ok) {
  if (!draftSession.pending) return;
  const prev = draftSession.prev;
  if (ok) {
    draftSession = { id: draftSession.id, job: draftSession.job, armed: draftSession.armed, baseline: draftSession.baseline, lesson: activeAiLessonId || null };
    if (draftSession.armed) draftSchedule();
    return;
  }
  clearTimeout(draftTimer);
  draftTimer = null;
  draftSession = prev && prev.session && !prev.session.pending ? prev.session : { id: null, armed: false, baseline: '' };
  wsSavedTo = prev ? prev.wsSavedTo : null;
  renderDraftIndicators();
  if (typeof edAiFailed === 'function') edAiFailed();   // zurück zu „Wofür ist es?“, Fehler dort zeigen (studio.js)
}

/* Die KI hat geantwortet: was jetzt im Editor erscheint, wird gesichert */
function draftArm() {
  if (!document.getElementById('aiAssistantModal')?.classList.contains('open')) return;
  if (!draftSession.id) draftSession = { id: uid('drf'), armed: false, baseline: '' };
  draftSession.armed = true;
  draftSchedule();
}

/* Nach „An Stunde speichern“: Entwurf ist erledigt, der gespeicherte Stand gilt als Ausgangspunkt */
function draftOnSaved() {
  clearTimeout(draftTimer);
  draftTimer = null;
  const id = draftSession.id;
  draftSession.baseline = draftSignature(draftBuildPayload());
  draftSession.armed = false;
  if (id && stateDrafts().some(d => d.id === id)) {
    state.drafts = stateDrafts().filter(d => d.id !== id);
    commitChange();
  }
  draftSession.id = uid('drf');   // spätere Änderungen werden ein neuer Entwurf (job bleibt: derselbe KI-Auftrag)
  renderDraftIndicators();
}

function draftSchedule() {
  clearTimeout(draftTimer);
  if (draftSession.pending) { draftTimer = null; return; }   // KI-Auftrag läuft noch
  draftTimer = setTimeout(draftSaveNow, DRAFT_DEBOUNCE_MS);
  renderDraftIndicators();
}

/* ---------- Inhalt des Editors als Eintrag ---------- */

function draftMode() {
  if (activeLessonPlan) return 'lessonplan';
  if (activeQuickTest) return 'quicktest';
  if (wsVersions && wvActive()) return 'versions';
  return 'worksheet';
}

/* { mode, entry, list, savedTo, courseId, lessonId } – ohne Nebenwirkungen im Editor */
function draftBuildPayload() {
  try {
    const mode = draftMode();
    let entry, list = null, savedTo = null;
    if (mode === 'lessonplan') {
      entry = buildLessonPlanEntry(activeLessonPlan.savedTo?.matId);
      savedTo = activeLessonPlan.savedTo || null;
    } else if (mode === 'quicktest') {
      ({ entry, list } = buildQuickTestEntry(activeQuickTest.savedTo?.matId));
      savedTo = activeQuickTest.savedTo || null;
    } else if (mode === 'versions') {
      entry = buildWsVersionsEntry(null);
      savedTo = wsVersions.savedTo || null;
    } else {
      entry = buildWorksheetEntry(true);
      savedTo = wsSavedTo || null;
    }
    return {
      mode, entry, list, savedTo: savedTo ? { lessonId: savedTo.lessonId, matId: savedTo.matId } : null,
      courseId: document.getElementById('aiCourseSelect')?.value || '',
      lessonId: activeAiLessonId || ''
    };
  } catch (e) {
    console.warn('Entwurf: Inhalt nicht lesbar', e);
    return null;
  }
}

/* Inhalt ohne wechselnde Felder (IDs, Datum) → kurzer Fingerabdruck */
function draftSignature(p) {
  if (!p || !p.entry) return '';
  const { id, createdAt, ...rest } = p.entry;
  const txt = JSON.stringify([p.mode, rest, p.list]);
  let h = 5381;
  for (let i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) | 0;
  return txt.length + ':' + (h >>> 0).toString(36);
}

function draftHasContent(p) {
  if (!p || !p.entry) return false;
  if (p.mode === 'lessonplan') return true;
  if (p.entry.kind === 'cards' || p.entry.kind === 'board') return true;
  return (p.entry.summary || '').replace(/[_\s.:]/g, '').length >= 20;
}

/* ---------- Komprimieren (gzip, im Browser) ---------- */

async function draftPack(obj) {
  const json = JSON.stringify(obj);
  if (typeof CompressionStream === 'function') {
    try {
      const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
      return { enc: 'gz', z: bufToBase64(await new Response(stream).arrayBuffer()) };
    } catch (e) { /* unten unkomprimiert */ }
  }
  return { enc: 'json', z: json };
}

async function draftUnpack(d) {
  if (d.enc === 'gz') {
    const stream = new Blob([base64ToBuf(d.z)]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  return JSON.parse(d.z);
}

/* ---------- Sichern ---------- */

async function draftSaveNow() {
  try { await draftSaveInner(); } finally { renderDraftIndicators(); }
}

async function draftSaveInner() {
  clearTimeout(draftTimer);
  draftTimer = null;
  const id = draftSession.id;
  if (!id || draftSession.pending) return;
  const payload = draftBuildPayload();   // sofort lesen, solange das Material noch im Editor ist
  if (!draftHasContent(payload)) return;
  const sig = draftSignature(payload);
  if (sig === draftSession.baseline) return;
  // Gehört das Material zu einer Stunde, wird es dort automatisch gespeichert statt als Entwurf (studio.js)
  if (typeof edAutoSaveToLesson === 'function' && edAutoSaveToLesson()) return;
  const existing = stateDrafts().find(d => d.id === id);
  if (existing && existing.sig === sig) return;
  draftSaving++;
  try {
    const packed = await draftPack(payload);
    const now = Date.now();
    const meta = {
      id,
      mode: payload.mode,
      kind: payload.entry.kind || (payload.mode === 'versions' ? 'versions' : 'worksheet'),
      title: String(payload.entry.title || 'KI-Material').slice(0, 160),
      courseId: payload.courseId,
      lessonId: payload.lessonId,
      wasSaved: !!payload.savedTo,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      sig,
      ...packed
    };
    const list = stateDrafts().filter(d => d.id !== id);
    list.unshift(meta);
    state.drafts = draftPrune(list, id);
    commitChange();
  } catch (e) {
    console.warn('Entwurf konnte nicht gesichert werden', e);
  } finally {
    draftSaving--;
    renderDraftIndicators();
  }
}

/* Alt, zu viele, zu groß: die ältesten fallen weg, der gerade bearbeitete nie */
function draftPrune(list, keepId) {
  const min = Date.now() - DRAFT_MAX_DAYS * 86400000;
  let out = list.filter(d => d && d.id && (d.id === keepId || (d.updatedAt || 0) >= min))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const size = () => out.reduce((s, d) => s + (d.z ? d.z.length : 0), 0);
  while (out.length > 1 && (out.length > DRAFT_MAX || size() > DRAFT_MAX_CHARS)) {
    let idx = out.length - 1;
    if (out[idx].id === keepId) idx--;
    out.splice(idx, 1);
  }
  return out;
}

/* ---------- Beobachten: KI-Ergebnis und eigene Änderungen im Editor ---------- */

function draftWatchEditor() {
  const modal = document.getElementById('aiAssistantModal');
  if (!modal) return;
  const touch = () => { draftUserTouch = Date.now(); };
  ['input', 'keydown', 'pointerdown', 'drop', 'paste'].forEach(ev => modal.addEventListener(ev, touch, true));
  const onChange = () => {
    if (!modal.classList.contains('open')) return;
    if (!draftSession.armed && Date.now() - draftUserTouch > 2000) return;
    if (!draftSession.id) draftSession = { id: uid('drf'), armed: false, baseline: '' };
    draftSession.armed = true;
    draftSchedule();
  };
  const mo = new MutationObserver(onChange);
  ['printArea', 'planArea'].forEach(id => {
    const el = document.getElementById(id);
    if (el) mo.observe(el, { childList: true, subtree: true, characterData: true });
  });
  modal.addEventListener('input', onChange);   // auch Eingaben, die nichts am DOM-Baum ändern (Formularfelder im Plan)
  // Editor geschlossen: sofort sichern
  new MutationObserver(() => {
    if (!modal.classList.contains('open') && draftTimer) draftSaveNow();
    renderDraftIndicators();
  }).observe(modal, { attributes: true, attributeFilter: ['class'] });
}

window.addEventListener('beforeunload', (e) => {
  if (!draftTimer && !draftSaving) return;
  if (draftTimer) draftSaveNow();
  e.preventDefault();
  e.returnValue = '';
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && draftTimer) draftSaveNow();
});

/* ---------- Anzeige ---------- */

const DRAFT_KIND_ICONS = {
  worksheet: '📄', versions: '🪄', quicktest: '📝', exam: '🧾', lessonplan: '🗂️', vocab: '📒', cards: '🃏', board: '🧑‍🏫'
};
const DRAFT_KIND_NAMES = {
  worksheet: 'Arbeitsblatt', versions: 'Arbeitsblatt mit Fassungen', quicktest: 'Kurztest', exam: 'Klassenarbeit',
  lessonplan: 'Verlaufsplan', vocab: 'Vokabelliste', cards: 'Merkkarten', board: 'Tafelbild'
};

function draftAgo(ts) {
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 1) return 'gerade eben';
  if (min < 60) return `vor ${min} Min.`;
  const d = new Date(ts);
  const time = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  if (toISODate(d) === toISODate(new Date())) return `heute, ${time}`;
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (toISODate(d) === toISODate(y)) return `gestern, ${time}`;
  return `${formatGermanDate(toISODate(d))}, ${time}`;
}

function draftsTotalSize() {
  return stateDrafts().reduce((s, d) => s + storageSizeOf(d.z || ''), 0);
}

function renderDraftIndicators() {
  const n = liveDrafts().length;
  document.querySelectorAll('.draft-count').forEach(el => {
    el.textContent = n ? ` (${n})` : '';
  });
  const st = document.getElementById('draftStatus');
  if (st) {
    const own = draftSession.id && stateDrafts().find(d => d.id === draftSession.id);
    if (draftTimer || draftSaving) {
      st.textContent = '🕓 Entwurf wird gesichert…';
      st.className = 'draft-status saving';
    } else if (own) {
      st.textContent = `🕓 Entwurf gesichert ${new Date(own.updatedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`;
      st.className = 'draft-status ok';
    } else {
      st.textContent = '';
      st.className = 'draft-status';
    }
  }
  if (document.getElementById('draftsModal')?.classList.contains('open')) renderDraftsList();
}

function openDraftsModal() {
  if (draftTimer) draftSaveNow();
  renderDraftsList();
  openModal('draftsModal');
}

function renderDraftsList() {
  const box = document.getElementById('draftsList');
  if (!box) return;
  const items = liveDrafts();
  const total = items.reduce((s, d) => s + storageSizeOf(d.z || ''), 0);
  document.getElementById('draftsSummary').textContent = items.length
    ? `${items.length} ${items.length === 1 ? 'Entwurf' : 'Entwürfe'}, zusammen ca. ${formatStorageSize(total)}.`
    : 'Keine ungespeicherten Entwürfe. Alles, was die KI erstellt, landet hier automatisch, bis du es an einer Stunde speicherst.';
  document.getElementById('draftsClearBtn').disabled = !items.length;
  box.innerHTML = items.map(d => {
    const course = (state.courses || []).find(c => c.id === d.courseId);
    const les = d.lessonId && (state.lessons || []).find(l => l.id === d.lessonId);
    const where = [course ? course.name : '', les ? `Stunde ${formatGermanDate(les.date)}${les.topic ? ': ' + les.topic : ''}` : ''].filter(Boolean).join(' · ');
    const isOpen = d.id === draftSession.id && document.getElementById('aiAssistantModal')?.classList.contains('open');
    return `
      <div class="draft-item${isOpen ? ' draft-open' : ''}">
        <span class="draft-icon">${DRAFT_KIND_ICONS[d.kind] || '📄'}</span>
        <span class="draft-main">
          <strong>${escapeHtml(d.title || 'KI-Material')}</strong>
          <small class="hint">${escapeHtml(DRAFT_KIND_NAMES[d.kind] || 'Material')}${where ? ' · ' + escapeHtml(where) : ''}</small>
          <small class="hint">${escapeHtml(draftAgo(d.updatedAt))} · ${formatStorageSize(storageSizeOf(d.z || ''))}${d.wasSaved ? ' · <span class="draft-badge">nach dem Speichern geändert</span>' : ''}${isOpen ? ' · <span class="draft-badge open">gerade im Editor</span>' : ''}</small>
        </span>
        <span class="draft-actions">
          <button class="btn btn-xs btn-primary" onclick="openDraft('${d.id}')">Öffnen</button>
          <button class="btn btn-xs" onclick="saveDraftToLesson('${d.id}')" title="${escapeHtml(draftTargetHint(d))}">💾 An Stunde</button>
          <button class="btn btn-xs btn-danger" onclick="deleteDraft('${d.id}')" title="Entwurf löschen">🗑️</button>
        </span>
      </div>`;
  }).join('');
}

function draftTargetHint(d) {
  const les = draftTargetLesson(d, true);
  return les ? `An der Stunde vom ${formatGermanDate(les.date)}${les.topic ? ' (' + les.topic + ')' : ''} speichern` : 'An einer neuen Stunde von heute speichern';
}

/* Ziel-Stunde: wo es schon gespeichert war, sonst die Stunde des Auftrags, sonst die letzte des Kurses (sonst neu) */
function draftTargetLesson(d, peek) {
  const find = (id) => id && (state.lessons || []).find(l => l.id === id);
  const course = (state.courses || []).find(c => c.id === d.courseId) || state.courses[0];
  const les = find(d.lessonId);
  if (les) return les;
  if (peek) {
    return (state.lessons || []).filter(l => course && l.courseId === course.id).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
  }
  const keep = activeAiLessonId;
  activeAiLessonId = null;
  try { return findOrCreateAiTargetLesson(course.id, d.title); } finally { activeAiLessonId = keep; }
}

/* ---------- Aktionen ---------- */

async function openDraft(id) {
  const d = stateDrafts().find(x => x.id === id);
  if (!d) return;
  let p;
  try { p = await draftUnpack(d); } catch (e) { showToast('Der Entwurf ist beschädigt und lässt sich nicht öffnen.'); return; }
  if (draftTimer) draftSaveNow();
  if (!closeWsVersions()) return;
  const course = (state.courses || []).find(c => c.id === p.courseId);
  const les = p.lessonId && (state.lessons || []).find(l => l.id === p.lessonId);
  closeModal('draftsModal');
  if (document.getElementById('lessonModal')?.classList.contains('open')) closeModal('lessonModal');
  openAiAssistantModal(course ? course.id : null, les ? les.id : null);
  const lessonId = les ? les.id : null;
  if (!openMaterialInEditor(p.entry, lessonId)) return;
  // Verknüpfung nur, wenn es wirklich schon an einer Stunde gespeichert war
  const saved = p.savedTo && (state.lessons || []).some(l => l.id === p.savedTo.lessonId && (l.generatedMaterials || []).some(m => m.id === p.savedTo.matId)) ? p.savedTo : null;
  if (p.mode === 'lessonplan' && activeLessonPlan) activeLessonPlan.savedTo = saved;
  if (p.mode === 'quicktest' && activeQuickTest) {
    activeQuickTest.savedTo = saved;
    if (p.list) {
      qtList = normalizeQuickTestList(JSON.parse(JSON.stringify(p.list)));
      if (typeof renderQuickTestList === 'function') renderQuickTestList();
    }
  }
  if (p.mode === 'versions' || p.mode === 'worksheet') {
    wvLoadedFrom = saved ? { ...saved } : null;
    if (wsVersions) wsVersions.savedTo = saved ? { ...saved } : null;
    wsSavedTo = p.mode === 'worksheet' && saved ? { ...saved } : null;
  }
  draftSession = { id: d.id, armed: false, baseline: '' };
  setTimeout(() => { draftSession.baseline = draftSignature(draftBuildPayload()); renderDraftIndicators(); }, 0);
  showToast(`Entwurf „${d.title}“ geöffnet. Über ⋯ → „An Stunde speichern“ behältst du ihn dauerhaft.`);
  if (typeof edSyncChrome === 'function') edSyncChrome();
}

async function saveDraftToLesson(id) {
  const d = stateDrafts().find(x => x.id === id);
  if (!d) return;
  let p;
  try { p = await draftUnpack(d); } catch (e) { showToast('Der Entwurf ist beschädigt.'); return; }
  const entry = p.entry;
  const savedLes = p.savedTo && (state.lessons || []).find(l => l.id === p.savedTo.lessonId);
  const prevIdx = savedLes ? (savedLes.generatedMaterials || []).findIndex(m => m.id === p.savedTo.matId) : -1;
  const les = prevIdx > -1 ? savedLes : draftTargetLesson({ ...d, courseId: p.courseId, lessonId: p.lessonId });
  if (!les.generatedMaterials) les.generatedMaterials = [];
  if (prevIdx > -1) {
    entry.id = p.savedTo.matId;
    les.generatedMaterials[prevIdx] = entry;
  } else {
    if (les.generatedMaterials.some(m => m.id === entry.id)) entry.id = uid('mat');
    les.generatedMaterials.push(entry);
  }
  if (p.list && entry.listId) storeQuickTestListAt(les, p.list);
  if (entry.kind === 'lessonplan' && entry.plan) {
    if (!les.topic) les.topic = entry.plan.title || '';
    if (!(les.content || '').trim()) les.content = (entry.plan.phases || []).map(x => `${x.phase} (${x.minutes}′): ${x.teacher}`).join('\n');
  }
  state.drafts = stateDrafts().filter(x => x.id !== id);
  if (draftSession.id === id) draftSession = { id: uid('drf'), armed: false, baseline: draftSignature(draftBuildPayload()) };
  commitChange(true);
  renderPlanner();
  renderDraftIndicators();
  showToast(`„${entry.title}“ an der Stunde vom ${formatGermanDate(les.date)} ${prevIdx > -1 ? 'aktualisiert' : 'gespeichert'}.`);
}

function deleteDraft(id) {
  const d = stateDrafts().find(x => x.id === id);
  if (!d) return;
  if (!confirm(`Entwurf „${d.title}“ löschen? Er lässt sich dann nur neu mit der KI erstellen.`)) return;
  state.drafts = stateDrafts().filter(x => x.id !== id);
  if (draftSession.id === id) { clearTimeout(draftTimer); draftTimer = null; draftSession.id = uid('drf'); draftSession.armed = false; }
  commitChange();
  renderDraftIndicators();
}

function clearAllDrafts() {
  const n = liveDrafts().length;
  if (!n || !confirm(`Alle ${n} Entwürfe löschen? An Stunden gespeichertes Material bleibt erhalten.`)) return;
  state.drafts = [];
  clearTimeout(draftTimer);
  draftTimer = null;
  draftSession = { id: uid('drf'), armed: false, baseline: draftSignature(draftBuildPayload()) };
  commitChange();
  renderDraftIndicators();
  if (document.getElementById('storageModal')?.classList.contains('open')) renderStorageModal();
}

/* Wiederherstellungspunkte ohne Entwürfe (die sind nur Zwischenstände und kämen sonst bis zu zehnmal vor) */
function stateWithoutDrafts() {
  const { drafts, ...rest } = state;
  return rest;
}

draftWatchEditor();
renderDraftIndicators();
