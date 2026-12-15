/* =========================================================
   SCHULJAHR, FERIEN, FEIERTAGE (je Bundesland)
   Ferien aus dem KMK-Ferienkalender (Schuljahr 2026/2027, Stand 09.10.2025) und der
   KMK-Sommerferienregelung 2025–2030 (Beschluss vom 09.12.2021). Gesetzliche Feiertage werden
   berechnet. Eigene freie Tage (bewegliche Ferientage, pädagogischer Tag) und der Halbjahreswechsel
   liegen in state.schoolCalendar (normaler Zustand, enthält keine Schülerdaten).
   Das Bundesland kommt aus den Klassenprofilen (classprofile.js), außer es ist im Dialog fest gewählt.
   Wird vor app.js geladen, nutzt dessen Funktionen erst zur Laufzeit.
   ========================================================= */

const SC_SOURCE = 'KMK-Ferienkalender 2026/2027 (Stand 09.10.2025) und KMK-Sommerferienregelung 2025–2030';
const SC_SOURCE_URL = 'https://www.kmk.org/service/ferienregelung/ferienkalender.html';

/* Sommerferien [erster, letzter Ferientag] */
const SC_SUMMER = {
  2026: { BW: ['2026-07-30', '2026-09-12'], BY: ['2026-08-03', '2026-09-14'], BE: ['2026-07-09', '2026-08-22'], BB: ['2026-07-09', '2026-08-22'],
    HB: ['2026-07-02', '2026-08-12'], HH: ['2026-07-09', '2026-08-19'], HE: ['2026-06-29', '2026-08-07'], MV: ['2026-07-13', '2026-08-22'],
    NI: ['2026-07-02', '2026-08-12'], NW: ['2026-07-20', '2026-09-01'], RP: ['2026-06-29', '2026-08-07'], SL: ['2026-06-29', '2026-08-07'],
    SN: ['2026-07-04', '2026-08-14'], ST: ['2026-07-04', '2026-08-14'], SH: ['2026-07-06', '2026-08-15'], TH: ['2026-07-04', '2026-08-14'] },
  2027: { BW: ['2027-07-29', '2027-09-11'], BY: ['2027-08-02', '2027-09-13'], BE: ['2027-07-01', '2027-08-14'], BB: ['2027-07-01', '2027-08-14'],
    HB: ['2027-07-08', '2027-08-18'], HH: ['2027-07-01', '2027-08-11'], HE: ['2027-06-28', '2027-08-06'], MV: ['2027-07-05', '2027-08-14'],
    NI: ['2027-07-08', '2027-08-18'], NW: ['2027-07-19', '2027-08-31'], RP: ['2027-06-28', '2027-08-06'], SL: ['2027-06-28', '2027-08-06'],
    SN: ['2027-07-10', '2027-08-20'], ST: ['2027-07-10', '2027-08-20'], SH: ['2027-07-03', '2027-08-14'], TH: ['2027-07-10', '2027-08-20'] },
  2028: { BW: ['2028-07-27', '2028-09-09'], BY: ['2028-07-31', '2028-09-11'], BE: ['2028-07-01', '2028-08-12'], BB: ['2028-06-29', '2028-08-12'],
    HB: ['2028-07-20', '2028-08-30'], HH: ['2028-07-01', '2028-08-11'], HE: ['2028-07-03', '2028-08-11'], MV: ['2028-06-26', '2028-08-05'],
    NI: ['2028-07-20', '2028-08-30'], NW: ['2028-07-10', '2028-08-22'], RP: ['2028-07-03', '2028-08-11'], SL: ['2028-07-03', '2028-08-11'],
    SN: ['2028-07-22', '2028-09-01'], ST: ['2028-07-22', '2028-09-01'], SH: ['2028-06-24', '2028-08-05'], TH: ['2028-07-22', '2028-09-01'] }
};

/* Ferien im Schuljahr (Schlüssel = Startjahr), ohne Sommer: [Name, erster, letzter Tag] */
const SC_HOLIDAYS = {
  2026: {
    BW: [['Herbstferien', '2026-10-26', '2026-10-31'], ['Weihnachtsferien', '2026-12-23', '2027-01-09'], ['Osterferien', '2027-03-25', '2027-03-25'], ['Osterferien', '2027-03-30', '2027-04-03'], ['Pfingstferien', '2027-05-18', '2027-05-29']],
    BY: [['Herbstferien', '2026-11-02', '2026-11-06'], ['Weihnachtsferien', '2026-12-24', '2027-01-08'], ['Frühjahrsferien', '2027-02-08', '2027-02-12'], ['Osterferien', '2027-03-22', '2027-04-02'], ['Pfingstferien', '2027-05-18', '2027-05-28']],
    BE: [['Herbstferien', '2026-10-19', '2026-10-31'], ['Weihnachtsferien', '2026-12-23', '2027-01-02'], ['Winterferien', '2027-02-01', '2027-02-06'], ['Osterferien', '2027-03-22', '2027-04-02'], ['Brückentag', '2027-05-07', '2027-05-07'], ['Pfingstferien', '2027-05-18', '2027-05-19']],
    BB: [['Herbstferien', '2026-10-19', '2026-10-30'], ['Weihnachtsferien', '2026-12-23', '2027-01-02'], ['Winterferien', '2027-02-01', '2027-02-06'], ['Osterferien', '2027-03-22', '2027-04-03'], ['Pfingstferien', '2027-05-18', '2027-05-18']],
    HB: [['Herbstferien', '2026-10-12', '2026-10-24'], ['Weihnachtsferien', '2026-12-23', '2027-01-09'], ['Winterferien', '2027-02-01', '2027-02-02'], ['Osterferien', '2027-03-22', '2027-04-03'], ['Brückentag', '2027-05-07', '2027-05-07'], ['Pfingstferien', '2027-05-18', '2027-05-18']],
    HH: [['Herbstferien', '2026-10-19', '2026-10-30'], ['Weihnachtsferien', '2026-12-21', '2027-01-01'], ['Winterferien', '2027-01-29', '2027-01-29'], ['Frühjahrsferien', '2027-03-01', '2027-03-12'], ['Pfingstferien', '2027-05-07', '2027-05-14']],
    HE: [['Herbstferien', '2026-10-05', '2026-10-17'], ['Weihnachtsferien', '2026-12-23', '2027-01-12'], ['Osterferien', '2027-03-22', '2027-04-02']],
    MV: [['Herbstferien', '2026-10-15', '2026-10-24'], ['Weihnachtsferien', '2026-12-21', '2027-01-02'], ['Winterferien', '2027-02-08', '2027-02-19'], ['Osterferien', '2027-03-24', '2027-04-02'], ['Brückentag', '2027-05-07', '2027-05-07'], ['Pfingstferien', '2027-05-14', '2027-05-18']],
    NI: [['Herbstferien', '2026-10-12', '2026-10-24'], ['Weihnachtsferien', '2026-12-23', '2027-01-09'], ['Winterferien', '2027-02-01', '2027-02-02'], ['Osterferien', '2027-03-22', '2027-04-03'], ['Brückentag', '2027-05-07', '2027-05-07'], ['Pfingstferien', '2027-05-18', '2027-05-18']],
    NW: [['Herbstferien', '2026-10-17', '2026-10-31'], ['Weihnachtsferien', '2026-12-23', '2027-01-06'], ['Osterferien', '2027-03-22', '2027-04-03'], ['Pfingstferien', '2027-05-18', '2027-05-18']],
    RP: [['Herbstferien', '2026-10-05', '2026-10-16'], ['Weihnachtsferien', '2026-12-23', '2027-01-08'], ['Osterferien', '2027-03-22', '2027-04-02']],
    SL: [['Herbstferien', '2026-10-05', '2026-10-16'], ['Weihnachtsferien', '2026-12-21', '2026-12-31'], ['Winterferien', '2027-02-08', '2027-02-12'], ['Osterferien', '2027-03-30', '2027-04-09']],
    SN: [['Herbstferien', '2026-10-12', '2026-10-24'], ['Weihnachtsferien', '2026-12-23', '2027-01-02'], ['Winterferien', '2027-02-08', '2027-02-19'], ['Osterferien', '2027-03-26', '2027-04-02'], ['Brückentag', '2027-05-07', '2027-05-07'], ['Pfingstferien', '2027-05-15', '2027-05-18']],
    ST: [['Herbstferien', '2026-10-19', '2026-10-30'], ['Weihnachtsferien', '2026-12-21', '2027-01-02'], ['Winterferien', '2027-02-01', '2027-02-06'], ['Osterferien', '2027-03-22', '2027-03-27'], ['Pfingstferien', '2027-05-15', '2027-05-22']],
    SH: [['Herbstferien', '2026-10-12', '2026-10-24'], ['Weihnachtsferien', '2026-12-21', '2027-01-06'], ['Osterferien', '2027-03-30', '2027-04-10'], ['Brückentag', '2027-05-07', '2027-05-07']],
    TH: [['Herbstferien', '2026-10-12', '2026-10-24'], ['Weihnachtsferien', '2026-12-23', '2027-01-02'], ['Winterferien', '2027-02-01', '2027-02-06'], ['Osterferien', '2027-03-22', '2027-04-03'], ['Brückentag', '2027-05-07', '2027-05-07']]
  }
};

/* Bewegliche Ferientage, die die Schule selbst festlegt (laut KMK-Übersicht 2026/2027) */
const SC_MOVABLE_DAYS = { BW: 4, BB: 1, HB: 1, HE: 4, NW: 3, RP: 6, SL: 2, SN: 1, ST: 2, SH: 2, TH: 2 };

const SC_ICONS = { ferien: '🏖️', feiertag: '🎉', eigen: '📌' };

/* ---------- Daten ---------- */

function scConfig() {
  const c = state.schoolCalendar && typeof state.schoolCalendar === 'object' ? state.schoolCalendar : {};
  return {
    state: typeof c.state === 'string' ? c.state : '',
    extra: Array.isArray(c.extra) ? c.extra.filter(x => x && /^\d{4}-\d{2}-\d{2}$/.test(x.from || '')) : [],
    split: c.split && typeof c.split === 'object' ? c.split : {}
  };
}

function scSetConfig(fn) {
  const c = scConfig();
  fn(c);
  state.schoolCalendar = c;
  scCache.clear();
  commitChange(false);
}

/* Bundesland für Kalender: fest gewählt, sonst aus dem Klassenprofil des Kurses bzw. das häufigste aller Profile */
function scState(course) {
  return scConfig().state || scProfileState(course);
}

function scProfileState(course) {
  if (course) {
    const own = courseProfile(course).state;
    if (own) return own;
  }
  const count = {};
  state.courses.forEach(c => { const s = courseProfile(c).state; if (s) count[s] = (count[s] || 0) + 1; });
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || '';
}

/* Ostersonntag (gregorianisch, Algorithmus von Meeus/Jones/Butcher) */
function scEaster(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/* Gesetzliche Feiertage eines Jahres im Bundesland (nur landesweite) */
function scPublicHolidays(st, y) {
  const e = scEaster(y);
  const list = [
    [`${y}-01-01`, 'Neujahr'],
    [addDaysISO(e, -2), 'Karfreitag'],
    [addDaysISO(e, 1), 'Ostermontag'],
    [`${y}-05-01`, 'Tag der Arbeit'],
    [addDaysISO(e, 39), 'Christi Himmelfahrt'],
    [addDaysISO(e, 50), 'Pfingstmontag'],
    [`${y}-10-03`, 'Tag der Deutschen Einheit'],
    [`${y}-12-25`, '1. Weihnachtstag'],
    [`${y}-12-26`, '2. Weihnachtstag']
  ];
  const add = (states, date, name) => { if (states.includes(st)) list.push([date, name]); };
  add(['BW', 'BY', 'ST'], `${y}-01-06`, 'Heilige Drei Könige');
  add(['BE', 'MV'], `${y}-03-08`, 'Internationaler Frauentag');
  add(['BW', 'BY', 'HE', 'NW', 'RP', 'SL'], addDaysISO(e, 60), 'Fronleichnam');
  add(['SL'], `${y}-08-15`, 'Mariä Himmelfahrt');
  add(['TH'], `${y}-09-20`, 'Weltkindertag');
  add(['BB', 'HB', 'HH', 'MV', 'NI', 'SN', 'ST', 'SH', 'TH'], `${y}-10-31`, 'Reformationstag');
  add(['BW', 'BY', 'NW', 'RP', 'SL'], `${y}-11-01`, 'Allerheiligen');
  if (st === 'SN') {
    // Buß- und Bettag: Mittwoch vor dem 23. November
    let d = `${y}-11-22`;
    while (parseISODate(d).getDay() !== 3) d = addDaysISO(d, -1);
    list.push([d, 'Buß- und Bettag']);
  }
  return list.map(([date, name]) => ({ date, name })).sort((a, b) => a.date.localeCompare(b.date));
}

/* Schuljahr, in dem ein Datum liegt (Startjahr = Jahr der Sommerferien davor) */
function scSchoolYearStart(iso, st) {
  const y = parseInt(iso.slice(0, 4), 10);
  const summer = SC_SUMMER[y] && SC_SUMMER[y][st];
  if (summer) return iso > summer[0] ? y : y - 1;   // ab Beginn der Sommerferien zählt das neue Schuljahr
  return iso >= `${y}-08-01` ? y : y - 1;
}

/* Schuljahr mit Grenzen, Halbjahreswechsel und Ferien. known = Ferien (außer Sommer) hinterlegt. */
function scSchoolYear(startYear, st) {
  const s1 = SC_SUMMER[startYear] && SC_SUMMER[startYear][st];
  const s2 = SC_SUMMER[startYear + 1] && SC_SUMMER[startYear + 1][st];
  const from = s1 ? addDaysISO(s1[1], 1) : `${startYear}-08-15`;
  const to = s2 ? addDaysISO(s2[0], -1) : `${startYear + 1}-07-15`;
  const holidays = ((SC_HOLIDAYS[startYear] && SC_HOLIDAYS[startYear][st]) || []).map(([name, a, b]) => ({ name, from: a, to: b }));
  if (s2) holidays.push({ name: 'Sommerferien', from: s2[0], to: s2[1] });
  const split = scConfig().split[String(startYear)] || scGuessSplit(startYear, holidays);
  return {
    startYear, label: `${startYear}/${String(startYear + 1).slice(2)}`, from, to, split, holidays,
    known: !!(SC_HOLIDAYS[startYear] && SC_HOLIDAYS[startYear][st]), summerKnown: !!(s1 && s2)
  };
}

/* 2. Halbjahr: nach Winterferien Ende Januar/Anfang Februar, sonst erster Montag ab 1. Februar (bitte prüfen) */
function scGuessSplit(startYear, holidays) {
  const y = startYear + 1;
  const winter = holidays.find(h => h.from >= `${y}-01-20` && h.from <= `${y}-02-20` && /Winter|Frühjahr/.test(h.name));
  if (winter) {
    let d = addDaysISO(winter.to, 1);
    while ([0, 6].includes(parseISODate(d).getDay())) d = addDaysISO(d, 1);
    return d;
  }
  let d = `${y}-02-01`;
  while (parseISODate(d).getDay() !== 1) d = addDaysISO(d, 1);
  return d;
}

/* Halbjahr eines Kurses aus „2026/27 – 1. Hj.“ */
function scTermRange(course) {
  const st = scState(course);
  const term = String(course && course.term || '');
  const m = term.match(/(20\d{2})\s*\/\s*(\d{2,4})/);
  if (!st || !m) return null;
  const sy = scSchoolYear(parseInt(m[1], 10), st);
  if (!sy.summerKnown) return null;
  return /2\.\s*H/i.test(term) ? { from: sy.split, to: sy.to } : { from: sy.from, to: addDaysISO(sy.split, -1) };
}

const scCache = new Map();

/* Freie Tage (Mo–Fr) eines Bundeslands als Map Datum -> { kind, name } für ein Schuljahr */
function scFreeDaysOfYear(startYear, st) {
  const extra = scConfig().extra;
  const key = `${st}|${startYear}|${JSON.stringify(extra)}`;   // eigene Tage können per Sync/Backup wechseln
  if (scCache.has(key)) return scCache.get(key);
  const map = new Map();
  const put = (date, kind, name) => {
    const dow = parseISODate(date).getDay();
    if (dow === 0 || dow === 6) return;
    if (!map.has(date)) map.set(date, { kind, name });   // Ferien vor Feiertag vor eigenem Tag
  };
  const sy = scSchoolYear(startYear, st);
  const prevSummer = SC_SUMMER[startYear] && SC_SUMMER[startYear][st];
  if (prevSummer) for (let d = prevSummer[0]; d <= prevSummer[1]; d = addDaysISO(d, 1)) put(d, 'ferien', 'Sommerferien');
  sy.holidays.forEach(h => { for (let d = h.from; d <= h.to; d = addDaysISO(d, 1)) put(d, 'ferien', h.name); });
  [startYear, startYear + 1].forEach(y => scPublicHolidays(st, y).forEach(h => put(h.date, 'feiertag', h.name)));
  extra.forEach(x => {
    const to = x.to && x.to >= x.from ? x.to : x.from;
    for (let d = x.from; d <= to; d = addDaysISO(d, 1)) put(d, 'eigen', x.name || 'schulfrei');
  });
  if (scCache.size > 40) scCache.clear();
  scCache.set(key, map);
  return map;
}

/* Ist der Tag schulfrei? null = Schultag (oder kein Bundesland bekannt) */
function scDayInfo(iso, course) {
  const st = scState(course);
  if (!st || !iso) return null;
  return scFreeDaysOfYear(scSchoolYearStart(iso, st), st).get(iso) || null;
}

/* Schulwochen (Montage) zwischen from und to: zählt, wenn mindestens 2 Unterrichtstage im Zeitraum liegen.
   Ferienwochen fallen weg, eine angebrochene erste Woche (Schulstart am Mittwoch) zählt mit. */
function scSchoolWeeks(fromIso, toIso, course) {
  const out = [];
  let d = getMondayISO(parseISODate(fromIso));
  while (d <= toIso && out.length < 60) {
    let school = 0;
    for (let i = 0; i < 5; i++) {
      const day = addDaysISO(d, i);
      if (day >= fromIso && day <= toIso && !scDayInfo(day, course)) school++;
    }
    if (school >= 2) out.push(d);
    d = addDaysISO(d, 7);
  }
  return out;
}

/* Unterrichtstage (Mo–Fr) einer Woche, optional begrenzt auf from/to */
function scSchoolDaysInWeek(mondayIso, course, fromIso, toIso) {
  const days = [];
  for (let i = 0; i < 5; i++) {
    const d = addDaysISO(mondayIso, i);
    if ((!fromIso || d >= fromIso) && (!toIso || d <= toIso) && !scDayInfo(d, course)) days.push(d);
  }
  return days;
}

/* Ferien und Feiertage (zusammengefasst) zwischen from und to, z. B. für Prompts und Listen */
function scFreeRanges(fromIso, toIso, course) {
  const out = [];
  for (let d = fromIso; d <= toIso; d = addDaysISO(d, 1)) {
    const info = scDayInfo(d, course);
    if (!info) continue;
    const last = out[out.length - 1];
    // gleiche Ferien über das Wochenende hinweg zusammenfassen
    if (last && last.name === info.name && last.kind === info.kind && scDaysBetween(last.to, d) <= 3) last.to = d;
    else out.push({ ...info, from: d, to: d });
  }
  return out;
}

function scDaysBetween(aIso, bIso) {
  return Math.round((parseISODate(bIso) - parseISODate(aIso)) / 864e5);
}

function scRangeText(r) {
  return r.from === r.to ? formatGermanDate(r.from) : `${formatGermanDate(r.from).slice(0, 6)}–${formatGermanDate(r.to)}`;
}

/* ---------- Dialog „Schuljahr & Ferien“ ---------- */

let scViewYear = null;

function openSchoolCalendarModal() {
  const st = scState();
  scViewYear = st ? scSchoolYearStart(toISODate(new Date()), st) : new Date().getFullYear() - (new Date().getMonth() < 7 ? 1 : 0);
  renderSchoolCalendarModal();
  openModal('schoolCalModal');
}

function shiftSchoolCalendarYear(delta) {
  scViewYear += delta;
  renderSchoolCalendarModal();
}

function setSchoolCalendarState(value) {
  scSetConfig(c => { c.state = value; });
  renderSchoolCalendarModal();
  renderPlanner();
}

function setSchoolCalendarSplit(value) {
  scSetConfig(c => { if (value) c.split[String(scViewYear)] = value; else delete c.split[String(scViewYear)]; });
  renderSchoolCalendarModal();
}

function addSchoolCalendarDay() {
  const name = document.getElementById('scExtraName').value.trim() || 'Beweglicher Ferientag';
  const from = document.getElementById('scExtraFrom').value;
  const to = document.getElementById('scExtraTo').value;
  if (!from) return showToast('Bitte ein Datum wählen.');
  scSetConfig(c => { c.extra.push({ id: uid('scx'), name, from, to: to && to >= from ? to : from }); });
  document.getElementById('scExtraFrom').value = '';
  document.getElementById('scExtraTo').value = '';
  renderSchoolCalendarModal();
  renderPlanner();
}

function removeSchoolCalendarDay(id) {
  scSetConfig(c => { c.extra = c.extra.filter(x => x.id !== id); });
  renderSchoolCalendarModal();
  renderPlanner();
}

function renderSchoolCalendarModal() {
  const cfg = scConfig();
  const st = scState();
  const sel = document.getElementById('scStateSelect');
  const fromProfiles = scProfileState();
  sel.innerHTML = `<option value="">${fromProfiles ? `aus den Klassenprofilen (${escapeHtml(cpStateName(fromProfiles))})` : 'bitte wählen'}</option>` +
    CP_STATES.map(s => `<option value="${s.id}" ${cfg.state === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
  const body = document.getElementById('scBody');
  if (!st) {
    document.getElementById('scYearLabel').textContent = '';
    body.innerHTML = '<p class="hint">Wähle oben das Bundesland oder trage es im Klassenprofil ein. Dann zeigt der Wochenplaner Ferien und Feiertage, und die Stoffverteilung zählt nur Schulwochen.</p>';
    return;
  }
  const sy = scSchoolYear(scViewYear, st);
  document.getElementById('scYearLabel').textContent = `Schuljahr ${sy.label}`;
  const holidaysPub = [scViewYear, scViewYear + 1].flatMap(y => scPublicHolidays(st, y))
    .filter(h => h.date >= sy.from && h.date <= sy.to && ![0, 6].includes(parseISODate(h.date).getDay()));
  const weeks = scSchoolWeeks(sy.from, sy.to);
  const weeks1 = weeks.filter(w => w < sy.split).length;
  const movable = SC_MOVABLE_DAYS[st];
  const ownInYear = cfg.extra.filter(x => x.from >= sy.from && x.from <= sy.to).sort((a, b) => a.from.localeCompare(b.from));

  body.innerHTML = `
    <div class="sc-summary">
      <div><span>Unterricht</span><strong>${formatGermanDate(sy.from)} – ${formatGermanDate(sy.to)}</strong><small>${weeks.length} Schulwochen</small></div>
      <div><span>1. Halbjahr</span><strong>bis ${formatGermanDate(addDaysISO(sy.split, -1))}</strong><small>${weeks1} Schulwochen</small></div>
      <div><span>2. Halbjahr ab</span><input type="date" class="form-control" value="${sy.split}" onchange="setSchoolCalendarSplit(this.value)" title="Halbjahreswechsel deiner Schule" /><small>${weeks.length - weeks1} Schulwochen</small></div>
    </div>
    ${sy.summerKnown ? '' : '<p class="sc-warn">Für dieses Schuljahr sind die Sommerferien noch nicht hinterlegt. Die Grenzen sind geschätzt.</p>'}
    <div class="sc-cols">
      <section>
        <h3>🏖️ Ferien</h3>
        ${sy.known ? `<ul class="sc-list">${sy.holidays.map(h => `<li><span>${escapeHtml(h.name)}</span><span>${scRangeText(h)}</span></li>`).join('')}</ul>`
          : `<p class="sc-warn">Die Ferien für ${sy.label} sind noch nicht in der App hinterlegt. Trag sie bei Bedarf unten als eigene freie Tage ein.</p>${sy.holidays.length ? `<ul class="sc-list">${sy.holidays.map(h => `<li><span>${escapeHtml(h.name)}</span><span>${scRangeText(h)}</span></li>`).join('')}</ul>` : ''}`}
        <p class="sc-src">Quelle: <a href="${SC_SOURCE_URL}" target="_blank" rel="noopener">${escapeHtml(SC_SOURCE)}</a>. Angaben ohne Gewähr.</p>
      </section>
      <section>
        <h3>🎉 Feiertage (Mo–Fr)</h3>
        <ul class="sc-list">${holidaysPub.map(h => `<li><span>${escapeHtml(h.name)}</span><span>${formatGermanDate(h.date)}</span></li>`).join('') || '<li>keine</li>'}</ul>
        <p class="sc-src">Nur landesweite Feiertage. Regionale (z. B. Fronleichnam in Teilen Sachsens und Thüringens) bitte als eigene freie Tage eintragen.</p>
      </section>
    </div>
    <h3 class="sc-h">📌 Eigene freie Tage</h3>
    <p class="hint">${movable ? `In ${escapeHtml(cpStateName(st))} legt die Schule ${movable} bewegliche Ferientag${movable > 1 ? 'e' : ''} selbst fest. ` : ''}Auch pädagogische Tage, Projekttage oder Klassenfahrten gehören hierher.</p>
    <ul class="sc-list sc-own">${ownInYear.map(x => `<li><span>${escapeHtml(x.name)}</span><span>${scRangeText({ from: x.from, to: x.to || x.from })} <button class="btn btn-xs" onclick="removeSchoolCalendarDay('${x.id}')" title="Entfernen">✕</button></span></li>`).join('') || '<li class="sc-none">noch keine</li>'}</ul>
    <div class="sc-add">
      <input type="text" id="scExtraName" class="form-control" placeholder="z. B. Beweglicher Ferientag" list="scExtraNames" />
      <datalist id="scExtraNames"><option value="Beweglicher Ferientag"><option value="Pädagogischer Tag"><option value="Projekttage"><option value="Klassenfahrt"><option value="Zeugniskonferenz"></datalist>
      <input type="date" id="scExtraFrom" class="form-control" title="von" />
      <input type="date" id="scExtraTo" class="form-control" title="bis (optional)" />
      <button class="btn btn-sm btn-primary" onclick="addSchoolCalendarDay()">+ Hinzufügen</button>
    </div>`;
}
