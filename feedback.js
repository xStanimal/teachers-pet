/* =========================================================
   PROBLEM MELDEN (feedback.js)
   ---------------------------------------------------------
   Lehrkräfte schreiben, was nicht klappt, und schicken es an Teacher’s Pet (Tabelle tp_reports, Funktion tp_send_report).
   Anders als die Daten der Lehrkraft ist eine Meldung NICHT verschlüsselt. Deshalb:
   - Die Vorschau im Dialog zeigt genau das, was gesendet wird (beides kommt aus fbPayload).
   - Nie dabei: Noten, Schülerlisten, Kursnamen, Notizen. Der Text eines Blatts nur, wenn die Lehrkraft es anhakt.
   - Schülernamen aus den Kurslisten werden zu [Name] (privacyPseudonymize), Zitate in Fehlermeldungen entfernt (fbCleanError).
   - Ohne Anmeldung oder bei Problemen mit dem Server lässt sich die Meldung kopieren.
   Wird im Kopf der Seite geladen, damit auch Fehler beim Start bemerkt werden; andere Dateien nutzt sie erst zur Laufzeit.
   ========================================================= */
const FB_LOG_KEY = 'notenmanager_error_log';   // letzte Fehler, nur für diesen Tab (sessionStorage)
const FB_TEXT_MAX = 4000;
const FB_MATERIAL_MAX = 12000;
const FB_KINDS = { bug: 'Fehler', material: 'KI-Material', idea: 'Wunsch' };
const FB_VIEWS = { today: 'Heute', plan: 'Stundenplan', grades: 'Kurse und Noten', planner: 'Material', more: 'Mehr', lesson: 'Stunden-Cockpit' };

let fbContext = null;   // Angaben zum Moment, in dem der Dialog geöffnet wurde
let fbSending = false;

/* ---------- Fehler merken ---------- */

/* Fehlermeldungen können Inhalte zitieren (z. B. zitiert JSON.parse den Anfang des Textes): alles in Anführungszeichen entfernen.
   Nur Namen aus dem Programm nach „reading/setting“ bleiben, ohne sie ist die Meldung wertlos. */
function fbCleanError(msg) {
  return String(msg || '')
    .replace(/\((reading|setting) '([A-Za-z_$][\w$]*)'\)/g, '($1 $2)')
    .replace(/"[^]*"|„[^]*[“”"]|“[^]*”|»[^]*«|«[^]*»|‹[^]*›|`[^]*`|(?<![\p{L}\p{N}])'[^]*'/gu, '…')
    .replace(/https?:\/\/\S+/g, '(Adresse)')
    .replace(/[^\s@]+@[^\s@]+/g, '(E-Mail)')
    .replace(/\s+/g, ' ').trim().slice(0, 200);
}

function fbErrors() {
  try { return JSON.parse(sessionStorage.getItem(FB_LOG_KEY) || '[]') || []; } catch (e) { return []; }
}

function fbLogError(where, msg) {
  try {
    const text = fbCleanError(msg);
    if (!text) return;
    const list = fbErrors();
    const last = list[list.length - 1];
    if (last && last.where === where && last.text === text) { last.n = (last.n || 1) + 1; last.at = Date.now(); }
    else list.push({ at: Date.now(), where, text });
    sessionStorage.setItem(FB_LOG_KEY, JSON.stringify(list.slice(-10)));
  } catch (e) { /* Fehlersuche darf die App nie stören */ }
}

/* „planner.js:120“ aus Adresse oder Stapel, nur Dateien der App (keine Browser-Erweiterungen) */
function fbPlace(text) {
  const m = String(text || '').split('\n').find(l => l.includes(location.origin + '/') || l.startsWith(location.origin));
  const hit = m && m.match(/([\w.-]+\.(?:js|html))(?:\?[^:]*)?:(\d+)/);
  return hit ? `${hit[1]}:${hit[2]}` : '';
}

window.addEventListener('error', (ev) => {
  const place = fbPlace(`${ev.filename || ''}:${ev.lineno || 0}`);
  if (place) fbLogError(place, ev.message);
});
window.addEventListener('unhandledrejection', (ev) => {
  const r = ev.reason;
  const place = fbPlace(r && r.stack);
  if (place) fbLogError(place, `${r.name || 'Fehler'}: ${r.message || ''}`);
});

/* ---------- Angaben sammeln ---------- */

/* Stand der App = wann die Seite zuletzt veröffentlicht wurde (Kopfzeile Last-Modified des Webservers), ohne Pflege von Hand.
   Fehlt die Kopfzeile, nennt der Browser die Ladezeit: dann lieber „unbekannt“. */
const FB_LOADED_AT = Date.now();
function fbAppVersion() {
  const t = new Date(document.lastModified).getTime();
  if (!t || Math.abs(FB_LOADED_AT - t) < 60000) return 'unbekannt';
  return new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fbDevice() {
  const ua = navigator.userAgent;
  const v = (re) => { const m = ua.match(re); return m ? m[1] : ''; };
  const browser = /Edg\//.test(ua) ? 'Edge ' + v(/Edg\/(\d+)/)
    : /Firefox|FxiOS/.test(ua) ? 'Firefox ' + v(/(?:Firefox|FxiOS)\/(\d+)/)
    : /SamsungBrowser/.test(ua) ? 'Samsung Internet ' + v(/SamsungBrowser\/(\d+)/)
    : /Chrome|CriOS/.test(ua) ? 'Chrome ' + v(/(?:Chrome|CriOS)\/(\d+)/)
    : /Safari/.test(ua) ? 'Safari ' + v(/Version\/([\d.]+)/) : 'anderer Browser';
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
    : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'unbekannt';
  const app = window.matchMedia && matchMedia('(display-mode: standalone)').matches ? ', als App installiert' : '';
  return `${browser.trim()} auf ${os}, Fenster ${innerWidth} × ${innerHeight}${app}`;
}

function fbEditorOpen() {
  const m = document.getElementById('aiAssistantModal');
  return !!m && m.classList.contains('open');
}

/* Text des Materials im Editor ohne Grafiken, Knöpfe und Blattkopf (dort kann ein Name stehen) */
function fbMaterialText() {
  if (!fbEditorOpen() || !document.getElementById('aiAssistantModal').classList.contains('ed-edit')) return '';
  const onPlan = document.getElementById('aiAssistantModal').classList.contains('lp-on-plan');
  const root = document.getElementById(onPlan ? 'planArea' : 'wsBlocksContainer');
  if (!root) return '';
  const copy = root.cloneNode(true);
  copy.querySelectorAll('.no-print, button, select, svg, style, script').forEach(el => el.remove());
  copy.querySelectorAll('p, li, tr, div, h1, h2, h3, h4, br').forEach(el => el.after('\n'));
  copy.querySelectorAll('td, th, .ws-num').forEach(el => el.after(' '));
  const body = copy.textContent.replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();
  if (!body) return '';
  return `${edTitleText()}\n${body}`.slice(0, FB_MATERIAL_MAX);
}

/* Alles, was die App über den Moment weiß. Jede Angabe einzeln abgesichert: Auch eine halb geladene App soll melden können. */
function fbCollect() {
  const info = {};
  const put = (label, fn) => { try { const v = fn(); if (v) info[label] = String(v).slice(0, 200); } catch (e) { /* Angabe fehlt dann */ } };
  put('App-Stand', fbAppVersion);
  put('Gerät', fbDevice);
  put('Bereich', () => {
    if (!fbEditorOpen()) return FB_VIEWS[document.body.dataset.view];
    return document.getElementById('aiAssistantModal').classList.contains('ed-edit') ? 'Material-Editor' : 'Material erstellen';
  });
  if (fbEditorOpen()) {
    put('Material', () => activeLessonPlan ? 'Stundenplanung' : activeQuickTest ? (activeQuickTest.type === 'exam' ? 'Klassenarbeit' : 'Kurztest')
      : crKind(document.getElementById('aiPresetType').value).name);
    put('Fach', () => {
      const p = courseProfile(state.courses.find(c => c.id === document.getElementById('aiCourseSelect').value));
      return [p.subject, p.grade && `Jahrgang ${p.grade}`].filter(Boolean).join(', ');
    });
    put('KI', () => aiModelLabel(resolveAiModel(getAiConfig())));
    put('Auftrag', () => draftSession.job);   // Nummer in tp_ai_usage: damit ist das Modell auffindbar
  }
  put('Cloud', () => {
    if (!navigator.onLine) return 'kein Internet';
    if (!currentUser) return 'nicht angemeldet';
    const c = document.getElementById('syncStatusPill').className;
    return /error/.test(c) ? 'angemeldet, Abgleich mit Fehler' : 'angemeldet';
  });
  const errors = fbErrors().slice(-5).map(e => {
    const t = new Date(e.at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return `${t} ${e.where}: ${e.text}${e.n > 1 ? ` (${e.n}×)` : ''}`;
  });
  let material = '';
  try { material = fbMaterialText(); } catch (e) { /* dann ohne */ }
  return { info, errors, material };
}

/* Genau das, was gesendet und in der Vorschau gezeigt wird */
function fbPayload() {
  const on = (id) => document.getElementById(id).checked;
  const c = fbContext || { info: {}, errors: [], material: '' };
  const withTech = on('fbTech');
  const withMaterial = on('fbMaterial') && !!c.material;
  let [text, material, fach, ...errors] = [document.getElementById('fbText').value.trim().slice(0, FB_TEXT_MAX),
    withMaterial ? c.material : '', c.info.Fach || '', ...(withTech ? c.errors : [])];
  try {
    // alle Felder in einem Durchgang; die Kürzel-Nummern sagen dem Empfänger nichts
    [text, material, fach, ...errors] = privacyPseudonymize([text, material, fach, ...errors]).texts.map(t => (t || '').replace(PRIVACY_TOKEN_RE, '[Name]'));
  } catch (e) {
    // Namensfilter nicht verfügbar (App nicht fertig geladen): nichts Automatisches mitschicken, was Namen enthalten könnte
    material = ''; fach = ''; errors = [];
  }
  const info = {};
  if (withTech) {
    Object.entries(c.info).forEach(([k, v]) => { info[k] = v; });
    if (fach) info.Fach = fach; else delete info.Fach;
    if (errors.length) info.Fehler = errors;
  }
  const kind = document.querySelector('input[name="fbKind"]:checked')?.value || 'bug';
  return { kind, text, info, material };
}

/* ---------- Dialog ---------- */

function fbAsText(p) {
  const lines = [`Art: ${FB_KINDS[p.kind]}`, `Text: ${p.text || '(noch leer)'}`];
  Object.entries(p.info).forEach(([k, v]) => {
    if (Array.isArray(v)) lines.push(`Letzte ${k}:`, ...v.map(x => '  ' + x));
    else lines.push(`${k}: ${v}`);
  });
  if (p.material) lines.push('', 'Text des Materials:', p.material);
  return lines.join('\n');
}

function fbCanSend() {
  try { return !!(supabaseClient && currentUser && tpOnPreset()); } catch (e) { return false; }
}

function fbRender() {
  const p = fbPayload();
  const canSend = fbCanSend();
  const from = canSend ? `Absender: ${currentUser.email}\n` : '';
  document.getElementById('fbPreview').textContent = from + fbAsText(p);
  document.getElementById('fbSendBtn').hidden = !canSend;
  document.getElementById('fbSendBtn').disabled = fbSending || !p.text;
  document.getElementById('fbCopyBtn').disabled = !p.text;
  document.getElementById('fbNoAccount').hidden = canSend;
}

function fbStatus(msg) {
  const el = document.getElementById('fbStatus');
  el.textContent = msg || '';
  el.hidden = !msg;
}

function openFeedback(kind = 'bug') {
  try { edToggleMore(false); } catch (e) { /* Editor nicht geladen */ }
  fbContext = fbCollect();
  const radio = document.querySelector(`input[name="fbKind"][value="${kind}"]`);
  if (radio) radio.checked = true;
  document.getElementById('fbTech').checked = true;
  document.getElementById('fbMaterial').checked = false;   // immer neu fragen
  document.getElementById('fbMaterialRow').hidden = !fbContext.material;
  fbStatus('');
  fbRender();
  openModal('feedbackModal');
  document.getElementById('fbText').focus();
}

async function fbSend() {
  const p = fbPayload();
  if (!p.text || fbSending || !fbCanSend()) return;
  fbSending = true;
  fbStatus('');
  fbRender();
  let error = null;
  try {
    ({ error } = await supabaseClient.rpc('tp_send_report', { p_kind: p.kind, p_text: p.text, p_info: p.info, p_material: p.material || null }));
  } catch (e) { error = e; }
  fbSending = false;
  if (error) {
    const msg = String(error.message || error);
    fbStatus(/zu viele/i.test(msg) ? 'Heute sind schon sehr viele Meldungen angekommen. Bitte morgen noch einmal versuchen oder den Text kopieren.'
      : /fetch|network|load failed/i.test(msg) ? 'Keine Verbindung zum Server. Dein Text bleibt hier stehen, versuch es gleich noch einmal.'
      : 'Das Senden hat nicht geklappt. Dein Text bleibt hier stehen. Du kannst ihn kopieren und per E-Mail schicken.');
    fbRender();
    return;
  }
  document.getElementById('fbText').value = '';
  closeModal('feedbackModal');
  showToast('Danke! Deine Meldung ist angekommen.');
}

async function fbCopy() {
  try {
    await navigator.clipboard.writeText(fbAsText(fbPayload()));
    showToast('Meldung kopiert. Du kannst sie jetzt in eine E-Mail einfügen.');
  } catch (e) {
    document.getElementById('fbPreviewBox').open = true;
    fbStatus('Kopieren ging nicht. Bitte den Text in der Vorschau markieren und von Hand kopieren.');
  }
}
