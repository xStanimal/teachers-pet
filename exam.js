/* =========================================================
   KLASSENARBEITEN
   Typ „exam“ im KI-Assistenten. Baut auf den Kurztests (quicktest.js) auf: Prüfungslayout mit Schulkopf,
   Varianten (Gruppe B, Nachschreiben, Nachteilsausgleich, Förderfassungen), Notenschlüssel, Speichern.
   Dazu kommen hier:
   - Optionen im Assistenten: Vorgaben aus Klassenprofil/Fachschaft (examrules.js), AFB sichtbar oder intern,
     vorgelöste Beispiele, Kompetenzliste, Bausteine in Fremdsprachen (Listening, Reading, …).
   - Eigener Prompt und Schema: je Aufgabe Anforderungsbereich, Zeit, Erwartungshorizont mit Teilpunkten,
     Kompetenz, Pflichtteil und Stoffbezug.
   - Prüfliste vor dem Druck (Zeit, Aufgabenzahl, AFB-Verteilung, Pflichtteile, Stoffbezug, Teilpunkte).
   - Begleitblatt für Fachleitung bzw. Schulleitung (Druck und Word).
   - Notenspalte mit Aufgaben (Korrektur je Aufgabe, siehe Abschnitt unten).
   Daten am Blatt: data-afb, data-minutes, data-part, data-stoff, data-competence am .ws-block;
   Erwartungshorizont als Tabelle .ws-eh im Lösungskasten; Stoff in .ex-meta (versteckt). Keine Schülerdaten.
   Wird nach quicktest.js geladen.
   ========================================================= */

const EX_AFB = ['I', 'II', 'III'];
const EX_DEFAULT_MINUTES = 45;

/* Bausteine je Fach (nur Fremdsprachen); on = standardmäßig angehakt */
const EX_MODULES = {
  englisch: [
    { id: 'listening', label: 'Listening', prompt: 'Listening (Hörverstehen): Schreibe ein kurzes Hörskript (Dialog oder Durchsage, passend zum Niveau), das die Lehrkraft vorliest oder vorspielt. Das Skript steht nur in solutionHtml unter "Hörtext (vorlesen):", nicht im Schülerblatt. Dazu geschlossene Aufgaben (Ankreuzen, Richtig/Falsch, Lücken).' },
    { id: 'reading', label: 'Reading', on: true, prompt: 'Reading (Leseverstehen): ein Lesetext mit passendem Wortschatz und Aufgaben vom Global- zum Detailverständnis.' },
    { id: 'language', label: 'Language', on: true, prompt: 'Language (Wortschatz und Grammatik im Kontext): Lücken, Formen bilden, Umformen, immer in Sätzen oder kleinen Texten, nicht isoliert.' },
    { id: 'mediation', label: 'Mediation', prompt: 'Mediation (Sprachmittlung): sinngemäß, adressaten- und situationsgerecht übertragen, keine Wort-für-Wort-Übersetzung.' },
    { id: 'writing', label: 'Writing', on: true, prompt: 'Writing (Schreiben): ein klarer Schreibauftrag mit Textsorte, Adressat und Umfang; Erwartungshorizont getrennt nach Inhalt und Sprache.' }
  ],
  franzoesisch: 'fremd',
  spanisch: 'fremd',
  latein: [
    { id: 'uebersetzung', label: 'Übersetzung', on: true, prompt: 'Übersetzungstext (Hauptteil, nur bekannte Vokabeln und Grammatik, unbekannte Wörter angeben).' },
    { id: 'begleit', label: 'Begleitaufgaben', on: true, prompt: 'Begleit- bzw. Interpretationsaufgaben zum Text (Grammatik am Text, Inhalt, Kultur).' }
  ]
};
const EX_MODULES_FOREIGN = [
  { id: 'listening', label: 'Hörverstehen', prompt: 'Hörverstehen: kurzes Hörskript nur in solutionHtml unter "Hörtext (vorlesen):", dazu geschlossene Aufgaben.' },
  { id: 'reading', label: 'Leseverstehen', on: true, prompt: 'Leseverstehen: Lesetext auf dem Niveau der Klasse mit Aufgaben vom Global- zum Detailverständnis.' },
  { id: 'language', label: 'Wortschatz & Grammatik', on: true, prompt: 'Wortschatz und Grammatik im Kontext.' },
  { id: 'mediation', label: 'Sprachmittlung', prompt: 'Sprachmittlung: sinngemäß und adressatengerecht übertragen.' },
  { id: 'writing', label: 'Schreiben', on: true, prompt: 'Schreiben: klarer Schreibauftrag mit Textsorte, Adressat und Umfang; Erwartungshorizont nach Inhalt und Sprache.' }
];

const AI_EXAM_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Titel, z. B. "1. Klassenarbeit: Unit 2 – Simple past".' },
    notes: { type: 'string', description: 'Kurze Annahmen oder Hinweise an die Lehrkraft, sonst leer.' },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Überschrift wie "Aufgabe 1: Reading – Understanding the text". Keine Punkte, kein AFB im Label.' },
          type: { type: 'string', enum: AI_BLOCK_TYPES },
          afb: { type: 'string', enum: EX_AFB, description: 'Anforderungsbereich der Aufgabe (überwiegend).' },
          points: { type: 'number', description: 'Punkte der Aufgabe (ganze oder halbe Punkte), gleich der Summe der Teilpunkte im Erwartungshorizont.' },
          minutes: { type: 'integer', description: 'Geschätzte Bearbeitungszeit in Minuten für eine durchschnittliche Schülerin bzw. einen durchschnittlichen Schüler.' },
          html: { type: 'string', description: 'Aufgabenstellung als einfaches HTML.' },
          lines: { type: 'integer', description: 'Schreiblinien, nur bei freitext/fehlersuche/sonstige, sonst 0.' },
          solutionHtml: { type: 'string', description: 'Musterlösung bzw. erwartete Antworten (bei Listening auch der Hörtext).' },
          expectations: {
            type: 'array',
            description: 'Erwartungshorizont: Teilleistungen mit Punkten, Summe = points.',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string', description: 'Erwartete Teilleistung, knapp und prüfbar.' },
                points: { type: 'number' }
              },
              required: ['text', 'points']
            }
          },
          competence: { type: 'string', description: 'Kompetenz aus dem Lehrplan bzw. den Bildungsstandards, auf die die Aufgabe zielt (knapp).' },
          part: { type: 'string', description: 'Name des Pflichtteils bzw. Bausteins, den diese Aufgabe erfüllt, sonst leer.' },
          stoff: { type: 'string', description: 'Bezug zum behandelten Stoff: Datum oder Thema der Stunde bzw. Einheit, auf der die Aufgabe beruht.' },
          figure: AI_FIGURE_SCHEMA
        },
        required: ['label', 'type', 'afb', 'points', 'minutes', 'html', 'lines', 'solutionHtml', 'expectations', 'competence', 'part', 'stoff']
      }
    }
  },
  required: ['title', 'notes', 'blocks']
};

function isExamSheet() {
  return document.querySelector('#printArea .a4-header-box')?.dataset.kind === 'exam' && isQuickTestSheet();
}

function examCourse() {
  return state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value) || null;
}

function examDefaultMinutes() {
  const course = examCourse();
  return (course && courseProfile(course).exams.minutes) || EX_DEFAULT_MINUTES;
}

function examModulesFor(course) {
  const key = course ? detectCourseSubject(course).key : '';
  const m = EX_MODULES[key];
  return m === 'fremd' ? EX_MODULES_FOREIGN : (Array.isArray(m) ? m : []);
}

/* ---------- Optionen im Assistenten ---------- */

let exModulesCourseId = null;

function renderExamOptions(course) {
  const line = document.getElementById('exRulesLine');
  if (!line || !course) return;
  const e = courseExamRules(course);
  const src = e.from === 'template' ? `Fachschaftsvorlage „${fsTemplateTitle(e.template)}“` : (e.from === 'profile' ? 'Klassenprofil' : 'Standardwerte (noch keine eigenen Vorgaben)');
  const bits = [
    `${e.tasksMin === e.tasksMax ? e.tasksMin : `${e.tasksMin}–${e.tasksMax}`} Aufgaben`,
    `AFB ${e.afb.I}/${e.afb.II}/${e.afb.III} %`,
    e.minutes ? `${e.minutes} Min.` : '',
    e.rules.parts.length ? `Pflicht: ${e.rules.parts.join(', ')}` : '',
    e.rules.aids ? `Hilfsmittel: ${e.rules.aids}` : ''
  ].filter(Boolean);
  line.innerHTML = `📋 <strong>Vorgaben</strong> aus ${escapeHtml(src)}: ${escapeHtml(bits.join(' · '))}
    <button type="button" class="btn btn-xs" onclick="openCourseModal(true, '${course.id}'); setTimeout(() => { const d = document.getElementById('cpExamRulesBox'); if (d) { d.open = true; d.scrollIntoView({ block: 'center' }); } }, 50)">✏️ Vorgaben</button>`;
  const afbCb = document.getElementById('exAfbVisible');
  if (afbCb && (!afbCb.dataset.touched || afbCb.dataset.courseId !== course.id)) { afbCb.checked = e.afbVisible; afbCb.dataset.touched = ''; }
  const exCb = document.getElementById('exExamples');
  if (exCb && (!exCb.dataset.touched || exCb.dataset.courseId !== course.id)) { exCb.checked = !e.upper; exCb.dataset.touched = ''; }
  if (afbCb) afbCb.dataset.courseId = course.id;
  if (exCb) exCb.dataset.courseId = course.id;
  const mods = examModulesFor(course);
  const row = document.getElementById('exModulesRow');
  row.style.display = mods.length ? '' : 'none';
  const box = document.getElementById('exModules');
  if (exModulesCourseId !== course.id || !box.children.length) {
    exModulesCourseId = course.id;
    box.innerHTML = mods.map(m => `<label><input type="checkbox" class="ex-mod-cb" value="${m.id}" ${m.on ? 'checked' : ''} /> ${escapeHtml(m.label)}</label>`).join('');
  }
}

function examSelectedModules(course) {
  const ids = Array.from(document.querySelectorAll('.ex-mod-cb:checked')).map(cb => cb.value);
  return examModulesFor(course).filter(m => ids.includes(m.id));
}

/* ---------- Prompt ---------- */

function examSystemInstruction() {
  return `Du bist eine erfahrene Lehrkraft und Fachleitung an einer deutschen Schule. Du erstellst Klassenarbeiten, die den Vorgaben der Schule entsprechen, fair bewertbar sind und sofort kopiert werden können.

INHALT
- Prüfe ausschließlich Stoff, der laut STOFF DER KLASSENARBEIT behandelt wurde. Stehen BESTÄTIGTE INHALTE im Kontext, nutze sie genau so (Schreibweisen, Bedeutungen). Erfinde keine Inhalte, die nicht behandelt wurden.
- Trage bei jeder Aufgabe in "stoff" ein, auf welche Stunde, Einheit oder welches Thema sie sich stützt.
- Fachliche Korrektheit hat Vorrang. Rechne jede Rechnung zweimal nach und wähle Zahlen mit gut prüfbaren Ergebnissen.
- Niveau und Sprache nach KLASSENPROFIL (Bundesland, Schulform, Jahrgang, Kursart, Lernstand) und LEHRPLANBEZUG. Trage in "competence" die passende Kompetenz ein, möglichst aus den LEHRPLAN-KOMPETENZEN.
- Schreibe keine Namen von Schülerinnen und Schülern.

VORGABEN
- Halte die KLASSENARBEITSVORGABEN genau ein: Zahl der Aufgaben, Pflichtteile, Hilfsmittel, weitere Vorgaben. Jeder Pflichtteil kommt in mindestens einer Aufgabe vor; trage seinen Namen dann in "part" ein.
- Anforderungsbereiche: Ordne jede Aufgabe einem AFB zu (Feld "afb"). AFB I = Wiedergeben und Reproduzieren, AFB II = Anwenden und Zusammenhänge herstellen, AFB III = Transfer, Beurteilen, eigenständig Gestalten. Die Punkte verteilen sich ungefähr nach den vorgegebenen Anteilen (Abweichung höchstens 5 Prozentpunkte). Steigere die Anforderungen im Verlauf der Arbeit.
- Sind die Anforderungsbereiche "nur intern", steht im Label, im Aufgabentext und in der Lösung nichts von "AFB" oder "Anforderungsbereich". Die App zeigt sie dann nur der Lehrkraft.
- Operatoren passend zum AFB und zum Fach (z. B. nennen, beschreiben, erklären, vergleichen, beurteilen, gestalten), fett am Satzanfang.

UMFANG UND ZEIT
- "minutes" je Aufgabe realistisch für eine durchschnittliche Schülerin bzw. einen durchschnittlichen Schüler der Klasse. Alle Aufgaben zusammen füllen etwa 85 bis 95 Prozent der BEARBEITUNGSZEIT, der Rest ist Puffer zum Lesen und Kontrollieren.
- Gesamtpunktzahl je nach Dauer etwa 30 bis 60 Punkte (in der Oberstufe auch mehr), Punkte nach Aufwand und Anforderung.

ERWARTUNGSHORIZONT
- "expectations": prüfbare Teilleistungen mit Punkten, die Summe ist genau "points". Bei Schreibaufgaben getrennt nach Inhalt (konkrete inhaltliche Aspekte) und Darstellung bzw. Sprache (Kriterien mit Punkten). Bei Rechnungen Ansatz, Rechenweg, Ergebnis.
- "solutionHtml": vollständige Musterlösung bzw. erwartete Antworten, bei offenen Aufgaben eine knappe Beispiellösung.

BEISPIELE
- Steht im Kontext "VORGELÖSTE BEISPIELE: ja", ist bei Lückentext, Ankreuzen, Zuordnen und Umformen das erste Item vorgelöst und mit <span class='ws-ex'>…</span> markiert (bei Lücken <span class='blank-inline ws-ex'>…</span>, bei Zuordnen figure "example": true). Es zählt nicht zu den Punkten. Sonst gibt es keine vorgelösten Beispiele und bei Zuordnen "example": false.
- Keine Tipps, keine Hilfen, kein Selbstcheck, kein Infokasten (type "info" nur für einen Lese- oder Hörtext, ohne Punkte).

FORMAT
- Lücken: <span class='blank-inline'></span>, für längere Antworten <span class='blank-inline blank-long'></span>. Nie Unterstriche.
- Multiple Choice: jede Option mit ☐ davor. Richtig/Falsch: Tabelle mit Aussage und "☐ richtig ☐ falsch".
- Längere Lesetexte als eigener Block mit type "info" vor den Aufgaben dazu (Label z. B. "Text: A day in London"), Zeilen nummerieren ist nicht nötig.
- "lines" (Schreiblinien) nur bei freitext, fehlersuche und sonstige, sonst 0. Etwa eine Linie pro 8 erwartete Wörter, höchstens 14.
- Erlaubtes HTML: p, b, i, u, br, ul, ol, li, table, tr, th, td, span. Keine Styles, keine Bilder, kein SVG. Wiederhole die Aufgabenüberschrift nicht im html.
- Grafiken nur, wenn die Aufgabe sie wirklich braucht, über das Feld "figure".

AUFGABENTYPEN (Feld "type")
info = Lese- oder Hörtext ohne Punkte, luecke = Lückentext, zuordnung = Zuordnen, auswahl = Ankreuzen, freitext = offene Aufgabe oder Schreibauftrag, fehlersuche = Fehler finden und korrigieren, sonstige = alles andere.

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt mit title, notes und blocks. Jeder Eintrag in blocks hat label, type, afb, points, minutes, html, lines, solutionHtml, expectations, competence, part, stoff und optional figure.

${getFigurePromptGuide()}`;
}

function examContextLines(course) {
  const minutes = getAiDurationMinutes() || examDefaultMinutes();
  const afbVisible = !!document.getElementById('exAfbVisible')?.checked;
  const examples = !!document.getElementById('exExamples')?.checked;
  let t = `\n--- KLASSENARBEIT ---\nBEARBEITUNGSZEIT: ${minutes} Minuten.\n`;
  t += `ANFORDERUNGSBEREICHE AUF DEM BLATT: ${afbVisible ? 'sichtbar (die App druckt sie an jede Aufgabe)' : 'nur intern (nichts davon ins Schülerblatt schreiben)'}\n`;
  t += `VORGELÖSTE BEISPIELE: ${examples ? 'ja' : 'nein'}\n`;
  const mods = examSelectedModules(course);
  if (mods.length) {
    t += `BAUSTEINE (in dieser Reihenfolge, jeweils mindestens eine Aufgabe, Bausteinname vorn im Label und in "part"):\n${mods.map(m => '- ' + m.prompt).join('\n')}\n`;
  }
  // Vorgaben stehen schon im KLASSENPROFIL (erPromptLines); hier nur, falls das Profil fehlt
  if (!courseProfilePromptText(course, 'exam').includes('KLASSENARBEITSVORGABEN')) t += erPromptLines(course);
  return t + qtConfirmedContentLines();
}

/* ---------- Nach dem Zeichnen: Aufgaben mit AFB, Zeit und Erwartungshorizont versehen ---------- */

function exNum(v) {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return isNaN(n) ? 0 : n;
}

function exShort(s, n) {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function exTaskBlocks(root) {
  return Array.from((root || document).querySelectorAll('#wsBlocksContainer > .ws-block, .ws-blocks-grid > .ws-block'))
    .filter(b => !b.classList.contains('ws-deco') && !b.classList.contains('ws-selfcheck') && b.dataset.type !== 'info');
}

function exBlockPoints(b) {
  return exNum(b.querySelector('.ws-points-tag')?.textContent);
}

function finishExamRender(parsed) {
  const sheet = document.getElementById('printArea');
  sheet.classList.add('ws-exam');
  sheet.classList.toggle('ws-afb-on', activeQuickTest && activeQuickTest.type === EX_TYPE ? !!activeQuickTest.afbOn : !!document.getElementById('exAfbVisible')?.checked);
  const all = Array.from(document.querySelectorAll('#wsBlocksContainer > .ws-block'));
  const src = Array.isArray(parsed.blocks) ? parsed.blocks : [];
  all.forEach((b, i) => {
    const d = src[i] || {};
    if (b.dataset.type === 'info') {
      const sol = b.querySelector('.ws-solution-box');
      if (sol && !String(d.solutionHtml || '').trim()) sol.remove();   // Lese- oder Hörtext ohne Lösung
      return;
    }
    b.dataset.afb = EX_AFB.includes(d.afb) ? d.afb : '';
    b.dataset.minutes = String(Math.max(0, Math.round(exNum(d.minutes))));
    b.dataset.part = exShort(d.part, 120);
    b.dataset.stoff = exShort(d.stoff, 200);
    b.dataset.competence = exShort(d.competence, 200);
    exDecorateBlock(b, Array.isArray(d.expectations) ? d.expectations : []);
  });
  // Hilfsmittel aus den Vorgaben in den Kopf
  const course = examCourse();
  const rules = course ? courseExamRules(course).rules : null;
  sheet.querySelectorAll('.ex-aids').forEach(el => el.remove());
  if (rules && rules.aids) {
    const line = document.createElement('div');
    line.className = 'ex-aids';
    line.innerHTML = '<strong>Hilfsmittel:</strong> <span contenteditable="true"></span>';
    line.querySelector('span').textContent = rules.aids;
    sheet.querySelector('.ws-test-meta')?.after(line);
  }
  // Stoff der Arbeit (für Begleitblatt und spätere Klassenarbeiten), nur Themen, keine Schülerdaten
  sheet.querySelectorAll('.ex-meta').forEach(el => el.remove());
  const meta = document.createElement('div');
  meta.className = 'ex-meta';
  meta.hidden = true;
  meta.dataset.since = aiExamSince();
  const lessons = course ? cuCoveredLessons(course.id, aiExamSince(), toISODate(new Date())).filter(l => !aiExamExcluded().includes(l.id)) : [];
  meta.dataset.topics = JSON.stringify(lessons.map(l => `${formatGermanDate(l.date)}: ${exShort(l.topic || l.bookInfo, 100)}`).slice(-40));
  sheet.appendChild(meta);
  if (document.getElementById('exCompList')?.checked) renderExamCompList(true);
  refreshExamCheck();
}

/* AFB-Marke im Aufgabenkopf, Zeit und AFB zum Ändern in der Leiste, Erwartungshorizont im Lösungskasten */
function exDecorateBlock(b, expectations) {
  const head = b.querySelector('.ws-task-head');
  if (head && !head.querySelector('.ws-afb')) {
    const tag = document.createElement('span');
    tag.className = 'ws-afb';
    tag.setAttribute('contenteditable', 'false');
    head.insertBefore(tag, head.querySelector('.ws-points-tag'));
  }
  exSyncAfbTag(b);
  const ctl = b.querySelector('.ws-block-controls > span');
  if (ctl && !ctl.querySelector('.ex-ctl')) {
    ctl.innerHTML = ctl.innerHTML.replace(/ · ca\. \d+ Min\./, '');
    const box = document.createElement('span');
    box.className = 'ex-ctl';
    box.setAttribute('contenteditable', 'false');
    box.innerHTML = `<select class="ex-afb-sel" onchange="exSetBlockAfb(this)" title="Anforderungsbereich (nur für dich, außer „AFB sichtbar“)"><option value="">AFB ?</option>${EX_AFB.map(a => `<option value="${a}">AFB ${a}</option>`).join('')}</select>
      <input type="number" class="ex-min" min="0" max="180" onchange="exSetBlockMinutes(this)" title="Geschätzte Minuten" /> Min.`;
    ctl.appendChild(box);
  }
  exSyncControls(b);
  const sol = b.querySelector('.ws-solution-box');
  if (sol && expectations && !sol.querySelector('.ws-eh')) {
    const rows = expectations.filter(x => x && String(x.text || '').trim())
      .map(x => `<tr><td>${escapeHtml(exShort(x.text, 400))}</td><td class="eh-p">${formatPoints(Math.max(0, exNum(x.points)))}</td></tr>`).join('');
    const eh = document.createElement('div');
    eh.className = 'ws-eh';
    eh.innerHTML = `<div class="ws-eh-title">Erwartungshorizont</div><table><tr><th>Erwartete Teilleistung</th><th>P.</th></tr>${rows || '<tr><td>…</td><td class="eh-p">0</td></tr>'}</table>`;
    sol.appendChild(eh);
    const info = [b.dataset.competence ? `Kompetenz: ${b.dataset.competence}` : '', b.dataset.stoff ? `Stoff: ${b.dataset.stoff}` : ''].filter(Boolean);
    if (info.length) {
      const m = document.createElement('div');
      m.className = 'ws-eh-meta';
      m.textContent = info.join(' · ');
      sol.appendChild(m);
    }
  }
}

function exSyncAfbTag(b) {
  const tag = b.querySelector('.ws-afb');
  if (tag) { tag.textContent = b.dataset.afb ? `AFB ${b.dataset.afb}` : ''; tag.style.display = b.dataset.afb ? '' : 'none'; }
}

/* Werte als Attribute setzen, damit sie mit dem Blatt-HTML gespeichert werden */
function exSyncControls(b) {
  const sel = b.querySelector('.ex-afb-sel');
  if (sel) {
    sel.querySelectorAll('option').forEach(o => { if (o.value === (b.dataset.afb || '')) o.setAttribute('selected', ''); else o.removeAttribute('selected'); });
    sel.value = b.dataset.afb || '';
  }
  const min = b.querySelector('.ex-min');
  if (min) { min.setAttribute('value', b.dataset.minutes || ''); min.value = b.dataset.minutes || ''; }
}

function exSetBlockAfb(sel) {
  const b = sel.closest('.ws-block');
  b.dataset.afb = sel.value;
  exSyncAfbTag(b);
  exSyncControls(b);
  refreshExamCheck();
}

function exSetBlockMinutes(inp) {
  const b = inp.closest('.ws-block');
  b.dataset.minutes = String(Math.max(0, parseInt(inp.value, 10) || 0));
  exSyncControls(b);
  refreshExamCheck();
}

/* Neu eingefügte Aufgaben (+ Aufgabenkasten) bekommen die Leiste ebenfalls */
function exDecorateNewBlocks() {
  if (!isExamSheet()) return;
  exTaskBlocks().forEach(b => { if (!b.querySelector('.ex-ctl')) exDecorateBlock(b, null); });
}

function toggleExamAfbVisible() {
  const sheet = document.getElementById('printArea');
  sheet.classList.toggle('ws-afb-on');
  if (activeQuickTest) {
    activeQuickTest.afbOn = sheet.classList.contains('ws-afb-on');   // gilt für alle Fassungen
  }
  refreshExamCheck();
}

function renderExamCompList(force) {
  const sheet = document.getElementById('printArea');
  let box = sheet.querySelector('.ws-comp-list');
  if (!box && !force) return;
  const items = exTaskBlocks(sheet).map(b => ({ num: b.querySelector('.ws-num')?.textContent || '', c: b.dataset.competence })).filter(x => x.c);
  if (!items.length) { if (box) box.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.className = 'ws-comp-list';
    box.setAttribute('contenteditable', 'false');
    const key = sheet.querySelector('.ws-gradekey');
    sheet.insertBefore(box, key || null);
  }
  box.innerHTML = `<strong>Das wird geprüft:</strong><ul>${items.map(x => `<li>${x.num ? `Aufgabe ${escapeHtml(x.num)}: ` : ''}${escapeHtml(x.c)}</li>`).join('')}</ul>`;
}

/* ---------- Prüfliste ---------- */

function exSheetMinutes(root) {
  return parseInt(((root || document).querySelector('#printArea .qt-minutes, .qt-minutes')?.textContent || '').match(/\d+/)?.[0] || '', 10) || 0;
}

function exPartFound(part, blocks) {
  const p = part.toLowerCase();
  const words = p.split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4);
  return blocks.find(b => {
    const bp = (b.dataset.part || '').toLowerCase();
    if (bp && (bp.includes(p) || p.includes(bp))) return true;
    const head = (b.querySelector('.ws-task-head')?.textContent || '').toLowerCase();
    return words.length && words.some(w => head.includes(w) || bp.includes(w));
  }) || null;
}

/* Rechnet die Prüfpunkte aus dem Blatt im Editor. state: ok | warn | bad | info */
function examCheckItems() {
  const sheet = document.getElementById('printArea');
  const course = examCourse();
  if (!course) return [];
  const e = courseExamRules(course);
  const blocks = exTaskBlocks(sheet);
  const items = [];
  const num = (b, i) => b.querySelector('.ws-num')?.textContent || String(i + 1);

  // Zeit
  const target = exSheetMinutes(sheet);
  const sumMin = blocks.reduce((s, b) => s + (parseInt(b.dataset.minutes, 10) || 0), 0);
  const noMin = blocks.filter(b => !(parseInt(b.dataset.minutes, 10) > 0));
  if (target) {
    const r = sumMin / target;
    const st = r >= 0.8 && r <= 1 ? 'ok' : ((r > 1 && r <= 1.1) || (r >= 0.6 && r < 0.8) ? 'warn' : 'bad');
    items.push({ state: noMin.length && st === 'ok' ? 'warn' : st, title: 'Bearbeitungszeit',
      detail: `Aufgaben zusammen ca. ${sumMin} Min. bei ${target} Min. Arbeitszeit (${Math.round(r * 100)} %, Ziel 85–95 % mit Puffer).` +
        (r > 1 ? ' Zu viel: eine Aufgabe kürzen oder streichen.' : (r < 0.8 ? ' Eher zu wenig, die Klasse ist vermutlich deutlich früher fertig.' : '')) +
        (noMin.length ? ` Ohne Zeitschätzung: Aufgabe ${noMin.map((b) => num(b, blocks.indexOf(b))).join(', ')}.` : '') });
  }

  // Aufgabenzahl
  const n = blocks.length;
  items.push({ state: n >= e.tasksMin && n <= e.tasksMax ? 'ok' : (n >= e.tasksMin - 1 && n <= e.tasksMax + 1 ? 'warn' : 'bad'), title: 'Zahl der Aufgaben',
    detail: `${n} Aufgaben, vorgegeben ${e.tasksMin === e.tasksMax ? e.tasksMin : `${e.tasksMin} bis ${e.tasksMax}`}${e.rules.tasksMin || e.rules.tasksMax ? '' : ' (Richtwert)'}.` });

  // Anforderungsbereiche nach Punkten
  const total = blocks.reduce((s, b) => s + exBlockPoints(b), 0);
  const noAfb = blocks.filter(b => !b.dataset.afb);
  if (total > 0) {
    const share = {};
    EX_AFB.forEach(a => { share[a] = Math.round(blocks.filter(b => b.dataset.afb === a).reduce((s, b) => s + exBlockPoints(b), 0) / total * 100); });
    const diff = Math.max(...EX_AFB.map(a => Math.abs(share[a] - e.afb[a])));
    let st = noAfb.length ? 'warn' : (diff <= 10 ? 'ok' : (diff <= 15 ? 'warn' : 'bad'));
    if (st === 'bad' && e.afbDefault) st = 'warn';   // nur Richtwert, keine Vorgabe
    items.push({ state: st,
      title: `Anforderungsbereiche ${document.getElementById('printArea').classList.contains('ws-afb-on') ? '(sichtbar)' : '(nur intern)'}`,
      detail: `Nach Punkten: I ${share.I} % · II ${share.II} % · III ${share.III} % (Ziel ${e.afb.I}/${e.afb.II}/${e.afb.III}${e.afbDefault ? ', Richtwert' : ''}).` +
        (noAfb.length ? ` Ohne Zuordnung: Aufgabe ${noAfb.map(b => num(b, blocks.indexOf(b))).join(', ')} (oben im Kasten wählen).` : '') });
  }

  // Pflichtteile
  e.rules.parts.forEach(part => {
    const hit = exPartFound(part, blocks);
    items.push({ state: hit ? 'ok' : 'bad', title: `Pflichtteil: ${part}`,
      detail: hit ? `in Aufgabe ${num(hit, blocks.indexOf(hit))}` : 'Keine Aufgabe erkennbar. Bitte ergänzen oder im Aufgabenkopf benennen.' });
  });

  // Stoffbezug
  const noStoff = blocks.filter(b => !b.dataset.stoff);
  items.push({ state: noStoff.length ? 'warn' : 'ok', title: 'Nur behandelter Stoff',
    detail: noStoff.length ? `Ohne Stoffbezug: Aufgabe ${noStoff.map(b => num(b, blocks.indexOf(b))).join(', ')}. Bitte selbst prüfen.`
      : 'Jede Aufgabe nennt ihre Stunde bzw. Einheit (in der Lösungsansicht). Ein kurzer Blick lohnt trotzdem.' });

  // Erwartungshorizont: Teilpunkte = Aufgabenpunkte
  const bad = blocks.filter(b => {
    const cells = b.querySelectorAll('.ws-eh td.eh-p');
    if (!cells.length) return true;
    const s = Array.from(cells).reduce((x, td) => x + exNum(td.textContent), 0);
    return Math.abs(s - exBlockPoints(b)) > 0.01;
  });
  items.push({ state: bad.length ? 'warn' : 'ok', title: 'Erwartungshorizont mit Teilpunkten',
    detail: bad.length ? `Teilpunkte passen nicht zur Aufgabe bzw. fehlen: Aufgabe ${bad.map(b => num(b, blocks.indexOf(b))).join(', ')}.` : `Teilpunkte ergeben bei allen Aufgaben die Aufgabenpunkte (zusammen ${formatPoints(total)} P.).` });

  // Umfang und Hilfsmittel (nur zur Info)
  try {
    const pages = estimateWorksheetPages();
    items.push({ state: 'info', title: 'Umfang', detail: `ca. ${formatPages(pages.student)} A4-Seite(n) Schülerblatt.` });
  } catch (err) { /* Schätzung ist nur ein Hinweis */ }
  if (e.rules.aids) items.push({ state: 'info', title: 'Hilfsmittel', detail: e.rules.aids });
  return items;
}

const EX_STATE_ICON = { ok: '✅', warn: '⚠️', bad: '❌', info: 'ℹ️' };

function refreshExamCheck() {
  const panel = document.getElementById('exCheckPanel');
  if (!panel) return;
  const on = !!activeQuickTest && activeQuickTest.type === EX_TYPE && isExamSheet();
  if (!on) { panel.innerHTML = ''; panel.style.display = 'none'; return; }
  exDecorateNewBlocks();
  renderExamCompList(false);
  const btn = document.getElementById('exAfbBtn');
  const afbOn = document.getElementById('printArea').classList.contains('ws-afb-on');
  if (btn) { btn.textContent = afbOn ? '🎯 AFB: sichtbar' : '🎯 AFB: intern'; btn.classList.toggle('btn-success', afbOn); }
  const items = examCheckItems();
  const bad = items.filter(x => x.state === 'bad').length, warn = items.filter(x => x.state === 'warn').length;
  const wasOpen = panel.querySelector('details') ? panel.querySelector('details').open : bad + warn > 0;
  panel.style.display = '';
  panel.innerHTML = `<details ${wasOpen ? 'open' : ''}><summary>${bad ? '❌' : (warn ? '⚠️' : '✅')} <strong>Prüfliste vor dem Druck</strong>: ${bad ? `${bad} rot` : ''}${bad && warn ? ', ' : ''}${warn ? `${warn} gelb` : ''}${!bad && !warn ? 'alles erfüllt' : ''}</summary>
    <ul>${items.map(x => `<li class="ex-ck-${x.state}">${EX_STATE_ICON[x.state]} <strong>${escapeHtml(x.title)}</strong>: ${escapeHtml(x.detail)}</li>`).join('')}</ul></details>`;
}

/* Vor dem Schülerdruck: rote Punkte nennen */
function examPrintOk() {
  if (!isExamSheet() || showSolutions) return true;
  const bad = examCheckItems().filter(x => x.state === 'bad');
  if (!bad.length) return true;
  return confirm(`Die Prüfliste zeigt noch ${bad.length} rote${bad.length === 1 ? 'n Punkt' : ' Punkte'}:\n${bad.map(x => `• ${x.title}: ${x.detail}`).join('\n')}\n\nTrotzdem drucken?`);
}

let exEditTimer = null;
document.addEventListener('input', (e) => {
  if (!e.target || !e.target.closest || !e.target.closest('#wsBlocksContainer')) return;
  if (!isExamSheet()) return;
  clearTimeout(exEditTimer);
  exEditTimer = setTimeout(refreshExamCheck, 600);
});

/* ---------- Begleitblatt für Fachleitung / Schulleitung ---------- */

function examCompanionHtml() {
  const course = examCourse();
  if (!course || !isExamSheet()) return null;
  if (activeQuickTest) storeCurrentQuickTestVariant();
  const base = activeQuickTest ? (quickTestVariant('A') || quickTestVariant(activeQuickTest.current)) : null;
  const holder = document.createElement('div');
  holder.innerHTML = base ? base.html : document.getElementById('printArea').innerHTML;
  const e = courseExamRules(course);
  const blocks = exTaskBlocks(holder);
  const total = blocks.reduce((s, b) => s + exBlockPoints(b), 0);
  const minutes = exSheetMinutes(holder);
  const title = (holder.querySelector('#wsHeaderTitle')?.textContent || 'Klassenarbeit').trim();
  const topic = (holder.querySelector('.qt-topic')?.textContent || '').trim();
  const meta = holder.querySelector('.ex-meta');
  let topics = [];
  try { topics = JSON.parse(meta?.dataset.topics || '[]'); } catch (err) { topics = []; }
  const since = meta?.dataset.since || '';
  const share = {};
  EX_AFB.forEach(a => { share[a] = total ? Math.round(blocks.filter(b => b.dataset.afb === a).reduce((s, b) => s + exBlockPoints(b), 0) / total * 100) : 0; });
  const checks = examCheckItems().filter(x => x.state !== 'info');
  const variants = activeQuickTest ? activeQuickTest.variants.map(v => v.label.replace('🧩 ', '')) : [];
  const esc = escapeHtml;
  const rowsTasks = blocks.map((b, i) => {
    const numTxt = b.querySelector('.ws-num')?.textContent || String(i + 1);
    const name = b.querySelector('.ws-task-head strong')?.textContent || '';
    return `<tr><td>${esc(numTxt)}</td><td>${esc(name)}</td><td>${esc(b.dataset.afb || '–')}</td><td class="r">${formatPoints(exBlockPoints(b))}</td><td class="r">${esc(b.dataset.minutes || '–')}</td><td>${esc(b.dataset.competence || '')}</td><td>${esc(b.dataset.stoff || '')}</td></tr>`;
  }).join('');
  const eh = blocks.map((b, i) => {
    const numTxt = b.querySelector('.ws-num')?.textContent || String(i + 1);
    const name = b.querySelector('.ws-task-head strong')?.textContent || '';
    const sol = b.querySelector('.ws-solution-box')?.cloneNode(true);
    const table = sol?.querySelector('.ws-eh table')?.outerHTML || '';
    if (sol) sol.querySelectorAll('.ws-eh, .ws-eh-meta, strong:first-child').forEach(el => el.remove());
    const solText = sol ? sol.innerHTML.trim() : '';
    return `<div class="eh-task"><h3>Aufgabe ${esc(numTxt)}: ${esc(name)} <span>(${formatPoints(exBlockPoints(b))} P.${b.dataset.afb ? `, AFB ${esc(b.dataset.afb)}` : ''})</span></h3>${table}${solText ? `<div class="sol"><b>Musterlösung:</b> ${solText}</div>` : ''}</div>`;
  }).join('');
  const key = holder.querySelector('.ws-gradekey');
  const school = schoolInfo().name;
  const body = `
    <h1>Begleitblatt zur Klassenarbeit</h1>
    <table class="meta">
      ${school ? `<tr><th>Schule</th><td>${esc(school)}</td></tr>` : ''}
      <tr><th>Kurs</th><td>${esc(course.name)}${courseProfileSummary(course) ? ` (${esc(courseProfileSummary(course))})` : ''}</td></tr>
      <tr><th>Arbeit</th><td>${esc(title)}${topic && topic !== title ? ` – ${esc(topic)}` : ''}</td></tr>
      <tr><th>Bearbeitungszeit</th><td>${minutes ? `${minutes} Minuten` : '–'}</td></tr>
      <tr><th>Gesamtpunkte</th><td>${formatPoints(total)}</td></tr>
      ${e.rules.aids ? `<tr><th>Hilfsmittel</th><td>${esc(e.rules.aids)}</td></tr>` : ''}
      ${variants.length > 1 ? `<tr><th>Fassungen</th><td>${esc(variants.join(', '))}</td></tr>` : ''}
      <tr><th>Vorgaben</th><td>${esc(e.from === 'template' ? `Fachschaftsvorlage „${fsTemplateTitle(e.template)}“` : (e.from === 'profile' ? 'Klassenprofil' : 'Standardwerte'))}${e.rules.source ? `, Quelle: ${esc(e.rules.source)}` : ''}</td></tr>
    </table>
    <h2>Stoff</h2>
    ${topics.length ? `<p>Behandelt seit ${esc(formatGermanDate(since))}:</p><ul class="cols">${topics.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Siehe Stoffverteilung des Kurses.</p>'}
    <h2>Aufgaben im Überblick</h2>
    <table class="grid"><tr><th>Nr.</th><th>Aufgabe</th><th>AFB</th><th>Punkte</th><th>Min.</th><th>Kompetenz</th><th>Stoffbezug</th></tr>${rowsTasks}
      <tr class="sum"><td></td><td>Summe</td><td></td><td class="r">${formatPoints(total)}</td><td class="r">${blocks.reduce((s, b) => s + (parseInt(b.dataset.minutes, 10) || 0), 0)}</td><td colspan="2">AFB nach Punkten: I ${share.I} % · II ${share.II} % · III ${share.III} % (Ziel ${e.afb.I}/${e.afb.II}/${e.afb.III} %)</td></tr></table>
    <h2>Prüfung der Vorgaben</h2>
    <ul>${checks.map(x => `<li>${x.state === 'ok' ? '✔' : (x.state === 'warn' ? '!' : '✘')} <b>${esc(x.title)}</b>: ${esc(x.detail)}</li>`).join('')}</ul>
    <h2>Erwartungshorizont</h2>
    ${eh}
    ${key && key.querySelector('table') ? `<h2>Notenschlüssel</h2><p>${escapeHtml(key.querySelector('.ws-gradekey-head span')?.textContent || '')}</p><div class="key">${key.querySelector('table').outerHTML}</div>` : ''}
    ${e.approval ? `<p class="small">Genehmigung: Liegen mehr als ${e.approval} % der Arbeiten unter „ausreichend“, ist die Arbeit der Schulleitung zur Genehmigung vorzulegen.</p>` : ''}
    <p class="small">Erstellt mit Teacher’s Pet am ${esc(formatGermanDate(toISODate(new Date())))}.</p>`;
  return { title: `Begleitblatt ${title}`, body };
}

const EX_COMPANION_CSS = `body{font-family:Arial,Helvetica,sans-serif;font-size:10.5pt;color:#111;margin:0}
h1{font-size:16pt;margin:0 0 8px;color:#08606f} h2{font-size:12pt;margin:14px 0 6px;color:#08606f;border-bottom:1px solid #8cc9d3}
h3{font-size:10.5pt;margin:10px 0 4px} h3 span{font-weight:normal;color:#475569}
table{border-collapse:collapse;width:100%} th,td{border:1px solid #94a3b8;padding:3px 6px;vertical-align:top;text-align:left;white-space:normal}
table.meta th{width:28%;background:#eef6f7} table.grid th{background:#eef6f7} td.r{text-align:right} tr.sum td{font-weight:bold;background:#f8fafc}
.eh-task{break-inside:avoid} .eh-p{text-align:right;width:40px} .sol{margin-top:4px;font-size:9.5pt}
ul.cols{columns:2;font-size:9.5pt} .small{font-size:8.5pt;color:#475569} .key table{width:auto} .key td,.key th{text-align:center}
.ws-gradekey-head{margin-bottom:4px} @page{size:A4;margin:14mm}`;

function printExamCompanion() {
  const doc = examCompanionHtml();
  if (!doc) return showToast('Bitte zuerst eine Klassenarbeit erstellen oder öffnen.');
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const w = frame.contentWindow;
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title><style>${EX_COMPANION_CSS}</style></head><body>${doc.body}</body></html>`);
  w.document.close();
  setTimeout(() => {
    w.focus();
    w.print();
    setTimeout(() => frame.remove(), 1000);
  }, 200);
}

function exportExamCompanionDoc() {
  const doc = examCompanionHtml();
  if (!doc) return showToast('Bitte zuerst eine Klassenarbeit erstellen oder öffnen.');
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title><style>${EX_COMPANION_CSS}</style></head><body>${doc.body}</body></html>`;
  const blob = new Blob(['﻿', html], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${doc.title.replace(/[^a-z0-9äöüß_-]/gi, '_')}.doc`;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- Notenspalte mit Aufgaben ---------- */

/* Kategorie für Klassenarbeiten: „Schriftlich/Klassenarbeit/Klausur“, sonst die erste */
function examWrittenCategory(course) {
  return course.categories.find(c => /schriftlich|klassenarbeit|klausur/i.test(c.name)) || course.categories[0];
}

/* Aufgaben (Nummer, Titel, Höchstpunkte, AFB) aus Gruppe A */
function examTasksFromHtml(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  return exTaskBlocks(holder).map((b, i) => ({
    n: b.querySelector('.ws-num')?.textContent || String(i + 1),
    title: exShort(b.querySelector('.ws-task-head strong')?.textContent || '', 80),
    max: exBlockPoints(b),
    afb: b.dataset.afb || '',
    comp: exShort(b.dataset.competence || '', 160)
  })).filter(t => t.max > 0);
}

function createExamAssessment() {
  const course = examCourse();
  if (!course) return;
  if (activeQuickTest) storeCurrentQuickTestVariant();
  const base = activeQuickTest ? quickTestVariant('A') : null;
  const html = base ? base.html : document.getElementById('printArea').innerHTML;
  const tasks = examTasksFromHtml(html);
  if (!tasks.length) return showToast('Die Aufgaben haben noch keine Punkte.');
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const title = (holder.querySelector('#wsHeaderTitle')?.textContent || '').trim() || 'Klassenarbeit';
  const matId = activeQuickTest && activeQuickTest.savedTo ? activeQuickTest.savedTo.matId : '';
  const existing = matId ? course.assessments.find(a => a.examMatId === matId) : null;
  if (existing) {
    showToast(`Für diese Klassenarbeit gibt es schon die Notenspalte „${existing.title}“.`);
    if (typeof openExamCorrection === 'function') openExamCorrection(course.id, existing.id);
    return;
  }
  const key = currentQuickTestGradeKey();
  const cat = examWrittenCategory(course);
  const max = tasks.reduce((s, t) => s + t.max, 0);
  const ass = {
    id: uid('ass'),
    title,
    categoryId: cat.id,
    weight: 1,
    date: toISODate(new Date()),
    mode: 'points',
    maxPoints: max,
    tasks,
    ...(matId ? { examMatId: matId } : {})
  };
  if (key) ass.gradeKey = { scheme: key.scheme, thresholds: key.thresholds };
  course.assessments.push(ass);
  state.activeCourseId = course.id;
  commitChange(true);
  renderGrades();
  showToast(`Notenspalte „${title}“ (${formatPoints(max)} P., ${tasks.length} Aufgaben) in „${cat.name}“ angelegt.${typeof openExamCorrection === 'function' ? ' Punkte je Aufgabe trägst du in der Korrektur ein.' : ''}`);
  if (typeof openExamCorrection === 'function') openExamCorrection(course.id, ass.id);
}

/* =========================================================
   KORREKTUR, AUSWERTUNG, RÜCKMELDEBOGEN
   Punkte je Aufgabe und Kind in student.taskPoints[assId] (Array, null = leer). Die Summe steht wie gewohnt
   in student.grades[assId], die Note rechnet parseGradeValue mit dem Notenschlüssel der Spalte.
   Alles bleibt lokal bzw. im verschlüsselten Sync, nichts davon geht an die KI.
   ========================================================= */

let exCorr = null;   // { courseId, assId, tab: points|stats|sheets }

function exCorrCtx() {
  if (!exCorr) return null;
  const course = state.courses.find(c => c.id === exCorr.courseId);
  const ass = course ? course.assessments.find(a => a.id === exCorr.assId) : null;
  return course && ass && Array.isArray(ass.tasks) && ass.tasks.length ? { course, ass } : null;
}

function exStudentsSorted(course) {
  return [...course.students].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

function exTaskPoints(stu, ass) {
  const arr = stu.taskPoints && Array.isArray(stu.taskPoints[ass.id]) ? stu.taskPoints[ass.id] : [];
  return ass.tasks.map((t, i) => (typeof arr[i] === 'number' && !isNaN(arr[i]) ? arr[i] : null));
}

function exGradeOf(stu, course, ass) {
  return parseGradeValue(stu.grades[ass.id], course.scale, ass);
}

function exFmtGrade(v, scale) {
  if (v === null || v === undefined || isNaN(v)) return '–';
  return Number.isInteger(v) ? String(v) : formatGrade(v, scale);
}

function openExamCorrection(courseId, assId, tab) {
  exCorr = { courseId, assId, tab: tab || 'points' };
  const ctx = exCorrCtx();
  if (!ctx) { exCorr = null; return showToast('Diese Spalte hat keine Aufgaben. Sie entsteht aus einer Klassenarbeit über „📊 Als Notenspalte übernehmen“.'); }
  renderExamCorrection();
  openModal('examCorrectionModal');
}

function closeExamCorrection() {
  clearTimeout(exCorrSaveTimer);
  if (exCorrDirty) { commitChange(true); exCorrDirty = false; }
  closeModal('examCorrectionModal');
  renderGrades();
}

function switchExamCorrectionTab(tab) {
  if (!exCorr) return;
  exCorr.tab = tab;
  renderExamCorrection();
}

function renderExamCorrection() {
  const ctx = exCorrCtx();
  if (!ctx) return;
  const { course, ass } = ctx;
  document.getElementById('exCorrTitle').textContent = `✍️ ${ass.title} · ${course.name}`;
  document.querySelectorAll('#exCorrTabs .lp-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === exCorr.tab));
  const body = document.getElementById('exCorrBody');
  if (exCorr.tab === 'stats') body.innerHTML = exStatsHtml(course, ass, false);
  else if (exCorr.tab === 'sheets') body.innerHTML = exSheetsTabHtml(course, ass);
  else body.innerHTML = exPointsTableHtml(course, ass);
}

/* ---------- Punkte eintragen ---------- */

function exPointsTableHtml(course, ass) {
  const max = ass.tasks.reduce((s, t) => s + t.max, 0);
  const head = ass.tasks.map((t, i) => `<th title="${escapeHtml(t.title)}${t.afb ? ` · AFB ${t.afb}` : ''}">A${escapeHtml(t.n || String(i + 1))}<small>${formatPoints(t.max)} P.${t.afb ? ` · ${t.afb}` : ''}</small></th>`).join('');
  const rows = exStudentsSorted(course).map(stu => {
    const tp = exTaskPoints(stu, ass);
    const any = tp.some(v => v !== null);
    const direct = !any && stu.grades[ass.id] !== undefined && stu.grades[ass.id] !== '';
    const cells = tp.map((v, i) => `<td><input type="text" inputmode="decimal" class="ex-pt${v !== null && v > ass.tasks[i].max ? ' ex-over' : ''}" data-stu="${stu.id}" data-i="${i}" value="${v === null ? '' : formatPoints(v)}" /></td>`).join('');
    const g = exGradeOf(stu, course, ass);
    return `<tr data-row="${stu.id}"><td class="ex-name">${escapeHtml(formatDisplayName(stu.name))}${typeof studentSupportBadge === 'function' ? studentSupportBadge(stu) : ''}</td>${cells}
      <td class="ex-sum" id="exSum_${stu.id}">${any ? exSumCell(tp, stu.grades[ass.id]) : (direct ? `${escapeHtml(String(stu.grades[ass.id]))} <small title="direkt im Notenrechner eingetragen">direkt</small>` : '')}</td>
      <td class="ex-grade ${gradeColorClass(g, course.scale)}" id="exGrade_${stu.id}">${exFmtGrade(g, course.scale)}</td></tr>`;
  }).join('');
  return `<p class="hint" style="margin-top:0;">Punkte je Aufgabe eintragen (Komma oder Punkt, halbe Punkte gehen). Enter springt in die nächste Zeile. Summe und Note
      (${ass.gradeKey ? 'Notenschlüssel der Arbeit' : 'linear'}) landen sofort in der Notenspalte. Leere Zeile = nicht mitgeschrieben.</p>
    <div class="ex-corr-wrap"><table class="ex-corr">
      <thead><tr><th>Name</th>${head}<th>Summe<small>von ${formatPoints(max)}</small></th><th>Note</th></tr></thead>
      <tbody oninput="exHandlePointInput(event)" onkeydown="exHandlePointKey(event)">${rows || `<tr><td colspan="${ass.tasks.length + 3}">Im Kurs sind noch keine Schülerinnen und Schüler.</td></tr>`}</tbody>
    </table></div>`;
}

/* Summe; weicht der Wert in der Notenspalte ab (dort von Hand geändert), steht beides da */
function exSumCell(tp, gradeRaw) {
  const sum = tp.reduce((s, v) => s + (v || 0), 0);
  const g = parseFloat(String(gradeRaw ?? '').replace(',', '.'));
  return !isNaN(g) && Math.abs(g - sum) > 0.001
    ? `${formatPoints(sum)} <small class="ex-mismatch" title="In der Notenspalte steht ${formatPoints(g)}. Eine Eingabe hier überschreibt den Wert dort.">≠ ${formatPoints(g)}</small>`
    : formatPoints(sum);
}

let exCorrSaveTimer = null, exCorrDirty = false;

function exHandlePointInput(e) {
  const inp = e.target;
  if (!inp || !inp.classList.contains('ex-pt')) return;
  const ctx = exCorrCtx();
  if (!ctx) return;
  const { course, ass } = ctx;
  const stu = course.students.find(s => s.id === inp.dataset.stu);
  if (!stu) return;
  const i = Number(inp.dataset.i);
  const raw = inp.value.trim().replace(',', '.');
  let v = raw === '' ? null : parseFloat(raw);
  if (v !== null && (isNaN(v) || v < 0)) v = null;
  if (!stu.taskPoints || typeof stu.taskPoints !== 'object') stu.taskPoints = {};
  const tp = exTaskPoints(stu, ass);
  tp[i] = v;
  inp.classList.toggle('ex-over', v !== null && v > ass.tasks[i].max);
  inp.classList.toggle('ex-bad', raw !== '' && v === null);
  if (tp.every(x => x === null)) {
    delete stu.taskPoints[ass.id];
    delete stu.grades[ass.id];
  } else {
    stu.taskPoints[ass.id] = tp;
    const sum = tp.reduce((s, x) => s + (x || 0), 0);
    stu.grades[ass.id] = String(Math.round(sum * 100) / 100);
  }
  const any = tp.some(x => x !== null);
  document.getElementById(`exSum_${stu.id}`).textContent = any ? formatPoints(tp.reduce((s, x) => s + (x || 0), 0)) : '';
  const g = exGradeOf(stu, course, ass);
  const gEl = document.getElementById(`exGrade_${stu.id}`);
  gEl.textContent = exFmtGrade(g, course.scale);
  gEl.className = `ex-grade ${gradeColorClass(g, course.scale)}`;
  exCorrDirty = true;
  saveLocalOnly();
  clearTimeout(exCorrSaveTimer);
  exCorrSaveTimer = setTimeout(() => { if (exCorrDirty) { commitChange(true); exCorrDirty = false; } }, 1500);
}

/* Enter: gleiche Aufgabe, nächste Zeile; Pfeil hoch/runter ebenso */
function exHandlePointKey(e) {
  const inp = e.target;
  if (!inp || !inp.classList.contains('ex-pt')) return;
  if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  const row = inp.closest('tr');
  const next = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
  const target = next ? next.querySelector(`.ex-pt[data-i="${inp.dataset.i}"]`) : null;
  if (target) { target.focus(); target.select(); }
  else if (e.key === 'Enter') {
    const first = row.parentElement.querySelector(`.ex-pt[data-i="${Number(inp.dataset.i) + 1}"]`);
    if (first) { first.focus(); first.select(); }
  }
}

/* ---------- Auswertung ---------- */

function exStats(course, ass) {
  const scale = course.scale === '1-6' ? '1-6' : '0-15';
  const rows = exStudentsSorted(course).map(stu => ({ stu, tp: exTaskPoints(stu, ass), g: exGradeOf(stu, course, ass), pts: parseFloat(String(stu.grades[ass.id] ?? '').replace(',', '.')) }))
    .filter(r => r.g !== null);
  const n = rows.length;
  const grades = scale === '1-6' ? [1, 2, 3, 4, 5, 6] : Array.from({ length: 16 }, (_, i) => 15 - i);
  const dist = grades.map(gr => ({ gr, count: rows.filter(r => Math.min(grades[grades.length - 1] === 0 ? 15 : 6, Math.max(scale === '1-6' ? 1 : 0, Math.round(r.g))) === gr).length }));
  const below = rows.filter(r => scale === '1-6' ? Math.round(r.g) >= 5 : Math.round(r.g) < 5).length;
  const avg = n ? rows.reduce((s, r) => s + r.g, 0) / n : null;
  const max = ass.tasks.reduce((s, t) => s + t.max, 0);
  const avgPts = n ? rows.reduce((s, r) => s + (isNaN(r.pts) ? 0 : r.pts), 0) / n : null;
  const withTasks = rows.filter(r => r.tp.some(v => v !== null));
  const tasks = ass.tasks.map((t, i) => {
    const vals = withTasks.map(r => r.tp[i]).filter(v => v !== null);
    const mean = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
    return { ...t, mean, rate: mean !== null && t.max ? mean / t.max : null, count: vals.length };
  });
  const afb = EX_AFB.map(a => {
    const ts = tasks.filter(t => t.afb === a && t.rate !== null);
    const m = ts.reduce((s, t) => s + t.max, 0);
    return { afb: a, rate: m ? ts.reduce((s, t) => s + t.mean, 0) / m : null };
  }).filter(x => x.rate !== null);
  const rules = courseExamRules(course);
  const approval = rules.approval;
  return { scale, n, total: course.students.length, dist, below, belowShare: n ? below / n * 100 : 0, avg, avgPts, max, tasks, afb, approval, needsApproval: n > 0 && below / n * 100 > approval };
}

function exStatsHtml(course, ass, forPrint) {
  const st = exStats(course, ass);
  if (!st.n) return '<p class="hint">Noch keine Punkte eingetragen. Die Auswertung erscheint, sobald Ergebnisse da sind.</p>';
  const top = Math.max(1, ...st.dist.map(d => d.count));
  const bars = st.dist.map(d => `<div class="ex-bar"><div class="ex-bar-col" style="height:${Math.round(d.count / top * 100)}%;"><span>${d.count || ''}</span></div><div class="ex-bar-lbl">${d.gr}</div></div>`).join('');
  const dtable = `<table class="ex-dist"><tr><th>${st.scale === '1-6' ? 'Note' : 'Punkte'}</th>${st.dist.map(d => `<td>${d.gr}</td>`).join('')}</tr><tr><th>Anzahl</th>${st.dist.map(d => `<td>${d.count}</td>`).join('')}</tr></table>`;
  const taskRows = st.tasks.map((t, i) => {
    const pct = t.rate === null ? null : Math.round(t.rate * 100);
    const flag = pct === null ? '' : (pct < 50 ? '<span class="ex-flag-bad">schwierig</span>' : (pct >= 80 ? '<span class="ex-flag-ok">gut gelöst</span>' : ''));
    return `<tr><td>A${escapeHtml(t.n || String(i + 1))}</td><td>${escapeHtml(t.title)}</td><td>${escapeHtml(t.afb || '–')}</td><td class="r">${formatPoints(t.max)}</td>
      <td class="r">${t.mean === null ? '–' : formatPoints(Math.round(t.mean * 10) / 10)}</td>
      <td><div class="ex-rate"><div style="width:${pct || 0}%;"></div></div> ${pct === null ? '–' : pct + ' %'} ${flag}</td></tr>`;
  }).join('');
  const hard = st.tasks.filter(t => t.rate !== null && t.rate < 0.5);
  const approvalBox = st.needsApproval
    ? `<div class="ex-approval ex-approval-bad">⚠️ <strong>${st.below} von ${st.n} Arbeiten (${Math.round(st.belowShare)} %) sind schlechter als ausreichend.</strong> Das ist mehr als die Grenze von ${st.approval} %: Die Arbeit muss der Schulleitung zur Genehmigung vorgelegt werden (bitte die Regel deiner Schule bzw. deines Landes prüfen).</div>`
    : `<div class="ex-approval">✅ ${st.below} von ${st.n} Arbeiten (${Math.round(st.belowShare)} %) schlechter als ausreichend, Grenze ${st.approval} %.</div>`;
  return `
    <div class="ex-stat-pills">
      <div class="stat-pill">Mitgeschrieben: <strong>${st.n}</strong> von ${st.total}</div>
      <div class="stat-pill">Schnitt: <strong>${formatGrade(st.avg, st.scale)}</strong></div>
      <div class="stat-pill">Punkte im Schnitt: <strong>${formatPoints(Math.round(st.avgPts * 10) / 10)}</strong> von ${formatPoints(st.max)} (${Math.round(st.avgPts / st.max * 100)} %)</div>
      ${st.afb.map(a => `<div class="stat-pill">AFB ${a.afb}: <strong>${Math.round(a.rate * 100)} %</strong></div>`).join('')}
    </div>
    ${approvalBox}
    <h3 class="ex-h">Notenspiegel</h3>
    ${forPrint ? '' : `<div class="ex-bars">${bars}</div>`}
    ${dtable}
    <h3 class="ex-h">Aufgaben</h3>
    <table class="ex-task-table"><tr><th>Nr.</th><th>Aufgabe</th><th>AFB</th><th>max.</th><th>Ø Punkte</th><th>Lösungsquote</th></tr>${taskRows}</table>
    ${hard.length ? `<p class="hint">Schwierig (unter 50 % gelöst): ${hard.map(t => `A${escapeHtml(t.n)} ${escapeHtml(t.title)}`).join(', ')}. Das lohnt sich bei der Besprechung und beim Üben vor der nächsten Arbeit.</p>` : ''}
    ${forPrint ? '' : '<div class="ex-corr-actions"><button type="button" class="btn btn-sm" onclick="printExamStats()">🖨️ Auswertung drucken (ohne Namen)</button></div>'}`;
}

function exPrintFrame(title, body, css) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const w = frame.contentWindow;
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${css}</style></head><body>${body}</body></html>`);
  w.document.close();
  setTimeout(() => { w.focus(); w.print(); setTimeout(() => frame.remove(), 1000); }, 200);
}

const EX_STATS_CSS = `${EX_COMPANION_CSS}
.ex-stat-pills{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px} .stat-pill{border:1px solid #cbd5e1;border-radius:12px;padding:2px 8px;font-size:9.5pt}
.ex-approval{border:1px solid #86efac;background:#f0fdf4;padding:6px 8px;margin:6px 0} .ex-approval-bad{border-color:#fca5a5;background:#fef2f2}
.ex-h{font-size:11pt;color:#08606f;margin:12px 0 4px} table.ex-dist td,table.ex-dist th{text-align:center}
.ex-rate{display:inline-block;width:60px;height:7px;background:#e2e8f0;vertical-align:middle} .ex-rate div{height:7px;background:#0c7f92}
.ex-flag-bad{color:#b91c1c;font-weight:bold;margin-left:4px} .ex-flag-ok{color:#15803d;margin-left:4px} .hint{font-size:9.5pt;color:#475569} .r{text-align:right}`;

function printExamStats() {
  const ctx = exCorrCtx();
  if (!ctx) return;
  const { course, ass } = ctx;
  const school = schoolInfo().name;
  const body = `<h1>Auswertung: ${escapeHtml(ass.title)}</h1>
    <p>${school ? `${escapeHtml(school)} · ` : ''}${escapeHtml(course.name)}${ass.date ? ` · geschrieben am ${escapeHtml(formatGermanDate(ass.date))}` : ''} · ${formatPoints(ass.maxPoints)} Punkte · ${ass.gradeKey ? 'Notenschlüssel der Arbeit' : 'lineare Umrechnung'}</p>
    ${exStatsHtml(course, ass, true)}
    <p class="small">Ohne Namen. Erstellt mit Teacher’s Pet am ${escapeHtml(formatGermanDate(toISODate(new Date())))}.</p>
    <p style="margin-top:30px">Kenntnis genommen / genehmigt: ______________________________ &nbsp; Datum: ____________</p>`;
  exPrintFrame(`Auswertung ${ass.title}`, body, EX_STATS_CSS);
}

/* ---------- Rückmeldebogen pro Kind ---------- */

function exSheetsTabHtml(course, ass) {
  const done = exStudentsSorted(course).filter(stu => exGradeOf(stu, course, ass) !== null);
  return `<p class="hint" style="margin-top:0;">Ein Blatt pro Kind mit Punkten je Aufgabe, Note, was schon gut klappt und woran es arbeiten sollte (aus den Lösungsquoten),
      Platz für deine Bemerkung und die Unterschrift der Eltern. Wird nur hier im Browser gedruckt.</p>
    <label class="ex-opt-row"><input type="checkbox" id="exSheetAfb" ${ass.tasks.some(t => t.afb) ? '' : 'disabled'} /> Anforderungsbereiche zeigen</label>
    <label class="ex-opt-row"><input type="checkbox" id="exSheetKey" checked /> Notenschlüssel zeigen</label>
    <label class="ex-opt-row"><input type="checkbox" id="exSheetSign" checked /> Zeile für die Unterschrift der Eltern</label>
    <div class="ex-sheet-list">${done.map(stu => `<label><input type="checkbox" class="ex-sheet-cb" value="${stu.id}" checked /> ${escapeHtml(formatDisplayName(stu.name))} <small>${exFmtGrade(exGradeOf(stu, course, ass), course.scale)}</small></label>`).join('') || '<span class="hint">Noch keine Ergebnisse eingetragen.</span>'}</div>
    <div class="ex-corr-actions"><button type="button" class="btn btn-primary btn-sm" onclick="printExamFeedbackSheets()" ${done.length ? '' : 'disabled'}>🖨️ Rückmeldebögen drucken</button></div>`;
}

function exFeedbackSheetHtml(course, ass, stu, opts) {
  const tp = exTaskPoints(stu, ass);
  const g = exGradeOf(stu, course, ass);
  const sum = tp.some(v => v !== null) ? tp.reduce((s, v) => s + (v || 0), 0) : parseFloat(String(stu.grades[ass.id] ?? '').replace(',', '.'));
  const label = (t) => t.comp || t.title;
  const good = ass.tasks.filter((t, i) => tp[i] !== null && t.max && tp[i] / t.max >= 0.8).map(label);
  const work = ass.tasks.filter((t, i) => tp[i] !== null && t.max && tp[i] / t.max < 0.5).map(label);
  const rows = ass.tasks.map((t, i) => `<tr><td>${escapeHtml(t.n)}</td><td>${escapeHtml(t.title)}</td>${opts.afb ? `<td>${escapeHtml(t.afb || '')}</td>` : ''}<td class="r">${tp[i] === null ? '' : formatPoints(tp[i])}</td><td class="r">${formatPoints(t.max)}</td></tr>`).join('');
  let key = '';
  if (opts.key && ass.gradeKey && Array.isArray(ass.gradeKey.thresholds)) {
    const t = ass.gradeKey.thresholds;
    const grades = t.length === 15 ? t.map((_, i) => String(15 - i)) : ['1', '2', '3', '4', '5'];
    key = `<p class="small">Notenschlüssel: ${grades.map((gr, i) => `${gr} ab ${formatPoints(gradeKeyMinPoints(t[i], ass.maxPoints))} P.`).join(' · ')}</p>`;
  }
  const school = schoolInfo();
  return `<section class="fb">
    <div class="fb-head">${school.logo ? `<img src="${school.logo}" alt="" style="height:36px">` : ''}<div><div class="small">${escapeHtml(school.name || '')}</div><h1>Rückmeldung zur Klassenarbeit</h1></div></div>
    <table class="meta"><tr><th>Name</th><td>${escapeHtml(stu.name)}</td></tr><tr><th>Kurs</th><td>${escapeHtml(course.name)}</td></tr>
      <tr><th>Arbeit</th><td>${escapeHtml(ass.title)}${ass.date ? ` vom ${escapeHtml(formatGermanDate(ass.date))}` : ''}</td></tr></table>
    <table class="grid"><tr><th>Nr.</th><th>Aufgabe</th>${opts.afb ? '<th>AFB</th>' : ''}<th>Punkte</th><th>von</th></tr>${rows}
      <tr class="sum"><td></td><td>Gesamt</td>${opts.afb ? '<td></td>' : ''}<td class="r">${isNaN(sum) ? '' : formatPoints(sum)}</td><td class="r">${formatPoints(ass.maxPoints)}</td></tr></table>
    <p class="fb-grade">${course.scale === '1-6' ? 'Note' : 'Notenpunkte'}: <strong>${exFmtGrade(g, course.scale)}</strong></p>
    ${key}
    ${good.length ? `<p><b>Das klappt schon gut:</b> ${escapeHtml(good.join('; '))}</p>` : ''}
    ${work.length ? `<p><b>Daran solltest du noch arbeiten:</b> ${escapeHtml(work.join('; '))}</p>` : ''}
    <p><b>Bemerkung:</b></p><div class="fb-lines"><div></div><div></div><div></div></div>
    ${opts.sign ? '<p class="fb-sign">Kenntnis genommen: ______________________________ (Unterschrift einer/eines Erziehungsberechtigten)</p>' : ''}
  </section>`;
}

const EX_FEEDBACK_CSS = `${EX_COMPANION_CSS}
section.fb{page-break-after:always;break-after:page} section.fb:last-child{page-break-after:auto;break-after:auto}
.fb-head{display:flex;gap:10px;align-items:center;margin-bottom:6px} .fb-grade{font-size:13pt;margin:10px 0}
.fb-lines div{border-bottom:1px solid #64748b;height:26px} .fb-sign{margin-top:28px}`;

function printExamFeedbackSheets() {
  const ctx = exCorrCtx();
  if (!ctx) return;
  const { course, ass } = ctx;
  const ids = Array.from(document.querySelectorAll('.ex-sheet-cb:checked')).map(cb => cb.value);
  const opts = { afb: !!document.getElementById('exSheetAfb')?.checked, key: !!document.getElementById('exSheetKey')?.checked, sign: !!document.getElementById('exSheetSign')?.checked };
  const list = exStudentsSorted(course).filter(s => ids.includes(s.id) && exGradeOf(s, course, ass) !== null);
  if (!list.length) return showToast('Bitte mindestens ein Kind mit Ergebnis auswählen.');
  exPrintFrame(`Rückmeldung ${ass.title}`, list.map(stu => exFeedbackSheetHtml(course, ass, stu, opts)).join(''), EX_FEEDBACK_CSS);
}
