/* =========================================================
   KURSE (courses.js): Kursübersicht als Kacheln, Kursseite als Schaltzentrale
   - Übersicht: eine Kachel je Kurs (nächste Stunde, Schnitt, offene Noten)
   - Kursseite: Kurskopf mit nächster Stunde und Chips (Stunden · Stoff · Material · Klassenarbeiten · Rückblick),
     drei Kennzahlen, Klassenliste (sortierbar), Mitarbeit aus den Stunden (ausklappbar zu allen einzelnen Stunden)
   - Tipp auf ein Kind: Seitenblatt (Handy: Blatt von unten) mit Noten, Mitarbeit, Fehlstunden, Notizen, Förderhinweisen
   - „Volle Notentabelle“ = bisheriger Notenrechner (#csTableView, grades.js), unverändert erreichbar
   Alles wird lokal gerechnet, nichts geht an die KI. Wird nach cockpit.js geladen (nutzt dessen Helfer erst zur Laufzeit).
   ========================================================= */

let csMode = 'home';            // home | course | table
let csSort = { key: 'name', dir: 1 };
let csOralOpen = false;         // Mitarbeit: alle einzelnen Stunden ausgeklappt (Kursseite)
let csOralColsOpen = false;     // dasselbe in der vollen Notentabelle
let csSheetFor = null;          // { kind: 'kid'|'lessons'|'exams', id }

function csIcon(name) { return `<svg class="tp-ic" aria-hidden="true"><use href="#i-${name}"/></svg>`; }
function csToday() { return toISODate(tdNowDate()); }
function csNum(v, digits = 1) {
  if (v === null || v === undefined || isNaN(v)) return '–';
  return v.toFixed(digits).replace('.', ',');
}
function csShortDate(iso) { return formatGermanDate(iso).slice(0, 6); }

/* ---------- Daten ---------- */
function csWrittenCategory(course) {
  const cats = course.categories || [];
  const oral = olOralCategory(course);
  return cats.find(c => c !== oral && /schriftl|klassenarb|klausur|arbeit/i.test(c.name || '')) || cats.find(c => c !== oral) || null;
}

/* Echte, nicht ausgefallene Stunden des Kurses bis heute (neueste zuletzt) */
function csHeldLessons(course) {
  const today = csToday();
  return state.lessons
    .filter(l => l.courseId === course.id && l.status !== 'cancelled' && l.date && l.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date) || ((tdSlotRange(a.slot)?.from || 0) - (tdSlotRange(b.slot)?.from || 0)));
}

/* Stunden, in denen es um einzelne Kinder ging (Mitarbeit, Notiz oder Anwesenheit eingetragen) */
function csOralLessons(course) {
  return csHeldLessons(course).filter(l =>
    l.partToGrades
    || Object.values(l.participation || {}).some(p => p && (p.val || p.note))
    || Object.keys(l.absent || {}).length);
}

function csStudentInfo(course, stu, held) {
  const res = computeStudentResults(course, stu);
  const oral = olOralCategory(course);
  const written = csWrittenCategory(course);
  let absent = 0, late = 0, recentNote = false;
  const since = addDaysISO(csToday(), -14);
  (held || csHeldLessons(course)).forEach(l => {
    const a = l.absent && l.absent[stu.id];
    if (a === 'absent') absent++;
    else if (a === 'late') late++;
    const p = l.participation && l.participation[stu.id];
    if (p && p.note && String(p.note).trim() && l.date >= since) recentNote = true;
  });
  const sp = studentSupport(stu.id);
  return {
    stu,
    oral: oral ? res.catAverages[oral.id] : null,
    written: written ? res.catAverages[written.id] : null,
    total: res.total,
    absent, late, recentNote,
    support: !spIsEmpty(sp) && !spExpired(sp, csToday())
  };
}

/* Offene Noten: Spalten mit Datum bis heute (oder ohne Datum), bei denen Kindern noch ein Wert fehlt. Die automatische Mitarbeit zählt nicht. */
function csOpenGrades(course) {
  const today = csToday();
  let cells = 0;
  const cols = new Set();
  (course.assessments || []).forEach(a => {
    if (a.auto) return;
    if (a.date && a.date > today) return;
    (course.students || []).forEach(s => {
      const v = s.grades && s.grades[a.id];
      if (v === undefined || v === null || String(v).trim() === '') { cells++; cols.add(a.id); }
    });
  });
  return { cells, cols: cols.size };
}

function csCourseStats(course) {
  const held = csHeldLessons(course);
  const rows = (course.students || []).map(s => csStudentInfo(course, s, held));
  const avg = list => { const v = list.filter(x => x !== null && x !== undefined && !isNaN(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const absences = rows.reduce((n, r) => n + r.absent, 0);
  const slots = rows.length * held.length;
  return {
    rows, held,
    total: avg(rows.map(r => r.total)),
    oral: avg(rows.map(r => r.oral)),
    written: avg(rows.map(r => r.written)),
    open: csOpenGrades(course),
    absences,
    absRate: slots ? absences / slots : null
  };
}

/* Nächste Stunde des Kurses ab jetzt (angelegt oder aus der Vorlage), bis drei Wochen voraus */
function csNextEntry(course) {
  const now = tdNowDate();
  const todayIso = toISODate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i < 21; i++) {
    const iso = addDaysISO(todayIso, i);
    const hit = tdDayEntries(iso).find(e => e.les.courseId === course.id && e.state !== 'cancelled'
      && (i > 0 || !e.range || e.range.to > nowMin));
    if (hit) return { ...hit, iso, isToday: i === 0, isTomorrow: i === 1 };
  }
  return null;
}
function csWhenText(e) {
  if (!e) return '';
  if (e.isToday) return 'Heute';
  if (e.isTomorrow) return 'Morgen';
  const d = parseISODate(e.iso);
  return `${TD_DAY_SHORT[d.getDay()]} ${csShortDate(e.iso)}`;
}

function csMaterialCount(course) {
  return state.lessons.filter(l => l.courseId === course.id).reduce((n, l) => n + tdMaterialCount(l), 0);
}
function csExamColumns(course) { return (course.assessments || []).filter(a => Array.isArray(a.tasks) && a.tasks.length); }

/* ---------- Navigation ---------- */
function csOpenHome() {
  csMode = 'home';
  csCloseSheet();
  switchMainTab('grades');
}
function csOpenCourse(courseId) {
  if (courseId && state.courses.some(c => c.id === courseId)) {
    if (state.activeCourseId !== courseId) { state.activeCourseId = courseId; state.subClassFilter = 'ALL'; saveLocalOnly(); }
  }
  csMode = 'course';
  csCloseSheet();
  switchMainTab('grades');
}
function csOpenTable() {
  csMode = 'table';
  csCloseSheet();
  switchMainTab('grades');
}
function csBackFromTable() { csOpenCourse(state.activeCourseId); }

/* Wird aus switchMainTab('grades') und renderAll aufgerufen */
function renderCourses() {
  const root = document.getElementById('csRoot');
  const table = document.getElementById('csTableView');
  if (!root || !table || !state) return;
  const course = getActiveCourse();
  if (!course && csMode !== 'home') csMode = 'home';
  root.style.display = csMode === 'table' ? 'none' : '';
  table.style.display = csMode === 'table' ? '' : 'none';
  // Neuzeichnen (z. B. nach dem Sync) lässt Seite und Mitarbeit-Tabelle an ihrer Stelle
  const restoreScroll = csMode === 'table' ? null : keepScroll(root, ['.cs-om-wrap']);
  if (csMode === 'home') root.innerHTML = csHomeHtml();
  else if (csMode === 'course') root.innerHTML = csCourseHtml(course);
  else {
    const t = document.getElementById('csTableTitle');
    if (t) t.textContent = course.name;
  }
  if (typeof tdView !== 'undefined' && tdView === 'grades') {
    if (csMode === 'home') tdSetTop('', 'Kurse');
    else if (csMode === 'table') tdSetTop('', 'Notentabelle');
    else tdSetTop('', '');
  }
  document.body.dataset.cs = csMode;
  if (csSheetFor) csRenderSheet();
  if (restoreScroll) restoreScroll();
}

/* ---------- Übersicht ---------- */
function csHomeHtml() {
  if (!state.courses.length) {
    return `<section class="tp-card cs-empty"><h2 class="tp-h">Noch keine Kurse</h2>
      <p class="tp-meta">Lege deinen ersten Kurs an. Klassenliste, Noten und Stunden hängen dann daran.</p>
      <button class="tp-btn tp-btn-petrol" onclick="openCourseModal(false)">${csIcon('plus')} Neuer Kurs</button></section>`;
  }
  const tiles = state.courses.map(c => {
    const st = csCourseStats(c);
    const next = csNextEntry(c);
    const short = tdCourseShort(c);
    const p = courseProfile(c);
    const n = (c.students || []).length;
    const sub = `${c.term ? escapeHtml(c.term) + ' · ' : ''}<span class="cs-nowrap">${n} ${n === 1 ? 'Schüler·in' : 'Schüler·innen'}</span>`;
    return `<button class="tp-card cs-tile" style="--c:${tdCourseColor(c)}" onclick="csOpenCourse('${c.id}')">
      <span class="cs-tile-top">
        ${short.hero ? `<b class="cs-tile-num">${escapeHtml(short.hero)}</b>` : ''}
        <span class="cs-tile-name"><b>${escapeHtml(short.hero ? short.rest || p.subject || c.name : c.name)}</b><small>${sub}</small></span>
      </span>
      <span class="cs-tile-next">${next
        ? `${csIcon('clock')}<span><b>${escapeHtml(csWhenText(next))}${next.range ? ' · ' + escapeHtml(tdSlotText(next)) : ''}</b>${escapeHtml(next.les.topic ? ' · ' + next.les.topic : '')}</span>`
        : `${csIcon('clock')}<span class="tp-meta">Keine Stunde in den nächsten drei Wochen</span>`}</span>
      <span class="cs-tile-stats">
        <span><b>${csNum(st.total)}</b><small>Schnitt</small></span>
        <span${st.open.cells ? ' class="cs-warn"' : ''}><b>${st.open.cells}</b><small>offene Noten</small></span>
        <span><b>${st.absRate === null ? '–' : csNum(st.absRate * 100, 0) + ' %'}</b><small>Fehlquote</small></span>
      </span>
    </button>`;
  }).join('');
  return `<div class="cs-home">${tiles}
    <button class="cs-tile cs-tile-add" onclick="openCourseModal(false)">${csIcon('plus')}<b>Neuer Kurs</b></button>
  </div>`;
}

/* ---------- Kursseite ---------- */
function csCourseHtml(course) {
  const st = csCourseStats(course);
  const next = csNextEntry(course);
  const p = courseProfile(course);
  const missing = courseProfileMissing(course);
  const sub = [`${(course.students || []).length} Schüler·innen`, p.textbook].filter(Boolean).join(' · ');
  const exams = csExamColumns(course);
  const mats = csMaterialCount(course);
  const chip = (icon, label, call, count, active) =>
    `<button class="cs-chip${active ? ' cs-chip-main' : ''}" onclick="${call}">${csIcon(icon)}<span>${label}</span>${count ? `<em>${count}</em>` : ''}</button>`;

  const nextHtml = next ? `
      <div class="tp-lbl">${next.isToday ? 'Heute' : 'Nächste Stunde'}</div>
      <div class="cs-next-when">${escapeHtml(next.isToday ? tdSlotText(next) || 'heute' : csWhenText(next))}</div>
      <div class="tp-meta">${escapeHtml(next.isToday ? '' : tdSlotText(next))}</div>
      <div class="cs-next-topic">${next.les.topic ? escapeHtml(next.les.topic) : '<span class="tp-meta">Noch kein Thema</span>'}</div>
      <div class="cs-next-state ${next.state === 'ok' ? 'ok' : 'warn'}">${next.state === 'ok' ? csIcon('check') + ' Material bereit' : '! ' + escapeHtml(tdStateText(next))}</div>
      <button class="tp-btn tp-btn-plain tp-btn-small cs-next-open" onclick="tdOpenLesson('${escapeHtml(next.key)}')">Stunde öffnen ${csIcon('next')}</button>`
    : `<div class="tp-lbl">Nächste Stunde</div><p class="tp-meta">Keine Stunde in den nächsten drei Wochen. Trage den Kurs im Stundenplan ein.</p>
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="openTimetableModal()">Stundenplan</button>`;

  return `
  <div class="cs-crumbs"><button class="tp-link" onclick="csOpenHome()"><svg class="tp-ic ck-flip"><use href="#i-next"/></svg> Alle Kurse</button></div>
  <div class="cs-grid">
    <section class="tp-card cs-head" style="--c:${tdCourseColor(course)}">
      <div class="cs-head-main">
        <div class="tp-lbl">Kurs${course.term ? ' · ' + escapeHtml(course.term) : ''}</div>
        <h1 class="cs-name">${escapeHtml(course.name)}</h1>
        <div class="cs-sub">${escapeHtml(sub)}</div>
        ${missing.length ? `<button class="cs-profile-hint" onclick="openCourseModal(true, '${course.id}')">Klassenprofil unvollständig: ${escapeHtml(missing.join(', '))} fehlt</button>` : ''}
        <div class="cs-chips">
          ${chip('cal', 'Stunden', `csOpenSheet('lessons')`, st.held.length, true)}
          ${chip('history', 'Stoff', `openCurriculumModal('${course.id}')`)}
          ${chip('file', 'Material', `csOpenMaterial('${course.id}')`, mats)}
          ${chip('pen', 'Klassenarbeiten', `csOpenSheet('exams')`, exams.length)}
          ${chip('spark', 'Rückblick', `openReviewModal('${course.id}')`)}
        </div>
        <button class="cs-gear" onclick="openCourseModal(true, '${course.id}')" title="Kurs &amp; Klassenprofil bearbeiten" aria-label="Kurs und Klassenprofil bearbeiten">⋯</button>
      </div>
      <div class="cs-next">${nextHtml}</div>
    </section>

    <button class="tp-card cs-kpi" onclick="csOpenTable()" title="Volle Notentabelle öffnen">
      <span class="tp-lbl">Kursschnitt</span>
      <b class="cs-kpi-num">${csNum(st.total)}</b>
      <span class="tp-meta">mündlich ${csNum(st.oral)} · schriftlich ${csNum(st.written)}</span>
    </button>
    <button class="tp-card cs-kpi${st.open.cells ? ' cs-kpi-warn' : ''}" onclick="csOpenTable()" title="Volle Notentabelle öffnen">
      <span class="tp-lbl">Offene Noten</span>
      <b class="cs-kpi-num">${st.open.cells}</b>
      <span class="tp-meta">${st.open.cells ? `in ${st.open.cols} ${st.open.cols === 1 ? 'Spalte' : 'Spalten'}` : 'alles eingetragen'}</span>
    </button>
    <button class="tp-card cs-kpi" onclick="csOpenSheet('lessons')" title="Alle Stunden des Kurses">
      <span class="tp-lbl">Fehlquote</span>
      <b class="cs-kpi-num">${st.absRate === null ? '–' : csNum(st.absRate * 100, 1) + ' %'}</b>
      <span class="tp-meta">${st.absences} ${st.absences === 1 ? 'Fehlstunde' : 'Fehlstunden'} in ${st.held.length} ${st.held.length === 1 ? 'Stunde' : 'Stunden'}</span>
    </button>

    ${csClassCard(course, st)}
    ${csOralCard(course)}
  </div>`;
}

function csClassCard(course, st) {
  const head = (key, label, cls = '') => {
    const on = csSort.key === key;
    return `<button class="cs-th${cls}${on ? ' on' : ''}" onclick="csSetSort('${key}')" aria-label="Sortieren nach ${label}">${label}${on ? (csSort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>`;
  };
  const rows = [...st.rows];
  const k = csSort.key;
  rows.sort((a, b) => {
    if (k === 'name') return csSort.dir * a.stu.name.localeCompare(b.stu.name, 'de');
    const va = k === 'absent' ? a.absent : a[k];
    const vb = k === 'absent' ? b.absent : b[k];
    if (va === null || va === undefined) return 1;
    if (vb === null || vb === undefined) return -1;
    return csSort.dir * (va - vb) || a.stu.name.localeCompare(b.stu.name, 'de');
  });
  const maxAbs = Math.max(3, ...rows.map(r => r.absent));
  const body = rows.length ? rows.map(r => {
    const cls = v => `cs-td ${gradeColorClass(v, course.scale)}`;
    return `<button class="cs-tr${csSheetFor && csSheetFor.kind === 'kid' && csSheetFor.id === r.stu.id ? ' sel' : ''}" onclick="csOpenKid('${r.stu.id}')">
      <span class="cs-td-name">${escapeHtml(ckShortName(r.stu.name))}
        ${r.support ? '<i class="cs-dot cs-dot-sp" title="Förderhinweis"></i>' : ''}${r.recentNote ? '<i class="cs-dot cs-dot-note" title="Neue Notiz (14 Tage)"></i>' : ''}</span>
      <span class="${cls(r.oral)}">${csNum(r.oral)}</span>
      <span class="${cls(r.written)}">${csNum(r.written)}</span>
      <span class="${cls(r.total)} cs-col-total">${csNum(r.total)}</span>
      <span class="cs-td${r.absent >= maxAbs ? ' cs-hot' : ''}"${r.late ? ` title="dazu ${r.late}× verspätet"` : ''}>${r.absent}</span>
    </button>`;
  }).join('') : `<div class="tp-empty">Noch keine Schülerinnen und Schüler im Kurs.</div>`;
  return `<section class="tp-card cs-class">
    <div class="tp-row cs-class-top">
      <h2 class="tp-h">Klasse</h2>
      <span class="cs-legend"><i class="cs-dot cs-dot-sp"></i> Förderhinweis <i class="cs-dot cs-dot-note"></i> neue Notiz</span>
      <span class="tp-sp"></span>
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="openAddStudentsModal()" title="Schülerinnen und Schüler hinzufügen">${csIcon('plus')}<span class="tp-hide-sm">Schüler</span></button>
      <button class="tp-btn tp-btn-plain tp-btn-small cs-table-btn" onclick="csOpenTable()">Volle Notentabelle ${csIcon('next')}</button>
    </div>
    <div class="cs-table" role="table">
      <div class="cs-thead">${head('name', 'Name', ' cs-th-name')}${head('oral', 'Mdl.')}${head('written', 'Schr.')}${head('total', 'Ges.', ' cs-col-total')}${head('absent', 'Fehlst.')}</div>
      ${body}
    </div>
  </section>`;
}
function csSetSort(key) {
  if (csSort.key === key) csSort.dir = -csSort.dir;
  else csSort = { key, dir: key === 'absent' || (key !== 'name' && getActiveCourse()?.scale === '0-15') ? -1 : 1 };
  renderCourses();
}

/* ---------- Mitarbeit aus den Stunden: Schnitt und alle einzelnen Stunden ---------- */
function csOralCell(les, stuId) {
  const a = les.absent && les.absent[stuId];
  const p = les.participation && les.participation[stuId];
  const val = p && p.val ? (CK_SYMBOL_TEXT[p.val] || p.val) : '';
  const note = p && p.note ? String(p.note).trim() : '';
  let html = val ? `<b>${escapeHtml(val)}</b>` : '';
  if (a === 'absent') html += '<small class="cs-abs">fehlt</small>';
  else if (a === 'late') html += '<small class="cs-late">spät</small>';
  if (note) html += '<i class="cs-dot cs-dot-note"></i>';
  return { html: html || '<span class="cs-none">·</span>', title: note };
}

function csOralMatrixHtml(course) {
  const lessons = csOralLessons(course);
  if (!lessons.length) return `<p class="tp-meta">Noch keine Stunde mit Bewertungen. Im Stunden-Cockpit unter „Mündlich“ bewerten.</p>`;
  const studs = [...(course.students || [])].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  return `<div class="cs-om-wrap"><table class="cs-om">
    <thead><tr><th class="cs-om-name">Name</th><th class="cs-om-avg">Ø</th>
      ${lessons.map(l => `<th class="${l.partToGrades ? '' : 'cs-om-off'}" title="${escapeHtml((l.topic || 'ohne Thema') + (l.partToGrades ? '' : ' · zählt nicht in die Note'))}">
        <button onclick="openCockpit('${l.id}')"><b>${csShortDate(l.date)}</b><span>${escapeHtml(l.topic || '–')}</span></button></th>`).join('')}</tr></thead>
    <tbody>${studs.map(s => {
      const r = olStudentAverage(course, s.id);
      return `<tr><th class="cs-om-name"><button onclick="csOpenKid('${s.id}')">${escapeHtml(ckShortName(s.name))}</button></th>
        <td class="cs-om-avg ${r ? gradeColorClass(r.avg, course.scale) : ''}">${r ? csNum(r.avg) : '–'}${r ? `<small>${r.n}×</small>` : ''}</td>
        ${lessons.map(l => { const c = csOralCell(l, s.id); return `<td class="${l.partToGrades ? '' : 'cs-om-off'}"${c.title ? ` title="${escapeHtml(c.title)}"` : ''}>${c.html}</td>`; }).join('')}</tr>`;
    }).join('')}</tbody>
  </table></div>
  <p class="tp-meta cs-om-legend">Ø = Spalte „Mitarbeit (aus den Stunden)“ in der Notentabelle. Graue Stunden zählen nicht in die Note (vor dem Cockpit bewertet). Tipp aufs Datum öffnet die Stunde.</p>`;
}

function csOralCard(course) {
  const lessons = csOralLessons(course);
  const rated = lessons.filter(l => l.partToGrades).length;
  const vals = (course.students || []).map(s => olStudentAverage(course, s.id)).filter(Boolean).map(r => r.avg);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return `<section class="tp-card cs-oral${csOralOpen ? ' open' : ''}">
    <button class="cs-oral-toggle" onclick="csToggleOral()" aria-expanded="${csOralOpen}">
      <span><span class="tp-h">Mitarbeit (aus den Stunden)</span>
      <span class="tp-meta">Ø ${csNum(avg)} · ${rated} ${rated === 1 ? 'bewertete Stunde' : 'bewertete Stunden'}${lessons.length > rated ? ` · ${lessons.length - rated} weitere mit Einträgen` : ''}</span></span>
      <span class="cs-oral-btn">${csOralOpen ? 'Einklappen' : 'Alle Stunden ausklappen'} <svg class="tp-ic cs-chev"><use href="#i-next"/></svg></span>
    </button>
    ${csOralOpen ? csOralMatrixHtml(course) : ''}
  </section>`;
}
function csToggleOral() { csOralOpen = !csOralOpen; renderCourses(); }

/* In der vollen Notentabelle (grades.js): Spalte „Mitarbeit (aus den Stunden)“ zu einzelnen Stunden ausklappen */
function csToggleOralCols() { csOralColsOpen = !csOralColsOpen; renderGrades(); }
function csOralColLessons(course) { return csOralColsOpen ? csOralLessons(course) : []; }

/* Mitarbeit direkt in der Notentabelle: Wert gehört zur Stunde (participation) und zählt in den Schnitt der Spalte
   „Mitarbeit (aus den Stunden)“, statt als eigene Spalte daneben zu stehen. Symbole wie im Cockpit (++ + o − −−) oder Noten. */
function gtNormalizeOral(v) {
  const t = String(v || '').trim().replace(/−/g, '-').replace(/\s+/g, '');
  return t;
}
function gtSetLessonGrade(lesId, stuId, value) {
  const les = state.lessons.find(l => l.id === lesId);
  if (!les) return;
  const v = gtNormalizeOral(value);
  const course = state.courses.find(c => c.id === les.courseId);
  if (v && course && symbolToNumericGrade(v, course.scale) === null) {
    showToast(`„${value}“ ist keine gültige Note. Möglich: ++ + o − −− oder eine Note wie 2+.`);
    gradeCellChanged();
    return;
  }
  if (!les.participation || typeof les.participation !== 'object') les.participation = {};
  if (!les.participation[stuId]) les.participation[stuId] = { val: '', note: '' };
  les.participation[stuId].val = v;
  les.partToGrades = true;
  olSyncGrades(les.courseId, [stuId]);
  commitChange();
  gradeCellChanged();
  if (typeof ckRefresh === 'function') ckRefresh();
}
/* „+ Datum“: Stunde des Kurses an diesem Tag nehmen (sonst anlegen) und ihre Spalte zum Eintragen öffnen */
function gtAddOralDate(iso) {
  if (!iso) return;
  const course = getActiveCourse();
  if (!course) return;
  if (iso > csToday()) return showToast('Mitarbeit lässt sich nur für heute oder vergangene Tage eintragen.');
  let les = state.lessons.find(l => l.courseId === course.id && l.date === iso && l.status !== 'cancelled');
  if (!les) {
    les = blankLesson({ courseId: course.id, date: iso, status: 'done' });
    state.lessons.push(les);
  }
  les.partToGrades = true;
  if (!course.assessments.some(a => a.id === olAssessmentId(course))) {
    const cat = olOralCategory(course);
    if (cat) course.assessments.push({ id: olAssessmentId(course), title: 'Mitarbeit (aus den Stunden)', categoryId: cat.id, weight: 1,
      date: toISODate(new Date()), mode: 'direct', maxPoints: 0, auto: 'lessons' });
  }
  commitChange();
  csOralColsOpen = true;
  renderGrades();
  const first = document.querySelector(`#gradeTableBody .gt-les-input[data-gkey$="|les:${CSS.escape(les.id)}"]`);
  if (first) { first.focus(); first.scrollIntoView({ block: 'nearest', inline: 'center' }); }
}

/* ---------- Chips ---------- */
function csOpenMaterial(courseId, week) {
  if (typeof mtFilter !== 'undefined') { mtFilter.course = courseId || ''; mtMode = week ? 'week' : 'lib'; }
  switchMainTab('planner');
  const f = document.getElementById('plannerCourseFilter');
  if (f && [...f.options].some(o => o.value === courseId)) { f.value = courseId; renderPlanner(); }
}
function csNewExam(courseId) {
  csCloseSheet();
  openAiAssistantModal(courseId);
  crPick('exam');
}

/* ---------- Seitenblatt ---------- */
function csOpenKid(stuId) { csOpenSheet('kid', stuId); }
function csOpenSheet(kind, id = null) {
  csSheetFor = { kind, id };
  csRenderSheet();
  document.querySelectorAll('.cs-tr').forEach(b => b.classList.remove('sel'));
  if (kind === 'kid' && csMode === 'course') renderCourses();
  const sh = document.getElementById('csSheet');
  if (sh) { sh.scrollTop = 0; setTimeout(() => sh.querySelector('.cs-sheet-x')?.focus({ preventScroll: true }), 30); }
}
function csCloseSheet() {
  const had = !!csSheetFor;
  csSheetFor = null;
  const sh = document.getElementById('csSheet');
  const bd = document.getElementById('csSheetBackdrop');
  if (sh) { sh.classList.remove('open'); sh.innerHTML = ''; }
  if (bd) bd.classList.remove('open');
  document.body.classList.remove('cs-sheet-open');
  if (had) document.querySelectorAll('.cs-tr.sel').forEach(b => b.classList.remove('sel'));
}
function csRenderSheet() {
  const sh = document.getElementById('csSheet');
  const bd = document.getElementById('csSheetBackdrop');
  const course = getActiveCourse();
  if (!sh || !csSheetFor || !course || typeof tdView === 'undefined' || tdView !== 'grades') { if (sh && csSheetFor && tdView !== 'grades') csCloseSheet(); return; }
  let html = '';
  if (csSheetFor.kind === 'kid') {
    const stu = course.students.find(s => s.id === csSheetFor.id);
    if (!stu) { csCloseSheet(); return; }
    html = csKidSheet(course, stu);
  } else if (csSheetFor.kind === 'lessons') html = csLessonsSheet(course);
  else if (csSheetFor.kind === 'exams') html = csExamsSheet(course);
  sh.innerHTML = html;
  sh.classList.add('open');
  if (bd) bd.classList.add('open');
  document.body.classList.add('cs-sheet-open');
}
function csSheetHead(title, sub, avatar = '') {
  return `<div class="cs-sheet-grip" aria-hidden="true"></div>
    <header class="cs-sheet-head">${avatar}<div><h2>${escapeHtml(title)}</h2><div class="tp-meta">${escapeHtml(sub)}</div></div>
    <span class="tp-sp"></span><button class="tp-btn tp-btn-plain tp-btn-small tp-btn-square cs-sheet-x" onclick="csCloseSheet()" aria-label="Schließen">✕</button></header>`;
}

function csKidSheet(course, stu) {
  const info = csStudentInfo(course, stu);
  const short = ckShortName(stu.name);
  const initials = short.split(/\s+/).map(w => w.charAt(0)).join('').slice(0, 2).toUpperCase();
  const sp = studentSupport(stu.id);
  let spHtml = '';
  if (!spIsEmpty(sp)) {
    const parts = spNeedLabels(sp, false).concat(spMeasureLabels(sp.m));
    const expired = spExpired(sp, csToday());
    spHtml = `<div class="cs-sp${expired ? ' expired' : ''}">🧩 <span>${escapeHtml(parts.join(' · ') || 'Notiz')}${sp.note ? `<small>${escapeHtml(sp.note)}</small>` : ''}${expired ? '<small>abgelaufen</small>' : ''}</span><em>nur lokal</em></div>`;
  }
  // Noten je Kategorie
  const res = computeStudentResults(course, stu);
  const cats = course.categories.map(cat => {
    const list = course.assessments.filter(a => a.categoryId === cat.id);
    if (!list.length) return '';
    return `<div class="cs-gcat"><div class="cs-gcat-h"><span class="cat-dot" style="background:${cat.color}"></span>${escapeHtml(cat.name)} <small>${cat.weight} %</small><span class="tp-sp"></span><b class="${gradeColorClass(res.catAverages[cat.id], course.scale)}">${csNum(res.catAverages[cat.id])}</b></div>
      ${list.map(a => {
        const raw = stu.grades[a.id] ?? '';
        const val = parseGradeValue(raw, course.scale, a);
        const shown = raw === '' ? '<span class="cs-none">offen</span>'
          : a.mode === 'points' ? `${escapeHtml(raw)} Pkt. <small>(${csNum(val)})</small>` : escapeHtml(raw);
        return `<div class="cs-grow"><span>${escapeHtml(a.title)}${a.date ? ` <small>${csShortDate(a.date)}</small>` : ''}</span><b>${shown}</b></div>`;
      }).join('')}</div>`;
  }).join('');
  // Mitarbeit, Fehlstunden, Notizen aus den Stunden
  const held = csHeldLessons(course).slice().reverse();
  const rated = held.filter(l => l.participation && l.participation[stu.id] && l.participation[stu.id].val);
  const missed = held.filter(l => l.absent && l.absent[stu.id]);
  const notes = held.filter(l => l.participation && l.participation[stu.id] && String(l.participation[stu.id].note || '').trim());
  const r = olStudentAverage(course, stu.id);
  return csSheetHead(short, course.name, `<span class="cs-avatar" style="--c:${tdCourseColor(course)}">${escapeHtml(initials)}</span>`) + `
    ${spHtml}
    <section class="cs-sec">
      <div class="tp-lbl">Noten</div>
      <div class="cs-big3">
        <span><small>mündlich</small><b class="${gradeColorClass(info.oral, course.scale)}">${csNum(info.oral)}</b></span>
        <span><small>schriftlich</small><b class="${gradeColorClass(info.written, course.scale)}">${csNum(info.written)}</b></span>
        <span><small>gesamt</small><b class="${gradeColorClass(info.total, course.scale)}">${csNum(info.total)}</b></span>
      </div>
      ${cats || '<p class="tp-meta">Noch keine Notenspalten.</p>'}
    </section>
    <section class="cs-sec">
      <div class="tp-lbl">Mitarbeit aus den Stunden</div>
      <p class="tp-meta">${r ? `Ø ${csNum(r.avg)} aus ${r.n} ${r.n === 1 ? 'Stunde' : 'Stunden'}` : 'Noch keine Bewertung, die in die Note zählt.'}</p>
      ${rated.length ? `<div class="cs-marks">${rated.map(l => `<button class="cs-mark${l.partToGrades ? '' : ' off'}" onclick="openCockpit('${l.id}')" title="${escapeHtml(l.topic || '')}${l.partToGrades ? '' : ' · zählt nicht'}"><b>${escapeHtml(CK_SYMBOL_TEXT[l.participation[stu.id].val] || l.participation[stu.id].val)}</b><small>${csShortDate(l.date)}</small></button>`).join('')}</div>` : ''}
    </section>
    <section class="cs-sec">
      <div class="tp-lbl">Fehlstunden</div>
      <div class="cs-abs-row"><b class="cs-abs-num${info.absent ? ' warn' : ''}">${info.absent}</b><span class="tp-meta">${info.late ? `dazu ${info.late}× verspätet · ` : ''}${missed.length ? 'zuletzt ' + csShortDate(missed[0].date) : 'in ' + held.length + ' Stunden immer da'}</span></div>
      ${missed.length ? `<div class="cs-marks">${missed.map(l => `<button class="cs-mark ${l.absent[stu.id]}" onclick="openCockpit('${l.id}')" title="${escapeHtml(l.topic || '')}"><b>${l.absent[stu.id] === 'late' ? 'spät' : 'fehlt'}</b><small>${csShortDate(l.date)}</small></button>`).join('')}</div>` : ''}
    </section>
    <section class="cs-sec">
      <div class="tp-lbl">Notizen</div>
      ${notes.length ? notes.map(l => `<div class="cs-note"><small>${csShortDate(l.date)}</small> ${escapeHtml(l.participation[stu.id].note)}</div>`).join('') : '<p class="tp-meta">Noch keine Notizen. Im Cockpit beim Kind auf ✎ tippen oder den Vornamen in die Notiz schreiben.</p>'}
    </section>
    <div class="cs-sheet-actions">
      <button class="tp-btn tp-btn-plain" onclick="openEditStudentModal('${stu.id}')">${csIcon('pen')} Bearbeiten</button>
      <button class="tp-btn tp-btn-plain" onclick="csKidReview('${stu.id}')">${csIcon('spark')} Rückblick</button>
    </div>`;
}
function csKidReview(stuId) {
  openReviewModal(state.activeCourseId);
  setReviewView(stuId);
}

function csLessonsSheet(course) {
  const today = csToday();
  const all = state.lessons.filter(l => l.courseId === course.id && l.date)
    .sort((a, b) => b.date.localeCompare(a.date) || ((tdSlotRange(b.slot)?.from || 0) - (tdSlotRange(a.slot)?.from || 0)));
  const upcoming = all.filter(l => l.date > today).reverse().slice(0, 5);
  const past = all.filter(l => l.date <= today);
  const n = (course.students || []).length;
  const row = l => {
    const abs = Object.values(l.absent || {}).filter(v => v === 'absent').length;
    const rated = Object.values(l.participation || {}).filter(p => p && p.val).length;
    const mats = tdMaterialCount(l);
    const bits = [];
    if (l.status === 'cancelled') bits.push('<em class="cs-b-off">fällt aus</em>');
    else {
      if (l.date <= today) bits.push(abs ? `<em class="cs-b-warn">${abs} fehlt</em>` : `<em>${n ? 'alle da' : '–'}</em>`);
      if (rated) bits.push(`<em>${rated} bewertet</em>`);
      if (mats) bits.push(`<em>${mats} Material</em>`);
    }
    return `<button class="cs-lrow" onclick="openCockpit('${l.id}')">
      <span class="cs-ldate"><b>${csShortDate(l.date)}</b><small>${escapeHtml(TD_DAY_SHORT[parseISODate(l.date).getDay()])}${l.slot ? ' · ' + escapeHtml(l.slot) : ''}</small></span>
      <span class="cs-ltopic">${l.topic ? escapeHtml(l.topic) : '<span class="tp-meta">ohne Thema</span>'}<span class="cs-lbits">${bits.join('')}</span></span>
      ${csIcon('next')}</button>`;
  };
  return csSheetHead('Stunden', `${course.name} · ${past.filter(l => l.status !== 'cancelled').length} gehalten`) + `
    <div class="cs-sheet-actions cs-sheet-actions-top">
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="csCloseSheet(); csOpenMaterial('${course.id}', true)">${csIcon('cal')} Wochenplaner</button>
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="csCloseSheet(); csOralOpen = true; renderCourses(); document.querySelector('.cs-oral')?.scrollIntoView({ behavior: 'smooth' })">Mitarbeit je Stunde</button>
    </div>
    ${upcoming.length ? `<section class="cs-sec"><div class="tp-lbl">Als Nächstes</div>${upcoming.map(row).join('')}</section>` : ''}
    <section class="cs-sec"><div class="tp-lbl">Bisher</div>${past.length ? past.map(row).join('') : '<p class="tp-meta">Noch keine Stunden.</p>'}</section>`;
}

function csExamsSheet(course) {
  const cols = csExamColumns(course);
  const n = (course.students || []).length;
  const saved = [];
  state.lessons.filter(l => l.courseId === course.id).forEach(l => (l.generatedMaterials || []).forEach((m, i) => { if (m.kind === 'exam') saved.push({ l, m, i }); }));
  const rules = typeof courseExamRules === 'function' ? courseExamRules(course) : null;
  const p = courseProfile(course);
  return csSheetHead('Klassenarbeiten', course.name) + `
    ${p.exams && (p.exams.perTerm || p.exams.minutes) ? `<p class="tp-meta cs-sec">${p.exams.perTerm ? `${p.exams.perTerm} pro Halbjahr` : ''}${p.exams.perTerm && p.exams.minutes ? ' · ' : ''}${p.exams.minutes ? `${p.exams.minutes} Minuten` : ''}${rules ? ` · ${rules.tasksMin}–${rules.tasksMax} Aufgaben` : ''}</p>` : ''}
    <section class="cs-sec"><div class="tp-lbl">Korrektur</div>
      ${cols.length ? cols.map(a => {
        const done = course.students.filter(s => String(s.grades[a.id] ?? '').trim() !== '').length;
        return `<button class="cs-lrow" onclick="csCloseSheet(); openExamCorrection('${course.id}', '${a.id}')">
          <span class="cs-ldate"><b>${a.date ? csShortDate(a.date) : '–'}</b><small>${a.tasks.length} Aufg.</small></span>
          <span class="cs-ltopic">${escapeHtml(a.title)}<span class="cs-lbits"><em class="${done < n ? 'cs-b-warn' : ''}">${done} von ${n} korrigiert</em></span></span>${csIcon('next')}</button>`;
      }).join('') : '<p class="tp-meta">Noch keine Klassenarbeit als Notenspalte. Nach dem Erstellen „Als Notenspalte übernehmen“ wählen, dann geht die Korrektur je Aufgabe.</p>'}
    </section>
    ${saved.length ? `<section class="cs-sec"><div class="tp-lbl">Gespeichert an Stunden</div>${saved.map(x => `<button class="cs-lrow" onclick="csCloseSheet(); openCockpit('${x.l.id}')">
        <span class="cs-ldate"><b>${csShortDate(x.l.date)}</b><small>${escapeHtml(x.l.slot || '')}</small></span>
        <span class="cs-ltopic">${escapeHtml(x.m.title || 'Klassenarbeit')}</span>${csIcon('next')}</button>`).join('')}</section>` : ''}
    <div class="cs-sheet-actions">
      <button class="tp-btn tp-btn-fox" onclick="csNewExam('${course.id}')">${csIcon('plus')} Neue Klassenarbeit</button>
    </div>`;
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && csSheetFor && !document.querySelector('.modal-backdrop.open')) csCloseSheet();
});
