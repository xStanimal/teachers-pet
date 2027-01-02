/* =========================================================
   KURZTESTS: HÜ, VOKABEL- UND GRAMMATIKTESTS
   Eigener Modus im KI-Assistenten (Typ „test“): schlichtes Prüfungslayout ohne Fuchs, Tipps,
   Beispiele und Selbstcheck, Punkte je Aufgabe, Lösungsblatt mit Teilpunkten und Notenschlüssel.
   Inhalte optional per Foto der Buchseite (auf dem Gerät gelesen, bookpage.js), die Lehrkraft prüft die
   Kontrollliste, erst dann entsteht der Test. Gespeichert wird nur die Liste, nie das Foto.
   Varianten: Gruppe A/B, Nachschreiben, Nachteilsausgleich. Wird nach app.js geladen.
   ========================================================= */

const QT_TYPE = 'test';
const EX_TYPE = 'exam';      // Klassenarbeit (exam.js) nutzt dieselben Werkzeuge: Prüfungslayout, Varianten, Fassungen, Notenschlüssel
const QT_DEFAULT_MINUTES = 15;
const QT_MAX_PHOTOS = 4;
const QT_PHOTO_MAX_EDGE = 2000;     // reicht für Buchseiten, bleibt weit unter den Grenzen beider Anbieter
const QT_SCHEME_KEY = 'notenmanager_qt_scheme';

const QT_FORMATS = [
  { id: 'luecke', label: 'Lückentext' },
  { id: 'zuordnung', label: 'Zuordnen' },
  { id: 'auswahl', label: 'Multiple Choice' },
  { id: 'richtigfalsch', label: 'Richtig/Falsch mit Begründung' },
  { id: 'kurz', label: 'Kurze Antwort / Übersetzen' },
  { id: 'rechnen', label: 'Kurze Rechenaufgabe' },
  { id: 'offen', label: 'Eine offene Aufgabe' }
];
const QT_DEFAULT_FORMATS = ['luecke', 'zuordnung', 'auswahl', 'kurz', 'offen'];

const QT_FORMAT_PROMPTS = {
  luecke: 'Lückentext (type "luecke")',
  zuordnung: 'Zuordnen (type "zuordnung", figure.kind "matching" mit "example": false)',
  auswahl: 'Multiple Choice (type "auswahl", Kästchen ☐, genau eine richtige Antwort pro Frage, wenn nicht anders angegeben)',
  richtigfalsch: 'Richtig/Falsch mit kurzer Begründung bzw. Korrektur der falschen Aussagen (type "sonstige")',
  kurz: 'Kurze Antwort, Übersetzen oder Formen bilden (type "sonstige" oder "luecke")',
  rechnen: 'Kurze Rechenaufgaben mit Platz für den Rechenweg (type "sonstige", lines 3–5)',
  offen: 'Höchstens EINE offene Aufgabe am Ende (type "freitext"), z. B. Sätze bilden, erklären, begründen'
};

/* Notenschlüssel: Mindestprozent je Note. 1–6: Noten 1 bis 5 (darunter 6), 0–15: 15 bis 1 Punkt (darunter 0). */
const QT_SCHEMES = {
  linear50: { label: '50 % = ausreichend (linear)', t: [87.5, 75, 62.5, 50, 25] },
  ihk: { label: 'IHK-Schlüssel (50 % = ausreichend)', t: [92, 81, 67, 50, 30] },
  p45: { label: '45 % = ausreichend', t: [85, 70, 55, 45, 20] },
  vocab60: { label: 'Vokabeltest streng (60 % = ausreichend)', t: [95, 85, 75, 60, 30] },
  custom: { label: 'Eigene Grenzen…', t: null }
};
const QT_SCHEME_15 = [95, 90, 85, 80, 75, 70, 65, 60, 55, 50, 45, 40, 33, 27, 20];

const AI_QUICKTEST_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Titel des Tests, z. B. "Vokabeltest Unit 2" oder "HÜ Fotosynthese".' },
    notes: { type: 'string', description: 'Kurze Annahmen oder Hinweise an die Lehrkraft, sonst leer.' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Kurze Überschrift, z. B. "Aufgabe 1: Übersetze". Keine Punkte im Label.' },
          type: { type: 'string', enum: AI_BLOCK_TYPES },
          points: { type: 'number', description: 'Punkte dieser Aufgabe (ganze oder halbe Punkte).' },
          html: { type: 'string', description: 'Aufgabenstellung als einfaches HTML.' },
          lines: { type: 'integer', description: 'Schreiblinien, nur bei freitext/fehlersuche/sonstige, sonst 0.' },
          minutes: { type: 'integer', description: 'Geschätzte Bearbeitungszeit in Minuten.' },
          solutionHtml: { type: 'string', description: 'Vollständige Lösung mit Punkteverteilung und Teilpunkten.' },
          figure: AI_FIGURE_SCHEMA
        },
        required: ['label', 'type', 'points', 'html', 'solutionHtml']
      }
    }
  },
  required: ['title', 'blocks']
};

/* Was die KI von den Fotos zurückgibt (alle Felder Pflicht, damit beide Anbieter dieselbe Form liefern) */
const QT_SOURCE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Kurzer Titel, z. B. "Unit 2, S. 38 – Simple Past" oder "Fotosynthese (S. 112)".' },
    pairKind: { type: 'string', enum: ['vocab', 'terms', 'none'], description: 'vocab = Vokabelliste, terms = Fachbegriffe mit Erklärung, none = keine Paare.' },
    leftLabel: { type: 'string', description: 'Spaltenname links, z. B. "Englisch" oder "Begriff".' },
    rightLabel: { type: 'string', description: 'Spaltenname rechts, z. B. "Deutsch" oder "Erklärung".' },
    pairs: {
      type: 'array',
      items: {
        type: 'object',
        properties: { left: { type: 'string' }, right: { type: 'string' } },
        required: ['left', 'right']
      }
    },
    rules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['grammar', 'rule', 'formula'] },
          text: { type: 'string' }
        },
        required: ['kind', 'text']
      }
    },
    hasCalculations: { type: 'boolean', description: 'true, wenn Formeln oder Rechenverfahren abgefragt werden können.' },
    notes: { type: 'string', description: 'Hinweise, z. B. unleserliche Stellen. Sonst leer.' }
  },
  required: ['title', 'pairKind', 'leftLabel', 'rightLabel', 'pairs', 'rules', 'hasCalculations', 'notes']
};

const QT_RULE_KINDS = { grammar: 'Grammatik', rule: 'Merksatz', formula: 'Formel' };

let qtPhotos = [];          // [{ b64, name }] nur im Speicher, wird nie gespeichert
let qtList = null;          // bestätigte Liste { id, title, pairKind, leftLabel, rightLabel, pairs:[{left,right,on}], rules:[{kind,text,on}], calc }
let activeQuickTest = null; // { variants:[{ key, label, html, nta, sp?, baseSig? }], current, savedTo }
// sp = Maßnahmen einer Förderfassung (support.js), nie Namen oder Schüler-IDs; baseSig = Inhalt von Gruppe A beim Anlegen

function isQuickTestType(type) {
  return type === QT_TYPE || type === EX_TYPE;
}

/* Art des offenen bzw. gewählten Prüfungsblatts: 'test' oder 'exam' */
function qtMode() {
  if (activeQuickTest && activeQuickTest.type) return activeQuickTest.type;
  const t = document.getElementById('aiPresetType')?.value;
  return t === EX_TYPE ? EX_TYPE : QT_TYPE;
}

function qtModeName(mode) {
  return (mode || qtMode()) === EX_TYPE ? 'Klassenarbeit' : 'Kurztest';
}

function qtSchema(mode) {
  return (mode || qtMode()) === EX_TYPE ? AI_EXAM_SCHEMA : AI_QUICKTEST_SCHEMA;
}

/* ---------- Optionen im Assistenten ---------- */

function updateQuickTestOptions() {
  const box = document.getElementById('aiQuickTestOptions');
  if (!box) return;
  const type = document.getElementById('aiPresetType')?.value;
  const mat = MAT_PHOTO_TYPES.includes(type);   // Vokabelliste und Merkkarten nutzen Foto und Liste mit (materials.js)
  const on = isQuickTestType(type) || mat;
  box.style.display = on ? '' : 'none';
  box.classList.toggle('qt-for-mat', mat);
  if (!on) return;
  const exam = type === EX_TYPE;
  const fmtWrap = document.getElementById('qtFormatsWrap');
  if (fmtWrap) fmtWrap.style.display = exam || mat ? 'none' : '';
  const lbl = document.getElementById('qtPhotoLabel');
  if (lbl) lbl.textContent = mat
    ? (type === 'vocab_list' ? '📷 Wörter von der Buchseite (optional): Die KI ergänzt Lautschrift und Beispielsätze genau zu diesen Wörtern' : '📷 Regeln von der Buchseite (optional, z. B. Grammatikkasten)')
    : (exam ? '📷 Inhalte von der Buchseite (optional, z. B. Vokabeln und Grammatik der Unit)' : '📷 Inhalte von der Buchseite (empfohlen)');
  const fmt = document.getElementById('qtFormats');
  if (fmt && !fmt.children.length) {
    fmt.innerHTML = QT_FORMATS.map(f =>
      `<label><input type="checkbox" class="qt-format-cb" value="${f.id}" ${QT_DEFAULT_FORMATS.includes(f.id) ? 'checked' : ''} onchange="updateAiThinkingHint()" /> ${escapeHtml(f.label)}</label>`
    ).join('');
  }
  renderQuickTestSavedLists();
  renderQuickTestPhotos();
  renderQuickTestList();
}

function quickTestFormats() {
  const ids = Array.from(document.querySelectorAll('.qt-format-cb:checked')).map(cb => cb.value);
  return ids.length ? ids : QT_DEFAULT_FORMATS.slice();
}

/* Formeln/Rechnungen: automatisch hohe Denktiefe */
function qtNeedsHighThinking() {
  if (!isQuickTestType(document.getElementById('aiPresetType')?.value)) return false;
  if (quickTestFormats().includes('rechnen')) return true;
  if (!qtList) return false;
  return !!qtList.calc || qtList.rules.some(r => r.on && r.kind === 'formula');
}

/* ---------- Fotos ---------- */

async function addQuickTestPhotos(input) {
  await photoAddFiles(qtPhotos, input, QT_MAX_PHOTOS, QT_PHOTO_MAX_EDGE);
  renderQuickTestPhotos();
}

function removeQuickTestPhoto(i) {
  qtPhotos.splice(i, 1);
  renderQuickTestPhotos();
}

function renderQuickTestPhotos() {
  const box = document.getElementById('qtPhotoThumbs');
  const btn = document.getElementById('qtReadBtn');
  if (!box) return;
  box.innerHTML = photoThumbsHtml(qtPhotos, i => `removeQuickTestPhoto(${i})`);
  if (btn) {
    btn.style.display = qtPhotos.length ? '' : 'none';
    btn.textContent = qtPhotos.length > 1 ? `🔍 ${qtPhotos.length} Buchseiten auslesen` : '🔍 Buchseite auslesen';
  }
  const own = document.getElementById('qtReadOwnBtn');
  if (own) {
    own.style.display = qtPhotos.length ? '' : 'none';
  }
}

function qtReadInstruction() {
  return `Du liest Fotos von eigenem Material einer Lehrkraft (Tafelbild, selbst geschriebenes Arbeitsblatt oder Liste) aus, damit eine Lehrkraft daraus einen kurzen Test erstellen kann. Die Lehrkraft prüft dein Ergebnis danach in einer Liste.

REGELN
- Gib nur wieder, was wirklich auf den Fotos steht. Erfinde nichts und ergänze keine Inhalte aus deinem Wissen.
- Vokabellisten: pairKind "vocab". leftLabel ist die Fremdsprache (z. B. "Englisch", "Französisch", "Latein"), rightLabel "Deutsch". Jede Vokabel ist ein Paar. Lautschrift und Seitenverweise weglassen. Mehrere Bedeutungen mit Komma trennen. Unregelmäßige Formen (z. B. "go – went – gone") gehören in "left".
- Fachbegriffe mit Erklärung (z. B. Biologie, Chemie, Physik, Erdkunde, Geschichte): pairKind "terms", leftLabel "Begriff", rightLabel "Erklärung". Erklärung knapp, höchstens etwa 20 Wörter, nah am Buchtext.
- Ohne Paare: pairKind "none", leftLabel und rightLabel leer, pairs leer.
- Grammatikkästen: rules mit kind "grammar". Fasse jede Regel knapp zusammen: Name, Bildung, Signalwörter oder Besonderheiten und ein Beispiel aus dem Buch, z. B. "going-to-future: am/is/are + going to + Infinitiv. Beispiel: I am going to visit my aunt."
- Merksätze, Definitionen in Kästen und Gesetze: kind "rule", wörtlich oder sehr nah am Buchtext.
- Formeln: kind "formula", Formel in einfacher Textschreibweise mit Bedeutung der Zeichen und Einheiten, z. B. "v = s / t (v: Geschwindigkeit in m/s, s: Strecke in m, t: Zeit in s)". Setze hasCalculations auf true, sobald Formeln oder Rechenverfahren vorkommen.
- Übungen und Aufgaben aus dem Buch übernimmst du nicht, nur die Lerninhalte.
- Unleserliche oder abgeschnittene Stellen markierst du mit [?] und erwähnst sie in "notes".
- title: kurzer Titel mit Lehrwerk, Unit bzw. Kapitel und Seitenzahl, soweit erkennbar.`;
}

/* Buchseite: auf dem Gerät lesen (bookpage.js), an die KI gehen nur ausgewählte Stichworte. Vokabelpaare kommen ohne KI in die Liste. */
async function readQuickTestPhotos() {
  if (!qtPhotos.length) return showToast('Bitte zuerst eine Buchseite fotografieren oder hochladen.');
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect').value);
  const raw = await bpOpen({ mode: 'list', photos: qtPhotos, course, purpose: qtPurposeName(true) });
  if (!raw) return;
  const status = document.getElementById('aiStatusBanner');
  status.style.display = 'block';
  status.textContent = qtApplyRead(raw);
}

/* Ausgelesene Inhalte in die Kontrollliste; gibt die Meldung zurück. Die Fotos werden verworfen. */
function qtApplyRead(raw) {
  qtList = normalizeQuickTestList(raw);
  qtPhotos = [];
  renderQuickTestPhotos();
  renderQuickTestList();
  updateAiThinkingHint();
  const n = qtList.pairs.length, r = qtList.rules.length;
  const parts = [];
  if (n) parts.push(`${n} ${qtList.pairKind === 'vocab' ? 'Vokabeln' : 'Begriffe'}`);
  if (r) parts.push(`${r} ${r === 1 ? 'Regel bzw. Merksatz' : 'Regeln bzw. Merksätze'}`);
  return (parts.length ? `✅ Erkannt: ${parts.join(' und ')}. Bitte prüfen, korrigieren und abwählen, was nicht ${qtPurposeName() === qtModeName() ? 'abgefragt werden soll' : 'hinein soll'}. Dann „${qtPurposeName()} erstellen“.` : '⚠️ Auf dem Foto wurden keine Lerninhalte erkannt. Du kannst die Liste auch selbst eintippen.') +
    (raw.notes ? ` Hinweis der KI: ${raw.notes}` : '');
}

/* Eigenes Material (Tafelbild, eigenes Blatt): Die KI liest das ganze Foto. Nie für Seiten aus Büchern. */
async function readOwnQuickTestPhotos() {
  if (!qtPhotos.length) return showToast('Bitte zuerst ein Foto hochladen.');
  if (!confirm('Die KI liest das ganze Foto. Nur für Material, das du selbst gemacht hast, nicht für Seiten aus Büchern oder Arbeitsheften. Fortfahren?')) return;
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  const btn = document.getElementById('qtReadOwnBtn');
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect').value);
  btn.disabled = true;
  status.style.display = 'block';
  setStatus(`⏳ ${aiModelLabel(model)} liest ${qtPhotos.length > 1 ? `${qtPhotos.length} Fotos` : 'das Foto'} aus…`);
  try {
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system: qtReadInstruction(),
      userText: `Kurs: ${course ? course.name : 'unbekannt'}. Lies die Lerninhalte aus ${qtPhotos.length > 1 ? `diesen ${qtPhotos.length} Fotos (zusammen auswerten)` : 'diesem Foto'} für ${qtPurposeName(true)} aus.`,
      images: qtPhotos.map(p => p.b64), schema: QT_SOURCE_SCHEMA, effort: 'medium',
      timeoutMs: aiTimeoutMs(model, 'quick'), onStatus: setStatus, onProgress: setStatus
    });
    const parsed = parseAiJson(text);
    setStatus(aiFallbackNote(usedFallback, true) + qtApplyRead(parsed));
  } catch (err) {
    setStatus('❌ Fehler beim Auslesen: ' + aiErrorText(err));
  } finally {
    btn.disabled = false;
  }
}

/* Wofür die Liste gerade dient: Kurztest/Klassenarbeit oder Vokabelliste/Merkkarten (materials.js) */
function qtPurposeName(withArticle) {
  const t = document.getElementById('aiPresetType')?.value;
  if (t === 'vocab_list') return withArticle ? 'eine Vokabelliste' : 'Vokabelliste';
  if (t === 'rule_card') return 'Merkkarten';
  return withArticle ? `einen ${qtModeName()}`.replace('einen Klassenarbeit', 'eine Klassenarbeit') : qtModeName();
}

function normalizeQuickTestList(raw) {
  raw = raw || {};
  const str = (v, max = 400) => String(v ?? '').trim().slice(0, max);
  const pairKind = ['vocab', 'terms'].includes(raw.pairKind) ? raw.pairKind : 'none';
  const pairs = (Array.isArray(raw.pairs) ? raw.pairs : [])
    .map(p => ({ left: str(p && p.left), right: str(p && p.right), on: p && p.on === false ? false : true }))
    .filter(p => p.left || p.right).slice(0, 200);
  const rules = (Array.isArray(raw.rules) ? raw.rules : [])
    .map(r => ({ kind: QT_RULE_KINDS[r && r.kind] ? r.kind : 'rule', text: str(r && r.text, 1500), on: r && r.on === false ? false : true }))
    .filter(r => r.text).slice(0, 40);
  const kind = pairs.length ? (pairKind === 'none' ? 'terms' : pairKind) : pairKind;
  return {
    id: raw.id || uid('qtl'),
    title: str(raw.title, 160) || 'Inhalte für den Kurztest',
    pairKind: kind,
    leftLabel: str(raw.leftLabel, 40) || (kind === 'vocab' ? 'Englisch' : 'Begriff'),
    rightLabel: str(raw.rightLabel, 40) || (kind === 'vocab' ? 'Deutsch' : 'Erklärung'),
    pairs,
    rules,
    calc: !!(raw.hasCalculations || raw.calc)
  };
}

function startEmptyQuickTestList(kind) {
  if (qtList && (qtList.pairs.length || qtList.rules.length) && !confirm('Die aktuelle Liste verwerfen und eine leere beginnen?')) return;
  qtList = normalizeQuickTestList({ title: '', pairKind: kind || 'vocab', pairs: [{ left: '', right: '' }] });
  qtList.pairs = [{ left: '', right: '', on: true }];
  renderQuickTestList();
}

/* ---------- Kontrollliste ---------- */

function renderQuickTestList() {
  const area = document.getElementById('qtListArea');
  if (!area) return;
  const dir = document.getElementById('qtDirectionRow');
  if (!qtList) {
    area.innerHTML = '';
    if (dir) dir.style.display = 'none';
    return;
  }
  const L = qtList;
  const onPairs = L.pairs.filter(p => p.on).length;
  const onRules = L.rules.filter(r => r.on).length;
  const allOn = L.pairs.length > 0 && onPairs === L.pairs.length;
  const pairRows = L.pairs.map((p, i) => `
      <tr class="${p.on ? '' : 'qt-off'}">
        <td><input type="checkbox" data-qt="pair-on" data-i="${i}" ${p.on ? 'checked' : ''} /></td>
        <td><input type="text" class="form-control" data-qt="pair-left" data-i="${i}" value="${escapeHtml(p.left)}" /></td>
        <td><input type="text" class="form-control" data-qt="pair-right" data-i="${i}" value="${escapeHtml(p.right)}" /></td>
        <td><button type="button" class="btn btn-xs" onclick="qtRemoveItem('pairs', ${i})" title="Zeile löschen">✕</button></td>
      </tr>`).join('');
  const ruleRows = L.rules.map((r, i) => `
      <div class="qt-rule ${r.on ? '' : 'qt-off'}">
        <input type="checkbox" data-qt="rule-on" data-i="${i}" ${r.on ? 'checked' : ''} />
        <select class="form-control" data-qt="rule-kind" data-i="${i}">${Object.keys(QT_RULE_KINDS).map(k => `<option value="${k}" ${k === r.kind ? 'selected' : ''}>${QT_RULE_KINDS[k]}</option>`).join('')}</select>
        <textarea class="form-control" rows="2" data-qt="rule-text" data-i="${i}">${escapeHtml(r.text)}</textarea>
        <button type="button" class="btn btn-xs" onclick="qtRemoveItem('rules', ${i})" title="Löschen">✕</button>
      </div>`).join('');

  area.innerHTML = `
    <div class="qt-list">
      <div class="qt-list-head">
        <input type="text" class="form-control" data-qt="title" value="${escapeHtml(L.title)}" placeholder="Titel, z. B. Unit 2, S. 38" />
        <span class="qt-count">${L.pairs.length ? `${onPairs} von ${L.pairs.length} ${L.pairKind === 'vocab' ? 'Vokabeln' : 'Begriffen'}` : ''}${L.pairs.length && L.rules.length ? ' · ' : ''}${L.rules.length ? `${onRules} von ${L.rules.length} Regeln/Merksätzen` : ''} ausgewählt</span>
      </div>
      ${L.pairs.length ? `
      <div class="qt-table-wrap"><table class="qt-table">
        <thead><tr>
          <th><input type="checkbox" data-qt="pair-all" ${allOn ? 'checked' : ''} title="Alle an/aus" /></th>
          <th><input type="text" class="form-control" data-qt="left-label" value="${escapeHtml(L.leftLabel)}" /></th>
          <th><input type="text" class="form-control" data-qt="right-label" value="${escapeHtml(L.rightLabel)}" /></th>
          <th></th>
        </tr></thead>
        <tbody>${pairRows}</tbody>
      </table></div>` : ''}
      ${L.rules.length ? `<div class="qt-rules">${ruleRows}</div>` : ''}
      <div class="qt-list-tools">
        <button type="button" class="btn btn-xs" onclick="qtAddItem('pairs')">+ ${L.pairKind === 'vocab' ? 'Vokabel' : 'Begriff'}</button>
        <button type="button" class="btn btn-xs" onclick="qtAddItem('rules')">+ Regel / Merksatz / Formel</button>
        <select class="btn btn-xs" data-qt="pair-kind" title="Art der Liste">
          <option value="vocab" ${L.pairKind === 'vocab' ? 'selected' : ''}>Vokabeln (Sprache / Deutsch)</option>
          <option value="terms" ${L.pairKind !== 'vocab' ? 'selected' : ''}>Begriffe (Begriff / Erklärung)</option>
        </select>
        <button type="button" class="btn btn-xs btn-success" onclick="saveQuickTestListToLesson()">💾 Liste an Stunde speichern</button>
        ${L.pairs.length ? '<button type="button" class="btn btn-xs" onclick="vocabFromQuickTestList()" title="Sofort eine Lernliste zum Abschreiben und Abdecken daraus machen, ohne KI">📒 Lernliste daraus</button>' : ''}
        <button type="button" class="btn btn-xs" onclick="clearQuickTestList()">Liste verwerfen</button>
      </div>
      <div class="hint">${qtPurposeName() === qtModeName()
        ? 'Nur angehakte Einträge kommen in den Test. Gespeichert wird nur diese Liste, nicht das Foto. So kannst du später ohne neues Foto einen weiteren Test oder eine Gruppe B erstellen.'
        : `Nur angehakte Einträge kommen in die ${qtPurposeName()}. Gespeichert wird nur diese Liste, nicht das Foto. „📒 Lernliste daraus“ legt die Liste sofort ohne KI an.`}</div>
    </div>`;
  renderQuickTestDirection();
}

function renderQuickTestDirection() {
  const row = document.getElementById('qtDirectionRow');
  const sel = document.getElementById('qtDirectionSelect');
  if (!row || !sel) return;
  const show = !!(qtList && qtList.pairs.some(p => p.on));
  row.style.display = show ? '' : 'none';
  if (!show) return;
  const prev = sel.value || 'lr';
  const l = qtList.leftLabel || 'links', r = qtList.rightLabel || 'rechts';
  sel.innerHTML = `<option value="lr">${escapeHtml(l)} → ${escapeHtml(r)}</option><option value="rl">${escapeHtml(r)} → ${escapeHtml(l)}</option><option value="mix">gemischt</option>`;
  sel.value = prev;
}

/* Eingaben in der Liste zurückschreiben (Ereignis-Delegation am Container) */
function handleQuickTestListInput(e) {
  const el = e.target;
  const what = el && el.dataset ? el.dataset.qt : null;
  if (!what || !qtList) return;
  const i = parseInt(el.dataset.i, 10);
  switch (what) {
    case 'title': qtList.title = el.value; return;
    case 'left-label': qtList.leftLabel = el.value; renderQuickTestDirection(); return;
    case 'right-label': qtList.rightLabel = el.value; renderQuickTestDirection(); return;
    case 'pair-left': qtList.pairs[i].left = el.value; return;
    case 'pair-right': qtList.pairs[i].right = el.value; return;
    case 'rule-text': qtList.rules[i].text = el.value; return;
    case 'rule-kind': qtList.rules[i].kind = el.value; updateAiThinkingHint(); return;
    case 'pair-on': qtList.pairs[i].on = el.checked; break;
    case 'rule-on': qtList.rules[i].on = el.checked; break;
    case 'pair-all': qtList.pairs.forEach(p => { p.on = el.checked; }); break;
    case 'pair-kind':
      qtList.pairKind = el.value;
      if (el.value === 'terms' && qtList.leftLabel === 'Englisch') { qtList.leftLabel = 'Begriff'; qtList.rightLabel = 'Erklärung'; }
      if (el.value === 'vocab' && qtList.leftLabel === 'Begriff') { qtList.leftLabel = 'Englisch'; qtList.rightLabel = 'Deutsch'; }
      break;
    default: return;
  }
  // Ein-/Ausschalten: Zähler und Markierung neu zeichnen (Fokus geht dabei nicht verloren, weil Checkbox)
  renderQuickTestList();
  updateAiThinkingHint();
}

function qtAddItem(kind) {
  if (!qtList) qtList = normalizeQuickTestList({ pairKind: 'vocab' });
  if (kind === 'pairs') qtList.pairs.push({ left: '', right: '', on: true });
  else qtList.rules.push({ kind: 'rule', text: '', on: true });
  renderQuickTestList();
  const sel = kind === 'pairs' ? '[data-qt="pair-left"]' : '[data-qt="rule-text"]';
  const inputs = document.querySelectorAll(`#qtListArea ${sel}`);
  if (inputs.length) inputs[inputs.length - 1].focus();
}

function qtRemoveItem(kind, i) {
  if (!qtList) return;
  qtList[kind].splice(i, 1);
  renderQuickTestList();
  updateAiThinkingHint();
}

function clearQuickTestList() {
  if (qtList && !confirm('Liste verwerfen? Gespeicherte Listen an Stunden bleiben erhalten.')) return;
  qtList = null;
  renderQuickTestList();
  updateAiThinkingHint();
}

/* Liste ohne leere Einträge, für Prompt und Speicher */
function qtCleanList(list) {
  if (!list) return null;
  return {
    id: list.id, title: (list.title || '').trim(), pairKind: list.pairKind, leftLabel: list.leftLabel, rightLabel: list.rightLabel,
    pairs: list.pairs.filter(p => (p.left || '').trim() || (p.right || '').trim()).map(p => ({ left: p.left.trim(), right: p.right.trim(), on: !!p.on })),
    rules: list.rules.filter(r => (r.text || '').trim()).map(r => ({ kind: r.kind, text: r.text.trim(), on: !!r.on })),
    calc: !!list.calc
  };
}

function saveQuickTestListToLesson() {
  const list = qtCleanList(qtList);
  if (!list || (!list.pairs.length && !list.rules.length)) return showToast('Die Liste ist noch leer.');
  const courseId = document.getElementById('aiCourseSelect').value;
  const les = findOrCreateAiTargetLesson(courseId, list.title || 'Kurztest');
  storeQuickTestListAt(les, list);
  commitChange(true);
  renderPlanner();
  renderQuickTestSavedLists();
  showToast(`Liste „${list.title || 'Kurztest'}“ an der Stunde vom ${formatGermanDate(les.date)} gespeichert.`);
}

function storeQuickTestListAt(les, list) {
  if (!les.testLists) les.testLists = [];
  const entry = { ...list, savedAt: toISODate(new Date()) };
  const idx = les.testLists.findIndex(x => x.id === list.id);
  if (idx > -1) les.testLists[idx] = entry;
  else les.testLists.push(entry);
}

/* Gespeicherte Listen aller Stunden dieses Kurses, neueste zuerst */
function quickTestSavedLists() {
  const courseId = document.getElementById('aiCourseSelect')?.value;
  const out = [];
  state.lessons.filter(l => l.courseId === courseId).forEach(les => {
    (les.testLists || []).forEach(list => out.push({ les, list }));
  });
  return out.sort((a, b) => (b.les.date || '').localeCompare(a.les.date || ''));
}

function renderQuickTestSavedLists() {
  const sel = document.getElementById('qtSavedListSelect');
  if (!sel) return;
  const items = quickTestSavedLists();
  sel.style.display = items.length ? '' : 'none';
  sel.innerHTML = '<option value="">📚 Gespeicherte Liste laden…</option>' + items.map(({ les, list }) =>
    `<option value="${les.id}|${list.id}">${escapeHtml(formatGermanDate(les.date))}: ${escapeHtml(list.title || 'Liste')} (${list.pairs.length + list.rules.length})</option>`).join('');
}

function loadQuickTestList(value) {
  const sel = document.getElementById('qtSavedListSelect');
  if (sel) sel.value = '';
  if (!value) return;
  const [lesId, listId] = value.split('|');
  const les = state.lessons.find(l => l.id === lesId);
  const list = les && (les.testLists || []).find(x => x.id === listId);
  if (!list) return;
  qtList = normalizeQuickTestList(JSON.parse(JSON.stringify(list)));
  renderQuickTestList();
  updateAiThinkingHint();
  showToast(`Liste „${list.title}“ geladen.`);
}

/* ---------- Prompt ---------- */

/* Oberstufe: bis 20 Minuten schnell korrigierbar, darüber wie eine kleine Klausur (Material, offene Aufgaben, AFB I–III) */
const QT_UPPER_SHORT_MAX = 20;

function qtTestProfile(course) {
  const minutes = getAiDurationMinutes() || QT_DEFAULT_MINUTES;
  const p = course ? courseProfile(course) : {};
  const upper = erDefaults(p.grade, p.courseType).upper;   // examrules.js
  const klausur = upper && minutes > QT_UPPER_SHORT_MAX;
  const round5 = (x) => Math.max(5, Math.round(x / 5) * 5);
  return {
    minutes, upper, klausur,
    tasks: minutes >= 60 ? '3 bis 5' : '2 bis 4',
    pointsMin: round5(minutes * 0.55), pointsMax: round5(minutes * 0.8)
  };
}

function qtScopeRules(t) {
  if (!t.klausur) {
    return `UMFANG
- Halte die BEARBEITUNGSZEIT ein: Die geschätzten Minuten aller Aufgaben ergeben zusammen diese Zeit. Der Test passt auf eine A4-Seite, höchstens auf zwei.
- 3 bis 5 Aufgaben. Nutze die GEWÜNSCHTEN FORMATE und ordne vom Einfachen zum Schwierigeren. Höchstens eine offene Aufgabe, und zwar am Ende.
- Schnell zu korrigieren: eindeutige Antworten, kurze Lücken, klare Zuordnungen.${t.upper ? `
- OBERSTUFE: Prüfe auf dem Niveau der gymnasialen Oberstufe mit Fachsprache und fachlichen Zusammenhängen, nicht nur einzelne Begriffe. Mindestens eine Aufgabe verlangt Anwenden, Erklären oder Begründen.` : ''}`;
  }
  return `UMFANG UND NIVEAU (Oberstufe, wie eine kleine Klausur)
- Die geschätzten Minuten aller Aufgaben füllen zusammen 85 bis 95 Prozent der BEARBEITUNGSZEIT, der Rest ist Zeit zum Lesen und Kontrollieren. Ein Test, der deutlich früher fertig ist, ist zu kurz.
- ${t.tasks} Aufgaben mit Teilaufgaben a), b), c), die aufeinander aufbauen. Es gibt keine Seitengrenze.
- Mindestens eine Aufgabe arbeitet mit MATERIAL, das vollständig im Test steht, als Absatz "Material M1" im html der Aufgabe: Text, Datentabelle, Versuchsbeschreibung, Fallbeispiel oder Funktionsterm mit Sachkontext, bei Bedarf eine Grafik über "figure". Ein Textmaterial hat etwa 120 bis 250 Wörter. Die Aufgabe muss sich nur mit diesem Material und dem Unterrichtsstoff lösen lassen.
- Erfinde keine Quellen und keine Zitate realer Personen. Selbst geschriebenes Material kennzeichnest du mit "(Text für diesen Test verfasst)", erdachte Daten mit "(Beispieldaten)".
- Im Mittelpunkt stehen offene Aufgaben: analysieren, erläutern, berechnen mit Rechenweg, vergleichen, begründen, beurteilen. Lückentext, Zuordnen und Ankreuzen höchstens in EINER kurzen Einstiegsaufgabe mit höchstens 20 Prozent der Punkte. Das gilt auch, wenn unter GEWÜNSCHTE FORMATE mehr davon steht.
- Anforderungsbereiche nach Punkten: etwa 30 Prozent Wiedergeben (AFB I), 40 Prozent Anwenden und Zusammenhänge (AFB II), 30 Prozent Beurteilen, Begründen und Übertragen (AFB III). Nutze die Operatoren des Fachs für die Oberstufe. Schreib "AFB" nicht ins Blatt für die Schüler.
- Leistungskurs: mehr fachliche Tiefe, komplexeres Material und weniger Hilfen als im Grundkurs.
- Prüfe am Ende: Steht alles, worauf eine Aufgabe verweist (Begriffe, Beschreibungen, Material, Werte), wirklich im Blatt? Verrät keine Aufgabe oder Grafik die Lösung einer anderen?`;
}

function quickTestSystemInstruction(course) {
  const t = qtTestProfile(course);
  return `Du bist eine erfahrene Lehrkraft an einer deutschen Schule (Schwerpunkt ${t.upper ? 'gymnasiale Oberstufe' : 'Sekundarstufe I'}). Du erstellst ${t.klausur
    ? 'schriftliche Tests für die Oberstufe, die nach Anspruch und Aufbau einer kleinen Klausur entsprechen und'
    : 'kurze schriftliche Tests (Hausaufgabenüberprüfung, Vokabeltest, Grammatiktest, kurzer Wissenstest), die'} sofort kopiert und eingesetzt werden können.

INHALT
- Stehen im Kontext BESTÄTIGTE INHALTE, fragst du ausschließlich diese ab. Sie wurden von der Lehrkraft geprüft. Übernimm Schreibweisen und Bedeutungen genau so. Frage nichts ab, was dort nicht steht.
- Ohne bestätigte Inhalte baust du den Test auf dem Stundenkontext auf. Setze nichts voraus, was nicht behandelt wurde.
- Fachliche Korrektheit hat Vorrang. Rechne jede Rechenaufgabe vor der Ausgabe zweimal nach und wähle Zahlen mit gut prüfbaren Ergebnissen.
- Passe Niveau und Sprache der Arbeitsanweisungen an Jahrgang, Schulform, Kursart und Lernstand aus dem KLASSENPROFIL an.
- Schreibe keine Namen von Schülerinnen und Schülern.

${qtScopeRules(t)}

PRÜFUNGSSTIL
- Kein vorgelöstes Beispiel, keine Tipps, keine Hilfen, kein Selbstcheck, kein Infokasten (type "info" nicht verwenden).
- Arbeitsanweisungen knapp und eindeutig mit Operator, z. B. "Übersetze ins Deutsche.", "Ergänze die richtige Form.", "Kreuze die richtige Antwort an."
- Vokabeln: Frage in der VOKABELRICHTUNG ab. Bei "gemischt" ungefähr die Hälfte in jede Richtung, in getrennten Aufgaben. In einer Fremdsprache zählt die Schreibweise.
- Grammatik: Prüfe die bestätigte Regel in mehreren Formaten (Formen bilden, Lücken, Sätze umformen), nicht nur reproduzieren.

PUNKTE UND LÖSUNG
- "points" ist die Gesamtpunktzahl der Aufgabe, ${t.klausur
    ? `nach Aufwand und Anforderung, ganze oder halbe Punkte. Der ganze Test hat ${t.pointsMin} bis ${t.pointsMax} Punkte`
    : 'meist 1 Punkt je Item, ganze oder halbe Punkte. Der ganze Test hat je nach Zeit etwa 15 bis 30 Punkte'}.
- "solutionHtml" enthält die vollständige Lösung und die Punkteverteilung mit Teilpunkten, z. B. "je richtige Übersetzung 1 P.; richtiges Wort mit kleinem Rechtschreibfehler ½ P." oder bei Rechnungen "Ansatz 1 P., Rechnung 1 P., Ergebnis mit Einheit 1 P.". ${t.klausur ? 'Bei offenen Aufgaben ein Erwartungshorizont je Teilaufgabe: die erwarteten Inhalte in Stichpunkten, jeweils mit Punkten.' : 'Bei der offenen Aufgabe ein knapper Erwartungshorizont mit Punkten.'}

FORMAT
- Lücken: <span class='blank-inline'>Antwort</span> mit der richtigen Antwort darin (die App zeigt sie nur auf dem Lösungsblatt), für längere Antworten <span class='blank-inline blank-long'>…</span>. Nie Unterstriche.
- Vokabeln abfragen: Tabelle mit zwei Spalten, links das Wort, rechts eine Lücke mit der Lösung darin <span class='blank-inline blank-long'>…</span>.
- Ankreuzen: Kästchen als ☐, vor jeder richtigen Antwort <span class='ws-mark'>☐</span> (wird nur auf dem Lösungsblatt angekreuzt).
- Aufgaben mit Schreiblinien: solutionHtml ist die Musterlösung, wie sie auf den Linien stehen würde.
- Multiple Choice: jede Option mit ☐ davor, keine Option vorab angekreuzt.
- Richtig/Falsch: Tabelle mit Aussage, "☐ richtig ☐ falsch" und Platz für Begründung bzw. Korrektur.
- Zuordnen: figure.kind "matching" mit "example": false (nichts vorab verbunden), kein zusätzliches Raster im html.
- "lines" (Schreiblinien) nur bei freitext, fehlersuche und sonstige, sonst 0. Etwa eine Linie pro 8 erwartete Wörter, mindestens 2.${t.klausur ? ' Höchstens 14: Braucht eine Antwort mehr Platz, setze lines auf 0 und schreib "Bearbeite die Aufgabe auf einem gesonderten Blatt." dazu.' : ''}
- Erlaubtes HTML: p, b, i, u, br, ul, ol, li, table, tr, th, td, span. Keine Styles, keine Bilder, kein SVG. Wiederhole die Aufgabenüberschrift nicht im html.
- Grafiken nur, wenn die Aufgabe sie wirklich braucht (z. B. Zuordnen, Zahlenstrahl, Diagramm ablesen), über das Feld "figure".

AUFGABENTYPEN (Feld "type")
luecke = Lückentext, zuordnung = Zuordnen, auswahl = Ankreuzen, freitext = offene Aufgabe, fehlersuche = Fehler finden und korrigieren, sonstige = alles andere (z. B. Übersetzen, Rechnen, Richtig/Falsch).

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt mit title, notes (Annahmen, sonst leer) und blocks. Jeder Eintrag in blocks hat label (z. B. "Aufgabe 1: Übersetze", ohne Punkte), type, points, minutes, html, lines, solutionHtml und optional figure.

${getFigurePromptGuide(course)}`;
}

function quickTestDirectionText() {
  if (!qtList) return '';
  const v = document.getElementById('qtDirectionSelect')?.value || 'lr';
  const l = qtList.leftLabel || 'links', r = qtList.rightLabel || 'rechts';
  if (v === 'rl') return `${r} → ${l} (gegeben ist ${r}, gefragt ist ${l})`;
  if (v === 'mix') return `gemischt (${l} → ${r} und ${r} → ${l})`;
  return `${l} → ${r} (gegeben ist ${l}, gefragt ist ${r})`;
}

function quickTestContextLines(course) {
  const test = qtTestProfile(course);
  const minutes = test.minutes;
  const formats = quickTestFormats().map(id => test.klausur && id === 'offen'
    ? 'Offene Aufgaben mit Material (type "freitext" oder "sonstige"), Schwerpunkt des Tests' : QT_FORMAT_PROMPTS[id]).filter(Boolean);
  let t = `\n--- KURZTEST ---\nBEARBEITUNGSZEIT: ${minutes} Minuten (${test.klausur ? `Oberstufe, wie eine kleine Klausur, ${test.pointsMin} bis ${test.pointsMax} Punkte` : 'Prüfungsstil, 1 A4-Seite, höchstens 2'}).\n`;
  t += `GEWÜNSCHTE FORMATE:\n${formats.map(f => '- ' + f).join('\n')}\n`;
  return t + qtConfirmedContentLines();
}

/* Bestätigte Inhalte aus Foto bzw. Liste (Kurztest und Klassenarbeit) */
function qtConfirmedContentLines() {
  let t = '';
  const list = qtCleanList(qtList);
  const pairs = list ? list.pairs.filter(p => p.on) : [];
  const rules = list ? list.rules.filter(r => r.on) : [];
  if (!pairs.length && !rules.length) {
    t += 'BESTÄTIGTE INHALTE: keine Liste. Nutze den Stundenkontext.\n';
    return t;
  }
  if (pairs.length && list.pairKind === 'vocab') t += `VOKABELRICHTUNG: ${quickTestDirectionText()}\n`;
  t += `\nBESTÄTIGTE INHALTE (von der Lehrkraft geprüft, frage NUR diese ab)${list.title ? `: ${list.title}` : ''}\n`;
  if (pairs.length) {
    t += `${list.pairKind === 'vocab' ? 'Vokabeln' : 'Begriffe'} (${list.leftLabel} – ${list.rightLabel}):\n`;
    t += pairs.map(p => `- ${p.left} – ${p.right}`).join('\n') + '\n';
  }
  if (rules.length) {
    t += 'Regeln, Merksätze und Formeln:\n';
    t += rules.map(r => `- [${QT_RULE_KINDS[r.kind] || 'Merksatz'}] ${r.text}`).join('\n') + '\n';
  }
  return t;
}

/* ---------- Erzeugen ---------- */

async function runQuickTestGeneration() {
  if (activeLessonPlan && !closeLessonPlan()) return;
  if (activeQuickTest && !closeQuickTest()) return;
  if (!closeWsVersions()) return;
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  let effort = currentAiThinking(aiCfg, model);
  let raisedNote = '';
  if (qtNeedsHighThinking() && aiModelOption(model)?.thinking && AI_THINKING_RANK[effort] < AI_THINKING_RANK.high) {
    effort = 'high';
    setAiThinking('high');
    raisedNote = tpRunsWithoutThinking() ? ' Mit Formeln bzw. Rechnungen: bitte die Lösungen genau prüfen.'
      : ' Wegen Formeln bzw. Rechnungen automatisch mit hoher Denktiefe erstellt, bitte die Lösungen kurz prüfen.';
  }

  const btn = document.getElementById('aiGenerateBtn');
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  btn.disabled = true;
  status.style.display = 'block';
  draftNewSession({ ai: true });   // drafts.js
  const mode = qtMode();
  setStatus(`⏳ ${aiModelLabel(model)} erstellt ${mode === EX_TYPE ? 'die Klassenarbeit (das dauert ein paar Minuten)' : 'den Kurztest'}…`);

  const { systemInstruction, contextText, course } = buildAiPromptPayload({ type: mode });
  try {
    const profile = qtTestProfile(course);
    const goal = mode === EX_TYPE
      ? { kind: 'exam', minutes: getAiDurationMinutes() || examDefaultMinutes() }
      : { kind: 'test', minutes: profile.minutes, pointsMin: profile.klausur ? profile.pointsMin : 0 };
    const { parsed, usedFallback, thinNote } = await aiGenerateChecked({
      cfg: aiCfg, model, system: systemInstruction, userText: contextText, schema: qtSchema(mode),
      effort, timeoutMs: aiTimeoutMs(model, 'sheet'), onStatus: setStatus, onProgress: setStatus
    }, goal);
    await ensureFigureAssets((parsed.blocks || []).map(b => b && b.figure && b.figure.kind));
    const picNote = pcEnsureUsed(parsed);
    const { totalPoints, totalMinutes } = renderGeneratedSheetInEditor(parsed, course, mode);
    const repair = await repairProblemFigures(aiCfg, model, effort, systemInstruction, setStatus);
    startQuickTestSession(mode);
    draftAiFinished(true);   // drafts.js
    const pages = estimateWorksheetPages();
    let info = `✅ ${qtModeName(mode)} fertig: ${formatPoints(totalPoints)} Punkte, ca. ${formatPages(pages.student)} A4-Seite(n)`;
    if (totalMinutes > 0) info += `, geschätzt ${totalMinutes} Min`;
    info += mode === EX_TYPE
      ? '. Die Prüfliste unter der Leiste zeigt, ob Zeit, Anforderungsbereiche und Pflichtteile passen. Erwartungshorizont und Notenschlüssel siehst du über „👁️ Lösungen“.'
      : '. Mit „👥 + Gruppe B“ entsteht eine Parallelversion, die Lösungen mit Notenschlüssel siehst du über „👁️ Lösungen“.';
    info += createSupportVersions({ auto: true }).note;
    const repairNote = repair.tried ? ` Grafiken nachgebessert: ${repair.fixed} von ${repair.tried}.` : '';
    setStatus(thinNote + aiFallbackNote(usedFallback) + info + picNote + raisedNote + repairNote + (parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : ''));
  } catch (err) {
    setStatus('❌ Fehler: ' + aiErrorText(err));
    draftAiFinished(false);   // drafts.js
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Layout im Editor ---------- */

/* Schaltet das Prüfungslayout an oder aus. Kopfzeile mit Thema, Zeit und Gruppe, Notenschlüssel am Ende. */
function setQuickTestLayout(on, opts = {}) {
  const sheet = document.getElementById('printArea');
  if (!sheet) return;
  sheet.classList.toggle('ws-test', !!on);
  wsApplyBrand(sheet);   // bei Tests ggf. Schulname und -logo im Kopf
  if (!on) {
    sheet.classList.remove('ws-nta', 'ws-nta-font', 'ws-nta-space', 'ws-exam', 'ws-afb-on');
    sheet.querySelectorAll('.ws-test-meta, .ws-gradekey').forEach(el => el.remove());
    return;
  }
  let meta = sheet.querySelector('.ws-test-meta');
  if (!meta) {
    meta = document.createElement('div');
    meta.className = 'a4-meta-grid ws-test-meta';
    meta.innerHTML = `
      <div><strong>Thema:</strong> <span class="qt-topic" contenteditable="true"></span></div>
      <div><strong>Zeit:</strong> <span class="qt-minutes" contenteditable="true"></span></div>
      <div class="qt-group-cell"><strong>Gruppe:</strong> <span class="qt-group"></span></div>`;
    const first = sheet.querySelector('.a4-meta-grid');
    if (first) first.after(meta);
    else sheet.insertBefore(meta, document.getElementById('wsBlocksContainer'));
  }
  if (opts.topic !== undefined) meta.querySelector('.qt-topic').textContent = opts.topic;
  if (opts.minutes !== undefined) meta.querySelector('.qt-minutes').textContent = `${opts.minutes} Min.`;
  if (opts.group !== undefined) setQuickTestGroupLabel(sheet, opts.group);
  refreshQuickTestGradeKey();
}

function setQuickTestGroupLabel(root, group) {
  const cell = root.querySelector('.qt-group-cell');
  if (!cell) return;
  cell.querySelector('.qt-group').textContent = group || '';
  cell.classList.toggle('qt-has-group', !!group);
}

function isQuickTestSheet() {
  return !!document.getElementById('printArea')?.classList.contains('ws-test');
}

/* Nach dem Zeichnen eines KI-Tests (aus renderGeneratedSheetInEditor) */
function finishQuickTestRender(parsed) {
  const container = document.getElementById('wsBlocksContainer');
  container.querySelectorAll('.ws-block.ws-deco, .ws-selfcheck').forEach(el => el.remove());
  container.querySelectorAll('.ws-block').forEach(b => { b.style.minHeight = ''; });
  const exam = document.querySelector('#printArea .a4-header-box')?.dataset.kind === 'exam';
  const minutes = getAiDurationMinutes() || (exam ? examDefaultMinutes() : QT_DEFAULT_MINUTES);
  setQuickTestLayout(true, { topic: (qtList && qtList.title) || parsed.title || '', minutes, group: '' });
  setPointsVisible(true);
  setSelfCheckVisible(false);
  if (exam) finishExamRender(parsed);
}

/* ---------- Notenschlüssel ---------- */

function quickTestScale() {
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  return course && course.scale && course.scale !== '1-6' ? '0-15' : '1-6';
}

function qtTotalPoints(root) {
  let sum = 0;
  (root || document).querySelectorAll('#wsBlocksContainer .ws-points-tag, .ws-blocks-grid .ws-points-tag').forEach(el => {
    const n = parseFloat(el.textContent.replace(',', '.'));
    if (n > 0) sum += n;
  });
  return sum;
}

function qtSchemeThresholds(schemeKey, custom, scale) {
  if (scale === '0-15') return QT_SCHEME_15.slice();
  if (schemeKey === 'custom' && Array.isArray(custom) && custom.length === 5) return custom.slice();
  return (QT_SCHEMES[schemeKey] && QT_SCHEMES[schemeKey].t) ? QT_SCHEMES[schemeKey].t.slice() : QT_SCHEMES.linear50.t.slice();
}

function getQuickTestSchemeKey() {
  // Notenschlüssel aus dem Klassenprofil hat Vorrang vor der zuletzt gewählten Einstellung
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  const pk = course ? courseProfile(course).gradeKey : '';
  if (pk && QT_SCHEMES[pk]) return pk;
  let k = 'linear50';
  try { k = localStorage.getItem(QT_SCHEME_KEY) || 'linear50'; } catch (e) { /* egal */ }
  return QT_SCHEMES[k] ? k : 'linear50';
}

/* Schlüssel am Blatt: data-scheme / data-custom am .ws-gradekey, damit er mit dem Blatt gespeichert wird */
function refreshQuickTestGradeKey() {
  const sheet = document.getElementById('printArea');
  if (!sheet || !sheet.classList.contains('ws-test')) return;
  let box = sheet.querySelector('.ws-gradekey');
  if (!box) {
    box = document.createElement('div');
    box.className = 'ws-gradekey';
    box.setAttribute('contenteditable', 'false');
    box.dataset.scheme = getQuickTestSchemeKey();
    const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
    const custom = course ? courseProfile(course).gradeKeyCustom : null;
    if (box.dataset.scheme === 'custom' && custom) box.dataset.custom = JSON.stringify(custom);
    sheet.appendChild(box);
  }
  const scale = quickTestScale();
  const scheme = QT_SCHEMES[box.dataset.scheme] ? box.dataset.scheme : 'linear50';
  let custom = null;
  try { custom = box.dataset.custom ? JSON.parse(box.dataset.custom) : null; } catch (e) { custom = null; }
  const t = qtSchemeThresholds(scheme, custom, scale);
  const max = qtTotalPoints(sheet);
  const sel = document.getElementById('qtSchemeSelect');
  if (sel) { sel.value = scheme; sel.disabled = scale === '0-15'; }
  if (!max) { box.innerHTML = '<strong>Notenschlüssel:</strong> erscheint, sobald Aufgaben Punkte haben.'; return; }
  const grades = scale === '0-15' ? t.map((_, i) => String(15 - i)).concat('0') : ['1', '2', '3', '4', '5', '6'];
  const from = t.map(p => gradeKeyMinPoints(p, max)).concat(0);
  const label = scale === '0-15' ? 'Notenpunkte' : 'Note';
  const schemeName = scale === '0-15' ? '0–15 Punkte, 50 % = 6 Punkte' : (scheme === 'custom' ? `eigene Grenzen: ${t.map(x => formatPoints(x) + ' %').join(' / ')}` : QT_SCHEMES[scheme].label);
  box.innerHTML = `
    <div class="ws-gradekey-head"><strong>Notenschlüssel</strong> <span>(${escapeHtml(schemeName)}, ${formatPoints(max)} Punkte)</span></div>
    <table><tr><th>${label}</th>${grades.map(g => `<td><b>${g}</b></td>`).join('')}</tr>
    <tr><th>ab Punkten</th>${from.map(p => `<td>${formatPoints(p)}</td>`).join('')}</tr></table>`;
}

function setQuickTestScheme(key) {
  const box = document.querySelector('#printArea .ws-gradekey');
  if (!box) return;
  if (key === 'custom') {
    const cur = qtSchemeThresholds(box.dataset.scheme, (() => { try { return JSON.parse(box.dataset.custom || 'null'); } catch (e) { return null; } })(), '1-6');
    const answer = prompt('Mindestprozent für die Noten 1 bis 5 (darunter 6), mit Schrägstrich getrennt:', cur.map(formatPoints).join(' / '));
    if (answer === null) { refreshQuickTestGradeKey(); return; }
    const vals = answer.split(/[\/;]+/).map(s => parseFloat(s.replace('%', '').replace(',', '.').trim()));
    const ok = vals.length === 5 && vals.every((v, i) => v > 0 && v <= 100 && (i === 0 || v < vals[i - 1]));
    if (!ok) { showToast('Bitte fünf absteigende Prozentwerte angeben, z. B. 90 / 75 / 60 / 50 / 25.'); refreshQuickTestGradeKey(); return; }
    box.dataset.custom = JSON.stringify(vals);
  }
  box.dataset.scheme = key;
  try { localStorage.setItem(QT_SCHEME_KEY, key); } catch (e) { /* egal */ }
  refreshQuickTestGradeKey();
}

/* Schlüssel des aktuellen Blatts als Prozentgrenzen (für die Notenspalte) */
function currentQuickTestGradeKey() {
  const box = document.querySelector('#printArea .ws-gradekey');
  if (!box) return null;
  const scale = quickTestScale();
  let custom = null;
  try { custom = box.dataset.custom ? JSON.parse(box.dataset.custom) : null; } catch (e) { custom = null; }
  return { scale, scheme: scale === '0-15' ? 'kmk15' : box.dataset.scheme, thresholds: qtSchemeThresholds(box.dataset.scheme, custom, scale) };
}

/* ---------- Varianten: Gruppe A/B, Nachschreiben, Nachteilsausgleich ---------- */

function startQuickTestSession(mode) {
  mode = mode === EX_TYPE ? EX_TYPE : QT_TYPE;
  activeQuickTest = { type: mode, variants: [{ key: 'A', label: mode === EX_TYPE ? 'Klassenarbeit' : 'Test', html: '', nta: false }], current: 'A', savedTo: null,
    afbOn: document.getElementById('printArea').classList.contains('ws-afb-on') };
  storeCurrentQuickTestVariant();
  qtSetModeUi(mode);
  renderQuickTestTabs();
}

/* Leiste und Modal auf Kurztest bzw. Klassenarbeit umstellen */
function qtSetModeUi(mode) {
  const modal = document.getElementById('aiAssistantModal');
  modal.classList.add('qt-active');
  modal.classList.toggle('ex-active', mode === EX_TYPE);
  const lbl = document.getElementById('qtToolbarLabel');
  if (lbl) lbl.textContent = mode === EX_TYPE ? 'Klassenarbeit:' : 'Kurztest:';
  if (mode === EX_TYPE) refreshExamCheck();
}

function quickTestVariant(key) {
  return activeQuickTest ? activeQuickTest.variants.find(v => v.key === key) : null;
}

function storeCurrentQuickTestVariant() {
  const v = activeQuickTest && quickTestVariant(activeQuickTest.current);
  if (v) v.html = document.getElementById('printArea').innerHTML;
}

function renderQuickTestTabs() {
  const box = document.getElementById('qtTabs');
  if (!box) return;
  if (!activeQuickTest) { box.innerHTML = ''; return; }
  const vs = activeQuickTest.variants;
  const groups = qtSupportGroups();
  box.innerHTML = vs.map(v => {
    const g = v.sp ? groups.find(x => x.key === spSheetKey(v.sp)) : null;
    const tip = v.sp ? ` title="${escapeHtml(g ? 'Für ' + spNameList(g.students, 12) : 'Passt zu niemandem mehr im Kurs')}"` : '';
    return `<button type="button" class="lp-tab ${v.key === activeQuickTest.current ? 'active' : ''}${v.sp ? ' qt-tab-sp' : ''}"${tip} onclick="switchQuickTestVariant('${v.key}')">${escapeHtml(v.label)}${v.key !== 'A' ? ` <span class="qt-tab-del" onclick="event.stopPropagation(); removeQuickTestVariant('${v.key}')" title="Version entfernen">✕</span>` : ''}</button>`;
  }).join('');
  const has = (k) => vs.some(v => v.key === k);
  document.getElementById('qtAddBBtn').style.display = has('B') ? 'none' : '';
  document.getElementById('qtAddRetakeBtn').style.display = has('N') ? 'none' : '';
  renderQuickTestSupportInfo();
}

function qtApplyVariantClasses(sheet, v) {
  const sp = v && v.sp;
  sheet.classList.toggle('ws-nta', !!(v && v.nta && !sp));   // „♿ + Nachteilsausgleich“ von Hand: Schrift und Platz
  sheet.classList.toggle('ws-nta-font', !!(sp && sp.font));
  sheet.classList.toggle('ws-nta-space', !!(sp && sp.space));
}

function switchQuickTestVariant(key) {
  if (!activeQuickTest) return;
  const v = quickTestVariant(key);
  if (!v) return;
  storeCurrentQuickTestVariant();
  activeQuickTest.current = key;
  const sheet = document.getElementById('printArea');
  sheet.innerHTML = v.html;
  qtApplyVariantClasses(sheet, v);
  rerenderAllFigures(sheet);
  refreshFigureWarnings(sheet);
  ensureWorksheetDecor();
  refreshQuickTestGradeKey();
  renderQuickTestTabs();
  if (activeQuickTest.type === EX_TYPE) refreshExamCheck();
}

function removeQuickTestVariant(key) {
  if (!activeQuickTest || key === 'A') return;
  const v = quickTestVariant(key);
  if (!v || !confirm(`„${v.label}“ entfernen?`)) return;
  if (activeQuickTest.current === key) switchQuickTestVariant('A');
  activeQuickTest.variants = activeQuickTest.variants.filter(x => x.key !== key);
  if (key === 'B') {
    // ohne Gruppe B braucht Gruppe A kein „Gruppe: A“ mehr
    const a = quickTestVariant('A');
    a.label = 'Test';
    a.html = withGroupLabel(a.html, '');
    if (activeQuickTest.current === 'A') document.getElementById('printArea').innerHTML = a.html;
    switchQuickTestVariant(activeQuickTest.current);
  }
  renderQuickTestTabs();
}

function withGroupLabel(html, group) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  setQuickTestGroupLabel(tpl.content, group);
  return tpl.innerHTML;
}

/* Aufgaben eines gespeicherten Blatts als kompakte Beschreibung für die KI */
function quickTestBlocksSummary(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return Array.from(holder.querySelectorAll('.ws-blocks-grid > .ws-block')).filter(b => !b.classList.contains('ws-deco') && !b.classList.contains('ws-selfcheck')).map(b => {
    const head = b.querySelector('.ws-task-head');
    const num = head?.querySelector('.ws-num')?.textContent || '';
    const title = head?.querySelector('strong')?.textContent || '';
    const pts = parseFloat((head?.querySelector('.ws-points-tag')?.textContent || '').replace(',', '.')) || 0;
    const body = wsStripAnswers(b.querySelector('.ws-block-body').cloneNode(true));
    body.querySelectorAll('.ws-task-head, figure, .no-print, p.ws-ex-hidden, li.ws-ex-hidden, div.ws-ex-hidden, tr.ws-ex-hidden').forEach(el => el.remove());
    const fig = b.querySelector('figure.ws-figure');
    let figure = null;
    try { figure = fig ? JSON.parse(fig.dataset.figure || 'null') : null; } catch (e) { figure = null; }
    return {
      aufgabe: `${num ? 'Aufgabe ' + num + ': ' : ''}${title}`,
      typ: b.dataset.type || 'sonstige',
      punkte: pts,
      text: body.textContent.replace(/\s+/g, ' ').trim().slice(0, 1500),
      grafik: figure && figure.kind ? { kind: figure.kind, spec: figure.spec } : undefined,
      afb: b.dataset.afb || undefined,
      erwartung: Array.from(b.querySelectorAll('.ws-eh tr')).slice(1).map(tr => Array.from(tr.cells).map(td => td.textContent.replace(/\s+/g, ' ').trim()).join(' – ') + ' P.').slice(0, 12),
      minuten: parseInt(b.dataset.minutes, 10) || undefined,
      loesung: (() => {
        const sol = b.querySelector('.ws-solution-box')?.cloneNode(true);
        const fields = wsFieldAnswers(b);
        if (!sol) return fields.slice(0, 800);
        sol.querySelectorAll('.ws-eh, .ws-eh-meta').forEach(el => el.remove());
        return [fields, sol.textContent.replace(/\s+/g, ' ').trim()].filter(Boolean).join(' | ').slice(0, 800);
      })()
    };
  });
}

async function createQuickTestVariant(kind) {
  if (!activeQuickTest) return showToast('Bitte zuerst einen Kurztest oder eine Klassenarbeit erstellen.');
  const key = kind === 'B' ? 'B' : 'N';
  if (quickTestVariant(key)) return switchQuickTestVariant(key);
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  storeCurrentQuickTestVariant();
  const base = quickTestVariant('A');
  const effort = qtNeedsHighThinking() && aiModelOption(model)?.thinking
    ? (AI_THINKING_RANK[currentAiThinking(aiCfg, model)] >= AI_THINKING_RANK.high ? currentAiThinking(aiCfg, model) : 'high')
    : currentAiThinking(aiCfg, model);
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  status.style.display = 'block';
  const label = key === 'B' ? 'Gruppe B' : 'Nachschreibe-Version';
  setStatus(`⏳ ${aiModelLabel(model)} erstellt die ${label}…`);
  const btns = document.querySelectorAll('.qt-toolbar button');
  btns.forEach(b => { b.disabled = true; });

  const mode = qtMode();
  const { systemInstruction, contextText, course } = buildAiPromptPayload({ type: mode });
  const task = key === 'B'
    ? `AUFTRAG: Erstelle GRUPPE B zu diesem Test (Gruppe A unten). Gleiche Aufgaben in gleicher Reihenfolge, gleiche Formate, gleiche Punkte je Aufgabe, gleiche Schwierigkeit und gleiche Bearbeitungszeit. Ändere aber die Items, damit Abschreiben vom Nachbarn nichts nützt: andere Wörter aus den bestätigten Inhalten bzw. andere Zahlen, andere Sätze, andere Reihenfolge der Items und der Antwortoptionen. Wenn die Liste nicht genug andere Wörter hat, nutze dieselben Wörter in anderer Reihenfolge und anderer Abfragerichtung. Titel wie Gruppe A.`
    : `AUFTRAG: Erstelle eine NACHSCHREIBE-VERSION zu diesem Test (Original unten) für Schülerinnen und Schüler, die gefehlt haben. Gleiche Inhalte, Formate, Punkte und Schwierigkeit, aber neue Items, Sätze bzw. Zahlen, damit Wissen über das Original nicht hilft. Titel wie das Original mit dem Zusatz "(Nachschreiben)".`;
  const userText = `${contextText}\n\n${task}${mode === EX_TYPE ? ' Gleiche Anforderungsbereiche je Aufgabe und gleiche Teilpunkte im Erwartungshorizont.' : ''}\n\nBISHERIGER TEST (Gruppe A):\n${JSON.stringify(quickTestBlocksSummary(base.html), null, 1)}`;
  try {
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system: systemInstruction, userText, schema: qtSchema(mode),
      effort, timeoutMs: aiTimeoutMs(model, 'sheet'), onStatus: setStatus, onProgress: setStatus
    });
    const parsed = parseAiJson(text);
    await ensureFigureAssets((parsed.blocks || []).map(b => b && b.figure && b.figure.kind));
    // Kopf (Thema, Zeit, Notenschlüssel-Schema) von Gruppe A übernehmen
    const holder = document.createElement('div');
    holder.innerHTML = base.html;
    const topic = holder.querySelector('.qt-topic')?.textContent || '';
    const minutesText = holder.querySelector('.qt-minutes')?.textContent || '';
    const schemeBox = holder.querySelector('.ws-gradekey');
    renderGeneratedSheetInEditor(parsed, course, mode);
    const sheet = document.getElementById('printArea');
    qtApplyVariantClasses(sheet, null);
    sheet.querySelector('.qt-topic').textContent = topic;
    sheet.querySelector('.qt-minutes').textContent = minutesText;
    const box = sheet.querySelector('.ws-gradekey');
    if (box && schemeBox) { box.dataset.scheme = schemeBox.dataset.scheme || box.dataset.scheme; if (schemeBox.dataset.custom) box.dataset.custom = schemeBox.dataset.custom; }
    if (key === 'B') {
      setQuickTestGroupLabel(sheet, 'B');
      base.label = 'Gruppe A';
      base.html = withGroupLabel(base.html, 'A');
    }
    refreshQuickTestGradeKey();
    activeQuickTest.variants.push({ key, label: key === 'B' ? 'Gruppe B' : 'Nachschreiben', html: sheet.innerHTML, nta: false });
    activeQuickTest.current = key;
    activeQuickTest.savedTo = null;
    renderQuickTestTabs();
    const ptsA = qtTotalPoints(holder), ptsNew = qtTotalPoints(sheet);
    const ptsNote = ptsA && ptsNew && ptsA !== ptsNew ? ` ⚠️ Achtung: ${label} hat ${formatPoints(ptsNew)} statt ${formatPoints(ptsA)} Punkte, bitte angleichen.` : '';
    setStatus(aiFallbackNote(usedFallback) + `✅ ${label} fertig. Über die Reiter wechselst du zwischen den Versionen.` + ptsNote);
  } catch (err) {
    setStatus('❌ Fehler: ' + aiErrorText(err));
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}

/* Nachteilsausgleich: Kopie der aktuellen Version mit größerer Schrift und mehr Platz. Aufgaben lassen sich darin streichen. */
function createQuickTestNta() {
  if (!activeQuickTest) return showToast('Bitte zuerst einen Kurztest oder eine Klassenarbeit erstellen.');
  storeCurrentQuickTestVariant();
  const src = quickTestVariant(activeQuickTest.current);
  if (src.nta) return showToast('Das ist schon eine Version mit Nachteilsausgleich.');
  const baseKey = src.key;
  const key = 'NTA-' + baseKey;
  if (quickTestVariant(key)) return switchQuickTestVariant(key);
  const label = `${src.key === 'A' ? (quickTestVariant('B') ? 'Gruppe A' : 'Test') : src.label} · Nachteilsausgleich`;
  activeQuickTest.variants.push({ key, label, html: src.html, nta: true });
  activeQuickTest.savedTo = null;
  switchQuickTestVariant(key);
  showToast('Nachteilsausgleich: größere Schrift und mehr Platz. Aufgaben, die wegfallen sollen, mit ✕ löschen. Punkte und Notenschlüssel passen sich an.');
}

/* Kurztest schließen (vor einem anderen Blatt). force = ohne Rückfrage */
function closeQuickTest(force) {
  if (!activeQuickTest) {
    if (isQuickTestSheet()) setQuickTestLayout(false);
    return true;
  }
  if (!force && !activeQuickTest.savedTo && activeQuickTest.variants.length > 1 &&
      !confirm(activeQuickTest.type === EX_TYPE
        ? 'Die Klassenarbeit mit allen Versionen schließen? Sie ist noch nicht an einer Stunde gespeichert.'
        : 'Den Kurztest mit allen Versionen schließen? Er ist noch nicht an einer Stunde gespeichert.')) return false;
  activeQuickTest = null;
  document.getElementById('aiAssistantModal').classList.remove('qt-active', 'ex-active');
  setQuickTestLayout(false);
  renderQuickTestTabs();
  renderQuickTestSupportInfo();
  return true;
}

/* ---------- Speichern und Laden ---------- */

/* Eintrag für generatedMaterials aus dem offenen Kurztest bzw. der Klassenarbeit (auch für Entwürfe, drafts.js) */
function buildQuickTestEntry(id) {
  storeCurrentQuickTestVariant();
  const a = quickTestVariant('A');
  const holder = document.createElement('div');
  holder.innerHTML = a.html;
  const title = (holder.querySelector('#wsHeaderTitle')?.textContent || '').trim() || qtModeName();
  const summary = (holder.querySelector('#wsBlocksContainer')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const list = qtCleanList(qtList);
  const entry = {
    id: id || uid('mat'),
    kind: activeQuickTest.type === EX_TYPE ? 'exam' : 'quicktest',
    title,
    createdAt: toISODate(new Date()),
    summary,
    html: compactWorksheetHtml(a.html),
    variants: activeQuickTest.variants.map(v => ({ key: v.key, label: v.label, nta: !!v.nta, ...(v.sp ? { sp: spSheetMeasures(v.sp), baseSig: v.baseSig || '' } : {}), html: compactWorksheetHtml(v.html) })),
    listId: list && (list.pairs.length || list.rules.length) ? list.id : null,
    ...(activeQuickTest.type === EX_TYPE ? { afbOn: !!activeQuickTest.afbOn } : {})
  };
  return { entry, list: entry.listId ? list : null };
}

function saveQuickTestToLesson() {
  const courseId = document.getElementById('aiCourseSelect').value;
  const { entry, list } = buildQuickTestEntry(activeQuickTest.savedTo?.matId);
  const title = entry.title;
  const les = findOrCreateAiTargetLesson(courseId, title);
  if (!les.generatedMaterials) les.generatedMaterials = [];
  const idx = les.generatedMaterials.findIndex(m => m.id === entry.id);
  if (idx > -1) les.generatedMaterials[idx] = entry;
  else les.generatedMaterials.push(entry);
  if (list) storeQuickTestListAt(les, list);
  activeQuickTest.savedTo = { lessonId: les.id, matId: entry.id };
  commitChange(true);
  renderPlanner();
  renderQuickTestSavedLists();
  draftOnSaved();   // drafts.js
  const n = entry.variants.length;
  showToast(`„${title}“${n > 1 ? ` mit ${n} Versionen` : ''}${entry.listId ? ' und Inhaltsliste' : ''} an der Stunde vom ${formatGermanDate(les.date)} gespeichert.`);
}

function openStoredQuickTest(mat, lessonId) {
  const les = state.lessons.find(l => l.id === lessonId);
  const list = les && mat.listId ? (les.testLists || []).find(x => x.id === mat.listId) : null;
  if (list) { qtList = normalizeQuickTestList(JSON.parse(JSON.stringify(list))); }
  const presetSel = document.getElementById('aiPresetType');
  const mode = mat.kind === 'exam' ? EX_TYPE : QT_TYPE;
  if (presetSel) { presetSel.value = mode; updateAiPlanOptions(); updateQuickTestOptions(); applyCourseProfileToAssistant(); }
  const variants = (mat.variants && mat.variants.length ? mat.variants : [{ key: 'A', label: 'Test', html: mat.html, nta: false }])
    .map(v => ({ key: v.key, label: v.label, html: v.html, nta: !!v.nta, sp: v.sp ? spSheetMeasures(v.sp) : undefined, baseSig: v.baseSig || '' }));
  activeQuickTest = { type: mode, variants, current: variants[0].key, savedTo: { lessonId, matId: mat.id }, afbOn: !!mat.afbOn };
  const sheet = document.getElementById('printArea');
  sheet.classList.add('ws-test');
  sheet.classList.toggle('ws-exam', mode === EX_TYPE);
  sheet.classList.toggle('ws-afb-on', mode === EX_TYPE && !!mat.afbOn);
  qtSetModeUi(mode);
  sheet.innerHTML = variants[0].html;
  switchQuickTestVariant(variants[0].key);
  setPointsVisible(true);
  setSelfCheckVisible(false);
}

/* Größe für die Speicherübersicht */
function quickTestStoredSize(mat) {
  return (mat.variants || []).reduce((s, v) => s + storageSizeOf(v.html || ''), 0);
}

/* Wer eine Aufgabe löscht (✕), bekommt Summe und Notenschlüssel sofort neu berechnet */
document.addEventListener('click', (e) => {
  const del = e.target && e.target.closest && e.target.closest('#printArea .ws-block-controls .btn-danger');
  if (del) setTimeout(recalcWorksheetPoints, 0);
});

/* ---------- Fassungen nach Förderhinweisen (support.js) ----------
   Jede Gruppe gleicher Maßnahmen bekommt eine eigene Fassung auf Basis von Gruppe A. Ohne KI: Kopie mit
   größerer Schrift/mehr Platz (Klassen am Blatt), verlängerter Zeit, Hilfsmitteln und Bewertungshinweis.
   Einfache Sprache bzw. leichtere Fassung: eigener KI-Aufruf, der nur die Aufgaben bekommt, nie Namen
   oder Förderhinweise. Gespeichert wird an der Fassung nur sp (Maßnahmen), die Zuordnung zu Kindern
   rechnet die App jedes Mal lokal aus. */

function qtSupportCourse() {
  return state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value) || null;
}

function qtSupportGroups() {
  const course = qtSupportCourse();
  return course ? courseSupportGroups(course).groups : [];
}

/* Inhalt (Text der Aufgaben) als kurze Prüfsumme, um Änderungen an Gruppe A zu erkennen */
function qtContentSig(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html || '';
  const text = ((holder.querySelector('#wsBlocksContainer') || holder).textContent || '').replace(/\s+/g, ' ').trim();
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${h.toString(36)}`;
}

function qtNextSupportKey() {
  let n = 1;
  while (quickTestVariant('F' + n)) n++;
  return 'F' + n;
}

function qtSupportVariantFor(group) {
  return activeQuickTest ? activeQuickTest.variants.find(v => v.sp && spSheetKey(v.sp) === group.key) : null;
}

/* Maßnahmen ins HTML einer Fassung schreiben: Zeit, Hilfsmittel, Hinweis zur Bewertung */
function applySupportToHtml(html, m, baseMinutesText) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const minEl = holder.querySelector('.qt-minutes');
  const base = parseInt(((baseMinutesText !== undefined ? baseMinutesText : minEl?.textContent) || '').match(/\d+/)?.[0] || '', 10);
  if (minEl && base) minEl.textContent = m.time > 0 ? `${Math.ceil(base * (1 + m.time / 100))} Min.` : `${base} Min.`;
  holder.querySelectorAll('.qt-aids').forEach(el => el.remove());
  const meta = holder.querySelector('.ws-test-meta');
  if (m.aids && meta) {
    const line = document.createElement('div');
    line.className = 'qt-aids';
    line.innerHTML = '<strong>Hilfsmittel:</strong> <span contenteditable="true"></span>';
    line.querySelector('span').textContent = m.aids;
    meta.after(line);
  }
  holder.querySelectorAll('.ws-sp-note').forEach(el => el.remove());
  if (m.noSpelling) {
    const note = document.createElement('div');
    note.className = 'ws-sp-note';
    note.setAttribute('contenteditable', 'false');
    note.textContent = 'Hinweis zur Bewertung dieser Fassung: Rechtschreibfehler nicht werten.';
    const key = holder.querySelector('.ws-gradekey');
    if (key) key.before(note); else holder.appendChild(note);
  }
  return holder.innerHTML;
}

/* Legt fehlende Fassungen an. auto = direkt nach dem Erzeugen: nur die ohne KI, ohne Rückfrage.
   Gibt { created, note } zurück; note hängt an die Statuszeile an. */
function createSupportVersions(opts = {}) {
  const res = { created: 0, note: '' };
  if (!activeQuickTest) return res;
  const groups = qtSupportGroups();
  if (!groups.length) return res;
  storeCurrentQuickTestVariant();
  const base = quickTestVariant('A');
  const sig = qtContentSig(base.html);
  const missing = groups.filter(g => !qtSupportVariantFor(g));
  const plain = missing.filter(g => !g.needsAi);
  const ai = missing.filter(g => g.needsAi);
  const baseHtml = withGroupLabel(base.html, '');
  plain.forEach(g => {
    activeQuickTest.variants.push({ key: qtNextSupportKey(), label: g.label, html: applySupportToHtml(baseHtml, g.m), nta: true, sp: g.m, baseSig: sig });
    res.created++;
  });
  renderQuickTestTabs();
  if (res.created) res.note += ` 🧩 ${res.created} Fassung${res.created === 1 ? '' : 'en'} für Nachteilsausgleich angelegt (Reiter oben, Namen im Tooltip).`;
  if (ai.length) res.note += ` Für ${ai.length} weitere Fassung${ai.length === 1 ? '' : 'en'} (${ai.map(g => g.label.replace('🧩 ', '')).join('; ')}) braucht es die KI: „🧩 Fassungen erstellen“.`;
  return res;
}

/* Knopf in der Leiste: alles Fehlende anlegen, die KI-Fassungen nacheinander */
async function createMissingSupportVersions() {
  if (!activeQuickTest) return showToast('Bitte zuerst einen Kurztest oder eine Klassenarbeit erstellen.');
  const plain = createSupportVersions();
  const ai = qtSupportGroups().filter(g => g.needsAi && !qtSupportVariantFor(g));
  if (!ai.length) {
    if (!plain.created) showToast('Alle Fassungen sind schon angelegt.');
    else switchQuickTestVariant(activeQuickTest.variants[activeQuickTest.variants.length - 1].key);
    return;
  }
  for (const g of ai) {
    const ok = await createSupportAiVersion(g);
    if (!ok) break;
  }
}

function supportAiTask(m) {
  const lines = [];
  if (m.easier) {
    lines.push('AUFTRAG: Erstelle eine LEICHTERE FASSUNG dieses Tests für zieldifferent unterrichtete Schülerinnen und Schüler. Gleiche Themen, gleiche Aufgaben in gleicher Reihenfolge und GENAU die gleichen Punkte je Aufgabe wie im Original (damit Summe und Notenschlüssel gleich bleiben). Pro Aufgabe weniger und leichtere Items, mehr Hilfen (Wortkasten, Satzanfänge, Auswahl statt freier Antwort), kürzere Texte. Das erste Item einer Aufgabe darf vorgelöst sein (Klasse ws-ex).');
  }
  if (m.simple) {
    lines.push(m.easier
      ? 'Formuliere zusätzlich alle Arbeitsanweisungen in EINFACHER SPRACHE: kurze Hauptsätze, ein Arbeitsschritt pro Satz, bekannte Wörter, den Operator fett, keine Verneinungen und kein Passiv.'
      : 'AUFTRAG: Erstelle eine Fassung dieses Tests mit Arbeitsanweisungen in EINFACHER SPRACHE (Nachteilsausgleich, die Anforderungen bleiben gleich). Gleiche Aufgaben, gleiche Items in gleicher Reihenfolge, gleiche Punkte je Aufgabe und gleiche Lösungen. Ändere nur die Arbeitsanweisungen: kurze Hauptsätze, ein Arbeitsschritt pro Satz, bekannte Wörter, den Operator fett, keine Verneinungen und kein Passiv. Fachbegriffe und die abgefragten Vokabeln bzw. Inhalte bleiben unverändert.');
  }
  lines.push('Titel wie das Original. Keine Hinweise auf Förderbedarf, Nachteilsausgleich oder „leichter“ im Blatt.');
  return lines.join(' ');
}

async function createSupportAiVersion(group) {
  const ai = aiPrepare();
  if (!ai) return false;
  const { aiCfg, model } = ai;
  storeCurrentQuickTestVariant();
  const base = quickTestVariant('A');
  const effort = qtNeedsHighThinking() && aiModelOption(model)?.thinking
    ? (AI_THINKING_RANK[currentAiThinking(aiCfg, model)] >= AI_THINKING_RANK.high ? currentAiThinking(aiCfg, model) : 'high')
    : currentAiThinking(aiCfg, model);
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  status.style.display = 'block';
  const name = group.label.replace('🧩 ', '');
  setStatus(`⏳ ${aiModelLabel(model)} erstellt die Fassung „${name}“…`);
  const btns = document.querySelectorAll('.qt-toolbar button, .qt-support-info button');
  btns.forEach(b => { b.disabled = true; });

  // Nur Kontext und Aufgaben, keine Namen, keine Förderhinweise (Datenschutz, support.js).
  // Der Auftrag ist fester App-Text und steht deshalb in der Systemanweisung: Der Namensfilter könnte
  // sonst Wörter wie „Hilfen“ ersetzen, wenn ein Kind so heißt.
  const mode = qtMode();
  const { systemInstruction, contextText, course } = buildAiPromptPayload({ type: mode });
  const system = `${systemInstruction}\n\nFASSUNG FÜR DEN NACHTEILSAUSGLEICH\n${supportAiTask(group.m)}${mode === EX_TYPE ? ' Anforderungsbereiche und Teilpunkte im Erwartungshorizont bleiben je Aufgabe gleich.' : ''}`;
  const userText = `${contextText}\n\nORIGINAL-TEST (daraus die Fassung erstellen):\n${JSON.stringify(quickTestBlocksSummary(base.html), null, 1)}`;
  try {
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system, userText, schema: qtSchema(mode),
      effort, timeoutMs: aiTimeoutMs(model, 'sheet'), onStatus: setStatus, onProgress: setStatus
    });
    const parsed = parseAiJson(text);
    await ensureFigureAssets((parsed.blocks || []).map(b => b && b.figure && b.figure.kind));
    const holder = document.createElement('div');
    holder.innerHTML = base.html;
    const topic = holder.querySelector('.qt-topic')?.textContent || '';
    const minutesText = holder.querySelector('.qt-minutes')?.textContent || '';
    const schemeBox = holder.querySelector('.ws-gradekey');
    renderGeneratedSheetInEditor(parsed, course, mode);
    const sheet = document.getElementById('printArea');
    sheet.querySelector('.qt-topic').textContent = topic;
    sheet.querySelector('.qt-minutes').textContent = minutesText;
    setQuickTestGroupLabel(sheet, '');
    const box = sheet.querySelector('.ws-gradekey');
    if (box && schemeBox) { box.dataset.scheme = schemeBox.dataset.scheme || box.dataset.scheme; if (schemeBox.dataset.custom) box.dataset.custom = schemeBox.dataset.custom; }
    refreshQuickTestGradeKey();
    const key = qtNextSupportKey();
    activeQuickTest.variants.push({ key, label: group.label, html: applySupportToHtml(sheet.innerHTML, group.m, minutesText), nta: true, sp: group.m, baseSig: qtContentSig(base.html) });
    activeQuickTest.current = null;   // nicht das gerade gezeichnete Blatt über Gruppe A speichern
    activeQuickTest.savedTo = null;
    switchQuickTestVariant(key);
    const ptsA = qtTotalPoints(holder), ptsNew = qtTotalPoints(sheet);
    const ptsNote = ptsA && ptsNew && ptsA !== ptsNew ? ` ⚠️ Achtung: Die Fassung hat ${formatPoints(ptsNew)} statt ${formatPoints(ptsA)} Punkte, bitte angleichen.` : '';
    setStatus(aiFallbackNote(usedFallback) + `✅ Fassung „${name}“ fertig. Bitte kurz prüfen.` + ptsNote);
    return true;
  } catch (err) {
    setStatus('❌ Fehler: ' + aiErrorText(err));
    return false;
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}

/* Fassungen ohne KI neu aus Gruppe A übernehmen (nach Änderungen an Gruppe A) */
function refreshSupportVersions() {
  if (!activeQuickTest) return;
  storeCurrentQuickTestVariant();
  const base = quickTestVariant('A');
  const sig = qtContentSig(base.html);
  const baseHtml = withGroupLabel(base.html, '');
  let n = 0;
  activeQuickTest.variants.forEach(v => {
    if (!v.sp || spNeedsAi(v.sp) || v.baseSig === sig) return;
    v.html = applySupportToHtml(baseHtml, v.sp);
    v.baseSig = sig;
    n++;
  });
  // neu zeichnen, ohne das alte Blatt im Editor über die aktualisierte Fassung zu speichern
  const cur = activeQuickTest.current;
  activeQuickTest.current = null;
  switchQuickTestVariant(cur);
  const stale = activeQuickTest.variants.filter(v => v.sp && spNeedsAi(v.sp) && v.baseSig !== sig).length;
  showToast(`${n} Fassung${n === 1 ? '' : 'en'} aus Gruppe A übernommen.` + (stale ? ` ${stale} KI-Fassung${stale === 1 ? '' : 'en'} bitte mit ✕ entfernen und neu erstellen.` : ''));
}

/* Leiste unter dem Kurztest: wer bekommt welche Fassung, was fehlt, was ist am Testtag zu beachten */
function renderQuickTestSupportInfo() {
  const box = document.getElementById('qtSupportInfo');
  if (!box) return;
  const course = qtSupportCourse();
  if (!activeQuickTest || !course) { box.innerHTML = ''; box.style.display = 'none'; return; }
  const info = courseSupportGroups(course);
  const extra = activeQuickTest.variants.filter(v => v.sp && !info.groups.some(g => g.key === spSheetKey(v.sp)));
  if (!info.groups.length && !info.org.length && !extra.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
  const a = quickTestVariant('A');
  const sig = activeQuickTest.current === 'A' ? qtContentSig(document.getElementById('printArea').innerHTML) : qtContentSig(a && a.html);
  const missing = info.groups.filter(g => !qtSupportVariantFor(g));
  const stale = activeQuickTest.variants.filter(v => v.sp && !spNeedsAi(v.sp) && v.baseSig && v.baseSig !== sig);
  const items = info.groups.map(g => {
    const v = qtSupportVariantFor(g);
    const target = v ? `<a href="#" onclick="switchQuickTestVariant('${v.key}'); return false;">${escapeHtml(g.label)}</a>` : `<span class="sp-missing">${escapeHtml(g.label)} (fehlt noch${g.needsAi ? ', KI' : ''})</span>`;
    return `<li>${target} für ${escapeHtml(spNameList(g.students, 8))}</li>`;
  });
  extra.forEach(v => items.push(`<li><span class="sp-missing">${escapeHtml(v.label)}</span>: passt zu niemandem mehr im Kurs</li>`));
  box.style.display = '';
  box.innerHTML = `
    <div class="qt-support-head"><strong>🧩 Förderhinweise im Kurs</strong>
      ${missing.length ? `<button class="btn btn-xs btn-primary" onclick="createMissingSupportVersions()">🧩 Fassungen erstellen (${missing.length})</button>` : ''}
      ${stale.length ? `<button class="btn btn-xs" onclick="refreshSupportVersions()" title="Gruppe A wurde nach dem Anlegen geändert">🔄 Fassungen aus Gruppe A aktualisieren (${stale.length})</button>` : ''}
      <button class="btn btn-xs" onclick="openSupportOverviewFromAssistant()">✏️ Förderhinweise</button>
    </div>
    ${items.length ? `<ul>${items.join('')}</ul>` : ''}
    ${info.org.length ? `<div class="sp-org-line">Am Testtag: ${info.org.map(o => `${escapeHtml(spShortName(o.stu))} (${escapeHtml(o.labels.join(', '))})`).join(' · ')}</div>` : ''}`;
}

function openSupportOverviewFromAssistant() {
  const course = qtSupportCourse();
  if (course && state.activeCourseId !== course.id) { state.activeCourseId = course.id; saveLocalOnly(); renderGrades(); }
  openSupportOverview();
}
