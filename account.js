/* Konto und KI von Teacher’s Pet (Beta): Anmeldung per Code bzw. Link aus der E-Mail am fest eingestellten Server
   (config.js), Daten-Passwort festlegen, KI-Aufträge über den eigenen Server (supabase/functions/ai) mit Kontingent.
   Wird vor app.js geladen; nutzt dessen Funktionen und Variablen (supabaseClient, currentUser, masterKey …) erst zur Laufzeit. */

const TP_AI_MODEL = 'tp-included';
const TP_AI_FUNCTION = 'ai';
let tpUsage = null;            // letzter bekannter Stand { plan, planLabel, model, period, used, limit, admin, enabled }
let tpPasswordMode = false;    // Cloud-Dialog: alte Anmeldung mit Passwort / eigenem Server zeigen
let tpCodeEmail = '';          // E-Mail, an die zuletzt ein Code ging
let tpPendingAccessCode = '';
let tpUsageStamp = 0;          // zählt jede neue Angabe zum Verbrauch: alte Abfragen überschreiben keine neueren  // Zugangscode, der nach der Anmeldung eingelöst wird

/* Anspruchsvolle Aufträge laufen über Claude Sonnet, alles andere über das Standardmodell des Tarifs (meist Haiku).
   Der Server weicht auf Haiku aus, wenn das Sonnet-Kontingent aufgebraucht ist. */
const TP_SONNET_TYPES = ['exam', 'full_lesson', 'lesson_phase'];

/* Ganze Stundenplanungen sind teurer: Sie zählen mehrfach (gleiche Werte wie JOB_UNITS im KI-Server) */
const TP_JOB_UNITS = { full_lesson: 3, lesson_phase: 2 };

/* Art des laufenden Auftrags für den Server (nur Stundenplanung zählt mehrfach) */
function tpAiJobKind() {
  const modal = document.getElementById('aiAssistantModal');
  if (!modal || !modal.classList.contains('open')) return undefined;
  const type = document.getElementById('aiPresetType')?.value || '';
  return TP_JOB_UNITS[type] ? type : undefined;
}

function tpWantSonnet() {
  const modal = document.getElementById('aiAssistantModal');
  if (!modal || !modal.classList.contains('open')) return false;   // z. B. Lehrplan auslesen: einfach
  const sel = document.getElementById('aiPresetType');
  const type = (sel && sel.value) || '';
  if (TP_SONNET_TYPES.includes(type)) return true;
  if (typeof activeQuickTest !== 'undefined' && activeQuickTest && activeQuickTest.type === 'exam') return true;
  return false;
}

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
  tpUsageStamp++;
  const tier = resp.headers.get('x-tp-model') === 'haiku' ? 'haiku' : 'sonnet';
  tpUsage = { ...(tpUsage || {}), [tier]: { used: Number(used), limit: limit === '' || limit === null ? null : Number(limit) } };
  tpRenderUsage();
  if (resp.headers.get('x-tp-fallback') === '1') {
    showToast('Das Sonnet-Kontingent ist aufgebraucht. Dieses Material entsteht mit Claude Haiku.');
  }
}

/* Stand beim Server abfragen (Tarif, Modell, verbraucht) */
async function tpFetchUsage() {
  if (!tpAiReady()) { tpUsage = null; tpRenderUsage(); return null; }
  const stamp = ++tpUsageStamp;
  let next;
  try {
    const req = await tpAiRequest();
    const resp = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify({ action: 'status' }) });
    const data = await resp.json().catch(() => null);
    next = resp.ok && data ? data : { error: (data && data.error && data.error.message) || `Fehler ${resp.status}` };
  } catch (e) {
    next = { error: e.message || String(e) };
  }
  if (stamp !== tpUsageStamp) return tpUsage;   // inzwischen kam ein neuerer Stand (z. B. aus einem KI-Auftrag)
  tpUsage = next;
  tpRenderUsage();
  return tpUsage;
}

function tpUsageText(u = tpUsage) {
  if (!u) return '';
  if (u.error) return 'KI-Kontingent gerade nicht abrufbar.';
  if (u.account === false) return 'Für dieses Konto ist die KI von Teacher’s Pet nicht freigeschaltet.';
  if (u.enabled === false) return 'Die KI von Teacher’s Pet ist für dieses Konto gerade nicht freigeschaltet.';
  if (tpNeedsAccessCode(u)) return 'Noch keine KI freigeschaltet: Bitte den Zugangscode eingeben.';
  const when = u.period === 'month' ? 'diesen Monat' : 'diese Woche';
  const one = (t, name) => {
    const q = u[t] || {};
    if (q.limit == null) return u.admin ? `${name} ${q.used || 0} (ohne Limit)` : '';
    if (!q.limit) return '';
    return `${name} ${q.used || 0} von ${q.limit}`;
  };
  const parts = [one('haiku', 'Haiku'), one('sonnet', 'Sonnet')].filter(Boolean);
  return [u.planLabel ? `Tarif ${u.planLabel}` : '', parts.length ? `${when}: ${parts.join(', ')} Materialien` : ''].filter(Boolean).join(' · ');
}

/* Schritt 2 im Erstellen: mit welchem Modell der Auftrag läuft und wie viel noch übrig ist */
function tpRenderCreateModel(type) {
  const el = document.getElementById('crTpModel');
  if (!el) return;
  const u = tpUsage;
  const on = typeof aiProvider === 'function' && aiProvider(resolveAiModel(getAiConfig())) === 'tp' && u && u.account && !u.error && !tpNeedsAccessCode(u);
  if (!on) { el.hidden = true; return; }
  if (type === undefined) type = document.getElementById('aiPresetType')?.value || '';
  const hard = TP_SONNET_TYPES.includes(type);
  const left = (t) => { const q = u[t] || {}; return q.limit == null ? (u.admin ? Infinity : 0) : q.limit - (q.used || 0); };
  let tier = hard ? 'sonnet' : (u.model === 'sonnet' ? 'sonnet' : 'haiku');
  const units = TP_JOB_UNITS[type] || 1;
  let note = hard ? ' (anspruchsvoller Auftrag)' : '';
  if (tier === 'sonnet' && left('sonnet') < units && left('haiku') >= units) { tier = 'haiku'; note = ' (Sonnet-Kontingent reicht nicht)'; }
  const l = left(tier);
  const cnt = units > 1 ? ` · zählt ${units} Materialien` : '';
  const rest = l === Infinity ? cnt : l >= units ? `${cnt} · noch ${l} ${u.period === 'month' ? 'diesen Monat' : 'diese Woche'}` : `${cnt} · Kontingent reicht nicht`;
  el.textContent = `Läuft mit Claude ${tier === 'sonnet' ? 'Sonnet' : 'Haiku'}${note}${rest}`;
  el.hidden = false;
}

/* Konto ohne Tarif (selbst erstellt, Code noch nicht eingelöst) */
function tpNeedsAccessCode(u = tpUsage) {
  return !!(u && u.account !== false && !u.error && !u.admin && !((u.haiku || {}).limit > 0) && !((u.sonnet || {}).limit > 0));
}

function tpRenderUsage() {
  const text = tpUsageText();
  ['tpQuotaLine', 'aiTpQuota'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
  });
  tpRenderCreateModel();
  const redeem = document.getElementById('tpRedeemBox');
  if (redeem) redeem.hidden = !(currentUser && tpNeedsAccessCode());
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
  const accessInput = document.getElementById('tpAccessCodeInput');
  const access = tpNormCode(accessInput ? accessInput.value : '');
  showCloudError('');
  const btn = document.getElementById('tpSendCodeBtn');
  btn.disabled = true;
  try {
    if (access) {
      // Neues Konto nur mit gültigem Zugangscode; eingelöst wird er nach der Anmeldung (tp_redeem_code)
      const { data: label, error: codeErr } = await client.rpc('tp_check_code', { p_code: access });
      if (codeErr) throw new Error('Der Zugangscode konnte nicht geprüft werden: ' + codeErr.message);
      if (!label) { showCloudError('Dieser Zugangscode ist ungültig oder schon verbraucht.'); return; }
    }
    tpPendingAccessCode = access;
    const { error } = await client.auth.signInWithOtp({
      email, options: { shouldCreateUser: !!access, emailRedirectTo: location.origin + location.pathname }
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
      ? 'Für diese E-Mail gibt es noch kein Konto. Für ein neues Konto bitte den Zugangscode eintragen.'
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
      for (const type of ['signup', 'invite']) {   // Code aus der Bestätigung eines neuen Kontos bzw. der Einladung
        const again = await client.auth.verifyOtp({ email, token, type });
        if (!again.error) { res = again; break; }
      }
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
  if (tpPendingAccessCode) await tpRedeemCode(tpPendingAccessCode, { quiet: true });
  updateCloudModalUI();
  await syncOnStartupOrResume();   // ohne Daten-Passwort: vorhandene Daten → Entsperren, sonst Festlegen (syncRun)
}

function tpNormCode(v) {
  return String(v || '').toUpperCase().replace(/\s+/g, '').trim();
}

/* Zugangscode einlösen: setzt den Tarif des Kontos */
async function tpRedeemCode(code, { quiet = false } = {}) {
  code = tpNormCode(code);
  if (!code) return showCloudError('Bitte den Zugangscode eingeben.');
  if (!supabaseClient || !currentUser) return showCloudError('Bitte zuerst anmelden.');
  const { data, error } = await supabaseClient.rpc('tp_redeem_code', { p_code: code });
  if (error) {
    showCloudError(/ungültig|verbraucht/i.test(error.message) ? 'Dieser Zugangscode ist ungültig oder schon verbraucht.' : 'Der Code konnte nicht eingelöst werden: ' + error.message);
    return false;
  }
  tpPendingAccessCode = '';
  tpUsageStamp++;
  const input = document.getElementById('tpAccessCodeInput');
  if (input) input.value = '';
  tpUsage = data || null;
  tpRenderUsage();
  if (!quiet) showToast(`Zugangscode eingelöst: ${data && data.planLabel ? 'Tarif ' + data.planLabel : 'KI freigeschaltet'}.`);
  return true;
}

function tpRedeemFromBox() {
  return tpRedeemCode(document.getElementById('tpRedeemInput').value).then(ok => {
    if (ok) document.getElementById('tpRedeemInput').value = '';
  });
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
