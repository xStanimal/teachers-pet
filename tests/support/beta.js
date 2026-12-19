// Beta-Zugang für Tests: fester Server (config.js), Anmeldung per Code, KI-Server mit simulierter Datenbank und Bedrock.
const { serveApp, seedStorage, KEYS } = require('./app');
const { FakeCloud } = require('./cloud');
const { autoResponder } = require('./ai-responses');
const { handle } = require('../../supabase/functions/ai/index.ts');
const { eventStream } = require('./eventstream');

const SERVER = 'https://beta.supabase.co';
const CONFIG = `const TP_CLOUD = { url: '${SERVER}', key: 'publishable-test' };`;

const STUB = `
window.supabase = {
  createClient(url, key) {
    window.__clientUrl = url;
    const call = (op, args) => window.__fakeCloud(op, args);
    const sessionKey = '__fakeSession';
    const setSession = (email) => {
      const user = { id: 'user-' + email, email };
      const session = { user, access_token: 'token-' + email };
      localStorage.setItem(sessionKey, JSON.stringify(session));
      return { user, session };
    };
    return {
      auth: {
        async getSession() { return { data: { session: JSON.parse(localStorage.getItem(sessionKey) || 'null') }, error: null }; },
        async signInWithOtp({ email, options }) {
          window.__otp = { email, options };
          const r = await window.__tpWorld('otp', { email, create: !!(options && options.shouldCreateUser) });
          return r.error ? { data: {}, error: { message: r.error } } : { data: {}, error: null };
        },
        async verifyOtp({ email, token, type }) {
          if (token !== '123456' || type !== 'email') return { data: {}, error: { message: 'Token has expired or is invalid' } };
          return { data: setSession(email), error: null };
        },
        async signInWithPassword({ email }) { return { data: setSession(email), error: null }; },
        async signUp({ email }) { return this.signInWithPassword({ email }); },
        async signOut() { localStorage.removeItem(sessionKey); return { error: null }; }
      },
      async rpc(fn, args) {
        const s = JSON.parse(localStorage.getItem(sessionKey) || 'null');
        const r = await window.__tpWorld('rpc', { fn, args, email: s && s.user.email });
        return r.error ? { data: null, error: { message: r.error } } : { data: r.data, error: null };
      },
      from(table) {
        const q = { table, filters: {} };
        const b = {
          select(cols) { q.op = 'select'; q.cols = cols; return b; },
          eq(col, val) { q.filters[col] = val; return b; },
          maybeSingle() { return call('select', q); },
          upsert(payload) { return call('upsert', { table, payload }); }
        };
        return b;
      }
    };
  }
};`;

const PLANS = {
  none: { label: 'Ohne KI', model: 'haiku', period: 'month', haiku: 0, sonnet: 0 },
  beta_haiku: { label: 'Beta Haiku', model: 'haiku', period: 'week', haiku: 20, sonnet: 5 },
  beta_sonnet: { label: 'Beta Sonnet', model: 'sonnet', period: 'week', haiku: 10, sonnet: 15 }
};

/* Simulierte Datenbank des KI-Servers: Konten mit Tarif, Zugangscodes, Zählung der Aufrufe.
   Angemeldete Testkonten (kollegin@schule.de) haben Beta Haiku, neue Konten starten ohne KI. */
function serverWorld({ quotaFor, accounts = {} }) {
  const world = { usage: [], upstream: [], nextId: 1, accounts: { 'kollegin@schule.de': 'beta_haiku', ...accounts },
    codes: { 'TP-HAIK-2026': { plan: 'beta_haiku', uses: 0, max: 1 } } };
  world.quota = (uid) => {
    if (quotaFor) return quotaFor(uid);
    const email = uid.replace(/^user-/, '');
    const plan = PLANS[world.accounts[email]];
    if (!plan) return { account: false };
    // wie tp_quota: je Auftrag einmal, gewichtet mit units
    const used = (t) => {
      const jobs = new Map();
      world.usage.filter(r => r.user_id === uid && r.status === 'ok' && r.tier === t).forEach(r => jobs.set(r.job, Math.max(jobs.get(r.job) || 0, r.units || 1)));
      return [...jobs.values()].reduce((a, b) => a + b, 0);
    };
    return { account: true, plan: world.accounts[email], planLabel: plan.label, model: plan.model, period: plan.period, admin: false, enabled: true,
      haiku: { used: used('haiku'), limit: plan.haiku }, sonnet: { used: used('sonnet'), limit: plan.sonnet } };
  };
  world.browser = (op, args) => {
    if (op === 'otp') {
      if (world.accounts[args.email]) return {};
      if (!args.create) return { error: 'Signups not allowed for otp' };
      world.accounts[args.email] = 'none';
      return {};
    }
    if (op === 'rpc' && args.fn === 'tp_check_code') {
      const c = world.codes[String(args.args.p_code).toUpperCase()];
      return { data: c && c.uses < c.max ? PLANS[c.plan].label : null };
    }
    if (op === 'rpc' && args.fn === 'tp_redeem_code') {
      const c = world.codes[String(args.args.p_code).toUpperCase()];
      if (!c || c.uses >= c.max) return { error: 'Zugangscode ungültig oder schon verbraucht' };
      c.uses++;
      world.accounts[args.email] = c.plan;
      return { data: world.quota('user-' + args.email) };
    }
    return { error: 'unbekannt: ' + op };
  };
  world.fetch = async (url, init = {}) => {
    url = String(url);
    if (url === SERVER + '/auth/v1/user') {
      const m = /^Bearer token-(.+)$/.exec(init.headers.Authorization || '');
      return m ? Response.json({ id: 'user-' + m[1], email: m[1] }) : new Response('{}', { status: 401 });
    }
    if (url.startsWith(SERVER + '/rest/v1/rpc/tp_quota')) {
      return Response.json(world.quota(JSON.parse(init.body).p_user));
    }
    if (url.startsWith(SERVER + '/rest/v1/tp_ai_usage')) {
      if (init.method === 'POST') {
        const row = { id: world.nextId++, ...JSON.parse(init.body), created_at: new Date().toISOString() };
        world.usage.push(row);
        return Response.json([row]);
      }
      if (init.method === 'PATCH') {
        const id = Number(url.match(/id=eq\.(\d+)/)[1]);
        Object.assign(world.usage.find(r => r.id === id), JSON.parse(init.body));
        return new Response(null, { status: 204 });
      }
      const uid = decodeURIComponent(url.match(/user_id=eq\.([^&]+)/)[1]);
      return Response.json(world.usage.filter(r => r.user_id === uid));
    }
    // KI-Anbieter (Bedrock): Antwort wie die simulierte Claude-API der anderen Tests
    const body = JSON.parse(init.body);
    world.upstream.push({ url, headers: init.headers, body });
    const r = await autoResponder({ provider: 'anthropic', url, headers: init.headers, body });
    return new Response(eventStream([
      { type: 'message_start', message: { usage: { input_tokens: 900, output_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: JSON.stringify(r.json) } },
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 400 } },
      { type: 'message_stop' }
    ]), { status: 200, headers: { 'Content-Type': 'application/vnd.amazon.eventstream' } });
  };
  return world;
}

async function setup(context, { seed = {}, quotaFor, accounts } = {}) {
  const cloud = new FakeCloud();
  const world = serverWorld({ quotaFor, accounts });
  await context.exposeFunction('__tpWorld', (op, args) => world.browser(op, args));
  await serveApp(context);
  await context.route(/\/vendor\/supabase-[\d.]+\.min\.js$/, route => route.fulfill({ status: 200, contentType: 'text/javascript', body: STUB }));
  await context.route('https://app.test/config.js', route => route.fulfill({ status: 200, contentType: 'text/javascript', body: CONFIG }));
  await context.exposeFunction('__fakeCloud', (op, args) => cloud.handle(op, args));
  // Aufrufe an den KI-Server: echte Funktion, Datenbank und Bedrock simuliert
  await context.route(SERVER + '/functions/v1/ai', async route => {
    const r = route.request();
    const req = new Request(r.url(), { method: r.method(), headers: r.headers(), body: r.postData() });
    const orig = global.fetch;
    global.fetch = world.fetch;
    let resp;
    try {
      resp = await handle(req, { SUPABASE_URL: SERVER, SUPABASE_SERVICE_ROLE_KEY: 'service', AI_API_KEY: 'bedrock-test' });
      const body = await resp.text();   // Strom ganz lesen, solange die Datenbank simuliert ist
      global.fetch = orig;
      const headers = {};
      resp.headers.forEach((v, k) => { headers[k] = v; });
      return route.fulfill({ status: resp.status, headers, body });
    } finally {
      global.fetch = orig;
    }
  });
  await seedStorage(context, { [KEYS.privacy]: '2026-12-01T10:00:00.000Z', ...seed });
  return { cloud, world };
}

module.exports = { SERVER, setup };
