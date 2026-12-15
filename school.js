/* =========================================================
   SCHULE & FACHSCHAFTSVORLAGEN
   - state.school: Schulname, Logo (als kleines Bild), wo es im Blattkopf erscheint
   - state.fsTemplates: Vorlagen der Fachschaft (Notenschlüssel, Klassenarbeiten je Jahrgang,
     Gewichtung, Absprachen). Verknüpfte Kurse (course.profile.templateId) übernehmen die Werte.
   - Teilen als Datei (ohne Kurse, Noten oder Namen), Import aktualisiert gleiche Vorlagen (shareId).
   Wird vor app.js geladen.
   ========================================================= */

const FS_FILE_KIND = 'teachers-pet-fachschaftsvorlage';
const FS_FILE_VERSION = 1;
const SCHOOL_BRAND_MODES = {
  tests: 'Nur bei Tests und Klassenarbeiten',
  all: 'Auf allen Arbeitsblättern und Tests',
  off: 'Nie (Teacher’s Pet-Logo)'
};
const SCHOOL_LOGO_MAX_CHARS = 160000;     // Data-URL, etwa 120 KB Bild
const SCHOOL_LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;

/* ---------- Daten lesen ---------- */

function schoolInfo() {
  const s = state.school && typeof state.school === 'object' ? state.school : {};
  const logo = typeof s.logo === 'string' && s.logo.length <= SCHOOL_LOGO_MAX_CHARS && SCHOOL_LOGO_RE.test(s.logo) ? s.logo : '';
  const ratio = Number(s.logoRatio);
  return {
    name: String(s.name || '').trim().slice(0, 120),
    logo,
    logoRatio: logo && ratio > 0 ? Math.min(6, Math.max(0.3, ratio)) : 1,
    brand: SCHOOL_BRAND_MODES[s.brand] ? s.brand : 'tests'
  };
}

function fsInt(v, min, max) {
  const n = parseInt(v, 10);
  return isNaN(n) ? 0 : Math.min(max, Math.max(min, n));
}

function fsValidCustomKey(arr) {
  if (!Array.isArray(arr) || arr.length !== 5) return null;
  const vals = arr.map(Number);
  return vals.every((v, i) => v > 0 && v <= 100 && (i === 0 || v < vals[i - 1])) ? vals : null;
}

function normalizeFsTemplate(t) {
  t = t && typeof t === 'object' ? t : {};
  const custom = fsValidCustomKey(t.gradeKeyCustom);
  let gradeKey = typeof QT_SCHEMES !== 'undefined' && QT_SCHEMES[t.gradeKey] ? t.gradeKey : '';
  if (gradeKey === 'custom' && !custom) gradeKey = '';
  const exams = (Array.isArray(t.exams) ? t.exams : [])
    .map(r => ({ from: fsInt(r && r.from, 1, 13), to: fsInt(r && r.to, 1, 13), perTerm: fsInt(r && r.perTerm, 0, 8), minutes: fsInt(r && r.minutes, 0, 400), rules: normalizeExamRules(r && r.rules) }))
    .filter(r => r.from && r.to && r.from <= r.to && (r.perTerm || r.minutes || erHasContent(r.rules)))
    .sort((a, b) => a.from - b.from)
    .slice(0, 13);
  const share = t.writtenShare === null || t.writtenShare === undefined || t.writtenShare === '' ? NaN : Number(t.writtenShare);
  return {
    id: typeof t.id === 'string' && t.id ? t.id : uid('fsv'),
    shareId: typeof t.shareId === 'string' && /^[\w-]{4,60}$/.test(t.shareId) ? t.shareId : uid('fshare'),
    name: String(t.name || '').trim().slice(0, 80),
    subject: String(t.subject || '').trim().slice(0, 60),
    gradeKey,
    gradeKeyCustom: gradeKey === 'custom' ? custom : null,
    exams,
    writtenShare: isNaN(share) ? null : Math.min(100, Math.max(0, Math.round(share))),
    agreements: String(t.agreements || '').trim().slice(0, 2000),
    updatedAt: Number(t.updatedAt) || 0
  };
}

function fsTemplates() {
  return Array.isArray(state.fsTemplates) ? state.fsTemplates.filter(t => t && typeof t === 'object' && t.id) : [];
}

function fsTemplate(id) {
  return id ? fsTemplates().find(t => t.id === id) || null : null;
}

function fsTemplateTitle(t) {
  return t ? (t.name || (t.subject ? `Fachschaft ${t.subject}` : 'Fachschaftsvorlage')) : '';
}

function fsCourseTemplate(course) {
  const id = course && course.profile ? course.profile.templateId : '';
  return fsTemplate(id);
}

function fsLinkedCourses(templateId) {
  return state.courses.filter(c => c.profile && c.profile.templateId === templateId);
}

/* Klassenarbeiten-Zeile für einen Jahrgang */
function fsExamRow(t, grade) {
  const g = parseInt(grade, 10);
  if (!t || !g) return null;
  return t.exams.find(r => g >= r.from && g <= r.to) || null;
}

function fsSubjectMatches(t, subject) {
  const a = String(t && t.subject || '').trim().toLowerCase();
  const b = String(subject || '').trim().toLowerCase();
  return !!a && !!b && (a === b || detectSubject(a) === detectSubject(b) && detectSubject(a) !== WS_DEFAULT_SUBJECT);
}

function fsGradeKeyText(t) {
  if (!t || !t.gradeKey) return '';
  if (t.gradeKey === 'custom' && t.gradeKeyCustom) return `eigene Grenzen ${t.gradeKeyCustom.map(x => String(x).replace('.', ',')).join(' / ')} %`;
  return QT_SCHEMES[t.gradeKey] ? QT_SCHEMES[t.gradeKey].label : '';
}

function fsExamsText(t) {
  return t.exams.map(r => {
    const jg = r.from === r.to ? `Jg. ${r.from}` : `Jg. ${r.from}–${r.to}`;
    return `${jg}: ${[r.perTerm ? `${r.perTerm} pro Hj.` : '', r.minutes ? `${r.minutes} Min.` : '', erHasContent(r.rules) ? '📋 Vorgaben' : ''].filter(Boolean).join(', ')}`;
  }).join(' · ');
}

/* ---------- Vorlage auf Kurse anwenden ---------- */

/* Schreibt die Werte der Vorlage ins Klassenprofil (Notenschlüssel, Klassenarbeiten des Jahrgangs) und in die Gewichtung. */
function fsApplyToCourse(course, t) {
  if (!course || !t) return;
  const p = courseProfile(course);
  p.templateId = t.id;
  if (course.scale !== '0-15' && t.gradeKey) {
    p.gradeKey = t.gradeKey;
    p.gradeKeyCustom = t.gradeKey === 'custom' ? t.gradeKeyCustom.slice() : p.gradeKeyCustom;
  }
  const row = fsExamRow(t, p.grade);
  if (row) p.exams = { perTerm: row.perTerm || p.exams.perTerm, minutes: row.minutes || p.exams.minutes, rules: erHasContent(row.rules) ? normalizeExamRules(row.rules) : p.exams.rules };
  course.profile = p;
  if (t.writtenShare !== null) {
    const pair = cpWrittenCategories(course);
    if (pair) { pair.w.weight = t.writtenShare; pair.o.weight = 100 - t.writtenShare; }
  }
}

function fsUnlinkCourse(course) {
  if (!course || !course.profile) return;
  course.profile = { ...courseProfile(course), templateId: '' };
}

/* Absprachen für den KI-Prompt (steht im Nutzertext, wird also mit gefiltert) */
function fsPromptLine(course) {
  const t = fsCourseTemplate(course);
  return t && t.agreements ? `Absprachen der Fachschaft (bitte einhalten): ${t.agreements.replace(/\s*\n+\s*/g, '; ')}` : '';
}

/* ---------- Blattkopf: Schullogo und Schulname ---------- */

/* Logo als CSS-Variable: steht so nicht in jedem gespeicherten Blatt, gilt aber auch für Druckpaket und Seitenschätzung */
function applySchoolBranding() {
  const s = schoolInfo();
  const root = document.documentElement;
  if (s.logo) {
    root.style.setProperty('--ws-school-logo', `url("${s.logo}")`);
    root.style.setProperty('--ws-school-logo-w', `${Math.min(40, 13 * s.logoRatio).toFixed(1)}mm`);
  } else {
    root.style.removeProperty('--ws-school-logo');
    root.style.removeProperty('--ws-school-logo-w');
  }
  const sheet = document.getElementById('printArea');
  if (sheet) wsApplyBrand(sheet);
}

function schoolBrandApplies(sheet) {
  const s = schoolInfo();
  if ((!s.name && !s.logo) || s.brand === 'off') return false;
  if (s.brand === 'all') return true;
  return !!sheet && (sheet.classList.contains('ws-test') || sheet.querySelector('.a4-header-box')?.dataset.kind === 'exam');
}

/* Setzt im Kopf eines Blatts entweder das Schul- oder das Teacher’s-Pet-Zeichen */
function wsApplyBrand(sheet) {
  const head = sheet && sheet.querySelector('.a4-header-box');
  if (!head) return;
  let brand = head.querySelector('.ws-brand');
  if (!brand) {
    brand = document.createElement('div');
    brand.setAttribute('contenteditable', 'false');
    (head.querySelector('.ws-head-side') || head).appendChild(brand);
  }
  const s = schoolInfo();
  if (schoolBrandApplies(sheet)) {
    const sig = `${s.logo ? 'L' : ''}|${s.name}`;
    if (brand.classList.contains('ws-brand-school') && brand.dataset.sig === sig) return;
    brand.className = 'ws-brand ws-brand-school';
    brand.dataset.sig = sig;
    brand.innerHTML = (s.logo ? '<span class="ws-school-logo" aria-hidden="true"></span>' : '') + '<span class="ws-school-name"></span>';
    brand.querySelector('.ws-school-name').textContent = s.name;
  } else if (brand.classList.contains('ws-brand-school') || !brand.querySelector('img')) {
    brand.className = 'ws-brand';
    delete brand.dataset.sig;
    brand.innerHTML = `<img src="${WS_LOGO_SRC}" alt="Teacher’s Pet" /><span>Teacher’s Pet</span>`;
  }
}

/* Word-Export: Schullogo als eingebettetes Bild */
function wsSchoolLogoForDoc(root) {
  const s = schoolInfo();
  root.querySelectorAll('.ws-school-logo').forEach(el => {
    if (!s.logo) { el.remove(); return; }
    const img = document.createElement('img');
    img.src = s.logo;
    img.alt = s.name;
    img.height = 48;
    img.width = Math.round(48 * s.logoRatio);
    img.dataset.keepSize = '1';
    el.replaceWith(img);
  });
}

/* ---------- Logo hochladen ---------- */

function pickSchoolLogo() {
  document.getElementById('schoolLogoFile').click();
}

/* Verkleinert auf höchstens 480 × 160 px und speichert als PNG (bei großen Bildern JPEG auf Weiß) */
function handleSchoolLogoUpload(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (!/^image\/(png|jpeg|webp|svg\+xml|gif)$/.test(file.type)) return showToast('Bitte ein Bild (PNG, JPG, WebP oder SVG) wählen.');
  if (file.size > 8 * 1024 * 1024) return showToast('Das Bild ist zu groß (höchstens 8 MB).');
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const w0 = img.naturalWidth || 300, h0 = img.naturalHeight || 300;
    const scale = Math.min(1, 480 / w0, 160 / h0);
    const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    let data = canvas.toDataURL('image/png');
    if (data.length > SCHOOL_LOGO_MAX_CHARS) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      data = canvas.toDataURL('image/jpeg', 0.85);
    }
    URL.revokeObjectURL(url);
    if (data.length > SCHOOL_LOGO_MAX_CHARS || !SCHOOL_LOGO_RE.test(data)) return showToast('Das Logo ließ sich nicht verkleinern. Bitte ein einfacheres Bild wählen.');
    schoolUpdate(s => { s.logo = data; s.logoRatio = Math.round(w / h * 100) / 100; });
    showToast('Logo übernommen.');
  };
  img.onerror = () => { URL.revokeObjectURL(url); showToast('Das Bild konnte nicht gelesen werden.'); };
  img.src = url;
}

function removeSchoolLogo() {
  schoolUpdate(s => { s.logo = ''; s.logoRatio = 1; });
}

function schoolUpdate(fn) {
  const s = { ...schoolInfo() };
  fn(s);
  state.school = { name: String(s.name || '').trim().slice(0, 120), logo: s.logo || '', logoRatio: s.logoRatio || 1, brand: SCHOOL_BRAND_MODES[s.brand] ? s.brand : 'tests' };
  commitChange(false);
  applySchoolBranding();
  renderSchoolSection();
}

function setSchoolName(v) {
  schoolUpdate(s => { s.name = v; });
}

function setSchoolBrandMode(v) {
  schoolUpdate(s => { s.brand = v; });
}

/* ---------- Dialog „Schule & Fachschaft“ ---------- */

let fsDraft = null;          // Vorlage in Bearbeitung (Kopie) oder null = Liste
let fsRulesOpen = null;      // Zeile, deren Klassenarbeitsvorgaben aufgeklappt sind
let fsDraftCourses = null;   // Set der Kurs-IDs, die verknüpft sein sollen
let fsOpenedFromCourse = false;

function openSchoolModal(fromCourse) {
  fsOpenedFromCourse = fromCourse === 'fromCourse';
  fsDraft = null;
  fsRulesOpen = null;
  renderSchoolModal();
  openModal('schoolModal');
  document.querySelector('#schoolModal .modal').scrollTop = 0;
}

function closeSchoolModal() {
  if (fsDraft && !confirm('Die Vorlage ist noch nicht gespeichert. Trotzdem schließen?')) return;
  fsDraft = null;
  fsRulesOpen = null;
  closeModal('schoolModal');
  if (fsOpenedFromCourse && document.getElementById('courseModal')?.classList.contains('open')) {
    const sel = document.getElementById('cpFsSelect');
    cpRenderFsSelect(sel ? sel.value : '');
    cpFsApplyToForm();
  }
  fsOpenedFromCourse = false;
}

function renderSchoolModal() {
  renderSchoolSection();
  renderFsSection();
}

function renderSchoolSection() {
  const box = document.getElementById('schoolSection');
  if (!box) return;
  const s = schoolInfo();
  box.innerHTML = `
    <div class="sch-grid">
      <div class="form-group">
        <label>Name der Schule</label>
        <input type="text" class="form-control" maxlength="120" value="${escapeHtml(s.name)}" placeholder="z. B. Gymnasium am Stadtpark" onchange="setSchoolName(this.value)" />
        <label style="margin-top:10px;">Schulname und Logo im Blattkopf</label>
        <select class="form-control" onchange="setSchoolBrandMode(this.value)">
          ${Object.keys(SCHOOL_BRAND_MODES).map(k => `<option value="${k}" ${k === s.brand ? 'selected' : ''}>${escapeHtml(SCHOOL_BRAND_MODES[k])}</option>`).join('')}
        </select>
      </div>
      <div class="sch-logo">
        <div class="sch-logo-preview">${s.logo ? `<img src="${s.logo}" alt="Schullogo" />` : '<span>Kein Logo</span>'}${s.name ? `<small>${escapeHtml(s.name)}</small>` : ''}</div>
        <div class="sch-logo-btns">
          <button type="button" class="btn btn-sm" onclick="pickSchoolLogo()">🖼️ ${s.logo ? 'Anderes Logo' : 'Logo hochladen'}</button>
          ${s.logo ? '<button type="button" class="btn btn-sm" onclick="removeSchoolLogo()">Entfernen</button>' : ''}
        </div>
      </div>
    </div>
    <div class="hint">So steht es oben rechts im Blatt, an Stelle des Teacher’s-Pet-Fuchses. Name und Logo bleiben in der App (im Cloud-Sync verschlüsselt) und gehen nie an die KI.</div>`;
}

function renderFsSection() {
  const box = document.getElementById('fsSection');
  if (!box) return;
  if (fsDraft) { renderFsEditor(box); return; }
  const list = fsTemplates();
  const cards = list.map(t => {
    const n = fsLinkedCourses(t.id).length;
    const meta = [t.subject, fsGradeKeyText(t), t.writtenShare !== null ? `schriftlich ${t.writtenShare} %` : ''].filter(Boolean).join(' · ');
    return `<div class="fs-card">
      <div class="fs-card-main">
        <strong>${escapeHtml(fsTemplateTitle(t))}</strong>
        <div class="fs-card-meta">${escapeHtml(meta || 'noch leer')}</div>
        ${t.exams.length ? `<div class="fs-card-meta">📝 ${escapeHtml(fsExamsText(t))}</div>` : ''}
        ${t.agreements ? `<div class="fs-card-meta">🤝 ${escapeHtml(t.agreements.length > 110 ? t.agreements.slice(0, 110) + '…' : t.agreements)}</div>` : ''}
        <div class="fs-card-courses">${n ? `🔗 ${n} ${n === 1 ? 'Kurs' : 'Kurse'}: ${escapeHtml(fsLinkedCourses(t.id).map(c => c.name).join(', '))}` : 'Noch mit keinem Kurs verknüpft'}</div>
      </div>
      <div class="fs-card-btns">
        <button type="button" class="btn btn-sm" onclick="editFsTemplate('${t.id}')">✏️ Bearbeiten</button>
        <button type="button" class="btn btn-sm" onclick="exportFsTemplate('${t.id}')" title="Als Datei speichern und an Kolleginnen und Kollegen schicken">📤 Teilen</button>
        <button type="button" class="btn btn-sm" onclick="deleteFsTemplate('${t.id}')" title="Vorlage löschen">🗑️</button>
      </div>
    </div>`;
  }).join('');
  box.innerHTML = `
    <p class="hint" style="margin-top:0;">Eine Vorlage hält fest, was in deiner Fachschaft gilt: Notenschlüssel, Zahl und Dauer der Klassenarbeiten je Jahrgang,
      Gewichtung und Absprachen. Verknüpfte Kurse übernehmen Änderungen automatisch. Als Datei kannst du sie an Kolleginnen und Kollegen schicken.</p>
    ${cards || '<div class="fs-empty">Noch keine Vorlage. Leg eine an oder lies die Datei deiner Fachschaft ein.</div>'}
    <div class="fs-actions">
      <button type="button" class="btn btn-primary btn-sm" onclick="newFsTemplate()">+ Neue Vorlage</button>
      <button type="button" class="btn btn-sm" onclick="document.getElementById('fsImportFile').click()">📥 Vorlage aus Datei</button>
    </div>`;
}

/* Neue Vorlage: Werte aus dem aktiven Kurs als Startpunkt */
function newFsTemplate() {
  const course = (fsOpenedFromCourse && editingCourseId ? state.courses.find(c => c.id === editingCourseId) : null) || getActiveCourse();
  const p = course ? courseProfile(course) : normalizeCourseProfile(null);
  const g = parseInt(p.grade, 10);
  const pair = course ? cpWrittenCategories(course) : null;
  const sum = pair ? (Number(pair.w.weight) || 0) + (Number(pair.o.weight) || 0) : 0;
  fsDraft = normalizeFsTemplate({
    name: p.subject ? `Fachschaft ${p.subject}` : '',
    subject: p.subject,
    gradeKey: course && course.scale !== '0-15' ? p.gradeKey : '',
    gradeKeyCustom: p.gradeKeyCustom,
    exams: g && (p.exams.perTerm || p.exams.minutes) ? [{ from: g, to: g, ...p.exams }] : [],
    writtenShare: sum ? Math.round((Number(pair.w.weight) || 0) / sum * 100) : null
  });
  fsRulesOpen = null;
  fsDraftCourses = new Set(p.subject ? state.courses.filter(c => !fsCourseTemplate(c) && fsSubjectMatches(fsDraft, courseProfile(c).subject)).map(c => c.id) : []);
  renderFsSection();
}

/* suggest = frisch eingelesen: Kurse mit passendem Fach und ohne Vorlage schon anhaken */
function editFsTemplate(id, suggest) {
  const t = fsTemplate(id);
  if (!t) return;
  fsDraft = normalizeFsTemplate(JSON.parse(JSON.stringify(t)));
  fsRulesOpen = null;
  fsDraftCourses = new Set(fsLinkedCourses(id).map(c => c.id));
  if (suggest) state.courses.filter(c => !fsCourseTemplate(c) && fsSubjectMatches(t, courseProfile(c).subject)).forEach(c => fsDraftCourses.add(c.id));
  renderFsSection();
}

function cancelFsEdit() {
  fsDraft = null;
  fsRulesOpen = null;
  renderFsSection();
}

function renderFsEditor(box) {
  const t = fsDraft;
  const keyOpts = Object.keys(QT_SCHEMES).map(k => `<option value="${k}" ${k === t.gradeKey ? 'selected' : ''}>${escapeHtml(QT_SCHEMES[k].label)}</option>`).join('');
  const rows = t.exams.map((r, i) => `<tr data-fs-row="${i}">
      <td><input type="number" class="form-control" min="1" max="13" value="${r.from || ''}" data-fs-exam="${i}" data-k="from" /></td>
      <td><input type="number" class="form-control" min="1" max="13" value="${r.to || ''}" data-fs-exam="${i}" data-k="to" /></td>
      <td><input type="number" class="form-control" min="0" max="8" value="${r.perTerm || ''}" data-fs-exam="${i}" data-k="perTerm" /></td>
      <td><input type="number" class="form-control" min="0" max="400" step="5" value="${r.minutes || ''}" data-fs-exam="${i}" data-k="minutes" /></td>
      <td class="fs-row-btns"><button type="button" class="btn btn-xs ${fsRulesOpen === i ? 'btn-primary' : ''}" onclick="toggleFsRules(${i})" title="Vorgaben für diese Jahrgänge: Aufgaben, Anforderungsbereiche, Pflichtteile, Hilfsmittel">📋${erHasContent(r.rules) ? ' ✓' : ''}</button>
        <button type="button" class="icon-btn" onclick="removeFsExamRow(${i})" title="Zeile löschen">✕</button></td>
    </tr>${fsRulesOpen === i ? `<tr class="fs-rules-row"><td colspan="5">${erFormHtml(r.rules, 'fs-' + i, { grade: r.from })}</td></tr>` : ''}`).join('');
  const courses = state.courses.map(c => {
    const other = fsCourseTemplate(c);
    const p = courseProfile(c);
    const info = [p.subject, p.grade ? `Jg. ${p.grade}` : '', other && other.id !== t.id ? `jetzt: ${fsTemplateTitle(other)}` : ''].filter(Boolean).join(' · ');
    return `<label class="fs-course"><input type="checkbox" data-fs-course="${c.id}" ${fsDraftCourses.has(c.id) ? 'checked' : ''} /> ${escapeHtml(c.name)}${info ? ` <small>${escapeHtml(info)}</small>` : ''}</label>`;
  }).join('');
  box.innerHTML = `
    <div class="fs-editor">
      <div class="form-row">
        <div class="form-group"><label>Name der Vorlage</label><input type="text" id="fsNameInput" class="form-control" maxlength="80" value="${escapeHtml(t.name)}" placeholder="z. B. Fachschaft Englisch" /></div>
        <div class="form-group"><label>Fach</label><input type="text" id="fsSubjectInput" class="form-control" list="cpSubjectList" maxlength="60" value="${escapeHtml(t.subject)}" placeholder="z. B. Englisch" /></div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Gemeinsamer Notenschlüssel</label>
          <select id="fsKeySelect" class="form-control" onchange="fsSyncDraft(); renderFsSection();"><option value="" ${t.gradeKey ? '' : 'selected'}>– nicht festgelegt –</option>${keyOpts}</select>
          <input type="text" id="fsKeyCustom" class="form-control cp-custom-key" style="${t.gradeKey === 'custom' ? '' : 'display:none;'}" value="${t.gradeKeyCustom ? t.gradeKeyCustom.map(x => String(x).replace('.', ',')).join(' / ') : ''}" placeholder="Mindestprozent für 1 bis 5, z. B. 90 / 75 / 60 / 50 / 25" />
          <div class="hint">Gilt für Noten 1–6. Kurse mit 0–15 Punkten behalten den festen 15-Punkte-Schlüssel.</div>
        </div>
        <div class="form-group">
          <label>Anteil schriftlich (%)</label>
          <input type="number" id="fsShareInput" class="form-control" min="0" max="100" step="5" value="${t.writtenShare === null ? '' : t.writtenShare}" placeholder="leer = jede Lehrkraft selbst" />
          <div class="hint">Setzt die Gewichtung „Schriftlich“ zu „Mündlich“ in den verknüpften Kursen.</div>
        </div>
      </div>
      <label class="fs-label">📝 Klassenarbeiten je Jahrgang</label>
      <table class="fs-exams">
        <thead><tr><th>Jg. von</th><th>bis</th><th>Anzahl pro Halbjahr</th><th>Dauer (Min.)</th><th></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5" class="fs-none">Noch keine Zeile</td></tr>'}</tbody>
      </table>
      <button type="button" class="btn btn-xs" onclick="addFsExamRow()">+ Zeile</button>
      <div class="form-group" style="margin-top:12px;">
        <label>🤝 Absprachen der Fachschaft</label>
        <textarea id="fsAgreementsInput" class="form-control" rows="3" maxlength="2000" placeholder="z. B. Operatoren nach der Liste der Fachschaft, Wörterbuch ab Klasse 9 erlaubt, Erwartungshorizont mit Teilpunkten, britisches Englisch">${escapeHtml(t.agreements)}</textarea>
        <div class="hint">Geht bei verknüpften Kursen als Absprache an die KI (Arbeitsblätter, Tests, Klassenarbeiten). Bitte keine Namen.</div>
      </div>
      <label class="fs-label">🔗 Kurse mit dieser Vorlage</label>
      <div class="fs-courses">${courses || '<span class="hint">Noch keine Kurse angelegt.</span>'}</div>
      <div class="fs-editor-btns">
        <button type="button" class="btn" onclick="cancelFsEdit()">Abbrechen</button>
        <button type="button" class="btn btn-primary" onclick="saveFsTemplate()">Vorlage speichern</button>
      </div>
    </div>`;
}

/* Eingaben ins fsDraft übernehmen (vor jedem Neuzeichnen und beim Speichern) */
function fsSyncDraft() {
  if (!fsDraft) return;
  const v = (id) => (document.getElementById(id)?.value || '');
  fsDraft.name = v('fsNameInput').trim();
  fsDraft.subject = v('fsSubjectInput').trim();
  fsDraft.gradeKey = v('fsKeySelect');
  const customText = v('fsKeyCustom');
  if (customText.trim()) fsDraft.gradeKeyCustom = cpParseCustomKey(customText);
  const share = v('fsShareInput').trim();
  fsDraft.writtenShare = share === '' ? null : Number(share);
  fsDraft.agreements = v('fsAgreementsInput');
  document.querySelectorAll('#fsSection [data-fs-exam]').forEach(inp => {
    const row = fsDraft.exams[Number(inp.dataset.fsExam)];
    if (row) row[inp.dataset.k] = parseInt(inp.value, 10) || 0;
  });
  if (fsRulesOpen !== null && fsDraft.exams[fsRulesOpen]) {
    const rules = erReadForm(erFormRoot('fs-' + fsRulesOpen));
    if (rules) fsDraft.exams[fsRulesOpen].rules = rules;
  }
  document.querySelectorAll('#fsSection [data-fs-course]').forEach(cb => {
    if (cb.checked) fsDraftCourses.add(cb.dataset.fsCourse); else fsDraftCourses.delete(cb.dataset.fsCourse);
  });
}

function addFsExamRow() {
  fsSyncDraft();
  const last = fsDraft.exams[fsDraft.exams.length - 1];
  const from = last ? Math.min(13, (last.to || last.from || 4) + 1) : 5;
  fsDraft.exams.push({ from, to: from, perTerm: last ? last.perTerm : 2, minutes: last ? last.minutes : 45 });
  renderFsSection();
}

/* Vorgaben einer Zeile auf- und zuklappen (immer nur eine offen) */
function toggleFsRules(i) {
  fsSyncDraft();
  fsRulesOpen = fsRulesOpen === i ? null : i;
  renderFsSection();
}

function removeFsExamRow(i) {
  fsSyncDraft();
  fsRulesOpen = null;
  fsDraft.exams.splice(i, 1);
  renderFsSection();
}

function saveFsTemplate() {
  fsSyncDraft();
  if (fsDraft.gradeKey === 'custom' && !fsValidCustomKey(fsDraft.gradeKeyCustom)) {
    return showToast('Eigener Notenschlüssel: bitte fünf absteigende Prozentwerte angeben, z. B. 90 / 75 / 60 / 50 / 25.');
  }
  const bad = fsDraft.exams.find(r => !r.from || !r.to || r.from > r.to);
  if (bad) return showToast('Klassenarbeiten: Bitte bei jeder Zeile den Jahrgang von–bis angeben (z. B. 5 bis 6).');
  const t = normalizeFsTemplate({ ...fsDraft, updatedAt: Date.now() });
  if (!t.name && !t.subject) return showToast('Bitte einen Namen oder ein Fach für die Vorlage angeben.');
  const list = fsTemplates();
  const idx = list.findIndex(x => x.id === t.id);
  if (idx >= 0) list[idx] = t; else list.push(t);
  state.fsTemplates = list;
  // Verknüpfungen: angehakte Kurse übernehmen die Werte, abgewählte werden gelöst
  let applied = 0;
  state.courses.forEach(c => {
    const linked = c.profile && c.profile.templateId === t.id;
    if (fsDraftCourses.has(c.id)) { fsApplyToCourse(c, t); applied++; }
    else if (linked) fsUnlinkCourse(c);
  });
  fsDraft = null;
  fsRulesOpen = null;
  commitChange(true);
  renderAll();
  renderFsSection();
  showToast(applied ? `Vorlage gespeichert und auf ${applied} ${applied === 1 ? 'Kurs' : 'Kurse'} übertragen.` : 'Vorlage gespeichert.');
}

function deleteFsTemplate(id) {
  const t = fsTemplate(id);
  if (!t) return;
  const n = fsLinkedCourses(id).length;
  if (!confirm(`Vorlage „${fsTemplateTitle(t)}“ löschen?${n ? ` ${n} ${n === 1 ? 'Kurs behält' : 'Kurse behalten'} die bisherigen Werte, aber ohne Verknüpfung.` : ''}`)) return;
  fsLinkedCourses(id).forEach(fsUnlinkCourse);
  state.fsTemplates = fsTemplates().filter(x => x.id !== id);
  commitChange(true);
  renderAll();
  renderFsSection();
}

/* ---------- Teilen: Datei schreiben und einlesen ---------- */

function fsFileName(t) {
  const base = fsTemplateTitle(t).replace(/[^\wäöüÄÖÜß -]+/g, '').trim().replace(/\s+/g, '-') || 'Fachschaftsvorlage';
  return `${base}.teachers-pet.json`;
}

/* Nur Vorlage und Schule, nie Kurse, Noten oder Namen von Schülerinnen und Schülern */
function exportFsTemplate(id) {
  const t = fsTemplate(id);
  if (!t) return;
  const s = schoolInfo();
  const { id: _localId, ...shared } = normalizeFsTemplate(t);
  const data = {
    kind: FS_FILE_KIND, v: FS_FILE_VERSION, exportedAt: new Date().toISOString(),
    school: s.name || s.logo ? { name: s.name, logo: s.logo, logoRatio: s.logoRatio } : null,
    template: shared
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fsFileName(t);
  a.click();
  URL.revokeObjectURL(url);
  showToast('Datei gespeichert. Schick sie per Mail oder Messenger an deine Fachschaft, dort über „📥 Vorlage aus Datei“ einlesen.');
}

function importFsTemplateFile(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (file.size > 600000) return showToast('Diese Datei ist zu groß für eine Fachschaftsvorlage.');
  const reader = new FileReader();
  reader.onload = () => {
    try { importFsTemplateData(JSON.parse(reader.result)); }
    catch (e) { showToast('Das ist keine gültige Fachschaftsvorlage.'); }
  };
  reader.readAsText(file);
}

function importFsTemplateData(data) {
  if (!data || data.kind !== FS_FILE_KIND || !data.template) throw new Error('kind');
  if (Number(data.v) > FS_FILE_VERSION) return showToast('Diese Vorlage stammt aus einer neueren Version der App. Bitte die App neu laden.');
  const incoming = normalizeFsTemplate({ ...data.template, id: undefined });
  if (!incoming.name && !incoming.subject) throw new Error('leer');
  const list = fsTemplates();
  const existing = list.find(t => t.shareId === incoming.shareId);
  let msg;
  let openEditor = null;
  if (existing) {
    const updated = normalizeFsTemplate({ ...incoming, id: existing.id, updatedAt: Date.now() });
    list[list.indexOf(existing)] = updated;
    state.fsTemplates = list;
    const linked = fsLinkedCourses(existing.id);
    linked.forEach(c => fsApplyToCourse(c, updated));
    msg = `Vorlage „${fsTemplateTitle(updated)}“ aktualisiert${linked.length ? `, ${linked.length} ${linked.length === 1 ? 'Kurs' : 'Kurse'} übernehmen die neuen Werte` : ''}.`;
  } else {
    const added = normalizeFsTemplate({ ...incoming, updatedAt: Date.now() });
    list.push(added);
    state.fsTemplates = list;
    msg = `Vorlage „${fsTemplateTitle(added)}“ eingelesen. Wähle jetzt die Kurse, für die sie gelten soll.`;
    openEditor = added.id;
  }
  // Schule nur übernehmen, wenn hier noch nichts eingetragen ist
  const s = schoolInfo();
  const fileSchool = data.school && typeof data.school === 'object' ? data.school : null;
  if (fileSchool && !s.name && !s.logo) {
    const logo = typeof fileSchool.logo === 'string' && fileSchool.logo.length <= SCHOOL_LOGO_MAX_CHARS && SCHOOL_LOGO_RE.test(fileSchool.logo) ? fileSchool.logo : '';
    state.school = { ...s, name: String(fileSchool.name || '').trim().slice(0, 120), logo, logoRatio: Number(fileSchool.logoRatio) || 1 };
    if (state.school.name || logo) msg += ' Schulname und Logo aus der Datei übernommen.';
  }
  commitChange(true);
  renderAll();
  renderSchoolSection();
  if (openEditor) editFsTemplate(openEditor, true); else renderFsSection();
  showToast(msg);
}

/* ---------- Kurs-Dialog: Verknüpfung mit einer Vorlage ---------- */

let cpFsTouched = false;     // Lehrkraft hat die Vorlage im Dialog selbst gewählt

function cpRenderFsSelect(selected) {
  const sel = document.getElementById('cpFsSelect');
  if (!sel) return;
  const list = fsTemplates();
  sel.innerHTML = '<option value="">– keine –</option>' + list.map(t => `<option value="${t.id}">${escapeHtml(fsTemplateTitle(t))}${t.subject ? ` (${escapeHtml(t.subject)})` : ''}</option>`).join('');
  sel.value = list.some(t => t.id === selected) ? selected : '';
  document.getElementById('cpFsManageBtn').textContent = list.length ? '🏫 Vorlagen verwalten' : '🏫 Vorlage anlegen';
}

function cpFsSelected() {
  return fsTemplate(document.getElementById('cpFsSelect')?.value || '');
}

/* Werte der gewählten Vorlage ins Formular schreiben und die Felder sperren, die sie festlegt */
function cpFsApplyToForm() {
  const t = cpFsSelected();
  const keySel = document.getElementById('cpGradeKeySelect');
  const countIn = document.getElementById('cpExamCountInput');
  const minIn = document.getElementById('cpExamMinutesInput');
  const shareIn = document.getElementById('cpWrittenShareInput');
  const hint = document.getElementById('cpFsHint');
  if (!keySel || !hint) return;
  const locked = [];
  if (t && t.gradeKey) {
    keySel.value = t.gradeKey;
    if (t.gradeKey === 'custom' && t.gradeKeyCustom) cpSet('cpGradeKeyCustom', t.gradeKeyCustom.map(x => String(x).replace('.', ',')).join(' / '));
    if (cpVal('courseScaleInput') !== '0-15') locked.push('Notenschlüssel');
  }
  const row = t ? fsExamRow(t, cpVal('cpGradeInput')) : null;
  if (row) {
    if (row.perTerm) countIn.value = row.perTerm;
    if (row.minutes) minIn.value = row.minutes;
    locked.push(`Klassenarbeiten (Jg. ${row.from === row.to ? row.from : `${row.from}–${row.to}`})`);
  }
  countIn.disabled = !!(row && row.perTerm);
  minIn.disabled = !!(row && row.minutes);
  if (shareIn.dataset.noPair !== '1') {
    shareIn.disabled = !!(t && t.writtenShare !== null);
    if (t && t.writtenShare !== null) { shareIn.value = t.writtenShare; locked.push('Gewichtung'); }
  }
  cpUpdateGradeKeyState();
  if (t) {
    hint.innerHTML = locked.length
      ? `🔒 ${escapeHtml(locked.join(', '))} ${locked.length === 1 ? 'kommt' : 'kommen'} aus „${escapeHtml(fsTemplateTitle(t))}“. Ändern in der Vorlage, dann gilt es für alle verknüpften Kurse.`
      : `„${escapeHtml(fsTemplateTitle(t))}“ legt für diesen Jahrgang nichts fest${t.agreements ? ', ihre Absprachen gehen aber an die KI' : ''}.`;
    if (t.agreements) hint.innerHTML += `<br>🤝 ${escapeHtml(t.agreements.length > 140 ? t.agreements.slice(0, 140) + '…' : t.agreements)}`;
    hint.style.display = 'block';
  } else {
    const match = cpFsMatchForSubject();
    hint.innerHTML = match ? `Für ${escapeHtml(cpVal('cpSubjectInput'))} gibt es die Vorlage „${escapeHtml(fsTemplateTitle(match))}“. <a href="#" onclick="cpFsLink('${match.id}'); return false;">Verknüpfen</a>` : '';
    hint.style.display = match ? 'block' : 'none';
  }
  erRenderCourseForm();
}

function cpFsMatchForSubject() {
  const subj = cpVal('cpSubjectInput');
  return subj ? fsTemplates().find(t => fsSubjectMatches(t, subj)) || null : null;
}

function cpFsLink(id) {
  document.getElementById('cpFsSelect').value = id;
  cpFsTouched = true;
  cpFsApplyToForm();
}

function cpFsChanged() {
  cpFsTouched = true;
  cpFsApplyToForm();
}

/* Neuer Kurs: passende Vorlage zum Fach automatisch wählen, solange die Lehrkraft nichts selbst gewählt hat */
function cpFsSubjectChanged() {
  const sel = document.getElementById('cpFsSelect');
  if (sel && !editingCourseId && !cpFsTouched && !sel.value) {
    const match = cpFsMatchForSubject();
    if (match) sel.value = match.id;
  }
  cpFsApplyToForm();
}
