/* Stichworte aus erkannten Textzeilen ziehen. Läuft nur auf dem Gerät.
   Eingabe: [{ t: Text, c: Sicherheit 0–1, b: [lo, ro, ru, lu] je [x, y], col: [r,g,b] }]
   Ausgabe: { title, heads[], terms[], formulas[], vocab[{ l, r }], skipped } – nie ganze Sätze. */
(function (root) {
  const TASK = /^(aufgaben?|übung(en)?|arbeitsaufträge?|arbeitsauftrag|exercises?|tasks?|activit(y|ies)|practice|exercices?|ejercicios?|teste dich|kannst du|übe)\b/i;
  const GENERIC = /^(vocabulary|vokabeln|wortschatz|words|language|merksatz|merke|auf einen blick|info|wissen|grammar|grammatik|biologie|mathematik|englisch|deutsch|klasse \d+|inhalt)$/i;
  const CAPTION = /^(abb\.?|abbildung|fig\.?|tab\.?|m ?\d+\b)/i;
  const EN = new Set('the and were they their with from that this have has had not you your she his her him for are but when what which into about them then there would could of to is on it he we at by or'.split(' '));
  const DE = new Set('der die das und ist sind ein eine einen einem einer den dem des mit von zu im in auf für nicht sich wird werden bei aus als auch wie du man es sie er an um oder'.split(' '));
  // häufige Hauptwörter ohne Fachgehalt und Wörter, die am Satzanfang groß stehen
  const STOP = new Set(('abb abbildung beispiel beispiele teil teile seite seiten zahl zahlen zeit jahr jahre tag tage art arten form formen fall frage fragen antwort text buch bild bilder name namen ' +
    'mensch menschen leben welt ecke zimmer luft ende anfang weg mal hilfe dinge ding sache grund stelle stellen möglichkeit ergebnis ausgangszahl versuch heft partner aufgabe aufgaben klasse kapitel öffnung ' +
    'handlung handlungen unterseite oberseite unser unsere länge wort wörter satz blick unit information grammar grammatik simple vocabulary geschichte chemie satzes alltag mittel jahren abgabe antworten kind kinder kindern stunde stunden ursachen lösungen hoffnung familien vorläufern zusammenhang aufbau umkehrung').split(' '));
  const GRAMMAR = ['simple past', 'simple present', 'present progressive', 'past progressive', 'present perfect progressive', 'present perfect', 'past perfect', 'going-to-future', 'will-future', 'future perfect',
    'conditional', 'if-clause', 'if-clauses', 'passive', 'reported speech', 'indirect speech', 'relative clause', 'relative clauses', 'gerund', 'infinitive', 'regular verb', 'irregular verb', 'regular verbs', 'irregular verbs',
    'adverb', 'adverbs', 'adjective', 'adjectives', 'comparative', 'superlative', 'modal verbs', 'question tag', 'passé composé', 'imparfait', 'futur composé', 'subjonctif', 'pretérito indefinido', 'pretérito perfecto'];

  // häufige englische Wörter ohne Inhalt für die Stunde
  const EN_COMMON = new Set(('about above after again against also always another around away back because been before began being below best better between both bring came come comes coming could does doing done down each early ' +
    'even ever every find first from gave gets getting give given goes going gone good great have having here himself home into just keep knew know last later leave left less like little long look looked looking looks lost made make ' +
    'makes many maybe more most much must named near never next nice nothing often once only other others over people perhaps place please pretty quite really right said same says seen sentence sentences should side since some something soon ' +
    'still such suddenly sure take taken tell than thank that their them then there these they thing things think this those thought three through today together told took turn twice under until upon used useful very walk walked want wanted ' +
    'wants well went were what when where which while will with without word words work would write year years yesterday yet your yours help morning evening night page unit station correct form text story partner question questions answer ' +
    'answers list number example language phrases remember dialogue classmates directions couldn didn doesn haven hasn isn wasn weren won wouldn pounds fifty twenty thirty hundred straight past across opposite week weekend days hours later noon some any got was were small big old new playing playing unser unsere').split(' '));
  /* Sprachmuster: daran erkennt das Gerät, worum es geht. Gemeldet wird der allgemeine Begriff, nicht der Satz aus dem Buch. */
  const PATTERNS = [
    [/\b(turn (left|right)|go straight (on|ahead)|(go|walk) (past|along|across|down|up))\b/g, 2, 'Wegbeschreibung', ['turn left/right', 'go straight on', 'go past', 'go across']],
    [/\b(next to|opposite|between|in front of|behind|on the (left|right))\b/g, 2, 'Ortsangaben', ['next to', 'opposite', 'between', 'in front of', 'behind']],
    [/\b(how much (is|are)|can i help you|i('|’)d like|would you like|pounds?|here you are)\b/g, 2, 'Einkaufsgespräch', ['how much is/are', 'would you like', 'can I help you']],
    [/\b(have|has|haven('|’)t|hasn('|’)t) (\w+ )?got\b/g, 2, 'have got', []],
    [/\b(some|any)\b/g, 3, 'some / any', []],
    [/\b(will (not )?(be|\w{3,})|won('|’)t)\b/g, 3, 'will-future', []],
    [/\bthere (is|are|was|were|isn|aren)\b/g, 2, 'there is / there are', []],
    [/\b(more \w+ than|\w+er than|as \w+ as|the most \w+)\b/g, 2, 'Vergleiche', []],
    [/\b(you|we|they|i) (must|mustn|should|shouldn|needn)\b/g, 2, 'Modalverben', []],
    [/\b(o('|’)clock|half past|quarter (past|to))\b/g, 2, 'Uhrzeit', ['half past', 'quarter to']]
  ];
  const SKILLS = [[/\b(listen|hör(t|e)?)\b/i, 'Hörverstehen'], [/\b(partner|act (it )?out|role play|partnerarbeit)\b/i, 'Partnerarbeit'], [/\b(write|schreib(e|t)?|verfasse)\b/i, 'Schreiben'],
    [/\b(read|lies|lest)\b/i, 'Leseverstehen'], [/\b(talk|tell|discuss|erzähle|diskutier(e|t))\b/i, 'Sprechen'], [/\b(draw|zeichne|skizziere)\b/i, 'Zeichnen']];

  const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const median = a => a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : 0;
  const words = s => s.match(/[\p{L}][\p{L}\p{M}'’-]*/gu) || [];
  const isFormula = t => /[=→⇌≈]/.test(t) || /^pH\b/.test(t) || /^[^.!?]*\b\d?\s?[A-Z][A-Za-z]?[A-Z]?\d?\s*\+\s*\d?\s?[A-Z]/.test(t) || /\d?[A-Z][a-z]?[₀-₉]/.test(t);
  const stem = w => w.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/(ern|en|er|es|e|n|s)$/, '');

  function lang(text, tie = 'de') {
    let e = 0, d = 0;
    words(text.toLowerCase()).forEach(w => { if (EN.has(w)) e++; if (DE.has(w)) d++; });
    return e === d ? tie : e > d ? 'en' : 'de';
  }

  /* Typische Lesefehler: großes I als kleines l („lonen“, „lodlösung“), „-“ statt Reaktionspfeil */
  const fix = t => t.replace(/(^|[\s(\-])l(?=[bcdfghjkmnpqrstvwxz]\p{Ll}|on(en)?\b|od)/gu, '$1I')
    .replace(/^(.*[₀-₉⁺⁻].*|[^=]*[A-Z][a-z]?\s*\+\s*[A-Z].*)$/u, m => /[=→]/.test(m) ? m : m.replace(/\s*[-–—]\s*(?=\d?\s?[A-Z])/u, ' → '));

  /* Seite gerade drehen, Zeilen mit Lage und Höhe */
  function prepare(raw) {
    const ls = raw.filter(l => l.t && l.t.trim() && l.c > 0.5);
    const long = ls.filter(l => len(l.b[0], l.b[1]) > 150);
    const ang = median((long.length ? long : ls).map(l => Math.atan2(l.b[1][1] - l.b[0][1], l.b[1][0] - l.b[0][0])));
    const c = Math.cos(-ang), s = Math.sin(-ang);
    const out = ls.map(l => {
      const p = l.b.map(([x, y]) => [x * c - y * s, x * s + y * c]);
      return { t: fix(l.t.trim().replace(/\s+/g, ' ')), tilt: Math.abs(ang), c: l.c, x0: Math.min(p[0][0], p[3][0]), x1: Math.max(p[1][0], p[2][0]), y: (p[0][1] + p[2][1]) / 2, h: (len(p[0], p[3]) + len(p[1], p[2])) / 2, col: l.col };
    });
    return out.sort((a, b) => a.y - b.y || a.x0 - b.x0);
  }

  function extract(raw) {
    const ls = prepare(raw);
    const page = lang(ls.map(l => l.t).join(' ')), langOf = t => lang(t, page);
    const h = median(ls.filter(l => words(l.t).length > 4).map(l => l.h)) || median(ls.map(l => l.h)) || 20;
    const pageTop = Math.min(...ls.map(l => l.y));
    ls.forEach(l => {
      const n = words(l.t).length;
      const plain = n >= 1 && n <= 8 && l.t.length >= 4 && !/[.!?,;…]$/.test(l.t) && !/\p{Ll}[.!?]\s*\p{Lu}/u.test(l.t) && !isFormula(l.t) && !CAPTION.test(l.t) && !/^\d+\s/.test(l.t) && !/^[a-z]\)/.test(l.t) && /^[\p{Lu}\d]/u.test(l.t);
      /* Überschrift: größer als der Text (nur bei geraden Fotos messbar) oder kurze Zeile, unter der ein neuer Absatz beginnt */
      const near = x => x !== l && Math.abs(x.x0 - l.x0) < h * 1.6;
      const below = ls.filter(x => near(x) && x.y > l.y + h * 0.5 && x.y < l.y + h * 2.8).sort((a, b) => a.y - b.y)[0];
      const above = ls.filter(x => near(x) && x.y < l.y - h * 0.5 && x.y > l.y - h * 1.9).sort((a, b) => b.y - a.y)[0];
      const opens = n <= 6 && !!below && /^[\p{Lu}\d]/u.test(below.t) && words(below.t).length >= 4 && (!above || /[.!?:]$/.test(above.t));
      l.head = plain && (opens || (l.tilt < 0.03 && l.h > h * 1.18));
      l.running = !l.head && l.y < pageTop + h * 3 && n <= 9;
    });
    const heads = ls.filter(l => l.head);
    const title = (ls[0] && ls[0].tilt < 0.03 ? [...heads].sort((a, b) => b.h - a.h)[0] : heads[0]) || null;

    /* Aufgabenteil: alles unter einer Aufgaben-Überschrift bis zur nächsten Überschrift, dazu nummerierte Arbeitsaufträge */
    const taskHeads = heads.filter(l => TASK.test(l.t));
    ls.forEach(l => {
      const above = heads.filter(x => x.y < l.y - h * 0.5 && x.x0 < l.x1 && x !== l).sort((a, b) => b.y - a.y)[0];
      l.task = taskHeads.includes(l) || (!l.head && !!above && taskHeads.includes(above)) || (/^\d{1,2}[.)]?\s+\p{Lu}\p{Ll}+/u.test(l.t) && !l.head) || /^[a-z]\)\s/.test(l.t) || /_{2,}/.test(l.t);
    });
    const body = ls.filter(l => !l.task);

    /* Vokabelspalten: kurze Zeile links, kurze Zeile rechts auf gleicher Höhe, eine Seite fremdsprachig */
    const short = body.filter(l => !l.head && !l.running && words(l.t).length <= 5 && !/[.!?:]$/.test(l.t) && !isFormula(l.t) && /\p{L}{2}/u.test(l.t) && !CAPTION.test(l.t));
    let vocab = [];
    const used = new Set();
    short.forEach(l => {
      if (used.has(l)) return;
      const r = short.filter(x => x !== l && !used.has(x) && x.x0 > l.x1 && Math.abs(x.y - l.y) < h * 0.75).sort((a, b) => a.x0 - b.x0)[0];
      if (!r) return;
      const german = /^(der|die|das|sich|etw|jdn|jdm)\b/i.test(r.t) || /[äöüß]/.test(r.t) || /(en|ern|eln)$/.test(r.t);
      if (german && !/^(der|die|das)\b/.test(l.t)) { vocab.push({ l: l.t, r: r.t }); used.add(l); used.add(r); }
    });
    if (vocab.length < 4) { vocab = []; used.clear(); }

    /* Absätze: für „steht am Satzanfang?“ und Trennstriche am Zeilenende */
    const rest = body.filter(l => !l.head && !used.has(l) && !l.running);
    const paras = [];
    rest.forEach(l => {
      const p = [...paras].reverse().find(q => Math.abs(q.x0 - l.x0) < h * 1.6 && l.y - q.y > 0 && l.y - q.y < h * 2.1);
      if (p) { p.n++; p.t = /\p{Ll}-$/u.test(p.t) && /^\p{Ll}/u.test(l.t) ? p.t.slice(0, -1) + l.t : p.t + ' ' + l.t; p.y = l.y; p.x0 = l.x0; }
      else paras.push({ t: l.t, x0: l.x0, y: l.y, n: 1 });
    });

    /* Beschriftungen in Karten, Zeichnungen und Schemata: einzelne kurze Zeilen ohne Satzzeichen */
    const labels = [];
    paras.forEach(p => {
      const t = p.t.replace(/\s*[£$€]?\s?\d+([.,]\d+)?\s*[£$€]?$/, '').trim(), n = words(t).length;
      if (p.n > 2 || n < 1 || n > 4 || t.length < 4 || /[.!?:;,=]/.test(t) || isFormula(t) || CAPTION.test(t) || GENERIC.test(t)) return;
      p.label = true;
      if (!labels.some(x => x.toLowerCase() === t.toLowerCase())) labels.push(t);
    });
    const hasPicture = labels.length >= 4;

    const formulas = [], count = new Map();
    const add = (w, score) => {
      const k = stem(w);
      const e = count.get(k) || { w, n: 0, s: 0, f: {} };
      e.f[w] = (e.f[w] || 0) + (score ? 1 : 0.4);
      e.w = Object.keys(e.f).sort((a, b) => e.f[b] - e.f[a] || a.length - b.length)[0];
      e.n++; e.s += score; count.set(k, e);
    };
    rest.forEach(l => {
      if (!isFormula(l.t) || words(l.t).filter(w => w.length > 4).length > 1) return;
      const big = l.t.includes('=') ? (l.t.match(/\d{2,}/g) || []).length : 0;
      const letters = new Set(l.t.match(/\p{L}/gu) || []).size;
      if (letters >= 2 && !big && !/\d\s?(cm|mm|km|m|kg|g|s|h)\b/.test(l.t)) formulas.push(l.t);
    });
    let foreign = 0;
    paras.forEach(p => {
      if (p.label && hasPicture) return;
      if (langOf(p.t) === 'en') { foreign++; return; }   // fremdsprachiger Lesetext: bleibt ganz auf dem Gerät
      const re = /[\p{L}][\p{L}\p{M}-]*/gu; let m;
      while ((m = re.exec(p.t))) {
        const w = m[0].replace(/-$/, '');
        if (w.length < 4 || !/^\p{Lu}\p{Ll}/u.test(w)) continue;
        const before = p.t.slice(0, m.index).trimEnd();
        const start = !before || /[.!?:]["“”]?$/.test(before);
        if (STOP.has(w.toLowerCase()) || DE.has(w.toLowerCase())) continue;
        add(w, start ? 0 : 1 + (w.length >= 10 ? 1 : 0));
      }
    });
    [...heads, ...ls.filter(l => l.running)].filter(l => !l.task && !GENERIC.test(l.t) && langOf(l.t) === 'de').forEach(l => words(l.t).forEach(w => {
      const e = count.get(stem(w));
      if (e) e.s += 2;
      else if (w.length > 3 && /^\p{Lu}\p{Ll}/u.test(w) && !STOP.has(w.toLowerCase()) && !DE.has(w.toLowerCase())) { add(w, 2); }   // einzelnes Hauptwort statt ganzer Überschrift
    }));
    const all = body.map(l => l.t).join(' ').toLowerCase();
    const grammar = [];
    GRAMMAR.forEach(g => { if (all.includes(g) && !grammar.some(x => x.includes(g) || g === x + 's')) grammar.push(g); });
    const signal = (all.match(/signalwörter:?\s*([^.]{3,90})/) || [])[1];
    const signals = signal && grammar.length ? signal.split(',').map(s => s.trim()).filter(s => s && s.split(' ').length <= 3).slice(0, 5) : [];

    if (/\bph-wert/.test(all)) count.set('ph', { w: 'pH-Wert', s: 3 });
    /* Fremdsprachige Seite: einzelne Inhaltswörter und allgemeine Sprachmuster statt Sätzen */
    const english = [], patterns = [];
    if (page === 'en' || ls.filter(l => langOf(l.t) === 'en' && words(l.t).length > 3).length >= 3) {
      const inText = new Map(), low = l => l.t.toLowerCase().replace(/’/g, "'");
      const en = ls.filter(l => !used.has(l) && (l.head || l.running || langOf(l.t) === 'en'));
      const own = new Set(en.filter(l => !l.task).flatMap(l => words(low(l))));
      const names = new Set(ls.flatMap(l => [...l.t.matchAll(/\p{L},?\s(\p{Lu}\p{Ll}+)/gu)].map(m => m[1].toLowerCase())));
      const shown = (labels.join(' ') + ' ' + grammar.join(' ')).toLowerCase();
      en.forEach(l => words(low(l)).forEach(w => {
        w = w.replace(/'.*$/, '');
        if (w.length < 3 || (w.length === 3 && !l.head && !own.has(w)) || !own.has(w) || EN.has(w) || EN_COMMON.has(w) || (names.has(w) && !l.head) || shown.includes(w) || STOP.has(w) || DE.has(w)) return;
        inText.set(w, (inText.get(w) || 0) + (l.head ? 2 : 1));
      }));
      english.push(...[...inText].filter(([w, n]) => w.length > 3 || n > 1).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).map(x => x[0]).slice(0, 10));
      const txt = ls.map(low).join(' ');
      PATTERNS.forEach(([re, min, name, extra]) => { if ((txt.match(re) || []).length >= min) patterns.push(name, ...extra.filter(x => txt.includes(x.split('/')[0]))); });
    }
    const taskText = ls.filter(l => l.task).map(l => l.t).join(' ');
    const skills = SKILLS.filter(([re]) => re.test(taskText)).map(x => x[1]);

    const nouns = [...count.values()].filter(e => e.s > 0).sort((a, b) => b.s - a.s || b.w.length - a.w.length).map(e => e.w);
    const clean = t => t.replace(/^(grammar|grammatik|info|merke|beispiel)\s*:\s*/i, '');
    const running = ls.filter(l => l.running && words(l.t).length >= 2 && words(l.t).length <= 6 && !/[.!?,]$/.test(l.t) && l.y < (title ? title.y : pageTop + h * 2)).map(l => l.t).slice(0, 1);
    const headTexts = [...new Set([...running, ...heads.filter(l => !l.task && !GENERIC.test(l.t) && !TASK.test(l.t)).map(l => clean(l.t))])].slice(0, 8);
    return {
      title: title && !TASK.test(title.t) && !GENERIC.test(title.t) ? title.t : (headTexts[0] || ''),
      heads: headTexts, terms: [...new Set([...grammar, ...signals, ...patterns, ...english, ...nouns])].slice(0, 36), labels: hasPicture ? labels.slice(0, 16) : [], skills, formulas: [...new Set(formulas)].slice(0, 6),
      vocab, lines: ls.length, taskLines: ls.filter(l => l.task).length, foreign, conf: ls.length ? ls.reduce((a, l) => a + l.c, 0) / ls.length : 0
    };
  }

  /* Was an die KI geht: kurze Stichworte, alphabetisch statt in Buchreihenfolge */
  function payload(sel) {
    const abc = a => [...a].sort((x, y) => x.localeCompare(y, 'de'));
    const out = [];
    if (sel.subject) out.push(`Fach: ${sel.subject}`);
    if (sel.grade) out.push(`Jahrgang: ${sel.grade}`);
    if (sel.heads.length) out.push(`Überschriften: ${sel.heads.join(' | ')}`);
    if (sel.terms.length) out.push(`Begriffe: ${abc(sel.terms).join(', ')}`);
    if (sel.labels && sel.labels.length) out.push(`Beschriftungen in einer Abbildung: ${abc(sel.labels).join(', ')}`);
    if (sel.picture) out.push(`Abbildung (von der Lehrkraft beschrieben): ${sel.picture}`);
    if (sel.skills && sel.skills.length) out.push(`Arbeitsformen: ${sel.skills.join(', ')}`);
    if (sel.formulas.length) out.push(`Formeln: ${sel.formulas.join(' | ')}`);
    return out.join('\n');
  }
  /* Auftrag an die KI: bekommt nur payload(), nie Foto oder Seitentext */
  const SYSTEM = `Du hilfst einer Lehrkraft, eine gehaltene Unterrichtsstunde zu dokumentieren. Du bekommst nur Stichworte, die ein Gerät aus einer Buchseite gezogen hat: Begriffe, Beschriftungen aus Abbildungen, Formeln, manchmal Überschriften. Den Buchtext und die Bilder kennst du nicht.

- topic: ein Thema der Stunde, höchstens 8 Wörter, deutsch.
- terms: die 5 bis 12 wichtigsten Fachbegriffe in Grundform (Einzahl, ohne Artikel). Alltagswörter weglassen. Offensichtliche Lesefehler berichtigen.
- rules: 1 bis 5 Regeln, Merksätze oder Formeln, die zu Thema und Stichworten gehören. Formuliere sie selbst, kurz und altersgerecht, aus gesichertem Fachwissen. Verstümmelte Formeln berichtigst du. Nenne nichts, worauf kein Stichwort hindeutet.
- Bei Fremdsprachen: topic nennt Situation und Sprachziel (z. B. »Wegbeschreibung mit einer Schatzkarte«), rules erklären die passenden Redemittel oder die Grammatik auf Deutsch mit einem eigenen Beispielsatz. In terms stehen wichtige Wörter und Redemittel in der Fremdsprache.
- unsure: kurzer Hinweis, wenn Stichworte unklar sind oder ein Lesefehler den Sinn ändern könnte, sonst leer.
Antworte nur mit JSON: {"topic":"","terms":[""],"rules":[""],"unsure":""}`;
  const api = { extract, prepare, payload, SYSTEM };
  if (typeof module !== 'undefined') module.exports = api; else root.Stichworte = api;
})(globalThis);
