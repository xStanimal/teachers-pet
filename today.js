/* =========================================================
   HEUTE-SEITE und NAVIGATION (vor app.js geladen, nutzt deren Funktionen erst zur Laufzeit)
   - Navigation Heute | Kurse | Material | Mehr (switchMainTab), am Handy untere Leiste, sonst Seitenleiste.
   - Heute: Stundenkarte (jetzt bzw. als Nächstes, Restzeit), Weg durch den Tag (Bereit/Fehlt), Nachbereiten,
     To-dos (automatisch + eigene), Diese Woche. Wochenende/Ferien: nächster Schultag, nächste Woche, Korrekturen.
   - Stundenzeiten: state.periodTimes [{ id, n, from, to }] (fehlt = Standardraster TD_DEFAULT_PERIODS).
     Der Stundenplan kennt nur Texte wie „3./4. Std.“ oder „08:00“; tdSlotRange macht daraus Uhrzeiten.
   - To-dos: eigene in state.todos [{ id, text, done, createdAt, doneAt }], abgehakte automatische in
     state.todoDismissed { schlüssel: Datum }. Beides geht mit dem normalen (verschlüsselten) Sync.
   - Notiz: schnelle Notiz (auch per Diktat) hängt mit Uhrzeit an den Verlauf der Stunde (lesson.content) oder wird ein To-do.
   - Name für die Begrüßung nur lokal (TD_UI_KEY).
   ========================================================= */

const TD_UI_KEY = 'notenmanager_ui_v1';
const TD_DEFAULT_PERIODS = [
  ['08:00', '08:45'], ['08:50', '09:35'], ['09:55', '10:40'], ['10:45', '11:30'], ['11:45', '12:30'],
  ['12:35', '13:20'], ['13:30', '14:15'], ['14:20', '15:05'], ['15:10', '15:55'], ['16:00', '16:45']
];
const TD_DAY_NAMES = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const TD_DAY_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const TD_MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const TD_TODO_LIMIT = 5;

let tdView = 'today';
let tdShowAllTodos = false;
let tdTimer = null;
let tdNow = null;          // nur für Tests: feste Uhrzeit (Date)

function tdNowDate() { return tdNow ? new Date(tdNow) : new Date(); }
function tdMin(hhmm) {
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(String(hhmm || '').trim());
  return m ? (+m[1]) * 60 + (+m[2]) : null;
}
function tdHHMM(min) { return String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0'); }
function tdIcon(name, cls = 'tp-ic') { return `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`; }

function tdUi() {
  try { return JSON.parse(localStorage.getItem(TD_UI_KEY) || '{}') || {}; } catch (e) { return {}; }
}
function tdSetUi(patch) {
  try { localStorage.setItem(TD_UI_KEY, JSON.stringify({ ...tdUi(), ...patch })); } catch (e) {}
}

/* ---------- Stundenzeiten ---------- */
function periodTimes() {
  const list = Array.isArray(state.periodTimes) ? state.periodTimes.filter(p => tdMin(p.from) != null && tdMin(p.to) != null) : [];
  if (list.length) return [...list].sort((a, b) => a.n - b.n);
  return TD_DEFAULT_PERIODS.map(([from, to], i) => ({ id: 'pt_' + (i + 1), n: i + 1, from, to }));
}

/* „3./4. Std.“ → Beginn 3. Stunde bis Ende 4. Stunde; „08:00“ oder „8.00–9.30“ → diese Zeiten. */
function tdSlotRange(slot) {
  const text = String(slot || '');
  const times = [...text.matchAll(/(\d{1,2})[:.](\d{2})(?!\d)/g)].map(m => (+m[1]) * 60 + (+m[2])).filter(v => v < 24 * 60);
  if (times.length) return { from: times[0], to: times[1] > times[0] ? times[1] : times[0] + 45, n: null };
  const nums = (text.match(/\d{1,2}/g) || []).map(Number).filter(n => n > 0 && n < 20);
  if (!nums.length) return null;
  const pts = periodTimes();
  const a = pts.find(p => p.n === nums[0]);
  const b = pts.find(p => p.n === nums[nums.length - 1]) || a;
  if (!a) return null;
  return { from: tdMin(a.from), to: Math.max(tdMin(b.to), tdMin(a.to)), n: nums[0], n2: nums[nums.length - 1] };
}

/* Wie viele Unterrichtsstunden belegt ein Eintrag? „3./4./5. Std.“ = 3, „08:00–09:30“ = 2 (nach dem Stundenraster). Mindestens 1. */
function tdSlotCount(slot) {
  const r = tdSlotRange(slot);
  if (!r) return 1;
  if (r.n) return Math.max(1, r.n2 - r.n + 1);
  const hit = periodTimes().filter(p => {
    const from = tdMin(p.from), to = tdMin(p.to);
    return Math.min(r.to, to) - Math.max(r.from, from) >= (to - from) / 2;
  }).length;
  return hit || Math.max(1, Math.round((r.to - r.from) / (typeof schSettings === 'function' ? schSettings().duration : 45)));
}
function tdCountHours(entries) { return entries.reduce((sum, e) => sum + tdSlotCount(e.les.slot), 0); }

function openPeriodTimesModal() {
  renderPeriodTimesForm(periodTimes());
  openModal('periodTimesModal');
}
function renderPeriodTimesForm(list) {
  document.getElementById('periodTimesList').innerHTML = list.map(p => `
    <div class="tp-pt-row" data-n="${p.n}">
      <span class="tp-pt-n">${p.n}.</span>
      <input type="time" class="form-control" data-k="from" value="${escapeHtml(p.from)}" aria-label="Beginn ${p.n}. Stunde" />
      <span>bis</span>
      <input type="time" class="form-control" data-k="to" value="${escapeHtml(p.to)}" aria-label="Ende ${p.n}. Stunde" />
    </div>`).join('');
}
function periodTimesAddRow() {
  const list = readPeriodTimesForm();
  const last = list[list.length - 1];
  const from = last ? tdMin(last.to) + 5 : 480;
  list.push({ n: list.length + 1, from: tdHHMM(from), to: tdHHMM(from + 45) });
  renderPeriodTimesForm(list);
}
function periodTimesRemoveRow() {
  const list = readPeriodTimesForm();
  if (list.length > 1) list.pop();
  renderPeriodTimesForm(list);
}
function readPeriodTimesForm() {
  return [...document.querySelectorAll('#periodTimesList .tp-pt-row')].map((row, i) => ({
    n: i + 1,
    from: row.querySelector('[data-k="from"]').value,
    to: row.querySelector('[data-k="to"]').value
  }));
}
function savePeriodTimes() {
  const list = readPeriodTimesForm();
  if (list.some(p => tdMin(p.from) == null || tdMin(p.to) == null || tdMin(p.to) <= tdMin(p.from))) {
    return showToast('Bitte bei jeder Stunde Beginn und Ende eintragen (Ende nach dem Beginn).');
  }
  const old = Array.isArray(state.periodTimes) ? state.periodTimes : [];
  state.periodTimes = list.map(p => ({ id: (old.find(o => o.n === p.n) || {}).id || uid('pt'), ...p }));
  commitChange(true);
  closeModal('periodTimesModal');
  renderToday();
  showToast('Stundenzeiten gespeichert.');
}
function resetPeriodTimes() {
  renderPeriodTimesForm(TD_DEFAULT_PERIODS.map(([from, to], i) => ({ n: i + 1, from, to })));
}

/* ---------- Stunden eines Tages ---------- */
function tdCourse(id) { return state.courses.find(c => c.id === id) || null; }

function tdMaterialCount(les) {
  return (les.generatedMaterials || []).length + (les.attachments || []).length + (les.cloudLink ? 1 : 0);
}

/* Alle Stunden eines Tages: angelegte Stunden plus Stunden aus der Vorlage, die noch nicht angelegt sind
   (nicht an freien Tagen). Virtuelle Einträge legt tdEnsureLesson erst bei Bedarf an. */
function tdDayEntries(iso) {
  const dow = parseISODate(iso).getDay();
  const real = state.lessons.filter(l => l.date === iso && tdCourse(l.courseId));
  const entries = real.map(les => ({ key: les.id, les, virtual: false }));
  if (dow >= 1 && dow <= (typeof schDays === 'function' ? schDays().length : 5)) {
    state.timetable.filter(tt => tt.dayOfWeek === dow && tdCourse(tt.courseId)).forEach(tt => {
      if (real.some(l => l.courseId === tt.courseId && (l.slot || '') === (tt.slot || ''))) return;
      if (scDayInfo(iso, tdCourse(tt.courseId))) return;
      entries.push({ key: 'tt:' + tt.id + ':' + iso, virtual: true, les: blankLesson({ id: '', courseId: tt.courseId, date: iso, slot: tt.slot || '' }) });
    });
  }
  entries.forEach(e => {
    e.course = tdCourse(e.les.courseId);
    e.range = tdSlotRange(e.les.slot);
    e.state = tdLessonState(e.les);
  });
  entries.sort((a, b) => (a.range ? a.range.from : 9999) - (b.range ? b.range.from : 9999) || (a.les.slot || '').localeCompare(b.les.slot || '', 'de'));
  return entries;
}

/* Bereit = Thema und Material da. Sonst sagt der Zustand, was fehlt. */
function tdLessonState(les) {
  if (les.status === 'cancelled') return 'cancelled';
  if (!String(les.topic || '').trim()) return 'notopic';
  if (!tdMaterialCount(les)) return 'nomat';
  return 'ok';
}
function tdStateText(e) {
  return { cancelled: 'fällt aus', notopic: 'Thema fehlt', nomat: 'Material fehlt', ok: 'bereit' }[e.state];
}

function tdEnsureLesson(key) {
  const real = state.lessons.find(l => l.id === key);
  if (real) return real.id;
  const m = /^tt:(.+):(\d{4}-\d{2}-\d{2})$/.exec(key || '');
  const tt = m && state.timetable.find(t => t.id === m[1]);
  if (!tt) return null;
  const les = blankLesson({ courseId: tt.courseId, date: m[2], slot: tt.slot || '' });
  state.lessons.push(les);
  commitChange(true);
  return les.id;
}

/* Jede Stunde öffnet im Stunden-Cockpit (cockpit.js); der ausführliche Dialog bleibt dort über „⋯“ erreichbar */
function tdOpenLesson(key) {
  openCockpit(key);
}
function tdCreateMaterial(key) {
  const id = tdEnsureLesson(key);
  if (id) openAiForLessonId(id);
  else openAiAssistantModal();
}
function tdMarkDone(lessonId) {
  const les = state.lessons.find(l => l.id === lessonId);
  if (!les) return;
  les.status = 'done';
  commitChange(true);
  renderAll();
  showToast('Als gehalten markiert.');
}

/* Kurz für die große Zahl („7b“, „Q1“, „6a/6b“) und der Rest des Namens als Fach. */
function tdCourseShort(course) {
  const name = String(course?.name || '').trim();
  const m = /(?:^|\s)(\d{1,2}\s?[a-zA-Z]{0,2}(?:\/\d{0,2}[a-zA-Z]{1,2})?|Q[12]|EF|E[12]|J[12]|K[12])(?=\s|$|[,;)])/i.exec(name);
  if (!m) return { hero: '', rest: name };
  const rest = (name.slice(0, m.index) + ' ' + name.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
  return { hero: m[1].replace(/\s/g, ''), rest: rest || courseProfile(course).subject || '' };
}
function tdCourseColor(course) { return detectCourseSubject(course).color; }
function tdEntryLabel(e) {
  if (e.range) return tdHHMM(e.range.from);
  return e.les.slot || '–';
}
function tdSlotText(e) {
  if (!e.range) return e.les.slot || '';
  if (e.range.n) return e.range.n2 && e.range.n2 !== e.range.n ? `${e.range.n}./${e.range.n2}. Stunde` : `${e.range.n}. Stunde`;
  return `${tdHHMM(e.range.from)}–${tdHHMM(e.range.to)}`;
}
function tdDateLong(iso) {
  const d = parseISODate(iso);
  return `${TD_DAY_NAMES[d.getDay()]}, ${d.getDate()}. ${TD_MONTHS[d.getMonth()]}`;
}

/* Nächster Tag mit Stunden (für Wochenende und Ferien), höchstens drei Wochen voraus */
function tdNextSchoolDay(fromIso) {
  for (let i = 1; i <= 21; i++) {
    const iso = addDaysISO(fromIso, i);
    if (tdDayEntries(iso).some(e => e.state !== 'cancelled')) return iso;
  }
  return null;
}
function tdFreeReason(iso) {
  const dow = parseISODate(iso).getDay();
  if (dow === 0 || dow === 6) return 'Wochenende';
  const info = scDayInfo(iso, null);
  return info ? info.name : '';
}

/* ---------- Nachbereiten und To-dos ---------- */
function tdParticipationOpen(les) {
  const course = tdCourse(les.courseId);
  const n = course ? course.students.length : 0;
  const done = Object.values(les.participation || {}).filter(p => p && (p.val || p.note)).length;
  return { total: n, open: Math.max(0, n - done) };
}

/* Gehaltene, noch nicht als „gehalten“ markierte Stunden der letzten 7 Tage (neueste zuerst) */
function tdFollowUps(todayIso, nowMin) {
  const from = addDaysISO(todayIso, -7);
  return state.lessons.filter(l => {
    if (!tdCourse(l.courseId) || l.status !== 'planned' || l.date < from || l.date > todayIso) return false;
    if (l.date < todayIso) return true;
    const r = tdSlotRange(l.slot);
    return r ? r.to <= nowMin : false;
  }).sort((a, b) => b.date.localeCompare(a.date) || (tdSlotRange(b.slot)?.from || 0) - (tdSlotRange(a.slot)?.from || 0));
}

function tdOpenCorrections() {
  const out = [];
  state.courses.forEach(c => (c.assessments || []).forEach(a => {
    if (!Array.isArray(a.tasks) || !a.tasks.length || !c.students.length) return;
    const done = c.students.filter(s => s.grades && s.grades[a.id] != null && s.grades[a.id] !== '').length;
    if (done < c.students.length) out.push({ course: c, ass: a, done, total: c.students.length });
  }));
  return out;
}

function tdTodos(todayIso, nowMin) {
  const dismissed = state.todoDismissed || {};
  const list = [];
  (Array.isArray(state.todos) ? state.todos : []).filter(t => !t.done).forEach(t => {
    list.push({ key: 'own:' + t.id, own: true, text: t.text });
  });
  tdFollowUps(todayIso, nowMin).forEach(l => {
    const c = tdCourse(l.courseId);
    const d = parseISODate(l.date);
    const when = l.date === todayIso ? 'heute' : TD_DAY_SHORT[d.getDay()] + ' ' + d.getDate() + '.' + (d.getMonth() + 1) + '.';
    list.push({ key: 'nb:' + l.id, text: `${c.name} (${when}) nachbereiten`, action: `tdOpenLesson('${l.id}')` });
  });
  tdOpenCorrections().forEach(x => {
    list.push({ key: 'ex:' + x.ass.id, text: `${x.ass.title || 'Klassenarbeit'} ${x.course.name} korrigieren (${x.done}/${x.total})`, action: `openExamCorrection('${x.course.id}', '${x.ass.id}')` });
  });
  for (let i = 0; i <= 3; i++) {
    const iso = addDaysISO(todayIso, i);
    tdDayEntries(iso).forEach(e => {
      if (e.state !== 'notopic' && e.state !== 'nomat') return;
      if (i === 0 && e.range && e.range.from <= nowMin) return;
      const d = parseISODate(iso);
      const when = i === 0 ? 'heute' : i === 1 ? 'morgen' : TD_DAY_SHORT[d.getDay()];
      list.push({ key: 'mat:' + e.key, text: `${e.state === 'notopic' ? 'Stunde planen' : 'Material'}: ${e.course.name} (${when}${e.range ? ', ' + tdHHMM(e.range.from) : ''})`, action: e.state === 'notopic' ? `tdOpenLesson('${e.key}')` : `tdCreateMaterial('${e.key}')` });
    });
  }
  state.courses.forEach(c => {
    if (courseProfileMissing(c).length) list.push({ key: 'cp:' + c.id, text: `Klassenprofil ${c.name} ergänzen`, action: `openCourseModal(true, '${c.id}')` });
  });
  return list.filter(t => t.own || !dismissed[t.key]);
}

function tdCheckTodo(key) {
  if (key.startsWith('own:')) {
    const t = (state.todos || []).find(x => x.id === key.slice(4));
    if (t) { t.done = true; t.doneAt = Date.now(); }
    // Erledigte nach 14 Tagen aufräumen (nur hier, beim Schreiben)
    state.todos = (state.todos || []).filter(x => !x.done || Date.now() - (x.doneAt || 0) < 14 * 864e5);
  } else {
    if (!state.todoDismissed || typeof state.todoDismissed !== 'object') state.todoDismissed = {};
    const today = toISODate(new Date());
    state.todoDismissed[key] = today;
    const limit = addDaysISO(today, -60);
    Object.keys(state.todoDismissed).forEach(k => { if (state.todoDismissed[k] < limit) delete state.todoDismissed[k]; });
  }
  commitChange(true);
  renderToday();
}
function tdTodoChecked(key, el) {
  const item = el.closest('.tp-todo');
  if (item) item.classList.add('done');
  setTimeout(() => {
    if (key.startsWith('nb:')) tdMarkDone(key.slice(3));   // Nachbereiten abhaken = Stunde als gehalten markieren
    else tdCheckTodo(key);
  }, 260);
}
function tdAddTodo(ev) {
  if (ev) ev.preventDefault();
  const input = document.getElementById('tdTodoInput');
  const text = input.value.trim();
  if (!text) return;
  if (!Array.isArray(state.todos)) state.todos = [];
  state.todos.push({ id: uid('todo'), text, done: false, createdAt: Date.now() });
  input.value = '';
  commitChange(true);
  renderToday();
  setTimeout(() => document.getElementById('tdTodoInput')?.focus(), 0);
}
function tdToggleAllTodos() { tdShowAllTodos = !tdShowAllTodos; renderToday(); }

/* Wisch nach rechts hakt ab (Handy/Tablet) */
function tdBindSwipe(root) {
  root.querySelectorAll('.tp-todo').forEach(el => {
    let x0 = null, dx = 0;
    el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; x0 = e.clientX; dx = 0; });
    el.addEventListener('pointermove', e => {
      if (x0 == null) return;
      dx = Math.max(0, e.clientX - x0);
      if (dx > 8) el.style.transform = `translateX(${Math.min(dx, 120)}px)`;
    });
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      el.style.transform = '';
      if (dx > 90) tdTodoChecked(el.dataset.key, el);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  });
}

/* ---------- Zeichnen ---------- */
function tdRing(pct, size, stroke) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="tp-ring-svg" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="rgba(255,255,255,.22)" stroke-width="${stroke}" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="#fff" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}"/></svg>`;
}

function tdHeroCard(main, phase, nowMin, freeInfo) {
  const fox = `<img class="tp-fox" src="icons/fox-zeigestock.png" alt="" width="300" height="300" />`;
  if (!main) {
    const nextIso = freeInfo.nextIso;
    const nextE = nextIso ? tdDayEntries(nextIso).find(e => e.state !== 'cancelled') : null;
    return `<section class="tp-card tp-hero tp-hero-free">${fox.replace('fox-zeigestock', 'fox-buch')}
      <div class="tp-lbl">${escapeHtml(freeInfo.reason || 'Heute')}</div>
      <div class="tp-hero-title">${freeInfo.reason === 'Wochenende' ? 'Schönes Wochenende!' : freeInfo.reason ? 'Heute ist frei.' : 'Heute keine Stunden.'}</div>
      <p class="tp-hero-sub">${nextE ? `Weiter geht es ${escapeHtml(tdDateLong(nextIso))} mit <b>${escapeHtml(nextE.course.name)}</b>${nextE.range ? ' um ' + tdHHMM(nextE.range.from) : ''}.` : (state.timetable.length ? 'In den nächsten drei Wochen steht nichts im Stundenplan.' : 'Trag deinen Stundenplan ein, dann steht hier jeden Morgen deine nächste Stunde.')}</p>
      ${nextIso ? tdWeekStats(nextIso) : ''}
      <div class="tp-hero-actions">
        ${state.timetable.length
          ? `<button class="tp-btn tp-btn-white" onclick="tdOpenWeek('${nextIso || toISODate(tdNowDate())}')">${tdIcon('cal')} ${nextIso ? 'Nächste Woche ansehen' : 'Wochenplaner'}</button>`
          : `<button class="tp-btn tp-btn-white" onclick="openTimetableModal()">${tdIcon('cal')} Stundenplan anlegen</button>`}
      </div>
    </section>`;
  }
  const e = main;
  const short = tdCourseShort(e.course);
  const subject = short.hero ? short.rest : '';
  const heroText = short.hero || e.course.name;
  const heroCls = heroText.length > 5 ? (heroText.length > 10 ? ' tp-hero-num-s' : ' tp-hero-num-m') : '';
  let ring = '';
  let lbl = '';
  if (phase === 'now') {
    const left = e.range.to - nowMin;
    ring = `<div class="tp-ring">${tdRing(left / (e.range.to - e.range.from), 116, 11)}<div class="tp-ring-in"><b>${left}</b><span>Min. übrig</span></div></div>`;
    lbl = `Jetzt · ${tdSlotText(e)}`;
  } else {
    const until = e.range ? e.range.from - nowMin : null;
    if (until != null && until > 0 && until <= 90) {
      ring = `<div class="tp-ring">${tdRing(1 - until / 90, 116, 11)}<div class="tp-ring-in"><span>in</span><b>${until}</b><span>Min.</span></div></div>`;
    }
    lbl = `Als Nächstes · ${e.range ? tdHHMM(e.range.from) + ' · ' : ''}${tdSlotText(e)}`;
  }
  const chips = [];
  if (e.les.handover) chips.push(`<span class="tp-chip">💡 ${escapeHtml(e.les.handover)}</span>`);
  const prev = state.lessons.filter(l => l.courseId === e.les.courseId && l.date < e.les.date && l.handover).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (!e.les.handover && prev) chips.push(`<span class="tp-chip">💡 ${escapeHtml(prev.handover)}</span>`);
  if (e.les.bookInfo) chips.push(`<span class="tp-chip">📖 ${escapeHtml(e.les.bookInfo)}</span>`);
  const mats = (e.les.generatedMaterials || []).slice(0, 2).map(m => `
    <div class="tp-mat">${tdIcon(m.kind === 'board' ? 'board' : 'file')}<div><b>${escapeHtml(m.title || 'Material')}</b><span>${escapeHtml(tdMatKindName(m.kind))}</span></div></div>`).join('');
  const missing = e.state === 'nomat' || e.state === 'notopic';
  return `<section class="tp-card tp-hero">${fox}
    <div class="tp-hero-top">
      <div class="tp-lbl">${escapeHtml(lbl)}</div>
      <div class="tp-hero-num${heroCls}">${escapeHtml(heroText)}</div>
      ${subject ? `<div class="tp-hero-subject">${escapeHtml(subject)}</div>` : ''}
      <div class="tp-hero-sub">${e.les.topic ? escapeHtml(e.les.topic) : '<i>Noch kein Thema eingetragen</i>'}</div>
    </div>
    ${ring}
    ${chips.length ? `<div class="tp-chips">${chips.join('')}</div>` : ''}
    ${mats ? `<div class="tp-mats">${mats}</div>` : ''}
    <div class="tp-hero-actions">
      <button class="tp-btn tp-btn-white tp-btn-xl" onclick="tdOpenLesson('${e.key}')">${tdIcon('play')} ${phase === 'now' ? 'Stunde starten' : 'Stunde öffnen'}</button>
      ${missing ? `<button class="tp-btn tp-btn-glass" onclick="tdCreateMaterial('${e.key}')">${tdIcon('spark')} Material</button>` : ''}
    </div>
  </section>`;
}

/* Wochenende/Ferien: was steht in der Woche des nächsten Schultags an? */
function tdWeekStats(iso) {
  const mon = getMondayISO(parseISODate(iso));
  let n = 0, open = 0;
  for (let i = 0; i < 5; i++) {
    tdDayEntries(addDaysISO(mon, i)).forEach(e => {
      if (e.state === 'cancelled') return;
      const c = tdSlotCount(e.les.slot);
      n += c;
      if (e.state === 'notopic' || e.state === 'nomat') open += c;
    });
  }
  const corr = tdOpenCorrections().length;
  const stat = (num, label) => `<div class="tp-stat"><b>${num}</b><span>${label}</span></div>`;
  return `<div class="tp-stats">${stat(n, n === 1 ? 'Stunde in der Woche' : 'Stunden in der Woche')}${stat(open, 'noch ohne Thema oder Material')}${stat(corr, corr === 1 ? 'Korrektur offen' : 'Korrekturen offen')}</div>`;
}

function tdMatKindName(kind) {
  return { worksheet: 'Arbeitsblatt', quicktest: 'Kurztest', exam: 'Klassenarbeit', lessonplan: 'Verlaufsplan', vocab: 'Vokabelliste', cards: 'Merkkarten', board: 'Tafelbild' }[kind] || 'Material';
}

function tdNextTile(e, nowMin, isToday) {
  if (!e) return '';
  const warn = e.state === 'notopic' || e.state === 'nomat';
  const when = isToday ? (e.range ? tdHHMM(e.range.from) : '') : tdDateLong(e.les.date) + (e.range ? ' · ' + tdHHMM(e.range.from) : '');
  return `<section class="tp-card tp-next${warn ? ' tp-warn' : ''}">
    ${warn ? '<div class="tp-bang" aria-hidden="true">!</div>' : `<div class="tp-bang tp-bang-ok" aria-hidden="true">${tdIcon('check')}</div>`}
    <div class="tp-lbl">${isToday ? 'Danach' : 'Als Nächstes'} · ${escapeHtml(when)}</div>
    <div class="tp-next-title">${escapeHtml(e.course.name)}</div>
    <div class="tp-next-sub">${e.les.topic ? escapeHtml(e.les.topic) : 'Noch kein Thema'}${warn ? ` · <b>${tdStateText(e)}</b>` : ` · ${tdMaterialCount(e.les)} Material`}</div>
    <div class="tp-row">
      ${e.state === 'notopic'
        ? `<button class="tp-btn tp-btn-fox" onclick="tdOpenLesson('${e.key}')">${tdIcon('pen')} Stunde planen</button>
           <button class="tp-btn tp-btn-plain" onclick="tdCreateMaterial('${e.key}')">${tdIcon('spark')} Mit KI</button>`
        : warn
        ? `<button class="tp-btn tp-btn-fox" onclick="tdCreateMaterial('${e.key}')">${tdIcon('spark')} Material erstellen</button>
           <button class="tp-btn tp-btn-plain" onclick="tdOpenLesson('${e.key}')">Stunde öffnen</button>`
        : `<button class="tp-btn tp-btn-plain" onclick="tdOpenLesson('${e.key}')">Stunde öffnen</button>`}
    </div>
  </section>`;
}

function tdTrail(entries, title, nowMin, isToday) {
  const stops = entries.map(e => {
    const past = isToday && e.range && e.range.to <= nowMin;
    const cur = isToday && e.range && e.range.from <= nowMin && nowMin < e.range.to;
    const badge = e.state === 'cancelled' ? '' : e.state === 'ok'
      ? `<span class="tp-badge tp-badge-ok" title="bereit">${tdIcon('check')}</span>`
      : `<span class="tp-badge tp-badge-miss" title="${tdStateText(e)}">!</span>`;
    const sub = cur ? 'jetzt' : e.state === 'ok' || e.state === 'cancelled' ? (e.state === 'cancelled' ? 'fällt aus' : (e.les.topic || '')) : tdStateText(e);
    return `<button class="tp-stop${past ? ' past' : ''}${cur ? ' now' : ''}${e.state === 'cancelled' ? ' cancelled' : ''}" onclick="tdOpenLesson('${e.key}')">
      <span class="tp-dot" style="--c:${tdCourseColor(e.course)}">${escapeHtml(tdEntryLabel(e))}</span>${past ? '' : badge}
      <span class="tp-stop-k">${escapeHtml(e.course.name)}</span>
      <span class="tp-stop-s">${escapeHtml(sub)}</span>
    </button>`;
  }).join('');
  const ready = entries.filter(e => e.state === 'ok').length;
  const open = tdCountHours(entries.filter(e => e.state === 'notopic' || e.state === 'nomat'));
  const hours = tdCountHours(entries);
  return `<section class="tp-card tp-trail-card">
    <div class="tp-row"><h2 class="tp-h">${escapeHtml(title)}</h2><span class="tp-sp"></span>
      <span class="tp-meta">${hours} ${hours === 1 ? 'Stunde' : 'Stunden'}${open ? ` · <b class="tp-o">${open} offen</b>` : ready ? ' · alles bereit' : ''}</span>
      <button class="tp-link" onclick="tdOpenWeek('${entries[0] ? entries[0].les.date : toISODate(tdNowDate())}')">Woche ›</button></div>
    ${entries.length ? `<div class="tp-trail">${stops}</div>` : '<p class="tp-empty">Keine Stunden.</p>'}
  </section>`;
}

function tdTodoTile(todos) {
  const shown = tdShowAllTodos ? todos : todos.slice(0, TD_TODO_LIMIT);
  return `<section class="tp-card tp-todos">
    <div class="tp-row"><h2 class="tp-h">Zu erledigen</h2><span class="tp-sp"></span>${todos.length ? `<span class="tp-count">${todos.length}</span>` : ''}</div>
    <div class="tp-todo-list">
      ${shown.map(t => `<div class="tp-todo${t.own ? ' own' : ''}" data-key="${escapeHtml(t.key)}">
        <input type="checkbox" class="tp-ck" aria-label="Erledigt" onclick="event.stopPropagation(); tdTodoChecked(${escapeHtml(JSON.stringify(t.key))}, this)" />
        ${t.action ? `<button class="tp-todo-t" onclick="${t.action}">${escapeHtml(t.text)}</button>` : `<span class="tp-todo-t">${escapeHtml(t.text)}</span>`}
      </div>`).join('') || '<p class="tp-empty">Nichts offen. 🎉</p>'}
    </div>
    ${todos.length > TD_TODO_LIMIT ? `<button class="tp-link" onclick="tdToggleAllTodos()">${tdShowAllTodos ? 'Weniger zeigen' : `Alle ${todos.length} zeigen`}</button>` : ''}
    <form class="tp-todo-add" onsubmit="tdAddTodo(event)">
      <input id="tdTodoInput" type="text" placeholder="Eigenes To-do …" aria-label="Eigenes To-do" autocomplete="off" />
      <button class="tp-btn tp-btn-small" type="submit" aria-label="To-do hinzufügen">${tdIcon('plus')}</button>
    </form>
  </section>`;
}

function tdFollowUpTile(todayIso, nowMin, freeDay) {
  if (freeDay) {
    const corr = tdOpenCorrections();
    return `<section class="tp-card tp-mint">
      <div class="tp-lbl">Korrekturen</div>
      ${corr.length ? corr.slice(0, 3).map(x => `<button class="tp-corr" onclick="openExamCorrection('${x.course.id}', '${x.ass.id}')">
          <span><b>${escapeHtml(x.ass.title || 'Klassenarbeit')}</b><small>${escapeHtml(x.course.name)}</small></span>
          <span class="tp-corr-n">${x.done}<small>/${x.total}</small></span></button>`).join('')
        : '<div class="tp-next-title">Alles korrigiert</div><p class="tp-meta">Keine Klassenarbeit wartet auf Punkte.</p>'}
    </section>`;
  }
  const fu = tdFollowUps(todayIso, nowMin)[0];
  if (!fu) {
    return `<section class="tp-card tp-mint"><div class="tp-lbl">Nachbereiten</div>
      <div class="tp-next-title">Alles nachbereitet</div><p class="tp-meta">Nach jeder Stunde steht hier, was noch fehlt: Mitarbeit, Verlauf, Folgestunde.</p></section>`;
  }
  const c = tdCourse(fu.courseId);
  const p = tdParticipationOpen(fu);
  const d = parseISODate(fu.date);
  return `<section class="tp-card tp-mint">
    <div class="tp-lbl">Nachbereiten · ${fu.date === todayIso ? 'heute' : TD_DAY_NAMES[d.getDay()]}${fu.slot ? ', ' + escapeHtml(fu.slot) : ''}</div>
    <div class="tp-next-title">${escapeHtml(c.name)}</div>
    <div class="tp-next-sub">${fu.topic ? escapeHtml(fu.topic) : 'Thema und Verlauf eintragen'}</div>
    <div class="tp-row tp-fu">
      ${p.total ? `<div class="tp-big-n">${p.open}</div><div class="tp-meta">von ${p.total}<br>noch ohne Mitarbeit</div>` : '<div class="tp-meta">Verlauf und Folgestunde</div>'}
      <span class="tp-sp"></span>
      <button class="tp-btn tp-btn-small tp-btn-link" onclick="tdMarkDone('${fu.id}')" title="Ohne Änderungen als gehalten markieren">${tdIcon('check')}</button>
      <button class="tp-btn tp-btn-petrol tp-btn-square" onclick="tdOpenLesson('${fu.id}')" aria-label="Nachbereiten">${tdIcon('next')}</button>
    </div>
  </section>`;
}

function tdWeekTile(mondayIso, todayIso, title) {
  const days = [0, 1, 2, 3, 4].map(i => {
    const iso = addDaysISO(mondayIso, i);
    const entries = tdDayEntries(iso).filter(e => e.state !== 'cancelled');
    return { iso, n: tdCountHours(entries), miss: iso < todayIso ? 0 : tdCountHours(entries.filter(e => e.state === 'notopic' || e.state === 'nomat')), free: !entries.length && tdFreeReason(iso) };
  });
  const max = Math.max(4, ...days.map(d => d.n));
  const exams = [];
  state.courses.forEach(c => {
    const plan = courseCurriculum(c).plan;
    (plan && plan.items || []).forEach(it => {
      if ((it.kind === 'exam' || it.kind === 'test') && it.from && it.from >= mondayIso && it.from <= addDaysISO(mondayIso, 4)) {
        exams.push({ iso: it.from, text: `${it.kind === 'exam' ? 'Klassenarbeit' : 'Test'} ${c.name}` });
      }
    });
  });
  exams.sort((a, b) => a.iso.localeCompare(b.iso));
  return `<section class="tp-card tp-week" onclick="tdOpenWeek('${mondayIso}')" role="button" tabindex="0" onkeydown="if(event.key==='Enter')tdOpenWeek('${mondayIso}')">
    <div class="tp-row"><h2 class="tp-h">${escapeHtml(title)}</h2><span class="tp-sp"></span>
      <button class="tp-week-plan" onclick="event.stopPropagation(); switchMainTab('plan')" title="Stundenplan ansehen und bearbeiten">${tdIcon('cal')}<span>Stundenplan</span></button>
      <span class="tp-link">${tdIcon('next')}</span></div>
    <div class="tp-bars">${days.map(d => {
      const dd = parseISODate(d.iso);
      return `<div class="tp-bar-col${d.iso === todayIso ? ' today' : ''}${d.free ? ' free' : ''}" title="${d.free ? escapeHtml(d.free) : `${d.n} ${d.n === 1 ? 'Stunde' : 'Stunden'}${d.miss ? `, ${d.miss} offen` : ''}`}">
        <div class="tp-bar" style="height:${d.free ? 100 : Math.max(10, Math.round(d.n / max * 100))}%">${d.miss ? `<i>${d.miss}</i>` : ''}</div>
        <span>${TD_DAY_SHORT[dd.getDay()]}</span></div>`;
    }).join('')}</div>
    ${exams.length ? exams.slice(0, 2).map(x => `<div class="tp-meta tp-week-note">📝 ${TD_DAY_SHORT[parseISODate(x.iso).getDay()]}: ${escapeHtml(x.text)}</div>`).join('') : ''}
  </section>`;
}

function tdOpenWeek(iso) {
  currentMondayStr = getMondayISO(parseISODate(iso));
  switchMainTab('planner');
}

function tdGreeting() {
  const h = tdNowDate().getHours();
  const name = (tdUi().name || '').trim();
  const g = h < 11 ? 'Guten Morgen' : h < 17 ? 'Hallo' : 'Guten Abend';
  return name ? `${g}, ${name}!` : `${g}!`;
}

function renderToday() {
  const root = document.getElementById('todayView');
  if (!root || !state || !Array.isArray(state.courses)) return;
  if (!document.body.dataset.view) tdApplyView(tdView);
  const now = tdNowDate();
  const todayIso = toISODate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const entries = tdDayEntries(todayIso);
  const active = entries.filter(e => e.state !== 'cancelled');

  if (tdView === 'today') tdSetTop(tdDateLong(todayIso), tdGreeting());

  const current = active.find(e => e.range && e.range.from <= nowMin && nowMin < e.range.to);
  const upcoming = active.filter(e => !e.range || e.range.from > nowMin);
  let main = current || upcoming[0] || null;
  const phase = current ? 'now' : 'next';
  const freeDay = !active.length;
  const dayOver = !freeDay && !main;
  const nextIso = (freeDay || dayOver) ? tdNextSchoolDay(todayIso) : null;

  let hero, nextTile, trail, week;
  if (freeDay || dayOver) {
    const nextEntries = nextIso ? tdDayEntries(nextIso).filter(e => e.state !== 'cancelled') : [];
    if (dayOver) {
      hero = tdDoneCard(entries, todayIso, nowMin);
    } else {
      hero = tdHeroCard(null, '', nowMin, { reason: tdFreeReason(todayIso), nextIso });
    }
    nextTile = nextEntries.length ? tdNextTile(nextEntries[0], nowMin, false) : '';
    trail = nextIso ? tdTrail(nextEntries, tdDateLong(nextIso), nowMin, false) : tdTrail(entries, 'Dein Weg durch den Tag', nowMin, true);
    const wk = getMondayISO(parseISODate(nextIso || todayIso));
    week = tdWeekTile(wk, todayIso, wk === getMondayISO(now) ? 'Diese Woche' : 'Nächste Woche');
  } else {
    hero = tdHeroCard(main, phase, nowMin);
    const after = active.filter(e => e !== main && (!e.range || !main.range || e.range.from >= main.range.from))[0];
    nextTile = after ? tdNextTile(after, nowMin, true) : tdTomorrowTile(todayIso, nowMin);
    trail = tdTrail(entries, 'Dein Weg durch den Tag', nowMin, true);
    week = tdWeekTile(getMondayISO(now), todayIso, 'Diese Woche');
  }
  const todos = tdTodos(todayIso, nowMin);
  const grid = document.getElementById('tdGrid');
  grid.classList.toggle('tp-no-next', !nextTile);
  grid.innerHTML = hero + nextTile + trail + tdTodoTile(todos) + tdFollowUpTile(todayIso, nowMin, freeDay) + week;
  tdBindSwipe(grid);
  tdScheduleTick();
}

function tdTomorrowTile(todayIso, nowMin) {
  const nextIso = tdNextSchoolDay(todayIso);
  const e = nextIso ? tdDayEntries(nextIso).find(x => x.state !== 'cancelled') : null;
  return e ? tdNextTile(e, nowMin, false) : '';
}

function tdDoneCard(entries, todayIso, nowMin) {
  const held = tdCountHours(entries.filter(e => e.state !== 'cancelled'));
  const fu = tdFollowUps(todayIso, nowMin);
  return `<section class="tp-card tp-hero tp-hero-free"><img class="tp-fox" src="icons/fox-daumen.png" alt="" width="300" height="300" />
    <div class="tp-lbl">Unterricht geschafft</div>
    <div class="tp-hero-title">${held} ${held === 1 ? 'Stunde' : 'Stunden'} heute.</div>
    <p class="tp-hero-sub">${fu.length ? `${fu.length} ${fu.length === 1 ? 'Stunde wartet' : 'Stunden warten'} noch aufs Nachbereiten: Mitarbeit, Verlauf, Folgestunde.` : 'Alles nachbereitet. Feierabend!'}</p>
    ${fu.length ? `<div class="tp-hero-list">${fu.slice(0, 4).map(l => {
      const p = tdParticipationOpen(l);
      return `<button class="tp-mat" onclick="tdOpenLesson('${l.id}')">${tdIcon('pen')}<div><b>${escapeHtml(tdCourse(l.courseId).name)}</b><span>${l.date === todayIso ? 'heute' : TD_DAY_SHORT[parseISODate(l.date).getDay()]}${l.topic ? ' · ' + escapeHtml(l.topic) : ''}${p.total && p.open ? ` · ${p.open} ohne Mitarbeit` : ''}</span></div></button>`;
    }).join('')}</div>` : ''}
    <div class="tp-hero-actions">
      ${fu.length ? `<button class="tp-btn tp-btn-white tp-btn-xl" onclick="tdOpenLesson('${fu[0].id}')">${tdIcon('pen')} Nachbereiten</button>` : `<button class="tp-btn tp-btn-white" onclick="tdOpenWeek('${addDaysISO(todayIso, 1)}')">${tdIcon('cal')} Woche ansehen</button>`}
    </div>
  </section>`;
}

/* Jede halbe Minute neu zeichnen, solange Heute sichtbar ist (Restzeit, Wechsel zur nächsten Stunde) */
function tdScheduleTick() {
  if (tdTimer) return;
  tdTimer = setInterval(() => {
    if (document.visibilityState !== 'visible' || (tdView !== 'today' && tdView !== 'lesson')) return;
    if (document.querySelector('.modal-backdrop.open')) return;
    if (tdView === 'lesson') return ckTick();
    if (document.activeElement && document.activeElement.id === 'tdTodoInput') return;
    renderToday();
  }, 30000);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && tdView === 'today' && typeof state !== 'undefined' && state) renderToday();
});

/* ---------- Mehr ---------- */
function renderMoreView() {
  const el = document.getElementById('moreName');
  if (el && document.activeElement !== el) el.value = tdUi().name || '';
  const priv = document.getElementById('morePrivacyState');
  if (priv) priv.textContent = state.privacyMode ? 'An: Namen gekürzt' : 'Aus';
}
function saveMoreName(v) {
  tdSetUi({ name: String(v || '').trim().slice(0, 40) });
  renderToday();
}

/* ---------- Schnelle Notiz ---------- */
let tdRecog = null;
function openQuickNote() {
  const now = tdNowDate();
  const todayIso = toISODate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const entries = tdDayEntries(todayIso).filter(e => e.state !== 'cancelled');
  const cur = entries.find(e => e.range && e.range.from <= nowMin && nowMin < e.range.to)
    || [...entries].reverse().find(e => e.range && e.range.to <= nowMin)
    || entries[0];
  const sel = document.getElementById('qnTarget');
  sel.innerHTML = entries.map(e => `<option value="${escapeHtml(e.key)}" ${e === cur ? 'selected' : ''}>${escapeHtml(e.course.name)}${e.range ? ' · ' + tdHHMM(e.range.from) : ''}${e.les.topic ? ' · ' + escapeHtml(e.les.topic) : ''}</option>`).join('')
    + `<option value="todo" ${cur ? '' : 'selected'}>Als To-do merken</option>`;
  document.getElementById('qnText').value = '';
  document.getElementById('qnMicBtn').style.display = tdSpeechCtor() ? '' : 'none';
  document.getElementById('qnMicHint').textContent = tdSpeechCtor() ? '' : 'Diktieren: das Mikrofon deiner Bildschirmtastatur nutzen.';
  openModal('quickNoteModal');
  setTimeout(() => document.getElementById('qnText').focus(), 50);
}
function tdSpeechCtor() { return window.SpeechRecognition || window.webkitSpeechRecognition || null; }
function quickNoteDictate() {
  const Ctor = tdSpeechCtor();
  const btn = document.getElementById('qnMicBtn');
  if (!Ctor) return;
  if (tdRecog) { tdRecog.stop(); return; }
  const ta = document.getElementById('qnText');
  const base = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
  tdRecog = new Ctor();
  tdRecog.lang = 'de-DE';
  tdRecog.interimResults = true;
  tdRecog.continuous = true;
  tdRecog.onresult = ev => {
    let txt = '';
    for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
    ta.value = base + txt;
  };
  tdRecog.onend = () => { tdRecog = null; btn.classList.remove('rec'); };
  tdRecog.onerror = () => { showToast('Diktat nicht möglich. Bitte Mikrofon erlauben oder die Tastatur nutzen.'); };
  btn.classList.add('rec');
  try { tdRecog.start(); } catch (e) { tdRecog = null; btn.classList.remove('rec'); }
}
function closeQuickNote() {
  if (tdRecog) tdRecog.stop();
  closeModal('quickNoteModal');
}
function saveQuickNote() {
  const text = document.getElementById('qnText').value.trim();
  if (!text) return closeQuickNote();
  const target = document.getElementById('qnTarget').value;
  if (target === 'todo') {
    if (!Array.isArray(state.todos)) state.todos = [];
    state.todos.push({ id: uid('todo'), text, done: false, createdAt: Date.now() });
    commitChange(true);
    showToast('Als To-do gemerkt.');
  } else {
    const id = tdEnsureLesson(target);
    const les = state.lessons.find(l => l.id === id);
    if (!les) return showToast('Stunde nicht gefunden.');
    const now = tdNowDate();
    const stamp = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    les.content = (les.content ? les.content.replace(/\s*$/, '') + '\n' : '') + `🗒 ${stamp} ${text}`;
    commitChange(true);
    showToast(`Notiz bei ${tdCourse(les.courseId)?.name || 'der Stunde'} gespeichert.`);
  }
  closeQuickNote();
  renderAll();
}

/* ---------- Navigation ---------- */
const TD_VIEWS = {
  today: { el: 'todayView', nav: 'navToday', title: '' },
  plan: { el: 'planView', nav: 'navPlan', title: 'Stundenplan' },
  grades: { el: 'gradesView', nav: 'tabBtnGrades', title: 'Kurse' },
  planner: { el: 'plannerView', nav: 'tabBtnPlanner', title: 'Material' },
  more: { el: 'moreView', nav: 'navMore', title: 'Mehr' },
  lesson: { el: 'cockpitView', nav: 'navToday', title: '' }      // Stunden-Cockpit gehört zu Heute
};
function tdApplyView(tab) {
  if (!TD_VIEWS[tab]) tab = 'today';
  tdView = tab;
  const navKey = tab === 'lesson' ? 'today' : tab;
  Object.entries(TD_VIEWS).forEach(([k, v]) => {
    const view = document.getElementById(v.el);
    if (view) view.style.display = k === tab ? 'block' : 'none';
    document.querySelectorAll(`[data-nav="${k}"]`).forEach(b => {
      b.classList.toggle('active', k === navKey);
      if (k === navKey) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  });
  if (tab !== 'lesson' && typeof ckStopDictation === 'function') ckStopDictation();
  if (tab !== 'grades' && typeof csCloseSheet === 'function') csCloseSheet();
  const ed = document.getElementById('aiAssistantModal');
  if (ed && ed.classList.contains('open')) closeModal('aiAssistantModal');   // Navigation verlässt den Editor (Entwurf wird gesichert)
  if (tab === 'today') tdSetTop(tdDateLong(toISODate(tdNowDate())), tdGreeting());
  else tdSetTop('', TD_VIEWS[tab].title);
  document.body.dataset.view = tab;
}

function tdSetTop(kicker, title) {
  const k = document.getElementById('topKicker');
  const t = document.getElementById('topTitle');
  if (k) k.textContent = kicker;
  if (t) t.textContent = title;
}
