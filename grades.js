/* Notenrechner: Noten lesen und berechnen, Tabelle, Kurse, Kategorien, Leistungen, Schüler, Epochalnoten.
   Teil der früheren app.js, wird direkt nach app.js geladen. */

/* =========================================================
   NOTENRECHNER LOGIK
   ========================================================= */
function parseGradeValue(raw, scale, assessment) {
  if (raw === undefined || raw === null) return null;
  const str = String(raw).trim().replace(',', '.');
  if (str === '') return null;

  if (assessment && assessment.mode === 'points' && assessment.maxPoints > 0) {
    const pts = parseFloat(str);
    if (isNaN(pts) || pts < 0) return null;
    // Notenschlüssel aus dem Kurztest: feste Grenzen statt linearer Umrechnung
    const key = assessment.gradeKey;
    if (key && Array.isArray(key.thresholds) && key.thresholds.length) {
      const idx = key.thresholds.findIndex(p => pts >= gradeKeyMinPoints(p, assessment.maxPoints));
      if (scale === '1-6' && key.thresholds.length === 5) return idx === -1 ? 6 : idx + 1;
      if (scale !== '1-6' && key.thresholds.length === 15) return idx === -1 ? 0 : 15 - idx;
    }
    const ratio = Math.min(1, pts / assessment.maxPoints);
    return scale === '1-6'
      ? Math.max(1, Math.min(6, 6 - 5 * ratio))
      : Math.max(0, Math.min(15, ratio * 15));
  }

  if (scale === '1-6') {
    const match = str.match(/^([1-6])([+-])?$/);
    if (match) {
      let val = parseFloat(match[1]);
      if (match[2] === '+') val -= 0.33;
      if (match[2] === '-') val += 0.33;
      return Math.max(1, Math.min(6, val));
    }
    const num = parseFloat(str);
    if (!isNaN(num) && num >= 1 && num <= 6) return num;
    return null;
  } else {
    const num = parseFloat(str);
    if (!isNaN(num) && num >= 0 && num <= 15) return num;
    return null;
  }
}

/* Mindestpunkte für eine Notengrenze in Prozent, auf halbe Punkte aufgerundet (wie im Notenschlüssel am Test) */
function gradeKeyMinPoints(percent, maxPoints) {
  return Math.ceil((percent / 100) * maxPoints * 2 - 1e-9) / 2;
}

function formatGrade(val, scale) {
  if (val === null || val === undefined || isNaN(val)) return '–';
  return val.toFixed(2).replace('.', ',');
}

function gradeColorClass(val, scale) {
  if (val === null || isNaN(val)) return '';
  if (scale === '1-6') return val <= 2.4 ? 'grade-good' : (val <= 4.0 ? 'grade-mid' : 'grade-bad');
  return val >= 10 ? 'grade-good' : (val >= 5 ? 'grade-mid' : 'grade-bad');
}

function computeStudentResults(course, student) {
  const catAverages = {};
  let weightedSum = 0;
  let activeWeightSum = 0;

  course.categories.forEach(cat => {
    const catAss = course.assessments.filter(a => a.categoryId === cat.id);
    let sum = 0, wSum = 0;
    catAss.forEach(ass => {
      const val = parseGradeValue(student.grades[ass.id], course.scale, ass);
      if (val !== null) {
        const w = Number(ass.weight) || 1;
        sum += val * w;
        wSum += w;
      }
    });
    if (wSum > 0) {
      const avg = sum / wSum;
      catAverages[cat.id] = avg;
      const catW = Number(cat.weight) || 0;
      if (catW > 0) {
        weightedSum += avg * catW;
        activeWeightSum += catW;
      }
    } else {
      catAverages[cat.id] = null;
    }
  });

  const total = activeWeightSum > 0 ? weightedSum / activeWeightSum : null;
  return { catAverages, total };
}

function getUniqueSubClasses(course) {
  const set = new Set();
  course.students.forEach(s => { if (s.subClass && s.subClass.trim()) set.add(s.subClass.trim()); });
  return Array.from(set).sort();
}

function getSubClassBadgeStyle(subClass, uniqueList) {
  const idx = Math.max(0, uniqueList.indexOf(subClass)) % SUBCLASS_STYLES.length;
  return SUBCLASS_STYLES[idx];
}

function setSubClassFilter(val) { state.subClassFilter = val; renderGrades(); }
function changeSortMode(val) { state.sortMode = val; saveLocalOnly(); renderGrades(); }

function renderGrades() {
  const course = getActiveCourse();
  if (!course) return;
  // Cursor und Bildlauf überstehen das Neuzeichnen (sonst springt die Tabelle nach jeder Note zurück)
  const act = document.activeElement;
  const keepFocus = act && act.classList && act.classList.contains('grade-input') ? { key: act.dataset.gkey, s: act.selectionStart, e: act.selectionEnd } : null;
  const wrap = document.getElementById('gradeTableWrap');
  const keepScroll = wrap ? { x: wrap.scrollLeft, y: wrap.scrollTop } : null;
  renderCourseProfileBanner(course);

  const privBtn = document.getElementById('privacyToggleBtn');
  // Blickschutz: nur ein Symbol (Auge bzw. durchgestrichenes Auge)
  privBtn.innerHTML = `<svg class="tp-ic"><use href="#${state.privacyMode ? 'i-eye-off' : 'i-eye'}"/></svg>`;
  privBtn.setAttribute('aria-pressed', state.privacyMode ? 'true' : 'false');
  privBtn.title = state.privacyMode ? 'Blickschutz an: Namen gekürzt (antippen zum Ausschalten)' : 'Blickschutz aus: Namen werden voll angezeigt (antippen für Kürzel)';
  privBtn.className = 'tp-top-icon' + (state.privacyMode ? ' on' : '');
  gtToggleMore(false);

  const select = document.getElementById('courseSelect');
  select.innerHTML = state.courses.map(c =>
    `<option value="${c.id}" ${c.id === course.id ? 'selected' : ''}>${escapeHtml(c.name)} (${escapeHtml(c.term || '')})</option>`
  ).join('');

  const subClasses = getUniqueSubClasses(course);
  const subBar = document.getElementById('subClassBar');
  if (subClasses.length > 0) {
    subBar.style.display = 'flex';
    if (state.subClassFilter !== 'ALL' && !subClasses.includes(state.subClassFilter)) state.subClassFilter = 'ALL';
    document.getElementById('subClassPills').innerHTML = [
      `<button class="filter-pill ${state.subClassFilter === 'ALL' ? 'active' : ''}" onclick="setSubClassFilter('ALL')">Alle (${course.students.length})</button>`,
      ...subClasses.map(sc => {
        const count = course.students.filter(s => (s.subClass || '').trim() === sc).length;
        return `<button class="filter-pill ${state.subClassFilter === sc ? 'active' : ''}" onclick="setSubClassFilter('${escapeHtml(sc)}')">Klasse ${escapeHtml(sc)} (${count})</button>`;
      })
    ].join('');
    document.getElementById('sortSelect').value = state.sortMode;
  } else {
    subBar.style.display = 'none';
    state.subClassFilter = 'ALL';
  }

  const totalWeight = course.categories.reduce((acc, c) => acc + (Number(c.weight) || 0), 0);
  const wBadge = document.getElementById('weightBadge');
  wBadge.textContent = `Summe: ${totalWeight} %`;
  wBadge.className = 'weight-badge ' + (Math.abs(totalWeight - 100) < 0.01 ? 'weight-ok' : 'weight-warn');

  document.getElementById('categoryList').innerHTML = course.categories.map(cat => {
    const catAss = course.assessments.filter(a => a.categoryId === cat.id);
    const subSummary = catAss.length
      ? catAss.map(a => `${a.title} (${String(a.weight).replace('.', ',')}×)`).join(', ')
      : 'noch keine Noten';
    return `
      <button class="cat-chip" onclick="openCategoriesModal()" title="${escapeHtml(subSummary)}">
        <span class="cat-dot" style="background:${cat.color};"></span>
        <span>${escapeHtml(cat.name)}</span>
        <strong>${cat.weight} %</strong>
        <small>${catAss.length} ${catAss.length === 1 ? 'Spalte' : 'Spalten'}</small>
      </button>
    `;
  }).join('');

  let visibleStudents = [...course.students];
  if (state.subClassFilter !== 'ALL') {
    visibleStudents = visibleStudents.filter(s => (s.subClass || '').trim() === state.subClassFilter);
  }
  visibleStudents.sort((a, b) => {
    if (state.sortMode === 'subClass') {
      const scA = (a.subClass || 'zzz').toLowerCase();
      const scB = (b.subClass || 'zzz').toLowerCase();
      if (scA !== scB) return scA.localeCompare(scB, 'de');
    }
    return a.name.localeCompare(b.name, 'de');
  });

  const allTotals = course.students.map(s => computeStudentResults(course, s).total).filter(v => v !== null);
  const courseAvg = allTotals.length ? (allTotals.reduce((a, b) => a + b, 0) / allTotals.length) : null;

  let statsHtml = `
    <span class="stat-pill"><strong>${course.students.length}</strong> Schüler·innen</span>
    <span class="stat-pill">${course.scale === '1-6' ? 'Noten 1–6' : 'Punkte 0–15'}</span>
    <span class="stat-pill">Ø <strong>${formatGrade(courseAvg, course.scale)}</strong></span>
  `;
  if (state.subClassFilter !== 'ALL') {
    const subTotals = visibleStudents.map(s => computeStudentResults(course, s).total).filter(v => v !== null);
    const subAvg = subTotals.length ? (subTotals.reduce((a, b) => a + b, 0) / subTotals.length) : null;
    statsHtml += `<span class="stat-pill stat-pill-sub">Ø ${escapeHtml(state.subClassFilter)} <strong>${formatGrade(subAvg, course.scale)}</strong></span>`;
  }
  document.getElementById('courseStats').innerHTML = statsHtml;

  const orderedAssessments = [];
  course.categories.forEach(cat => {
    const inCat = course.assessments.filter(a => a.categoryId === cat.id);
    const catWeightTotal = inCat.reduce((sum, a) => sum + (Number(a.weight) || 1), 0);
    inCat.forEach(a => {
      const pct = catWeightTotal > 0 ? Math.round(((Number(a.weight) || 1) / catWeightTotal) * 100) : 100;
      orderedAssessments.push({ ...a, category: cat, intraPct: pct });
    });
  });

  // „Mitarbeit (aus den Stunden)“ lässt sich zu allen einzelnen Stunden ausklappen (courses.js)
  const oralLes = csOralColLessons(course);
  const isOralAuto = ass => ass.auto === 'lessons';
  const oralHeads = () => oralLes.map(l => `<th class="cs-gt-les${l.partToGrades ? '' : ' cs-om-off'}" title="${escapeHtml((l.topic || 'ohne Thema') + (l.partToGrades ? '' : ' · zählt nicht in die Note'))}">
      <button class="gt-lesopen" onclick="openCockpit('${l.id}')" title="Stunde öffnen"><b>${formatGermanDate(l.date).slice(0, 6)}</b><span class="cs-gt-topic">${escapeHtml(l.topic || '–')}</span></button></th>`).join('');
  const oralCells = stu => oralLes.map(l => {
    const p = l.participation && l.participation[stu.id];
    const val = p && p.val ? (CK_SYMBOL_TEXT[p.val] || p.val) : '';
    const a = l.absent && l.absent[stu.id];
    const note = p && p.note ? String(p.note).trim() : '';
    return `<td class="cs-gt-les${l.partToGrades ? '' : ' cs-om-off'}"${note ? ` title="${escapeHtml(note)}"` : ''}>
      <input type="text" class="grade-input gt-les-input" data-gkey="${stu.id}|les:${l.id}" value="${escapeHtml(val)}" placeholder="·"
        aria-label="${escapeHtml(formatDisplayName(stu.name))}: Mitarbeit ${formatGermanDate(l.date)}" enterkeyhint="next"
        onchange="gtSetLessonGrade('${l.id}', '${stu.id}', this.value)" onkeydown="gridKeyNav(event, '.grade-input')" />
      ${a === 'absent' ? '<small class="cs-abs">fehlt</small>' : a === 'late' ? '<small class="cs-late">spät</small>' : ''}${note ? '<i class="cs-dot cs-dot-note"></i>' : ''}</td>`;
  }).join('');

  document.getElementById('gradeTableHead').innerHTML = `
    <tr>
      <th class="sticky-col">Name ${subClasses.length ? '(Stammklasse)' : ''}</th>
      ${orderedAssessments.map(ass => `
        <th class="gt-col">
          <button class="gt-colhead" onclick="openAssessmentModal('${ass.id}')" title="Spalte bearbeiten (Titel, Gewicht, Punkte)">
            <span class="gt-colcat"><i style="background:${ass.category.color};"></i>${escapeHtml(ass.category.name)}</span>
            <span class="gt-coltitle">${escapeHtml(ass.title)}</span>
            <span class="gt-colmeta">${ass.mode === 'points' ? `${ass.maxPoints} Pkt.${ass.gradeKey ? ' · Schlüssel' : ''}` : 'Note'} · ${String(ass.weight).replace('.', ',')}× (${ass.intraPct} %)</span>
          </button>
          ${Array.isArray(ass.tasks) && ass.tasks.length ? `<button class="gt-colbtn" title="Korrektur je Aufgabe, Auswertung und Rückmeldebögen" onclick="openExamCorrection('${course.id}', '${ass.id}')">✍️ Korrektur</button>` : ''}
          ${isOralAuto(ass) ? `<div class="gt-oral-tools"><button class="cs-gt-toggle" onclick="csToggleOralCols()" aria-expanded="${csOralColsOpen}">${csOralColsOpen ? '◂ Stunden zu' : 'Alle Stunden ▸'}</button>
            <label class="gt-adddate" title="Mitarbeitsnote für ein Datum eintragen: wird an der Stunde gespeichert und zählt in den Schnitt">+ Datum<input type="date" onclick="try { this.showPicker(); } catch (e) {}" onchange="gtAddOralDate(this.value)" aria-label="Mitarbeit für ein Datum eintragen"></label></div>` : ''}
        </th>${isOralAuto(ass) ? oralHeads() : ''}
      `).join('')}
      ${course.categories.map(cat => `
        <th class="cat-avg-col">
          <span class="gt-coltitle">Ø ${escapeHtml(cat.name)}</span>
          <span class="gt-colmeta">${cat.weight} %</span>
        </th>
      `).join('')}
      <th class="total-avg-col">Gesamt</th>
    </tr>
  `;

  const tbody = document.getElementById('gradeTableBody');
  if (visibleStudents.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${orderedAssessments.length + oralLes.length + course.categories.length + 2}" style="padding:24px; color:var(--muted);">Keine Einträge vorhanden.</td></tr>`;
  } else {
    tbody.innerHTML = visibleStudents.map(stu => {
      const res = computeStudentResults(course, stu);
      const sc = (stu.subClass || '').trim();
      const scStyle = sc ? getSubClassBadgeStyle(sc, subClasses) : null;

      return `
        <tr>
          <td class="sticky-col">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; cursor:pointer;" onclick="openEditStudentModal('${stu.id}')">
              <strong>${escapeHtml(formatDisplayName(stu.name))}${studentSupportBadge(stu)}</strong>
              ${sc ? `<span style="font-size:10.5px; font-weight:700; padding:1px 6px; border-radius:999px; background:${scStyle.bg}; color:${scStyle.fg};">${escapeHtml(sc)}</span>` : ''}
            </div>
          </td>
          ${orderedAssessments.map(ass => {
            const rawVal = stu.grades[ass.id] ?? '';
            const parsed = parseGradeValue(rawVal, course.scale, ass);
            const computedHint = (ass.mode === 'points' && parsed !== null)
              ? `<span class="computed-grade">Note: ${formatGrade(parsed, course.scale)}</span>` : '';
            if (isOralAuto(ass)) {
              const r = olStudentAverage(course, stu.id);
              return `
              <td class="gt-oral-avg">
                <button class="gt-oral-val" onclick="csToggleOralCols()" title="${r ? `Schnitt aus ${r.n} ${r.n === 1 ? 'Stunde' : 'Stunden'}. Antippen: alle Stunden zeigen` : 'Noch keine Bewertung. Antippen: alle Stunden zeigen'}">${rawVal ? escapeHtml(rawVal) : '–'}${r ? `<small>${r.n} Std.</small>` : ''}</button>
              </td>${oralCells(stu)}
            `;
            }
            return `
              <td>
                <input type="text" class="grade-input" data-gkey="${stu.id}|${ass.id}" value="${escapeHtml(rawVal)}" placeholder="${ass.mode === 'points' ? 'Pkt' : '–'}"
                  aria-label="${escapeHtml(formatDisplayName(stu.name))}: ${escapeHtml(ass.title || '')}" enterkeyhint="next"
                  oninput="handleGradeInput('${stu.id}', '${ass.id}', this.value)" onchange="gradeCellChanged()" onkeydown="gridKeyNav(event, '.grade-input')" />
                <span id="hint_${stu.id}_${ass.id}">${computedHint}</span>
              </td>${isOralAuto(ass) ? oralCells(stu) : ''}
            `;
          }).join('')}
          ${course.categories.map(cat => {
            const avg = res.catAverages[cat.id];
            return `<td id="cat_${stu.id}_${cat.id}" class="cat-avg-col ${gradeColorClass(avg, course.scale)}">${formatGrade(avg, course.scale)}</td>`;
          }).join('')}
          <td id="tot_${stu.id}" class="total-avg-col ${gradeColorClass(res.total, course.scale)}">${formatGrade(res.total, course.scale)}</td>
        </tr>
      `;
    }).join('');
  }

  document.getElementById('gradeTableFoot').innerHTML = `
    <tr>
      <td class="sticky-col">Durchschnitt (${state.subClassFilter === 'ALL' ? 'Gesamt' : 'Klasse ' + escapeHtml(state.subClassFilter)})</td>
      ${orderedAssessments.map(ass => {
        const vals = visibleStudents.map(s => parseGradeValue(s.grades[ass.id], course.scale, ass)).filter(v => v !== null);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        return `<td>${formatGrade(avg, course.scale)}</td>${isOralAuto(ass) ? oralLes.map(() => '<td class="cs-gt-les"></td>').join('') : ''}`;
      }).join('')}
      ${course.categories.map(cat => {
        const vals = visibleStudents.map(s => computeStudentResults(course, s).catAverages[cat.id]).filter(v => v !== null);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        return `<td>${formatGrade(avg, course.scale)}</td>`;
      }).join('')}
      <td class="total-avg-col">${(() => {
        const vals = visibleStudents.map(s => computeStudentResults(course, s).total).filter(v => v !== null);
        const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
        return formatGrade(avg, course.scale);
      })()}</td>
    </tr>
  `;

  if (keepScroll && wrap) { wrap.scrollLeft = keepScroll.x; wrap.scrollTop = keepScroll.y; }
  if (keepFocus && keepFocus.key) {
    const el = document.querySelector(`#gradeTableBody .grade-input[data-gkey="${CSS.escape(keepFocus.key)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      try { if (keepFocus.s != null) el.setSelectionRange(keepFocus.s, keepFocus.e); } catch (e) {}
    }
  }
}

/* Menü ⋯ der Notentabelle */
function gtToggleMore(open) {
  const menu = document.getElementById('gtMoreMenu');
  const btn = document.getElementById('gtMoreBtn');
  if (!menu || !btn) return;
  const show = typeof open === 'boolean' ? open : menu.hidden;
  menu.hidden = !show;
  btn.setAttribute('aria-expanded', String(show));
}
document.addEventListener('click', ev => {
  const menu = document.getElementById('gtMoreMenu');
  if (menu && !menu.hidden && !ev.target.closest('.gt-more')) gtToggleMore(false);
});

/* Nach einer Note neu zeichnen (Schnitte, Sortierung), aber erst, wenn der Cursor schon im nächsten Feld ist */
let gradeChangeTimer = null;
function gradeCellChanged() {
  clearTimeout(gradeChangeTimer);
  gradeChangeTimer = setTimeout(renderGrades, 0);
}

/* Mit Pfeiltasten und Enter von Feld zu Feld wie in einer Tabellenkalkulation.
   ↑/↓ und Enter (Umschalt+Enter nach oben): gleiche Spalte, nächste Zeile; ←/→ nur am Anfang bzw. Ende des Textes. */
function gridKeyNav(ev, selector) {
  const el = ev.target;
  if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
  let dir = null;
  if (ev.key === 'ArrowDown' || (ev.key === 'Enter' && !ev.shiftKey)) dir = 'down';
  else if (ev.key === 'ArrowUp' || (ev.key === 'Enter' && ev.shiftKey)) dir = 'up';
  else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
    let atEdge = true;
    try {
      const len = el.value.length;
      if (el.selectionStart !== el.selectionEnd) atEdge = false;
      else atEdge = ev.key === 'ArrowLeft' ? el.selectionStart === 0 : el.selectionEnd === len;
    } catch (e) { /* type=number kennt keine Auswahl: immer springen */ }
    if (atEdge) dir = ev.key === 'ArrowLeft' ? 'left' : 'right';
  }
  if (!dir) return;
  const row = el.closest('tr, [data-grid-row]');
  const scope = el.closest('tbody, [data-grid]') || document;
  const rows = Array.from(scope.querySelectorAll(row && row.tagName === 'TR' ? 'tr' : '[data-grid-row]'))
    .filter(r => r.querySelector(selector));
  const ri = rows.indexOf(row);
  const cells = r => Array.from(r.querySelectorAll(selector)).filter(x => !x.disabled && x.offsetParent !== null);
  const ci = cells(row).indexOf(el);
  let target = null;
  if (dir === 'left' || dir === 'right') {
    const list = cells(row);
    target = list[ci + (dir === 'left' ? -1 : 1)];
  } else {
    for (let i = ri + (dir === 'down' ? 1 : -1); i >= 0 && i < rows.length && !target; i += (dir === 'down' ? 1 : -1)) {
      const list = cells(rows[i]);
      target = list[Math.min(ci, list.length - 1)];
    }
  }
  if (ev.key === 'Enter' || target) ev.preventDefault();
  if (!target) { if (ev.key === 'Enter') el.blur(); return; }
  target.focus();
  try { target.select(); } catch (e) {}
}

function handleGradeInput(studentId, assId, value) {
  const course = getActiveCourse();
  const stu = course.students.find(s => s.id === studentId);
  if (!stu) return;
  const trimmed = value.trim();
  if (trimmed === '') delete stu.grades[assId];
  else stu.grades[assId] = trimmed;

  const ass = course.assessments.find(a => a.id === assId);
  const hintEl = document.getElementById(`hint_${studentId}_${assId}`);
  if (hintEl && ass) {
    const parsed = parseGradeValue(trimmed, course.scale, ass);
    hintEl.innerHTML = (ass.mode === 'points' && parsed !== null)
      ? `<span class="computed-grade">Note: ${formatGrade(parsed, course.scale)}</span>` : '';
  }
  const res = computeStudentResults(course, stu);
  course.categories.forEach(cat => {
    const cEl = document.getElementById(`cat_${studentId}_${cat.id}`);
    if (cEl) {
      const avg = res.catAverages[cat.id];
      cEl.className = `cat-avg-col ${gradeColorClass(avg, course.scale)}`;
      cEl.textContent = formatGrade(avg, course.scale);
    }
  });
  const tEl = document.getElementById(`tot_${studentId}`);
  if (tEl) {
    tEl.className = `total-avg-col ${gradeColorClass(res.total, course.scale)}`;
    tEl.textContent = formatGrade(res.total, course.scale);
  }
  commitChange(false);
}

function switchCourse(courseId) {
  state.activeCourseId = courseId;
  state.subClassFilter = 'ALL';
  saveLocalOnly();
  renderGrades();
  if (typeof renderCourses === 'function') renderCourses();
}

/* Kurs anlegen/bearbeiten mit Klassenprofil: openCourseModal, saveCourse in classprofile.js */

function deleteCurrentCourse() {
  if (state.courses.length <= 1 || !confirm('Diesen Kurs wirklich löschen?')) return;
  const delId = editingCourseId || state.activeCourseId;   // im Dialog bearbeiteter Kurs (classprofile.js)
  const delCourse = state.courses.find(c => c.id === delId);
  if (delCourse) removeStudentSupport(delCourse.students.map(s => s.id));
  state.courses = state.courses.filter(c => c.id !== delId);
  if (!state.courses.some(c => c.id === state.activeCourseId)) state.activeCourseId = state.courses[0].id;
  closeModal('courseModal');
  commitChange(true);
  renderAll();
}

function openCategoriesModal() {
  const course = getActiveCourse();
  document.getElementById('categoriesEditorList').innerHTML =
    course.categories.map((cat, idx) => renderCategoryEditorRow(cat, idx)).join('');
  openModal('categoriesModal');
}

function renderCategoryEditorRow(cat, idx) {
  return `
    <div class="cat-edit-row" data-cat-id="${cat.id || ''}">
      <input type="color" value="${cat.color || CAT_COLORS[idx % CAT_COLORS.length]}" style="width:28px; height:32px; border:none; background:none; cursor:pointer;" />
      <input type="text" class="form-control" value="${escapeHtml(cat.name)}" placeholder="Kategoriename" />
      <input type="number" class="form-control" value="${cat.weight}" min="0" max="100" step="5" />
      <button class="btn btn-danger btn-sm" onclick="this.parentElement.remove()">✕</button>
    </div>
  `;
}

function addCategoryRow() {
  const list = document.getElementById('categoriesEditorList');
  const idx = list.children.length;
  list.insertAdjacentHTML('beforeend', renderCategoryEditorRow({ id: uid('cat'), name: '', weight: 20, color: CAT_COLORS[idx % CAT_COLORS.length] }, idx));
}

function saveCategories() {
  const course = getActiveCourse();
  const rows = Array.from(document.querySelectorAll('#categoriesEditorList .cat-edit-row'));
  const nextCats = [];
  rows.forEach(row => {
    const inputs = row.querySelectorAll('input');
    const name = inputs[1].value.trim();
    if (name) {
      nextCats.push({ id: row.dataset.catId || uid('cat'), name, weight: parseFloat(inputs[2].value) || 0, color: inputs[0].value });
    }
  });
  if (nextCats.length === 0) return showToast('Mindestens eine Kategorie erforderlich.');
  course.categories = nextCats;
  closeModal('categoriesModal');
  commitChange(true);
  renderGrades();
}

function openAssessmentModal(assId) {
  const course = getActiveCourse();
  editingAssessmentId = assId;
  const catSelect = document.getElementById('assCatInput');
  catSelect.innerHTML = course.categories.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  if (assId) {
    const ass = course.assessments.find(a => a.id === assId);
    document.getElementById('assessmentModalTitle').textContent = 'Leistungsnachweis / Gewichtung bearbeiten';
    document.getElementById('assTitleInput').value = ass.title;
    catSelect.value = ass.categoryId;
    document.getElementById('assWeightInput').value = ass.weight;
    document.getElementById('assDateInput').value = ass.date || '';
    document.getElementById('assModeInput').value = ass.mode || 'direct';
    document.getElementById('assMaxPointsInput').value = ass.maxPoints || 20;
    document.getElementById('deleteAssBtn').style.display = 'inline-flex';
  } else {
    document.getElementById('assessmentModalTitle').textContent = 'Neuer Leistungsnachweis / Vokabeltest';
    document.getElementById('assTitleInput').value = '';
    if (course.categories.length > 1) catSelect.value = course.categories[1].id;
    document.getElementById('assWeightInput').value = '0.25';
    document.getElementById('assDateInput').value = toISODate(new Date());
    document.getElementById('assModeInput').value = 'direct';
    document.getElementById('assMaxPointsInput').value = '20';
    document.getElementById('deleteAssBtn').style.display = 'none';
  }
  toggleMaxPointsField();
  updateIntraWeightPreview();
  openModal('assessmentModal');
}

function setAssWeight(val) {
  document.getElementById('assWeightInput').value = val;
  updateIntraWeightPreview();
}

function updateIntraWeightPreview() {
  const course = getActiveCourse();
  const catId = document.getElementById('assCatInput').value;
  const cat = course.categories.find(c => c.id === catId);
  const w = parseFloat(document.getElementById('assWeightInput').value) || 0;
  const previewEl = document.getElementById('intraWeightPreview');
  if (!cat || !previewEl) return;

  const others = course.assessments.filter(a => a.categoryId === catId && a.id !== editingAssessmentId);
  const sumOthers = others.reduce((acc, a) => acc + (Number(a.weight) || 1), 0);
  const totalInCat = sumOthers + w;
  const sharePct = totalInCat > 0 ? Math.round((w / totalInCat) * 100) : 100;
  const overallPct = Math.round((sharePct / 100) * (Number(cat.weight) || 0) * 10) / 10;

  previewEl.innerHTML = `<strong>Vorschau in „${escapeHtml(cat.name)}“:</strong> Bei Gewichtung <strong>${String(w).replace('.', ',')}x</strong> macht diese Note aktuell ca. <strong>${sharePct} %</strong> dieser Kategorie aus (~<strong>${String(overallPct).replace('.', ',')} %</strong> der Gesamtnote).`;
}

function toggleMaxPointsField() {
  document.getElementById('maxPointsGroup').style.display =
    document.getElementById('assModeInput').value === 'points' ? 'block' : 'none';
}

function saveAssessment() {
  const course = getActiveCourse();
  const title = document.getElementById('assTitleInput').value.trim();
  if (!title) return showToast('Bitte eine Bezeichnung eingeben.');
  const payload = {
    id: editingAssessmentId || uid('ass'),
    title,
    categoryId: document.getElementById('assCatInput').value,
    weight: parseFloat(document.getElementById('assWeightInput').value) || 1,
    date: document.getElementById('assDateInput').value,
    mode: document.getElementById('assModeInput').value,
    maxPoints: parseFloat(document.getElementById('assMaxPointsInput').value) || 20
  };
  if (editingAssessmentId) {
    const idx = course.assessments.findIndex(a => a.id === editingAssessmentId);
    // weitere Felder (z. B. Notenschlüssel aus dem Kurztest) behalten
    if (idx > -1) course.assessments[idx] = { ...course.assessments[idx], ...payload };
  } else {
    course.assessments.push(payload);
  }
  closeModal('assessmentModal');
  commitChange(true);
  renderGrades();
}

function deleteEditingAssessment() {
  if (!editingAssessmentId || !confirm('Diese Spalte inkl. aller Noten löschen?')) return;
  const course = getActiveCourse();
  course.assessments = course.assessments.filter(a => a.id !== editingAssessmentId);
  course.students.forEach(s => { delete s.grades[editingAssessmentId]; if (s.taskPoints) delete s.taskPoints[editingAssessmentId]; });
  closeModal('assessmentModal');
  commitChange(true);
  renderGrades();
}

function openAddStudentsModal() {
  document.getElementById('defaultSubClassInput').value = '';
  document.getElementById('studentsTextarea').value = '';
  openModal('addStudentsModal');
}

function saveAddedStudents() {
  const course = getActiveCourse();
  const defaultSc = document.getElementById('defaultSubClassInput').value.trim();
  const lines = document.getElementById('studentsTextarea').value.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length === 0) return showToast('Bitte mindestens einen Eintrag eingeben.');

  lines.forEach(line => {
    let name = line;
    let subClass = defaultSc;
    const parenMatch = line.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const semiMatch = line.match(/^(.+?)\s*;\s*([^;]+)\s*$/);
    if (parenMatch) { name = parenMatch[1].trim(); subClass = parenMatch[2].trim(); }
    else if (semiMatch) { name = semiMatch[1].trim(); subClass = semiMatch[2].trim(); }
    course.students.push({ id: uid('stu'), name, subClass, grades: {} });
  });

  closeModal('addStudentsModal');
  commitChange(true);
  renderGrades();
  showToast(`${lines.length} Einträge hinzugefügt.`);
}

function openEditStudentModal(stuId) {
  const course = getActiveCourse();
  const stu = course.students.find(s => s.id === stuId);
  if (!stu) return;
  editingStudentId = stuId;
  document.getElementById('editStudentNameInput').value = stu.name;
  document.getElementById('editStudentSubClassInput').value = stu.subClass || '';
  renderStudentSupportForm(stuId);   // Förderhinweise, nur lokal (support.js)
  const modalBox = document.querySelector('#editStudentModal .modal');
  if (modalBox) modalBox.scrollTop = 0;
  openModal('editStudentModal');
}

function saveEditedStudent() {
  const course = getActiveCourse();
  const stu = course.students.find(s => s.id === editingStudentId);
  if (!stu) return;
  const name = document.getElementById('editStudentNameInput').value.trim();
  if (!name) return showToast('Name darf nicht leer sein.');
  stu.name = name;
  stu.subClass = document.getElementById('editStudentSubClassInput').value.trim();
  const support = readStudentSupportForm();
  if (support) setStudentSupport(stu.id, support);   // eigener lokaler Speicher, nicht im state
  closeModal('editStudentModal');
  commitChange(true);
  renderGrades();
  refreshSupportViews();
}

function deleteEditingStudent() {
  if (!confirm('Diesen Eintrag wirklich entfernen?')) return;
  const course = getActiveCourse();
  course.students = course.students.filter(s => s.id !== editingStudentId);
  removeStudentSupport([editingStudentId]);
  closeModal('editStudentModal');
  commitChange(true);
  renderGrades();
  refreshSupportViews();
}

/* Offene Ansichten mit Förderhinweisen nachziehen (Übersicht, Kurztest-Leiste) */
function refreshSupportViews() {
  if (document.getElementById('supportModal')?.classList.contains('open')) renderSupportOverview();
  if (typeof activeQuickTest !== 'undefined' && activeQuickTest) renderQuickTestTabs();   // Tooltips + Leiste (quicktest.js)
}
