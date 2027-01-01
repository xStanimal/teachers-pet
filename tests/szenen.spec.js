// Gezeichnete Szenen: Stadtplan mit berechneten Wegen und Raum mit Möbeln (figures-scenes.js).
const { test, expect } = require('@playwright/test');
const { serveApp, openApp } = require('./support/app');

test.beforeEach(async ({ context, page }) => { await serveApp(context); await openApp(page); });

/* Zeichnet eine Grafik im Blatt und liefert Texte, Hinweise und Wegbeschreibungen */
const draw = (page, kind, spec, solution = false) => page.evaluate(([k, sp, sol]) => {
  const sheet = document.createElement('div');
  sheet.className = 'a4-sheet ws-color' + (sol ? '' : ' hide-solutions');
  document.body.prepend(sheet);
  const fig = createFigureElement(normalizeAiFigure({ kind: k, size: 'medium', caption: '', specJson: JSON.stringify(sp) }));
  sheet.appendChild(fig);
  renderFigureInto(fig);
  const seen = (sel) => [...fig.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(e => e.textContent.replace(/\s+/g, ' ').trim());
  const r = { texts: seen('svg text'), ways: seen('.ws-route'), lines: seen('.sa-route-line').length, warn: seen('.ws-figure-warn').join(), error: seen('.ws-figure-errmsg').join(), html: fig.innerHTML };
  sheet.remove();
  return r;
}, [kind, spec, solution]);

const TOWN = {
  lang: 'en',
  rows: [['Museum', { type: 'park', name: 'Hyde Park' }, 'Cinema'], ['Bank', [{ type: 'library', name: 'Library' }, { type: 'post', name: 'Post Office' }], 'Café'], ['Supermarket', { type: 'station', name: 'Train Station' }, 'Bookshop']],
  streetsAcross: ['High Street', 'Station Road'], streetsDown: ['Baker Street', 'Park Road'],
  start: { street: 'Baker Street', side: 'bottom', label: 'You are here' }
};

test('Stadtplan: Wege sind richtig berechnet, Ziel und Lösung nur auf dem Lösungsblatt', async ({ page }) => {
  const spec = { ...TOWN, routes: [{ to: 'Cinema', show: 'text' }, { to: 'Bank', show: 'line' }, { from: 'Train Station', to: 'Museum', show: 'solution' }] };
  const stu = await draw(page, 'town', spec);
  expect(stu.warn + stu.error).toBe('');
  expect(stu.texts).toEqual(expect.arrayContaining(['Museum', 'Hyde Park', 'High Street', 'You are here']));
  expect(stu.lines).toBe(1);
  expect(stu.ways).toEqual(['Route A: Go straight on along Baker Street. Take the second street on the right (High Street). It is the second place on the left. Destination:' + (stu.ways[0].endsWith('Cinema') ? ' Cinema' : '')]);
  const sol = await draw(page, 'town', spec, true);
  expect(sol.lines).toBe(3);
  expect(sol.ways[0]).toContain('Destination: Cinema');
  expect(sol.ways[1]).toContain('Take the first street on the left (Station Road). It is the first place on the right.');
  expect(sol.ways[2]).toContain('Start: Train Station. Come out of the building and turn left into Station Road. Take the first street on the right (Baker Street). Take the first street on the left (High Street). It is the first place on the right.');
});

/* Unabhängige Gegenprobe: die Schritte auf dem Plan nachlaufen und schauen, wo man ankommt */
test('Stadtplan: wer der Beschreibung folgt, kommt von überall am Ziel an', async ({ page }) => {
  const bad = await page.evaluate((base) => {
    const wrong = [];
    const four = { rows: [0, 1, 2, 3].map(r => [0, 1, 2, 3].map(c => r === 2 && c === 1 ? null : `P${'abcd'[r]}${'abcd'[c]}`)), streetsAcross: ['Ha', 'Hb', 'Hc'], streetsDown: ['Va', 'Vb', 'Vc'] };
    for (const spec of [base, four]) {
      const m = townModel(spec);
      const starts = [...m.down.flatMap(s => ['top', 'bottom'].map(side => ({ street: s.name, side }))), ...m.across.flatMap(s => ['left', 'right'].map(side => ({ street: s.name, side }))), ...m.places.map(p => ({ place: p.name }))];
      for (const st of starts) for (const to of m.places) {
        const start = townStart(m, st);
        if (start.place === to) continue;
        const { steps } = townRoute(m, start, to);
        // Blickrichtung als 0 = Nord, 1 = Ost, 2 = Süd, 3 = West
        let x, y, d;
        const go = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        if (start.place) { x = start.place.x; y = m.hy[start.place.street]; d = start.place.r > start.place.street ? 0 : 2; }
        else if (start.v !== undefined) { x = m.vx[start.v]; y = start.side === 'top' ? -50 : 9999; d = start.side === 'top' ? 2 : 0; }
        else { y = m.hy[start.h]; x = start.side === 'left' ? -50 : 9999; d = start.side === 'left' ? 1 : 3; }
        const rot = (side) => { d = (d + (side === 'left' ? 3 : 1)) % 4; };
        let found = null;
        steps.forEach(s => {
          if (s.do === 'leave') rot(s.side);
          if (s.do === 'turn') {
            const [gx, gy] = go[d];
            const ahead = (gx ? m.vx.filter(v => (v - x) * gx > 0.1) : m.hy.filter(v => (v - y) * gy > 0.1)).sort((a, b) => (a - b) * (gx || gy));
            if (gx) x = ahead[s.n - 1]; else y = ahead[s.n - 1];
            rot(s.side);
          }
          if (s.do === 'opposite') found = m.places.find(p => Math.abs(p.x - x) < 1 && p !== start.place && Math.abs(p.r - start.place.r) === 1 && (p.r + start.place.r - 1) / 2 === start.place.street);
          if (s.do === 'arrive') {
            const north = (d === 1) === (s.side === 'left');
            const j = m.hy.indexOf(y), gx = go[d][0];
            found = m.places.filter(p => p.r === (north ? j : j + 1) && (p.x - x) * gx > 0.5).sort((a, b) => (a.x - b.x) * gx)[s.n - 1];
          }
        });
        if (found !== to) wrong.push(`${JSON.stringify(st)} → ${to.name}: ${found && found.name}`);
      }
    }
    return wrong;
  }, TOWN);
  expect(bad).toEqual([]);
});

test('Stadtplan: Lücken, lange Namen, unbekannte Ziele und zu kleine Pläne', async ({ page }) => {
  const spec = {
    lang: 'de', rows: [[{ type: 'rathaus', name: 'Rathaus', blank: true }, 'Spielplatz', 'Kirche', 'Tierpark'], ['Bahnhof', null, 'Goethe-Gymnasium am Stadtpark', 'Feuerwehr']],
    streetsAcross: [{ name: 'Hauptstraße', blank: true }], streetsDown: ['Gartenweg', 'Ringstraße', 'Karl-Friedrich-Schinkel-Allee'], start: { street: 'Hauptstraße', side: 'left', label: 'Start' }
  };
  const stu = await draw(page, 'town', spec);
  expect(stu.warn + stu.error).toBe('');
  expect(stu.texts).not.toContain('Rathaus');
  expect(stu.texts).not.toContain('Hauptstraße');
  expect((await draw(page, 'town', spec, true)).texts).toEqual(expect.arrayContaining(['Rathaus', 'Hauptstraße']));
  expect((await draw(page, 'town', { ...spec, routes: [{ to: 'Flughafen' }] })).warn).toContain('Flughafen');
  expect((await draw(page, 'town', { rows: [['Bank', 'Museum']] })).error).toContain('mindestens 2 Reihen');
});

test('Ort im Dialog umbenennen: der Weg führt weiter dorthin', async ({ page }) => {
  const r = await page.evaluate((spec) => {
    const after = JSON.parse(JSON.stringify(spec));
    after.rows[0][2] = 'Odeon'; after.streetsDown[0] = 'Abbey Road';
    townKeepLinks(spec, after);
    return [after.routes[0].to, after.start.street];
  }, { ...TOWN, routes: [{ to: 'Cinema' }] });
  expect(r).toEqual(['Odeon', 'Abbey Road']);
});

test('Namen der KI bleiben reiner Text', async ({ page }) => {
  const evil = '<img src=x onerror=alert(1)>';
  const r = await draw(page, 'town', { ...TOWN, title: evil, rows: [[{ type: 'bank', name: evil }, 'Museum'], ['Park', 'Café']], streetsDown: [evil], streetsAcross: ['constructor'], routes: [{ to: 'Museum', show: 'text' }] });
  expect(r.html).not.toContain('<img');
  expect((await draw(page, 'room', { title: evil, furniture: [{ type: 'bed', label: evil }, { type: 'constructor' }] })).html).not.toContain('<img');
});

const ROOM = {
  room: 'bedroom', furniture: [{ type: 'bed', label: 'bed', blank: true }, { type: 'desk', label: 'desk' }, 'wardrobe'], wall: ['window', { type: 'picture', above: 'bed' }],
  things: [{ type: 'cat', rel: 'under', of: 'desk' }, { type: 'red ball', rel: 'between', of: ['bed', 'desk'] }, { type: 'teddy', rel: 'on', of: 'bed' }, { type: 'Schuhe', rel: 'vor', of: 'bed' }, { type: 'T-Shirt', rel: 'in', of: 'wardrobe' }]
};

test('Raum: nummerierte Namen, Lücken im Schülerblatt, Lösung daneben', async ({ page }) => {
  const stu = await draw(page, 'room', ROOM);
  expect(stu.warn + stu.error).toBe('');
  expect(stu.texts).toContain('desk');
  expect(stu.texts).not.toContain('bed');
  expect((await draw(page, 'room', ROOM, true)).texts).toContain('bed');
});

test('Raum: Unmögliches wird gemeldet, damit die KI oder die Lehrkraft nachbessert', async ({ page }) => {
  const r = await draw(page, 'room', { ...ROOM, things: [{ type: 'cat', rel: 'under', of: 'wardrobe' }, { type: 'ball', rel: 'between', of: ['bed', 'wardrobe'] }, { type: 'Raumschiff', rel: 'on', of: 'bed' }] });
  expect(r.warn).toContain('unter „wardrobe“');
  expect(r.warn).toContain('kein freier Platz');
  expect(r.warn).toContain('Raumschiff');
  expect((await draw(page, 'room', { things: [] })).error).toContain('fehlen Möbel');
});

test('Alle Orte, Möbel und Gegenstände lassen sich zeichnen, alle Kurznamen führen zu einer Zeichnung', async ({ page }) => {
  const r = await page.evaluate(() => {
    const bad = [];
    const svg = svgEl('svg', {});
    const pen = () => saPen(svgEl('g', {}, svg));
    Object.entries(SA_PLACES).forEach(([k, p]) => p.area ? p.area(pen(), 100, 86) : p.d(pen(), k));
    [SA_FURNITURE, SA_WALL, SA_THINGS].forEach(lib => Object.values(lib).forEach(a => { a.d(pen()); if (a.front) a.front(pen()); }));
    const nan = [...svg.querySelectorAll('*')].filter(e => [...e.attributes].some(a => /NaN|undefined/.test(a.value))).length;
    Object.entries(SA_PLACE_ALIASES).forEach(([a, t]) => { if (!SA_PLACES[t]) bad.push(a); });
    Object.entries(SA_ROOM_ALIASES).forEach(([a, t]) => { if (!SA_FURNITURE[t] && !SA_WALL[t] && !SA_THINGS[t]) bad.push(a); });
    const css = [...document.styleSheets].flatMap(s => [...s.cssRules]).map(x => x.selectorText || '').join(' ');
    const classes = new Set([...svg.querySelectorAll('[class]')].flatMap(e => [...e.classList]).filter(c => c.startsWith('sa-')));
    return { bad, nan, missing: [...classes].filter(c => !css.includes('.' + c)) };
  });
  expect(r).toEqual({ bad: [], nan: 0, missing: [] });
});
