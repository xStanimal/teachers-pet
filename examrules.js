/* =========================================================
   KLASSENARBEITSVORGABEN (Regelwerk je Jahrgang)
   Was eine Klassenarbeit erfüllen muss: Zahl der Aufgaben, Verteilung der Anforderungsbereiche
   (sichtbar auf dem Blatt oder nur intern), Pflichtteile, Hilfsmittel, Genehmigungsgrenze, weitere Vorgaben.
   Liegt an einer Zeile der Fachschaftsvorlage (fsTemplate.exams[].rules) oder im Klassenprofil
   (course.profile.exams.rules). Verknüpfte Kurse bekommen die Regeln der Vorlage (fsApplyToCourse).
   Quellen (Fachschaftsbeschluss, Erlass, Kerncurriculum) lassen sich per Foto oder PDF einlesen:
   Die KI schlägt die Regeln vor, die Lehrkraft prüft sie im Formular und speichert.
   Wird vor app.js geladen, nutzt dessen Funktionen erst zur Laufzeit.
   ========================================================= */

const ER_AFB_SHOW = {
  auto: 'automatisch (sichtbar ab Oberstufe)',
  on: 'immer sichtbar',
  off: 'nur intern (nicht auf dem Blatt)'
};
const ER_DEFAULT_APPROVAL = 33;     // mehr als ein Drittel unter „ausreichend“ → Genehmigung durch die Schulleitung (übliche Regel)
const ER_MAX_PHOTOS = 4;

/* Lesbare Standardwerte, wenn nichts festgelegt ist (bewusst vorsichtig, steht als „Standard“ in der Anzeige) */
function erDefaults(grade, courseType) {
  const g = parseInt(grade, 10) || 0;
  const upper = g >= 11 || /Grundkurs|Leistungskurs/.test(courseType || '');
  return {
    tasksMin: upper ? 2 : 4,
    tasksMax: upper ? 4 : 7,
    afb: upper ? { I: 30, II: 40, III: 30 } : { I: 40, II: 40, III: 20 },
    upper
  };
}

function erInt(v, min, max) {
  const n = parseInt(v, 10);
  return isNaN(n) ? 0 : Math.min(max, Math.max(min, n));
}

function normalizeExamRules(r) {
  r = r && typeof r === 'object' ? r : {};
  const afbIn = r.afb && typeof r.afb === 'object' ? r.afb : {};
  let afb = { I: erInt(afbIn.I, 0, 100), II: erInt(afbIn.II, 0, 100), III: erInt(afbIn.III, 0, 100) };
  if (afb.I + afb.II + afb.III === 0) afb = null;
  const parts = (Array.isArray(r.parts) ? r.parts : String(r.parts || '').split(/\n+/))
    .map(s => String(s || '').trim().slice(0, 140)).filter(Boolean).slice(0, 12);
  let tasksMin = erInt(r.tasksMin, 0, 30), tasksMax = erInt(r.tasksMax, 0, 30);
  if (tasksMin && tasksMax && tasksMin > tasksMax) [tasksMin, tasksMax] = [tasksMax, tasksMin];
  return {
    tasksMin,
    tasksMax,
    afb,
    afbShow: ER_AFB_SHOW[r.afbShow] ? r.afbShow : 'auto',
    parts,
    aids: String(r.aids || '').trim().slice(0, 300),
    approval: erInt(r.approval, 0, 100),
    notes: String(r.notes || '').trim().slice(0, 1500),
    source: String(r.source || '').trim().slice(0, 160),
    origin: ['ai', 'upload', 'manual'].includes(r.origin) ? r.origin : ''
  };
}

function erHasContent(r) {
  r = normalizeExamRules(r);
  return !!(r.tasksMin || r.tasksMax || r.afb || r.afbShow !== 'auto' || r.parts.length || r.aids || r.approval || r.notes || r.source);
}

/* Gültige Regeln eines Kurses: Vorlage (Zeile des Jahrgangs) vor Profil, ergänzt um Standardwerte */
function courseExamRules(course) {
  const p = courseProfile(course);
  const t = typeof fsCourseTemplate === 'function' ? fsCourseTemplate(course) : null;
  const row = t ? fsExamRow(t, p.grade) : null;
  let raw = null, from = 'default';
  if (row && erHasContent(row.rules)) { raw = row.rules; from = 'template'; }
  else if (erHasContent(p.exams.rules)) { raw = p.exams.rules; from = 'profile'; }
  const r = normalizeExamRules(raw);
  const d = erDefaults(p.grade, p.courseType);
  const afbVisible = r.afbShow === 'on' || (r.afbShow === 'auto' && d.upper);
  return {
    rules: r,
    from,
    template: from === 'template' ? t : null,
    tasksMin: r.tasksMin || d.tasksMin,
    tasksMax: r.tasksMax || d.tasksMax,
    afb: r.afb || d.afb,
    afbDefault: !r.afb,
    afbVisible,
    approval: r.approval || ER_DEFAULT_APPROVAL,
    minutes: p.exams.minutes || 0,
    grade: p.grade,
    upper: d.upper
  };
}

/* Für den Prompt der Klassenarbeit (Nutzertext, wird also mit gefiltert) */
function erPromptLines(course) {
  if (!course) return '';
  const e = courseExamRules(course);
  const r = e.rules;
  const lines = [];
  lines.push(`Anzahl der Aufgaben: ${e.tasksMin === e.tasksMax ? e.tasksMin : `${e.tasksMin} bis ${e.tasksMax}`}${r.tasksMin || r.tasksMax ? '' : ' (Richtwert)'}`);
  lines.push(`Anforderungsbereiche (Anteil an den Punkten): AFB I ${e.afb.I} %, AFB II ${e.afb.II} %, AFB III ${e.afb.III} %${e.afbDefault ? ' (Richtwert)' : ''}. ` +
    (e.afbVisible ? 'Die Anforderungsbereiche stehen sichtbar an jeder Aufgabe.' : 'Die Anforderungsbereiche sind nur intern: Ordne jede Aufgabe zu, aber schreibe "AFB" nicht in Label, Aufgabentext oder Lösung für die Schüler.'));
  if (r.parts.length) lines.push(`Pflichtteile (müssen enthalten sein): ${r.parts.join('; ')}`);
  if (r.aids) lines.push(`Erlaubte Hilfsmittel: ${r.aids}`);
  if (r.notes) lines.push(`Weitere Vorgaben: ${r.notes.replace(/\s*\n+\s*/g, '; ')}`);
  const src = e.from === 'template' ? `Fachschaftsvorlage „${fsTemplateTitle(e.template)}“` : (e.from === 'profile' ? 'Klassenprofil' : 'Standardwerte der App');
  return `KLASSENARBEITSVORGABEN (aus ${src}${r.source ? `, Quelle: ${r.source}` : ''}; verbindlich einhalten):\n${lines.map(l => `- ${l}`).join('\n')}\n`;
}

/* Kurzfassung für Karten und Hinweise */
function erSummary(r) {
  r = normalizeExamRules(r);
  const bits = [];
  if (r.tasksMin || r.tasksMax) bits.push(`${r.tasksMin && r.tasksMax && r.tasksMin !== r.tasksMax ? `${r.tasksMin}–${r.tasksMax}` : (r.tasksMax || r.tasksMin)} Aufgaben`);
  if (r.afb) bits.push(`AFB ${r.afb.I}/${r.afb.II}/${r.afb.III}${r.afbShow === 'off' ? ' intern' : (r.afbShow === 'on' ? ' sichtbar' : '')}`);
  else if (r.afbShow !== 'auto') bits.push(r.afbShow === 'on' ? 'AFB sichtbar' : 'AFB intern');
  if (r.parts.length) bits.push(`Pflicht: ${r.parts.join(', ')}`);
  if (r.aids) bits.push(`Hilfsmittel: ${r.aids}`);
  if (r.approval) bits.push(`Genehmigung ab ${r.approval} % unter 4`);
  return bits.join(' · ');
}

/* ---------- Formular (Kurs-Dialog und Fachschaftsvorlage) ---------- */

/* key = 'cp' (Kurs-Dialog) oder 'fs-<Zeile>' (Vorlage). locked = nur anzeigen (kommt aus der Vorlage). */
function erFormHtml(rules, key, opts = {}) {
  const r = normalizeExamRules(rules);
  const d = erDefaults(opts.grade, opts.courseType);
  const dis = opts.locked ? 'disabled' : '';
  const afbSum = r.afb ? r.afb.I + r.afb.II + r.afb.III : 0;
  const showOpts = Object.keys(ER_AFB_SHOW).map(k => `<option value="${k}" ${k === r.afbShow ? 'selected' : ''}>${escapeHtml(ER_AFB_SHOW[k])}</option>`).join('');
  return `
    <div class="er-form" data-er-key="${key}">
      ${r.origin === 'ai' || r.origin === 'upload' ? `<div class="er-origin">✨ Von der KI aus ${r.source ? `„${escapeHtml(r.source)}“` : 'deinem Dokument'} vorgeschlagen. Bitte prüfen und speichern.</div>` : ''}
      <div class="er-grid">
        <label>Aufgaben <span class="er-inline"><input type="number" class="form-control" data-er="tasksMin" min="1" max="30" value="${r.tasksMin || ''}" placeholder="${d.tasksMin}" ${dis} /> bis
          <input type="number" class="form-control" data-er="tasksMax" min="1" max="30" value="${r.tasksMax || ''}" placeholder="${d.tasksMax}" ${dis} /></span></label>
        <label>Anforderungsbereiche in % <span class="er-inline">I <input type="number" class="form-control" data-er="afbI" min="0" max="100" step="5" value="${r.afb ? r.afb.I : ''}" placeholder="${d.afb.I}" ${dis} />
          II <input type="number" class="form-control" data-er="afbII" min="0" max="100" step="5" value="${r.afb ? r.afb.II : ''}" placeholder="${d.afb.II}" ${dis} />
          III <input type="number" class="form-control" data-er="afbIII" min="0" max="100" step="5" value="${r.afb ? r.afb.III : ''}" placeholder="${d.afb.III}" ${dis} /></span>
          ${afbSum && afbSum !== 100 ? `<span class="er-warn">Summe ${afbSum} % statt 100 %</span>` : ''}</label>
        <label>Anforderungsbereiche auf dem Blatt <select class="form-control" data-er="afbShow" ${dis}>${showOpts}</select></label>
        <label>Genehmigungsgrenze <span class="er-inline">mehr als <input type="number" class="form-control" data-er="approval" min="1" max="100" value="${r.approval || ''}" placeholder="${ER_DEFAULT_APPROVAL}" ${dis} /> % unter ausreichend</span></label>
      </div>
      <label>Pflichtteile (einer pro Zeile)
        <textarea class="form-control" rows="2" data-er="parts" placeholder="z. B. Schreibaufgabe (Writing)&#10;Wortschatz und Grammatik im Kontext" ${dis}>${escapeHtml(r.parts.join('\n'))}</textarea></label>
      <div class="er-grid">
        <label>Hilfsmittel <input type="text" class="form-control" data-er="aids" maxlength="300" value="${escapeHtml(r.aids)}" placeholder="z. B. keine; ab Jg. 9 einsprachiges Wörterbuch" ${dis} /></label>
        <label>Quelle <input type="text" class="form-control" data-er="source" maxlength="160" value="${escapeHtml(r.source)}" placeholder="z. B. Fachkonferenz 03/2026, Leistungsbewertungskonzept" ${dis} /></label>
      </div>
      <label>Weitere Vorgaben
        <textarea class="form-control" rows="2" data-er="notes" maxlength="1500" placeholder="z. B. Operatoren aus der Liste der Fachschaft, Bewertung der Sprachrichtigkeit getrennt ausweisen" ${dis}>${escapeHtml(r.notes)}</textarea></label>
      <input type="hidden" data-er="origin" value="${escapeHtml(r.origin)}" />
      ${opts.locked ? '' : `
      <div class="er-read">
        <strong>📥 Aus einem Dokument einlesen</strong> <span class="hint">Fachschaftsbeschluss, Leistungsbewertungskonzept, Erlass oder Kerncurriculum. Die KI schlägt die Werte vor, du prüfst sie.</span>
        <div class="er-read-row">
          <label class="btn btn-xs qt-file-btn">📷 Fotos<input type="file" accept="image/*" multiple onchange="erAddPhotos('${key}', this)" /></label>
          <label class="btn btn-xs qt-file-btn">📄 PDF<input type="file" accept="application/pdf,.pdf" onchange="erReadPdf('${key}', this)" /></label>
          <input type="text" class="form-control er-pages" data-er-pages placeholder="Seiten, z. B. 4-7" title="Seitenbereich im PDF (höchstens ${typeof CU_MAX_PDF_PAGES !== 'undefined' ? CU_MAX_PDF_PAGES : 40} Seiten)" />
          <span class="er-photos" data-er-photos></span>
          <button type="button" class="btn btn-xs btn-purple" data-er-readbtn style="display:none;" onclick="erRunRead('${key}')">🔍 Fotos auslesen</button>
        </div>
        <div class="er-status hint" data-er-status style="display:none;"></div>
      </div>`}
    </div>`;
}

function erFormRoot(key) {
  return document.querySelector(`.er-form[data-er-key="${key}"]`);
}

/* Formular lesen; null, wenn es das Formular nicht gibt */
function erReadForm(root) {
  if (!root) return null;
  const v = (k) => (root.querySelector(`[data-er="${k}"]`)?.value || '').trim();
  const I = v('afbI'), II = v('afbII'), III = v('afbIII');
  return normalizeExamRules({
    tasksMin: v('tasksMin'), tasksMax: v('tasksMax'),
    afb: I || II || III ? { I, II, III } : null,
    afbShow: v('afbShow'), parts: v('parts'), aids: v('aids'), approval: v('approval'),
    notes: v('notes'), source: v('source'), origin: v('origin')
  });
}

/* ---------- Kurs-Dialog ---------- */

let erCourseOwnRules = null;   // eigene Regeln des Kurses (bleiben erhalten, solange die Vorlage sie überdeckt)

function erRenderCourseForm(ownRules) {
  if (ownRules !== undefined) erCourseOwnRules = normalizeExamRules(ownRules);
  const box = document.getElementById('cpExamRulesBody');
  if (!box) return;
  const t = typeof cpFsSelected === 'function' ? cpFsSelected() : null;
  const grade = cpVal('cpGradeInput');
  const row = t ? fsExamRow(t, grade) : null;
  const locked = !!(row && erHasContent(row.rules));
  const cur = erFormRoot('cp');
  if (cur && !cur.querySelector('[data-er="tasksMin"]').disabled) erCourseOwnRules = erReadForm(cur);
  box.innerHTML = (locked ? `<div class="hint">🔒 Kommt aus „${escapeHtml(fsTemplateTitle(t))}“ (Jg. ${row.from === row.to ? row.from : `${row.from}–${row.to}`}). Ändern in der Vorlage.</div>` : '') +
    erFormHtml(locked ? row.rules : erCourseOwnRules, 'cp', { locked, grade, courseType: cpVal('cpCourseTypeInput') });
  erUpdateCourseSummary(locked ? row.rules : erCourseOwnRules);
}

function erUpdateCourseSummary(rules) {
  const el = document.getElementById('cpExamRulesSummary');
  if (!el) return;
  const s = erSummary(rules);
  el.textContent = s ? `: ${s}` : ': noch nichts festgelegt, die App nimmt übliche Standardwerte';
}

/* Für saveCourse: Regeln, die der Kurs selbst speichert (bei gesperrtem Formular die eigenen von vorher) */
function erCourseFormRules() {
  const root = erFormRoot('cp');
  if (!root) return erCourseOwnRules || normalizeExamRules(null);
  const locked = root.querySelector('[data-er="tasksMin"]').disabled;
  return locked ? (erCourseOwnRules || normalizeExamRules(null)) : erReadForm(root);
}

/* ---------- Auslesen aus Fotos oder PDF ---------- */

const ER_READ_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean', description: 'true, wenn das Dokument Vorgaben für Klassenarbeiten des genannten Jahrgangs enthält.' },
    tasksMin: { type: 'integer', description: 'Mindestzahl der Aufgaben, 0 wenn nicht geregelt.' },
    tasksMax: { type: 'integer', description: 'Höchstzahl der Aufgaben, 0 wenn nicht geregelt.' },
    afbI: { type: 'integer', description: 'Anteil AFB I in Prozent, 0 wenn nicht geregelt.' },
    afbII: { type: 'integer', description: 'Anteil AFB II in Prozent, 0 wenn nicht geregelt.' },
    afbIII: { type: 'integer', description: 'Anteil AFB III in Prozent, 0 wenn nicht geregelt.' },
    afbShow: { type: 'string', enum: ['auto', 'on', 'off'], description: 'on, wenn die Anforderungsbereiche auf dem Aufgabenblatt stehen sollen; off, wenn ausdrücklich nicht; sonst auto.' },
    minutes: { type: 'integer', description: 'Dauer einer Arbeit in Minuten, 0 wenn nicht geregelt.' },
    perTerm: { type: 'integer', description: 'Anzahl der Arbeiten pro Halbjahr, 0 wenn nicht geregelt.' },
    parts: { type: 'array', items: { type: 'string' }, description: 'Verbindliche Teile, z. B. "Schreibaufgabe", "Hörverstehen".' },
    aids: { type: 'string', description: 'Erlaubte Hilfsmittel, sonst leer.' },
    approval: { type: 'integer', description: 'Prozentgrenze nicht ausreichender Arbeiten, ab der die Schulleitung genehmigen muss, 0 wenn nicht geregelt.' },
    otherRules: { type: 'array', items: { type: 'string' }, description: 'Weitere verbindliche Vorgaben, knapp.' },
    source: { type: 'string', description: 'Name des Dokuments, soweit erkennbar.' },
    notes: { type: 'string', description: 'Unsicherheiten, unleserliche Stellen, sonst leer.' }
  },
  required: ['found', 'tasksMin', 'tasksMax', 'afbI', 'afbII', 'afbIII', 'afbShow', 'minutes', 'perTerm', 'parts', 'aids', 'approval', 'otherRules', 'source', 'notes']
};

const erPhotos = {};   // key → [{ b64, name }] nur im Speicher

function erStatus(key, msg) {
  const el = erFormRoot(key)?.querySelector('[data-er-status]');
  if (el) { el.textContent = msg; el.style.display = msg ? 'block' : 'none'; }
}

function erRenderPhotos(key) {
  const root = erFormRoot(key);
  if (!root) return;
  const list = erPhotos[key] || [];
  const box = root.querySelector('[data-er-photos]');
  box.innerHTML = list.map((p, i) => `<span class="er-photo">📷 ${i + 1}<button type="button" onclick="erRemovePhoto('${key}', ${i})" title="Foto entfernen">✕</button></span>`).join('');
  const btn = root.querySelector('[data-er-readbtn]');
  btn.style.display = list.length ? '' : 'none';
  btn.textContent = list.length > 1 ? `🔍 ${list.length} Fotos auslesen` : '🔍 Foto auslesen';
}

async function erAddPhotos(key, input) {
  const files = Array.from(input.files || []).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  input.value = '';
  const list = erPhotos[key] = erPhotos[key] || [];
  for (const file of files.slice(0, Math.max(0, ER_MAX_PHOTOS - list.length))) {
    try { list.push({ b64: await resizeImageToBase64(file, 2000, 0.85), name: file.name || 'Foto' }); }
    catch (e) { showToast(`„${file.name}“ ließ sich nicht öffnen. Bitte als JPG oder PNG versuchen.`); }
  }
  if (files.length > list.length) showToast(`Höchstens ${ER_MAX_PHOTOS} Fotos auf einmal.`);
  erRenderPhotos(key);
}

function erRemovePhoto(key, i) {
  (erPhotos[key] || []).splice(i, 1);
  erRenderPhotos(key);
}

async function erReadPdf(key, input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const pages = erFormRoot(key)?.querySelector('[data-er-pages]')?.value || '';
  try {
    const pdf = await cuPdfText(file, pages);
    if (pdf.text.replace(/---.*?---|\s/g, '').length < 40) throw new Error('Im PDF steht kaum Text (vermutlich ein Scan). Bitte die Seiten fotografieren.');
    await erRunRead(key, { pdfText: pdf.text, label: `${file.name}, ${pdf.pages} von ${pdf.total} Seiten` });
  } catch (err) {
    erStatus(key, '❌ ' + (err.message || err));
  }
}

/* Zusammenhang (Fach, Jahrgang) für den Auslese-Auftrag. Keine Namen. */
function erReadContext(key) {
  if (key === 'cp') {
    return { subject: cpVal('cpSubjectInput'), grade: cpVal('cpGradeInput'), school: cpVal('cpSchoolTypeInput'), land: cpStateName(cpVal('cpStateInput')) };
  }
  const i = Number(key.slice(3));
  const row = typeof fsDraft !== 'undefined' && fsDraft ? fsDraft.exams[i] : null;
  return { subject: fsDraft ? fsDraft.subject : '', grade: row ? (row.from === row.to ? String(row.from) : `${row.from} bis ${row.to}`) : '', school: '', land: '' };
}

function erReadInstruction() {
  return `Du liest Vorgaben für Klassenarbeiten (schriftliche Leistungsnachweise) aus einem Dokument einer deutschen Schule aus: Fachschaftsbeschluss, Leistungsbewertungskonzept, Erlass, Verordnung oder Kerncurriculum. Eine Lehrkraft prüft das Ergebnis danach im Formular.

REGELN
- Gib nur wieder, was wirklich im Dokument steht. Erfinde nichts und ergänze nichts aus deinem Wissen. Was nicht geregelt ist, setzt du auf 0 bzw. leer.
- Nimm die Vorgaben für das genannte Fach und den genannten Jahrgang (bzw. die Stufe, die ihn enthält). Gilt eine Vorgabe für alle Jahrgänge, nimm sie auch.
- Anforderungsbereiche: nur, wenn Anteile genannt sind. Stehen Spannen da (z. B. "AFB II 40–50 %"), nimm die Mitte. Die drei Werte ergeben zusammen 100.
- parts: verbindliche Teile oder Aufgabenarten, knapp (z. B. "Schreibaufgabe", "Hörverstehen", "Sprachmittlung").
- otherRules: weitere verbindliche Vorgaben knapp, je höchstens etwa 25 Wörter (z. B. Gewichtung Inhalt/Sprache, Operatoren, Korrekturzeichen, Rückgabefristen). Höchstens 8.
- approval: nur, wenn eine Grenze für die Genehmigung durch die Schulleitung genannt ist (z. B. "mehr als ein Drittel mangelhaft/ungenügend" = 33).
- Unleserliches markierst du mit [?] und erwähnst es in "notes". found ist false, wenn nichts Passendes im Dokument steht.`;
}

async function erRunRead(key, { pdfText, label } = {}) {
  const photos = erPhotos[key] || [];
  if (!pdfText && !photos.length) return showToast('Bitte zuerst Fotos aufnehmen oder ein PDF wählen.');
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  const ctx = erReadContext(key);
  erStatus(key, `⏳ ${aiModelLabel(model)} liest die Vorgaben aus${label ? ` (${label})` : ''}…`);
  const root = erFormRoot(key);
  const btns = root ? root.querySelectorAll('button, input[type=file]') : [];
  btns.forEach(b => { b.disabled = true; });
  try {
    let userText = `Fach: ${ctx.subject || 'unbekannt'}. Jahrgang: ${ctx.grade || 'unbekannt'}.${ctx.school ? ` Schulform: ${ctx.school}.` : ''}${ctx.land ? ` Bundesland: ${ctx.land}.` : ''}\n`;
    userText += `Lies die Vorgaben für Klassenarbeiten aus ${pdfText ? 'diesem Text' : (photos.length > 1 ? `diesen ${photos.length} Fotos (zusammen auswerten)` : 'diesem Foto')} aus.`;
    if (pdfText) userText += `\n\nTEXT AUS DEM PDF:\n${pdfText}`;
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system: erReadInstruction(), userText,
      images: pdfText ? [] : photos.map(p => p.b64), schema: ER_READ_SCHEMA, effort: 'medium',
      timeoutMs: aiProvider(model) === 'anthropic' ? 400000 : 240000, onStatus: (m) => erStatus(key, m), onProgress: (m) => erStatus(key, m)
    });
    const parsed = parseAiJson(text);
    erPhotos[key] = [];
    const filled = erApplyRead(key, parsed);
    erStatus(key, (usedFallback ? `⚠️ Mit dem einfacheren Modell ${aiModelLabel(AI_FALLBACK_MODEL)} ausgelesen, bitte besonders genau prüfen. ` : '') +
      (!parsed.found || !filled ? '⚠️ Im Dokument stehen keine passenden Vorgaben. Du kannst sie auch selbst eintragen.'
        : `✅ ${filled} ${filled === 1 ? 'Angabe' : 'Angaben'} übernommen. Bitte prüfen und dann speichern.`) +
      (parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : ''));
  } catch (err) {
    erStatus(key, '❌ Fehler beim Auslesen: ' + (err.name === 'AbortError' ? 'Zeitüberschreitung, bitte erneut versuchen.' : (err.message || err)));
  } finally {
    btns.forEach(b => { b.disabled = false; });
    erRenderPhotos(key);
  }
}

/* Ergebnis ins Formular schreiben (nur gefundene Werte, Vorhandenes bleibt sonst stehen). Gibt die Zahl der Angaben zurück. */
function erApplyRead(key, x) {
  const root = erFormRoot(key);
  if (!root || !x) return 0;
  let n = 0;
  const set = (k, v) => { const el = root.querySelector(`[data-er="${k}"]`); if (el && v !== '' && v !== null && v !== undefined) { el.value = v; n++; } };
  const pos = (v, max) => { const i = erInt(v, 0, max); return i > 0 ? i : ''; };
  set('tasksMin', pos(x.tasksMin, 30));
  set('tasksMax', pos(x.tasksMax, 30));
  const I = erInt(x.afbI, 0, 100), II = erInt(x.afbII, 0, 100), III = erInt(x.afbIII, 0, 100);
  if (I + II + III > 0) { set('afbI', I); set('afbII', II); set('afbIII', III); n -= 2; }
  if (x.afbShow && x.afbShow !== 'auto') set('afbShow', x.afbShow);
  const parts = (Array.isArray(x.parts) ? x.parts : []).map(s => String(s || '').trim()).filter(Boolean);
  if (parts.length) set('parts', parts.join('\n'));
  set('aids', String(x.aids || '').trim());
  set('approval', pos(x.approval, 100));
  const other = (Array.isArray(x.otherRules) ? x.otherRules : []).map(s => String(s || '').trim()).filter(Boolean).slice(0, 8);
  if (other.length) {
    const el = root.querySelector('[data-er="notes"]');
    const old = el.value.trim();
    el.value = [old, ...other.filter(o => !old.includes(o))].filter(Boolean).join('\n').slice(0, 1500);
    n++;
  }
  if (String(x.source || '').trim()) set('source', String(x.source).trim().slice(0, 160));
  if (n) root.querySelector('[data-er="origin"]').value = 'upload';
  // Dauer und Anzahl stehen im Kurs bzw. in der Vorlagenzeile selbst
  if (key === 'cp') {
    const m = erInt(x.minutes, 0, 400), c = erInt(x.perTerm, 0, 8);
    const mIn = document.getElementById('cpExamMinutesInput'), cIn = document.getElementById('cpExamCountInput');
    if (m && mIn && !mIn.disabled) { mIn.value = m; n++; }
    if (c && cIn && !cIn.disabled) { cIn.value = c; n++; }
  } else if (typeof fsDraft !== 'undefined' && fsDraft) {
    const row = fsDraft.exams[Number(key.slice(3))];
    const tr = document.querySelector(`#fsSection tr[data-fs-row="${key.slice(3)}"]`);
    const m = erInt(x.minutes, 0, 400), c = erInt(x.perTerm, 0, 8);
    if (row && tr) {
      if (m) { tr.querySelector('[data-k="minutes"]').value = m; n++; }
      if (c) { tr.querySelector('[data-k="perTerm"]').value = c; n++; }
    }
  }
  return Math.max(n, 0);
}
