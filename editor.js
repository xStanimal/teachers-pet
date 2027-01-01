/* Arbeitsblatt-Editor: Seitenschätzung, Darstellung des KI-Blatts, Punkte, Gestaltung (Fach, Fuchs, Selbstcheck,
   Schrift), Kästen bearbeiten, Speichern an der Stunde, Word-Rückfall. Wird nach ai.js geladen. */

/* Wo das offene Arbeitsblatt (ohne Fassungen) gespeichert ist: { lessonId, matId } oder null */
let wsSavedTo = null;

function formatPoints(n) {
  return String(n).replace('.', ',');
}

/* Gewünschte Bearbeitungsdauer aus dem Eingabefeld (leer = automatisch) */
function getAiDurationMinutes() {
  const el = document.getElementById('aiDurationInput');
  const n = el ? parseInt(el.value, 10) : NaN;
  if (!n || n < 1) return 0;
  return Math.min(Math.max(n, 5), 180);
}

function setAiDuration(value) {
  const el = document.getElementById('aiDurationInput');
  if (el) el.value = value === '' ? '' : String(value);
}

/* Schätzt den Seitenumfang im Druck: Kopie des Blatts in A4-Satzbreite (186 mm) messen */
function estimateWorksheetPages() {
  const sheet = document.getElementById('printArea');
  if (!sheet) return { student: 0, withSolutions: 0 };
  const pageHeightPx = 273 * 96 / 25.4;   // A4 297 mm minus 2 x 12 mm Rand
  const measure = (hideSolutions) => {
    const clone = sheet.cloneNode(true);
    clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    clone.removeAttribute('id');
    clone.classList.add('print-measure');
    clone.classList.toggle('hide-solutions', hideSolutions);
    document.body.appendChild(clone);
    const pages = simulatePageBreaks(clone, pageHeightPx);
    clone.remove();
    return pages;
  };
  return { student: measure(true), withSolutions: measure(false) };
}

/* Aufgabenkästen werden im Druck nicht getrennt (break-inside: avoid). Deshalb wie der Browser
   Zeile für Zeile auf Seiten verteilen: passt ein Kasten nicht mehr, beginnt eine neue Seite. */
function simulatePageBreaks(sheet, pageH) {
  const sheetTop = sheet.getBoundingClientRect().top;
  const blocks = Array.from(sheet.querySelectorAll('#wsBlocksContainer > .ws-block, .ws-blocks-grid > .ws-block'))
    .filter(b => b.getBoundingClientRect().height > 0);   // ausgeblendete Kästen (z. B. Selbstcheck) zählen nicht
  if (!blocks.length) return sheet.getBoundingClientRect().height / pageH;
  const rects = blocks.map(b => b.getBoundingClientRect());
  const headerH = rects[0].top - sheetTop;
  // Kästen nebeneinander (halbe Breite) bilden eine Zeile
  const rows = [];
  rects.forEach(r => {
    const row = rows.find(x => Math.abs(x.top - r.top) < 2);
    if (row) row.h = Math.max(row.h, r.height);
    else rows.push({ top: r.top, h: r.height });
  });
  rows.sort((x, y) => x.top - y.top);
  const gap = rows.length > 1 ? Math.max(0, rows[1].top - (rows[0].top + rows[0].h)) : 0;
  let pages = 1;
  let used = headerH;
  rows.forEach(row => {
    if (used > 0 && used + row.h > pageH) { pages++; used = 0; }
    if (row.h > pageH) {            // zu großer Kasten wird doch getrennt
      pages += Math.floor(row.h / pageH);
      used = row.h % pageH;
    } else {
      used += row.h;
    }
    used += gap;
  });
  return pages - 1 + Math.min(1, used / pageH);
}

/* Gedruckte Seiten = Messwert aufgerundet (in Tests mit echten PDF-Seitenzahlen identisch) */
function formatPages(x) {
  return String(Math.max(1, Math.ceil(x)));
}

function renderGeneratedSheetInEditor(parsed, course, presetType) {
  document.getElementById('wsHeaderSubject').textContent = course ? course.name : 'Unterrichtsmaterial';
  setWsHeaderSubjectHint(course);
  document.getElementById('wsHeaderTitle').textContent = parsed.title || 'Arbeitsblatt';

  const blocks = Array.isArray(parsed.blocks) ? parsed.blocks : [];
  const totalPoints = blocks.reduce((sum, b) => sum + (Number(b.points) > 0 ? Number(b.points) : 0), 0);
  const totalMinutes = blocks.reduce((sum, b) => sum + (Number(b.minutes) > 0 ? Number(b.minutes) : 0), 0);
  document.getElementById('wsHeaderPoints').textContent =
    totalPoints > 0 ? `Punkte: ____ / ${formatPoints(totalPoints)}` : 'Punkte: ____ / ____';

  const container = document.getElementById('wsBlocksContainer');
  container.innerHTML = '';
  matSetMode(null);

  const isTest = isQuickTestType(presetType);
  if (!isTest && isQuickTestSheet()) setQuickTestLayout(false);
  // Klassenarbeit im Kopf markieren (wird mit dem Blatt gespeichert): Schulname/-logo wie bei Tests
  const headBox = document.querySelector('#printArea .a4-header-box');
  if (headBox) { if (presetType === 'exam') headBox.dataset.kind = 'exam'; else delete headBox.dataset.kind; }
  blocks.forEach(b => {
    const type = AI_BLOCK_TYPES.includes(b.type) ? b.type : 'sonstige';
    const lines = AI_LINE_TYPES.includes(type)
      ? Math.min(Math.max(parseInt(b.lines, 10) || 0, 0), 14)
      : 0;
    const figure = normalizeAiFigure(b.figure) || brokenAiFigure(b.figure);
    addWorksheetBlock(
      b.label || 'Aufgabe',
      underscoresToBlanks(soTidyTask(sanitizeAiHtml(b.html), figure)) || '<p>Aufgabentext...</p>',
      lines,
      sanitizeAiHtml(b.solutionHtml),
      {
        points: Number(b.points) || 0, type, minutes: Number(b.minutes) || 0,
        level: type === 'info' || isTest ? 0 : Math.min(Math.max(parseInt(b.level, 10) || 0, 0), 3),
        tip: typeof b.tip === 'string' && !isTest ? b.tip.trim().slice(0, 240) : '',
        checkExample: !isTest,
        figure
      }
    );
  });
  if (isTest) {
    refreshFigureWarnings(container);
    ensureWorksheetDecor();
    finishQuickTestRender(parsed);
    wsPrepareAnswers();
    return { totalPoints, totalMinutes };
  }
  const selfCheck = (Array.isArray(parsed.selfCheck) ? parsed.selfCheck : [])
    .map(x => String(x ?? '').trim()).filter(Boolean).slice(0, 5);
  appendWorksheetClosing(selfCheck);

  refreshFigureWarnings(container);
  ensureWorksheetDecor();
  setPointsVisible(AI_POINT_PRESETS.includes(presetType));
  setSelfCheckVisible(!AI_POINT_PRESETS.includes(presetType));
  return { totalPoints, totalMinutes };
}

/* ---------- Punkte / Notenfeld ein- und ausblenden ---------- */

function setPointsVisible(on) {
  showPoints = !!on;
  const sheet = document.getElementById('printArea');
  if (sheet) sheet.classList.toggle('hide-points', !showPoints);
  const btn = document.getElementById('togglePointsBtn');
  if (btn) {
    btn.textContent = showPoints ? '🔢 Punkte & Note: Sichtbar' : '🔢 Punkte & Note: Ausgeblendet';
    btn.className = showPoints ? 'btn btn-xs btn-success' : 'btn btn-xs';
  }
}

function togglePointsView() {
  setPointsVisible(!showPoints);
}

/* Summe der Aufgabenpunkte in die Kopfzeile übernehmen */
function recalcWorksheetPoints() {
  let sum = 0;
  document.querySelectorAll('#wsBlocksContainer .ws-points').forEach(el => {
    const n = parseFloat(el.textContent.replace(',', '.'));
    if (n > 0) sum += n;
  });
  const header = document.getElementById('wsHeaderPoints');
  if (header && sum > 0) header.textContent = `Punkte: ____ / ${formatPoints(sum)}`;
  refreshQuickTestGradeKey();
  refreshExamCheck();
}

/* Wer eine Punktzahl an einer Aufgabe ändert, bekommt die Summe automatisch aktualisiert */
document.addEventListener('keyup', () => {
  const node = window.getSelection && window.getSelection().anchorNode;
  const el = node && (node.nodeType === 1 ? node : node.parentElement);
  if (el && el.closest && el.closest('#wsBlocksContainer .ws-points')) recalcWorksheetPoints();
});

function copySmartPromptFallback() {
  if (!ensurePrivacyAck()) return;
  const { systemInstruction, contextText } = buildAiPromptPayload();
  // auch beim Kopieren keine Schülernamen weitergeben (Kürzel bleiben, es gibt keine Rückübersetzung)
  const { system, userText } = privacyPrepareRequest(systemInstruction, contextText);
  const combined = `${system}\n\n${userText}`;
  navigator.clipboard.writeText(combined).then(() => {
    showToast(lastPrivacyReport.count
      ? `Prompt kopiert. ${lastPrivacyReport.count}× Schülernamen durch Kürzel wie [S1] ersetzt.`
      : 'Kompletter Didaktik-Prompt inkl. Stundenkontext kopiert!');
  });
}

function createBlankWorksheet() {
  wsSavedTo = null;
  const container = document.getElementById('wsBlocksContainer');
  container.innerHTML = '';
  matSetMode(null);
  addWorksheetBlock('Merke', '<p>Klicke hier hinein, um den Text direkt zu bearbeiten...</p>', 0, 'Lösungshinweis...', { type: 'info' });
  addWorksheetBlock('Aufgabe 1: Schreibaufgabe', '<p>Beantworte die folgenden Fragen in ganzen Sätzen:</p><p class="ws-ex">Hier steht ein vorgelöstes Beispiel.</p>', 4, 'Musterlösung...', { type: 'freitext', level: 1 });
  appendWorksheetClosing(['Ich kann …', 'Ich kann …']);
  ensureWorksheetDecor();
}

/* ---------- Gestaltung: Typ-Symbole, Fachgrafik, Fuchs, Selbstcheck, Schriftgröße ---------- */

const WS_SVG_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const WS_TYPE_ICONS = {
  info: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
  luecke: '<path d="M3 13h4M17 13h4"/><path d="M8.5 16h7"/><path d="M3 7h18"/>',
  zuordnung: '<circle cx="5" cy="6" r="2.2"/><circle cx="19" cy="18" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="6" r="2.2"/><path d="M7 6.8l10 10.4"/>',
  auswahl: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
  freitext: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  fehlersuche: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  sonstige: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  selfcheck: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.2 2.1 1.8 3.5 1.8s2.5-.6 3.5-1.8"/><path d="M9 9.5h.01M15 9.5h.01"/>'
};

function wsIcon(type) {
  return `<span class="ws-type-ico" contenteditable="false"><svg ${WS_SVG_ATTRS}>${WS_TYPE_ICONS[type] || WS_TYPE_ICONS.sonstige}</svg></span>`;
}

/* Fächer: Erkennung am Kursnamen, eigene Farbe (helle Töne werden daraus berechnet) und Kopfgrafik.
   Reihenfolge zählt: Deutsch zuletzt, weil „D“ sonst zu früh passt. */
const WS_SUBJECTS = [
  { key: 'mathe', name: 'Mathe', re: /mathe|\bma\b|geometr|algebra/i, color: '#3b5bdb', icon: '<path d="M4 20L20 20L4 4z"/><path d="M4 14h4v6"/><path d="M15 4v6M12 7h6"/>' },
  { key: 'physik', name: 'Physik', re: /physik|\bph\b/i, color: '#1864ab', icon: '<circle cx="12" cy="12" r="1.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)"/>' },
  { key: 'chemie', name: 'Chemie', re: /chemie|\bch\b/i, color: '#7048c8', icon: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>' },
  { key: 'bio', name: 'Biologie', re: /bio|\bnawi\b|\bnw\b|naturwiss/i, color: '#2b8a3e', icon: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 19l8-8"/>' },
  { key: 'erdkunde', name: 'Erdkunde', re: /erdkunde|geograf|geograph|\bek\b|\bgeo\b/i, color: '#0a8a7a', icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z"/>' },
  { key: 'geschichte', name: 'Geschichte', re: /geschicht|\bge\b|\bgs\b/i, color: '#b0701a', icon: '<path d="M3 21h18M4 18h16M5 18V9M9.5 18V9M14.5 18V9M19 18V9M3 9h18L12 3z"/>' },
  { key: 'politik', name: 'Politik/Wirtschaft', re: /politik|sozial|gesellschaft|\bpowi\b|\bwi\b|wirtschaft/i, color: '#be3a73', icon: '<path d="M4 5h11v8H8l-4 3z"/><path d="M15 9h5v8l-3-2h-6v-2"/>' },
  { key: 'musik', name: 'Musik', re: /musik|\bmu\b/i, color: '#a23ea8', icon: '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>' },
  { key: 'kunst', name: 'Kunst', re: /kunst|\bku\b/i, color: '#e64980', icon: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>' },
  { key: 'informatik', name: 'Informatik', re: /informatik|\bif\b|\binf\b|medien/i, color: '#4c5d82', icon: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M8 9l-2 1.5L8 12M16 9l2 1.5-2 1.5"/>' },
  { key: 'religion', name: 'Religion/Ethik', re: /religion|ethik|philosoph|\bre\b|\breli\b/i, color: '#7d6b9e', icon: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>' },
  { key: 'sport', name: 'Sport', re: /sport/i, color: '#5c8a12', icon: '<circle cx="12" cy="12" r="9"/><path d="M12 7l4.5 3.3-1.7 5.2H9.2l-1.7-5.2z"/>' },
  { key: 'franzoesisch', name: 'Französisch', re: /franz|\bfr\b/i, color: '#1c7ed6', icon: '<path d="M4 5h10v7H8l-4 3z"/><path d="M14 9h6v7h-2v3l-3-3h-5v-2"/>' },
  { key: 'spanisch', name: 'Spanisch', re: /spanisch|\bsp\b|\bspa\b/i, color: '#e8590c', icon: '<path d="M4 5h10v7H8l-4 3z"/><path d="M14 9h6v7h-2v3l-3-3h-5v-2"/>' },
  { key: 'latein', name: 'Latein', re: /latein|\bla\b|\blat\b/i, color: '#8c6d3f', icon: '<path d="M4 5h10v7H8l-4 3z"/><path d="M14 9h6v7h-2v3l-3-3h-5v-2"/>' },
  { key: 'englisch', name: 'Englisch', re: /englisch|english|\ben\b|\be\b(?!-)/i, color: '#0c7f92', icon: '<path d="M4 5h10v7H8l-4 3z"/><path d="M14 9h6v7h-2v3l-3-3h-5v-2"/>' },
  { key: 'deutsch', name: 'Deutsch', re: /deutsch|\bde\b|\bd\b(?!-)/i, color: '#d6453d', icon: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/>' }
];
const WS_PETROL = '#0c7f92';
const WS_DEFAULT_SUBJECT = { key: 'allgemein', name: 'Sonstige', color: WS_PETROL, icon: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>' };

function detectSubject(courseName) {
  return WS_SUBJECTS.find(sub => sub.re.test(courseName || '')) || WS_DEFAULT_SUBJECT;
}


/* Hex-Farbe mit Weiß (amount > 0) oder Schwarz (amount < 0) mischen */
function wsMixColor(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const target = amount > 0 ? 255 : 0;
  const t = Math.abs(amount);
  const ch = (v) => Math.round(v + (target - v) * t);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => ch(v).toString(16).padStart(2, '0')).join('');
}

/* Farbmodus des Blatts: 'subject' (Fachfarbe), 'petrol' (einheitlich) oder 'bw' (Schwarz-Weiß) */
const WS_COLOR_MODE_KEY = 'notenmanager_ws_colormode';
const WS_COLOR_MODES = ['subject', 'petrol', 'bw'];
const WS_THEME_VARS = ['--ws-accent', '--ws-accent-ink', '--ws-accent-soft', '--ws-accent-line', '--ws-info-bg', '--ws-ex'];

function getWorksheetColorMode() {
  let m = 'subject';
  try { m = localStorage.getItem(WS_COLOR_MODE_KEY) || 'subject'; } catch (e) { /* egal */ }
  return WS_COLOR_MODES.includes(m) ? m : 'subject';
}

function setWorksheetColorMode(mode) {
  try { localStorage.setItem(WS_COLOR_MODE_KEY, WS_COLOR_MODES.includes(mode) ? mode : 'subject'); } catch (e) { /* Speicher voll */ }
  applyWorksheetTheme();
}

function applyWorksheetTheme() {
  const sheet = document.getElementById('printArea');
  if (!sheet) return;
  const mode = getWorksheetColorMode();
  const subjectEl = document.getElementById('wsHeaderSubject');
  const subject = wsSubjectFromHeader(subjectEl);
  sheet.dataset.subject = subject.key;
  WS_THEME_VARS.forEach(v => sheet.style.removeProperty(v));
  sheet.classList.toggle('ws-color', mode !== 'bw');
  if (mode !== 'bw') {
    const c = mode === 'petrol' ? WS_PETROL : subject.color;
    sheet.style.setProperty('--ws-accent', c);
    sheet.style.setProperty('--ws-accent-ink', wsMixColor(c, -0.25));
    sheet.style.setProperty('--ws-accent-soft', wsMixColor(c, 0.9));
    sheet.style.setProperty('--ws-accent-line', wsMixColor(c, 0.55));
    sheet.style.setProperty('--ws-info-bg', wsMixColor(c, 0.9));
    sheet.style.setProperty('--ws-ex', wsMixColor(c, -0.25));
  }
  const sel = document.getElementById('wsColorSelect');
  if (sel) sel.value = mode;
}

/* Fach im Blattkopf geändert: Kopfgrafik und Farbe nachziehen */
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'wsHeaderSubject') ensureWorksheetDecor();
});

const WS_LOGO_SRC = 'icons/logo-head.png';

/* Fuchs-Posen (aus Stans Grafik freigestellt). Reihenfolge = Reihenfolge beim Durchschalten mit 🔄 */
const WS_FOX_POSES = {
  gluehbirne: 'Idee / Tipp', daumen: 'Lob', klemmbrett: 'Checkliste', zeigestock: 'Erklären',
  buch: 'Lesen', bleistift: 'Schreiben', buecher: 'Lernen', tafel: 'Präsentieren'
};
const WS_FOX_DEFAULT_POSE = 'gluehbirne';

function foxPoseSrc(pose) {
  return `icons/fox-${WS_FOX_POSES[pose] ? pose : WS_FOX_DEFAULT_POSE}.png`;
}

/* Kopfgrafik und Logo ergänzen (auch für ältere gespeicherte Blätter) */
function ensureWorksheetDecor() {
  const sheet = document.getElementById('printArea');
  if (!sheet) return;
  const head = sheet.querySelector('.a4-header-box');
  if (!head) return;
  let art = head.querySelector('.ws-head-art');
  if (!art) {
    art = document.createElement('div');
    art.className = 'ws-head-art';
    art.setAttribute('contenteditable', 'false');
    art.setAttribute('aria-hidden', 'true');
    head.insertBefore(art, head.firstChild);
  }
  const subject = document.getElementById('wsHeaderSubject');
  art.innerHTML = `<svg ${WS_SVG_ATTRS}>${wsSubjectFromHeader(subject).icon}</svg>`;
  applyWorksheetTheme();
  const brandImg = head.querySelector('.ws-brand img');
  if (brandImg && brandImg.getAttribute('src') !== WS_LOGO_SRC) brandImg.setAttribute('src', WS_LOGO_SRC);
  // ältere Blätter: alten Fuchskopf durch die passende Pose ersetzen, Wechsel-Knopf ergänzen
  sheet.querySelectorAll('.ws-fox').forEach(fox => {
    const img = fox.querySelector(':scope > img');
    if (img && /fox-head\.png$/.test(img.getAttribute('src') || '')) {
      const pose = fox.classList.contains('ws-fox-end') ? 'daumen' : WS_FOX_DEFAULT_POSE;
      img.setAttribute('src', foxPoseSrc(pose));
      fox.dataset.pose = pose;
    }
    if (!fox.querySelector('.ws-fox-pose')) {
      fox.querySelector('.ws-fox-del')?.insertAdjacentHTML('afterend', WS_FOX_POSE_BTN);
    }
  });
  if (!head.querySelector('.ws-brand')) {
    const brand = document.createElement('div');
    brand.className = 'ws-brand';
    brand.setAttribute('contenteditable', 'false');
    brand.innerHTML = `<img src="${WS_LOGO_SRC}" alt="Teacher’s Pet" /><span>Teacher’s Pet</span>`;
    head.appendChild(brand);
  }
  wsUpdateBlockControls(sheet);
  wsApplyBrand(sheet);   // Schulname/-logo statt Teacher’s Pet (school.js)
  wsPrepareAnswers(sheet);   // Lösungen in die Antwortfelder
  refreshExampleButtons();
  if (typeof matSyncMode === 'function') matSyncMode();   // Merkkarten/Tafelbild erkennen (materials.js)
  // ältere Blätter: Unterstriche hinter „Name:“ durch die gestaltete Linie ersetzen
  sheet.querySelectorAll('.a4-meta-grid > div').forEach(div => {
    const first = div.firstElementChild;
    if (first && first.tagName === 'STRONG' && /^Name/.test(first.textContent)) {
      Array.from(div.childNodes).forEach(n => { if (n.nodeType === 3 && /_{3,}/.test(n.textContent)) n.remove(); });
    }
  });
}

/* Fuchs-Element (Tipp, Lob, Selbstcheck), im Editor mit ✕ einzeln löschbar und mit 🔄 Pose wechseln */
const WS_FOX_POSE_BTN = '<button type="button" class="ws-fox-pose no-print" onclick="cycleFoxPose(this)" title="Andere Fuchs-Pose">🔄</button>';

function foxHtml(innerHtml, extraClass = '', pose = WS_FOX_DEFAULT_POSE) {
  const bubble = innerHtml === null ? '' : `<div class="ws-fox-bubble" contenteditable="true">${innerHtml}</div>`;
  return `<div class="ws-fox ${extraClass}" data-pose="${pose}" contenteditable="false"><button type="button" class="ws-fox-del no-print" onclick="removeFox(this)" title="Fuchs entfernen">✕</button>${WS_FOX_POSE_BTN}<img src="${foxPoseSrc(pose)}" alt="" />${bubble}</div>`;
}

function foxTipHtml(text) {
  return foxHtml(`<b>Tipp:</b> ${escapeHtml(text)}`, 'ws-fox-tip', 'gluehbirne');
}

function cycleFoxPose(btn) {
  const fox = btn.closest('.ws-fox');
  const poses = Object.keys(WS_FOX_POSES);
  const next = poses[(poses.indexOf(fox.dataset.pose) + 1) % poses.length];
  fox.dataset.pose = next;
  const img = fox.querySelector(':scope > img');
  if (img) img.setAttribute('src', foxPoseSrc(next));
  btn.title = `Andere Fuchs-Pose (jetzt: ${WS_FOX_POSES[next]})`;
}

function removeFox(btn) {
  const fox = btn.closest('.ws-fox');
  const deco = fox.closest('.ws-block.ws-deco');
  fox.remove();
  if (deco && !deco.querySelector('.ws-fox, .ws-selfcheck-body')) deco.remove();
}

function addFoxTip() {
  const sel = window.getSelection();
  const anchorEl = sel && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
  let body = anchorEl && anchorEl.closest ? anchorEl.closest('#wsBlocksContainer .ws-block-body') : null;
  if (!body) {
    const bodies = document.querySelectorAll('#wsBlocksContainer .ws-block:not(.ws-deco) .ws-block-body');
    body = bodies[bodies.length - 1];
  }
  if (!body) return showToast('Bitte zuerst einen Aufgabenkasten anlegen.');
  const tpl = document.createElement('template');
  tpl.innerHTML = foxTipHtml('Hier steht dein Tipp.');
  body.insertBefore(tpl.content.firstChild, body.querySelector('.writing-lines-wrap'));
}

/* Lachendes, neutrales, trauriges Gesicht zum Ankreuzen */
function wsFaceSvg(mood) {
  const mouth = mood === 'good' ? '<path d="M8 14.5c1 1.4 2.3 2 4 2s3-.6 4-2"/>'
    : mood === 'ok' ? '<path d="M8.5 15.5h7"/>'
    : '<path d="M8 16.5c1-1.4 2.3-2 4-2s3 .6 4 2"/>';
  return `<svg ${WS_SVG_ATTRS} stroke-width="1.6"><circle cx="12" cy="12" r="9.5"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.4"/>${mouth}</svg>`;
}

function selfCheckRowHtml(text) {
  return `<tr><td contenteditable="true">${escapeHtml(text)}</td><td class="ws-face" contenteditable="false">${wsFaceSvg('good')}</td><td class="ws-face" contenteditable="false">${wsFaceSvg('ok')}</td><td class="ws-face" contenteditable="false">${wsFaceSvg('bad')}</td></tr>`;
}

/* Selbstcheck und Lob-Fuchs am Blattende */
function appendWorksheetClosing(selfCheckItems) {
  const container = document.getElementById('wsBlocksContainer');
  container.querySelectorAll('.ws-block.ws-deco').forEach(el => el.remove());
  const items = selfCheckItems && selfCheckItems.length ? selfCheckItems : [];
  if (items.length) {
    const check = document.createElement('div');
    check.className = 'ws-block ws-selfcheck';
    check.dataset.type = 'selfcheck';
    check.innerHTML = `
      <div class="ws-block-controls no-print"><span style="font-weight:700; color:#334155;">Selbstcheck (über „✅ Selbstcheck“ ein- und ausblenden)</span>
        <div style="display:flex; gap:4px;"><button type="button" class="btn btn-xs" onclick="addSelfCheckRow(this)">+ Zeile</button></div></div>
      <div class="ws-block-body ws-selfcheck-body">
        <div class="ws-task-head">${wsIcon('selfcheck')}<strong contenteditable="true">Selbstcheck: Das kann ich schon</strong></div>
        <div class="ws-selfcheck-row">
          <table><thead><tr><th></th><th>gut</th><th>geht so</th><th>noch nicht</th></tr></thead>
          <tbody>${items.map(selfCheckRowHtml).join('')}</tbody></table>
          ${foxHtml(null, 'ws-fox-check', 'klemmbrett')}
        </div>
      </div>`;
    container.appendChild(check);
  }
  const end = document.createElement('div');
  end.className = 'ws-block ws-deco ws-end';
  end.innerHTML = foxHtml('Super gemacht!', 'ws-fox-end', 'daumen');
  container.appendChild(end);
}

function addSelfCheckRow(btn) {
  const tbody = btn.closest('.ws-block').querySelector('tbody');
  if (tbody) tbody.insertAdjacentHTML('beforeend', selfCheckRowHtml('Ich kann …'));
}

let showSelfCheck = true;

function setSelfCheckVisible(on) {
  showSelfCheck = !!on;
  const sheet = document.getElementById('printArea');
  if (sheet) sheet.classList.toggle('hide-selfcheck', !showSelfCheck);
  const btn = document.getElementById('toggleSelfCheckBtn');
  if (btn) {
    btn.textContent = showSelfCheck ? '✅ Selbstcheck: Sichtbar' : '✅ Selbstcheck: Ausgeblendet';
    btn.className = showSelfCheck ? 'btn btn-xs btn-success' : 'btn btn-xs';
  }
}

function toggleSelfCheckView() {
  const container = document.getElementById('wsBlocksContainer');
  if (!showSelfCheck && container && !container.querySelector('.ws-selfcheck')) {
    // Blatt ohne Selbstcheck: beim Einschalten einen zum Ausfüllen anlegen, Lob-Fuchs bleibt wie er ist
    const hadFox = !!container.querySelector('.ws-block.ws-end');
    appendWorksheetClosing(['Ich kann …', 'Ich kann …']);
    if (!hadFox) container.querySelectorAll('.ws-block.ws-end').forEach(el => el.remove());
  }
  setSelfCheckVisible(!showSelfCheck);
}

/* Schriftgröße im Blatt (gilt für Bildschirm und Druck), gemerkt im Browser */
const WS_FONT_SIZE_KEY = 'notenmanager_ws_fontsize';
const WS_FONT_SIZES = ['s', 'm', 'l', 'xl'];

function setWorksheetFontSize(size) {
  const value = WS_FONT_SIZES.includes(size) ? size : 'm';
  const sheet = document.getElementById('printArea');
  if (sheet) {
    WS_FONT_SIZES.forEach(s => sheet.classList.remove('ws-fs-' + s));
    sheet.classList.add('ws-fs-' + value);
  }
  const sel = document.getElementById('wsFontSizeSelect');
  if (sel) sel.value = value;
  try { localStorage.setItem(WS_FONT_SIZE_KEY, value); } catch (e) { /* Speicher voll: nur nicht merken */ }
}

function applySavedWorksheetFontSize() {
  let v = 'm';
  try { v = localStorage.getItem(WS_FONT_SIZE_KEY) || 'm'; } catch (e) { /* egal */ }
  setWorksheetFontSize(v);
}

/* KI-Unterstriche (____) als echte Lücken darstellen */
function underscoresToBlanks(html) {
  if (!html || !/_{3,}/.test(html)) return html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) if (/_{3,}/.test(walker.currentNode.nodeValue)) nodes.push(walker.currentNode);
  nodes.forEach(node => {
    const frag = document.createDocumentFragment();
    node.nodeValue.split(/(_{3,})/).forEach(part => {
      if (/^_{3,}$/.test(part)) {
        const span = document.createElement('span');
        span.className = part.length >= 15 ? 'blank-inline blank-long' : 'blank-inline';
        frag.appendChild(span);
      } else if (part) {
        frag.appendChild(document.createTextNode(part));
      }
    });
    node.replaceWith(frag);
  });
  return tpl.innerHTML;
}

/* „Aufgabe 3: Lückentext“ → Nummer 3 und Titel „Lückentext“ */
function splitTaskLabel(label) {
  const m = String(label || '').match(/^\s*(?:Aufgabe|Nr\.?|Task|Exercise)\s+(\d+[a-z]?)\s*[:.)–-]?\s*(.*)$/i);
  if (!m) return { num: '', title: String(label || '') };
  return { num: m[1], title: m[2] || '' };
}

function addWorksheetBlock(label = 'Neue Aufgabe', innerHtml = '<p>Aufgabenstellung hier eingeben...</p>', lineCount = 2, solutionHtml = 'Musterlösung hier eingeben...', opts = {}) {
  const container = document.getElementById('wsBlocksContainer');
  const block = document.createElement('div');
  block.className = 'ws-block';
  block.style.minHeight = '110px';
  if (opts.type) block.dataset.type = opts.type;
  if (/★/.test(label)) block.classList.add('ws-star');

  let linesHtml = '';
  if (lineCount > 0) {
    linesHtml = `<div class="writing-lines-wrap">${'<div class="writing-line"></div>'.repeat(lineCount)}</div>`;
  }

  const typeLabel = AI_BLOCK_TYPE_LABELS[opts.type] || 'Aufgabe';
  const pointsHtml = opts.points > 0
    ? `<span class="ws-points ws-points-tag">${formatPoints(opts.points)} P.</span>`
    : '';
  const level = Math.min(Math.max(parseInt(opts.level, 10) || 0, 0), 3);
  const levelHtml = level > 0
    ? `<span class="ws-level" title="Niveau ${level} von 3">${'★'.repeat(level)}${'☆'.repeat(3 - level)}</span>`
    : '';
  const { num, title } = splitTaskLabel(label);
  const numHtml = num ? `<span class="ws-num">${escapeHtml(num)}</span>` : '';
  // Die Überschrift steht im druckbaren Bereich. Die Leiste oben (no-print) zeigt nur den Aufgabentyp.
  const headHtml = `<div class="ws-task-head">${numHtml}${wsIcon(opts.type || 'sonstige')}<strong>${escapeHtml(title || typeLabel)}</strong>${levelHtml}${pointsHtml}</div>`;
  const tipHtml = opts.tip ? foxTipHtml(opts.tip) : '';
  const missingExample = opts.checkExample && opts.type && opts.type !== 'info' &&
    !/ws-ex/.test(innerHtml) && !(opts.figure && opts.figure.kind === 'matching');

  block.innerHTML = `
    <div class="ws-block-controls no-print">
      <span contenteditable="true" style="font-weight:700; color:#334155;">${escapeHtml(typeLabel)}${opts.minutes > 0 ? ` · ca. ${opts.minutes} Min.` : ''}${missingExample ? '<span class="ws-noex-warn" title="Die KI hat kein vorgelöstes Beispiel geliefert">⚠️ ohne Beispiel</span>' : ''}</span>
      <div style="display:flex; gap:4px; flex-wrap:wrap;">
        <button type="button" class="btn btn-xs" onclick="addLineToBlock(this)" title="Schreiblinie hinzufügen">+ Linie</button>
        ${WS_LINE_DEL_BTN}
        <button type="button" class="btn btn-xs" onclick="moveWsBlock(this, -1)">▲</button>
        <button type="button" class="btn btn-xs" onclick="moveWsBlock(this, 1)">▼</button>
        <button type="button" class="btn btn-danger btn-xs" onclick="this.closest('.ws-block').remove()">✕</button>
      </div>
    </div>
    <div class="ws-block-body" contenteditable="true">${headHtml}${innerHtml}${tipHtml}${linesHtml}</div>
    <div class="ws-solution-box" contenteditable="true"><strong>Lösung / Erwartung:</strong> ${solutionHtml}</div>
  `;
  if (opts.figure) {
    const body = block.querySelector('.ws-block-body');
    body.insertBefore(createFigureElement(opts.figure), body.querySelector('.ws-fox-tip') || body.querySelector('.writing-lines-wrap'));
  }
  // vor Selbstcheck und Lob-Fuchs einfügen, damit diese am Ende bleiben
  const closing = container.querySelector('.ws-selfcheck, .ws-block.ws-deco');
  container.insertBefore(block, closing);  refreshExampleButtons();
}

/* ---------- Vorgelöste Beispiele per Klick entfernen und zurückholen (alle Materialarten) ----------
   Entfernen löscht nichts: Das Original steht in data-ex-cls/data-ex-html am Element und kommt mit dem Blatt
   in den Speicher. Lücken bleiben als leere Lücke stehen, ☒ wird zu ☐, Beispielsätze werden ausgeblendet
   (Druck, Seitenschätzung und Word-Export ohne sie). Bei Zuordnungen (Grafik „matching“) entfällt die
   eingezeichnete Verbindung. */

const WS_EX_BLOCK_TAGS = ['P', 'LI', 'DIV', 'TR', 'UL', 'OL', 'TABLE'];

function wsExampleFigure(block) {
  const el = block.querySelector('.ws-block-body figure.ws-figure');
  if (!el) return null;
  const fig = readFigureData(el);
  if (!fig || fig.kind !== 'matching' || !fig.spec || !Array.isArray(fig.spec.pairs) || fig.spec.pairs.length < 2) return null;
  return { el, fig };
}

/* 'on' = Beispiel sichtbar, 'off' = entfernt, null = Aufgabe hat keins */
function wsBlockExampleState(block) {
  const body = block.querySelector('.ws-block-body');
  if (!body) return null;
  const mf = wsExampleFigure(block);
  if (body.querySelector('.ws-ex') || (mf && mf.fig.spec.example !== false && !mf.fig.exHidden)) return 'on';
  if (body.querySelector('.ws-ex-hidden') || (mf && mf.fig.exHidden)) return 'off';
  return null;
}

function wsHideExampleEl(el) {
  el.dataset.exCls = el.className;
  el.dataset.exHtml = el.innerHTML;
  const text = el.textContent.trim();
  if (WS_EX_BLOCK_TAGS.includes(el.tagName)) {
    el.className = 'ws-ex-hidden';
  } else if (el.tagName === 'TD' || el.tagName === 'TH') {
    el.className = 'ws-ex-hidden';
    el.innerHTML = '';
  } else if (/^[☒☑✓✔✗✘xX]$/.test(text)) {
    el.className = 'ws-ex-hidden';
    el.textContent = '☐';
  } else {
    const long = el.classList.contains('blank-long') || text.length > 14;
    el.className = `blank-inline${long ? ' blank-long' : ''} ws-ex-hidden`;
    el.innerHTML = '';
  }
}

function wsShowExampleEl(el) {
  if (el.dataset.exCls === undefined) { el.classList.remove('ws-ex-hidden'); return; }
  el.className = el.dataset.exCls;
  el.innerHTML = el.dataset.exHtml || '';
  delete el.dataset.exCls;
  delete el.dataset.exHtml;
}

/* Hat eine Zeile außer dem (ausgeblendeten) Beispiel noch eigene Antwortfelder? */
function wsLineHasOtherAnswers(line) {
  return !!line.querySelector('.blank-inline:not(.ws-ex-hidden), .ws-mark:not(.ws-ex-hidden), input, textarea, .writing-lines-wrap, .ws-figure');
}

function setBlockExample(block, on) {
  const body = block.querySelector('.ws-block-body');
  if (!body) return;
  if (on) {
    body.querySelectorAll('.ws-ex-line-hidden').forEach(el => el.classList.remove('ws-ex-line-hidden'));
    body.querySelectorAll('.ws-ex-hidden').forEach(wsShowExampleEl);
  } else {
    // nur äußerste Beispiele (ein Beispielsatz kann selbst eine ausgefüllte Lücke enthalten)
    const outer = Array.from(body.querySelectorAll('.ws-ex')).filter(el => !el.parentElement.closest('.ws-ex'));
    outer.forEach(wsHideExampleEl);
    // Steht das Beispiel allein in seiner Zeile (Satz, Listenpunkt, Tabellenzeile), fällt die ganze Zeile weg statt einer leeren Lücke
    outer.forEach(el => {
      if (WS_EX_BLOCK_TAGS.includes(el.tagName) || el.tagName === 'TD' || el.tagName === 'TH') {
        const row = el.closest('tr');
        if (row && body.contains(row) && !wsLineHasOtherAnswers(row)) row.classList.add('ws-ex-line-hidden');
        return;
      }
      const line = el.closest('li, tr, p');
      if (line && body.contains(line) && line !== body && !wsLineHasOtherAnswers(line)) line.classList.add('ws-ex-line-hidden');
    });
  }
  const mf = wsExampleFigure(block);
  if (mf && (on ? mf.fig.exHidden : mf.fig.spec.example !== false)) {
    if (on) { mf.fig.spec.example = true; delete mf.fig.exHidden; }
    else { mf.fig.spec.example = false; mf.fig.exHidden = true; }
    mf.el.dataset.figure = JSON.stringify(mf.fig);
    renderFigureInto(mf.el);
  }
}

function toggleBlockExample(btn) {
  const block = btn.closest('.ws-block');
  const st = wsBlockExampleState(block);
  if (!st) return;
  setBlockExample(block, st === 'off');
  refreshExampleButtons();
}

/* Alle Aufgaben auf einmal: Sind noch Beispiele zu sehen, werden alle entfernt, sonst alle zurückgeholt */
function toggleAllExamples() {
  const blocks = Array.from(document.querySelectorAll('#wsBlocksContainer .ws-block'));
  const states = blocks.map(wsBlockExampleState);
  if (!states.some(Boolean)) return showToast('Dieses Blatt hat keine vorgelösten Beispiele.');
  const anyOn = states.includes('on');
  blocks.forEach((b, i) => { if (states[i]) setBlockExample(b, !anyOn); });
  refreshExampleButtons();
  showToast(anyOn
    ? 'Alle vorgelösten Beispiele entfernt. Die Lücken bleiben leer stehen. Punkte bitte ggf. anpassen.'
    : 'Alle vorgelösten Beispiele sind wieder da.');
}

/* Knopf „− Beispiel“ / „+ Beispiel“ an jeder Aufgabe mit Beispiel (auch bei älteren gespeicherten Blättern) */
function refreshExampleButtons() {
  let anyOn = false, any = false;
  document.querySelectorAll('#wsBlocksContainer .ws-block').forEach(block => {
    const bar = block.querySelector('.ws-block-controls > div');
    if (!bar) return;
    const st = wsBlockExampleState(block);
    let btn = bar.querySelector('.ws-ex-toggle');
    if (!st) { if (btn) btn.remove(); return; }
    any = true;
    if (st === 'on') anyOn = true;
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-xs ws-ex-toggle';
      btn.setAttribute('onclick', 'toggleBlockExample(this)');
      bar.insertBefore(btn, bar.firstChild);
    }
    btn.textContent = st === 'on' ? '− Beispiel' : '+ Beispiel';
    btn.title = st === 'on'
      ? 'Vorgelöstes Beispiel entfernen (Lücke bleibt leer, lässt sich zurückholen)'
      : 'Vorgelöstes Beispiel wieder einfügen';
    btn.classList.toggle('ws-ex-off', st === 'off');
  });
  const all = document.getElementById('wsAllExamplesBtn');
  if (all) {
    all.style.display = any ? '' : 'none';
    all.textContent = anyOn ? '💡 Alle Beispiele entfernen' : '💡 Alle Beispiele zurück';
  }
}

/* Beispieldaten für eine von Hand eingefügte Grafik; anpassen über „Bearbeiten" */
const FIGURE_TEMPLATES = {
  coordinates: { xMin: -5, xMax: 5, yMin: -4, yMax: 6, xStep: 1, yStep: 1, functions: [{ expr: '0.5*x^2 - 2', label: 'f' }], points: [] },
  chart: { type: 'bar', title: 'Titel', categories: ['A', 'B', 'C'], series: [{ name: 'Reihe 1', values: [3, 5, 2] }], unit: '', yLabel: '', showValues: true },
  climate: { station: 'Berlin', elevation: 34, location: 'Deutschland, 52° N', temperature: [0.6, 1.4, 4.8, 9.6, 14.3, 17.7, 19.7, 19.3, 15.1, 10.1, 5.2, 1.6], precipitation: [42, 33, 40, 31, 53, 58, 59, 59, 42, 35, 39, 50] },
  timeline: { start: 1900, end: 2000, events: [{ year: 1914, label: 'Ereignis A' }, { year: 1949, label: 'Ereignis B' }], periods: [] },
  diagram: { layout: 'top-down', nodes: [{ id: 'a', label: 'Oben', emphasis: true }, { id: 'b', label: 'Links' }, { id: 'c', label: 'Rechts' }], edges: [{ from: 'a', to: 'b' }, { from: 'a', to: 'c' }] },
  numberline: { min: 0, max: 10, step: 1, marks: [{ value: 3, label: 'A', blank: false }] },
  matching: { leftTitle: '', rightTitle: '', pairs: [{ left: 'Begriff 1', right: 'Erklärung 1' }, { left: 'Begriff 2', right: 'Erklärung 2' }, { left: 'Begriff 3', right: 'Erklärung 3' }], distractors: [], example: true },
  state: { template: 'grundgesetz', title: '', blank: [], blankLinks: [] },
  society: { title: 'Titel', levels: [{ name: 'Oberschicht', share: '', people: ['noble', 'lady'], note: '' }, { name: 'Mittelschicht', share: '', people: ['merchant', 'craftsman'], note: '' }, { name: 'Unterschicht', share: '', people: ['farmer', 'farmerwoman', 'servant'], note: '' }], down: '', up: '', blank: [] },
  parliament: { title: 'Sitzverteilung (Beispiel)', parties: [{ name: 'Partei A', seats: 28 }, { name: 'Partei B', seats: 35 }, { name: 'Partei C', seats: 12 }, { name: 'Partei D', seats: 25 }], majority: true, coalitions: [['Partei A', 'Partei B']], blankSeats: false },
  town: {
    title: 'Our town', lang: 'en',
    rows: [[{ type: 'museum', name: 'Museum' }, { type: 'park', name: 'Park' }, { type: 'cinema', name: 'Cinema' }], [{ type: 'bank', name: 'Bank' }, { type: 'library', name: 'Library' }, { type: 'cafe', name: 'Café' }], [{ type: 'supermarket', name: 'Supermarket' }, { type: 'station', name: 'Station' }, { type: 'bookshop', name: 'Bookshop' }]],
    streetsAcross: ['High Street', 'Station Road'], streetsDown: ['Baker Street', 'Park Road'], start: { street: 'Baker Street', side: 'bottom', label: 'You are here' }, routes: []
  },
  room: {
    title: '', room: 'bedroom', furniture: [{ type: 'bed', label: 'bed', blank: true }, { type: 'desk', label: 'desk', blank: true }, { type: 'wardrobe', label: 'wardrobe', blank: true }],
    wall: [{ type: 'window' }], things: [{ type: 'cat', rel: 'under', of: 'desk' }, { type: 'ball', rel: 'between', of: ['bed', 'desk'] }]
  }
};

function insertFigureTemplate(kind) {
  if (!kind || !FIGURE_TEMPLATES[kind]) return;
  const sel = window.getSelection();
  const anchorEl = sel && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
  let body = anchorEl && anchorEl.closest ? anchorEl.closest('#wsBlocksContainer .ws-block-body') : null;
  if (!body) {
    const bodies = document.querySelectorAll('#wsBlocksContainer .ws-block-body');
    body = bodies[bodies.length - 1];
  }
  if (!body) return showToast('Bitte zuerst einen Aufgabenkasten anlegen.');
  const fig = { kind, size: 'medium', caption: '', spec: JSON.parse(JSON.stringify(FIGURE_TEMPLATES[kind])) };
  const el = createFigureElement(fig);
  body.insertBefore(el, body.querySelector('.writing-lines-wrap'));
  refreshFigureWarnings(body);
  openFigureEditor(el.querySelector('.ws-figure-tools button'));
}

const WS_LINE_DEL_BTN = '<button type="button" class="btn btn-xs" onclick="removeLineFromBlock(this)" title="Letzte Schreiblinie entfernen">− Linie</button>';

/* Gespeicherte Blätter bringen ihre alte Kastenleiste mit: Höher/Kompakter/Breite raus, „− Linie“ rein.
   Die Höhe galt nur im Editor, nie im Druck. Bei Kästen in halber Breite bleibt der Knopf für den Weg zurück. */
function wsUpdateBlockControls(root) {
  root.querySelectorAll('.ws-block-controls').forEach(bar => {
    const block = bar.closest('.ws-block');
    const old = bar.querySelectorAll('[onclick^="resizeWsBlock"]');
    if (old.length && block && block.style.minHeight) block.style.minHeight = '110px';
    old.forEach(b => b.remove());
    if (block && !block.classList.contains('half-width')) bar.querySelectorAll('[onclick^="toggleBlockHalfWidth"]').forEach(b => b.remove());
    const add = bar.querySelector('[onclick^="addLineToBlock"]');
    if (add && !bar.querySelector('[onclick^="removeLineFromBlock"]')) add.insertAdjacentHTML('afterend', WS_LINE_DEL_BTN);
  });
}

function addLineToBlock(btn) {
  const body = btn.closest('.ws-block').querySelector('.ws-block-body');
  let wrap = body.querySelector('.writing-lines-wrap');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'writing-lines-wrap';
    body.appendChild(wrap);
  }
  const line = document.createElement('div');
  line.className = 'writing-line';
  wrap.appendChild(line);
  wsPrepareAnswers();   // Linienzahl unter der Musterlösung nachziehen
}

/* ---------- Schreiblinien entfernen: Knopf „− Linie“ und Löschtaste ---------- */
function wsRemoveLine(wrap, line) {
  const lines = wrap.querySelectorAll('.writing-line');
  (line || lines[lines.length - 1])?.remove();
  if (lines.length <= 1) {
    // letzte Linie weg: Die Musterlösung wandert zurück in den Kasten unter der Aufgabe
    const sol = wrap.querySelector('.ws-solution-box');
    if (sol) {
      sol.classList.remove('ws-sol-lines');
      wrap.closest('.ws-block').appendChild(sol);
    }
    wrap.remove();
  }
  wsPrepareAnswers();
  edTouched();
}

function removeLineFromBlock(btn) {
  const wraps = btn.closest('.ws-block').querySelectorAll('.ws-block-body .writing-lines-wrap');
  if (!wraps.length) return showToast('In dieser Aufgabe gibt es keine Schreiblinien.');
  wsRemoveLine(wraps[wraps.length - 1]);
}

function wsCaretWrap() {
  const sel = window.getSelection();
  const n = sel && sel.anchorNode;
  const el = n && (n.nodeType === 1 ? n : n.parentElement);
  return el ? el.closest('#wsBlocksContainer .writing-lines-wrap') : null;
}

function wsPlaceCaret(el, atEnd) {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(!atEnd);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

/* Steht zwischen den beiden Stellen nichts Sichtbares? (leere Absätze dazwischen zählen als Inhalt) */
function wsNothingBetween(setup) {
  const r = document.createRange();
  setup(r);
  const frag = r.cloneContents();
  return !/[^ \t\r\n]/.test(frag.textContent) && !frag.querySelector('br, img, svg, figure, table, input, .blank-inline, .grid-box-area, .writing-line');
}

/* Löschtaste an Schreiblinien. true = erledigt, der Browser soll nichts mehr tun.
   Der Browser selbst löscht die leeren Linien nicht. Gehaltene Taste löscht nur weiter, wenn die Schreibmarke auf einer Linie steht
   (sonst verschwänden beim Leeren eines Textes die Linien davor gleich mit). */
function wsDeleteLineAtCaret(back, repeat) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
  const caret = sel.getRangeAt(0);
  const node = caret.startContainer;
  const el = node.nodeType === 1 ? node : node.parentElement;
  const body = el && el.closest('#wsBlocksContainer .ws-block-body');
  if (!body) return false;

  const wrap = el.closest('.writing-lines-wrap');
  if (wrap) {
    const sol = el.closest('.ws-sol-lines');
    if (sol) {
      // Lösungen sichtbar: Die Linien liegen unter der Musterlösung, Rücktaste an deren Anfang nimmt eine weg
      const label = sol.querySelector(':scope > strong:first-child');
      const inLabel = label && label.contains(node);
      if (!back || !(inLabel || wsNothingBetween(r => { label ? r.setStartAfter(label) : r.setStart(sol, 0); r.setEnd(node, caret.startOffset); }))) return false;
      if (!repeat) {
        wsRemoveLine(wrap);
        if (sol.isConnected && !sel.rangeCount) wsPlaceCaret(sol, false);
      }
      return true;
    }
    const lines = [...wrap.querySelectorAll('.writing-line')];
    const line = el.closest('.writing-line') || lines[Math.min(caret.startOffset, lines.length - 1)];
    if (!line || line.textContent.trim() || line.querySelector('img, figure, .blank-inline')) return false;
    const i = lines.indexOf(line);
    const next = back ? (lines[i - 1] || lines[i + 1]) : (lines[i + 1] || lines[i - 1]);
    const before = wrap.previousElementSibling;
    wsRemoveLine(wrap, line);
    if (next) wsPlaceCaret(next, true);
    else wsPlaceCaret(before && before.isContentEditable ? before : body, true);
    return true;
  }

  const near = [...body.querySelectorAll('.writing-lines-wrap')].find(w => {
    const pos = w.compareDocumentPosition(node);
    if (node.contains(w)) {
      const kids = [...node.childNodes];
      const k = kids.findIndex(c => c.contains(w));
      if (back ? k >= caret.startOffset : k < caret.startOffset) return false;
    } else if (!(pos & (back ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING))) return false;
    return wsNothingBetween(r => {
      if (back) { r.setStartAfter(w); r.setEnd(node, caret.startOffset); }
      else { r.setStart(node, caret.startOffset); r.setEndBefore(w); }
    });
  });
  if (!near) return false;
  if (!repeat) wsRemoveLine(near, back ? null : near.querySelector('.writing-line'));
  return true;
}

let wsKeyRepeat = false;
document.addEventListener('keydown', e => { wsKeyRepeat = e.repeat; }, true);
// beforeinput statt keydown: Handy-Tastaturen melden dort keine Löschtaste
document.addEventListener('beforeinput', e => {
  if (e.inputType !== 'deleteContentBackward' && e.inputType !== 'deleteContentForward') return;
  if (!e.target.closest || !e.target.closest('#wsBlocksContainer')) return;
  if (wsDeleteLineAtCaret(e.inputType === 'deleteContentBackward', wsKeyRepeat)) e.preventDefault();
});

function toggleBlockHalfWidth(btn) {
  btn.closest('.ws-block').classList.toggle('half-width');
}

function moveWsBlock(btn, dir) {
  const block = btn.closest('.ws-block');
  const parent = block.parentElement;
  if (dir === -1 && block.previousElementSibling) parent.insertBefore(block, block.previousElementSibling);
  if (dir === 1 && block.nextElementSibling) parent.insertBefore(block.nextElementSibling, block);
}

function execEditorCmd(cmd) {
  document.execCommand(cmd, false, null);
}

function insertWritingLines(count) {
  // Schreibmarke steht schon auf Linien: dort anhängen statt verschachteln
  const at = wsCaretWrap();
  if (at) {
    at.insertAdjacentHTML('beforeend', '<div class="writing-line"></div>'.repeat(count));
    wsPrepareAnswers();
    return edTouched();
  }
  const html = `<div class="writing-lines-wrap">${'<div class="writing-line"></div>'.repeat(count)}</div><p><br></p>`;
  insertHtmlAtCursorOrLastBlock(html);
}

function insertGridBox() {
  const html = `<div class="grid-box-area"></div><p><br></p>`;
  insertHtmlAtCursorOrLastBlock(html);
}

function insertBlankInline() {
  insertHtmlAtCursorOrLastBlock(`<span class="blank-inline">&nbsp;</span>`);
}

function insertHtmlAtCursorOrLastBlock(html) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && document.getElementById('wsBlocksContainer').contains(sel.anchorNode)) {
    document.execCommand('insertHTML', false, html);
  } else {
    const blocks = document.querySelectorAll('#wsBlocksContainer .ws-block-body');
    if (blocks.length > 0) {
      blocks[blocks.length - 1].insertAdjacentHTML('beforeend', html);
    }
  }
}

function toggleSolutionsView() {
  setSolutionsVisible(!showSolutions);
}

/* Lösungen fürs ganze Material ein/aus (alle Fassungen, Druck, Word). Einzelne Aufgaben: data-sol="off" (wsToggleBlockSolution) */
function setSolutionsVisible(on) {
  showSolutions = !!on;
  const sheet = document.getElementById('printArea');
  const btn = document.getElementById('toggleSolBtn');
  if (sheet) sheet.classList.toggle('hide-solutions', !showSolutions);
  if (btn) {
    btn.textContent = showSolutions ? '👁️ Lösungen: Sichtbar' : '🙈 Lösungen: Ausgeblendet (Schülerdruck)';
    btn.className = showSolutions ? 'btn btn-xs btn-success' : 'btn btn-xs';
  }
  if (typeof edSyncSwitches === 'function') edSyncSwitches();
}

/* ---------- Lösungen im Antwortfeld ----------
   Lücke: Die Antwort steht in der Lücke (.ws-fill). Auf dem Schülerblatt unsichtbar (Platz bleibt gleich), auf dem
   Lösungsblatt rot in Lehrerschrift. Ankreuzen: richtiges Kästchen .ws-mark (Lösung: rotes Kreuz darüber).
   Schreiblinien: Der Lösungskasten liegt auf den Linien (.ws-sol-lines, Linien laufen weiter, wenn die Lösung länger ist).
   Alles andere (Grafik, Erwartungshorizont der Klassenarbeit) behält den Kasten unter der Aufgabe.
   Idempotent: läuft nach jedem Erzeugen und Laden (ensureWorksheetDecor), auch für ältere Blätter. */
function wsSolutionText(sol) {
  const c = sol.cloneNode(true);
  c.querySelectorAll(':scope > strong:first-child').forEach(el => el.remove());
  return c.textContent.replace(/\s+/g, ' ').trim();
}

function wsPrepareAnswers(root) {
  root = root || document.getElementById('printArea');
  if (!root) return;
  root.querySelectorAll('.blank-inline').forEach(el => {
    if (el.classList.contains('ws-ex') || el.classList.contains('ws-ex-hidden') || el.querySelector('.ws-fill')) return;
    if (el.closest('.ws-ex, .ws-ex-hidden, .ws-solution-box')) return;
    if (!el.textContent.replace(/\u00a0/g, ' ').trim()) return;
    const fill = document.createElement('span');
    fill.className = 'ws-fill';
    while (el.firstChild) fill.appendChild(el.firstChild);
    el.appendChild(fill);
  });
  root.querySelectorAll('.ws-block').forEach(block => {
    const body = block.querySelector(':scope > .ws-block-body');
    if (!body) return;
    const sol = block.querySelector('.ws-solution-box');
    const eh = sol && sol.querySelector('.ws-eh');
    const wrap = body.querySelector('.writing-lines-wrap');
    const text = sol ? wsSolutionText(sol) : '';
    const onLines = !!(sol && wrap && !eh && text && !/^Musterlösung hier eingeben/.test(text));
    if (onLines) {
      if (sol.parentElement !== wrap) wrap.appendChild(sol);
      sol.classList.add('ws-sol-lines');
    } else if (sol && sol.classList.contains('ws-sol-lines')) {
      sol.classList.remove('ws-sol-lines');
      block.appendChild(sol);
    }
    if (sol) sol.classList.toggle('ws-sol-empty', !text);
    if (wrap) wrap.style.setProperty('--n', String(Math.max(1, wrap.querySelectorAll('.writing-line').length)));
    const inline = !!body.querySelector('.ws-fill, .ws-mark');
    block.classList.toggle('ws-ans-in', inline && !eh && !onLines);
  });
}

/* Text einer Aufgabe ohne Lösungen (für Prompts: Fassungen, Gruppe B, Grafik-Reparatur) */
function wsStripAnswers(clone) {
  clone.querySelectorAll('.ws-solution-box').forEach(el => el.remove());
  clone.querySelectorAll('.ws-fill').forEach(el => { el.textContent = ''; });
  return clone;
}

/* Antworten aus den Feldern (für „loesung“ in Prompts) */
function wsFieldAnswers(block) {
  const out = [];
  block.querySelectorAll('.ws-block-body .ws-fill').forEach(f => { const t = f.textContent.replace(/\s+/g, ' ').trim(); if (t) out.push(t); });
  block.querySelectorAll('.ws-block-body .ws-mark').forEach(m => {
    const t = (m.parentElement ? m.parentElement.textContent : '').replace(/[☐☒]/g, '').replace(/\s+/g, ' ').trim();
    if (t) out.push('richtig: ' + t.slice(0, 80));
  });
  return out.join(' | ');
}

/* Lösung einer einzelnen Aufgabe ausblenden, auch wenn die Lösungen sonst an sind */
function wsToggleBlockSolution(block) {
  if (!block) return;
  if (block.dataset.sol === 'off') delete block.dataset.sol; else block.dataset.sol = 'off';
}

/* KI-Differenzierung als weitere Fassung: versions.js (differentiateCurrentSheet) */

/* Ziel-Stunde für KI-Material: die geöffnete Stunde, sonst die letzte des Kurses, sonst eine neue */
function findOrCreateAiTargetLesson(courseId, title) {
  let targetLesson = activeAiLessonId ? state.lessons.find(l => l.id === activeAiLessonId) : null;
  if (!targetLesson) {
    const courseLessons = state.lessons.filter(l => l.courseId === courseId).sort((a, b) => b.date.localeCompare(a.date));
    targetLesson = courseLessons[0];
  }
  if (!targetLesson) {
    targetLesson = {
      id: uid('les'),
      courseId,
      date: toISODate(new Date()),
      slot: '',
      topic: title,
      status: 'planned',
      tags: '#KIMaterial',
      bookInfo: '',
      cloudLink: '',
      content: '',
      handover: '',
      reflection: '',
      checklist: [],
      attachments: [],
      generatedMaterials: [],
      participationMode: 'symbols',
      participation: {}
    };
    state.lessons.push(targetLesson);
  }
  return targetLesson;
}

/* Eintrag für generatedMaterials aus dem Editor (normales Arbeitsblatt, Vokabelliste, Merkkarten, Tafelbild).
   forDraft: ohne Nebenwirkungen im Editor (Entwürfe, drafts.js) */
function buildWorksheetEntry(forDraft) {
  const matKind = forDraft ? matDraftKind() : matBeforeSave();
  const title = document.getElementById('wsHeaderTitle').textContent.trim() || 'KI-Arbeitsblatt';
  const htmlSnapshot = document.getElementById('printArea').innerHTML;
  const plainSummary = document.getElementById('wsBlocksContainer').innerText.replace(/\s+/g, ' ').trim().slice(0, 600);
  const entry = {
    id: uid('mat'),
    title,
    createdAt: toISODate(new Date()),
    summary: plainSummary,
    html: compactWorksheetHtml(htmlSnapshot)
  };
  if (matKind) entry.kind = matKind;   // vocab | cards | board (nur für die Anzeige)
  return entry;
}

function saveWorksheetToLesson() {
  if (activeLessonPlan) return saveLessonPlanToLesson();
  if (activeQuickTest) return saveQuickTestToLesson();
  // Arbeitsblatt mit Fassungen (versions.js): ein Eintrag mit Original und allen Fassungen
  if (wsVersions && (wvActive() || wsVersions.savedTo)) return saveWsVersionsToLesson();
  const courseId = document.getElementById('aiCourseSelect').value;
  const entry = buildWorksheetEntry(false);
  const title = entry.title;
  // schon gespeichert (oder aus der Bibliothek geöffnet): denselben Eintrag aktualisieren statt einen zweiten anzulegen
  let targetLesson = wsSavedTo ? state.lessons.find(l => l.id === wsSavedTo.lessonId) : null;
  const prevIdx = targetLesson ? (targetLesson.generatedMaterials || []).findIndex(m => m.id === wsSavedTo.matId) : -1;
  if (prevIdx > -1) {
    const prev = targetLesson.generatedMaterials[prevIdx];
    entry.id = prev.id;
    if (prev.createdAt) entry.createdAt = prev.createdAt;
    targetLesson.generatedMaterials[prevIdx] = entry;
  } else {
    targetLesson = findOrCreateAiTargetLesson(courseId, title);
    if (!targetLesson.generatedMaterials) targetLesson.generatedMaterials = [];
    targetLesson.generatedMaterials.push(entry);
  }
  wsSavedTo = { lessonId: targetLesson.id, matId: entry.id };

  commitChange(true);
  renderPlanner();
  draftOnSaved();   // Entwurf ist jetzt an der Stunde (drafts.js)
  showToast(`„${title}“ an Stunde (${formatGermanDate(targetLesson.date)}) ${prevIdx > -1 ? 'aktualisiert' : '& ins KI-Gedächtnis gespeichert'}!`);
}

function loadSavedMaterialIntoEditor(matIdx) {
  const mat = editingLessonDraft.generatedMaterials[matIdx];
  if (!mat) return;
  if (!closeWsVersions()) return;
  const cId = editingLessonDraft.courseId;
  const lId = editingLessonDraft.id;
  closeModal('lessonModal');
  openAiAssistantModal(cId, lId);
  if (!openMaterialInEditor(mat, lId)) return;
  draftNewSession({ baseline: true });   // erst Änderungen danach werden zum Entwurf (drafts.js)
  showToast(mat.versions?.length ? `„${mat.title}“ mit ${mat.versions.length + 1} Fassungen geöffnet.`
    : mat.kind === 'lessonplan' || mat.kind === 'quicktest' || mat.kind === 'exam' ? `„${mat.title}“ geöffnet.` : `„${mat.title}“ im Editor geöffnet.`);
}

/* Gespeichertes Material (oder einen Entwurf) in den offenen Editor laden. false = abgebrochen */
function openMaterialInEditor(mat, lId) {
  if (typeof edClearAiStatus === 'function') edClearAiStatus();   // Meldung eines früheren KI-Auftrags gehört nicht zu diesem Material
  if (mat.kind === 'lessonplan') {
    openStoredLessonPlan(mat, lId);
    if (activeLessonPlan && typeof edSetMode === 'function') edSetMode('edit');
    return !!activeLessonPlan;
  }
  if (activeLessonPlan && !closeLessonPlan()) return false;
  if (!closeQuickTest()) return false;
  if (mat.kind === 'quicktest' || mat.kind === 'exam') {
    openStoredQuickTest(mat, lId);
    if (typeof edSetMode === 'function') edSetMode('edit');
    return true;
  }
  const sheet = document.getElementById('printArea');
  sheet.innerHTML = mat.html;
  rerenderAllFigures(sheet);
  refreshFigureWarnings(sheet);
  ensureWorksheetDecor();
  setSelfCheckVisible(!!sheet.querySelector('.ws-selfcheck') && showSelfCheck);
  wvAfterOpenStored(mat, lId);   // Fassungen als Reiter (versions.js)
  wsSavedTo = mat.id && lId && !(mat.versions || []).length ? { lessonId: lId, matId: mat.id } : null;
  if (typeof edSetMode === 'function') edSetMode('edit');
  return true;
}

function createAssessmentFromWorksheet() {
  if (isExamSheet()) return createExamAssessment();
  const courseId = document.getElementById('aiCourseSelect').value;
  const course = state.courses.find(c => c.id === courseId);
  if (!course) return;
  const title = document.getElementById('wsHeaderTitle').textContent.trim() || 'Test / Klassenarbeit';
  recalcWorksheetPoints();
  const ptsText = document.getElementById('wsHeaderPoints').textContent;
  const maxMatch = ptsText.match(/\/\s*(\d+(?:[.,]\d+)?)/);
  const maxPts = maxMatch ? parseFloat(maxMatch[1].replace(',', '.')) : 20;

  // Kurztest: wie „Neuer Vokabeltest“ im Notenrechner (zweite Kategorie, Gewicht 0,25) und mit Notenschlüssel
  const gradeKey = isQuickTestSheet() ? currentQuickTestGradeKey() : null;
  const targetCat = gradeKey && course.categories.length > 1 ? course.categories[1] : course.categories[0];
  const ass = {
    id: uid('ass'),
    title,
    categoryId: targetCat.id,
    weight: gradeKey ? 0.25 : 1,
    date: toISODate(new Date()),
    mode: 'points',
    maxPoints: maxPts
  };
  if (gradeKey) ass.gradeKey = { scheme: gradeKey.scheme, thresholds: gradeKey.thresholds };
  course.assessments.push(ass);

  state.activeCourseId = course.id;
  commitChange(true);
  renderGrades();
  showToast(gradeKey
    ? `Notenspalte „${title}“ (max. ${formatPoints(maxPts)} Pkt.) in „${targetCat.name}“ mit Gewicht 0,25 und deinem Notenschlüssel angelegt. Punkte eintragen, die Note rechnet die App. Kategorie und Gewicht änderst du per Klick auf die Spalte.`
    : `Bewertungsspalte „${title}“ (max. ${maxPts} Pkt.) im Notenrechner angelegt!`);
}

function exportWorksheetDoc() {
  if (activeLessonPlan) return exportLessonPlanDoc();
  // echte .docx im Drucklayout (docx.js), bei Fehlern das alte .doc
  if (typeof exportWorksheetDocx === 'function') return exportWorksheetDocx();
  return exportWorksheetDocLegacy();
}

/* Altes Word-Format (HTML als .doc): Rückfall, wenn die .docx-Erzeugung scheitert */
function exportWorksheetDocLegacy() {
  if (matExportDoc()) return;   // Merkkarten, Tafelbild (materials.js)
  if (wvExportDoc()) return;    // alle Fassungen eines Arbeitsblatts (versions.js)
  const title = document.getElementById('wsHeaderTitle').textContent.trim() || 'Arbeitsblatt';
  const content = document.getElementById('printArea').innerHTML;
  const sheetCls = document.getElementById('printArea').classList;
  const testCss = isQuickTestSheet()
    ? ' .ws-test-meta .qt-group-cell{display:none;} .ws-test-meta .qt-group-cell.qt-has-group{display:block;} .ws-gradekey table{border-collapse:collapse;} .ws-gradekey td,.ws-gradekey th{border:1px solid #94a3b8; padding:2px 6px; text-align:center;} .ws-sp-note{font-style:italic; color:#7c2d12;}'
      + (showSolutions ? '' : ' .ws-gradekey{display:none;} .ws-sp-note{display:none;}')
      // Nachteilsausgleich (von Hand oder Förderfassung): größere Schrift bzw. mehr Platz auch in Word
      + (sheetCls.contains('ws-nta') || sheetCls.contains('ws-nta-font') ? ' body{font-size:14pt;}' : '')
      + (sheetCls.contains('ws-nta') || sheetCls.contains('ws-nta-space') ? ' .writing-line{height:40px;}' : '')
      // Klassenarbeit: AFB nur, wenn sichtbar geschaltet; Erwartungshorizont als Tabelle
      + (sheetCls.contains('ws-afb-on') ? ' .ws-afb{font-size:8pt; border:1px solid #94a3b8; padding:0 4px; margin-left:6px;}' : ' .ws-afb{display:none;}')
      + ' .ws-eh table{border-collapse:collapse; width:100%;} .ws-eh td,.ws-eh th{border:1px solid #94a3b8; padding:2px 5px;} .ws-eh-title{font-weight:bold; margin-top:4px;} .ws-eh-meta{font-size:9pt; color:#475569;} .ex-meta{display:none;}'
    : '';
  downloadWorksheetDoc(title, content, showPoints, showSolutions, testCss);
}

/* Word-Export: gleiche Gestaltung wie im Druck, ohne Kastenrahmen und Editor-Zubehör */
function downloadWorksheetDoc(title, content, withPoints, withSolutions, extraCss = '') {
  const tpl = document.createElement('template');
  tpl.innerHTML = content;
  tpl.content.querySelectorAll('.no-print, .ws-block-controls').forEach(el => el.remove());
  if (!showSelfCheck) tpl.content.querySelectorAll('.ws-selfcheck').forEach(el => el.remove());
  wsSchoolLogoForDoc(tpl.content);
  tpl.content.querySelectorAll('p.ws-ex-hidden, li.ws-ex-hidden, div.ws-ex-hidden, tr.ws-ex-hidden, ul.ws-ex-hidden, ol.ws-ex-hidden, table.ws-ex-hidden').forEach(el => el.remove());   // entfernte Beispielsätze
  // Bilder (Logo, Fuchs) mit voller Adresse, damit Word sie findet
  tpl.content.querySelectorAll('img[src]').forEach(img => {
    if (img.dataset.keepSize) return;   // Schullogo: eingebettet, Größe passt schon
    img.setAttribute('src', new URL(img.getAttribute('src'), location.href).href);
    if (img.closest('.ws-brand')) { img.width = 48; img.height = 48; }
    else if (img.closest('.ws-fox-end')) { img.width = 80; img.height = 80; }
    else { img.width = 64; img.height = 64; }
  });
  tpl.content.querySelectorAll('.ws-head-art, .ws-type-ico').forEach(el => el.remove());
  // Word zeigt kein eingebettetes SVG: Gesichter im Selbstcheck als Zeichen
  tpl.content.querySelectorAll('.ws-selfcheck tr').forEach(tr => {
    tr.querySelectorAll('td.ws-face').forEach((td, i) => { td.textContent = ['☺', '○', '☹'][i] || '○'; });
  });
  // Fachfarbe (bzw. Petrol oder Grau) auch im Word-Export
  const sheetEl = document.getElementById('printArea');
  const css = getComputedStyle(sheetEl);
  const acc = css.getPropertyValue('--ws-accent').trim() || '#0c7f92';
  const pick = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
  const themeCss = (str) => str.replaceAll('#0c7f92', acc).replaceAll('#08606f', pick('--ws-accent-ink', '#08606f'))
    .replaceAll('#e6f3f5', pick('--ws-accent-soft', '#e6f3f5')).replaceAll('#8cc9d3', pick('--ws-accent-line', '#8cc9d3'));
  const docHtml = themeCss(`
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'><title>${escapeHtml(title)}</title>
    <style>body{font-family:Arial,sans-serif; font-size:11pt;} .ws-block{margin-bottom:16px;} .no-print{display:none;} .writing-line{border-bottom:1px solid #555; height:28px;} .blank-inline{border-bottom:1px solid #111;} .ws-task-head{border-bottom:1px solid #8cc9d3; color:#08606f; font-weight:bold; margin-bottom:6px;} .ws-num{background:#0c7f92; color:#fff; padding:0 6px; font-weight:bold;} .ws-level{color:#e8592a;} .ws-ex{color:#08606f; font-style:italic;} .ws-block[data-type="info"]{background:#e6f3f5; padding:8px;} .ws-fox-bubble{border:1px solid #f26b38; padding:4px 8px;} .ws-selfcheck td{border-bottom:1px solid #ddd; padding:4px;} .ws-brand span{font-size:8pt; color:#08606f; font-weight:bold;} table.ws-vocab{border-collapse:collapse; width:100%;} .ws-vocab th{background:#0c7f92; color:#fff; font-size:9pt; text-align:left;} .ws-vocab th,.ws-vocab td{border:1px solid #8cc9d3; padding:3px 6px; vertical-align:top;} .ws-vocab td.v-word{font-weight:bold; color:#08606f;} .ws-vocab td.v-example{font-style:italic;} .ws-vocab .v-fold{border-left:2px dashed #555;} .vocab-del,.v-scissors{display:none;}${withPoints ? '' : ' .ws-points{display:none;}'}${withSolutions ? ' .ws-fill,.ws-sol-lines{color:#c8102e; font-family:"Segoe Print",cursive;}' : ' .ws-solution-box{display:none;} .ws-fill{visibility:hidden;}'}${extraCss}</style>
    </head><body>${tpl.innerHTML}</body></html>
  `);
  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword' });
  downloadBlob(blob, `${safeFileName(title)}.doc`);
}
