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

function renderPlanner() {
  const filterSelect = document.getElementById('plannerCourseFilter');
  const prevFilterVal = filterSelect.value || 'ALL';
  filterSelect.innerHTML = `<option value="ALL">Alle Kurse anzeigen</option>` +
    state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  if (state.courses.some(c => c.id === prevFilterVal)) filterSelect.value = prevFilterVal;

  const courseFilter = filterSelect.value;
  const tagFilter = (document.getElementById('plannerTagFilter').value || '').trim().toLowerCase();

  const monDate = parseISODate(currentMondayStr);
  const friStr = addDaysISO(currentMondayStr, 4);
  const kw = getISOWeekNumber(monDate);
  // Ferien und Feiertage (schoolcal.js), bei gefiltertem Kurs nach dessen Bundesland
  const calCourse = courseFilter !== 'ALL' ? state.courses.find(c => c.id === courseFilter) : undefined;
  const freeDays = [0, 1, 2, 3, 4].map(i => scDayInfo(addDaysISO(currentMondayStr, i), calCourse));
  const freeNames = [...new Set(freeDays.filter(Boolean).map(f => `${SC_ICONS[f.kind]} ${f.name}`))];
  document.getElementById('weekTitleBadge').textContent =
    `KW ${kw} (${formatGermanDate(currentMondayStr).slice(0, 5)} – ${formatGermanDate(friStr)})` + (freeNames.length ? ` · ${freeNames.join(', ')}` : '');

  const todayStr = toISODate(new Date());
  const dayNames = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
  const grid = document.getElementById('weekGrid');

  grid.innerHTML = dayNames.map((dayName, idx) => {
    const dateStr = addDaysISO(currentMondayStr, idx);
    const isToday = dateStr === todayStr;
    const free = freeDays[idx];

    let dayLessons = state.lessons.filter(l => l.date === dateStr);
    if (courseFilter !== 'ALL') dayLessons = dayLessons.filter(l => l.courseId === courseFilter);
    if (tagFilter) {
      dayLessons = dayLessons.filter(l =>
        (l.tags || '').toLowerCase().includes(tagFilter) ||
        (l.topic || '').toLowerCase().includes(tagFilter)
      );
    }
    dayLessons.sort((a, b) => (a.slot || '').localeCompare(b.slot || '', 'de'));

    return `
      <div class="day-col ${isToday ? 'today' : ''} ${free ? `day-free day-free-${free.kind}` : ''}">
        <div class="day-header">
          <div>
            <strong style="font-size:13.5px;">${dayName}</strong>
            <span style="font-size:12px; color:var(--muted); margin-left:4px;">${formatGermanDate(dateStr).slice(0, 5)}</span>
            ${free ? `<div class="day-free-label">${SC_ICONS[free.kind]} ${escapeHtml(free.name)}</div>` : ''}
          </div>
          <button class="btn btn-xs btn-primary" onclick="openLessonModal(null, '${dateStr}')">+ Stunde</button>
        </div>
        <div class="day-lessons">
          ${dayLessons.length === 0
            ? (free ? `<div class="day-free-empty">${SC_ICONS[free.kind]}<br>${escapeHtml(free.name)}<br><small>unterrichtsfrei</small></div>` : `<div style="text-align:center; color:var(--muted); font-size:12px; padding:24px 8px;">Keine Stunden geplant</div>`)
            : dayLessons.map(les => renderLessonCard(les)).join('')}
        </div>
      </div>
    `;
  }).join('');
  renderPlannerStoffBar();
}

function renderLessonCard(les) {
  const course = state.courses.find(c => c.id === les.courseId);
  const cName = course ? course.name : 'Kurs';
  const cColor = getCourseColor(les.courseId);

  const statusLabels = { planned: 'Geplant', done: '✓ Gehalten', cancelled: '✕ Ausgefallen' };
  const statusClasses = { planned: 'status-planned', done: 'status-done', cancelled: 'status-cancelled' };

  const openChecks = (les.checklist || []).filter(c => !c.done).length;
  const totalChecks = (les.checklist || []).length;
  const attCount = (les.attachments || []).length;
  const aiCount = (les.generatedMaterials || []).length;
  const partCount = Object.keys(les.participation || {}).filter(k => les.participation[k]?.val || les.participation[k]?.note).length;

  const tags = (les.tags || '').split(/[\s,]+/).filter(Boolean);

  return `
    <div class="lesson-card" style="border-left-color:${cColor};">
      <div class="flex-between">
        <div>
          <span class="lesson-course-tag" style="background:${cColor};">${escapeHtml(cName)}</span>
          ${les.slot ? `<span style="font-size:11.5px; color:var(--muted); font-weight:600; margin-left:4px;">${escapeHtml(les.slot)}</span>` : ''}
        </div>
        <span class="lesson-status-badge ${statusClasses[les.status] || 'status-planned'}" onclick="cycleLessonStatus('${les.id}')" title="Klicken zum Status-Wechsel">
          ${statusLabels[les.status] || 'Geplant'}
        </span>
      </div>

      <div class="lesson-topic" onclick="openLessonModal('${les.id}')">
        ${escapeHtml(les.topic || 'Unbenannte Stunde')}
      </div>

      ${les.bookInfo ? `<div class="lesson-book-info">📖 ${escapeHtml(les.bookInfo)}</div>` : ''}
      ${les.handover ? `<div class="lesson-handover">➡️ ${escapeHtml(les.handover)}</div>` : ''}

      ${tags.length ? `<div style="display:flex; flex-wrap:wrap; gap:4px;">${tags.map(t => `<span class="tag-chip">${escapeHtml(t.startsWith('#') ? t : '#' + t)}</span>`).join('')}</div>` : ''}

      <div style="display:flex; flex-wrap:wrap; gap:4px;">
        ${attCount > 0 ? `<span class="att-chip" onclick="openLessonModal('${les.id}')">📎 ${attCount} Material(ien)</span>` : ''}
        ${aiCount > 0 ? `<span class="att-chip ai-mat" onclick="openLessonModal('${les.id}')">✨ ${aiCount} KI-Blatt</span>` : ''}
        ${totalChecks > 0 ? `<span class="att-chip" style="background:var(--slate-100); color:var(--slate-700); border-color:var(--slate-300);" onclick="openLessonModal('${les.id}')">☑️ ${totalChecks - openChecks}/${totalChecks}</span>` : ''}
        ${partCount > 0 ? `<span class="att-chip" style="background:var(--green-100); color:var(--green-800); border-color:var(--green-300);" onclick="openLessonModal('${les.id}')">🙋 ${partCount}</span>` : ''}
      </div>

      <div style="display:flex; gap:5px; margin-top:2px;">
        <button class="btn btn-xs" onclick="openLessonModal('${les.id}')">✏️ Öffnen / Mitarbeit</button>
        <button class="btn btn-xs" onclick="quickShiftLesson('${les.id}')" title="Auf nächsten Kurstermin verschieben">⏭️</button>
        <button class="btn btn-xs btn-purple" onclick="openAiForLessonId('${les.id}')">✨ KI</button>
      </div>
    </div>
  `;
}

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
function openLessonModal(lessonId, defaultDate = null) {
  const courseSel = document.getElementById('lesCourseInput');
  courseSel.innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  if (lessonId) {
    const orig = state.lessons.find(l => l.id === lessonId);
    if (!orig) return;
    editingLessonDraft = JSON.parse(JSON.stringify(orig));
    document.getElementById('lessonModalTitle').textContent = 'Stunde bearbeiten & Mitarbeit erfassen';
    document.getElementById('deleteLessonBtn').style.display = 'inline-flex';
    document.getElementById('shiftLessonBtn').style.display = 'inline-flex';
  } else {
    editingLessonDraft = blankLesson({
      courseId: getActiveCourse()?.id || state.courses[0]?.id,
      date: defaultDate || toISODate(new Date())
    });
    document.getElementById('lessonModalTitle').textContent = 'Neue Unterrichtsstunde anlegen';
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
  openModal('lessonModal');
}

function renderLessonChecklist() {
  const c = document.getElementById('lesChecklistContainer');
  const items = editingLessonDraft.checklist || [];
  c.innerHTML = items.map((item, idx) => `
    <div style="display:flex; align-items:center; gap:8px; margin-bottom:4px; font-size:13px;">
      <input type="checkbox" ${item.done ? 'checked' : ''} onchange="editingLessonDraft.checklist[${idx}].done = this.checked" />
      <span style="flex:1; ${item.done ? 'text-decoration:line-through; color:var(--muted);' : ''}">${escapeHtml(item.text)}</span>
      <button type="button" class="icon-btn" onclick="editingLessonDraft.checklist.splice(${idx},1); renderLessonChecklist();">✕</button>
    </div>
  `).join('');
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

/* Datei (PDF, Word, Foto, Text) → Anhang { id, name, kind, text } für lesson.attachments; null, wenn kein Text drin ist.
   Fotos liest die KI aus, gespeichert wird nur der Text. Gemeinsam für Stunden-Dialog und Erstellen (studio.js). */
async function materialFileToAttachment(file) {
  const name = file.name || 'Foto';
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
  } else if ((file.type || '').startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/.test(lower)) {
    kind = 'Buchseite (Foto)';
    extractedText = await extractTextFromImageViaGemini(file);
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

async function handleMaterialUpload(event) {
  const files = Array.from(event.target.files || []);
  if (files.length === 0) return;

  for (const file of files) {
    try {
      const att = await materialFileToAttachment(file);
      if (!att) continue;
      if (!editingLessonDraft.attachments) editingLessonDraft.attachments = [];
      editingLessonDraft.attachments.push(att);
      renderLessonAttachments();
      showToast(`„${att.name}“ gespeichert (${Math.max(1, Math.round(att.text.length / 1024))} KB Text).`);
    } catch (err) {
      alert(`Fehler beim Auslesen von ${file.name}: ` + (err.message || err));
    }
  }
  event.target.value = '';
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

async function extractTextFromImageViaGemini(file) {
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!aiKeyFor(aiCfg, model)) {
    throw new Error(`Für das Auslesen abfotografierter Buchseiten bitte erst deinen ${AI_PROVIDER_NAMES[aiProvider(model)]} API-Schlüssel hinterlegen (Button „🔑 KI-Einstellungen“).`);
  }
  const base64Jpeg = await resizeImageToBase64(file, 1400, 0.82);
  // Abschreiben braucht kaum Nachdenken: niedrige Denktiefe spart Zeit und Kosten
  const { text, usedFallback } = await aiGenerate({
    cfg: aiCfg, model, imageBase64: base64Jpeg, effort: 'low', timeoutMs: 120000, onStatus: showToast,
    userText: 'Lies diese abfotografierte Schulbuchseite / Arbeitsblattseite vollständig und strukturiert als reinen Text aus (Überschriften, Infokästen, Vokabeln, Aufgabenstellungen). Gib nur den extrahierten Inhalt zurück, ohne Einleitung.'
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

function renderLessonAttachments() {
  const list = document.getElementById('lesAttachmentsList');
  const atts = editingLessonDraft.attachments || [];
  const aiMats = editingLessonDraft.generatedMaterials || [];

  let html = atts.map((att, idx) => `
    <div class="snapshot-item" style="background:#fff; margin:0;">
      <span>📄 <strong>${escapeHtml(att.name)}</strong> <span style="color:var(--muted);">(${escapeHtml(att.kind)} &bull; ${Math.max(1, Math.round((att.text?.length || 0) / 1024))} KB)</span></span>
      <div style="display:flex; gap:5px;">
        <button type="button" class="btn btn-xs" onclick="openViewAttachment(${idx})">Text ansehen</button>
        <button type="button" class="btn btn-danger btn-xs" onclick="editingLessonDraft.attachments.splice(${idx},1); renderLessonAttachments();">✕</button>
      </div>
    </div>
  `).join('');

  html += aiMats.map((m, idx) => `
    <div class="snapshot-item" style="background:var(--purple-s); border-color:var(--purple-300); margin:0;">
      <span>${MAT_KIND_ICONS[m.kind] || '✨'} <strong>${escapeHtml(m.title)}</strong> <span style="color:var(--purple);">(${m.kind === 'lessonplan' ? `Verlaufsplan mit ${(m.plan?.materials || []).length} Material` : (m.kind === 'quicktest' || m.kind === 'exam' ? `${m.kind === 'exam' ? 'Klassenarbeit' : 'Kurztest'}${(m.variants || []).length > 1 ? `, ${m.variants.length} Versionen` : ''}` : (MAT_KIND_NAMES[m.kind] || 'Gespeichertes KI-Material'))}${(m.versions || []).length ? `, ${m.versions.length + 1} Fassungen` : ''})</span></span>
      <div style="display:flex; gap:5px;">
        <button type="button" class="btn btn-xs btn-purple" onclick="loadSavedMaterialIntoEditor(${idx})">Im Editor öffnen</button>
        <button type="button" class="btn btn-danger btn-xs" onclick="editingLessonDraft.generatedMaterials.splice(${idx},1); renderLessonAttachments();">✕</button>
      </div>
    </div>
  `).join('');

  list.innerHTML = html || '<span class="hint">Noch keine Buchseiten oder Arbeitsblätter hinterlegt.</span>';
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
}

function setStudentPartText(stuId, val) {
  if (!editingLessonDraft.participation[stuId]) editingLessonDraft.participation[stuId] = { val: '', note: '' };
  editingLessonDraft.participation[stuId].val = val.trim();
}

function setStudentPartNote(stuId, note) {
  if (!editingLessonDraft.participation[stuId]) editingLessonDraft.participation[stuId] = { val: '', note: '' };
  editingLessonDraft.participation[stuId].note = note;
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
