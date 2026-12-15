/* =========================================================
   KLASSENPROFIL
   Pro Kurs in course.profile: Bundesland, Schulform, Jahrgang, Fach, Kursart, Lehrwerk, Notenschlüssel,
   Klassenarbeits-Vorgaben und Lernstand. Fließt über courseProfilePromptText in jeden KI-Prompt, damit
   Material, Tests und später Klassenarbeiten zum Lehrplan des Bundeslands passen.
   Das Profil liegt im normalen Zustand (lokal + verschlüsselter Cloud-Sync). Es enthält keine Schülerdaten.
   Wird vor app.js geladen, nutzt dessen Funktionen erst zur Laufzeit.
   ========================================================= */

/* Bundesländer mit Namen des Lehrplans und üblichen Schulformen (Stand 2026, ohne Gewähr; „Sonstige“ geht immer) */
const CP_STATES = [
  { id: 'BW', name: 'Baden-Württemberg', plan: 'Bildungsplan', types: ['Grundschule', 'Werkrealschule / Hauptschule', 'Realschule', 'Gemeinschaftsschule', 'Gymnasium', 'SBBZ (Förderschule)', 'Berufliche Schule'] },
  { id: 'BY', name: 'Bayern', plan: 'LehrplanPLUS', types: ['Grundschule', 'Mittelschule', 'Realschule', 'Gymnasium', 'Wirtschaftsschule', 'Förderschule', 'Berufliche Schule (FOS/BOS, Berufsschule)'] },
  { id: 'BE', name: 'Berlin', plan: 'Rahmenlehrplan Berlin-Brandenburg', types: ['Grundschule (Klasse 1–6)', 'Integrierte Sekundarschule (ISS)', 'Gemeinschaftsschule', 'Gymnasium', 'Förderschule', 'Oberstufenzentrum (OSZ)'] },
  { id: 'BB', name: 'Brandenburg', plan: 'Rahmenlehrplan Berlin-Brandenburg', types: ['Grundschule (Klasse 1–6)', 'Oberschule', 'Gesamtschule', 'Gymnasium', 'Förderschule', 'Oberstufenzentrum (OSZ)'] },
  { id: 'HB', name: 'Bremen', plan: 'Bildungsplan', types: ['Grundschule', 'Oberschule', 'Gymnasium', 'Berufliche Schule'] },
  { id: 'HH', name: 'Hamburg', plan: 'Bildungsplan', types: ['Grundschule', 'Stadtteilschule', 'Gymnasium', 'Sonderschule / ReBBZ', 'Berufliche Schule'] },
  { id: 'HE', name: 'Hessen', plan: 'Kerncurriculum', types: ['Grundschule', 'Hauptschule', 'Realschule', 'Mittelstufenschule', 'Integrierte Gesamtschule (IGS)', 'Kooperative Gesamtschule (KGS)', 'Gymnasium', 'Förderschule', 'Berufliche Schule'] },
  { id: 'MV', name: 'Mecklenburg-Vorpommern', plan: 'Rahmenplan', types: ['Grundschule', 'Regionale Schule', 'Gesamtschule', 'Gymnasium', 'Förderschule', 'Berufliche Schule'] },
  { id: 'NI', name: 'Niedersachsen', plan: 'Kerncurriculum', types: ['Grundschule', 'Hauptschule', 'Realschule', 'Oberschule', 'Integrierte Gesamtschule (IGS)', 'Kooperative Gesamtschule (KGS)', 'Gymnasium', 'Förderschule', 'Berufsbildende Schule (BBS)'] },
  { id: 'NW', name: 'Nordrhein-Westfalen', plan: 'Kernlehrplan', types: ['Grundschule', 'Hauptschule', 'Realschule', 'Sekundarschule', 'Gesamtschule', 'Gymnasium', 'Förderschule', 'Berufskolleg'] },
  { id: 'RP', name: 'Rheinland-Pfalz', plan: 'Lehrplan', types: ['Grundschule', 'Realschule plus', 'Integrierte Gesamtschule (IGS)', 'Gymnasium', 'Förderschule', 'Berufsbildende Schule (BBS)'] },
  { id: 'SL', name: 'Saarland', plan: 'Lehrplan', types: ['Grundschule', 'Gemeinschaftsschule', 'Gymnasium', 'Förderschule', 'Berufliche Schule'] },
  { id: 'SN', name: 'Sachsen', plan: 'Lehrplan', types: ['Grundschule', 'Oberschule', 'Gemeinschaftsschule', 'Gymnasium', 'Förderschule', 'Berufliche Schule'] },
  { id: 'ST', name: 'Sachsen-Anhalt', plan: 'Fachlehrplan', types: ['Grundschule', 'Sekundarschule', 'Gemeinschaftsschule', 'Gesamtschule', 'Gymnasium', 'Förderschule', 'Berufsbildende Schule'] },
  { id: 'SH', name: 'Schleswig-Holstein', plan: 'Fachanforderungen', types: ['Grundschule', 'Gemeinschaftsschule', 'Gymnasium', 'Förderzentrum', 'Berufsbildende Schule'] },
  { id: 'TH', name: 'Thüringen', plan: 'Lehrplan', types: ['Grundschule', 'Regelschule', 'Gemeinschaftsschule', 'Gesamtschule', 'Gymnasium', 'Förderschule', 'Berufsbildende Schule'] }
];
const CP_TYPES_ANY = ['Grundschule', 'Hauptschule / Mittelschule', 'Realschule', 'Oberschule', 'Sekundarschule', 'Gemeinschaftsschule', 'Gesamtschule', 'Gymnasium', 'Förderschule', 'Berufliche Schule'];
const CP_TYPE_OTHER = 'Sonstige';

const CP_COURSE_TYPES = [
  { id: '', label: 'Klasse (ohne Kursart)' },
  { id: 'G-Kurs', label: 'G-Kurs (Grundniveau)' },
  { id: 'E-Kurs', label: 'E-Kurs (Erweiterungsniveau)' },
  { id: 'Grundkurs', label: 'Grundkurs (Oberstufe)' },
  { id: 'Leistungskurs', label: 'Leistungskurs (Oberstufe)' },
  { id: 'Wahlpflichtkurs', label: 'Wahlpflichtkurs' },
  { id: 'Förderkurs', label: 'Förderkurs' },
  { id: 'AG', label: 'AG / Projekt' }
];

const CP_SUBJECTS = ['Deutsch', 'Englisch', 'Mathematik', 'Biologie', 'Chemie', 'Physik', 'Erdkunde', 'Geschichte',
  'Politik/Wirtschaft', 'Sozialwissenschaften', 'Gesellschaftslehre', 'Naturwissenschaften', 'Sachunterricht', 'Religion', 'Ethik',
  'Philosophie', 'Musik', 'Kunst', 'Sport', 'Informatik', 'Technik', 'Französisch', 'Spanisch', 'Latein', 'Darstellendes Spiel'];

/* Schnellbausteine für den Lernstand (nur Aussagen über die Lerngruppe, nie über einzelne Kinder) */
const CP_LEARNING_CHIPS = ['leistungsstark', 'eher leistungsschwach', 'sehr heterogen', 'viele schwache Leser', 'viele DaZ-Kinder',
  'Inklusion / Förderbedarf in der Klasse', 'LRS in der Klasse', 'unruhig, braucht klare Struktur', 'wenig Vorwissen', 'arbeitet gern kooperativ'];

/* Pflichtangaben, ohne die die App das Profil als unvollständig meldet */
const CP_REQUIRED = [
  { key: 'state', label: 'Bundesland' },
  { key: 'schoolType', label: 'Schulform' },
  { key: 'grade', label: 'Jahrgang' },
  { key: 'subject', label: 'Fach' }
];

let editingCourseId = null;   // null = neuer Kurs

function normalizeCourseProfile(p) {
  p = p && typeof p === 'object' ? p : {};
  const exams = p.exams && typeof p.exams === 'object' ? p.exams : {};
  const custom = Array.isArray(p.gradeKeyCustom) && p.gradeKeyCustom.length === 5 ? p.gradeKeyCustom.map(Number) : null;
  return {
    state: CP_STATES.some(s => s.id === p.state) ? p.state : '',
    schoolType: String(p.schoolType || ''),
    grade: String(p.grade || ''),
    subject: String(p.subject || ''),
    courseType: CP_COURSE_TYPES.some(t => t.id === p.courseType) ? p.courseType : '',
    bilingual: !!p.bilingual,
    textbook: String(p.textbook || ''),
    gradeKey: String(p.gradeKey || ''),
    gradeKeyCustom: custom,
    exams: { perTerm: Number(exams.perTerm) || 0, minutes: Number(exams.minutes) || 0, rules: normalizeExamRules(exams.rules) },
    learning: String(p.learning || ''),
    templateId: typeof p.templateId === 'string' ? p.templateId : '',
    updatedAt: Number(p.updatedAt) || 0
  };
}

function courseProfile(course) {
  return normalizeCourseProfile(course && course.profile);
}

function courseProfileMissing(course) {
  const p = courseProfile(course);
  return CP_REQUIRED.filter(r => !p[r.key]).map(r => r.label);
}

function cpStateName(id) {
  const st = CP_STATES.find(s => s.id === id);
  return st ? st.name : '';
}

/* Fach eines Kurses: Profil vor Kursname */
function detectCourseSubject(course) {
  if (!course) return detectSubject('');
  const subj = courseProfile(course).subject;
  if (subj) {
    const s = detectSubject(subj);
    if (s !== WS_DEFAULT_SUBJECT) return s;
  }
  return detectSubject(course.name);
}

/* Blattkopf: Fach aus dem Profil (data-subject-hint), sonst aus dem Text im Kopf */
function wsSubjectFromHeader(el) {
  const hint = el && el.dataset ? el.dataset.subjectHint : '';
  if (hint) {
    const s = detectSubject(hint);
    if (s !== WS_DEFAULT_SUBJECT) return s;
  }
  return detectSubject(el ? el.textContent : '');
}

function setWsHeaderSubjectHint(course) {
  const el = document.getElementById('wsHeaderSubject');
  if (!el) return;
  const subj = course ? courseProfile(course).subject : '';
  if (subj) el.dataset.subjectHint = subj;
  else delete el.dataset.subjectHint;
}

/* Kurzfassung für Anzeige: „Gymnasium · Nordrhein-Westfalen · Jg. 6 · Englisch · Green Line 2“ */
function courseProfileSummary(course) {
  const p = courseProfile(course);
  return [
    p.schoolType,
    cpStateName(p.state),
    p.grade ? `Jg. ${p.grade}` : '',
    p.subject,
    [p.courseType, p.bilingual ? 'bilingual' : ''].filter(Boolean).join(', '),
    p.textbook
  ].filter(Boolean).join(' · ');
}

/* Notenschlüssel des Kurses als Prozentgrenzen (für Kurztests und den KI-Prompt) */
function courseGradeKey(course) {
  const p = courseProfile(course);
  const scale = course && course.scale === '0-15' ? '0-15' : '1-6';
  if (scale === '0-15') return { scale, scheme: 'kmk15', thresholds: QT_SCHEME_15.slice() };
  const scheme = QT_SCHEMES[p.gradeKey] ? p.gradeKey : '';
  if (scheme === 'custom' && p.gradeKeyCustom) return { scale, scheme, thresholds: p.gradeKeyCustom.slice() };
  if (scheme && scheme !== 'custom') return { scale, scheme, thresholds: QT_SCHEMES[scheme].t.slice() };
  return null;
}

/* ---------- Kontext für die KI ---------- */

function courseProfilePromptText(course, type) {
  if (!course) return '';
  const p = courseProfile(course);
  const st = CP_STATES.find(s => s.id === p.state);
  const lines = [];
  if (st) lines.push(`Bundesland: ${st.name}`);
  if (p.schoolType) lines.push(`Schulform: ${p.schoolType}`);
  if (p.grade) lines.push(`Jahrgangsstufe: ${p.grade}`);
  if (p.subject) lines.push(`Fach: ${p.subject}`);
  const kind = [p.courseType, p.bilingual ? 'bilingualer Sachfachunterricht' : ''].filter(Boolean).join(', ');
  if (kind) lines.push(`Kursart: ${kind}`);
  if (course.term) lines.push(`Schuljahr/Halbjahr: ${course.term}`);
  if (p.textbook) lines.push(`Lehrwerk: ${p.textbook}`);
  if (p.learning) lines.push(`Lernstand und Besonderheiten der Lerngruppe: ${p.learning}`);
  const fsLine = fsPromptLine(course);
  if (fsLine) lines.push(fsLine);
  if (type === 'exam' || type === 'test') {
    lines.push(`Notensystem: ${course.scale === '0-15' ? 'Notenpunkte 0–15' : 'Noten 1–6'}`);
    if (type === 'exam' && (p.exams.perTerm || p.exams.minutes)) {
      lines.push(`Klassenarbeiten: ${[p.exams.perTerm ? `${p.exams.perTerm} pro Halbjahr` : '', p.exams.minutes ? `Dauer je ${p.exams.minutes} Minuten` : ''].filter(Boolean).join(', ')}`);
    }
    const key = courseGradeKey(course);
    if (type === 'exam' && key) {
      const fmt = (x) => String(x).replace('.', ',');
      lines.push(key.scale === '0-15'
        ? `Notenschlüssel: ${key.thresholds.map((t, i) => `${15 - i} P. ab ${fmt(t)} %`).join(', ')}, darunter 0 P.`
        : `Notenschlüssel: ${key.thresholds.map((t, i) => `${i + 1} ab ${fmt(t)} %`).join(', ')}, darunter 6`);
    }
  }
  if (!lines.length) return '';
  let t = `KLASSENPROFIL:\n${lines.map(l => `- ${l}`).join('\n')}\n`;
  if (st || p.schoolType || p.grade) {
    const where = [st ? `${st.name} (dort meist „${st.plan}“)` : '', p.schoolType ? `Schulform ${p.schoolType}` : '', p.grade ? `Jahrgang ${p.grade}` : '']
      .filter(Boolean).join(', ');
    t += `LEHRPLANBEZUG: Richte Inhalte, Fachbegriffe, Kompetenzen und Anforderungsniveau am Lehrplan für ${where} und an den KMK-Bildungsstandards aus. ` +
      'Du kennst Lehrpläne nur ungefähr: Bei Unsicherheit verlass dich auf die Stundeninhalte, erfinde keine Lehrplan-Details, Seitenzahlen oder Unit-Inhalte des Lehrwerks und nenne Annahmen kurz im Feld "notes".\n';
  }
  if (type === 'exam') t += erPromptLines(course);
  return t;
}

/* ---------- Anzeige: Hinweis im Notenrechner und Zeile im KI-Assistenten ---------- */

function renderCourseProfileBanner(course) {
  const el = document.getElementById('courseProfileBanner');
  if (!el) return;
  if (!course) { el.style.display = 'none'; return; }
  const missing = courseProfileMissing(course);
  el.style.display = 'flex';
  if (missing.length) {
    el.className = 'cp-banner cp-banner-missing';
    el.innerHTML = `<span>🧭 <strong>Klassenprofil ergänzen:</strong> Für „${escapeHtml(course.name)}“ fehlt noch ${escapeHtml(missing.join(', '))}. ` +
      'Damit richtet die KI Material, Tests und Klassenarbeiten am Lehrplan aus.</span>' +
      `<button class="btn btn-sm btn-primary" onclick="openCourseModal(true, '${course.id}')">Profil ergänzen</button>`;
  } else {
    el.className = 'cp-banner';
    el.innerHTML = `<span>🧭 ${escapeHtml(courseProfileSummary(course))}</span>` +
      `<span class="cp-banner-btns"><button class="btn btn-xs" onclick="openCurriculumModal('${course.id}')">📚 Lehrplan &amp; Stoff</button>` +
      `<button class="btn btn-xs" onclick="openCourseModal(true, '${course.id}')">✏️ Profil</button></span>`;
  }
}

function renderAiCourseProfileLine() {
  const el = document.getElementById('aiCourseProfileLine');
  if (!el) return;
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  if (!course) { el.innerHTML = ''; return; }
  const missing = courseProfileMissing(course);
  el.className = missing.length ? 'ai-profile-line ai-profile-missing' : 'ai-profile-line';
  el.innerHTML = missing.length
    ? `⚠️ Klassenprofil unvollständig (fehlt: ${escapeHtml(missing.join(', '))}). Ohne Profil rät die KI Lehrplan und Niveau. ` +
      `<button type="button" class="btn btn-xs" onclick="openCourseModal(true, '${course.id}')">Profil ergänzen</button>`
    : `🧭 ${escapeHtml(courseProfileSummary(course))} <button type="button" class="btn btn-xs" onclick="openCourseModal(true, '${course.id}')" title="Klassenprofil bearbeiten">✏️</button>` +
      `<button type="button" class="btn btn-xs" onclick="openCurriculumModal('${course.id}')" title="Lehrplan, Lehrwerk und Stoffverteilung">📚</button>`;
}

/* Klassenarbeit gewählt: Dauer aus dem Profil vorschlagen (nur wenn das Feld leer oder automatisch gefüllt ist) */
function applyCourseProfileToAssistant() {
  renderAiCourseProfileLine();
  renderAiExamScope();
  const input = document.getElementById('aiDurationInput');
  const type = document.getElementById('aiPresetType')?.value;
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  if (!input) return;
  const auto = input.dataset.autoFilled || '';
  const isAuto = auto && input.value === auto;
  const minutes = type === 'exam' && course ? courseProfile(course).exams.minutes : 0;
  if (minutes && (!input.value || isAuto)) {
    input.value = String(minutes);
    input.dataset.autoFilled = String(minutes);
  } else if (!minutes && isAuto) {
    input.value = '';
    delete input.dataset.autoFilled;
  }
}

/* ---------- Kurs-Dialog mit Profil ---------- */

function cpVal(id) { return (document.getElementById(id)?.value || '').trim(); }
function cpSet(id, v) { const el = document.getElementById(id); if (el) el.value = v === undefined || v === null ? '' : v; }

/* Aus dem Kursnamen raten (für bestehende Kurse ohne Profil): Fach, Jahrgang, Kursart */
function cpGuessFromName(name) {
  const guess = {};
  const subj = detectSubject(name);
  if (subj !== WS_DEFAULT_SUBJECT) guess.subject = subj.key === 'mathe' ? 'Mathematik' : (subj.key === 'religion' ? '' : subj.name);
  const g = String(name || '').match(/(?:^|[^\p{L}\p{N}])(1[0-3]|[1-9])(?!\d)/u);
  if (g) guess.grade = g[1];
  if (/\bLK\b|leistungskurs/i.test(name)) guess.courseType = 'Leistungskurs';
  else if (/\bGK\b|grundkurs/i.test(name)) guess.courseType = 'Grundkurs';
  else if (/\bE-?Kurs\b/i.test(name)) guess.courseType = 'E-Kurs';
  else if (/\bG-?Kurs\b/i.test(name)) guess.courseType = 'G-Kurs';
  if (/\bbili/i.test(name)) guess.bilingual = true;
  return guess;
}

/* Zuletzt bearbeitetes Profil (Vorlage für Bundesland, Schulform und Bewertung neuer Kurse) */
function cpLatestProfileCourse(exceptId) {
  return state.courses
    .filter(c => c.id !== exceptId && c.profile && (c.profile.state || c.profile.schoolType))
    .sort((a, b) => (Number(b.profile.updatedAt) || 0) - (Number(a.profile.updatedAt) || 0))[0] || null;
}

function renderCpSchoolTypes(selected) {
  const sel = document.getElementById('cpSchoolTypeInput');
  if (!sel) return;
  const st = CP_STATES.find(s => s.id === cpVal('cpStateInput'));
  const cur = selected !== undefined ? selected : sel.value;
  const types = (st ? st.types : CP_TYPES_ANY).slice();
  if (cur && !types.includes(cur) && cur !== CP_TYPE_OTHER) types.push(cur);
  types.push(CP_TYPE_OTHER);
  sel.innerHTML = '<option value="">– bitte wählen –</option>' + types.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
  sel.value = cur || '';
}

/* Anteil schriftlich: nur einstellbar, wenn der Kurs genau die zwei Kategorien schriftlich/mündlich hat */
function cpWrittenCategories(course) {
  const cats = course && Array.isArray(course.categories) ? course.categories : [];
  if (cats.length !== 2) return null;
  const w = cats.find(c => /schriftlich|klassenarbeit|klausur/i.test(c.name));
  const o = cats.find(c => c !== w && /mündlich|muendlich|sonstig|epochal|mitarbeit/i.test(c.name));
  return w && o ? { w, o } : null;
}

function cpUpdateGradeKeyState() {
  const scale = cpVal('courseScaleInput');
  const sel = document.getElementById('cpGradeKeySelect');
  const custom = document.getElementById('cpGradeKeyCustom');
  if (!sel) return;
  const fsTpl = cpFsSelected();
  sel.disabled = scale === '0-15' || !!(fsTpl && fsTpl.gradeKey);
  custom.disabled = sel.disabled;
  document.getElementById('cpGradeKeyHint').textContent = scale === '0-15'
    ? 'Bei 0–15 Notenpunkten gilt der feste 15-Punkte-Schlüssel wie im Kurztest.'
    : 'Wird für Kurztests und Klassenarbeiten dieses Kurses vorgeschlagen.';
  custom.style.display = scale !== '0-15' && sel.value === 'custom' ? 'block' : 'none';
}

function cpLearningParts() {
  return cpVal('cpLearningInput').split(/\s*,\s*/).map(s => s.trim()).filter(Boolean);
}

function cpRenderLearningChips() {
  const box = document.getElementById('cpLearningChips');
  if (!box) return;
  const parts = cpLearningParts().map(s => s.toLowerCase());
  box.innerHTML = CP_LEARNING_CHIPS.map(c =>
    `<button type="button" class="cp-chip ${parts.includes(c.toLowerCase()) ? 'on' : ''}" onclick="toggleLearningChip(this)">${escapeHtml(c)}</button>`
  ).join('');
}

function toggleLearningChip(btn) {
  const chip = btn.textContent.trim().toLowerCase();
  let parts = cpLearningParts();
  if (parts.some(p => p.toLowerCase() === chip)) parts = parts.filter(p => p.toLowerCase() !== chip);
  else parts.push(btn.textContent.trim());
  document.getElementById('cpLearningInput').value = parts.join(', ');
  cpRenderLearningChips();
}

/* Profil in den Dialog schreiben (ohne Name/Halbjahr) */
function fillCourseProfileForm(p, scale) {
  cpSet('cpStateInput', p.state);
  renderCpSchoolTypes(p.schoolType);
  cpSet('cpGradeInput', p.grade);
  cpSet('cpSubjectInput', p.subject);
  cpSet('cpCourseTypeInput', p.courseType);
  document.getElementById('cpBilingualInput').checked = !!p.bilingual;
  cpSet('cpTextbookInput', p.textbook);
  if (scale) cpSet('courseScaleInput', scale);
  cpSet('cpGradeKeySelect', QT_SCHEMES[p.gradeKey] ? p.gradeKey : 'linear50');
  cpSet('cpGradeKeyCustom', p.gradeKeyCustom ? p.gradeKeyCustom.map(x => String(x).replace('.', ',')).join(' / ') : '');
  cpSet('cpExamCountInput', p.exams.perTerm || '');
  cpSet('cpExamMinutesInput', p.exams.minutes || '');
  cpSet('cpLearningInput', p.learning);
  cpRenderFsSelect(p.templateId);
  erRenderCourseForm(p.exams.rules);
  cpUpdateGradeKeyState();
  cpRenderLearningChips();
}

function openCourseModal(isEdit, courseId) {
  const course = isEdit ? (state.courses.find(c => c.id === courseId) || getActiveCourse()) : null;
  editingCourseId = course ? course.id : null;
  cpFsTouched = false;
  document.getElementById('courseModalTitle').textContent = course ? 'Kurs & Klassenprofil' : 'Neuen Kurs anlegen';
  cpSet('courseNameInput', course ? course.name : '');
  cpSet('courseTermInput', course ? (course.term || '') : '2026/27 – 1. Hj.');

  // Auswahllisten einmalig füllen
  const stateSel = document.getElementById('cpStateInput');
  if (!stateSel.options.length) {
    stateSel.innerHTML = '<option value="">– bitte wählen –</option>' + CP_STATES.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
    document.getElementById('cpGradeInput').innerHTML = '<option value="">–</option>' +
      Array.from({ length: 13 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('');
    document.getElementById('cpCourseTypeInput').innerHTML = CP_COURSE_TYPES.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.label)}</option>`).join('');
    document.getElementById('cpSubjectList').innerHTML = CP_SUBJECTS.map(s => `<option value="${escapeHtml(s)}"></option>`).join('');
    document.getElementById('cpGradeKeySelect').innerHTML = Object.keys(QT_SCHEMES).map(k => `<option value="${k}">${escapeHtml(QT_SCHEMES[k].label)}</option>`).join('');
  }

  // Profil: vorhandenes, sonst Vorlage (Bundesland, Schulform, Bewertung) + Vermutung aus dem Kursnamen
  let p = course ? courseProfile(course) : normalizeCourseProfile(null);
  const guessHint = document.getElementById('cpGuessHint');
  guessHint.style.display = 'none';
  if (!course || !course.profile) {
    const tpl = cpLatestProfileCourse(editingCourseId);
    if (tpl) {
      const tp = courseProfile(tpl);
      p = { ...p, state: tp.state, schoolType: tp.schoolType, gradeKey: tp.gradeKey, gradeKeyCustom: tp.gradeKeyCustom, exams: { ...tp.exams } };
    }
    if (course) {
      const guess = cpGuessFromName(course.name);
      p = { ...p, ...guess };
      const filled = [tpl ? 'Bundesland und Schulform aus deinem letzten Profil' : '', Object.keys(guess).length ? 'Fach/Jahrgang aus dem Kursnamen' : ''].filter(Boolean);
      if (filled.length) {
        guessHint.textContent = `✨ Vorausgefüllt: ${filled.join(', ')}. Bitte kurz prüfen.`;
        guessHint.style.display = 'block';
      }
    }
  }
  fillCourseProfileForm(p, course ? course.scale : (cpLatestProfileCourse(null)?.scale || '1-6'));

  // Anteil schriftlich
  const pair = course ? cpWrittenCategories(course) : null;
  const shareInput = document.getElementById('cpWrittenShareInput');
  const shareHint = document.getElementById('cpWeightHint');
  shareInput.dataset.noPair = course && !pair ? '1' : '';
  if (!course) {
    shareInput.disabled = false; shareInput.value = 50;
    shareHint.textContent = 'Legt die Gewichtung der Kategorien „Schriftlich“ und „Mündlich“ an.';
  } else if (pair) {
    const sum = (Number(pair.w.weight) || 0) + (Number(pair.o.weight) || 0);
    shareInput.disabled = false;
    shareInput.value = sum ? Math.round((Number(pair.w.weight) || 0) / sum * 100) : 50;
    shareHint.textContent = 'Ändert die Gewichtung der Kategorien „Schriftlich“ und „Mündlich“ im Notenrechner.';
  } else {
    shareInput.disabled = true; shareInput.value = '';
    shareHint.textContent = 'Dieser Kurs hat eigene Kategorien: Gewichtung über „⚖️ Hauptkategorien“ einstellen.';
  }

  // Vorlage: Profil eines anderen Kurses übernehmen
  const tplSel = document.getElementById('cpTemplateSelect');
  const others = state.courses.filter(c => c.id !== editingCourseId && c.profile && courseProfileSummary(c));
  document.getElementById('cpTemplateRow').style.display = others.length ? 'flex' : 'none';
  tplSel.innerHTML = '<option value="">– Kurs wählen –</option>' + others.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  cpFsApplyToForm();   // Fachschaftsvorlage: Werte übernehmen und Felder sperren

  document.getElementById('deleteCourseBtn').style.display = (course && state.courses.length > 1) ? 'inline-flex' : 'none';
  openModal('courseModal');
  document.querySelector('#courseModal .modal').scrollTop = 0;
}

function applyCourseProfileTemplate(courseId) {
  const src = state.courses.find(c => c.id === courseId);
  if (!src) return;
  fillCourseProfileForm(courseProfile(src), src.scale);
  cpFsApplyToForm();
  document.getElementById('cpTemplateSelect').value = '';
  showToast(`Profil von „${src.name}“ übernommen. Bitte Jahrgang, Fach und Lehrwerk prüfen.`);
}

/* Eigene Grenzen „90 / 75 / 60 / 50 / 25“ lesen; null = ungültig */
function cpParseCustomKey(text) {
  const vals = String(text || '').split(/[\/;]+/).map(s => parseFloat(s.replace('%', '').replace(',', '.').trim()));
  const ok = vals.length === 5 && vals.every((v, i) => v > 0 && v <= 100 && (i === 0 || v < vals[i - 1]));
  return ok ? vals : null;
}

function readCourseProfileForm(prev) {
  const gradeKey = cpVal('cpGradeKeySelect') || 'linear50';
  let custom = prev ? prev.gradeKeyCustom : null;
  if (gradeKey === 'custom' && cpVal('courseScaleInput') !== '0-15') {
    custom = cpParseCustomKey(cpVal('cpGradeKeyCustom'));
    if (!custom) return { error: 'Eigener Notenschlüssel: bitte fünf absteigende Prozentwerte angeben, z. B. 90 / 75 / 60 / 50 / 25.' };
  }
  const minutes = parseInt(cpVal('cpExamMinutesInput'), 10);
  const perTerm = parseInt(cpVal('cpExamCountInput'), 10);
  return {
    profile: normalizeCourseProfile({
      state: cpVal('cpStateInput'),
      schoolType: cpVal('cpSchoolTypeInput'),
      grade: cpVal('cpGradeInput'),
      subject: cpVal('cpSubjectInput'),
      courseType: cpVal('cpCourseTypeInput'),
      bilingual: document.getElementById('cpBilingualInput').checked,
      textbook: cpVal('cpTextbookInput'),
      gradeKey,
      gradeKeyCustom: custom,
      exams: { perTerm: perTerm > 0 ? Math.min(perTerm, 8) : 0, minutes: minutes > 0 ? Math.min(Math.max(minutes, 10), 400) : 0, rules: erCourseFormRules() },
      learning: cpVal('cpLearningInput').slice(0, 1200),
      templateId: cpFsSelected() ? cpFsSelected().id : '',
      updatedAt: Date.now()
    })
  };
}

function saveCourse() {
  const name = cpVal('courseNameInput');
  if (!name) return showToast('Bitte einen Kursnamen eingeben.');
  const term = cpVal('courseTermInput');
  const scale = cpVal('courseScaleInput') || '1-6';
  const course = editingCourseId ? state.courses.find(c => c.id === editingCourseId) : null;
  const read = readCourseProfileForm(course ? courseProfile(course) : null);
  if (read.error) return showToast(read.error);
  const shareInput = document.getElementById('cpWrittenShareInput');
  const share = shareInput.disabled ? null : Math.min(100, Math.max(0, parseInt(shareInput.value, 10)));

  let target = course;
  if (course) {
    course.name = name; course.term = term; course.scale = scale;
    course.profile = read.profile;
    const pair = cpWrittenCategories(course);
    if (pair && share !== null && !isNaN(share)) { pair.w.weight = share; pair.o.weight = 100 - share; }
  } else {
    const w = share !== null && !isNaN(share) ? share : 50;
    target = {
      id: uid('course'), name, term, scale,
      profile: read.profile,
      categories: [
        { id: uid('cat'), name: 'Schriftlich (Klassenarbeiten)', weight: w, color: '#2563eb' },
        { id: uid('cat'), name: 'Mündlich / Epochal', weight: 100 - w, color: '#16a34a' }
      ],
      assessments: [], students: []
    };
    state.courses.push(target);
    state.activeCourseId = target.id;
  }
  closeModal('courseModal');
  commitChange(true);
  renderAll();
  // KI-Assistent offen: Profilzeile, Fachfarbe und Empfehlungen nachziehen
  if (document.getElementById('aiAssistantModal')?.classList.contains('open')) {
    const sel = document.getElementById('aiCourseSelect');
    const cur = sel.value;
    sel.innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
    sel.value = cur || target.id;
    renderAiContextLessons();
    applyCourseProfileToAssistant();
    updateAiThinkingHint();
  }
  const missing = courseProfileMissing(target);
  showToast(missing.length ? `Gespeichert. Im Klassenprofil fehlt noch: ${missing.join(', ')}.` : 'Kurs und Klassenprofil gespeichert.');
}
