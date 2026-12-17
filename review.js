/* =========================================================
   RÜCKBLICK PRO KLASSE
   Was wurde wann behandelt, welche Leistungsnachweise gab es, wie liefen die Noten?
   Ansicht „Ganze Klasse“ oder eine Schülerin / ein Schüler (für Elterngespräche und Zeugnisse).
   Alles wird lokal berechnet, nichts geht an die KI. Wird vor app.js geladen.
   ========================================================= */

const RV_RANGES = { term: 'Dieses Halbjahr', year: 'Ganzes Schuljahr', all: 'Alles', custom: 'Eigener Zeitraum' };
const RV_COLOR_MAIN = '#257de0';     // Datenfarbe (Klasse bzw. Schüler/in)
const RV_COLOR_CLASS = '#f47230';    // Vergleich: Klassenschnitt in der Schüleransicht
const RV_GRID = '#e7e7e7';
const RV_AXIS = '#c2c2c2';

let rvState = { courseId: null, range: 'term', from: '', to: '', view: 'class' };

/* ---------- Zeitraum ---------- */

function rvSchoolYearRange(course) {
  const term = cuGuessTermRange(course);
  const start = term && term.from ? new Date(term.from + 'T12:00:00') : new Date();
  const y = start.getMonth() >= 7 ? start.getFullYear() : start.getFullYear() - 1;
  const st = scState(course);
  if (st) {
    const sy = scSchoolYear(y, st);
    if (sy && sy.from && sy.to) return { from: sy.from, to: sy.to };
  }
  return { from: `${y}-08-01`, to: `${y + 1}-07-31` };
}

function rvRange(course) {
  if (rvState.range === 'custom' && rvState.from && rvState.to) return { from: rvState.from, to: rvState.to };
  if (rvState.range === 'year') return rvSchoolYearRange(course);
  if (rvState.range === 'all') {
    const dates = state.lessons.filter(l => l.courseId === course.id && l.date).map(l => l.date)
      .concat(course.assessments.map(a => a.date).filter(Boolean));
    const today = toISODate(new Date());
    return { from: dates.length ? dates.sort()[0] : today, to: today };
  }
  return cuGuessTermRange(course);
}

/* ---------- Daten ---------- */

function rvIsLowBetter(course) { return course.scale !== '0-15'; }

/* Note 1–6 für die Verteilung (bei Punkten über die übliche Umrechnung) */
function rvGradeBucket(val, scale) {
  if (scale === '0-15') {
    const p = Math.round(val);
    return p >= 13 ? 1 : p >= 10 ? 2 : p >= 7 ? 3 : p >= 4 ? 4 : p >= 1 ? 5 : 6;
  }
  return Math.min(6, Math.max(1, Math.round(val)));
}

function rvAtRisk(val, course) {
  if (val === null || val === undefined) return false;
  return rvIsLowBetter(course) ? val >= 4.5 : val < 4.5;
}

function rvMean(vals) {
  const v = vals.filter(x => x !== null && x !== undefined && !isNaN(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

function rvData(course) {
  const range = rvRange(course);
  const inRange = (d) => d && d >= range.from && d <= range.to;
  const today = toISODate(new Date());
  const lessons = state.lessons.filter(l => l.courseId === course.id && inRange(l.date)).sort((a, b) => a.date.localeCompare(b.date));
  const past = lessons.filter(l => l.date <= today);
  const held = past.filter(l => l.status !== 'cancelled');
  const cancelled = past.filter(l => l.status === 'cancelled');
  const covered = cuCoveredLessons(course.id, range.from, range.to);

  // Leistungsnachweise im Zeitraum (ohne Datum zählen immer mit)
  const assessments = course.assessments
    .filter(a => !a.date || inRange(a.date))
    .slice()
    .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  const rangeCourse = { ...course, assessments };
  const cats = Object.fromEntries(course.categories.map(c => [c.id, c]));
  const assRows = assessments.map(a => {
    const vals = course.students.map(s => parseGradeValue(s.grades[a.id], course.scale, a)).filter(v => v !== null);
    const dist = [0, 0, 0, 0, 0, 0];
    vals.forEach(v => { dist[rvGradeBucket(v, course.scale) - 1]++; });
    return { a, cat: cats[a.categoryId], avg: rvMean(vals), n: vals.length, dist };
  });

  // Schülerinnen und Schüler
  const dated = assRows.filter(r => r.a.date);
  const half = Math.ceil(dated.length / 2);
  const students = course.students.slice().sort((x, y) => x.name.localeCompare(y.name, 'de')).map(stu => {
    const res = computeStudentResults(rangeCourse, stu);
    const missing = assessments.filter(a => parseGradeValue(stu.grades[a.id], course.scale, a) === null);
    const val = (a) => parseGradeValue(stu.grades[a.id], course.scale, a);
    let trend = null;
    if (dated.length >= 2) {
      const first = rvMean(dated.slice(0, half).map(r => val(r.a)));
      const second = rvMean(dated.slice(half).map(r => val(r.a)));
      if (first !== null && second !== null) {
        const better = rvIsLowBetter(course) ? first - second : second - first;
        const step = rvIsLowBetter(course) ? 0.5 : 1.5;
        trend = better >= step ? 'up' : better <= -step ? 'down' : 'same';
      }
    }
    const part = { count: 0, vals: [], notes: [] };
    held.forEach(les => {
      const e = les.participation && les.participation[stu.id];
      if (!e) return;
      if (e.val) {
        const n = symbolToNumericGrade(e.val, course.scale);
        if (n !== null) { part.count++; part.vals.push(n); }
      }
      if (e.note) part.notes.push({ date: les.date, topic: les.topic || '', note: e.note });
    });
    return { stu, res, missing, trend, part: { ...part, avg: rvMean(part.vals) } };
  });
  const totals = students.map(s => s.res.total).filter(v => v !== null);
  const dist = [0, 0, 0, 0, 0, 0];
  totals.forEach(v => { dist[rvGradeBucket(v, course.scale) - 1]++; });

  // Stoffverteilung: Stunden je Einheit
  const plan = courseCurriculum(course).plan;
  const units = (plan && Array.isArray(plan.items) ? plan.items : [])
    .filter(it => it.kind === 'unit' && it.from && (it.to || it.from) >= range.from && it.from <= range.to)
    .sort((a, b) => a.from.localeCompare(b.from));

  return { range, lessons, past, held, cancelled, covered, assessments, assRows, students, courseAvg: rvMean(totals), dist, units, today };
}

/* ---------- Dialog ---------- */

function openReviewModal(courseId) {
  const course = state.courses.find(c => c.id === courseId) || getActiveCourse();
  if (!course) return;
  rvState = { courseId: course.id, range: 'term', from: '', to: '', view: 'class' };
  // erst sichtbar machen, damit die Diagramme ihre echte Breite kennen
  openModal('reviewModal');
  renderReviewModal();
  document.querySelector('#reviewModal .modal').scrollTop = 0;
}

function rvCourse() {
  return state.courses.find(c => c.id === rvState.courseId) || getActiveCourse();
}

function setReviewCourse(id) {
  rvState.courseId = id;
  rvState.view = 'class';
  renderReviewModal();
}

function setReviewRange(v) {
  const course = rvCourse();
  if (v === 'custom' && !rvState.from) {
    const r = rvRange(course);
    rvState.from = r.from; rvState.to = r.to;
  }
  rvState.range = v;
  renderReviewModal();
}

function setReviewDates() {
  const f = document.getElementById('rvFrom').value;
  const t = document.getElementById('rvTo').value;
  if (f && t && f <= t) { rvState.from = f; rvState.to = t; rvState.range = 'custom'; renderReviewModal(); }
}

function setReviewView(v) {
  rvState.view = v || 'class';
  renderReviewModal();
  document.querySelector('#reviewModal .modal').scrollTop = 0;
}

function renderReviewModal() {
  const course = rvCourse();
  if (!course) return;
  if (rvState.view !== 'class' && !course.students.some(s => s.id === rvState.view)) rvState.view = 'class';
  const range = rvRange(course);
  const ctl = document.getElementById('rvControls');
  ctl.innerHTML = `
    <label>Kurs <select class="form-control" onchange="setReviewCourse(this.value)">
      ${state.courses.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === course.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
    </select></label>
    <label>Zeitraum <select class="form-control" onchange="setReviewRange(this.value)">
      ${Object.keys(RV_RANGES).map(k => `<option value="${k}" ${k === rvState.range ? 'selected' : ''}>${RV_RANGES[k]}</option>`).join('')}
    </select></label>
    ${rvState.range === 'custom'
      ? `<label>von <input type="date" id="rvFrom" class="form-control" value="${range.from}" onchange="setReviewDates()" /></label>
         <label>bis <input type="date" id="rvTo" class="form-control" value="${range.to}" onchange="setReviewDates()" /></label>`
      : `<span class="rv-range-text">${formatGermanDate(range.from)} – ${formatGermanDate(range.to)}</span>`}
    <label>Ansicht <select class="form-control" onchange="setReviewView(this.value)">
      <option value="class">Ganze Klasse</option>
      ${course.students.slice().sort((a, b) => a.name.localeCompare(b.name, 'de')).map(s => `<option value="${escapeHtml(s.id)}" ${s.id === rvState.view ? 'selected' : ''}>${escapeHtml(formatDisplayName(s.name))}</option>`).join('')}
    </select></label>`;
  const data = rvData(course);
  const sheet = document.getElementById('rvSheet');
  if (rvState.view === 'class') renderReviewClass(sheet, course, data);
  else renderReviewStudent(sheet, course, data, course.students.find(s => s.id === rvState.view));
}

function rvHead(course, data, title) {
  const s = typeof schoolInfo === 'function' ? schoolInfo() : { name: '' };
  const summary = courseProfileSummary(course);
  return `<div class="rv-head">
      <div>
        <div class="rv-kicker">${escapeHtml(s.name ? `${s.name} · Rückblick` : 'Rückblick')}</div>
        <h2>${escapeHtml(title)}</h2>
        <div class="rv-sub">${escapeHtml(course.name)}${course.term ? ` · ${escapeHtml(course.term)}` : ''} · ${formatGermanDate(data.range.from)} – ${formatGermanDate(data.range.to)}</div>
        ${summary ? `<div class="rv-sub">${escapeHtml(summary)}</div>` : ''}
      </div>
      <div class="rv-made">Teacher’s Pet<br>Stand ${formatGermanDate(data.today)}</div>
    </div>`;
}

function rvTile(label, value, note, status) {
  return `<div class="rv-tile${status ? ' rv-tile-' + status : ''}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong>${note ? `<small>${escapeHtml(note)}</small>` : ''}</div>`;
}

function rvTrendLabel(t, short) {
  if (t === 'up') return short ? '↗ besser' : '↗ zuletzt besser';
  if (t === 'down') return short ? '↘ schlechter' : '↘ zuletzt schlechter';
  if (t === 'same') return '→ gleich';
  return '–';
}

function rvDistText(dist) {
  return dist.map((n, i) => `${i + 1}: ${n}`).join(' · ');
}

function rvShortDate(iso) {
  return iso ? formatGermanDate(iso).slice(0, 6) : 'o. D.';
}

function rvTopicLine(les) {
  const parts = [les.topic || '(ohne Thema)'];
  if (les.bookInfo) parts.push(les.bookInfo);
  return `<li><span class="rv-date">${rvShortDate(les.date)}</span> ${escapeHtml(parts.join(' · '))}${les.tags ? ` <span class="rv-tags">${escapeHtml(les.tags)}</span>` : ''}</li>`;
}

function rvTopicsHtml(data) {
  if (!data.covered.length) return '<p class="rv-empty">Im Zeitraum sind noch keine Stunden mit Thema dokumentiert.</p>';
  if (data.units.length) {
    const used = new Set();
    const blocks = data.units.map(u => {
      const to = u.to || u.from;
      const les = data.covered.filter(l => l.date >= u.from && l.date <= to);
      les.forEach(l => used.add(l.id));
      const state = to < data.today ? 'abgeschlossen' : u.from > data.today ? 'noch nicht begonnen' : 'läuft';
      return `<div class="rv-unit"><div class="rv-unit-head"><strong>${escapeHtml(u.title || 'Einheit')}</strong>
        <span>geplant ${rvShortDate(u.from)}–${rvShortDate(to)} · ${les.length} ${les.length === 1 ? 'Stunde' : 'Stunden'} · ${state}</span></div>
        ${les.length ? `<ul class="rv-topics">${les.map(rvTopicLine).join('')}</ul>` : ''}</div>`;
    }).join('');
    const rest = data.covered.filter(l => !used.has(l.id));
    return blocks + (rest.length ? `<div class="rv-unit"><div class="rv-unit-head"><strong>Außerhalb der Stoffverteilung</strong><span>${rest.length} ${rest.length === 1 ? 'Stunde' : 'Stunden'}</span></div><ul class="rv-topics">${rest.map(rvTopicLine).join('')}</ul></div>` : '');
  }
  const months = new Map();
  data.covered.forEach(l => {
    const key = l.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(l);
  });
  return [...months.entries()].map(([key, les]) => {
    const d = new Date(key + '-01T12:00:00');
    const label = d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
    return `<div class="rv-unit"><div class="rv-unit-head"><strong>${escapeHtml(label)}</strong><span>${les.length} ${les.length === 1 ? 'Stunde' : 'Stunden'}</span></div><ul class="rv-topics">${les.map(rvTopicLine).join('')}</ul></div>`;
  }).join('');
}

function renderReviewClass(sheet, course, data) {
  const fmt = (v) => formatGrade(v, course.scale);
  const written = data.assRows.filter(r => r.cat && /schriftlich|klassenarbeit|klausur/i.test(r.cat.name)).length;
  const risk = data.students.filter(s => rvAtRisk(s.res.total, course));
  const missingAny = data.students.filter(s => s.missing.length);
  const catHead = course.categories.map(c => `<th>${escapeHtml(c.name.replace(/\s*\(.*\)$/, ''))}</th>`).join('');

  sheet.innerHTML = `
    ${rvHead(course, data, `Rückblick ${course.name}`)}
    <div class="rv-tiles">
      ${rvTile('Stunden gehalten', String(data.held.length), data.cancelled.length ? `${data.cancelled.length} ausgefallen` : 'keine ausgefallen')}
      ${data.units.length
        ? rvTile('Einheiten', `${data.units.filter(u => (u.to || u.from) < data.today).length} von ${data.units.length}`, 'abgeschlossen laut Stoffverteilung')
        : rvTile('Themen', String(new Set(data.covered.map(l => (l.topic || '').trim()).filter(Boolean)).size), 'aus den Stunden')}
      ${rvTile('Leistungsnachweise', String(data.assRows.length), written ? `davon ${written} schriftlich` : '')}
      ${rvTile('Kursschnitt', fmt(data.courseAvg), course.scale === '0-15' ? 'Notenpunkte' : 'Noten 1–6')}
    </div>
    ${risk.length ? `<div class="rv-alert"><span aria-hidden="true">⚠️</span> <strong>Unter „ausreichend“:</strong> ${escapeHtml(risk.map(s => formatDisplayName(s.stu.name)).join(', '))}</div>` : ''}

    <div class="rv-charts">
      <section><h3>Klassenschnitt je Leistungsnachweis</h3><div id="rvChartTrend" class="rv-chart"></div></section>
      <section><h3>Verteilung der Gesamtnoten</h3><div id="rvChartDist" class="rv-chart"></div></section>
    </div>

    <h3>Leistungsnachweise</h3>
    ${data.assRows.length ? `<table class="rv-table">
      <thead><tr><th>Datum</th><th>Leistung</th><th>Kategorie</th><th>Gew.</th><th>Schnitt</th><th>Verteilung (Note: Anzahl)</th><th>Noten</th></tr></thead>
      <tbody>${data.assRows.map(r => `<tr>
        <td>${rvShortDate(r.a.date)}</td><td>${escapeHtml(r.a.title || r.a.name || 'Leistung')}</td><td>${escapeHtml(r.cat ? r.cat.name : '–')}</td>
        <td>${String(r.a.weight || 1).replace('.', ',')}</td><td><strong>${fmt(r.avg)}</strong></td><td class="rv-dist">${r.n ? rvDistText(r.dist) : '–'}</td>
        <td>${r.n} / ${course.students.length}</td></tr>`).join('')}</tbody>
    </table>` : '<p class="rv-empty">Im Zeitraum gibt es noch keine Notenspalte.</p>'}

    <h3>Behandelte Themen</h3>
    ${rvTopicsHtml(data)}
    ${data.cancelled.length ? `<p class="rv-note">Ausgefallen: ${data.cancelled.map(l => rvShortDate(l.date)).join(', ')}</p>` : ''}

    <h3>Schülerinnen und Schüler</h3>
    ${data.students.length ? `<table class="rv-table rv-students">
      <thead><tr><th>Name</th>${catHead}<th>Gesamt</th><th>Tendenz</th><th>Fehlt</th><th>Mitarbeit</th></tr></thead>
      <tbody>${data.students.map(s => `<tr${rvAtRisk(s.res.total, course) ? ' class="rv-risk"' : ''}>
        <td><a href="#" class="rv-name" data-id="${escapeHtml(s.stu.id)}" onclick="setReviewView(this.dataset.id); return false;">${escapeHtml(formatDisplayName(s.stu.name))}</a></td>
        ${course.categories.map(c => `<td>${fmt(s.res.catAverages[c.id])}</td>`).join('')}
        <td><strong>${fmt(s.res.total)}</strong>${rvAtRisk(s.res.total, course) ? ' <span class="rv-flag">⚠️ unter ausreichend</span>' : ''}</td>
        <td>${rvTrendLabel(s.trend, true)}</td>
        <td>${s.missing.length || ''}</td>
        <td>${s.part.count ? `${s.part.count}× · ${fmt(s.part.avg)}` : '–'}</td></tr>`).join('')}</tbody>
    </table>
    <p class="rv-note">Tendenz: erste gegen zweite Hälfte der Leistungsnachweise im Zeitraum. „Fehlt“: Notenspalten ohne Eintrag${missingAny.length ? ` (bei ${missingAny.length} ${missingAny.length === 1 ? 'Kind' : 'Kindern'})` : ''}. Mitarbeit: Einträge aus den Stunden und ihr Schnitt.</p>`
    : '<p class="rv-empty">Noch keine Schülerinnen und Schüler im Kurs.</p>'}`;

  const pts = data.assRows.filter(r => r.avg !== null).map(r => ({ label: r.a.title || 'Leistung', date: r.a.date, y: r.avg, n: r.n }));
  rvLineChart(document.getElementById('rvChartTrend'), course, [{ name: 'Klassenschnitt', color: RV_COLOR_MAIN, points: pts }], pts);
  rvColumnChart(document.getElementById('rvChartDist'), data.dist, course);
}

function renderReviewStudent(sheet, course, data, stu) {
  const fmt = (v) => formatGrade(v, course.scale);
  const row = data.students.find(s => s.stu.id === stu.id);
  const name = formatDisplayName(stu.name);
  const items = data.assRows.map(r => ({ r, v: parseGradeValue(stu.grades[r.a.id], course.scale, r.a) }));
  const sp = typeof studentSupport === 'function' ? studentSupport(stu.id) : null;
  const spText = sp && typeof spIsEmpty === 'function' && !spIsEmpty(sp)
    ? [spNeedLabels(sp).join(', '), spMeasureLabels(sp.m, 'all').join(', '), sp.note].filter(Boolean).join(' · ') : '';

  sheet.innerHTML = `
    ${rvHead(course, data, name)}
    <p class="no-print rv-back"><a href="#" onclick="setReviewView('class'); return false;">← Zurück zur ganzen Klasse</a></p>
    <div class="rv-tiles">
      ${rvTile('Gesamt', fmt(row.res.total), `Kursschnitt ${fmt(data.courseAvg)}`, rvAtRisk(row.res.total, course) ? 'risk' : '')}
      ${course.categories.slice(0, 2).map(c => rvTile(c.name.replace(/\s*\(.*\)$/, ''), fmt(row.res.catAverages[c.id]), `Gewicht ${c.weight} %`)).join('')}
      ${rvTile('Tendenz', rvTrendLabel(row.trend, true), 'erste gegen zweite Hälfte')}
    </div>
    ${rvAtRisk(row.res.total, course) ? `<div class="rv-alert"><span aria-hidden="true">⚠️</span> <strong>Gesamtnote unter „ausreichend“.</strong></div>` : ''}

    <section><h3>Noten im Vergleich zum Klassenschnitt</h3><div id="rvChartStudent" class="rv-chart rv-chart-wide"></div></section>

    <h3>Leistungsnachweise</h3>
    ${items.length ? `<table class="rv-table">
      <thead><tr><th>Datum</th><th>Leistung</th><th>Kategorie</th><th>Note</th><th>Klassenschnitt</th></tr></thead>
      <tbody>${items.map(({ r, v }) => `<tr${v === null ? ' class="rv-missing"' : ''}>
        <td>${rvShortDate(r.a.date)}</td><td>${escapeHtml(r.a.title || 'Leistung')}</td><td>${escapeHtml(r.cat ? r.cat.name : '–')}</td>
        <td><strong>${v === null ? 'fehlt' : escapeHtml(String(stu.grades[r.a.id]))}</strong></td><td>${fmt(r.avg)}</td></tr>`).join('')}</tbody>
    </table>` : '<p class="rv-empty">Im Zeitraum gibt es noch keine Notenspalte.</p>'}

    <h3>Mitarbeit und Beobachtungen</h3>
    <p>${row.part.count ? `${row.part.count} Einträge in ${data.held.length} gehaltenen Stunden, Schnitt ${fmt(row.part.avg)}.` : 'Keine Mitarbeitseinträge im Zeitraum.'}</p>
    ${row.part.notes.length ? `<ul class="rv-topics">${row.part.notes.map(n => `<li><span class="rv-date">${rvShortDate(n.date)}</span> ${escapeHtml(n.note)}${n.topic ? ` <span class="rv-tags">(${escapeHtml(n.topic)})</span>` : ''}</li>`).join('')}</ul>` : ''}
    ${spText ? `<div class="rv-support no-print"><strong>🧩 Förderhinweise</strong> (nur auf diesem Gerät, erscheinen nicht im Druck): ${escapeHtml(spText)}</div>` : ''}`;

  const pts = items.filter(x => x.r.avg !== null || x.v !== null).map(({ r, v }) => ({ label: r.a.title || 'Leistung', date: r.a.date, y: v, cls: r.avg, n: r.n }));
  rvLineChart(document.getElementById('rvChartStudent'), course, [
    { name: name, color: RV_COLOR_MAIN, points: pts.map(p => ({ ...p, y: p.y })) },
    { name: 'Klassenschnitt', color: RV_COLOR_CLASS, points: pts.map(p => ({ ...p, y: p.cls })) }
  ], pts);
}

/* ---------- Diagramme (SVG, Beschriftungen nur per textContent) ---------- */

function rvSvg(tag, attrs, parent) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, v));
  if (parent) parent.appendChild(el);
  return el;
}

function rvTipShow(evt, value, label) {
  const tip = document.getElementById('rvTip');
  if (!tip) return;
  tip.replaceChildren();
  const strong = document.createElement('strong');
  strong.textContent = value;
  const span = document.createElement('span');
  span.textContent = label;
  tip.append(strong, span);
  tip.style.display = 'block';
  const box = document.querySelector('#reviewModal .modal').getBoundingClientRect();
  const r = evt.target.getBoundingClientRect();
  tip.style.left = `${r.left - box.left + r.width / 2}px`;
  tip.style.top = `${r.top - box.top + document.querySelector('#reviewModal .modal').scrollTop - 8}px`;
}

function rvTipHide() {
  const tip = document.getElementById('rvTip');
  if (tip) tip.style.display = 'none';
}

function rvBindTip(el, value, label) {
  el.setAttribute('tabindex', '0');
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${label}: ${value}`);
  el.addEventListener('pointerenter', (e) => rvTipShow(e, value, label));
  el.addEventListener('focus', (e) => rvTipShow(e, value, label));
  el.addEventListener('pointerleave', rvTipHide);
  el.addEventListener('blur', rvTipHide);
}

/* Linien mit Punkten. x = Reihenfolge der Leistungsnachweise; y bei 1–6 umgekehrt (1 oben). */
function rvLineChart(box, course, series, xs) {
  if (!box) return;
  box.replaceChildren();
  if (!xs.length) { box.innerHTML = '<p class="rv-empty">Noch keine Noten im Zeitraum.</p>'; return; }
  // Breite = tatsächliche Breite des Kastens, damit Schrift und Punkte nicht mitskalieren
  const W = Math.max(320, Math.round(box.clientWidth) || 640), H = 230, L = 34, R = 16, T = 26, B = 34;
  const low = rvIsLowBetter(course);
  const yMin = low ? 1 : 0, yMax = low ? 6 : 15;
  const ticks = low ? [1, 2, 3, 4, 5, 6] : [0, 3, 6, 9, 12, 15];
  const yPos = (v) => low ? T + (v - yMin) / (yMax - yMin) * (H - T - B) : T + (yMax - v) / (yMax - yMin) * (H - T - B);
  const step = xs.length > 1 ? (W - L - R - 20) / (xs.length - 1) : 0;
  const xPos = (i) => xs.length > 1 ? L + 10 + i * step : (L + W - R) / 2;
  if (series.length > 1) {
    const legend = document.createElement('div');
    legend.className = 'rv-legend';
    series.forEach(s => {
      const item = document.createElement('span');
      const key = document.createElement('i');
      key.style.background = s.color;
      item.append(key, document.createTextNode(s.name));
      legend.appendChild(item);
    });
    box.appendChild(legend);
  }
  const svg = rvSvg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'rv-svg', role: 'group', 'aria-label': 'Verlauf der Noten' }, box);
  ticks.forEach(t => {
    const y = yPos(t);
    rvSvg('line', { x1: L, x2: W - R, y1: y, y2: y, stroke: RV_GRID, 'stroke-width': 1 }, svg);
    const tx = rvSvg('text', { x: L - 8, y: y + 4, 'text-anchor': 'end', class: 'rv-tick' }, svg);
    tx.textContent = String(t);
  });
  const cap = rvSvg('text', { x: 2, y: 12, class: 'rv-tick' }, svg);
  cap.textContent = '↑ besser';
  const every = Math.max(1, Math.ceil(xs.length / 10));
  xs.forEach((p, i) => {
    if (i % every && i !== xs.length - 1) return;
    const tx = rvSvg('text', { x: xPos(i), y: H - 12, 'text-anchor': 'middle', class: 'rv-tick' }, svg);
    tx.textContent = rvShortDate(p.date);
  });
  series.forEach(s => {
    // Lücke (fehlende Note) unterbricht die Linie
    let d = '', open = false;
    s.points.forEach((p, i) => {
      if (p.y === null || p.y === undefined) { open = false; return; }
      d += `${open ? 'L' : 'M'}${xPos(i).toFixed(1)},${yPos(p.y).toFixed(1)}`;
      open = true;
    });
    if (d) rvSvg('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
  });
  series.forEach(s => {
    s.points.forEach((p, i) => {
      if (p.y === null || p.y === undefined) return;
      const g = rvSvg('g', { class: 'rv-hit' }, svg);
      rvSvg('circle', { cx: xPos(i), cy: yPos(p.y), r: 12, fill: 'transparent' }, g);
      rvSvg('circle', { cx: xPos(i), cy: yPos(p.y), r: 4.5, fill: s.color, stroke: '#ffffff', 'stroke-width': 2 }, g);
      rvBindTip(g, formatGrade(p.y, course.scale), `${s.name} · ${p.label} (${rvShortDate(p.date)})`);
    });
  });
  // Direkte Beschriftung: nur der letzte Wert der ersten Reihe
  const main = series[0].points;
  for (let i = main.length - 1; i >= 0; i--) {
    if (main[i].y === null || main[i].y === undefined) continue;
    const y0 = yPos(main[i].y);
    // nicht auf die andere Linie schreiben: liegt deren Punkt knapp darüber, kommt der Wert unter den Punkt
    const clash = series.slice(1).some(s => {
      const q = s.points[i];
      return q && q.y !== null && q.y !== undefined && yPos(q.y) <= y0 && y0 - yPos(q.y) < 28;
    });
    const tx = rvSvg('text', { x: xPos(i), y: clash ? y0 + 20 : y0 - 10, 'text-anchor': i === 0 ? 'start' : 'end', class: 'rv-val' }, svg);
    tx.textContent = formatGrade(main[i].y, course.scale);
    break;
  }
}

/* Säulen: Anzahl der Gesamtnoten je Note 1–6 */
function rvColumnChart(box, dist, course) {
  if (!box) return;
  box.replaceChildren();
  const total = dist.reduce((a, b) => a + b, 0);
  if (!total) { box.innerHTML = '<p class="rv-empty">Noch keine Gesamtnoten.</p>'; return; }
  const W = Math.max(240, Math.round(box.clientWidth) || 320), H = 230, B = 30, T = 22;
  const max = Math.max(...dist);
  const band = (W - 20) / 6;
  const bw = Math.min(24, band * 0.6);
  const svg = rvSvg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'rv-svg', role: 'group', 'aria-label': 'Verteilung der Gesamtnoten' }, box);
  rvSvg('line', { x1: 10, x2: W - 10, y1: H - B, y2: H - B, stroke: RV_AXIS, 'stroke-width': 1 }, svg);
  dist.forEach((n, i) => {
    const cx = 10 + band * i + band / 2;
    const lab = rvSvg('text', { x: cx, y: H - B + 18, 'text-anchor': 'middle', class: 'rv-tick' }, svg);
    lab.textContent = course.scale === '0-15' ? ['15–13', '12–10', '9–7', '6–4', '3–1', '0'][i] : String(i + 1);
    if (!n) return;
    const h = (H - B - T) * n / max;
    const x = cx - bw / 2, y = H - B - h, r = Math.min(4, h);
    const g = rvSvg('g', { class: 'rv-hit' }, svg);
    rvSvg('rect', { x: cx - band / 2 + 2, y: T - 4, width: band - 4, height: H - B - T + 4, fill: 'transparent' }, g);
    rvSvg('path', { d: `M${x},${H - B}V${y + r}Q${x},${y} ${x + r},${y}H${x + bw - r}Q${x + bw},${y} ${x + bw},${y + r}V${H - B}Z`, fill: RV_COLOR_MAIN }, g);
    const v = rvSvg('text', { x: cx, y: y - 6, 'text-anchor': 'middle', class: 'rv-val' }, g);
    v.textContent = String(n);
    rvBindTip(g, `${n} ${n === 1 ? 'Kind' : 'Kinder'}`, course.scale === '0-15' ? `${['15–13', '12–10', '9–7', '6–4', '3–1', '0'][i]} Punkte` : `Note ${i + 1}`);
  });
}

/* ---------- Drucken ---------- */

/* Diagramme für den Druck in Satzbreite (186 mm) neu zeichnen, sonst wird die Schrift beim Verkleinern winzig. */
function rvPrintLayout(on) {
  const sheet = document.getElementById('rvSheet');
  const modal = document.querySelector('#reviewModal .modal');
  const top = modal ? modal.scrollTop : 0;
  document.body.classList.toggle('rv-print', on);
  if (on && sheet) sheet.style.width = '186mm';
  renderReviewModal();
  if (sheet) sheet.style.width = '';
  if (modal) modal.scrollTop = top;
}

function printReview() {
  rvPrintLayout(true);
  const done = () => { window.removeEventListener('afterprint', done); rvPrintLayout(false); };
  window.addEventListener('afterprint', done);
  const course = state.courses.find(c => c.id === rvState.courseId);
  setPrintTitle('Rückblick ' + (course ? course.name : ''));
  window.print();
}
