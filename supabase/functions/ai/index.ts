// Teacher's Pet: KI-Zugang für Lehrkräfte ohne eigenen Schlüssel (Supabase Edge Function „ai“).
// Die App schickt denselben Auftrag wie an Claude, dieser Server prüft Konto und Kontingent, wählt das Modell
// und reicht die Antwort gestreamt durch. Der KI-Schlüssel liegt nur hier als Secret, nie im Browser.
//
// Modellwahl: Jeder Tarif hat ein Standardmodell und je ein Kontingent für Haiku und Sonnet. Die App meldet
// anspruchsvolle Aufträge (Klassenarbeit, Stundenplanung) mit want: 'sonnet', die laufen über Sonnet; alles andere
// über das Standardmodell. Ist Sonnet aufgebraucht oder nicht im Tarif, weicht der Server auf Haiku aus (nie umgekehrt).
//
// Secrets (Supabase → Edge Functions → Secrets):
//   AI_PROVIDER   bedrock (Standard: bedrock-runtime, EU-Profil) | bedrock-mantle | anthropic
//   AI_API_KEY    Bedrock-API-Schlüssel bzw. Claude-API-Schlüssel
//   AI_REGION     AWS-Region. bedrock: Standard eu-central-1 (Frankfurt), das EU-Profil (eu.…) verteilt nur auf
//                 EU-Rechenzentren. bedrock-mantle: Standard eu-west-1 (Irland), rechnet genau in dieser Region
//                 (Claude in der EU nur eu-west-1 und eu-north-1).
//   MODEL_HAIKU / MODEL_SONNET   optional, sonst Standard je Anbieter (siehe MODELS)
//   AI_BASE_URL   optional, eigener Endpunkt (z. B. zum Testen)
//   MAX_CALLS_PER_DAY  optional, Schutz gegen Endlosschleifen (Standard 80 Aufrufe je Konto und Tag)
//   MAX_STREAM_SECONDS optional, Laufzeitgrenze der Antwort (Standard 140 s, Supabase Free beendet nach 150 s; Pro: 390)
//   WORKER_WALL_SECONDS optional, Lebensdauer eines Supabase-Workers (Free 150, Pro 400). Ein Worker bedient oft mehrere
//                 Anfragen nacheinander (z. B. erst die Kontingent-Abfrage, dann den KI-Auftrag) und die Grenze zählt ab
//                 seinem Start, nicht ab der Anfrage. Deshalb rechnet der Server die schon verbrauchte Zeit ab.
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase selbst bereit.
//
// Ein Material kann mehrere Aufrufe brauchen (z. B. Grafik nachbessern): Die App schickt dafür dieselbe Auftrags-ID (job),
// gezählt wird jede ID einmal, und nur, wenn mindestens ein Aufruf geklappt hat.
// Ganze Stundenplanungen sind teurer (Plan + mehrere Materialien): Sie zählen mehrfach (JOB_UNITS, Spalte units).

// bedrock (bedrock-runtime, Frankfurt): EU-Profile; neue AWS-Konten bekommen dort Claude 4.x (Haiku 4.5, Sonnet 4.6),
// die 5er-Modelle schaltet AWS erst später frei (dann MODEL_HAIKU/MODEL_SONNET setzen, z. B. eu.anthropic.claude-sonnet-5-5).
// bedrock-mantle: Modell-IDs ohne eu.-Präfix, Antwort direkt als SSE.
const MODELS = {
  bedrock: { haiku: 'eu.anthropic.claude-haiku-4-5-20251001-v1:0', sonnet: 'eu.anthropic.claude-sonnet-4-6' },
  'bedrock-mantle': { haiku: 'anthropic.claude-haiku-4-5', sonnet: 'anthropic.claude-sonnet-5' },
  anthropic: { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5' }
};
const MAX_OUTPUT_TOKENS = 32000;
// Sonnet 4.6 denkt mit „adaptive“ oft so lange, dass für das Blatt selbst nichts übrig bleibt (Antwort abgeschnitten).
// Deshalb ein Richtwert fürs Denken je Denktiefe; der Rest von MAX_OUTPUT_TOKENS bleibt für das Ergebnis.
const THINKING_BUDGET: Record<string, number> = { low: 6000, medium: 10000, high: 16000 };
const MAX_BODY_CHARS = 8_000_000;          // reicht für 4 Buchseiten-Fotos
const EFFORTS = ['low', 'medium', 'high'];  // „sehr hoch“ wird auf hoch begrenzt (Kosten, Laufzeit)
// So viele Materialien zählt ein Auftrag dieser Art (gemessen: ganze Stunde ≈ 3,5 Sonnet-Blätter, Stundenphase ≈ 2)
export const JOB_UNITS: Record<string, number> = { full_lesson: 3, lesson_phase: 2 };
export function jobUnits(kind: unknown) { return JOB_UNITS[String(kind || '')] || 1; }

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, anthropic-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'x-tp-used, x-tp-limit, x-tp-model, x-tp-fallback'
};

type Env = Record<string, string | undefined>;

function json(status: number, data: unknown, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, ...extra, 'Content-Type': 'application/json' } });
}
function fail(status: number, type: string, message: string) {
  return json(status, { type: 'error', error: { type, message } });
}

function providerOf(env: Env): 'anthropic' | 'bedrock' | 'bedrock-mantle' {
  return env.AI_PROVIDER === 'anthropic' ? 'anthropic' : (env.AI_PROVIDER === 'bedrock-mantle' ? 'bedrock-mantle' : 'bedrock');
}

export function upstreamConfig(env: Env, tier: string) {
  const provider = providerOf(env);
  const model = (tier === 'haiku' ? env.MODEL_HAIKU : env.MODEL_SONNET) || MODELS[provider][tier === 'haiku' ? 'haiku' : 'sonnet'];
  const url = env.AI_BASE_URL
    || (provider === 'anthropic' ? 'https://api.anthropic.com/v1/messages'
      : provider === 'bedrock-mantle' ? `https://bedrock-mantle.${env.AI_REGION || 'eu-west-1'}.api.aws/anthropic/v1/messages`
      : `https://bedrock-runtime.${env.AI_REGION || 'eu-central-1'}.amazonaws.com/model/${encodeURIComponent(model)}/invoke-with-response-stream`);
  return { provider, model, url };
}

/* Nur bekannte Felder durchlassen, Modell und Grenzen setzt der Server */
export function cleanBody(body: any, model: string, provider: string) {
  if (!body || !Array.isArray(body.messages) || !body.messages.length) throw new Error('Auftrag ohne Inhalt.');
  const out: any = {
    model,
    max_tokens: Math.min(Math.max(1024, Number(body.max_tokens) || 16000), MAX_OUTPUT_TOKENS),
    messages: body.messages,
    stream: true
  };
  if (body.system) out.system = body.system;
  const oc = body.output_config || {};
  out.output_config = {};
  // Haiku 4.5 kennt keine Denktiefe (effort) und lehnt das Feld ab
  if (!/haiku-4-5/.test(model)) out.output_config.effort = EFFORTS.includes(oc.effort) ? oc.effort : (oc.effort === 'xhigh' || oc.effort === 'max' ? 'high' : 'medium');
  if (oc.format) out.output_config.format = oc.format;
  if (!Object.keys(out.output_config).length) delete out.output_config;
  if (provider === 'anthropic' && body.fallbacks && /sonnet/.test(model)) out.fallbacks = 'default';   // gibt es bei Bedrock nicht
  if (provider === 'bedrock') {
    // bedrock-runtime: Modell steht in der Adresse, Strom über eigenen Endpunkt, Version im Auftrag
    delete out.model;
    delete out.stream;
    out.anthropic_version = 'bedrock-2023-05-31';
    // Claude 4.x denkt nur mit ausdrücklichem adaptive (Haiku 4.5 kann das nicht)
    if (/claude-sonnet-4-6/.test(model)) {
      // budget_tokens gibt es nur bis 4.6, neuere Modelle lehnen es ab. Es muss kleiner als max_tokens sein (mindestens 1024).
      const budget = Math.min(THINKING_BUDGET[out.output_config.effort], Math.floor(out.max_tokens / 2));
      if (budget >= 1024) out.thinking = { type: 'enabled', budget_tokens: budget };
    } else if (/claude-(sonnet|opus)-4-[6-9]/.test(model)) out.thinking = { type: 'adaptive' };
  }
  return out;
}

/* AWS-Ereignisstrom (binär, application/vnd.amazon.eventstream) → SSE wie bei der Claude-API.
   Nachricht: Gesamtlänge (4) · Länge der Kopfzeilen (4) · Prüfsumme (4) · Kopfzeilen · Inhalt · Prüfsumme (4).
   Inhalt eines „chunk“ = {"bytes": Base64 eines Claude-Ereignisses}; Ausnahmen werden zu einem SSE-Fehler. */
function eventHeaders(buf: Uint8Array) {
  const out: Record<string, string> = {};
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const dec = new TextDecoder();
  let i = 0;
  while (i < buf.length) {
    const nameLen = buf[i++];
    const name = dec.decode(buf.subarray(i, i + nameLen)); i += nameLen;
    const type = buf[i++];
    if (type === 0 || type === 1) { out[name] = String(type === 0); continue; }
    const fixed: Record<number, number> = { 2: 1, 3: 2, 4: 4, 5: 8, 8: 8, 9: 16 };
    if (fixed[type]) { i += fixed[type]; continue; }
    const len = dv.getUint16(i); i += 2;            // 6 = Bytes, 7 = Text
    if (type === 7) out[name] = dec.decode(buf.subarray(i, i + len));
    i += len;
  }
  return out;
}

export function eventStreamToSse() {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buf = new Uint8Array(0);
  const sse = (o: any) => enc.encode(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const all = new Uint8Array(buf.length + chunk.length);
      all.set(buf); all.set(chunk, buf.length);
      buf = all;
      while (buf.length >= 12) {
        const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
        const total = dv.getUint32(0), hLen = dv.getUint32(4);
        if (buf.length < total) break;
        const h = eventHeaders(buf.subarray(12, 12 + hLen));
        const payload = dec.decode(buf.subarray(12 + hLen, total - 4));
        buf = buf.slice(total);
        let p: any = {};
        try { p = JSON.parse(payload || '{}'); } catch (_e) { p = {}; }
        if (h[':message-type'] === 'event' && h[':event-type'] === 'chunk' && p.bytes) {
          const bin = atob(p.bytes);
          const ev = JSON.parse(dec.decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
          controller.enqueue(sse(ev));
        } else if (h[':message-type'] === 'exception' || h[':message-type'] === 'error') {
          const kind = h[':exception-type'] || h[':error-code'] || 'error';
          const busy = /throttl|unavailable|overload|timeout/i.test(kind);
          controller.enqueue(sse({ type: 'error', error: { type: busy ? 'overloaded_error' : 'api_error', message: p.message || p.Message || kind } }));
        }
      }
    }
  });
}

async function sbFetch(env: Env, path: string, init: RequestInit = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || '';
  return fetch(`${env.SUPABASE_URL}${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) }
  });
}

async function rpc(env: Env, fn: string, args: unknown) {
  const r = await sbFetch(env, `/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`Datenbank (${fn}): ${r.status} ${await r.text()}`);
  return r.json();
}

async function currentUser(env: Env, req: Request) {
  const auth = req.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(auth)) return null;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY || '', Authorization: auth }
  });
  if (!r.ok) return null;
  const u = await r.json();
  return u && u.id ? u : null;
}

/* Zählt Aufrufe und Materialien direkt in der Tabelle (für die Prüfung vor dem Aufruf) */
async function usageFacts(env: Env, userId: string, job: string) {
  const dayStart = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const r = await sbFetch(env, `/rest/v1/tp_ai_usage?select=job,tier,status,units,created_at&user_id=eq.${userId}&created_at=gte.${dayStart}`);
  const rows: any[] = r.ok ? await r.json() : [];
  const seen = rows.find(x => x.job === job && x.status !== 'failed');
  return { callsToday: rows.length, jobSeen: !!seen, jobTier: seen ? (seen.tier === 'haiku' ? 'haiku' : 'sonnet') : null };
}

/* Welches Modell bekommt dieser Auftrag? Ein schon begonnenes Material bleibt beim selben Modell (zählt einmal). */
export function chooseTier(quota: any, want: string | undefined, jobTier: string | null, units = 1) {
  const left = (t: string) => {
    const q = quota[t] || {};
    if (q.limit == null) return quota.admin ? Infinity : 0;
    return q.limit - (q.used || 0);
  };
  const allowed = (t: string) => quota.admin || ((quota[t] || {}).limit || 0) > 0;
  if (jobTier && allowed(jobTier)) return { tier: jobTier, fallback: false, isNew: false };
  const first = want === 'sonnet' ? 'sonnet' : (quota.model === 'sonnet' ? 'sonnet' : 'haiku');
  if (left(first) >= units) return { tier: first, fallback: false, isNew: true };
  if (first === 'sonnet' && left('haiku') >= units) return { tier: 'haiku', fallback: true, isNew: true };
  return { tier: null, fallback: false, isNew: true };
}

async function insertUsage(env: Env, row: Record<string, unknown>) {
  const r = await sbFetch(env, '/rest/v1/tp_ai_usage', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) });
  if (!r.ok) throw new Error(`Datenbank (Zählung): ${r.status} ${await r.text()}`);
  return (await r.json())[0].id;
}

async function updateUsage(env: Env, id: number, patch: Record<string, unknown>) {
  await sbFetch(env, `/rest/v1/tp_ai_usage?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).catch(() => {});
}

/* Laufzeitgrenze: Supabase beendet eine Funktion hart nach 150 s (Free). Dann käme in der App nur ein abgeschnittenes,
   ungültiges JSON an. Kurz vorher brechen wir selbst ab und schicken einen verständlichen Fehler. */
const WORKER_STARTED = Date.now();

/* Zeit für die Antwort: höchstens MAX_STREAM_SECONDS und nie über das Ende des Workers hinaus (8 s Reserve) */
export function streamLimitMs(env: Env, now = Date.now(), startedAt = WORKER_STARTED) {
  const max = (Number(env.MAX_STREAM_SECONDS) || 140) * 1000;
  const wall = (Number(env.WORKER_WALL_SECONDS) || 150) * 1000;
  return Math.max(1000, Math.min(max, wall - (now - startedAt) - 8000));
}

export function deadlineStream(limitMs: number) {
  const enc = new TextEncoder();
  let timer: number | undefined;
  let closed = false;
  return new TransformStream({
    start(controller) {
      timer = setTimeout(() => {
        if (closed) return;
        closed = true;
        const err = { type: 'error', error: { type: 'tp_timeout', message: `Die KI hat für dieses Material zu lange gebraucht (über ${Math.round(limitMs / 1000)} s) und wurde abgebrochen. Bitte erneut versuchen, am besten mit geringerer Denktiefe.` } };
        controller.enqueue(enc.encode(`\n\nevent: error\ndata: ${JSON.stringify(err)}\n\n`));
        controller.terminate();
      }, limitMs) as unknown as number;
    },
    transform(chunk, controller) { if (!closed) controller.enqueue(chunk); },
    flush() { closed = true; clearTimeout(timer); }
  });
}

/* Liest Token-Zahlen und Fehler aus dem Datenstrom mit, ohne ihn zu verändern */
function meterStream(onDone: (info: any) => Promise<void>) {
  const decoder = new TextDecoder();
  let buf = '';
  const info: any = { ok: true, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, stop: null };
  const scan = (evt: string) => {
    const line = evt.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('');
    if (!line || !/"(message_start|message_delta|error)"/.test(line)) return;
    try {
      const d = JSON.parse(line);
      const u = d.type === 'message_start' ? d.message?.usage : d.usage;
      if (u) {
        if (u.input_tokens != null) info.input = u.input_tokens;
        if (u.output_tokens != null) info.output = u.output_tokens;
        if (u.cache_read_input_tokens != null) info.cacheRead = u.cache_read_input_tokens;
        if (u.cache_creation_input_tokens != null) info.cacheWrite = u.cache_creation_input_tokens;
      }
      if (d.type === 'message_delta' && d.delta?.stop_reason) info.stop = d.delta.stop_reason;
      if (d.type === 'error') info.ok = false;
    } catch (_e) { /* unvollständig, egal */ }
  };
  return new TransformStream({
    transform(chunk, controller) {
      controller.enqueue(chunk);
      buf += decoder.decode(chunk, { stream: true });
      let sep;
      while ((sep = buf.indexOf('\n\n')) !== -1) { scan(buf.slice(0, sep)); buf = buf.slice(sep + 2); }
    },
    async flush() {
      if (buf.trim()) scan(buf);
      if (!info.stop) info.ok = false;   // abgebrochen
      await onDone(info);
    }
  });
}

export async function handle(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail(405, 'method', 'Nur POST.');
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return fail(500, 'config', 'Server nicht eingerichtet.');

  const user = await currentUser(env, req);
  if (!user) return fail(401, 'tp_auth', 'Bitte in der App neu anmelden (Cloud).');

  const raw = await req.text();
  if (raw.length > MAX_BODY_CHARS) return fail(413, 'tp_size', 'Der Auftrag ist zu groß (zu viele oder zu große Fotos).');
  let payload: any;
  try { payload = JSON.parse(raw); } catch (_e) { return fail(400, 'tp_body', 'Ungültiger Auftrag.'); }

  const quota = await rpc(env, 'tp_quota', { p_user: user.id });
  if (payload.action === 'status') return json(200, quota);
  if (!quota.account) return fail(403, 'tp_no_account', 'Für dieses Konto ist die KI von Teacher’s Pet nicht freigeschaltet.');
  if (!quota.enabled) return fail(403, 'tp_disabled', 'Die KI von Teacher’s Pet ist für dieses Konto gerade nicht freigeschaltet.');

  const job = String(payload.job || '').slice(0, 80) || crypto.randomUUID();
  const facts = await usageFacts(env, user.id, job);
  const maxCalls = Number(env.MAX_CALLS_PER_DAY) || 80;
  if (!quota.admin && facts.callsToday >= maxCalls) {
    return fail(403, 'tp_daily', 'Heute wurden schon sehr viele KI-Aufrufe gestartet. Bitte morgen weitermachen.');
  }
  if (!quota.admin && !(quota.haiku?.limit > 0) && !(quota.sonnet?.limit > 0)) {
    return fail(403, 'tp_no_plan', 'Für dieses Konto ist noch keine KI freigeschaltet. Bitte den Zugangscode eingeben (Mehr → Konto & Cloud).');
  }
  const units = jobUnits(payload.kind);
  const pick = chooseTier(quota, payload.want, facts.jobTier, units);
  if (!pick.tier) {
    const when = quota.period === 'week' ? 'diese Woche' : 'diesen Monat';
    const t = payload.want === 'sonnet' || quota.model === 'sonnet' ? 'sonnet' : 'haiku';
    const q = quota[t] || {};
    const need = units > 1 ? ` Eine ${payload.kind === 'full_lesson' ? 'ganze Stundenplanung' : 'Stundenphase'} zählt ${units} Materialien.` : '';
    const state = (q.limit || 0) - (q.used || 0) > 0 ? 'reicht nicht' : 'ist aufgebraucht';
    return fail(403, 'tp_quota', `Das Kontingent für ${when} ${state} (${q.used || 0} von ${q.limit || 0} Materialien verbraucht).${need} Es gilt wieder ab ${quota.period === 'week' ? 'Montag' : 'dem 1. des nächsten Monats'}.`);
  }
  const tier = pick.tier;
  const isNew = pick.isNew;

  const up = upstreamConfig(env, tier);
  let body;
  try { body = cleanBody(payload.body, up.model, up.provider); } catch (e) { return fail(400, 'tp_body', (e as Error).message); }

  const usageId = await insertUsage(env, { user_id: user.id, job, tier, model: up.model, status: 'started', units });
  const headers: Record<string, string> = up.provider === 'bedrock'
    ? { 'Content-Type': 'application/json', Accept: 'application/vnd.amazon.eventstream', Authorization: `Bearer ${env.AI_API_KEY || ''}` }
    : {
      'Content-Type': 'application/json',
      'anthropic-version': req.headers.get('anthropic-version') || '2026-10-21',
      'x-api-key': env.AI_API_KEY || ''
    };
  if (body.fallbacks) headers['anthropic-beta'] = 'server-side-fallback-2026-07-01';

  let resp: Response;
  try {
    resp = await fetch(up.url, { method: 'POST', headers, body: JSON.stringify(body) });
  } catch (e) {
    await updateUsage(env, usageId, { status: 'failed' });
    return fail(529, 'overloaded_error', 'Der KI-Dienst ist gerade nicht erreichbar.');
  }
  if (!resp.ok || !resp.body) {
    const text = await resp.text().catch(() => '');
    await updateUsage(env, usageId, { status: 'failed' });
    console.error('Upstream', resp.status, text.slice(0, 2000));
    let msg = '';
    try { msg = JSON.parse(text).error?.message || JSON.parse(text).message || ''; } catch (_e) { msg = text.slice(0, 300); }
    // Fehler des Anbieters nie als 401/403 weitergeben, sonst meint die App, die Anmeldung der Lehrkraft sei falsch
    const status = resp.status === 400 ? 400 : (resp.status === 429 || resp.status >= 500 ? 529 : 502);
    return fail(status, status === 529 ? 'overloaded_error' : 'api_error', msg || `KI-Dienst meldet Fehler ${resp.status}.`);
  }

  const tq = quota[tier] || {};
  const used = (tq.used || 0) + (isNew ? units : 0);
  const sseBody = up.provider === 'bedrock' ? resp.body.pipeThrough(eventStreamToSse()) : resp.body;
  const limitMs = streamLimitMs(env);
  const metered = sseBody.pipeThrough(deadlineStream(limitMs)).pipeThrough(meterStream(async (info) => {
    await updateUsage(env, usageId, {
      status: info.ok ? 'ok' : 'failed', input_tokens: info.input, output_tokens: info.output,
      cache_read_tokens: info.cacheRead, cache_write_tokens: info.cacheWrite
    });
  }));
  return new Response(metered, {
    status: 200,
    headers: {
      ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache',
      'x-tp-used': String(used), 'x-tp-limit': tq.limit == null ? '' : String(tq.limit), 'x-tp-model': tier,
      'x-tp-fallback': pick.fallback ? '1' : ''
    }
  });
}

// @ts-ignore Deno gibt es nur auf dem Server; die Tests rufen handle() direkt auf
if (typeof Deno !== 'undefined') Deno.serve((req: Request) => handle(req, Deno.env.toObject()).catch((e) => {
  console.error(e);
  return fail(500, 'tp_server', 'Interner Fehler im KI-Server. Bitte später erneut versuchen.');
}));
