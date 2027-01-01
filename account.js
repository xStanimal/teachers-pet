/* Konto und KI von Teacher’s Pet (Beta): Anmeldung mit E-Mail + Passwort am fest eingestellten Server (config.js),
   Zugangscode als Gutschein, Daten-Passwort (getrennt vom Anmelde-Passwort) mit Wiederherstellungs-Code,
   „Konto & Abo“ mit Tarif und Kontingent, KI-Aufträge über den eigenen Server (supabase/functions/ai).
   Wird vor app.js geladen; nutzt dessen Funktionen und Variablen (supabaseClient, currentUser, masterKey …) erst zur Laufzeit. */

const TP_AI_MODEL = 'tp-included';
const TP_AI_FUNCTION = 'ai';
let tpUsage = null;            // letzter bekannter Stand { plan, planLabel, model, period, used, limit, admin, enabled }
let tpPasswordMode = false;    // Cloud-Dialog: alte Anmeldung mit Passwort / eigenem Server zeigen
let tpPendingAccessCode = '';  // Zugangscode, der nach der Anmeldung eingelöst wird
let tpUsageStamp = 0;          // zählt jede neue Angabe zum Verbrauch: alte Abfragen überschreiben keine neueren

/* Anspruchsvolle Aufträge laufen über Claude Sonnet, alles andere über das Standardmodell des Tarifs (meist Haiku).
   Der Server weicht auf Haiku aus, wenn das Sonnet-Kontingent aufgebraucht ist. */
const TP_SONNET_TYPES = ['exam', 'full_lesson', 'lesson_phase'];

/* Braucht diese Art Sonnet? Auch Oberstufentests über 20 Minuten, die wie eine kleine Klausur sind (qtTestProfile, quicktest.js) */
function tpTypeNeedsSonnet(type) {
  if (TP_SONNET_TYPES.includes(type)) return true;
  if (type !== 'test') return false;
  const courseId = document.getElementById('aiCourseSelect')?.value;
  return qtTestProfile(state.courses.find(c => c.id === courseId)).klausur;
}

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
  if (tpTypeNeedsSonnet(type)) return true;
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

/* Ein Material = eine Auftrags-ID: Nachbessern derselben Arbeit zählt nicht doppelt (drafts.js startet je KI-Auftrag eine Sitzung).
   draftSession.job statt .id: Das Autospeichern an der Stunde wechselt die Entwurfs-id mitten in einer ganzen Stunde. */
function tpAiJobId() {
  const s = typeof draftSession !== 'undefined' && draftSession;
  return (s && (s.job || s.id)) || uid('job');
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
/* Welches Modell der Server für diese Art voraussichtlich nimmt (gleiche Regeln wie chooseTier im KI-Server) */
function tpTierFor(type, u) {
  const left = (t) => { const q = u[t] || {}; return q.limit == null ? (u.admin ? Infinity : 0) : q.limit - (q.used || 0); };
  const units = TP_JOB_UNITS[type] || 1;
  const tier = tpTypeNeedsSonnet(type) || u.model === 'sonnet' ? 'sonnet' : 'haiku';
  const short = tier === 'sonnet' && left('sonnet') < units && left('haiku') >= units;
  return short ? { tier: 'haiku', units, left: left('haiku'), short } : { tier, units, left: left(tier), short };
}

/* Haiku arbeitet auf unserem Server ohne einstellbare Denktiefe: dann nichts von „hoher Denktiefe“ anzeigen */
function tpRunsWithoutThinking() {
  const u = tpUsage;
  if (!u || !u.account || u.error || aiProvider(resolveAiModel(getAiConfig())) !== 'tp') return false;
  return tpTierFor(document.getElementById('aiPresetType')?.value || '', u).tier === 'haiku';
}

function tpRenderCreateModel(type) {
  const el = document.getElementById('crTpModel');
  if (!el) return;
  const u = tpUsage;
  const on = typeof aiProvider === 'function' && aiProvider(resolveAiModel(getAiConfig())) === 'tp' && u && u.account && !u.error && !tpNeedsAccessCode(u);
  if (!on) { el.hidden = true; return; }
  if (type === undefined) type = document.getElementById('aiPresetType')?.value || '';
  const { tier, units, left: l, short } = tpTierFor(type, u);
  const note = short ? ' (Sonnet-Kontingent reicht nicht)' : tpTypeNeedsSonnet(type) ? ' (anspruchsvoller Auftrag)' : '';
  const cnt = units > 1 ? ` · zählt ${units} Materialien` : '';
  const rest = l === Infinity ? cnt : l >= units ? `${cnt} · noch ${l} ${u.period === 'month' ? 'diesen Monat' : 'diese Woche'}` : `${cnt} · Kontingent reicht nicht`;
  el.textContent = `Läuft mit Claude ${tier === 'sonnet' ? 'Sonnet' : 'Haiku'}${note}${rest}`;
  el.hidden = false;
  updateAiThinkingHint();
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
  tpRenderPill();
  const acc = document.getElementById('tpAccountModal');
  if (acc && acc.classList.contains('open')) tpRenderAccount();
}


/* ---------- Anmeldung mit E-Mail + Passwort (fester Server) ----------
   Anmelde-Passwort (Supabase Auth) und Daten-Passwort (Master-Key, verschlüsselt die Daten im Browser) bleiben getrennt.
   Der Zugangscode ist nur ein Gutschein: geprüft vor dem Konto-Erstellen, eingelöst nach der ersten Anmeldung,
   jederzeit auch unter „Konto & Abo“. */

const TP_SIGNUP_NEEDS_CODE = true;   // Beta: neues Konto nur mit Zugangscode. Nach dem Release false (alle starten mit Gratis).
const TP_AUTH_SEEN_KEY = 'notenmanager_tp_auth_seen';        // Anmeldemaske beim Start schon einmal gezeigt
const TP_PENDING_CODE_KEY = 'notenmanager_tp_pending_code';  // { email, code } bis zur Bestätigung per Link
const TP_RESCUE_TABLE = 'tp_key_backup';
const TP_RESCUE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';   // 32 Zeichen, ohne 0/O und 1/I
let tpAuthEmail = '';          // E-Mail des laufenden Schritts (Bestätigen, Passwort vergessen)
let tpRecoveryLink = false;    // über den Link „Passwort zurücksetzen“ angemeldet: kein Code nötig
let tpRescueShown = '';        // gerade angezeigter Wiederherstellungs-Code (nur im Speicher)
let tpRescueAt = undefined;    // Datum des gespeicherten Codes, null = keiner, undefined = unbekannt

const TP_AUTH_TEXT = {
  login: ['Willkommen bei Teacher’s Pet', 'Melde dich mit deinem Konto an.'],
  signup: ['Konto erstellen', 'Deine Daten werden verschlüsselt, bevor sie dein Gerät verlassen.'],
  confirm: ['E-Mail bestätigen', ''],
  forgot: ['Passwort vergessen?', 'Wir schicken dir einen Code für ein neues Anmelde-Passwort. Deine Daten bleiben dabei verschlüsselt und unverändert.'],
  reset: ['Neues Passwort', ''],
  key: ['Daten-Passwort festlegen', 'Das machst du nur einmal für dein Konto.'],
  rescue: ['Dein Wiederherstellungs-Code', 'Bitte jetzt drucken oder sicher speichern.']
};

/* Supabase-Client für den festen Server anlegen (ohne gespeicherte Einstellungen) */
function tpPresetClient() {
  const preset = tpCloudPreset();
  if (!preset) return null;
  if (!supabaseClient || cloudConn.url !== preset.url) cloudConnect(preset.url, preset.key);
  return supabaseClient;
}

function tpRedirectUrl() { return location.origin + location.pathname; }
function tpNormEmail(v) { return String(v || '').trim().toLowerCase(); }
function tpValidEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); }

/* Läuft die App gerade am festen Server (nicht an einem eigenen)? */
function tpOnPreset() {
  const preset = tpCloudPreset();
  return !!preset && !tpPasswordMode && (!cloudConn.url || cloudConn.url === preset.url);
}

function tpAuthError(msg) {
  const el = document.getElementById('tpAuthError');
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}

function tpAuthInfo(msg) {
  const el = document.getElementById('tpAuthInfo');
  el.textContent = msg || '';
  el.hidden = !msg;
}

function tpAuthStep(step, sub) {
  const box = document.querySelector('#tpAuthModal .tp-auth');
  if (!box) return;
  box.dataset.step = step;
  const [title, text] = TP_AUTH_TEXT[step] || TP_AUTH_TEXT.login;
  document.getElementById('tpAuthTitle').textContent = title;
  document.getElementById('tpAuthSub').textContent = sub || text;
  tpAuthError('');
  tpAuthInfo('');
  document.getElementById('tpAuthSkip').hidden = !!currentUser || !['login', 'signup'].includes(step);
  document.querySelector('#tpAuthModal .tp-auth-close').hidden = step === 'rescue';
  document.getElementById('tpSignupCodeGroup').hidden = !TP_SIGNUP_NEEDS_CODE;
  document.getElementById('tpResetCodeGroup').hidden = tpRecoveryLink;
  ['tpLoginEmail', 'tpSignupEmail', 'tpForgotEmail'].forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.value && tpAuthEmail) el.value = tpAuthEmail;
  });
  const first = box.querySelector(`.tp-auth-step[data-for="${step}"] input:not([type=checkbox])`);
  if (first && document.getElementById('tpAuthModal').classList.contains('open')) setTimeout(() => (first.value ? null : first.focus()), 50);
}

/* Anmeldemaske öffnen (nur am festen Server, sonst der Cloud-Dialog mit eigenem Server) */
function tpOpenAuth(step = 'login', sub) {
  if (!tpCloudPreset()) return openSyncModal();
  if (tpPasswordMode) { tpPasswordMode = false; }
  if (!tpPresetClient()) return openSyncModal();
  if (!tpAuthEmail) {
    try { tpAuthEmail = (JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}').email) || ''; } catch (e) {}
  }
  closeModal('syncModal');
  openModal('tpAuthModal');
  tpAuthStep(step, sub);
}

function tpCloseAuth(skip = false) {
  if (skip) localStorage.setItem(TP_AUTH_SEEN_KEY, '1');
  closeModal('tpAuthModal');
}

/* Beim Start: noch nie angemeldet → Anmeldemaske einmal zeigen */
function tpMaybeWelcome() {
  if (!tpOnPreset() || currentUser || localStorage.getItem(TP_AUTH_SEEN_KEY)) return;
  tpOpenAuth('login');
}

/* Fester Server: Daten-Passwort in der Anmeldemaske festlegen; eigener Server: wie bisher im Cloud-Dialog */
function tpAskMasterKey() {
  if (tpOnPreset()) tpOpenAuth('key');
  else openSyncModal();
}

/* Für Knöpfe wie die Cloud-Anzeige: anmelden lassen */
function openCloudLogin() {
  if (tpOnPreset() && !currentUser) tpOpenAuth('login');
  else openSyncModal();
}

/* Wartet auf den Link „Passwort zurücksetzen“ aus der E-Mail (supabase-js meldet PASSWORD_RECOVERY) */
function tpWatchAuth(client) {
  if (!client || !client.auth || typeof client.auth.onAuthStateChange !== 'function') return;
  client.auth.onAuthStateChange((event, session) => {
    if (event !== 'PASSWORD_RECOVERY') return;
    tpRecoveryLink = true;
    if (session && session.user) tpAuthEmail = session.user.email || tpAuthEmail;
    setTimeout(() => tpOpenAuth('reset', 'Lege jetzt ein neues Passwort für die Anmeldung fest.'), 0);   // nie im Rückruf auf supabase warten
  });
}

async function tpBusy(btnId, fn) {
  const btn = btnId && document.getElementById(btnId);
  if (btn) btn.disabled = true;
  try { return await fn(); } finally { if (btn) btn.disabled = false; }
}

function tpAuthErrText(err, fallback) {
  const msg = String((err && err.message) || err || '');
  if (/rate|seconds|too many/i.test(msg)) return 'Bitte kurz warten und es dann noch einmal versuchen.';
  if (/expired|invalid.*(token|otp)|token.*invalid/i.test(msg)) return 'Der Code stimmt nicht oder ist abgelaufen. Bitte einen neuen anfordern.';
  if (/weak|pwned|leaked|characters/i.test(msg)) return 'Dieses Passwort ist zu unsicher. Bitte ein längeres oder anderes wählen.';
  if (/fetch|network|load failed/i.test(msg)) return 'Keine Verbindung zum Server. Bitte die Internetverbindung prüfen.';
  return fallback + (msg ? ': ' + msg : '');
}

async function tpLogin() {
  const email = tpNormEmail(document.getElementById('tpLoginEmail').value);
  const password = document.getElementById('tpLoginPass').value;
  if (!tpValidEmail(email)) return tpAuthError('Bitte eine gültige E-Mail-Adresse eingeben.');
  if (!password) return tpAuthError('Bitte das Passwort eingeben.');
  const client = tpPresetClient();
  if (!client) return tpAuthError('Kein Server eingestellt.');
  tpAuthError('');
  await tpBusy('tpLoginBtn', async () => {
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) {
      tpAuthEmail = email;
      if (/confirm/i.test(error.message)) {
        tpAuthStep('confirm', `Bitte bestätige zuerst deine E-Mail-Adresse. Den Code findest du in der E-Mail an ${email}.`);
        return;
      }
      if (/invalid.*(login|credentials)|password/i.test(error.message)) {
        return tpAuthError('E-Mail oder Passwort stimmt nicht. Noch kein Passwort (früher mit Code aus der E-Mail angemeldet)? Dann „Passwort vergessen?“ wählen.');
      }
      return tpAuthError(tpAuthErrText(error, 'Anmeldung fehlgeschlagen'));
    }
    document.getElementById('tpLoginPass').value = '';
    await tpAfterSignIn(data.user || (data.session && data.session.user), email);
  });
}

async function tpSignUp() {
  const email = tpNormEmail(document.getElementById('tpSignupEmail').value);
  const password = document.getElementById('tpSignupPass').value;
  const code = tpNormCode(document.getElementById('tpSignupCode').value);
  if (!tpValidEmail(email)) return tpAuthError('Bitte eine gültige E-Mail-Adresse eingeben.');
  if (password.length < 8) return tpAuthError('Das Passwort braucht mindestens 8 Zeichen.');
  if (TP_SIGNUP_NEEDS_CODE && !code) return tpAuthError('Bitte den Zugangscode eintragen. Ohne Code ist in der Beta kein neues Konto möglich.');
  const client = tpPresetClient();
  if (!client) return tpAuthError('Kein Server eingestellt.');
  tpAuthError('');
  await tpBusy('tpSignupBtn', async () => {
    if (code) {
      const { data: label, error: codeErr } = await client.rpc('tp_check_code', { p_code: code });
      if (codeErr) return tpAuthError('Der Zugangscode konnte nicht geprüft werden: ' + codeErr.message);
      if (!label) return tpAuthError('Dieser Zugangscode ist ungültig oder schon verbraucht.');
    }
    const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: tpRedirectUrl() } });
    const exists = (error && /registered|exists/i.test(error.message)) ||
      (!error && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0);
    if (exists) {
      tpAuthEmail = email;
      return tpAuthError('Für diese E-Mail gibt es schon ein Konto. Bitte anmelden, oder „Passwort vergessen?“, falls noch kein Passwort festgelegt ist.');
    }
    if (error) return tpAuthError(tpAuthErrText(error, 'Das Konto konnte nicht erstellt werden'));
    tpAuthEmail = email;
    tpPendingAccessCode = code;
    if (code) localStorage.setItem(TP_PENDING_CODE_KEY, JSON.stringify({ email, code }));
    document.getElementById('tpSignupPass').value = '';
    if (data.session && data.user) return tpAfterSignIn(data.user, email);   // ohne E-Mail-Bestätigung
    document.getElementById('tpConfirmCode').value = '';
    tpAuthStep('confirm', `Fast geschafft: Wir haben dir eine E-Mail an ${email} geschickt. Gib den Code daraus hier ein.`);
  });
}

async function tpConfirmSignup() {
  const token = document.getElementById('tpConfirmCode').value.replace(/\s+/g, '');
  if (!/^\d{6,10}$/.test(token)) return tpAuthError('Bitte den Code aus der E-Mail eingeben (nur Ziffern).');
  const client = tpPresetClient();
  tpAuthError('');
  let res = await client.auth.verifyOtp({ email: tpAuthEmail, token, type: 'signup' });
  if (res.error) {
    const again = await client.auth.verifyOtp({ email: tpAuthEmail, token, type: 'email' });
    if (!again.error) res = again;
  }
  if (res.error) return tpAuthError(tpAuthErrText(res.error, 'Bestätigung fehlgeschlagen'));
  await tpAfterSignIn(res.data.user || (res.data.session && res.data.session.user), tpAuthEmail);
}

async function tpResendConfirm() {
  const client = tpPresetClient();
  if (!tpAuthEmail) return tpAuthStep('signup');
  const { error } = await client.auth.resend({ type: 'signup', email: tpAuthEmail, options: { emailRedirectTo: tpRedirectUrl() } });
  if (error) return tpAuthError(tpAuthErrText(error, 'Die E-Mail konnte nicht geschickt werden'));
  tpAuthInfo('Eine neue E-Mail ist unterwegs.');
}

async function tpForgot() {
  const email = tpNormEmail(document.getElementById('tpForgotEmail').value);
  if (!tpValidEmail(email)) return tpAuthError('Bitte eine gültige E-Mail-Adresse eingeben.');
  const client = tpPresetClient();
  tpAuthError('');
  await tpBusy('tpForgotBtn', async () => {
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: tpRedirectUrl() });
    if (error) return tpAuthError(tpAuthErrText(error, 'Die E-Mail konnte nicht geschickt werden'));
    tpAuthEmail = email;
    tpRecoveryLink = false;
    document.getElementById('tpResetCode').value = '';
    document.getElementById('tpResetPass').value = '';
    tpAuthStep('reset', `Gib den Code aus der E-Mail an ${email} ein und lege ein neues Passwort fest. Oder tippe auf den Link in der E-Mail.`);
  });
}

async function tpResetPassword() {
  const password = document.getElementById('tpResetPass').value;
  if (password.length < 8) return tpAuthError('Das neue Passwort braucht mindestens 8 Zeichen.');
  const client = tpPresetClient();
  tpAuthError('');
  let user = null;
  if (!tpRecoveryLink) {
    const token = document.getElementById('tpResetCode').value.replace(/\s+/g, '');
    if (!/^\d{6,10}$/.test(token)) return tpAuthError('Bitte den Code aus der E-Mail eingeben (nur Ziffern).');
    const { data, error } = await client.auth.verifyOtp({ email: tpAuthEmail, token, type: 'recovery' });
    if (error) return tpAuthError(tpAuthErrText(error, 'Der Code wurde nicht angenommen'));
    user = data.user || (data.session && data.session.user);
  }
  const { data, error } = await client.auth.updateUser({ password });
  if (error) {
    return tpAuthError(/different|same/i.test(error.message) ? 'Bitte ein anderes Passwort als bisher wählen.' : tpAuthErrText(error, 'Das Passwort konnte nicht gespeichert werden'));
  }
  tpRecoveryLink = false;
  document.getElementById('tpResetPass').value = '';
  showToast('Neues Anmelde-Passwort gespeichert.');
  user = (data && data.user) || user || currentUser;
  await tpAfterSignIn(user, tpAuthEmail || (user && user.email));
}

/* Nach jeder Anmeldung in der Maske: schließen, Zugangscode einlösen, abgleichen (fragt bei Bedarf nach dem Daten-Passwort) */
async function tpAfterSignIn(user, email) {
  if (!user) return tpAuthError('Keine Anmeldung erhalten. Bitte noch einmal versuchen.');
  localStorage.setItem(TP_AUTH_SEEN_KEY, '1');
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}'); } catch (e) {}
  const mail = tpNormEmail(email || user.email);
  if (cfg.email && tpNormEmail(cfg.email) !== mail) masterKey = '';   // anderes Konto: Daten-Passwort des vorigen nicht verwenden
  closeModal('tpAuthModal');
  await cloudSignedIn(user, mail);
}

/* Nach der Anmeldung (Maske oder Link aus der E-Mail): merken, Code einlösen, Daten-Passwort festlegen bzw. Daten holen */
async function cloudSignedIn(user, email) {
  if (!user) throw new Error('Keine Anmeldung erhalten.');
  currentUser = user;
  saveSbConfig('', '', email || user.email || '', masterKey);   // fester Server: URL/Schlüssel kommen aus config.js
  await tpRedeemPending(user);
  updateCloudModalUI();
  await syncOnStartupOrResume();   // ohne Daten-Passwort: vorhandene Daten → Entsperren, sonst Festlegen (syncRun)
}

/* Zugangscode vom Konto-Erstellen einlösen (auch nach Bestätigung per Link, dann aus localStorage) */
async function tpRedeemPending(user) {
  let code = tpPendingAccessCode;
  try {
    const p = JSON.parse(localStorage.getItem(TP_PENDING_CODE_KEY) || 'null');
    if (!code && p && user && tpNormEmail(p.email) === tpNormEmail(user.email)) code = p.code;
  } catch (e) {}
  if (!code || !supabaseClient || !currentUser) return;
  const ok = await tpRedeemCode(code, { quiet: true, show: (m) => showToast(m) });
  if (ok) localStorage.removeItem(TP_PENDING_CODE_KEY);
}

function tpNormCode(v) {
  return String(v || '').toUpperCase().replace(/\s+/g, '').trim();
}

/* Code einlösen (Zugang, später Abo/Schullizenz): setzt den Tarif des Kontos */
async function tpRedeemCode(code, { quiet = false, show = showCloudError } = {}) {
  code = tpNormCode(code);
  if (!code) { show('Bitte den Code eingeben.'); return false; }
  if (!supabaseClient || !currentUser) { show('Bitte zuerst anmelden.'); return false; }
  const { data, error } = await supabaseClient.rpc('tp_redeem_code', { p_code: code });
  if (error) {
    show(/ungültig|verbraucht/i.test(error.message) ? 'Dieser Code ist ungültig oder schon verbraucht.' : 'Der Code konnte nicht eingelöst werden: ' + error.message);
    if (/ungültig|verbraucht/i.test(error.message)) { tpPendingAccessCode = ''; localStorage.removeItem(TP_PENDING_CODE_KEY); }
    return false;
  }
  tpPendingAccessCode = '';
  tpUsageStamp++;
  tpUsage = data || null;
  tpRenderUsage();
  if (!quiet) showToast(`Code eingelöst: ${data && data.planLabel ? 'Tarif ' + data.planLabel : 'KI freigeschaltet'}.`);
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

/* Erstes Daten-Passwort für ein Konto (in der Cloud liegt noch nichts), danach der Wiederherstellungs-Code */
async function cloudSetMasterKey() {
  const a = document.getElementById('tpNewKeyInput').value;
  const b = document.getElementById('tpNewKeyRepeat').value;
  if (a.length < 8) return tpAuthError('Das Daten-Passwort braucht mindestens 8 Zeichen.');
  if (a !== b) return tpAuthError('Die beiden Eingaben stimmen nicht überein.');
  tpAuthError('');
  masterKey = a;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}'); } catch (e) {}
  saveSbConfig(cfg.url || '', cfg.key || '', cfg.email || (currentUser && currentUser.email) || '', masterKey);
  document.getElementById('e2ePassConnectedInput').value = masterKey;
  document.getElementById('tpNewKeyInput').value = '';
  document.getElementById('tpNewKeyRepeat').value = '';
  closeModal('tpAuthModal');
  updateCloudModalUI();
  await syncOnStartupOrResume();   // gibt es doch schon Daten, fragt der Abgleich nach dem passenden Passwort
  if (pendingEncryptedPayload) return;   // Passwort passte nicht zu vorhandenen Daten: keinen Code dafür anlegen
  try {
    await tpRescueCreate();
  } catch (err) {
    showToast('Der Wiederherstellungs-Code konnte gerade nicht angelegt werden. Bitte später unter Mehr › Konto & Abo nachholen.');
  }
}

/* ---------- Wiederherstellungs-Code fürs Daten-Passwort ----------
   20 zufällige Zeichen (100 Bit). In tp_key_backup liegt nur { k: Daten-Passwort }, verschlüsselt mit dem Code
   (encryptStateObject: AES-256-GCM, PBKDF2 150 000). Der Code selbst wird nie gespeichert oder verschickt. */

function tpRescueNewCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  let s = '';
  bytes.forEach(b => { s += TP_RESCUE_ALPHABET[b & 31]; });   // 256 / 32 ohne Rest: gleich verteilt
  return s.match(/.{5}/g).join('-');
}

function tpRescueNorm(v) {
  return String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

async function tpRescueCreate() {
  if (!supabaseClient || !currentUser || !masterKey) throw new Error('Bitte zuerst anmelden und das Daten-Passwort eingeben.');
  const code = tpRescueNewCode();
  const env = await encryptStateObject({ k: masterKey }, tpRescueNorm(code));
  const { error } = await supabaseClient.from(TP_RESCUE_TABLE)
    .upsert({ user_id: currentUser.id, data: env, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (error) throw error;
  tpRescueAt = Date.now();
  tpRescueShown = code;
  document.getElementById('tpRescueCode').textContent = code;
  document.getElementById('tpRescueOk').checked = false;
  document.getElementById('tpRescueDone').disabled = true;
  closeModal('tpAccountModal');
  tpOpenAuth('rescue');
  return code;
}

async function tpRescueCreateFromAccount() {
  try {
    await tpRescueCreate();
  } catch (err) {
    tpAccError('Der Code konnte nicht angelegt werden: ' + (err.message || err));
  }
}

function tpRescueText() {
  const mail = currentUser ? currentUser.email : '';
  return `Teacher’s Pet – Notfallblatt\n\nKonto: ${mail}\nErstellt: ${new Date().toLocaleDateString('de-DE')}\n\nWiederherstellungs-Code für das Daten-Passwort:\n${tpRescueShown}\n\n` +
    'Wofür: Hast du dein Daten-Passwort vergessen, gib diesen Code beim Entsperren unter „Daten-Passwort vergessen?“ ein.\n' +
    'Gut aufbewahren (ausgedruckt oder im Passwort-Manager) und niemandem geben. Ein neuer Code macht diesen ungültig.\n';
}

function tpRescuePrint() {
  const mail = currentUser ? escapeHtml(currentUser.email) : '';
  const body = `<h1>Teacher’s Pet – Notfallblatt</h1><p>Konto: <b>${mail}</b><br>Erstellt am ${escapeHtml(new Date().toLocaleDateString('de-DE'))}</p>
    <p>Wiederherstellungs-Code für dein Daten-Passwort:</p><div class="code">${escapeHtml(tpRescueShown)}</div>
    <p>Hast du dein Daten-Passwort vergessen, gib diesen Code beim Entsperren unter „Daten-Passwort vergessen?“ ein.
    Gut aufbewahren und niemandem geben. Ein neuer Code macht diesen ungültig.</p>`;
  exPrintFrame('Teacher’s Pet – Notfallblatt', body,
    'body{font-family:Arial,sans-serif;margin:20mm;color:#0f172a} h1{color:#0c7f92;font-size:18pt} .code{font:bold 20pt "Courier New",monospace;letter-spacing:2px;border:2px solid #0c7f92;padding:10px 14px;display:inline-block;margin:6px 0 14px}');
}

function tpRescueDownload() {
  downloadBlob(new Blob([tpRescueText()], { type: 'text/plain;charset=utf-8' }), 'Teachers-Pet-Notfallblatt.txt');
}

function tpRescueCopy() {
  navigator.clipboard.writeText(tpRescueShown).then(() => showToast('Code kopiert.'), () => {});
}

function tpRescueFinish() {
  tpRescueShown = '';
  document.getElementById('tpRescueCode').textContent = '';
  closeModal('tpAuthModal');
  showToast('Wiederherstellungs-Code angelegt.');
}

async function tpLoadRescueState() {
  if (!supabaseClient || !currentUser) return;
  const { data, error } = await supabaseClient.from(TP_RESCUE_TABLE).select('updated_at').eq('user_id', currentUser.id).maybeSingle();
  tpRescueAt = error ? undefined : data ? (Date.parse(data.updated_at) || Date.now()) : null;
  tpRenderAccount();
}

/* Entsperren mit dem Wiederherstellungs-Code: Daten-Passwort aus der Sicherung holen, prüfen, eintragen und zeigen */
async function tpRescueUnlock() {
  const out = document.getElementById('unlockRescueResult');
  const say = (msg, ok = false) => { out.textContent = msg; out.className = 'tp-rescue-result' + (ok ? ' ok' : ''); out.hidden = !msg; };
  const code = tpRescueNorm(document.getElementById('unlockRescueInput').value);
  if (code.length !== 20) return say('Der Code hat 20 Zeichen, z. B. ABCDE-FGH23-JKLMN-PQRST.');
  if (!supabaseClient || !currentUser || !pendingEncryptedPayload) return say('Bitte zuerst anmelden.');
  say('Prüfe …', true);
  const { data, error } = await supabaseClient.from(TP_RESCUE_TABLE).select('data').eq('user_id', currentUser.id).maybeSingle();
  if (error) return say('Die Sicherung konnte nicht geladen werden: ' + error.message);
  if (!data || !data.data) return say('Für dieses Konto gibt es keinen Wiederherstellungs-Code.');
  let key = '';
  try { key = (await decryptStateObject(data.data, code)).k || ''; } catch (e) { return say('Dieser Code stimmt nicht.'); }
  try { await decryptStateObject(pendingEncryptedPayload, key); } catch (e) {
    return say('Der Code gehört zu einem früheren Daten-Passwort und passt nicht mehr zu den Daten in der Cloud.');
  }
  document.getElementById('unlockKeyInput').value = key;
  document.getElementById('unlockErrorMsg').style.display = 'none';
  say(`Gefunden! Dein Daten-Passwort lautet: ${key}  –  Bitte notieren. Es ist schon eingetragen, tippe jetzt auf „Entschlüsseln“.`, true);
}

/* ---------- Konto & Abo ---------- */

function tpOpenAccount() {
  if (!tpCloudPreset() && !currentUser) return openSyncModal();
  tpAccError('');
  tpRenderAccount();
  openModal('tpAccountModal');
  if (currentUser) { tpFetchUsage(); tpLoadRescueState(); }
}

function tpAccError(msg) {
  const el = document.getElementById('tpAccError');
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}

function tpRenderAccount() {
  const out = document.getElementById('tpAccOut');
  if (!out) return;
  const signedIn = !!currentUser;
  out.hidden = signedIn;
  document.getElementById('tpAccIn').hidden = !signedIn;
  if (!signedIn) return;
  document.getElementById('tpAccEmail').textContent = currentUser.email || '';
  const u = tpUsage;
  const plan = document.getElementById('tpAccPlan');
  plan.textContent = u && !u.error ? (u.admin ? 'Admin' : tpNeedsAccessCode(u) || u.account === false ? 'Ohne KI' : (u.planLabel || 'Tarif')) : '…';
  document.getElementById('tpAccPeriod').textContent = u && !u.error && u.period ? (u.period === 'month' ? '· neu am 1. des Monats' : '· neu ab Montag') : '';
  const box = document.getElementById('tpAccQuota');
  box.textContent = '';
  if (!u) { box.textContent = 'Wird geladen …'; }
  else if (u.error || u.account === false || tpNeedsAccessCode(u)) { box.textContent = tpUsageText(u); }
  else {
    [['haiku', 'Claude Haiku', 'Arbeitsblätter, Tests, Vokabeln …'], ['sonnet', 'Claude Sonnet', 'Klassenarbeiten, Stundenplanung']].forEach(([t, name, what]) => {
      const q = u[t] || {};
      const row = document.createElement('div');
      row.className = 'tp-quota-row';
      const head = document.createElement('div');
      head.className = 'tp-quota-head';
      const b = document.createElement('b'); b.textContent = name;
      const n = document.createElement('span');
      const unlimited = q.limit == null && u.admin;
      n.textContent = unlimited ? `${q.used || 0} genutzt · ohne Limit` : !q.limit ? 'nicht im Tarif' : `${q.used || 0} von ${q.limit} genutzt`;
      head.append(b, n);
      const bar = document.createElement('div');
      bar.className = 'tp-quota-bar';
      const fill = document.createElement('div');
      const pct = unlimited || !q.limit ? 0 : Math.min(100, Math.round(100 * (q.used || 0) / q.limit));
      fill.style.width = pct + '%';
      if (pct >= 100) fill.className = 'full';
      bar.appendChild(fill);
      const small = document.createElement('small'); small.className = 'hint'; small.textContent = what;
      row.append(head, bar, small);
      box.appendChild(row);
    });
    const note = document.createElement('p');
    note.className = 'hint';
    note.textContent = 'Eine ganze Stundenplanung zählt 3, eine Stundenphase 2 Materialien.';
    box.appendChild(note);
  }
  const rs = document.getElementById('tpAccRescueState');
  const rb = document.getElementById('tpAccRescueBtn');
  rb.disabled = !masterKey;
  rs.textContent = tpRescueAt === undefined ? '…'
    : tpRescueAt === null ? '⚠️ Noch keiner. Lege einen an, damit deine Daten auch ohne Daten-Passwort nie verloren gehen.'
    : `Angelegt am ${new Date(tpRescueAt).toLocaleDateString('de-DE')}. Ein neuer Code ersetzt den alten.`;
  rb.textContent = tpRescueAt ? 'Neuen Code erstellen' : 'Code erstellen';
}

async function tpAccRedeem() {
  tpAccError('');
  const input = document.getElementById('tpAccCode');
  const ok = await tpRedeemCode(input.value, { show: tpAccError });
  if (ok) input.value = '';
}

async function tpChangePassword() {
  const input = document.getElementById('tpAccNewPass');
  if (input.value.length < 8) return tpAccError('Das neue Passwort braucht mindestens 8 Zeichen.');
  tpAccError('');
  const { error } = await supabaseClient.auth.updateUser({ password: input.value });
  if (error) return tpAccError(/different|same/i.test(error.message) ? 'Bitte ein anderes Passwort als bisher wählen.' : tpAuthErrText(error, 'Das Passwort konnte nicht geändert werden'));
  input.value = '';
  showToast('Neues Anmelde-Passwort gespeichert.');
}

async function tpAccLogout() {
  closeModal('tpAccountModal');
  await cloudLogout();
}

/* Pille oben neben der Cloud: Tarif und was noch übrig ist; Tipp öffnet „Konto & Abo“ */
function tpRenderPill() {
  const pill = document.getElementById('tpPlanPill');
  if (!pill) return;
  const onPreset = tpOnPreset();
  const tile = document.getElementById('moreAccountTile');
  if (tile) tile.hidden = !onPreset;
  if (!onPreset) { pill.hidden = true; return; }
  const text = document.getElementById('tpPlanPillText');
  const u = tpUsage;
  let label = '', cls = '';
  if (!currentUser) { label = 'Anmelden'; cls = 'out'; }
  else if (!u) { label = '…'; }
  else if (u.error) { label = 'Konto'; }
  else if (u.admin) { label = 'Admin'; }
  else if (u.account === false || tpNeedsAccessCode(u)) { label = 'Code einlösen'; cls = 'warn'; }
  else {
    const t = u.model === 'sonnet' ? 'sonnet' : 'haiku';
    const q = u[t] || {};
    const left = q.limit ? Math.max(0, q.limit - (q.used || 0)) : null;
    label = (u.planLabel || 'Tarif') + (left != null ? ` · noch ${left}` : '');
    if (left === 0) cls = 'warn';
  }
  text.textContent = label;
  pill.className = 'tp-plan-pill' + (cls ? ' ' + cls : '');
  pill.title = currentUser ? (tpUsageText(u) || 'Konto & Abo') : 'Anmelden oder Konto erstellen';
  pill.hidden = false;
  const state = document.getElementById('moreAccountState');
  if (state) state.textContent = currentUser ? (tpUsageText(u) || currentUser.email) : 'Anmelden, Tarif, KI-Kontingent, Code einlösen';
}

/* Teil von updateCloudModalUI (app.js): welche Anmeldung im Cloud-Dialog sichtbar ist */
function tpUpdateLoginUI() {
  const preset = tpCloudPreset();
  const codeBox = document.getElementById('cloudCodeLogin');
  const pwBox = document.getElementById('cloudPasswordLogin');
  if (!codeBox) return;
  const codeMode = !!preset && !tpPasswordMode;
  codeBox.hidden = !codeMode;
  pwBox.hidden = codeMode;
  document.getElementById('cloudBackToCode').hidden = !preset;
  const needKey = !!(currentUser && !masterKey);
  const show = (id, on, display = '') => { document.getElementById(id).style.display = on ? display : 'none'; };
  show('cloudKeyRow', !needKey && !codeMode, 'flex');   // am festen Server kein Master-Key-Feld
  show('cloudPushBtn', !needKey);
  show('cloudPullBtn', !needKey);
  show('cloudSqlGroup', !preset || tpPasswordMode);   // Einrichtungs-SQL nur für den eigenen Server
  if (codeMode && !currentUser) document.getElementById('cloudUserInfo').textContent = 'Nicht angemeldet';
  const quota = document.getElementById('tpQuotaLine');
  if (quota && !currentUser) quota.hidden = true;
  tpRenderPill();
}
