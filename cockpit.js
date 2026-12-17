/* =========================================================
   STUNDEN-COCKPIT (vor app.js geladen, nutzt deren Funktionen erst zur Laufzeit)
   Eine Stunde auf einem Bildschirm: oben Plan und Material, darunter Anwesenheit, mündliche Mitarbeit und Notizen,
   unten die Folgestunde. Geöffnet über openCockpit(key) aus Heute („Stunde starten“, Nachbereiten, Tagesweg).
   Daten (alles an der Stunde, geht mit dem normalen verschlüsselten Sync):
   - lesson.absent { schülerId: 'absent' | 'late' }   (fehlt = alle da; Schlüssel je Kind → Zusammenführen je Kind)
   - lesson.participation { schülerId: { val, note } } wie bisher (Symbole/Note/Punkte), Notizen zu einem Kind in note
   - lesson.content = „Zur Stunde“ (wie schnelle Notiz: „🗒 HH:MM Text“), lesson.classLog = Klassengeschehen (neu, Text)
   - lesson.partToGrades = true: Mitarbeit dieser Stunde zählt in die Notenspalte „Mitarbeit (aus den Stunden)“
   Mündliche Noten: je Kurs eine Spalte (id OL_ASS_PREFIX + Kurs-ID, Kategorie mündlich), Wert je Kind = Schnitt aller
   Stunden mit partToGrades. Feste id = auf zwei Geräten dieselbe Spalte. Nichts davon geht an die KI.
   ========================================================= */

const OL_ASS_PREFIX = 'ass_mdl_';
const CK_SYMBOLS = ['++', '+', 'o', '-', '--'];
const CK_SYMBOL_TEXT = { '++': '++', '+': '+', 'o': 'o', '-': '−', '--': '−−' };

let ckLessonId = null;
let ckTab = 'lesson';         // Notizen: lesson | class
let ckOpenNote = null;        // Schüler-ID mit offenem Notizfeld
let ckEditText = false;       // ganzen Text der Notizen bearbeiten
let ckRecog = null;

/* ---------- Öffnen, Navigation ---------- */
function openCockpit(key) {
  const id = tdEnsureLesson(key);
  if (!id) return;
  if (ckLessonId !== id) { ckTab = 'lesson'; ckOpenNote = null; ckEditText = false; }
  ckLessonId = id;
  switchMainTab('lesson');
}
function ckLesson() { return state.lessons.find(l => l.id === ckLessonId) || null; }
function ckBack() {
  ckStopDictation();
  switchMainTab('today');
}

/* ---------- Mündliche Noten → Notenspalte ---------- */
function olOralCategory(course) {
  const cats = course.categories || [];
  return cats.find(c => /m[üu]ndl|sonstig|mitarbeit|so\b/i.test(c.name || '')) || cats[1] || cats[0] || null;
}
function olAssessmentId(course) { return OL_ASS_PREFIX + course.id; }

/* Schnitt der Mitarbeit eines Kindes aus allen Stunden des Kurses, die in die Noten zählen (null = keine Werte) */
function olStudentAverage(course, stuId) {
  const vals = [];
  state.lessons.forEach(l => {
    if (l.courseId !== course.id || !l.partToGrades || l.status === 'cancelled') return;
    const v = l.participation && l.participation[stuId] && l.participation[stuId].val;
    if (!v) return;
    const n = symbolToNumericGrade(v, course.scale);
    if (n !== null && !isNaN(n)) vals.push(n);
  });
  return vals.length ? { avg: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length } : null;
}

/* Spalte anlegen/aktualisieren. stuIds = nur diese Kinder neu rechnen (null = alle). Andere Werte bleiben unangetastet. */
function olSyncGrades(courseId, stuIds = null) {
  const course = state.courses.find(c => c.id === courseId);
  if (!course) return;
  const id = olAssessmentId(course);
  let ass = course.assessments.find(a => a.id === id);
  const targets = course.students.filter(s => !stuIds || stuIds.includes(s.id));
  const results = targets.map(s => ({ s, r: olStudentAverage(course, s.id) }));
  if (!ass) {
    if (!results.some(x => x.r)) return;
    const cat = olOralCategory(course);
    if (!cat) return;
    ass = { id, title: 'Mitarbeit (aus den Stunden)', categoryId: cat.id, weight: 1, date: toISODate(new Date()), mode: 'direct', maxPoints: 0, auto: 'lessons' };
    course.assessments.push(ass);
  }
  results.forEach(({ s, r }) => {
    if (!s.grades) s.grades = {};
    if (r) s.grades[id] = course.scale === '1-6' ? r.avg.toFixed(1).replace('.', ',') : String(Math.round(r.avg));
    else delete s.grades[id];
  });
}

/* ---------- Kleine Helfer ---------- */
function ckStudents(course) {
  return [...(course.students || [])].sort((a, b) => a.name.localeCompare(b.name, 'de'));
}
/* „Zebrowski, Quirinus“ / „Quirinus Zebrowski“ → „Quirinus Z.“ (Blickschutz: Kürzel) */
function ckShortName(name) {
  if (state.privacyMode) return formatDisplayName(name);
  const s = String(name || '').trim();
  if (s.includes(',')) {
    const [last, first] = s.split(',').map(x => x.trim());
    return first ? `${first} ${last.charAt(0)}.` : last;
  }
  const parts = s.split(/\s+/);
  return parts.length > 1 ? `${parts.slice(0, -1).join(' ')} ${parts[parts.length - 1].charAt(0)}.` : s;
}
function ckFirstName(name) {
  const s = String(name || '').trim();
  if (s.includes(',')) return (s.split(',')[1] || '').trim().split(/\s+/)[0] || s;
  return s.split(/\s+/)[0];
}
function ckStamp() {
  const now = tdNowDate();
  return String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
}
function ckSave(rerender = true) {
  commitChange(true);
  if (rerender) renderCockpit();
}
function ckRing(pct, size, stroke) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="tp-ring-svg" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--petrol-100)" stroke-width="${stroke}" fill="none"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="var(--petrol-600)" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${(c * p).toFixed(1)} ${c.toFixed(1)}"/></svg>`;
}
/* Wo steht die Stunde gerade? now (läuft), before, after, other (anderer Tag) */
function ckTiming(les) {
  const now = tdNowDate();
  const todayIso = toISODate(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const range = tdSlotRange(les.slot);
  if (les.date !== todayIso || !range) return { phase: les.date < todayIso ? 'after' : les.date > todayIso ? 'before' : 'other', range, nowMin };
  if (nowMin < range.from) return { phase: 'before', range, nowMin };
  if (nowMin >= range.to) return { phase: 'after', range, nowMin };
  return { phase: 'now', range, nowMin };
}

/* ---------- Zeichnen ---------- */
function renderCockpit() {
  const root = document.getElementById('cockpitView');
  if (!root || !state) return;
  const les = ckLesson();
  const course = les && tdCourse(les.courseId);
  if (!les || !course) {
    root.innerHTML = `<section class="tp-card ck-missing"><h2 class="tp-h">Stunde nicht gefunden</h2>
      <p class="tp-meta">Vielleicht wurde sie auf einem anderen Gerät gelöscht.</p>
      <button class="tp-btn tp-btn-petrol" onclick="ckBack()">Zur Heute-Seite</button></section>`;
    return;
  }
  // Fokus und Cursor im Notizfeld überstehen das Neuzeichnen
  const act = document.activeElement;
  const keep = act && root.contains(act) && act.id ? { id: act.id, s: act.selectionStart, e: act.selectionEnd } : null;
  // Knöpfe ohne id (z. B. ++ / o / −) über ihren onclick wiederfinden, damit der Fokus beim Kind bleibt
  const keepBtn = !keep && act && root.contains(act) && act.tagName === 'BUTTON' ? act.getAttribute('onclick') : null;
  // Bildlauf der Seite und der Listen (Mündlich, Anwesenheit, Notizen) bleibt stehen
  // (nur bei derselben Stunde; eine neu geöffnete Stunde beginnt oben)
  const restoreScroll = root.dataset.ckFor === les.id ? keepScroll(root, ['.ck-olist', '.ck-kids', '.ck-note-list']) : () => {};
  root.dataset.ckFor = les.id;
  const draft = document.getElementById('ckNoteInput')?.value || '';
  const kidSel = document.getElementById('ckNoteKid')?.value || '';

  const t = ckTiming(les);
  root.innerHTML = ckHead(les, course, t) + `<div class="ck-grid">`
    + ckPlanBand(les, course, t) + ckAttendanceCard(les, course) + ckOralCard(les, course) + ckNotesCard(les, course)
    + ckFollowUpBar(les, course) + `</div>`;

  const cur = root.querySelector('.ck-phase.cur');
  if (cur) { const box = cur.parentElement; box.scrollLeft = Math.max(0, cur.offsetLeft - box.offsetLeft - 12); }
  const inp = document.getElementById('ckNoteInput');
  if (inp && draft) inp.value = draft;
  const sel = document.getElementById('ckNoteKid');
  if (sel && kidSel && [...sel.options].some(o => o.value === kidSel)) sel.value = kidSel;
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.focus({ preventScroll: true }); try { if (keep.s != null) el.setSelectionRange(keep.s, keep.e); } catch (e) {} }
  } else if (keepBtn) {
    const btn = [...root.querySelectorAll('button')].find(b => b.getAttribute('onclick') === keepBtn);
    if (btn) btn.focus({ preventScroll: true });
  }
  restoreScroll();
}

function ckHead(les, course, t) {
  const slot = (() => { const r = t.range; if (!r) return les.slot || ''; return r.n ? (r.n2 && r.n2 !== r.n ? `${r.n}./${r.n2}. Stunde` : `${r.n}. Stunde`) : `${tdHHMM(r.from)}–${tdHHMM(r.to)}`; })();
  const d = parseISODate(les.date);
  const todayIso = toISODate(tdNowDate());
  const when = les.date === todayIso ? 'heute' : `${TD_DAY_SHORT[d.getDay()]} ${formatGermanDate(les.date).slice(0, 6)}`;
  let ring = '';
  if (t.phase === 'now') {
    const left = t.range.to - t.nowMin;
    ring = `<div class="ck-ring" title="noch ${left} Minuten">${ckRing(left / (t.range.to - t.range.from), 76, 8)}<div class="ck-ring-in"><b>${left}′</b></div></div>`;
  }
  const done = les.status === 'done';
  const endLabel = t.phase === 'now' ? 'Stunde beenden' : done ? 'Fertig' : t.phase === 'before' ? 'Zurück' : 'Als gehalten speichern';
  return `<header class="ck-head">
    <button class="tp-btn tp-btn-plain ck-back" onclick="ckBack()" aria-label="Zurück zu Heute"><svg class="tp-ic ck-flip"><use href="#i-next"/></svg><span>Heute</span></button>
    <div class="ck-title">
      <h1><span class="ck-course" style="--c:${tdCourseColor(course)}">${escapeHtml(course.name)}</span><span class="ck-when">${escapeHtml(slot ? slot + ' · ' : '')}${escapeHtml(when)}${les.status === 'cancelled' ? ' · fällt aus' : ''}</span></h1>
      <input id="ckTopic" class="ck-topic" type="text" value="${escapeHtml(les.topic || '')}" placeholder="Thema der Stunde eintragen" aria-label="Thema der Stunde" onchange="ckSetTopic(this.value)" onkeydown="if(event.key==='Enter')this.blur()" />
    </div>
    <span class="tp-sp"></span>
    ${ring}
    <button class="tp-btn tp-btn-plain ck-more" onclick="ckOpenDetails()" title="Alle Angaben der Stunde (Datum, Tags, Anhänge …)" aria-label="Details der Stunde">⋯</button>
    <button class="tp-btn tp-btn-plain ck-end" onclick="ckEnd()">${t.phase === 'now' ? '<span class="ck-stop"></span>' : `<svg class="tp-ic"><use href="#i-check"/></svg>`}<span>${endLabel}</span></button>
  </header>`;
}

/* Plan oben: Phasen aus dem Verlaufsplan (falls gespeichert), sonst das Material als Kacheln. Rechts die Hauptknöpfe. */
function ckPlanBand(les, course, t) {
  const mats = les.generatedMaterials || [];
  const planMat = mats.find(m => m.kind === 'lessonplan' && m.plan && Array.isArray(m.plan.phases) && m.plan.phases.length);
  const tiles = [];
  if (planMat) {
    let start = t.range ? t.range.from : null;
    const elapsed = t.phase === 'now' ? t.nowMin : t.phase === 'after' ? 1e9 : -1;
    planMat.plan.phases.forEach((ph, i) => {
      const mins = Math.max(0, parseInt(ph.minutes, 10) || 0);
      const from = start;
      const to = start != null ? start + mins : null;
      if (start != null) start = to;
      const state = from == null || elapsed < 0 ? '' : elapsed >= to ? ' past' : elapsed >= from ? ' cur' : '';
      const sub = ph.material ? `${ph.material}${(planMat.plan.materials || []).find(m => m.id === ph.material)?.title ? ' · ' + planMat.plan.materials.find(m => m.id === ph.material).title : ''}` : (ph.media || ph.socialForm || '');
      tiles.push(`<button class="ck-phase${state}" onclick="ckOpenMaterial(${mats.indexOf(planMat)}, ${i})" title="${escapeHtml(ph.teacher || '')}">
        <b>${escapeHtml(ph.phase || 'Phase')}${mins ? ` <small>${mins}′</small>` : ''}</b><span>${escapeHtml(sub)}</span></button>`);
    });
  } else {
    mats.forEach((m, i) => tiles.push(`<button class="ck-phase ck-mat" onclick="ckOpenMaterial(${i})">
      <b><svg class="tp-ic"><use href="#i-${m.kind === 'board' ? 'board' : 'file'}"/></svg>${escapeHtml(m.title || 'Material')}</b><span>${escapeHtml(tdMatKindName(m.kind))}${(m.versions || []).length ? ` · ${m.versions.length + 1} Fassungen` : ''}</span></button>`));
    (les.attachments || []).forEach((a, i) => tiles.push(`<button class="ck-phase ck-mat" onclick="ckOpenAttachment(${i})">
      <b><svg class="tp-ic"><use href="#i-file"/></svg>${escapeHtml(a.name || 'Anhang')}</b><span>${escapeHtml(a.kind || 'Datei')}</span></button>`));
    if (les.bookInfo) tiles.push(`<div class="ck-phase ck-info"><b>📖 Lehrwerk</b><span>${escapeHtml(les.bookInfo)}</span></div>`);
    if (!tiles.length) tiles.push(`<div class="ck-phase ck-info ck-empty"><b>Noch kein Material</b><span>Erstelle ein Blatt, ein Tafelbild oder einen Verlaufsplan.</span></div>`);
  }
  const prevHandover = state.lessons.filter(l => l.courseId === les.courseId && l.id !== les.id && l.handover && (l.date < les.date || (l.date === les.date && (tdSlotRange(l.slot)?.from || 0) < (tdSlotRange(les.slot)?.from || 0))))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const board = mats.findIndex(m => m.kind === 'board');
  const sheet = mats.findIndex(m => m.kind !== 'board' && m.kind !== 'lessonplan');
  const actions = [];
  if (board > -1) actions.push(`<button class="tp-btn tp-btn-white" onclick="ckOpenMaterial(${board}, null, true)"><svg class="tp-ic"><use href="#i-board"/></svg> Tafelbild zeigen</button>`);
  if (sheet > -1) actions.push(`<button class="ck-plan-link" onclick="ckOpenMaterial(${sheet})"><svg class="tp-ic"><use href="#i-file"/></svg> ${escapeHtml(tdMatKindName(mats[sheet].kind))} öffnen</button>`);
  if (les.cloudLink && /^https?:\/\//i.test(les.cloudLink)) actions.push(`<a class="ck-plan-link" href="${escapeHtml(les.cloudLink)}" target="_blank" rel="noopener"><svg class="tp-ic"><use href="#i-cloud"/></svg> Cloud-Datei</a>`);
  actions.push(`<button class="ck-plan-link" onclick="ckCreateMaterial()"><svg class="tp-ic"><use href="#i-spark"/></svg> Material erstellen</button>`);
  return `<section class="tp-card ck-plan">
    ${prevHandover ? `<div class="ck-handover">💡 Von letzter Stunde: ${escapeHtml(prevHandover.handover)}</div>` : ''}
    <div class="ck-plan-row">
      <div class="ck-phases">${tiles.join('')}</div>
      <div class="ck-plan-actions">${actions.join('')}</div>
    </div>
  </section>`;
}

function ckAttendanceCard(les, course) {
  const studs = ckStudents(course);
  const abs = les.absent || {};
  const missing = studs.filter(s => abs[s.id] === 'absent').length;
  if (!studs.length) {
    return `<section class="tp-card ck-att"><h2 class="tp-h">Anwesenheit</h2>
      <p class="tp-meta">Im Kurs sind noch keine Schülerinnen und Schüler eingetragen.</p>
      <button class="tp-btn tp-btn-plain tp-btn-small" onclick="ckOpenCourse()">Klassenliste anlegen</button></section>`;
  }
  return `<section class="tp-card ck-att">
    <div class="tp-row"><h2 class="tp-h">Anwesenheit</h2><span class="tp-sp"></span><span class="ck-pill${missing ? ' warn' : ''}">${studs.length - missing} von ${studs.length} da</span></div>
    <p class="tp-meta">Alle sind da. Nur Fehlende antippen, zweimal = verspätet.</p>
    <div class="ck-kids">${studs.map(s => {
      const st = abs[s.id];
      return `<button class="ck-kid${st ? ' ' + st : ''}" aria-pressed="${st ? 'true' : 'false'}" onclick="ckToggleAbsent('${s.id}')">${escapeHtml(ckShortName(s.name))}${st === 'absent' ? ' <small>fehlt</small>' : st === 'late' ? ' <small>spät</small>' : ''}</button>`;
    }).join('')}</div>
  </section>`;
}

function ckOralCard(les, course) {
  const studs = ckStudents(course);
  const abs = les.absent || {};
  const part = les.participation || {};
  const mode = les.participationMode || 'symbols';
  const rated = studs.filter(s => part[s.id] && part[s.id].val).length;
  const ordered = [...studs.filter(s => abs[s.id] !== 'absent'), ...studs.filter(s => abs[s.id] === 'absent')];
  const rows = ordered.map(s => {
    const e = part[s.id] || {};
    let ctl;
    if (mode === 'symbols') {
      ctl = `<div class="ck-rate" role="group" aria-label="Mitarbeit ${escapeHtml(ckShortName(s.name))}">${CK_SYMBOLS.map(sym => `<button class="ck-sym${e.val === sym ? ' on' : ''}${sym.startsWith('-') ? ' neg' : ''}" aria-pressed="${e.val === sym}" onclick="ckRate('${s.id}', '${sym}')">${CK_SYMBOL_TEXT[sym]}</button>`).join('')}</div>`;
    } else if (mode === 'grades' || mode === 'points') {
      ctl = `<input class="ck-val" id="ckVal_${s.id}" enterkeyhint="next" onkeydown="gridKeyNav(event, '.ck-val')" type="${mode === 'points' ? 'number' : 'text'}" ${mode === 'points' ? 'step="0.5" min="0" max="15"' : ''} placeholder="${mode === 'points' ? 'Pkt.' : 'z. B. 2+'}" value="${escapeHtml(e.val || '')}" aria-label="Note ${escapeHtml(ckShortName(s.name))}" onchange="ckRateText('${s.id}', this.value)" />`;
    } else ctl = '';
    const open = ckOpenNote === s.id;
    return `<div class="ck-orow${abs[s.id] === 'absent' ? ' absent' : ''}" data-grid-row>
      <button class="ck-oname" onclick="ckToggleKidNote('${s.id}')" aria-expanded="${open}" title="Notiz zu diesem Kind">${escapeHtml(ckShortName(s.name))}${e.note ? ' <i class="ck-has-note" title="hat eine Notiz"></i>' : ''}${abs[s.id] === 'absent' ? ' <small>fehlt</small>' : ''}</button>
      ${ctl}
      ${open ? `<div class="ck-kidnote"><input id="ckKidNote_${s.id}" type="text" value="${escapeHtml(e.note || '')}" placeholder="Notiz zu ${escapeHtml(ckFirstName(s.name))} (bleibt beim Kind)" oninput="ckSetKidNote('${s.id}', this.value)" onkeydown="if(event.key==='Enter')ckToggleKidNote('${s.id}')" /></div>` : ''}
    </div>`;
  }).join('');
  return `<section class="tp-card ck-oral">
    <div class="tp-row"><h2 class="tp-h">Mündlich</h2><span class="tp-sp"></span><span class="tp-meta" id="ckRatedCount">${rated} bewertet</span>
      <select class="ck-mode" aria-label="Art der Bewertung" onchange="ckSetMode(this.value)">
        <option value="symbols" ${mode === 'symbols' ? 'selected' : ''}>++ / o / −</option>
        <option value="grades" ${mode === 'grades' ? 'selected' : ''}>Noten</option>
        <option value="points" ${mode === 'points' ? 'selected' : ''}>Punkte</option>
        <option value="notes" ${mode === 'notes' ? 'selected' : ''}>Nur Notizen</option>
      </select></div>
    <p class="tp-meta">${mode === 'notes' ? 'Namen antippen für eine Notiz.' : 'Ein Tipp genügt. Zählt automatisch in die Spalte „Mitarbeit (aus den Stunden)“.'}</p>
    <div class="ck-olist" data-grid>${rows || '<p class="tp-empty">Keine Schülerinnen und Schüler im Kurs.</p>'}</div>
  </section>`;
}

function ckNoteLines(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = /^(?:🗒\s*)?(\d{1,2}:\d{2})\s+(.*)$/.exec(l);
    return m ? { time: m[1], text: m[2] } : { time: '', text: l };
  });
}

function ckNotesCard(les, course) {
  const isClass = ckTab === 'class';
  const field = isClass ? 'classLog' : 'content';
  let list = '';
  if (ckEditText) {
    list = `<textarea id="ckEditText" class="ck-edit" rows="8" aria-label="${isClass ? 'Klassengeschehen' : 'Verlauf der Stunde'}" oninput="ckSetText('${field}', this.value)">${escapeHtml(les[field] || '')}</textarea>`;
  } else {
    const items = ckNoteLines(les[field]).map(n => `<div class="ck-note${n.time ? '' : ' plain'}">${n.time ? `<time>${n.time}</time> ` : ''}${escapeHtml(n.text)}</div>`);
    if (isClass) {
      ckStudents(course).forEach(s => {
        const note = les.participation && les.participation[s.id] && les.participation[s.id].note;
        if (note) items.push(`<div class="ck-note kid"><b>${escapeHtml(ckShortName(s.name))}</b> ${escapeHtml(note)}</div>`);
      });
    }
    list = items.length ? items.join('') : `<p class="tp-empty">${isClass ? 'Was in der Klasse los war: Unruhe, Konflikte, besondere Momente. Mit Namen landet die Notiz beim Kind.' : 'Was ihr gemacht habt, Stichworte reichen. Erscheint später im Rückblick und hilft der KI bei der nächsten Stunde.'}</p>`;
  }
  const kids = ckStudents(course);
  return `<section class="tp-card ck-notes">
    <div class="ck-tabs" role="tablist">
      <button role="tab" aria-selected="${!isClass}" class="${isClass ? '' : 'on'}" onclick="ckSetTab('lesson')">Zur Stunde</button>
      <button role="tab" aria-selected="${isClass}" class="${isClass ? 'on' : ''}" onclick="ckSetTab('class')">Klassengeschehen</button>
    </div>
    <div class="ck-note-list">${list}</div>
    <button class="tp-link ck-edit-link" onclick="ckToggleEditText()">${ckEditText ? 'Fertig' : 'Text bearbeiten'}</button>
    <div class="ck-compose">
      <textarea id="ckNoteInput" rows="2" placeholder="${isClass ? 'z. B. Paul und Tom unruhig, umgesetzt' : 'z. B. Signalwörter wiederholt, Übung 3 nicht geschafft'}" aria-label="Neue Notiz" oninput="ckDetectKid(this.value)" onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault(); ckAddNote();}"></textarea>
      ${isClass && kids.length ? `<select id="ckNoteKid" class="ck-kidsel" aria-label="Notiz zuordnen"><option value="">Ganze Klasse</option>${kids.map(s => `<option value="${s.id}">Zu ${escapeHtml(ckShortName(s.name))}</option>`).join('')}</select>` : ''}
      <div class="ck-compose-btns">
        <button id="ckMicBtn" class="tp-btn tp-btn-fox${ckRecog ? ' rec' : ''}" onclick="ckDictate()"><svg class="tp-ic"><use href="#i-mic"/></svg> ${ckRecog ? 'Stopp' : 'Diktieren'}</button>
        <button class="tp-btn tp-btn-plain" onclick="ckAddNote()"><svg class="tp-ic"><use href="#i-pen"/></svg> Notieren</button>
      </div>
    </div>
  </section>`;
}

/* Nächste Stunde des Kurses: angelegt oder aus dem Stundenplan */
function ckNextLesson(les) {
  const myFrom = tdSlotRange(les.slot)?.from ?? -1;
  const later = state.lessons.filter(l => l.courseId === les.courseId && l.id !== les.id && l.status !== 'cancelled'
    && (l.date > les.date || (l.date === les.date && (tdSlotRange(l.slot)?.from ?? -1) > myFrom)))
    .sort((a, b) => a.date.localeCompare(b.date) || (tdSlotRange(a.slot)?.from || 0) - (tdSlotRange(b.slot)?.from || 0));
  const iso = findNextCourseDate(les.courseId, les.date);
  const first = later[0];
  if (first && first.date <= iso) return { les: first, iso: first.date, slot: first.slot };
  const dow = parseISODate(iso).getDay();
  const tt = state.timetable.filter(t => t.courseId === les.courseId && t.dayOfWeek === dow)
    .sort((a, b) => (tdSlotRange(a.slot)?.from || 0) - (tdSlotRange(b.slot)?.from || 0))[0];
  return { les: null, iso, slot: tt ? tt.slot || '' : '', key: tt ? `tt:${tt.id}:${iso}` : null };
}

/* Themenvorschlag: Stoffverteilung (nächstes noch nicht behandeltes Thema der Einheit), sonst Fortsetzung von heute */
function ckSuggestTopic(les, course, iso) {
  const cur = courseCurriculum(course);
  const items = cuPlanItemsInRange(cur, iso, iso);
  const exam = items.find(it => it.kind === 'exam' || it.kind === 'test');
  if (exam) return { topic: exam.title || (exam.kind === 'exam' ? 'Klassenarbeit' : 'Test'), why: `laut Stoffverteilung: ${exam.kind === 'exam' ? 'Klassenarbeit' : 'Test'}` };
  const unit = items.find(it => it.kind === 'unit');
  const done = state.lessons.filter(l => l.courseId === course.id && l.date <= les.date && l.status !== 'cancelled' && l.topic).map(l => cuKey(l.topic));
  if (unit) {
    const toc = (cur.toc.items || []).find(t => cuKey(t.title) === cuKey(unit.title) || (t.unit && cuKey(unit.title).includes(cuKey(t.unit))));
    const topics = toc ? String(toc.topics || '').split(/[;,•\n]+/).map(s => s.trim()).filter(Boolean) : [];
    const next = topics.find(tp => !done.some(d => d && (d.includes(cuKey(tp)) || cuKey(tp).includes(d))));
    if (next) return { topic: next, why: `laut Stoffverteilung, Einheit „${unit.title}“` };
    if (!done.some(d => d === cuKey(unit.title))) return { topic: unit.title, why: 'laut Stoffverteilung' };
  }
  if (les.topic) return { topic: `${les.topic} – Fortsetzung`, why: les.handover ? `heute bis: ${les.handover}` : 'weiter mit dem Thema von heute' };
  return null;
}

function ckFollowUpBar(les, course) {
  const nx = ckNextLesson(les);
  const d = parseISODate(nx.iso);
  const r = tdSlotRange(nx.slot);
  const slot = r && r.n ? `${r.n}. Stunde` : nx.slot || '';
  const lbl = `Folgestunde · ${TD_DAY_SHORT[d.getDay()]} ${formatGermanDate(nx.iso).slice(0, 6)}${slot ? ' · ' + slot : ''}`;
  const planned = nx.les && nx.les.topic;
  const sug = planned ? null : ckSuggestTopic(les, course, nx.iso);
  const title = planned ? `Geplant: ${nx.les.topic}` : sug ? `Vorschlag: ${sug.topic}` : 'Noch kein Thema';
  return `<section class="tp-card ck-next">
    <img class="ck-fox" src="icons/fox-gluehbirne.png" alt="" width="300" height="300" />
    <div class="ck-next-main">
      <div class="tp-lbl">${escapeHtml(lbl)}</div>
      <div class="ck-next-title">${escapeHtml(title)}</div>
      ${sug ? `<div class="tp-meta">${escapeHtml(sug.why)}</div>` : ''}
      <label class="ck-handover-in"><span>Bis wohin seid ihr heute gekommen?</span>
        <input id="ckHandover" type="text" value="${escapeHtml(les.handover || '')}" placeholder="z. B. Übung 3 offen, HA S. 42" onchange="ckSetHandover(this.value)" onkeydown="if(event.key==='Enter')this.blur()" /></label>
    </div>
    <div class="ck-next-actions">
      ${sug ? `<button class="tp-btn tp-btn-plain" onclick="ckTakeTopic()">Thema übernehmen</button>` : ''}
      <button class="tp-btn tp-btn-petrol" onclick="ckPlanNext()"><svg class="tp-ic"><use href="#i-cal"/></svg> Folgestunde planen</button>
    </div>
  </section>`;
}

/* ---------- Eingaben ---------- */
function ckSetTopic(v) {
  const les = ckLesson(); if (!les) return;
  les.topic = String(v || '').trim();
  ckSave(false);
}
function ckToggleAbsent(stuId) {
  const les = ckLesson(); if (!les) return;
  if (!les.absent || typeof les.absent !== 'object') les.absent = {};
  const cur = les.absent[stuId];
  if (!cur) les.absent[stuId] = 'absent';
  else if (cur === 'absent') les.absent[stuId] = 'late';
  else delete les.absent[stuId];
  ckSave();
}
function ckPart(les, stuId) {
  if (!les.participation || typeof les.participation !== 'object') les.participation = {};
  if (!les.participation[stuId]) les.participation[stuId] = { val: '', note: '' };
  return les.participation[stuId];
}
function ckRate(stuId, sym) {
  const les = ckLesson(); if (!les) return;
  const e = ckPart(les, stuId);
  e.val = e.val === sym ? '' : sym;
  les.partToGrades = true;
  olSyncGrades(les.courseId, [stuId]);
  ckSave();
}
function ckRateText(stuId, v) {
  const les = ckLesson(); if (!les) return;
  ckPart(les, stuId).val = String(v || '').trim();
  les.partToGrades = true;
  olSyncGrades(les.courseId, [stuId]);
  // nicht neu zeichnen: sonst verliert das nächste Feld den Cursor und die Liste springt nach oben
  ckSave(false);
  const course = tdCourse(les.courseId);
  const cnt = document.getElementById('ckRatedCount');
  if (cnt && course) cnt.textContent = `${ckStudents(course).filter(s => les.participation[s.id] && les.participation[s.id].val).length} bewertet`;
}
function ckSetMode(mode) {
  const les = ckLesson(); if (!les) return;
  les.participationMode = mode;
  ckSave();
}
function ckToggleKidNote(stuId) {
  ckOpenNote = ckOpenNote === stuId ? null : stuId;
  renderCockpit();
  if (ckOpenNote) document.getElementById('ckKidNote_' + stuId)?.focus();
}
function ckSetKidNote(stuId, v) {
  const les = ckLesson(); if (!les) return;
  ckPart(les, stuId).note = v;
  commitChange();
}
function ckSetTab(tab) {
  ckTab = tab === 'class' ? 'class' : 'lesson';
  ckEditText = false;
  ckStopDictation();
  const inp = document.getElementById('ckNoteInput');
  if (inp) inp.value = '';
  renderCockpit();
}
function ckToggleEditText() {
  ckEditText = !ckEditText;
  renderCockpit();
  if (ckEditText) document.getElementById('ckEditText')?.focus();
}
function ckSetText(field, v) {
  const les = ckLesson(); if (!les) return;
  les[field] = v;
  commitChange();
}
/* Ein eindeutiger Vorname im Text → Notiz gehört zu diesem Kind (nur Klassengeschehen; änderbar in der Auswahl) */
function ckDetectKid(text) {
  const sel = document.getElementById('ckNoteKid');
  if (!sel || sel.dataset.touched === '1') return;
  const les = ckLesson(); const course = les && tdCourse(les.courseId);
  if (!course) return;
  const words = new Set(String(text || '').toLowerCase().split(/[^\p{L}-]+/u).filter(Boolean));
  const hits = course.students.filter(s => words.has(ckFirstName(s.name).toLowerCase()));
  sel.value = hits.length === 1 ? hits[0].id : '';
}
function ckAddNote() {
  const les = ckLesson(); if (!les) return;
  const inp = document.getElementById('ckNoteInput');
  const text = (inp?.value || '').trim();
  if (!text) return inp?.focus();
  ckStopDictation();
  const stamp = ckStamp();
  if (ckTab === 'class') {
    const kid = document.getElementById('ckNoteKid')?.value || '';
    if (kid) {
      const e = ckPart(les, kid);
      e.note = (e.note ? e.note.replace(/\s*$/, '') + ' · ' : '') + `${stamp} ${text}`;
    } else {
      les.classLog = (les.classLog ? les.classLog.replace(/\s*$/, '') + '\n' : '') + `${stamp} ${text}`;
    }
  } else {
    les.content = (les.content ? les.content.replace(/\s*$/, '') + '\n' : '') + `🗒 ${stamp} ${text}`;
  }
  inp.value = '';
  const sel = document.getElementById('ckNoteKid');
  if (sel) { sel.value = ''; delete sel.dataset.touched; }
  ckSave();
}
function ckDictate() {
  const Ctor = tdSpeechCtor();
  const ta = document.getElementById('ckNoteInput');
  if (!Ctor) {
    ta?.focus();
    return showToast('Diktieren: das Mikrofon deiner Bildschirmtastatur nutzen.');
  }
  if (ckRecog) { ckRecog.stop(); return; }
  const base = ta.value ? ta.value.replace(/\s*$/, ' ') : '';
  const rec = new Ctor();
  rec.lang = 'de-DE';
  rec.interimResults = true;
  rec.continuous = true;
  rec.onresult = ev => {
    let txt = '';
    for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript;
    const el = document.getElementById('ckNoteInput');
    if (el) { el.value = base + txt; ckDetectKid(el.value); }
  };
  rec.onend = () => { if (ckRecog === rec) { ckRecog = null; ckMicState(); } };
  rec.onerror = () => showToast('Diktat nicht möglich. Bitte Mikrofon erlauben oder die Tastatur nutzen.');
  ckRecog = rec;
  try { rec.start(); } catch (e) { ckRecog = null; }
  ckMicState();
}
function ckMicState() {
  const btn = document.getElementById('ckMicBtn');
  if (!btn) return;
  btn.classList.toggle('rec', !!ckRecog);
  btn.innerHTML = `<svg class="tp-ic"><use href="#i-mic"/></svg> ${ckRecog ? 'Stopp' : 'Diktieren'}`;
}
function ckStopDictation() {
  if (ckRecog) { try { ckRecog.stop(); } catch (e) {} ckRecog = null; }
}
function ckSetHandover(v) {
  const les = ckLesson(); if (!les) return;
  les.handover = String(v || '').trim();
  ckSave();
}

/* ---------- Folgestunde ---------- */
function ckEnsureNext() {
  const les = ckLesson(); if (!les) return null;
  const nx = ckNextLesson(les);
  if (nx.les) return nx.les;
  let id = nx.key ? tdEnsureLesson(nx.key) : null;
  if (!id) {
    const fresh = blankLesson({ courseId: les.courseId, date: nx.iso, slot: nx.slot || '' });
    state.lessons.push(fresh);
    id = fresh.id;
  }
  return state.lessons.find(l => l.id === id) || null;
}
function ckTakeTopic() {
  const les = ckLesson(); if (!les) return;
  const course = tdCourse(les.courseId);
  const nx = ckNextLesson(les);
  const sug = ckSuggestTopic(les, course, nx.iso);
  const next = ckEnsureNext();
  if (!next || !sug) return;
  if (!next.topic) next.topic = sug.topic;
  ckSave();
  showToast(`Thema für ${formatGermanDate(next.date)} eingetragen.`);
}
function ckPlanNext() {
  const les = ckLesson(); if (!les) return;
  const course = tdCourse(les.courseId);
  const nx = ckNextLesson(les);
  const sug = nx.les && nx.les.topic ? null : ckSuggestTopic(les, course, nx.iso);
  const next = ckEnsureNext();
  if (!next) return;
  if (!next.topic && sug) next.topic = sug.topic;
  commitChange(true);
  ckStopDictation();
  openAiForLessonId(next.id);
}

/* ---------- Material, Details, Ende ---------- */
function ckCreateMaterial() {
  const les = ckLesson(); if (!les) return;
  ckStopDictation();
  openAiForLessonId(les.id);
}
/* idx = Position in generatedMaterials oder id des Verlaufsplans; present = Tafelbild gleich zeigen */
function ckOpenMaterial(idx, phaseIdx = null, present = false) {
  const les = ckLesson(); if (!les) return;
  const mats = les.generatedMaterials || [];
  const mat = mats[idx];
  if (!mat) return;
  if (!closeWsVersions()) return;
  ckStopDictation();
  openAiAssistantModal(les.courseId, les.id);
  if (!openMaterialInEditor(mat, les.id)) return;
  draftNewSession({ baseline: true });
  if (present && mat.kind === 'board') setTimeout(() => tbPresent(true), 60);
}
function ckOpenAttachment(i) {
  const les = ckLesson(); if (!les) return;
  editingLessonDraft = JSON.parse(JSON.stringify(les));
  openViewAttachment(i);
}
function ckOpenDetails() {
  const les = ckLesson(); if (!les) return;
  ckStopDictation();
  openLessonModal(les.id);
}
function ckOpenCourse() {
  const les = ckLesson(); if (!les) return;
  csOpenCourse(les.courseId);
}
function ckEnd() {
  const les = ckLesson(); if (!les) return;
  const t = ckTiming(les);
  ckStopDictation();
  if (t.phase !== 'before' && les.status !== 'cancelled' && les.status !== 'done') {
    les.status = 'done';
    commitChange(true);
    showToast('Stunde gespeichert und als gehalten markiert.');
  }
  switchMainTab('today');
}

/* Nach Änderungen im Stunden-Dialog oder durch den Sync neu zeichnen (nicht beim Tippen im Cockpit) */
function ckRefresh() {
  if (typeof tdView === 'undefined' || tdView !== 'lesson') return;
  const act = document.activeElement;
  if (act && document.getElementById('cockpitView')?.contains(act) && /^(INPUT|TEXTAREA|SELECT)$/.test(act.tagName)) return;
  renderCockpit();
}
/* Restzeit-Ring und Phase jede halbe Minute */
function ckTick() { ckRefresh(); }

document.addEventListener('change', ev => {
  if (ev.target && ev.target.id === 'ckNoteKid') ev.target.dataset.touched = '1';
});
