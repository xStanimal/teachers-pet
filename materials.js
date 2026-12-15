/* =========================================================
   MATERIALARTEN: Vokabelliste, Merkkarten zum Ausschneiden, Tafelbild
   - Vokabelliste (vocab_list): echte Tabelle Wort | Lautschrift | Deutsch | Beispielsatz, Spalten an/aus,
     Abdeckspalte mit Knicklinie zum Selbsttest, aus der Kurztest-Kontrollliste mit einem Klick (ohne KI),
     Lautschrift und Beispielsätze per KI ergänzen, „📝 Test daraus“ geht den Weg zurück.
   - Merkkarten (rule_card): kompakte Regelkarten in Viertel- oder halber Seite, Schrift passt sich der Karte an,
     im Druck jede Karte mehrfach mit Schnittlinien.
   - Tafelbild (board): Querformat 16:9 mit Überschrift, Leitfrage, Kästen, Pfeilen und Merksatz, Kreidefarben
     auf dunkler Tafel oder hell fürs Heft. Kästen verschiebbar, Pfeile zeichnet die App (SVG, nur createElementNS).
     Präsentieren (Vollbild, auch Schritt für Schritt), Folie A4 quer, Hefteintrag 2 pro Seite.
   Alles liegt im normalen Editor (#printArea) und wird wie ein Arbeitsblatt an der Stunde gespeichert.
   Wird nach exam.js geladen.
   ========================================================= */

const MAT_TYPES = ['vocab_list', 'rule_card', 'board'];
const MAT_PHOTO_TYPES = ['vocab_list', 'rule_card'];   // Buchseiten-Foto und Kontrollliste wie beim Kurztest
const MAT_KIND_OF_TYPE = { vocab_list: 'vocab', rule_card: 'cards', board: 'board' };
const MAT_LANG_SUBJECTS = { englisch: 'Englisch', franzoesisch: 'Französisch', spanisch: 'Spanisch', latein: 'Latein' };

const MAT_KIND_ICONS = { lessonplan: '📋', quicktest: '📝', exam: '🎓', vocab: '📒', cards: '🗂️', board: '🖍️' };
const MAT_KIND_NAMES = { vocab: 'Vokabelliste', cards: 'Merkkarten', board: 'Tafelbild' };

function isMaterialType(type) {
  return MAT_TYPES.includes(type);
}

/* ---------- Schemas ---------- */

const AI_VOCAB_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Titel der Liste, z. B. "Unit 2: At the zoo".' },
    notes: { type: 'string', description: 'Annahmen oder Hinweise an die Lehrkraft, sonst leer.' },
    kind: { type: 'string', enum: ['vocab', 'terms'], description: 'vocab = Fremdsprache mit deutscher Bedeutung, terms = Fachbegriffe mit Erklärung.' },
    wordLabel: { type: 'string', description: 'Spaltenname für das Wort, z. B. "Englisch" oder "Begriff".' },
    phonLabel: { type: 'string', description: '"Lautschrift", bei Latein "Formen", bei Fachbegriffen leer.' },
    meaningLabel: { type: 'string', description: '"Deutsch" oder "Erklärung".' },
    exampleLabel: { type: 'string', description: '"Beispielsatz" oder "Beispiel".' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          word: { type: 'string' },
          phon: { type: 'string', description: 'Lautschrift in IPA zwischen Schrägstrichen bzw. Formen (Latein), sonst leer.' },
          meaning: { type: 'string' },
          example: { type: 'string', description: 'Kurzer Beispielsatz, das Lernwort in <b>…</b>.' }
        },
        required: ['word', 'phon', 'meaning', 'example']
      }
    },
    tip: { type: 'string', description: 'Ein kurzer Lerntipp des Fuchses (höchstens 15 Wörter), sonst leer.' }
  },
  required: ['title', 'notes', 'kind', 'wordLabel', 'phonLabel', 'meaningLabel', 'exampleLabel', 'items', 'tip']
};

const AI_CARDS_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Gemeinsamer Titel, z. B. "Simple Past".' },
    notes: { type: 'string', description: 'Annahmen oder Hinweise an die Lehrkraft, sonst leer.' },
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Überschrift der Karte.' },
          html: { type: 'string', description: 'Regel bzw. Merksatz, knapp, als einfaches HTML.' },
          examples: { type: 'array', items: { type: 'string' }, description: '2 bis 4 kurze Beispiele.' },
          extra: { type: 'string', description: 'Eine Zeile mit Signalwörtern, Achtung-Hinweis oder Eselsbrücke, sonst leer.' },
          tip: { type: 'string', description: 'Sehr kurzer Fuchs-Tipp (höchstens 10 Wörter), sonst leer.' }
        },
        required: ['title', 'html', 'examples', 'extra', 'tip']
      }
    }
  },
  required: ['title', 'notes', 'cards']
};

const TB_COLORS = ['white', 'yellow', 'blue', 'red', 'green'];
const TB_COLOR_NAMES = { white: 'Weiß', yellow: 'Gelb', blue: 'Blau', red: 'Rot', green: 'Grün' };
const TB_LAYOUTS = { flow: 'Ablauf', center: 'Mindmap', tree: 'Hierarchie', columns: 'Spalten', cycle: 'Kreislauf', free: 'Frei' };
const TB_EDGE_KINDS = ['arrow', 'line', 'both'];

const AI_BOARD_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Überschrift des Tafelbilds.' },
    notes: { type: 'string', description: 'Annahmen oder Hinweise an die Lehrkraft, sonst leer.' },
    question: { type: 'string', description: 'Leitfrage bzw. Stundenfrage, sonst leer.' },
    layout: { type: 'string', enum: Object.keys(TB_LAYOUTS) },
    nodes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Kurze Kennung, z. B. "n1".' },
          heading: { type: 'string', description: 'Fette Kopfzeile des Kastens, darf leer sein.' },
          text: { type: 'string', description: 'Inhalt, knapp, einfaches HTML.' },
          color: { type: 'string', enum: TB_COLORS },
          style: { type: 'string', enum: ['box', 'plain'] },
          parent: { type: 'string', description: 'Nur bei layout "tree": id des übergeordneten Kastens, sonst leer.' },
          x: { type: 'integer', description: 'Nur bei layout "free": Mitte waagerecht in Prozent (0–100).' },
          y: { type: 'integer', description: 'Nur bei layout "free": Mitte senkrecht in Prozent (0–100).' }
        },
        required: ['id', 'heading', 'text', 'color', 'style', 'parent']
      }
    },
    edges: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          label: { type: 'string', description: 'Kurze Pfeilbeschriftung, sonst leer.' },
          kind: { type: 'string', enum: TB_EDGE_KINDS }
        },
        required: ['from', 'to', 'label', 'kind']
      }
    },
    summary: { type: 'string', description: 'Merksatz bzw. Ergebnis unten, ein bis zwei Sätze, sonst leer.' }
  },
  required: ['title', 'notes', 'question', 'layout', 'nodes', 'edges', 'summary']
};

function matSchema(type) {
  return type === 'vocab_list' ? AI_VOCAB_SCHEMA : (type === 'rule_card' ? AI_CARDS_SCHEMA : AI_BOARD_SCHEMA);
}

/* ---------- Prompts (feste App-Texte; Nutzerdaten stehen nur im Kontext) ---------- */

function materialSystemInstruction(type) {
  const common = `QUALITÄT
- Fachliche Korrektheit hat Vorrang. Erfinde keine Fakten oder Lehrwerksinhalte.
- Passe Sprache und Umfang an Jahrgangsstufe, Schulform und Lernstand aus dem KLASSENPROFIL an (fehlt es, an die Klassenstufe aus dem Kursnamen).
- Bau auf dem auf, was laut Stundenkontext behandelt wurde. Nutze Wortschatz, Begriffe und Beispiele aus den genannten Buchseiten und Materialien.
- Fehlen wichtige Informationen, triff eine sinnvolle Annahme und nenne sie kurz in "notes".
- Schreibe keine Namen von Schülerinnen und Schülern.
- Du machst keine Layoutangaben, das Layout übernimmt die App. Keine Skripte, Styles, Bilder oder SVG.`;

  if (type === 'vocab_list') {
    return `Du bist eine erfahrene Lehrkraft an einer deutschen Schule und erstellst Lernlisten zum Abschreiben, Abdecken und Üben: Vokabellisten für Fremdsprachen bzw. Fachbegriff-Listen für Sachfächer.

${common}

VOKABELN (Fremdsprache laut Klassenprofil bzw. Kursname, kind "vocab")
- Spalten: Wort in der Fremdsprache (wordLabel = Name der Sprache), Lautschrift (phonLabel "Lautschrift"), deutsche Bedeutung (meaningLabel "Deutsch"), Beispielsatz in der Fremdsprache (exampleLabel "Beispielsatz").
- Wort so, wie es im Vokabelheft steht: englische Verben mit "to", französische und spanische Nomen mit Artikel, unregelmäßige Formen in Klammern, wenn im Lehrwerk üblich, z. B. "to go (went, gone)".
- Lautschrift in IPA zwischen Schrägstrichen, z. B. /ɡəʊ/. Englisch in britischer Aussprache, wenn nichts anderes erkennbar ist. Prüfe jede Lautschrift sorgfältig. Bist du unsicher, lass das Feld leer statt zu raten.
- Latein: keine Lautschrift. phonLabel "Formen" mit Stammformen bzw. Genitiv und Genus, z. B. "amāre, amō, amāvī" oder "-ae f.".
- Deutsch: die im Lehrwerk üblichen Bedeutungen, knapp, mehrere durch Komma getrennt.
- Beispielsatz: kurz (höchstens 10 Wörter), nur Wortschatz und Grammatik, die die Klasse schon kennt. Das Lernwort steht fett in <b>…</b>. Kein anderes HTML.

FACHBEGRIFFE (andere Fächer, kind "terms")
- Spalten: Begriff (wordLabel "Begriff"), Erklärung in einem altersgerechten Satz (meaningLabel "Erklärung"), Beispiel (exampleLabel "Beispiel"). phonLabel und phon bleiben leer.

AUSWAHL DER WÖRTER
- Steht im Kontext eine Liste BESTÄTIGTE WÖRTER, übernimmst du genau diese Wörter in genau dieser Reihenfolge. Lass keins weg und füge keins hinzu. Die Bedeutung übernimmst du, nur wenn sie fehlt, ergänzt du sie. Du ergänzt Lautschrift bzw. Formen und Beispielsatz.
- Ohne diese Liste nimmst du die Wörter aus den genannten Buchseiten, Stunden und Materialien, typisch 12 bis 30 Wörter in der Reihenfolge des Lehrwerks.

TIPP
- "tip" ist ein kurzer, freundlicher Lerntipp aus Sicht eines Fuchs-Maskottchens, z. B. "Knick die rechte Spalte um und teste dich selbst!".

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt mit den Feldern title, notes, kind, wordLabel, phonLabel, meaningLabel, exampleLabel, items (word, phon, meaning, example) und tip.`;
  }

  if (type === 'rule_card') {
    return `Du bist eine erfahrene Lehrkraft an einer deutschen Schule und erstellst Merkkarten: kompakte Regelkarten, die die Schülerinnen und Schüler ausschneiden und ins Heft kleben.

${common}

MERKKARTEN
- Eine Karte ist ungefähr 9 × 13 cm groß (eine Viertel-A4-Seite). Schreib knapp: höchstens etwa 70 Wörter pro Karte einschließlich Beispielen.
- Je Regel eine Karte. Geht es im Auftrag um eine einzige Regel, erstellst du genau eine Karte, sonst höchstens vier.
- title: kurze Überschrift, z. B. "Simple Past: Bildung".
- html: die Regel in 1 bis 3 kurzen Sätzen oder als kleine Tabelle (höchstens 4 Zeilen und 3 Spalten), gern mit Formel-Schema wie "Verb + -ed". Das Entscheidende markierst du mit <span class='mk-hl'>…</span> (z. B. Endungen, Signalwörter). Erlaubtes HTML: p, b, i, u, br, ul, li, table, tr, th, td, span.
- examples: 2 bis 4 kurze Beispiele, das Entscheidende in <b>…</b>.
- extra: eine Zeile mit Signalwörtern, einem Achtung-Hinweis oder einer Eselsbrücke, sonst leer.
- tip: sehr kurzer Tipp eines Fuchs-Maskottchens (höchstens 10 Wörter), sonst leer. Höchstens bei jeder zweiten Karte.
- Steht im Kontext BESTÄTIGTE REGELN, baust du die Karten genau aus diesen Regeln.

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt mit den Feldern title, notes und cards (title, html, examples, extra, tip).`;
  }

  return `Du bist eine erfahrene Lehrkraft an einer deutschen Schule und entwirfst Tafelbilder: das, was am Ende der Stunde übersichtlich an der Tafel steht. Es wird als Folie gezeigt und von den Schülerinnen und Schülern ins Heft übernommen.

${common}

AUFBAU
- title: Überschrift (Thema der Stunde). question: Leitfrage bzw. Stundenfrage, wenn sinnvoll, sonst leer. summary: Merksatz bzw. Ergebnis in 1 bis 2 Sätzen, sonst leer.
- nodes: 3 bis 8 Kästen. Jeder Kasten hat eine kurze Kopfzeile (heading, darf leer sein) und knappen Inhalt (text): Stichworte statt Sätze, höchstens etwa 25 Wörter pro Kasten. Erlaubtes HTML in text: b, i, u, br, ul, li und <span class='tb-c-FARBE'>…</span> zum farbigen Hervorheben einzelner Wörter (FARBE: yellow, blue, red, green).
- Wähle das layout, das zur Struktur des Inhalts passt:
  flow = Ablauf, Kette oder Ursache → Wirkung (Reihenfolge der nodes = Reihenfolge, die Pfeile ergänzt die App),
  center = Mindmap (erster Kasten = Mitte, die übrigen ringsum),
  tree = Hierarchie bzw. Ober- und Unterbegriffe (erster Kasten oben, parent gibt den übergeordneten Kasten an),
  columns = Gegenüberstellung oder Vergleich (2 bis 4 Spalten nebeneinander),
  cycle = Kreislauf (Reihenfolge im Uhrzeigersinn, die Pfeile ergänzt die App),
  free = eigene Anordnung, dann x und y als Mittelpunkt in Prozent angeben.
- edges: nur zusätzliche Pfeile, die die App nicht schon aus dem layout ergänzt (z. B. Rückkopplung, Querverbindung), mit kurzer Beschriftung, wenn sie hilft. kind: arrow = Pfeil, line = Linie ohne Spitze, both = Doppelpfeil.

FARBEN WIE MIT KREIDE
- white = normaler Inhalt, yellow = Wichtiges und Oberbegriffe, blue und green = Kategorien oder Gruppen, red = Achtung, Fehler, Gegensatz. Setze Farben sparsam und einheitlich ein.

ANTWORTFORMAT
Antworte ausschließlich als JSON-Objekt mit den Feldern title, notes, question, layout, nodes (id, heading, text, color, style, parent, bei free auch x und y), edges (from, to, label, kind) und summary.`;
}

/* Zusätze im Kontext (Nutzertext, läuft durch den Namensfilter) */
function materialContextLines(type) {
  let t = '';
  const list = typeof qtCleanList === 'function' ? qtCleanList(qtList) : null;
  if (type === 'vocab_list' && list) {
    const pairs = list.pairs.filter(p => p.on);
    if (pairs.length) {
      t += `\nLISTENART: ${list.pairKind === 'vocab' ? 'Vokabeln' : 'Fachbegriffe'}\n`;
      t += `BESTÄTIGTE WÖRTER (genau diese, in dieser Reihenfolge; ${escapeLabel(list.leftLabel)} = ${escapeLabel(list.rightLabel)}):\n`;
      pairs.forEach((p, i) => { t += `${i + 1}. ${p.left} = ${p.right}\n`; });
    }
  }
  if (type === 'rule_card' && list) {
    const rules = list.rules.filter(r => r.on);
    if (rules.length) {
      t += '\nBESTÄTIGTE REGELN (aus der Buchseite, von der Lehrkraft geprüft):\n';
      rules.forEach(r => { t += `- ${QT_RULE_KINDS[r.kind] || 'Regel'}: ${r.text}\n`; });
    }
  }
  return t;
}

function escapeLabel(s) {
  return String(s || '').replace(/[\r\n]+/g, ' ').trim();
}

/* ---------- Erzeugen ---------- */

async function runMaterialGeneration(type) {
  if (activeLessonPlan && !closeLessonPlan()) return;
  if (!closeQuickTest() || !closeWsVersions()) return;
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  const effort = currentAiThinking(aiCfg, model);
  draftNewSession();   // drafts.js

  const btn = document.getElementById('aiGenerateBtn');
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  btn.disabled = true;
  status.style.display = 'block';
  const what = { vocab_list: 'die Vokabelliste', rule_card: 'die Merkkarten', board: 'das Tafelbild' }[type];
  setStatus(`⏳ ${aiModelLabel(model)} erstellt ${what}…`);

  const { systemInstruction, contextText, course } = buildAiPromptPayload({ type });
  try {
    const { text, usedFallback } = await aiGenerate({
      cfg: aiCfg, model, system: systemInstruction, userText: contextText, schema: matSchema(type),
      effort, timeoutMs: aiProvider(model) === 'anthropic' ? 600000 : 300000, onStatus: setStatus, onProgress: setStatus
    });
    const parsed = parseAiJson(text);
    let info;
    if (type === 'vocab_list') {
      const data = vocabNormalize(parsed);
      renderVocabSheet(data, course, { phon: data.items.some(i => i.phon), example: data.items.some(i => i.example) });
      info = `✅ Vokabelliste mit ${data.items.length} ${data.kind === 'vocab' ? 'Wörtern' : 'Begriffen'} fertig. Spalten schaltest du an der Liste an und aus, „Abdecken“ legt eine Knickspalte zum Selbsttest an.`;
    } else if (type === 'rule_card') {
      const cards = cardsNormalize(parsed);
      renderCardsSheet(cards, course, parsed.title);
      info = `✅ ${cards.length === 1 ? 'Merkkarte' : `${cards.length} Merkkarten`} fertig. Im Druck kommt jede Karte ${mkCopies()}× aufs Blatt, mit Schnittlinien.`;
    } else {
      const board = boardNormalize(parsed);
      renderBoardSheet(board, course);
      info = '✅ Tafelbild fertig. Kästen lassen sich am Griff ⠿ verschieben, Text direkt anklicken. „🖥️ Präsentieren“ zeigt es als Folie im Vollbild.';
    }
    setStatus((usedFallback ? `⚠️ Notlösung mit ${aiModelLabel(AI_FALLBACK_MODEL)}, bitte genau prüfen. ` : '') + info + (parsed.notes ? ` Hinweis der KI: ${parsed.notes}` : ''));
  } catch (err) {
    setStatus('❌ Fehler: ' + (err.name === 'AbortError' ? 'Zeitüberschreitung, bitte erneut versuchen.' : (err.message || err)));
  } finally {
    btn.disabled = false;
  }
}

/* Gemeinsamer Blattkopf für alle drei Arten */
function matPrepareSheet(course, title, mode) {
  if (isQuickTestSheet()) setQuickTestLayout(false);
  document.getElementById('wsHeaderSubject').textContent = course ? course.name : 'Unterrichtsmaterial';
  setWsHeaderSubjectHint(course);
  document.getElementById('wsHeaderTitle').textContent = title || 'Material';
  const headBox = document.querySelector('#printArea .a4-header-box');
  if (headBox) delete headBox.dataset.kind;
  const container = document.getElementById('wsBlocksContainer');
  container.innerHTML = '';
  ['mkSize', 'mkCopies'].forEach(k => { delete container.dataset[k]; });
  matSetMode(mode);
  return container;
}

/* ---------- Modus des Editors: normal, Merkkarten oder Tafelbild ---------- */

function matDetectMode() {
  const sheet = document.getElementById('printArea');
  if (!sheet) return null;
  if (sheet.querySelector('#wsBlocksContainer .tb-canvas')) return 'board';
  if (sheet.querySelector('#wsBlocksContainer .mk-card')) return 'cards';
  return null;
}

function matSetMode(mode) {
  const sheet = document.getElementById('printArea');
  const modal = document.getElementById('aiAssistantModal');
  if (!sheet || !modal) return;
  sheet.classList.toggle('ws-cards-mode', mode === 'cards');
  sheet.classList.toggle('ws-board-mode', mode === 'board');
  modal.classList.toggle('mat-cards', mode === 'cards');
  modal.classList.toggle('mat-board', mode === 'board');
  if (mode === 'cards') mkRefreshToolbar();
  if (mode === 'board') tbRefreshToolbar();
}

/* Aus ensureWorksheetDecor: nach jedem Laden eines Blatts Modus und Zeichnung herstellen */
function matSyncMode() {
  const mode = matDetectMode();
  matSetMode(mode);
  if (mode === 'board') requestAnimationFrame(tbRefreshAll);
  if (mode === 'cards') requestAnimationFrame(() => document.querySelectorAll('#printArea .mk-card').forEach(mkFit));
  document.querySelectorAll('#printArea .ws-vocab-block').forEach(vocabEnsureControls);
}

/* Druckknopf unten und Word-Export: Merkkarten und Tafelbild haben eigene Wege */
function matPrintCurrent() {
  const mode = matDetectMode();
  if (mode === 'cards') { mkPrint(); return true; }
  if (mode === 'board') { tbPrint('foil'); return true; }
  return false;
}

/* Vor dem Speichern: Titel des Tafelbilds in den (versteckten) Blattkopf, Art fürs Anzeigen */
function matBeforeSave() {
  const mode = matDetectMode();
  if (mode === 'board') {
    const t = document.querySelector('#printArea .tb-title');
    if (t && t.textContent.trim()) document.getElementById('wsHeaderTitle').textContent = `Tafelbild: ${t.textContent.trim()}`;
    tbCancelArrow();
    document.querySelectorAll('.tb-edge-pop').forEach(p => p.remove());
    return 'board';
  }
  if (mode === 'cards') return 'cards';
  if (document.querySelector('#printArea .ws-vocab-block')) return 'vocab';
  return null;
}

/* Art des Materials ohne Eingriff in den Editor (für Entwürfe, drafts.js) */
function matDraftKind() {
  const mode = matDetectMode();
  if (mode) return mode;
  return document.querySelector('#printArea .ws-vocab-block') ? 'vocab' : null;
}

/* Word-Export für Merkkarten und Tafelbild (Arbeitsblätter und Vokabellisten laufen über den normalen Export) */
function matExportDoc() {
  const mode = matDetectMode();
  if (!mode) return false;
  const title = document.getElementById('wsHeaderTitle').textContent.trim() || (mode === 'board' ? 'Tafelbild' : 'Merkkarten');
  if (mode === 'cards') {
    const cards = Array.from(document.querySelectorAll('#printArea .mk-card')).map(c => matStripEditing(c.cloneNode(true)).querySelector('.mk-inner').innerHTML);
    let rows = '';
    for (let i = 0; i < cards.length; i += 2) {
      rows += `<tr>${[cards[i], cards[i + 1]].map(h => `<td class="mk-cell">${h || ''}</td>`).join('')}</tr>`;
    }
    const css = ' table.mk-doc{border-collapse:separate; border-spacing:10px;} td.mk-cell{width:50%; vertical-align:top; border:2px solid #0c7f92; padding:8px;} .mk-head{background:#e6f3f5; padding:4px 6px; font-weight:bold; color:#08606f;} .mk-ico{display:none;} .mk-label{font-size:8pt; font-weight:bold; color:#08606f;} .mk-hl{background:#e6f3f5; font-weight:bold;} .mk-extra{border-left:3px solid #e8592a; padding-left:6px;} .mk-tip img{display:none;} .mk-rule td,.mk-rule th{border:1px solid #8cc9d3; padding:2px 4px;}';
    downloadWorksheetDoc(title, `<h2>${escapeHtml(title)}</h2><table class="mk-doc">${rows}</table>`, false, true, css);
    return true;
  }
  const canvas = tbCanvas();
  const pick = (sel) => { const el = canvas.querySelector(sel); return el ? el.innerHTML : ''; };
  const nodes = tbNodes(canvas).map(el => {
    const body = el.querySelector('.tb-node-body');
    return `<td class="tb-cell">${body ? body.innerHTML : ''}</td>`;
  });
  let rows = '';
  for (let i = 0; i < nodes.length; i += 3) rows += `<tr>${nodes.slice(i, i + 3).join('')}</tr>`;
  const css = ' .tb-q{font-style:italic;} table.tb-doc{border-collapse:separate; border-spacing:8px; width:100%;} td.tb-cell{border:2px solid #0c7f92; padding:6px; vertical-align:top;} .tb-h{font-weight:bold; color:#08606f;} .tb-sum{border:2px solid #e8592a; padding:6px; margin-top:10px;}';
  downloadWorksheetDoc(title, `<h2>${pick('.tb-title')}</h2>${vocabText(pick('.tb-question')) ? `<p class="tb-q">${pick('.tb-question')}</p>` : ''}<table class="tb-doc">${rows}</table>${vocabText(pick('.tb-summary')) ? `<div class="tb-sum">${pick('.tb-summary')}</div>` : ''}`, false, true, css);
  return true;
}

/* Ein oder mehrere Druckblätter über das vorhandene Druckpaket (#lpBundle) drucken */
function matPrintSheets(sheets) {
  const bundle = document.getElementById('lpBundle');
  bundle.innerHTML = '';
  sheets.forEach(s => bundle.appendChild(s));
  document.body.classList.add('lp-print-bundle');
  const done = () => {
    document.body.classList.remove('lp-print-bundle');
    bundle.innerHTML = '';
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  window.print();
}

function matSheetShell(extraClass) {
  const ws = document.getElementById('printArea');
  const sheet = document.createElement('div');
  sheet.className = ws.className.replace(/\bws-(cards|board)-mode\b/g, '').replace(/\bhide-solutions\b/g, '') + ' mat-print ' + extraClass;
  const st = ws.getAttribute('style');
  if (st) sheet.setAttribute('style', st);
  return sheet;
}

function matStripEditing(root) {
  root.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
  root.querySelectorAll('[contenteditable]').forEach(el => el.removeAttribute('contenteditable'));
  root.querySelectorAll('.no-print').forEach(el => el.remove());
  return root;
}

/* =========================================================
   VOKABELLISTE
   ========================================================= */

const VOCAB_COLS = ['word', 'phon', 'meaning', 'example'];
const VOCAB_WIDTHS = { word: 22, phon: 17, meaning: 24, example: 37, write: 21 };

function vocabCourseLang(course) {
  const subj = course ? detectCourseSubject(course) : detectSubject('');
  return MAT_LANG_SUBJECTS[subj.key] || '';
}

function vocabNormalize(raw) {
  raw = raw || {};
  const str = (v, max = 300) => String(v ?? '').trim().slice(0, max);
  const kind = raw.kind === 'terms' ? 'terms' : 'vocab';
  const items = (Array.isArray(raw.items) ? raw.items : []).map(it => ({
    word: escapeHtml(str(it && it.word)),
    phon: escapeHtml(str(it && it.phon, 120)),
    meaning: escapeHtml(str(it && it.meaning)),
    example: sanitizeAiHtml(str(it && it.example, 400))
  })).filter(it => it.word || it.meaning).slice(0, 200);
  return {
    title: str(raw.title, 160) || (kind === 'vocab' ? 'Vokabeln' : 'Fachbegriffe'),
    kind,
    labels: {
      word: str(raw.wordLabel, 40) || (kind === 'vocab' ? 'Wort' : 'Begriff'),
      phon: str(raw.phonLabel, 40) || 'Lautschrift',
      meaning: str(raw.meaningLabel, 40) || (kind === 'vocab' ? 'Deutsch' : 'Erklärung'),
      example: str(raw.exampleLabel, 40) || (kind === 'vocab' ? 'Beispielsatz' : 'Beispiel')
    },
    items,
    tip: str(raw.tip, 200)
  };
}

const VOCAB_CTRL_HTML = `
    <div class="ws-block-controls no-print vocab-controls">
      <span style="font-weight:700; color:#334155;">📒 Lernliste</span>
      <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center;">
        <button type="button" class="btn btn-xs vocab-col-btn" data-col="phon" onclick="vocabToggleCol(this)">Lautschrift</button>
        <button type="button" class="btn btn-xs vocab-col-btn" data-col="example" onclick="vocabToggleCol(this)">Beispielsatz</button>
        <select class="btn btn-xs vocab-cover-sel" onchange="vocabSetCover(this)" title="Spalte zum Umknicken: Wörter verdecken und sich selbst abfragen">
          <option value="">✂️ Abdecken: aus</option>
          <option value="meaning">✂️ Bedeutung abdecken</option>
          <option value="word">✂️ Wort abdecken</option>
        </select>
        <button type="button" class="btn btn-xs" onclick="vocabAddRow(this)">+ Zeile</button>
        <button type="button" class="btn btn-xs btn-purple" onclick="vocabAiComplete(this)" title="Leere Felder für Lautschrift bzw. Formen und Beispielsatz von der KI füllen lassen. Was schon drinsteht, bleibt.">✨ Ergänzen</button>
        <button type="button" class="btn btn-xs" onclick="vocabToTest(this)" title="Diese Liste als Kontrollliste für einen Vokabeltest übernehmen">📝 Test daraus</button>
        <button type="button" class="btn btn-xs" onclick="moveWsBlock(this, -1)">▲</button>
        <button type="button" class="btn btn-xs" onclick="moveWsBlock(this, 1)">▼</button>
        <button type="button" class="btn btn-danger btn-xs" onclick="this.closest('.ws-block').remove()">✕</button>
      </div>
    </div>`;

/* Neues Blatt mit einer Vokabelliste (aus der KI oder aus der Kontrollliste) */
function renderVocabSheet(data, course, opts = {}) {
  const container = matPrepareSheet(course, data.title, null);
  if (opts.rules && opts.rules.length) {
    addWorksheetBlock('Merke', `<ul>${opts.rules.map(r => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`, 0, '', { type: 'info' });
    container.querySelectorAll('.ws-block .ws-solution-box').forEach(el => el.remove());
  }
  const block = document.createElement('div');
  block.className = 'ws-block ws-vocab-block';
  block.dataset.type = 'vocab';
  block.dataset.kind = data.kind;
  block.dataset.phon = opts.phon ? '1' : '0';
  block.dataset.example = opts.example ? '1' : '0';
  block.dataset.cover = opts.cover || '';
  VOCAB_COLS.forEach(c => { block.dataset['l' + c[0].toUpperCase() + c.slice(1)] = data.labels[c]; });
  block.innerHTML = `${VOCAB_CTRL_HTML}<div class="ws-block-body" contenteditable="true"><div class="ws-vocab-wrap"></div></div>`;
  container.appendChild(block);
  vocabRender(block, data.items);
  const body = block.querySelector('.ws-block-body');
  const tip = data.tip || (data.kind === 'vocab' ? 'Knick die Spalte um, schreib die Wörter auf und vergleiche!' : '');
  if (tip) body.insertAdjacentHTML('beforeend', foxHtml(`<b>Lerntipp:</b> ${escapeHtml(tip)}`, 'ws-fox-tip', 'buecher'));
  ensureWorksheetDecor();
  setPointsVisible(false);
  setSelfCheckVisible(false);
  if (!showSolutions) toggleSolutionsView();
  return block;
}

function vocabLabel(block, col) {
  if (col === 'write') return block.dataset.cover === 'word'
    ? `✎ ${block.dataset.lWord || 'Wort'}` : `✎ ${block.dataset.lMeaning || 'Deutsch'}`;
  return block.dataset['l' + col[0].toUpperCase() + col.slice(1)] || col;
}

/* Spaltenreihenfolge: Die abgedeckten Spalten stehen rechts hinter der Knicklinie */
function vocabColumns(block) {
  const phon = block.dataset.phon === '1', ex = block.dataset.example === '1';
  const cover = block.dataset.cover || '';
  const shown = { word: true, phon, meaning: true, example: ex };
  let order;
  if (cover === 'meaning') order = ['word', 'phon', 'example', 'write', 'meaning'];
  else if (cover === 'word') order = ['meaning', 'write', 'word', 'phon', 'example'];
  else order = ['word', 'phon', 'meaning', 'example'];
  order = order.filter(c => c === 'write' || shown[c]);
  const coveredFrom = cover ? order.indexOf(cover) : -1;
  return order.map((c, i) => ({ col: c, covered: coveredFrom > -1 && i >= coveredFrom, fold: i === coveredFrom }));
}

function vocabCellHtml(html) {
  return `<button type="button" class="vocab-del no-print" contenteditable="false" onclick="vocabDeleteRow(this)" title="Zeile löschen">✕</button>${html}`;
}

function vocabRender(block, rows) {
  const cols = vocabColumns(block);
  const total = cols.reduce((s, c) => s + VOCAB_WIDTHS[c.col], 0);
  const cls = (c) => `v-${c.col}${c.covered ? ' v-covered' : ''}${c.fold ? ' v-fold' : ''}`;
  const head = cols.map(c => `<th class="${cls(c)}" data-col="${c.col}">${c.fold ? '<span class="v-scissors" contenteditable="false">✂</span>' : ''}${escapeHtml(vocabLabel(block, c.col))}</th>`).join('');
  const body = rows.map(r => `<tr>${cols.map((c, i) => {
    const val = c.col === 'write' ? '' : (r[c.col] || '');
    return `<td class="${cls(c)}" data-col="${c.col}">${i === 0 ? vocabCellHtml(val) : val}</td>`;
  }).join('')}</tr>`).join('');
  block.querySelector('.ws-vocab-wrap').innerHTML = `<table class="ws-vocab">
    <colgroup>${cols.map(c => `<col style="width:${(VOCAB_WIDTHS[c.col] / total * 100).toFixed(1)}%">`).join('')}</colgroup>
    <thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  vocabEnsureControls(block);
}

/* Inhalt der Tabelle lesen (Kopfzeilen werden als Spaltennamen gemerkt) */
function vocabRead(block) {
  const table = block.querySelector('table.ws-vocab');
  if (!table) return [];
  table.querySelectorAll('thead th[data-col]').forEach(th => {
    const col = th.dataset.col;
    if (col === 'write') return;
    const clone = th.cloneNode(true);
    clone.querySelectorAll('.v-scissors').forEach(s => s.remove());
    const txt = clone.textContent.trim();
    if (txt) block.dataset['l' + col[0].toUpperCase() + col.slice(1)] = txt;
  });
  return Array.from(table.querySelectorAll('tbody tr')).map(tr => {
    const row = { word: '', phon: '', meaning: '', example: '' };
    tr.querySelectorAll('td[data-col]').forEach(td => {
      if (!(td.dataset.col in row)) return;
      const clone = td.cloneNode(true);
      clone.querySelectorAll('.vocab-del').forEach(b => b.remove());
      row[td.dataset.col] = clone.innerHTML.trim();
    });
    return row;
  });
}

function vocabEnsureControls(block) {
  if (!block.querySelector('.vocab-controls')) block.insertAdjacentHTML('afterbegin', VOCAB_CTRL_HTML);
  block.querySelectorAll('.vocab-col-btn').forEach(btn => {
    const on = block.dataset[btn.dataset.col] === '1';
    btn.classList.toggle('btn-success', on);
    btn.textContent = `${on ? '✓ ' : ''}${vocabLabel(block, btn.dataset.col)}`;
  });
  const sel = block.querySelector('.vocab-cover-sel');
  if (sel) {
    sel.value = block.dataset.cover || '';
    sel.options[1].textContent = `✂️ ${block.dataset.lMeaning || 'Deutsch'} abdecken`;
    sel.options[2].textContent = `✂️ ${block.dataset.lWord || 'Wort'} abdecken`;
  }
}

function vocabToggleCol(btn) {
  const block = btn.closest('.ws-vocab-block');
  const rows = vocabRead(block);
  const col = btn.dataset.col;
  block.dataset[col] = block.dataset[col] === '1' ? '0' : '1';
  vocabRender(block, rows);
}

function vocabSetCover(sel) {
  const block = sel.closest('.ws-vocab-block');
  const rows = vocabRead(block);
  block.dataset.cover = sel.value;
  vocabRender(block, rows);
}

function vocabAddRow(btn) {
  const block = btn.closest('.ws-vocab-block');
  const rows = vocabRead(block);
  rows.push({ word: '', phon: '', meaning: '', example: '' });
  vocabRender(block, rows);
  const cells = block.querySelectorAll('tbody tr:last-child td');
  if (cells[0]) { const r = document.createRange(); r.selectNodeContents(cells[0]); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
}

function vocabDeleteRow(btn) {
  const tr = btn.closest('tr');
  if (tr) tr.remove();
}

function vocabText(html) {
  const d = document.createElement('div');
  d.innerHTML = html || '';
  return d.textContent.replace(/\s+/g, ' ').trim();
}

/* Kontrollliste (Kurztest) → Lernliste, ohne KI */
function vocabFromQuickTestList() {
  const list = qtCleanList(qtList);
  const pairs = list ? list.pairs.filter(p => p.on) : [];
  if (!pairs.length) return showToast('In der Liste ist keine Vokabel bzw. kein Begriff angehakt.');
  if (activeLessonPlan && !closeLessonPlan()) return;
  if (!closeQuickTest() || !closeWsVersions()) return;
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect').value);
  const kind = list.pairKind === 'vocab' ? 'vocab' : 'terms';
  const data = vocabNormalize({
    title: list.title || (kind === 'vocab' ? 'Vokabeln' : 'Fachbegriffe'), kind,
    wordLabel: list.leftLabel, meaningLabel: list.rightLabel,
    phonLabel: vocabCourseLang(course) === 'Latein' ? 'Formen' : 'Lautschrift',
    items: pairs.map(p => ({ word: p.left, phon: '', meaning: p.right, example: '' }))
  });
  const rules = list.rules.filter(r => r.on).map(r => r.text);
  renderVocabSheet(data, course, { phon: false, example: false, cover: '', rules });
  const status = document.getElementById('aiStatusBanner');
  status.style.display = 'block';
  status.textContent = `✅ Lernliste mit ${pairs.length} ${kind === 'vocab' ? 'Vokabeln' : 'Begriffen'} angelegt (ohne KI). Mit „✨ Ergänzen“ an der Liste füllt die KI Lautschrift und Beispielsätze, „✂️ Abdecken“ macht eine Knickspalte zum Selbsttest.`;
  document.getElementById('printArea').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* Leere Lautschrift- bzw. Formen- und Beispielfelder von der KI füllen lassen */
async function vocabAiComplete(btn) {
  const block = btn.closest('.ws-vocab-block');
  const rows = vocabRead(block);
  const todo = rows.filter(r => vocabText(r.word) && (!vocabText(r.phon) || !vocabText(r.example)));
  if (!rows.length) return showToast('Die Liste ist leer.');
  if (!todo.length) return showToast('Lautschrift und Beispielsätze sind schon vollständig.');
  const aiCfg = getAiConfig();
  const model = resolveAiModel(aiCfg);
  if (!ensureAiKey(aiCfg, model)) return;
  const course = state.courses.find(c => c.id === document.getElementById('aiCourseSelect').value);
  const kind = block.dataset.kind === 'terms' ? 'terms' : 'vocab';
  const status = document.getElementById('aiStatusBanner');
  const setStatus = (msg) => { status.textContent = msg; };
  status.style.display = 'block';
  btn.disabled = true;
  setStatus(`⏳ ${aiModelLabel(model)} ergänzt ${kind === 'vocab' ? 'Lautschrift und Beispielsätze' : 'Beispiele'} für ${todo.length} ${todo.length === 1 ? 'Eintrag' : 'Einträge'}…`);
  let userText = `KURS / KLASSENSTUFE: ${course ? course.name : 'Unbekannt'}\n` + courseProfilePromptText(course, 'vocab_list');
  userText += `AUFGABENTYP: Ergänze Lautschrift (bzw. Formen) und Beispielsätze für eine Lernliste.\nLISTENART: ${kind === 'vocab' ? 'Vokabeln' : 'Fachbegriffe'}\n`;
  userText += `BESTÄTIGTE WÖRTER (genau diese, in dieser Reihenfolge; ${escapeLabel(block.dataset.lWord)} = ${escapeLabel(block.dataset.lMeaning)}):\n`;
  todo.forEach((r, i) => { userText += `${i + 1}. ${vocabText(r.word)} = ${vocabText(r.meaning)}\n`; });
  try {
    const { text } = await aiGenerate({
      cfg: aiCfg, model, system: materialSystemInstruction('vocab_list'), userText, schema: AI_VOCAB_SCHEMA,
      effort: currentAiThinking(aiCfg, model), timeoutMs: aiProvider(model) === 'anthropic' ? 300000 : 180000, onStatus: setStatus, onProgress: setStatus
    });
    const data = vocabNormalize(parseAiJson(text));
    const fresh = vocabRead(block);    // falls während des Wartens getippt wurde
    let filled = 0;
    const byWord = new Map(data.items.map((it, i) => [vocabText(it.word).toLowerCase(), it]));
    todo.forEach((r, i) => {
      const it = byWord.get(vocabText(r.word).toLowerCase()) || data.items[i];
      const target = fresh.find(f => vocabText(f.word) === vocabText(r.word));
      if (!it || !target) return;
      if (!vocabText(target.phon) && it.phon) { target.phon = it.phon; filled++; }
      if (!vocabText(target.example) && it.example) { target.example = it.example; filled++; }
      if (!vocabText(target.meaning) && it.meaning) target.meaning = it.meaning;
    });
    if (data.labels.phon && kind === 'vocab') block.dataset.lPhon = data.labels.phon;
    if (kind === 'vocab') block.dataset.phon = '1';
    block.dataset.example = '1';
    vocabRender(block, fresh);
    setStatus(`✅ ${filled} Felder ergänzt. Bitte die Lautschrift kurz prüfen, was schon drinstand, ist unverändert.`);
  } catch (err) {
    setStatus('❌ Fehler: ' + (err.name === 'AbortError' ? 'Zeitüberschreitung, bitte erneut versuchen.' : (err.message || err)));
  } finally {
    btn.disabled = false;
  }
}

/* Lernliste → Kontrollliste für einen Vokabeltest */
function vocabToTest(btn) {
  const block = btn.closest('.ws-vocab-block');
  const rows = vocabRead(block).filter(r => vocabText(r.word) || vocabText(r.meaning));
  if (!rows.length) return showToast('Die Liste ist leer.');
  const kind = block.dataset.kind === 'terms' ? 'terms' : 'vocab';
  qtList = normalizeQuickTestList({
    title: document.getElementById('wsHeaderTitle').textContent.trim(), pairKind: kind,
    leftLabel: block.dataset.lWord, rightLabel: block.dataset.lMeaning,
    pairs: rows.map(r => ({ left: vocabText(r.word), right: vocabText(r.meaning) }))
  });
  const sel = document.getElementById('aiPresetType');
  sel.value = 'test';
  sel.dispatchEvent(new Event('change'));
  document.getElementById('aiQuickTestOptions').scrollIntoView({ behavior: 'smooth', block: 'start' });
  showToast(`${rows.length} Einträge als Kontrollliste übernommen. Formate wählen und den Kurztest erstellen.`);
}

/* =========================================================
   MERKKARTEN ZUM AUSSCHNEIDEN
   ========================================================= */

const MK_SIZES = { quarter: { perPage: 4, label: '¼ Seite (4 pro Blatt)' }, half: { perPage: 2, label: '½ Seite (2 pro Blatt)' } };

function mkSize() {
  const c = document.getElementById('wsBlocksContainer');
  return c && c.dataset.mkSize === 'half' ? 'half' : 'quarter';
}

function mkCopies() {
  const c = document.getElementById('wsBlocksContainer');
  const n = c ? parseInt(c.dataset.mkCopies, 10) : NaN;
  if ([1, 2, 4].includes(n)) return n;
  const cards = c ? c.querySelectorAll('.mk-card').length : 1;
  const per = MK_SIZES[mkSize()].perPage;
  return Math.max(1, Math.min(per, Math.floor(per / Math.max(1, cards)) || 1));
}

function cardsNormalize(raw) {
  const str = (v, max = 400) => String(v ?? '').trim().slice(0, max);
  return (Array.isArray(raw && raw.cards) ? raw.cards : []).map(c => ({
    title: str(c && c.title, 120),
    html: underscoresToBlanks(sanitizeAiHtml(str(c && c.html, 3000))),
    examples: (Array.isArray(c && c.examples) ? c.examples : []).map(e => sanitizeAiHtml(str(e, 300))).filter(Boolean).slice(0, 5),
    extra: sanitizeAiHtml(str(c && c.extra, 300)),
    tip: str(c && c.tip, 120)
  })).filter(c => c.title || c.html).slice(0, 6);
}

function mkCardHtml(c) {
  const subject = wsSubjectFromHeader(document.getElementById('wsHeaderSubject'));
  return `
    <div class="mk-controls no-print" contenteditable="false">
      <button type="button" class="btn btn-xs" onclick="mkMove(this, -1)" title="Nach vorn">◀</button>
      <button type="button" class="btn btn-xs" onclick="mkMove(this, 1)" title="Nach hinten">▶</button>
      <button type="button" class="btn btn-danger btn-xs" onclick="mkRemove(this)" title="Karte löschen">✕</button>
    </div>
    <div class="mk-inner" contenteditable="true">
      <div class="mk-head"><span class="mk-ico" contenteditable="false"><svg ${WS_SVG_ATTRS}>${subject.icon}</svg></span><strong class="mk-title">${escapeHtml(c.title || 'Merke')}</strong></div>
      <div class="mk-rule">${c.html || '<p>Regel hier eintragen…</p>'}</div>
      ${c.examples && c.examples.length ? `<div class="mk-examples"><div class="mk-label">Beispiele</div><ul>${c.examples.map(e => `<li>${e}</li>`).join('')}</ul></div>` : ''}
      ${c.extra ? `<div class="mk-extra">${c.extra}</div>` : ''}
      ${c.tip ? `<div class="mk-tip"><img src="${foxPoseSrc('gluehbirne')}" alt="" contenteditable="false" /><span>${escapeHtml(c.tip)}</span></div>` : ''}
    </div>
    <div class="mk-warn no-print" contenteditable="false">⚠️ Zu viel Text für die Karte</div>`;
}

function mkCardElement(c) {
  const el = document.createElement('div');
  el.className = 'mk-card';
  el.innerHTML = mkCardHtml(c);
  return el;
}

function renderCardsSheet(cards, course, title) {
  const container = matPrepareSheet(course, title || (cards[0] && cards[0].title) || 'Merkkarten', 'cards');
  (cards.length ? cards : [{ title: 'Merke', html: '', examples: [], extra: '', tip: '' }]).forEach(c => container.appendChild(mkCardElement(c)));
  ensureWorksheetDecor();
  requestAnimationFrame(() => container.querySelectorAll('.mk-card').forEach(mkFit));
  mkRefreshToolbar();
}

/* Schrift so weit verkleinern (bis 72 %), dass der Inhalt in die Karte passt */
function mkFit(card) {
  const inner = card.querySelector('.mk-inner');
  if (!inner || !inner.offsetHeight) return;
  let scale = 1;
  card.style.setProperty('--mk-scale', '1');
  while (inner.scrollHeight > inner.clientHeight + 1 && scale > 0.72) {
    scale = Math.round((scale - 0.04) * 100) / 100;
    card.style.setProperty('--mk-scale', String(scale));
  }
  card.classList.toggle('mk-overflow', inner.scrollHeight > inner.clientHeight + 1);
}

let mkFitTimer = null;
document.addEventListener('input', (e) => {
  const card = e.target && e.target.closest && e.target.closest('#printArea .mk-card');
  if (!card) return;
  clearTimeout(mkFitTimer);
  mkFitTimer = setTimeout(() => mkFit(card), 250);
});

function mkMove(btn, dir) {
  const card = btn.closest('.mk-card');
  const sib = dir < 0 ? card.previousElementSibling : card.nextElementSibling;
  if (!sib || !sib.classList.contains('mk-card')) return;
  if (dir < 0) card.parentElement.insertBefore(card, sib);
  else card.parentElement.insertBefore(sib, card);
}

function mkRemove(btn) {
  const card = btn.closest('.mk-card');
  if (document.querySelectorAll('#printArea .mk-card').length <= 1) return showToast('Die letzte Karte bleibt stehen. Text einfach überschreiben.');
  card.remove();
  mkRefreshToolbar();
}

function mkAddCard() {
  const container = document.getElementById('wsBlocksContainer');
  const el = mkCardElement({ title: 'Neue Karte', html: '<p>Regel hier eintragen…</p>', examples: ['Beispiel'], extra: '', tip: '' });
  container.appendChild(el);
  mkFit(el);
  mkRefreshToolbar();
}

function mkSetSize(value) {
  const container = document.getElementById('wsBlocksContainer');
  container.dataset.mkSize = value === 'half' ? 'half' : 'quarter';
  delete container.dataset.mkCopies;
  requestAnimationFrame(() => container.querySelectorAll('.mk-card').forEach(mkFit));
  mkRefreshToolbar();
}

function mkSetCopies(value) {
  document.getElementById('wsBlocksContainer').dataset.mkCopies = String(value);
  mkRefreshToolbar();
}

function mkPageCount() {
  const n = document.querySelectorAll('#printArea .mk-card').length;
  return Math.max(1, Math.ceil(n * mkCopies() / MK_SIZES[mkSize()].perPage));
}

function mkRefreshToolbar() {
  const size = document.getElementById('mkSizeSelect');
  const copies = document.getElementById('mkCopiesSelect');
  const info = document.getElementById('mkInfo');
  if (size) size.value = mkSize();
  if (copies) copies.value = String(mkCopies());
  if (info) {
    const n = document.querySelectorAll('#printArea .mk-card').length;
    const pages = mkPageCount();
    info.textContent = `${n} ${n === 1 ? 'Karte' : 'Karten'} × ${mkCopies()} = ${pages} ${pages === 1 ? 'Seite' : 'Seiten'} mit Schnittlinien`;
  }
}

/* Druckblätter: jede Karte n-mal, 4 bzw. 2 Plätze pro Seite */
function mkBuildPrintSheets() {
  const cards = Array.from(document.querySelectorAll('#printArea .mk-card'));
  const copies = mkCopies();
  const per = MK_SIZES[mkSize()].perPage;
  const slots = [];
  cards.forEach(c => { for (let i = 0; i < copies; i++) slots.push(c); });
  const sheets = [];
  for (let p = 0; p < slots.length; p += per) {
    const sheet = matSheetShell(`ws-cards-mode mk-print-sheet${mkSize() === 'half' ? ' mk-half' : ''}`);
    const grid = document.createElement('div');
    grid.className = 'ws-blocks-grid mk-grid';
    grid.dataset.mkSize = mkSize();
    slots.slice(p, p + per).forEach(c => {
      const copy = c.cloneNode(true);
      copy.classList.remove('mk-overflow');
      grid.appendChild(matStripEditing(copy));
    });
    sheet.appendChild(grid);
    sheets.push(sheet);
  }
  return sheets;
}

function mkPrint() {
  document.querySelectorAll('#printArea .mk-card').forEach(mkFit);
  if (document.querySelector('#printArea .mk-card.mk-overflow') &&
      !confirm('Mindestens eine Karte hat zu viel Text und wird abgeschnitten. Trotzdem drucken?')) return;
  matPrintSheets(mkBuildPrintSheets());
}

/* =========================================================
   TAFELBILD
   ========================================================= */

const TB_W_MM = 273, TB_H_MM = 153.5;          // 16:9, passt genau in A4 quer mit 12 mm Rand
const TB_MM = 96 / 25.4;

function boardNormalize(raw) {
  raw = raw || {};
  const str = (v, max = 400) => String(v ?? '').trim().slice(0, max);
  const ids = new Set();
  const nodes = (Array.isArray(raw.nodes) ? raw.nodes : []).slice(0, 12).map((n, i) => {
    let id = str(n && n.id, 20).replace(/[^\w-]/g, '') || `n${i + 1}`;
    while (ids.has(id)) id += 'x';
    ids.add(id);
    return {
      id,
      heading: escapeHtml(str(n && n.heading, 120)),
      text: sanitizeAiHtml(str(n && n.text, 1200)),
      color: TB_COLORS.includes(n && n.color) ? n.color : 'white',
      style: n && n.style === 'plain' ? 'plain' : 'box',
      parent: str(n && n.parent, 20),
      x: Number.isFinite(+n?.x) ? Math.min(Math.max(+n.x, 0), 100) : null,
      y: Number.isFinite(+n?.y) ? Math.min(Math.max(+n.y, 0), 100) : null
    };
  }).filter(n => n.heading || vocabText(n.text));
  const edges = (Array.isArray(raw.edges) ? raw.edges : []).map(e => ({
    from: str(e && e.from, 20), to: str(e && e.to, 20), label: str(e && e.label, 60),
    kind: TB_EDGE_KINDS.includes(e && e.kind) ? e.kind : 'arrow'
  })).filter(e => ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  return {
    title: escapeHtml(str(raw.title, 160)) || 'Tafelbild',
    question: escapeHtml(str(raw.question, 240)),
    summary: sanitizeAiHtml(str(raw.summary, 600)),
    layout: TB_LAYOUTS[raw.layout] ? raw.layout : 'flow',
    nodes, edges
  };
}

/* Pfeile, die sich aus dem Layout ergeben (die KI liefert nur zusätzliche) */
function tbAutoEdges(layout, nodes) {
  const out = [];
  const ids = nodes.map(n => n.id);
  if (layout === 'flow') for (let i = 0; i < ids.length - 1; i++) out.push({ from: ids[i], to: ids[i + 1], label: '', kind: 'arrow' });
  if (layout === 'cycle' && ids.length > 2) ids.forEach((id, i) => out.push({ from: id, to: ids[(i + 1) % ids.length], label: '', kind: 'arrow' }));
  if (layout === 'center') ids.slice(1).forEach(id => out.push({ from: ids[0], to: id, label: '', kind: 'line' }));
  if (layout === 'tree') {
    nodes.slice(1).forEach(n => {
      const parent = ids.includes(n.parent) && n.parent !== n.id ? n.parent : ids[0];
      out.push({ from: parent, to: n.id, label: '', kind: 'arrow' });
    });
  }
  return out;
}

function tbMergeEdges(auto, extra) {
  const key = (e) => [e.from, e.to].sort().join('|');
  const seen = new Set();
  const out = [];
  [...extra, ...auto].forEach(e => { if (!seen.has(key(e))) { seen.add(key(e)); out.push(e); } });
  return out;
}

function tbNodeHtml(n) {
  return `<div class="tb-node-tools no-print" contenteditable="false">
      <span class="tb-grip" title="Ziehen zum Verschieben">⠿</span>
      ${TB_COLORS.map(c => `<button type="button" class="tb-dot tb-dot-${c}" onclick="tbSetColor(this, '${c}')" title="${TB_COLOR_NAMES[c]}"></button>`).join('')}
      <button type="button" class="tb-tool" onclick="tbToggleFrame(this)" title="Rahmen an/aus">▢</button>
      <button type="button" class="tb-tool" onclick="tbDeleteNode(this)" title="Kasten löschen">✕</button>
    </div>
    <div class="tb-node-body" contenteditable="true">${n.heading ? `<div class="tb-h">${n.heading}</div>` : ''}<div class="tb-t">${n.text || ''}</div></div>
    <span class="tb-resize no-print" contenteditable="false" title="Breite ändern"></span>`;
}

function tbNodeElement(n) {
  const el = document.createElement('div');
  el.className = `tb-node tb-col-${n.color} tb-${n.style}`;
  el.dataset.id = n.id;
  if (n.parent) el.dataset.parent = n.parent;
  el.innerHTML = tbNodeHtml(n);
  return el;
}

function tbCanvasHtml(board) {
  return `<div class="tb-wrap" contenteditable="false">
    <div class="tb-canvas tb-dark" data-layout="${board.layout}">
      <svg class="tb-arrows" xmlns="http://www.w3.org/2000/svg"></svg>
      <div class="tb-date" contenteditable="true">Datum: __________</div>
      <div class="tb-head"><div class="tb-title" contenteditable="true">${board.title}</div><div class="tb-question" contenteditable="true" data-ph="Leitfrage (optional)">${board.question}</div></div>
      <div class="tb-summary" contenteditable="true" data-ph="Merksatz (optional)">${board.summary}</div>
    </div>
  </div>`;
}

function renderBoardSheet(board, course) {
  const container = matPrepareSheet(course, board.title.replace(/&amp;/g, '&'), 'board');
  container.innerHTML = tbCanvasHtml(board);
  const canvas = container.querySelector('.tb-canvas');
  board.nodes.forEach(n => canvas.appendChild(tbNodeElement(n)));
  tbSetEdges(canvas, tbMergeEdges(tbAutoEdges(board.layout, board.nodes), board.edges));
  ensureWorksheetDecor();
  tbFit(canvas);
  tbLayout(canvas, board.layout, board.nodes);
  tbRefreshToolbar();
}

function tbEdges(canvas) {
  try { return JSON.parse(canvas.dataset.edges || '[]').filter(e => e && e.from && e.to); } catch (e) { return []; }
}

function tbSetEdges(canvas, edges) {
  canvas.dataset.edges = JSON.stringify(edges);
}

function tbNodes(canvas) {
  return Array.from(canvas.querySelectorAll(':scope > .tb-node'));
}

/* Bereich für Kästen zwischen Kopf (Überschrift, Leitfrage) und Merksatz, in px der Leinwand */
function tbRegion(canvas) {
  const W = canvas.offsetWidth, H = canvas.offsetHeight;
  const head = canvas.querySelector('.tb-head');
  const s = canvas.querySelector('.tb-summary');
  const headBottom = head ? head.offsetTop + head.offsetHeight : 40;
  const footTop = s && vocabText(s.innerHTML) ? s.offsetTop : H - 10;
  return { x: 22, y: headBottom + 18, w: W - 44, h: Math.max(60, footTop - headBottom - 34), W, H };
}

/* Erste Anordnung nach Layout; danach verschiebt die Lehrkraft frei */
function tbLayout(canvas, layout, data) {
  const nodes = tbNodes(canvas);
  if (!nodes.length) { tbDrawArrows(canvas); return; }
  const info = new Map((data || []).map(n => [n.id, n]));
  // Schrift der Kästen: wenig Inhalt = größer (gut lesbar am Beamer), zu viel = kleiner
  let scale = 1, shrunk = false;
  for (let attempt = 0; attempt < 8; attempt++) {
    canvas.style.setProperty('--tb-node-scale', String(scale));
    const R = tbRegion(canvas);
    const place = (el, x, y, w) => {
      el.style.left = (x / R.W * 100).toFixed(2) + '%';
      el.style.top = (y / R.H * 100).toFixed(2) + '%';
      el.style.width = (w / R.W * 100).toFixed(2) + '%';
    };
    const setW = (el, w) => { el.style.width = (w / R.W * 100).toFixed(2) + '%'; el.style.left = '0'; el.style.top = '0'; };
    const H = (el) => el.offsetHeight;
    const n = nodes.length;

    if (layout === 'center') {
      const center = nodes[0], sats = nodes.slice(1);
      const cells = { 1: ['T'], 2: ['L', 'R'], 3: ['T', 'BR', 'BL'], 4: ['TL', 'TR', 'BR', 'BL'], 5: ['T', 'R', 'BR', 'BL', 'L'],
        6: ['TL', 'TR', 'R', 'BR', 'BL', 'L'], 7: ['TL', 'T', 'TR', 'R', 'BR', 'BL', 'L'], 8: ['TL', 'T', 'TR', 'R', 'BR', 'B', 'BL', 'L'] }[Math.min(sats.length, 8)] || [];
      const gap = 30, cw = (R.w - 2 * gap) / 3;
      setW(center, cw * 0.95);
      sats.forEach(el => setW(el, cw * 0.92));
      const rowOf = (c) => c[0] === 'T' ? 0 : (c[0] === 'B' ? 2 : 1);
      const colOf = (c) => c.includes('L') ? 0 : (c.includes('R') ? 2 : 1);
      const rowH = [0, H(center), 0];
      sats.slice(0, 8).forEach((el, i) => { const r = rowOf(cells[i]); rowH[r] = Math.max(rowH[r], H(el)); });
      const used = rowH.filter(Boolean);
      const total = used.reduce((a, b) => a + b, 0) + (used.length - 1) * 26;
      let y = R.y + Math.max(0, (R.h - total) / 2);
      const rowY = rowH.map(h => { const top = y; if (h) y += h + 26; return top; });
      const put = (el, r, c) => {
        const w = el.offsetWidth;
        place(el, R.x + c * (cw + gap) + (cw - w) / 2, rowY[r] + (rowH[r] - H(el)) / 2, w);
      };
      put(center, 1, 1);
      sats.slice(0, 8).forEach((el, i) => put(el, rowOf(cells[i]), colOf(cells[i])));
      sats.slice(8).forEach((el, i) => put(el, 2, i % 3));
    } else if (layout === 'cycle' && n > 2) {
      const w = (n <= 4 ? 0.27 : 0.22) * R.W;
      nodes.forEach(el => setW(el, w));
      const maxH = Math.max(...nodes.map(H));
      const cx = R.x + R.w / 2, cy = R.y + R.h / 2;
      const rx = R.w / 2 - w / 2, ry = Math.max(20, R.h / 2 - maxH / 2);
      nodes.forEach((el, i) => {
        const a = -Math.PI / 2 + i * 2 * Math.PI / n;
        place(el, cx + rx * Math.cos(a) - w / 2, cy + ry * Math.sin(a) - H(el) / 2, w);
      });
    } else if (layout === 'tree') {
      const root = nodes[0];
      const ids = nodes.map(el => el.dataset.id);
      const parentOf = (el) => { const p = el.dataset.parent; return ids.includes(p) && p !== el.dataset.id ? p : ids[0]; };
      const lvl2 = nodes.slice(1).filter(el => parentOf(el) === ids[0]);
      const lvl3 = nodes.slice(1).filter(el => !lvl2.includes(el));
      const gap = 22;
      const rowW = (k) => Math.min(R.w * 0.3, (R.w - (k - 1) * gap) / Math.max(1, k));
      setW(root, R.w * 0.32);
      lvl2.forEach(el => setW(el, rowW(lvl2.length)));
      lvl3.forEach(el => setW(el, rowW(lvl3.length)));
      const rows = [[root], lvl2, lvl3].filter(r => r.length);
      const rowH = rows.map(r => Math.max(...r.map(H)));
      const vgap = 34;
      const total = rowH.reduce((a, b) => a + b, 0) + (rows.length - 1) * vgap;
      let y = R.y + Math.max(0, (R.h - total) / 2);
      const centerX = new Map();
      rows.forEach((row, ri) => {
        const w = row[0].offsetWidth;
        let xs;
        if (ri === 2 && rows.length === 3) {
          // Ebene 3 unter ihren Eltern: um die Mitte des Elternkastens verteilen, Überlappungen nach rechts schieben
          row.sort((a, b) => lvl2.findIndex(p => p.dataset.id === parentOf(a)) - lvl2.findIndex(p => p.dataset.id === parentOf(b)));
          const groups = [];
          row.forEach(el => { const g = groups.find(x => x.p === parentOf(el)); if (g) g.els.push(el); else groups.push({ p: parentOf(el), els: [el] }); });
          xs = [];
          groups.forEach(g => {
            const cx = centerX.get(g.p) ?? (R.x + R.w / 2);
            const tw = g.els.length * w + (g.els.length - 1) * gap;
            g.els.forEach((el, k) => xs.push(cx - tw / 2 + k * (w + gap)));
          });
          for (let k = 0; k < xs.length; k++) {
            xs[k] = Math.max(xs[k], R.x, k ? xs[k - 1] + w + gap : R.x);
          }
          const over = xs.length ? xs[xs.length - 1] + w - (R.x + R.w) : 0;
          if (over > 0) xs = xs.map(x => Math.max(R.x, x - over));
        } else {
          const totalW = row.length * w + (row.length - 1) * gap;
          xs = row.map((el, k) => R.x + (R.w - totalW) / 2 + k * (w + gap));
        }
        row.forEach((el, k) => { place(el, xs[k], y + (rowH[ri] - H(el)) / 2, w); centerX.set(el.dataset.id, xs[k] + w / 2); });
        y += rowH[ri] + vgap;
      });
    } else if (layout === 'columns') {
      // Spalten nebeneinander (höchstens 4 pro Reihe), gleich hoch je Reihe
      const gap = 20, vgap = 24;
      const per = Math.min(n, 4);
      const w = (R.w - (per - 1) * gap) / per;
      nodes.forEach(el => { setW(el, w); el.style.minHeight = ''; });
      const rows = [];
      for (let i = 0; i < n; i += per) rows.push(nodes.slice(i, i + per));
      const rowH = rows.map(r => Math.max(...r.map(H)));
      const total = rowH.reduce((a, b) => a + b, 0) + (rows.length - 1) * vgap;
      let y = R.y + Math.max(0, (R.h - total) / 2) * 0.4;
      rows.forEach((row, ri) => {
        const totalW = row.length * w + (row.length - 1) * gap;
        row.forEach((el, k) => {
          el.style.minHeight = (rowH[ri] / R.H * 100).toFixed(2) + '%';
          place(el, R.x + (R.w - totalW) / 2 + k * (w + gap), y, w);
        });
        y += rowH[ri] + vgap;
      });
    } else if (layout === 'free' && nodes.some(el => info.get(el.dataset.id)?.x !== null && info.get(el.dataset.id)?.x !== undefined)) {
      const w = R.w * 0.24;
      nodes.forEach((el, i) => {
        setW(el, w);
        const d = info.get(el.dataset.id) || {};
        const cx = d.x !== null && d.x !== undefined ? d.x / 100 * R.W : R.x + (i % 3 + 0.5) * R.w / 3;
        const cy = d.y !== null && d.y !== undefined ? d.y / 100 * R.H : R.y + (Math.floor(i / 3) + 0.5) * 60;
        const x = Math.min(Math.max(cx - w / 2, R.x), R.x + R.w - w);
        const y = Math.min(Math.max(cy - H(el) / 2, R.y), R.H - H(el) - 8);
        place(el, x, y, w);
      });
    } else {
      // Ablauf: höchstens 4 pro Reihe, Reihen untereinander
      const per = n <= 4 ? n : Math.ceil(n / Math.ceil(n / 4));
      const gapX = 46, vgap = 34;
      const w = (R.w - (per - 1) * gapX) / per;
      nodes.forEach(el => setW(el, w));
      const rows = [];
      for (let i = 0; i < n; i += per) rows.push(nodes.slice(i, i + per));
      const rowH = rows.map(r => Math.max(...r.map(H)));
      const total = rowH.reduce((a, b) => a + b, 0) + (rows.length - 1) * vgap;
      let y = R.y + Math.max(0, (R.h - total) / 2);
      rows.forEach((row, ri) => {
        const totalW = row.length * w + (row.length - 1) * gapX;
        let x = R.x + (R.w - totalW) / 2;
        row.forEach(el => { place(el, x, y + (rowH[ri] - H(el)) / 2, w); x += w + gapX; });
        y += rowH[ri] + vgap;
      });
    }
    const top = Math.min(...nodes.map(el => el.offsetTop));
    const bottom = Math.max(...nodes.map(el => el.offsetTop + el.offsetHeight));
    if (bottom > R.y + R.h + 4) {
      if (scale <= 0.7) break;
      scale = Math.round((scale - 0.1) * 100) / 100;
      shrunk = true;
      continue;
    }
    if (!shrunk && bottom - top < R.h * 0.72 && scale < 1.4) {
      scale = Math.round((scale + 0.1) * 100) / 100;
      continue;
    }
    break;
  }
  canvas.dataset.layout = layout;
  tbDrawArrows(canvas);
}

/* Leinwand auf die Breite des Editors skalieren (Druck: 1:1, siehe CSS) */
function tbFit(canvas) {
  const wrap = canvas.closest('.tb-wrap');
  if (!wrap || !wrap.parentElement) return;
  const natural = canvas.offsetWidth;
  const avail = wrap.parentElement.clientWidth;
  if (!natural || !avail) return;
  const s = Math.min(1, avail / natural);
  canvas.style.transform = s < 1 ? `scale(${s.toFixed(4)})` : '';
  wrap.style.height = (canvas.offsetHeight * s) + 'px';
  wrap.dataset.scale = String(s);
}

function tbScale(canvas) {
  return parseFloat(canvas.closest('.tb-wrap')?.dataset.scale || '1') || 1;
}

function tbRefreshAll() {
  document.querySelectorAll('#printArea .tb-canvas').forEach(c => { tbFit(c); tbDrawArrows(c); });
  tbRefreshToolbar();
}

window.addEventListener('resize', () => {
  if (document.querySelector('#printArea .tb-canvas')) tbRefreshAll();
});

/* ---------- Pfeile (SVG, nur createElementNS) ---------- */

const SVG_NS = 'http://www.w3.org/2000/svg';

function tbSvgEl(tag, attrs) {
  const el = document.createElementNS(SVG_NS, tag);
  Object.keys(attrs || {}).forEach(k => el.setAttribute(k, attrs[k]));
  return el;
}

/* Punkt auf dem Rand des Rechtecks in Richtung (dx, dy) vom Mittelpunkt, plus Abstand */
function tbEdgePoint(r, dx, dy, pad) {
  const hw = r.w / 2 + pad, hh = r.h / 2 + pad;
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: r.cx + dx * t, y: r.cy + dy * t };
}

function tbArrowHead(g, x, y, ang, size, color) {
  const a1 = ang + Math.PI * 0.84, a2 = ang - Math.PI * 0.84;
  g.appendChild(tbSvgEl('path', {
    d: `M${x},${y} L${x + size * Math.cos(a1)},${y + size * Math.sin(a1)} M${x},${y} L${x + size * Math.cos(a2)},${y + size * Math.sin(a2)}`,
    stroke: color, 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none'
  }));
}

function tbDrawArrows(canvas) {
  const svg = canvas.querySelector('svg.tb-arrows');
  if (!svg) return;
  const W = canvas.offsetWidth, H = canvas.offsetHeight;
  if (!W) return;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const color = getComputedStyle(canvas).getPropertyValue('--tb-line').trim() || '#e2e8f0';
  const bg = getComputedStyle(canvas).getPropertyValue('--tb-bg').trim() || '#24453a';
  const rect = (el) => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight, cx: el.offsetLeft + el.offsetWidth / 2, cy: el.offsetTop + el.offsetHeight / 2 });
  const byId = new Map(tbNodes(canvas).map(el => [el.dataset.id, el]));
  const obstacles = tbNodes(canvas).map(el => ({ el, ...rect(el) }));
  ['.tb-head', '.tb-summary'].forEach(sel => {
    const el = canvas.querySelector(sel);
    if (el && vocabText(el.innerHTML)) obstacles.push({ el, ...rect(el) });
  });
  tbEdges(canvas).forEach((e, i) => {
    const A = byId.get(e.from), B = byId.get(e.to);
    if (!A || !B) return;
    const ra = rect(A), rb = rect(B);
    let dx = rb.cx - ra.cx, dy = rb.cy - ra.cy;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    let p1 = tbEdgePoint(ra, dx, dy, 6), p2 = tbEdgePoint(rb, -dx, -dy, 6);
    if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 8) return;
    // Liegt ein anderer Kasten im Weg, als Bogen um ihn herum
    const others = obstacles.filter(o => o.el !== A && o.el !== B);
    const blocked = (pts) => pts.some(p => p.x < 2 || p.x > W - 2 || p.y < 2 || p.y > H - 2 ||
      others.some(r => p.x > r.x - 6 && p.x < r.x + r.w + 6 && p.y > r.y - 6 && p.y < r.y + r.h + 6));
    const sample = (a, c, b) => Array.from({ length: 13 }, (_, k) => {
      const t = (k + 1) / 14;
      return c ? { x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y }
        : { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    });
    let ctrl = null;
    if (blocked(sample(p1, null, p2))) {
      const mid = { x: (ra.cx + rb.cx) / 2, y: (ra.cy + rb.cy) / 2 };
      const tries = [];
      [1, -1].forEach(sign => [50, 70, 95, 125, 165, 220].forEach(px => tries.push({ sign, d: px })));
      tries.sort((a, b) => a.d - b.d);
      for (const t of tries) {
        const c = { x: mid.x - dy * t.sign * t.d * 2, y: mid.y + dx * t.sign * t.d * 2 };
        const dir = (r) => { const vx = c.x - r.cx, vy = c.y - r.cy, l = Math.hypot(vx, vy) || 1; return [vx / l, vy / l]; };
        const q1 = tbEdgePoint(ra, ...dir(ra), 6), q2 = tbEdgePoint(rb, ...dir(rb), 6);
        if (!blocked(sample(q1, c, q2))) { ctrl = c; p1 = q1; p2 = q2; break; }
      }
    }
    const d = ctrl ? `M${p1.x},${p1.y} Q${ctrl.x},${ctrl.y} ${p2.x},${p2.y}` : `M${p1.x},${p1.y} L${p2.x},${p2.y}`;
    const g = tbSvgEl('g', { class: 'tb-edge', 'data-i': String(i), 'data-from': e.from, 'data-to': e.to });
    g.appendChild(tbSvgEl('path', { d, stroke: 'transparent', 'stroke-width': 16, fill: 'none', class: 'tb-edge-hit' }));
    g.appendChild(tbSvgEl('path', { d, stroke: color, 'stroke-width': 3, 'stroke-linecap': 'round', fill: 'none' }));
    const endFrom = ctrl || p1, startTo = ctrl || p2;
    if (e.kind === 'arrow' || e.kind === 'both') tbArrowHead(g, p2.x, p2.y, Math.atan2(p2.y - endFrom.y, p2.x - endFrom.x), 13, color);
    if (e.kind === 'both') tbArrowHead(g, p1.x, p1.y, Math.atan2(p1.y - startTo.y, p1.x - startTo.x), 13, color);
    if (e.label) {
      const m = ctrl ? { x: 0.25 * p1.x + 0.5 * ctrl.x + 0.25 * p2.x, y: 0.25 * p1.y + 0.5 * ctrl.y + 0.25 * p2.y } : { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      const t = tbSvgEl('text', { x: m.x, y: m.y + (ctrl && ctrl.y > m.y ? 18 : -7), 'text-anchor': 'middle', class: 'tb-edge-label', fill: color, stroke: bg, 'stroke-width': 6, 'paint-order': 'stroke', 'stroke-linejoin': 'round' });
      t.textContent = e.label;
      g.appendChild(t);
    }
    g.addEventListener('click', (ev) => { ev.stopPropagation(); tbOpenEdgeEditor(canvas, i); });
    svg.appendChild(g);
  });
}

/* ---------- Bearbeiten: verschieben, Breite, Farbe, Rahmen, löschen, Pfeile ---------- */

let tbDrag = null;
let tbArrowFrom = null;   // { canvas, id } solange ein Pfeil gezogen wird

document.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest && e.target.closest('#printArea .tb-grip, #printArea .tb-resize');
  if (!grip) return;
  const node = grip.closest('.tb-node');
  const canvas = node.closest('.tb-canvas');
  e.preventDefault();
  tbDrag = {
    node, canvas, resize: grip.classList.contains('tb-resize'), x0: e.clientX, y0: e.clientY,
    left: node.offsetLeft, top: node.offsetTop, width: node.offsetWidth, scale: tbScale(canvas)
  };
  node.classList.add('tb-dragging');
  canvas.classList.add('tb-show-grid');
});

document.addEventListener('pointermove', (e) => {
  if (!tbDrag) return;
  const d = tbDrag;
  const W = d.canvas.offsetWidth, H = d.canvas.offsetHeight;
  const dx = (e.clientX - d.x0) / d.scale, dy = (e.clientY - d.y0) / d.scale;
  const snap = (v) => Math.round(v / 8) * 8;
  if (d.resize) {
    const w = Math.min(Math.max(snap(d.width + dx), 90), W - d.left);
    d.node.style.width = (w / W * 100).toFixed(2) + '%';
  } else {
    const x = Math.min(Math.max(snap(d.left + dx), 0), W - d.node.offsetWidth);
    const y = Math.min(Math.max(snap(d.top + dy), 0), H - d.node.offsetHeight);
    d.node.style.left = (x / W * 100).toFixed(2) + '%';
    d.node.style.top = (y / H * 100).toFixed(2) + '%';
  }
  tbDrawArrows(d.canvas);
});

document.addEventListener('pointerup', () => {
  if (!tbDrag) return;
  tbDrag.node.classList.remove('tb-dragging');
  tbDrag.canvas.classList.remove('tb-show-grid');
  tbDrawArrows(tbDrag.canvas);
  tbDrag = null;
});

/* Text geändert: Höhe ändert sich, Pfeile nachziehen */
document.addEventListener('input', (e) => {
  const canvas = e.target && e.target.closest && e.target.closest('#printArea .tb-canvas');
  if (canvas) requestAnimationFrame(() => tbDrawArrows(canvas));
});

/* Pfeil anlegen: „➜ Pfeil“, dann Start- und Zielkasten anklicken */
document.addEventListener('click', (e) => {
  if (!tbArrowFrom) return;
  const node = e.target.closest && e.target.closest('#printArea .tb-node');
  if (!node) return;
  e.preventDefault();
  const canvas = node.closest('.tb-canvas');
  if (!tbArrowFrom.id) {
    tbArrowFrom.id = node.dataset.id;
    node.classList.add('tb-arrow-src');
    showToast('Jetzt den Zielkasten anklicken.');
    return;
  }
  if (node.dataset.id !== tbArrowFrom.id) {
    const edges = tbEdges(canvas);
    const a = tbArrowFrom.id, b = node.dataset.id;
    if (edges.some(x => (x.from === a && x.to === b) || (x.from === b && x.to === a))) {
      showToast('Zwischen diesen Kästen gibt es schon einen Pfeil. Klick ihn an, um ihn zu ändern oder umzudrehen.');
    } else {
      edges.push({ from: a, to: b, label: '', kind: 'arrow' });
      tbSetEdges(canvas, edges);
      tbDrawArrows(canvas);
    }
  }
  tbCancelArrow();
}, true);

function tbStartArrow() {
  if (tbArrowFrom) return tbCancelArrow();
  tbArrowFrom = { id: null };
  document.getElementById('aiAssistantModal').classList.add('tb-arrow-mode');
  showToast('Pfeil: erst den Startkasten, dann den Zielkasten anklicken. Nochmal „➜ Pfeil“ bricht ab.');
}

function tbCancelArrow() {
  tbArrowFrom = null;
  document.getElementById('aiAssistantModal').classList.remove('tb-arrow-mode');
  document.querySelectorAll('#printArea .tb-arrow-src').forEach(el => el.classList.remove('tb-arrow-src'));
}

function tbSetColor(btn, color) {
  const node = btn.closest('.tb-node');
  TB_COLORS.forEach(c => node.classList.remove('tb-col-' + c));
  node.classList.add('tb-col-' + color);
}

function tbToggleFrame(btn) {
  const node = btn.closest('.tb-node');
  const plain = node.classList.contains('tb-plain');
  node.classList.toggle('tb-plain', !plain);
  node.classList.toggle('tb-box', plain);
  tbDrawArrows(node.closest('.tb-canvas'));
}

function tbDeleteNode(btn) {
  const node = btn.closest('.tb-node');
  const canvas = node.closest('.tb-canvas');
  const id = node.dataset.id;
  node.remove();
  tbSetEdges(canvas, tbEdges(canvas).filter(e => e.from !== id && e.to !== id));
  tbDrawArrows(canvas);
}

function tbCanvas() {
  return document.querySelector('#printArea .tb-canvas');
}

function tbAddNode() {
  const canvas = tbCanvas();
  if (!canvas) return;
  let i = tbNodes(canvas).length + 1;
  while (canvas.querySelector(`.tb-node[data-id="n${i}"]`)) i++;
  const el = tbNodeElement({ id: `n${i}`, heading: 'Neuer Kasten', text: 'Stichworte', color: 'white', style: 'box' });
  el.style.left = '38%'; el.style.top = '42%'; el.style.width = '24%';
  canvas.appendChild(el);
  tbDrawArrows(canvas);
}

/* Neu anordnen mit gewähltem Layout (z. B. nach vielen Änderungen) */
function tbRelayout(layout) {
  const canvas = tbCanvas();
  if (!canvas || !TB_LAYOUTS[layout]) return;
  canvas.style.removeProperty('--tb-node-scale');
  const nodes = tbNodes(canvas).map(el => ({ id: el.dataset.id, parent: el.dataset.parent || '' }));
  const old = tbEdges(canvas);
  const autoOld = tbAutoEdges(canvas.dataset.layout, nodes);
  const isAuto = (e) => autoOld.some(a => a.from === e.from && a.to === e.to && !e.label);
  const extra = old.filter(e => !isAuto(e));
  tbSetEdges(canvas, tbMergeEdges(tbAutoEdges(layout, nodes), extra));
  tbNodes(canvas).forEach(el => { el.style.minHeight = ''; });
  tbLayout(canvas, layout, []);
  tbRefreshToolbar();
}

function tbToggleTheme() {
  const canvas = tbCanvas();
  if (!canvas) return;
  const dark = !canvas.classList.contains('tb-dark');
  canvas.classList.toggle('tb-dark', dark);
  canvas.classList.toggle('tb-light', !dark);
  tbDrawArrows(canvas);
  tbRefreshToolbar();
}

function tbRefreshToolbar() {
  const canvas = tbCanvas();
  const btn = document.getElementById('tbThemeBtn');
  if (btn && canvas) btn.textContent = canvas.classList.contains('tb-dark') ? '🎨 Tafel: dunkel' : '🎨 Tafel: hell';
  const sel = document.getElementById('tbLayoutSelect');
  if (sel && canvas) sel.value = '';
}

/* Pfeil bearbeiten: Beschriftung, Art, Richtung, löschen */
function tbOpenEdgeEditor(canvas, i) {
  const edges = tbEdges(canvas);
  const e = edges[i];
  if (!e) return;
  document.querySelectorAll('.tb-edge-pop').forEach(p => p.remove());
  const wrap = canvas.closest('.tb-wrap');
  const pop = document.createElement('div');
  pop.className = 'tb-edge-pop no-print';
  pop.innerHTML = `
    <input type="text" class="form-control" value="${escapeHtml(e.label || '')}" placeholder="Beschriftung (optional)" maxlength="60" />
    <select class="form-control">
      <option value="arrow" ${e.kind === 'arrow' ? 'selected' : ''}>→ Pfeil</option>
      <option value="both" ${e.kind === 'both' ? 'selected' : ''}>↔ Doppelpfeil</option>
      <option value="line" ${e.kind === 'line' ? 'selected' : ''}>— Linie</option>
    </select>
    <button type="button" class="btn btn-xs" data-act="flip" title="Richtung umdrehen">⇄</button>
    <button type="button" class="btn btn-xs btn-danger" data-act="del">Löschen</button>
    <button type="button" class="btn btn-xs btn-primary" data-act="ok">OK</button>`;
  wrap.appendChild(pop);
  const input = pop.querySelector('input'), sel = pop.querySelector('select');
  const apply = () => {
    const list = tbEdges(canvas);
    if (!list[i]) return;
    list[i].label = input.value.trim().slice(0, 60);
    list[i].kind = TB_EDGE_KINDS.includes(sel.value) ? sel.value : 'arrow';
    tbSetEdges(canvas, list);
    tbDrawArrows(canvas);
  };
  input.addEventListener('input', apply);
  sel.addEventListener('change', apply);
  pop.addEventListener('click', (ev) => {
    const act = ev.target.dataset && ev.target.dataset.act;
    if (!act) return;
    const list = tbEdges(canvas);
    if (act === 'flip' && list[i]) { const f = list[i].from; list[i].from = list[i].to; list[i].to = f; tbSetEdges(canvas, list); tbDrawArrows(canvas); return; }
    if (act === 'del') { list.splice(i, 1); tbSetEdges(canvas, list); tbDrawArrows(canvas); }
    pop.remove();
  });
  input.focus();
}

/* ---------- Präsentieren (Vollbild, auf Wunsch Schritt für Schritt) ---------- */

let tbPresentState = null;

function tbPresent(stepwise) {
  const canvas = tbCanvas();
  if (!canvas) return;
  tbDrawArrows(canvas);
  const overlay = document.createElement('div');
  overlay.id = 'tbPresent';
  overlay.className = 'tb-present';
  const copy = matStripEditing(canvas.cloneNode(true));
  copy.style.transform = '';
  copy.classList.remove('tb-light');
  copy.classList.add('tb-dark');
  overlay.appendChild(copy);
  overlay.insertAdjacentHTML('beforeend', `<div class="tb-present-hint">${stepwise ? '→ / Leertaste: nächster Schritt · ← zurück · ' : ''}Esc: beenden</div>`);
  document.body.appendChild(overlay);
  tbDrawArrows(copy);
  const steps = stepwise ? [...tbNodes(copy), copy.querySelector('.tb-summary')].filter(el => el && vocabText(el.innerHTML)) : [];
  tbPresentState = { overlay, copy, steps, shown: 0 };
  tbPresentFit();
  tbPresentShow();
  overlay.addEventListener('click', () => tbPresentStep(1));
  if (overlay.requestFullscreen) overlay.requestFullscreen().catch(() => {});
}

function tbPresentFit() {
  const st = tbPresentState;
  if (!st) return;
  const s = Math.min(window.innerWidth / st.copy.offsetWidth, window.innerHeight / st.copy.offsetHeight) * 0.98;
  st.copy.style.transform = `translate(-50%, -50%) scale(${s.toFixed(4)})`;
}

function tbPresentShow() {
  const st = tbPresentState;
  if (!st || !st.steps.length) return;
  const visible = new Set();
  st.steps.forEach((el, i) => {
    const on = i < st.shown;
    el.classList.toggle('tb-hidden', !on);
    if (on && el.dataset.id) visible.add(el.dataset.id);
  });
  st.copy.querySelectorAll('.tb-edge').forEach(g => {
    g.style.visibility = visible.has(g.dataset.from) && visible.has(g.dataset.to) ? '' : 'hidden';
  });
}

function tbPresentStep(dir) {
  const st = tbPresentState;
  if (!st || !st.steps.length) return;
  st.shown = Math.min(Math.max(st.shown + dir, 0), st.steps.length);
  tbPresentShow();
}

function tbPresentClose() {
  const st = tbPresentState;
  if (!st) return;
  tbPresentState = null;
  st.overlay.remove();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
}

document.addEventListener('keydown', (e) => {
  if (!tbPresentState) return;
  if (e.key === 'Escape') { tbPresentClose(); e.preventDefault(); }
  else if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) { tbPresentStep(1); e.preventDefault(); }
  else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { tbPresentStep(-1); e.preventDefault(); }
});

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && tbPresentState) tbPresentClose();
});

window.addEventListener('resize', tbPresentFit);

/* ---------- Drucken: Folie (A4 quer) oder Hefteintrag (2 pro A4-Seite) ---------- */

function tbPrintCopy(canvas, forceLight) {
  const wrap = document.createElement('div');
  wrap.className = 'tb-wrap';
  const copy = matStripEditing(canvas.cloneNode(true));
  copy.style.transform = '';
  if (forceLight) { copy.classList.remove('tb-dark'); copy.classList.add('tb-light'); }
  wrap.appendChild(copy);
  return { wrap, copy };
}

function tbPrint(kind) {
  const canvas = tbCanvas();
  if (!canvas) return;
  tbCancelArrow();
  let sheet;
  const copies = [];
  if (kind === 'heft') {
    sheet = matSheetShell('tb-print-sheet tb-heft');
    for (let i = 0; i < 2; i++) {
      if (i) sheet.insertAdjacentHTML('beforeend', '<div class="tb-cut"><span>✂</span></div>');
      const c = tbPrintCopy(canvas, true);
      sheet.appendChild(c.wrap);
      copies.push(c.copy);
    }
  } else {
    sheet = matSheetShell('tb-print-sheet tb-foil lp-landscape');
    const c = tbPrintCopy(canvas, false);
    sheet.appendChild(c.wrap);
    copies.push(c.copy);
  }
  // Pfeile in der Kopie neu zeichnen (gleiche Maße wie im Editor, Farbe je nach Tafel)
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute; left:-10000px; top:0;';
  holder.appendChild(sheet);
  document.body.appendChild(holder);
  copies.forEach(tbDrawArrows);
  holder.remove();
  matPrintSheets([sheet]);
}
