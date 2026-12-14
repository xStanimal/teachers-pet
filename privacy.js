/* =========================================================
   DATENSCHUTZ: KEINE SCHÜLERNAMEN UND NOTEN AN DIE KI
   - Noten, Schülerlisten und Mitarbeit werden nie in einen Prompt geschrieben (buildAiPromptPayload liest sie nicht).
   - Freitext kann trotzdem Namen enthalten (Notizen, Reflexion, Material, Auftrag). Deshalb ersetzt aiGenerate
     vor jedem Aufruf alle Vor- und Nachnamen aus den Schülerlisten durch Kürzel wie [S1] (privacyPseudonymize)
     und setzt sie in der Antwort lokal wieder ein (privacyRestore). Auch „Prompt kopieren“ läuft durch den Filter.
   - Vor dem ersten KI-Aufruf muss die Lehrkraft den Datenschutzhinweis einmal bestätigen (PRIVACY_ACK_KEY).
   Wird vor app.js geladen.
   ========================================================= */

const PRIVACY_ACK_KEY = 'notenmanager_privacy_ack_v1';
const PRIVACY_TOKEN_RE = /\[S(\d{1,4})\]/g;
// Namenszusätze, die allein nie ersetzt werden
const PRIVACY_PARTICLES = new Set(['von', 'van', 'vom', 'de', 'der', 'den', 'del', 'di', 'da', 'du', 'la', 'le', 'zu', 'zum', 'zur', 'ten', 'ter', 'al', 'el', 'bin', 'ibn', 'y', 'e']);
// Nachname allein direkt nach Artikel oder Begleiter ist meist ein normales Wort („der Bauer“, „zum Beispiel“), kein Name
const PRIVACY_ARTICLE_BEFORE = new RegExp('(?:^|[^\\p{L}])(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|' +
  'zum|zur|beim|vom|im|am|ins|ans|aufs|ums|fürs|übers|' +
  '(?:mein|dein|sein|ihr|unser|euer|eur|kein|dies|jed|welch|manch|solch)(?:e|en|em|er|es)?|the|a|an|this|that|my|your|his|her|our|their)\\s+$', 'iu');

let lastPrivacyReport = { names: [], count: 0 };

function privacyAcknowledged() {
  try { return !!localStorage.getItem(PRIVACY_ACK_KEY); } catch (e) { return false; }
}

function privacyCap(word) {
  return word ? word.charAt(0).toLocaleUpperCase('de-DE') + word.slice(1) : word;
}

/* Name aus der Schülerliste zerlegen: „Nachname, Vorname“ oder „Vorname Nachname“ */
function privacyNameParts(fullName) {
  const raw = String(fullName || '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  let first = '', last = '';
  if (raw.includes(',')) {
    const i = raw.indexOf(',');
    last = raw.slice(0, i).trim();
    first = raw.slice(i + 1).trim();
  } else {
    const words = raw.split(' ');
    if (words.length === 1) first = words[0];
    else { last = words.pop(); first = words.join(' '); }
  }
  return { first, last };
}

/* Einzelteile eines Namens, die allein ersetzt werden (ohne Zusätze wie „von“, mind. 2 Buchstaben) */
function privacyWordParts(part) {
  const out = new Set();
  if (!part) return out;
  const add = (w) => {
    w = w.trim();
    if (w.length < 2 || PRIVACY_PARTICLES.has(w.toLowerCase())) return;
    out.add(w);
    out.add(privacyCap(w));
  };
  part.split(' ').forEach(w => {
    add(w);
    if (w.includes('-')) w.split('-').forEach(x => { if (x.length >= 3) add(x); });
  });
  if (part.includes(' ')) { out.add(part); out.add(part.split(' ').map(privacyCap).join(' ')); }
  return out;
}

/* Suchmuster aller Schülerinnen und Schüler aus allen Kursen: Text → { sid, kind: 'full' | 'first' | 'last' } */
function privacyBuildIndex() {
  const map = new Map();
  const put = (text, sid, kind) => {
    const key = String(text || '').replace(/\s+/g, ' ').trim();
    if (key.length < 2) return;
    const prev = map.get(key);
    // „Vorname“ und „voller Name“ gewinnen gegen „Nachname“ (Nachname hat die Artikel-Ausnahme)
    if (!prev || (prev.kind === 'last' && kind !== 'last')) map.set(key, { sid, kind });
  };
  (state.courses || []).forEach(course => (course.students || []).forEach(stu => {
    const parts = privacyNameParts(stu.name);
    if (!parts) return;
    const sid = stu.id || stu.name;
    const { first, last } = parts;
    if (first && last) {
      [first, privacyCap(first)].forEach(f => [last, privacyCap(last)].forEach(l => {
        put(`${f} ${l}`, sid, 'full');
        put(`${l}, ${f}`, sid, 'full');
        put(`${l} ${f}`, sid, 'full');
        put(`${f} ${l.charAt(0)}.`, sid, 'full');
      }));
    }
    privacyWordParts(first).forEach(w => put(w, sid, 'first'));
    privacyWordParts(last).forEach(w => put(w, sid, 'last'));
  }));
  return map;
}

function privacyEscapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function privacyRegex(index) {
  const keys = Array.from(index.keys()).sort((a, b) => b.length - a.length);
  if (!keys.length) return null;
  const alt = keys.map(k => privacyEscapeRe(k).replace(/ /g, '\\s+')).join('|');
  // ganze Wörter; Teil eines Bindestrich-Worts (Max-Planck-Gymnasium) bleibt stehen
  return new RegExp(`(?<![\\p{L}\\p{N}_]|\\p{L}-)(?:${alt})(?![\\p{L}\\p{N}_]|-\\p{L})`, 'gu');
}

/* Ersetzt Namen in mehreren Texten mit gemeinsamer Zuordnung.
   Liefert { texts, tokens: Map(token → Originaltext), names: [ersetzte Schreibweisen], count } */
function privacyPseudonymize(texts) {
  const index = privacyBuildIndex();
  const re = privacyRegex(index);
  const tokens = new Map();
  const bySid = new Map();
  const names = new Set();
  const lastOnly = new Set();
  let count = 0;
  const out = texts.map(text => {
    if (!re || !text) return text;
    return String(text).replace(re, (m, offset, str) => {
      const info = index.get(m.replace(/\s+/g, ' '));
      if (!info) return m;
      if (info.kind === 'last' && PRIVACY_ARTICLE_BEFORE.test(str.slice(Math.max(0, offset - 12), offset))) return m;
      let token = bySid.get(info.sid);
      if (!token) {
        token = `[S${bySid.size + 1}]`;
        bySid.set(info.sid, token);
        tokens.set(token, m);
        if (info.kind === 'last') lastOnly.add(token);
      }
      // für die Rückübersetzung lieber Vorname bzw. vollen Namen als einen allein stehenden Nachnamen
      if (info.kind !== 'last' && lastOnly.has(token)) { tokens.set(token, m); lastOnly.delete(token); }
      names.add(m);
      count++;
      return token;
    });
  });
  return { texts: out, tokens, names: Array.from(names), count };
}

/* Kürzel in der KI-Antwort wieder durch die Namen ersetzen (nur lokal). jsonMode: Antwort ist JSON-Text */
function privacyRestore(text, tokens, jsonMode) {
  if (!text || !tokens || !tokens.size) return text;
  return String(text).replace(PRIVACY_TOKEN_RE, (m) => {
    const name = tokens.get(m);
    if (!name) return m;
    return jsonMode ? JSON.stringify(name).slice(1, -1) : name;
  });
}

const PRIVACY_PROMPT_NOTE = 'DATENSCHUTZ: Namen von Schülerinnen und Schülern sind durch Kürzel wie [S1] ersetzt. Wenn du eine dieser Personen erwähnen musst (z. B. weil der Auftrag es verlangt), übernimm das Kürzel unverändert mit eckigen Klammern, die App setzt den Namen danach wieder ein. Erfinde keine Namen dafür.';

/* Für aiGenerate: Nutzertext filtern, Bericht für die Anzeige merken.
   Die Systemanweisung ist fester App-Text (ohne Nutzerdaten) und bleibt unverändert, sonst würden Wörter wie
   „Beispiel“ oder „Fuchs“ ersetzt, wenn ein Kind so heißt. Nutzerdaten gehören deshalb nie in die Systemanweisung. */
function privacyPrepareRequest(system, userText) {
  const r = privacyPseudonymize([userText || '']);
  let user = r.texts[0];
  if (r.count) user += `\n\n${PRIVACY_PROMPT_NOTE}\n`;
  lastPrivacyReport = { names: r.names, count: r.count };
  renderPrivacyReport();
  return { system, userText: user, tokens: r.tokens };
}

function renderPrivacyReport() {
  const el = document.getElementById('aiPrivacyNote');
  if (!el) return;
  const r = lastPrivacyReport;
  if (!r.count) { el.textContent = ''; return; }
  const shown = r.names.slice(0, 6).join(', ') + (r.names.length > 6 ? ' …' : '');
  el.textContent = ` Beim letzten Auftrag ersetzt: ${shown}.`;
}

/* ---------- Hinweis-Dialog ---------- */

function openPrivacyInfo(requireAck) {
  const ackBtn = document.getElementById('privacyAckBtn');
  const status = document.getElementById('privacyAckStatus');
  const done = privacyAcknowledged();
  ackBtn.style.display = done ? 'none' : 'inline-flex';
  let when = '';
  try { when = localStorage.getItem(PRIVACY_ACK_KEY) || ''; } catch (e) { /* egal */ }
  status.textContent = done ? `✓ Bestätigt am ${formatGermanDate(when.slice(0, 10))}.` : '';
  document.getElementById('privacyAckIntro').style.display = requireAck && !done ? 'block' : 'none';
  openModal('privacyModal');
}

function acknowledgePrivacy() {
  try { localStorage.setItem(PRIVACY_ACK_KEY, new Date().toISOString()); } catch (e) { /* egal */ }
  closeModal('privacyModal');
  showToast('Danke! Du kannst die KI jetzt nutzen.');
}

/* Vor jedem KI-Auftrag: Hinweis einmal bestätigen lassen */
function ensurePrivacyAck() {
  if (privacyAcknowledged()) return true;
  openPrivacyInfo(true);
  return false;
}
