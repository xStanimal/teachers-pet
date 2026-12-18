// Beta-Zugang für Tests: fester Server (config.js), Anmeldung per Code, KI-Server mit simulierter Datenbank und Bedrock.
const { serveApp, seedStorage, KEYS } = require('./app');
const { FakeCloud } = require('./cloud');
const { autoResponder } = require('./ai-responses');
const { handle } = require('../../supabase/functions/ai/index.ts');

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
          if (email === 'unbekannt@schule.de') return { data: {}, error: { message: 'Signups not allowed for otp' } };
          return { data: {}, error: null };
        },
        async verifyOtp({ email, token, type }) {
          if (token !== '123456' || type !== 'email') return { data: {}, error: { message: 'Token has expired or is invalid' } };
          return { data: setSession(email), error: null };
        },
        async signInWithPassword({ email }) { return { data: setSession(email), error: null }; },
        async signUp({ email }) { return this.signInWithPassword({ email }); },
        async signOut() { localStorage.removeItem(sessionKey); return { error: null }; }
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

/* Simulierte Datenbank des KI-Servers: Konten mit Tarif, Zählung der Aufrufe */
function serverWorld({ quotaFor }) {
  const world = { usage: [], upstream: [], nextId: 1 };
  world.fetch = async (url, init = {}) => {
    url = String(url);
    if (url === SERVER + '/auth/v1/user') {
      const m = /^Bearer token-(.+)$/.exec(init.headers.Authorization || '');
      return m ? Response.json({ id: 'user-' + m[1], email: m[1] }) : new Response('{}', { status: 401 });
    }
    if (url.startsWith(SERVER + '/rest/v1/rpc/tp_quota')) {
      const uid = JSON.parse(init.body).p_user;
      const q = quotaFor(uid);
      const used = new Set(world.usage.filter(r => r.user_id === uid && r.status === 'ok').map(r => r.job)).size;
      return Response.json(q.account === false ? q : { ...q, used });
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
    const ev = (o) => `event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`;
    return new Response(
      ev({ type: 'message_start', message: { usage: { input_tokens: 900, output_tokens: 1 } } }) +
      ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }) +
      ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: JSON.stringify(r.json) } }) +
      ev({ type: 'content_block_stop', index: 0 }) +
      ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 400 } }) +
      ev({ type: 'message_stop' }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
  return world;
}

async function setup(context, { seed = {}, quotaFor } = {}) {
  const cloud = new FakeCloud();
  const world = serverWorld({ quotaFor: quotaFor || (() => ({ account: true, plan: 'beta', planLabel: 'Beta', model: 'haiku', period: 'week', limit: 20, admin: false, enabled: true })) });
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
