/* Skizzenbibliothek, Teil 2 (lädt nach figures-society.js): gezeichnete Vorlagen für Biologie, Physik, Chemie, Erdkunde und Sachunterricht.
   Jede Vorlage steht fest im Code, die KI nennt nur Vorlage, Teile und Lücken (kind "sketch", renderSketchFigure in figures-subjects.js).
   Neue Vorlage = Eintrag hier: label, for (Fächer wie in WS_SUBJECTS), draw(k, g) auf einer Fläche von 320 × 260, parts { schlüssel: [x, y, Name] }.
   Der KI-Auftrag liest Namen und Teile selbst aus. Farben nur über die Klassen sa-… (style.css). */

/* Zeichenstift der Szenen (saPen) plus Röhren, Linien und Kraftpfeile */
function skPen(g) {
  const a = saPen(g);
  const stroke = (d, w, color, dash) => svgEl('path', { d, class: 'sa sa-none', style: `stroke:${color};stroke-width:${w}` + (dash ? `;stroke-dasharray:${dash}` : '') }, g);
  return Object.assign(a, {
    /* Röhre: dunkler Rand, Farbe innen */
    t: (d, w, c) => { stroke(d, w + 2.8, '#3b3630'); stroke(d, w, `var(--sa-${c})`); return a; },
    /* Linie mit Breite, optional Farbe und Strichelung */
    l: (d, w = 1.5, c, dash) => { stroke(d, w, c ? `var(--sa-${c})` : '#3b3630', dash); return a; },
    /* Pfeil von (x1|y1) nach (x2|y2) */
    f: (x1, y1, x2, y2, c, w = 3.4, dash) => {
      const an = Math.atan2(y2 - y1, x2 - x1), s = 5 + w * 1.6, col = c ? `var(--sa-${c})` : '#111827';
      stroke(`M${x1} ${y1}L${x2 - s * 0.8 * Math.cos(an)} ${y2 - s * 0.8 * Math.sin(an)}`, w, col, dash);
      svgArrowHead(g, x2, y2, an, s, 'sk-head').setAttribute('style', `fill:${col};stroke:none`);
      return a;
    },
    /* dieselbe Form an mehreren Stellen */
    dots: (list, r, c) => { list.forEach(([x, y]) => a.c(x, y, r, c)); return a; },
    /* gedrehte Gruppe */
    at: (x, y, rot, fn) => { fn(skPen(svgEl('g', { transform: `translate(${x} ${y}) rotate(${rot})` }, g))); return a; }
  });
}

const SK_BIO = ['bio', 'sachunterricht'], SK_PHY = ['physik', 'technik', 'sachunterricht'], SK_CHE = ['chemie', 'sachunterricht'], SK_GEO = ['erdkunde', 'sachunterricht'];

const SK_LIBRARY = {
  /* ---------- Biologie ---------- */
  bakterie: {
    label: 'Bakterienzelle', for: SK_BIO, box: [0, 45, 320, 170],
    draw: k => {
      k.l('M252 130q12-16 22 0t22 0t20-2', 3).l('M90 62V76M130 58V72M170 58V72M210 62V76M90 198V184M130 202V188M170 202V188M210 198V184M30 105L44 110M30 155L44 150', 1.6)
        .r(38, 70, 216, 120, 'sand', 60).r(46, 78, 200, 104, 'tan', 52).r(55, 87, 182, 86, 'orange', 43).r(60, 92, 172, 76, 'cream', 38)
        .l('M95 128c-14-26 20-34 34-18s28-22 42-4-10 24 6 30-8 30-26 18-20 18-36 6-10-14-20-32z', 2.6, 'purple').l('M95 128c-14-26 20-34 34-18s28-22 42-4-10 24 6 30-8 30-26 18-20 18-36 6-10-14-20-32z', .8);
      k.l('M198 112a10 10 0 1 0 20 0a10 10 0 1 0-20 0', 3, 'teal').l('M198 112a10 10 0 1 0 20 0a10 10 0 1 0-20 0', .8)
        .dots([[78, 112], [74, 140], [90, 160], [188, 156], [205, 148], [218, 138], [180, 98], [120, 98], [140, 166], [222, 128]], 2.6, 'dark');
    },
    parts: { kapsel: [42, 130, 'Kapsel (Schleimhülle)'], zellwand: [90, 81.5, 'Zellwand'], zellmembran: [100, 170.5, 'Zellmembran'], zellplasma: [176, 162, 'Zellplasma'], dna: [176, 118, 'Ringförmige DNA'], plasmid: [217, 112, 'Plasmid'], ribosom: [74, 140, 'Ribosom'], geissel: [296, 130, 'Geißel'], pili: [130, 62, 'Pili'] }
  },
  verdauung: {
    label: 'Verdauungsorgane des Menschen', for: SK_BIO,
    draw: k => {
      k.p('M160 3c16 0 24 12 23 26-1 12-6 18-11 23v10c4 8 40 8 52 20 10 10 10 40 10 62v116H86V144c0-22 0-52 10-62 12-12 48-12 52-20V52c-5-5-10-11-11-23C136 15 144 3 160 3z', 'peach')
        .p('M151 36q9 9 18 0q-9-4-18 0z', 'red').c(151, 22, 1.6, 'ink').c(169, 22, 1.6, 'ink')
        .t('M160 42V112Q160 122 170 124', 5, 'pink')
        .p('M168 117c-4-10 8-18 22-15 20 4 22 30 6 42-12 8-28 8-38 4 4-4 4-8 2-12 10 2 14-8 8-19z', 'pink')
        .p('M104 118c6-16 40-18 56-8 6 6-6 20-16 24-14 6-30 14-38 10-6-4-6-16-2-26z', 'roof')
        .e(133, 139, 5, 8, 'darkgreen')
        .p('M150 152c10-6 26-4 42-8 4 0 4 5 0 8-12 8-32 10-42 8-4-2-4-6 0-8z', 'yellow')
        .t('M118 232V176Q118 168 126 168H196Q204 168 204 176V218Q204 228 190 230Q172 230 170 240', 12, 'orange')
        .t('M170 240Q168 246 160 246V257', 9, 'red')
        .t('M132 184H188M188 184Q196 189 188 194H134Q126 199 134 204H186Q194 209 186 214H140Q133 219 130 224', 5.5, 'pink')
        .l('M112 232a6 6 0 0 0 12 0', 1.4);
    },
    parts: { mund: [160, 38, 'Mundhöhle'], speiseroehre: [160, 80, 'Speiseröhre'], magen: [193, 122, 'Magen'], leber: [112, 128, 'Leber'], gallenblase: [133, 142, 'Gallenblase'], bauchspeicheldruese: [182, 151, 'Bauchspeicheldrüse'], duenndarm: [160, 194, 'Dünndarm'], dickdarm: [204, 195, 'Dickdarm'], enddarm: [160, 250, 'Enddarm und After'] }
  },
  atmung: {
    label: 'Atmungsorgane des Menschen', for: SK_BIO,
    draw: k => {
      k.p('M160 3c20 0 29 14 28 31-1 14-7 21-13 27v10c4 8 44 8 56 20 12 12 13 50 13 80v88H76v-88c0-30 1-68 13-80 12-12 52-12 56-20V61c-6-6-12-13-13-27C131 17 140 3 160 3z', 'peach')
        .p('M152 30q8-12 16 0v10q-8 6-16 0z', 'red').c(149, 22, 1.6, 'ink').c(171, 22, 1.6, 'ink').l('M152 51q8 5 16 0', 1.5)
        .t('M160 40V72', 6, 'red').r(152, 70, 16, 15, 'yellow', 3)
        .p('M146 112c-18-6-40 20-44 56-2 18-4 40 2 46 12 4 34-6 42-16 4-20 4-60 0-86z', 'pink').p('M174 112c18-6 40 20 44 56 2 18 4 40-2 46-12 4-34-6-42-16-1-8-6-10-6-20 0-20 2-46 6-66z', 'pink')
        .t('M160 86V126', 9, 'sky').t('M160 126L138 150M160 126L182 150', 6, 'sky').t('M138 150L122 160M138 150L132 176M182 150L198 160M182 150L188 176', 3, 'sky')
        .l('M155 92h10M155 99h10M155 106h10M155 113h10M155 120h10', 1.2)
        .dots([[118, 162], [115, 158], [114, 164], [131, 180], [135, 181], [133, 185], [202, 162], [206, 159], [206, 165], [188, 180], [192, 181], [189, 185]], 3.4, 'red')
        .l('M84 232Q122 204 160 216Q198 204 236 232', 5.5, 'roof').l('M84 234.5Q122 206.5 160 218.5Q198 206.5 236 234.5', 1);
    },
    parts: { nasenhoehle: [160, 32, 'Nasenhöhle'], rachen: [160, 60, 'Rachen'], kehlkopf: [155, 78, 'Kehlkopf'], luftroehre: [160, 103, 'Luftröhre'], bronchien: [174, 141, 'Bronchien'], lungenfluegel: [112, 196, 'Lungenflügel'], lungenblaeschen: [204, 162, 'Lungenbläschen'], zwerchfell: [205, 215, 'Zwerchfell'] }
  },
  ohr: {
    label: 'Ohr (Längsschnitt)', for: [...SK_BIO, 'musik', 'physik'], box: [0, 25, 320, 210],
    draw: k => {
      k.p('M78 40h242v190H78z', 'peach').p('M62 34C26 26 8 66 16 108c6 32 10 30 16 60 6 26 30 34 42 14 8-14 4-24 14-36V100C96 70 92 40 62 34z', 'peach')
        .l('M62 50C36 46 26 72 30 104M70 72C52 66 44 86 50 108s14 34 10 54', 1.6)
        .p('M80 108C104 102 128 118 152 112V146C128 152 104 136 80 146Z', 'cream')
        .p('M153 102H200C210 104 212 150 204 158L284 216 276 228 190 168C170 170 156 164 153 156Z', 'white')
        .l('M152 104Q160 128 152 156', 4, 'red').l('M154.5 104Q162.5 128 154.5 156', 1)
        .t('M158 130L170 108', 3.4, 'sand').c(171, 107, 5, 'sand').t('M172 108L184 116L186 130', 3.4, 'tan').p('M188 126l14-4v16l-14-5z', 'yellow').c(195, 130, 2.5, 'white')
        .t('M216 112C196 70 236 54 234 108', 6, 'teal').t('M222 108C226 62 266 68 242 112', 6, 'teal').t('M214 114C230 92 272 98 250 120', 6, 'teal')
        .p('M206 112c12-6 36-4 46 6 4 10-6 18-18 18-12 2-26 0-29-6z', 'teal')
        .t('M214 138C206 170 226 190 248 182S268 148 248 148 228 164 238 170 252 166 248 160', 8, 'purple')
        .t('M262 158C282 150 296 146 320 146M250 120C276 128 296 138 320 142', 4.5, 'yellow');
    },
    parts: { ohrmuschel: [24, 80, 'Ohrmuschel'], gehoergang: [112, 128, 'Gehörgang'], trommelfell: [155, 148, 'Trommelfell'], hammer: [163, 121, 'Hammer'], amboss: [180, 113, 'Amboss'], steigbuegel: [191, 135, 'Steigbügel'], bogengaenge: [251, 80, 'Bogengänge'], schnecke: [228, 180, 'Hörschnecke'], hoernerv: [296, 147, 'Hörnerv'], ohrtrompete: [262, 208, 'Ohrtrompete'] }
  },
  haut: {
    label: 'Haut (Querschnitt)', for: SK_BIO, box: [0, 8, 320, 242],
    draw: k => {
      const e = 'M10 52q15-7 30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0';
      k.r(10, 52, 300, 196, 'yellow').p(e + 'V186q-15 8-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0z', 'pink').p(e + 'V84q-15 10-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0t-30 0z', 'peach').l(e.replace(/52/g, '57'), 1);
      for (let i = 0; i < 13; i++) k.c(24 + i * 23, 204 + (i % 2) * 3, 10, 'cream').c(34 + i * 22, 228 + (i % 2) * 3, 10, 'cream');
      k.l('M104 176C112 130 128 80 142 12', 4, 'dark').t('M104 176C108 148 116 116 124 86', 7, 'tan').l('M104 176C108 148 116 116 124 86', 3, 'dark').c(103, 181, 8, 'brown')
        .p('M118 112c10-8 22-2 20 8s-14 12-20 8c-4-4-4-12 0-16z', 'orange').l('M110 150Q140 130 152 92', 5, 'red')
        .t('M212 176V96Q204 84 212 74T212 50', 3.4, 'sky').t('M212 176q-16 2-14 12t16 6 14-8-8-10-16 6 6 14 16 10', 4, 'sky')
        .t('M310 158H262Q250 156 250 136V104', 4, 'red').t('M310 168H254Q240 166 240 140V104Q244 96 250 104', 4, 'blue')
        .e(52, 100, 8, 12, 'white').l('M46 94q6 4 12 0M46 100q6 4 12 0M46 106q6 4 12 0', 1).l('M52 112C54 140 40 160 10 166', 2.4, 'yellow').l('M52 112C54 140 40 160 10 166', .8);
    },
    parts: { oberhaut: [290, 70, 'Oberhaut'], lederhaut: [290, 130, 'Lederhaut'], unterhaut: [290, 222, 'Unterhaut (Fettgewebe)'], haar: [138, 30, 'Haar'], haarwurzel: [103, 181, 'Haarwurzel'], talgdruese: [130, 118, 'Talgdrüse'], haarmuskel: [132, 124, 'Haarmuskel'], schweissdruese: [212, 188, 'Schweißdrüse'], blutgefaesse: [270, 163, 'Blutgefäße'], tastkoerperchen: [52, 100, 'Tastkörperchen'] }
  },
  zahn: {
    label: 'Zahn (Längsschnitt)', for: SK_BIO,
    draw: k => {
      k.p('M50 130H270V256H50Z', 'sand').dots([[70, 170], [64, 200], [78, 226], [250, 176], [258, 206], [240, 232], [160, 236], [150, 222], [172, 246], [70, 246], [256, 244]], 4, 'cream')
        .p('M50 104Q84 96 100 116V136H50ZM270 104Q236 96 220 116V136H270Z', 'pink')
        .p('M96 112C86 60 100 18 128 20C146 21 152 32 160 32S174 21 192 20C220 18 234 60 224 112C222 150 218 214 198 236C184 244 180 200 172 172C168 160 152 160 148 172C140 200 136 244 122 236C102 214 98 150 96 112Z', 'tan')
        .p('M101 112C100 74 106 42 130 40C146 40 152 48 160 48S174 40 190 40C214 42 220 74 219 112C217 150 213 204 198 224C188 226 184 194 176 166C170 148 150 148 144 166C136 194 132 226 122 224C107 204 103 150 101 112Z', 'cream')
        .p('M96 112C86 60 100 18 128 20C146 21 152 32 160 32S174 21 192 20C220 18 234 60 224 112L214 110C216 76 210 50 188 48C174 48 168 58 160 58S146 48 132 48C110 50 104 76 106 110Z', 'white')
        .p('M128 82Q140 72 160 84Q180 72 192 82C202 108 200 140 196 200Q188 160 180 142Q160 126 140 142Q132 160 124 200C120 140 118 108 128 82Z', 'red')
        .l('M126 196C126 150 130 110 140 92M194 196C194 150 190 110 180 92', 1.5, 'yellow').l('M123 222V200M197 222V200', 2.5, 'red');
    },
    parts: { zahnschmelz: [205, 42, 'Zahnschmelz'], zahnbein: [212, 130, 'Zahnbein'], zahnhoehle: [160, 105, 'Zahnhöhle mit Zahnmark'], zahnfleisch: [72, 116, 'Zahnfleisch'], zahnzement: [102, 168, 'Zahnzement'], kieferknochen: [245, 200, 'Kieferknochen'], blutgefaesse: [123, 212, 'Blutgefäße und Nerven'] }
  },
  synapse: {
    label: 'Synapse', for: SK_BIO,
    draw: k => {
      k.p('M138 0V50C138 74 66 76 66 122C66 150 92 156 160 156S254 150 254 122C254 76 182 74 182 50V0Z', 'cream')
        .p('M10 196C60 186 110 190 160 190S260 186 310 196V258H10Z', 'peach')
        .at(160, 72, -12, m => m.e(0, 0, 22, 10, 'orange').l('M-15 0q3-9 6 0t6 0 6 0 6 0 6 0', 1.2));
      [[100, 116], [126, 104], [150, 122], [178, 108], [206, 122], [224, 108], [120, 138], [186, 136], [90, 134]].forEach(([x, y]) => k.c(x, y, 9, 'sky').dots([[x - 3, y - 2], [x + 3, y - 2], [x, y + 3.5]], 1.8, 'red'));
      k.dots([[108, 168], [124, 176], [146, 166], [160, 178], [176, 168], [196, 176], [212, 167]], 2.4, 'red');
      [96, 132, 168, 204, 232].forEach(x => k.p(`M${x - 9} 198V186h5v6h8v-6h5v12z`, 'green'));
      k.c(232, 134, 9, 'sky').p('M222 156a10 10 0 0 1 20-3', 'sky').dots([[229, 132], [235, 132], [232, 137]], 1.8, 'red');
    },
    parts: { axon: [150, 20, 'Axon (Neurit)'], endknoepfchen: [78, 104, 'Endknöpfchen'], mitochondrium: [176, 69, 'Mitochondrium'], vesikel: [224, 108, 'Vesikel'], transmitter: [124, 176, 'Transmitter (Überträgerstoff)'], praesynaptische_membran: [110, 155, 'Präsynaptische Membran'], synaptischer_spalt: [246, 172, 'Synaptischer Spalt'], rezeptor: [204, 195, 'Rezeptor'], postsynaptische_membran: [285, 192, 'Postsynaptische Membran'] }
  },
  arm: {
    label: 'Arm: Beuger und Strecker', for: [...SK_BIO, 'sport'],
    draw: k => {
      k.p('M62 20C50 60 48 130 62 186C66 206 86 218 110 216L262 206C286 208 306 204 308 190C308 176 288 172 262 172L150 158C160 120 156 60 138 20Z', 'peach')
        .p('M60 6C80-2 116 0 134 10L114 34 84 36Z', 'sand')
        .p('M100 30C90 60 84 130 84 176L72 190Q90 206 112 192L106 176C108 130 112 60 118 30A9 9 0 0 0 100 30Z', 'white')
        .p('M78 186Q70 200 84 206L256 198V190L110 190Q96 176 78 186Z', 'cream').p('M112 176Q108 186 118 187L256 186V178L128 174Z', 'white')
        .p('M258 176h16v10h-14zM258 188h16v10h-16zM278 176l22 3v6l-22-1zM278 188l22 1v6l-20 2z', 'white')
        .p('M116 26C128 40 158 84 142 132C138 150 134 160 130 176L124 176C124 150 110 130 114 96C112 70 114 44 116 26Z', 'red').l('M122 54C134 84 136 110 130 150M118 70C126 92 128 118 126 150', 1)
        .p('M94 30C72 60 64 104 68 140C70 160 74 176 80 190L86 186C82 160 90 130 90 96C92 70 94 44 94 30Z', 'pink').l('M86 56C76 90 74 120 78 160', 1)
        .l('M127 174V182', 5, 'white').l('M124.5 172V180M129.5 172V180', 1);
    },
    parts: { schulterblatt: [76, 14, 'Schulterblatt'], oberarmknochen: [99, 112, 'Oberarmknochen'], bizeps: [136, 100, 'Beuger (Bizeps)'], trizeps: [74, 120, 'Strecker (Trizeps)'], sehne: [127, 177, 'Sehne'], speiche: [200, 182, 'Speiche'], elle: [200, 195, 'Elle'], ellenbogengelenk: [88, 194, 'Ellenbogengelenk'], handknochen: [268, 192, 'Handknochen'] }
  },
  insekt: {
    label: 'Insekt (Bauplan)', for: SK_BIO, box: [20, 10, 280, 250],
    draw: k => {
      k.l('M150 42C140 26 128 22 112 24M170 42C180 26 192 22 208 24', 2.6)
        .l('M142 92L106 78L88 50M178 92L214 78L232 50M140 104L70 86L34 92M180 104L250 86L286 92M142 126L112 160L74 200L66 222M178 126L208 160L246 200L254 222', 4).l('M142 92L106 78L88 50M178 92L214 78L232 50M140 104L70 86L34 92M180 104L250 86L286 92M142 126L112 160L74 200L66 222M178 126L208 160L246 200L254 222', 1.6, 'tan')
        .p('M150 98C110 84 50 96 34 140C60 160 120 140 150 108ZM170 98C210 84 270 96 286 140C260 160 200 140 170 108Z', 'sky').l('M148 102C110 100 70 112 44 138M140 108C112 116 90 128 76 146M172 102C210 100 250 112 276 138M180 108C208 116 230 128 244 146', .9)
        .p('M150 118C124 126 96 156 92 190C116 196 144 160 156 126ZM170 118C196 126 224 156 228 190C204 196 176 160 164 126Z', 'sky')
        .p('M160 136C186 138 190 190 176 222Q168 244 160 250Q152 244 144 222C130 190 134 138 160 136Z', 'yellow').p('M136 158q24 10 48 0l2 14q-26 10-52 0zM137 186q23 10 46 0l-2 14q-21 8-42 0zM146 226q14 6 28 0l-7 14q-7 4-14 0z', 'dark')
        .e(160, 108, 25, 30, 'brown').l('M137 98q23 8 46 0M136 116q24 8 48 0', 1).e(160, 56, 22, 20, 'orange').e(143, 54, 7, 11, 'dark').e(177, 54, 7, 11, 'dark').p('M153 40l7-10 7 10z', 'dark');
    },
    parts: { kopf: [160, 64, 'Kopf'], brust: [160, 108, 'Brust'], hinterleib: [160, 180, 'Hinterleib'], fuehler: [204, 24, 'Fühler'], facettenauge: [178, 56, 'Facettenauge'], vorderfluegel: [60, 128, 'Vorderflügel'], hinterfluegel: [102, 176, 'Hinterflügel'], bein: [232, 185, 'Gegliedertes Bein'], mundwerkzeuge: [158, 35, 'Mundwerkzeuge'] }
  },
  fisch: {
    label: 'Fisch (äußerer Bau)', for: SK_BIO, box: [0, 40, 320, 180],
    draw: k => {
      k.p('M248 130L308 82Q292 130 308 178Z', 'orange').p('M110 82Q138 42 206 62L214 92Z', 'orange').p('M176 172L204 204 228 158Z', 'orange').p('M118 176L128 208 154 178Z', 'orange')
        .p('M14 132C40 86 110 70 176 84C216 92 240 112 258 122V138C236 152 210 172 168 178C104 188 40 176 14 132Z', 'blue')
        .l('M120 84l10-22M140 82l12-26M160 82l12-26M182 86l8-26M252 126l46-32M254 130l44 0M252 134l46 32M190 172l14 24M136 180l-4 20', 1)
        .p('M84 92C100 110 100 152 82 168C72 150 70 110 84 92Z', 'navy').l('M94 128H250', 2, null, '5 4').p('M104 136C124 130 138 142 142 156C124 160 108 152 104 136Z', 'orange')
        .c(50, 118, 8, 'white').c(49, 118, 4, 'ink').l('M14 132L32 138', 2).l('M120 104q7 7 0 14M140 100q7 7 0 14M160 102q7 7 0 14M180 104q7 7 0 14M200 108q7 7 0 14M160 142q7 7 0 14M180 142q7 7 0 14M200 140q7 7 0 14', 1);
    },
    parts: { maul: [20, 133, 'Maul'], auge: [50, 118, 'Auge'], kiemendeckel: [82, 145, 'Kiemendeckel'], seitenlinie: [225, 128, 'Seitenlinienorgan'], rueckenflosse: [160, 66, 'Rückenflosse'], schwanzflosse: [292, 110, 'Schwanzflosse'], afterflosse: [204, 188, 'Afterflosse'], bauchflosse: [131, 196, 'Bauchflosse'], brustflosse: [122, 146, 'Brustflosse'] }
  },
  bluetenpflanze: {
    label: 'Bauplan einer Blütenpflanze', for: SK_BIO,
    draw: k => {
      k.r(20, 176, 280, 82, 'brown').l('M20 176H300', 2)
        .l('M160 180V250M160 196Q136 206 118 232M160 206Q186 214 206 240M160 222Q146 232 140 248M160 226Q174 236 182 252M134 212L112 214M188 218L212 216', 3.2, 'cream')
        .t('M160 182V62', 6, 'leaf').t('M160 108Q184 98 196 80', 4, 'leaf')
        .p('M158 160C126 160 96 148 82 120C116 112 150 130 158 160ZM162 144C192 146 224 138 240 112C208 102 174 114 162 144Z', 'leaf').l('M158 160Q124 140 82 120M162 144Q200 128 240 112', 1);
      [0, 60, 120, 180, 240, 300].forEach(r => k.at(160, 44, r, m => m.e(0, -19, 10, 15, 'pink')));
      k.c(160, 44, 10, 'yellow').p('M196 82C184 72 190 54 200 48C212 54 216 72 204 82Z', 'leaf').p('M196 58Q200 44 206 58Z', 'pink');
    },
    parts: { bluete: [146, 28, 'Blüte'], knospe: [200, 68, 'Knospe'], laubblatt: [110, 134, 'Laubblatt'], sprossachse: [160, 128, 'Sprossachse (Stängel)'], hauptwurzel: [160, 238, 'Hauptwurzel'], seitenwurzel: [196, 228, 'Seitenwurzel'] }
  },
  bohnensamen: {
    label: 'Bohnensamen (aufgeklappt)', for: SK_BIO, box: [20, 30, 280, 200],
    draw: k => {
      k.p('M74 128C66 76 108 40 168 44C228 48 264 86 256 136C250 184 204 218 150 212C128 208 122 188 110 176C96 166 78 156 74 128Z', 'brown')
        .p('M84 126C78 82 114 52 168 54C220 58 254 90 246 134C240 176 200 208 154 202C134 198 130 180 118 168C104 158 86 150 84 126Z', 'cream')
        .p('M90 138C104 126 124 132 128 146C130 158 122 164 112 160C100 158 92 150 90 138Z', 'sand').p('M90 138Q80 150 92 168Q104 176 110 164Q96 158 104 142Z', 'yellow')
        .p('M122 140C136 120 160 116 172 126C164 142 144 152 128 148ZM126 146C144 148 164 152 168 166C152 170 132 164 124 154Z', 'leaf').l('M126 144L166 128M128 150L162 163', 1);
    },
    parts: { samenschale: [250, 110, 'Samenschale'], keimblatt: [200, 100, 'Keimblatt (Nährstoffspeicher)'], keimwurzel: [94, 160, 'Keimwurzel'], keimstaengel: [112, 146, 'Keimstängel'], laubblaetter: [152, 132, 'Erste Laubblätter'] }
  },

  /* ---------- Physik ---------- */
  schiefe_ebene: {
    label: 'Kräfte an der schiefen Ebene', for: ['physik', 'technik'], box: [0, 20, 320, 225],
    draw: k => {
      const a = -27 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), bx = 165, by = 126, P = (u, v) => [bx + u * c - v * s, by + u * s + v * c];
      k.p('M20 226H306V80.3Z', 'sand').l('M74 226A54 54 0 0 0 68 201.5', 1.6)
        .at(bx, by, -27, m => m.r(-30, -20, 60, 40, 'blue', 3));
      const G = 92, al = 27 * Math.PI / 180, H = P(-G * Math.sin(al), 0), N = P(0, G * Math.cos(al));
      k.l(`M${H} L${bx} ${by + G} L${N}`, 1.2, null, '5 4').f(bx, by, bx, by + G, 'dark', 4).f(bx, by, H[0], H[1], 'pin', 4).f(bx, by, N[0], N[1], 'darkgreen', 4).f(...P(30, 14), ...P(76, 14), 'purple', 4).c(bx, by, 3.4, 'ink');
    },
    parts: { gewichtskraft: [165, 205, 'Gewichtskraft'], hangabtriebskraft: [135, 141, 'Hangabtriebskraft'], normalkraft: [194, 183, 'Kraft senkrecht zur Ebene (Normalkomponente)'], reibungskraft: [226, 111, 'Reibungskraft'], koerper: [175, 102, 'Körper'], winkel: [72, 214, 'Neigungswinkel α'] }
  },
  hebel: {
    label: 'Zweiseitiger Hebel', for: SK_PHY, box: [0, 50, 320, 180],
    draw: k => {
      k.p('M120 130L98 196H142Z', 'grey').l('M80 196H160', 2.5).r(24, 120, 276, 10, 'tan', 3).c(120, 125, 4.5, 'white')
        .r(28, 78, 44, 42, 'slate', 3).f(50, 130, 50, 192, 'dark', 4).f(280, 92, 280, 119, 'pin', 4);
      [[50, 120], [120, 280]].forEach(([x1, x2]) => k.f((x1 + x2) / 2, 216, x1 + 1, 216, null, 1.4).f((x1 + x2) / 2, 216, x2 - 1, 216, null, 1.4));
      k.l('M50 196V222M120 200V222M280 134V222', 1, null, '4 3');
    },
    parts: { drehpunkt: [120, 125, 'Drehpunkt'], last: [38, 94, 'Last'], lastkraft: [50, 165, 'Lastkraft F₁'], kraft: [280, 96, 'Kraft F₂'], lastarm: [86, 216, 'Lastarm s₁'], kraftarm: [220, 216, 'Kraftarm s₂'] }
  },
  flaschenzug: {
    label: 'Flaschenzug (feste und lose Rolle)', for: SK_PHY, box: [60, 0, 200, 250],
    draw: k => {
      k.r(70, 4, 180, 12, 'grey').l('M78 4l-8 8M98 4l-12 12M118 4l-12 12M138 4l-12 12M158 4l-12 12M178 4l-12 12M198 4l-12 12M218 4l-12 12M238 4l-12 12', 1)
        .l('M182 16V56M110 16V150', 2.4).l('M158 150V56', 2.4).l('M206 56V176', 2.4)
        .c(182, 56, 24, 'yellow').c(182, 56, 19, 'cream').c(182, 56, 4, 'ink').c(134, 150, 24, 'yellow').c(134, 150, 19, 'cream').c(134, 150, 4, 'ink')
        .l('M134 150V196', 3).p('M110 196h48l6 44h-60z', 'slate').f(206, 150, 206, 198, 'pin', 4);
    },
    parts: { feste_rolle: [190, 48, 'Feste Rolle'], lose_rolle: [122, 146, 'Lose Rolle'], seil: [158, 104, 'Seil'], last: [134, 220, 'Last'], zugkraft: [206, 186, 'Zugkraft'], aufhaengung: [90, 10, 'Aufhängung'] }
  },
  pendel: {
    label: 'Fadenpendel', for: ['physik'], box: [30, 0, 260, 250],
    draw: k => {
      k.r(100, 4, 120, 10, 'grey').l('M160 14V206', 1.3, null, '5 4').l('M78.9 187.9A192 192 0 0 0 241.1 187.9', 1.3, null, '5 4').l('M160 14L241.1 187.9', 2).l('M160 14L78.9 187.9', 1.3, null, '5 4')
        .c(160, 206, 13, 'white').c(78.9, 187.9, 13, 'white').c(241.1, 187.9, 13, 'red').l('M160 74A60 60 0 0 0 185.4 68.4', 1.6).c(160, 14, 4, 'ink').f(162, 236, 240, 236, null, 1.5).l('M160 222V242M241 204V242', 1, null, '4 3');
    },
    parts: { aufhaengepunkt: [160, 14, 'Aufhängepunkt'], faden: [205, 110, 'Faden (Länge l)'], pendelkoerper: [241, 188, 'Pendelkörper'], ruhelage: [160, 206, 'Ruhelage'], umkehrpunkt: [79, 188, 'Umkehrpunkt'], amplitude: [205, 236, 'Auslenkung (Amplitude)'], winkel: [172, 66, 'Auslenkwinkel'] }
  },
  elektromagnet: {
    label: 'Elektromagnet', for: SK_PHY, box: [20, 20, 280, 220],
    draw: k => {
      k.r(70, 84, 180, 26, 'grey', 3);
      for (let i = 0; i < 12; i++) k.l(`M${92 + i * 12} 112Q${86 + i * 12} 96 ${98 + i * 12} 80`, 5).l(`M${92 + i * 12} 112Q${86 + i * 12} 96 ${98 + i * 12} 80`, 2.6, 'orange');
      k.l('M92 112V150H54V204H124M224 112V150H268V204H212', 2.4).r(124, 188, 58, 32, 'yellow', 3).r(118, 197, 6, 14, 'slate').r(124, 188, 20, 32, 'dark', 3).l('M182 204H190', 2.4).c(190, 204, 3, 'ink').c(212, 204, 3, 'ink').l('M190 204H212', 2.8);
      [[262, 84, 30], [270, 98, 80], [264, 114, 10], [258, 72, 100], [58, 78, 50], [50, 92, 100], [56, 116, 140]].forEach(([x, y, r]) => k.at(x, y, r, m => m.l('M-7 0A5 3 0 0 1-7-5H6A3 3 0 0 1 6 1H-4', 1.3)));
      k.l('M76 78C96 34 224 34 244 78M84 78C110 54 210 54 236 78M76 116C96 160 224 160 244 116M84 116C110 140 210 140 236 116', 1.1, null, '5 4');
    },
    parts: { eisenkern: [76, 97, 'Eisenkern'], spule: [160, 90, 'Spule'], stromquelle: [165, 204, 'Stromquelle'], schalter: [201, 204, 'Schalter (geschlossen)'], magnetfeld: [160, 46, 'Magnetfeld'], bueroklammer: [268, 99, 'Büroklammern'] }
  },
  generator: {
    label: 'Einfacher Generator', for: ['physik', 'technik'], box: [0, 20, 320, 225],
    draw: k => {
      k.p('M10 50H88V60Q112 90 88 120V130H10Z', 'red').p('M310 50H232V60Q208 90 232 120V130H310Z', 'green');
      svgText(k.g, 42, 98, 'N', { size: 22, weight: 700, anchor: 'middle' }); svgText(k.g, 278, 98, 'S', { size: 22, weight: 700, anchor: 'middle' });
      k.f(104, 72, 216, 72, null, 1, '5 4').f(108, 90, 212, 90, null, 1, '5 4').f(104, 108, 216, 108, null, 1, '5 4')
        .l('M150 150V126H120V54H200V126H170V150', 6).l('M150 150V126H120V54H200V126H170V150', 3.2, 'orange').l('M160 30V54', 4)
        .e(160, 180, 22, 7, 'yellow').r(155, 152, 10, 27, 'grey').l('M170 150V181', 5.4).l('M170 150V181', 2.8, 'orange').e(160, 152, 22, 7, 'yellow').l('M150 138V151M170 138V149', 5.4).l('M150 138V152M170 138V149', 2.8, 'orange').r(183, 148, 12, 8, 'dark').r(125, 176, 12, 8, 'dark')
        .l('M195 152H236V222H184M125 180H84V222H136', 2).c(160, 222, 20, 'cream').l('M148 222q6-12 12 0t12 0', 2).f(172, 34, 146, 30, null, 2).l('M172 34Q182 26 160 22', 2);
    },
    parts: { magnet: [60, 120, 'Magnet'], leiterschleife: [200, 62, 'Leiterschleife (Spule)'], magnetfeld: [140, 90, 'Magnetfeld'], schleifring: [142, 152, 'Schleifringe'], kohlebuerste: [189, 152, 'Bürsten (Schleifkontakte)'], messgeraet: [174, 222, 'Spannungsmesser'], drehachse: [160, 40, 'Drehachse'] }
  },

  /* ---------- Chemie ---------- */
  destillation: {
    label: 'Destillation (Aufbau)', for: SK_CHE, box: [0, 0, 320, 256],
    draw: k => {
      k.r(14, 246, 292, 8, 'grey').l('M24 246V20', 4, 'slate')
        .p('M78 176h28v-20l-6-6V198h10v8h-36v-8h10v-48l-6 6z', 'grey').r(68, 206, 48, 40, 'tan').p('M92 176C78 168 86 152 92 140C98 152 106 168 92 176Z', 'orange').p('M92 172C87 166 89 158 92 152C95 158 97 166 92 172Z', 'yellow')
        .p('M82 44V88C56 96 54 142 92 142S128 96 102 88V74L120 82V68L102 58V44Z', 'white').p('M62.5 112H121.500C124 128 112 141 92 141S60 128 62.5 112Z', 'water').dots([[80, 128], [94, 134], [104, 124], [90, 120]], 2.4, 'white')
        .l('M24 54H80', 3, 'slate').r(78, 49, 28, 10, 'slate', 2).r(83, 36, 18, 10, 'roof', 2).r(89, 6, 6, 66, 'white', 3).l('M92 30V68', 2.4, 'red').c(92, 69, 3.4, 'red')
        .l('M108 70L240 146', 12).l('M108 70L240 146', 9.4, 'white').at(178, 110.500, 30, m => m.r(-46, -13, 92, 26, 'sky', 6).r(-52, -5, 104, 10, 'white').r(26, 13, 8, 14, 'sky').r(-36, -27, 8, 14, 'sky'))
        .p('M234 138l12 7v22h-9v-16l-9-5z', 'white').f(206, 176, 196, 150, 'blue', 3).f(168, 72, 180, 46, 'blue', 3)
        .p('M234 166h14v18l22 52q2 10-8 10h-42q-10 0-8-10l22-52z', 'white').p('M220 220h42l8 16q2 9-8 9h-42q-10 0-8-9z', 'water').c(241, 196, 2.6, 'water').c(241, 208, 2.6, 'water');
    },
    parts: { thermometer: [92, 20, 'Thermometer'], siedekolben: [66, 102, 'Siedekolben'], gemisch: [74, 130, 'Flüssigkeitsgemisch'], brenner: [92, 200, 'Brenner'], kuehler: [205, 122, 'Kühler'], kuehlwasser_zu: [203, 168, 'Kühlwasser (Zulauf)'], kuehlwasser_ab: [172, 62, 'Kühlwasser (Ablauf)'], vorlage: [262, 218, 'Auffanggefäß (Vorlage)'], destillat: [240, 234, 'Destillat'], stativ: [24, 150, 'Stativ'] }
  },
  filtration: {
    label: 'Filtration (Aufbau)', for: SK_CHE, box: [30, 0, 260, 256],
    draw: k => {
      k.r(50, 246, 200, 8, 'grey').l('M70 246V20', 4, 'slate')
        .p('M104 62H216L168 130V176L152 184V130Z', 'white').p('M112 64H208L160 130Z', 'cream').p('M124 82H196L160 130Z', 'water').p('M143 108H177L160 130Z', 'brown').l('M104 62H216', 2).l('M70 150H150', 3, 'slate').r(146, 144, 28, 12, 'slate', 2)
        .p('M196 10L228 30L218 54Q196 52 182 38Z', 'white').p('M188 34L222 44L218 54Q196 52 182 38Z', 'tan').l('M184 42Q170 58 166 84', 3, 'tan')
        .l('M126 6L160 92', 5).l('M126 6L160 92', 2.6, 'sky')
        .c(152, 196, 2.6, 'water').c(152, 206, 2.6, 'water').p('M116 180V238Q116 246 124 246H196Q204 246 204 238V180', 'none').p('M117 216H203V238Q203 245 196 245H124Q117 245 117 238Z', 'water').l('M204 192h-8M204 202h-8M204 212h-8', 1.2);
    },
    parts: { gemisch: [206, 44, 'Gemisch (Suspension)'], glasstab: [134, 26, 'Glasstab'], trichter: [210, 70, 'Trichter'], filterpapier: [120, 72, 'Filterpapier'], rueckstand: [160, 115, 'Rückstand'], filtrat: [180, 230, 'Filtrat'], becherglas: [118, 196, 'Becherglas'], stativ: [70, 160, 'Stativ'] }
  },
  elektrolyse: {
    label: 'Elektrolyse (Aufbau)', for: ['chemie', 'physik'], box: [20, 0, 280, 250],
    draw: k => {
      k.r(118, 8, 84, 34, 'grey', 4);
      svgText(k.g, 136, 31, '+', { size: 18, weight: 700, anchor: 'middle' }); svgText(k.g, 184, 30, '–', { size: 18, weight: 700, anchor: 'middle' });
      k.l('M118 26H102V88M202 26H218V88', 2.4).p('M56 84V226Q56 240 70 240H250Q264 240 264 226V84', 'none').p('M57 118H263V226Q263 239 250 239H70Q57 239 57 226Z', 'water')
        .r(94, 84, 16, 126, 'slate', 2).r(210, 84, 16, 126, 'slate', 2).dots([[86, 150], [84, 172], [88, 190], [117, 140], [118, 164], [116, 186], [202, 146], [204, 168], [201, 190], [234, 138], [235, 160], [233, 182]], 3, 'white');
      [[140, 152, '–', 'yellow', -1], [136, 200, '–', 'yellow', -1], [182, 168, '+', 'red', 1], [180, 216, '+', 'red', 1]].forEach(([x, y, t, c, dir]) => { k.c(x, y, 8, c).f(x + dir * 9, y, x + dir * 20, y, null, 1.4); svgText(k.g, x, y + 4.5, t, { size: 13, weight: 700, anchor: 'middle' }); });
    },
    parts: { spannungsquelle: [160, 12, 'Gleichspannungsquelle'], anode: [102, 100, 'Anode (Pluspol)'], kathode: [218, 100, 'Kathode (Minuspol)'], elektrolyt: [240, 226, 'Elektrolyt (Salzlösung)'], anion: [136, 200, 'Anion'], kation: [180, 216, 'Kation'], gefaess: [56, 102, 'Gefäß'], gasblasen: [235, 160, 'Gasblasen'] }
  },
  brenner: {
    label: 'Gasbrenner', for: SK_CHE, box: [40, 0, 240, 256],
    draw: k => {
      k.p('M160 4C130 50 128 84 148 100H172C192 84 190 50 160 4Z', 'sky').p('M160 48C147 70 146 90 152 100H168C174 90 173 70 160 48Z', 'blue')
        .r(148, 100, 24, 96, 'grey').r(142, 166, 36, 26, 'tan', 3).e(160, 179, 7, 6, 'ink').r(150, 192, 20, 22, 'slate')
        .r(170, 198, 62, 9, 'slate', 2).t('M232 202.500H276', 8, 'orange').r(112, 197, 38, 10, 'slate').r(104, 190, 9, 24, 'yellow', 2).p('M104 240Q106 214 150 212H170Q214 214 216 240Z', 'slate').r(98, 238, 124, 10, 'slate', 3);
    },
    parts: { aeusserer_kegel: [176, 58, 'Außenkegel'], innerer_kegel: [158, 76, 'Innenkegel'], brennerrohr: [160, 134, 'Brennerrohr (Kamin)'], luftregler: [146, 184, 'Luftregulierung'], gasregler: [108, 202, 'Gasregulierung'], gaszufuhr: [256, 203, 'Gasschlauch (Gaszufuhr)'], fuss: [196, 236, 'Brennerfuß'] }
  },

  /* ---------- Erdkunde ---------- */
  vulkan: {
    label: 'Schichtvulkan (Querschnitt)', for: SK_GEO,
    draw: k => {
      k.r(4, 176, 312, 80, 'tan').p('M4 176L72 158 132 78H188L248 158 316 176Z', 'stone')
        .p('M30 169L72 158 136 84 146 92 94 166 60 174Z', 'slate').p('M290 169L248 158 184 84 174 92 226 166 260 174Z', 'slate')
        .l('M60 174L94 166 146 92M260 174L226 166 174 92M82 176L112 170 149 108M238 176L208 170 171 108', 1)
        .e(160, 230, 92, 24, 'red').e(160, 232, 70, 15, 'orange').p('M150 212C154 170 152 130 148 92H172C168 130 166 170 170 212Z', 'red').p('M170 176Q206 160 222 128L231 134Q216 170 171 190Z', 'red')
        .p('M136 78Q160 92 184 78L176 92H144Z', 'red').p('M137 79C128 96 106 120 78 154L66 164Q74 168 82 164C108 136 132 112 146 91Z', 'orange')
        .p('M144 74C120 74 112 54 128 46C118 26 146 14 158 24C170 6 202 14 198 34C218 40 212 68 190 66C186 76 176 78 172 74Z', 'grey')
        .p('M216 130L226 120L240 138Z', 'orange').dots([[112, 70], [104, 92], [214, 76], [222, 92], [124, 62], [204, 84]], 3, 'dark');
    },
    parts: { aschewolke: [140, 40, 'Aschewolke'], krater: [160, 82, 'Krater'], schlot: [158, 140, 'Schlot'], nebenschlot: [204, 160, 'Nebenschlot'], nebenkrater: [227, 128, 'Nebenkrater'], lavastrom: [112, 124, 'Lavastrom'], magmakammer: [130, 232, 'Magmakammer'], schichten: [236, 156, 'Schichten aus Asche und Lava'], lavabomben: [104, 92, 'Gesteinsbrocken (Lavabomben)'] }
  },
  erdaufbau: {
    label: 'Schalenbau der Erde', for: [...SK_GEO, 'physik'],
    draw: k => {
      k.c(160, 130, 124, 'blue').p('M72 62C100 50 120 60 118 82C102 92 108 110 92 116C72 112 50 92 72 62ZM66 150C90 146 104 164 96 184C90 204 82 210 76 212C56 196 48 170 66 150Z', 'leaf');
      const seg = (r, c) => { const b = 62 * Math.PI / 180; k.p(`M160 130L${160 + r * Math.cos(b)} ${130 - r * Math.sin(b)}A${r} ${r} 0 0 1 ${160 + r * Math.cos(b)} ${130 + r * Math.sin(b)}Z`, c); };
      seg(124, 'brown'); seg(117, 'red'); seg(98, 'orange'); seg(67, 'yellow'); seg(28, 'cream');
    },
    parts: { erdkruste: [271, 78, 'Erdkruste'], oberer_mantel: [261, 97, 'Oberer Erdmantel'], unterer_mantel: [242, 130, 'Unterer Erdmantel'], aeusserer_kern: [207, 142, 'Äußerer Erdkern (flüssig)'], innerer_kern: [176, 136, 'Innerer Erdkern (fest)'] }
  },
  wasserkreislauf: {
    label: 'Wasserkreislauf', for: [...SK_GEO, 'bio', 'chemie'],
    draw: k => {
      k.r(4, 6, 312, 192, 'sky').p('M150 196L206 120 234 88 262 116 316 148V256H4V210Z', 'grass').p('M206 120L234 88 262 116 246 112 236 122 224 110Z', 'white').p('M4 196H168Q150 214 120 232 90 246 4 250Z', 'water')
        .p('M4 250Q90 246 120 232 150 214 168 200L316 190V256H4Z', 'tan').p('M104 240Q160 214 190 212L316 206V226L190 232Q150 238 110 249Z', 'blue')
        .l('M232 122Q222 142 228 154T202 180 168 197', 6).l('M232 122Q222 142 228 154T202 180 168 197', 4, 'water')
        .c(40, 34, 15, 'yellow').l('M40 12V6M62 34H70M56 18L61 13M18 34H10M24 18L19 13M56 50L61 55M24 50L19 55', 1.6);
      const cloud = (x, y) => k.p(`M${x} ${y}c-16 0-18-20-4-22 0-16 24-20 30-6 14-8 28 6 20 16 10 4 6 12-4 12z`, 'white');
      cloud(96, 62); cloud(222, 58);
      [46, 70, 94].forEach(x => k.l(`M${x} 184q-7-10 0-20t0-20 0-20`, 2, 'navy').f(x, 126, x + 1, 104, 'navy', 2));
      k.f(156, 44, 206, 44, null, 2.4);
      [228, 240, 252, 264].forEach((x, i) => k.l(`M${x} ${66 + (i % 2) * 4}l-4 12M${x - 6} ${84 + (i % 2) * 4}l-3 9`, 2, 'navy'));
      [[282, 172, 196], [300, 176, 200]].forEach(([x, a, b]) => k.f(x, a, x, b + 6, 'navy', 2.4));
      k.f(252, 216, 196, 221, 'white', 2.4).p('M276 150l6-16 6 16zM294 156l6-16 6 16z', 'darkgreen');
    },
    parts: { verdunstung: [70, 150, 'Verdunstung'], wolkenbildung: [112, 46, 'Wolkenbildung (Kondensation)'], wolkentransport: [180, 44, 'Transport durch Wind'], niederschlag: [250, 78, 'Niederschlag'], oberflaechenabfluss: [214, 174, 'Abfluss im Fluss'], versickerung: [300, 190, 'Versickerung'], grundwasser: [276, 217, 'Grundwasser'], meer: [34, 220, 'Meer'] }
  },
  subduktion: {
    label: 'Subduktionszone', for: SK_GEO, box: [0, 20, 320, 236],
    draw: k => {
      k.r(4, 90, 312, 164, 'orange').p('M4 72H150L160 92 4 92Z', 'water')
        .p('M4 92H130Q160 94 176 116L256 226 234 240 156 142Q144 126 120 124H4Z', 'grey').p('M4 92H130Q160 94 176 116L256 226 251 230 172 124Q158 102 130 101H4Z', 'slate')
        .p('M156 96L176 76 206 66 228 40H240L260 66 316 72V134H188Z', 'tan').p('M206 66L228 40H240L260 66 244 62 234 66 222 62Z', 'brown').p('M188 134H316V152H202Z', 'grey')
        .p('M230 184C222 172 226 152 230 130L232 42H236L238 130C242 152 246 172 238 184Z', 'red').e(234, 186, 15, 9, 'red').p('M224 36C214 30 220 18 232 22 240 12 254 20 248 30 250 36 244 40 238 38Z', 'stone')
        .f(40, 110, 94, 110, null, 4).f(302, 104, 262, 104, null, 4)
        .at(196, 158, 0, m => m.p('M0-9l2.500 6 6-2-3.500 5 5 4-6 .5 0 6-4-4-5 4 1-6-6-2 6-2-3-6 5 3z', 'yellow'));
    },
    parts: { ozeanische_platte: [66, 118, 'Ozeanische Platte'], kontinentale_platte: [300, 120, 'Kontinentale Platte'], tiefseerinne: [156, 88, 'Tiefseerinne'], vulkan: [216, 56, 'Vulkan'], magma: [234, 188, 'Aufsteigendes Magma'], erdmantel: [70, 200, 'Erdmantel'], abtauchende_platte: [226, 206, 'Abtauchende Platte'], erdbebenherd: [196, 158, 'Erdbebenherd'], meer: [40, 80, 'Meer'] }
  },
  flusslauf: {
    label: 'Flusslauf von der Quelle bis zur Mündung', for: SK_GEO,
    draw: k => {
      k.r(4, 4, 312, 252, 'grass').p('M4 206Q60 196 110 212T214 206 316 214V256H4Z', 'water');
      [[38, 54, 1], [70, 42, 1.3], [112, 50, 1.05], [256, 46, .9]].forEach(([x, y, z]) => k.at(x, y, 0, m => m.p(`M${-24 * z} ${24 * z}L0 ${-26 * z}L${24 * z} ${24 * z}Z`, 'stone').p(`M${-9 * z} ${-6 * z}L0 ${-26 * z}L${9 * z} ${-6 * z}L${3 * z} ${-10 * z}L${-2 * z} ${-4 * z}Z`, 'white')));
      const main = 'M96 76C104 92 130 88 138 102S118 128 140 136 196 118 200 142 142 148 146 172 168 184 166 200', side = 'M250 72C240 92 210 92 204 108S190 124 178 127';
      k.l(side, 6.5).l(main, 9).l(side, 4, 'water').l(main, 6.4, 'water').p('M163 184L138 218H196Z', 'sand').l('M164 184L150 218M165 184V218M166 184L182 218', 4, 'water')
        .p('M226 150a13 9 0 1 1 20 11l-4-5a7 4 0 1 0-10-5z', 'water').c(96, 76, 4.5, 'blue');
      [[40, 130], [56, 142], [34, 150], [70, 128], [280, 120], [292, 132], [272, 138]].forEach(([x, y]) => saTree(k.g, x, y, .6));
      k.p('M250 190h12v-10l-6-5-6 5zM266 194h12v-10l-6-5-6 5z', 'red');
    },
    parts: { quelle: [96, 76, 'Quelle'], oberlauf: [126, 92, 'Oberlauf'], mittellauf: [134, 121, 'Mittellauf'], unterlauf: [146, 172, 'Unterlauf'], nebenfluss: [226, 90, 'Nebenfluss'], maeander: [199, 138, 'Mäander (Flussschlinge)'], altarm: [244, 160, 'Altarm'], delta: [152, 210, 'Mündung (Delta)'], meer: [60, 232, 'Meer'], gebirge: [52, 52, 'Gebirge'] }
  },
  erdbeben: {
    label: 'Erdbeben: Herd und Epizentrum', for: [...SK_GEO, 'physik'], box: [0, 20, 320, 235],
    draw: k => {
      k.p('M4 84H190L150 254H4Z', 'tan').p('M190 76H316V254H150Z', 'sand').l('M4 124H180.500M4 168H170M181 114H316M171 158H316M160 206H316M4 212H160', 1.1);
      [22, 40, 58, 76].forEach(r => k.l(`M${168 - r} 170a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`, 1.3, 'pin'));
      k.p('M168 156l4 9 9-3-5 8 8 6-10 0-1 9-6-7-8 5 2-9-9-4 9-3-3-9 8 6z', 'yellow').l('M170 158V80', 1.4, null, '5 4').c(170, 84, 4.5, 'red').l('M190 77L150 254', 2.6)
        .f(128, 226, 120, 250, null, 2.6).f(188, 232, 196, 208, null, 2.6);
      [[40, 84], [74, 84], [234, 76], [272, 76]].forEach(([x, y], i) => k.at(x, y, [-6, -12, 12, 6][i], m => m.r(-11, -24, 22, 24, 'cream').p('M-14-24L0-38 14-24Z', 'red').r(-4, -12, 8, 12, 'dark').l(i % 3 ? 'M6-24l-4 8 5 5-3 8' : 'M0 0', 1.2)));
    },
    parts: { epizentrum: [170, 84, 'Epizentrum'], hypozentrum: [170, 170, 'Erdbebenherd (Hypozentrum)'], erdbebenwellen: [228, 142, 'Erdbebenwellen'], verwerfung: [155, 236, 'Verwerfung (Bruchlinie)'], erdkruste: [30, 190, 'Gestein der Erdkruste'], erdoberflaeche: [110, 84, 'Erdoberfläche'] }
  },

  /* ---------- Sachunterricht und Grundschule ---------- */
  fahrrad: {
    label: 'Verkehrssicheres Fahrrad', for: ['sachunterricht', 'sport', 'englisch', 'franzoesisch', 'spanisch', 'technik', 'deutsch'], box: [0, 30, 320, 205],
    draw: k => {
      const wheel = (x) => { k.c(x, 176, 52, 'dark').c(x, 176, 45, 'white'); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; k.l(`M${x} 176L${x + 45 * Math.cos(a)} ${176 + 45 * Math.sin(a)}`, .8); } k.c(x, 176, 5, 'grey'); [30, 210].forEach(d => k.at(x, 176, d, m => m.r(20, -4, 16, 8, 'yellow', 3))); };
      wheel(66); wheel(252);
      k.t('M66 176L122 104 148 178Z', 4, 'pin').t('M122 104L220 96M148 178L224 106', 5, 'pin').t('M214 74L224 106Q234 150 252 176', 4.5, 'pin').t('M118 90L122 104', 4, 'grey')
        .p('M94 84Q112 76 142 84Q138 92 118 92Q100 94 94 84Z', 'dark').t('M214 76Q206 62 184 66', 4, 'grey').r(174, 62, 18, 8, 'dark', 4)
        .l('M196 72Q188 84 178 82', 2.6).p('M204 64a8 8 0 0 1 16 0z', 'grey').c(212, 55, 2.4, 'grey')
        .l('M66 170L148 166M66 182L148 190', 1.6).c(148, 178, 13, 'grey').l('M148 178L160 204', 4).r(148, 202, 26, 7, 'dark', 2).r(151, 203.5, 6, 4, 'yellow').r(165, 203.5, 6, 4, 'yellow')
        .p('M232 92h12q8 8 0 16h-12z', 'grey').p('M244 92q8 8 0 16z', 'yellow').r(231, 112, 13, 8, 'white', 2).l('M222 100H232M226 116H232', 2)
        .l('M12 158A58 58 0 0 1 96 126', 4.5, 'slate').r(4, 124, 14, 16, 'red', 3).r(6, 143, 11, 9, 'red', 2).l('M18 134L30 130', 2)
        .p('M238 118l12 4-3 14-9-3z', 'slate').p('M76 118l12-4 4 11-11 5z', 'slate');
    },
    parts: { klingel: [212, 56, 'Klingel'], scheinwerfer: [246, 100, 'Scheinwerfer (weiß)'], reflektor_vorn: [238, 116, 'Weißer Reflektor vorn'], ruecklicht: [8, 132, 'Rotes Rücklicht'], reflektor_hinten: [10, 148, 'Roter Reflektor hinten'], speichenreflektor: [90, 190, 'Speichenreflektoren (gelb)'], pedalreflektor: [154, 206, 'Pedal mit gelben Reflektoren'], vorderradbremse: [246, 128, 'Vorderradbremse'], hinterradbremse: [84, 122, 'Hinterradbremse'], sattel: [118, 86, 'Sattel'], lenker: [188, 65, 'Lenker mit Bremshebel'], kette: [108, 186, 'Kette'] }
  },
  baum: {
    label: 'Teile eines Baumes', for: ['sachunterricht', 'bio', 'deutsch', 'englisch'], box: [30, 0, 260, 256],
    draw: k => {
      k.r(40, 190, 240, 62, 'tan').l('M40 190H280', 2).l('M150 192Q140 214 104 222M156 192Q154 226 140 244M166 192Q170 222 188 240M172 192Q186 212 222 218M118 219L102 236M206 215L222 234', 6).l('M150 192Q140 214 104 222M156 192Q154 226 140 244M166 192Q170 222 188 240M172 192Q186 212 222 218M118 219L102 236M206 215L222 234', 3.6, 'brown')
        .p('M160 6C196 2 222 22 220 46C250 54 256 92 230 106C224 132 190 136 176 124C160 134 142 132 134 122C108 130 86 116 88 98C60 86 66 50 98 46C100 20 128 4 160 6Z', 'leaf')
        .p('M144 192Q152 160 148 116L116 84 122 80 152 104 154 60H162L166 98 200 70 204 76 174 114Q168 158 178 192Z', 'brown').l('M158 130V180M166 140V176', 1);
      [[104, 66], [128, 40], [184, 34], [212, 62], [224, 88], [110, 104], [196, 110], [140, 72]].forEach(([x, y], i) => k.at(x, y, i * 40, m => m.p('M0-8Q7 0 0 8Q-7 0 0-8Z', 'darkgreen')));
    },
    parts: { krone: [80, 70, 'Krone'], blatt: [224, 88, 'Blatt'], ast: [188, 82, 'Ast'], stamm: [162, 156, 'Stamm'], rinde: [150, 176, 'Rinde'], wurzel: [204, 215, 'Wurzel'] }
  },
  tulpe: {
    label: 'Tulpe (Frühblüher mit Zwiebel)', for: ['sachunterricht', 'bio', 'deutsch', 'englisch'], box: [40, 0, 240, 256],
    draw: k => {
      k.r(50, 158, 220, 94, 'brown').l('M50 158H270', 2).t('M160 190V64', 6, 'leaf')
        .p('M156 168C128 150 108 110 112 66C136 84 156 124 158 168ZM164 168C196 156 220 124 222 88C194 98 168 130 164 168Z', 'leaf').l('M156 166Q132 120 114 70M165 166Q190 120 220 92', 1)
        .p('M160 76C138 76 130 56 136 20L150 36 160 12 170 36 184 20C190 56 182 76 160 76Z', 'red').l('M150 36Q146 58 154 74M170 36Q174 58 166 74', 1.2)
        .l('M148 232Q144 242 136 248M156 234V250M164 234V250M172 232Q176 242 184 248', 2, 'cream').p('M160 176C166 188 190 194 190 214C190 230 176 236 160 236S130 230 130 214C130 194 154 188 160 176Z', 'tan').l('M160 178Q142 204 150 234M160 178Q178 204 170 234M160 178V234', 1)
        .p('M194 204C198 210 208 214 208 224C208 232 202 235 195 235S184 232 186 224Q192 214 194 204Z', 'sand');
    },
    parts: { bluete: [146, 56, 'Blüte'], stiel: [160, 100, 'Stängel'], blatt: [202, 112, 'Blatt'], zwiebel: [140, 212, 'Zwiebel'], tochterzwiebel: [200, 224, 'Tochterzwiebel'], wurzeln: [140, 244, 'Wurzeln'] }
  },
  koerper: {
    label: 'Körperteile', for: ['sachunterricht', 'englisch', 'franzoesisch', 'spanisch', 'deutsch', 'sport', 'bio'], box: [40, 0, 240, 258],
    draw: k => {
      k.t('M126 92Q104 112 92 148', 15, 'peach').t('M194 92Q216 112 228 148', 15, 'peach').c(90, 154, 9, 'peach').c(230, 154, 9, 'peach')
        .t('M146 170V234', 18, 'peach').t('M174 170V234', 18, 'peach').p('M136 234h20v12h-32q0-10 12-12zM184 234h-20v12h32q0-10-12-12z', 'navy')
        .r(151, 62, 18, 20, 'peach').p('M124 82Q160 72 196 82L206 108 192 116 190 150H130L128 116 114 108Z', 'yellow').p('M130 150H190L194 196H164L160 172 156 196H126Z', 'blue')
        .e(127, 42, 6, 9, 'peach').e(193, 42, 6, 9, 'peach').c(160, 40, 32, 'peach').p('M128 40C122 12 146 2 162 4C186 4 200 20 192 42C188 30 180 24 168 22C156 30 138 28 128 40Z', 'brown')
        .c(149, 41, 2.8, 'ink').c(171, 41, 2.8, 'ink').l('M160 44l-3 8h5', 1.3).p('M150 58q10 9 20 0q-10 3-20 0z', 'red').l('M146 212q-3 3-6 0M180 212q-3 3-6 0', 1.2);
    },
    parts: { kopf: [160, 24, 'Kopf'], haare: [134, 20, 'Haare'], auge: [171, 41, 'Auge'], ohr: [194, 42, 'Ohr'], nase: [158, 50, 'Nase'], mund: [158, 61, 'Mund'], hals: [160, 74, 'Hals'], schulter: [126, 88, 'Schulter'], arm: [212, 120, 'Arm'], hand: [92, 156, 'Hand'], bauch: [160, 134, 'Bauch'], bein: [174, 204, 'Bein'], knie: [143, 211, 'Knie'], fuss: [184, 241, 'Fuß'] }
  }
};

/* In die vorhandene Bibliothek einhängen (figures-subjects.js zeichnet und beschriftet) */
Object.entries(SK_LIBRARY).forEach(([key, t]) => {
  FIG_SKETCHES[key] = { label: t.label, box: t.box, for: t.for, draw: g => t.draw(skPen(g)), parts: Object.fromEntries(Object.entries(t.parts).map(([k, [x, y, name]]) => [k, { x, y, name }])) };
});


/* Die sieben älteren Vorlagen (figures-subjects.js) gehören alle zur Biologie */
Object.values(FIG_SKETCHES).forEach(t => { if (!t.for) t.for = ['bio']; });

/* Fachbereiche für den KI-Auftrag; null = Fach unbekannt, alles anbieten. NaWi und Sachunterricht decken mehrere Bereiche ab. */
function skSubjectKeys(subject, course) {
  const text = course ? `${courseProfile(course).subject || ''} ${course.name || ''}` : '';
  if (/nawi|naturwiss|\bnw\b/i.test(text)) return ['bio', 'physik', 'chemie'];
  if (/sachunterr|sachkunde|\bsu\b/i.test(text)) return ['sachunterricht'];
  if (/technik/i.test(text)) return ['technik', 'physik'];
  if (/gesellschaftslehre|\bgl\b/i.test(text)) return ['erdkunde'];
  return !subject || subject === 'allgemein' ? null : [subject];
}
function skTemplatesFor(subject, course) {
  const keys = skSubjectKeys(subject, course);
  return Object.entries(FIG_SKETCHES).filter(([, t]) => !keys || t.for.some(f => keys.includes(f)));
}

function skPromptText(subject, course) {
  const list = skTemplatesFor(subject, course);
  if (!list.length) return '';
  return `kind "sketch" (fertig gezeichnete, fachlich geprüfte Vorlage mit Beschriftung; hat Vorrang vor "freesketch" und "diagram", sobald eine Vorlage zum Thema passt): {"template":"${list[0][0]}","labels":[{"part":"${Object.keys(list[0][1].parts)[0]}","text":"optional eigene Beschriftung, z. B. in der Fremdsprache","blank":true|false,"mark":"optional Nummer"}]}
  Ohne "labels" beschriftet die App alle Teile. Mit "labels" erscheinen nur die genannten Teile. Zum Beschriften lassen: "blank":true (die Lösung trägt die App ein); sollen die Begriffe unter dem Bild stehen, schreibe sie als Wortliste in die Aufgabe, genau die leeren. Beziehe dich im Aufgabentext nur auf Teile, die es in der Vorlage gibt.
  Vorlagen und ihre Teile:
${list.map(([k, t]) => `  ${k} (${t.label}): ${Object.keys(t.parts).join(', ')}`).join('\n')}`;
}
FIGURE_PROMPT_PARTS.push(skPromptText);

/* Bearbeiten-Dialog: Auswahlliste der Vorlagen */
function skTemplateOptions(value) {
  const cur = figStr(value).toLowerCase();
  if (!FIG_SKETCHES[cur]) return null;
  return Object.entries(FIG_SKETCHES).map(([k, t]) => `<option value="${escapeHtml(k)}"${k === cur ? ' selected' : ''}>${escapeHtml(t.label)}</option>`).join('');
}
