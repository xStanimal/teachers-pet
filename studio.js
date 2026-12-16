/* =========================================================
   STUDIO (studio.js): Erstellen in 3 Schritten und der Rahmen des Editors
   - Erstellen: 1) Was? (große Kacheln)  2) Wofür? (Kurs, Stunde, Thema, Wunsch)  3) Mehr Optionen (eingeklappt:
     Dauer, Denktiefe, KI-Gedächtnis). Die letzte Wahl wird pro Kurs und Art gemerkt (nur lokal, CR_MEM_KEY).
     Alle bisherigen Felder (#aiPresetType, #aiCourseSelect, #aiCustomPrompt …) bleiben, die KI-Abläufe lesen sie wie bisher.
   - Editor: oben nur Drucken, Word, ⋯; Schalter Beispiele und Lösungen fürs ganze Material; Fassungs-Reiter;
     Werkzeuge erscheinen erst an der angetippten Aufgabe (#edTaskBar); Aussehen als ein Schalter (gestaltet/schlicht).
   - Autospeichern: Gehört das Material zu einer Stunde (aus Stunde/Cockpit oder in Schritt 2 gewählt) oder wurde es schon
     an einer gespeichert, speichert drafts.js es nach 3 s Ruhe dort (edAutoSaveToLesson), sonst als Entwurf.
   Wird nach drafts.js geladen.
   ========================================================= */

const CR_MEM_KEY = 'notenmanager_create_v1';
const ED_LOOK_KEY = 'notenmanager_ws_plain';
const ED_COLOR_KEEP_KEY = 'notenmanager_ws_colormode_keep';

const CR_KINDS = [
  { type: 'worksheet', name: 'Arbeitsblatt', sub: 'Üben mit Beispielen und Lösungen', icon: 'file', tone: 'petrol' },
  { type: 'test', name: 'Kurztest', sub: 'HÜ, Vokabel- oder Grammatiktest, auch aus einem Buchfoto', icon: 'check', tone: 'mint' },
  { type: 'exam', name: 'Klassenarbeit', sub: 'Nach Vorgaben, mit Erwartungshorizont', icon: 'pen', tone: 'lilac' },
  { type: 'vocab_list', name: 'Vokabelliste', sub: 'Wort, Lautschrift, Bedeutung, Beispielsatz', icon: 'grid', tone: 'peach' },
  { type: 'board', name: 'Tafelbild', sub: 'Folie für den Beamer und Hefteintrag', icon: 'board', tone: 'sky' },
  { type: 'full_lesson', name: 'Stundenmaterial', sub: 'Verlaufsplan mit allem Material M1, M2 …', icon: 'cal', tone: 'fox' }
];
const CR_KINDS_MORE = [
  { type: 'diff_worksheet', name: 'Differenziertes Blatt', sub: 'Basis für alle + ★-Aufgabe', icon: 'file' },
  { type: 'rule_card', name: 'Merkkarten', sub: 'Regeln zum Ausschneiden', icon: 'grid' },
  { type: 'lesson_phase', name: 'Stundenphase', sub: 'Einstieg, Erarbeitung oder Sicherung', icon: 'clock' },
  { type: 'blank', name: 'Leeres Blatt', sub: 'Selbst schreiben, ohne KI', icon: 'pen' }
];

let crStep = 1;
let crPendingLessonKey = '';   // gewählte Stunde der Vorlage, wird erst beim Erstellen angelegt
let edCurBlock = null;

function crIcon(name) { return `<svg class="tp-ic" aria-hidden="true"><use href="#i-${name}"/></svg>`; }
function crModal() { return document.getElementById('aiAssistantModal'); }
function crKind(type) { return CR_KINDS.concat(CR_KINDS_MORE).find(k => k.type === type) || CR_KINDS[0]; }

/* ---------- Gemerkte Wahl pro Kurs (nur dieses Gerät) ---------- */
function crMemAll() {
  try { return JSON.parse(localStorage.getItem(CR_MEM_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function crMem(courseId) { return (crMemAll()[courseId]) || {}; }
function crRemember() {
  const courseId = document.getElementById('aiCourseSelect')?.value;
  const type = document.getElementById('aiPresetType')?.value;
  if (!courseId || !type) return;
  const all = crMemAll();
  const m = all[courseId] || {};
  m.type = type;
  m.byType = m.byType || {};
  m.byType[type] = {
    dur: document.getElementById('aiDurationInput')?.value || '',
    think: document.getElementById('aiThinkingSelect')?.value || '',
    plan: document.querySelector('input[name="aiPlanMode"]:checked')?.value || ''
  };
  all[courseId] = m;
  try { localStorage.setItem(CR_MEM_KEY, JSON.stringify(all)); } catch (e) { /* Speicher voll: egal */ }
}
function crApplyRemembered() {
  const courseId = document.getElementById('aiCourseSelect')?.value;
  const type = document.getElementById('aiPresetType')?.value;
  const r = (crMem(courseId).byType || {})[type];
  if (!r) return;
  if (r.dur !== undefined) setAiDuration(r.dur);
  const th = document.getElementById('aiThinkingSelect');
  if (th && r.think && !th.disabled && [...th.options].some(o => o.value === r.think)) { th.value = r.think; updateAiThinkingHint(); }
  if (r.plan) { const radio = document.querySelector(`input[name="aiPlanMode"][value="${r.plan}"]`); if (radio) radio.checked = true; }
}

/* ---------- Modus: Erstellen oder Bearbeiten ---------- */
function edMode() { return crModal()?.classList.contains('ed-edit') ? 'edit' : 'create'; }
function edSetMode(mode) {
  const m = crModal();
  if (!m) return;
  m.classList.toggle('ed-edit', mode === 'edit');
  m.classList.toggle('ed-create', mode !== 'edit');
  edToggleMore(false);
  if (mode === 'edit') edSyncChrome();
  const modal = m.querySelector('.modal');
  if (modal) modal.scrollTop = 0;
}

/* Hat der Editor schon ein Blatt mit Inhalt (dann zeigt Schritt 1 „Zum offenen Blatt“)? */
function edHasSheet() {
  if (activeLessonPlan || activeQuickTest) return true;
  const c = document.getElementById('wsBlocksContainer');
  return !!(c && c.querySelector('.ws-block') && draftSession && draftSession.id && (draftSession.armed || wsSavedTo || stateDrafts().some(d => d.id === draftSession.id)));
}

/* Aus openAiAssistantModal: Kurs/Stunde stehen schon, jetzt Schritt 1 zeigen */
function crOnOpen(lessonId) {
  crPendingLessonKey = '';
  const topic = document.getElementById('aiTopic');
  const les = lessonId && state.lessons.find(l => l.id === lessonId);
  if (topic) topic.value = les && les.topic ? les.topic : '';
  const custom = document.getElementById('aiCustomPrompt');
  if (custom) custom.value = '';
  crFillLessons(lessonId || '');
  crRenderTiles();
  edSetMode('create');
  crGoStep(1);
}

function crOpen(step) {
  if (!crModal().classList.contains('open')) openAiAssistantModal();
  edSetMode('create');
  crGoStep(step || 1);
}

function crRenderTiles() {
  const courseId = document.getElementById('aiCourseSelect')?.value;
  const last = crMem(courseId).type;
  const tile = (k, small) => `<button type="button" class="cr-tile${small ? ' cr-tile-s' : ''} cr-${k.tone || 'plain'}" data-type="${k.type}" onclick="crPick('${k.type}')">
      <span class="cr-tile-ic">${crIcon(k.icon)}</span>
      <span class="cr-tile-t"><b>${escapeHtml(k.name)}</b><small>${escapeHtml(k.sub)}</small></span>
      ${last === k.type ? '<em class="cr-last">Zuletzt</em>' : ''}</button>`;
  document.getElementById('crTiles').innerHTML = CR_KINDS.map(k => tile(k)).join('');
  document.getElementById('crTilesMore').innerHTML = CR_KINDS_MORE.map(k => tile(k, true)).join('');
}

function crGoStep(n) {
  crStep = n === 2 ? 2 : 1;
  const m = crModal();
  m.dataset.step = String(crStep);
  document.getElementById('crStepLbl').textContent = crStep === 1 ? 'Neues Material · Schritt 1 von 3' : 'Neues Material · Schritt 2 von 3';
  document.getElementById('crTitle').textContent = crStep === 1 ? 'Was möchtest du erstellen?' : 'Wofür ist es?';
  const toSheet = document.getElementById('crToSheetBtn');
  if (toSheet) toSheet.style.display = edHasSheet() ? '' : 'none';
  if (crStep === 2) { crSyncType(); crUpdateMoreSummary(); }
  const modal = m.querySelector('.modal');
  if (modal) modal.scrollTop = 0;
}

function crBack() {
  if (crStep === 2) return crGoStep(1);
  if (edHasSheet()) return edSetMode('edit');
  closeModal('aiAssistantModal');
}

function crPick(type) {
  if (type === 'blank') {
    if (!(closeLessonPlan() && closeQuickTest() && closeWsVersions())) return;
    createBlankWorksheet();
    draftNewSession();
    edSetMode('edit');
    return;
  }
  const sel = document.getElementById('aiPresetType');
  sel.value = type;
  sel.dispatchEvent(new Event('change'));
  crApplyRemembered();
  crGoStep(2);
}

function crSyncType() {
  const type = document.getElementById('aiPresetType')?.value;
  const k = crKind(type);
  const name = document.getElementById('crKindName');
  if (name) name.textContent = k.name;
  const ic = document.getElementById('crKindIcon');
  if (ic) ic.innerHTML = crIcon(k.icon);
  const topic = document.getElementById('aiTopic');
  if (topic) topic.placeholder = type === 'vocab_list' ? 'z. B. Unit 3, Station 1' : type === 'exam' ? 'z. B. Klassenarbeit Nr. 2: Simple Past' : 'z. B. Simple Past – unregelmäßige Verben';
  crModal()?.querySelectorAll('.cr-tile').forEach(b => b.classList.toggle('on', b.dataset.type === type));
}

/* Stunden zur Auswahl: die nächsten zwei Wochen (auch aus der Vorlage) und die letzten Stunden des Kurses */
function crFillLessons(selectedId) {
  const sel = document.getElementById('crLessonSelect');
  if (!sel) return;
  const courseId = document.getElementById('aiCourseSelect')?.value;
  const today = toISODate(tdNowDate());
  const opts = [];
  const seen = new Set();
  for (let i = 0; i < 15; i++) {
    const iso = addDaysISO(today, i);
    tdDayEntries(iso).filter(e => e.les.courseId === courseId && e.state !== 'cancelled').forEach(e => {
      if (e.les.id) seen.add(e.les.id);
      opts.push({ key: e.les.id || e.key, iso, slot: e.les.slot, topic: e.les.topic });
    });
  }
  const past = state.lessons.filter(l => l.courseId === courseId && l.date < today && !seen.has(l.id))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const sel0 = selectedId && state.lessons.find(l => l.id === selectedId);
  if (sel0 && sel0.courseId === courseId && !opts.some(o => o.key === sel0.id) && !past.includes(sel0)) past.unshift(sel0);
  const label = (o) => {
    const d = parseISODate(o.iso || o.date);
    return `${TD_DAY_SHORT[d.getDay()]} ${formatGermanDate(o.iso || o.date).slice(0, 6)}${o.slot ? ' · ' + o.slot : ''}${o.topic ? ' · ' + o.topic : ''}`;
  };
  sel.innerHTML = '<option value="">Keine bestimmte Stunde (als Entwurf sichern)</option>'
    + (opts.length ? `<optgroup label="Demnächst">${opts.map(o => `<option value="${escapeHtml(o.key)}">${escapeHtml(label(o))}</option>`).join('')}</optgroup>` : '')
    + (past.length ? `<optgroup label="Zurückliegend">${past.map(l => `<option value="${l.id}">${escapeHtml(label(l))}</option>`).join('')}</optgroup>` : '');
  sel.value = selectedId && [...sel.options].some(o => o.value === selectedId) ? selectedId : '';
}

function crCourseChanged() {
  activeAiLessonId = null;
  crPendingLessonKey = '';
  crFillLessons('');
  crRenderTiles();
  crSyncType();
  crApplyRemembered();
}

function crLessonChanged() {
  const v = document.getElementById('crLessonSelect').value;
  const prevTopic = (activeAiLessonId && state.lessons.find(l => l.id === activeAiLessonId)?.topic) || '';
  crPendingLessonKey = '';
  if (!v) activeAiLessonId = null;
  else if (/^tt:/.test(v)) { activeAiLessonId = null; crPendingLessonKey = v; }
  else activeAiLessonId = v;
  const les = activeAiLessonId && state.lessons.find(l => l.id === activeAiLessonId);
  const topic = document.getElementById('aiTopic');
  if (topic && (!topic.value.trim() || topic.value === prevTopic)) topic.value = les && les.topic ? les.topic : '';
  renderAiContextLessons();
  crUpdateMoreSummary();
}

function crUpdateMoreSummary() {
  const el = document.getElementById('crMoreSummary');
  if (!el) return;
  const dur = getAiDurationMinutes();
  const th = document.getElementById('aiThinkingSelect');
  const thName = th && th.selectedOptions[0] ? th.selectedOptions[0].textContent : '';
  const n = document.querySelectorAll('.ai-ctx-cb:checked').length;
  const type = document.getElementById('aiPresetType')?.value || '';
  const planMin = !dur && type === 'full_lesson' && typeof schCurrentLessonMinutes === 'function' ? schCurrentLessonMinutes() : 0;
  el.textContent = `· ${dur ? dur + ' Min.' : planMin ? planMin + ' Min. laut Stundenplan' : 'Dauer automatisch'}${thName && !th.disabled ? ' · Denktiefe ' + thName.toLowerCase() : ''} · ${n} ${n === 1 ? 'Stunde' : 'Stunden'} im Gedächtnis`;
}
document.addEventListener('change', (e) => { if (e.target && e.target.closest && e.target.closest('#crMore')) crUpdateMoreSummary(); });
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'aiDurationInput') crUpdateMoreSummary(); });

/* drafts.js ruft das am Anfang jedes KI-Auftrags (und beim Öffnen gespeicherten Materials) */
function edOnNewSession(opts = {}) {
  if (!crModal()?.classList.contains('open')) return;
  if (!opts.baseline && edMode() === 'create') {
    if (crPendingLessonKey) {
      const id = tdEnsureLesson(crPendingLessonKey);
      crPendingLessonKey = '';
      if (id) activeAiLessonId = id;
    }
    crRemember();
  }
  edSetMode('edit');
}

/* ---------- Editor-Rahmen ---------- */
function edTitleText() {
  if (activeLessonPlan) return activeLessonPlan.title || 'Verlaufsplan';
  return (document.getElementById('wsHeaderTitle')?.textContent || '').trim() || 'Material';
}

function edSaveTarget() {
  if (activeLessonPlan) return activeLessonPlan.savedTo || null;
  if (activeQuickTest) return activeQuickTest.savedTo || null;
  if (wsVersions && wsVersions.savedTo) return wsVersions.savedTo;
  return wsSavedTo;
}

function edSaveText() {
  const t = edSaveTarget();
  const les = t ? state.lessons.find(l => l.id === t.lessonId) : (activeAiLessonId && state.lessons.find(l => l.id === activeAiLessonId));
  if (!les) return { short: 'nicht an einer Stunde', long: 'Noch an keiner Stunde. Bis dahin wird alles automatisch als Entwurf gesichert („Zuletzt erstellt“).', saved: false };
  const d = parseISODate(les.date);
  const when = `${TD_DAY_SHORT[d.getDay()]} ${formatGermanDate(les.date).slice(0, 6)}`;
  return t
    ? { short: `an Stunde ${when} · gespeichert ✓`, long: `Gespeichert an der Stunde ${when}${les.topic ? ' (' + les.topic + ')' : ''}. Änderungen werden automatisch übernommen.`, saved: true }
    : { short: `für Stunde ${when}`, long: `Gehört zur Stunde ${when}. Wird automatisch dort gespeichert, sobald es fertig ist.`, saved: false };
}

function edSyncChrome() {
  const m = crModal();
  if (!m) return;
  const title = document.getElementById('edTitle');
  if (title) title.textContent = edTitleText();
  const courseId = document.getElementById('aiCourseSelect')?.value;
  const course = state.courses.find(c => c.id === courseId);
  const st = edSaveText();
  const sub = document.getElementById('edSub');
  if (sub) sub.textContent = [course ? course.name : '', st.short].filter(Boolean).join(' · ');
  const info = document.getElementById('edSaveInfo');
  if (info) info.textContent = st.long;
  const back = m.querySelector('.ed-back span');
  if (back) back.textContent = typeof tdView !== 'undefined' && tdView === 'planner' ? 'Material' : 'Zurück';
  edSyncSwitches();
  m.classList.toggle('qt-has-b', !!(activeQuickTest && activeQuickTest.variants.some(v => v.key === 'B')));
  m.classList.toggle('ed-vocab', !!document.querySelector('#printArea .ws-vocab-block'));
  // ein einziger Reiter, solange es keine Fassungen/Varianten gibt
  const single = document.getElementById('edSingleTab');
  if (single) {
    const mode = m.classList.contains('mat-cards') ? 'Merkkarten' : m.classList.contains('mat-board') ? 'Tafelbild'
      : document.querySelector('#printArea .ws-vocab-block') ? 'Vokabelliste' : 'Original';
    single.textContent = mode;
  }
}

function edSyncSwitches() {
  // Nicht den Schalter zurücksetzen, der gerade umgelegt wird (sein input-Ereignis löst über die Entwürfe ein Neuzeichnen aus)
  const busy = window.event && window.event.target;
  const sol = document.getElementById('edSolSwitch');
  if (sol && busy !== sol) sol.checked = !!showSolutions;
  const blocks = Array.from(document.querySelectorAll('#wsBlocksContainer .ws-block'));
  const states = blocks.map(wsBlockExampleState).filter(Boolean);
  const exWrap = document.getElementById('edExSwitchWrap');
  const ex = document.getElementById('edExSwitch');
  if (exWrap) exWrap.classList.toggle('ed-switch-off', !states.length);
  if (ex) { if (busy !== ex) ex.checked = states.includes('on'); ex.disabled = !states.length; }
  const look = document.getElementById('edLookSwitch');
  if (look && busy !== look) look.checked = !edIsPlain();
}

/* Beispiele fürs ganze Material: alle Aufgaben, auch in den anderen Fassungen bzw. Gruppen */
function edSetExamples(on) {
  document.querySelectorAll('#wsBlocksContainer .ws-block').forEach(b => { if (wsBlockExampleState(b)) setBlockExample(b, on); });
  refreshExampleButtons();
  const others = [];
  if (wsVersions) wsVersions.versions.forEach(v => { if (v.key !== wsVersions.current) others.push(v); });
  if (activeQuickTest) activeQuickTest.variants.forEach(v => { if (v.key !== activeQuickTest.current) others.push(v); });
  others.forEach(v => {
    if (!v.html) return;
    const holder = document.createElement('div');
    holder.innerHTML = v.html;
    holder.querySelectorAll('.ws-block').forEach(b => {
      try { if (wsBlockExampleState(b)) setBlockExample(b, on); } catch (e) { /* Grafik ohne Seite: beim Öffnen neu gezeichnet */ }
    });
    v.html = holder.innerHTML;
  });
  edSyncSwitches();
  edTouched();
  showToast(on ? 'Vorgelöste Beispiele sind wieder da.' : 'Vorgelöste Beispiele ausgeblendet, die Lücken bleiben leer. Einzeln: Aufgabe antippen, „+ Beispiel“.');
}

/* Aussehen: gestaltet (Fuchs, Fachfarbe, Kopfgrafik, Logo) oder schlicht (Schwarz-Weiß, ohne Fuchs) */
function edIsPlain() {
  try { return localStorage.getItem(ED_LOOK_KEY) === '1'; } catch (e) { return false; }
}
function edApplyLook() {
  const sheet = document.getElementById('printArea');
  if (sheet) sheet.classList.toggle('ws-plain', edIsPlain());
}
function edSetLook(on) {
  try {
    if (on) {
      localStorage.removeItem(ED_LOOK_KEY);
      setWorksheetColorMode(localStorage.getItem(ED_COLOR_KEEP_KEY) || 'subject');
    } else {
      const cur = getWorksheetColorMode();
      if (cur !== 'bw') localStorage.setItem(ED_COLOR_KEEP_KEY, cur);
      localStorage.setItem(ED_LOOK_KEY, '1');
      setWorksheetColorMode('bw');
    }
  } catch (e) { /* Speicher voll */ }
  edApplyLook();
  edSyncSwitches();
}

function edToggleMore(force) {
  const box = document.getElementById('edMore');
  const btn = document.getElementById('edMoreBtn');
  if (!box) return;
  const open = typeof force === 'boolean' ? force : box.hidden;
  box.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (open) {
    edSyncChrome();
    const tools = box.querySelector('.ed-more-tools');
    if (tools) tools.style.display = Array.from(tools.querySelectorAll('.editor-toolbar')).some(t => getComputedStyle(t).display !== 'none') ? '' : 'none';
  }
}
document.addEventListener('click', (e) => {
  const box = document.getElementById('edMore');
  if (!box || box.hidden) return;
  if (e.target.closest('#edMore, #edMoreBtn')) return;
  edToggleMore(false);
});

function edClose() {
  closeModal('aiAssistantModal');
  if (typeof tdView !== 'undefined' && tdView === 'planner' && typeof renderLibrary === 'function') renderLibrary();
}

/* Etwas außerhalb des Textflusses geändert (Schalter): Entwurf/Autospeichern anstoßen */
function edTouched() {
  document.getElementById('printArea')?.dispatchEvent(new Event('input', { bubbles: true }));
}

/* ---------- Werkzeuge an der angetippten Aufgabe ---------- */
function edKeepFocus(e) {
  // Knöpfe der Leiste nehmen dem Blatt nicht den Fokus (Einfügen an der Schreibmarke)
  if (e.target.closest('button')) e.preventDefault();
}
document.addEventListener('focusin', (e) => {
  const block = e.target && e.target.closest && e.target.closest('#printArea .ws-block');
  if (!block) return;
  edCurBlock = block;
  const num = block.querySelector('.ws-num')?.textContent;
  const head = block.querySelector('.ws-task-head strong')?.textContent;
  const lbl = document.getElementById('edTaskLabel');
  if (lbl) lbl.textContent = num ? `Aufgabe ${num}` : (head || 'Kasten');
  const sb = document.getElementById('edBlockSolBtn');
  if (sb) sb.textContent = block.dataset.sol === 'off' ? '🔑 Lösung hier: aus' : '🔑 Lösung hier: an';
});

function edToggleBlockSolution() {
  if (!edCurBlock || !edCurBlock.isConnected) return showToast('Bitte zuerst in eine Aufgabe tippen.');
  wsToggleBlockSolution(edCurBlock);
  const off = edCurBlock.dataset.sol === 'off';
  const sb = document.getElementById('edBlockSolBtn');
  if (sb) sb.textContent = off ? '🔑 Lösung hier: aus' : '🔑 Lösung hier: an';
  edTouched();
}

function edToggleFigMenu(force) {
  const m = document.getElementById('edFigMenu');
  if (m) m.hidden = typeof force === 'boolean' ? !force : !m.hidden;
}
function edInsertFigure(kind) {
  edToggleFigMenu(false);
  insertFigureTemplate(kind);
}
function edAfterAddBlock() {
  const bodies = document.querySelectorAll('#wsBlocksContainer .ws-block:not(.ws-deco):not(.ws-selfcheck) .ws-block-body');
  const last = bodies[bodies.length - 1];
  if (last) { last.focus(); last.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
}

/* ---------- Autospeichern an der Stunde (aus drafts.js) ---------- */
let edQuiet = false;
function edAutoSaveToLesson() {
  if (!crModal()?.classList.contains('open') && !edSaveTarget()) return false;
  const target = edSaveTarget();
  const lessonOk = target ? state.lessons.some(l => l.id === target.lessonId)
    : !!(activeAiLessonId && state.lessons.some(l => l.id === activeAiLessonId));
  if (!lessonOk) return false;
  if (activeLessonPlan && !activeLessonPlan.phases?.length) return false;
  edQuiet = true;
  try { saveWorksheetToLesson(); } catch (e) { console.warn('Autospeichern fehlgeschlagen', e); edQuiet = false; return false; }
  edQuiet = false;
  edSyncChrome();
  return true;
}

/* ---------- KI-Meldung: klein als Zeile, ganzer Text auf Antippen ----------
   Alle Abläufe schreiben weiter in #aiStatusBanner. Läuft die KI noch (⏳), steht die Meldung einzeilig im Chip;
   danach zeigt der Chip nur den ersten Satz, der Rest öffnet sich per Tipp. Fehler (❌) bleiben offen. */
let edAiStatusOpen = false;
function edAiStatusSummary(text) {
  const t = String(text || '').trim();
  if (!t) return '';
  if (/^⏳/.test(t)) return t;
  const m = t.match(/^.*?[.!?](\s|$)/);
  const first = (m ? m[0] : t).trim();
  return first.length > 70 ? first.slice(0, 68).trim() + '…' : first;
}
function edSyncAiStatus() {
  const banner = document.getElementById('aiStatusBanner');
  const chip = document.getElementById('aiStatusChip');
  if (!banner || !chip) return;
  const text = (banner.textContent || '').trim();
  const shown = banner.style.display !== 'none' && !!text;
  const busy = /^⏳/.test(text);
  const error = /^❌|^⚠️/.test(text);
  const summary = edAiStatusSummary(text);
  const more = shown && !busy && !error && summary.replace(/…$/, '') !== text;
  chip.hidden = !shown || error;
  chip.classList.toggle('busy', busy);
  chip.classList.toggle('has-more', more);
  chip.innerHTML = `<span class="ed-status-chip-t">${escapeHtml(summary)}</span>${more ? `<span class="ed-status-chip-more">${edAiStatusOpen ? 'weniger' : 'Details'}</span>` : ''}`;
  chip.setAttribute('aria-expanded', String(more && edAiStatusOpen));
  banner.classList.toggle('ed-status-collapsed', shown && !error && !(more && edAiStatusOpen));
}
function edToggleAiStatus() {
  edAiStatusOpen = !edAiStatusOpen;
  edSyncAiStatus();
}

/* ---------- Einhängen in bestehende Abläufe ---------- */
(function edInit() {
  // Toasts beim automatischen Speichern unterdrücken
  const toast = showToast;
  showToast = function (msg) { if (edQuiet) return; return toast(msg); };
  // Draft-Anzeige: Titel/Status mitziehen
  const rdi = renderDraftIndicators;
  renderDraftIndicators = function () { const r = rdi.apply(this, arguments); if (edMode() === 'edit') edSyncChrome(); return r; };
  // Reiter neu gezeichnet: Rahmen mitziehen
  ['renderQuickTestTabs', 'renderWsVersionTabs', 'renderLessonPlanTabs'].forEach(name => {
    const orig = window[name];
    if (typeof orig !== 'function') return;
    window[name] = function () { const r = orig.apply(this, arguments); edSyncChrome(); return r; };
  });
  // Titel live
  document.addEventListener('input', (e) => { if (e.target && e.target.id === 'wsHeaderTitle') edSyncChrome(); });
  // KI-Meldung klein halten (alle Abläufe schreiben in dasselbe Feld)
  const banner = document.getElementById('aiStatusBanner');
  if (banner && typeof MutationObserver === 'function') {
    let lastText = null;
    new MutationObserver(() => {
      const t = banner.textContent;
      if (t !== lastText) { lastText = t; edAiStatusOpen = false; }
      edSyncAiStatus();
    }).observe(banner, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['style'] });
  }
  edApplyLook();
})();
