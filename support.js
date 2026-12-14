/* =========================================================
   FÖRDERHINWEISE (Schülerliste mit Nachteilsausgleich)
   Pro Schülerin/Schüler: Förderbedarf (LRS, DaZ, Förderschwerpunkt …), Maßnahmen bei Tests
   (Zeitverlängerung, größere Schrift, mehr Platz, einfache Sprache, leichtere Fassung, Hilfsmittel,
   Rechtschreibung nicht werten) und Organisatorisches (vorlesen, eigener Raum, Pausen).

   Datenschutz (nie brechen!): Die Hinweise liegen NUR auf diesem Gerät unter SUPPORT_KEY, nicht im
   state. Sie landen also weder im Cloud-Sync noch in Snapshots und gehen nie an die KI. Mitnehmen auf
   ein anderes Gerät geht nur über das JSON-Backup (Feld supportLocal, beim Import wieder herausgelöst).
   Gespeicherte Testfassungen tragen nur die Maßnahmen, nie Namen oder Schüler-IDs.

   Aus den Maßnahmen baut quicktest.js automatisch passende Testfassungen (createSupportVersions).
   Wird vor app.js geladen, nutzt dessen Funktionen erst zur Laufzeit.
   ========================================================= */

const SUPPORT_KEY = 'notenmanager_support_v1';

const SP_NEEDS = [
  { id: 'nta', label: 'Nachteilsausgleich genehmigt', short: 'NTA' },
  { id: 'lrs', label: 'LRS', short: 'LRS' },
  { id: 'rechnen', label: 'Rechenschwäche', short: 'Rechenschwäche' },
  { id: 'daz', label: 'DaZ', short: 'DaZ' },
  { id: 'konz', label: 'Konzentration / Aufmerksamkeit', short: 'Konzentration' },
  { id: 'sf-lernen', label: 'Förderschwerpunkt Lernen', short: 'FS Lernen' },
  { id: 'sf-sprache', label: 'Förderschwerpunkt Sprache', short: 'FS Sprache' },
  { id: 'sf-ese', label: 'Förderschwerpunkt emotional-soziale Entwicklung', short: 'FS ESE' },
  { id: 'sf-hoeren', label: 'Förderschwerpunkt Hören', short: 'FS Hören' },
  { id: 'sf-sehen', label: 'Förderschwerpunkt Sehen', short: 'FS Sehen' },
  { id: 'sf-kme', label: 'Förderschwerpunkt körperlich-motorische Entwicklung', short: 'FS KmE' },
  { id: 'sf-ge', label: 'Förderschwerpunkt geistige Entwicklung', short: 'FS GE' },
  { id: 'zieldifferent', label: 'zieldifferent', short: 'zieldifferent' },
  { id: 'begabt', label: 'Begabtenförderung', short: 'Begabung' }
];

const SP_TIME_OPTIONS = [0, 10, 15, 20, 25, 33, 50];

/* Maßnahmen, die das Testblatt verändern (bestimmen, welche Fassung jemand bekommt) */
const SP_SHEET_FLAGS = [
  { id: 'font', label: 'Größere Schrift', short: 'große Schrift' },
  { id: 'space', label: 'Mehr Platz zum Schreiben', short: 'mehr Platz' },
  { id: 'simple', label: 'Aufgaben in einfacher Sprache', short: 'einfache Sprache', ai: true, hint: 'KI formuliert die Arbeitsanweisungen um, Inhalte und Punkte bleiben gleich' },
  { id: 'easier', label: 'Leichtere Fassung (zieldifferent)', short: 'leichtere Fassung', ai: true, hint: 'KI erstellt weniger und leichtere Items mit mehr Hilfen, Punkte je Aufgabe bleiben gleich' },
  { id: 'noSpelling', label: 'Rechtschreibung nicht werten', short: 'Rechtschreibung nicht werten', hint: 'steht als Hinweis auf dem Lösungsblatt dieser Fassung' }
];

/* Organisatorisches für den Testtag (ändert das Blatt nicht) */
const SP_ORG_FLAGS = [
  { id: 'readAloud', label: 'Aufgaben vorlesen', short: 'vorlesen' },
  { id: 'room', label: 'Eigener Raum', short: 'eigener Raum' },
  { id: 'breaks', label: 'Pausen erlaubt', short: 'Pausen' }
];

let spStoreCache = null;
let spFormNeeds = [];          // Auswahl im Schüler-Dialog
let spOverviewAll = false;     // Übersicht: auch Kinder ohne Hinweise zeigen

/* ---------- Speicher (nur lokal) ---------- */

function spLoad() {
  if (spStoreCache) return spStoreCache;
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SUPPORT_KEY) || 'null'); } catch (e) { raw = null; }
  spStoreCache = { v: 1, students: (raw && raw.students && typeof raw.students === 'object') ? raw.students : {} };
  return spStoreCache;
}

function spSave() {
  try {
    const store = spLoad();
    if (!Object.keys(store.students).length) localStorage.removeItem(SUPPORT_KEY);
    else localStorage.setItem(SUPPORT_KEY, JSON.stringify(store));
    return true;
  } catch (e) {
    showToast('⚠️ Förderhinweise konnten nicht gespeichert werden. Ist der Browserspeicher voll?');
    return false;
  }
}

function normalizeSupport(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const m = r.m && typeof r.m === 'object' ? r.m : {};
  const time = Math.round(Number(m.time) || 0);
  const out = {
    needs: Array.isArray(r.needs) ? r.needs.filter(id => SP_NEEDS.some(n => n.id === id)) : [],
    m: { time: Math.max(0, Math.min(100, time)), aids: String(m.aids || '').trim().slice(0, 120) },
    note: String(r.note || '').slice(0, 1000),
    until: /^\d{4}-\d{2}-\d{2}$/.test(r.until || '') ? r.until : '',
    updatedAt: r.updatedAt || ''
  };
  SP_SHEET_FLAGS.concat(SP_ORG_FLAGS).forEach(f => { out.m[f.id] = !!m[f.id]; });
  return out;
}

function studentSupport(stuId) {
  const raw = spLoad().students[stuId];
  return raw ? normalizeSupport(raw) : null;
}

function spHasSheetMeasures(e) {
  return !!(e && (e.m.time > 0 || e.m.aids || SP_SHEET_FLAGS.some(f => e.m[f.id])));
}
function spHasOrgMeasures(e) { return !!(e && SP_ORG_FLAGS.some(f => e.m[f.id])); }
function spIsEmpty(e) { return !e || (!e.needs.length && !e.note.trim() && !e.until && !spHasSheetMeasures(e) && !spHasOrgMeasures(e)); }
function spExpired(e, todayIso) { return !!(e && e.until && e.until < (todayIso || toISODate(new Date()))); }

function setStudentSupport(stuId, entry) {
  const store = spLoad();
  const e = normalizeSupport(entry);
  if (spIsEmpty(e)) delete store.students[stuId];
  else store.students[stuId] = { ...e, updatedAt: new Date().toISOString() };
  return spSave();
}

/* Beim Löschen von Schülern oder Kursen mit aufräumen */
function removeStudentSupport(ids) {
  const store = spLoad();
  let changed = false;
  (ids || []).forEach(id => { if (store.students[id]) { delete store.students[id]; changed = true; } });
  if (changed) spSave();
}

/* ---------- Maßnahmen beschreiben und gruppieren ---------- */

/* Nur die blattrelevanten Maßnahmen (das ist alles, was an einer gespeicherten Fassung steht) */
function spSheetMeasures(m) {
  const out = { time: Number(m && m.time) || 0, aids: String((m && m.aids) || '').trim() };
  SP_SHEET_FLAGS.forEach(f => { out[f.id] = !!(m && m[f.id]); });
  return out;
}

function spSheetKey(m) {
  const s = spSheetMeasures(m);
  return JSON.stringify([s.time, s.font, s.space, s.simple, s.easier, s.noSpelling, s.aids.toLowerCase()]);
}

function spNeedsAi(m) { return !!(m && (m.simple || m.easier)); }

function spMeasureLabels(m, which = 'all') {
  const out = [];
  if (which !== 'org') {
    if (m.time > 0) out.push(`+${m.time} % Zeit`);
    SP_SHEET_FLAGS.forEach(f => { if (m[f.id]) out.push(f.short); });
    if (m.aids) out.push(`Hilfsmittel: ${m.aids}`);
  }
  if (which !== 'sheet') SP_ORG_FLAGS.forEach(f => { if (m[f.id]) out.push(f.short); });
  return out;
}

function spVariantLabel(m) {
  const parts = spMeasureLabels(spSheetMeasures(m), 'sheet');
  return '🧩 ' + (parts.length ? parts.join(' · ') : 'Nachteilsausgleich');
}

function spNeedLabels(e, short) {
  return e.needs.map(id => { const n = SP_NEEDS.find(x => x.id === id); return n ? (short ? n.short : n.label) : id; });
}

/* Wer im Kurs welche Testfassung braucht. Abgelaufene Hinweise zählen nicht. */
function courseSupportGroups(course) {
  const today = toISODate(new Date());
  const groups = new Map();
  const org = [];
  const expired = [];
  let withHints = 0;
  (course && course.students ? course.students : []).forEach(stu => {
    const e = studentSupport(stu.id);
    if (spIsEmpty(e)) return;
    withHints++;
    if (spExpired(e, today)) { expired.push(stu); return; }
    if (spHasSheetMeasures(e)) {
      const key = spSheetKey(e.m);
      if (!groups.has(key)) groups.set(key, { key, m: spSheetMeasures(e.m), students: [] });
      groups.get(key).students.push(stu);
    }
    if (spHasOrgMeasures(e)) org.push({ stu, labels: spMeasureLabels(e.m, 'org') });
  });
  const byName = (a, b) => a.name.localeCompare(b.name, 'de');
  const list = [...groups.values()];
  list.forEach(g => { g.students.sort(byName); g.needsAi = spNeedsAi(g.m); g.label = spVariantLabel(g.m); });
  list.sort((a, b) => (a.needsAi - b.needsAi) || (b.students.length - a.students.length) || a.label.localeCompare(b.label, 'de'));
  org.sort((a, b) => byName(a.stu, b.stu));
  return { groups: list, org, expired, withHints };
}

/* Kurzname für Listen: „Max M.“ */
function spShortName(stu) {
  if (state.privacyMode) return formatDisplayName(stu.name);   // Anonymisierungsmodus am Bildschirm
  const parts = privacyNameParts(stu.name);
  if (parts && parts.first && parts.last) return `${parts.first} ${parts.last.charAt(0)}.`;
  return formatDisplayName(stu.name);
}

function spNameList(students, max = 4) {
  const names = students.map(spShortName);
  return names.length > max ? `${names.slice(0, max).join(', ')} +${names.length - max}` : names.join(', ');
}

/* ---------- Notenrechner: Symbol am Namen ---------- */

function studentSupportBadge(stu) {
  const e = studentSupport(stu.id);
  if (spIsEmpty(e)) return '';
  const expired = spExpired(e);
  const parts = spNeedLabels(e, false).concat(spMeasureLabels(e.m));
  const title = `Förderhinweise${expired ? ' (abgelaufen)' : ''}: ${parts.join(', ') || 'Notiz'}`;
  return `<span class="sp-badge${expired ? ' sp-badge-expired' : ''}" title="${escapeHtml(title)}">🧩</span>`;
}

/* ---------- Schüler-Dialog ---------- */

function renderStudentSupportForm(stuId) {
  const box = document.getElementById('spStudentForm');
  if (!box) return;
  const e = studentSupport(stuId) || normalizeSupport({});
  spFormNeeds = e.needs.slice();
  box.innerHTML = `
    <fieldset class="cp-section sp-section">
      <legend>🧩 Förderhinweise <span class="sp-lock">🔒 nur auf diesem Gerät</span></legend>
      <p class="hint">Gehen nie an die KI und nicht in den Cloud-Sync. Aus den Maßnahmen „Bei Tests“ erstellt die App beim Kurztest automatisch die passende Fassung.</p>
      <label class="sp-label">Förderbedarf</label>
      <div class="cp-chips" id="spNeedChips"></div>
      <label class="sp-label">Bei Tests und Klassenarbeiten</label>
      <div class="sp-measures">
        <label class="sp-time">Zeitverlängerung
          <select id="spTimeInput" class="form-control">
            ${SP_TIME_OPTIONS.map(t => `<option value="${t}" ${t === e.m.time ? 'selected' : ''}>${t ? `+${t} %` : 'keine'}</option>`).join('')}
            ${SP_TIME_OPTIONS.includes(e.m.time) ? '' : `<option value="${e.m.time}" selected>+${e.m.time} %</option>`}
          </select>
        </label>
        ${SP_SHEET_FLAGS.map(f => `
          <label class="sp-check" ${f.hint ? `title="${escapeHtml(f.hint)}"` : ''}>
            <input type="checkbox" id="spM_${f.id}" ${e.m[f.id] ? 'checked' : ''} /> ${escapeHtml(f.label)}${f.ai ? ' <span class="sp-ai">KI</span>' : ''}
          </label>`).join('')}
        <label class="sp-aids">Hilfsmittel
          <input type="text" id="spAidsInput" class="form-control" maxlength="120" placeholder="z. B. Wörterbuch, Taschenrechner" value="${escapeHtml(e.m.aids)}" />
        </label>
      </div>
      <label class="sp-label">Organisatorisch</label>
      <div class="sp-measures sp-measures-org">
        ${SP_ORG_FLAGS.map(f => `<label class="sp-check"><input type="checkbox" id="spM_${f.id}" ${e.m[f.id] ? 'checked' : ''} /> ${escapeHtml(f.label)}</label>`).join('')}
      </div>
      <div class="form-row sp-row">
        <div class="form-group"><label>Notiz</label><textarea id="spNoteInput" class="form-control" rows="2" placeholder="z. B. genehmigt laut Konferenz vom …, Förderplan">${escapeHtml(e.note)}</textarea></div>
        <div class="form-group"><label>Gültig bis</label><input type="date" id="spUntilInput" class="form-control" value="${escapeHtml(e.until)}" />
          ${spExpired(e) ? '<div class="sp-expired-hint">abgelaufen, wird bei Tests nicht mehr berücksichtigt</div>' : ''}</div>
      </div>
    </fieldset>`;
  renderSpNeedChips();
}

function renderSpNeedChips() {
  const box = document.getElementById('spNeedChips');
  if (!box) return;
  box.innerHTML = SP_NEEDS.map(n =>
    `<button type="button" class="cp-chip ${spFormNeeds.includes(n.id) ? 'on' : ''}" onclick="toggleSpNeed('${n.id}')">${escapeHtml(n.label)}</button>`
  ).join('');
}

function toggleSpNeed(id) {
  spFormNeeds = spFormNeeds.includes(id) ? spFormNeeds.filter(x => x !== id) : spFormNeeds.concat(id);
  renderSpNeedChips();
}

function readStudentSupportForm() {
  if (!document.getElementById('spTimeInput')) return null;
  const m = {
    time: parseInt(document.getElementById('spTimeInput').value, 10) || 0,
    aids: document.getElementById('spAidsInput').value
  };
  SP_SHEET_FLAGS.concat(SP_ORG_FLAGS).forEach(f => { m[f.id] = !!document.getElementById('spM_' + f.id)?.checked; });
  return {
    needs: spFormNeeds.slice(),
    m,
    note: document.getElementById('spNoteInput').value.trim(),
    until: document.getElementById('spUntilInput').value
  };
}

/* ---------- Übersicht pro Kurs ---------- */

function openSupportOverview() {
  const course = getActiveCourse();
  if (!course) return;
  spOverviewAll = !course.students.some(s => !spIsEmpty(studentSupport(s.id)));
  renderSupportOverview();
  openModal('supportModal');
}

function toggleSupportOverviewAll(on) {
  spOverviewAll = !!on;
  renderSupportOverview();
}

function renderSupportOverview() {
  const course = getActiveCourse();
  const body = document.getElementById('supportOverviewBody');
  if (!course || !body) return;
  document.getElementById('supportTitle').textContent = `🧩 Förderhinweise · ${course.name}`;
  const info = courseSupportGroups(course);
  const today = toISODate(new Date());
  const rows = course.students.slice().sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map(stu => ({ stu, e: studentSupport(stu.id) }))
    .filter(r => spOverviewAll || !spIsEmpty(r.e));

  const summary = [];
  summary.push(`<strong>${info.withHints}</strong> von ${course.students.length} mit Förderhinweisen.`);
  if (info.groups.length) {
    summary.push(`Für Tests ergeben sich <strong>${info.groups.length}</strong> eigene Fassung${info.groups.length === 1 ? '' : 'en'}:`);
  } else if (info.withHints) {
    summary.push('Keine eigene Testfassung nötig.');
  }
  const groupList = info.groups.length
    ? `<ul class="sp-group-list">${info.groups.map(g => `<li><span class="sp-group-label">${escapeHtml(g.label)}</span>${g.needsAi ? ' <span class="sp-ai">KI</span>' : ''} für ${escapeHtml(spNameList(g.students, 8))}</li>`).join('')}</ul>`
    : '';
  const orgList = info.org.length
    ? `<p class="sp-org-line">Am Testtag: ${info.org.map(o => `${escapeHtml(spShortName(o.stu))} (${escapeHtml(o.labels.join(', '))})`).join(' · ')}</p>`
    : '';
  const expiredLine = info.expired.length
    ? `<p class="sp-expired-hint">Abgelaufen und nicht berücksichtigt: ${escapeHtml(spNameList(info.expired, 8))}</p>` : '';

  document.getElementById('supportSummary').innerHTML = `<p>${summary.join(' ')}</p>${groupList}${orgList}${expiredLine}`;
  document.getElementById('supportShowAll').checked = spOverviewAll;

  if (!course.students.length) {
    body.innerHTML = '<p class="hint" style="padding:10px;">In diesem Kurs sind noch keine Schülerinnen und Schüler angelegt.</p>';
    return;
  }
  if (!rows.length) {
    body.innerHTML = '<p class="hint" style="padding:10px;">Noch keine Förderhinweise. Setz oben das Häkchen „Alle zeigen“ oder klick im Notenrechner auf einen Namen.</p>';
    return;
  }
  body.innerHTML = `
    <table class="sp-table">
      <thead><tr><th>Name</th><th>Förderbedarf</th><th>Bei Tests</th><th>Organisatorisch</th><th>Gültig bis</th><th></th></tr></thead>
      <tbody>${rows.map(({ stu, e }) => {
        const has = !spIsEmpty(e);
        const expired = has && spExpired(e, today);
        return `<tr class="${expired ? 'sp-row-expired' : ''}">
          <td><strong>${escapeHtml(formatDisplayName(stu.name))}</strong>${stu.subClass ? ` <span class="sp-sub">${escapeHtml(stu.subClass)}</span>` : ''}${has && e.note ? `<div class="sp-note">${escapeHtml(e.note)}</div>` : ''}</td>
          <td>${has ? spNeedLabels(e, true).map(l => `<span class="sp-pill">${escapeHtml(l)}</span>`).join(' ') : ''}</td>
          <td>${has ? escapeHtml(spMeasureLabels(e.m, 'sheet').join(', ')) : ''}</td>
          <td>${has ? escapeHtml(spMeasureLabels(e.m, 'org').join(', ')) : ''}</td>
          <td>${has && e.until ? `${escapeHtml(formatGermanDate(e.until))}${expired ? ' <span class="sp-expired-tag">abgelaufen</span>' : ''}` : ''}</td>
          <td><button class="btn btn-xs" onclick="openEditStudentModal('${stu.id}')">${has ? '✏️' : '+ Hinweis'}</button></td>
        </tr>`;
      }).join('')}</tbody>
    </table>`;
}

/* ---------- JSON-Backup ---------- */

function supportBackupPayload() {
  const store = spLoad();
  return Object.keys(store.students).length ? { v: 1, students: store.students } : null;
}

/* Aus einem Backup übernehmen (ergänzt bzw. überschreibt pro Schüler-ID) */
function restoreSupportFromBackup(payload) {
  if (!payload || typeof payload !== 'object' || !payload.students || typeof payload.students !== 'object') return 0;
  const store = spLoad();
  let n = 0;
  Object.entries(payload.students).forEach(([id, raw]) => {
    if (typeof id !== 'string' || !id) return;
    const e = normalizeSupport(raw);
    if (spIsEmpty(e)) return;
    store.students[id] = { ...e, updatedAt: (raw && raw.updatedAt) || new Date().toISOString() };
    n++;
  });
  if (n) spSave();
  return n;
}
