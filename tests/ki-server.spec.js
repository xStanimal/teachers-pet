// KI-Server (supabase/functions/ai): Anmeldung, Kontingent, Modell je Tarif, Zählung je Material.
// Datenbank und KI-Anbieter sind simuliert; es läuft nur die Funktion selbst, ohne Browser.
const { test, expect } = require('@playwright/test');
const { handle, cleanBody, upstreamConfig, chooseTier, jobUnits, streamLimitMs } = require('../supabase/functions/ai/index.ts');
const { eventStream, exceptionMessage } = require('./support/eventstream');

const ENV = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'service', AI_API_KEY: 'bedrock-key' };

const OK_EVENTS = [
  { type: 'message_start', message: { usage: { input_tokens: 1200, output_tokens: 1, cache_read_input_tokens: 800 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '{"ok":true}' } },
  { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 345 } },
  { type: 'message_stop' }
];
const OK_STREAM = eventStream(OK_EVENTS);

/* Simulierte Datenbank und KI. quota = Antwort von tp_quota */
function fakeWorld({ quota, usage = [], upstream = () => new Response(OK_STREAM, { status: 200 }) }) {
  const world = { usage: [...usage], upstreamCalls: [], nextId: 1 };
  const orig = global.fetch;
  global.fetch = async (url, init = {}) => {
    url = String(url);
    if (url === 'https://db.test/auth/v1/user') {
      return init.headers.Authorization === 'Bearer gut' ? Response.json({ id: 'u1', email: 'a@b.de' }) : new Response('{}', { status: 401 });
    }
    if (url.startsWith('https://db.test/rest/v1/rpc/tp_quota')) return Response.json(quota);
    if (url.startsWith('https://db.test/rest/v1/tp_ai_usage')) {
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
      return Response.json(world.usage);
    }
    world.upstreamCalls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return upstream();
  };
  world.restore = () => { global.fetch = orig; };
  return world;
}

function request(body, token = 'gut') {
  return new Request('https://db.test/functions/v1/ai', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'anthropic-version': '2026-10-21' }, body: JSON.stringify(body)
  });
}
const AUFTRAG = {
  job: 'drf_1',
  body: { model: 'tp-included', max_tokens: 64000, messages: [{ role: 'user', content: 'Arbeitsblatt' }], system: [{ type: 'text', text: 'sys' }],
    output_config: { effort: 'xhigh', format: { type: 'json_schema', schema: {} } }, fallbacks: 'default', tools: [{ name: 'boese' }] }
};
const BETA_HAIKU = { account: true, plan: 'beta_haiku', planLabel: 'Beta Haiku', model: 'haiku', period: 'week', admin: false, enabled: true,
  haiku: { used: 3, limit: 20 }, sonnet: { used: 1, limit: 5 } };

test('Auftrag geht mit dem Modell des Tarifs an Bedrock EU, Zählung mit Tokens', async () => {
  const w = fakeWorld({ quota: BETA_HAIKU });
  try {
    const resp = await handle(request(AUFTRAG), ENV);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('x-tp-used')).toBe('4');
    expect(resp.headers.get('x-tp-limit')).toBe('20');
    const text = await resp.text();
    expect(text).toContain('{\\"ok\\":true}');
    const call = w.upstreamCalls[0];
    expect(call.url).toBe('https://bedrock-runtime.eu-central-1.amazonaws.com/model/eu.anthropic.claude-haiku-4-5-20251001-v1%3A0/invoke-with-response-stream');
    expect(call.headers.Authorization).toBe('Bearer bedrock-key');
    expect(call.body.model).toBeUndefined();          // steht bei bedrock-runtime in der Adresse
    expect(call.body.stream).toBeUndefined();
    expect(call.body.anthropic_version).toBe('bedrock-2023-05-31');
    expect(call.body.thinking).toBeUndefined();       // Haiku 4.5 ohne Denken
    expect(call.body.max_tokens).toBe(32000);
    expect(call.body.output_config.effort).toBeUndefined();   // Haiku 4.5 kennt keine Denktiefe
    expect(call.body.output_config.format).toBeTruthy();
    expect(call.body.fallbacks).toBeUndefined();   // gibt es bei Bedrock nicht
    expect(call.body.tools).toBeUndefined();       // fremde Felder werden nicht durchgereicht
    expect(w.usage).toHaveLength(1);
    expect(w.usage[0]).toMatchObject({ job: 'drf_1', status: 'ok', input_tokens: 1200, output_tokens: 345, cache_read_tokens: 800 });
  } finally { w.restore(); }
});

test('Ohne gültige Anmeldung kein Aufruf', async () => {
  const w = fakeWorld({ quota: BETA_HAIKU });
  try {
    const resp = await handle(request(AUFTRAG, 'falsch'), ENV);
    expect(resp.status).toBe(401);
    expect(w.upstreamCalls).toHaveLength(0);
  } finally { w.restore(); }
});

test('Kontingent aufgebraucht: neues Material abgelehnt, Nachbessern am selben Material geht', async () => {
  const full = { ...BETA_HAIKU, haiku: { used: 20, limit: 20 } };
  const w = fakeWorld({ quota: full, usage: [{ id: 99, user_id: 'u1', job: 'drf_alt', tier: 'haiku', status: 'ok', created_at: new Date().toISOString() }] });
  try {
    const neu = await handle(request({ ...AUFTRAG, job: 'drf_neu' }), ENV);
    expect(neu.status).toBe(403);
    expect((await neu.json()).error.message).toContain('20 von 20');
    const nach = await handle(request({ ...AUFTRAG, job: 'drf_alt' }), ENV);
    expect(nach.status).toBe(200);
    expect(nach.headers.get('x-tp-used')).toBe('20');
    await nach.text();
    expect(w.upstreamCalls).toHaveLength(1);
  } finally { w.restore(); }
});

test('Fehler des Anbieters zählen nicht und erscheinen nicht als Anmeldefehler', async () => {
  const w = fakeWorld({ quota: BETA_HAIKU, upstream: () => Response.json({ message: 'Access denied' }, { status: 403 }) });
  try {
    const resp = await handle(request(AUFTRAG), ENV);
    expect(resp.status).toBe(502);
    expect(w.usage[0].status).toBe('failed');
  } finally { w.restore(); }
});

test('Überlastung wird als 529 gemeldet (App versucht es erneut)', async () => {
  const w = fakeWorld({ quota: BETA_HAIKU, upstream: () => new Response('busy', { status: 429 }) });
  try {
    expect((await handle(request(AUFTRAG), ENV)).status).toBe(529);
  } finally { w.restore(); }
});

test('Admin ohne Limit, Abfrage des Stands', async () => {
  const w = fakeWorld({ quota: { ...BETA_HAIKU, admin: true, model: 'sonnet', haiku: { used: 0, limit: null }, sonnet: { used: 500, limit: null } } });
  try {
    const st = await handle(request({ action: 'status' }), ENV);
    expect((await st.json()).sonnet.used).toBe(500);
    const resp = await handle(request(AUFTRAG), ENV);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('x-tp-limit')).toBe('');
    await resp.text();
    expect(w.upstreamCalls[0].url).toContain('/model/eu.anthropic.claude-sonnet-4-6/');
  } finally { w.restore(); }
});

test('Anbieter Anthropic direkt umschaltbar, Fallback nur dort', () => {
  const up = upstreamConfig({ AI_PROVIDER: 'anthropic' }, 'sonnet');
  expect(up).toEqual({ provider: 'anthropic', model: 'claude-sonnet-5-5', url: 'https://api.anthropic.com/v1/messages' });
  expect(cleanBody(AUFTRAG.body, up.model, up.provider).fallbacks).toBe('default');
  expect(upstreamConfig({ MODEL_HAIKU: 'eu.anthropic.claude-haiku-5-5' }, 'haiku').model).toBe('eu.anthropic.claude-haiku-5-5');
  const mantle = upstreamConfig({ AI_PROVIDER: 'bedrock-mantle' }, 'sonnet');
  expect(mantle).toEqual({ provider: 'bedrock-mantle', model: 'anthropic.claude-sonnet-5', url: 'https://bedrock-mantle.eu-west-1.api.aws/anthropic/v1/messages' });
  expect(cleanBody(AUFTRAG.body, mantle.model, mantle.provider)).toMatchObject({ model: 'anthropic.claude-sonnet-5', stream: true });
});

test('bedrock-runtime: Sonnet 4.6 denkt mit Richtwert, Ereignisstrom wird zu SSE, Fehler im Strom kommen an', async () => {
  const b = cleanBody({ ...AUFTRAG.body, output_config: { effort: 'max' } }, 'eu.anthropic.claude-sonnet-4-6', 'bedrock');
  expect(b.thinking).toEqual({ type: 'enabled', budget_tokens: 16000 });   // höchstens die Hälfte der Antwortlänge (32000)
  const mid = cleanBody({ ...AUFTRAG.body, max_tokens: 64000, output_config: { effort: 'medium' } }, 'eu.anthropic.claude-sonnet-4-6', 'bedrock');
  expect(mid.max_tokens - mid.thinking.budget_tokens).toBe(22000);        // Platz für das Blatt selbst
  expect(cleanBody(AUFTRAG.body, 'eu.anthropic.claude-sonnet-4-7', 'bedrock').thinking).toEqual({ type: 'adaptive' });
  expect(b.output_config.effort).toBe('high');
  const w = fakeWorld({ quota: BETA_HAIKU, upstream: () => new Response(Buffer.concat([eventStream(OK_EVENTS.slice(0, 3)), exceptionMessage('throttlingException', 'Too many requests')]), { status: 200 }) });
  try {
    const resp = await handle(request({ ...AUFTRAG, want: 'sonnet' }), ENV);
    const text = await resp.text();
    expect(text).toContain('event: message_start');
    expect(text).toContain('{\\"ok\\":true}');
    expect(text).toContain('"type":"overloaded_error"');
    expect(w.usage[0].status).toBe('failed');
  } finally { w.restore(); }
});

test('Denktiefe: Haiku 4.5 ohne effort, Sonnet und Haiku 5.5 mit (höchstens hoch)', () => {
  const body = { ...AUFTRAG.body, output_config: { effort: 'xhigh' } };
  expect(cleanBody(body, 'eu.anthropic.claude-haiku-4-5-20251001-v1:0', 'bedrock').output_config).toBeUndefined();
  expect(cleanBody(body, 'anthropic.claude-haiku-4-5', 'bedrock-mantle').output_config).toBeUndefined();
  expect(cleanBody(body, 'anthropic.claude-sonnet-5', 'bedrock').output_config.effort).toBe('high');
  expect(cleanBody(body, 'anthropic.claude-haiku-5-5', 'bedrock').output_config.effort).toBe('high');
});

test('Anspruchsvoller Auftrag läuft über Sonnet, zählt im Sonnet-Kontingent', async () => {
  const w = fakeWorld({ quota: BETA_HAIKU });
  try {
    const resp = await handle(request({ ...AUFTRAG, want: 'sonnet' }), ENV);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('x-tp-model')).toBe('sonnet');
    expect(resp.headers.get('x-tp-used')).toBe('2');
    expect(resp.headers.get('x-tp-limit')).toBe('5');
    await resp.text();
    expect(w.upstreamCalls[0].url).toContain('/model/eu.anthropic.claude-sonnet-4-6/');
    expect(w.upstreamCalls[0].body.thinking.type).toBe('enabled');
    expect(w.usage[0]).toMatchObject({ tier: 'sonnet', status: 'ok' });
  } finally { w.restore(); }
});

test('Sonnet aufgebraucht: Ausweichen auf Haiku mit Hinweis; Haiku aufgebraucht: kein Sprung zu Sonnet', async () => {
  const w = fakeWorld({ quota: { ...BETA_HAIKU, sonnet: { used: 5, limit: 5 } } });
  try {
    const resp = await handle(request({ ...AUFTRAG, want: 'sonnet' }), ENV);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('x-tp-model')).toBe('haiku');
    expect(resp.headers.get('x-tp-fallback')).toBe('1');
    await resp.text();
  } finally { w.restore(); }
  expect(chooseTier({ ...BETA_HAIKU, haiku: { used: 20, limit: 20 } }, undefined, null).tier).toBeNull();
  expect(chooseTier({ ...BETA_HAIKU, model: 'sonnet', sonnet: { used: 15, limit: 15 } }, undefined, null)).toMatchObject({ tier: 'haiku', fallback: true });
  expect(chooseTier(BETA_HAIKU, undefined, 'sonnet')).toMatchObject({ tier: 'sonnet', isNew: false });   // Nachbessern bleibt beim Modell
});

test('Ganze Stundenplanung zählt 3, Stundenphase 2; reicht das Kontingent nicht, kein Aufruf', async () => {
  expect([jobUnits('full_lesson'), jobUnits('lesson_phase'), jobUnits('worksheet'), jobUnits(undefined)]).toEqual([3, 2, 1, 1]);
  let w = fakeWorld({ quota: BETA_HAIKU });
  try {
    const resp = await handle(request({ ...AUFTRAG, want: 'sonnet', kind: 'full_lesson' }), ENV);
    expect(resp.status).toBe(200);
    expect(resp.headers.get('x-tp-used')).toBe('4');   // 1 + 3
    await resp.text();
    expect(w.usage[0].units).toBe(3);
  } finally { w.restore(); }
  // Sonnet: noch 2 übrig, Haiku: noch 1 → keins reicht für 3
  w = fakeWorld({ quota: { ...BETA_HAIKU, haiku: { used: 19, limit: 20 }, sonnet: { used: 3, limit: 5 } } });
  try {
    const resp = await handle(request({ ...AUFTRAG, want: 'sonnet', kind: 'full_lesson' }), ENV);
    expect(resp.status).toBe(403);
    expect((await resp.json()).error.message).toContain('zählt 3 Materialien');
    expect(w.upstreamCalls.length).toBe(0);
  } finally { w.restore(); }
});

test('Laufzeitgrenze: zu lange Antwort endet mit verständlichem Fehler statt abgeschnittenem JSON', async () => {
  const enc = new TextEncoder();
  const slow = new ReadableStream({
    start(c) { c.enqueue(eventStream(OK_EVENTS.slice(0, 2))); /* danach nichts mehr */ }
  });
  const w = fakeWorld({ quota: BETA_HAIKU, upstream: () => new Response(slow, { status: 200 }) });
  try {
    const resp = await handle(request(AUFTRAG), { ...ENV, MAX_STREAM_SECONDS: '0.3' });
    const text = await resp.text();
    expect(text).toContain('tp_timeout');
    expect(text).toContain('zu lange gebraucht');
    await new Promise(r => setTimeout(r, 50));
    expect(w.usage[0].status).toBe('failed');
  } finally { w.restore(); }
});

test('Laufzeitgrenze zählt ab dem Start des Workers, nicht ab der Anfrage', () => {
  const t0 = 1_000_000;
  // frischer Worker: volle 140 s
  expect(streamLimitMs({}, t0, t0)).toBe(140000);
  // Worker lief schon 27 s (Kontingent-Abfrage davor): 150 − 27 − 8 = 115 s
  expect(streamLimitMs({}, t0 + 27000, t0)).toBe(115000);
  // Supabase Pro: 400 s Lebensdauer, Antwort darf 390 s laufen
  expect(streamLimitMs({ WORKER_WALL_SECONDS: '400', MAX_STREAM_SECONDS: '390' }, t0 + 27000, t0)).toBe(365000);
  // nie negativ
  expect(streamLimitMs({}, t0 + 200000, t0)).toBe(1000);
});

test('Konto ohne Tarif (noch kein Zugangscode): verständliche Meldung, kein Aufruf', async () => {
  const w = fakeWorld({ quota: { ...BETA_HAIKU, plan: 'none', haiku: { used: 0, limit: 0 }, sonnet: { used: 0, limit: 0 } } });
  try {
    const resp = await handle(request(AUFTRAG), ENV);
    expect(resp.status).toBe(403);
    expect((await resp.json()).error.message).toContain('Zugangscode');
    expect(w.upstreamCalls).toHaveLength(0);
  } finally { w.restore(); }
});

test('CORS: Vorabanfrage erlaubt alle Kopfzeilen, die die App schickt', async () => {
  // Fehlt eine davon, blockiert der Browser den Auftrag („Keine Verbindung zur KI“), obwohl die Funktion läuft
  const res = await handle(new Request('https://db.test/functions/v1/ai', { method: 'OPTIONS' }), ENV);
  expect(res.status).toBe(200);
  const allowed = res.headers.get('Access-Control-Allow-Headers').split(',').map(s => s.trim().toLowerCase());
  for (const h of ['authorization', 'apikey', 'content-type', 'anthropic-version']) expect(allowed).toContain(h);
});
