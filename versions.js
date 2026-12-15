/* =========================================================
   FASSUNGEN EINES ARBEITSBLATTS (KI-Differenzierung)
   Das Original bleibt unverändert. Weitere Fassungen (leichter, schwerer, einfache Sprache)
   hängen als Reiter daran: gleiche Aufgaben mit gleichen Nummern, gleiche Niveau-Sterne und Punkte,
   auf dem Blatt nur ein dezentes Symbol im Kopf (●, ●●, ●●●, ▲ …) statt „leicht“ oder „schwer“.
   Gespeichert wird alles in einem Eintrag: html = Original, versions = die weiteren Fassungen.
   Die KI bekommt nur die Aufgaben des Originals (Nutzertext, gefiltert), nie Namen oder Noten.
   ========================================================= */

const WV_KINDS = {
  easy: {
    label: 'Leichter', symbol: '●',
    desc: 'Gleiche Aufgaben mit mehr Hilfen: Wortbank, Satzanfänge, Teilschritte, ein Beispiel mehr, etwas weniger Items.',
    prompt: `ART DER FASSUNG: LEICHTER (für Lernende, die mehr Unterstützung brauchen)
- Gleiche Lernziele und gleiche Aufgaben, aber mit mehr Hilfen: Wortbank oder Auswahlmöglichkeiten statt freier Antworten, Satzanfänge, kleinere Teilschritte, Merkhilfen oder Formeln direkt an der Aufgabe, bei Bedarf ein zweites vorgelöstes Beispiel.
- Kürzere Texte und etwas weniger Items je Aufgabe (etwa zwei Drittel), dafür mehr Platz zum Schreiben.
- Kurze, eindeutige Arbeitsanweisungen.
- Bis zu 4 Tipps des Fuchses.`
  },
  hard: {
    label: 'Schwerer', symbol: '●●●',
    desc: 'Gleiche Aufgaben ohne Hilfen, offener gestellt, mit Begründen, Vergleichen und Übertragen.',
    prompt: `ART DER FASSUNG: SCHWERER (für schnellere oder leistungsstärkere Lernende)
- Gleiche Aufgaben und Inhalte, aber anspruchsvoller: weniger Hilfen (keine Wortbank, keine Satzanfänge), offenere Fragen, mehr Begründen, Vergleichen und Übertragen auf neue Beispiele. Bei Bedarf eine Teilaufgabe zum Weiterdenken innerhalb derselben Aufgabe.
- Ein vorgelöstes Beispiel bleibt, damit das Format klar ist.
- Höchstens 2 Tipps des Fuchses.`
  },
  simple: {
    label: 'Einfache Sprache', symbol: '▲',
    desc: 'Gleicher Inhalt, gleiches Niveau, nur sprachlich entlastet: kurze Sätze, bekannte Wörter, Fachwörter erklärt.',
    prompt: `ART DER FASSUNG: EINFACHE SPRACHE (gleiches Niveau, sprachlich entlastet, z. B. für Kinder mit Deutsch als Zweitsprache oder schwache Leser)
- Gleiche Aufgaben, gleiche Items und gleiche Anforderungen wie im Original. Vereinfache nur die Sprache.
- Kurze Hauptsätze, ein Gedanke pro Satz, bekannte Wörter, Aktiv statt Passiv, keine Schachtelsätze.
- Fachwörter bleiben stehen und bekommen eine kurze Erklärung in Klammern oder eine kleine Wortliste in der Aufgabe.
- Mehrere Arbeitsschritte als nummerierte Liste.
- Fremdsprachen: Die Inhalte in der Zielsprache bleiben gleich, vereinfache nur die Arbeitsanweisungen.`
  }
};
const WV_SYMBOLS = ['●', '●●', '●●●', '▲', '■', '◆', ''];
const WV_ORIG_SYMBOL = '●●';

/* { versions: [{ key, kind, label, symbol, html }], current, savedTo: { lessonId, matId } | null }
   versions[0] ist immer das Original (key 'O'). */
let wsVersions = null;
let wvLoadedFrom = null;   // zuletzt geöffnetes gespeichertes Arbeitsblatt (für die Verknüpfung beim Speichern)
let wvChosenKind = 'easy';

function wvActive() { return !!(wsVersions && wsVersions.versions.length > 1); }
function wvVersion(key) { return wsVersions ? wsVersions.versions.find(v => v.key === key) : null; }

function wvStoreCurrent() {
  const v = wsVersions && wvVersion(wsVersions.current);
  if (v) v.html = document.getElementById('printArea').innerHTML;
}

/* Nur für normale Arbeitsblätter: nicht im Kurztest, in der Klassenarbeit, im Verlaufsplan oder bei Vokabelliste/Merkkarten/Tafelbild */
function wvBlockedReason() {
  const modal = document.getElementById('aiAssistantModal');
  if (activeQuickTest || isQuickTestSheet()) return 'Für Kurztests und Klassenarbeiten gibt es oben die Gruppen, die Nachschreibe-Version und die Förderfassungen.';
  if (activeLessonPlan) return 'Im Verlaufsplan geht das noch nicht. Öffne das Material dafür einzeln.';
  if (modal.classList.contains('mat-cards') || modal.classList.contains('mat-board')) return 'Fassungen gibt es nur für Arbeitsblätter.';
  if (document.querySelector('#wsBlocksContainer .ws-vocab-block')) return 'Fassungen gibt es nur für Arbeitsblätter, nicht für Vokabellisten.';
  if (!wvTaskBlocks(document.getElementById('printArea')).length) return 'Das Blatt hat noch keine Aufgaben.';
  return '';
}

/* Aufgaben (ohne Merkkasten, Selbstcheck und Schluss-Fuchs) in Reihenfolge */
function wvTaskBlocks(root) {
  return Array.from(root.querySelectorAll('.ws-blocks-grid > .ws-block'))
    .filter(b => !b.classList.contains('ws-deco') && !b.classList.contains('ws-selfcheck') && b.dataset.type !== 'info');
}

function wvLevelOf(block) {
  return ((block.querySelector('.ws-task-head .ws-level')?.textContent || '').match(/★/g) || []).length;
}

/* ---------- Dialog ---------- */

function differentiateCurrentSheet() {
  const reason = wvBlockedReason();
  if (reason) return showToast(reason);
  wvChosenKind = wvChosenKind in WV_KINDS ? wvChosenKind : 'easy';
  document.getElementById('wvWish').value = '';
  renderWvKindChoice();
  openModal('wvModal');
}

function renderWvKindChoice() {
  const box = document.getElementById('wvKindList');
  if (!box) return;
  box.innerHTML = Object.entries(WV_KINDS).map(([k, d]) => {
    const has = wsVersions && wsVersions.versions.some(v => v.kind === k);
    return `<label class="wv-kind ${k === wvChosenKind ? 'active' : ''}">
      <input type="radio" name="wvKind" value="${k}" ${k === wvChosenKind ? 'checked' : ''} onchange="wvChosenKind=this.value; renderWvKindChoice();" />
      <span class="wv-kind-sym">${escapeHtml(d.symbol)}</span>
      <span><strong>${escapeHtml(d.label)}</strong>${has ? ' <span class="wv-kind-has">schon da, wird ersetzt</span>' : ''}<br><small>${escapeHtml(d.desc)}</small></span>
    </label>`;
  }).join('');
}

function startWsVersionFromDialog() {
  const wish = document.getElementById('wvWish').value.trim().slice(0, 600);
  closeModal('wvModal');
  createWsVersion(wvChosenKind, wish);
}

/* ---------- Zustand ---------- */

function wvEnsureState() {
  if (wsVersions) return;
  wsVersions = {
    versions: [{ key: 'O', kind: 'orig', label: 'Original', symbol: WV_ORIG_SYMBOL, html: document.getElementById('printArea').innerHTML }],
    current: 'O',
    savedTo: wvLoadedFrom ? { ...wvLoadedFrom } : null
  };
}

/* Vor einem anderen Blatt: Fassungen schließen. force = ohne Rückfrage */
function closeWsVersions(force) {
  if (wsVersions && !force && wvActive() && !wsVersions.savedTo &&
      !confirm('Das Arbeitsblatt mit allen Fassungen schließen? Es ist noch nicht an einer Stunde gespeichert.')) return false;
  if (wsVersions) wvApplyMark(document.getElementById('printArea'), '');
  wsVersions = null;
  wvLoadedFrom = null;
  renderWsVersionTabs();
  return true;
}

/* Symbol im Blattkopf (gehört zum HTML der Fassung, wird mitgespeichert und mitgedruckt) */
function wvApplyMark(root, symbol) {
  if (!root) return;
  root.querySelectorAll('.ws-ver-mark').forEach(el => el.remove());
  if (!symbol) return;
  const subject = root.querySelector('#wsHeaderSubject, .ws-h-subject');
  if (!subject) return;
  const mark = document.createElement('span');
  mark.className = 'ws-ver-mark';
  mark.setAttribute('contenteditable', 'false');
  mark.setAttribute('aria-hidden', 'true');
  mark.textContent = symbol;
  subject.insertAdjacentElement('afterend', mark);
}

function wvMarkHtml(html, symbol) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  wvApplyMark(holder, symbol);
  return holder.innerHTML;
}

function renderWsVersionTabs() {
  const modal = document.getElementById('aiAssistantModal');
  const on = wvActive();
  if (modal) modal.classList.toggle('wv-active', on);
  const box = document.getElementById('wvTabs');
  if (!box) return;
  if (!on) { box.innerHTML = ''; return; }
  box.innerHTML = wsVersions.versions.map(v => `<button type="button" class="lp-tab ${v.key === wsVersions.current ? 'active' : ''}" onclick="switchWsVersion('${v.key}')" title="${v.symbol ? `Auf dem Blatt: ${escapeHtml(v.symbol)}` : 'Ohne Symbol auf dem Blatt'}">${escapeHtml(v.label)}${v.symbol ? ` <span class="wv-tab-sym">${escapeHtml(v.symbol)}</span>` : ''}${v.key !== 'O' ? ` <span class="qt-tab-del" onclick="event.stopPropagation(); removeWsVersion('${v.key}')" title="Fassung entfernen">✕</span>` : ''}</button>`).join('');
  const sel = document.getElementById('wvSymbolSelect');
  const cur = wvVersion(wsVersions.current);
  if (sel && cur) sel.value = cur.symbol;
}

function switchWsVersion(key) {
  if (!wsVersions) return;
  const v = wvVersion(key);
  if (!v) return;
  wvStoreCurrent();
  wsVersions.current = key;
  wvShowHtml(v.html);
  renderWsVersionTabs();
}

function wvShowHtml(html) {
  const sheet = document.getElementById('printArea');
  sheet.innerHTML = html;
  rerenderAllFigures(sheet);
  refreshFigureWarnings(sheet);
  ensureWorksheetDecor();
  setSelfCheckVisible(showSelfCheck);
}

function removeWsVersion(key) {
  if (!wsVersions || key === 'O') return;
  const v = wvVersion(key);
  if (!v || !confirm(`Fassung „${v.label}“ entfernen? Das Original bleibt.`)) return;
  if (wsVersions.current === key) switchWsVersion('O');
  wsVersions.versions = wsVersions.versions.filter(x => x.key !== key);
  if (!wvActive()) {
    // nur noch das Original: kein Symbol mehr nötig
    const o = wvVersion('O');
    o.html = wvMarkHtml(o.html, '');
    wvApplyMark(document.getElementById('printArea'), '');
  }
  renderWsVersionTabs();
}

function setWsVersionSymbol(symbol) {
  if (!wvActive()) return;
  const v = wvVersion(wsVersions.current);
  v.symbol = WV_SYMBOLS.includes(symbol) ? symbol : '';
  wvApplyMark(document.getElementById('printArea'), v.symbol);
  wvStoreCurrent();
  renderWsVersionTabs();
}

/* ---------- KI: Fassung erstellen ---------- */

/* Aufgaben des Originals für die KI (wie bei Gruppe B des Kurztests), dazu Niveau und Selbstcheck */
function wvOriginalForPrompt(html) {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  const items = quickTestBlocksSummary(html);
  const blocks = Array.from(holder.querySelectorAll('.ws-blocks-grid > .ws-block')).filter(b => !b.classList.contains('ws-deco') && !b.classList.contains('ws-selfcheck'));
  items.forEach((it, i) => {
    const b = blocks[i];
    if (!b) return;
    const lv = wvLevelOf(b);
    if (lv) it.niveau = lv;
    delete it.afb; delete it.erwartung;
    if (!it.punkte) delete it.punkte;
    if (!it.loesung) delete it.loesung;
  });
  const selfCheck = Array.from(holder.querySelectorAll('.ws-selfcheck tbody tr')).map(tr => (tr.cells[0]?.textContent || '').trim()).filter(Boolean);
  return {
    titel: (holder.querySelector('#wsHeaderTitle')?.textContent || '').trim(),
    aufgabenAnzahl: wvTaskBlocks(holder).length,
    aufgaben: items,
    selbstcheck: selfCheck
  };
}

function wvSystemPart(kind) {
  return `FASSUNG EINES VORHANDENEN ARBEITSBLATTS
Im Nutzertext steht unter ORIGINAL ein fertiges Arbeitsblatt als Liste seiner Aufgaben. Erstelle daraus eine weitere Fassung für einen Teil derselben Lerngruppe. Alle Fassungen werden gleichzeitig in der Klasse eingesetzt und gemeinsam besprochen. Deshalb gilt:
- Genau so viele Aufgaben (alle Blöcke außer info) wie im Original (aufgabenAnzahl), in derselben Reihenfolge, jede mit demselben Inhalt, demselben Lernziel und derselben Nummer im label (z. B. "Aufgabe 3: …"). Neue Hilfen gehören in die jeweilige Aufgabe, nicht in zusätzliche Aufgaben. Merkkästen (info) übernimmst du und passt sie an die Fassung an.
- title genau wie im Original. Schreib nirgends auf das Blatt, dass es eine leichtere, schwerere oder angepasste Fassung ist (keine Wörter wie leicht, schwer, Basis, Experte, Förder, Fassung oder Niveau). Die App kennzeichnet die Fassung dezent mit einem Symbol.
- level und points wie bei der jeweiligen Originalaufgabe.
- Grafiken: Hat eine Originalaufgabe eine Grafik, übernimm sie mit demselben kind und denselben Daten (als specJson), außer die Art der Fassung verlangt eine Änderung.
- Die Regeln zu vorgelösten Beispielen, Lücken, Schreiblinien und Lösungen gelten auch hier. Die Lösungen passen zur neuen Fassung.
- selfCheck: dieselben Lernziele wie im Original, in der Sprache der Fassung.
- Ein BESONDERER WUNSCH der Lehrkraft im Nutzertext geht den Regeln zur Art der Fassung vor, nicht aber den Regeln zu Aufgabenzahl, Nummern und Titel.

${WV_KINDS[kind].prompt}`;
}

async function createWsVersion(kind, wish) {
  if (!WV_KINDS[kind]) return;
  const reason = wvBlockedReason();
  if (reason) return showToast(reason);
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  const effort = currentAiThinking(aiCfg, model);
  wvEnsureState();
  wvStoreCurrent();
  const orig = wvVersion('O');
  const def = WV_KINDS[kind];

  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  status.style.display = 'block';
  setStatus(`⏳ ${aiModelLabel(model)} erstellt die Fassung „${def.label}“. Das Original bleibt unverändert…`);
  const btns = document.querySelectorAll('.wv-toolbar button, .ws-toolbar .wv-btn, #aiGenerateBtn');
  btns.forEach(b => { b.disabled = true; });

  const { systemInstruction, contextText, course } = buildAiPromptPayload({ type: 'worksheet' });
  const system = `${systemInstruction}\n\n${wvSystemPart(kind)}`;
  const original = wvOriginalForPrompt(orig.html);
  const userText = `${contextText}\n\n${wish ? `BESONDERER WUNSCH DER LEHRKRAFT ZU DIESER FASSUNG: ${wish}\n\n` : ''}ORIGINAL:\n${JSON.stringify(original, null, 1)}`;
  const keepPoints = showPoints, keepSelfCheck = showSelfCheck;
  try {
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system, userText, schema: AI_WORKSHEET_SCHEMA,
      effort, timeoutMs: aiProvider(model) === 'anthropic' ? 900000 : 300000, onStatus: setStatus, onProgress: setStatus
    });
    const parsed = parseAiJson(text);
    await ensureFigureAssets((parsed.blocks || []).map(b => b && b.figure && b.figure.kind));
    // Wer während des Wartens ein anderes Blatt geöffnet hat, bekommt die Fassung nicht hineingeschrieben
    if (!wsVersions || wvVersion('O') !== orig) throw new Error('Inzwischen wurde ein anderes Blatt geöffnet. Bitte erneut versuchen.');
    wvStoreCurrent();
    renderGeneratedSheetInEditor(parsed, course, 'worksheet');
    setPointsVisible(keepPoints);
    setSelfCheckVisible(keepSelfCheck);
    const sheet = document.getElementById('printArea');
    const align = wvAlignWithOriginal(sheet, orig.html);
    const repair = await repairProblemFigures(aiCfg, model, effort, system, setStatus);

    // Original bekommt sein Symbol, sobald es eine zweite Fassung gibt
    if (!wvActive()) orig.html = wvMarkHtml(orig.html, orig.symbol);
    const old = wsVersions.versions.find(v => v.kind === kind);
    const entry = { key: old ? old.key : kind, kind, label: def.label, symbol: old ? old.symbol : def.symbol, html: '' };
    wvApplyMark(sheet, entry.symbol);
    entry.html = sheet.innerHTML;
    if (old) Object.assign(old, entry);
    else wsVersions.versions.push(entry);
    wsVersions.current = entry.key;
    renderWsVersionTabs();

    const warn = align.origCount !== align.newCount
      ? ` ⚠️ Achtung: Die Fassung hat ${align.newCount} statt ${align.origCount} Aufgaben, die Nummern passen deshalb nicht überall. Bitte prüfen oder neu erstellen.`
      : '';
    const fallbackNote = usedFallback ? `⚠️ Notlösung mit ${aiModelLabel(AI_FALLBACK_MODEL)}, bitte genau prüfen. ` : '';
    const repairNote = repair.tried ? ` Grafiken nachgebessert: ${repair.fixed} von ${repair.tried}.` : '';
    setStatus(`${fallbackNote}✅ Fassung „${def.label}“ fertig${entry.symbol ? ` (auf dem Blatt: ${entry.symbol})` : ''}. Über die Reiter wechselst du zwischen Original und Fassungen, „🖨️ Alle Fassungen“ druckt alle nacheinander.${repairNote}${warn}${parsed.notes ? ' Hinweis der KI: ' + parsed.notes : ''}`);
  } catch (err) {
    // zurück zur Fassung, die vorher offen war
    if (wsVersions) { const cur = wvVersion(wsVersions.current); if (cur && cur.html) wvShowHtml(cur.html); }
    setStatus('❌ Fehler: ' + (err.name === 'AbortError' ? 'Zeitüberschreitung, bitte erneut versuchen oder die Denktiefe senken.' : (err.message || err)));
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}

/* Gleiche Nummern, Niveau-Sterne, Punkte und Kopfzeile wie im Original */
function wvAlignWithOriginal(sheet, origHtml) {
  const holder = document.createElement('div');
  holder.innerHTML = origHtml;
  const setText = (sel) => {
    const src = holder.querySelector(sel), dst = sheet.querySelector(sel);
    if (src && dst) dst.textContent = src.textContent;
  };
  ['#wsHeaderSubject', '#wsHeaderTitle', '#wsMetaClass', '#wsMetaDate'].forEach(setText);
  const oBlocks = wvTaskBlocks(holder);
  const nBlocks = wvTaskBlocks(sheet);
  const n = Math.min(oBlocks.length, nBlocks.length);
  for (let i = 0; i < n; i++) {
    const oHead = oBlocks[i].querySelector('.ws-task-head');
    const nHead = nBlocks[i].querySelector('.ws-task-head');
    if (!oHead || !nHead) continue;
    // Nummer
    const oNum = oHead.querySelector('.ws-num');
    let nNum = nHead.querySelector('.ws-num');
    if (oNum) {
      if (!nNum) { nNum = document.createElement('span'); nNum.className = 'ws-num'; nHead.insertBefore(nNum, nHead.firstChild); }
      nNum.textContent = oNum.textContent;
    } else if (nNum) nNum.remove();
    // Niveau-Sterne
    nHead.querySelectorAll('.ws-level').forEach(el => el.remove());
    const oLevel = oHead.querySelector('.ws-level');
    const title = nHead.querySelector('strong');
    if (oLevel && title) title.insertAdjacentElement('afterend', oLevel.cloneNode(true));
    // Punkte
    const oPts = oHead.querySelector('.ws-points-tag');
    const nPts = nHead.querySelector('.ws-points-tag');
    if (oPts && nPts) nPts.textContent = oPts.textContent;
    else if (oPts) nHead.appendChild(oPts.cloneNode(true));
    else if (nPts) nPts.remove();
  }
  const pts = holder.querySelector('#wsHeaderPoints');
  if (pts) sheet.querySelector('#wsHeaderPoints').textContent = pts.textContent;
  recalcWorksheetPoints();
  return { origCount: oBlocks.length, newCount: nBlocks.length };
}

/* ---------- Drucken und Word ---------- */

/* Alle Fassungen nacheinander in einem Druckauftrag, Lösungen wie im Editor eingestellt */
function printAllWsVersions() {
  if (!wvActive()) return;
  wvStoreCurrent();
  const ws = document.getElementById('printArea');
  const bundle = document.getElementById('lpBundle');
  bundle.innerHTML = '';
  wsVersions.versions.forEach(v => {
    const sheet = lpSheetCopy(v.html, ws.className, ws.getAttribute('style'));
    bundle.appendChild(sheet);
    rerenderAllFigures(sheet);
  });
  document.body.classList.add('lp-print-bundle');
  const done = () => {
    document.body.classList.remove('lp-print-bundle');
    bundle.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

/* Word: alle Fassungen in einer Datei, jede auf neuer Seite */
function wvExportDoc() {
  if (!wvActive()) return false;
  wvStoreCurrent();
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute; left:-10000px; top:0; width:210mm;';
  const pageBreak = "<br clear=all style='page-break-before:always'>";
  holder.innerHTML = wsVersions.versions.map(v => v.html).join(pageBreak);
  document.body.appendChild(holder);
  try {
    rerenderAllFigures(holder);
    const title = (holder.querySelector('#wsHeaderTitle')?.textContent || '').trim() || 'Arbeitsblatt';
    downloadWorksheetDoc(title, holder.innerHTML, showPoints, showSolutions, WV_DOC_CSS);
  } finally {
    holder.remove();
  }
  return true;
}
const WV_DOC_CSS = ' .ws-ver-mark{color:#0c7f92; font-weight:bold; margin-left:8px;}';

/* ---------- Speichern und Laden ---------- */

/* Eintrag für generatedMaterials: Original + alle Fassungen (auch für Entwürfe, drafts.js) */
function buildWsVersionsEntry(prev) {
  wvStoreCurrent();
  const orig = wvVersion('O');
  const holder = document.createElement('div');
  holder.innerHTML = orig.html;
  const title = (holder.querySelector('#wsHeaderTitle')?.textContent || '').trim() || 'KI-Arbeitsblatt';
  const summary = (holder.querySelector('#wsBlocksContainer')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  return {
    id: prev ? prev.id : uid('mat'),
    title,
    createdAt: prev?.createdAt || toISODate(new Date()),
    summary,
    html: compactWorksheetHtml(orig.html),
    origSymbol: orig.symbol,
    versions: wsVersions.versions.slice(1).map(v => ({ key: v.key, kind: v.kind, label: v.label, symbol: v.symbol, html: compactWorksheetHtml(v.html) }))
  };
}

function saveWsVersionsToLesson() {
  const courseId = document.getElementById('aiCourseSelect').value;
  const saved = wsVersions.savedTo;
  let les = saved ? state.lessons.find(l => l.id === saved.lessonId) : null;
  const prev = les && (les.generatedMaterials || []).find(m => m.id === saved.matId);
  const entry = buildWsVersionsEntry(prev);
  const title = entry.title;
  if (!prev) les = findOrCreateAiTargetLesson(courseId, title);
  if (!les.generatedMaterials) les.generatedMaterials = [];
  const idx = les.generatedMaterials.findIndex(m => m.id === entry.id);
  if (idx > -1) les.generatedMaterials[idx] = entry;
  else les.generatedMaterials.push(entry);
  wsVersions.savedTo = { lessonId: les.id, matId: entry.id };
  commitChange(true);
  renderPlanner();
  draftOnSaved();   // drafts.js
  showToast(`„${title}“ mit ${entry.versions.length + 1} Fassungen an der Stunde vom ${formatGermanDate(les.date)} ${idx > -1 ? 'aktualisiert' : 'gespeichert'}.`);
}

/* Nach dem Öffnen eines gespeicherten Arbeitsblatts (Original steht schon im Editor) */
function wvAfterOpenStored(mat, lessonId) {
  wsVersions = null;
  wvLoadedFrom = mat.id ? { lessonId, matId: mat.id } : null;
  if (Array.isArray(mat.versions) && mat.versions.length) {
    wsVersions = {
      versions: [
        { key: 'O', kind: 'orig', label: 'Original', symbol: typeof mat.origSymbol === 'string' ? mat.origSymbol : WV_ORIG_SYMBOL, html: document.getElementById('printArea').innerHTML },
        ...mat.versions.map(v => ({ key: v.key, kind: v.kind, label: v.label, symbol: v.symbol || '', html: v.html }))
      ],
      current: 'O',
      savedTo: { ...wvLoadedFrom }
    };
  }
  renderWsVersionTabs();
}
