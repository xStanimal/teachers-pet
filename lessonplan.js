/* =========================================================
   LEHRERANSICHT: VERLAUFSPLAN + MATERIAL ZUR STUNDE
   „Komplette Stunde“ und „Einzelne Stundenphase“ erzeugen einen Verlaufsplan für die Lehrkraft
   (schlicht oder ausführlich für einen Unterrichtsbesuch). Das Schülermaterial zu den Phasen
   entsteht danach einzeln im normalen Arbeitsblatt-Design (M1, M2, …) und wird mit dem Plan
   zusammen gespeichert, gedruckt und exportiert. Wird nach main.js geladen.
   ========================================================= */

const LP_TYPES = ['full_lesson', 'lesson_phase'];
const LP_MAX_MATERIALS = 4;
const LP_DEFAULT_MINUTES = { full_lesson: 45, lesson_phase: 20 };
/* Ganze Stunde: Länge aus dem Stundenplan (Doppelstunde = 90 Min., eigene Stundendauer), sonst 45 */
function lpDefaultMinutes(type) {
  if (type === 'full_lesson' && typeof schCurrentLessonMinutes === 'function') return schCurrentLessonMinutes() || LP_DEFAULT_MINUTES.full_lesson;
  return LP_DEFAULT_MINUTES[type] || 45;
}

/* Spalten des Verlaufsplans: schlicht (Alltag) bzw. ausführlich wie im Referendariat */
const LP_COLUMNS = {
  simple: [
    { key: 'time', label: 'Zeit', width: 9 },
    { key: 'phase', label: 'Phase', width: 15 },
    { key: 'flow', label: 'Ablauf', width: 54 },
    { key: 'media', label: 'Sozialform / Material', width: 22 }
  ],
  visit: [
    { key: 'time', label: 'Zeit', width: 7 },
    { key: 'phase', label: 'Phase', width: 12 },
    { key: 'teacher', label: 'Lehrerhandeln', width: 27 },
    { key: 'students', label: 'Erwartetes Schülerhandeln', width: 27 },
    { key: 'social', label: 'Sozialform', width: 10 },
    { key: 'media', label: 'Medien / Material', width: 17 }
  ]
};

const AI_LESSON_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Thema der Stunde bzw. Phase.' },
    notes: { type: 'string', description: 'Kurze Annahmen oder Hinweise an die Lehrkraft, sonst leer.' },
    goal: { type: 'string', description: 'Stundenziel in einem Satz, z. B. "Die SuS können …".' },
    competencies: {
      type: 'array',
      description: 'Nur beim Unterrichtsbesuch: 2 bis 4 operationalisierte Teilziele bzw. Kompetenzen. Sonst leer.',
      items: { type: 'string' }
    },
    prerequisites: { type: 'string', description: 'Nur beim Unterrichtsbesuch: Lernvoraussetzungen in 1–3 Sätzen. Sonst leer.' },
    phases: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          minutes: { type: 'integer', description: 'Dauer der Phase in Minuten.' },
          phase: { type: 'string', description: 'Name der Phase, z. B. Einstieg, Erarbeitung, Sicherung.' },
          teacher: { type: 'string', description: 'Lehrerhandeln bzw. Ablauf. Impulse und Arbeitsaufträge wörtlich in »…«.' },
          students: { type: 'string', description: 'Erwartetes Schülerhandeln. Im schlichten Plan leer.' },
          socialForm: { type: 'string', description: 'Sozialform als Kürzel: EA, PA, GA, UG, LV, SV oder Plenum.' },
          media: { type: 'string', description: 'Medien, z. B. Tafel, Beamer, Buch S. 34.' },
          material: { type: 'string', description: 'Kennung des Materials dieser Phase (z. B. "M1") oder leer.' }
        },
        required: ['minutes', 'phase', 'teacher', 'students', 'socialForm', 'media', 'material']
      }
    },
    reserve: { type: 'string', description: 'Didaktische Reserve: konkrete Zusatzaufgabe für schnelle Gruppen oder Zeitüberschuss.' },
    homework: { type: 'string', description: 'Hausaufgabe oder leer.' },
    board: { type: 'string', description: 'Tafelbild als einfaches HTML.' },
    materials: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Kennung M1, M2, …' },
          title: { type: 'string', description: 'Titel des Materials.' },
          brief: { type: 'string', description: 'Auftrag für das Material: Inhalt, Aufgabenarten, Niveau, 2–4 Sätze.' },
          minutes: { type: 'integer', description: 'Bearbeitungszeit der Schüler in Minuten.' }
        },
        required: ['id', 'title', 'brief', 'minutes']
      }
    }
  },
  required: ['title', 'goal', 'phases', 'reserve', 'homework', 'board', 'materials']
};

let activeLessonPlan = null;   // { …Plan, materials: [{ id, title, brief, minutes, html }] }
let activePlanView = 'plan';   // 'plan' oder Kennung eines Materials (M1, …)

function isLessonPlanType(type) {
  return LP_TYPES.includes(type);
}

function aiPlanVisitSelected() {
  return document.querySelector('input[name="aiPlanMode"]:checked')?.value === 'visit';
}

/* Auswahl „Unterrichtsbesuch ja/nein“ nur bei Stundenplanung zeigen */
function updateAiPlanOptions() {
  const box = document.getElementById('aiLessonPlanOptions');
  if (box) box.style.display = isLessonPlanType(document.getElementById('aiPresetType')?.value) ? '' : 'none';
}

/* ---------- Prompt ---------- */

function lessonPlanSystemInstruction() {
  return `Du bist eine erfahrene Lehrkraft und Fachleitung im Studienseminar an einer deutschen Schule (Sekundarstufe I und II). Du planst sofort umsetzbaren, fachlich korrekten Unterricht für die Lehrkraft selbst. Das Ergebnis ist die Lehreransicht, kein Schülerblatt.

QUALITÄT
- Fachliche Korrektheit hat Vorrang. Erfinde keine Fakten, Zitate oder Quellen.
- Bau auf dem auf, was laut Stundenkontext behandelt wurde. Greife Übergabenotizen und Reflexionen der Lehrkraft gezielt auf: Was dort als verbesserungswürdig steht, planst du anders.
- Richte Stundenziel und Kompetenzen am LEHRPLANBEZUG aus dem KLASSENPROFIL aus (Kompetenzbereiche des Fachs, Anforderungsniveau von Jahrgang und Schulform) und plane passend zum Lernstand der Lerngruppe.
- Fehlen wichtige Informationen, triff eine sinnvolle Annahme und nenne sie kurz in "notes".
- Schreibe keine Namen von Schülerinnen und Schülern.

VERLAUF (Feld "phases")
- Folge einem üblichen Artikulationsschema: Einstieg/Motivation, Problemstellung bzw. Zielangabe, Erarbeitung, Sicherung bzw. Präsentation, Übung/Anwendung, Reflexion bzw. Abschluss. Passe die Phasen an Thema und Fach an.
- Die Minuten aller Phasen ergeben zusammen genau die STUNDENLÄNGE aus dem Kontext. Die didaktische Reserve zählt nicht mit.
- Sozialform als Kürzel: EA, PA, GA, UG (Unterrichtsgespräch), LV (Lehrervortrag), SV (Schülervortrag), Plenum.
- Bei UNTERRICHTSBESUCH: ja planst du ausführlich wie im Referendariat: Lehrerhandeln mit Impulsen und Arbeitsaufträgen wörtlich in »…«, erwartetes Schülerhandeln konkret, Stundenziel als »Die SuS können …«, 2–4 operationalisierte Teilziele bzw. Kompetenzen, Lernvoraussetzungen kurz, eine konkrete didaktische Reserve und eine Sicherung, die das Stundenziel überprüfbar macht.
- Bei UNTERRICHTSBESUCH: nein planst du schlicht und knapp für den Alltag: "teacher" enthält den Ablauf der Phase in 1–2 Sätzen, "students" bleibt leer, "competencies" und "prerequisites" bleiben leer. Stundenziel, Reserve und Hausaufgabe trotzdem angeben.
- Bei einer EINZELNEN STUNDENPHASE planst du nur diese Phase, gegliedert in 2–4 Schritte als "phases".

MATERIAL (Feld "materials")
- Für jede Phase, in der die Schülerinnen und Schüler mit eigenem Material arbeiten (Arbeitsblatt, Infotext, Übung, Stationskarte), legst du genau ein Material an: Kennung M1, M2, … (höchstens ${LP_MAX_MATERIALS}). Trage die Kennung in "material" der Phase ein.
- Kein Material für reine Gespräche, Lehrervorträge oder das Tafelbild.
- Das Material selbst schreibst du hier nicht. Gib in "brief" einen präzisen Auftrag (Inhalt, Aufgabenarten, Niveau, Bezug zur Phase) und in "minutes" die Bearbeitungszeit. Die App erstellt die Arbeitsblätter danach einzeln.

TAFELBILD (Feld "board")
- So, wie es am Ende der Stunde an der Tafel steht: übersichtlich, mit Überschrift, knapp. Erlaubtes HTML: p, b, i, u, br, ul, ol, li, table, tr, th, td, span. Keine Styles, Skripte oder Bilder.

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt (ohne Markdown-Rahmen) mit den Feldern title, notes, goal, competencies, prerequisites, phases (minutes, phase, teacher, students, socialForm, media, material), reserve, homework, board und materials (id, title, brief, minutes). Texte in phases, goal, reserve und homework sind reiner Text ohne HTML. Jede Phase steht genau einmal in "phases", die Phasen schließen lückenlos aneinander an.`;
}

/* Zusatz für den Kontext: Art der Planung und Länge */
function lessonPlanContextLines(type, visit, minutes) {
  const len = minutes || lpDefaultMinutes(type);
  let t = `UNTERRICHTSBESUCH: ${visit ? 'ja (ausführlicher Verlaufsplan wie im Referendariat)' : 'nein (schlichter Verlaufsplan für den Alltag)'}\n`;
  t += type === 'lesson_phase'
    ? `EINZELNE STUNDENPHASE: ja, Länge der Phase ca. ${len} Minuten\n`
    : `STUNDENLÄNGE: ${len} Minuten\n`;
  return t;
}

/* Reflexionen der Lehrkraft aus früheren Stunden zum selben Thema (auch nicht ausgewählte Stunden) */
function lpTopicWords(text) {
  return new Set(String(text || '').toLowerCase().split(/[^a-zäöüß0-9]+/i).filter(w => w.length >= 4));
}

function relatedReflections(courseId, selectedLessons, extraText) {
  const words = lpTopicWords([...selectedLessons.map(l => l.topic), extraText].join(' '));
  const selectedIds = new Set(selectedLessons.map(l => l.id));
  return state.lessons
    .filter(l => l.courseId === courseId && !selectedIds.has(l.id) && (l.reflection || '').trim())
    .filter(l => [...lpTopicWords(l.topic)].some(w => words.has(w)))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);
}

/* ---------- Normalisieren der KI-Antwort ---------- */

function lpText(v, max = 2000) {
  return String(v ?? '').replace(/<[^>]*>/g, '').trim().slice(0, max);
}

function normalizeLessonPlan(parsed, ctx) {
  const phases = (Array.isArray(parsed.phases) ? parsed.phases : []).map(p => ({
    minutes: Math.max(0, Math.min(parseInt(p.minutes, 10) || 0, 180)),
    phase: lpText(p.phase, 80),
    teacher: lpText(p.teacher),
    students: lpText(p.students),
    socialForm: lpText(p.socialForm, 40),
    media: lpText(p.media, 300),
    material: lpText(p.material, 8).toUpperCase()
  }));
  const materials = (Array.isArray(parsed.materials) ? parsed.materials : [])
    .slice(0, LP_MAX_MATERIALS)
    .map((m, i) => ({
      id: /^M\d+$/i.test(m.id || '') ? String(m.id).toUpperCase() : `M${i + 1}`,
      title: lpText(m.title, 120) || `Material ${i + 1}`,
      brief: lpText(m.brief, 1500),
      minutes: Math.max(0, Math.min(parseInt(m.minutes, 10) || 0, 90)),
      html: ''
    }));
  const known = new Set(materials.map(m => m.id));
  phases.forEach(p => { if (p.material && !known.has(p.material)) p.material = ''; });
  return {
    id: uid('plan'),
    type: ctx.type,
    visit: !!ctx.visit,
    landscape: !!ctx.visit,
    bundleSolutions: true,
    length: ctx.minutes || lpDefaultMinutes(ctx.type),
    courseId: ctx.course ? ctx.course.id : '',
    title: lpText(parsed.title, 160) || 'Verlaufsplan',
    notes: lpText(parsed.notes, 800),
    meta: { course: ctx.course ? ctx.course.name : '', date: ctx.date || '', slot: ctx.slot || '', room: '' },
    goal: lpText(parsed.goal, 600),
    competencies: (Array.isArray(parsed.competencies) ? parsed.competencies : []).map(x => lpText(x, 300)).filter(Boolean).slice(0, 6),
    prerequisites: lpText(parsed.prerequisites, 800),
    phases,
    reserve: lpText(parsed.reserve, 800),
    homework: lpText(parsed.homework, 600),
    board: sanitizeAiHtml(parsed.board || ''),
    materials,
    reflections: ctx.reflections || [],
    savedTo: null
  };
}

/* ---------- Erzeugen ---------- */

function lpMaterialEffort(effort) {
  return ['high', 'xhigh', 'max'].includes(effort) ? 'medium' : effort;
}

/* Prüft einen frisch erzeugten Plan auf grobe Mängel; Rückgabe = kurze Beschreibung oder '' */
function lpPlanProblem(plan) {
  const out = [];
  const sum = lpTotalMinutes(plan);
  if (plan.length && sum < plan.length * 0.85) out.push(`nur ${sum} von ${plan.length} Minuten verplant`);
  const seen = new Set();
  if (plan.phases.some(p => { const k = `${p.phase}|${p.teacher}`; const dup = seen.has(k); seen.add(k); return dup; })) out.push('Phasen doppelt');
  if (plan.visit && plan.phases.filter(p => !String(p.students || '').trim()).length > plan.phases.length / 2) out.push('erwartetes Schülerhandeln fehlt');
  if (plan.type === 'full_lesson' && !String(plan.board || '').trim()) out.push('Tafelbild fehlt');
  return out.join(', ');
}

async function runLessonPlanGeneration() {
  if (!closeQuickTest() || !closeWsVersions()) return;
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  const effort = currentAiThinking(aiCfg, model);

  const btn = document.getElementById('aiGenerateBtn');
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  if (activeLessonPlan && !activeLessonPlan.savedTo &&
      !confirm('Der geöffnete Verlaufsplan ist noch nicht an einer Stunde gespeichert und wird ersetzt. Trotzdem neu planen?')) return;
  draftNewSession({ ai: true });   // drafts.js

  btn.disabled = true;
  status.style.display = 'block';
  const visit = aiPlanVisitSelected();
  setStatus(`⏳ ${aiModelLabel(model)} plant die Stunde${visit ? ' (Unterrichtsbesuch, ausführlich)' : ''}…`);

  const payload = buildAiPromptPayload();
  const les = activeAiLessonId ? state.lessons.find(l => l.id === activeAiLessonId) : null;
  try {
    const planCtx = {
      type: payload.type, visit, minutes: getAiDurationMinutes(), course: payload.course,
      date: les ? les.date : '', slot: les ? (les.slot || '') : '', reflections: payload.reflections || []
    };
    const askPlan = (userText) => aiGenerate({
      cfg: aiCfg, model, system: payload.systemInstruction, userText, schema: AI_LESSON_PLAN_SCHEMA,
      effort, timeoutMs: aiTimeoutMs(model, 'sheet'), onStatus: setStatus, onProgress: setStatus
    });
    let { text, usedFallback } = await askPlan(payload.contextText);
    let plan = normalizeLessonPlan(parseAiJson(text), planCtx);
    // Unvollständiger Plan (zu wenig Zeit verplant, doppelte Phasen …): einmal neu planen lassen. Zählt als derselbe Auftrag.
    const problem = lpPlanProblem(plan);
    if (problem) {
      setStatus(`⏳ Der erste Entwurf war unvollständig (${problem}). ${aiModelLabel(model)} plant noch einmal…`);
      const again = await askPlan(`${payload.contextText}\n\nHINWEIS: Ein erster Entwurf war unvollständig (${problem}). Plane die Stunde vollständig neu und halte alle Vorgaben ein.`);
      const plan2 = normalizeLessonPlan(parseAiJson(again.text), planCtx);
      if (!lpPlanProblem(plan2) || lpTotalMinutes(plan2) > lpTotalMinutes(plan)) { plan = plan2; usedFallback = again.usedFallback; }
    }
    activeLessonPlan = plan;
    showLessonPlanView('plan');
    draftAiFinished(true);   // drafts.js

    let made = 0;
    for (let i = 0; i < plan.materials.length; i++) {
      const mat = plan.materials[i];
      setStatus(`⏳ Erstelle Material ${mat.id} von ${plan.materials.length} im Arbeitsblatt-Design: „${mat.title}“…`);
      try {
        // Material mit höchstens mittlerer Denktiefe: hohe Denktiefe dauert bei Sonnet oft über 150 s (Grenze des Servers)
        await generatePlanMaterial(mat, { aiCfg, model, effort: lpMaterialEffort(effort), setStatus });
        made++;
      } catch (err) {
        console.warn('Material fehlgeschlagen', mat.id, err);
        mat.error = err.message || String(err);
      }
    }
    showLessonPlanView('plan');

    const sum = lpTotalMinutes(plan);
    const fail = plan.materials.length - made;
    let info = `✅ Verlaufsplan fertig (${sum} von ${plan.length} Min. verplant)`;
    info += plan.materials.length ? `, ${made} von ${plan.materials.length} Materialien erstellt.` : '.';
    if (fail) info += ` ⚠️ ${fail} Material(ien) fehlgeschlagen, in der Tabelle per „✨ Material“ erneut versuchen.`;
    info = aiFallbackNote(usedFallback) + info;
    if (plan.notes) info += ` Hinweis der KI: ${plan.notes}`;
    setStatus(info + ' Oben zwischen Plan und Material wechseln, alles ist direkt bearbeitbar.');
  } catch (err) {
    const msg = aiErrorText(err, true);
    setStatus('❌ Fehler: ' + msg);
    draftAiFinished(false);   // drafts.js
  } finally {
    btn.disabled = false;
  }
}

/* Ein Material als normales Arbeitsblatt erzeugen (gleicher Prompt wie „Übungs- & Arbeitsblatt“) */
async function generatePlanMaterial(mat, { aiCfg, model, effort, setStatus }) {
  const plan = activeLessonPlan;
  const phase = plan.phases.find(p => p.material === mat.id);
  let extra = `DIESES MATERIAL GEHÖRT ZU EINER GEPLANTEN STUNDE.\nThema der Stunde: ${plan.title}\nStundenziel: ${plan.goal}\n`;
  if (phase) extra += `Phase: ${phase.phase} (${phase.minutes} Min., ${phase.socialForm})\nAblauf der Phase: ${phase.teacher}${phase.students ? ' / Schüler: ' + phase.students : ''}\n`;
  extra += `Auftrag für dieses Material (${mat.id}): ${mat.title}. ${mat.brief}\n`;
  extra += 'Erstelle nur dieses eine Material für die Schülerinnen und Schüler. Keine Hinweise an die Lehrkraft im Blatt.\n';

  const payload = buildAiPromptPayload({ type: 'worksheet', minutes: mat.minutes || 0, extra });
  const { text } = await aiGenerate({
    cfg: aiCfg, model, system: payload.systemInstruction, userText: payload.contextText, schema: AI_WORKSHEET_SCHEMA,
    effort, timeoutMs: aiTimeoutMs(model, 'sheet'), onStatus: setStatus
  });
  const parsed = parseAiJson(text);
  await ensureFigureAssets((parsed.blocks || []).map(b => b && b.figure && b.figure.kind));
  parsed.title = `${mat.id}: ${parsed.title || mat.title}`;
  // im sichtbaren Editor zeichnen, damit Grafikprüfung und Nachbesserung messen können
  showLessonPlanView(mat.id, { skipStore: true });
  renderGeneratedSheetInEditor(parsed, payload.course, 'worksheet');
  await repairProblemFigures(aiCfg, model, effort, payload.systemInstruction, setStatus);
  mat.title = parsed.title.replace(/^M\d+:\s*/, '');
  mat.html = document.getElementById('printArea').innerHTML;
  delete mat.error;
}

/* „✨ Material“ in einer Zeile: Material für diese Phase nachträglich erzeugen */
async function createMaterialForPhase(idx) {
  const plan = activeLessonPlan;
  const phase = plan && plan.phases[idx];
  if (!phase) return;
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  const effort = currentAiThinking(aiCfg, model);
  const status = document.getElementById('aiStatusBanner');
  status.style.display = 'block';
  const setStatus = (msg) => { status.textContent = msg; };

  let mat = phase.material && plan.materials.find(m => m.id === phase.material);
  if (!mat) {
    let n = 1;
    while (plan.materials.some(m => m.id === `M${n}`)) n++;
    mat = { id: `M${n}`, title: phase.phase || `Material ${n}`, brief: `Material für die Phase „${phase.phase}“: ${phase.teacher} ${phase.students}`.trim(), minutes: phase.minutes, html: '' };
    plan.materials.push(mat);
    phase.material = mat.id;
  }
  storeCurrentPlanMaterial();
  setStatus(`⏳ Erstelle ${mat.id}: „${mat.title}“ im Arbeitsblatt-Design…`);
  try {
    await generatePlanMaterial(mat, { aiCfg, model, effort: lpMaterialEffort(effort), setStatus });
    setStatus(`✅ ${mat.id} erstellt und in der Zeile „${phase.phase}“ verlinkt.`);
    showLessonPlanView(mat.id);
  } catch (err) {
    mat.error = err.message || String(err);
    setStatus('❌ Fehler beim Material: ' + mat.error);
    showLessonPlanView('plan');
  }
}

/* ---------- Ansicht wechseln: Plan oder Material im Arbeitsblatt-Editor ---------- */

function storeCurrentPlanMaterial() {
  if (!activeLessonPlan || activePlanView === 'plan') return;
  const mat = activeLessonPlan.materials.find(m => m.id === activePlanView);
  if (mat && mat.html !== undefined) mat.html = document.getElementById('printArea').innerHTML;
}

function showLessonPlanView(view, opts = {}) {
  if (!activeLessonPlan) return;
  if (!opts.skipStore) storeCurrentPlanMaterial();
  const mat = view !== 'plan' && activeLessonPlan.materials.find(m => m.id === view);
  activePlanView = mat ? mat.id : 'plan';
  const onPlan = activePlanView === 'plan';

  document.getElementById('aiAssistantModal').classList.add('lp-active');
  document.getElementById('aiAssistantModal').classList.toggle('lp-on-plan', onPlan);
  if (onPlan) {
    renderLessonPlanSheet();
  } else if (mat.html) {
    const sheet = document.getElementById('printArea');
    sheet.innerHTML = mat.html;
    rerenderAllFigures(sheet);
    refreshFigureWarnings(sheet);
    ensureWorksheetDecor();
    setSelfCheckVisible(!!sheet.querySelector('.ws-selfcheck') && showSelfCheck);
  } else if (!opts.skipStore) {
    // noch nicht erzeugt: leeres Blatt mit Titel, damit man selbst schreiben kann
    document.getElementById('wsHeaderTitle').textContent = `${mat.id}: ${mat.title}`;
    createBlankWorksheet();
    mat.html = document.getElementById('printArea').innerHTML;
  }
  renderLessonPlanTabs();
}

function renderLessonPlanTabs() {
  const bar = document.getElementById('lpTabs');
  if (!bar) return;
  const plan = activeLessonPlan;
  if (!plan) { bar.innerHTML = ''; return; }
  const tab = (id, label, title) =>
    `<button type="button" class="lp-tab${activePlanView === id ? ' active' : ''}" onclick="showLessonPlanView('${id}')" title="${escapeHtml(title || label)}">${escapeHtml(label)}</button>`;
  bar.innerHTML =
    tab('plan', plan.visit ? '📋 Unterrichtsentwurf (Lehrkraft)' : '📋 Verlaufsplan (Lehrkraft)') +
    plan.materials.map(m => tab(m.id, `${m.error ? '⚠️ ' : '📄 '}${m.id}: ${m.title}`.slice(0, 48), m.error ? `Fehlgeschlagen: ${m.error}` : m.title)).join('') +
    '<span style="flex:1"></span>' +
    '<button type="button" class="btn btn-xs" onclick="closeLessonPlan()" title="Plan schließen und zum einzelnen Arbeitsblatt zurückkehren">✕ Plan schließen</button>';
}

function closeLessonPlan(force) {
  if (!activeLessonPlan) return true;
  if (!force && !activeLessonPlan.savedTo &&
      !confirm('Den Verlaufsplan schließen? Er ist noch nicht an einer Stunde gespeichert.')) return false;
  storeCurrentPlanMaterial();
  activeLessonPlan = null;
  activePlanView = 'plan';
  const modal = document.getElementById('aiAssistantModal');
  modal.classList.remove('lp-active', 'lp-on-plan');
  document.getElementById('planArea').innerHTML = '';
  renderLessonPlanTabs();
  return true;
}

/* ---------- Plan-Blatt zeichnen ---------- */

function lpTotalMinutes(plan) {
  return plan.phases.reduce((s, p) => s + (Number(p.minutes) || 0), 0);
}

function lpEditable(path, value, tag = 'span', cls = '') {
  return `<${tag} class="lp-edit ${cls}" contenteditable="true" data-lp="${path}">${escapeHtml(value || '')}</${tag}>`;
}

function lpTimeCell(plan, i) {
  const start = plan.phases.slice(0, i).reduce((s, p) => s + (Number(p.minutes) || 0), 0);
  const p = plan.phases[i];
  return `<span class="lp-min">${lpEditable(`phases.${i}.minutes`, String(p.minutes || 0), 'span', 'lp-num')}′</span>` +
    `<span class="lp-range">${start}–${start + (Number(p.minutes) || 0)}</span>`;
}

function lpMaterialBadge(p) {
  if (!p.material) return '';
  const mat = activeLessonPlan.materials.find(m => m.id === p.material);
  return `<button type="button" class="lp-mat-badge" contenteditable="false" onclick="showLessonPlanView('${p.material}')" title="${escapeHtml(mat ? mat.title : '')}">${escapeHtml(p.material)}</button>`;
}

function lpRowHtml(plan, p, i, cols) {
  const cells = cols.map(c => {
    switch (c.key) {
      case 'time': return `<td class="lp-c-time">${lpTimeCell(plan, i)}</td>`;
      case 'phase': return `<td class="lp-c-phase">${lpEditable(`phases.${i}.phase`, p.phase, 'div')}</td>`;
      case 'teacher': return `<td>${lpEditable(`phases.${i}.teacher`, p.teacher, 'div')}</td>`;
      case 'students': return `<td>${lpEditable(`phases.${i}.students`, p.students, 'div')}</td>`;
      case 'flow': return `<td>${lpEditable(`phases.${i}.teacher`, p.teacher, 'div')}${lpEditable(`phases.${i}.students`, p.students, 'div', 'lp-sus')}</td>`;
      case 'social': return `<td class="lp-c-social">${lpEditable(`phases.${i}.socialForm`, p.socialForm, 'div')}</td>`;
      case 'media': {
        const social = plan.visit ? '' : lpEditable(`phases.${i}.socialForm`, p.socialForm, 'div', 'lp-social-inline');
        return `<td>${social}${lpEditable(`phases.${i}.media`, p.media, 'div')}${lpMaterialBadge(p)}</td>`;
      }
      default: return '<td></td>';
    }
  }).join('');
  const tools = `<div class="lp-row-tools no-print">
      <button type="button" class="btn btn-xs" onclick="moveLessonPhase(${i}, -1)" title="Nach oben">▲</button>
      <button type="button" class="btn btn-xs" onclick="moveLessonPhase(${i}, 1)" title="Nach unten">▼</button>
      <button type="button" class="btn btn-xs btn-purple" onclick="createMaterialForPhase(${i})" title="${p.material ? 'Material dieser Phase neu erzeugen' : 'Arbeitsblatt für diese Phase erzeugen und verlinken'}">✨ ${p.material ? 'neu' : 'Material'}</button>
      <button type="button" class="btn btn-xs btn-danger" onclick="removeLessonPhase(${i})" title="Phase löschen">✕</button>
    </div>`;
  return `<tr data-row="${i}">${cells.replace(/<\/td>$/, tools + '</td>')}</tr>`;
}

function renderLessonPlanSheet() {
  const plan = activeLessonPlan;
  const area = document.getElementById('planArea');
  if (!plan || !area) return;
  const cols = plan.visit ? LP_COLUMNS.visit : LP_COLUMNS.simple;
  area.className = 'a4-sheet lp-sheet' + (plan.landscape ? ' lp-landscape' : '') + (plan.visit ? ' lp-visit' : '');
  applyLessonPlanTheme(area, plan.meta.course, plan.courseId);

  const kind = plan.type === 'lesson_phase' ? 'Stundenphase' : (plan.visit ? 'Unterrichtsentwurf · Unterrichtsbesuch' : 'Verlaufsplan');
  const metaDate = plan.meta.date ? formatGermanDate(plan.meta.date) : '';
  const comps = plan.visit
    ? `<div class="lp-goals">
        <div><strong>Stundenziel:</strong> ${lpEditable('goal', plan.goal)}</div>
        <div><strong>Teilziele / Kompetenzen – Die SuS …</strong>
          <ul class="lp-comps" contenteditable="true" data-lp="competencies">${(plan.competencies.length ? plan.competencies : ['…']).map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul></div>
        <div><strong>Lernvoraussetzungen:</strong> ${lpEditable('prerequisites', plan.prerequisites)}</div>
      </div>`
    : `<div class="lp-goals"><div><strong>Stundenziel:</strong> ${lpEditable('goal', plan.goal)}</div></div>`;

  const total = lpTotalMinutes(plan);
  const span = cols.length;
  const extraRow = (label, path, value, cls) => `<tr class="lp-extra ${cls}"><td class="lp-c-time"></td><td class="lp-c-phase"><strong>${label}</strong></td><td colspan="${span - 2}">${lpEditable(path, value, 'div')}</td></tr>`;

  const reflections = (plan.reflections || []).length
    ? `<div class="lp-reflect no-print"><strong>💭 Deine Notizen aus früheren Stunden zum Thema</strong> (flossen in die Planung ein):<ul>${plan.reflections.map(r => `<li><b>${escapeHtml(r.date ? formatGermanDate(r.date) : '')} ${escapeHtml(r.topic || '')}:</b> ${escapeHtml(r.reflection)}</li>`).join('')}</ul></div>`
    : '';

  area.innerHTML = `
    <div class="lp-head">
      <div class="lp-head-main">
        <div class="lp-kind">${kind}</div>
        ${lpEditable('title', plan.title, 'h2', 'lp-title')}
      </div>
      <div class="ws-brand" contenteditable="false"><img src="${WS_LOGO_SRC}" alt="Teacher’s Pet" /><span>Teacher’s Pet</span></div>
    </div>
    <div class="lp-meta">
      <div><strong>Lerngruppe:</strong> ${lpEditable('meta.course', plan.meta.course)}</div>
      <div><strong>Datum:</strong> ${lpEditable('meta.date', metaDate)}</div>
      <div><strong>Stunde:</strong> ${lpEditable('meta.slot', plan.meta.slot)}</div>
      <div><strong>Raum:</strong> ${lpEditable('meta.room', plan.meta.room)}</div>
      <div><strong>Dauer:</strong> ${lpEditable('length', String(plan.length), 'span', 'lp-num')} Min.</div>
    </div>
    ${comps}
    <table class="lp-table">
      <colgroup>${cols.map(c => `<col style="width:${c.width}%">`).join('')}</colgroup>
      <thead><tr>${cols.map(c => `<th>${c.label}</th>`).join('')}</tr></thead>
      <tbody>
        ${plan.phases.map((p, i) => lpRowHtml(plan, p, i, cols)).join('')}
        <tr class="lp-sum"><td class="lp-c-time"><strong id="lpTotal">${total}′</strong></td><td colspan="${span - 1}"><span id="lpTotalHint">${lpTotalHint(plan)}</span></td></tr>
        ${extraRow('Didaktische Reserve', 'reserve', plan.reserve, 'lp-reserve')}
        ${extraRow('Hausaufgabe', 'homework', plan.homework, 'lp-homework')}
      </tbody>
    </table>
    <div class="lp-add no-print"><button type="button" class="btn btn-xs" onclick="addLessonPhase()">+ Phase</button></div>
    <section class="lp-board">
      <h3>Tafelbild</h3>
      <div class="lp-board-box" contenteditable="true" data-lp-html="board">${plan.board || '<p>Tafelbild hier eintragen…</p>'}</div>
    </section>
    ${plan.materials.length ? `<section class="lp-mats"><h3>Material</h3><ul>${plan.materials.map(m => `<li><button type="button" class="lp-mat-badge" onclick="showLessonPlanView('${m.id}')">${escapeHtml(m.id)}</button> ${escapeHtml(m.title)}${m.minutes ? ` <span class="lp-muted">(ca. ${m.minutes} Min.)</span>` : ''}${m.error ? ' <span class="lp-warn no-print">⚠️ nicht erstellt</span>' : ''}</li>`).join('')}</ul></section>` : ''}
    ${reflections}
  `;
  updateLessonPlanToolbar();
}

function lpTotalHint(plan) {
  const total = lpTotalMinutes(plan);
  const len = Number(plan.length) || 0;
  if (!len || total === len) return `Summe der Phasen${len ? ` = ${len} Min.` : ''}`;
  if (total > len) return `<span class="lp-warn">⚠️ ${total - len} Min. zu viel für ${len} Min.</span>`;
  return `<span class="lp-warn-soft">Noch ${len - total} Min. frei (Puffer)</span>`;
}

function applyLessonPlanTheme(el, courseName, courseId) {
  const mode = getWorksheetColorMode();
  WS_THEME_VARS.forEach(v => el.style.removeProperty(v));
  el.classList.toggle('ws-color', mode !== 'bw');
  if (mode === 'bw') return;
  const course = courseId ? state.courses.find(x => x.id === courseId) : null;
  const c = mode === 'petrol' ? WS_PETROL : (course ? detectCourseSubject(course) : detectSubject(courseName || '')).color;
  el.style.setProperty('--ws-accent', c);
  el.style.setProperty('--ws-accent-ink', wsMixColor(c, -0.25));
  el.style.setProperty('--ws-accent-soft', wsMixColor(c, 0.9));
  el.style.setProperty('--ws-accent-line', wsMixColor(c, 0.55));
}

/* Eingaben im Plan zurück in die Daten schreiben (ohne neu zu zeichnen, damit der Cursor bleibt) */
document.addEventListener('input', (e) => {
  const area = document.getElementById('planArea');
  if (!activeLessonPlan || !area || !area.contains(e.target)) return;
  const el = e.target.closest('[data-lp], [data-lp-html]');
  if (!el) return;
  const plan = activeLessonPlan;
  if (el.dataset.lpHtml) { plan[el.dataset.lpHtml] = el.innerHTML; return; }
  const path = el.dataset.lp;
  if (path === 'competencies') {
    plan.competencies = Array.from(el.querySelectorAll('li')).map(li => li.textContent.trim()).filter(x => x && x !== '…');
    return;
  }
  const text = el.textContent.trim();
  const parts = path.split('.');
  if (parts[0] === 'phases') {
    const p = plan.phases[+parts[1]];
    if (!p) return;
    p[parts[2]] = parts[2] === 'minutes' ? (parseInt(text, 10) || 0) : text;
    if (parts[2] === 'minutes') refreshLessonPlanTimes();
  } else if (parts[0] === 'meta') {
    plan.meta[parts[1]] = parts[1] === 'date' ? (parseGermanDateToIso(text) || text) : text;
  } else if (path === 'length') {
    plan.length = parseInt(text, 10) || 0;
    refreshLessonPlanTimes();
  } else {
    plan[path] = text;
  }
});

function parseGermanDateToIso(text) {
  const m = String(text).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}

function refreshLessonPlanTimes() {
  const plan = activeLessonPlan;
  const area = document.getElementById('planArea');
  let start = 0;
  plan.phases.forEach((p, i) => {
    const r = area.querySelector(`tr[data-row="${i}"] .lp-range`);
    if (r) r.textContent = `${start}–${start + (Number(p.minutes) || 0)}`;
    start += Number(p.minutes) || 0;
  });
  const t = document.getElementById('lpTotal');
  if (t) t.textContent = `${start}′`;
  const h = document.getElementById('lpTotalHint');
  if (h) h.innerHTML = lpTotalHint(plan);
}

function addLessonPhase() {
  activeLessonPlan.phases.push({ minutes: 5, phase: 'Neue Phase', teacher: '', students: '', socialForm: '', media: '', material: '' });
  renderLessonPlanSheet();
}

function removeLessonPhase(i) {
  activeLessonPlan.phases.splice(i, 1);
  renderLessonPlanSheet();
}

function moveLessonPhase(i, dir) {
  const ph = activeLessonPlan.phases;
  const j = i + dir;
  if (j < 0 || j >= ph.length) return;
  [ph[i], ph[j]] = [ph[j], ph[i]];
  renderLessonPlanSheet();
}

/* ---------- Werkzeugleiste des Plans ---------- */

function updateLessonPlanToolbar() {
  const plan = activeLessonPlan;
  if (!plan) return;
  const set = (id, on, onText, offText) => {
    const b = document.getElementById(id);
    if (!b) return;
    b.textContent = on ? onText : offText;
    b.className = on ? 'btn btn-xs btn-success' : 'btn btn-xs';
  };
  set('lpVisitBtn', plan.visit, '🎓 Unterrichtsbesuch: An (ausführlich)', '🎓 Unterrichtsbesuch: Aus (schlicht)');
  set('lpLandscapeBtn', plan.landscape, '↔️ Querformat: An', '↕️ Querformat: Aus');
  set('lpBundleSolBtn', plan.bundleSolutions, '🔑 Lösungen im Paket: Ja', '🔑 Lösungen im Paket: Nein');
}

function toggleLessonPlanVisit() {
  activeLessonPlan.visit = !activeLessonPlan.visit;
  if (activeLessonPlan.visit) activeLessonPlan.landscape = true;
  renderLessonPlanSheet();
  renderLessonPlanTabs();
}

function toggleLessonPlanLandscape() {
  activeLessonPlan.landscape = !activeLessonPlan.landscape;
  renderLessonPlanSheet();
}

function toggleLessonPlanBundleSolutions() {
  activeLessonPlan.bundleSolutions = !activeLessonPlan.bundleSolutions;
  updateLessonPlanToolbar();
}

/* ---------- Drucken: Plan allein, Tafelbild als Folie, alles als Paket ---------- */

/* Kopie eines Blatts für das Druckpaket: IDs entfernen (Kopf behält seine Gestaltung über Klassen) */
function lpSheetCopy(html, className, styleText) {
  const sheet = document.createElement('div');
  sheet.className = className;
  if (styleText) sheet.setAttribute('style', styleText);
  sheet.innerHTML = html;
  sheet.querySelectorAll('[id]').forEach(el => {
    if (el.id === 'wsHeaderSubject') el.classList.add('ws-h-subject');
    if (el.id === 'wsHeaderTitle') el.classList.add('ws-h-title');
    el.removeAttribute('id');
  });
  sheet.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
  return sheet;
}

function buildLessonPlanBundle(parts) {
  storeCurrentPlanMaterial();
  const plan = activeLessonPlan;
  const bundle = document.getElementById('lpBundle');
  bundle.innerHTML = '';
  if (parts.plan) {
    renderLessonPlanSheet();
    const area = document.getElementById('planArea');
    bundle.appendChild(lpSheetCopy(area.innerHTML, area.className, area.getAttribute('style')));
  }
  if (parts.board) {
    const board = lpSheetCopy(
      `<div class="lp-foil-head"><span>${escapeHtml(plan.meta.course || '')}</span><span>Tafelbild</span></div><h2 class="lp-foil-title">${escapeHtml(plan.title)}</h2><div class="lp-board-box">${plan.board || ''}</div>`,
      'a4-sheet lp-sheet lp-foil lp-landscape', document.getElementById('planArea').getAttribute('style'));
    bundle.appendChild(board);
  }
  if (parts.materials) {
    const ws = document.getElementById('printArea');
    plan.materials.filter(m => m.html).forEach(m => {
      [false, ...(plan.bundleSolutions ? [true] : [])].forEach(withSol => {
        const cls = ws.className.replace(/\bhide-solutions\b/g, '') + (withSol ? '' : ' hide-solutions');
        const sheet = lpSheetCopy(m.html, cls, ws.getAttribute('style'));
        if (withSol) sheet.querySelector('.ws-h-title')?.insertAdjacentText('beforeend', ' – Lösung');
        bundle.appendChild(sheet);
        rerenderAllFigures(sheet);
      });
    });
  }
  return bundle;
}

/* Druckt, was im Druckpaket #lpBundle liegt (body.lp-print-bundle blendet alles andere aus), und räumt danach auf.
   Gemeinsam für Verlaufsplan, Merkkarten/Tafelbild und alle Fassungen eines Arbeitsblatts. */
function printBundle() {
  const bundle = document.getElementById('lpBundle');
  document.body.classList.add('lp-print-bundle');
  const done = () => {
    document.body.classList.remove('lp-print-bundle');
    bundle.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  if (printTitleKeep === null) setPrintTitle(edTitleText());   // PDF-Dateiname = Name des Materials
  window.print();
}

function printLessonPlanParts(parts) {
  if (!activeLessonPlan) return;
  buildLessonPlanBundle(parts);
  printBundle();
}

function printLessonPlanBundle() { printLessonPlanParts({ plan: true, board: true, materials: true }); }
function printLessonPlanBoard() { printLessonPlanParts({ board: true }); }

/* Druckknopf unten: im Plan nur den Plan, sonst wie bisher das sichtbare Blatt */
function printCurrentAiView() {
  if (activeLessonPlan && activePlanView === 'plan') printLessonPlanParts({ plan: true });
  else if (matPrintCurrent()) return;   // Merkkarten und Tafelbild haben eigene Druckbögen (materials.js)
  else if (examPrintOk()) { setPrintTitle(edTitleText()); window.print(); }
}

/* ---------- Word-Export: Plan, Tafelbild und Material in einer Datei ---------- */

const LP_DOC_CSS = ' .lp-table{border-collapse:collapse; width:100%;} .lp-table th,.lp-table td{border:1px solid #94a3b8; padding:4px 6px; vertical-align:top; font-size:9.5pt;} .lp-table th{background:#e6f3f5;} .lp-kind{color:#08606f; font-weight:bold; font-size:9pt; text-transform:uppercase;} .lp-meta div,.lp-goals div{margin:2px 0;} .lp-board-box{border:2px solid #0c7f92; padding:8px;} .lp-mat-badge{font-weight:bold; color:#08606f;} .lp-sus{color:#475569;} .lp-range{display:none;} .lp-row-tools,.lp-reflect,.lp-add{display:none;}';

/* Word: echte .docx über docx.js; das einfache HTML-.doc bleibt als Rückfall */
function exportLessonPlanDoc() {
  return exportLessonPlanDocx();
}

function exportLessonPlanDocLegacy() {
  const plan = activeLessonPlan;
  storeCurrentPlanMaterial();
  renderLessonPlanSheet();
  const pb = "<br clear=all style='page-break-before:always'>";
  let html = document.getElementById('planArea').innerHTML;
  plan.materials.filter(m => m.html).forEach(m => {
    const holder = lpSheetCopy(m.html, '', '');
    rerenderAllFigures(holder);
    html += pb + holder.innerHTML;
  });
  downloadWorksheetDoc(plan.title, html, false, plan.bundleSolutions, LP_DOC_CSS);
}

/* ---------- Speichern an der Stunde und wieder öffnen ---------- */

function lessonPlanSummary(plan) {
  const phases = plan.phases.map(p => `${p.phase} (${p.minutes}′${p.socialForm ? ', ' + p.socialForm : ''}${p.material ? ', ' + p.material : ''}): ${p.teacher}`).join(' | ');
  return `Verlaufsplan „${plan.title}“. Ziel: ${plan.goal}. ${phases}${plan.homework ? ' | HA: ' + plan.homework : ''}`.slice(0, 900);
}

/* Eintrag für generatedMaterials aus dem offenen Verlaufsplan (auch für Entwürfe, drafts.js) */
function buildLessonPlanEntry(id) {
  const plan = activeLessonPlan;
  storeCurrentPlanMaterial();
  return {
    id: id || uid('mat'),
    kind: 'lessonplan',
    title: `${plan.visit ? 'Unterrichtsentwurf' : 'Verlaufsplan'}: ${plan.title}`,
    createdAt: toISODate(new Date()),
    summary: lessonPlanSummary(plan),
    html: document.getElementById('planArea').innerHTML,   // fürs Herunterladen aus der Speicherübersicht
    plan: Object.assign({}, plan, {
      savedTo: null, reflections: [],
      materials: plan.materials.map(m => ({ id: m.id, title: m.title, brief: m.brief, minutes: m.minutes, html: compactWorksheetHtml(m.html || '') }))
    })
  };
}

function saveLessonPlanToLesson() {
  const plan = activeLessonPlan;
  storeCurrentPlanMaterial();
  renderLessonPlanSheet();
  const courseId = document.getElementById('aiCourseSelect').value;
  const target = findOrCreateAiTargetLesson(courseId, plan.title, plan.meta.date);
  if (!target.topic) target.topic = plan.title;
  if (!(target.content || '').trim()) {
    target.content = plan.phases.map(p => `${p.phase} (${p.minutes}′): ${p.teacher}`).join('\n');
  }
  if (!target.generatedMaterials) target.generatedMaterials = [];
  const stored = buildLessonPlanEntry(plan.savedTo && plan.savedTo.lessonId === target.id ? plan.savedTo.matId : null);
  const idx = target.generatedMaterials.findIndex(m => m.id === stored.id);
  if (idx >= 0) target.generatedMaterials[idx] = stored;
  else target.generatedMaterials.push(stored);
  plan.savedTo = { lessonId: target.id, matId: stored.id };

  commitChange(true);
  renderPlanner();
  draftOnSaved();   // drafts.js
  showToast(`„${plan.title}“ mit ${plan.materials.filter(m => m.html).length} Material(ien) an der Stunde (${formatGermanDate(target.date)}) gespeichert.`);
}

function openStoredLessonPlan(stored, lessonId) {
  if (activeLessonPlan && !closeLessonPlan()) return;
  const plan = JSON.parse(JSON.stringify(stored.plan || {}));
  plan.materials = plan.materials || [];
  plan.phases = plan.phases || [];
  plan.meta = plan.meta || {};
  plan.competencies = plan.competencies || [];
  plan.savedTo = { lessonId, matId: stored.id };
  const les = state.lessons.find(l => l.id === lessonId);
  plan.reflections = les ? relatedReflections(les.courseId, [les], plan.title) : [];
  activeLessonPlan = plan;
  activePlanView = 'plan';
  showLessonPlanView('plan', { skipStore: true });
}

/* Größe eines gespeicherten Plans (für die Speicherübersicht) */
function storedMaterialSize(mat) {
  let size = storageSizeOf(mat.html || '') + storageSizeOf(mat.summary || '');
  if (mat.variants) size += quickTestStoredSize(mat);
  (mat.versions || []).forEach(v => { size += storageSizeOf(v.html || ''); });
  if (mat.plan) size += storageSizeOf(JSON.stringify(mat.plan));
  return size;
}
