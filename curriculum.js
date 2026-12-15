/* =========================================================
   LEHRPLAN & STOFF DER KLASSE
   Pro Kurs in course.curriculum:
   - comp: Kompetenzen/Inhalte aus dem Lehrplan (Foto/PDF auslesen, KI-Vorschlag oder selbst eintippen), Liste zum Prüfen
   - toc:  Inhaltsverzeichnis des Lehrwerks (Units/Kapitel mit Inhalten)
   - plan: Stoffverteilung im Halbjahr (Units, Klassenarbeiten, Tests mit Zeitraum), sichtbar im Wochenplaner
   „Behandelt“ kommt aus den gespeicherten Stunden. Alles fließt über curriculumPromptText in die KI-Aufträge,
   bei Klassenarbeiten mit „Stoff seit …“. Fotos bleiben nur im Speicher. Wird vor app.js geladen.
   ========================================================= */

const CU_MAX_PHOTOS = 4;
const CU_MAX_PDF_PAGES = 40;
const CU_MAX_PDF_CHARS = 80000;
const CU_KINDS = { unit: '📖 Einheit', exam: '📝 Klassenarbeit', test: '✏️ Test' };
const CU_TABS = [
  { id: 'covered', label: '✅ Behandelt' },
  { id: 'comp', label: '🎯 Lehrplan' },
  { id: 'toc', label: '📖 Lehrwerk' },
  { id: 'plan', label: '🗓️ Stoffverteilung' }
];

const CU_COMP_SCHEMA = {
  type: 'object',
  properties: {
    source: { type: 'string', description: 'Name des Lehrplans mit Fach, Schulform und Jahrgang, soweit erkennbar.' },
    notes: { type: 'string', description: 'Kurze Hinweise an die Lehrkraft (Unsicheres, Unleserliches), sonst leer.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          area: { type: 'string', description: 'Kompetenzbereich bzw. Inhaltsfeld, z. B. "Hörverstehen", "Funktionale Zusammenhänge".' },
          text: { type: 'string', description: 'Eine Kompetenzerwartung bzw. ein Inhalt, knapp, nah am Lehrplantext.' }
        },
        required: ['area', 'text']
      }
    }
  },
  required: ['items']
};

const CU_TOC_SCHEMA = {
  type: 'object',
  properties: {
    textbook: { type: 'string', description: 'Name des Lehrwerks mit Band, soweit erkennbar.' },
    notes: { type: 'string', description: 'Kurze Hinweise an die Lehrkraft, sonst leer.' },
    units: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          unit: { type: 'string', description: 'Kennung, z. B. "Unit 2", "Kapitel 3", "Lektion 5".' },
          title: { type: 'string', description: 'Titel der Einheit.' },
          topics: { type: 'string', description: 'Wichtige Inhalte: Grammatik, Wortschatzthemen, Fachinhalte, Kompetenzen; mit Semikolon getrennt.' },
          pages: { type: 'string', description: 'Seitenbereich, z. B. "S. 30–49", sonst leer.' }
        },
        required: ['unit', 'title', 'topics']
      }
    }
  },
  required: ['units']
};

const CU_PLAN_SCHEMA = {
  type: 'object',
  properties: {
    notes: { type: 'string', description: 'Kurze Begründung oder Hinweise, sonst leer.' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['unit', 'exam', 'test'] },
          title: { type: 'string', description: 'Bei unit die Kennung und der Titel aus dem Inhaltsverzeichnis, bei exam z. B. "Klassenarbeit 1 (Unit 1–2)".' },
          from: { type: 'string', description: 'Startdatum YYYY-MM-DD (ein Montag).' },
          to: { type: 'string', description: 'Enddatum YYYY-MM-DD (ein Freitag), bei exam/test gleich der Woche.' }
        },
        required: ['kind', 'title', 'from', 'to']
      }
    }
  },
  required: ['items']
};

let cuCourseId = null;
let cuTab = 'covered';
let cuPhotos = { comp: [], toc: [] };   // nur im Speicher, nie gespeichert

/* ---------- Daten ---------- */

function cuIso(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : ''; }

function normalizeCurriculum(c) {
  c = c && typeof c === 'object' ? c : {};
  const comp = c.comp && typeof c.comp === 'object' ? c.comp : {};
  const toc = c.toc && typeof c.toc === 'object' ? c.toc : {};
  const plan = c.plan && typeof c.plan === 'object' ? c.plan : {};
  return {
    comp: {
      source: String(comp.source || ''),
      origin: ['upload', 'ai', 'manual'].includes(comp.origin) ? comp.origin : 'manual',
      items: (Array.isArray(comp.items) ? comp.items : []).map(x => ({
        id: x.id || uid('cmp'), area: String(x.area || ''), text: String(x.text || ''), on: x.on !== false
      }))
    },
    toc: {
      source: String(toc.source || ''),
      items: (Array.isArray(toc.items) ? toc.items : []).map(x => ({
        id: x.id || uid('toc'), unit: String(x.unit || ''), title: String(x.title || ''), topics: String(x.topics || ''), pages: String(x.pages || '')
      }))
    },
    plan: {
      from: cuIso(plan.from), to: cuIso(plan.to),
      items: (Array.isArray(plan.items) ? plan.items : []).map(x => ({
        id: x.id || uid('stf'), kind: CU_KINDS[x.kind] ? x.kind : 'unit', title: String(x.title || ''), from: cuIso(x.from), to: cuIso(x.to) || cuIso(x.from)
      }))
    },
    updatedAt: Number(c.updatedAt) || 0
  };
}

function courseCurriculum(course) {
  return normalizeCurriculum(course && course.curriculum);
}

function cuCourse() { return state.courses.find(c => c.id === cuCourseId) || null; }

/* Bearbeiten: immer die normalisierte Fassung am Kurs ablegen und speichern */
function cuMutate(fn, rerender = true) {
  const course = cuCourse();
  if (!course) return;
  const cur = courseCurriculum(course);
  fn(cur);
  cur.updatedAt = Date.now();
  course.curriculum = cur;
  commitChange(false);
  if (rerender) renderCurriculumModal();
  renderPlannerStoffBar();
}

/* Halbjahr aus „2026/27 – 1. Hj.“: mit Bundesland aus dem Schulkalender (schoolcal.js), sonst geraten */
function cuGuessTermRange(course) {
  const sc = scTermRange(course);
  if (sc) return sc;
  const term = String(course && course.term || '');
  const m = term.match(/(20\d{2})\s*\/\s*(\d{2,4})/);
  const second = /2\.\s*H/i.test(term);
  if (m) {
    const y = parseInt(m[1], 10);
    return second ? { from: `${y + 1}-02-01`, to: `${y + 1}-07-10` } : { from: `${y}-09-01`, to: `${y + 1}-01-31` };
  }
  const today = toISODate(new Date());
  return { from: getMondayISO(new Date()), to: addDaysISO(today, 150) };
}

function cuPlanRange(course, cur) {
  const g = cuGuessTermRange(course);
  return { from: cur.plan.from || g.from, to: cur.plan.to || g.to };
}

/* Gehaltene Stunden (Vergangenheit, nicht ausgefallen) im Zeitraum, älteste zuerst */
function cuCoveredLessons(courseId, fromIso, toIso) {
  const today = toISODate(new Date());
  const to = toIso && toIso < today ? toIso : today;
  return state.lessons
    .filter(l => l.courseId === courseId && l.date && l.date <= to && (!fromIso || l.date >= fromIso) && l.status !== 'cancelled' && (l.topic || l.bookInfo))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/* Letzte Klassenarbeit vor heute (Notenspalte in der Kategorie „Schriftlich“), sonst Halbjahresbeginn */
function cuDefaultExamSince(course) {
  const today = toISODate(new Date());
  const written = new Set((course.categories || []).filter(c => /schriftlich|klassenarbeit|klausur/i.test(c.name)).map(c => c.id));
  const last = (course.assessments || [])
    .filter(a => written.has(a.categoryId) && a.date && a.date < today)
    .map(a => a.date).sort().pop();
  if (last) return addDaysISO(last, 1);
  const cur = courseCurriculum(course);
  const r = cuPlanRange(course, cur);
  return r.from <= today ? r.from : addDaysISO(today, -56);
}

/* Planeinträge, die eine Woche berühren */
function cuPlanItemsInRange(cur, fromIso, toIso) {
  return cur.plan.items.filter(it => it.from && it.from <= toIso && (it.to || it.from) >= fromIso)
    .sort((a, b) => a.from.localeCompare(b.from));
}

/* ---------- Kontext für die KI ---------- */

function cuShort(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function curriculumPromptText(course, type, opts = {}) {
  if (!course) return '';
  const cur = courseCurriculum(course);
  const today = toISODate(new Date());
  let t = '';

  const comps = cur.comp.items.filter(x => x.on && x.text.trim()).slice(0, 40);
  if (comps.length) {
    const how = cur.comp.origin === 'ai' ? 'KI-Vorschlag aus allgemeinem Wissen, von der Lehrkraft nicht als Lehrplantext belegt' : 'von der Lehrkraft aus dem Lehrplan übernommen und geprüft';
    t += `LEHRPLAN-KOMPETENZEN${cur.comp.source ? ` (${cur.comp.source})` : ''}, ${how}:\n`;
    t += comps.map(x => `- ${x.area ? `[${cuShort(x.area, 60)}] ` : ''}${cuShort(x.text, 240)}`).join('\n') + '\n';
    t += 'Beziehe Aufgaben und Ziele erkennbar auf passende dieser Kompetenzen. Wähle nur, was zum Thema passt.\n';
  }

  const units = cur.toc.items.filter(x => x.unit || x.title).slice(0, 24);
  if (units.length) {
    t += `INHALTSVERZEICHNIS DES LEHRWERKS${cur.toc.source ? ` „${cur.toc.source}“` : ''}:\n`;
    t += units.map(x => `- ${[x.unit, x.title].filter(Boolean).join(': ')}${x.topics ? ` (${cuShort(x.topics, 200)})` : ''}${x.pages ? `, ${x.pages}` : ''}`).join('\n') + '\n';
  }

  const monday = getMondayISO(new Date());
  const now = cuPlanItemsInRange(cur, monday, addDaysISO(monday, 6));
  const next = cur.plan.items.filter(it => it.from > addDaysISO(monday, 6)).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 2);
  if (now.length || next.length) {
    t += 'STOFFVERTEILUNG: ';
    if (now.length) t += `diese Woche laut Plan ${now.map(it => `${it.title} (${formatGermanDate(it.from)}–${formatGermanDate(it.to)})`).join(', ')}. `;
    if (next.length) t += `Danach: ${next.map(it => `${it.title} ab ${formatGermanDate(it.from)}`).join(', ')}.`;
    t += '\n';
  }

  if (type === 'exam') {
    const since = cuIso(opts.examSince) || cuDefaultExamSince(course);
    const all = cuCoveredLessons(course.id, since, today);
    const skip = new Set(opts.exclude || []);
    const lessons = all.filter(l => !skip.has(l.id));
    const planned = cuPlanItemsInRange(cur, since, today).filter(it => it.kind === 'unit');
    t += `\nSTOFF DER KLASSENARBEIT: alles, was seit ${formatGermanDate(since)} behandelt wurde${skip.size && lessons.length < all.length ? ' und unten aufgeführt ist (die Lehrkraft hat einzelne Stunden abgewählt, deren Inhalte nicht drankommen)' : ''}. Prüfe nur diesen Stoff und nichts, was noch nicht behandelt wurde.\n`;
    if (planned.length) t += `Einheiten laut Stoffverteilung in diesem Zeitraum: ${planned.map(it => it.title).join('; ')}\n`;
    t += lessons.length
      ? `Gehaltene Stunden in diesem Zeitraum (${lessons.length}):\n${lessons.slice(-40).map(cuLessonLine).join('\n')}\n`
      : '(In diesem Zeitraum sind keine Stunden gespeichert. Nutze die ausgewählten Stunden und die Stoffverteilung.)\n';
  } else {
    const recent = cuCoveredLessons(course.id, addDaysISO(today, -120), today).slice(-12);
    if (recent.length) {
      t += `ZULETZT BEHANDELT (aus den gespeicherten Stunden, älteste zuerst; setze nichts voraus, was hier und im Stundenkontext fehlt):\n${recent.map(cuLessonLine).join('\n')}\n`;
    }
  }
  return t ? `\n--- LEHRPLAN UND STOFF DER KLASSE ---\n${t}` : '';
}

function cuLessonLine(l) {
  const tags = (l.tags || '').split(/[\s,]+/).filter(Boolean).map(x => x.startsWith('#') ? x : '#' + x).join(' ');
  return `- ${formatGermanDate(l.date).slice(0, 6)}: ${cuShort(l.topic || 'ohne Thema', 120)}${tags ? ` ${tags}` : ''}${l.bookInfo ? ` (Buch: ${cuShort(l.bookInfo, 80)})` : ''}`;
}

/* ---------- Wochenplaner: Leiste „laut Stoffverteilung“ ---------- */

function renderPlannerStoffBar() {
  const bar = document.getElementById('plannerStoffBar');
  if (!bar) return;
  const filter = document.getElementById('plannerCourseFilter')?.value || 'ALL';
  const monday = typeof currentMondayStr === 'string' ? currentMondayStr : getMondayISO(new Date());
  const friday = addDaysISO(monday, 4);
  const chips = [];
  state.courses.filter(c => filter === 'ALL' || c.id === filter).forEach(course => {
    const cur = courseCurriculum(course);
    cuPlanItemsInRange(cur, monday, friday).forEach(it => {
      let extra = '';
      if (it.kind === 'unit') {
        // nur Schulwochen zählen (Ferienwochen fallen raus, schoolcal.js)
        const weeks = cuWeeks(it.from, it.to || it.from, course);
        const nr = weeks.indexOf(monday) + 1;
        if (!nr && scState(course) && weeks.length) extra = ' · Ferienwoche';
        else if (weeks.length > 1 && nr) extra = ` · Woche ${nr} von ${weeks.length}`;
      }
      chips.push(`<button type="button" class="cu-stoff-chip cu-k-${it.kind}" style="border-left-color:${getCourseColor(course.id)}" onclick="openCurriculumModal('${course.id}', 'plan')">` +
        `<strong>${escapeHtml(course.name)}</strong> ${CU_KINDS[it.kind].split(' ')[0]} ${escapeHtml(it.title)}${extra}</button>`);
    });
  });
  bar.innerHTML = chips.length ? `<span class="cu-stoff-label">Laut Stoffverteilung:</span>${chips.join('')}` : '';
  bar.style.display = chips.length ? 'flex' : 'none';
}

/* ---------- Dialog ---------- */

function openCurriculumModal(courseId, tab) {
  const course = state.courses.find(c => c.id === courseId) || getActiveCourse();
  if (!course) return;
  if (cuCourseId !== course.id) cuPhotos = { comp: [], toc: [] };
  cuCourseId = course.id;
  cuTab = CU_TABS.some(t => t.id === tab) ? tab : (cuTab || 'covered');
  document.getElementById('cuCoveredFrom').value = '';
  renderCurriculumModal();
  openModal('curriculumModal');
}

function switchCurriculumTab(tab) {
  cuTab = tab;
  renderCurriculumModal();
}

function renderCurriculumModal() {
  const course = cuCourse();
  if (!course) return;
  const cur = courseCurriculum(course);
  document.getElementById('cuTitle').textContent = `📚 Lehrplan & Stoff: ${course.name}`;
  const counts = {
    covered: cuCoveredLessons(course.id, '', '').length,
    comp: cur.comp.items.length,
    toc: cur.toc.items.length,
    plan: cur.plan.items.length
  };
  document.getElementById('cuTabs').innerHTML = CU_TABS.map(t =>
    `<button type="button" class="lp-tab ${t.id === cuTab ? 'active' : ''}" onclick="switchCurriculumTab('${t.id}')">${t.label}${counts[t.id] ? ` <span class="cu-count">${counts[t.id]}</span>` : ''}</button>`
  ).join('');
  document.querySelectorAll('#curriculumModal .cu-pane').forEach(p => { p.style.display = p.dataset.pane === cuTab ? 'block' : 'none'; });

  // Übernehmen aus anderem Kurs
  const others = state.courses.filter(c => c.id !== course.id && c.curriculum &&
    (courseCurriculum(c).comp.items.length || courseCurriculum(c).toc.items.length || courseCurriculum(c).plan.items.length));
  const copySel = document.getElementById('cuCopySelect');
  copySel.style.display = others.length ? '' : 'none';
  copySel.innerHTML = '<option value="">📋 Übernehmen von …</option>' + others.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  if (cuTab === 'covered') renderCuCovered(course, cur);
  if (cuTab === 'comp') renderCuComp(course, cur);
  if (cuTab === 'toc') renderCuToc(course, cur);
  if (cuTab === 'plan') renderCuPlan(course, cur);
}

function renderCuCovered(course, cur) {
  const fromEl = document.getElementById('cuCoveredFrom');
  if (!fromEl.value) fromEl.value = cuPlanRange(course, cur).from;
  const lessons = cuCoveredLessons(course.id, fromEl.value, '');
  const tagCount = {};
  lessons.forEach(l => (l.tags || '').split(/[\s,]+/).filter(Boolean).forEach(tg => {
    const k = tg.startsWith('#') ? tg : '#' + tg;
    tagCount[k] = (tagCount[k] || 0) + 1;
  }));
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const box = document.getElementById('cuCoveredList');
  if (!lessons.length) {
    box.innerHTML = '<div class="cu-empty">Seit diesem Datum sind keine gehaltenen Stunden gespeichert. Stunden trägst du im Wochenplaner ein.</div>';
    return;
  }
  const today = toISODate(new Date());
  box.innerHTML =
    `<div class="cu-summary"><strong>${lessons.length} Stunden</strong>${tags.length ? ' · ' + tags.map(([k, n]) => `<span class="tag-chip">${escapeHtml(k)} ${n}</span>`).join(' ') : ''}</div>` +
    '<table class="cu-table"><tr><th style="width:16%;">Datum</th><th style="width:50%;">Thema</th><th>Buch / Material</th></tr>' +
    lessons.slice().reverse().map(l => `<tr>
      <td>${formatGermanDate(l.date)}${l.status !== 'done' && l.date < today ? ' <span class="cu-muted" title="Im Planer nicht als gehalten markiert">○</span>' : ''}</td>
      <td><a href="#" onclick="closeModal('curriculumModal'); openLessonModal('${l.id}'); return false;">${escapeHtml(l.topic || 'ohne Thema')}</a></td>
      <td class="cu-muted">${escapeHtml(l.bookInfo || '')}</td></tr>`).join('') +
    '</table>';
}

function renderCuComp(course, cur) {
  document.getElementById('cuCompSource').value = cur.comp.source;
  const warn = document.getElementById('cuCompOrigin');
  warn.style.display = cur.comp.origin === 'ai' && cur.comp.items.length ? 'block' : 'none';
  renderCuPhotos('comp');
  const box = document.getElementById('cuCompList');
  if (!cur.comp.items.length) {
    box.innerHTML = '<div class="cu-empty">Noch keine Kompetenzen. Fotografiere den passenden Lehrplanauszug (z. B. die Kompetenzerwartungen für deinen Jahrgang), lade ein PDF hoch oder lass dir einen KI-Vorschlag machen.</div>';
    return;
  }
  box.innerHTML = '<table class="cu-table cu-edit"><tr><th style="width:28px;">✓</th><th style="width:24%;">Bereich</th><th>Kompetenz / Inhalt</th><th style="width:30px;"></th></tr>' +
    cur.comp.items.map(x => `<tr class="${x.on ? '' : 'cu-off'}">
      <td><input type="checkbox" ${x.on ? 'checked' : ''} onchange="cuSetItem('comp','${x.id}','on',this.checked)" title="In KI-Aufträge übernehmen" /></td>
      <td><input class="form-control" value="${escapeHtml(x.area)}" onchange="cuSetItem('comp','${x.id}','area',this.value)" /></td>
      <td><textarea class="form-control" rows="1" onchange="cuSetItem('comp','${x.id}','text',this.value)">${escapeHtml(x.text)}</textarea></td>
      <td><button type="button" class="btn btn-xs" onclick="cuRemoveItem('comp','${x.id}')" title="Löschen">✕</button></td></tr>`).join('') +
    '</table>';
}

function renderCuToc(course, cur) {
  document.getElementById('cuTocSource').value = cur.toc.source || courseProfile(course).textbook || '';
  renderCuPhotos('toc');
  const box = document.getElementById('cuTocList');
  if (!cur.toc.items.length) {
    box.innerHTML = '<div class="cu-empty">Noch kein Inhaltsverzeichnis. Fotografiere die Inhaltsübersicht vorne im Schülerbuch (1–4 Seiten) oder trage die Units selbst ein.</div>';
    return;
  }
  box.innerHTML = '<table class="cu-table cu-edit"><tr><th style="width:15%;">Unit / Kapitel</th><th style="width:24%;">Titel</th><th>Inhalte</th><th style="width:12%;">Seiten</th><th style="width:30px;"></th></tr>' +
    cur.toc.items.map(x => `<tr>
      <td><input class="form-control" value="${escapeHtml(x.unit)}" onchange="cuSetItem('toc','${x.id}','unit',this.value)" /></td>
      <td><input class="form-control" value="${escapeHtml(x.title)}" onchange="cuSetItem('toc','${x.id}','title',this.value)" /></td>
      <td><textarea class="form-control" rows="1" onchange="cuSetItem('toc','${x.id}','topics',this.value)">${escapeHtml(x.topics)}</textarea></td>
      <td><input class="form-control" value="${escapeHtml(x.pages)}" onchange="cuSetItem('toc','${x.id}','pages',this.value)" /></td>
      <td><button type="button" class="btn btn-xs" onclick="cuRemoveItem('toc','${x.id}')" title="Löschen">✕</button></td></tr>`).join('') +
    '</table>';
}

function renderCuPlan(course, cur) {
  const r = cuPlanRange(course, cur);
  document.getElementById('cuPlanFrom').value = r.from;
  document.getElementById('cuPlanTo').value = r.to;
  const weekly = state.timetable.filter(t => t.courseId === course.id).length;
  const p = courseProfile(course);
  document.getElementById('cuPlanInfo').textContent =
    `${weekly ? `${weekly} Termin${weekly > 1 ? 'e' : ''} pro Woche laut Stundenplan-Vorlage` : 'Keine Termine in der Stundenplan-Vorlage'} · ` +
    `${p.exams.perTerm ? `${p.exams.perTerm} Klassenarbeit${p.exams.perTerm > 1 ? 'en' : ''} pro Halbjahr laut Profil` : 'Anzahl Klassenarbeiten im Profil nicht angegeben'} · ` +
    `${cur.toc.items.length} Einheiten im Inhaltsverzeichnis. ` +
    (scState(course)
      ? `${cuWeeks(r.from, r.to, course).length} Schulwochen im Zeitraum, Ferien und Feiertage (${cpStateName(scState(course))}) sind abgezogen.`
      : 'Ferien kennt die App erst, wenn im Klassenprofil das Bundesland steht.');
  const box = document.getElementById('cuPlanList');
  if (!cur.plan.items.length) {
    box.innerHTML = '<div class="cu-empty">Noch keine Stoffverteilung. „Gleichmäßig verteilen“ verteilt die Units aus dem Inhaltsverzeichnis auf die Wochen, „✨ KI-Vorschlag“ gewichtet sie nach Umfang und plant Klassenarbeiten ein.</div>';
    return;
  }
  const today = toISODate(new Date());
  const items = cur.plan.items.slice().sort((a, b) => (a.from || '9').localeCompare(b.from || '9'));
  box.innerHTML = '<table class="cu-table cu-edit"><tr><th style="width:20%;">Art</th><th>Titel</th><th style="width:17%;">ab</th><th style="width:17%;">bis</th><th style="width:30px;"></th></tr>' +
    items.map(x => {
      const isNow = x.from && x.from <= today && (x.to || x.from) >= today;
      const kw = x.from ? `KW ${getISOWeekNumber(parseISODate(x.from))}${x.to && x.to > addDaysISO(x.from, 6) ? '–' + getISOWeekNumber(parseISODate(x.to)) : ''}` : '';
      return `<tr class="cu-k-${x.kind} ${isNow ? 'cu-now' : ''}">
      <td><select class="form-control" onchange="cuSetItem('plan','${x.id}','kind',this.value)">${Object.keys(CU_KINDS).map(k => `<option value="${k}" ${k === x.kind ? 'selected' : ''}>${CU_KINDS[k]}</option>`).join('')}</select></td>
      <td><input class="form-control" value="${escapeHtml(x.title)}" onchange="cuSetItem('plan','${x.id}','title',this.value)" />${kw ? `<span class="cu-kw">${kw}${isNow ? ' · jetzt' : ''}</span>` : ''}</td>
      <td><input type="date" class="form-control" value="${x.from}" onchange="cuSetItem('plan','${x.id}','from',this.value)" /></td>
      <td><input type="date" class="form-control" value="${x.to}" onchange="cuSetItem('plan','${x.id}','to',this.value)" /></td>
      <td><button type="button" class="btn btn-xs" onclick="cuRemoveItem('plan','${x.id}')" title="Löschen">✕</button></td></tr>`;
    }).join('') + '</table>';
}

/* ---------- Bearbeiten ---------- */

function cuSetItem(part, id, field, value) {
  cuMutate(cur => {
    const it = cur[part].items.find(x => x.id === id);
    if (!it) return;
    it[field] = field === 'on' ? !!value : String(value);
    if (part === 'plan' && field === 'from' && it.to && it.to < it.from) it.to = it.from;
  }, field === 'on' || field === 'kind' || part === 'plan');
}

function cuRemoveItem(part, id) {
  cuMutate(cur => { cur[part].items = cur[part].items.filter(x => x.id !== id); });
}

function cuAddItem(part) {
  cuMutate(cur => {
    if (part === 'comp') cur.comp.items.push({ id: uid('cmp'), area: '', text: '', on: true });
    if (part === 'toc') cur.toc.items.push({ id: uid('toc'), unit: `Unit ${cur.toc.items.length + 1}`, title: '', topics: '', pages: '' });
    if (part === 'plan') {
      const last = cur.plan.items.map(x => x.to).filter(Boolean).sort().pop();
      const from = last ? getMondayISO(parseISODate(addDaysISO(last, 3))) : getMondayISO(new Date());
      cur.plan.items.push({ id: uid('stf'), kind: 'unit', title: '', from, to: addDaysISO(from, 4) });
    }
  });
}

function cuSetSource(part, value) {
  cuMutate(cur => { cur[part].source = String(value || '').trim(); }, false);
}

function cuSetPlanRange() {
  const from = document.getElementById('cuPlanFrom').value;
  const to = document.getElementById('cuPlanTo').value;
  cuMutate(cur => { cur.plan.from = cuIso(from); cur.plan.to = cuIso(to); }, false);
}

function cuClear(part) {
  const names = { comp: 'alle Kompetenzen', toc: 'das ganze Inhaltsverzeichnis', plan: 'die ganze Stoffverteilung' };
  if (!confirm(`Wirklich ${names[part]} löschen?`)) return;
  cuMutate(cur => { cur[part].items = []; if (part === 'comp') cur.comp.origin = 'manual'; });
}

function cuCopyFrom(courseId) {
  const src = state.courses.find(c => c.id === courseId);
  document.getElementById('cuCopySelect').value = '';
  if (!src) return;
  const s = courseCurriculum(src);
  const cur = courseCurriculum(cuCourse());
  const has = cur.comp.items.length || cur.toc.items.length || cur.plan.items.length;
  if (has && !confirm(`Lehrplan, Inhaltsverzeichnis und Stoffverteilung von „${src.name}“ übernehmen? Die bisherigen Einträge dieses Kurses werden ersetzt.`)) return;
  cuMutate(c => {
    c.comp = { ...s.comp, items: s.comp.items.map(x => ({ ...x, id: uid('cmp') })) };
    c.toc = { ...s.toc, items: s.toc.items.map(x => ({ ...x, id: uid('toc') })) };
    c.plan = { ...s.plan, items: s.plan.items.map(x => ({ ...x, id: uid('stf') })) };
  });
  showToast(`Von „${src.name}“ übernommen. Bitte Zeiträume prüfen.`);
}

/* ---------- Fotos und PDF auslesen ---------- */

async function cuAddPhotos(part, input) {
  const files = Array.from(input.files || []).filter(f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
  input.value = '';
  const list = cuPhotos[part];
  const room = CU_MAX_PHOTOS - list.length;
  if (room <= 0) return showToast(`Höchstens ${CU_MAX_PHOTOS} Fotos auf einmal. Bitte erst eines entfernen.`);
  for (const file of files.slice(0, room)) {
    try { list.push({ b64: await resizeImageToBase64(file, 2000, 0.85), name: file.name || 'Foto' }); }
    catch (e) { showToast(`„${file.name}“ ließ sich nicht öffnen. Bitte als JPG oder PNG versuchen.`); }
  }
  renderCuPhotos(part);
}

function cuRemovePhoto(part, i) {
  cuPhotos[part].splice(i, 1);
  renderCuPhotos(part);
}

function renderCuPhotos(part) {
  const box = document.getElementById(part === 'comp' ? 'cuCompPhotos' : 'cuTocPhotos');
  const btn = document.getElementById(part === 'comp' ? 'cuCompReadBtn' : 'cuTocReadBtn');
  const list = cuPhotos[part];
  box.innerHTML = list.map((p, i) => `
    <div class="qt-thumb"><img src="data:image/jpeg;base64,${p.b64}" alt="Foto ${i + 1}" />
      <button type="button" class="qt-thumb-del" onclick="cuRemovePhoto('${part}', ${i})" title="Foto entfernen">✕</button>
      <span>Seite ${i + 1}</span></div>`).join('');
  btn.style.display = list.length ? '' : 'none';
  btn.textContent = list.length > 1 ? `🔍 ${list.length} Fotos auslesen` : '🔍 Foto auslesen';
}

/* „12-18“, „12–18, 20“ → [12..18, 20] (1-basiert) */
function cuParsePages(text, max) {
  const out = new Set();
  String(text || '').split(/[,;]+/).forEach(part => {
    const m = part.trim().match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/);
    if (!m) return;
    const a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b) && i <= max; i++) if (i >= 1) out.add(i);
  });
  return Array.from(out).sort((x, y) => x - y);
}

async function cuPdfText(file, pagesText) {
  if (!window.pdfjsLib) throw new Error('Der PDF-Leser ist noch nicht geladen. Bitte kurz warten oder die Seite neu laden.');
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  let pages = cuParsePages(pagesText, pdf.numPages);
  if (!pages.length) pages = Array.from({ length: pdf.numPages }, (_, i) => i + 1);
  if (pages.length > CU_MAX_PDF_PAGES) {
    throw new Error(`Das PDF hat ${pdf.numPages} Seiten. Bitte bei „Seiten“ den Abschnitt für deinen Jahrgang angeben (höchstens ${CU_MAX_PDF_PAGES} Seiten, z. B. 18-25).`);
  }
  let text = '';
  for (const n of pages) {
    const content = await (await pdf.getPage(n)).getTextContent();
    text += `\n--- Seite ${n} ---\n` + content.items.map(it => it.str).join(' ');
    if (text.length > CU_MAX_PDF_CHARS) break;
  }
  return { text: text.slice(0, CU_MAX_PDF_CHARS), pages: pages.length, total: pdf.numPages };
}

async function cuReadPdf(part, input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const pagesText = document.getElementById(part === 'comp' ? 'cuCompPages' : 'cuTocPages').value;
  try {
    const pdf = await cuPdfText(file, pagesText);
    if (pdf.text.replace(/---.*?---|\s/g, '').length < 40) throw new Error('Im PDF steht kaum Text (vermutlich ein Scan). Bitte die Seiten fotografieren oder als Bild hochladen.');
    await cuRunRead(part, { pdfText: pdf.text, label: `${file.name}, ${pdf.pages} von ${pdf.total} Seiten` });
  } catch (err) {
    cuStatus(part, '❌ ' + (err.message || err));
  }
}

function cuStatus(part, msg) {
  const el = document.getElementById(part === 'comp' ? 'cuCompStatus' : (part === 'toc' ? 'cuTocStatus' : 'cuPlanStatus'));
  if (el) { el.textContent = msg; el.style.display = msg ? 'block' : 'none'; }
}

function cuReadInstruction(part) {
  if (part === 'toc') {
    return `Du liest das Inhaltsverzeichnis eines Schulbuchs aus (Fotos oder Text). Eine Lehrkraft prüft das Ergebnis danach in einer Liste.

REGELN
- Gib nur wieder, was wirklich dort steht. Erfinde keine Units, Seiten oder Inhalte.
- Eine Zeile pro Unit, Kapitel oder Lektion in der Reihenfolge des Buchs. Zwischenteile wie "Revision", "Getting ready", "Across cultures" nur, wenn sie eigene Lerninhalte haben.
- "topics": die wichtigsten Lerninhalte knapp, mit Semikolon getrennt: Grammatik/Sprachmittel, Wortschatzthemen, Fachinhalte, Kompetenzen (z. B. "Simple past; Wortschatz: Ferien; Schreiben: eine Postkarte").
- "pages": Seitenbereich, soweit erkennbar.
- Unleserliches markierst du mit [?] und erwähnst es in "notes".`;
  }
  return `Du liest einen Auszug aus einem Lehrplan bzw. Kerncurriculum einer deutschen Schule aus (Fotos oder Text). Eine Lehrkraft prüft das Ergebnis danach in einer Liste.

REGELN
- Gib nur wieder, was wirklich dort steht. Erfinde nichts und ergänze nichts aus deinem Wissen.
- Nimm die Kompetenzerwartungen bzw. verbindlichen Inhalte für den genannten Jahrgang (bzw. die Doppeljahrgangsstufe, die ihn enthält). Steht kein Jahrgang dabei, nimm alles.
- Eine Zeile pro Kompetenzerwartung oder Inhalt, knapp und nah am Originaltext, höchstens etwa 30 Wörter. Allgemeine Einleitungen, Leitideen und Erläuterungen weglassen.
- "area": Kompetenzbereich, Inhaltsfeld oder Leitidee, wie im Lehrplan benannt.
- Höchstens etwa 60 Zeilen. Bei sehr langen Auszügen fasse gleichartige Erwartungen zusammen.
- "source": Name des Lehrplans mit Fach, Schulform und Jahrgang, soweit erkennbar.
- Unleserliches markierst du mit [?] und erwähnst es in "notes".`;
}

function cuProfileLine(course) {
  const p = courseProfile(course);
  return [cpStateName(p.state), p.schoolType, p.grade ? `Jahrgang ${p.grade}` : '', p.subject, p.courseType].filter(Boolean).join(', ') || course.name;
}

async function cuRunRead(part, { pdfText, label } = {}) {
  const course = cuCourse();
  const photos = cuPhotos[part];
  if (!pdfText && !photos.length) return showToast('Bitte zuerst Fotos aufnehmen oder ein PDF wählen.');
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  const what = part === 'toc' ? 'das Inhaltsverzeichnis' : 'den Lehrplanauszug';
  cuStatus(part, `⏳ ${aiModelLabel(model)} liest ${what} aus${label ? ` (${label})` : ''}…`);
  const btns = document.querySelectorAll('#curriculumModal button');
  btns.forEach(b => { b.disabled = true; });
  try {
    let userText = `Kurs: ${course.name} (${cuProfileLine(course)}).\n`;
    userText += part === 'toc'
      ? `Lies ${pdfText ? 'das Inhaltsverzeichnis aus diesem Text' : `das Inhaltsverzeichnis aus ${photos.length > 1 ? `diesen ${photos.length} Fotos (zusammen auswerten)` : 'diesem Foto'}`} aus.`
      : `Lies die Kompetenzerwartungen bzw. Inhalte für diesen Kurs aus ${pdfText ? 'diesem Text' : (photos.length > 1 ? `diesen ${photos.length} Fotos (zusammen auswerten)` : 'diesem Foto')} aus.`;
    if (pdfText) userText += `\n\nTEXT AUS DEM PDF:\n${pdfText}`;
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system: cuReadInstruction(part), userText,
      images: pdfText ? [] : photos.map(p => p.b64), schema: part === 'toc' ? CU_TOC_SCHEMA : CU_COMP_SCHEMA, effort: 'medium',
      timeoutMs: aiProvider(model) === 'anthropic' ? 400000 : 240000, onStatus: (m) => cuStatus(part, m), onProgress: (m) => cuStatus(part, m)
    });
    const parsed = parseAiJson(text);
    const added = cuApplyRead(part, parsed, 'upload');
    cuPhotos[part] = [];
    const n = part === 'toc' ? (parsed.units || []).length : (parsed.items || []).length;
    const word = part === 'toc' ? 'Einheiten' : 'Einträge';
    cuStatus(part, (usedFallback ? `⚠️ Mit dem einfacheren Modell ${aiModelLabel(AI_FALLBACK_MODEL)} ausgelesen, bitte besonders genau prüfen. ` : '') +
      (!n ? '⚠️ Nichts erkannt. Du kannst die Einträge auch selbst eintippen.'
        : `✅ ${n} ${word} erkannt, ${added === n ? 'alle' : added} neu unten angehängt${added < n ? ` (${n - added} standen schon in der Liste)` : ''}. Bitte prüfen, korrigieren und Überflüssiges löschen.`) +
      (parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : ''));
  } catch (err) {
    cuStatus(part, '❌ Fehler beim Auslesen: ' + (err.name === 'AbortError' ? 'Zeitüberschreitung, bitte erneut versuchen.' : (err.message || err)));
  } finally {
    btns.forEach(b => { b.disabled = false; });
    renderCurriculumModal();
  }
}

function cuKey(s) { return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }

/* Ergebnis anhängen (nichts überschreiben, die Lehrkraft löscht selbst; Doppeltes fällt weg) */
function cuApplyRead(part, parsed, origin) {
  let added = 0;
  cuMutate(cur => {
    if (part === 'toc') {
      if (parsed.textbook && !cur.toc.source) cur.toc.source = cuShort(parsed.textbook, 120);
      const seen = new Set(cur.toc.items.map(x => cuKey(x.unit + ' ' + x.title)));
      (parsed.units || []).slice(0, 40).forEach(u => {
        const k = cuKey(u.unit + ' ' + u.title);
        if (seen.has(k)) return;   // schon da (z. B. zweimal ausgelesen)
        seen.add(k);
        cur.toc.items.push({ id: uid('toc'), unit: cuShort(u.unit, 40), title: cuShort(u.title, 120), topics: cuShort(u.topics, 400), pages: cuShort(u.pages, 30) });
        added++;
      });
    } else {
      if (parsed.source && !cur.comp.source) cur.comp.source = cuShort(parsed.source, 160);
      const hadItems = cur.comp.items.length > 0;
      const seen = new Set(cur.comp.items.map(x => cuKey(x.text)));
      (parsed.items || []).slice(0, 80).forEach(x => {
        const k = cuKey(x.text);
        if (!k || seen.has(k)) return;
        seen.add(k);
        cur.comp.items.push({ id: uid('cmp'), area: cuShort(x.area, 80), text: cuShort(x.text, 400), on: true });
        added++;
      });
      // KI-Vorschlag bleibt als solcher markiert, bis echte Lehrplantexte dazukommen
      cur.comp.origin = origin === 'ai' ? (hadItems && cur.comp.origin !== 'ai' ? cur.comp.origin : 'ai') : 'upload';
    }
  }, false);
  return added;
}

/* KI-Vorschlag ohne Vorlage (aus allgemeinem Wissen, deutlich als ungeprüft markiert) */
async function cuSuggestCompetencies() {
  const course = cuCourse();
  const missing = courseProfileMissing(course);
  if (missing.length) return showToast(`Für einen Vorschlag braucht das Klassenprofil noch: ${missing.join(', ')}.`);
  if (!confirm('Die KI schlägt typische Kompetenzen aus ihrem allgemeinen Wissen vor. Sie kennt Lehrpläne nur ungefähr und kann sich irren. Der Vorschlag wird als „ungeprüft“ markiert. Weiter?')) return;
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  cuStatus('comp', `⏳ ${aiModelLabel(model)} sammelt typische Kompetenzen…`);
  const btns = document.querySelectorAll('#curriculumModal button');
  btns.forEach(b => { b.disabled = true; });
  try {
    const st = CP_STATES.find(s => s.id === courseProfile(course).state);
    const { text } = await aiGenerate({
      cfg: aiCfg, model, schema: CU_COMP_SCHEMA, effort: 'medium',
      system: 'Du kennst deutsche Lehrpläne und die KMK-Bildungsstandards gut, aber nicht wörtlich. Nenne die zentralen Kompetenzerwartungen bzw. verbindlichen Inhalte für den genannten Kurs, gegliedert nach den Kompetenzbereichen bzw. Inhaltsfeldern des Fachs. Höchstens 25 Zeilen, knapp. Erfinde keine Zitate, Paragrafen oder Nummern. Was du für dieses Bundesland nicht sicher weißt, formulierst du allgemein und nennst es in "notes". "source" beschreibt, worauf der Vorschlag beruht.',
      userText: `Kurs: ${cuProfileLine(course)}.${st ? ` Lehrplan des Landes: ${st.plan}.` : ''}${courseProfile(course).textbook ? ` Lehrwerk: ${courseProfile(course).textbook}.` : ''}`,
      timeoutMs: aiProvider(model) === 'anthropic' ? 400000 : 240000, onStatus: (m) => cuStatus('comp', m), onProgress: (m) => cuStatus('comp', m)
    });
    const parsed = parseAiJson(text);
    parsed.source = `KI-Vorschlag: ${parsed.source || cuProfileLine(course)}`;
    const added = cuApplyRead('comp', parsed, 'ai');
    cuStatus('comp', `✅ ${added} Vorschläge angehängt. Bitte mit deinem Lehrplan abgleichen.` + (parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : ''));
  } catch (err) {
    cuStatus('comp', '❌ Fehler: ' + (err.message || err));
  } finally {
    btns.forEach(b => { b.disabled = false; });
    renderCurriculumModal();
  }
}

/* ---------- Stoffverteilung ---------- */

/* Anzahl Wochen zwischen den Wochen zweier Daten */
function cuWeeksBetween(aIso, bIso) {
  const a = parseISODate(getMondayISO(parseISODate(aIso)));
  const b = parseISODate(getMondayISO(parseISODate(bIso)));
  return Math.round((b - a) / 6048e5);
}

/* Montage zwischen from und to (erste Woche: erster Montag ab from). Mit Bundesland nur Schulwochen. */
function cuWeeks(fromIso, toIso, course) {
  if (course !== undefined && scState(course)) return scSchoolWeeks(fromIso, toIso, course);
  const out = [];
  let d = getMondayISO(parseISODate(fromIso));
  if (d < fromIso) d = addDaysISO(d, 7);
  while (d <= toIso && out.length < 60) { out.push(d); d = addDaysISO(d, 7); }
  return out;
}

/* Units gleichmäßig auf die Wochen verteilen, Klassenarbeiten laut Profil nach je einem Block */
function cuDistributeEvenly() {
  const course = cuCourse();
  const cur = courseCurriculum(course);
  cuSetPlanRange();
  const r = cuPlanRange(course, courseCurriculum(course));
  const units = cur.toc.items.filter(x => x.unit || x.title);
  if (!units.length) return showToast('Bitte zuerst das Inhaltsverzeichnis im Reiter „📖 Lehrwerk“ anlegen.');
  const weeks = cuWeeks(r.from, r.to, course);
  if (weeks.length < units.length) return showToast(`Im Zeitraum sind nur ${weeks.length} Wochen für ${units.length} Einheiten. Bitte den Zeitraum prüfen oder Einheiten löschen.`);
  if (cur.plan.items.length && !confirm('Die bisherige Stoffverteilung wird ersetzt. Weiter?')) return;
  const exams = Math.min(courseProfile(course).exams.perTerm || 0, units.length);
  const per = Math.floor(weeks.length / units.length);
  let extra = weeks.length - per * units.length;
  const items = [];
  let w = 0;
  const blockSize = exams ? Math.ceil(units.length / exams) : 0;
  let examNr = 0;
  // mit Bundesland: erster bzw. letzter Unterrichtstag der Woche (Schulstart am Mittwoch, Ferienbeginn am Mittwoch …)
  const sc = !!scState(course);
  const weekStart = (m) => (sc && scSchoolDaysInWeek(m, course, r.from, r.to)[0]) || m;
  const weekEnd = (m) => (sc && scSchoolDaysInWeek(m, course, r.from, r.to).slice(-1)[0]) || addDaysISO(m, 4);
  units.forEach((u, i) => {
    const len = per + (extra-- > 0 ? 1 : 0);
    const from = weekStart(weeks[w]);
    const to = weekEnd(weeks[Math.min(w + len - 1, weeks.length - 1)]);
    items.push({ id: uid('stf'), kind: 'unit', title: [u.unit, u.title].filter(Boolean).join(': '), from, to });
    w += len;
    const endOfBlock = blockSize && ((i + 1) % blockSize === 0 || i === units.length - 1) && examNr < exams;
    if (endOfBlock) {
      examNr++;
      const first = units[Math.max(0, i + 1 - blockSize)];
      const range = first === u ? (u.unit || u.title) : `${first.unit || first.title}–${u.unit || u.title}`;
      const examWeek = getMondayISO(parseISODate(to));
      items.push({ id: uid('stf'), kind: 'exam', title: `Klassenarbeit ${examNr} (${range})`, from: weekStart(examWeek), to: weekEnd(examWeek) });
    }
  });
  cuMutate(c => { c.plan.items = items; });
  cuStatus('plan', `✅ ${units.length} Einheiten auf ${weeks.length} ${scState(course) ? 'Schulwochen' : 'Wochen'} verteilt${exams ? `, ${exams} Klassenarbeit${exams > 1 ? 'en' : ''} eingeplant` : ''}. ` +
    (scState(course) ? 'Ferienwochen sind übersprungen, eine Einheit läuft über die Ferien weiter.' : 'Ferien bitte selbst berücksichtigen (Bundesland im Klassenprofil fehlt).'));
}

async function cuSuggestPlan() {
  const course = cuCourse();
  cuSetPlanRange();
  const cur = courseCurriculum(course);
  const r = cuPlanRange(course, cur);
  const units = cur.toc.items.filter(x => x.unit || x.title);
  if (!units.length) return showToast('Bitte zuerst das Inhaltsverzeichnis im Reiter „📖 Lehrwerk“ anlegen.');
  if (cur.plan.items.length && !confirm('Die bisherige Stoffverteilung wird durch den KI-Vorschlag ersetzt. Weiter?')) return;
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  const p = courseProfile(course);
  const weekly = state.timetable.filter(t => t.courseId === course.id).length;
  const covered = cuCoveredLessons(course.id, r.from, '').slice(-30);
  cuStatus('plan', `⏳ ${aiModelLabel(model)} plant die Stoffverteilung…`);
  const btns = document.querySelectorAll('#curriculumModal button');
  btns.forEach(b => { b.disabled = true; });
  try {
    let userText = `Kurs: ${course.name} (${cuProfileLine(course)}).\n`;
    const weeks = cuWeeks(r.from, r.to, course);
    userText += `Zeitraum: ${r.from} bis ${r.to} (${weeks.length} ${scState(course) ? 'Schulwochen' : 'Wochen'}, Montage: ${weeks.join(', ')}).\n`;
    const free = scState(course) ? scFreeRanges(r.from, r.to, course) : [];
    if (free.length) userText += `Ferien und unterrichtsfreie Tage (${cpStateName(scState(course))}): ${free.map(f => `${f.name} ${f.from === f.to ? f.from : f.from + ' bis ' + f.to}`).join('; ')}.\n`;
    if (weekly) userText += `Termine pro Woche: ${weekly}.\n`;
    userText += `Klassenarbeiten in diesem Zeitraum: ${p.exams.perTerm || 'keine Angabe, plane 2'}${p.exams.minutes ? `, je ${p.exams.minutes} Minuten` : ''}.\n`;
    userText += `Heute: ${toISODate(new Date())}.\n\nEINHEITEN AUS DEM INHALTSVERZEICHNIS:\n`;
    userText += units.map(u => `- ${[u.unit, u.title].filter(Boolean).join(': ')}${u.topics ? ` (${cuShort(u.topics, 200)})` : ''}${u.pages ? `, ${u.pages}` : ''}`).join('\n');
    if (covered.length) userText += `\n\nBEREITS GEHALTENE STUNDEN (Stand der Klasse):\n${covered.map(cuLessonLine).join('\n')}`;
    const comps = cur.comp.items.filter(x => x.on).slice(0, 20);
    if (comps.length) userText += `\n\nLEHRPLAN-KOMPETENZEN:\n${comps.map(x => `- ${x.text}`).join('\n')}`;
    const { text } = await aiGenerate({
      cfg: aiCfg, model, schema: CU_PLAN_SCHEMA, effort: 'medium',
      system: 'Du planst die Stoffverteilung für ein Schulhalbjahr. Verteile die Einheiten in der Reihenfolge des Lehrwerks lückenlos auf die Wochen des Zeitraums, umfangreichere Einheiten bekommen mehr Wochen. Was laut den gehaltenen Stunden schon begonnen wurde, beginnt in der Vergangenheit. Plane die Klassenarbeiten jeweils am Ende eines Blocks von Einheiten ein (kind "exam", eine Woche, Titel mit dem geprüften Stoff), mit etwas Abstand zueinander und nicht in der ersten oder letzten Woche. Plane 1–2 Wochen Puffer für Wiederholung und Unvorhergesehenes ein. Plane nur in den angegebenen Schulwochen; Ferienwochen bleiben frei, eine Einheit darf über Ferien hinweg weiterlaufen, eine Klassenarbeit nie in Ferien oder direkt am ersten Tag danach. Alle Daten im Format YYYY-MM-DD, "from" ist ein Montag, "to" ein Freitag. Nimm keine Einheit auf, die nicht im Inhaltsverzeichnis steht, und lass Einheiten weg, die im Zeitraum nicht mehr realistisch sind (nenne sie in "notes").',
      userText, timeoutMs: aiProvider(model) === 'anthropic' ? 400000 : 240000,
      onStatus: (m) => cuStatus('plan', m), onProgress: (m) => cuStatus('plan', m)
    });
    const parsed = parseAiJson(text);
    const items = (parsed.items || []).filter(x => cuIso(x.from)).slice(0, 60).map(x => ({
      id: uid('stf'), kind: CU_KINDS[x.kind] ? x.kind : 'unit', title: cuShort(x.title, 140), from: x.from, to: cuIso(x.to) || x.from
    }));
    if (!items.length) throw new Error('Die KI hat keinen verwertbaren Plan geliefert. Bitte erneut versuchen oder „Gleichmäßig verteilen“ nutzen.');
    cuMutate(c => { c.plan.items = items; });
    cuStatus('plan', `✅ Vorschlag mit ${items.filter(x => x.kind === 'unit').length} Einheiten und ${items.filter(x => x.kind !== 'unit').length} Prüfungsterminen. ${scState(course) ? 'Ferien sind berücksichtigt' : 'Ferien bitte selbst berücksichtigen'}, alles ist änderbar.` + (parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : ''));
  } catch (err) {
    cuStatus('plan', '❌ Fehler: ' + (err.message || err));
  } finally {
    btns.forEach(b => { b.disabled = false; });
    renderCurriculumModal();
  }
}

/* ---------- KI-Assistent: Stoff der Klassenarbeit ---------- */

let cuExamExcluded = new Set();   // abgewählte Stunden (nur für die nächste Klassenarbeit, nicht gespeichert)

function renderAiExamScope() {
  const box = document.getElementById('aiExamOptions');
  if (!box) return;
  const type = document.getElementById('aiPresetType')?.value;
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  box.style.display = type === 'exam' && course ? 'block' : 'none';
  if (type !== 'exam' || !course) return;
  const input = document.getElementById('aiExamSince');
  if (!input.value || input.dataset.courseId !== course.id) {
    input.value = cuDefaultExamSince(course);
    input.dataset.courseId = course.id;
    cuExamExcluded = new Set();
  }
  const today = toISODate(new Date());
  const lessons = cuCoveredLessons(course.id, input.value, today);
  const units = cuPlanItemsInRange(courseCurriculum(course), input.value, today).filter(it => it.kind === 'unit');
  const on = lessons.filter(l => !cuExamExcluded.has(l.id)).length;
  document.getElementById('aiExamScope').innerHTML = lessons.length
    ? `<div class="cu-exam-head"><strong>${on} von ${lessons.length} Stunden</strong> seit ${formatGermanDate(input.value)} kommen dran.
        <button type="button" class="btn btn-xs" onclick="cuExamToggleAll(true)">alle</button>
        <button type="button" class="btn btn-xs" onclick="cuExamToggleAll(false)">keine</button></div>
      <div class="cu-exam-list">${lessons.map(l => `<label class="${cuExamExcluded.has(l.id) ? 'cu-off' : ''}"><input type="checkbox" ${cuExamExcluded.has(l.id) ? '' : 'checked'} onchange="cuExamToggle('${l.id}', this.checked)" />
        <span><b>${escapeHtml(formatGermanDate(l.date))}</b> ${escapeHtml(cuShort(l.topic || l.bookInfo || 'ohne Thema', 90))}</span></label>`).join('')}</div>` +
      (units.length ? `<div>Laut Stoffverteilung: ${escapeHtml(units.map(u => u.title).join('; '))}</div>` : '')
    : `Seit ${formatGermanDate(input.value)} sind keine gehaltenen Stunden gespeichert. Die KI nutzt dann die ausgewählten Stunden${units.length ? ' und die Stoffverteilung' : ''}.`;
  if (typeof renderExamOptions === 'function') renderExamOptions(course);
}

function cuExamToggle(id, on) {
  if (on) cuExamExcluded.delete(id); else cuExamExcluded.add(id);
  renderAiExamScope();
}

function cuExamToggleAll(on) {
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  const input = document.getElementById('aiExamSince');
  if (!course || !input) return;
  cuExamExcluded = on ? new Set() : new Set(cuCoveredLessons(course.id, input.value, toISODate(new Date())).map(l => l.id));
  renderAiExamScope();
}

function aiExamExcluded() {
  return document.getElementById('aiPresetType')?.value === 'exam' ? Array.from(cuExamExcluded) : [];
}

function aiExamSince() {
  const el = document.getElementById('aiExamSince');
  return el && el.value ? el.value : '';
}
