/* =========================================================
   GEZEICHNETE SZENEN: Stadtplan (town) und Raum (room)
   Die KI nennt nur, was wo ist (Orte im Raster, „cat under table"). Aussehen, Platz und Wege kommen aus der App:
   Wegbeschreibungen werden aus dem Plan berechnet und können deshalb nicht falsch sein.
   Alle Zeichnungen sind fester App-Code, Texte der KI gehen nur über textContent.
   Farben: Klassen sa-… (style.css), farbig bzw. Graustufen je nach .ws-color.
   ========================================================= */

/* ---------- Zeichenstift ---------- */

function saPen(g) {
  const cls = (c) => 'sa' + (c ? ' ' + String(c).split(' ').map(x => 'sa-' + x).join(' ') : '');
  const pen = {
    g,
    r: (x, y, w, h, c, rx) => (svgEl('rect', { x, y, width: w, height: h, rx, class: cls(c) }, g), pen),
    p: (d, c) => (svgEl('path', { d, class: cls(c || 'none') }, g), pen),
    c: (x, y, r, c) => (svgEl('circle', { cx: x, cy: y, r, class: cls(c) }, g), pen),
    e: (x, y, rx, ry, c) => (svgEl('ellipse', { cx: x, cy: y, rx, ry, class: cls(c) }, g), pen),
    /* n gleiche Rechtecke nebeneinander (Fenster, Säulen) */
    row: (x, y, n, gap, w, h, c) => { for (let i = 0; i < n; i++) pen.r(x + i * gap, y, w, h, c); return pen; },
    shadow: (x, w) => pen.e(x + w / 2, 0, w / 2 + 6, 5, 'shade n')
  };
  return pen;
}

function saTree(parent, x, y, s = 1) {
  saPen(svgEl('g', { transform: `translate(${x} ${y}) scale(${s})` }, parent))
    .e(0, 1, 12, 3.5, 'shade n').r(-2.5, -10, 5, 11, 'brown')
    .p('M0-34c9 0 13 6 12 11 5 3 4 12-4 12H-8c-8 0-9-9-4-12-1-5 3-11 12-11z', 'leaf');
}

/* ---------- Orte im Stadtplan: Ursprung unten links, nach oben negativ ---------- */

const SA_PLACES = {
  museum: { w: 104, d: a => a.r(0, -8, 104, 8, 'sand').r(6, -46, 92, 38, 'cream').row(14, -46, 5, 17.5, 7, 38, 'white').p('M0-46L52-74 104-46Z', 'sand').c(52, -57, 5, 'white') },
  cinema: { w: 100, d: a => a.r(0, -60, 100, 60, 'red').r(10, -53, 80, 19, 'cream').p('M24-50l2 4.5 5 .5-4 3 1.5 5-4.5-3-4.5 3 1.5-5-4-3 5-.5zM76-50l2 4.5 5 .5-4 3 1.5 5-4.5-3-4.5 3 1.5-5-4-3 5-.5z', 'yellow').r(38, -49, 24, 11, 'ink', 2).p('M44-49v11M56-49v11', 'whiteline').r(36, -26, 28, 26, 'dark').p('M50-26V0').r(8, -26, 18, 20, 'yellow').r(74, -26, 18, 20, 'yellow') },
  theatre: { w: 100, d: a => a.r(0, -50, 100, 50, 'pink').p('M-4-50Q50-86 104-50Z', 'purple').c(42, -61, 6, 'white').c(56, -60, 6, 'white').p('M39-61q3 4 6 0M53-58q3-3 6 0').r(30, -34, 40, 34, 'dark').p('M30-34h20Q46-14 30-6ZM70-34H50Q54-14 70-6Z', 'red').row(8, -34, 1, 1, 13, 20, 'sky').row(79, -34, 1, 1, 13, 20, 'sky') },
  bank: { w: 96, d: a => a.r(0, -54, 96, 54, 'stone').r(-4, -62, 104, 9, 'grey').row(10, -44, 5, 17, 9, 11, 'sky').r(38, -24, 20, 24, 'slate').e(17, -7, 9, 3.5, 'yellow').e(17, -11, 9, 3.5, 'yellow').e(17, -15, 9, 3.5, 'yellow').r(68, -24, 18, 14, 'white').c(77, -17, 3.5, 'yellow') },
  library: { w: 100, d: a => a.r(0, -52, 100, 52, 'tan').p('M-5-52L12-72H88L105-52Z', 'roof').row(9, -42, 2, 17, 9, 12, 'sky').row(66, -42, 2, 17, 9, 12, 'sky').r(40, -30, 20, 30, 'dark').p('M36-64c5-4 10-3 14 0 4-3 9-4 14 0v9c-5-3-10-3-14 0-4-3-9-3-14 0z', 'white').p('M50-64v9') },
  bookshop: { w: 84, d: a => a.r(0, -54, 84, 54, 'blue').p('M-4-54L42-74 88-54Z', 'navy').r(8, -34, 42, 24, 'cream').r(12, -27, 6, 17, 'red').r(19, -27, 6, 17, 'green').r(26, -27, 6, 17, 'yellow').r(33, -27, 6, 17, 'navy').r(40, -27, 6, 17, 'tan').r(58, -30, 18, 30, 'dark') },
  cafe: { w: 100, d: a => a.r(0, -48, 76, 48, 'peach').r(8, -25, 28, 17, 'sky').r(50, -26, 17, 26, 'roof').p('M-4-30H80L75-45H1Z', 'white').p('M-4-30h17l1-15H1ZM30-30h17l-1-15H31ZM63-30h17l-5-15H62Z', 'red').r(87.5, -16, 3, 16, 'roof').p('M77-16H101').p('M73-27Q89-46 105-27Z', 'red').p('M89-27V-16').p('M84-20h7v4h-6zM91-19q4 0 0 3', 'white') },
  restaurant: { w: 92, d: a => a.r(0, -50, 92, 50, 'cream').p('M-4-50L8-66H84L96-50Z', 'red').row(8, -38, 1, 1, 22, 20, 'sky').row(62, -38, 1, 1, 22, 20, 'sky').r(37, -30, 18, 30, 'dark').c(46, -58, 7, 'white').p('M44-62v8M48-62v8M42.5-62v3h3v-3').r(8, -18, 22, 4, 'leaf').r(62, -18, 22, 4, 'leaf') },
  bakery: { w: 88, d: a => a.r(0, -50, 88, 50, 'yellow').p('M-4-50L44-70 92-50Z', 'tan').r(8, -34, 40, 24, 'white').e(20, -16, 9, 5, 'tan').e(37, -16, 8, 5, 'orange').p('M15-18l3 4M20-19l3 4M33-18l3 4M38-18l3 4').r(60, -30, 18, 30, 'brown').p('M34-58q10-9 20 0q-3 2-5 0q-5-4-10 0q-2 2-5 0z', 'orange') },
  supermarket: { w: 112, d: a => a.r(0, -46, 112, 46, 'green').r(-4, -57, 120, 13, 'darkgreen').r(8, -34, 40, 22, 'sky').r(56, -34, 18, 34, 'white').r(74, -34, 18, 34, 'white').r(10, -12, 36, 10, 'orange').c(18, -14, 4, 'red').c(28, -14, 4, 'leaf').c(38, -14, 4, 'yellow').p('M96-30h4l3 9h9l3-7H101', 'none') },
  shop: { w: 84, d: a => a.r(0, -50, 84, 50, 'teal').r(8, -30, 40, 20, 'sky').r(57, -32, 18, 32, 'dark').p('M-4-34H88L83-48H1Z', 'white').p('M-4-34h18l1-14H1ZM32-34h18l-1-14H33ZM69-34h19l-5-14H68Z', 'orange').p('M20-13v-9h12v9zM23-22q3-5 6 0', 'pink') },
  station: { w: 128, d: a => a.r(0, -44, 128, 44, 'orange').r(48, -68, 32, 68, 'sand').p('M44-68L64-84 84-68Z', 'roof').c(64, -54, 8.5, 'white').p('M64-54V-60M64-54H68').row(7, -34, 2, 18, 10, 12, 'sky').row(92, -34, 2, 18, 10, 12, 'sky').p('M54 0V-22a10 10 0 0 1 20 0V0Z', 'dark') },
  school: { w: 120, d: a => a.r(0, -48, 120, 48, 'peach').p('M36-48V-60L60-76 84-60V-48Z', 'red').c(60, -60, 6.5, 'white').p('M60-60v-4M60-60h3').row(7, -38, 2, 17, 11, 12, 'sky').row(85, -38, 2, 17, 11, 12, 'sky').row(7, -19, 2, 17, 11, 12, 'sky').row(85, -19, 2, 17, 11, 12, 'sky').r(48, -28, 24, 28, 'navy').p('M60-28V0M60-76v-10').p('M60-86h13l-3 4 3 4H60Z', 'yellow') },
  church: { w: 94, d: a => a.r(28, -42, 66, 42, 'cream').p('M24-42L34-60H88L98-42Z', 'roof').r(0, -58, 30, 58, 'cream').p('M-3-58L15-84 33-58Z', 'roof').p('M15-84v-9M11.5-90h7').c(15, -46, 5.5, 'white').p('M8 0V-16a7 7 0 0 1 14 0V0Z', 'dark').p('M42-14V-28a5 5 0 0 1 10 0v14ZM60-14V-28a5 5 0 0 1 10 0v14ZM78-14V-28a5 5 0 0 1 10 0v14Z', 'sky') },
  mosque: { w: 104, d: a => a.r(18, -36, 70, 36, 'cream').p('M28-36a25 25 0 0 1 50 0Z', 'teal').p('M53-61v-7').p('M53-75a4 4 0 1 0 4 5 3 3 0 1 1-4-5z', 'yellow').r(0, -66, 11, 66, 'sand').p('M-2-66L5.5-80 13-66Z', 'teal').r(94, -66, 11, 66, 'sand').p('M92-66L99.5-80 107-66Z', 'teal').p('M44 0V-16q9-12 18 0V0Z', 'dark').p('M26-10V-20q5-8 10 0v10ZM70-10V-20q5-8 10 0v10Z', 'sky') },
  synagogue: { w: 92, d: a => a.r(0, -46, 92, 46, 'sand').p('M22-46V-58L46-76 70-58V-46Z', 'cream').p('M46-69l5.5 9.5h-11zM46-56.5l5.5-9.5h-11z', 'blue').p('M36 0V-20a10 10 0 0 1 20 0V0Z', 'dark').p('M10-12V-28a6 6 0 0 1 12 0v16ZM70-12V-28a6 6 0 0 1 12 0v16Z', 'sky') },
  hospital: { w: 112, d: a => a.r(0, -48, 112, 48, 'white').r(34, -70, 44, 70, 'white').r(46, -66, 20, 20, 'red').p('M53.5-63h5v4.5h4.5v5h-4.5v4.5h-5v-4.5h-4.5v-5h4.5z', 'white n').row(6, -40, 2, 14, 9, 11, 'sky').row(84, -40, 2, 14, 9, 11, 'sky').row(6, -20, 2, 14, 9, 11, 'sky').row(84, -20, 2, 14, 9, 11, 'sky').r(45, -26, 22, 26, 'slate').p('M56-26V0').r(40, -33, 32, 7, 'red') },
  pharmacy: { w: 84, d: a => a.r(0, -50, 84, 50, 'white').r(-4, -60, 92, 12, 'green').r(8, -34, 40, 22, 'sky').r(58, -32, 18, 32, 'slate').c(28, -23, 9, 'white').p('M25.5-29.5h5v4h4v5h-4v4h-5v-4h-4v-5h4z', 'red n') },
  police: { w: 100, d: a => a.r(0, -54, 100, 54, 'blue').r(-4, -62, 108, 9, 'navy').p('M50-51l9 3q0 10-9 15-9-5-9-15z', 'yellow').row(8, -40, 2, 15, 9, 12, 'sky').row(68, -40, 2, 15, 9, 12, 'sky').r(40, -28, 20, 28, 'navy').r(44, -68, 12, 6, 'sky', 2).row(8, -20, 2, 15, 9, 12, 'sky').row(68, -20, 2, 15, 9, 12, 'sky') },
  fire: { w: 108, d: a => a.r(0, -50, 108, 50, 'red').r(-4, -58, 116, 9, 'dark').r(8, -32, 38, 32, 'white').r(52, -32, 38, 32, 'white').p('M8-24h38M8-16h38M8-8h38M52-24h38M52-16h38M52-8h38').p('M54-36q-7-4-3-11 1 3 3 2 0-5 4-7-1 5 2 7 3 6-3 9z', 'yellow').r(95, -26, 9, 26, 'dark') },
  post: { w: 92, d: a => a.r(0, -50, 92, 50, 'yellow').r(-4, -59, 100, 10, 'orange').r(30, -44, 32, 19, 'white').p('M30-44l16 11 16-11').row(8, -40, 1, 1, 14, 15, 'sky').row(70, -40, 1, 1, 14, 15, 'sky').r(36, -21, 20, 21, 'dark').r(70, -16, 12, 16, 'red').p('M73-12h6') },
  townhall: { w: 116, d: a => a.r(0, -46, 116, 46, 'sand').p('M-4-46L10-60H106L120-46Z', 'roof').r(44, -66, 28, 66, 'cream').p('M40-66L58-86 76-66Z', 'roof').c(58, -54, 7, 'white').p('M58-54v-4M58-54h3').row(8, -36, 2, 16, 9, 13, 'sky').row(83, -36, 2, 16, 9, 13, 'sky').row(8, -17, 2, 16, 9, 11, 'sky').row(83, -17, 2, 16, 9, 11, 'sky').p('M50 0V-20a8 8 0 0 1 16 0V0Z', 'dark') },
  hotel: { w: 84, d: a => a.r(0, -74, 84, 74, 'purple').r(-4, -81, 92, 8, 'dark').row(8, -64, 4, 19, 11, 12, 'yellow').row(8, -45, 4, 19, 11, 12, 'sky').r(28, -24, 28, 24, 'dark').p('M24-24h36l-4-8H28Z', 'red').p('M42-24V0').r(6, -22, 14, 14, 'sky').r(64, -22, 14, 14, 'sky') },
  house: { w: 72, d: a => a.r(50, -62, 9, 18, 'dark').r(0, -40, 72, 40, 'cream').p('M-6-40L36-70 78-40Z', 'red').r(9, -30, 15, 14, 'sky').p('M16.5-30v14M9-23h15').r(42, -27, 16, 27, 'brown').c(54, -13, 1.3, 'yellow') },
  flats: { w: 78, d: a => a.r(0, -80, 78, 80, 'stone').r(-3, -85, 84, 6, 'slate').row(8, -72, 4, 17, 10, 11, 'sky').row(8, -54, 4, 17, 10, 11, 'sky').row(8, -36, 4, 17, 10, 11, 'sky').r(30, -20, 18, 20, 'dark') },
  castle: { w: 116, d: a => a.r(16, -44, 84, 44, 'stone').p('M16-44v-7h9v7h9v-7h9v7h10v-7h10v7h10v-7h9v7h9v-7h9v7', 'stone').r(0, -62, 24, 62, 'grey').p('M-3-62L12-84 27-62Z', 'roof').r(92, -62, 24, 62, 'grey').p('M89-62L104-84 119-62Z', 'roof').p('M46 0V-20a12 12 0 0 1 24 0V0Z', 'dark').r(9, -46, 6, 11, 'ink').r(101, -46, 6, 11, 'ink') },
  stadium: { w: 124, d: a => a.p('M0-12Q0-46 62-46T124-12V0H0Z', 'stone').e(62, -32, 50, 12, 'grey').e(62, -31, 38, 8, 'leaf').p('M62-39v16').r(54, -16, 16, 16, 'dark').p('M14-40v-22M110-40v-22').r(8, -68, 12, 8, 'yellow').r(104, -68, 12, 8, 'yellow') },
  pool: { w: 112, d: a => a.r(0, -50, 112, 50, 'teal').p('M-4-50Q56-76 116-50Z', 'sky').r(8, -36, 66, 24, 'white').p('M8-20q8-6 16 0t16 0 16 0 18 0V-12H8Z', 'water').c(34, -26, 4, 'peach').p('M38-23l10 2').r(84, -30, 18, 30, 'navy') },
  sports: { w: 112, d: a => a.r(0, -44, 112, 44, 'orange').p('M-4-44Q56-74 116-44Z', 'grey').row(8, -34, 4, 16, 11, 11, 'sky').r(84, -28, 20, 28, 'dark').c(56, -52, 7, 'white').p('M49-52h14M56-59v14') },
  factory: { w: 116, d: a => a.r(88, -76, 13, 46, 'red').p('M94-80q-8-8 2-10 10-4 8-10', 'none').p('M0 0V-40L22-54V-40L44-54V-40L66-54V-40H116V0Z', 'grey').row(8, -28, 4, 18, 12, 12, 'yellow').r(86, -26, 20, 26, 'dark') },
  farm: { w: 108, d: a => a.r(0, -38, 76, 38, 'red').p('M-4-38L10-58H66L80-38Z', 'dark').r(26, -28, 24, 28, 'white').p('M26-28L50 0M50-28L26 0').r(84, -60, 22, 60, 'grey').p('M84-60a11 11 0 0 1 22 0Z', 'slate') },
  petrol: { w: 104, d: a => a.r(0, -56, 104, 12, 'red').r(8, -44, 6, 44, 'grey').r(90, -44, 6, 44, 'grey').r(28, -30, 16, 30, 'yellow').r(31, -26, 10, 8, 'sky').p('M44-24q7 0 6 10v6').r(58, -30, 16, 30, 'yellow').r(61, -26, 10, 8, 'sky').p('M74-24q7 0 6 10v6') },
  busstop: { w: 84, d: a => a.r(0, -44, 62, 6, 'green').r(4, -38, 4, 38, 'grey').r(54, -38, 4, 38, 'grey').r(8, -36, 46, 24, 'sky').r(12, -12, 38, 4, 'brown').p('M16-8V0M46-8V0').r(74, -50, 3, 50, 'grey').c(75.5, -56, 10, 'yellow').r(70, -61, 11, 8, 'green', 2).c(73, -52, 1.6, 'ink').c(78, -52, 1.6, 'ink') },
  monument: { w: 60, d: a => a.r(4, -8, 52, 8, 'stone').r(12, -26, 36, 18, 'grey').p('M24-26q-2-20 6-22 8 2 6 22Z', 'teal').c(30, -54, 6, 'teal').p('M35-44l9-9', 'none') },
  fountain: { w: 76, d: a => a.e(38, -7, 38, 10, 'stone').e(38, -9, 31, 7, 'water').r(34, -32, 8, 24, 'stone').e(38, -33, 15, 4, 'water').p('M38-36q-2-14-16-9M38-36q2-14 16-9M38-37v-13', 'waterline') },
  market: { w: 112, d: a => a.r(4, -20, 46, 20, 'brown').p('M0-34h54l-5-13H5Z', 'white').p('M0-34h14l2-13H5ZM27-34h13l-2-13H27Z', 'red').p('M5-34v14M49-34v14').c(13, -23, 4, 'orange').c(23, -23, 4, 'leaf').c(33, -23, 4, 'red').c(42, -23, 4, 'yellow').r(62, -20, 46, 20, 'brown').p('M58-34h54l-5-13H63Z', 'white').p('M58-34h14l2-13H63ZM85-34h13l-2-13H85Z', 'blue').p('M63-34v14M107-34v14').p('M68-20h10v-8H68ZM82-20h8v-6h-8Z', 'yellow').c(98, -24, 4, 'pink') },
  /* Flächen: füllen ihren Platz, Ursprung oben links */
  park: { area: (a, w, h) => { a.r(0, 0, w, h, 'park', 10); saPond(a, w / 2, h * 0.52, Math.min(46, w * 0.24), h * 0.2); a.p(`M${w / 2 - 6} ${h * 0.5}c8 4 18 3 20-4h-5c-2-8-9-7-9-1-4-1-7 1-6 5z`, 'white'); (w < 130 ? [[14, 0.46, 0.7], [w - 14, 0.95, 0.7]] : [[18, 0.48, 1], [w - 20, 0.46, 1], [26, 0.92, 0.8], [w - 26, 0.92, 0.85]]).forEach(([x, y, s]) => saTree(a.g, x, h * y, s)); } },
  lake: { area: (a, w, h) => { saPond(a, w / 2, h * 0.5, w * 0.42, h * 0.38); a.p(`M${w / 2 - 16} ${h * 0.56}h32l-6 8h-20zM${w / 2} ${h * 0.56}V${h * 0.2}l14 ${h * 0.3}H${w / 2}`, 'white'); saTree(a.g, 14, h * 0.96, 0.75); } },
  playground: { area: (a, w, h) => { a.r(0, 0, w, h, 'sand', 10); a = saFit(a, w, h * 0.82, 132); const m = 0, b = 0; a.p(`M${m - 62} ${b}l8-38h34l8 38M${m - 46} ${b - 38}v26M${m - 30} ${b - 38}v26M${m - 51} ${b - 12}h10M${m - 35} ${b - 12}h10`, 'none').p(`M${m + 14} ${b}v-40h12v40`, 'none').p(`M${m + 26} ${b - 40}q12 4 18 24t18 16h-10q-14-2-20-18t-6-14z`, 'red').r(m + 10, b - 44, 20, 5, 'yellow'); } },
  parking: { area: (a, w, h) => { a.r(0, 0, w, h, 'grey', 6); const n = Math.max(2, Math.floor((w - 50) / 34)); a.r(10, 10, 26, 26, 'blue', 4).p('M19 31V15h5a4.5 4.5 0 0 1 0 9h-5', 'whiteline'); for (let i = 0; i <= n; i++) a.p(`M${44 + i * 34} 10v${h * 0.42}`, 'whiteline'); for (let i = 0; i < n; i += 2) a.r(50 + i * 34, 16, 22, h * 0.34, ['red', 'yellow', 'teal'][i / 2 % 3], 6).r(53 + i * 34, 23, 16, 8, 'sky', 2); } },
  zoo: { area: (a, w, h) => { a.r(0, 0, w, h, 'park', 10); const trees = a.g; a = saFit(a, w, h * 0.86, 150); const m = 0, b = 0; a.p(`M${m - 48} ${b}v-20h-4v-28l-9-3 2-6 14 1v22l26 10v24h-5v-16h-16v16z`, 'yellow').c(m - 48, b - 42, 2, 'brown').c(m - 44, b - 20, 2.4, 'brown').c(m - 32, b - 20, 2.4, 'brown'); a.p(`M${m + 4} ${b}v-18q0-16 20-16 22 0 22 16v18h-8v-10h-18v10zM${m + 46} ${b - 26}q10 0 8 20h-4q0-12-6-12`, 'grey').c(m + 41, b - 24, 1.5, 'ink'); if (w > 170) { saTree(trees, 16, h * 0.9, 0.8); saTree(trees, w - 14, h * 0.9, 0.8); } } }
};

/* Zeichenstift mit Ursprung unten Mitte, verkleinert, wenn der Platz schmaler ist als need */
function saFit(a, w, base, need) {
  return saPen(svgEl('g', { transform: `translate(${w / 2} ${base}) scale(${Math.min(1, (w - 8) / need)})` }, a.g));
}

function saPond(a, x, y, rx, ry) {
  a.p(`M${x - rx} ${y}c${-rx * 0.05} ${-ry * 1.3} ${rx * 0.9} ${-ry * 1.3} ${rx * 1.2} ${-ry * 0.9}s${rx * 1.1} ${ry} ${rx * 0.7} ${ry * 1.5}s${-rx * 1.8} ${ry * 0.9} ${-rx * 1.9} ${-ry * 0.6}z`, 'water');
}

/* Andere Namen (deutsch, englisch, französisch, spanisch) → Typ */
const SA_PLACE_ALIASES = {
  kino: 'cinema', theater: 'theatre', bibliothek: 'library', buecherei: 'library', bibliotheque: 'library', biblioteca: 'library', buchladen: 'bookshop', buchhandlung: 'bookshop', bookstore: 'bookshop', librairie: 'bookshop', libreria: 'bookshop',
  coffeeshop: 'cafe', cafeteria: 'cafe', pub: 'restaurant', snackbar: 'restaurant', imbiss: 'restaurant', restaurante: 'restaurant', baeckerei: 'bakery', boulangerie: 'bakery', panaderia: 'bakery', supermarkt: 'supermarket', supermarche: 'supermarket', supermercado: 'supermarket',
  laden: 'shop', geschaeft: 'shop', store: 'shop', clothesshop: 'shop', toyshop: 'shop', magasin: 'shop', tienda: 'shop', shoppingcentre: 'supermarket', mall: 'supermarket', bahnhof: 'station', trainstation: 'station', gare: 'station', estacion: 'station', undergroundstation: 'station', schule: 'school', ecole: 'school', escuela: 'school', university: 'school', kirche: 'church', cathedral: 'church', eglise: 'church', iglesia: 'church',
  moschee: 'mosque', synagoge: 'synagogue', krankenhaus: 'hospital', hopital: 'hospital', doctor: 'hospital', apotheke: 'pharmacy', chemist: 'pharmacy', pharmacie: 'pharmacy', farmacia: 'pharmacy', polizei: 'police', policestation: 'police', commissariat: 'police', feuerwehr: 'fire', firestation: 'fire', postoffice: 'post', laposte: 'post', poste: 'post', correos: 'post', rathaus: 'townhall', cityhall: 'townhall', mairie: 'townhall', ayuntamiento: 'townhall',
  haus: 'house', home: 'house', maison: 'house', casa: 'house', wohnhaus: 'flats', hochhaus: 'flats', office: 'flats', schloss: 'castle', burg: 'castle', palace: 'castle', tower: 'castle', chateau: 'castle', castillo: 'castle', stadion: 'stadium', stade: 'stadium', schwimmbad: 'pool', hallenbad: 'pool', swimmingpool: 'pool', piscine: 'pool', piscina: 'pool', sporthalle: 'sports', turnhalle: 'sports', gym: 'sports', sportscentre: 'sports', fabrik: 'factory', bauernhof: 'farm', tankstelle: 'petrol', petrolstation: 'petrol', gasstation: 'petrol',
  bushaltestelle: 'busstop', haltestelle: 'busstop', denkmal: 'monument', statue: 'monument', brunnen: 'fountain', markt: 'market', marktplatz: 'market', marche: 'market', mercado: 'market', see: 'lake', teich: 'lake', pond: 'lake', spielplatz: 'playground', parkplatz: 'parking', carpark: 'parking', parc: 'park', parque: 'park', garden: 'park', tierpark: 'zoo'
};

function saKey(v) {
  return figStr(v).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').normalize('NFD').replace(/[^a-z]/g, '');
}

function saPlaceType(p) {
  for (const k of [saKey(p.type), saKey(p.name)]) {
    if (Object.hasOwn(SA_PLACES, k)) return k;
    if (Object.hasOwn(SA_PLACE_ALIASES, k)) return SA_PLACE_ALIASES[k];
  }
  return 'house';
}

/* Schild mit Text, als Lücke oder mit Nummer. width = verfügbarer Platz, y = Mitte */
function saPill(parent, x, y, text, { blank = false, mark = '', width = 200, cls = '' } = {}) {
  const numW = mark ? figTextWidth(mark, 12.5) + 12 : 0;
  const room = width - 18 - numW;
  const fit = (lines) => Math.min(12.5, 12.5 * room / Math.max(...lines.map(l => figTextWidth(l, 12.5))));
  // passt der Name nicht gut in eine Zeile, in zwei Zeilen umbrechen
  let lines = [String(text)];
  if (fit(lines) < 10.5) {
    const two = figWrap(text, figTextWidth(text, 12.5) * 0.62, 12.5);
    if (two.length === 2) lines = two;
  }
  const size = Math.max(7.5, lines.length > 1 ? Math.min(11, fit(lines)) : fit(lines));
  const textW = Math.max(...lines.map(l => figTextWidth(l, size)));
  const w = Math.min(width, (blank ? Math.max(96, textW + 24) : textW + 18) + numW);
  const h = lines.length > 1 ? 30 : blank ? 24 : 20;
  const g = svgEl('g', { class: 'sa-pill-g ' + cls }, parent);
  svgEl('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: Math.min(12, h / 2), class: 'sa sa-white' }, g);
  if (mark) {
    svgEl('circle', { cx: x - w / 2 + 11, cy: y, r: 8, class: 'sa-num' }, g);
    svgText(g, x - w / 2 + 11, y + 4, mark, { anchor: 'middle', size: 11.5, weight: 700, cls: 'sa-num-t' });
  }
  const tg = svgEl('g', { class: blank ? 'fig-sol' : undefined }, g);
  lines.forEach((l, i) => svgText(tg, x + numW / 2, y + size * 0.35 + (i - (lines.length - 1) / 2) * size * 1.15, l, { anchor: 'middle', size, weight: 700, cls: blank ? 'fig-sol-text' : '' }));
  return w;
}

/* ---------- Stadtplan ---------- */

const TOWN_ROAD = 34, TOWN_CELL_H = 128;

/* Rohdaten → geprüftes Modell mit Koordinaten (auch Grundlage der Wegberechnung) */
function townModel(spec) {
  const asPlace = (p) => typeof p === 'string' ? { name: p } : (p && typeof p === 'object' && !Array.isArray(p) ? p : null);
  const rows = figArr(spec.rows).slice(0, 4).map(row => figArr(row).slice(0, 4).map(cell => {
    const list = (Array.isArray(cell) ? cell : cell && Array.isArray(cell.places) ? cell.places : [cell]).map(asPlace).filter(p => p && (p.name || p.type));
    return list.map(p => ({ type: saPlaceType(p), name: figStr(p.name) || figStr(p.type), blank: !!p.blank, mark: figStr(p.mark).slice(0, 3) }));
  }));
  const R = rows.length, C = Math.max(0, ...rows.map(r => r.length));
  if (R < 2 || C < 2) throw new Error('Ein Stadtplan braucht mindestens 2 Reihen und 2 Spalten');
  const warn = [];
  const maxPer = C === 2 ? 3 : C === 3 ? 2 : 1;
  const street = (v) => typeof v === 'string' ? { name: v, blank: false } : { name: figStr(v?.name), blank: !!v?.blank };
  const across = Array.from({ length: R - 1 }, (_, i) => street(figArr(spec.streetsAcross)[i]));
  const down = Array.from({ length: C - 1 }, (_, i) => street(figArr(spec.streetsDown)[i]));
  const cellW = (FIG_W - TOWN_ROAD * (C - 1)) / C;
  const vx = down.map((_, i) => (i + 1) * cellW + i * TOWN_ROAD + TOWN_ROAD / 2);
  const hy = across.map((_, j) => (j + 1) * TOWN_CELL_H + j * TOWN_ROAD + TOWN_ROAD / 2);
  const places = [];
  rows.forEach((row, r) => row.forEach((cell, c) => {
    if (cell.length > maxPer) warn.push(`zu viele Orte in einem Feld (höchstens ${maxPer})`);
    cell.slice(0, maxPer).forEach((p, k, list) => {
      const slot = cellW / list.length;
      places.push({ ...p, r, c, slot, x0: c * (cellW + TOWN_ROAD) + k * slot, x: c * (cellW + TOWN_ROAD) + (k + 0.5) * slot, y0: r * (TOWN_CELL_H + TOWN_ROAD), street: Math.min(r, R - 2) });
    });
  }));
  return { rows, R, C, across, down, cellW, vx, hy, places, warn, W: FIG_W, H: R * TOWN_CELL_H + (R - 1) * TOWN_ROAD };
}

function townFind(m, name) {
  const key = saKey(name);
  return key ? m.places.find(p => saKey(p.name) === key) || m.places.find(p => p.type === (SA_PLACE_ALIASES[key] || key)) : null;
}

/* Im Bearbeiten-Dialog umbenannt: Wege und Startpunkt zeigen weiter auf denselben Ort bzw. dieselbe Straße */
function townKeepLinks(before, after) {
  const names = (s) => [s.rows, s.streetsAcross, s.streetsDown].flatMap(l => figArr(l).flat(2)).map(x => figStr(typeof x === 'string' ? x : x?.name));
  const a = names(before || {}), b = names(after || {});
  if (a.length !== b.length) return;
  const fix = (obj, key) => {
    const i = obj && typeof obj[key] === 'string' ? a.findIndex(n => n && saKey(n) === saKey(obj[key])) : -1;
    if (i >= 0 && a[i] !== b[i]) obj[key] = b[i];
  };
  fix(after.start, 'street'); fix(after.start, 'place');
  figArr(after.routes).forEach(r => { fix(r, 'to'); fix(r, 'from'); });
}

/* Startpunkt: Straßenende am Rand (Straße + Seite) oder ein Ort */
function townStart(m, raw) {
  if (!raw) return null;
  const s = typeof raw === 'string' ? { place: raw } : raw;
  const place = townFind(m, s.place);
  if (place) return { place, label: figStr(s.label) };
  const key = saKey(s.street);
  const side = { bottom: 'bottom', unten: 'bottom', south: 'bottom', top: 'top', oben: 'top', north: 'top', left: 'left', links: 'left', west: 'left', right: 'right', rechts: 'right', east: 'right' }[saKey(s.side)];
  let i = key ? m.down.findIndex(d => saKey(d.name) === key) : -1;
  if (i >= 0) return { v: i, side: side === 'top' ? 'top' : 'bottom', label: figStr(s.label) };
  i = key ? m.across.findIndex(d => saKey(d.name) === key) : -1;
  if (i >= 0) return { h: i, side: side === 'right' ? 'right' : 'left', label: figStr(s.label) };
  m.warn.push('Startpunkt liegt an keiner Straße des Plans');
  return null;
}

/* Kürzester Weg entlang der Straßen. Liefert Punkte und Schritte (für Text in jeder Sprache) */
function townRoute(m, start, to) {
  const steps = [], pts = [];
  const j1 = to.street;
  const turn = (a, b) => (a[0] * b[1] - a[1] * b[0]) > 0 ? 'right' : 'left';   // y zeigt nach unten
  let x, y, dir, sx;                 // sx = x, ab dem auf der Zielstraße gezählt wird
  if (start.place) {
    const p = start.place;
    const j0 = p.street;
    x = p.x; y = m.hy[j0];
    const out = [0, p.r <= j0 ? 1 : -1];
    pts.push([x, y - out[1] * (TOWN_ROAD / 2 + 4)], [x, y]);
    if (j0 === j1) {
      dir = [Math.sign(to.x - x) || 1, 0];
      steps.push({ do: 'leave', side: turn(out, dir), street: m.across[j0] });
      if (to.x === x) return { pts: [...pts, [x, y + (to.r <= j1 ? -1 : 1) * (TOWN_ROAD / 2 + 4)]], steps: [{ do: 'opposite' }] };
    } else {
      const i = m.vx.reduce((best, v, k) => Math.abs(v - x) + Math.abs(to.x - v) < Math.abs(m.vx[best] - x) + Math.abs(to.x - m.vx[best]) - 0.5 ? k : best, 0);
      dir = [Math.sign(m.vx[i] - x), 0];
      steps.push({ do: 'leave', side: turn(out, dir), street: m.across[j0] });
      const n = m.vx.filter(v => (v - x) * dir[0] > 0 && (m.vx[i] - v) * dir[0] >= 0).length;
      const d2 = [0, Math.sign(j1 - j0)];
      steps.push({ do: 'turn', n, side: turn(dir, d2), street: m.down[i] });
      pts.push([m.vx[i], y]);
      x = m.vx[i]; dir = d2;
      const d3 = [Math.sign(to.x - x), 0];
      steps.push({ do: 'turn', n: Math.abs(j1 - j0), side: turn(dir, d3), street: m.across[j1] });
      y = m.hy[j1]; pts.push([x, y]); dir = d3;
    }
  } else if (start.v !== undefined) {
    const up = start.side === 'bottom';
    x = m.vx[start.v]; dir = [0, up ? -1 : 1];
    pts.push([x, up ? m.H + 6 : -6]);
    steps.push({ do: 'straight', street: m.down[start.v] });
    const d2 = [Math.sign(to.x - x), 0];
    steps.push({ do: 'turn', n: up ? m.hy.length - j1 : j1 + 1, side: turn(dir, d2), street: m.across[j1] });
    y = m.hy[j1]; pts.push([x, y]); dir = d2;
  } else {
    const right = start.side === 'left';
    x = right ? 8 : m.W - 8; y = m.hy[start.h]; dir = [right ? 1 : -1, 0];
    pts.push([x, y]);
    steps.push({ do: 'straight', street: m.across[start.h] });
    if (start.h !== j1) {
      const order = m.vx.map((_, k) => k);
      if (!right) order.reverse();
      const cost = (k) => Math.abs(m.vx[k] - x) + Math.abs(to.x - m.vx[k]);
      const i = order.reduce((best, k) => cost(k) < cost(best) - 0.5 ? k : best, order[0]);
      const d2 = [0, Math.sign(j1 - start.h)];
      steps.push({ do: 'turn', n: order.indexOf(i) + 1, side: turn(dir, d2), street: m.down[i] });
      pts.push([m.vx[i], y]); x = m.vx[i];
      const d3 = [Math.sign(to.x - x), 0];
      steps.push({ do: 'turn', n: Math.abs(j1 - start.h), side: turn(d2, d3), street: m.across[j1] });
      y = m.hy[j1]; pts.push([x, y]); dir = d3;
    }
  }
  sx = x;
  const above = to.r <= j1;
  const row = above ? j1 : j1 + 1;
  const passed = m.places.filter(p => p.r === row && (p.x - sx) * dir[0] > 0.5 && (to.x - p.x) * dir[0] >= 0);
  steps.push({ do: 'arrive', n: passed.length, side: turn(dir, [0, above ? -1 : 1]) });
  pts.push([to.x, y], [to.x, y + (above ? -1 : 1) * (TOWN_ROAD / 2 - 4)]);
  return { pts, steps };
}

const TOWN_TEXT = {
  de: {
    ord: ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte'], side: { left: 'links', right: 'rechts' }, way: 'Weg', goal: 'Ziel', start: 'Start',
    straight: s => `Geh geradeaus${s ? ` (${s})` : ''}.`, leave: (d, s) => `Geh aus dem Haus und dann nach ${d}${s ? ` (${s})` : ''}.`, turn: (o, d, s) => `Nimm die ${o} Straße ${d}${s ? ` (${s})` : ''}.`,
    arrive: (o, d) => `Dein Ziel ist der ${o} Ort auf der ${d === 'links' ? 'linken' : 'rechten'} Seite.`, opposite: 'Dein Ziel ist direkt gegenüber.'
  },
  en: {
    ord: ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'], side: { left: 'left', right: 'right' }, way: 'Route', goal: 'Destination', start: 'Start',
    straight: s => `Go straight on${s ? ` along ${s}` : ''}.`, leave: (d, s) => `Come out of the building and turn ${d}${s ? ` into ${s}` : ''}.`, turn: (o, d, s) => `Take the ${o} street on the ${d}${s ? ` (${s})` : ''}.`,
    arrive: (o, d) => `It is the ${o} place on the ${d}.`, opposite: 'It is just across the street.'
  },
  fr: {
    ord: ['première', 'deuxième', 'troisième', 'quatrième', 'cinquième', 'sixième', 'septième', 'huitième'], side: { left: 'à gauche', right: 'à droite' }, way: 'Chemin', goal: 'Destination', start: 'Départ',
    straight: s => `Va tout droit${s ? ` (${s})` : ''}.`, leave: (d, s) => `Sors du bâtiment et tourne ${d}${s ? ` (${s})` : ''}.`, turn: (o, d, s) => `Prends la ${o} rue ${d}${s ? ` (${s})` : ''}.`,
    arrive: (o, d) => `C’est le ${o === 'première' ? 'premier' : o} lieu ${d}.`, opposite: 'C’est juste en face.'
  },
  es: {
    ord: ['primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava'], side: { left: 'a la izquierda', right: 'a la derecha' }, way: 'Camino', goal: 'Destino', start: 'Salida',
    straight: s => `Sigue todo recto${s ? ` (${s})` : ''}.`, leave: (d, s) => `Sal del edificio y gira ${d}${s ? ` (${s})` : ''}.`, turn: (o, d, s) => `Toma la ${o} calle ${d}${s ? ` (${s})` : ''}.`,
    arrive: (o, d) => `Es el ${{ primera: 'primer', tercera: 'tercer' }[o] || o.replace(/a$/, 'o')} lugar ${d}.`, opposite: 'Está justo enfrente.'
  },
  it: {
    ord: ['prima', 'seconda', 'terza', 'quarta', 'quinta', 'sesta', 'settima', 'ottava'], side: { left: 'a sinistra', right: 'a destra' }, way: 'Percorso', goal: 'Destinazione', start: 'Partenza',
    straight: s => `Vai sempre dritto${s ? ` (${s})` : ''}.`, leave: (d, s) => `Esci dall’edificio e gira ${d}${s ? ` (${s})` : ''}.`, turn: (o, d, s) => `Prendi la ${o} strada ${d}${s ? ` (${s})` : ''}.`,
    arrive: (o, d) => `È il ${o.replace(/a$/, 'o')} posto ${d}.`, opposite: 'È proprio di fronte.'
  }
};

function townDirections(steps, lang) {
  const t = TOWN_TEXT[lang] || TOWN_TEXT.de;
  const name = (s) => s && s.name && !s.blank ? s.name : '';
  return steps.map(s => s.do === 'straight' ? t.straight(name(s.street))
    : s.do === 'leave' ? t.leave(t.side[s.side], name(s.street))
    : s.do === 'turn' ? t.turn(t.ord[s.n - 1] || s.n + '.', t.side[s.side], name(s.street))
    : s.do === 'opposite' ? t.opposite : t.arrive(t.ord[s.n - 1] || s.n + '.', t.side[s.side])).join(' ');
}

function renderTownFigure(spec, ctx) {
  const svg = ctx.svg;
  const m = townModel(spec);
  const lang = figStr(spec.lang).slice(0, 2).toLowerCase();
  const T = TOWN_TEXT[lang] || TOWN_TEXT.de;
  const start = townStart(m, spec.start);
  const river = figStr(spec.river);
  const title = figStr(spec.title);
  const compass = spec.compass !== false;
  const head = title || compass ? 34 : 4;
  const edge = start && start.v !== undefined ? 30 : 0;
  const padTop = edge && start.side === 'top' ? edge : 0, padBottom = (river ? 46 : 0) + (edge && start.side === 'bottom' ? edge : 0);
  const fullH = padTop + m.H + padBottom;
  if (title) svgText(svg, 4, 21, title, { size: 15, weight: 700 });
  if (compass) {
    const a = saPen(svgEl('g', { transform: 'translate(682 16)' }, svg));
    a.c(0, 0, 14, 'white').p('M0-11L4.5 3H-4.5Z', 'red');
    svgText(a.g, 0, 11.5, 'N', { anchor: 'middle', size: 9, weight: 700 });
  }
  const g = svgEl('g', { transform: `translate(0 ${head + padTop})` }, svg);
  const a = saPen(g);
  a.r(0.7, -padTop + 0.7, m.W - 1.4, fullH - 1.4, 'grass', 8);
  if (river) a.r(0.7, m.H + 2, m.W - 1.4, 38, 'water n').p(`M0 ${m.H + 2}H${m.W}M0 ${m.H + 40}H${m.W}`, 'waterline');

  // Straßen mit Mittelstreifen
  m.hy.forEach(y => a.r(0.7, y - TOWN_ROAD / 2, m.W - 1.4, TOWN_ROAD, 'road n'));
  m.vx.forEach(x => {
    a.r(x - TOWN_ROAD / 2, -padTop + 0.7, TOWN_ROAD, fullH - 1.4, 'road n');
    if (river) a.p(`M${x - TOWN_ROAD / 2} ${m.H}v42M${x + TOWN_ROAD / 2} ${m.H}v42`);
  });
  const cuts = (list, from, to) => [from, ...list.flatMap(v => [v - TOWN_ROAD / 2 - 3, v + TOWN_ROAD / 2 + 3]), to];
  m.hy.forEach(y => { const c = cuts(m.vx, 2, m.W - 2); for (let i = 0; i < c.length; i += 2) a.p(`M${c[i]} ${y}H${c[i + 1]}`, 'dash'); });
  m.vx.forEach(x => { const c = cuts(m.hy, 2 - padTop, m.H + padBottom - 2); for (let i = 0; i < c.length; i += 2) a.p(`M${x} ${c[i]}V${c[i + 1]}`, 'dash'); });

  // Orte
  m.places.forEach(p => {
    const base = p.y0 + TOWN_CELL_H - 34;
    const art = SA_PLACES[p.type];
    if (art.area) art.area(saPen(svgEl('g', { transform: `translate(${p.x0 + 9} ${p.y0 + 8})` }, g)), p.slot - 18, TOWN_CELL_H - 42);
    else {
      const s = Math.min(1, (p.slot - 16) / art.w);
      const pen = saPen(svgEl('g', { transform: `translate(${p.x - art.w * s / 2} ${base}) scale(${s})` }, g));
      pen.shadow(0, art.w);
      art.d(pen);
      const free = (p.slot - art.w * s) / 2;
      if (free > 34) { saTree(g, p.x0 + free / 2 - 2, base + 5, 0.9); saTree(g, p.x0 + p.slot - free / 2 + 2, base + 3, 0.8); }
    }
    saPill(g, p.x, p.y0 + TOWN_CELL_H - 17, p.name, { blank: p.blank, mark: p.mark, width: p.slot - 8 });
  });
  for (let r = 0; r < m.R; r++) for (let c = 0; c < m.C; c++) if (!m.places.some(p => p.r === r && p.c === c)) {
    [[0.25, 0.5, 1], [0.6, 0.42, 0.9], [0.42, 0.85, 1.05], [0.78, 0.82, 0.9]].forEach(([fx, fy, s]) => saTree(g, c * (m.cellW + TOWN_ROAD) + m.cellW * fx, r * (TOWN_CELL_H + TOWN_ROAD) + TOWN_CELL_H * fy, s));
  }

  // Wege: höchstens drei, leicht versetzt
  const notes = [];
  const routes = figArr(spec.routes).filter(r => r && typeof r === 'object').slice(0, 3);
  routes.forEach((r, k) => {
    const to = townFind(m, r.to);
    const from = r.from ? townStart(m, r.from) : start;
    if (!to) return m.warn.push(`Weg-Ziel „${figStr(r.to)}“ steht nicht auf dem Plan`);
    if (!from) return m.warn.push(`Weg zu „${to.name}“ hat keinen Startpunkt`);
    if (from.place === to) return m.warn.push('Start und Ziel eines Weges sind gleich');
    const { pts, steps } = townRoute(m, from, to);
    const off = (k - (routes.length - 1) / 2) * 7;
    const show = ['line', 'text'].includes(r.show) ? r.show : 'solution';
    const rg = svgEl('g', { class: 'sa-route sa-route' + (k + 1) + (show === 'line' ? '' : ' fig-sol') }, g);
    const P = pts.map(([x, y]) => [x + off, y + off]);
    svgEl('path', { d: 'M' + P.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L'), class: 'sa-route-line' }, rg);
    const [e, f] = [P[P.length - 1], P[P.length - 2]];
    svgArrowHead(rg, e[0], e[1] + Math.sign(e[1] - f[1]) * 5, Math.atan2(e[1] - f[1], e[0] - f[0]), 11, 'sa-route-head');
    notes.push({
      label: routes.length > 1 ? `${T.way} ${'ABC'[k]}` : T.way, route: k + 1,
      from: from.place ? `${T.start}: ${from.place.name}. ` : '',
      text: townDirections(steps, lang), textSolution: show !== 'text', goal: T.goal, goalName: to.name, goalBlank: show === 'text'
    });
  });

  // Straßennamen über Wegen, abseits vom Startpunkt
  const streetName = (s, x, y, max, rotate) => {
    if (!s.name) return;
    const sg = svgEl('g', { transform: `translate(${x} ${y})${rotate ? ' rotate(-90)' : ''}` }, g);
    if (s.blank) return void saPill(sg, 0, 0, s.name, { blank: true, width: max });
    const size = Math.max(8.5, Math.min(12.5, 12.5 * max / figTextWidth(s.name, 12.5)));
    svgEl('rect', { x: -figTextWidth(s.name, size) / 2 - 5, y: -8.5, width: figTextWidth(s.name, size) + 10, height: 17, class: 'sa-road sa-n sa' }, sg);
    svgText(sg, 0, size * 0.35, s.name, { anchor: 'middle', size, weight: 700, cls: 'sa-street' });
  };
  const col = start && start.h !== undefined && start.side === 'right' ? 0 : Math.min(1, m.C - 1);
  m.across.forEach((s, j) => streetName(s, col * (m.cellW + TOWN_ROAD) + m.cellW / 2, m.hy[j], m.cellW - 12));
  const rowN = m.R === 2 ? (start && start.side === 'bottom' ? 0 : 1) : 1;
  m.down.forEach((s, i) => streetName(s, m.vx[i], rowN * (TOWN_CELL_H + TOWN_ROAD) + TOWN_CELL_H / 2, TOWN_CELL_H - 6, true));
  if (river) svgText(g, m.cellW / 2, m.H + 25, river, { anchor: 'middle', size: 12.5, weight: 700, cls: 'sa-river' });

  if (start) {
    let x, y, lx, ly;
    if (start.place) { x = start.place.x; y = m.hy[start.place.street] + (start.place.r <= start.place.street ? -6 : 14); }
    else if (start.v !== undefined) { x = m.vx[start.v]; y = start.side === 'bottom' ? m.H + padBottom - 22 : -4; lx = x; ly = start.side === 'bottom' ? y + 10 : -padTop - 0; }
    else { x = start.side === 'left' ? 18 : m.W - 18; y = m.hy[start.h] + 12; }
    saPen(svgEl('g', { transform: `translate(${x} ${y}) scale(.85)` }, g)).p('M0 0c-11-13-15-18-15-26a15 15 0 0 1 30 0c0 8-4 13-15 26z', 'pin').c(0, -26, 5.5, 'white');
    if (start.label) {
      const w = Math.min(170, figTextWidth(start.label, 12.5) + 18);
      if (start.v !== undefined) { lx = x + (x > m.W - 140 ? -1 : 1) * (w / 2 + 16); ly = y - 20 + (start.side === 'bottom' ? 20 : -2); }
      else if (start.place) { lx = x + (x > m.W - 140 ? -1 : 1) * (w / 2 + 16); ly = m.hy[start.place.street]; }
      else { lx = x + (start.side === 'left' ? 1 : -1) * (w / 2 + 16); ly = m.hy[start.h]; }
      saPill(g, lx, ly, start.label, { width: w });
    }
  }
  if (m.warn.length) svg.dataset.figProblem = [...new Set(m.warn)].join(', ');
  return { height: head + fullH + 2, notes };
}

/* ---------- Raum: Möbel stehen, Wandsachen hängen, Dinge liegen auf / unter / in / neben … ---------- */
/* w × h = Platz; top = Ablagefläche [x0, x1, y], under = Platz darunter [x0, x1], in = Fach [x, y] (Standpunkt); Ursprung unten links */

const SA_FURNITURE = {
  bed: { w: 170, top: [52, 150, -46], under: [30, 150], d: a => a.r(0, -78, 12, 78, 'brown', 3).r(158, -56, 12, 56, 'brown', 3).r(10, -34, 150, 12, 'brown').r(12, -46, 146, 14, 'white', 4).p('M54-50H152q8 0 8 8v14H54Z', 'blue').p('M54-50q-6 12 0 22').r(16, -58, 36, 14, 'white', 6) },
  sofa: { w: 170, top: [30, 140, -40], under: [22, 148], d: a => a.r(12, -74, 146, 46, 'teal', 10).r(18, -42, 67, 20, 'teal', 5).r(85, -42, 67, 20, 'teal', 5).r(0, -56, 22, 40, 'teal', 8).r(148, -56, 22, 40, 'teal', 8).r(8, -22, 154, 8, 'teal').p('M14-14V0M156-14V0', 'leg') },
  armchair: { w: 92, top: [24, 68, -38], under: [18, 74], d: a => a.r(12, -76, 68, 50, 'orange', 12).r(18, -40, 56, 20, 'orange', 5).r(0, -54, 20, 38, 'orange', 8).r(72, -54, 20, 38, 'orange', 8).r(8, -20, 76, 7, 'orange').p('M14-13V0M78-13V0', 'leg') },
  table: { w: 150, top: [6, 144, -66], under: [16, 134], d: a => a.r(0, -66, 150, 9, 'tan', 2).r(8, -57, 8, 57, 'tan').r(134, -57, 8, 57, 'tan') },
  desk: { w: 150, top: [6, 144, -66], under: [12, 96], d: a => a.r(0, -66, 150, 9, 'tan', 2).r(6, -57, 7, 57, 'tan').r(102, -57, 44, 57, 'sand').p('M102-38h44M102-19h44').c(124, -47, 2, 'dark').c(124, -28, 2, 'dark').c(124, -9, 2, 'dark') },
  chair: { w: 52, top: [6, 46, -40], under: [10, 44], d: a => a.p('M6-40V-88M46-40V-88', 'leg').r(3, -88, 46, 10, 'tan', 3).r(3, -72, 46, 8, 'tan', 3).r(0, -42, 52, 8, 'tan', 3).p('M6-34V0M46-34V0', 'leg') },
  wardrobe: { w: 104, top: [6, 98, -150], in: [[30, -12], [74, -12]], d: a => a.r(0, -150, 104, 144, 'sand', 2).r(6, -142, 92, 132, 'dark').p('M6-122H98').p('M22-120l-7 6v44h16v-44zM44-120l-8 6v34h16v-34z', 'red').p('M66-120l-7 6v54h16v-54z', 'blue').p('M82-120l-5 6v40h12v-40z', 'yellow').p('M0-150L-20-142V4L0-6ZM104-150L124-142V4L104-6Z', 'sand').p('M8-6V0M96-6V0', 'leg'), pad: 22 },
  shelf: { w: 104, top: [6, 98, -134], in: [[30, -96], [76, -52], [30, -52], [76, -96], [30, -8], [76, -8]], d: a => { a.r(0, -134, 104, 134, 'brown', 2).r(6, -128, 92, 32, 'cream').r(6, -90, 92, 38, 'cream').r(6, -46, 92, 38, 'cream'); ['red', 'blue', 'green', 'yellow'].forEach((c, i) => a.r(60 + i * 9, -120 + (i % 2) * 3, 8, 24 - (i % 2) * 3, c)); ['navy', 'orange', 'teal'].forEach((c, i) => a.r(9 + i * 9, -80 + (i % 2) * 4, 8, 28 - (i % 2) * 4, c)); ['purple', 'yellow', 'red'].forEach((c, i) => a.r(68 + i * 9, -36 + (i % 2) * 4, 8, 28 - (i % 2) * 4, c)); } },
  cupboard: { w: 120, top: [6, 114, -72], in: [[32, -12], [88, -12]], d: a => a.r(0, -72, 120, 66, 'sand', 2).r(6, -58, 52, 46, 'dark').r(62, -58, 52, 46, 'sand').c(69, -35, 2.5, 'dark').p('M0-62H120').p('M6-58L-10-52V-4L6-12Z', 'sand').p('M10-6V0M110-6V0', 'leg'), pad: 12 },
  drawers: { w: 92, top: [6, 86, -78], in: [[46, -52]], d: a => a.r(0, -78, 92, 74, 'sand', 2).r(5, -50, 82, 19, 'cream').r(5, -27, 82, 19, 'cream').c(46, -40, 2.5, 'dark').c(46, -17, 2.5, 'dark').r(5, -73, 82, 19, 'dark').p('M0-58H92L97-50V-38H-5V-50Z', 'cream').c(46, -46, 2.5, 'dark').p('M8-4V0M84-4V0', 'leg'), openTop: true, pad: 5 },
  nightstand: { w: 50, top: [3, 47, -46], under: [8, 42], d: a => a.r(0, -46, 50, 24, 'tan', 2).p('M4-34H46').c(25, -40, 2, 'dark').c(25, -28, 2, 'dark').p('M5-22V0M45-22V0', 'leg') },
  tv: { w: 124, top: [4, 24, -34], in: [[38, -6], [88, -6]], d: a => a.r(0, -34, 124, 30, 'brown', 2).r(6, -28, 54, 20, 'dark').r(64, -28, 54, 20, 'dark').r(28, -94, 90, 52, 'ink', 3).r(33, -89, 80, 42, 'sky').p('M33-60q14-16 26-4t26-8 28 6V-47H33Z', 'leaf').p('M73-42v8').p('M60-34h26', 'leg') },
  fridge: { w: 70, top: [5, 65, -146], in: [[24, -60], [48, -60]], d: a => a.r(0, -146, 70, 142, 'white', 5).r(6, -94, 58, 84, 'sky').p('M6-60H64M6-32H64').r(12, -74, 9, 14, 'orange').c(52, -37, 5, 'red').c(41, -37, 5, 'leaf').r(14, -46, 14, 14, 'yellow').p('M0-100H70M60-136v24').p('M70-98L92-90V2L70-6Z', 'white'), pad: 20 },
  cooker: { w: 80, top: [6, 74, -74], in: [[40, -16]], d: a => a.r(0, -74, 80, 70, 'white', 3).r(0, -74, 80, 6, 'ink').r(8, -50, 64, 38, 'dark', 3).p('M14-54H66').c(14, -61, 3, 'ink').c(31, -61, 3, 'ink').c(49, -61, 3, 'ink').c(66, -61, 3, 'ink').p('M8-16H72', 'whiteline') },
  sink: { w: 110, top: [66, 106, -74], under: [20, 90], d: a => a.r(0, -74, 110, 8, 'stone', 2).r(4, -66, 8, 66, 'sand').r(98, -66, 8, 66, 'sand').p('M14-74h46v10q0 8-8 8H22q-8 0-8-8Z', 'grey').p('M37-74v-20q0-8 9-8t9 8', 'pipe') },
  washer: { w: 76, top: [4, 72, -78], in: [[38, -24]], d: a => a.r(0, -78, 76, 76, 'white', 4).p('M0-62H76').c(62, -70, 3.5, 'grey').r(8, -74, 20, 8, 'sky').c(38, -32, 24, 'grey').c(38, -32, 18, 'sky') },
  bath: { w: 160, top: [110, 150, -56], in: [[46, -40], [90, -40]], front: a => a.p('M0-56H160Q158-12 132-10H28Q2-12 0-56Z', 'white').r(-4, -60, 168, 8, 'white', 4).p('M30-10l-6 10M130-10l6 10', 'leg'), d: a => a.p('M146-60V-92q0-9-10-9h-6v10', 'pipe').p('M14-58q10-8 20 0t20 0 20 0 20 0 20 0 20 0V-50H14Z', 'water') },
  toilet: { w: 62, top: [0, 24, -84], d: a => a.r(0, -84, 24, 44, 'white', 3).r(14, -48, 46, 8, 'white', 4).p('M16-40H58q0 22-18 24l4 16H20V-20Z', 'white') },
  basin: { w: 70, top: [44, 68, -74], under: [6, 64], d: a => a.p('M0-74H70q0 24-22 26H22Q0-50 0-74Z', 'white').p('M29-48h12V0H29Z', 'white').p('M30-74v-12q0-6 7-6t7 6', 'pipe') },
  shower: { w: 84, in: [[42, -8]], d: a => a.r(0, -156, 84, 156, 'sky', 2).p('M0-156V0H84V-156').r(0, -8, 84, 8, 'white').p('M12-140h22', 'pipe').p('M26-136h18l4 8H22Z', 'grey').p('M26-122v14M34-122v20M42-122v14', 'waterline') },
  teacherdesk: { w: 176, top: [8, 168, -70], under: [16, 110], d: a => a.r(0, -70, 176, 10, 'brown', 2).r(8, -60, 8, 60, 'brown').r(122, -60, 46, 60, 'brown').p('M122-40h46M122-20h46').c(145, -50, 2, 'yellow').c(145, -30, 2, 'yellow').c(145, -10, 2, 'yellow') },
  studentdesk: { w: 128, top: [6, 122, -62], under: [14, 114], d: a => a.r(0, -62, 128, 8, 'sand', 2).p('M10-54V0M118-54V0M10-30H118', 'leg') },
  plant: { w: 50, d: a => a.p('M25-40q-26-8-22-34 20 4 22 30 0-36 8-46 12 20-4 46 14-18 21-16-2 20-25 22z', 'leaf').p('M8-32H42L37 0H13Z', 'roof') },
  lamp: { w: 46, d: a => a.p('M23-112V-6', 'leg').p('M9-112h28l8-32H1Z', 'yellow').e(23, -4, 16, 4, 'dark') },
  box: { w: 76, in: [[38, -18]], d: a => a.p('M0-46L10-56H66L76-46Z', 'dark'), front: a => a.r(0, -46, 76, 46, 'tan').p('M0-46l-12 12M76-46l12 12').r(31, -46, 14, 12, 'sand'), pad: 12, peek: -40 },
  basket: { w: 70, in: [[35, -16]], d: a => a.e(35, -42, 34, 7, 'dark'), front: a => a.p('M1-42q34 14 68 0L60 0H10Z', 'tan').p('M5-26q30 12 60 0M8-12q27 11 54 0M22-36L25-1M48-36L45-1'), peek: -36 },
  bin: { w: 46, in: [[23, -18]], d: a => a.e(23, -50, 22, 5, 'dark'), front: a => a.p('M1-50q22 9 44 0L40 0H6Z', 'grey').p('M13-44L15-2M23-43V-2M33-44L31-2'), peek: -44 },
  door: { w: 80, d: a => a.r(0, -164, 80, 164, 'brown').r(7, -157, 66, 157, 'tan').r(16, -146, 48, 54, 'tan').r(16, -80, 48, 64, 'tan').c(64, -78, 4, 'yellow') },
  piano: { w: 130, top: [6, 124, -96], under: [18, 112], d: a => a.r(0, -96, 130, 50, 'ink', 2).r(0, -52, 130, 10, 'white').p('M10-52v10M20-52v10M30-52v10M40-52v10M50-52v10M60-52v10M70-52v10M80-52v10M90-52v10M100-52v10M110-52v10M120-52v10').r(0, -42, 130, 6, 'ink').r(4, -36, 9, 36, 'ink').r(117, -36, 9, 36, 'ink') }
};

const SA_WALL = {
  window: { w: 96, h: 76, d: a => a.r(0, -76, 96, 76, 'white').r(6, -70, 40, 64, 'sky').r(50, -70, 40, 64, 'sky').c(74, -56, 7, 'yellow').p('M6-20q20-14 40-4v18H6ZM50-22q18 10 40-4v20H50Z', 'leaf').r(-5, -3, 106, 6, 'white') },
  picture: { w: 72, h: 54, d: a => a.r(0, -54, 72, 54, 'brown').r(6, -48, 60, 42, 'sky').p('M6-6V-18L24-36 38-20 48-30 66-14V-6Z', 'green').c(54, -38, 5, 'yellow') },
  poster: { w: 52, h: 70, d: a => a.r(0, -70, 52, 70, 'yellow').c(26, -42, 15, 'orange').p('M26-60l4 11 12 1-9 8 3 12-10-7-10 7 3-12-9-8 12-1z', 'red').p('M10-14h32M14-7h24') },
  clock: { w: 50, h: 50, d: a => a.c(25, -25, 25, 'red').c(25, -25, 20, 'white').p('M25-25V-39M25-25H35M25-43v2M25-9v2M7-25h2M41-25h2') },
  mirror: { w: 50, h: 74, d: a => a.e(25, -37, 25, 37, 'yellow').e(25, -37, 20, 32, 'sky').p('M16-46L30-60M17-32L37-52', 'whiteline') },
  board: { w: 176, h: 84, d: a => a.r(0, -84, 176, 84, 'brown').r(6, -78, 164, 72, 'darkgreen').p('M20-58q10-10 20 0t20 0 20 0M20-40h54M20-24h36M118-56l18 32h-36z', 'whiteline').r(50, -4, 60, 6, 'sand') },
  whiteboard: { w: 176, h: 84, d: a => a.r(0, -84, 176, 84, 'grey', 3).r(6, -78, 164, 72, 'white').p('M20-58h60M20-42h44M20-26h54').r(56, -5, 54, 7, 'grey').r(62, -8, 14, 4, 'red').r(82, -8, 14, 4, 'blue') },
  map: { w: 100, h: 68, d: a => a.r(0, -68, 100, 68, 'water').p('M10-52q14-10 26-4 2 12-8 16l-2 20q-8-6-6-18-10-2-10-14zM46-54q24-10 46 2 2 14-16 16-4 10-10 2-10 0-20-20zM52-32q14-2 12 8l-6 14q-8-6-6-22zM78-20q12-4 12 6-8 6-12-6z', 'leaf') },
  wallshelf: { w: 110, h: 46, top: [5, 105, -14], d: a => a.r(0, -14, 110, 8, 'brown').p('M14-6v6M96-6v6', 'leg') },
  walllamp: { w: 40, h: 40, d: a => a.p('M20-40V-26', 'leg').p('M4-4h32L28-26H12Z', 'yellow').c(20, -3, 4, 'white') },
  hooks: { w: 90, h: 64, d: a => a.r(0, -64, 90, 9, 'brown').p('M14-55v8M45-55v8M76-55v8').p('M14-50l-12 8 3 10 4-2V-2H21V-34l4 2 3-10Z', 'red').p('M70-46q6-8 12 0l6 34H64Z', 'blue') }
};

const SA_THINGS = {
  ball: { w: 26, h: 26, d: a => a.c(13, -13, 13, 'red').p('M1-17Q13-8 25-17M13-26Q20-13 13 0', 'whiteline') },
  cat: { w: 44, h: 34, d: a => a.p('M36-8q10-4 7-20', 'tail').e(24, -9, 15, 9, 'orange').c(11, -20, 9, 'orange').p('M3-25l0-9 7 5zM12-29l7-5 0 9z', 'orange').c(8, -21, 1.3, 'ink').c(14, -21, 1.3, 'ink').p('M9-17q2 2 4 0') },
  dog: { w: 50, h: 36, d: a => a.p('M42-16q9-4 6-14', 'tail').r(15, -22, 30, 14, 'brown', 6).p('M19-9V0M25-9V0M36-9V0M42-9V0', 'tail').p('M3-20q0-13 11-14 10 0 10 11 0 7-9 7H6q-3 0-3-4z', 'brown').p('M18-33q8 1 7 13l-5-2z', 'dark').c(11, -26, 1.4, 'ink').c(3.5, -21, 2, 'ink') },
  mouse: { w: 30, h: 17, d: a => a.p('M26-5q8 0 3-10', 'none').e(15, -7, 12, 7, 'grey').c(9, -14, 3.5, 'pink').c(6, -8, 1.1, 'ink') },
  rabbit: { w: 32, h: 40, d: a => a.p('M8-26Q3-40 9-40q5 1 4 14M14-26q0-14 5-13 5 2 0 14', 'white').e(20, -9, 12, 9, 'white').c(12, -20, 8, 'white').c(9, -21, 1.2, 'ink').c(31, -9, 3.5, 'white') },
  bird: { w: 30, h: 24, d: a => a.p('M4-14q2-9 11-9 11 0 13 15l-10 4Q5-3 4-14z', 'blue').p('M4-15l-5 2 5 2z', 'orange').c(9, -16, 1.3, 'ink').p('M14-4V0M19-4V0') },
  book: { w: 34, h: 11, d: a => a.r(0, -11, 34, 11, 'red', 2).r(4, -8, 30, 5, 'white') },
  books: { w: 36, h: 30, d: a => a.r(0, -9, 36, 9, 'blue', 2).r(3, -18, 31, 9, 'yellow', 2).r(1, -27, 32, 9, 'red', 2) },
  bag: { w: 36, h: 42, d: a => a.p('M11-36q7-10 14 0').r(2, -36, 32, 36, 'blue', 8).r(7, -18, 22, 14, 'navy', 3).p('M2-24H34') },
  handbag: { w: 36, h: 34, d: a => a.p('M9-22q9-20 18 0').p('M3-22H33L36 0H0Z', 'pink').c(18, -17, 2, 'yellow') },
  shoes: { w: 44, h: 16, d: a => a.p('M0 0V-14h9q2 7 11 8v6zM23 0V-14h9q2 7 11 8v6z', 'green').p('M0-3H20M23-3H43', 'whiteline') },
  cup: { w: 24, h: 20, d: a => a.p('M17-16q9 0 5 8l-6 2').p('M0-20H18L16 0H2Z', 'teal') },
  glass: { w: 16, h: 24, d: a => a.p('M0-24H16L13 0H3Z', 'white').p('M1-15H15L13 0H3Z', 'sky') },
  bottle: { w: 14, h: 38, d: a => a.p('M4-38h6v9q4 2 4 7V0H0V-22q0-5 4-7z', 'green').r(0, -18, 14, 9, 'white') },
  plate: { w: 42, h: 10, d: a => a.e(21, -5, 21, 5, 'white').e(21, -6, 12, 2.5, 'stone') },
  pan: { w: 46, h: 24, d: a => a.r(0, -18, 32, 18, 'grey', 3).r(32, -15, 14, 4, 'ink', 2).r(-1, -21, 34, 4, 'slate', 2).c(16, -23, 2, 'ink') },
  apple: { w: 20, h: 24, d: a => a.p('M10-17C2-22-2-12 2-4q3 5 8 3 5 2 8-3 4-8-2-13-3-2-6 0z', 'red').p('M10-17q0-5 3-7') },
  banana: { w: 32, h: 16, d: a => a.p('M2-15q3 11 15 10 9 0 12-7l3 2Q28 0 16 0 2 0 0-13z', 'yellow') },
  cake: { w: 40, h: 34, d: a => a.r(0, -20, 40, 20, 'pink', 3).p('M0-16q5 7 10 0 5 7 10 0 5 7 10 0 5 7 10 0v-4H0Z', 'white').r(18, -30, 4, 10, 'yellow').p('M20-34l2 3-2 2-2-2z', 'orange') },
  laptop: { w: 54, h: 36, d: a => a.r(8, -36, 38, 30, 'slate', 2).r(11, -33, 32, 23, 'sky').p('M0 0l7-6h40l7 6z', 'grey') },
  computer: { w: 62, h: 50, d: a => a.r(4, -50, 54, 36, 'ink', 3).r(8, -46, 46, 28, 'sky').p('M27-14h8v8h-8z', 'grey').r(14, -6, 34, 6, 'grey', 2) },
  tablelamp: { w: 34, h: 48, d: a => a.p('M17-28V-4', 'leg').p('M7-26h20l7-20H0Z', 'yellow').e(17, -3, 11, 3.5, 'dark') },
  phone: { w: 16, h: 28, d: a => a.r(0, -28, 16, 28, 'ink', 3).r(2, -24, 12, 18, 'sky') },
  teddy: { w: 34, h: 42, d: a => a.c(8, -37, 5, 'brown').c(26, -37, 5, 'brown').e(17, -12, 13, 12, 'brown').c(17, -29, 11, 'brown').e(17, -25, 5, 4, 'sand').c(13, -31, 1.3, 'ink').c(21, -31, 1.3, 'ink').c(17, -27, 1.5, 'ink').e(17, -10, 7, 7, 'sand').c(4, -15, 4, 'brown').c(30, -15, 4, 'brown') },
  doll: { w: 28, h: 42, d: a => a.p('M4-32q0-12 10-12t10 12l2 8H2z', 'yellow').c(14, -32, 8, 'peach').c(11, -33, 1.1, 'ink').c(17, -33, 1.1, 'ink').p('M8-24h12l6 20H2Z', 'pink').p('M10-4V0M18-4V0') },
  car: { w: 40, h: 20, d: a => a.p('M0-4v-7l8-2 5-7h13l7 7 7 2v7z', 'red').p('M11-13l4-5h10l4 5z', 'sky').c(10, -4, 4, 'ink').c(30, -4, 4, 'ink') },
  hat: { w: 42, h: 20, d: a => a.p('M8-6q0-14 13-14T34-6z', 'green').e(21, -4, 21, 4, 'green') },
  cap: { w: 38, h: 18, d: a => a.p('M4-2q0-16 13-16T30-4l8 2z', 'blue').c(17, -18, 1.8, 'navy') },
  pencilcase: { w: 42, h: 15, d: a => a.r(0, -15, 42, 15, 'purple', 6).p('M5-10H37').p('M34-10l3 5') },
  pencil: { w: 36, h: 7, d: a => a.r(0, -7, 28, 7, 'yellow').p('M28-7l8 3.5-8 3.5z', 'sand').r(0, -7, 5, 7, 'pink') },
  ruler: { w: 48, h: 8, d: a => a.r(0, -8, 48, 8, 'sand').p('M6-8v3M12-8v4M18-8v3M24-8v4M30-8v3M36-8v4M42-8v3') },
  vase: { w: 30, h: 50, d: a => a.p('M15-24V-40M13-24L7-36M17-24L24-35').c(15, -43, 5.5, 'red').c(6, -37, 5, 'yellow').c(25, -36, 5, 'pink').p('M8-26h14q-3 7 1 12 2 8-4 14h-8q-6-6-4-14 4-5 1-12z', 'blue') },
  guitar: { w: 32, h: 74, d: a => a.r(13, -72, 6, 42, 'dark').r(11, -76, 10, 8, 'dark', 2).p('M16-36q-10-2-10 8 0 5-3 8-6 20 13 20t13-20q-3-3-3-8 0-10-10-8z', 'orange').c(16, -20, 4.5, 'ink').p('M10-8h12') },
  umbrella: { w: 46, h: 50, d: a => a.p('M23-44V-6q0 6-6 6t-5-6').p('M0-24Q4-48 23-48T46-24q-6-5-11.5 0-6-5-11.5 0-6-5-11.5 0-6-5-11.5 0z', 'purple') },
  keys: { w: 30, h: 16, d: a => a.c(7, -8, 7, 'yellow').c(7, -8, 3, 'white').r(14, -10, 16, 4, 'yellow').p('M24-6v4M28-6v4') },
  glasses: { w: 38, h: 12, d: a => a.c(8, -6, 6, 'sky').c(28, -6, 6, 'sky').p('M14-7q4-3 8 0M2-8l-2-3M34-8l4-3') },
  present: { w: 36, h: 36, d: a => a.r(0, -28, 36, 28, 'blue').r(14, -28, 8, 28, 'yellow').p('M18-28q-14-2-9-8 6-2 9 8 3-10 9-8 5 6-9 8z', 'yellow') },
  tshirt: { w: 40, h: 34, d: a => a.p('M12-34q8 6 16 0l12 8-5 9-5-3V0H10V-20l-5 3-5-9z', 'green') },
  towel: { w: 38, h: 16, d: a => a.r(0, -16, 38, 8, 'pink', 4).r(0, -8, 38, 8, 'teal', 4) },
  newspaper: { w: 40, h: 10, d: a => a.p('M0-8l36-2 4 8-38 2z', 'white').p('M6-6l28-1.5M7-3l28-1.5') },
  bucket: { w: 32, h: 32, d: a => a.p('M3-24Q16-44 29-24').p('M0-24H32L27 0H5Z', 'red') },
  globe: { w: 36, h: 46, d: a => a.p('M30-38q10 18-8 30', 'none').c(17, -27, 15, 'water').p('M8-36q8-6 14 0-2 10-8 10zM18-22q8-4 10 2-4 8-8 6z', 'leaf').p('M17-12v6').e(17, -3, 12, 3.5, 'brown') }
};

const SA_ROOM_ALIASES = {
  bett: 'bed', lit: 'bed', couch: 'sofa', sessel: 'armchair', tisch: 'table', schreibtisch: 'desk', stuhl: 'chair', stool: 'chair', kleiderschrank: 'wardrobe', schrank: 'wardrobe', closet: 'wardrobe', regal: 'shelf', bookshelf: 'shelf', bookcase: 'shelf', buecherregal: 'shelf', bedsidetable: 'nightstand', nachttisch: 'nightstand', chestofdrawers: 'drawers', dresser: 'drawers', kommode: 'drawers', sideboard: 'cupboard',
  fernseher: 'tv', television: 'tv', kuehlschrank: 'fridge', refrigerator: 'fridge', herd: 'cooker', stove: 'cooker', oven: 'cooker', ofen: 'cooker', spuele: 'sink', waschmaschine: 'washer', washingmachine: 'washer', dishwasher: 'washer', badewanne: 'bath', bathtub: 'bath', toilette: 'toilet', waschbecken: 'basin', washbasin: 'basin', dusche: 'shower', lehrerpult: 'teacherdesk', pult: 'teacherdesk', teachersdesk: 'teacherdesk', schuelertisch: 'studentdesk', schooldesk: 'studentdesk', pflanze: 'plant', flower: 'vase', flowers: 'vase', stehlampe: 'lamp', floorlamp: 'lamp', kiste: 'box', karton: 'box', korb: 'basket', papierkorb: 'bin', muelleimer: 'bin', wastepaperbasket: 'bin', rubbishbin: 'bin', dustbin: 'bin', tuer: 'door', klavier: 'piano',
  fenster: 'window', bild: 'picture', painting: 'picture', photo: 'picture', uhr: 'clock', spiegel: 'mirror', tafel: 'board', blackboard: 'board', karte: 'map', landkarte: 'map', wandregal: 'wallshelf', wandlampe: 'walllamp', garderobe: 'hooks', coathooks: 'hooks',
  katze: 'cat', hund: 'dog', maus: 'mouse', kaninchen: 'rabbit', hase: 'rabbit', vogel: 'bird', buch: 'book', buecher: 'books', rucksack: 'bag', schultasche: 'bag', schoolbag: 'bag', backpack: 'bag', tasche: 'handbag', schuhe: 'shoes', trainers: 'shoes', shoe: 'shoes', tasse: 'cup', mug: 'cup', glas: 'glass', flasche: 'bottle', teller: 'plate', pfanne: 'pan', topf: 'pan', pot: 'pan', saucepan: 'pan', apfel: 'apple', banane: 'banana', kuchen: 'cake', tischlampe: 'tablelamp', desklamp: 'tablelamp', handy: 'phone', mobilephone: 'phone', mobile: 'phone', smartphone: 'phone', teddybear: 'teddy', teddybaer: 'teddy', puppe: 'doll', toycar: 'car', auto: 'car', hut: 'hat', muetze: 'cap', federmaeppchen: 'pencilcase', maeppchen: 'pencilcase', bleistift: 'pencil', pen: 'pencil', stift: 'pencil', lineal: 'ruler', gitarre: 'guitar', regenschirm: 'umbrella', schluessel: 'keys', key: 'keys', brille: 'glasses', geschenk: 'present', gift: 'present', shirt: 'tshirt', pullover: 'tshirt', jumper: 'tshirt', handtuch: 'towel', zeitung: 'newspaper', eimer: 'bucket', globus: 'globe', football: 'ball'
};

const ROOM_REL = { on: 'on', auf: 'on', ontopof: 'on', under: 'under', unter: 'under', below: 'under', in: 'in', inside: 'in', im: 'in', nextto: 'next', next: 'next', beside: 'next', neben: 'next', infrontof: 'front', infront: 'front', front: 'front', vor: 'front', behind: 'behind', hinter: 'behind', between: 'between', zwischen: 'between', above: 'above', ueber: 'above', over: 'above' };
const ROOM_REL_NAMES = { on: 'auf', under: 'unter', in: 'in', next: 'neben', front: 'vor', behind: 'hinter', between: 'zwischen', above: 'über' };

function saRoomType(lib, v) {
  // ganzer Name, Einzahl, sonst das letzte Wort („red ball“, „milk bottle“)
  for (const k of [saKey(v), saKey(figStr(v).trim().split(/[\s-]+/).pop())]) {
    for (const key of [k, k.replace(/s$/, ''), k.replace(/es$/, '')]) {
      const hit = Object.hasOwn(SA_ROOM_ALIASES, key) ? SA_ROOM_ALIASES[key] : key;
      if (hit && Object.hasOwn(lib, hit)) return hit;
    }
  }
  return null;
}

function renderRoomFigure(spec, ctx) {
  const svg = ctx.svg;
  const warn = [];
  const asItem = (v) => typeof v === 'string' ? { type: v } : (v && typeof v === 'object' ? v : {});
  const load = (list, lib, max, what) => figArr(list).slice(0, max).map(asItem).map(v => {
    const type = saRoomType(lib, v.type);
    if (!type) { if (v.type) warn.push(`${what} „${figStr(v.type)}“ gibt es nicht in der Zeichnung`); return null; }
    return { ...v, type, art: lib[type], raw: figStr(v.type), id: saKey(v.id || ''), name: figStr(v.label) };
  }).filter(Boolean);
  const furniture = load(spec.furniture, SA_FURNITURE, 6, 'Möbelstück');
  const wall = load(spec.wall, SA_WALL, 4, 'Wandgegenstand');
  const things = load(spec.things, SA_THINGS, 10, 'Gegenstand');
  if (!furniture.length) throw new Error('Im Raum fehlen Möbel');
  const find = (ref) => {
    const k = saKey(ref);
    if (!k) return null;
    const all = [...furniture, ...wall];
    return all.find(f => f.id === k) || all.find(f => saKey(f.raw) === k) || all.find(f => saKey(f.name) === k) || all.find(f => f.type === (saRoomType(SA_FURNITURE, k) || saRoomType(SA_WALL, k)));
  };

  // 1. Beziehungen klären
  things.forEach(t => {
    t.rel = ROOM_REL[saKey(t.rel)] || 'on';
    const of = Array.isArray(t.of) ? t.of : [t.of];
    t.a = find(of[0]); t.b = find(of[1]);
    if (!t.a) warn.push(`„${t.raw}“ hat kein Möbelstück als Bezug`);
    else if ((t.rel === 'on' && !t.a.art.top) || (t.rel === 'under' && !t.a.art.under) || (t.rel === 'in' && !t.a.art.in) || (wall.includes(t.a) && t.rel !== 'on')) {
      warn.push(`„${t.raw}“ passt nicht ${ROOM_REL_NAMES[t.rel]} „${t.a.raw}“`); t.a = null;
    } else if (t.rel === 'above') { warn.push(`„${t.raw}“ kann nicht über „${t.a.raw}“ schweben (dafür "wall" mit "above" nutzen)`); t.a = null; }
    else if (t.rel === 'between') {
      const [i, j] = [furniture.indexOf(t.a), furniture.indexOf(t.b)].sort((x, y) => x - y);
      if (i < 0 || j !== i + 1) { warn.push(`zwischen „${figStr(of[0])}“ und „${figStr(of[1])}“ ist kein freier Platz (Möbel müssen nebeneinander stehen)`); t.a = null; } else t.gap = i;
    }
  });
  const placed = things.filter(t => t.a);

  // 2. Möbel von links nach rechts, Lücken für „neben“ und „zwischen“
  const gaps = furniture.map(() => 20);              // Lücke rechts vom Möbelstück i
  let first = 14;
  placed.forEach(t => {
    const i = furniture.indexOf(t.a);
    if (t.rel === 'between') { t.gx = gaps[t.gap]; gaps[t.gap] += t.art.w + 20; }
    if (t.rel === 'next') {
      // ganz links vom ersten Möbel, sonst rechts davon; nie in eine Lücke, die schon „zwischen“ zeigt
      if (i === 0 && furniture.length > 1) { t.left = true; t.gx = first; first += t.art.w + 12; } else { t.gap = i; t.gx = gaps[i] - 8; gaps[i] += t.art.w + 8; }
    }
    if (t.rel === 'behind') gaps[i] += t.art.w * 0.6;
  });
  const need = first + furniture.reduce((s, f, i) => s + f.art.w + (f.art.pad || 0) * 2 + gaps[i], 0);
  const scale = Math.min(1.25, FIG_W / need);
  const W = FIG_W / scale;
  const extra = Math.max(0, W - need) / (furniture.length + 1);
  let x = first + extra;
  furniture.forEach((f, i) => { x += f.art.pad || 0; f.x = x; x += f.art.w + (f.art.pad || 0) + gaps[i] + extra; });

  // 3. Wand: über einem Möbelstück oder gleichmäßig verteilt
  const tall = (f) => f.art.top ? -f.art.top[2] : { door: 164, shower: 156, lamp: 144, plant: 90 }[f.type] || 60;
  const stack = (f) => Math.max(0, ...placed.filter(t => t.a === f && t.rel === 'on').map(t => t.art.h));
  const highest = (x0, x1) => Math.max(82, ...furniture.filter(f => f.x < x1 + 6 && f.x + f.art.w > x0 - 6).map(f => Math.max(tall(f) + stack(f), { bed: 78, sofa: 74, armchair: 76, chair: 88, tv: 94, sink: 104, bath: 102, basin: 94, toilet: 84 }[f.type] || 0)));
  wall.forEach((w, i) => {
    w.over = find(w.above);
    if (w.above && !furniture.includes(w.over)) { warn.push(`„${w.raw}“ hängt über keinem Möbelstück`); w.over = null; }
    const mid = w.over ? w.over.x + w.over.art.w / 2 : (i + 0.5) * W / wall.length;
    w.x = Math.max(8, Math.min(W - w.art.w - 8, mid - w.art.w / 2));
  });
  // Wandsachen ohne festen Platz rücken, bis sie frei hängen: nicht über hohen Möbeln und nicht übereinander
  const hits = (p, q) => p.x < q.x + q.art.w + 10 && q.x < p.x + p.art.w + 10;
  wall.filter(w => !w.over).forEach(w => {
    const done = wall.filter(q => q !== w && (q.over || q.ok));
    let best = null;
    for (let px = 8; px <= W - w.art.w - 8; px += 6) {
      const c = { x: px, art: w.art };
      const cost = (done.some(q => hits(c, q)) ? 9999 : 0) + highest(px, px + w.art.w) * 3 + Math.abs(px - w.x);
      if (!best || cost < best.cost) best = { cost, px };
    }
    if (best) w.x = best.px;
    w.ok = true;
  });
  let wallTop = 0;
  wall.forEach(w => { w.base = -(highest(w.x, w.x + w.art.w) + 14); wallTop = Math.max(wallTop, -w.base + w.art.h + placed.filter(t => t.a === w).reduce((s, t) => Math.max(s, t.art.h - 30), 0)); });
  wall.forEach((w, i) => { if (wall.some((q, k) => k < i && hits(w, q))) warn.push(`„${w.raw}“ hat an der Wand keinen freien Platz`); });
  const roomH = Math.max(150, wallTop, ...furniture.map(f => tall(f) + stack(f))) + 16;
  const floorFront = 46;

  // 4. Dinge platzieren
  const used = new Map();
  const nth = (key) => { const n = used.get(key) || 0; used.set(key, n + 1); return n; };
  const count = (f, rel) => placed.filter(t => t.a === f && t.rel === rel).length;
  const spread = (t, [x0, x1]) => { const n = count(t.a, t.rel), i = nth(t.a.type + t.a.x + t.rel); return t.a.x + x0 + (x1 - x0) * (i + 0.5) / n - t.art.w / 2; };
  placed.forEach(t => {
    const f = t.a, A = f.art, w = t.art.w;
    t.s = 1;
    if (t.rel === 'on') { t.x = spread(t, A.top); t.y = (f.base || 0) + A.top[2]; if (wall.includes(f)) t.s = Math.min(1, 34 / t.art.h); }
    else if (t.rel === 'under') { t.x = spread(t, A.under); t.y = -1; const room = { bed: 21, sofa: 13, armchair: 12, nightstand: 21 }[f.type] || 52; t.s = Math.min(1, room / t.art.h); if (t.s < 0.5) { t.s = 0.62; t.y = 7; } }
    else if (t.rel === 'in') {
      const slot = A.in[nth(f.type + f.x + 'in') % A.in.length];
      t.x = f.x + slot[0] - w / 2; t.y = A.peek ? Math.min(slot[1], A.peek + t.art.h * 0.34) : slot[1];
      t.s = Math.min(1, ({ shelf: 30, cupboard: 42, washer: 28, cooker: 30, fridge: 30, tv: 18, drawers: 34, nightstand: 20 }[f.type] || 60) / t.art.h, (f.type === 'shelf' || f.type === 'fridge' ? 32 : 60) / w);
    } else if (t.rel === 'next') { t.x = t.left ? extra + t.gx - 4 : f.x + A.w + (A.pad || 0) + t.gx; t.y = 4; }
    else if (t.rel === 'between') { t.x = f.x; const l = furniture[t.gap], r = furniture[t.gap + 1]; t.x = (l.x + l.art.w + (l.art.pad || 0) + r.x - (r.art.pad || 0)) / 2 - w / 2; t.y = 4; }
    else if (t.rel === 'front') { t.x = spread(t, [A.w * 0.12, A.w * 0.88]); t.y = 32; }
    else if (t.rel === 'behind') { t.x = f.x + A.w - w * 0.38; t.y = -9; }
    t.x += w * (1 - t.s) / 2;
  });
  const overlap = (rel) => { const l = placed.filter(t => t.rel === rel); return l.some((p, i) => l.some((q, k) => k > i && p.a === q.a && p.y === q.y && p.x < q.x + q.art.w * q.s - 3 && q.x < p.x + p.art.w * p.s - 3)); };
  if (['on', 'under', 'front'].some(overlap)) warn.push('zu viele Gegenstände an derselben Stelle');

  // 5. Zeichnen
  const title = figStr(spec.title);
  const head = title ? 28 : 2;
  if (title) svgText(svg, 4, 19, title, { size: 15, weight: 700 });
  const H = roomH + floorFront;
  const root = svgEl('g', { transform: `translate(0 ${head}) scale(${scale.toFixed(4)})` }, svg);
  const bg = saPen(root);
  const room = saKey(spec.room);
  const wet = /bath|bad|kitchen|kueche|cuisine|bano|cocina/.test(room);
  bg.r(0.7, 0.7, W - 1.4, H - 1.4, wet ? 'walltile' : 'wall', 6);
  const fy = roomH - 14;
  bg.p(`M0.7 ${fy}H${W - 0.7}V${H - 6}q0 5.3-5.3 5.3H6q-5.3 0-5.3-5.3Z`, wet ? 'floortile' : 'floor');
  for (let i = 2; i < 11; i++) bg.p(`M${W / 2 + (i - 6) * W / 11} ${fy}L${W / 2 + (i - 6) * W / 9} ${H - 1}`, 'faint');
  bg.r(0.7, fy - 7, W - 1.4, 7, 'white');
  const g = svgEl('g', { transform: `translate(0 ${roomH})` }, root);
  const at = (px, py, s = 1) => saPen(svgEl('g', { transform: `translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${s.toFixed(3)})` }, g));
  const thing = (t) => t.art.d(at(t.x, t.y, t.s));
  wall.forEach(w => w.art.d(at(w.x, w.base)));
  placed.filter(t => t.rel === 'behind').forEach(thing);
  furniture.forEach(f => {
    const pen = at(f.x, 0);
    if (!['door', 'shower'].includes(f.type)) pen.shadow(0, f.art.w);
    f.art.d(pen);
    placed.filter(t => t.a === f && t.rel === 'in').forEach(thing);
    if (f.art.front) f.art.front(at(f.x, 0));
  });
  placed.filter(t => !['behind', 'in', 'front'].includes(t.rel)).forEach(thing);
  placed.filter(t => t.rel === 'front').forEach(thing);

  // 6. Nummern am Gegenstand, Namen (oder Lücken) darunter
  const labelled = [...wall.map(w => ({ it: w, x: w.x + w.art.w / 2, y: w.base - w.art.h + 2 })),
    ...furniture.map(f => ({ it: f, x: f.x + f.art.w / 2, y: f.art.peek ? -14 : f.type === 'chair' ? (placed.some(t => t.a === f && t.rel === 'on') ? -37 : -60) : f.type === 'wardrobe' ? -133 : Math.max(-tall(f) + 16, -tall(f) * 0.55 - 20) })),
    ...placed.map(t => ({ it: t, x: t.x + t.art.w * t.s + 3, y: t.y - t.art.h * t.s * 0.6 }))].filter(l => l.it.name);
  labelled.sort((p, q) => p.x - q.x);
  labelled.forEach((l, i) => {
    labelled.slice(0, i).forEach(o => { if (Math.abs(o.x - l.x) < 20 && Math.abs(o.y - l.y) < 20) l.y = o.y + (l.y >= o.y ? 21 : -21); });
    l.x = Math.max(12, Math.min(W - 12, l.x));
    const ng = svgEl('g', { transform: `translate(${l.x.toFixed(1)} ${l.y.toFixed(1)}) scale(${(1 / scale).toFixed(3)})` }, g);
    svgEl('circle', { r: 9.5, class: 'sa-num' }, ng);
    svgText(ng, 0, 4.2, String(i + 1), { anchor: 'middle', size: 12, weight: 700, cls: 'sa-num-t' });
  });
  let y = head + H * scale + 6;
  if (labelled.length) {
    const widest = Math.max(...labelled.map(l => figTextWidth(l.it.name)));
    const cols = Math.max(1, Math.min(4, labelled.length, Math.floor(FIG_W / Math.max(150, widest + 50))));
    const colW = FIG_W / cols, rowsN = Math.ceil(labelled.length / cols), rowH = labelled.some(l => l.it.blank) ? 30 : 21;
    labelled.forEach((l, i) => {
      const cx = Math.floor(i / rowsN) * colW + 8, cy = y + (i % rowsN + 1) * rowH - 6;
      svgText(svg, cx, cy, `${i + 1}`, { weight: 700 });
      svgLabel(svg, cx + 22, cy, l.it.name, { blank: !!l.it.blank, minWidth: colW - 48, maxWidth: colW - 48 });
    });
    y += rowsN * rowH + 6;
  }
  if (warn.length) svg.dataset.figProblem = [...new Set(warn)].slice(0, 4).join(', ');
  return { height: y };
}

/* ---------- Registrierung ---------- */

Object.assign(FIGURE_KINDS, {
  town: { label: 'Stadtplan', render: renderTownFigure, sizes: { small: 95, medium: 125, large: 155 } },
  room: { label: 'Raum', render: renderRoomFigure, minSize: 'medium' }
});

FIGURE_PROMPT_PARTS.push(`kind "town" (gezeichneter Stadtplan; Wegbeschreibungen, Orte in der Stadt, Ortspräpositionen, Kartenlesen): {"title":"optional","lang":"en"|"de"|"fr"|"es"|"it" (Sprache der Wegtexte),"rows":[[Feld,Feld,Feld],[Feld,Feld,Feld]],"streetsAcross":["High Street"],"streetsDown":["Baker Street","Park Road"],"start":{"street":"Baker Street","side":"bottom"|"top"|"left"|"right","label":"You are here"},"river":"optional Name","routes":[{"to":"Museum","from":"optional Ort, sonst start","show":"text"|"line"|"solution"}]}
  rows = Häuserblöcke von oben nach unten, je Reihe von links nach rechts (2–4 Reihen, 2–4 Spalten, alle Reihen gleich lang). Feld = {"type":"museum","name":"Museum","blank":false,"mark":"optional Nummer"} oder null (Bäume) oder eine Liste mit 2 Orten nebeneinander (nur bei höchstens 3 Spalten). Zwischen den Blöcken liegen die Straßen: streetsAcross (waagerecht, von oben nach unten) genau eine weniger als Reihen, streetsDown (senkrecht, von links nach rechts) genau eine weniger als Spalten; Straße als Lücke: {"name":"…","blank":true}. Norden ist oben, river fließt am unteren Rand. Jeder Name nur einmal.
  start: senkrechte Straße mit "bottom"/"top", waagerechte mit "left"/"right", oder {"place":"Bank"}.
  type: ${Object.keys(SA_PLACES).join(', ')}. "name" ist frei und steht in der Sprache des Blatts.
  Die App berechnet jeden Weg selbst und schreibt die Wegbeschreibung. Schreibe deshalb NIE eigene Wegbeschreibungen zum Plan in html oder solutionHtml, auch nicht als Lückentext, sondern nutze "routes" (höchstens 3, die App nennt sie Weg/Route A, B, C): "text" = Beschreibung steht für die Klasse unter dem Plan, das Ziel ist eine Lücke (Aufgabe: Wohin führt der Weg?); "line" = Weg ist eingezeichnet, die Klasse beschreibt ihn; "solution" = Weg und Beschreibung stehen nur in der Lösung (Aufgabe: Beschreibe den Weg zum …). Bei "line" und "solution" gibst du genug "lines" und lässt solutionHtml leer oder schreibst nur Bewertungshinweise. Der Plan gehört zu genau einer Aufgabe; folgende Aufgaben dürfen sich auf ihn beziehen, dann ohne neue Grafik. Lagefragen (next to, opposite, between) prüfst du an rows: gleiches Feld = nebeneinander, gleiche Spalte in der Nachbarreihe = gegenüber.
kind "room" (gezeichnetes Zimmer; Möbel und Gegenstände benennen, Ortspräpositionen): {"title":"optional","room":"bedroom"|"livingroom"|"kitchen"|"bathroom"|"classroom","furniture":[{"type":"bed","label":"bed","blank":true},{"type":"desk"}],"wall":[{"type":"window"},{"type":"picture","above":"bed"}],"things":[{"type":"cat","rel":"under","of":"desk"},{"type":"ball","rel":"between","of":["bed","desk"]}]}
  furniture stehen von links nach rechts in dieser Reihenfolge (2–6, am besten 3–4), wall = an der Wand (0–4), things = Gegenstände (0–8). rel: on, under, in, next to, in front of, behind, between (nur zwischen zwei direkt benachbarten Möbeln). Mit "label" bekommt etwas eine Nummer und der Name steht unter dem Bild, mit "blank":true als Lücke. Ohne "label" bleibt das Bild unbeschriftet: so bei Aufgaben wie „Where is the cat?“. Jede Aussage im Aufgabentext und in der Lösung muss genau zu rel und of passen; frage nur nach Dingen, die in der Grafik stehen.
  furniture: ${Object.keys(SA_FURNITURE).join(', ')}. wall: ${Object.keys(SA_WALL).join(', ')}. things: ${Object.keys(SA_THINGS).join(', ')}.
  on geht bei: ${Object.keys(SA_FURNITURE).filter(k => SA_FURNITURE[k].top).join(', ')}, wallshelf. under bei: ${Object.keys(SA_FURNITURE).filter(k => SA_FURNITURE[k].under).join(', ')}. in bei: ${Object.keys(SA_FURNITURE).filter(k => SA_FURNITURE[k].in).join(', ')}.`);
