// Schaubilder für Geschichte und Politik: Verfassungen, Gesellschaftspyramide, Sitzverteilung (figures-society.js).
const { test, expect } = require('@playwright/test');
const { serveApp, openApp } = require('./support/app');

test.beforeEach(async ({ context, page }) => { await serveApp(context); await openApp(page); });

const draw = (page, kind, spec, solution = false) => page.evaluate(([k, sp, sol]) => {
  const sheet = document.createElement('div');
  sheet.className = 'a4-sheet ws-color' + (sol ? '' : ' hide-solutions');
  document.body.prepend(sheet);
  const fig = createFigureElement(normalizeAiFigure({ kind: k, size: 'medium', caption: '', specJson: JSON.stringify(sp) }));
  sheet.appendChild(fig);
  renderFigureInto(fig);
  const seen = (sel) => [...fig.querySelectorAll(sel)].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(e => e.textContent.replace(/\s+/g, ' ').trim());
  // Pfeiltexte dürfen nicht in Kästen ragen, Texte nicht aus ihrem Kasten
  const box = (e) => e.getBoundingClientRect();
  const organs = [...fig.querySelectorAll('.so-organ')];
  const inside = [];
  fig.querySelectorAll('.so-link text').forEach(t => organs.forEach(o => {
    const a = box(t), b = box(o.querySelector('rect'));
    if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) inside.push(t.textContent);
  }));
  organs.forEach(o => o.querySelectorAll('text').forEach(t => { const a = box(t), b = box(o.querySelector('rect')); if (a.left < b.left - 1 || a.right > b.right + 1 || a.top < b.top - 1 || a.bottom > b.bottom + 1) inside.push(t.textContent); }));
  const r = { texts: seen('svg text'), seats: fig.querySelectorAll('circle.so-seat').length, warn: seen('.ws-figure-warn').join(), error: seen('.ws-figure-errmsg').join(), inside };
  sheet.remove();
  return r;
}, [kind, spec, solution]);

test('alle Vorlagen zeichnen ohne Hinweis, Texte liegen frei, auch mit allen Lücken', async ({ page }) => {
  const lib = await page.evaluate(() => ({
    state: Object.entries(SO_STATES).map(([k, T]) => ({ template: k, blank: Object.values(T.organs).map(o => o[0]), blankLinks: T.links.map(l => soPlain(l[2])) })),
    society: Object.entries(SO_SOCIETIES).map(([k, T]) => ({ template: k, blank: T.levels.flatMap(l => [l.name, l.share].filter(Boolean)) })),
    parliament: Object.keys(SO_PARLIAMENTS).map(k => ({ template: k }))
  }));
  for (const [kind, list] of Object.entries(lib)) for (const spec of list) {
    for (const s of [{ template: spec.template }, spec]) {
      const r = await draw(page, kind, s, true);
      expect([spec.template, r.warn, r.error, r.inside]).toEqual([spec.template, '', '', []]);
    }
  }
});

test('Verfassung: Lücken nur im Schülerblatt leer, falsche Lücke wird gemeldet', async ({ page }) => {
  const spec = { template: 'weimar', blank: ['Reichstag'], blankLinks: ['kann Einspruch erheben'] };
  const stu = await draw(page, 'state', spec);
  expect(stu.texts).toContain('Reichspräsident');
  expect(stu.texts).not.toContain('Reichstag');
  expect(stu.texts.join(' ')).not.toContain('erheben');
  const sol = await draw(page, 'state', spec, true);
  expect(sol.texts).toContain('Reichstag');
  expect(sol.texts.join(' ')).toContain('erheben');
  expect((await draw(page, 'state', { template: 'weimar', blank: ['Bundestag'] })).warn).toContain('kein Feld');
  expect((await draw(page, 'state', { template: 'atlantis' })).error).toContain('Unbekanntes Verfassungsschaubild');
});

test('Pfeile verweisen nur auf vorhandene Organe', async ({ page }) => {
  expect(await page.evaluate(() => Object.entries(SO_STATES).flatMap(([k, T]) => T.links.filter(l => !T.organs[l[0]] || !T.organs[l[1]]).map(l => k + ':' + l[2])))).toEqual([]);
});

test('Sitzverteilung: Summen, Mehrheit und Bündnisse', async ({ page }) => {
  const totals = await page.evaluate(() => Object.fromEntries(Object.entries(SO_PARLIAMENTS).map(([k, T]) => [k, Object.values(T.seats).reduce((a, b) => a + b, 0)])));
  expect(totals).toEqual({ bundestag2025: 630, nationalversammlung1919: 421, reichstag1928: 491, reichstag1930: 577, reichstag1932juli: 608, reichstag1932november: 584, reichstag1933: 647 });
  const spec = { template: 'bundestag2025', majority: true, coalitions: [['CDU/CSU', 'SPD'], ['SPD', 'Grüne', 'Die Linke']] };
  const sol = await draw(page, 'parliament', spec, true);
  expect(sol.seats).toBe(630);
  expect(sol.texts).toEqual(expect.arrayContaining(['ab 316 von 630 Sitzen', '328 Sitze, Mehrheit', '269 Sitze, keine Mehrheit']));
  const stu = await draw(page, 'parliament', spec);
  expect(stu.texts.join(' ')).not.toContain('316');
  expect(stu.texts).toContain('CDU/CSU + SPD:');
  // 1930 darf nicht mit 1928 verwechselt werden; DDP hieß dann Staatspartei
  const r30 = await draw(page, 'parliament', { template: 'reichstag1930', coalitions: [['SPD', 'Zentrum', 'DDP']] }, true);
  expect(r30.seats).toBe(577);
  expect(r30.texts).toContain('231 Sitze, keine Mehrheit');
});

test('Sitze aus Stimmen: Sainte-Laguë mit Sperrklausel, geprüft an der Bundestagswahl 2025', async ({ page }) => {
  const r = await page.evaluate(() => {
    const p = [['CDU/CSU', 28.5], ['AfD', 20.8], ['SPD', 16.4], ['Grüne', 11.6], ['Linke', 8.8], ['BSW', 4.98], ['FDP', 4.3], ['Sonstige', 4.62]].map(([name, votes]) => ({ name, votes }));
    return [soSeatsFromVotes(p, 629, 5), soSeatsFromVotes([{ votes: 41000 }, { votes: 30000 }, { votes: 25000 }, { votes: 4000 }], 20, 5)];
  });
  [208, 152, 120, 85, 64, 0, 0, 0].forEach((s, i) => expect(Math.abs(r[0][i] - s)).toBeLessThanOrEqual(1));
  expect(r[1]).toEqual([9, 6, 5, 0]);
});

test('Pyramide mit eigenen Schichten; fremde Texte bleiben Text; unbekannte Figur wird gemeldet', async ({ page }) => {
  const r = await draw(page, 'society', { title: '<img src=x onerror=alert(1)>', levels: [{ name: 'Fabrikbesitzer', people: ['Fabrikant'] }, { name: 'Arbeiter', people: ['worker', 'Drache'], share: 'ca. 80 %' }], blank: ['ca. 80 %'] });
  expect(r.texts).toContain('<img src=x onerror=alert(1)>');
  expect(r.texts).not.toContain('ca. 80 %');
  expect(r.warn).toContain('Figur „Drache“ gibt es nicht');
});

test('Bearbeiten: Vorlage lässt sich auswählen', async ({ page }) => {
  await page.evaluate(() => {
    const el = createFigureElement({ kind: 'state', size: 'medium', caption: '', spec: { template: 'weimar', blank: [] } });
    el.id = 'probe'; document.body.prepend(el);
    openFigureEditor(el.querySelector('button'));
  });
  await page.locator('#figEditFields select').selectOption('eu');
  await page.evaluate(() => saveFigureEditor());
  expect(await page.evaluate(() => [readFigureData(document.getElementById('probe')).spec.template, document.getElementById('probe').textContent.includes('Kommission')])).toEqual(['eu', true]);
});

test('Prompt nennt die Vorlagen nur in passenden Fächern', async ({ page }) => {
  const r = await page.evaluate(() => ['Geschichte 9b', 'Mathe 9b', ''].map(name => getFigurePromptGuide(name ? { name } : null).includes('Verfassungsschaubild; fertige')));
  expect(r).toEqual([true, false, true]);
  const g = await page.evaluate(() => getFigurePromptGuide({ name: 'Geschichte 9b' }));
  expect(g).toContain('Reichsrat → Reichstag: kann Einspruch erheben');
});

const OWN = {
  title: 'Großbritannien',
  organs: [{ id: 'k', name: 'König/in', icon: 'crown', row: 1, col: 1 }, { id: 'pm', name: 'Premierminister/in', note: 'leitet die Regierung', icon: 'person', row: 1, col: 2 },
    { id: 'kab', name: 'Kabinett', icon: 'government', row: 1, col: 3 }, { id: 'ul', name: 'Unterhaus', icon: 'parliament', row: 2, col: 2 }, { id: 'v', name: 'Wahlberechtigte', icon: 'ballot', row: 3, col: 'all' }],
  links: [{ from: 'k', to: 'pm', label: 'ernennt' }, { from: 'ul', to: 'kab', label: 'kontrolliert' }, { from: 'v', to: 'ul', label: 'wählen' }]
};

test('eigenes Verfassungsschaubild der KI: Felder, Pfeile und Lücken', async ({ page }) => {
  const spec = { ...OWN, blank: ['Unterhaus'], blankLinks: ['kontrolliert'] };
  const stu = await draw(page, 'state', spec), sol = await draw(page, 'state', spec, true);
  expect([stu.warn, stu.error, sol.warn, sol.inside]).toEqual(['', '', '', []]);
  expect(stu.texts).toEqual(expect.arrayContaining(['Großbritannien', 'Kabinett', 'ernennt', 'wählen']));
  expect(stu.texts).not.toContain('Unterhaus');
  expect(stu.texts).not.toContain('kontrolliert');
  expect(sol.texts).toEqual(expect.arrayContaining(['Unterhaus', 'kontrolliert']));
  expect((await draw(page, 'state', { ...OWN, links: [{ from: 'x', to: 'pm', label: 'ernennt' }] })).warn).toContain('verweist auf kein Feld');
});

test('eigenes Verfassungsschaubild: Pfeile laufen nie durch Kästen, keiner geht verloren', async ({ page }) => {
  const bad = await page.evaluate(() => {
    let seed = 7;
    const rnd = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    const out = [];
    for (let run = 0; run < 300; run++) {
      const n = 3 + rnd(8), organs = [], links = [];
      for (let i = 0; i < n; i++) organs.push({ id: 'o' + i, name: ['Parlament', 'Oberstes Gericht', 'Präsident/in', 'Nationalversammlung'][rnd(4)] + ' ' + i, note: rnd(2) ? 'ein kurzer Zusatz dazu' : '', icon: 'council', row: 1 + rnd(4), col: 1 + rnd(3) });
      if (rnd(2)) organs.push({ id: 'v', name: 'Wahlberechtigte', icon: 'ballot', row: 9, col: 'all' });
      for (let i = 0; i < 2 + rnd(11); i++) links.push({ from: organs[rnd(organs.length)].id, to: organs[rnd(organs.length)].id, label: ['wählen', 'ernennt Mitglieder', 'kann auflösen', 'kontrolliert'][rnd(4)] });
      const warn = [], T = soOwnState({ organs, links }, warn), boxes = Object.values(T.organs).map(o => o.slice(3));
      boxes.forEach(([x, y, w, h], i) => {
        if (x < -0.5 || x + w > 700.5) out.push(run + ' Kasten außerhalb');
        boxes.slice(i + 1).forEach(([X, Y, W, H]) => { if (x < X + W && X < x + w && y < Y + H && Y < y + h) out.push(run + ' Kästen übereinander'); });
      });
      if (T.links.length !== links.filter(l => l.from !== l.to).length) out.push(run + ' Pfeil fehlt');
      T.links.forEach(([, , text, o]) => {
        if (!o.lab) out.push(run + ' ohne Text ' + text);
        o.pts.slice(1).forEach((q, i) => {
          const p = o.pts[i], a = [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1])];
          if (p[0] !== q[0] && p[1] !== q[1]) out.push(run + ' schräg');
          if (!a.every(Number.isFinite) || a[0] < 0 || a[2] > 700 || a[1] < 0) out.push(run + ' Pfeil außerhalb');
          boxes.forEach(([x, y, w, h]) => { if (a[0] < x + w - 1 && a[2] > x + 1 && a[1] < y + h - 1 && a[3] > y + 1) out.push(run + ' Pfeil durch Kasten'); });
        });
      });
    }
    return [...new Set(out)].slice(0, 10);
  });
  expect(bad).toEqual([]);
});

test('Hinweis „bitte prüfen“ nur bei eigenem Inhalt der KI, abhakbar und nie im Druck', async ({ page }) => {
  const r = await page.evaluate((own) => {
    const sheet = document.createElement('div');
    sheet.className = 'a4-sheet';
    document.body.prepend(sheet);
    const make = (kind, spec, ai = true) => {
      const fig = ai ? normalizeAiFigure({ kind, size: 'medium', specJson: JSON.stringify(spec) }) : { kind, size: 'medium', caption: '', spec };
      const el = createFigureElement(fig); sheet.append(el); return el;
    };
    const note = (el) => !!el.querySelector('.ws-figure-note');
    const el = make('state', own);
    const res = {
      own: note(el), print: el.querySelector('.ws-figure-note').classList.contains('no-print'),
      template: note(make('state', { template: 'weimar' })), teacher: note(make('state', own, false)),
      pyramid: note(make('society', { levels: [{ name: 'A' }, { name: 'B' }] })), diagram: note(make('diagram', { layout: 'cycle', nodes: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], edges: [] })),
      seats: note(make('parliament', { template: 'reichstag1930' }))
    };
    el.querySelector('.ws-figure-note button').click();
    res.after = note(el);
    renderFigureInto(el);
    res.redrawn = note(el);
    return res;
  }, OWN);
  expect(r).toEqual({ own: true, print: true, template: false, teacher: false, pyramid: true, diagram: true, seats: false, after: false, redrawn: false });
});

test('Wortliste nennt genau die fehlenden Begriffe; leere Lücke im einfachen Schaubild wird gemeldet', async ({ page }) => {
  const r = await draw(page, 'state', { template: 'ddr', blank: ['Volkskammer', 'SED'], blankLinks: ['wählt'], words: true });
  expect([r.warn, r.error]).toEqual(['', '']);
  expect(r.texts.filter(t => t.includes('•'))).toEqual(['SED • Volkskammer • wählt']);
  expect((await draw(page, 'state', { template: 'ddr', blank: ['SED'] })).texts).not.toContain('Wortliste:');
  expect((await draw(page, 'society', { template: 'staende1789', blank: ['ca. 98 %'], words: true })).texts).toEqual(expect.arrayContaining(['Wortliste:', 'ca. 98 %']));
  const d = (label) => draw(page, 'diagram', { layout: 'top-down', nodes: [{ id: 'a', label: 'Start' }, { id: 'b', label, blank: true }], edges: [{ from: 'a', to: 'b' }] });
  expect((await d('')).warn).toContain('Lücke ohne Lösungswort');
  expect((await d('Ziel')).warn).toBe('');
});

test('eigene Wortliste der KI in der Aufgabe fällt weg, die App druckt die passende', async ({ page }) => {
  const r = await page.evaluate(() => {
    const run = (html, kind = 'state') => { const fig = { kind, spec: { template: 'ddr', blank: ['SED'] } }; return [soTidyTask(html, fig), fig.spec.words]; };
    return [
      run('<p>Ergänze das Schaubild.</p><p><b>Begriffe:</b> Regierungschef, Oberhaus, Unterhaus</p>'),
      run('<p>Ergänze.</p><p>Folgende Begriffe fehlen:</p><p>Politbüro • Volkskammer • entsenden</p><p>Viel Erfolg!</p>'),
      run('<p>Erkläre diese Begriffe: Volkskammer, SED und Blockpartei.</p><p>Begriffe klären: siehe Buch</p>'),
      run('<p>Begriffe: a, b, c</p>', 'diagram')
    ];
  });
  expect(r).toEqual([
    ['<p>Ergänze das Schaubild.</p>', true], ['<p>Ergänze.</p><p>Viel Erfolg!</p>', true],
    ['<p>Erkläre diese Begriffe: Volkskammer, SED und Blockpartei.</p><p>Begriffe klären: siehe Buch</p>', undefined], ['<p>Begriffe: a, b, c</p>', undefined]
  ]);
});

test('Großbritannien hat eine geprüfte Vorlage, auch unter üblichen Namen und auf Englisch', async ({ page }) => {
  const r = await draw(page, 'state', { template: 'Vereinigtes Königreich', blank: ['Unterhaus'], blankLinks: ['ernennt'], words: true });
  expect(r.texts).toEqual(expect.arrayContaining(['Oberhaus', 'Wortliste:', 'ernennt • Unterhaus']));
  expect((await draw(page, 'state', { template: 'UK_en' })).texts).toContain('House of Commons');
  expect(await page.evaluate(() => ['Großbritannien', 'grossbritannien_en'].map(template => figIsOwnContent({ kind: 'state', spec: { template } })))).toEqual([false, false]);
});
