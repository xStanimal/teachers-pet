/* Konto und KI von Teacher’s Pet (Beta): Anmeldung per Code bzw. Link aus der E-Mail am fest eingestellten Server
   (config.js), Daten-Passwort festlegen, KI-Aufträge über den eigenen Server (supabase/functions/ai) mit Kontingent.
   Wird vor app.js geladen; nutzt dessen Funktionen und Variablen (supabaseClient, currentUser, masterKey …) erst zur Laufzeit. */

const TP_AI_MODEL = 'tp-included';
const TP_AI_FUNCTION = 'ai';
let tpUsage = null;            // letzter bekannter Stand { plan, planLabel, model, period, used, limit, admin, enabled }
let tpPasswordMode = false;    // Cloud-Dialog: alte Anmeldung mit Passwort / eigenem Server zeigen
let tpCodeEmail = '';          // E-Mail, an die zuletzt ein Code ging

/* Fest eingestellter Server aus config.js oder null */
function tpCloudPreset() {
  const c = typeof TP_CLOUD !== 'undefined' ? TP_CLOUD : null;
  return c && c.url && c.key ? { url: String(c.url).trim(), key: String(c.key).trim() } : null;
}

/* Gibt es die KI von Teacher’s Pet hier überhaupt (fester Server oder schon angemeldet)? */
function tpAiOffered() {
  return !!(tpCloudPreset() || (supabaseClient && currentUser));
}

function tpAiReady() {
  return !!(supabaseClient && currentUser && cloudConn.url);
}

/* Adresse und Kopfzeilen für einen Aufruf des KI-Servers, angemeldet mit dem Cloud-Konto */
async function tpAiRequest() {
  if (!tpAiReady()) throw new Error('Für die KI von Teacher’s Pet bitte zuerst in der Cloud anmelden.');
  const { data, error } = await supabaseClient.auth.getSession();   // erneuert das Anmelde-Token bei Bedarf
  const token = data && data.session && data.session.access_token;
  if (error || !token) throw new Error('Die Anmeldung ist abgelaufen. Bitte in der Cloud neu anmelden.');
  return {
    url: cloudConn.url.replace(/\/+$/, '') + '/functions/v1/' + TP_AI_FUNCTION,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: cloudConn.key }
  };
}

/* Ein Material = eine Auftrags-ID: Nachbessern derselben Arbeit zählt nicht doppelt (drafts.js startet je KI-Auftrag eine Sitzung) */
function tpAiJobId() {
  return (typeof draftSession !== 'undefined' && draftSession && draftSession.id) || uid('job');
}

function tpAiNoteUsage(resp) {
  const used = resp.headers.get('x-tp-used');
  if (used === null) return;
  const limit = resp.headers.get('x-tp-limit');
  tpUsage = { ...(tpUsage || {}), used: Number(used), limit: limit === '' || limit === null ? null : Number(limit),
    model: resp.headers.get('x-tp-model') || (tpUsage && tpUsage.model) };
  tpRenderUsage();
}

/* Stand beim Server abfragen (Tarif, Modell, verbraucht) */
async function tpFetchUsage() {
  if (!tpAiReady()) { tpUsage = null; tpRenderUsage(); return null; }
  try {
    const req = await tpAiRequest();
    const resp = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify({ action: 'status' }) });
    const data = await resp.json().catch(() => null);
    tpUsage = resp.ok && data ? data : { error: (data && data.error && data.error.message) || `Fehler ${resp.status}` };
  } catch (e) {
    tpUsage = { error: e.message || String(e) };
  }
  tpRenderUsage();
  return tpUsage;
}

function tpUsageText(u = tpUsage) {
  if (!u) return '';
  if (u.error) return 'KI-Kontingent gerade nicht abrufbar.';
  if (u.account === false) return 'Für dieses Konto ist die KI von Teacher’s Pet nicht freigeschaltet.';
  if (u.enabled === false) return 'Die KI von Teacher’s Pet ist für dieses Konto gerade nicht freigeschaltet.';
  const model = u.model === 'haiku' ? 'Claude Haiku' : 'Claude Sonnet';
  const when = u.period === 'month' ? 'diesen Monat' : 'diese Woche';
  const parts = [u.planLabel ? `Tarif ${u.planLabel}` : '', model];
  if (u.limit == null) parts.push(u.used != null ? `${when} ${u.used} Materialien, ohne Limit` : 'ohne Limit');
  else parts.push(`${when} ${u.used} von ${u.limit} Materialien`);
  return parts.filter(Boolean).join(' · ');
}

function tpRenderUsage() {
  const text = tpUsageText();
  ['tpQuotaLine', 'aiTpQuota'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
  });
}

/* ---------- Anmeldung per Code aus der E-Mail (fester Server) ---------- */

/* Supabase-Client für den festen Server anlegen (ohne gespeicherte Einstellungen) */
function tpPresetClient() {
  const preset = tpCloudPreset();
  if (!preset) return null;
  if (!supabaseClient || cloudConn.url !== preset.url) cloudConnect(preset.url, preset.key);
  return supabaseClient;
}

async function cloudSendCode() {
  const email = document.getElementById('tpEmailInput').value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showCloudError('Bitte eine gültige E-Mail-Adresse eingeben.');
  const client = tpPresetClient();
  if (!client) return showCloudError('Kein Server eingestellt.');
  showCloudError('');
  const btn = document.getElementById('tpSendCodeBtn');
  btn.disabled = true;
  try {
    const { error } = await client.auth.signInWithOtp({
      email, options: { shouldCreateUser: false, emailRedirectTo: location.origin + location.pathname }
    });
    if (error) throw error;
    tpCodeEmail = email;
    document.getElementById('tpCodeStep').hidden = false;
    document.getElementById('tpCodeSentTo').textContent = email;
    document.getElementById('tpCodeInput').value = '';
    document.getElementById('tpCodeInput').focus();
  } catch (err) {
    const msg = String(err.message || err);
    showCloudError(/signup|not allowed|not found|user/i.test(msg)
      ? 'Für diese E-Mail ist noch kein Zugang freigeschaltet. Bitte die Adresse prüfen, unter der du eingeladen wurdest.'
      : /rate|seconds|too many/i.test(msg) ? 'Bitte kurz warten, bevor ein neuer Code geschickt wird.' : 'Der Code konnte nicht geschickt werden: ' + msg);
  } finally {
    btn.disabled = false;
  }
}

async function cloudVerifyCode() {
  const token = document.getElementById('tpCodeInput').value.replace(/\s+/g, '');
  const email = tpCodeEmail || document.getElementById('tpEmailInput').value.trim().toLowerCase();
  if (!/^\d{6,10}$/.test(token)) return showCloudError('Bitte den Code aus der E-Mail eingeben (nur Ziffern).');
  const client = tpPresetClient();
  showCloudError('');
  try {
    let res = await client.auth.verifyOtp({ email, token, type: 'email' });
    if (res.error) {
      const again = await client.auth.verifyOtp({ email, token, type: 'invite' });   // Code aus der Einladung
      if (!again.error) res = again;
    }
    if (res.error) throw res.error;
    await cloudSignedIn(res.data.user || (res.data.session && res.data.session.user), email);
  } catch (err) {
    showCloudError(/expired|invalid/i.test(String(err.message || err))
      ? 'Der Code stimmt nicht oder ist abgelaufen. Bitte einen neuen Code anfordern.'
      : 'Anmeldung fehlgeschlagen: ' + (err.message || err));
  }
}

/* Nach der Anmeldung per Code oder Link: merken, Daten-Passwort festlegen bzw. Daten holen */
async function cloudSignedIn(user, email) {
  if (!user) throw new Error('Keine Anmeldung erhalten.');
  currentUser = user;
  tpCodeEmail = '';
  const tpStep = document.getElementById('tpCodeStep');
  if (tpStep) tpStep.hidden = true;
  saveSbConfig('', '', email || user.email || '', masterKey);   // fester Server: URL/Schlüssel kommen aus config.js
  updateCloudModalUI();
  await syncOnStartupOrResume();   // ohne Daten-Passwort: vorhandene Daten → Entsperren, sonst Festlegen (syncRun)
}

function cloudShowPasswordLogin(on = true) {
  tpPasswordMode = on;
  updateCloudModalUI();
}

/* Erstes Daten-Passwort für ein neues Konto (in der Cloud liegt noch nichts) */
async function cloudSetMasterKey() {
  const a = document.getElementById('tpNewKeyInput').value;
  const b = document.getElementById('tpNewKeyRepeat').value;
  if (a.length < 8) return showCloudError('Das Daten-Passwort braucht mindestens 8 Zeichen.');
  if (a !== b) return showCloudError('Die beiden Eingaben stimmen nicht überein.');
  showCloudError('');
  masterKey = a;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}'); } catch (e) {}
  saveSbConfig(cfg.url || '', cfg.key || '', cfg.email || (currentUser && currentUser.email) || '', masterKey);
  document.getElementById('e2ePassConnectedInput').value = masterKey;
  document.getElementById('tpNewKeyInput').value = '';
  document.getElementById('tpNewKeyRepeat').value = '';
  updateCloudModalUI();
  await syncOnStartupOrResume();   // gibt es doch schon Daten, fragt der Abgleich nach dem passenden Passwort
}

/* Teil von updateCloudModalUI (app.js): welche Anmeldung bzw. welcher Schritt sichtbar ist */
function tpUpdateLoginUI() {
  const preset = tpCloudPreset();
  const codeBox = document.getElementById('cloudCodeLogin');
  const pwBox = document.getElementById('cloudPasswordLogin');
  const keyBox = document.getElementById('cloudKeySetup');
  if (!codeBox) return;
  const codeMode = !!preset && !tpPasswordMode;
  codeBox.hidden = !codeMode;
  pwBox.hidden = codeMode;
  document.getElementById('cloudBackToCode').hidden = !preset;
  const needKey = !!(currentUser && !masterKey);
  keyBox.hidden = !needKey;
  const show = (id, on, display = '') => { document.getElementById(id).style.display = on ? display : 'none'; };
  show('cloudKeyRow', !needKey && !codeMode, 'flex');   // mit Code-Anmeldung kein Master-Key-Feld mehr
  show('cloudPushBtn', !needKey);
  show('cloudPullBtn', !needKey);
  show('cloudSqlGroup', !preset || tpPasswordMode);   // Einrichtungs-SQL nur für den eigenen Server
  if (codeMode && !currentUser) document.getElementById('cloudUserInfo').textContent = 'Nicht angemeldet';
  const quota = document.getElementById('tpQuotaLine');
  if (quota && !currentUser) quota.hidden = true;
}
