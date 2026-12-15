// Rechenkern: Noten aus Punkten, Gewichtung, Notenschlüssel, Feiertage, Schulwochen.
// Die erwarteten Werte sind von Hand nachgerechnet; ändert sich hier etwas, ändert sich das Zeugnis.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');

test.beforeEach(async ({ context, page }) => {
  await serveApp(context);
  await seedStorage(context, { [KEYS.state]: sampleState() });
  await openApp(page);
});

test('Noten lesen: Tendenzen, Kommas, 15-Punkte-Skala, ungültige Eingaben', async ({ page }) => {
  const r = await page.evaluate(() => ({
    plus: parseGradeValue('2+', '1-6'), minus: parseGradeValue('3-', '1-6'), plain: parseGradeValue('4', '1-6'),
    comma: parseGradeValue('2,5', '1-6'), tooBig: parseGradeValue('7', '1-6'), text: parseGradeValue('abc', '1-6'),
    empty: parseGradeValue('', '1-6'), p15: parseGradeValue('12', '0-15'), p15bad: parseGradeValue('16', '0-15')
  }));
  expect(r.plus).toBeCloseTo(1.67, 2);
  expect(r.minus).toBeCloseTo(3.33, 2);
  expect(r.plain).toBe(4);
  expect(r.comma).toBe(2.5);
  expect(r.tooBig).toBeNull();
  expect(r.text).toBeNull();
  expect(r.empty).toBeNull();
  expect(r.p15).toBe(12);
  expect(r.p15bad).toBeNull();
});

test('Punkte linear in Noten umrechnen', async ({ page }) => {
  const r = await page.evaluate(() => {
    const a = { mode: 'points', maxPoints: 40 };
    return { full: parseGradeValue('40', '1-6', a), half: parseGradeValue('20', '1-6', a), zero: parseGradeValue('0', '1-6', a),
      over: parseGradeValue('45', '1-6', a), p15: parseGradeValue('20', '0-15', a), neg: parseGradeValue('-1', '1-6', a) };
  });
  expect(r.full).toBe(1);
  expect(r.half).toBe(3.5);
  expect(r.zero).toBe(6);
  expect(r.over).toBe(1);
  expect(r.p15).toBe(7.5);
  expect(r.neg).toBeNull();
});

test('Notenschlüssel mit festen Grenzen (halbe Punkte aufgerundet)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const a = { mode: 'points', maxPoints: 40, gradeKey: { thresholds: [87, 73, 59, 45, 18] } };
    return {
      mins: [87, 73, 59, 45, 18].map(p => gradeKeyMinPoints(p, 40)),
      g: ['35', '34.5', '29.5', '24', '18', '17.5', '7.5', '7'].map(x => parseGradeValue(x, '1-6', a))
    };
  });
  expect(r.mins).toEqual([35, 29.5, 24, 18, 7.5]);
  expect(r.g).toEqual([1, 2, 2, 3, 4, 5, 5, 6]);
});

test('Gesamtnote mit Kategorien und Gewichten', async ({ page }) => {
  const r = await page.evaluate(() => {
    const c = state.courses[0];
    return c.students.map(s => computeStudentResults(c, s));
  });
  // Quirinus: 37/40 → 1,375; 2+ → 1,67; Kategorien je 50 %
  expect(r[0].catAverages.cat_s).toBeCloseTo(1.375, 3);
  expect(r[0].catAverages.cat_m).toBeCloseTo(1.67, 2);
  expect(r[0].total).toBeCloseTo(1.5225, 3);
  // Philippa: 21/40 → 3,375; 4- → 4,33
  expect(r[1].total).toBeCloseTo((3.375 + 4.33) / 2, 3);
});

test('Kategorie ohne Noten zählt nicht mit, Gewicht innerhalb der Kategorie wirkt', async ({ page }) => {
  const r = await page.evaluate(() => {
    const c = JSON.parse(JSON.stringify(state.courses[0]));
    c.assessments.push({ id: 'ass_3', title: 'Test', categoryId: 'cat_s', weight: 0.5, mode: 'direct', maxPoints: 0 });
    const onlyWritten = { grades: { ass_1: '40', ass_3: '4' } };
    const none = { grades: {} };
    return { a: computeStudentResults(c, onlyWritten), b: computeStudentResults(c, none) };
  });
  // (1·1 + 4·0,5) / 1,5 = 2; mündlich leer → Gesamtnote = schriftlich
  expect(r.a.catAverages.cat_s).toBeCloseTo(2, 6);
  expect(r.a.catAverages.cat_m).toBeNull();
  expect(r.a.total).toBeCloseTo(2, 6);
  expect(r.b.total).toBeNull();
});

test('Ostern und Feiertage je Bundesland', async ({ page }) => {
  const r = await page.evaluate(() => ({
    easter: [2026, 2027, 2028].map(scEaster),
    nw: scPublicHolidays('NW', 2026).map(h => h.date),
    be: scPublicHolidays('BE', 2026).map(h => h.date),
    sn: scPublicHolidays('SN', 2026).filter(h => h.name === 'Buß- und Bettag').map(h => h.date)
  }));
  expect(r.easter).toEqual(['2026-04-05', '2027-03-28', '2028-04-16']);
  expect(r.nw).toContain('2026-06-04');   // Fronleichnam
  expect(r.nw).toContain('2026-11-01');   // Allerheiligen
  expect(r.be).not.toContain('2026-06-04');
  expect(r.be).toContain('2026-03-08');   // Frauentag
  expect(r.sn).toEqual(['2026-11-18']);
});

test('Schulwochen überspringen Ferien (NRW, Herbst 2026)', async ({ page }) => {
  const r = await page.evaluate(() => {
    const c = state.courses[0];
    const weeks = scSchoolWeeks('2026-09-28', '2026-11-08', c);
    const free = scDayInfo('2026-10-20', c);
    return { weeks, free };
  });
  expect(r.free && r.free.kind).toBe('ferien');
  // Die zwei Wochen Herbstferien fehlen, die anderen Wochen bleiben
  expect(r.weeks.length).toBe(4);
  expect(r.weeks).not.toContain('2026-10-19');
});
