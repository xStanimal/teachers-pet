/* KI: Einstellungen, Assistent, Prompt, Anbieter Claude und Gemini (aiGenerate), Arbeitsblatt erzeugen,
   Grafiken nachbessern, KI-HTML bereinigen. Wird nach planner.js geladen. */

/* =========================================================
   KI-ASSISTENT & LIVE-ARBEITSBLATT-EDITOR
   ========================================================= */
function getAiConfig() {
  try { return JSON.parse(localStorage.getItem(AI_CONFIG_KEY) || '{}'); } catch (e) { return {}; }
}

function aiModelOption(model) {
  return AI_MODEL_OPTIONS.find(m => m.id === model) || null;
}

function aiProvider(model) {
  if (model === TP_AI_MODEL) return 'tp';
  return /^claude-/.test(model || '') ? 'anthropic' : 'gemini';
}

/* Claude-Format: eigener Claude-Schlüssel oder die KI von Teacher’s Pet (gleiche Anfrage, läuft über den Server) */
function aiIsClaude(model) {
  return aiProvider(model) !== 'gemini';
}

function aiKeyFor(cfg, model) {
  const p = aiProvider(model);
  if (p === 'tp') return tpAiReady() ? 'tp' : '';
  return p === 'anthropic' ? (cfg.anthropicKey || '') : (cfg.apiKey || '');
}

/* Ohne gewähltes Modell: eigener Schlüssel, sonst die KI von Teacher’s Pet (wenn die App einen festen Server hat) */
function resolveAiModel(cfg) {
  cfg = cfg || {};
  if (aiModelOption(cfg.model)) return cfg.model;
  if (cfg.anthropicKey && !cfg.apiKey) return AI_DEFAULT_CLAUDE_MODEL;
  if (!cfg.apiKey && tpAiOffered()) return TP_AI_MODEL;
  return AI_DEFAULT_MODEL;
}

/* Standard-Denktiefe: gespeicherter Wert, sonst Mittel bei Claude und Hoch bei Gemini */
function resolveAiThinking(cfg, model) {
  if (AI_THINKING_OPTIONS.some(o => o.id === (cfg || {}).thinking)) return cfg.thinking;
  return aiIsClaude(model) ? 'medium' : 'high';
}

/* Prüft, ob für das Modell ein Schlüssel hinterlegt ist; sonst Einstellungen öffnen */
function ensureAiKey(cfg, model) {
  if (!ensurePrivacyAck()) return false;
  if (aiKeyFor(cfg, model)) return true;
  if (aiProvider(model) === 'tp') {
    openSyncModal();
    showToast('Für die KI von Teacher’s Pet bitte zuerst mit deinem Konto anmelden.');
    return false;
  }
  openAiSettingsModal();
  showToast(aiProvider(model) === 'anthropic'
    ? 'Bitte zuerst deinen Claude API-Schlüssel (platform.claude.com) eintragen.'
    : 'Bitte zuerst deinen Google AI Studio API-Key eintragen.');
  return false;
}

function openAiSettingsModal() {
  const cfg = getAiConfig();
  document.getElementById('geminiApiKeyInput').value = cfg.apiKey || '';
  document.getElementById('anthropicApiKeyInput').value = cfg.anthropicKey || '';

  const modelSel = document.getElementById('geminiModelSelect');
  modelSel.innerHTML = Object.keys(AI_PROVIDER_NAMES).filter(p => p !== 'tp' || tpAiOffered() || cfg.model === TP_AI_MODEL).map(p =>
    `<optgroup label="${escapeHtml(AI_PROVIDER_NAMES[p])}">` +
    AI_MODEL_OPTIONS.filter(m => m.provider === p).map(m => `<option value="${m.id}">${escapeHtml(m.label)}</option>`).join('') +
    '</optgroup>'
  ).join('');
  const model = resolveAiModel(cfg);
  modelSel.value = model;

  const thinkSel = document.getElementById('geminiThinkingSelect');
  thinkSel.innerHTML = AI_THINKING_OPTIONS.map(o => `<option value="${o.id}">${escapeHtml(o.label)}</option>`).join('');
  thinkSel.value = resolveAiThinking(cfg, model);

  document.getElementById('aiProfileInput').value = cfg.profile || '';
  aiSettingsModelChanged();
  aiSettingsOwnKeyUI(model);
  openModal('aiSettingsModal');
  if (tpAiReady()) tpFetchUsage();
}

/* Mit Teacher’s-Pet-Konto braucht niemand einen Schlüssel: Modellwahl und Schlüsselfelder
   liegen eingeklappt unter „Eigenen KI-Schlüssel verwenden“. Ohne festen Server bleibt alles offen wie früher. */
function aiSettingsOwnKeyUI(model) {
  const box = document.getElementById('aiOwnKeyBox');
  const hint = document.getElementById('aiKeysHint');
  if (!box || !hint) return;
  const offered = tpAiOffered();
  if (!hint.dataset.ownText) hint.dataset.ownText = hint.innerHTML;
  hint.innerHTML = offered
    ? 'Schülernamen ersetzt die App vor dem Senden an die KI durch Kürzel. <a href="#" onclick="openPrivacyInfo(); return false;">Datenschutz</a>'
    : hint.dataset.ownText;
  document.getElementById('aiOwnKeySummary').hidden = !offered;
  box.open = !offered || aiProvider(model) !== 'tp';
  if (!box.dataset.bound) {
    box.dataset.bound = '1';
    box.addEventListener('toggle', () => {
      if (box.open || !tpAiOffered()) return;
      const sel = document.getElementById('geminiModelSelect');
      if (aiProvider(sel.value) !== 'tp') { sel.value = TP_AI_MODEL; aiSettingsModelChanged(); }
    });
  }
}

/* KI von Teacher’s Pet gewählt: Hinweis und Kontingent statt Schlüssel */
function aiSettingsModelChanged() {
  const tp = aiProvider(document.getElementById('geminiModelSelect').value) === 'tp';
  document.getElementById('aiTpBox').hidden = !tp;
  if (tp) tpRenderUsage();
}

function saveAiSettings() {
  const apiKey = document.getElementById('geminiApiKeyInput').value.trim();
  const anthropicKey = document.getElementById('anthropicApiKeyInput').value.trim();
  const model = document.getElementById('geminiModelSelect').value;
  const thinking = document.getElementById('geminiThinkingSelect').value;
  const profile = document.getElementById('aiProfileInput').value.trim();
  localStorage.setItem(AI_CONFIG_KEY, JSON.stringify({ apiKey, anthropicKey, model, thinking, profile }));
  closeModal('aiSettingsModal');
  if (aiProvider(model) === 'tp' && !tpAiReady()) {
    showToast('Gespeichert. Für die KI von Teacher’s Pet bitte noch in der Cloud anmelden.');
  } else if (!aiKeyFor({ apiKey, anthropicKey }, model)) {
    showToast(`Gespeichert. Für ${aiModelLabel(model)} fehlt noch der passende API-Schlüssel.`);
  } else {
    showToast('KI-Einstellungen lokal gespeichert.');
  }
  syncAiAssistantThinking();
}

/* ---------- Denktiefe im KI-Assistenten und Empfehlung „hoch“ ---------- */

/* Gründe, warum hier hohe Denktiefe empfohlen wird (leer = keine Empfehlung) */
function aiHighThinkingReasons() {
  const reasons = [];
  const type = document.getElementById('aiPresetType')?.value;
  if (AI_HIGH_THINKING_TYPES[type]) reasons.push(AI_HIGH_THINKING_TYPES[type]);
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect')?.value);
  const topics = Array.from(document.querySelectorAll('.ai-ctx-cb:checked'))
    .map(cb => state.lessons.find(l => l.id === cb.value)?.topic || '').join(' ');
  const text = [course ? course.name : '', course ? courseProfile(course).subject : '', document.getElementById('aiCustomPrompt')?.value || '', topics].join(' ');
  if (AI_HIGH_THINKING_SUBJECTS.test(text)) reasons.push('Mathe/Naturwissenschaften');
  if (qtNeedsHighThinking()) reasons.push('Formeln/Rechnungen im Kurztest');
  return reasons;
}

/* Beim Öffnen und nach dem Speichern der Einstellungen: Auswahl und Knopf an das Modell anpassen */
function syncAiAssistantThinking() {
  const sel = document.getElementById('aiThinkingSelect');
  if (!sel) return;
  const cfg = getAiConfig();
  const model = resolveAiModel(cfg);
  sel.innerHTML = AI_THINKING_OPTIONS.map(o => `<option value="${o.id}">${escapeHtml(o.label.replace(/\s*\(.*\)\s*$/, ''))}</option>`).join('');
  sel.value = resolveAiThinking(cfg, model);
  sel.disabled = !aiModelOption(model)?.thinking;
  const btn = document.getElementById('aiGenerateBtn');
  if (btn) btn.textContent = `✨ Erstellen mit ${aiModelLabel(model)}`;
  updateAiThinkingHint();
}

function updateAiThinkingHint() {
  const sel = document.getElementById('aiThinkingSelect');
  const hint = document.getElementById('aiThinkingHint');
  if (!sel || !hint) return;
  if (sel.disabled) {
    hint.className = 'hint';
    hint.textContent = 'Das gewählte Modell hat keine einstellbare Denktiefe.';
    return;
  }
  if (tpRunsWithoutThinking()) {
    hint.className = 'hint';
    hint.textContent = 'Dieses Material erstellt Claude Haiku, dort wirkt die Denktiefe nicht.' + (aiHighThinkingReasons().length ? ' Prüfe Rechnungen und Lösungen bitte besonders genau.' : '');
    return;
  }
  const reasons = aiHighThinkingReasons();
  if (!reasons.length) {
    hint.className = 'hint';
    hint.textContent = '„Mittel“ reicht für die meisten Arbeitsblätter und ist schneller und günstiger.';
    return;
  }
  const why = reasons.join(', ');
  if (AI_THINKING_RANK[sel.value] >= AI_THINKING_RANK.high) {
    hint.className = 'hint ai-thinking-ok';
    hint.textContent = `✓ Hohe Denktiefe ist gewählt, passend für: ${why}.`;
  } else {
    hint.className = 'hint ai-thinking-rec';
    hint.innerHTML = `💡 <strong>Hohe Denktiefe empfohlen</strong> (${escapeHtml(why)}): Die KI rechnet und prüft Lösungen gründlicher. ` +
      '<button type="button" class="btn btn-xs" onclick="setAiThinking(\'high\')">Auf Hoch stellen</button>';
  }
}

function setAiThinking(level) {
  const sel = document.getElementById('aiThinkingSelect');
  sel.value = level;
  updateAiThinkingHint();
}

/* Denktiefe für den aktuellen Auftrag (Auswahl im Assistenten, sonst Standard aus den Einstellungen) */
function currentAiThinking(cfg, model) {
  const sel = document.getElementById('aiThinkingSelect');
  if (sel && !sel.disabled && AI_THINKING_OPTIONS.some(o => o.id === sel.value)) return sel.value;
  return resolveAiThinking(cfg, model);
}

function openAiAssistantModal(preselectCourseId = null, preselectLessonId = null) {
  activeAiLessonId = preselectLessonId;
  const sel = document.getElementById('aiCourseSelect');
  sel.innerHTML = state.courses.map(c => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  if (preselectCourseId) sel.value = preselectCourseId;
  else if (getActiveCourse()) sel.value = getActiveCourse().id;

  renderAiContextLessons();
  if (document.getElementById('wsBlocksContainer').children.length === 0) {
    createBlankWorksheet();
  }
  setPointsVisible(showPoints);
  setSelfCheckVisible(showSelfCheck);
  applySavedWorksheetFontSize();
  ensureWorksheetDecor();
  syncAiAssistantThinking();
  updateAiPlanOptions();
  updateQuickTestOptions();
  applyCourseProfileToAssistant();
  if (typeof crOnOpen === 'function') crOnOpen(preselectLessonId);   // Erstellen in 3 Schritten (studio.js)
  openModal('aiAssistantModal');
}

function openAiForLessonId(lessonId) {
  const les = state.lessons.find(l => l.id === lessonId);
  openAiAssistantModal(les?.courseId, lessonId);
}

function openAiFromCurrentLesson() {
  saveLesson(false);
  const cId = editingLessonDraft.courseId;
  const lId = editingLessonDraft.id;
  closeModal('lessonModal');
  openAiAssistantModal(cId, lId);
}

function renderAiContextLessons() {
  const courseId = document.getElementById('aiCourseSelect').value;
  const course = state.courses.find(c => c.id === courseId);
  renderAiCourseProfileLine();
  if (course) {
    document.getElementById('wsHeaderSubject').textContent = course.name;
    setWsHeaderSubjectHint(course);
    ensureWorksheetDecor();
    document.getElementById('wsMetaClass').textContent = course.name;
    document.getElementById('wsMetaDate').textContent = formatGermanDate(toISODate(new Date()));
  }

  const lessons = state.lessons
    .filter(l => l.courseId === courseId)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 12);

  const container = document.getElementById('aiContextLessonsList');
  if (lessons.length === 0) {
    container.innerHTML = '<span class="hint">Für diesen Kurs sind noch keine Stunden im Planer gespeichert.</span>';
    return;
  }

  container.innerHTML = lessons.map((les, idx) => {
    const checked = activeAiLessonId ? (les.id === activeAiLessonId || idx < 4) : (idx < 4);
    const extras = [];
    if (les.bookInfo) extras.push('📖 Buchseiten');
    if (les.attachments?.length) extras.push(`📎 ${les.attachments.length} Material`);
    if (les.generatedMaterials?.length) extras.push(`✨ ${les.generatedMaterials.length} KI-Blatt`);

    return `
      <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; font-weight:400; cursor:pointer; padding:3px 4px; border-radius:5px; background:${checked ? '#f8fafc' : 'transparent'};">
        <input type="checkbox" class="ai-ctx-cb" value="${les.id}" ${checked ? 'checked' : ''} />
        <span><strong>${formatGermanDate(les.date)}</strong>: ${escapeHtml(les.topic || 'Ohne Thema')} <span style="color:var(--muted);">${extras.join(' · ')}</span></span>
      </label>
    `;
  }).join('');
}

/* opts (für Material zu einem Verlaufsplan): type, minutes, extra (zusätzlicher Auftrag) */
function buildAiPromptPayload(opts = {}) {
  const cfg = getAiConfig();
  const courseId = document.getElementById('aiCourseSelect').value;
  const course = state.courses.find(c => c.id === courseId);
  const type = opts.type || document.getElementById('aiPresetType').value;
  const isPlan = isLessonPlanType(type);
  const custom = document.getElementById('aiCustomPrompt').value.trim();
  const withPoints = AI_POINT_PRESETS.includes(type);

  const selectedIds = Array.from(document.querySelectorAll('.ai-ctx-cb:checked')).map(cb => cb.value);
  const selectedLessons = state.lessons
    .filter(l => selectedIds.includes(l.id))
    .sort((a, b) => a.date.localeCompare(b.date));

  const typeDescriptions = {
    worksheet: 'Erstelle ein abwechslungsreiches, didaktisch hochwertiges Übungs- und Arbeitsblatt für Schülerinnen und Schüler inklusive Lösungen.',
    diff_worksheet: 'Erstelle ein differenziertes Arbeitsblatt mit Basis-Aufgaben für alle und einer klar gekennzeichneten Sternchen-Aufgabe (★) für schnellere Lernende, inklusive Lösungen.',
    test: 'Erstelle einen Kurztest (Hausaufgabenüberprüfung, Vokabel-, Grammatik- oder Wissenstest) im Prüfungsstil mit Punkten pro Aufgabe und Lösung mit Punkteverteilung.',
    exam: 'Erstelle eine vollständige Klassenarbeit mit Aufgaben aus den Anforderungsbereichen I, II und III, Erwartungshorizont mit Teilpunkten, Punkteverteilung und Zeitschätzung je Aufgabe.',
    full_lesson: 'Plane auf Grundlage der letzten Stunde(n) und Übergabenotizen eine komplette, direkt einsetzbare nächste Unterrichtsstunde als Verlaufsplan (Phasen mit Zeiten, Sozialformen, Medien, Tafelbild) und lege fest, welches Material die Schüler brauchen.',
    lesson_phase: 'Plane auf Grundlage der letzten Stunde(n) eine gezielte, direkt einsetzbare Stundenphase (z. B. motivierender Einstieg, kooperative Erarbeitung oder Sicherungsübung) als Verlaufsplan und lege fest, welches Material die Schüler brauchen.',
    vocab_list: 'Erstelle eine Lernliste (Vokabelliste mit Lautschrift, deutscher Bedeutung und Beispielsatz bzw. Fachbegriffe mit Erklärung und Beispiel) auf Basis der hinterlegten Buchseiten und Stunden.',
    rule_card: 'Erstelle Merkkarten zum Ausschneiden und Einkleben ins Heft: je Regel eine kompakte Karte mit Regel, Beispielen und Signalwörtern.',
    board: 'Erstelle ein übersichtliches Tafelbild (Ergebnissicherung der Stunde) mit Überschrift, Struktur aus Kästen und Pfeilen und Merksatz.'
  };
  const isMat = isMaterialType(type);

  let contextText = `KURS / KLASSENSTUFE: ${course ? course.name : 'Unbekannt'}\n`;
  contextText += courseProfilePromptText(course, type);
  if (cfg.profile) contextText += `PROFIL DER LEHRKRAFT / SCHULE: ${cfg.profile}\n`;
  contextText += `AUFGABENTYP: ${typeDescriptions[type] || type}\n`;
  if (!isPlan && !isMat) contextText += `PUNKTE UND NOTENFELD: ${withPoints ? 'ja, vergib Punkte pro Aufgabe (Feld "points")' : 'nein, setze "points" bei allen Aufgaben auf 0'}\n`;
  const topic = (document.getElementById('aiTopic')?.value || '').trim();
  if (topic) contextText += `THEMA DES MATERIALS: ${topic}\n`;
  if (custom) contextText += `BESONDERER WUNSCH DER LEHRKRAFT: ${custom}\n`;
  if (opts.extra) contextText += `\n${opts.extra}\n`;
  const targetMinutes = opts.minutes !== undefined ? opts.minutes : getAiDurationMinutes();
  if (isPlan) {
    contextText += lessonPlanContextLines(type, aiPlanVisitSelected(), targetMinutes);
  } else if (isMat) {
    // Vokabelliste, Merkkarten, Tafelbild: keine Bearbeitungsdauer
  } else if (targetMinutes) {
    const pagesLo = Math.max(1, Math.floor(targetMinutes / 20));
    const pagesHi = Math.max(pagesLo, Math.ceil(targetMinutes / 20));
    const pagesText = pagesLo === pagesHi ? `${pagesLo}` : `${pagesLo}–${pagesHi}`;
    contextText += `GEWÜNSCHTE BEARBEITUNGSDAUER: ca. ${targetMinutes} Minuten für eine durchschnittliche Schülerin bzw. einen durchschnittlichen Schüler der Klassenstufe (Richtwert für den Umfang: ca. ${pagesText} A4-Seiten). Diese Vorgabe hat Vorrang vor Zeitangaben im Aufgabentyp.\n`;
  } else {
    contextText += `GEWÜNSCHTE BEARBEITUNGSDAUER: keine Vorgabe, wähle einen für den Aufgabentyp üblichen Umfang.\n`;
  }

  // Lehrplan, Inhaltsverzeichnis, Stoffverteilung und behandelte Themen (curriculum.js)
  contextText += curriculumPromptText(course, type, { examSince: aiExamSince(), exclude: aiExamExcluded() });

  contextText += `\n--- BISHERIGE STUNDEN, LEHRWERKSSEITEN & GEDÄCHTNIS ---\n`;
  if (selectedLessons.length === 0) {
    contextText += `(Keine konkreten Stunden ausgewählt – erstelle ein passendes Material zum Kurs „${course?.name || ''}“.)\n`;
  } else {
    selectedLessons.forEach(les => {
      contextText += `\n[Datum: ${formatGermanDate(les.date)} | Thema: ${les.topic || '–'}]\n`;
      if (les.bookInfo) contextText += `Lehrwerk/Seiten: ${les.bookInfo}\n`;
      if (les.content) contextText += `Stundeninhalt: ${les.content}\n`;
      if (les.handover) contextText += `Übergabe/Wiederholungsbedarf: ${les.handover}\n`;
      if (les.reflection) contextText += `Reflexion der Lehrkraft nach der Stunde: ${les.reflection}\n`;
      (les.attachments || []).forEach(att => {
        contextText += `Hinterlegtes Material (${att.name}):\n${att.text.slice(0, 3500)}\n`;
      });
      (les.generatedMaterials || []).forEach(gm => {
        if (gm.kind === 'lessonplan') { contextText += `Bereits erstellter Verlaufsplan: ${gm.summary || ''}\n`; return; }
        contextText += `Bereits erstelltes KI-Material („${gm.title}“ – bitte sinnvoll darauf aufbauen, nicht 1:1 wiederholen):\n${gm.summary || ''}\n`;
      });
    });
  }

  contextText += crLoosePromptText(selectedLessons);   // Buchseiten und Dateien ohne Stunde (studio.js)

  // Bilder der Lehrkraft (pictures.js): nur Titel, Beschreibung und Nummern, nie das Bild
  contextText += pcPromptText([...selectedLessons, crLoose], type);

  // Notizen „Was lief gut, was ändern?“ aus früheren Stunden zum selben Thema
  const reflections = relatedReflections(courseId, selectedLessons, [custom, topic].filter(Boolean).join(' '));
  if (reflections.length) {
    contextText += `\n--- NOTIZEN DER LEHRKRAFT AUS FRÜHEREN STUNDEN ZUM THEMA (bitte berücksichtigen) ---\n`;
    reflections.forEach(l => { contextText += `[${formatGermanDate(l.date)} | ${l.topic || '–'}] ${l.reflection}\n`; });
  }

  if (isPlan) return { systemInstruction: lessonPlanSystemInstruction(), contextText, course, type, reflections };
  // Vokabelliste, Merkkarten, Tafelbild (materials.js)
  if (isMat) return { systemInstruction: materialSystemInstruction(type), contextText: contextText + materialContextLines(type), course, type, reflections };
  // Kurztest (quicktest.js): Prüfungsstil, bestätigte Inhalte aus dem Buchseiten-Foto
  if (type === EX_TYPE) return { systemInstruction: examSystemInstruction(course), contextText: contextText + examContextLines(course), course, type, reflections };
  if (isQuickTestType(type)) return { systemInstruction: quickTestSystemInstruction(course), contextText: contextText + quickTestContextLines(course), course, type, reflections };

  const systemInstruction = `Du bist ein erfahrener Fachdidaktiker und Schulbuchautor für deutsche Schulen (Schwerpunkt Sekundarstufe I). Du erstellst sofort einsetzbare, fachlich korrekte und altersgerechte Unterrichtsmaterialien.

QUALITÄTSREGELN
- Fachliche Korrektheit hat Vorrang. Erfinde keine Fakten, Zitate oder Quellen. Rechne und prüfe alle Lösungen vor der Ausgabe nach.
- Passe Sprache, Schwierigkeit und Umfang an Jahrgangsstufe, Schulform und Kursart aus dem KLASSENPROFIL an (fehlt es, an die Klassenstufe aus dem Kursnamen). Bei Fremdsprachen: Arbeitsanweisungen und Vokabular auf dem Lernstand der Stufe halten.
- Richte dich nach dem LEHRPLANBEZUG und dem Lehrwerk aus dem Klassenprofil. Berücksichtige den Lernstand der Lerngruppe (z. B. einfache Sprache, kurze Sätze und Worthilfen bei schwachen Lesern oder vielen DaZ-Kindern, mehr Struktur und Teilschritte bei Förderbedarf).
- Bau ausschließlich auf dem auf, was laut Stundenkontext tatsächlich behandelt wurde. Setze nichts voraus, was nicht dort steht. Nutze Wortschatz, Strukturen und Beispiele aus den genannten Buchseiten und Materialien. Greife den Wiederholungsbedarf aus den Übergabenotizen gezielt auf.
- Fehlen wichtige Informationen (z. B. Klassenstufe, Lernziel), triff eine sinnvolle Annahme und nenne sie kurz im Feld "notes".
- Gliedere vom Einfachen zum Komplexen. Mische Aufgabentypen sinnvoll (Reproduktion, Anwendung, Transfer). Bei Klassenarbeiten nach Anforderungsbereichen I–III.
- Formuliere Aufgabenstellungen vollständig, eindeutig und mit Beispiel, wo das Verständnis hilft. Keine vagen Aufträge wie "Übe das Thema".
- Differenzierung: Eine Sternchen-Aufgabe (★) kennzeichnest du im Label.
- Lösungen sind vollständig. Bei Freitext gibst du einen Erwartungshorizont mit den erwarteten Inhalten bzw. Bewertungskriterien an.

UMFANG UND DAUER
- Steht im Kontext eine GEWÜNSCHTE BEARBEITUNGSDAUER, plane die Aufgaben so, dass ihre geschätzten Zeiten zusammen etwa diese Dauer ergeben (Abweichung höchstens 10 %). Schätze realistisch für eine durchschnittliche Schülerin bzw. einen durchschnittlichen Schüler der Klassenstufe und trage die Zeit je Aufgabe in "minutes" ein.
- Längere Materialien gliederst du in nachvollziehbare Teile (z. B. Teil A: Wiederholen, Teil B: Anwenden, Teil C: Transfer), steigerst die Schwierigkeit allmählich und variierst die Aufgabentypen. Fülle nichts mit Wiederholungen oder Leerlauf auf: Jede Aufgabe braucht einen eigenen Lernzweck.
- Ohne Zeitvorgabe wählst du einen für den Aufgabentyp üblichen Umfang.

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt (ohne Markdown-Rahmen) mit den Feldern:
title (Titel), notes (Annahmen, sonst leer), selfCheck (2–4 kurze Ich-kann-Sätze zu den Lernzielen des Blatts) und blocks. Jeder Eintrag in blocks hat: label (z. B. "Aufgabe 1: Lückentext", ohne Punkte), type, level (1 Basis, 2 Standard, 3 Experte; 0 bei info), points (ganze Zahl), minutes (geschätzte Bearbeitungszeit in Minuten, ganze Zahl), html (Aufgabenstellung), lines (ganze Zahl), tip (optionaler Tipp, sonst leer), solutionHtml (Lösung) und optional figure (Grafik, siehe unten).

BEISPIELE (PFLICHT)
- Jede Aufgabe außer info enthält ein vorgelöstes Beispiel, damit klar ist, wie die Aufgabe geht. Das Beispiel ist das erste Teilstück der Aufgabe und bereits gelöst. Markiere die vorgelöste Antwort mit <span class='ws-ex'>…</span>. Es zählt nicht zu den Punkten.
- Lückentext: Die erste Lücke ist ausgefüllt: <span class='blank-inline ws-ex'>went</span>.
- Zuordnung/Verbinden: Nutze figure.kind "matching". Das erste Paar ist das Beispiel, die App zeichnet die Verbindung ein. Kein zusätzliches Tabellenraster im html.
- Ankreuzen: Die erste Frage ist bereits angekreuzt, z. B. <span class='ws-ex'>☒</span> vor der richtigen Antwort, die anderen Kästchen als ☐.
- Rechnen, Umformen, Fehlersuche: Die erste Teilaufgabe ist vollständig vorgerechnet bzw. korrigiert, mit kurzem Rechen- oder Lösungsweg in <span class='ws-ex'>…</span>.
- Schreibaufgabe: Gib einen Beispielsatz oder Satzanfang vor: <p class='ws-ex'>…</p>.

TIPPS DES FUCHSES
- Das Feld "tip" ist ein kurzer, freundlicher Hinweis (höchstens ca. 15 Wörter) aus Sicht eines Fuchs-Maskottchens, z. B. eine Eselsbrücke oder ein Signalwort. Gib höchstens 2–3 Tipps pro Blatt, sonst leer lassen.

NIVEAU
- Ordne jeder Aufgabe ein Niveau zu (level 1–3) und steigere es im Verlauf des Blatts. Schreib das Niveau nicht ins label.

AUFGABENTYPEN (Feld "type")
info = Merkkasten oder Infotext, luecke = Lückentext, zuordnung = Zuordnung/Verbinden, auswahl = Multiple Choice/Ankreuzen, freitext = Schreibaufgabe oder Antwort in Sätzen, fehlersuche = Fehler finden und korrigieren, sonstige = alles andere.

FORMAT UND LAYOUT
- Du machst KEINE Layoutangaben. Das Layout übernimmt die App.
- "lines" (Schreiblinien) bei freitext, fehlersuche und sonstige, sonst 0. Plane großzügig: etwa eine Zeile pro 8 erwartete Wörter plus eine Reservezeile, mindestens 3 und höchstens 14. Schüler schreiben größer als gedruckter Text.
- Lücken im Text schreibst du als <span class='blank-inline'>…</span> und schreibst die richtige Antwort HINEIN, z. B. <span class='blank-inline'>played</span>. Die App blendet sie auf dem Schülerblatt aus und zeigt sie auf dem Lösungsblatt in der Lücke. Für Antworten aus mehr als zwei Wörtern nimm <span class='blank-inline blank-long'>…</span>. Schreib nie Unterstriche (____) als Lücke.
- Kurze Antworten in Listen oder Tabellen bekommen ebenfalls eine Lücke mit der Antwort darin, damit genug Platz zum Schreiben ist.
- Ankreuzen: Kästchen als ☐. Das Kästchen vor jeder richtigen Antwort schreibst du als <span class='ws-mark'>☐</span> (nicht beim vorgelösten Beispiel), die App kreuzt es nur auf dem Lösungsblatt an.
- Lösungen stehen also möglichst direkt im Antwortfeld. solutionHtml enthält dann nur, was nicht in eine Lücke oder ein Kästchen passt. Bei Aufgaben mit Schreiblinien ist solutionHtml die Musterlösung so, wie sie auf den Linien stehen würde (ganze Sätze, ohne Überschrift), bei offenen Aufgaben eine Beispiellösung plus knappe Kriterien.
- Erlaubtes HTML: p, b, i, u, br, ul, ol, li, table, tr, th, td, span. Keine Skripte, keine Styles, keine Bilder und kein SVG im html. Grafiken nur über das Feld "figure". Wiederhole die Aufgabenüberschrift nicht im html, die App druckt das label als Überschrift.
- Punkte: Vergib Punkte pro Aufgabe nur, wenn im Kontext "PUNKTE UND NOTENFELD: ja" steht. Sonst überall 0. Die Gesamtpunktzahl berechnet die App.
- Schreibe keine Namen von Schülerinnen und Schülern in die Materialien.

${getFigurePromptGuide(course)}`;

  return { systemInstruction, contextText, course, type, reflections };
}

function aiSupportsThinkingLevel(model) {
  return /^gemini-4-/.test(model || '');
}

/* Ein Aufruf an die Gemini-API (Key im Header, nicht in der URL) */
async function geminiFetch(apiKey, model, body, timeoutMs = 300000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        signal: controller.signal,
        body: JSON.stringify(body)
      }
    );
    const json = await resp.json().catch(() => ({}));
    return { resp, json };
  } finally {
    clearTimeout(timer);
  }
}

/* Überlastung (429/503): bis zu 4 Wiederholungen mit wachsender Wartezeit, danach einmal Flash als Notlösung */
const AI_RETRY_DELAYS_S = [2, 4, 8, 16];
const AI_FALLBACK_MODEL = 'gemini-3.8-flash';

function isGeminiOverloaded(resp) {
  return resp.status === 429 || resp.status === 503;
}

function aiModelLabel(model) {
  const opt = AI_MODEL_OPTIONS.find(m => m.id === model);
  return opt ? opt.label.replace(/\s*\(.*\)\s*$/, '') : model;
}

async function geminiFetchWithRetry(apiKey, model, body, timeoutMs, onStatus) {
  let result = await geminiFetch(apiKey, model, body, timeoutMs);
  for (let i = 0; i < AI_RETRY_DELAYS_S.length && isGeminiOverloaded(result.resp); i++) {
    const sec = AI_RETRY_DELAYS_S[i];
    if (onStatus) onStatus(`⏳ Server ausgelastet, neuer Versuch in ${sec} s… (Versuch ${i + 2} von ${AI_RETRY_DELAYS_S.length + 1})`);
    await new Promise(r => setTimeout(r, sec * 1000));
    result = await geminiFetch(apiKey, model, body, timeoutMs);
  }
  return result;
}

/* buildBody(advanced, model) baut den Request; liefert { resp, json, usedFallback, model } */
async function geminiGenerate(apiKey, model, buildBody, timeoutMs, onStatus) {
  const attempt = async (m, withRetry) => {
    const send = (body) => withRetry
      ? geminiFetchWithRetry(apiKey, m, body, timeoutMs, onStatus)
      : geminiFetch(apiKey, m, body, timeoutMs);
    let r = await send(buildBody(true, m));
    // Falls Schema oder Denktiefe-Feld abgelehnt werden: einmal ohne Zusatzoptionen erneut versuchen
    if (!r.resp.ok && r.resp.status === 400) {
      console.warn('Gemini 400 mit Zusatzoptionen, Wiederholung ohne:', r.json.error?.message);
      r = await send(buildBody(false, m));
    }
    return r;
  };

  const r = await attempt(model, true);
  if (isGeminiOverloaded(r.resp) && !/flash/i.test(model)) {
    if (onStatus) onStatus(`⚠️ ${aiModelLabel(model)} ist weiterhin ausgelastet. Letzter Versuch mit dem einfacheren Modell ${aiModelLabel(AI_FALLBACK_MODEL)}…`);
    const fb = await attempt(AI_FALLBACK_MODEL, false);
    return { ...fb, usedFallback: true, model: AI_FALLBACK_MODEL };
  }
  return { ...r, usedFallback: false, model };
}

/* Nimmt nur die Antworttexte, keine Denk-Teile */
function geminiAnswerText(json) {
  if (json.promptFeedback?.blockReason) {
    throw new Error('Anfrage von Gemini blockiert: ' + json.promptFeedback.blockReason);
  }
  const cand = json.candidates?.[0];
  if (!cand) throw new Error('Keine Antwort von Gemini erhalten.');
  if (cand.finishReason === 'MAX_TOKENS') {
    throw new Error('Die Antwort wurde abgeschnitten. Bitte Denktiefe verringern oder weniger Stunden als Kontext wählen.');
  }
  const parts = cand.content?.parts || [];
  return parts.filter(p => !p.thought && typeof p.text === 'string').map(p => p.text).join('');
}

/* ---------- Claude (Anthropic Messages API) ----------
   Direkter Aufruf aus dem Browser mit dem eigenen Schlüssel der Lehrkraft (nur lokal gespeichert).
   Gestreamt, damit lange Antworten bei hoher Denktiefe nicht in eine Zeitüberschreitung laufen. */
const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_API_VERSION = '2026-10-21';
const ANTHROPIC_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const ANTHROPIC_MAX_TOKENS = 64000;
const ANTHROPIC_IDLE_TIMEOUT_MS = 120000;   // Abbruch, wenn so lange gar nichts mehr ankommt

/* Strukturierte Ausgaben verlangen additionalProperties:false an jedem Objekt */
function claudeJsonSchema(schema) {
  if (Array.isArray(schema)) return schema.map(claudeJsonSchema);
  if (!schema || typeof schema !== 'object') return schema;
  const out = {};
  Object.keys(schema).forEach(k => { out[k] = claudeJsonSchema(schema[k]); });
  if (out.type === 'object') out.additionalProperties = false;
  return out;
}

function isClaudeOverloaded(status) {
  return status === 429 || status === 500 || status === 503 || status === 529;
}

/* Ein gestreamter Aufruf; liefert { status, ok, error, stopReason, stopDetails, text } */
async function claudeStream(apiKey, body, timeoutMs, onProgress) {
  const controller = new AbortController();
  let idleTimer = null;
  const bumpIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => controller.abort(), ANTHROPIC_IDLE_TIMEOUT_MS);
  };
  const hardTimer = setTimeout(() => controller.abort(), timeoutMs);
  bumpIdle();
  const tp = apiKey === 'tp';
  let url = ANTHROPIC_API_URL, headers, payload;
  if (tp) {
    // KI von Teacher’s Pet: derselbe Auftrag geht an den Server (supabase/functions/ai), angemeldet mit dem Cloud-Konto
    const req = await tpAiRequest();
    url = req.url;
    headers = { ...req.headers, 'anthropic-version': ANTHROPIC_API_VERSION };
    payload = { job: tpAiJobId(), want: tpWantSonnet() ? 'sonnet' : undefined, kind: tpAiJobKind(), body: { ...body, stream: true } };
  } else {
    headers = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': ANTHROPIC_API_VERSION,
      // Nötig für Aufrufe direkt aus dem Browser (CORS); der Schlüssel gehört der Lehrkraft selbst
      'anthropic-dangerous-direct-browser-access': 'true'
    };
    if (body.fallbacks) headers['anthropic-beta'] = ANTHROPIC_FALLBACK_BETA;
    payload = { ...body, stream: true };
  }
  try {
    const resp = await fetch(url, {
      method: 'POST', headers, signal: controller.signal, body: JSON.stringify(payload)
    });
    if (tp) tpAiNoteUsage(resp);
    if (!resp.ok || !resp.body) {
      const json = await resp.json().catch(() => ({}));
      return { status: resp.status, ok: false, tp, error: json.error?.message || `API-Fehler (${resp.status})` };
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    const blocks = [];
    let buffer = '', stopReason = null, stopDetails = null, streamError = null, lastReport = 0;
    const report = (force) => {
      if (!onProgress) return;
      const now = Date.now();
      if (!force && now - lastReport < 400) return;
      lastReport = now;
      const chars = blocks.reduce((n, b) => n + (b && b.type === 'text' ? b.text.length : 0), 0);
      const last = blocks[blocks.length - 1];
      onProgress(chars ? `✍️ Claude schreibt… (${chars.toLocaleString('de-DE')} Zeichen)`
        : (last && last.type === 'thinking' ? '🧠 Claude denkt nach…' : '⏳ Claude liest den Kontext…'));
    };
    const handle = (data) => {
      switch (data.type) {
        case 'content_block_start':
          blocks[data.index] = { type: data.content_block?.type, text: data.content_block?.text || '' };
          report(true);
          break;
        case 'content_block_delta':
          if (data.delta?.type === 'text_delta' && blocks[data.index]) {
            blocks[data.index].text += data.delta.text;
            report(false);
          }
          break;
        case 'message_delta':
          if (data.delta?.stop_reason) stopReason = data.delta.stop_reason;
          if (data.delta?.stop_details) stopDetails = data.delta.stop_details;
          break;
        case 'error':
          streamError = data.error || { message: 'Unbekannter Fehler im Datenstrom' };
          break;
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bumpIdle();
      buffer += decoder.decode(value, { stream: true });
      let sep;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const evt = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const dataLine = evt.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
        if (!dataLine) continue;
        try { handle(JSON.parse(dataLine)); } catch (e) { /* unvollständige Zeile ignorieren */ }
      }
    }
    if (streamError) {
      const status = streamError.type === 'overloaded_error' ? 529 : (streamError.type === 'rate_limit_error' ? 429 : 500);
      return { status, ok: false, error: streamError.message };
    }
    // Strom ohne Abschluss (Verbindung oder Server hat abgebrochen): sonst käme nur ein abgeschnittenes, ungültiges JSON an
    if (!stopReason) return { status: 500, ok: false, error: 'Die Antwort der KI brach unterwegs ab. Bitte erneut versuchen.' };
    const text = blocks.filter(b => b && b.type === 'text').map(b => b.text).join('');
    return { status: 200, ok: true, stopReason, stopDetails, text };
  } finally {
    clearTimeout(idleTimer);
    clearTimeout(hardTimer);
  }
}

/* Wie geminiGenerate: Wiederholung bei Überlastung, bei 400 einmal ohne Zusatzoptionen */
async function claudeGenerate(apiKey, buildBody, timeoutMs, onStatus, onProgress) {
  const sendWithRetry = async (body) => {
    let r = await claudeStream(apiKey, body, timeoutMs, onProgress);
    for (let i = 0; i < AI_RETRY_DELAYS_S.length && !r.ok && isClaudeOverloaded(r.status); i++) {
      const sec = AI_RETRY_DELAYS_S[i];
      if (onStatus) onStatus(`⏳ Claude ist ausgelastet, neuer Versuch in ${sec} s… (Versuch ${i + 2} von ${AI_RETRY_DELAYS_S.length + 1})`);
      await new Promise(res => setTimeout(res, sec * 1000));
      r = await claudeStream(apiKey, body, timeoutMs, onProgress);
    }
    return r;
  };
  let r = await sendWithRetry(buildBody(true));
  if (!r.ok && r.status === 400) {
    console.warn('Claude 400 mit Zusatzoptionen, Wiederholung ohne:', r.error);
    const retry = await sendWithRetry(buildBody(false));
    // Fehlermeldung des ersten Versuchs behalten, falls es ohne Zusatzoptionen genauso scheitert
    r = retry.ok || retry.status !== 400 ? retry : r;
  }
  return r;
}

function claudeAnswerText(r) {
  if (!r.ok && r.tp) {
    if (r.status === 401) throw new Error('Die Anmeldung ist abgelaufen. Bitte in der Cloud neu anmelden und dann erneut starten.');
    throw new Error(r.error || `KI-Fehler (${r.status})`);
  }
  if (!r.ok) {
    if (r.status === 401) throw new Error('Der Claude API-Schlüssel ist ungültig. Bitte in den KI-Einstellungen prüfen.');
    if (r.status === 402 || /credit balance/i.test(r.error || '')) throw new Error('Das Guthaben im Claude-Konto ist aufgebraucht. Bitte auf platform.claude.com aufladen.');
    throw new Error(r.error || `API-Fehler (${r.status})`);
  }
  if (r.stopReason === 'refusal') {
    throw new Error('Claude hat diese Anfrage abgelehnt' + (r.stopDetails?.explanation ? `: ${r.stopDetails.explanation}` : '.') + ' Bitte den Auftrag umformulieren.');
  }
  if (r.stopReason === 'max_tokens') {
    throw new Error('Die Antwort wurde abgeschnitten. Bitte Denktiefe verringern oder weniger Stunden als Kontext wählen.');
  }
  return r.text;
}

/* ---------- Gemeinsamer Einstieg für beide Anbieter ----------
   opts: { cfg, model, system, userText, imageBase64 (JPEG) bzw. images (Liste JPEG-Base64, z. B. mehrere Buchseiten),
           schema, effort, timeoutMs, onStatus, onProgress }
   liefert { text, usedFallback } */
/* ---------- Gemeinsame Bausteine für KI-Aufträge ----------
   aiPrepare: Konfiguration + Modell, fragt nach dem Schlüssel, wenn er fehlt.
   aiTimeoutMs: Wartezeit je Auftragsart [Claude, Gemini]; Claude streamt und darf länger laufen.
   aiErrorText / aiFallbackNote: einheitliche Meldungen in der Statuszeile. */
const AI_TIMEOUTS = {
  sheet: [900000, 300000],      // Arbeitsblatt, Kurztest, Klassenarbeit, Verlaufsplan, Fassungen
  material: [600000, 300000],   // Vokabelliste, Merkkarten, Tafelbild
  figure: [600000, 180000],     // eine Grafik neu
  read: [400000, 240000],       // Lehrplan, Inhaltsverzeichnis, Vorgaben auslesen bzw. vorschlagen
  quick: [300000, 180000]       // Buchseiten-Foto, Vokabeln ergänzen
};

function aiPrepare() {
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  return ensureAiKey(aiCfg, model) ? { aiCfg, model } : null;
}

function aiTimeoutMs(model, kind) {
  const t = AI_TIMEOUTS[kind] || AI_TIMEOUTS.sheet;
  return aiIsClaude(model) ? t[0] : t[1];
}

function aiErrorText(err, long = false) {
  fbLogError('KI', (err && err.message) || err);   // für „Problem melden“ (feedback.js), ohne Inhalte
  if (err && err.name === 'AbortError') {
    return long ? 'Zeitüberschreitung, die KI hat zu lange nicht geantwortet. Bitte erneut versuchen oder die Denktiefe senken.'
      : 'Zeitüberschreitung, bitte erneut versuchen.';
  }
  // Verbindung abgebrochen: Safari meldet „Load failed“, Chrome „Failed to fetch“, Firefox „NetworkError …“
  if (err && err.name === 'TypeError' && /load failed|failed to fetch|networkerror|network connection/i.test(err.message || '')) {
    return long ? 'Keine Verbindung zur KI: Die Anfrage ist unterwegs abgebrochen (Internet weg oder Server überlastet). Es wurde nichts gespeichert, bitte erneut versuchen.'
      : 'Keine Verbindung zur KI, bitte erneut versuchen.';
  }
  return (err && err.message) || String(err);
}

function aiFallbackNote(usedFallback, read = false) {
  if (!usedFallback) return '';
  return read ? `⚠️ Mit dem einfacheren Modell ${aiModelLabel(AI_FALLBACK_MODEL)} ausgelesen, bitte besonders genau prüfen. `
    : `⚠️ Notlösung mit ${aiModelLabel(AI_FALLBACK_MODEL)}, bitte genau prüfen. `;
}

/* Bei JSON-Antworten beendet ein gerades Anführungszeichen " im Text das Feld: Das Modell schreibt dann im nächsten Feld weiter
   (Inhalte rutschen in falsche Spalten, Felder bleiben leer). Deshalb gilt für jede Antwort mit Schema diese feste Regel. */
const AI_JSON_QUOTE_RULE = '\n\nANFÜHRUNGSZEICHEN: Verwende in allen Texten der Antwort nie das gerade Zeichen ". Für wörtliche Rede, Impulse, Zitate und Begriffe nimm »…« bzw. ‹…›, auch in englischen oder anderen fremdsprachigen Texten.';

async function aiGenerate(opts) {
  const { cfg, model, imageBase64, schema, effort, timeoutMs, onStatus, onProgress } = opts;
  if (!ensurePrivacyAck()) throw new Error('Bitte zuerst den Datenschutzhinweis lesen und mit „Verstanden“ bestätigen, dann erneut starten.');
  // Datenschutz: Schülernamen vor dem Senden durch Kürzel ersetzen, in der Antwort lokal wieder einsetzen (privacy.js)
  const { system, userText, tokens } = privacyPrepareRequest(opts.system && schema ? opts.system + AI_JSON_QUOTE_RULE : opts.system, opts.userText);
  const restore = (text) => privacyRestore(text, tokens, !!schema);
  const apiKey = aiKeyFor(cfg, model);
  const images = Array.isArray(opts.images) && opts.images.length ? opts.images : (imageBase64 ? [imageBase64] : []);

  if (aiIsClaude(model)) {
    const buildBody = (advanced) => {
      const content = [];
      // Mehrere Bilder: jeweils mit kurzer Beschriftung davor, damit die KI sie auseinanderhält
      images.forEach((data, i) => {
        if (images.length > 1) content.push({ type: 'text', text: `Foto ${i + 1}:` });
        content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } });
      });
      content.push({ type: 'text', text: userText });
      const body = {
        model,
        max_tokens: ANTHROPIC_MAX_TOKENS,
        messages: [{ role: 'user', content }],
        // Denken bleibt adaptiv (Standard); die Denktiefe steuert effort
        output_config: { effort: effort || 'medium' }
      };
      // Systemanweisung ist lang und bei Arbeitsblatt + Grafik-Nachbesserung gleich: zwischenspeichern spart Kosten
      if (system) body.system = [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];
      if (advanced) {
        if (schema) body.output_config.format = { type: 'json_schema', schema: claudeJsonSchema(schema) };
        body.fallbacks = 'default';   // bei einer Ablehnung serverseitig auf ein Ersatzmodell ausweichen
      }
      return body;
    };
    const r = await claudeGenerate(apiKey, buildBody, timeoutMs, onStatus, onProgress);
    draftArm();   // KI-Ergebnis im Editor → Entwurf sichern (drafts.js)
    return { text: restore(claudeAnswerText(r)), usedFallback: false };
  }

  const buildBody = (advanced, m) => {
    const parts = [{ text: userText }];
    images.forEach((data, i) => {
      if (images.length > 1) parts.push({ text: `Foto ${i + 1}:` });
      parts.push({ inline_data: { mime_type: 'image/jpeg', data } });
    });
    const body = { contents: [{ role: 'user', parts }] };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    // Hinweis: temperature/top_p/top_k werden bei Gemini 4 nicht gesetzt (Server ignoriert sie bzw. meldet Fehler).
    const generationConfig = schema ? { responseMimeType: 'application/json' } : {};
    if (advanced) {
      if (schema) generationConfig.responseJsonSchema = schema;
      if (aiSupportsThinkingLevel(m)) generationConfig.thinkingConfig = { thinkingLevel: effort || 'high' };
    }
    if (Object.keys(generationConfig).length) body.generationConfig = generationConfig;
    return body;
  };
  const { resp, json, usedFallback } = await geminiGenerate(apiKey, model, buildBody, timeoutMs, onStatus);
  if (!resp.ok) throw new Error(json.error?.message || `API-Fehler (${resp.status})`);
  draftArm();   // drafts.js
  return { text: restore(geminiAnswerText(json)), usedFallback };
}

function parseAiJson(rawText) {
  const cleaned = String(rawText || '').replace(/^\s*```json\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch (e) {
    throw new Error('Die Antwort war kein gültiges JSON. Bitte erneut versuchen.');
  }
}

/* ---------- Mindestprüfung: zu dünne Blätter einmal neu erstellen ---------- */

const AI_THIN_SHARE = 0.5;   // unter der Hälfte der gewünschten Zeit bzw. Punkte gilt ein Blatt als zu dünn

function aiSheetSize(parsed) {
  const blocks = Array.isArray(parsed && parsed.blocks) ? parsed.blocks : [];
  const tasks = blocks.filter(b => b && b.type !== 'info' && (String(b.html || '').trim() || b.figure));
  const sum = (key) => tasks.reduce((a, b) => a + (Number(b[key]) > 0 ? Number(b[key]) : 0), 0);
  return { tasks, points: sum('points'), minutes: sum('minutes'), allTimed: tasks.every(b => Number(b.minutes) > 0) };
}

/* Was fehlt dem Blatt? Leerer Text = in Ordnung. goal: { kind: 'sheet'|'test'|'exam', minutes (0 = keine Vorgabe), pointsMin } */
function aiThinProblem(parsed, goal) {
  const s = aiSheetSize(parsed);
  if (!s.tasks.length) return 'keine Aufgaben';
  const graded = goal.kind !== 'sheet';
  if (graded && !s.points) return 'keine Punkte';
  if (graded && goal.pointsMin && s.points < goal.pointsMin * AI_THIN_SHARE) return `nur ${s.points} statt mindestens ${goal.pointsMin} Punkte`;
  if (goal.minutes && s.allTimed && s.minutes < goal.minutes * AI_THIN_SHARE) return `nur etwa ${s.minutes} von ${goal.minutes} Minuten gefüllt`;
  // Eine einzelne Schreibaufgabe darf ein Blatt füllen, ein einzelner Lückentext nicht
  if (!graded && goal.minutes >= 20 && s.tasks.length === 1 && s.tasks[0].type !== 'freitext') return 'nur eine Aufgabe';
  return '';
}

/* KI-Auftrag mit Mindestprüfung: ist das Ergebnis zu dünn, genau ein zweiter Versuch (gleicher Auftrag, zählt beim
   eigenen Server nicht doppelt). Scheitert er oder wird er nicht besser, bleibt das erste Ergebnis mit Hinweis. */
async function aiGenerateChecked(opts, goal) {
  const first = await aiGenerate(opts);
  const parsed = parseAiJson(first.text);
  const problem = aiThinProblem(parsed, goal);
  if (!problem) return { parsed, usedFallback: first.usedFallback, thinNote: '' };
  if (opts.onStatus) opts.onStatus(`⏳ Der erste Entwurf war zu dünn (${problem}). Die KI erstellt ihn einmal neu…`);
  const keep = (why) => ({ parsed, usedFallback: first.usedFallback, thinNote: `⚠️ Wenig Inhalt: ${problem}. ${why} Bitte prüfen oder mit genauerem Wunsch neu erstellen. ` });
  let second, parsed2;
  try {
    // fester Text, deshalb in der Systemanweisung (Nutzertext läuft durch den Namensfilter)
    second = await aiGenerate({ ...opts, system: `${opts.system}\n\nWICHTIG: Ein erster Entwurf war zu dünn (${problem}). Erstelle das Material vollständig neu mit genügend echten Aufgaben, die zur vorgegebenen Zeit und Punktzahl passen. Ein Infokasten zählt nicht als Aufgabe. Nur wenn die Lehrkraft ausdrücklich weniger wünscht, bleibt es bei weniger.` });
    parsed2 = parseAiJson(second.text);
  } catch (e) {
    console.warn('Zweiter Versuch fehlgeschlagen:', e);
    return keep('Ein zweiter Versuch ist fehlgeschlagen.');
  }
  const problem2 = aiThinProblem(parsed2, goal);
  if (!problem2) return { parsed: parsed2, usedFallback: second.usedFallback, thinNote: '' };
  const a = aiSheetSize(parsed), b = aiSheetSize(parsed2);
  const better = b.tasks.length && (goal.kind === 'sheet' ? b.minutes > a.minutes || b.tasks.length > a.tasks.length : b.points > a.points);
  if (!better) return keep('Ein zweiter Versuch war nicht besser.');
  return { parsed: parsed2, usedFallback: second.usedFallback, thinNote: `⚠️ Wenig Inhalt, auch nach einem zweiten Versuch: ${problem2}. Bitte prüfen oder mit genauerem Wunsch neu erstellen. ` };
}

async function runAiGeneration() {
  // Komplette Stunde / Stundenphase: eigene Lehreransicht (lessonplan.js)
  if (isLessonPlanType(document.getElementById('aiPresetType').value)) return runLessonPlanGeneration();
  // Kurztest / HÜ: eigener Ablauf mit Prüfungslayout (quicktest.js)
  if (isQuickTestType(document.getElementById('aiPresetType').value)) return runQuickTestGeneration();
  // Vokabelliste, Merkkarten, Tafelbild: eigene Darstellung (materials.js)
  if (isMaterialType(document.getElementById('aiPresetType').value)) return runMaterialGeneration(document.getElementById('aiPresetType').value);
  if (activeLessonPlan && !closeLessonPlan()) return;
  if (!closeQuickTest() || !closeWsVersions()) return;
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  const effort = currentAiThinking(aiCfg, model);
  draftNewSession({ ai: true });   // das neue Blatt wird automatisch als Entwurf gesichert (drafts.js)

  const btn = document.getElementById('aiGenerateBtn');
  const status = document.getElementById('aiStatusBanner');
  btn.disabled = true;
  status.style.display = 'block';
  status.textContent = `⏳ ${aiModelLabel(model)} wertet deine Stunden, Buchseiten und Materialien aus und baut das Arbeitsblatt...`;
  const setStatus = (msg) => { status.textContent = msg; };

  const { systemInstruction, contextText, course, type } = buildAiPromptPayload();

  try {
    const { parsed, usedFallback, thinNote } = await aiGenerateChecked({
      cfg: aiCfg, model, system: systemInstruction, userText: contextText, schema: AI_WORKSHEET_SCHEMA,
      effort, timeoutMs: aiTimeoutMs(model, 'sheet'), onStatus: setStatus, onProgress: setStatus
    }, { kind: 'sheet', minutes: getAiDurationMinutes() });
    await ensureFigureAssets((parsed.blocks || []).map(b => b && b.figure && b.figure.kind));
    const picNote = pcEnsureUsed(parsed);
    const { totalMinutes } = renderGeneratedSheetInEditor(parsed, course, type);
    draftAiFinished(true);   // erst jetzt gibt es ein Ergebnis, das gesichert wird (drafts.js)
    const repair = await repairProblemFigures(aiCfg, model, effort, systemInstruction, setStatus);

    const pages = estimateWorksheetPages();
    const target = getAiDurationMinutes();
    let info = `✅ Fertig! Umfang: ca. ${formatPages(pages.student)} A4-Seite(n) als Schülerblatt, ca. ${formatPages(pages.withSolutions)} mit Lösungen.`;
    if (totalMinutes > 0) info += ` Geschätzte Bearbeitungszeit: ca. ${totalMinutes} Min.` + (target ? ` (Ziel: ${target} Min.).` : '');
    const note = parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : '';
    const fallbackNote = usedFallback
      ? `⚠️ Notlösung: ${aiModelLabel(model)} war ausgelastet, dieses Blatt wurde mit dem einfacheren Modell ${aiModelLabel(AI_FALLBACK_MODEL)} erstellt – bitte genau prüfen oder später erneut generieren. `
      : '';
    const repairNote = repair.tried ? ` Grafiken automatisch nachgebessert: ${repair.fixed} von ${repair.tried}.` : '';
    status.textContent = thinNote + fallbackNote + info + picNote + repairNote + ' Du kannst jetzt direkt im Blatt klicken und alles anpassen.' + note;
  } catch (err) {
    const msg = aiErrorText(err, true);
    status.textContent = '❌ Fehler: ' + msg;
    draftAiFinished(false);   // nichts speichern, zurück zum Auftrag (drafts.js)
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Grafiken mit der KI nachbessern oder neu erstellen ---------- */

function brokenAiFigure(raw) {
  if (!raw || typeof raw !== 'object' || raw.kind === 'picture') return null;
  return { kind: 'broken', size: 'medium', caption: '', spec: {}, raw: { kind: String(raw.kind || ''), specJson: String(raw.specJson || '').slice(0, 20000) } };
}

/* Text der Aufgabe ohne Bedienelemente und Grafikbeschriftungen */
function worksheetBlockText(block) {
  const clone = wsStripAnswers(block.querySelector('.ws-block-body').cloneNode(true));
  clone.querySelectorAll('figure, .no-print').forEach(el => el.remove());
  return clone.innerText.replace(/\s+/g, ' ').trim().slice(0, 1500);
}

/* tasks: [{ el, problem, wish }] → ersetzt die Grafiken; liefert Anzahl erfolgreich ersetzter */
async function aiRewriteFigures(aiCfg, model, effort, systemInstruction, tasks, onStatus) {
  const items = tasks.map((t, i) => {
    const data = readFigureData(t.el) || {};
    const block = t.el.closest('.ws-block');
    return {
      index: i,
      aufgabe: block ? (block.querySelector('.ws-task-head strong')?.textContent || '') + ': ' + worksheetBlockText(block) : '',
      bisherigeGrafik: data.kind === 'broken' ? data.raw : { kind: data.kind, size: data.size, caption: data.caption, specJson: JSON.stringify(data.spec) },
      problem: t.problem || '',
      wunsch: t.wish || ''
    };
  });
  const schema = {
    type: 'object',
    properties: {
      figures: {
        type: 'array',
        items: { type: 'object', properties: { index: { type: 'integer' }, figure: AI_FIGURE_SCHEMA }, required: ['index', 'figure'] }
      }
    },
    required: ['figures']
  };
  const prompt = `Überarbeite die folgenden Grafiken eines Arbeitsblatts. Behebe die genannten Probleme bzw. setze den Wunsch der Lehrkraft um. Halte dich exakt an die Datenformate aus den Regeln (Abschnitt GRAFIKEN). Wähle einen anderen kind, wenn der bisherige nicht passt. Antworte als JSON {"figures":[{"index":…,"figure":{kind,size,caption,specJson}}]}.\n\n${JSON.stringify(items, null, 1)}`;
  const { text } = await aiGenerate({
    cfg: aiCfg, model, system: systemInstruction, userText: prompt, schema,
    effort, timeoutMs: aiTimeoutMs(model, 'figure'), onStatus
  });
  const parsed = parseAiJson(text);
  const results = Array.isArray(parsed.figures) ? parsed.figures : [];
  await ensureFigureAssets(results.map(r => r && r.figure && r.figure.kind));
  let fixed = 0;
  results.forEach(r => {
    const t = tasks[Number(r.index)];
    const fig = r && normalizeAiFigure(r.figure);
    if (!t || !fig) return;
    t.el.dataset.figure = JSON.stringify(fig);
    renderFigureInto(t.el);
    refreshFigureWarnings(t.el.parentElement);
    if (!t.el.classList.contains('ws-figure-error') && !t.el.querySelector('.ws-figure-warn')) fixed++;
  });
  return fixed;
}

/* Nach dem Generieren: Grafiken mit Fehlern oder Layoutwarnungen einmal von der KI nachbessern lassen */
async function repairProblemFigures(aiCfg, model, effort, systemInstruction, onStatus) {
  const tasks = [];
  document.querySelectorAll('#wsBlocksContainer figure.ws-figure').forEach(el => {
    if (el.classList.contains('ws-figure-loading') || readFigureData(el)?.kind === 'picture') return;
    const err = el.querySelector('.ws-figure-errmsg');
    const warn = el.querySelector('.ws-figure-warn');
    if (el.classList.contains('ws-figure-error') || err || warn) {
      tasks.push({ el, problem: (err || warn || el).textContent.replace(/^⚠️\s*/, '').slice(0, 300) });
    }
  });
  if (!tasks.length) return { tried: 0, fixed: 0 };
  if (onStatus) onStatus(`🛠️ ${tasks.length} Grafik(en) mit Problemen – die KI bessert sie nach…`);
  try {
    const fixed = await aiRewriteFigures(aiCfg, model, effort, systemInstruction, tasks, onStatus);
    return { tried: tasks.length, fixed };
  } catch (e) {
    console.warn('Nachbesserung fehlgeschlagen:', e);
    return { tried: tasks.length, fixed: 0 };
  }
}

/* Knopf „🔄 KI" an einer Grafik */
async function regenerateFigureWithAi(btn) {
  const el = btn.closest('figure.ws-figure');
  const ai = aiPrepare();
  if (!ai) return;
  const { aiCfg, model } = ai;
  const wish = prompt('Was soll an der Grafik anders werden?\n(z. B. „mehr Lücken", „als Karte statt Schaubild", „Werte von 2023") – leer lassen für eine neue Variante');
  if (wish === null) return;
  const { systemInstruction } = buildAiPromptPayload();
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '⏳';
  try {
    const n = await aiRewriteFigures(aiCfg, model, currentAiThinking(aiCfg, model), systemInstruction,
      [{ el, wish: wish.trim() || 'Erstelle eine neue, gut passende Variante dieser Grafik.' }], null);
    showToast(n ? 'Grafik aktualisiert.' : 'Die KI hat keine verwendbare Grafik geliefert – bitte erneut versuchen.');
  } catch (e) {
    showToast('Fehler: ' + (e.message || e));
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

/* Entfernt Skripte, Event-Handler und Styles aus KI-HTML (template-HTML ist inert, es wird nichts ausgeführt) */
function sanitizeAiHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html ?? '');
  tpl.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,img,svg').forEach(el => el.remove());
  tpl.content.querySelectorAll('*').forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || /^\s*javascript:/i.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    });
  });
  return tpl.innerHTML;
}
