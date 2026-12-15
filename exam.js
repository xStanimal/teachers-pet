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
    afb: b.dataset.afb || ''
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
