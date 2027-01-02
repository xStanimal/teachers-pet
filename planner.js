/* Wochenplaner: Stundenplan-Vorlage, Wochenansicht, Stunden-Dialog, Material-Upload, Mitarbeit.
   Wird nach grades.js geladen. */

/* =========================================================
   CHRONOLOGISCHER WOCHENPLANER & STUNDENPLAN-VORLAGE
   ========================================================= */
function shiftWeek(deltaWeeks) {
  currentMondayStr = addDaysISO(currentMondayStr, deltaWeeks * 7);
  renderPlanner();
}

function jumpToCurrentWeek() {
  currentMondayStr = getMondayISO(new Date());
  renderPlanner();
}

/* Woche (Material → Woche): Kopf mit Wochenwahl, Erstellen und ⋯, Kurse als Chips, je Tag schlichte Stundenkarten.
   Stunden aus dem Stundenplan erscheinen von selbst (tdDayEntries, gestrichelt) und werden erst beim Speichern angelegt.
   Ein Tipp auf die Karte öffnet das Seitenblatt der Stunde (openLessonModal). Handy: Tagesleiste oben, ein Tag sichtbar. */
let wkDaySel = null;   // gewählter Tag am Handy (ISO), nur im Speicher

function wkDayCount() { return typeof schDays === 'function' && schDays().length > 5 ? 6 : 5; }

function wkEntries(iso, courseFilter, tagFilter) {
  let list = typeof tdDayEntries === 'function'
    ? tdDayEntries(iso)
    : state.lessons.filter(l => l.date === iso).map(les => ({ key: les.id, les, virtual: false, state: 'ok' }));
  if (courseFilter !== 'ALL') list = list.filter(e => e.les.courseId === courseFilter);
  if (tagFilter) list = list.filter(e => !e.virtual && (
    (e.les.tags || '').toLowerCase().includes(tagFilter) || (e.les.topic || '').toLowerCase().includes(tagFilter) ||
    (e.les.bookInfo || '').toLowerCase().includes(tagFilter)));
  return list;
}

function renderPlanner() {
  const filterSelect = document.getElementById('plannerCourseFilter');
  if (!filterSelect) return;
  const prevFilterVal = filterSelect.value || 'ALL';
  filterSelect.innerHTML = `<option value="ALL">Alle Kurse</option>` +
    state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  filterSelect.value = state.courses.some(c => c.id === prevFilterVal) ? prevFilterVal : 'ALL';

  const courseFilter = filterSelect.value;
  const tagInput = document.getElementById('plannerTagFilter');
  const tagFilter = (tagInput.value || '').trim().toLowerCase();
  if (tagFilter) document.getElementById('wkSearch').hidden = false;

  // Kurse als Chips, Suche hinter der Lupe
  const searchOpen = !document.getElementById('wkSearch').hidden;
  document.getElementById('wkChips').innerHTML =
    `<button class="mt-chip${courseFilter === 'ALL' ? ' on' : ''}" onclick="wkSetCourse('ALL')">Alle</button>` +
    state.courses.map(c => `<button class="mt-chip${courseFilter === c.id ? ' on' : ''}" onclick="wkSetCourse('${c.id}')"><i class="wk-cdot" style="background:${getCourseColor(c.id)}"></i>${escapeHtml(c.name)}</button>`).join('') +
    `<button class="mt-chip wk-find${searchOpen ? ' on' : ''}" onclick="wkToggleSearch()" aria-label="Stunden suchen" title="Nach Thema oder #Tag suchen"><svg class="tp-ic"><use href="#i-search"/></svg></button>`;

  const nDays = wkDayCount();
  const monDate = parseISODate(currentMondayStr);
  const lastStr = addDaysISO(currentMondayStr, nDays - 1);
  const kw = getISOWeekNumber(monDate);
  const calCourse = courseFilter !== 'ALL' ? state.courses.find(c => c.id === courseFilter) : undefined;
  const isos = Array.from({ length: nDays }, (_, i) => addDaysISO(currentMondayStr, i));
  const freeDays = isos.map(iso => scDayInfo(iso, calCourse));
  const freeNames = [...new Set(freeDays.filter(Boolean).map(f => `${SC_ICONS[f.kind]} ${f.name}`))];
  const lastDate = parseISODate(lastStr);
  const month = d => d.toLocaleDateString('de-DE', { month: 'long' });
  const range = monDate.getMonth() === lastDate.getMonth()
    ? `${monDate.getDate()}.–${lastDate.getDate()}. ${month(lastDate)}`
    : `${monDate.getDate()}. ${month(monDate).slice(0, 3)}. – ${lastDate.getDate()}. ${month(lastDate).slice(0, 3)}.`;
  document.getElementById('weekTitleBadge').innerHTML = `KW ${kw}<span>${escapeHtml(range)}</span>`;
  const freeLine = document.getElementById('wkFree');
  freeLine.hidden = !freeNames.length;
  freeLine.textContent = freeNames.join(' · ');

  const todayStr = toISODate(new Date());
  document.getElementById('wkTodayBtn').hidden = isos.includes(todayStr);
  if (!wkDaySel || !isos.includes(wkDaySel)) wkDaySel = isos.includes(todayStr) ? todayStr : isos[0];
  const dayShort = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const dayLong = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const perDay = isos.map(iso => wkEntries(iso, courseFilter, tagFilter));

  document.getElementById('wkDays').innerHTML = isos.map((iso, i) => {
    const d = parseISODate(iso);
    return `<button role="tab" aria-selected="${iso === wkDaySel}" class="wk-dtab${iso === wkDaySel ? ' on' : ''}${iso === todayStr ? ' today' : ''}${freeDays[i] ? ' free' : ''}" onclick="wkPickDay('${iso}')">
      <b>${dayShort[d.getDay()]}</b><small>${d.getDate()}.</small>${perDay[i].length ? '<i></i>' : ''}</button>`;
  }).join('');

  const grid = document.getElementById('weekGrid');
  grid.style.setProperty('--wk-n', nDays);
  grid.innerHTML = isos.map((iso, idx) => {
    const d = parseISODate(iso);
    const isToday = iso === todayStr;
    const free = freeDays[idx];
    const entries = perDay[idx];
    return `
      <section class="tp-card wk-day${isToday ? ' today' : ''}${iso === wkDaySel ? ' sel' : ''}${free ? ` wk-free wk-free-${free.kind}` : ''}" aria-label="${dayLong[d.getDay()]} ${formatGermanDate(iso)}">
        <div class="wk-dh"><b>${dayShort[d.getDay()]}</b><span>${formatGermanDate(iso).slice(0, 6)}${isToday ? ' · heute' : ''}</span></div>
        ${free ? `<div class="wk-free-label">${SC_ICONS[free.kind]} ${escapeHtml(free.name)}</div>` : ''}
        <div class="wk-list">
          ${entries.length ? entries.map(e => wkCard(e)).join('') : `<div class="wk-empty">${free ? 'unterrichtsfrei' : (tagFilter ? 'Nichts gefunden' : 'Keine Stunden')}</div>`}
        </div>
        <button class="wk-add" onclick="openLessonModal(null, '${iso}')">+ Stunde</button>
      </section>`;
  }).join('');
  renderPlannerStoffBar();
}

/* Schlichte Stundenkarte: Kurs · Stunde, Thema, kleine Infos und ein Statuspunkt. Ein Tipp öffnet das Seitenblatt. */
function wkCard(e) {
  const les = e.les;
  const course = state.courses.find(c => c.id === les.courseId);
  const color = getCourseColor(les.courseId);
  const range = e.range || (typeof tdSlotRange === 'function' ? tdSlotRange(les.slot) : null);
  const time = range && typeof tdHHMM === 'function' ? tdHHMM(range.from) : '';
  const slot = String(les.slot || '');
  const st = les.status === 'cancelled' ? 'off' : les.status === 'done' ? 'done' : (e.state === 'ok' ? 'ok' : 'miss');
  const stTitle = { off: 'Ausgefallen', done: 'Gehalten', ok: 'Bereit', miss: e.state === 'notopic' ? 'Thema fehlt' : 'Material fehlt' }[st];
  const stIcon = { off: '✕', done: '✓', ok: '✓', miss: '!' }[st];
  const nMat = (les.generatedMaterials || []).length + (les.attachments || []).length + (les.cloudLink ? 1 : 0);
  const nPart = Object.keys(les.participation || {}).filter(k => les.participation[k]?.val || les.participation[k]?.note).length;
  const openChecks = (les.checklist || []).filter(c => !c.done).length;
  const bits = [];
  if (les.bookInfo) bits.push(`<span class="wk-bit" title="Buch & Seiten">📖 ${escapeHtml(les.bookInfo.length > 22 ? les.bookInfo.slice(0, 21) + '…' : les.bookInfo)}</span>`);
  if (nMat) bits.push(`<span class="wk-bit" title="Material">${tdIcon('file')} ${nMat}</span>`);
  if (openChecks) bits.push(`<span class="wk-bit" title="Klassenbuch offen">☑️ ${openChecks}</span>`);
  if (nPart) bits.push(`<span class="wk-bit" title="Mitarbeit erfasst">🙋 ${nPart}</span>`);
  if (e.virtual) bits.push(`<span class="wk-bit wk-bit-miss">Thema fehlt</span>`);
  else if (st === 'miss') bits.push(`<span class="wk-bit wk-bit-miss">${stTitle}</span>`);
  const call = e.virtual ? `wkOpenVirtual('${les.courseId}', '${les.date}', ${escapeHtml(JSON.stringify(les.slot || ''))})` : `openLessonModal('${les.id}')`;
  return `<button class="wk-les${e.virtual ? ' virt' : ''}${st === 'off' ? ' off' : ''}" style="--c:${color}" onclick="${call}">
      <span class="wk-les-t"><i class="wk-cdot"></i><span>${escapeHtml(course ? course.name : 'Kurs')}${slot || time ? `<span class="wk-when">${escapeHtml([slot, time].filter(Boolean).join(' · '))}</span>` : ''}</span></span>
      <span class="wk-st wk-st-${st}" title="${stTitle}" aria-label="${stTitle}">${stIcon}</span>
      <b class="wk-les-topic">${escapeHtml(e.virtual ? 'aus dem Stundenplan' : (les.topic || 'Ohne Thema'))}</b>
      ${bits.length ? `<span class="wk-bits">${bits.join('')}</span>` : ''}
    </button>`;
}

function wkSetCourse(id) {
  document.getElementById('plannerCourseFilter').value = id;
  renderPlanner();
}
function wkToggleSearch() {
  const box = document.getElementById('wkSearch');
  const inp = document.getElementById('plannerTagFilter');
  if (box.hidden) { box.hidden = false; renderPlanner(); inp.focus(); }
  else { inp.value = ''; box.hidden = true; renderPlanner(); }
}
function wkPickDay(iso) { wkDaySel = iso; renderPlanner(); }
function wkCreate() {
  const f = document.getElementById('plannerCourseFilter').value;
  openAiAssistantModal(f && f !== 'ALL' ? f : null, null);
}
function wkOpenVirtual(courseId, date, slot) { openLessonModal(null, date, { courseId, slot }); }
function wkToggleMore(open) {
  const menu = document.getElementById('wkMoreMenu');
  const btn = document.getElementById('wkMoreBtn');
  if (!menu || !btn) return;
  const show = typeof open === 'boolean' ? open : menu.hidden;
  menu.hidden = !show;
  btn.setAttribute('aria-expanded', String(show));
}
document.addEventListener('click', ev => {
  const wm = document.getElementById('wkMoreMenu');
  if (wm && !wm.hidden && !ev.target.closest('.wk-more')) wkToggleMore(false);
  const lm = document.getElementById('lsMoreMenu');
  if (lm && !lm.hidden && !ev.target.closest('.ls-more')) lsToggleMore(false);
});

function cycleLessonStatus(lessonId) {
  const les = state.lessons.find(l => l.id === lessonId);
  if (!les) return;
  const order = ['planned', 'done', 'cancelled'];
  les.status = order[(order.indexOf(les.status || 'planned') + 1) % order.length];
  commitChange(true);
  renderPlanner();
}

function openTimetableModal() {
  // Der Stundenplan hat jetzt einen eigenen Bereich (schedule.js); der alte Dialog bleibt nur als Rückfall
  if (typeof renderSchedule === 'function') {
    document.querySelectorAll('.modal-backdrop.open').forEach(m => m.classList.remove('open'));
    switchMainTab('plan');
    return;
  }
  const sel = document.getElementById('ttCourseInput');
  sel.innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  renderTimetableList();
  openModal('timetableModal');
}

function renderTimetableList() {
  const container = document.getElementById('timetableList');
  const dayNames = ['', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
  if (state.timetable.length === 0) {
    container.innerHTML = '<p class="hint">Noch keine festen Wochenstunden angelegt.</p>';
    return;
  }
  const sorted = [...state.timetable].sort((a, b) => a.dayOfWeek - b.dayOfWeek || (a.slot || '').localeCompare(b.slot || ''));
  container.innerHTML = sorted.map(tt => {
    const c = state.courses.find(x => x.id === tt.courseId);
    return `
      <div class="snapshot-item">
        <span><strong>${dayNames[tt.dayOfWeek]}</strong> &bull; ${escapeHtml(tt.slot || '')} &bull; <strong>${escapeHtml(c ? c.name : 'Kurs')}</strong></span>
        <button class="btn btn-danger btn-xs" onclick="removeTimetableSlot('${tt.id}')">✕</button>
      </div>
    `;
  }).join('');
}

function addTimetableSlot() {
  const dayOfWeek = parseInt(document.getElementById('ttDayInput').value, 10);
  const courseId = document.getElementById('ttCourseInput').value;
  const slot = document.getElementById('ttSlotInput').value.trim();
  if (!courseId) return;
  state.timetable.push({ id: uid('tt'), dayOfWeek, courseId, slot });
  document.getElementById('ttSlotInput').value = '';
  commitChange(true);
  renderTimetableList();
}

function removeTimetableSlot(id) {
  state.timetable = state.timetable.filter(t => t.id !== id);
  commitChange(true);
  renderTimetableList();
}

/* Leere Stunde mit allen Feldern (Stundenplan-Vorlage, neue Stunde, Heute-Seite) */
function blankLesson(fields = {}) {
  return {
    id: uid('les'), courseId: '', date: toISODate(new Date()), slot: '', topic: '', status: 'planned',
    tags: '', bookInfo: '', cloudLink: '', content: '', handover: '', reflection: '',
    checklist: [], attachments: [], generatedMaterials: [], participationMode: 'symbols', participation: {},
    ...fields
  };
}

function applyTimetableToWeek() {
  if (state.timetable.length === 0) {
    openTimetableModal();
    return showToast('Bitte erst deinen festen Wochenstundenplan anlegen.');
  }
  let added = 0;
  const skipped = [];
  state.timetable.forEach(tt => {
    const targetDate = addDaysISO(currentMondayStr, tt.dayOfWeek - 1);
    // keine Stunden in Ferien, an Feiertagen und eigenen freien Tagen (schoolcal.js)
    const free = scDayInfo(targetDate, state.courses.find(c => c.id === tt.courseId));
    if (free) { skipped.push(free.name); return; }
    const exists = state.lessons.some(l => l.date === targetDate && l.courseId === tt.courseId && (l.slot || '') === (tt.slot || ''));
    if (!exists) {
      state.lessons.push(blankLesson({ courseId: tt.courseId, date: targetDate, slot: tt.slot || '' }));
      added++;
    }
  });
  commitChange(true);
  renderPlanner();
  const skipNote = skipped.length ? ` ${skipped.length} ${skipped.length === 1 ? 'Stunde fällt' : 'Stunden fallen'} weg (${[...new Set(skipped)].join(', ')}).` : '';
  showToast((added > 0 ? `${added} ${added === 1 ? 'Stunde' : 'Stunden'} aus deiner Vorlage eingefügt.` : (skipped.length ? 'Keine Stunden eingefügt.' : 'Alle Stunden dieser Woche waren bereits angelegt.')) + skipNote);
}

function findNextCourseDate(courseId, afterDateIso) {
  const courseSlots = state.timetable.filter(t => t.courseId === courseId);
  const course = state.courses.find(c => c.id === courseId);
  if (courseSlots.length > 0) {
    // nächster Termin laut Vorlage, Ferien und Feiertage überspringen (bis über die Sommerferien)
    for (let i = 1; i <= 70; i++) {
      const candIso = addDaysISO(afterDateIso, i);
      const dow = parseISODate(candIso).getDay();
      if (courseSlots.some(s => s.dayOfWeek === dow) && !scDayInfo(candIso, course)) return candIso;
    }
  }
  let next = addDaysISO(afterDateIso, 7);
  for (let i = 0; i < 10 && scDayInfo(next, course); i++) next = addDaysISO(next, 7);
  return next;
}

function quickShiftLesson(lessonId) {
  const les = state.lessons.find(l => l.id === lessonId);
  if (!les) return;
  const nextDate = findNextCourseDate(les.courseId, les.date);
  const cascade = confirm(`Stunde „${les.topic || 'Unbenannt'}“ auf ${formatGermanDate(nextDate)} verschieben?\n\nOK = Diese UND alle folgenden Stunden dieses Kurses nach hinten schieben.\nAbbrechen = Vorgang abbrechen.`);
  if (!cascade) return;

  const futureLessons = state.lessons
    .filter(l => l.courseId === les.courseId && l.date >= les.date)
    .sort((a, b) => b.date.localeCompare(a.date));

  futureLessons.forEach(fl => {
    fl.date = findNextCourseDate(fl.courseId, fl.date);
  });

  commitChange(true);
  renderPlanner();
  showToast('Stundenreihe um einen Termin nach hinten verschoben.');
}

/* =========================================================
   STUNDEN-DETAIL-MODAL, MATERIAL-UPLOAD & MITARBEIT
   ========================================================= */
/* Seitenblatt der Stunde (auf dem Handy von unten): Kopf mit Kurs · Tag · Stunde (antippen = ändern), Thema, Status,
   „Stunde öffnen“ (Cockpit) und „Material erstellen“, Vorbereitung offen, alles andere eingeklappt mit kurzer Vorschau.
   fields: Vorgaben für eine neue Stunde (z. B. Kurs und Stunde aus dem Stundenplan). */
function openLessonModal(lessonId, defaultDate = null, fields = null) {
  const courseSel = document.getElementById('lesCourseInput');
  courseSel.innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  if (lessonId) {
    const orig = state.lessons.find(l => l.id === lessonId);
    if (!orig) return;
    editingLessonDraft = JSON.parse(JSON.stringify(orig));
    document.getElementById('lessonModalTitle').textContent = 'Stunde';
    document.getElementById('deleteLessonBtn').style.display = 'inline-flex';
    document.getElementById('shiftLessonBtn').style.display = 'inline-flex';
  } else {
    editingLessonDraft = blankLesson({
      courseId: getActiveCourse()?.id || state.courses[0]?.id,
      date: defaultDate || toISODate(new Date()),
      ...(fields || {})
    });
    document.getElementById('lessonModalTitle').textContent = fields ? 'Aus dem Stundenplan' : 'Neue Stunde';
    document.getElementById('deleteLessonBtn').style.display = 'none';
    document.getElementById('shiftLessonBtn').style.display = 'none';
  }

  courseSel.value = editingLessonDraft.courseId;
  document.getElementById('lesDateInput').value = editingLessonDraft.date;
  document.getElementById('lesSlotInput').value = editingLessonDraft.slot || '';
  document.getElementById('lesTopicInput').value = editingLessonDraft.topic || '';
  document.getElementById('lesStatusInput').value = editingLessonDraft.status || 'planned';
  document.getElementById('lesTagsInput').value = editingLessonDraft.tags || '';
  document.getElementById('lesBookInput').value = editingLessonDraft.bookInfo || '';
  document.getElementById('lesLinkInput').value = editingLessonDraft.cloudLink || '';
  document.getElementById('lesContentInput').value = editingLessonDraft.content || '';
  document.getElementById('lesHandoverInput').value = editingLessonDraft.handover || '';
  document.getElementById('lesReflectionInput').value = editingLessonDraft.reflection || '';
  document.getElementById('lesPartModeSelect').value = editingLessonDraft.participationMode || 'symbols';

  renderLessonChecklist();
  renderLessonAttachments();
  renderLessonParticipationList();
  const isNew = !lessonId;
  document.getElementById('lsMoreWrap').hidden = isNew;
  lsToggleMore(false);
  document.getElementById('lsBasics').open = isNew && !fields;
  document.querySelectorAll('#lessonModal .ls-sec').forEach(d => { d.open = false; });
  lsSync();
  openModal('lessonModal');
  const sc = document.querySelector('#lessonModal .ls-scroll');
  if (sc) sc.scrollTop = 0;
  if (isNew && !fields) setTimeout(() => document.getElementById('lesCourseInput').focus({ preventScroll: true }), 30);
}

/* Kopfzeile, Status-Umschalter, Hinweis der Stunde davor und Vorschauen der eingeklappten Abschnitte */
function lsSync() {
  if (!editingLessonDraft) return;
  const courseId = document.getElementById('lesCourseInput').value;
  const course = state.courses.find(c => c.id === courseId);
  const date = document.getElementById('lesDateInput').value;
  const slot = document.getElementById('lesSlotInput').value.trim();
  const range = slot && typeof tdSlotRange === 'function' ? tdSlotRange(slot) : null;
  const d = date ? parseISODate(date) : null;
  const day = d ? `${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][d.getDay()]} ${formatGermanDate(date).slice(0, 6)}` : 'ohne Datum';
  document.getElementById('lsMeta').textContent = [course ? course.name : 'Kurs wählen', day, slot, range && typeof tdHHMM === 'function' ? tdHHMM(range.from) : '']
    .filter(Boolean).join(' · ');
  document.getElementById('lsDot').style.background = course ? getCourseColor(course.id) : 'var(--ink-500)';
  lsSetStatus(document.getElementById('lesStatusInput').value || 'planned');
  // Hinweis der letzten Stunde des Kurses davor (Übergabe)
  const prev = state.lessons.filter(l => l.courseId === courseId && l.handover && l.id !== editingLessonDraft.id && (!date || l.date < date))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const hint = document.getElementById('lsPrevHint');
  hint.hidden = !prev;
  hint.textContent = prev ? `💡 Von letzter Stunde (${formatGermanDate(prev.date).slice(0, 6)}): ${prev.handover}` : '';
  lsSyncSummaries();
}

function lsSetStatus(v) {
  document.getElementById('lesStatusInput').value = v;
  document.querySelectorAll('#lessonModal .ls-status button').forEach(b => {
    const on = b.dataset.v === v;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
}

function lsSyncSummaries() {
  if (!editingLessonDraft) return;
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  const items = editingLessonDraft.checklist || [];
  const open = items.filter(c => !c.done).length;
  set('lsSumCheck', !items.length ? 'leer' : open ? `${open} offen` : 'alles erledigt');
  const content = document.getElementById('lesContentInput').value.trim();
  const lines = content ? content.split('\n').filter(l => l.trim()).length : 0;
  set('lsSumContent', !lines ? 'leer' : lines === 1 ? (content.length > 34 ? content.slice(0, 33) + '…' : content) : `${lines} Einträge`);
  const part = editingLessonDraft.participation || {};
  const rated = Object.keys(part).filter(k => part[k]?.val).length;
  const noted = Object.keys(part).filter(k => part[k]?.note && !part[k]?.val).length;
  set('lsSumPart', rated || noted ? [rated ? `${rated} bewertet` : '', noted ? `${noted} Notiz${noted === 1 ? '' : 'en'}` : ''].filter(Boolean).join(', ') : 'noch nichts');
  const ho = document.getElementById('lesHandoverInput').value.trim();
  const rf = document.getElementById('lesReflectionInput').value.trim();
  set('lsSumAfter', ho || rf ? [ho ? 'Übergabe' : '', rf ? 'Reflexion' : ''].filter(Boolean).join(', ') : 'leer');
  const tags = document.getElementById('lesTagsInput').value.trim();
  const link = document.getElementById('lesLinkInput').value.trim();
  set('lsSumMore', tags || link ? [tags, link ? 'Cloud-Link' : ''].filter(Boolean).join(' · ') : 'Tags, Cloud-Link');
}

function lsToggleMore(open) {
  const menu = document.getElementById('lsMoreMenu');
  const btn = document.getElementById('lsMoreBtn');
  if (!menu || !btn) return;
  const show = typeof open === 'boolean' ? open : menu.hidden;
  menu.hidden = !show;
  btn.setAttribute('aria-expanded', String(show));
}

/* Speichert und öffnet die Stunde im Stunden-Cockpit */
function lsOpenCockpit() {
  saveLesson(false);
  closeModal('lessonModal');
  if (typeof openCockpit === 'function') openCockpit(editingLessonDraft.id);
}

function renderLessonChecklist() {
  const c = document.getElementById('lesChecklistContainer');
  const items = editingLessonDraft.checklist || [];
  c.innerHTML = items.map((item, idx) => `
    <label class="ls-check${item.done ? ' done' : ''}">
      <input type="checkbox" ${item.done ? 'checked' : ''} onchange="editingLessonDraft.checklist[${idx}].done = this.checked; renderLessonChecklist();" />
      <span>${escapeHtml(item.text)}</span>
      <button type="button" class="tp-link" onclick="event.preventDefault(); editingLessonDraft.checklist.splice(${idx},1); renderLessonChecklist();" aria-label="Eintrag löschen">✕</button>
    </label>
  `).join('');
  lsSyncSummaries();
}

function addLessonCheckItem() {
  const inp = document.getElementById('newCheckItemInput');
  const txt = inp.value.trim();
  if (!txt) return;
  if (!editingLessonDraft.checklist) editingLessonDraft.checklist = [];
  editingLessonDraft.checklist.push({ text: txt, done: false });
  inp.value = '';
  renderLessonChecklist();
}

/* Datei (PDF, Word, Text) → Anhang { id, name, kind, text } für lesson.attachments; null, wenn kein Text drin ist.
   Gemeinsam für Stunden-Dialog und Erstellen (studio.js). Nur für eigenes Material, die Auswahl davor trifft bpFilesToAttachments (bookpage.js). */
async function materialFileToAttachment(file) {
  const name = file.name || 'Datei';
  const lower = name.toLowerCase();
  showToast(`Lese „${name}“ aus...`);
  let extractedText = '';
  let kind = 'Dokument';
  if (lower.endsWith('.pdf')) {
    kind = 'PDF-Arbeitsblatt';
    extractedText = await extractTextFromPDF(file);
  } else if (lower.endsWith('.docx')) {
    kind = 'Word-Dokument';
    extractedText = await extractTextFromDocx(file);
  } else {
    kind = 'Textdatei';
    extractedText = await file.text();
  }
  const cleaned = (extractedText || '').replace(/\s+\n/g, '\n').trim();
  if (!cleaned) {
    showToast(`Konnte keinen Text in „${name}“ erkennen.`);
    return null;
  }
  return { id: uid('att'), name, kind, text: cleaned.slice(0, 12000) };
}

async function handleMaterialUpload(event, book = false) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  const draft = editingLessonDraft;
  if (!files.length || !draft) return;
  const course = state.courses.find(c => c.id === document.getElementById('lesCourseInput').value);
  const { atts, topic } = await bpFilesToAttachments(files, { course, book });
  if (!atts.length || editingLessonDraft !== draft) return;   // abgebrochen oder inzwischen eine andere Stunde offen
  draft.attachments = [...(draft.attachments || []), ...atts];
  const top = document.getElementById('lesTopicInput');
  if (topic && !top.value.trim()) top.value = topic;
  renderLessonAttachments();
  showToast(atts.length === 1 ? 'Angehängt. Speichere die Stunde, damit es bleibt.' : `${atts.length} Dateien angehängt. Speichere die Stunde, damit sie bleiben.`);
}

async function extractTextFromPDF(file) {
  await ensurePdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let fullText = '';
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const pageStr = content.items.map(item => item.str).join(' ');
    fullText += `\n--- Seite ${i} ---\n` + pageStr;
  }
  return fullText;
}

async function extractTextFromDocx(file) {
  await ensureMammoth();
  const arrayBuffer = await file.arrayBuffer();
  const res = await mammoth.extractRawText({ arrayBuffer });
  return res.value || '';
}

/* Foto von eigenem Material (Tafelbild, eigenes Blatt) → Text per KI. Nur nach ausdrücklicher Wahl im Dialog (bpOwn, bookpage.js),
   Buchseiten nie: Die Verlage erlauben das Hochladen in eine KI nicht. */
async function extractOwnPhotoText(file) {
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!aiKeyFor(aiCfg, model)) {
    throw new Error(aiProvider(model) === 'tp'
      ? 'Damit die KI dein Foto lesen kann, bitte erst in der Cloud mit deinem Konto anmelden.'
      : `Damit die KI dein Foto lesen kann, bitte erst deinen ${aiProvider(model) === 'anthropic' ? 'Claude' : 'Gemini'} API-Schlüssel hinterlegen (Button „🔑 KI-Einstellungen“).`);
  }
  const base64Jpeg = await resizeImageToBase64(file, 1400, 0.82);
  // Abschreiben braucht kaum Nachdenken: niedrige Denktiefe spart Zeit und Kosten
  const { text, usedFallback } = await aiGenerate({
    cfg: aiCfg, model, imageBase64: base64Jpeg, effort: 'low', timeoutMs: 120000, onStatus: showToast,
    userText: 'Lies dieses Foto von eigenem Material einer Lehrkraft (Tafelbild, selbst geschriebenes Blatt) vollständig und strukturiert als reinen Text aus. Gib nur den extrahierten Inhalt zurück, ohne Einleitung.'
  });
  if (usedFallback) showToast(`⚠️ Text mit dem einfacheren Notfall-Modell ${aiModelLabel(AI_FALLBACK_MODEL)} ausgelesen – bitte kurz prüfen.`);
  return text;
}

/* ---------- Fotos aufnehmen (Buchseiten, Lehrplan, Vorgaben) ----------
   Gemeinsam für Kurztest, Lehrplan & Stoff und Klassenarbeitsvorgaben: verkleinert, nur im Speicher, nie gespeichert. */
async function photoAddFiles(list, input, max, maxEdge = 2000) {
  const files = Array.from(input.files || []).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  input.value = '';
  if (!files.length) return 0;
  const room = max - list.length;
  if (room <= 0) { showToast(`Höchstens ${max} Fotos auf einmal. Bitte erst eines entfernen.`); return 0; }
  if (files.length > room) showToast(`Nur die ersten ${room} Fotos werden genommen (höchstens ${max}).`);
  let added = 0;
  for (const file of files.slice(0, room)) {
    try {
      list.push({ b64: await resizeImageToBase64(file, maxEdge, 0.85), name: file.name || 'Foto' });
      added++;
    } catch (e) {
      showToast(`„${file.name}“ ließ sich nicht öffnen. Bitte als JPG oder PNG versuchen.`);
    }
  }
  return added;
}

/* Vorschaubilder mit ✕; removeCall(i) liefert den onclick-Aufruf zum Entfernen */
function photoThumbsHtml(list, removeCall) {
  return list.map((p, i) => `
    <div class="qt-thumb"><img src="data:image/jpeg;base64,${p.b64}" alt="Foto ${i + 1}" />
      <button type="button" class="qt-thumb-del" onclick="${removeCall(i)}" title="Foto entfernen">✕</button>
      <span>Seite ${i + 1}</span></div>`).join('');
}

function resizeImageToBase64(file, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) { height = Math.round(height * (maxDim / width)); width = maxDim; }
        else { width = Math.round(width * (maxDim / height)); height = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      resolve(dataUrl.split(',')[1]);
    };
    img.onerror = reject;
    img.src = url;
  });
}

/* Material der Stunde als Kacheln: gespeichertes KI-Material (öffnet im Editor), Anhänge (Text ansehen), Anhang hinzufügen */
function renderLessonAttachments() {
  const list = document.getElementById('lesAttachmentsList');
  const atts = editingLessonDraft.attachments || [];
  const aiMats = editingLessonDraft.generatedMaterials || [];
  const kindName = m => m.kind === 'lessonplan' ? `Verlaufsplan, ${(m.plan?.materials || []).length} Material`
    : (m.kind === 'quicktest' || m.kind === 'exam') ? `${m.kind === 'exam' ? 'Klassenarbeit' : 'Kurztest'}${(m.variants || []).length > 1 ? `, ${m.variants.length} Versionen` : ''}`
    : `${MAT_KIND_NAMES[m.kind] || 'Arbeitsblatt'}${(m.versions || []).length ? `, ${m.versions.length + 1} Fassungen` : ''}`;
  const icon = k => tdIcon(k === 'board' ? 'board' : k === 'lessonplan' ? 'cal' : 'file');

  list.innerHTML = aiMats.map((m, idx) => `
    <div class="ls-tile">
      <button type="button" class="ls-tile-main" onclick="loadSavedMaterialIntoEditor(${idx})" title="Im Editor öffnen">
        <span class="ls-tile-ic">${icon(m.kind)}</span><span><b>${escapeHtml(m.title || 'Material')}</b><small>${escapeHtml(kindName(m))}</small></span>
      </button>
      <button type="button" class="ls-tile-x" onclick="if (confirm('Dieses Material von der Stunde entfernen?')) { editingLessonDraft.generatedMaterials.splice(${idx},1); renderLessonAttachments(); }" aria-label="Entfernen">✕</button>
    </div>`).join('') + atts.map((att, idx) => `
    <div class="ls-tile">
      <button type="button" class="ls-tile-main" onclick="openViewAttachment(${idx})" title="Text ansehen">
        <span class="ls-tile-ic ls-tile-att">📎</span><span><b>${escapeHtml(att.name)}</b><small>${escapeHtml(att.kind)} · ${Math.max(1, Math.round((att.text?.length || 0) / 1024))} KB Text</small></span>
      </button>
      <button type="button" class="ls-tile-x" onclick="editingLessonDraft.attachments.splice(${idx},1); renderLessonAttachments();" aria-label="Entfernen">✕</button>
    </div>`).join('') + pcTilesHtml(editingLessonDraft) + `
    <label class="ls-tile ls-tile-add" title="Wird auf deinem Gerät gelesen: Thema, Fachbegriffe und Regeln für die Stunde">
      <span class="ls-tile-ic">📷</span><span><b>Buchseite</b><small>per Foto</small></span>
      <input type="file" multiple accept="image/*" hidden onchange="handleMaterialUpload(event, true)" />
    </label>
    <label class="ls-tile ls-tile-add" title="Foto, PDF oder Word hinterlegen; gespeichert wird nur der Text">
      <span class="ls-tile-ic">📎</span><span><b>Anhang</b><small>Foto, PDF, Word</small></span>
      <input type="file" multiple accept=".pdf,.docx,.txt,image/*" hidden onchange="handleMaterialUpload(event)" />
    </label>`;
}

function openViewAttachment(idx) {
  viewingAttachmentIndex = idx;
  const att = editingLessonDraft.attachments[idx];
  document.getElementById('viewAttTitle').textContent = att.name;
  document.getElementById('viewAttText').value = att.text;
  openModal('viewAttachmentModal');
}

function saveViewingAttachment() {
  if (viewingAttachmentIndex > -1 && editingLessonDraft.attachments[viewingAttachmentIndex]) {
    editingLessonDraft.attachments[viewingAttachmentIndex].text = document.getElementById('viewAttText').value;
    renderLessonAttachments();
  }
  closeModal('viewAttachmentModal');
}

function deleteViewingAttachment() {
  if (viewingAttachmentIndex > -1) {
    editingLessonDraft.attachments.splice(viewingAttachmentIndex, 1);
    renderLessonAttachments();
  }
  closeModal('viewAttachmentModal');
}

function changeLessonPartMode(mode) {
  editingLessonDraft.participationMode = mode;
  renderLessonParticipationList();
}

function renderLessonParticipationList() {
  const courseId = document.getElementById('lesCourseInput').value;
  editingLessonDraft.courseId = courseId;
  const course = state.courses.find(c => c.id === courseId);
  const container = document.getElementById('lesParticipationContainer');
  if (!course || course.students.length === 0) {
    container.innerHTML = '<p class="hint" style="padding:10px;">In diesem Kurs sind noch keine Schüler angelegt.</p>';
    return;
  }

  const mode = editingLessonDraft.participationMode || 'symbols';
  if (!editingLessonDraft.participation) editingLessonDraft.participation = {};

  const sorted = [...course.students].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  container.innerHTML = sorted.map(stu => {
    const entry = editingLessonDraft.participation[stu.id] || { val: '', note: '' };
    let controlHtml = '';

    if (mode === 'symbols') {
      const syms = ['++', '+', 'o', '-', '--'];
      controlHtml = `<div style="display:flex; gap:3px;">` + syms.map(sym => `
        <button type="button" class="sym-btn ${entry.val === sym ? 'active' : ''}" onclick="setStudentPartVal('${stu.id}', '${sym}')">${sym}</button>
      `).join('') + `</div>`;
    } else if (mode === 'grades') {
      controlHtml = `<input type="text" class="form-control" style="width:74px; padding:4px 6px; text-align:center;" placeholder="z. B. 2+" value="${escapeHtml(entry.val || '')}" oninput="setStudentPartText('${stu.id}', this.value)" />`;
    } else if (mode === 'points') {
      controlHtml = `<input type="number" step="0.5" class="form-control" style="width:74px; padding:4px 6px; text-align:center;" placeholder="Pkt." value="${escapeHtml(entry.val || '')}" oninput="setStudentPartText('${stu.id}', this.value)" />`;
    } else {
      controlHtml = `<span style="font-size:11.5px; color:var(--muted);">Notiz →</span>`;
    }

    return `
      <div class="part-row">
        <div>
          <strong>${escapeHtml(formatDisplayName(stu.name))}</strong>
          ${stu.subClass ? `<span style="font-size:11px; color:var(--muted);">(${escapeHtml(stu.subClass)})</span>` : ''}
        </div>
        <div>${controlHtml}</div>
        <div>
          <input type="text" class="form-control" style="padding:4px 7px; font-size:12px;" placeholder="Kurznotiz..." value="${escapeHtml(entry.note || '')}" oninput="setStudentPartNote('${stu.id}', this.value)" />
        </div>
      </div>
    `;
  }).join('');
}

function setStudentPartVal(stuId, sym) {
  if (!editingLessonDraft.participation[stuId]) editingLessonDraft.participation[stuId] = { val: '', note: '' };
  editingLessonDraft.participation[stuId].val = (editingLessonDraft.participation[stuId].val === sym) ? '' : sym;
  renderLessonParticipationList();
  lsSyncSummaries();
}

function setStudentPartText(stuId, val) {
  if (!editingLessonDraft.participation[stuId]) editingLessonDraft.participation[stuId] = { val: '', note: '' };
  editingLessonDraft.participation[stuId].val = val.trim();
  lsSyncSummaries();
}

function setStudentPartNote(stuId, note) {
  if (!editingLessonDraft.participation[stuId]) editingLessonDraft.participation[stuId] = { val: '', note: '' };
  editingLessonDraft.participation[stuId].note = note;
  lsSyncSummaries();
}

function symbolToNumericGrade(sym, scale) {
  const map16 = { '++': 1.0, '+': 2.0, 'o': 3.0, '-': 4.0, '--': 5.0 };
  const map15 = { '++': 14, '+': 11, 'o': 8, '-': 5, '--': 2 };
  if (scale === '1-6') {
    if (map16[sym] !== undefined) return map16[sym];
    return parseGradeValue(sym, '1-6', null);
  } else {
    if (map15[sym] !== undefined) return map15[sym];
    return parseGradeValue(sym, '0-15', null);
  }
}

/* Mitarbeit dieser Stunde zählt in die Notenspalte „Mitarbeit (aus den Stunden)“ (cockpit.js, olSyncGrades).
   Früher entstand hier je Stunde eine eigene Spalte; jetzt eine Spalte je Kurs mit dem Schnitt aller Stunden. */
function pushLessonParticipationToGrades() {
  editingLessonDraft.partToGrades = true;
  saveLesson(false);
  const course = state.courses.find(c => c.id === editingLessonDraft.courseId);
  if (!course) return;
  olSyncGrades(course.id);
  commitChange(true);
  renderGrades();
  showToast('Mitarbeit zählt jetzt in die Spalte „Mitarbeit (aus den Stunden)“.');
}

function saveLesson(closeAfter = true) {
  editingLessonDraft.courseId = document.getElementById('lesCourseInput').value;
  editingLessonDraft.date = document.getElementById('lesDateInput').value;
  editingLessonDraft.slot = document.getElementById('lesSlotInput').value.trim();
  editingLessonDraft.topic = document.getElementById('lesTopicInput').value.trim();
  editingLessonDraft.status = document.getElementById('lesStatusInput').value;
  editingLessonDraft.tags = document.getElementById('lesTagsInput').value.trim();
  editingLessonDraft.bookInfo = document.getElementById('lesBookInput').value.trim();
  editingLessonDraft.cloudLink = document.getElementById('lesLinkInput').value.trim();
  editingLessonDraft.content = document.getElementById('lesContentInput').value;
  editingLessonDraft.handover = document.getElementById('lesHandoverInput').value.trim();
  editingLessonDraft.reflection = document.getElementById('lesReflectionInput').value.trim();

  const idx = state.lessons.findIndex(l => l.id === editingLessonDraft.id);
  const orig = idx > -1 ? state.lessons[idx] : null;
  // geänderte Mitarbeit (nur bei Stunden, die schon in die Noten zählen bzw. jetzt neu bewertet wurden) nachrechnen
  const changed = Object.keys({ ...(orig?.participation || {}), ...(editingLessonDraft.participation || {}) })
    .filter(id => (orig?.participation?.[id]?.val || '') !== (editingLessonDraft.participation?.[id]?.val || ''));
  if (changed.length && (!orig || orig.partToGrades || !Object.values(orig.participation || {}).some(p => p && p.val))) editingLessonDraft.partToGrades = true;
  const moved = orig && (orig.courseId !== editingLessonDraft.courseId || orig.status !== editingLessonDraft.status);
  if (idx > -1) state.lessons[idx] = editingLessonDraft;
  else state.lessons.push(editingLessonDraft);
  if (editingLessonDraft.partToGrades || orig?.partToGrades) {
    if (moved) { olSyncGrades(orig.courseId); olSyncGrades(editingLessonDraft.courseId); }
    else if (changed.length) olSyncGrades(editingLessonDraft.courseId, changed);
  }

  commitChange(true);
  renderPlanner();
  ckRefresh();
  if (closeAfter) {
    closeModal('lessonModal');
    showToast('Stunde gespeichert.');
  }
}

function deleteEditingLesson() {
  if (!editingLessonDraft || !confirm('Diese Stunde wirklich löschen?')) return;
  state.lessons = state.lessons.filter(l => l.id !== editingLessonDraft.id);
  commitChange(true);
  renderPlanner();
  closeModal('lessonModal');
}

function shiftEditingLesson() {
  saveLesson(false);
  closeModal('lessonModal');
  quickShiftLesson(editingLessonDraft.id);
}

function openEpochalCalcModal() {
  const today = toISODate(new Date());
  const sixWeeksAgo = addDaysISO(today, -42);
  document.getElementById('epFromDate').value = sixWeeksAgo;
  document.getElementById('epToDate').value = today;
  renderEpochalPreview();
  openModal('epochalCalcModal');
}

function computeEpochalSuggestions() {
  const course = getActiveCourse();
  const from = document.getElementById('epFromDate').value;
  const to = document.getElementById('epToDate').value;
  const relevantLessons = state.lessons.filter(l =>
    l.courseId === course.id && (!from || l.date >= from) && (!to || l.date <= to)
  );

  return course.students.map(stu => {
    const vals = [];
    const notes = [];
    relevantLessons.forEach(les => {
      const entry = les.participation?.[stu.id];
      if (!entry) return;
      if (entry.val) {
        const n = symbolToNumericGrade(entry.val, course.scale);
        if (n !== null) vals.push(n);
      }
      if (entry.note) notes.push(`${formatGermanDate(les.date).slice(0, 5)}: ${entry.note}`);
    });
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return { student: stu, count: vals.length, avg, notes };
  });
}

function renderEpochalPreview() {
  const course = getActiveCourse();
  const rows = computeEpochalSuggestions();
  document.getElementById('epochalPreviewTable').innerHTML = `
    <table>
      <thead>
        <tr>
          <th style="text-align:left;">Name</th>
          <th>Erfasste Stunden</th>
          <th>Vorschlag</th>
          <th style="text-align:left;">Gesammelte Beobachtungs-Notizen</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <td style="text-align:left;"><strong>${escapeHtml(formatDisplayName(r.student.name))}</strong></td>
            <td>${r.count}x</td>
            <td><strong>${formatGrade(r.avg, course.scale)}</strong></td>
            <td style="text-align:left; font-size:12px; color:var(--muted);">${escapeHtml(r.notes.join(' | ') || '–')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function transferEpochalToGrades() {
  const course = getActiveCourse();
  const rows = computeEpochalSuggestions();
  const oralCat = course.categories[1] || course.categories[0];
  const title = document.getElementById('epAssTitle').value.trim() || 'Epochalnote';
  const assId = uid('ass');

  course.assessments.push({
    id: assId,
    title,
    categoryId: oralCat.id,
    weight: 1,
    date: toISODate(new Date()),
    mode: 'direct',
    maxPoints: 0
  });

  rows.forEach(r => {
    if (r.avg !== null) {
      r.student.grades[assId] = course.scale === '1-6'
        ? r.avg.toFixed(1).replace('.', ',')
        : String(Math.round(r.avg));
    }
  });

  closeModal('epochalCalcModal');
  commitChange(true);
  renderGrades();
  showToast(`„${title}“ erfolgreich in den Notenrechner übernommen!`);
}
