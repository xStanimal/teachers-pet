/* =========================================================
   STUNDENPLAN (eigener Bereich in der Navigation)
   - Wochenplan als Raster: Zeilen = Stunden (mit Uhrzeit), Spalten = Mo–Fr (optional Sa). Antippen einer Zelle = Kurs wählen.
   - Gleicher Kurs direkt hintereinander = Doppelstunde (ein Eintrag „3./4. Std.“), abschaltbar.
   - Zeiten & Pausen: Unterrichtsbeginn, Stundendauer, Wechselpause, große Pausen nach Stunde n → state.periodTimes.
     Einzelne Zeiten lassen sich direkt in der Zeitspalte ändern.
   - Daten: state.timetable [{ id, dayOfWeek, courseId, slot }] wie bisher, state.scheduleSettings (Einstellungen, Pausen mit id).
   - Die Länge einer Stunde (schLessonMinutes) fließt in die KI-Planung ganzer Stunden ein (Verlaufsplan).
   Wird nach today.js geladen; nutzt dessen Helfer (tdMin, tdHHMM, periodTimes, tdSlotRange, tdCourseColor).
   ========================================================= */

const SCH_DEFAULTS = {
  start: '08:00', duration: 45, gap: 5, count: 8, sat: false, merge: true,
  breaks: [{ id: 'br_2', after: 2, minutes: 20 }, { id: 'br_4', after: 4, minutes: 15 }, { id: 'br_6', after: 6, minutes: 30 }]
};
const SCH_DAY_NAMES = ['', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const SCH_DAY_SHORT = ['', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

let schSettingsOpen = false;
let schPickFor = null;        // { dow, n }

function schSettings() {
  const s = state && state.scheduleSettings && typeof state.scheduleSettings === 'object' ? state.scheduleSettings : {};
  const num = (v, d, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
  return {
    start: tdMin(s.start) != null ? s.start : SCH_DEFAULTS.start,
    duration: num(s.duration, SCH_DEFAULTS.duration, 20, 120),
    gap: num(s.gap, SCH_DEFAULTS.gap, 0, 60),
    count: num(s.count, Array.isArray(state.periodTimes) && state.periodTimes.length ? state.periodTimes.length : SCH_DEFAULTS.count, 1, 14),
    sat: !!s.sat,
    merge: s.merge !== false,
    breaks: Array.isArray(s.breaks) ? s.breaks.filter(b => b && b.after > 0).map(b => ({ id: b.id || uid('br'), after: +b.after, minutes: num(b.minutes, 15, 0, 120) }))
      : SCH_DEFAULTS.breaks.map(b => ({ ...b }))
  };
}
function schDays() { return schSettings().sat ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5]; }

/* Zeiten aus den Einstellungen ausrechnen */
function schComputePeriods(set) {
  const out = [];
  let t = tdMin(set.start);
  for (let n = 1; n <= set.count; n++) {
    out.push({ n, from: tdHHMM(t), to: tdHHMM(t + set.duration) });
    t += set.duration;
    const br = set.breaks.find(b => b.after === n);
    t += br ? br.minutes : set.gap;
  }
  return out;
}

/* Stunden, die das Raster zeigt: gespeicherte Zeiten, bei Bedarf bis zur eingestellten Anzahl ergänzt */
function schPeriods() {
  const set = schSettings();
  const list = periodTimes().slice(0, Math.max(set.count, 1));
  if (list.length < set.count) {
    let t = list.length ? tdMin(list[list.length - 1].to) + set.gap : tdMin(set.start);
    for (let n = list.length + 1; n <= set.count; n++) { list.push({ id: 'pt_' + n, n, from: tdHHMM(t), to: tdHHMM(t + set.duration) }); t += set.duration + set.gap; }
  }
  return list;
}

/* Welche Stunden belegt ein Eintrag? { n, n2 } oder null (z. B. freie Uhrzeit, die zu keiner Stunde passt) */
function schEntrySpan(tt, periods) {
  const r = tdSlotRange(tt.slot);
  if (!r) return null;
  if (r.n) return { n: r.n, n2: r.n2 || r.n };
  const hit = periods.filter(p => tdMin(p.from) < r.to && tdMin(p.to) > r.from);
  return hit.length ? { n: hit[0].n, n2: hit[hit.length - 1].n } : null;
}

/* Raster: map["dow:n"] = { tt, n, n2 }, dazu Einträge, die sich keiner Stunde zuordnen lassen */
function schGrid() {
  const periods = schPeriods();
  const map = {}, loose = [];
  state.timetable.forEach(tt => {
    const sp = schEntrySpan(tt, periods);
    if (!sp || !tdCourse(tt.courseId)) { loose.push(tt); return; }
    for (let n = sp.n; n <= sp.n2; n++) map[tt.dayOfWeek + ':' + n] = { tt, n: sp.n, n2: sp.n2 };
  });
  return { periods, map, loose };
}

/* Länge einer Stunde in Minuten (Summe der Stunden ohne Pausen dazwischen), sonst Stundendauer der Einstellungen */
function schSlotMinutes(slot) {
  const periods = periodTimes();
  const r = tdSlotRange(slot);
  if (r && r.n) {
    const mins = periods.filter(p => p.n >= r.n && p.n <= (r.n2 || r.n)).reduce((s, p) => s + (tdMin(p.to) - tdMin(p.from)), 0);
    if (mins > 0) return mins;
  }
  if (r && r.to > r.from) return r.to - r.from;
  return schSettings().duration;
}
function schLessonMinutes(key) {
  if (!key) return 0;
  const m = /^tt:([^:]+):/.exec(String(key));
  if (m) {
    const tt = state.timetable.find(t => t.id === m[1]);
    return tt ? schSlotMinutes(tt.slot) : 0;
  }
  const les = state.lessons.find(l => l.id === key);
  return les ? schSlotMinutes(les.slot) : 0;
}
/* Stunde, für die gerade Material erstellt wird (Assistent) */
function schCurrentLessonMinutes() {
  const sel = document.getElementById('crLessonSelect');
  const key = (typeof activeAiLessonId !== 'undefined' && activeAiLessonId) || (sel && sel.value) || '';
  return schLessonMinutes(key);
}

/* ---------- Ändern ---------- */
function schSlotText(n, n2) { return n === n2 ? `${n}. Std.` : `${n}./${n2}. Std.`; }

function schSetCell(dow, n, courseId) {
  const { periods, map } = schGrid();
  const set = schSettings();
  const cells = {};
  periods.forEach(p => { const c = map[dow + ':' + p.n]; cells[p.n] = c ? c.tt.courseId : null; });
  // Zelle einer Doppelstunde ändern: nur diese Stunde
  cells[n] = courseId || null;
  const old = state.timetable.filter(tt => tt.dayOfWeek === dow && schEntrySpan(tt, periods) && tdCourse(tt.courseId));
  const keep = state.timetable.filter(tt => !old.includes(tt));
  const runs = [];
  periods.forEach(p => {
    const c = cells[p.n];
    if (!c) return;
    const last = runs[runs.length - 1];
    const forcedSplit = schSplitAt(dow, p.n);
    if (set.merge && last && last.courseId === c && last.n2 === p.n - 1 && !forcedSplit) last.n2 = p.n;
    else runs.push({ courseId: c, n: p.n, n2: p.n });
  });
  const used = new Set();
  const fresh = runs.map(r => {
    const slot = schSlotText(r.n, r.n2);
    const prev = old.find(o => !used.has(o.id) && o.courseId === r.courseId && o.slot === slot)
      || old.find(o => !used.has(o.id) && o.courseId === r.courseId && (schEntrySpan(o, periods) || {}).n === r.n)
      || old.find(o => !used.has(o.id) && o.courseId === r.courseId);
    if (prev) { used.add(prev.id); return { ...prev, slot }; }
    return { id: uid('tt'), dayOfWeek: dow, courseId: r.courseId, slot };
  });
  state.timetable = [...keep, ...fresh];
  commitChange(true);
}
/* Doppelstunde bewusst getrennt? (state.scheduleSettings.splits = ["dow:n"]: zwischen n-1 und n trennen) */
function schSplitAt(dow, n) {
  const s = state.scheduleSettings;
  return !!(s && Array.isArray(s.splits) && s.splits.includes(dow + ':' + n));
}
function schToggleSplit(dow, n) {
  const s = state.scheduleSettings = { ...(state.scheduleSettings || {}) };
  const key = dow + ':' + n;
  const list = Array.isArray(s.splits) ? [...s.splits] : [];
  s.splits = list.includes(key) ? list.filter(k => k !== key) : [...list, key];
  // Einträge des Tages neu zusammensetzen
  const c = schGrid().map[dow + ':' + n];
  schSetCell(dow, n, c ? c.tt.courseId : null);
  schClosePicker();
  renderSchedule();
}

function schPick(dow, n, ev) {
  if (ev) ev.stopPropagation();
  schPickFor = { dow, n };
  renderSchedule();
  const cell = document.querySelector(`.sch-cell[data-cell="${dow}:${n}"]`);
  if (cell) cell.focus();
}
function schClosePicker() {
  if (!schPickFor) return;
  schPickFor = null;
  const p = document.getElementById('schPicker');
  if (p) p.remove();
  document.querySelectorAll('.sch-cell.picking').forEach(c => c.classList.remove('picking'));
}
function schChoose(courseId) {
  if (!schPickFor) return;
  const { dow, n } = schPickFor;
  schSetCell(dow, n, courseId);
  schPickFor = null;
  renderSchedule();
  const cell = document.querySelector(`.sch-cell[data-cell="${dow}:${n}"]`);
  if (cell) cell.focus();
  if (typeof renderToday === 'function' && typeof tdView !== 'undefined' && tdView === 'today') renderToday();
}
function schRemoveLoose(id) {
  state.timetable = state.timetable.filter(t => t.id !== id);
  commitChange(true);
  renderSchedule();
}

/* Einstellungen */
function schToggleSettings() { schSettingsOpen = !schSettingsOpen; renderSchedule(); }
function schReadSettingsForm() {
  const root = document.getElementById('schSettings');
  if (!root) return schSettings();
  const v = k => root.querySelector(`[data-k="${k}"]`);
  const breaks = [...root.querySelectorAll('.sch-break')].map(row => ({
    id: row.dataset.id || uid('br'),
    after: parseInt(row.querySelector('[data-b="after"]').value, 10) || 0,
    minutes: parseInt(row.querySelector('[data-b="minutes"]').value, 10) || 0
  })).filter(b => b.after > 0);
  return {
    ...(state.scheduleSettings || {}),
    start: v('start').value || SCH_DEFAULTS.start,
    duration: parseInt(v('duration').value, 10) || SCH_DEFAULTS.duration,
    gap: parseInt(v('gap').value, 10) || 0,
    count: parseInt(v('count').value, 10) || SCH_DEFAULTS.count,
    sat: v('sat').checked,
    merge: v('merge').checked,
    breaks
  };
}
function schSaveSettings(applyTimes) {
  state.scheduleSettings = schReadSettingsForm();
  if (applyTimes) {
    const old = Array.isArray(state.periodTimes) ? state.periodTimes : [];
    state.periodTimes = schComputePeriods(schSettings()).map(p => ({ id: (old.find(o => o.n === p.n) || {}).id || uid('pt'), ...p }));
  }
  commitChange(true);
  renderSchedule();
  if (applyTimes) showToast('Zeiten gespeichert.');
}
function schAddBreak() {
  const set = schReadSettingsForm();
  const used = set.breaks.map(b => b.after);
  let after = 1;
  while (used.includes(after) && after < set.count) after++;
  set.breaks.push({ id: uid('br'), after, minutes: 15 });
  state.scheduleSettings = set;
  commitChange(true);
  renderSchedule();
}
function schRemoveBreak(id) {
  const set = schReadSettingsForm();
  set.breaks = set.breaks.filter(b => b.id !== id);
  state.scheduleSettings = set;
  commitChange(true);
  renderSchedule();
}
/* Einzelne Zeit direkt in der Zeitspalte ändern */
function schSetTime(n, key, value) {
  if (tdMin(value) == null) return;
  const list = schPeriods().map(p => ({ ...p }));
  const p = list.find(x => x.n === n);
  if (!p) return;
  p[key] = value;
  if (tdMin(p.to) <= tdMin(p.from)) { showToast('Das Ende muss nach dem Beginn liegen.'); renderSchedule(); return; }
  const old = Array.isArray(state.periodTimes) ? state.periodTimes : [];
  state.periodTimes = list.map(x => ({ id: (old.find(o => o.n === x.n) || {}).id || x.id || uid('pt'), n: x.n, from: x.from, to: x.to }));
  commitChange(true);
  renderSchedule();
}

/* ---------- Zeichnen ---------- */
function renderSchedule() {
  const root = document.getElementById('planView');
  if (!root || !state) return;
  const set = schSettings();
  const days = schDays();
  const { periods, map, loose } = schGrid();
  const todayDow = tdNowDate().getDay();
  const nCourses = state.courses.length;
  const total = state.timetable.reduce((sum, tt) => sum + tdSlotCount(tt.slot), 0);
  const minutesWeek = state.timetable.reduce((s, tt) => s + (tdCourse(tt.courseId) ? schSlotMinutes(tt.slot) : 0), 0);

  let rows = '';
  periods.forEach((p, i) => {
    const prev = periods[i - 1];
    const pause = prev ? tdMin(p.from) - tdMin(prev.to) : 0;
    if (prev && pause >= 10) rows += `<tr class="sch-pause"><th></th><td colspan="${days.length}"><span>Pause · ${pause} Min.</span></td></tr>`;
    rows += `<tr><th class="sch-time" scope="row"><b>${p.n}.</b>
      <span><input type="time" value="${p.from}" aria-label="Beginn ${p.n}. Stunde" onchange="schSetTime(${p.n}, 'from', this.value)">
      <input type="time" value="${p.to}" aria-label="Ende ${p.n}. Stunde" onchange="schSetTime(${p.n}, 'to', this.value)"></span></th>`;
    days.forEach(d => {
      const c = map[d + ':' + p.n];
      if (c && c.n !== p.n) return;                 // Teil einer Doppelstunde: Zelle oben hat rowspan
      const span = c ? periods.filter(x => x.n >= c.n && x.n <= c.n2).length + (c.n2 > c.n ? schPauseRows(periods, c.n, c.n2) : 0) : 1;
      const course = c ? tdCourse(c.tt.courseId) : null;
      const picking = schPickFor && schPickFor.dow === d && schPickFor.n === p.n;
      rows += `<td class="sch-td${d === todayDow ? ' today' : ''}"${span > 1 ? ` rowspan="${span}"` : ''}>
        <button class="sch-cell${course ? ' on' : ''}${picking ? ' picking' : ''}" data-cell="${d}:${p.n}" style="${course ? `--c:${tdCourseColor(course)}` : ''}"
          onclick="schPick(${d}, ${p.n}, event)" aria-label="${SCH_DAY_NAMES[d]}, ${p.n}. Stunde: ${course ? escapeHtml(course.name) : 'frei'}">
          ${course ? `<b>${escapeHtml(course.name)}</b><small>${c.n2 > c.n ? `${c.n2 - c.n > 1 ? `${c.n2 - c.n + 1} Stunden` : 'Doppelstunde'} · ${schSlotMinutes(c.tt.slot)} Min.` : `${schSlotMinutes(c.tt.slot)} Min.`}</small>` : '<span class="sch-plus">+</span>'}
        </button>${picking ? schPickerHtml(d, p.n, c) : ''}</td>`;
    });
    rows += '</tr>';
  });

  root.innerHTML = `
    <section class="sch-head">
      <div class="sch-kpis">
        <span class="stat-pill"><strong>${total}</strong> ${total === 1 ? 'Stunde' : 'Stunden'} pro Woche</span>
        <span class="stat-pill"><strong>${String(Math.round(minutesWeek / 6) / 10).replace('.', ',')}</strong> Zeitstunden Unterricht</span>
        <span class="stat-pill">${set.duration} Min. je Stunde</span>
      </div>
      <span class="tp-sp"></span>
      <button class="tp-btn tp-btn-white tp-btn-small" onclick="schToggleSettings()" aria-expanded="${schSettingsOpen}"><svg class="tp-ic"><use href="#i-clock"/></svg> Zeiten &amp; Pausen</button>
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="openSchoolCalendarModal()"><svg class="tp-ic"><use href="#i-cal"/></svg> Ferien</button>
    </section>
    ${schSettingsOpen ? schSettingsHtml(set) : ''}
    ${!nCourses ? `<section class="tp-card sch-empty"><p>Lege zuerst einen Kurs an, dann kannst du ihn hier in den Stundenplan setzen.</p>
      <button class="tp-btn tp-btn-petrol" onclick="openCourseModal(false)">+ Kurs anlegen</button></section>` : ''}
    <section class="tp-card sch-card">
      <div class="sch-wrap"><table class="sch-table">
        <thead><tr><th class="sch-time-h">Zeit</th>${days.map(d => `<th class="${d === todayDow ? 'today' : ''}">${SCH_DAY_SHORT[d]}<span>${SCH_DAY_NAMES[d]}</span></th>`).join('')}</tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
      <p class="sch-hint">Zelle antippen und Kurs wählen. ${set.merge ? 'Gleicher Kurs direkt hintereinander wird eine Doppelstunde.' : 'Jede Stunde bleibt einzeln.'} Uhrzeiten lassen sich direkt links ändern.</p>
    </section>
    ${loose.length ? `<section class="tp-card sch-loose"><h2 class="tp-h">Weitere Einträge</h2>
      <p class="tp-meta">Diese Einträge passen zu keiner Stunde im Raster (z. B. eigene Uhrzeit).</p>
      ${loose.map(tt => { const c = tdCourse(tt.courseId); return `<div class="sch-loose-row"><b>${SCH_DAY_NAMES[tt.dayOfWeek] || '?'}</b> · ${escapeHtml(tt.slot || '–')} · ${escapeHtml(c ? c.name : 'Kurs gelöscht')}
        <button class="tp-btn tp-btn-plain tp-btn-small" onclick="schRemoveLoose('${tt.id}')">Entfernen</button></div>`; }).join('')}</section>` : ''}`;
}
function schPauseRows(periods, n, n2) {
  let k = 0;
  periods.forEach((p, i) => {
    const prev = periods[i - 1];
    if (prev && p.n > n && p.n <= n2 && tdMin(p.from) - tdMin(prev.to) >= 10) k++;
  });
  return k;
}
function schPickerHtml(dow, n, c) {
  const cur = c ? c.tt.courseId : '';
  const isDouble = c && c.n2 > c.n;
  const canSplit = schSettings().merge && (schSplitAt(dow, n) || (n > 1 && schGrid().map[dow + ':' + (n - 1)] && schGrid().map[dow + ':' + (n - 1)].tt.courseId === cur));
  return `<div id="schPicker" class="sch-picker" role="dialog" aria-label="Kurs wählen" onclick="event.stopPropagation()">
    <div class="sch-picker-h">${SCH_DAY_NAMES[dow]}, ${n}. Stunde</div>
    ${state.courses.map(co => `<button class="${co.id === cur ? 'on' : ''}" style="--c:${tdCourseColor(co)}" onclick="schChoose('${co.id}')"><i></i>${escapeHtml(co.name)}</button>`).join('')}
    ${cur ? `<button class="sch-free" onclick="schChoose(null)">Frei (entfernen)</button>` : ''}
    ${isDouble ? `<p class="sch-picker-note">Doppelstunde: Änderung gilt für diese ${n}. Stunde.</p>` : ''}
    ${canSplit ? `<button class="sch-free" onclick="schToggleSplit(${dow}, ${n})">${schSplitAt(dow, n) ? 'Mit der Stunde davor zusammenfassen' : 'Von der Stunde davor trennen'}</button>` : ''}
  </div>`;
}
function schSettingsHtml(set) {
  return `<section class="tp-card sch-settings" id="schSettings">
    <div class="sch-set-grid">
      <label>Unterrichtsbeginn<input type="time" data-k="start" value="${set.start}"></label>
      <label>Dauer einer Stunde<span class="sch-unit"><input type="number" data-k="duration" min="20" max="120" step="5" value="${set.duration}"> Min.</span></label>
      <label>Wechsel zwischen Stunden<span class="sch-unit"><input type="number" data-k="gap" min="0" max="30" value="${set.gap}"> Min.</span></label>
      <label>Stunden pro Tag<input type="number" data-k="count" min="1" max="14" value="${set.count}"></label>
    </div>
    <div class="sch-breaks"><b>Große Pausen</b>
      ${set.breaks.map(b => `<span class="sch-break" data-id="${b.id}">nach der <input type="number" data-b="after" min="1" max="13" value="${b.after}">. Stunde
        <input type="number" data-b="minutes" min="0" max="120" step="5" value="${b.minutes}"> Min.
        <button class="sch-x" onclick="schRemoveBreak('${b.id}')" aria-label="Pause entfernen">✕</button></span>`).join('')}
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="schAddBreak()">+ Pause</button>
    </div>
    <div class="sch-checks">
      <label><input type="checkbox" data-k="merge" ${set.merge ? 'checked' : ''} onchange="schSaveSettings(false)"> Gleicher Kurs hintereinander = Doppelstunde</label>
      <label><input type="checkbox" data-k="sat" ${set.sat ? 'checked' : ''} onchange="schSaveSettings(false)"> Samstag anzeigen</label>
    </div>
    <div class="sch-set-actions">
      <span class="tp-meta">Daraus: ${schComputePeriods(set).slice(0, 4).map(p => `${p.n}. ${p.from}–${p.to}`).join(' · ')} …</span>
      <span class="tp-sp"></span>
      <button class="tp-btn tp-btn-petrol tp-btn-small" onclick="schSaveSettings(true)">Zeiten übernehmen</button>
    </div>
  </section>`;
}

/* Klick außerhalb schließt die Kurswahl, Esc auch */
document.addEventListener('click', ev => {
  if (schPickFor && !ev.target.closest('#schPicker') && !ev.target.closest('.sch-cell')) { schClosePicker(); renderSchedule(); }
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && schPickFor) { schClosePicker(); renderSchedule(); }
});
