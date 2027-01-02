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
  crLoose = { bookInfo: '', attachments: [], pictures: [] };
  edClearAiStatus();
  if (typeof tpAiReady === 'function' && tpAiReady()) tpFetchUsage();   // Modell und Rest für Schritt 2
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
  tpRenderCreateModel(type);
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
  crRenderLessonBox();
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
  crRenderLessonBox();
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
  el.textContent = `· ${dur ? dur + ' Min.' : planMin ? planMin + ' Min. laut Stundenplan' : 'Dauer automatisch'}${thName && !th.disabled && !tpRunsWithoutThinking() ? ' · Denktiefe ' + thName.toLowerCase() : ''} · ${n} ${n === 1 ? 'Stunde' : 'Stunden'} im Gedächtnis`;
}
document.addEventListener('change', (e) => { if (e.target && e.target.closest && e.target.closest('#crMore')) crUpdateMoreSummary(); });
document.addEventListener('input', (e) => { if (e.target && e.target.id === 'aiDurationInput') { crUpdateMoreSummary(); tpRenderCreateModel(); } });

/* drafts.js ruft das am Anfang jedes KI-Auftrags (und beim Öffnen gespeicherten Materials) */
function edOnNewSession(opts = {}) {
  if (!crModal()?.classList.contains('open')) return;
  edClearAiError();
  if (!opts.baseline && edMode() === 'create') {
    if (crPendingLessonKey) {
      const id = tdEnsureLesson(crPendingLessonKey);
      crPendingLessonKey = '';
      if (id) activeAiLessonId = id;
    }
    crLooseToLesson();
    crTopicToLesson();
    crRemember();
  }
  edSetMode('edit');
}

/* Ein neuer KI-Auftrag ist fehlgeschlagen: Es gibt kein Ergebnis, also zurück zu Schritt 2 (Eingaben bleiben stehen,
   „Erstellen“ versucht es erneut). Die Fehlermeldung steht darunter und gehört nur zu diesem Versuch. */
function edAiFailed() {
  if (!crModal()?.classList.contains('open')) return;
  edSetMode('create');
  crGoStep(2);
  const box = document.getElementById('crError');
  const text = (document.getElementById('aiStatusBanner')?.textContent || '').trim();
  if (!box || !text) return;
  box.textContent = text;
  box.hidden = false;
  box.scrollIntoView({ block: 'center' });
}

/* Alte KI-Meldung weg, sobald anderes Material im Editor erscheint oder der Assistent neu geöffnet wird.
   Läuft gerade ein Auftrag, bleibt seine Meldung stehen. */
function edClearAiStatus() {
  const btn = document.getElementById('aiGenerateBtn');
  if (btn && btn.disabled) return;
  edClearAiError();
  const banner = document.getElementById('aiStatusBanner');
  if (!banner) return;
  banner.textContent = '';
  banner.style.display = 'none';
}

function edClearAiError() {
  const box = document.getElementById('crError');
  if (box) { box.hidden = true; box.textContent = ''; }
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
    const pm = document.getElementById('edPrintMenu');
    if (pm && !pm.hidden) edTogglePrint(false);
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

/* „− Linie“: Linien an der Schreibmarke, sonst die letzten der angetippten Aufgabe */
function edRemoveLine() {
  const at = wsCaretWrap();
  const block = edCurBlock && edCurBlock.isConnected ? edCurBlock : null;
  if (!at && !block) return showToast('Bitte zuerst in eine Aufgabe tippen.');
  const wraps = at ? [at] : [...block.querySelectorAll('.ws-block-body .writing-lines-wrap')];
  if (!wraps.length) return showToast('In dieser Aufgabe gibt es keine Schreiblinien.');
  wsRemoveLine(wraps[wraps.length - 1]);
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
  // Der Assistent ist schon für eine andere Stunde offen, im Editor steht aber noch das Blatt von vorher: bleibt ein Entwurf
  if (!target && draftSession.lesson !== undefined && draftSession.lesson !== activeAiLessonId) return false;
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

/* ---------- Drucken-Menü: Auswahl, gemeinsamer Druck/Word, PDF und Speichern ----------
   „Drucken“ öffnet ein kleines Menü statt sofort zu drucken. Bei Arbeitsblättern, Kurztests und Klassenarbeiten wählt
   die Lehrkraft das Blatt (dieses / alle Fassungen bzw. Gruppen) und Schülerblatt und/oder Lösungsblatt. Alles geht als
   ein Druckauftrag (Druckpaket #lpBundle) bzw. eine Word-Datei. Darunter steht, ob das Material an der Stunde gespeichert ist. */
const edPrintSel = { scope: 'one', stu: true, sol: false, plan: true, board: false, mats: true };

/* Welche Art von Material ist offen: 'plan' (Verlaufsplan), 'mat' (Merkkarten/Tafelbild), 'sheet' (alles andere) */
function edPrintKind() {
  if (activeLessonPlan) return 'plan';
  if (typeof matDetectMode === 'function' && matDetectMode()) return 'mat';
  return 'sheet';
}

/* Alle Blätter des offenen Materials: Fassungen bzw. Gruppen, sonst nur das sichtbare */
function edPrintSheets() {
  const ws = document.getElementById('printArea');
  if (activeQuickTest && activeQuickTest.variants.length) {
    storeCurrentQuickTestVariant();
    return { many: activeQuickTest.variants.length > 1, word: 'Gruppen', current: activeQuickTest.current,
      list: activeQuickTest.variants.map(v => ({ key: v.key, label: v.label, html: v.html, v })) };
  }
  if (typeof wvActive === 'function' && wvActive()) {
    wvStoreCurrent();
    return { many: true, word: 'Fassungen', current: wsVersions.current,
      list: wsVersions.versions.map(v => ({ key: v.key, label: v.label, html: v.html })) };
  }
  return { many: false, word: '', current: 'O', list: [{ key: 'O', label: 'Blatt', html: ws.innerHTML }] };
}

function edTogglePrint(force) {
  const box = document.getElementById('edPrintMenu');
  const btn = document.getElementById('edPrintBtn');
  if (!box) return;
  const open = typeof force === 'boolean' ? force : box.hidden;
  if (open) {
    edToggleMore(false);
    // Vorauswahl wie im Editor: Lösungen an = Lösungsblatt, sonst Schülerblatt
    edPrintSel.stu = !showSolutions;
    edPrintSel.sol = !!showSolutions;
    edPrintSel.scope = 'one';
    if (activeLessonPlan) {
      edPrintSel.plan = activePlanView === 'plan';
      edPrintSel.mats = activePlanView !== 'plan';
      edPrintSel.board = false;
      edPrintSel.sol = !!activeLessonPlan.bundleSolutions && activePlanView !== 'plan';
    }
    edRenderPrintMenu();
  }
  box.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
}
document.addEventListener('click', (e) => {
  const box = document.getElementById('edPrintMenu');
  if (!box || box.hidden) return;
  if (!e.target.isConnected) return;   // Knopf im Menü, das sich gerade neu gezeichnet hat
  if (e.target.closest('#edPrintMenu, #edPrintBtn')) return;
  edTogglePrint(false);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const box = document.getElementById('edPrintMenu');
  if (box && !box.hidden) { edTogglePrint(false); e.stopPropagation(); }
}, true);

function edPrintSet(key, value) {
  edPrintSel[key] = value;
  edRenderPrintMenu();
}

function edPrintCount() {
  const kind = edPrintKind();
  if (kind === 'mat') return 1;
  if (kind === 'plan') {
    const mats = activeLessonPlan.materials.filter(m => m.html).length;
    return (edPrintSel.plan ? 1 : 0) + (edPrintSel.board ? 1 : 0) + (edPrintSel.mats ? mats * (edPrintSel.sol ? 2 : 1) : 0);
  }
  const s = edPrintSheets();
  const n = edPrintSel.scope === 'all' ? s.list.length : 1;
  return n * ((edPrintSel.stu ? 1 : 0) + (edPrintSel.sol ? 1 : 0));
}

function edRenderPrintMenu() {
  const box = document.getElementById('edPrintMenu');
  if (!box) return;
  const kind = edPrintKind();
  const chk = (key, label, title = '') =>
    `<label class="ed-pm-chk"${title ? ` title="${escapeHtml(title)}"` : ''}><input type="checkbox" ${edPrintSel[key] ? 'checked' : ''} onchange="edPrintSet('${key}', this.checked)"><span>${label}</span></label>`;
  let what = '';
  if (kind === 'sheet') {
    const s = edPrintSheets();
    const cur = s.list.find(x => x.key === s.current) || s.list[0];
    if (s.many) {
      what += `<div class="tp-lbl">Welche Blätter?</div><div class="ed-pm-seg" role="radiogroup">
        <button type="button" role="radio" aria-checked="${edPrintSel.scope === 'one'}" class="${edPrintSel.scope === 'one' ? 'on' : ''}" onclick="edPrintSet('scope','one')">Nur ${escapeHtml(cur.label)}</button>
        <button type="button" role="radio" aria-checked="${edPrintSel.scope === 'all'}" class="${edPrintSel.scope === 'all' ? 'on' : ''}" onclick="edPrintSet('scope','all')">Alle ${s.list.length} ${s.word}</button></div>`;
    }
    what += `<div class="tp-lbl">Was soll aufs Papier?</div><div class="ed-pm-row">${chk('stu', 'Schülerblatt')}${chk('sol', 'Lösungsblatt', 'Lösungen in roter Handschrift in den Antwortfeldern')}</div>`;
  } else if (kind === 'plan') {
    const n = activeLessonPlan.materials.filter(m => m.html).length;
    what += `<div class="tp-lbl">Was soll aufs Papier?</div><div class="ed-pm-row">${chk('plan', 'Verlaufsplan')}${activeLessonPlan.board ? chk('board', 'Tafelbild (Folie)') : ''}${n ? chk('mats', `Material (${n})`) : ''}${n ? chk('sol', 'mit Lösungsblättern') : ''}</div>`;
  } else {
    what += `<div class="tp-meta">${matDetectMode() === 'cards' ? 'Merkkarten werden mit Schnittlinien gedruckt.' : 'Das Tafelbild wird quer als Folie gedruckt.'}</div>`;
  }
  const n = edPrintCount();
  const together = n > 1;
  const st = edSaveText();
  box.innerHTML = `
    <div class="ed-pm-head"><b>Drucken &amp; Speichern</b><button type="button" class="ed-pm-x" onclick="edTogglePrint(false)" aria-label="Schließen">✕</button></div>
    ${what}
    <div class="ed-pm-sum">${n ? (together ? `${n} Blätter zusammen in einem Auftrag` : '1 Blatt') : 'Bitte mindestens ein Blatt wählen.'}</div>
    <div class="ed-pm-actions">
      <button type="button" class="tp-btn tp-btn-petrol" ${n ? '' : 'disabled'} onclick="edPrintRun('print')"><svg class="tp-ic"><use href="#i-print"/></svg><span>Drucken</span></button>
      <button type="button" class="tp-btn tp-btn-white" ${n ? '' : 'disabled'} onclick="edPrintRun('pdf')" title="Öffnet das Druckfenster. Dort als Ziel „Als PDF speichern“ wählen."><span class="ed-pdf">PDF</span><span>Als PDF speichern</span></button>
      <button type="button" class="tp-btn tp-btn-white" ${n ? '' : 'disabled'} onclick="edPrintRun('word')"><span class="ed-w">W</span><span>Word</span></button>
    </div>
    <div class="ed-pm-save ${st.saved ? 'ok' : ''}">
      <span>${st.saved ? '✓ ' : ''}${escapeHtml(st.long)}</span>
      ${st.saved ? '' : `<button type="button" class="tp-btn tp-btn-plain tp-btn-small" onclick="edPrintSave()">💾 An Stunde speichern</button>`}
    </div>`;
}

function edPrintSave() {
  saveWorksheetToLesson();
  edSyncChrome();
  edRenderPrintMenu();
}

/* Blattkopien für Druck bzw. Word in der gewählten Reihenfolge: je Blatt erst Schüler-, dann Lösungsblatt */
function edPrintPicks() {
  const s = edPrintSheets();
  const list = edPrintSel.scope === 'all' ? s.list : [s.list.find(x => x.key === s.current) || s.list[0]];
  const out = [];
  list.forEach(x => {
    if (edPrintSel.stu) out.push({ ...x, sol: false });
    if (edPrintSel.sol) out.push({ ...x, sol: true });
  });
  return out;
}

/* Vorschlag für den PDF-Namen: Titel des Materials, bei Lösungsblättern mit „Lösung“ (wie beim Word-Export) */
function edPrintFileName() {
  const picks = edPrintPicks();
  const sol = picks.filter(p => p.sol).length;
  return edTitleText() + (!sol ? '' : sol === picks.length ? ' – Lösung' : ' mit Lösung');
}

function edPrintRun(how) {
  const kind = edPrintKind();
  if (!edPrintCount()) return;
  edTogglePrint(false);
  if (how === 'word') return edPrintWord(kind);
  if (how === 'pdf') showToast('Im Druckfenster als Ziel „Als PDF speichern“ wählen. Der Dateiname ist schon der Name des Materials; beim Ändern „.pdf“ am Ende stehen lassen.');
  // Speichern nicht vergessen: gehört das Material zu einer Stunde, vorher dort sichern
  try { edAutoSaveToLesson(); } catch (e) { /* Druck geht trotzdem */ }
  const go = () => {
    if (kind === 'mat') { matPrintCurrent(); return; }
    if (kind === 'plan') {
      const keep = activeLessonPlan.bundleSolutions;
      activeLessonPlan.bundleSolutions = !!edPrintSel.sol;
      buildLessonPlanBundle({ plan: edPrintSel.plan, board: edPrintSel.board, materials: edPrintSel.mats });
      activeLessonPlan.bundleSolutions = keep;
      printBundle();
      return;
    }
    if (edPrintSel.stu && typeof examPrintOk === 'function' && isExamSheet() && !examPrintOkFor(false)) return;
    edBuildPrintBundle();
    setPrintTitle(edPrintFileName());
    printBundle();
  };
  // PDF-Hinweis kurz stehen lassen, bevor das Druckfenster alles anhält
  if (how === 'pdf') setTimeout(go, 350); else go();
}

/* Prüfliste der Klassenarbeit auch dann fragen, wenn das Lösungsblatt gerade an ist */
function examPrintOkFor(solutionsOn) {
  const keep = showSolutions;
  showSolutions = solutionsOn;
  try { return examPrintOk(); } finally { showSolutions = keep; }
}

function edBuildPrintBundle() {
  const ws = document.getElementById('printArea');
  const bundle = document.getElementById('lpBundle');
  bundle.innerHTML = '';
  edPrintPicks().forEach(p => {
    const cls = ws.className.replace(/\bhide-solutions\b/g, ' ') + (p.sol ? '' : ' hide-solutions');
    const sheet = lpSheetCopy(p.html, cls.replace(/\s+/g, ' ').trim(), ws.getAttribute('style'));
    if (p.v && typeof qtApplyVariantClasses === 'function') qtApplyVariantClasses(sheet, p.v);
    if (p.sol) sheet.querySelector('.ws-h-title')?.insertAdjacentText('beforeend', ' – Lösung');
    bundle.appendChild(sheet);
    rerenderAllFigures(sheet);
  });
  return bundle;
}

async function edPrintWord(kind) {
  if (kind !== 'sheet') return exportWorksheetDoc();
  if (wdBusy) return;
  const ws = document.getElementById('printArea');
  const title = (document.getElementById('wsHeaderTitle')?.textContent || '').trim() || 'Arbeitsblatt';
  const picks = edPrintPicks();
  wdBusy = true;
  showToast('Word-Datei wird erstellt …');
  try {
    const copies = picks.map(p => {
      const el = wdSheetCopy(p.html, { className: ws.className, style: ws.getAttribute('style'), solutions: p.sol, points: showPoints, selfCheck: showSelfCheck });
      if (p.v && typeof qtApplyVariantClasses === 'function') qtApplyVariantClasses(el, p.v);
      if (p.sol) el.querySelector('.ws-h-title')?.insertAdjacentText('beforeend', ' – Lösung');
      return el;
    });
    const blob = await wdBuildDocx(copies, { title });
    wdDownload(blob, picks.length > 1 && picks.some(p => p.sol) && picks.some(p => !p.sol) ? title + ' mit Lösung' : title);
    showToast(picks.length > 1 ? `Word-Datei mit ${picks.length} Blättern erstellt.` : 'Word-Datei (.docx) erstellt.');
  } catch (err) {
    console.warn('docx-Export', err);
    showToast('Die .docx-Datei ließ sich nicht erstellen. Du bekommst das einfache Word-Format.');
    exportWorksheetDocLegacy();
  } finally {
    wdBusy = false;
  }
}

/* ---------- Stunde beim Erstellen: Buchseiten, Anhänge, Übergabe ----------
   Schritt 2 zeigt zur gewählten Stunde, was die KI von ihr weiß, und lässt es dort ergänzen: Lehrwerk/Seiten (lesson.bookInfo),
   Anhänge (lesson.attachments, PDF/Word → Text, Buchseiten-Foto → Stichworte über bpFilesToAttachments) und den Hinweis der Stunde davor (handover).
   Alles wird an der Stunde gespeichert (virtuelle Stunden der Vorlage werden dafür angelegt) und geht wie bisher über die
   Stunden-Auswahl im Gedächtnis in den Prompt. */
let crLoose = { bookInfo: '', attachments: [], pictures: [] };   // Material ohne Stunde, nur im Speicher bis zum nächsten Öffnen

/* Was zum Auftrag gehört: Angaben der gewählten Stunde plus Material, das noch an keiner Stunde hängt */
function crOwn() {
  const les = crLesson() || {};
  const join = (a, b) => [...(a || []), ...b.filter(x => !(a || []).some(y => y.id === x.id))];
  const book = les.bookInfo || '';
  return { bookInfo: book.includes(crLoose.bookInfo) ? book : [book, crLoose.bookInfo].filter(Boolean).join('; '), attachments: join(les.attachments, crLoose.attachments), pictures: join(les.pictures, crLoose.pictures) };
}

/* Beim Erstellen für eine Stunde: vorher lose angehängtes Material dort speichern */
function crLooseToLesson() {
  const les = crLesson();
  if (!les || !(crLoose.bookInfo || crLoose.attachments.length || crLoose.pictures.length)) return;
  const own = crOwn();
  Object.assign(les, { bookInfo: own.bookInfo, attachments: own.attachments, pictures: own.pictures.map(p => ({ id: p.id })) });
  commitChange();
}

/* Loses Material für den Prompt, ohne das, was schon über die ausgewählten Stunden drinsteht */
function crLoosePromptText(lessons) {
  const atts = crLoose.attachments.filter(a => !lessons.some(l => (l.attachments || []).some(x => x.id === a.id)));
  const book = lessons.some(l => (l.bookInfo || '').includes(crLoose.bookInfo)) ? '' : crLoose.bookInfo;
  if (!atts.length && !book) return '';
  return `\n[Material der Lehrkraft für diesen Auftrag]\n${book ? `Lehrwerk/Seiten: ${book}\n` : ''}${atts.map(a => `Hinterlegtes Material (${a.name}):\n${a.text.slice(0, 3500)}\n`).join('')}`;
}

function crLesson() {
  return activeAiLessonId ? state.lessons.find(l => l.id === activeAiLessonId) || null : null;
}

/* Legt eine Stunde aus der Vorlage an, sobald etwas an ihr gespeichert werden soll */
function crEnsureLesson() {
  if (!activeAiLessonId && crPendingLessonKey) {
    const id = tdEnsureLesson(crPendingLessonKey);
    crPendingLessonKey = '';
    if (id) {
      activeAiLessonId = id;
      const sel = document.getElementById('crLessonSelect');
      const keep = sel ? sel.value : '';
      crFillLessons(id);
      if (sel && !sel.value && keep) sel.value = id;
      renderAiContextLessons();
    }
  }
  return crLesson();
}

/* Datum und Kurs einer gewählten Stunde, auch einer virtuellen (tt:…) */
function crLessonMeta() {
  const les = crLesson();
  if (les) return { date: les.date, slot: les.slot, courseId: les.courseId, les };
  const m = /^tt:(.+):(\d{4}-\d{2}-\d{2})$/.exec(crPendingLessonKey || '');
  const tt = m && state.timetable.find(t => t.id === m[1]);
  return tt ? { date: m[2], slot: tt.slot || '', courseId: tt.courseId, les: null } : null;
}

/* Hinweis der Stunde davor („Bis wohin seid ihr gekommen?“ im Cockpit) */
function crPrevHandover(meta) {
  return state.lessons.filter(l => l.courseId === meta.courseId && l.handover && l.date < meta.date && (!meta.les || l.id !== meta.les.id))
    .sort((a, b) => b.date.localeCompare(a.date))[0] || null;
}

function crRenderLessonBox() {
  const box = document.getElementById('crLessonBox');
  if (!box) return;
  const meta = crLessonMeta();
  const own = crOwn();
  const atts = own.attachments;
  let head = `<b>Dein Material dazu</b><span class="tp-meta cr-les-note">auch ohne Stunde, gilt für diesen Auftrag</span>`;
  let prev = null;
  if (meta) {
    const d = parseISODate(meta.date);
    head = `<b>Zur Stunde</b><span class="tp-meta">${escapeHtml(`${TD_DAY_SHORT[d.getDay()]} ${formatGermanDate(meta.date).slice(0, 6)}${meta.slot ? ' · ' + meta.slot : ''}`)}</span><span class="tp-meta cr-les-note">wird an der Stunde gespeichert</span>`;
    prev = crPrevHandover(meta);
  }
  box.innerHTML = `
    <div class="cr-les-head">${head}</div>
    ${prev ? `<div class="cr-les-prev">💡 Letzte Stunde (${escapeHtml(formatGermanDate(prev.date).slice(0, 6))}): ${escapeHtml(prev.handover)}</div>` : ''}
    <div class="cr-les-grid">
      <div class="form-group">
        <label for="crBookInfo">Buch &amp; Seiten</label>
        <input type="text" id="crBookInfo" class="form-control" maxlength="200" value="${escapeHtml(own.bookInfo || '')}"
          placeholder="z. B. Green Line 3, S. 42–43, Ex. 4" onchange="crSetBookInfo(this.value)" onkeydown="if(event.key==='Enter')this.blur()" />
      </div>
      <div class="form-group">
        <label>Anhänge <span class="tp-meta">(die KI liest sie mit)</span></label>
        <div class="cr-les-atts">
          ${atts.map(a => `<span class="cr-att" title="${escapeHtml(a.kind || '')}">📎 ${escapeHtml(a.name)}<button type="button" onclick="crRemoveAttachment('${a.id}')" aria-label="${escapeHtml(a.name)} entfernen">✕</button></span>`).join('')}
          <label class="tp-btn tp-btn-white tp-btn-small cr-file">📷 Buchseite<input type="file" accept="image/*" capture="environment" onchange="crAttachFiles(this, true)" /></label>
          <label class="tp-btn tp-btn-white tp-btn-small cr-file">📎 Datei<input type="file" accept=".pdf,.docx,.txt,image/*" multiple onchange="crAttachFiles(this)" /></label>
          ${pcChipsHtml(own)}
          <span id="crAttBusy" class="tp-meta" hidden>⏳ wird ausgelesen …</span>
        </div>
      </div>
    </div>`;
}

function crSetBookInfo(v) {
  const text = String(v || '').trim();
  const les = text ? crEnsureLesson() : crLesson();
  crLoose.bookInfo = les ? '' : text;
  if (!les || (les.bookInfo || '') === text) return;
  les.bookInfo = text;
  commitChange();
  renderAiContextLessons();
  flashSaved();
}

async function crAttachFiles(input, book = false) {
  const files = Array.from(input.files || []);
  input.value = '';
  if (!files.length) return;
  const busy = document.getElementById('crAttBusy');
  if (busy) busy.hidden = false;
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect').value);
  const { atts, topic } = await bpFilesToAttachments(files, { course, book });
  const added = atts.length;
  if (added) {
    const les = crEnsureLesson() || crLoose;   // erst jetzt: Abbrechen legt keine Stunde an
    les.attachments = [...(les.attachments || []), ...atts];
    const top = document.getElementById('aiTopic');
    if (topic && top && !top.value.trim()) top.value = topic;
    commitChange();
    showToast((added === 1 ? 'Angehängt' : `${added} Dateien angehängt`) + (les === crLoose ? '.' : ' und an der Stunde gespeichert.'));
  }
  renderAiContextLessons();
  crRenderLessonBox();
}

function crRemoveAttachment(id) {
  const les = crLesson();
  const att = crOwn().attachments.find(a => a.id === id);
  const saved = !!les && (les.attachments || []).some(a => a.id === id);
  if (!att || !confirm(`„${att.name}“ ${saved ? 'von der Stunde ' : ''}entfernen?`)) return;
  crLoose.attachments = crLoose.attachments.filter(a => a.id !== id);
  if (saved) { les.attachments = les.attachments.filter(a => a.id !== id); commitChange(); }
  renderAiContextLessons();
  crRenderLessonBox();
}

/* Beim Erstellen: Thema an die Stunde schreiben, wenn sie noch keines hat */
function crTopicToLesson() {
  const les = crLesson();
  const topic = (document.getElementById('aiTopic')?.value || '').trim();
  if (les && topic && !String(les.topic || '').trim()) {
    les.topic = topic;
    commitChange();
  }
}
