// Feste, gültige KI-Antworten je Schema. autoResponder erkennt am mitgeschickten Schema, was verlangt ist.
const { sampleWorksheet } = require('./ai');

const R = {
  worksheet: sampleWorksheet,
  quicktest: () => ({
    title: 'Kurztest Simple Past', notes: '',
    blocks: [
      { label: 'Aufgabe 1: Verbformen', type: 'luecke', points: 4, html: '<p>go – ____, see – ____</p>', lines: 0, minutes: 4, solutionHtml: '<p>went, saw</p>' },
      { label: 'Aufgabe 2: Sätze', type: 'freitext', points: 6, html: '<p>Schreibe zwei Sätze im Simple Past.</p>', lines: 3, minutes: 6, solutionHtml: '<p>Individuell.</p>' }
    ]
  }),
  exam: () => ({
    title: 'Klassenarbeit Unit 2', notes: '',
    blocks: [
      { label: 'Aufgabe 1: Wortschatz', type: 'luecke', afb: 'I', points: 10, minutes: 10, html: '<p>Ergänze die Lücken.</p>', lines: 0,
        solutionHtml: '<p>Lösung</p>', expectations: [{ text: 'je Lücke 1 P.', points: 10 }], competence: 'Wortschatz', part: '', stoff: 'Unit 2' },
      { label: 'Aufgabe 2: Grammatik', type: 'sonstige', afb: 'II', points: 10, minutes: 15, html: '<p>Setze ins Simple Past.</p>', lines: 0,
        solutionHtml: '<p>Lösung</p>', expectations: [{ text: 'Form richtig', points: 6 }, { text: 'Schreibung', points: 4 }], competence: 'Grammatik', part: '', stoff: 'Simple Past' },
      { label: 'Aufgabe 3: Schreiben', type: 'freitext', afb: 'III', points: 10, minutes: 20, html: '<p>Schreibe einen Tagebucheintrag.</p>', lines: 8,
        solutionHtml: '<p>Erwartung</p>', expectations: [{ text: 'Inhalt', points: 5 }, { text: 'Sprache', points: 5 }], competence: 'Schreiben', part: '', stoff: 'Unit 2' }
    ]
  }),
  lessonplan: () => ({
    title: 'Simple Past üben', notes: '', goal: 'Die SuS bilden das Simple Past.', competencies: ['Grammatik'], prerequisites: '',
    phases: [
      { minutes: 10, phase: 'Einstieg', teacher: 'Bildimpuls', students: 'äußern sich', socialForm: 'Plenum', media: 'Beamer', material: '' },
      { minutes: 25, phase: 'Erarbeitung', teacher: 'teilt M1 aus', students: 'bearbeiten M1', socialForm: 'EA', media: 'AB', material: 'M1' },
      { minutes: 10, phase: 'Sicherung', teacher: 'moderiert', students: 'vergleichen', socialForm: 'Plenum', media: 'Tafel', material: '' }
    ],
    reserve: 'Zusatzaufgabe', homework: 'WB S. 24', board: 'Simple Past: Verb + ed',
    materials: [{ id: 'M1', title: 'Übungsblatt', brief: 'Lückentext zum Simple Past', minutes: 20 }]
  }),
  vocab: () => ({
    title: 'Vokabeln Unit 2', notes: '', kind: 'vocab', wordLabel: 'Englisch', phonLabel: 'Aussprache', meaningLabel: 'Deutsch', exampleLabel: 'Beispiel',
    items: [
      { word: 'yesterday', phon: 'ˈjestədeɪ', meaning: 'gestern', example: 'I played yesterday.' },
      { word: 'to win', phon: 'tə wɪn', meaning: 'gewinnen', example: 'We won the match.' }
    ], tip: ''
  }),
  cards: () => ({
    title: 'Merkkarten Simple Past', notes: '',
    cards: [
      { title: 'Regelmäßige Verben', html: '<p>Verb + <b>-ed</b></p>', examples: ['play → played'], extra: '', tip: '' },
      { title: 'Signalwörter', html: '<p>yesterday, last week, ago</p>', examples: ['two days ago'], extra: '', tip: '' }
    ]
  }),
  board: () => ({
    title: 'Tafelbild Simple Past', notes: '', question: 'Wie bilde ich das Simple Past?', layout: 'tree',
    nodes: [
      { id: 'n1', heading: 'Simple Past', text: 'abgeschlossene Handlung', color: 'yellow', style: 'box', parent: '' },
      { id: 'n2', heading: 'regelmäßig', text: 'Verb + ed', color: 'white', style: 'box', parent: 'n1' },
      { id: 'n3', heading: 'unregelmäßig', text: 'go → went', color: 'white', style: 'box', parent: 'n1' }
    ],
    edges: [], summary: 'Merke: -ed oder Liste'
  }),
  source: () => ({
    title: 'Access 2, Unit 2, S. 38', pairKind: 'vocab', leftLabel: 'Englisch', rightLabel: 'Deutsch',
    pairs: [{ left: 'yesterday', right: 'gestern' }, { left: 'to win', right: 'gewinnen' }],
    rules: [{ kind: 'grammar', text: 'Simple Past: Verb + ed' }], hasCalculations: false, notes: ''
  }),
  comp: () => ({ source: 'KI-Vorschlag', notes: '', items: [{ area: 'Sprechen', text: 'über Vergangenes berichten' }, { area: 'Schreiben', text: 'kurze Texte verfassen' }] }),
  toc: () => ({ textbook: 'Access 2', notes: '', units: [{ unit: 'Unit 1', title: 'Back to school', topics: 'Simple Present', pages: '8–29' }, { unit: 'Unit 2', title: 'My week', topics: 'Simple Past', pages: '30–51' }] }),
  plan: () => ({ notes: '', items: [{ kind: 'unit', title: 'Unit 2', from: '2026-11-02', to: '2026-12-18' }] }),
  rules: () => ({ found: true, tasksMin: 3, tasksMax: 5, afbI: 40, afbII: 40, afbIII: 20, afbShow: 'off', minutes: 45, perTerm: 2, parts: [], aids: 'Wörterbuch', approval: 33, otherRules: [], source: 'Fachschaft', notes: '' })
};

function schemaOf(req) {
  const b = req.body || {};
  if (req.provider === 'gemini') return b.generationConfig && b.generationConfig.responseJsonSchema;
  return b.output_config && b.output_config.format && b.output_config.format.schema;
}

function kindOfSchema(s) {
  if (!s || !s.properties) return null;
  const p = s.properties;
  if (p.phases) return 'lessonplan';
  if (p.cards) return 'cards';
  if (p.nodes) return 'board';
  if (p.pairKind) return 'source';
  if (p.units) return 'toc';
  if (p.found) return 'rules';
  if (p.items && p.items.items && p.items.items.properties) {
    const ip = p.items.items.properties;
    if (ip.word) return 'vocab';
    if (ip.area) return 'comp';
    if (ip.kind) return 'plan';
  }
  if (p.blocks) {
    const bp = p.blocks.items.properties;
    if (bp.afb) return 'exam';
    if (bp.level) return 'worksheet';
    return 'quicktest';
  }
  return null;
}

/* Antwortet passend zum Schema. Ohne Schema (z. B. Grafik-Nachbesserung) → Fehler 400 */
function autoResponder(req) {
  const kind = kindOfSchema(schemaOf(req));
  req.kind = kind;
  if (!kind) return { status: 400 };
  return { json: R[kind]() };
}

module.exports = { R, autoResponder, kindOfSchema };
