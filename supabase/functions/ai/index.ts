// Teacher's Pet: KI-Zugang für Lehrkräfte ohne eigenen Schlüssel (Supabase Edge Function „ai“).
// Die App schickt denselben Auftrag wie an Claude, dieser Server prüft Konto und Kontingent, wählt das Modell
// und reicht die Antwort gestreamt durch. Der KI-Schlüssel liegt nur hier als Secret, nie im Browser.
//
// Modellwahl: Jeder Tarif hat ein Standardmodell und je ein Kontingent für Haiku und Sonnet. Die App meldet
// anspruchsvolle Aufträge (Klassenarbeit, Stundenplanung) mit want: 'sonnet', die laufen über Sonnet; alles andere
// über das Standardmodell. Ist Sonnet aufgebraucht oder nicht im Tarif, weicht der Server auf Haiku aus (nie umgekehrt).
//
// Secrets (Supabase → Edge Functions → Secrets):
//   AI_PROVIDER   bedrock (Standard) | anthropic
//   AI_API_KEY    Bedrock-API-Schlüssel bzw. Claude-API-Schlüssel
//   AI_REGION     AWS-Region, Standard eu-west-1 (Irland). bedrock-mantle rechnet immer in genau dieser Region,
//                 Claude gibt es dort in der EU nur in eu-west-1 (Irland) und eu-north-1 (Stockholm).
//   MODEL_HAIKU / MODEL_SONNET   optional, sonst Standard je Anbieter (siehe MODELS)
//   AI_BASE_URL   optional, eigener Endpunkt (z. B. zum Testen)
//   MAX_CALLS_PER_DAY  optional, Schutz gegen Endlosschleifen (Standard 80 Aufrufe je Konto und Tag)
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase selbst bereit.
//
// Ein Material kann mehrere Aufrufe brauchen (z. B. Grafik nachbessern): Die App schickt dafür dieselbe Auftrags-ID (job),
// gezählt wird jede ID einmal, und nur, wenn mindestens ein Aufruf geklappt hat.

// Bedrock (bedrock-mantle): Modell-IDs ohne eu.-Präfix. Claude Haiku 4.5 und Sonnet 5 sind für alle Bedrock-Konten offen;
// Haiku 5.5 / Sonnet 5.5 schaltet AWS bei neuen Konten erst später frei (dann MODEL_HAIKU/MODEL_SONNET setzen).
const MODELS = {
  bedrock: { haiku: 'anthropic.claude-haiku-4-5', sonnet: 'anthropic.claude-sonnet-5' },
  anthropic: { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5-5' }
};
const MAX_OUTPUT_TOKENS = 32000;
const MAX_BODY_CHARS = 8_000_000;          // reicht für 4 Buchseiten-Fotos
const EFFORTS = ['low', 'medium', 'high'];  // „sehr hoch“ wird auf hoch begrenzt (Kosten, Laufzeit)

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

function providerOf(env: Env) {
  return env.AI_PROVIDER === 'anthropic' ? 'anthropic' : 'bedrock';
}

export function upstreamConfig(env: Env, tier: string) {
  const provider = providerOf(env);
  const model = (tier === 'haiku' ? env.MODEL_HAIKU : env.MODEL_SONNET) || MODELS[provider][tier === 'haiku' ? 'haiku' : 'sonnet'];
  const url = env.AI_BASE_URL
    || (provider === 'anthropic' ? 'https://api.anthropic.com/v1/messages'
      : `https://bedrock-mantle.${env.AI_REGION || 'eu-west-1'}.api.aws/anthropic/v1/messages`);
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
  return out;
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
  const r = await sbFetch(env, `/rest/v1/tp_ai_usage?select=job,tier,status,created_at&user_id=eq.${userId}&created_at=gte.${dayStart}`);
  const rows: any[] = r.ok ? await r.json() : [];
  const seen = rows.find(x => x.job === job && x.status !== 'failed');
  return { callsToday: rows.length, jobSeen: !!seen, jobTier: seen ? (seen.tier === 'haiku' ? 'haiku' : 'sonnet') : null };
}

/* Welches Modell bekommt dieser Auftrag? Ein schon begonnenes Material bleibt beim selben Modell (zählt einmal). */
export function chooseTier(quota: any, want: string | undefined, jobTier: string | null) {
  const left = (t: string) => {
    const q = quota[t] || {};
    if (q.limit == null) return quota.admin ? Infinity : 0;
    return q.limit - (q.used || 0);
  };
  const allowed = (t: string) => quota.admin || ((quota[t] || {}).limit || 0) > 0;
  if (jobTier && allowed(jobTier)) return { tier: jobTier, fallback: false, isNew: false };
  const first = want === 'sonnet' ? 'sonnet' : (quota.model === 'sonnet' ? 'sonnet' : 'haiku');
  if (left(first) > 0) return { tier: first, fallback: false, isNew: true };
  if (first === 'sonnet' && left('haiku') > 0) return { tier: 'haiku', fallback: true, isNew: true };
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
  const pick = chooseTier(quota, payload.want, facts.jobTier);
  if (!pick.tier) {
    const when = quota.period === 'week' ? 'diese Woche' : 'diesen Monat';
    const t = payload.want === 'sonnet' || quota.model === 'sonnet' ? 'sonnet' : 'haiku';
    const q = quota[t] || {};
    return fail(403, 'tp_quota', `Das Kontingent für ${when} ist aufgebraucht (${q.used || 0} von ${q.limit || 0} Materialien). Es gilt wieder ab ${quota.period === 'week' ? 'Montag' : 'dem 1. des nächsten Monats'}.`);
  }
  const tier = pick.tier;
  const isNew = pick.isNew;

  const up = upstreamConfig(env, tier);
  let body;
  try { body = cleanBody(payload.body, up.model, up.provider); } catch (e) { return fail(400, 'tp_body', (e as Error).message); }

  const usageId = await insertUsage(env, { user_id: user.id, job, tier, model: up.model, status: 'started' });
  const headers: Record<string, string> = {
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
  const used = (tq.used || 0) + (isNew ? 1 : 0);
  const metered = resp.body.pipeThrough(meterStream(async (info) => {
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
