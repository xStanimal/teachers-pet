// Simulierte Supabase-Cloud: eine Tabelle notenmanager_data im Speicher des Tests, von mehreren „Geräten“
// (Browser-Kontexten) gemeinsam genutzt. Die App bekommt statt der echten Bibliothek einen kleinen Ersatz,
// der jede Anfrage an diese Tabelle weiterreicht. So lässt sich prüfen, was wirklich in der Cloud landet.
const { KEYS, serveApp, seedStorage } = require('./app');

const STUB = `
window.supabase = {
  createClient(url, key) {
    const call = (op, args) => window.__fakeCloud(op, args);
    const sessionKey = '__fakeSession';
    return {
      auth: {
        async getSession() { return { data: { session: JSON.parse(localStorage.getItem(sessionKey) || 'null') }, error: null }; },
        async signInWithPassword({ email }) {
          const user = { id: 'user-' + email, email };
          localStorage.setItem(sessionKey, JSON.stringify({ user }));
          return { data: { user, session: { user } }, error: null };
        },
        async signUp({ email }) { return this.signInWithPassword({ email }); },
        async signOut() { localStorage.removeItem(sessionKey); return { error: null }; }
      },
      from(table) {
        const q = { table, filters: {} };
        const b = {
          select(cols) { q.op = 'select'; q.cols = cols; return b; },
          eq(col, val) { q.filters[col] = val; return b; },
          maybeSingle() { return call('select', q); },
          upsert(payload) { return call('upsert', { table, payload }); },
          delete() { q.op = 'delete'; return b; },
          then(ok, fail) { return call(q.op, q).then(ok, fail); }
        };
        return b;
      }
    };
  }
};`;

class FakeCloud {
  constructor() {
    this.rows = new Map();
    this.uploads = [];       // jede hochgeladene Zeile, zum Prüfen
    this.uploadDelayMs = 0;
    this.pictures = new Map();   // Tabelle tp_pictures; null = Server ohne diese Tabelle
  }
  async handle(op, args) {
    if (args.table === 'tp_pictures' && this.pictures) {
      const p = args.payload || args.filters, key = p.user_id + '|' + p.id;
      if (op === 'upsert') this.pictures.set(key, p);
      if (op === 'delete') this.pictures.delete(key);
      return { data: op === 'select' ? this.pictures.get(key) || null : null, error: null };
    }
    if (args.table !== 'notenmanager_data') return { data: null, error: { message: 'falsche Tabelle ' + args.table } };
    if (op === 'select') {
      const row = this.rows.get(args.filters.user_id);
      if (!row) return { data: null, error: null };
      const cols = args.cols.split(',').map(s => s.trim());
      const out = {};
      cols.forEach(c => { out[c] = row[c]; });
      return { data: out, error: null };
    }
    if (op === 'upsert') {
      if (this.uploadDelayMs) await new Promise(r => setTimeout(r, this.uploadDelayMs));
      const p = args.payload;
      // Postgres liefert Zeitstempel mit +00:00 statt Z zurück
      const row = { user_id: p.user_id, data: p.data, updated_at: new Date(p.updated_at).toISOString().replace('Z', '+00:00') };
      this.rows.set(p.user_id, row);
      this.uploads.push(row);
      return { data: null, error: null };
    }
    return { data: null, error: { message: 'unbekannt ' + op } };
  }
  row(email = 'lehrer@example.org') { return this.rows.get('user-' + email); }
}

/* Ein Gerät = ein Browser-Kontext mit angemeldeter Lehrkraft und Master-Key. */
async function openDevice(browser, cloud, { state, masterKey = 'Geheim-1234', email = 'lehrer@example.org' } = {}) {
  const context = await browser.newContext({ locale: 'de-DE', timezoneId: 'Europe/Berlin', acceptDownloads: true });
  await serveApp(context);
  await context.route(/\/vendor\/supabase-[\d.]+\.min\.js$/, route => route.fulfill({ status: 200, contentType: 'text/javascript', body: STUB }));
  await context.exposeFunction('__fakeCloud', (op, args) => cloud.handle(op, args));
  const seed = {
    [KEYS.sb]: { url: 'https://beispiel.supabase.co', key: 'anon', email, masterKey },
    __fakeSession: { user: { id: 'user-' + email, email } }
  };
  if (state) seed[KEYS.state] = state;
  await seedStorage(context, seed);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto('https://app.test/index.html');
  await page.waitForFunction(() => typeof renderAll === 'function' && document.readyState === 'complete');
  return { context, page, errors };
}

/* Wartet, bis kein Abgleich mehr läuft und nichts mehr ansteht */
async function settle(page) {
  const idle = () => page.waitForFunction(() => !isSyncing && !syncPushQueued && !localSaveDirty, null, { timeout: 15000 });
  await idle();
  await page.waitForTimeout(1300);   // verzögertes Hochladen (800 ms nach der letzten Änderung) abwarten
  await idle();
}

/* Simuliert „Fenster wieder geöffnet“: Abgleich mit der Cloud */
async function resume(page) {
  await page.evaluate(() => syncOnStartupOrResume());
  await settle(page);
}

module.exports = { FakeCloud, openDevice, settle, resume };
