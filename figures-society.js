/* =========================================================
   SCHAUBILDER FÜR GESCHICHTE UND POLITIK
   state      = Verfassungsschaubild aus geprüften Vorlagen (SO_STATES): Organe und Pfeile stehen fest im Code,
                die KI wählt nur die Vorlage und die Lücken.
   society    = Gesellschaftspyramide mit gezeichneten Figuren (Vorlagen SO_SOCIETIES oder eigene Schichten)
   parliament = Sitzverteilung (Vorlagen SO_PARLIAMENTS oder eigene Zahlen); Mehrheit, Bündnisse und Sitze rechnet die App
   Zeichenstift saPen und Farben sa-… aus figures-scenes.js.
   ========================================================= */

/* ---------- Figuren: 40 breit, Standlinie unten (y = 0), Mitte x = 0 ---------- */

const SO_HAIR = 'M-8-49q-1-10 8-10t8 10q-4-5-8-5t-8 5z';
const soBody = (robe) => a => a.p('M-9-38Q0-43 9-38L14 0H-14Z', robe).p('M-9-37L-15-18M9-37L15-18', 'tail');
const soMan = (coat, legs) => a => a.p('M-8-20V0H-1V-16H1V0H8V-20Z', legs).p('M-10-37Q0-43 10-37L11-16H-11Z', coat).p('M-10-36L-15-17M10-36L15-17', 'tail');
const soHead = (a, hair = 'brown') => { a.c(0, -49, 8, 'peach'); if (hair) a.p(SO_HAIR, hair); a.c(-3, -48, 0.9, 'ink').c(3, -48, 0.9, 'ink').p('M-2.5-44.5q2.5 2 5 0'); };
const soCrown = (a) => a.p('M-8-54V-64L-4-59 0-66 4-59 8-64V-54Z', 'yellow');
const SO_PEOPLE = {
  king: a => { soBody('red')(a); a.p('M-4-40H4L6 0H-6Z', 'cream'); soHead(a); soCrown(a); a.p('M16-34V0', 'leg').c(16, -37, 4, 'yellow'); },
  queen: a => { soBody('purple')(a); a.p('M-10-52q-3 12 1 16M10-52q3 12-1 16', 'tail'); soHead(a); soCrown(a); },
  noble: a => { soMan('blue', 'cream')(a); a.p('M-4-40L0-30 4-40Z', 'white'); soHead(a, 'stone'); a.p('M-12-56H12L7-62H-7Z', 'navy'); a.p('M12-20L20-2'); },
  lady: a => { a.p('M-7-38Q0-42 7-38L6-24 18 0H-18L-6-24Z', 'pink').p('M-7-37L-14-20M7-37L14-20', 'tail'); soHead(a, 'yellow'); },
  knight: a => { soMan('grey', 'slate')(a); a.p('M-9-41V-54a9 9 0 0 1 18 0v13Z', 'grey').r(-6, -52, 12, 4, 'ink').p('M0-62q8-6 10 2', 'tail').p('M-22-34h14v10q0 8-7 11-7-3-7-11Z', 'red').p('M17-46V-10M13-20h8', 'tail'); },
  bishop: a => { soBody('purple')(a); a.p('M-3-40H3V0H-3Z', 'yellow'); soHead(a, ''); a.p('M-8-53Q-10-62 0-72 10-62 8-53Z', 'white').p('M0-70V-54'); a.p('M17 0V-50q0-8-6-8-5 0-5 5', 'tail'); },
  priest: a => { soBody('ink')(a); a.r(-3, -41, 6, 3, 'white').p('M0-34v10M-3-31h6', 'whiteline'); soHead(a); },
  monk: a => { soBody('brown')(a); a.p('M-12-20H12'); a.c(0, -49, 8, 'peach').p('M-8-49q-1-5 2-8M8-49q1-5-2-8', 'tail').c(-3, -48, 0.9, 'ink').c(3, -48, 0.9, 'ink'); },
  merchant: a => { soMan('green', 'brown')(a); soHead(a); a.p('M-10-55H10L8-63H-8Z', 'darkgreen').p('M13-19q7 0 7 8 0 6-7 6t-7-6q0-8 7-8z', 'yellow'); },
  craftsman: a => { soMan('orange', 'slate')(a); a.p('M-6-33H6V-10H-6Z', 'tan'); soHead(a); a.p('M15-18V-34', 'tail').r(10, -39, 11, 6, 'grey'); },
  farmer: a => { soMan('tan', 'brown')(a); soHead(a); a.p('M-14-54H14L6-62H-6Z', 'yellow').p('M17 0V-44M12-44v-8M17-44v-9M22-44v-8M12-44h10', 'tail'); },
  farmerwoman: a => { soBody('teal')(a); a.p('M-6-32H6L8-4H-8Z', 'white'); soHead(a, 'tan'); a.p('M-9-46Q-10-60 0-60T9-46Q5-54 0-54T-9-46Z', 'white').e(14, -14, 8, 5, 'tan'); },
  servant: a => { a.p('M-7-20V0M7-20V0', 'tail').p('M-9-38Q0-42 9-38L10-14H-10Z', 'sand').p('M-9-37L-14-20M9-37L14-20', 'tail'); soHead(a, 'dark'); },
  soldier: a => { soMan('darkgreen', 'slate')(a); soHead(a, ''); a.p('M-9-51a9 9 0 0 1 18 0h2v2H-11v-2z', 'green').p('M16-4V-58', 'leg'); },
  worker: a => { soMan('blue', 'navy')(a); soHead(a, ''); a.p('M-8-52q0-8 8-8t8 8h5v2H-8Z', 'slate').p('M15-17V-32', 'tail').r(9, -38, 13, 6, 'grey'); },
  factory: a => { soMan('ink', 'slate')(a); a.p('M-4-40L0-28 4-40Z', 'white'); soHead(a); a.r(-7, -72, 14, 16, 'ink').r(-11, -57, 22, 3, 'ink').p('M15-18V0', 'tail'); },
  citizen: a => { soMan('slate', 'ink')(a); a.p('M-4-40L0-30 4-40Z', 'white').p('M0-38v12', 'tail'); soHead(a); },
  citizenwoman: a => { a.p('M-5-18V0M5-18V0', 'tail').p('M-9-38Q0-42 9-38L7-27 12-12H-12L-7-27Z', 'teal').p('M-9-37L-14-20M9-37L14-20', 'tail').p('M-9-50Q-12-38-8-36H8Q12-38 9-50Z', 'brown'); soHead(a); },
  judge: a => { soBody('red')(a); a.p('M-5-40L0-28 5-40Z', 'white'); soHead(a); a.r(-9, -60, 18, 6, 'red'); },
  scribe: a => { a.p('M-7-18V0M7-18V0', 'tail').p('M-9-22H9L11-8H-11Z', 'white').p('M-9-38Q0-42 9-38L8-20H-8Z', 'peach').p('M-9-37L-13-22M9-37L13-22', 'tail'); soHead(a, 'ink'); a.r(8, -27, 14, 10, 'sand').p('M10-24h10M10-21h7'); },
  pharaoh: a => { a.p('M-7-18V0M7-18V0', 'tail').p('M-10-24H10L12-6H-12Z', 'white').p('M-9-38Q0-42 9-38L9-22H-9Z', 'peach').p('M-10-39Q0-28 10-39Z', 'teal'); a.p('M-9-52Q0-66 9-52L14-34H-14Z', 'yellow').p('M-10-50l-3 12M10-50l3 12'); a.c(0, -47, 7, 'peach').c(-3, -47, 0.9, 'ink').c(3, -47, 0.9, 'ink').p('M-2.5-43.5q2.5 2 5 0').p('M0-40v6', 'leg').p('M14-16L20-40q3-6 6-1', 'tail'); },
  vizier: a => { soBody('white')(a); a.p('M-9-37Q0-28 9-37Z', 'yellow'); soHead(a, 'ink'); a.p('M16 0V-46', 'tail'); },
  egyptianpriest: a => { soBody('white')(a); a.p('M-10-36L8-6', 'tail').p('M-10-38L12-10 7-4-12-30Z', 'yellow'); soHead(a, ''); },
  brahmin: a => { a.p('M-7-18V0M7-18V0', 'tail').p('M-9-24H9L11-4H-11Z', 'white').p('M-9-38Q0-42 9-38L9-22H-9Z', 'brown').p('M-9-37L-14-20M9-37L14-20', 'tail').p('M-9-38L9-22 9-29-3-39Z', 'orange'); soHead(a, 'grey'); },
  indianwarrior: a => { soMan('red', 'cream')(a); a.p('M-9-23H9', 'tail'); soHead(a, ''); a.p('M-10-52Q-10-64 0-64T10-52Q0-57-10-52Z', 'orange').p('M17-6V-36M13-14h8', 'tail'); },
  indianmerchant: a => { soBody('yellow')(a); soHead(a, ''); a.p('M-10-52Q-10-64 0-64T10-52Q0-57-10-52Z', 'green').p('M13-19q7 0 7 8 0 6-7 6t-7-6q0-8 7-8z', 'tan'); },
  indianworker: a => { soMan('teal', 'cream')(a); soHead(a, 'ink'); a.p('M16 0V-40', 'tail').p('M11-44h10v6h-10z', 'grey'); },
  indianman: a => { soMan('stone', 'cream')(a); soHead(a, 'ink'); },
  indianwoman: a => { soBody('purple')(a); a.p('M-9-38L9-10 11-18-2-40Z', 'pink'); soHead(a, 'ink'); },
  senator: a => { soBody('white')(a); a.p('M9-38Q-8-26-13-4L-7 0Q-2-20 13-26Z', 'red'); soHead(a, 'stone'); }
};
const SO_PEOPLE_ALIASES = {
  koenig: 'king', kaiser: 'king', emperor: 'king', fuerst: 'noble', koenigin: 'queen', adel: 'noble', adliger: 'noble', adeliger: 'noble', herzog: 'noble', graf: 'noble', edelmann: 'noble', dame: 'lady', adlige: 'lady',
  ritter: 'knight', bischof: 'bishop', papst: 'bishop', pope: 'bishop', klerus: 'bishop', priester: 'priest', pfarrer: 'priest', geistlicher: 'priest', moench: 'monk', haendler: 'merchant', kaufmann: 'merchant', handwerker: 'craftsman', artisan: 'craftsman',
  bauer: 'farmer', peasant: 'farmer', baeuerin: 'farmerwoman', magd: 'farmerwoman', knecht: 'servant', sklave: 'servant', slave: 'servant', diener: 'servant', tageloehner: 'servant', soldat: 'soldier', arbeiter: 'worker', fabrikant: 'factory', unternehmer: 'factory', fabrikbesitzer: 'factory',
  buerger: 'citizen', politiker: 'citizen', politician: 'citizen', buergerin: 'citizenwoman', politikerin: 'citizenwoman', frau: 'citizenwoman', woman: 'citizenwoman', richter: 'judge', schreiber: 'scribe', beamter: 'scribe', pharao: 'pharaoh', wesir: 'vizier', patrizier: 'senator'
};

function soPersonType(v) {
  const k = soKey(v), hit = Object.hasOwn(SO_PEOPLE_ALIASES, k) ? SO_PEOPLE_ALIASES[k] : k;
  return Object.hasOwn(SO_PEOPLE, hit) ? hit : null;
}

function soPerson(parent, type, x, y, s = 1) {
  const pen = saPen(svgEl('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s})` }, parent));
  pen.e(0, 0, 15, 3, 'shade n');
  SO_PEOPLE[type](pen);
}

/* Zeichen für Staatsorgane, Ursprung Mitte, ca. 30 × 30 */
const SO_ICONS = {
  parliament: a => a.p('M-15 13V-1H15V13Z', 'cream').p('M-9-1A9 9 0 0 1 9-1Z', 'sky').p('M0-10v-5').p('M0-15h6v3H0', 'yellow').p('M-10 2v9M-5 2v9M0 2v9M5 2v9M10 2v9').r(-17, 12, 34, 3, 'sand'),
  council: a => a.p('M-15 13V-2H15V13Z', 'sand').p('M-17-2L0-13 17-2Z', 'tan').p('M-10 1v10M-3.5 1v10M3.5 1v10M10 1v10').r(-17, 12, 34, 3, 'stone'),
  government: a => a.r(-14, -11, 28, 25, 'stone').row(-10, -7, 3, 8, 5, 5, 'sky').row(-10, 2, 2, 15, 5, 5, 'sky').r(-3, 2, 6, 12, 'slate'),
  court: a => a.p('M0-13V12M-8 13H8M-12-9H12', 'tail').p('M-17 1L-12-9-7 1ZM7 1L12-9 17 1Z', 'white').p('M-18 1a6 5 0 0 0 12 0zM6 1a6 5 0 0 0 12 0z', 'yellow'),
  crown: a => a.p('M-13 9V-8L-6 0 0-12 6 0 13-8V9Z', 'yellow').c(-13, -9, 2, 'red').c(0, -13, 2, 'red').c(13, -9, 2, 'red'),
  person: a => a.p('M-12 14Q-12-1 0-1T12 14Z', 'slate').p('M-3-1L0 6 3-1Z', 'white').c(0, -7, 6.5, 'peach'),
  people: a => a.p('M-18 14Q-18 2-10 2T-2 14Z', 'teal').c(-10, -4, 5, 'peach').p('M2 14Q2 2 10 2T18 14Z', 'orange').c(10, -4, 5, 'peach').p('M-9 15Q-9 0 0 0T9 15Z', 'blue').c(0, -7, 6, 'peach'),
  ballot: a => a.r(-13, -2, 26, 16, 'blue').r(-7, -4, 14, 4, 'ink').p('M-6-3V-15H6V-3Z', 'white').p('M-3-10l2.5 3L4-12'),
  helmet: a => a.p('M-13 1Q-14-18 0-17T13 1L12-1Q0-11-12-1Z', 'red').p('M-10 13V-1a10 10 0 0 1 20 0V13H4V3H-4V13Z', 'yellow').p('M0-11V9', 'none'),
  paper: a => a.p('M-10-14H6L11-9V14H-10Z', 'white').p('M-6-7H4M-6-2H7M-6 3H7M-6 8H2')
};

/* ---------- Verfassungsschaubild ----------
   organs: Schlüssel: [Name, Zusatz, Zeichen, x, y, Breite, Höhe]  (x, y = linke obere Ecke, Breite des Blatts 700)
   links:  [von, nach, Text, { s: Seite von+nach 'tb'|'rl'…, x|y: Lage der Linie, two: Pfeil in beide Richtungen, over: Höhe des Umwegs oben }]
   Inhalte geprüft an: Grundgesetz, WRV und RV 1871 (Artikel in den Texten), Klett-/bpb-Material zu 1791.
   Bund: bundestag.de, bundesrat.de, bpb.de. EU: european-union.europa.eu, curia.europa.eu, bpb.de. USA: usa.gov, archives.gov, trumanlibrary.gov.
   Großbritannien (Stand 01/2027): commonslibrary.parliament.uk, members.parliament.uk, parliament.uk (Parliament Acts), Cabinet Manual. Wahlalter bewusst weggelassen (Senkung auf 16 im Gang).
   Athen: bpb.de (Informationen zur politischen Bildung 332). Rom: Uni Trier, Übersicht zur römischen Republik.
   DDR: Art. 50 der Verfassung von 1974, bundestag.de, bpb.de (DDR kompakt), wahlrecht.de. 1849: Verfassungstext (e-archiv.li), §§ 73, 79, 86–94, 101. NS-Staat: Klett-Arbeitsblatt „Der Führerstaat“, bpb.de. */
const SO_STATES = {
  grundgesetz: {
    label: 'Bundesrepublik Deutschland (Grundgesetz)', title: 'Die Verfassungsorgane der Bundesrepublik Deutschland',
    organs: {
      bverfg: ['Bundesverfassungsgericht', '16 Richterinnen und Richter, 12 Jahre', 'court', 0, 0, 190, 74],
      breg: ['Bundesregierung', 'Bundeskanzler/in, Minister/innen', 'government', 262, 0, 180, 74],
      bp: ['Bundespräsident/in', '5 Jahre', 'person', 530, 0, 170, 74],
      br: ['Bundesrat', '69 Mitglieder der Landesregierungen', 'council', 0, 142, 190, 74],
      bt: ['Bundestag', '4 Jahre, beschließt die Gesetze', 'parliament', 262, 142, 180, 74],
      bv: ['Bundesversammlung', 'Bundestag und gleich viele von den Landtagen Gewählte', 'people', 510, 142, 190, 74],
      lreg: ['Landesregierungen', '16 Länder', 'government', 0, 272, 190, 54],
      lt: ['Landesparlamente', '', 'parliament', 0, 370, 190, 44],
      volk: ['Wahlberechtigte', 'Bürgerinnen und Bürger ab 18 Jahren', 'ballot', 0, 458, 700, 48]
    },
    links: [['volk', 'bt', 'wählen', {}], ['volk', 'lt', 'wählen', {}], ['lt', 'lreg', 'wählen Regierungschef/in', {}], ['lreg', 'br', 'entsenden Mitglieder', {}],
      ['br', 'bverfg', 'wählt die Hälfte', {}], ['bt', 'bverfg', 'wählt die Hälfte', { elbow: [226, 179, 226, 48] }], ['bt', 'breg', 'wählt Bundeskanzler/in', {}],
      ['bv', 'bp', 'wählt', {}], ['bp', 'breg', 'ernennt, entlässt', {}], ['bt', 'bv', 'Mitglied', {}]]
  },
  weimar: {
    label: 'Weimarer Republik (Verfassung von 1919)', title: 'Die Weimarer Verfassung von 1919',
    organs: {
      rp: ['Reichspräsident', '7 Jahre; Oberbefehl über die Reichswehr, Notverordnungen (Art. 48)', 'person', 0, 0, 185, 216],
      reg: ['Reichsregierung', 'Reichskanzler und Reichsminister', 'government', 285, 0, 175, 74],
      rt: ['Reichstag', '4 Jahre, beschließt die Gesetze', 'parliament', 285, 142, 175, 74],
      rr: ['Reichsrat', 'Vertreter der Länder', 'council', 540, 142, 160, 74],
      lr: ['Länderregierungen', '', 'government', 540, 272, 160, 44],
      lt: ['Landtage', '', 'parliament', 540, 360, 160, 44],
      volk: ['Wahlberechtigte', 'Männer und Frauen ab 20 Jahren', 'ballot', 0, 448, 700, 48]
    },
    links: [['volk', 'rp', 'wählen direkt', {}], ['volk', 'rt', 'wählen', {}], ['volk', 'lt', 'wählen', {}], ['lt', 'lr', 'bilden', {}], ['lr', 'rr', 'entsenden', {}],
      ['rp', 'reg', 'ernennt, entlässt', { y: 37 }], ['rp', 'rt', 'kann auflösen', { y: 179 }], ['rt', 'reg', 'kann Misstrauen aussprechen', {}], ['rr', 'rt', 'kann Ein-spruch erheben', {}]]
  },
  kaiserreich: {
    label: 'Deutsches Kaiserreich (Verfassung von 1871)', title: 'Die Verfassung des Deutschen Reiches von 1871',
    organs: {
      kaiser: ['Deutscher Kaiser', 'zugleich König von Preußen, erblich; Oberbefehl über Heer und Flotte', 'crown', 0, 0, 180, 216],
      kanzler: ['Reichskanzler', 'leitet die Regierung', 'person', 272, 0, 170, 74],
      br: ['Bundesrat', '58 Stimmen, davon 17 preußische; beschließt Gesetze mit dem Reichstag', 'council', 520, 0, 180, 216],
      rt: ['Reichstag', '397 Abgeordnete (ab 1874)', 'parliament', 272, 142, 170, 74],
      volk: ['Wahlberechtigte', 'Männer ab 25 Jahren', 'ballot', 180, 290, 262, 54],
      laender: ['25 Bundesstaaten', 'Fürsten und Freie Städte', 'crown', 500, 290, 200, 54],
      ohne: ['Ohne Wahlrecht', 'Frauen', '', 0, 290, 140, 54]
    },
    links: [['kaiser', 'kanzler', 'ernennt, entlässt', { y: 37 }], ['kaiser', 'rt', 'beruft ein, schließt', { y: 179 }], ['kanzler', 'br', 'führt Vorsitz', { y: 37 }],
      ['br', 'rt', 'löst auf mit Zustimmung des Kaisers', { y: 179 }], ['volk', 'rt', 'wählen', {}], ['laender', 'br', 'entsenden Vertreter', {}]]
  },
  frankreich1791: {
    label: 'Frankreich 1791 (konstitutionelle Monarchie)', title: 'Die französische Verfassung von 1791',
    organs: {
      koenig: ['König', 'erblich, an die Verfassung gebunden; Oberbefehl über die Armee', 'crown', 0, 0, 190, 84],
      minister: ['Minister', '', 'government', 0, 158, 190, 46],
      nv: ['Nationalversammlung', '745 Abgeordnete, 2 Jahre; beschließt die Gesetze', 'parliament', 290, 0, 190, 204],
      gericht: ['Gerichte', 'gewählte Richter', 'court', 545, 0, 155, 204],
      wm: ['Wahlmänner', 'ca. 50 000 wohlhabende Männer', 'people', 290, 272, 410, 48],
      aktiv: ['Aktivbürger', 'ca. 4 Mio. Männer ab 25 Jahren, die eine Mindeststeuer zahlen', 'ballot', 290, 380, 410, 54],
      passiv: ['Passivbürger', 'ärmere Männer und alle Frauen: kein Wahlrecht', 'people', 0, 380, 250, 54]
    },
    links: [['koenig', 'nv', 'aufschieben-des Veto', { y: 42 }], ['koenig', 'minister', 'ernennt, entlässt', {}], ['nv', 'minister', 'kontrolliert', { y: 181 }],
      ['wm', 'nv', 'wählen', {}], ['wm', 'gericht', 'wählen', {}], ['aktiv', 'wm', 'wählen', {}]]
  },
  usa: {
    label: 'USA', title: 'Das politische System der USA',
    organs: {
      president: ['Präsident/in', 'Staats- und Regierungschef/in; 4 Jahre, höchstens zwei Mal gewählt', 'person', 0, 48, 180, 110],
      congress: ['Kongress', 'Senat: 100 Mitglieder, 6 Jahre; Repräsentantenhaus: 435 Mitglieder, 2 Jahre', 'parliament', 270, 48, 180, 110],
      court: ['Oberster Gerichtshof', '9 Richterinnen und Richter auf Lebenszeit', 'court', 540, 48, 160, 110],
      wl: ['538 Wahlleute', '', 'people', 0, 228, 180, 46],
      volk: ['Wahlberechtigte', 'Bürgerinnen und Bürger ab 18 Jahren', 'ballot', 0, 340, 700, 48]
    },
    links: [['president', 'court', 'ernennt Richter/innen', { over: 20 }], ['president', 'congress', 'Veto gegen Gesetze', { y: 72 }], ['congress', 'president', 'kann des Amtes entheben', { y: 126 }],
      ['congress', 'court', 'Senat bestätigt', { y: 72 }], ['court', 'congress', 'prüft Gesetze', { y: 126 }], ['volk', 'wl', 'wählen', {}], ['wl', 'president', 'wählen', {}], ['volk', 'congress', 'wählen direkt', {}]]
  },
  usa_en: {
    label: 'USA (englisch beschriftet)', title: 'The US system of checks and balances',
    organs: {
      president: ['President', 'head of state and government; 4-year term, elected no more than twice', 'person', 0, 48, 180, 110],
      congress: ['Congress', 'Senate: 100 members, 6 years; House of Representatives: 435 members, 2 years', 'parliament', 270, 48, 180, 110],
      court: ['Supreme Court', '9 justices, appointed for life', 'court', 540, 48, 160, 110],
      wl: ['538 electors', 'Electoral College', 'people', 0, 228, 180, 46],
      volk: ['Voters', 'US citizens aged 18 and over', 'ballot', 0, 340, 700, 48]
    },
    links: [['president', 'court', 'appoints justices', { over: 20 }], ['president', 'congress', 'can veto laws', { y: 72 }], ['congress', 'president', 'can impeach', { y: 126 }],
      ['congress', 'court', 'Senate confirms', { y: 72 }], ['court', 'congress', 'reviews laws', { y: 126 }], ['volk', 'wl', 'elect', {}], ['wl', 'president', 'elect', {}], ['volk', 'congress', 'elect directly', {}]]
  },
  grossbritannien: {
    label: 'Großbritannien / Vereinigtes Königreich', title: 'Das politische System Großbritanniens',
    organs: {
      koenig: ['König/in', 'Staatsoberhaupt, vor allem repräsentative Aufgaben', 'crown', 0, 0, 190, 90],
      pm: ['Premierminister/in', 'Regierungschef/in, meist aus der stärksten Partei im Unterhaus', 'person', 262, 0, 180, 90],
      kab: ['Kabinett', 'die wichtigsten Ministerinnen und Minister', 'government', 520, 0, 180, 90],
      lords: ['Oberhaus', 'House of Lords: auf Lebenszeit Ernannte und Bischöfe; kann Gesetze meist nur aufschieben', 'council', 0, 166, 190, 100],
      commons: ['Unterhaus', 'House of Commons: 650 Abgeordnete, höchstens 5 Jahre; beschließt die Gesetze', 'parliament', 262, 166, 180, 100],
      court: ['Oberster Gerichtshof', '12 Richterinnen und Richter; kann Gesetze des Parlaments nicht aufheben', 'court', 520, 166, 180, 100],
      volk: ['Wahlberechtigte', 'in jedem der 650 Wahlkreise gewinnt, wer die meisten Stimmen hat', 'ballot', 0, 340, 700, 48]
    },
    links: [['koenig', 'pm', 'ernennt', {}], ['pm', 'kab', 'wählt aus', {}], ['koenig', 'lords', 'ernennt Mitglieder', {}], ['commons', 'pm', 'kann stürzen', {}],
      ['lords', 'commons', 'prüft Gesetze', {}], ['volk', 'commons', 'wählen direkt', {}]]
  },
  grossbritannien_en: {
    label: 'Großbritannien (englisch beschriftet)', title: 'The political system of the United Kingdom',
    organs: {
      koenig: ['Monarch', 'head of state, mainly ceremonial duties', 'crown', 0, 0, 190, 90],
      pm: ['Prime Minister', 'head of government, usually leader of the largest party in the Commons', 'person', 262, 0, 180, 90],
      kab: ['Cabinet', 'the most senior ministers', 'government', 520, 0, 180, 90],
      lords: ['House of Lords', 'members appointed for life and bishops; can usually only delay laws', 'council', 0, 166, 190, 100],
      commons: ['House of Commons', '650 MPs, up to 5 years; passes the laws', 'parliament', 262, 166, 180, 100],
      court: ['Supreme Court', '12 justices; cannot strike down Acts of Parliament', 'court', 520, 166, 180, 100],
      volk: ['Voters', 'in each of the 650 constituencies the candidate with the most votes wins', 'ballot', 0, 340, 700, 48]
    },
    links: [['koenig', 'pm', 'appoints', {}], ['pm', 'kab', 'chooses', {}], ['koenig', 'lords', 'appoints members', {}], ['commons', 'pm', 'can bring down', {}],
      ['lords', 'commons', 'checks laws', {}], ['volk', 'commons', 'elect directly', {}]]
  },
  eu: {
    label: 'Europäische Union', title: 'Die Organe der Europäischen Union',
    organs: {
      er: ['Europäischer Rat', 'Staats- und Regierungschefs; gibt die Richtung vor', 'council', 0, 0, 190, 84],
      kom: ['Europäische Kommission', '27 Mitglieder; schlägt Gesetze vor', 'government', 290, 0, 180, 84],
      gh: ['Europäischer Gerichtshof', '27 Richter/innen, je Staat eine/r; wacht über das EU-Recht', 'court', 530, 0, 170, 84],
      rat: ['Rat der EU', 'Ministerinnen und Minister der Staaten', 'council', 0, 160, 190, 74],
      ep: ['Europäisches Parlament', '720 Abgeordnete, 5 Jahre', 'parliament', 290, 160, 180, 74],
      nat: ['Nationale Regierungen', '27 Mitgliedstaaten', 'government', 0, 292, 190, 58],
      volk: ['Wahlberechtigte', 'Bürgerinnen und Bürger der EU', 'ballot', 0, 404, 700, 48]
    },
    links: [['er', 'kom', 'schlägt Präsident/in vor', { y: 42 }], ['ep', 'kom', 'wählt Präsident/in, kontrolliert', {}], ['rat', 'ep', 'beschließen zusammen', { two: true }],
      ['nat', 'rat', 'entsenden', {}], ['volk', 'nat', 'wählen nationale Parlamente', {}], ['volk', 'ep', 'wählen direkt', {}]]
  },
  athen: {
    label: 'Attische Demokratie (5. Jh. v. Chr.)', title: 'Die Demokratie in Athen (5. Jh. v. Chr.)',
    organs: {
      strategen: ['10 Strategen', 'Heerführer, 1 Jahr, Wiederwahl möglich', 'helmet', 260, 0, 180, 70],
      archonten: ['9 Archonten', 'Kult und Rechtspflege; 1 Jahr, ausgelost', 'person', 520, 0, 180, 70],
      rat: ['Rat der 500', '50 aus jeder der 10 Phylen; 1 Jahr', 'council', 0, 138, 170, 84],
      vv: ['Volksversammlung', 'beschließt Gesetze, Krieg und Frieden', 'people', 260, 138, 180, 84],
      gericht: ['Volksgericht', '6000 Geschworene; 1 Jahr', 'court', 530, 138, 170, 84],
      volk: ['Männliche Vollbürger', '', 'people', 0, 290, 700, 44],
      ohne: ['Ohne politische Rechte', 'Frauen, Metöken (Zugezogene), Sklavinnen und Sklaven', '', 0, 352, 700, 44]
    },
    links: [['vv', 'strategen', 'wählt', {}], ['rat', 'vv', 'bereitet Be-schlüsse vor', {}], ['volk', 'rat', 'durch Los', {}], ['volk', 'vv', 'nehmen teil', {}], ['volk', 'gericht', 'durch Los', {}]]
  },
  rom: {
    label: 'Römische Republik', title: 'Die Verfassung der römischen Republik',
    organs: {
      senat: ['Senat', 'etwa 300 ehemalige Amtsträger (später 600); lenkt die Politik', 'council', 0, 0, 170, 216],
      diktator: ['Diktator', 'nur in Notlagen, höchstens 6 Monate', 'helmet', 262, 0, 180, 70],
      mag: ['Magistrate', '2 Konsuln, Prätoren, Ädilen, Quästoren: 1 Jahr; 2 Zensoren: 18 Monate', 'person', 262, 132, 180, 84],
      tribune: ['10 Volkstribune', 'schützen die Plebejer; 1 Jahr', 'person', 530, 132, 170, 84],
      vv: ['Volksversammlungen', 'beschließen auch Gesetze', 'people', 200, 286, 242, 52],
      plebs: ['Versammlung der Plebejer', '', 'people', 500, 286, 200, 52],
      volk: ['Römische Bürger', 'nur Männer: Patrizier und Plebejer', 'people', 0, 396, 700, 44],
      ohne: ['Ohne politische Rechte', 'Frauen, Sklavinnen und Sklaven', '', 0, 452, 700, 40]
    },
    links: [['senat', 'mag', 'berät', { y: 156 }], ['mag', 'senat', 'danach oft Mitglied', { y: 196 }], ['mag', 'diktator', 'Konsul ernennt', {}], ['tribune', 'mag', 'Veto', {}],
      ['vv', 'mag', 'wählen', {}], ['plebs', 'tribune', 'wählt', {}], ['volk', 'vv', 'nehmen teil', {}], ['volk', 'plebs', 'Plebejer nehmen teil', {}]]
  },
  ddr: {
    label: 'DDR (Verfassung von 1968/74)', title: 'Der Staatsaufbau der DDR (Verfassung von 1968/74)',
    organs: {
      sed: ['SED', 'Politbüro mit dem Generalsekretär an der Spitze; führende Rolle seit 1968 in der Verfassung', 'people', 0, 0, 150, 350],
      sr: ['Staatsrat', 'Staatsoberhaupt', 'council', 236, 0, 142, 74],
      mr: ['Ministerrat', 'Regierung', 'government', 397, 0, 142, 74],
      og: ['Oberstes Gericht', '', 'court', 558, 0, 142, 74],
      vk: ['Volkskammer', '500 Abgeordnete, 5 Jahre; stimmt Gesetzen zu, die Partei und Regierung vorgeben', 'parliament', 236, 142, 464, 60],
      nf: ['Nationale Front', 'SED, Blockparteien und Massenorganisationen; Sitze stehen vorher fest', 'people', 236, 276, 464, 60],
      volk: ['Wahlberechtigte', 'Bürgerinnen und Bürger ab 18 Jahren; keine Auswahl zwischen Parteien', 'ballot', 0, 410, 700, 48]
    },
    links: [['sed', 'sr', 'lenkt', { y: 42 }], ['sed', 'vk', 'lenkt', { y: 176 }], ['sed', 'nf', 'kontrolliert', { y: 310 }], ['vk', 'sr', 'wählt', {}], ['vk', 'mr', 'wählt', {}], ['vk', 'og', 'wählt', {}],
      ['nf', 'vk', 'Einheitsliste', {}], ['volk', 'nf', 'stimmen über die Liste ab', {}]]
  },
  paulskirche1849: {
    label: 'Paulskirchenverfassung von 1849', title: 'Die Reichsverfassung von 1849 (nicht verwirklicht)',
    organs: {
      kaiser: ['Kaiser der Deutschen', 'erblich; Oberbefehl über das Heer; kann Gesetze durch Veto aufschieben', 'crown', 0, 0, 180, 216],
      min: ['Reichsminister', 'führen die Regierung', 'government', 272, 0, 180, 74],
      rg: ['Reichsgericht', 'auch bei Klagen wegen Verletzung der Grundrechte', 'court', 520, 0, 180, 74],
      vh: ['Volkshaus', 'Kammer des Reichstags; 3 Jahre, erstmals 4', 'parliament', 272, 142, 180, 74],
      sh: ['Staatenhaus', 'Kammer des Reichstags; 192 Mitglieder, 6 Jahre', 'council', 520, 142, 180, 74],
      ohne: ['Ohne Wahlrecht', 'Frauen', '', 0, 290, 140, 54],
      volk: ['Wahlberechtigte', 'Männer ab 25 Jahren', 'ballot', 180, 290, 272, 54],
      staaten: ['Einzelstaaten', 'Regierungen und Volksvertretungen', 'crown', 500, 290, 200, 54]
    },
    links: [['kaiser', 'min', 'ernennt', { y: 37 }], ['kaiser', 'vh', 'kann auflösen', { y: 179 }], ['volk', 'vh', 'wählen', {}], ['staaten', 'sh', 'ernennen je die Hälfte', {}]]
  },
  ns_staat: {
    label: 'NS-Staat (Führerstaat)', title: 'Der Führerstaat: Staat und Partei',
    organs: {
      hitler: ['Adolf Hitler', 'Führer und Reichskanzler (ab 1934)', 'person', 200, 0, 300, 56],
      reg: ['Reichsregierung', 'Staat: Reichsminister', 'government', 0, 118, 250, 54],
      st: ['Reichsstatthalter', 'Staat: in den Ländern', 'government', 0, 228, 250, 54],
      kom: ['Landräte und Bürgermeister', 'Staat: in Kreisen und Gemeinden', 'government', 0, 338, 250, 54],
      rl: ['Reichsleiter', 'NSDAP: Parteiführung', 'people', 450, 118, 250, 54],
      gl: ['Gauleiter', 'NSDAP: in den Gauen', 'people', 450, 228, 250, 54],
      kl: ['Kreis- und Ortsgruppenleiter', 'NSDAP: in Kreisen und Orten', 'people', 450, 338, 250, 54]
    },
    links: [['hitler', 'reg', 'Befehle', {}], ['hitler', 'rl', 'Befehle', {}], ['reg', 'st', 'Anweisungen', {}], ['st', 'kom', 'Anweisungen', {}], ['rl', 'gl', 'Anweisungen', {}], ['gl', 'kl', 'Anweisungen', {}],
      ['st', 'gl', 'überschneidende Aufgaben, Konkurrenz', { two: true }]]
  },
  gesetzgebung: {
    label: 'Gesetzgebung im Bund', title: 'Wie ein Bundesgesetz entsteht',
    organs: {
      breg: ['Bundesregierung', 'Bundesrat nimmt zuerst Stellung', 'government', 0, 0, 180, 54],
      mdb: ['Abgeordnete', 'eine Fraktion oder 5 % des Bundestags', 'people', 0, 64, 180, 58],
      br1: ['Bundesrat (Initiative)', 'Regierung nimmt zuerst Stellung', 'council', 0, 132, 180, 70],
      bt: ['Bundestag', 'berät in drei Lesungen und stimmt ab', 'parliament', 272, 0, 180, 202],
      br: ['Bundesrat', 'stimmt zu oder kann Einspruch erheben', 'council', 272, 250, 180, 74],
      va: ['Vermittlungsausschuss', 'je 16 Mitglieder aus Bundestag und Bundesrat', 'people', 520, 120, 180, 84],
      bp: ['Bundespräsident/in', 'prüft und unterschreibt', 'person', 272, 392, 180, 60],
      bgbl: ['Bundesgesetzblatt', 'Das Gesetz wird verkündet.', 'paper', 540, 392, 160, 60]
    },
    links: [['breg', 'bt', 'Entwurf', { y: 27 }], ['mdb', 'bt', 'Entwurf', { y: 93 }], ['br1', 'bt', 'Entwurf', { y: 167 }], ['bt', 'br', 'beschlossenes Gesetz', {}],
      ['br', 'va', 'ruft an', { elbow: [610, 287] }], ['va', 'bt', 'schlägt vor', { y: 150 }], ['br', 'bp', 'Gesetz kommt zustande', {}], ['bp', 'bgbl', 'Auftrag', {}]]
  }
};
const SO_STATE_ALIASES = { ddr1949: 'ddr', ddr1968: 'ddr', ddr1974: 'ddr', paulskirche: 'paulskirche1849', paulskirchenverfassung: 'paulskirche1849', reichsverfassung1849: 'paulskirche1849', nsstaat: 'ns_staat', fuehrerstaat: 'ns_staat', nationalsozialismus: 'ns_staat', brd: 'grundgesetz', deutschland: 'grundgesetz', bundesrepublik: 'grundgesetz', weimarerrepublik: 'weimar', weimar1919: 'weimar', reich1871: 'kaiserreich', deutscheskaiserreich: 'kaiserreich', frankreich: 'frankreich1791', usaen: 'usa_en', grossbritannienen: 'grossbritannien_en', uk: 'grossbritannien', gb: 'grossbritannien', england: 'grossbritannien', vereinigteskoenigreich: 'grossbritannien', unitedkingdom: 'grossbritannien_en', uken: 'grossbritannien_en', gben: 'grossbritannien_en', europaeischeunion: 'eu', attischedemokratie: 'athen', roemischerepublik: 'rom' };

/* Vergleichsschlüssel wie saKey, aber mit Ziffern: „reichstag1930“ und „reichstag1928“ sind verschieden */
function soKey(v) {
  return figStr(v).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z0-9]/g, '');
}

function soTemplate(lib, aliases, v) {
  const k = soKey(v);
  return Object.keys(lib).find(n => soKey(n) === k) || (Object.hasOwn(aliases, k) ? aliases[k] : null);
}
const soPlain = (text) => text.replace(/([a-zäöü])-([a-zäöü])/g, '$1$2');   // Trennstellen „Ein-spruch“ für Vergleich und Prompt

/* Pfeiltexte: „Ein-spruch“ darf am Strich umbrechen, sonst ohne Strich */
function soWrap(text, max, size) {
  return figWrap(text.replace(/([a-zäöü])-([a-zäöü])/g, '$1- $2'), max, size).join('\n').replace(/- /g, '').split('\n');
}

/* ---------- Eigenes Verfassungsschaubild der KI ----------
   Angaben: organs [{ id, name, note, icon, row, col }], links [{ from, to, label, both }]. Die KI nennt nur Reihe und Spalte,
   Größen, Wege der Pfeile (nie durch Kästen) und Plätze der Pfeiltexte rechnet die App. Text ohne freien Platz wird Nummer + Liste. */
const SO_OWN_MAX = { organs: 11, links: 14, rows: 5 };

function soOwnState(spec, warn) {
  const list = figArr(spec.organs).filter(o => o && typeof o === 'object' && figStr(o.name).trim());
  if (list.length < 2) throw new Error('Das Verfassungsschaubild braucht mindestens zwei Felder');
  if (list.length > SO_OWN_MAX.organs) warn.push(`höchstens ${SO_OWN_MAX.organs} Felder möglich`);
  // Reihe und Spalte: leere Reihen und Spalten fallen weg, doppelt belegte Plätze rücken weiter
  const boxes = list.slice(0, SO_OWN_MAX.organs).map((o, i) => {
    const icon = soKey(o.icon);
    return { id: figStr(o.id) || figStr(o.name), name: figStr(o.name).trim(), sub: figStr(o.note).trim(),
      icon: Object.hasOwn(SO_ICONS, icon) ? icon : (icon === 'none' || icon === 'ohne' ? '' : 'council'),
      row: Math.max(1, Math.round(figToNumber(o.row, i + 1))), all: soKey(o.col) === 'all', col: Math.min(3, Math.max(1, Math.round(figToNumber(o.col, 2)))) };
  });
  const maxRow = Math.max(...boxes.map(b => b.row)), minRow = Math.min(...boxes.map(b => b.row));
  boxes.forEach(b => {                                       // volle Breite nur ganz oben oder unten und allein in der Reihe
    if (b.all && ((b.row !== maxRow && b.row !== minRow) || boxes.some(c => c !== b && c.row === b.row))) { b.all = false; b.col = 2; }
  });
  const taken = new Set();
  boxes.forEach(b => {
    if (b.all) return;
    const cols = [b.col, 2, 1, 3];
    for (let r = b.row; ; r++) {
      if (boxes.some(c => c.all && c.row === r)) continue;
      const c = cols.find(k => !taken.has(r + '/' + k));
      if (c) { b.row = r; b.col = c; taken.add(r + '/' + c); return; }
    }
  });
  const rows = [...new Set(boxes.map(b => b.row))].sort((a, b) => a - b), cols = [...new Set(boxes.filter(b => !b.all).map(b => b.col))].sort();
  if (rows.length > SO_OWN_MAX.rows) warn.push(`höchstens ${SO_OWN_MAX.rows} Reihen, sonst wird das Schaubild zu hoch`);
  const nc = Math.max(1, cols.length), W = [300, 220, 176][nc - 1], GAP = [200, 120, 86][nc - 1], X0 = (FIG_W - nc * W - (nc - 1) * GAP) / 2, X = (c) => X0 + c * (W + GAP);
  boxes.forEach(b => {
    b.r = rows.indexOf(b.row); b.c = b.all ? -1 : cols.indexOf(b.col);
    b.w = b.all ? FIG_W : W; b.x = b.all ? 0 : X(b.c);
    const tw = b.w - (b.icon ? 53 : 20), longest = Math.max(...b.name.split(' ').map(t => figTextWidth(t, 13) * 1.1));
    if (longest > tw * 1.37) warn.push(`Name „${b.name}“ ist zu lang`);
    b.need = Math.max(25, figWrap(b.name, tw, 13.8).length * 15 + 10) + (b.sub ? figWrap(b.sub, tw, 10.5).length * 12.4 + 2 : 0) + 14;
    if (b.need > 118) warn.push(`Text bei „${b.name}“ ist zu lang`);
  });
  const at = (r, c) => boxes.find(b => b.r === r && (b.c === c || b.all));
  const byRef = (v) => boxes.find(b => soKey(b.id) === soKey(v)) || boxes.find(b => soKey(b.name) === soKey(v));

  // Art des Weges: h = Nachbarn in einer Reihe, v = senkrecht ohne Kasten dazwischen, g = über die Zwischenräume
  const arrows = [];
  figArr(spec.links).forEach(l => {
    const a = l && byRef(l.from), b = l && byRef(l.to);
    if (!a || !b || a === b) { if (l) warn.push(`Pfeil „${figStr(l.label) || figStr(l.from)}“ verweist auf kein Feld`); return; }
    if (arrows.length >= SO_OWN_MAX.links) { if (!warn.some(w => w.startsWith('höchstens ' + SO_OWN_MAX.links))) warn.push(`höchstens ${SO_OWN_MAX.links} Pfeile möglich`); return; }
    const k = { a, b, text: figStr(l.label).trim(), two: l.both === true, t: 'g' };
    const c = a.all ? b.c : a.c, lo = Math.min(a.r, b.r), hi = Math.max(a.r, b.r);
    if (a.r === b.r) { if (Math.abs(a.c - b.c) === 1) k.t = 'h'; }
    else if (a.all || b.all || a.c === b.c) {
      let free = true;
      for (let r = lo + 1; r < hi; r++) if (at(r, c)) free = false;
      if (free) k.t = 'v';
    }
    arrows.push(k);
  });
  // Mehrere Pfeile zwischen denselben Feldern nebeneinander
  const pair = (k) => [k.a.r + '/' + k.a.c, k.b.r + '/' + k.b.c].sort().join('-') + k.t;
  arrows.forEach(k => { const same = arrows.filter(m => pair(m) === pair(k)); k.i = same.indexOf(k); k.n = same.length; });

  // Waagerechte Spuren in den Zwischenräumen (Zwischenraum r liegt über Reihe r)
  const tracks = Array(rows.length + 1).fill(0), gutters = {}, ports = {};
  const port = (b, side, dir) => { const key = b.r + '/' + b.c + side + dir, n = ports[key] = (ports[key] || 0) + 1; return b.x + b.w / 2 + dir * Math.min(b.w / 2 - 8, 46 + 14 * (n - 1)); };
  arrows.filter(k => k.t === 'g').forEach(k => {
    const up = k.b.r <= k.a.r, same = k.a.r === k.b.r;
    k.ga = up ? k.a.r : k.a.r + 1; k.gb = same ? k.a.r : up ? k.b.r + 1 : k.b.r;
    k.sa = up ? 't' : 'b'; k.sb = same || !up ? 't' : 'b';
    const ca = k.a.all ? k.b.c : k.a.c, cb = k.b.all ? k.a.c : k.b.c;
    if (k.ga !== k.gb) {                                     // Gasse neben dem Ziel, auf der Seite des Starts
      const g = nc === 1 ? 1 : ca > cb ? cb + 1 : ca < cb ? cb : cb < nc - 1 ? cb + 1 : cb;
      const n = gutters[g] = (gutters[g] || 0) + 1, mid = X(g) - GAP / 2;
      k.gx = mid + [0, 12, -12, 24, -24][(n - 1) % 5];
    }
    const ref = (b, x) => Math.sign(x - (b.x + b.w / 2)) || 1;
    k.xa = k.a.all ? (k.gx ?? 20) : port(k.a, k.sa, ref(k.a, k.gx ?? k.b.x + k.b.w / 2));
    k.xb = k.b.all ? (k.gx ?? 20) : port(k.b, k.sb, ref(k.b, k.gx ?? k.a.x + k.a.w / 2));
    if (k.ga === k.gb) k.ya = k.yb = tracks[k.ga]++;
    else { if (!k.a.all) k.ya = tracks[k.ga]++; if (!k.b.all) k.yb = tracks[k.gb]++; }
  });

  // Höhen
  const tops = [], gapTop = [];
  let y = 0;
  rows.forEach((_, r) => {
    gapTop[r] = y;
    y += r ? 52 + 24 * tracks[r] : tracks[0] ? 10 + 24 * tracks[0] : 0;
    const across = Math.max(0, ...arrows.filter(k => k.t === 'h' && k.a.r === r).map(k => k.n));
    const h = Math.max(54, across * 34 + 8, ...boxes.filter(b => b.r === r).map(b => b.need));
    boxes.filter(b => b.r === r).forEach(b => { b.y = y; b.h = b.all ? Math.max(46, b.need) : h; });
    tops[r] = y; y += boxes.some(b => b.r === r && b.all) ? Math.max(...boxes.filter(b => b.r === r).map(b => b.h)) : h;
  });
  gapTop[rows.length] = y;
  const ty = (g, i) => gapTop[g] + (g ? 26 : 16) + 24 * i;

  arrows.forEach(k => {
    const { a, b } = k;
    if (k.t === 'h') {
      const right = a.x < b.x, yy = a.y + a.h * (k.i + 1) / (k.n + 1) + (k.n === 1 ? 6 : 8);
      k.pts = [[right ? a.x + a.w : a.x, yy], [right ? b.x : b.x + b.w, yy]];
    } else if (k.t === 'v') {
      const m = a.all ? b : a, x = m.x + m.w / 2 + (k.i - (k.n - 1) / 2) * 44, up = a.r > b.r;
      k.pts = [[x, up ? a.y : a.y + a.h], [x, up ? b.y + b.h : b.y]];
    } else {
      const ya = k.sa === 't' ? a.y : a.y + a.h, yb = k.sb === 't' ? b.y : b.y + b.h, p = [[k.xa, ya]];
      if (k.ga === k.gb) { const t = ty(k.ga, k.ya); p.push([k.xa, t], [k.xb, t]); }
      else {
        if (!a.all) { const t = ty(k.ga, k.ya); p.push([k.xa, t], [k.gx, t]); }
        if (!b.all) { const t = ty(k.gb, k.yb); p.push([k.gx, t], [k.xb, t]); }
      }
      p.push([k.xb, yb]);
      k.pts = p.filter((q, i) => !i || Math.abs(q[0] - p[i - 1][0]) + Math.abs(q[1] - p[i - 1][1]) > 0.5);
    }
  });
  soOwnLabels(arrows, boxes, new Set(figArr(spec.blankLinks).map(soKey)));
  return {
    own: true, title: figStr(spec.title) || 'Verfassungsschaubild', height: y,
    organs: Object.fromEntries(boxes.map((b, i) => [i, [b.name, b.sub, b.icon, b.x, b.y, b.w, b.h]])),
    links: arrows.map(k => [boxes.indexOf(k.a), boxes.indexOf(k.b), k.text, { pts: k.pts, lab: k.lab, num: k.num, two: k.two }])
  };
}

/* Platz für jeden Pfeiltext suchen: frei von Kästen, anderen Texten und Linien */
function soOwnLabels(arrows, boxes, blanks) {
  const size = 11.5, lh = size * 1.15, hit = (p, q) => p[0] < q[2] && q[0] < p[2] && p[1] < q[3] && q[1] < p[3];
  const segs = arrows.flatMap(k => k.pts.slice(1).map((q, i) => {
    const p = k.pts[i];
    return { k, p, q, box: [Math.min(p[0], q[0]) - 2, Math.min(p[1], q[1]) - 2, Math.max(p[0], q[0]) + 2, Math.max(p[1], q[1]) + 2], len: Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) };
  }));
  const solid = boxes.map(b => [b.x, b.y, b.x + b.w, b.y + b.h]), used = [];
  const free = (r) => r[0] >= 0 && r[2] <= FIG_W && r[1] >= 0 && !solid.some(s => hit(r, s)) && !used.some(s => hit(r, s)) && !segs.some(s => hit(r, s.box));
  let num = 0;
  const order = [...arrows].sort((a, b) => 'hvg'.indexOf(a.t) - 'hvg'.indexOf(b.t));
  order.forEach(k => {
    if (!k.text) return;
    const gap = blanks.has(soKey(k.text));
    const mine = segs.filter(s => s.k === k).sort((a, b) => b.len - a.len);
    for (const s of mine) for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      const x = s.p[0] + (s.q[0] - s.p[0]) * f, y = s.p[1] + (s.q[1] - s.p[1]) * f, flat = s.p[1] === s.q[1];
      for (const side of flat ? [0] : [1, -1]) for (const max of flat ? [s.len - 8] : [120, 84, 62]) {
        if (max < 40) continue;
        const lines = figWrap(k.text, max, size);
        const w = Math.max(gap ? Math.min(max, 80) : 0, ...lines.map(t => figTextWidth(t, size) * 1.04)), h = Math.max(gap ? 24 : 0, lines.length * lh + 2);
        if (w > max + 2) continue;
        const r = flat ? [x - w / 2, y - 5 - h, x + w / 2, y - 3] : side > 0 ? [x + 6, y - h / 2, x + 8 + w, y + h / 2] : [x - 8 - w, y - h / 2, x - 6, y + h / 2];
        if (!free(r)) continue;
        used.push(r);
        k.lab = flat ? { x, y, w: max, anchor: 'middle', above: true } : { x: x + side * 7, y, w: max, anchor: side > 0 ? 'start' : 'end' };
        return;
      }
    }
    k.num = ++num;                                           // kein Platz: Nummer am Pfeil, Text in der Liste
    const s = mine[0];
    const f = [0.5, 0.35, 0.65, 0.2, 0.8].find(t => { const x = s.p[0] + (s.q[0] - s.p[0]) * t, y = s.p[1] + (s.q[1] - s.p[1]) * t, r = [x - 9, y - 9, x + 9, y + 9]; return !used.some(u => hit(r, u)) && !solid.some(u => hit(r, u)); }) || 0.5;
    k.lab = { x: s.p[0] + (s.q[0] - s.p[0]) * f, y: s.p[1] + (s.q[1] - s.p[1]) * f };
    used.push([k.lab.x - 9, k.lab.y - 9, k.lab.x + 9, k.lab.y + 9]);
  });
}

/* Wortliste zu den Lücken ("words": true): genau die fehlenden Begriffe, alphabetisch; liefert die Höhe */
function soWordList(g, words, y) {
  const list = [...new Map(words.map(w => [soKey(w), w])).values()].sort((a, b) => a.localeCompare(b, 'de'));
  if (!list.length) return 0;
  const lines = [];
  list.forEach(w => {
    const last = lines[lines.length - 1];
    if (last && figTextWidth(last + '  •  ' + w, 12) < FIG_W - 110) lines[lines.length - 1] = last + '  •  ' + w; else lines.push(w);
  });
  const h = lines.length * 17 + 12;
  svgEl('rect', { x: 0.8, y: y + 12, width: FIG_W - 1.6, height: h, rx: 8, class: 'so-words' }, g);
  svgText(g, 12, y + 30, 'Wortliste:', { size: 12, weight: 700 });
  lines.forEach((l, i) => svgText(g, 84, y + 30 + i * 17, l, { size: 12 }));
  return h + 14;
}

function renderStateFigure(spec, ctx) {
  const svg = ctx.svg;
  const key = soTemplate(SO_STATES, SO_STATE_ALIASES, spec.template);
  if (!key && !figArr(spec.organs).length) throw new Error(`Unbekanntes Verfassungsschaubild „${figStr(spec.template)}“. Verfügbar: ${Object.keys(SO_STATES).join(', ')}, sonst eigene "organs" und "links"`);
  const warn = [];
  const T = key ? SO_STATES[key] : soOwnState(spec, warn);
  const plain = T.own ? (t) => t : soPlain;
  const wanted = (list) => new Set((Array.isArray(list) ? list : []).map(soKey).filter(Boolean));
  const blank = wanted(spec.blank), blankLinks = wanted(spec.blankLinks);
  const names = new Set(Object.values(T.organs).map(o => soKey(o[0]))), texts = new Set(T.links.map(l => soKey(plain(l[2]))));
  blank.forEach(b => { if (!names.has(b)) warn.push(`Lücke „${b}“ ist kein Feld im Schaubild`); });
  blankLinks.forEach(b => { if (!texts.has(b)) warn.push(`Lücke „${b}“ ist kein Pfeiltext im Schaubild`); });

  const top = 32;
  svgText(svg, 4, 19, figStr(spec.title) || T.title, { size: 15, weight: 700 });
  const g = svgEl('g', { transform: `translate(0 ${top})` }, svg);
  const O = {};
  Object.entries(T.organs).forEach(([k, [name, sub, icon, x, y, w, h]]) => { O[k] = { name, sub, icon, x, y, w, h }; });

  // Pfeile zuerst, Kästen darüber
  const later = [];
  T.links.forEach(([from, to, text, o]) => {
    const a = O[from], b = O[to], lg = svgEl('g', { class: 'so-link' }, g);
    const isBlank = blankLinks.has(soKey(plain(text)));
    let pts, lab;
    if (o.pts) {
      ({ pts, lab } = o);
    } else if (o.over !== undefined) {
      const x1 = a.x + a.w / 2, x2 = b.x + b.w / 2, y = o.over;
      pts = [[x1, a.y], [x1, y], [x2, y], [x2, b.y]];
      lab = { x: (x1 + x2) / 2, y: y - 9, w: 260, anchor: 'middle' };
    } else if (o.elbow && o.elbow.length === 4) {          // links heraus, senkrecht, links hinein
      const [x, y1, , y2] = o.elbow;
      pts = [[a.x, y1], [x, y1], [x, y2], [b.x + b.w, y2]];
      lab = { x: x, y: (y1 + y2) / 2, w: 62, anchor: 'middle', box: true };
    } else if (o.elbow) {                                   // rechts heraus, dann hinauf
      const [x, y] = o.elbow;
      pts = [[a.x + a.w, y], [x, y], [x, b.y + b.h]];
      lab = { x: (a.x + a.w + x) / 2, y: y - 9, w: x - a.x - a.w - 10, anchor: 'middle' };
    } else if (a.x + a.w <= b.x || b.x + b.w <= a.x) {      // waagerecht
      const y = o.y !== undefined ? o.y : (Math.max(a.y, b.y) + Math.min(a.y + a.h, b.y + b.h)) / 2;
      const right = a.x < b.x, x1 = right ? a.x + a.w : a.x, x2 = right ? b.x : b.x + b.w;
      pts = [[x1, y], [x2, y]];
      lab = { x: (x1 + x2) / 2, y, w: Math.abs(x2 - x1) - 8, anchor: 'middle', above: true };
    } else {                                                // senkrecht
      const x = o.x !== undefined ? o.x : (Math.max(a.x, b.x) + Math.min(a.x + a.w, b.x + b.w)) / 2;
      const up = a.y > b.y;
      pts = [[x, up ? a.y : a.y + a.h], [x, up ? b.y + b.h : b.y]];
      lab = { x: x + 7, y: (pts[0][1] + pts[1][1]) / 2, w: Math.min(120, FIG_W - x - 10), anchor: 'start' };
    }
    svgEl('polyline', { points: pts.map(p => p.join(',')).join(' '), class: 'so-line' }, lg);
    const head = (p, q) => svgArrowHead(lg, p[0], p[1], Math.atan2(p[1] - q[1], p[0] - q[0]), 11, 'so-head');
    head(pts[pts.length - 1], pts[pts.length - 2]);
    if (o.two) head(pts[0], pts[1]);
    if (!lab) return;
    if (o.num) { later.push({ n: o.num, text, isBlank, x: lab.x, y: lab.y }); return; }
    const size = 11.5, lh = size * 1.15;
    const lines = T.own ? figWrap(text, lab.w, size) : soWrap(text, lab.w, size);
    const y0 = lab.above ? lab.y - 7 - (lines.length - 1) * lh : lab.y - (lines.length - 1) * lh / 2 + size * 0.35;
    if (lab.box) svgEl('rect', { x: lab.x - lab.w / 2, y: y0 - size, width: lab.w, height: lines.length * lh + 5, class: 'so-back' }, lg);
    if (isBlank) {
      const w = Math.min(lab.w, 80), x = lab.anchor === 'middle' ? lab.x - w / 2 : lab.anchor === 'end' ? lab.x - w : lab.x, y = lab.above ? lab.y - 7 : lab.y + 6;
      svgEl('line', { x1: x, x2: x + w, y1: y, y2: y, class: 'fig-blank-line fig-stu' }, lg);
    }
    lines.forEach((line, i) => svgText(lg, lab.x, y0 + i * lh, line, { anchor: lab.anchor, size, cls: 'so-link-t' + (isBlank ? ' fig-sol-text fig-sol' : '') }));
  });

  let H = 0;
  Object.values(O).forEach(o => {
    H = Math.max(H, o.y + o.h);
    const bg = svgEl('g', { class: 'so-organ' }, g);
    svgEl('rect', { x: o.x + 0.8, y: o.y + 0.8, width: o.w - 1.6, height: o.h - 1.6, rx: 9, class: o.icon === 'ballot' || (!o.icon) ? 'so-box so-box-people' : 'so-box' }, bg);
    const isBlank = blank.has(soKey(o.name));
    const tall = o.h > 100 && o.w < 220;                    // hohe Kästen: Zeichen über dem Text
    const wide = o.w > 300;
    const ix = tall ? o.x + o.w / 2 : o.x + 24;
    const subSize = 10.5;
    const tx = tall ? o.x + o.w / 2 : o.x + (o.icon ? 47 : 12), tw = tall ? o.w - 16 : o.w - (o.icon ? 53 : 20);
    const longest = Math.max(...o.name.split(' ').map(t => figTextWidth(t, 13) * 1.1));
    const nameSize = Math.max(9.5, Math.min(13, 13 * tw / longest));
    const nl = figWrap(o.name, tw, nameSize * 1.06), sl = o.sub ? figWrap(o.sub, tw, subSize) : [];
    const nh = Math.max(nl.length * 15, isBlank ? 25 : 0),      // Lücke: Platz für Handschrift
       sh = sl.length * 12.4, total = (tall && o.icon ? 42 : 0) + nh + (sl.length ? sh + 2 : 0);
    let y = o.y + (o.h - total) / 2;
    if (o.icon) { SO_ICONS[o.icon](saPen(svgEl('g', { transform: `translate(${ix} ${tall ? y + 17 : o.y + o.h / 2})` + (o.h < 50 ? ' scale(.85)' : '') }, bg))); if (tall) y += 42; }
    const anchor = tall ? 'middle' : 'start';
    if (isBlank) {
      const w = Math.min(tw, wide ? 190 : 150), x = tall ? tx - w / 2 : tx;
      svgEl('line', { x1: x, x2: x + w, y1: y + nh - 1, y2: y + nh - 1, class: 'fig-blank-line fig-stu' }, bg);
    }
    nl.forEach((l, i) => svgText(bg, tx, y + nh - nl.length * 15 + (isBlank ? 10 : 12) + i * 15, l, { anchor, size: nameSize, weight: 700, cls: isBlank ? 'fig-sol-text fig-sol' : undefined }));
    sl.forEach((l, i) => svgText(bg, tx, y + nh + 11.5 + i * 12.4, l, { anchor, size: subSize }));
  });
  // Pfeiltexte ohne Platz: Nummer am Pfeil, Liste in zwei Spalten darunter
  later.sort((a, b) => a.n - b.n).forEach((k, i) => {
    svgEl('circle', { cx: k.x, cy: k.y, r: 9, class: 'so-num' }, g);
    svgText(g, k.x, k.y + 4, String(k.n), { anchor: 'middle', size: 11, weight: 700 });
    const x = (i % 2) * 350 + 4, y = H + 24 + Math.floor(i / 2) * 22;
    svgText(g, x, y, k.n + ':', { size: 11.5, weight: 700 });
    if (k.isBlank) svgEl('line', { x1: x + 20, x2: x + 200, y1: y + 2, y2: y + 2, class: 'fig-blank-line fig-stu' }, g);
    svgText(g, x + 20, y, k.text, { size: 11.5, cls: k.isBlank ? 'fig-sol-text fig-sol' : undefined });
  });
  if (later.length) H += 14 + Math.ceil(later.length / 2) * 22;
  if (spec.words === true) H += soWordList(g, [...Object.values(T.organs).map(o => o[0]).filter(n => blank.has(soKey(n))), ...T.links.map(l => plain(l[2])).filter(t => blankLinks.has(soKey(t)))], H);
  if (warn.length) svg.dataset.figProblem = warn.slice(0, 3).join(', ');
  return { height: top + H + 3 };
}

/* ---------- Gesellschaftspyramide ----------
   Lehnspyramide bewusst ohne Bauern: Sie gehören zur Grundherrschaft, nicht zum Lehnswesen (public-history-weekly.org 2-2014-23).
   Ägypten: giza.fas.harvard.edu („Social Status“), planet-wissen.de; ob man von Sklaverei sprechen kann, ist umstritten, daher „Unfreie“.
   Kasten: bpb.de (Kaste und Kastensystem in Indien); im Alltag zählen die vielen Jatis, die Varnas sind ein Idealbild. */

const SO_SOCIETIES = {
  lehnswesen: {
    label: 'Lehnspyramide im Mittelalter', title: 'Die Lehnspyramide', down: 'geben Lehen (Land, Ämter) und Schutz', up: 'schulden Treue, Rat und Kriegsdienst',
    levels: [{ name: 'König', people: ['king'], note: 'oberster Lehnsherr' }, { name: 'Kronvasallen', people: ['bishop', 'noble', 'noble'], note: 'Herzöge, Grafen, Bischöfe und Äbte' },
      { name: 'Untervasallen', people: ['knight', 'knight'], note: 'Ritter und Dienstleute' }]
  },
  staende1789: {
    label: 'Ständegesellschaft in Frankreich vor 1789', title: 'Die Ständegesellschaft in Frankreich vor 1789', down: '', up: '',
    levels: [{ name: 'König', people: ['king'], note: 'herrscht absolut, steht über den Ständen' }, { name: 'Erster Stand: Klerus', share: 'ca. 0,5 %', people: ['bishop', 'priest'], note: 'erhebt den Zehnten, zahlt fast keine Steuern' },
      { name: 'Zweiter Stand: Adel', share: 'ca. 1,5 %', people: ['noble', 'lady'], note: 'von den meisten Steuern befreit' },
      { name: 'Dritter Stand', share: 'ca. 98 %', people: ['citizen', 'farmer', 'craftsman', 'farmerwoman'], note: 'Bürger, Bauern; zahlen fast alle Steuern' }]
  },
  aegypten: {
    label: 'Gesellschaft im alten Ägypten', title: 'Die Gesellschaft im alten Ägypten', down: 'befehlen', up: 'leisten Abgaben und Arbeit',
    levels: [{ name: 'Pharao', people: ['pharaoh'], note: 'König, gilt als göttlich' }, { name: 'Wesir, hohe Beamte, Priester', people: ['vizier', 'egyptianpriest'], note: 'verwalten das Land und die Tempel' },
      { name: 'Schreiber', people: ['scribe'], note: 'halten Ernten, Abgaben und Gesetze fest' }, { name: 'Handwerker, Händler, Soldaten', people: ['craftsman', 'merchant', 'soldier'], note: 'arbeiten für Hof, Tempel und Markt' },
      { name: 'Bauern', people: ['farmer', 'farmerwoman'], note: 'die große Mehrheit; geben einen Teil der Ernte ab' }, { name: 'Unfreie und Kriegsgefangene', people: ['servant'], note: 'dienen Hof, Tempeln und Haushalten, haben nur wenige Rechte' }]
  },
  kasten: {
    label: 'Kastensystem in Indien (Varnas)', title: 'Das Kastensystem in Indien: die vier Varnas', down: '', up: '',
    levels: [{ name: 'Brahmanen', people: ['brahmin'], note: 'Priester' }, { name: 'Kshatriyas', people: ['indianwarrior'], note: 'Krieger' },
      { name: 'Vaishyas', people: ['indianmerchant'], note: 'Händler' }, { name: 'Shudras', people: ['indianworker'], note: 'Bedienstete' },
      { name: 'Dalits („Kastenlose“)', people: ['indianman', 'indianwoman'], note: 'stehen außerhalb der vier Varnas; Benachteiligung ist heute verboten' }]
  }
};
const SO_SOCIETY_ALIASES = { kastensystem: 'kasten', varna: 'kasten', varnas: 'kasten', indien: 'kasten', lehnspyramide: 'lehnswesen', lehen: 'lehnswesen', staende: 'staende1789', staendegesellschaft: 'staende1789', frankreich1789: 'staende1789', altesaegypten: 'aegypten', egypt: 'aegypten' };

function renderSocietyFigure(spec, ctx) {
  const svg = ctx.svg;
  const key = spec.template ? soTemplate(SO_SOCIETIES, SO_SOCIETY_ALIASES, spec.template) : null;
  if (spec.template && !key && !figArr(spec.levels).length) throw new Error(`Unbekannte Vorlage „${figStr(spec.template)}“. Verfügbar: ${Object.keys(SO_SOCIETIES).join(', ')}`);
  const T = key ? SO_SOCIETIES[key] : spec;
  const warn = [];
  const levels = figArr(T.levels).filter(l => l && typeof l === 'object').slice(0, 6);
  if (levels.length < 2) throw new Error('Die Pyramide braucht mindestens zwei Schichten');
  const blank = new Set((Array.isArray(spec.blank) ? spec.blank : []).map(soKey).filter(Boolean));
  const known = new Set(levels.flatMap(l => [l.name, l.share, l.note]).map(soKey));
  blank.forEach(b => { if (!known.has(b)) warn.push(`Lücke „${b}“ kommt in der Pyramide nicht vor`); });
  const n = levels.length, LH = n > 4 ? 66 : 80, TOP = 34, peak = 20, H = n * LH + peak;
  const title = figStr(spec.title) || figStr(T.title);
  if (title) svgText(svg, 4, 19, title, { size: 15, weight: 700 });
  const down = figStr(T.down), up = figStr(T.up);
  const g = svgEl('g', { transform: `translate(0 ${TOP})` }, svg);
  const a = saPen(g);
  const x0 = up ? 34 : 4, x1 = down ? 396 : 426, mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
  const at = (y) => 24 + (half - 24) * y / H;                // halbe Breite in Höhe y, oben abgeflacht
  const fills = ['yellow', 'purple', 'sky', 'peach', 'leaf', 'sand'];
  const textX = 448, textW = FIG_W - textX - 4;
  levels.forEach((l, i) => {
    const y = i ? peak + i * LH : 0, y2 = peak + (i + 1) * LH;
    a.p(`M${mid - at(y)} ${y}H${mid + at(y)}L${mid + at(y2)} ${y2}H${mid - at(y2)}Z`, fills[i]);
    if (i) svgEl('line', { x1: 440, x2: FIG_W, y1: y, y2: y, class: 'so-guide' }, g);
    // Figuren: nach unten mehr, so viele wie in die schmalste Stelle passen
    const types = figArr(l.people).map(p => { const t = soPersonType(p); if (!t) warn.push(`Figur „${figStr(p)}“ gibt es nicht`); return t; }).filter(Boolean);
    if (types.length) {
      const s = (LH - 14) / 66, step = 44 * s, tight = at(y2 - LH * 0.62) * 2 - 14;
      const count = i === 0 ? 1 : Math.max(1, Math.min(Math.floor(tight / step), types.length === 1 ? i * 2 : Math.max(types.length, i * 2 + 1)));
      const gap = Math.min(step * 1.35, tight / count);
      for (let k = 0; k < count; k++) soPerson(g, types[k % types.length], mid + (k - (count - 1) / 2) * gap, y2 - 6, s);
    }
    // Text rechts
    const ny = y + (i ? 17 : 24);
    let yy = ny;
    const put = (text, o) => {
      const gap = blank.has(soKey(text));
      if (gap) yy += 7;                                       // Platz für Handschrift über der Linie
      yy += svgLabel(g, textX, yy, text, { ...o, maxWidth: textW, minWidth: Math.min(textW, 200), blank: gap }).height + (gap ? 3 : 0);
    };
    put(figStr(l.name) || '?', { size: 13.5, weight: 700 });
    if (l.share) { yy += 1; put(figStr(l.share), { size: 12.5, weight: 700 }); }
    if (l.note) put(figStr(l.note), { size: 11 });
    if (yy - 11 > y2 + 2) warn.push(`Text bei „${figStr(l.name)}“ ist zu lang`);
  });
  const side = (text, x, dir) => {
    if (!text) return;
    const ya = dir > 0 ? 30 : H - 6, yb = dir > 0 ? H - 6 : 30;
    svgEl('line', { x1: x, x2: x, y1: ya, y2: yb, class: 'so-line' }, g);
    svgArrowHead(g, x, yb, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 12, 'so-head');
    const s = Math.min(12, 12 * (H - 60) / figTextWidth(text, 12));
    svgText(svgEl('g', { transform: `translate(${x + (dir > 0 ? 14 : -8)} ${H / 2 + 12}) rotate(-90)` }, g), 0, 0, text, { anchor: 'middle', size: s, cls: 'so-link-t' });
  };
  side(up, 22, -1);
  side(down, 408, 1);
  if (warn.length) svg.dataset.figProblem = [...new Set(warn)].slice(0, 3).join(', ');
  const extra = spec.words === true ? soWordList(g, levels.flatMap(l => [l.name, l.share, l.note]).map(figStr).filter(t => t && blank.has(soKey(t))), H) : 0;
  return { height: TOP + H + extra + 3 };
}

/* ---------- Sitzverteilung ---------- */

/* Parteien von links nach rechts im Halbrund. Quellen: Bundeswahlleiterin (2025), Statistisches Jahrbuch 1933 / Konrad-Adenauer-Stiftung (Weimar) */
const SO_PARLIAMENTS = {
  bundestag2025: { title: 'Bundestag nach der Wahl vom 23. Februar 2025', seats: { 'Die Linke': 64, SPD: 120, SSW: 1, 'Grüne': 85, 'CDU/CSU': 208, AfD: 152 } },
  nationalversammlung1919: { title: 'Nationalversammlung 1919', seats: { USPD: 22, SPD: 163, DDP: 75, Zentrum: 91, DVP: 19, DNVP: 44, Sonstige: 7 } },
  reichstag1928: { title: 'Reichstag nach der Wahl vom 20. Mai 1928', seats: { KPD: 54, SPD: 153, DDP: 25, Zentrum: 62, BVP: 16, DVP: 45, Sonstige: 51, DNVP: 73, NSDAP: 12 } },
  reichstag1930: { title: 'Reichstag nach der Wahl vom 14. September 1930', seats: { KPD: 77, SPD: 143, DStP: 20, Zentrum: 68, BVP: 19, DVP: 30, Sonstige: 72, DNVP: 41, NSDAP: 107 } },
  reichstag1932juli: { title: 'Reichstag nach der Wahl vom 31. Juli 1932', seats: { KPD: 89, SPD: 133, DStP: 4, Zentrum: 75, BVP: 22, DVP: 7, Sonstige: 11, DNVP: 37, NSDAP: 230 } },
  reichstag1932november: { title: 'Reichstag nach der Wahl vom 6. November 1932', seats: { KPD: 100, SPD: 121, DStP: 2, Zentrum: 70, BVP: 20, DVP: 11, Sonstige: 12, DNVP: 52, NSDAP: 196 } },
  reichstag1933: { title: 'Reichstag nach der Wahl vom 5. März 1933', seats: { KPD: 81, SPD: 120, DStP: 5, Zentrum: 74, BVP: 18, DVP: 2, Sonstige: 7, DNVP: 52, NSDAP: 288 } }
};
const SO_PARLIAMENT_ALIASES = { bundestag: 'bundestag2025', reichstagjuli1932: 'reichstag1932juli', reichstagnovember1932: 'reichstag1932november', nationalversammlung: 'nationalversammlung1919' };
/* [Farbe, Grauton] */
const SO_PARTY_COLORS = {
  cducsu: ['#3a3a3a', '#3a3a3a'], cdu: ['#3a3a3a', '#3a3a3a'], csu: ['#2f6fa8', '#777777'], spd: ['#d8342c', '#8c8c8c'], gruene: ['#4f9a3a', '#c9c9c9'], dielinke: ['#b8417f', '#5e5e5e'], linke: ['#b8417f', '#5e5e5e'], afd: ['#2aa3d9', '#a9a9a9'], fdp: ['#e8c400', '#e3e3e3'], bsw: ['#8a3b6b', '#707070'], ssw: ['#1f4e8c', '#222222'],
  kpd: ['#9c1420', '#5e5e5e'], uspd: ['#9c1420', '#5e5e5e'], ddp: ['#e8c400', '#e3e3e3'], dstp: ['#e8c400', '#e3e3e3'], zentrum: ['#3a3a3a', '#3a3a3a'], bvp: ['#4d8fc9', '#bdbdbd'], dvp: ['#d9a441', '#6f6f6f'], dnvp: ['#4a6fa5', '#a3a3a3'], nsdap: ['#8b5a2b', '#787878'], sonstige: ['#b9b9b9', '#ececec']
};
const SO_FREE_COLORS = [['#b8417f', '#5e5e5e'], ['#d8342c', '#9a9a9a'], ['#4f9a3a', '#cfcfcf'], ['#e8c400', '#7a7a7a'], ['#2aa3d9', '#e3e3e3'], ['#3a3a3a', '#3a3a3a'], ['#8b5a2b', '#b0b0b0'], ['#7048c8', '#8a8a8a'], ['#0a8a7a', '#d8d8d8'], ['#b9b9b9', '#ececec']];

/* Sitze nach Sainte-Laguë/Schepers (Höchstzahlen); Parteien unter der Sperrklausel und „Sonstige“ gehen leer aus */
function soSeatsFromVotes(parties, total, threshold) {
  const sum = parties.reduce((s, p) => s + p.votes, 0);
  const seats = parties.map(() => 0);
  const ok = parties.map(p => sum > 0 && !/^(sonstige|andere|others?)/i.test(p.name || '') && p.votes / sum * 100 >= threshold - 1e-9);
  if (!ok.some(Boolean)) return seats;
  for (let k = 0; k < total; k++) {
    let best = -1;
    parties.forEach((p, i) => { if (ok[i] && (best < 0 || p.votes / (2 * seats[i] + 1) > parties[best].votes / (2 * seats[best] + 1))) best = i; });
    seats[best]++;
  }
  return seats;
}

function soParliamentModel(spec) {
  const key = spec.template ? soTemplate(SO_PARLIAMENTS, SO_PARLIAMENT_ALIASES, spec.template) : null;
  const own = figArr(spec.parties).filter(p => p && typeof p === 'object' && figStr(p.name));
  if (spec.template && !key && !own.length) throw new Error(`Unbekannte Wahl „${figStr(spec.template)}“. Verfügbar: ${Object.keys(SO_PARLIAMENTS).join(', ')}`);
  const T = key ? SO_PARLIAMENTS[key] : null;
  let parties = T ? Object.entries(T.seats).map(([name, seats]) => ({ name, seats })) : own.slice(0, 10).map(p => ({ name: figStr(p.name), seats: Math.max(0, Math.round(figToNumber(p.seats, 0))), votes: Math.max(0, figToNumber(p.votes, 0)) }));
  const fromVotes = !T && parties.every(p => !p.seats) && parties.some(p => p.votes > 0);
  if (fromVotes) {
    const size = Math.max(1, Math.min(800, Math.round(figToNumber(spec.totalSeats, 100))));
    soSeatsFromVotes(parties, size, figToNumber(spec.threshold, 0)).forEach((s, i) => { parties[i].seats = s; });
  }
  const total = parties.reduce((s, p) => s + p.seats, 0);
  if (!(total > 0) || total > 1000) throw new Error('Sitzverteilung braucht zwischen 1 und 1000 Sitze');
  const voteSum = parties.reduce((s, p) => s + (p.votes || 0), 0);
  const free = new Map();
  parties.forEach((p, i) => {
    const k = soKey(p.name);
    p.color = Object.hasOwn(SO_PARTY_COLORS, k) ? SO_PARTY_COLORS[k] : SO_FREE_COLORS[i % SO_FREE_COLORS.length];
    free.set(k, p);
    if (k === 'ddp' || k === 'dstp') free.set(k === 'ddp' ? 'dstp' : 'ddp', p);   // DDP heißt ab 1930 Deutsche Staatspartei
    if (k === 'cducsu') ['cdu', 'csu', 'union'].forEach(n => free.set(n, p));
    if (k === 'dielinke') free.set('linke', p);
  });
  const majority = Math.floor(total / 2) + 1, warn = [];
  const coalitions = figArr(spec.coalitions).filter(Array.isArray).slice(0, 4).map(c => {
    const list = [...new Set(c.map(n => free.get(soKey(n)) || void warn.push(`Partei „${figStr(n)}“ kommt in der Sitzverteilung nicht vor`)).filter(Boolean))];
    const seats = list.reduce((s, p) => s + p.seats, 0);
    return { names: list.map(p => p.name), seats, ok: seats >= majority };
  }).filter(c => c.names.length);
  return { parties, total, majority, coalitions, warn, fromVotes, voteSum, title: figStr(spec.title) || (T ? T.title : '') };
}

/* Sitzplätze im Halbrund, von links nach rechts sortiert */
function soHemicycle(total) {
  const R = 215, r0 = 88;
  let rows = 1, best = null;
  for (rows = 1; rows <= 14; rows++) {
    const radii = Array.from({ length: rows }, (_, i) => rows === 1 ? R : r0 + (R - r0) * i / (rows - 1));
    const len = radii.reduce((s, r) => s + Math.PI * r, 0);
    const d = Math.min(len / total, rows === 1 ? 40 : (R - r0) / (rows - 1));
    if (!best || d > best.d) best = { d, radii, len };
  }
  const counts = best.radii.map(r => Math.floor(total * Math.PI * r / best.len));
  for (let i = counts.length - 1, rest = total - counts.reduce((a, b) => a + b, 0); rest > 0; rest--, i = (i - 1 + counts.length) % counts.length) counts[i]++;
  const seats = [];
  best.radii.forEach((r, i) => { for (let k = 0; k < counts[i]; k++) { const t = counts[i] === 1 ? 0.5 : k / (counts[i] - 1); seats.push({ t, r, x: -r * Math.cos(Math.PI * t), y: -r * Math.sin(Math.PI * t) }); } });
  seats.sort((p, q) => p.t - q.t || q.r - p.r);
  return { seats, size: Math.min(15, best.d * 0.43) };
}

function renderParliamentFigure(spec, ctx) {
  const svg = ctx.svg;
  const m = soParliamentModel(spec);
  const hideSeats = spec.blankSeats === true;
  if (m.title) svgText(svg, 4, 19, m.title, { size: 15, weight: 700 });
  const color = (el, p) => { el.style.setProperty('--c', p.color[0]); el.style.setProperty('--g', p.color[1]); return el; };
  const cx = 235, cy = 268;
  const g = svgEl('g', { transform: `translate(${cx} ${cy})` }, svg);
  const { seats, size } = soHemicycle(m.total);
  let i = 0;
  m.parties.forEach(p => { for (let k = 0; k < p.seats; k++) { const s = seats[i++]; color(svgEl('circle', { cx: s.x.toFixed(1), cy: s.y.toFixed(1), r: size.toFixed(2), class: 'so-seat' }, g), p); } });
  // Mittellinie = Hälfte der Sitze
  svgEl('line', { x1: 0, x2: 0, y1: -232, y2: -76, class: 'so-half' }, g);
  svgText(g, 0, -32, String(m.total), { anchor: 'middle', size: 30, weight: 700 });
  svgText(g, 0, -12, 'Sitze insgesamt', { anchor: 'middle', size: 12 });

  // Tabelle rechts
  const votes = m.fromVotes;
  const tx = 480, rowH = Math.min(25, 226 / m.parties.length), y0 = 44;
  const pct = (v) => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + ' %';
  const head = (x, t, anchor = 'end') => svgText(svg, x, y0, t, { anchor, size: 10.5, cls: 'so-link-t' });
  if (votes) head(618, 'Stimmen');
  head(690, 'Sitze');
  m.parties.forEach((p, k) => {
    const y = y0 + 8 + rowH * (k + 0.5);
    color(svgEl('rect', { x: tx, y: y - 6.5, width: 13, height: 13, rx: 2.5, class: 'so-seat' }, svg), p);
    svgText(svg, tx + 20, y + 4.5, p.name, { size: 12.5, weight: 700 });
    if (votes) svgText(svg, 618, y + 4.5, pct(p.votes / m.voteSum * 100), { anchor: 'end', size: 12 });
    svgLabel(svg, 690, y + 4.5, String(p.seats), { anchor: 'end', size: 12.5, blank: hideSeats, minWidth: 46 });
    svgEl('line', { x1: tx, x2: 696, y1: y + rowH / 2, y2: y + rowH / 2, class: 'so-guide' }, svg);
  });
  let y = 290;

  // Mehrheit und mögliche Bündnisse: gerechnet, Ergebnis nur in der Lösung
  const ask = spec.majority === true || m.coalitions.length > 0;
  if (ask) {
    svgText(svg, 4, y + 8, 'Mehrheit:', { size: 12.5, weight: 700 });
    svgLabel(svg, 82, y + 8, `ab ${m.majority} von ${m.total} Sitzen`, { size: 12.5, blank: true, minWidth: 190 });
    y += 28;
    m.coalitions.forEach(c => {
      const text = c.names.join(' + ') + ':';
      const w = figTextWidth(text, 12.5) * 1.08;
      svgText(svg, 4, y + 8, text, { size: 12.5, weight: 700 });
      if (w > 400) m.warn.push('Bündnis mit zu vielen Parteien');
      svgLabel(svg, 4 + w + 12, y + 8, `${c.seats} Sitze, ${c.ok ? 'Mehrheit' : 'keine Mehrheit'}`, { size: 12.5, blank: true, minWidth: 190 });
      y += 28;
    });
  }
  if (m.warn.length) svg.dataset.figProblem = [...new Set(m.warn)].slice(0, 3).join(', ');
  return { height: y };
}

/* ---------- Registrierung ---------- */

Object.assign(FIGURE_KINDS, {
  state: { label: 'Verfassungsschaubild', render: renderStateFigure, sizes: { small: 110, medium: 145, large: 165 } },
  society: { label: 'Gesellschaftspyramide', render: renderSocietyFigure, sizes: { small: 75, medium: 100, large: 125 } },
  parliament: { label: 'Sitzverteilung', render: renderParliamentFigure, sizes: { small: 75, medium: 95, large: 120 } }
});

/* Nur für Fächer, in denen die Schaubilder vorkommen können (spart Prompt in Mathe, Naturwissenschaften usw.) */
const SO_NOT_FOR = new Set(['mathe', 'physik', 'chemie', 'bio', 'informatik', 'sport', 'musik', 'kunst']);

function soPromptText() {
  const states = Object.entries(SO_STATES).map(([k, T]) => {
    const n = (id) => T.organs[id][0];
    return `  "${k}" = ${T.label}. Felder: ${Object.values(T.organs).map(o => o[0] + (o[1] ? ` (${o[1]})` : '')).join('; ')}. Pfeile: ${T.links.map(([a, b, t, o]) => `${n(a)} ${o.two ? '↔' : '→'} ${n(b)}: ${soPlain(t)}`).join('; ')}.`;
  }).join('\n');
  const societies = Object.entries(SO_SOCIETIES).map(([k, T]) => `  "${k}" = ${T.label}: ${T.levels.map(l => `${l.name}${l.share ? ' ' + l.share : ''} (${l.note})`).join('; ')}.`).join('\n');
  const parliaments = Object.entries(SO_PARLIAMENTS).map(([k, T]) => `  "${k}": ${Object.entries(T.seats).map(([p, s]) => `${p} ${s}`).join(', ')}.`).join('\n');
  return `kind "state" (Verfassungsschaubild; fertige, geprüfte Vorlagen): {"template":"weimar","title":"optional","blank":["Reichstag"],"blankLinks":["wählen direkt"],"words":true}
  Gibt es zum Thema eine Vorlage, nutze sie. Du wählst nur Vorlage und Lücken: "blank" = Feldnamen, "blankLinks" = Pfeiltexte, jeweils wörtlich aus der Liste (Pfeiltexte leert die App überall, wo sie vorkommen). Höchstens etwa die Hälfte leeren. Aufgaben und Lösungen müssen zu diesem Inhalt passen, die Lösung nennt genau die geleerten Begriffe:
${states}
  Nur wenn keine Vorlage passt (andere Staaten, Länder, Gemeinden, Parteien, Organisationen), baust du das Schaubild selbst, ohne "template" und NICHT als "diagram": {"title":"…","organs":[{"id":"p","name":"Parlament","note":"optional, höchstens 8 Wörter","icon":"parliament","row":2,"col":2}],"links":[{"from":"volk","to":"p","label":"wählen","both":false}],"blank":["Parlament"],"blankLinks":["wählen"],"words":true}
  3–${SO_OWN_MAX.organs} Felder, höchstens ${SO_OWN_MAX.links} Pfeile, row 1 (oben) bis ${SO_OWN_MAX.rows}, col 1–3, je Platz ein Feld; Wahlberechtigte unten in eigener Reihe mit "col":"all". Was verbunden ist, liegt möglichst über- oder nebeneinander. label höchstens 4 Wörter. icon: ${Object.keys(SO_ICONS).join(', ')}, none. Nenne Zahlen, Amtszeiten und Rechte nur, wenn du sicher bist, und lass sonst die note weg.
  Für "state" und "society" gilt: "words":true druckt unter das Schaubild eine Wortliste mit genau den fehlenden Begriffen. Schreib deshalb selbst nie eine Wortliste in die Aufgabe, sonst passt sie nicht zu den Lücken. Auch im selbst gebauten Schaubild höchstens die Hälfte der Felder leeren. Ein Schaubild mit Lücken steht direkt in der Aufgabe, die das Ergänzen verlangt (nie im Info-Kasten davor). Diese Aufgabe hat type "sonstige" (nicht "zuordnung") und fragt nur nach dem Ergänzen; ihr solutionHtml bleibt leer, weil die App die Lücken im Schaubild selbst löst. Fragen zum Schaubild kommen in die nächste Aufgabe. Nenne in caption und Aufgabe keine Farben. Auf anspruchsvollem Niveau "words":false.
kind "society" (Gesellschaftspyramide mit gezeichneten Figuren): {"template":"staende1789","title":"optional","blank":["Erster Stand: Klerus","ca. 98 %"]}
  "blank" = Name, Anteil oder Zusatz wörtlich aus der Vorlage. Vorlagen:
${societies}
  Für andere Gesellschaften ohne "template" mit eigenen Schichten von oben nach unten (2–6): {"title":"…","levels":[{"name":"…","share":"optional, nur wenn sicher","people":["noble"],"note":"kurz, höchstens 10 Wörter"}],"down":"optional, was die Oberen geben","up":"optional, was die Unteren leisten","blank":["…"]}. people: ${Object.keys(SO_PEOPLE).join(', ')}.
kind "parliament" (Sitzverteilung im Halbrund): {"template":"reichstag1930","coalitions":[["SPD","Zentrum","DDP"]],"majority":true,"blankSeats":false}
  Echte Wahlen nur über diese Vorlagen (Sitze sind geprüft), andere echte Sitzzahlen nie aus dem Gedächtnis:
${parliaments}
  Erfundene Beispiele ohne "template": {"title":"…","parties":[{"name":"Partei A","seats":42}]} oder aus Stimmen {"parties":[{"name":"Partei A","votes":34500}],"totalSeats":100,"threshold":5}; die Sitze rechnet dann die App (Sainte-Laguë; kleine Parteien als „Sonstige“ mitzählen, sie bekommen keine Sitze), caption "fiktive Beispieldaten".
  "majority":true fragt nach der nötigen Mehrheit, "coalitions" (höchstens 4) nach Bündnissen: Die App druckt dazu Lücken und rechnet die Lösung selbst. Parteien von links nach rechts ordnen.`;
}

/* Schreibt die KI trotzdem eine eigene Wortliste in die Aufgabe, fällt sie weg und die App druckt die passende (ändert fig.spec) */
function soTidyTask(html, fig) {
  if (!fig || !['state', 'society'].includes(fig.kind) || ![...figArr(fig.spec.blank), ...figArr(fig.spec.blankLinks)].length) return html;
  const box = document.createElement('template');
  box.innerHTML = html;
  const isList = (el) => !!el && (/^(UL|OL)$/.test(el.tagName) || (el.textContent.match(/[,;•·|]/g) || []).length >= 2);
  let found = false;
  [...box.content.children].forEach(el => {
    const m = el.parentNode && el.textContent.trim().match(/^(?:(?:folgende|fehlende|diese) )?(?:begriffe|wörter|wortliste|wortspeicher|wortkasten)[^:.]{0,30}:\s*([\s\S]*)$/i);
    if (!m) return;
    const next = el.nextElementSibling;
    if (m[1] ? !isList(el) : !isList(next)) return;
    if (!m[1]) next.remove();
    el.remove();
    found = true;
  });
  if (!found) return html;
  fig.spec.words = true;
  return box.innerHTML;
}

/* Hat die KI den Inhalt selbst gebaut, statt eine geprüfte Vorlage zu nehmen? */
function figIsOwnContent(fig) {
  const lib = { state: [SO_STATES, SO_STATE_ALIASES], society: [SO_SOCIETIES, SO_SOCIETY_ALIASES], parliament: [SO_PARLIAMENTS, SO_PARLIAMENT_ALIASES] }[fig.kind];
  return fig.kind === 'diagram' || (!!lib && !soTemplate(lib[0], lib[1], fig.spec && fig.spec.template));
}

/* Bearbeiten-Dialog: Vorlagen zum Auswählen statt Eintippen; null = keine Vorlage aus dieser Datei */
function soTemplateOptions(value) {
  const lib = [[SO_STATES, SO_STATE_ALIASES], [SO_SOCIETIES, SO_SOCIETY_ALIASES], [SO_PARLIAMENTS, SO_PARLIAMENT_ALIASES]].find(([l, a]) => soTemplate(l, a, value));
  if (!lib) return null;
  const cur = soTemplate(lib[0], lib[1], value);
  return Object.entries(lib[0]).map(([k, T]) => `<option value="${escapeHtml(k)}"${k === cur ? ' selected' : ''}>${escapeHtml(T.label || T.title)}</option>`).join('');
}

FIGURE_PROMPT_PARTS.push((subject) => SO_NOT_FOR.has(subject) ? '' : soPromptText());
