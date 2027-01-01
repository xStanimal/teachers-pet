/* PDF- und Word-Leser liegen in vendor/ und werden erst geladen, wenn jemand eine Datei einliest */
const PDFJS_SRC = 'vendor/pdf-3.11.174.min.js';
const PDFJS_WORKER_SRC = 'vendor/pdf-3.11.174.worker.min.js';
const MAMMOTH_SRC = 'vendor/mammoth-1.6.0.browser.min.js';

async function ensurePdfJs() {
  if (!window.pdfjsLib) await figLoadScript(PDFJS_SRC);
  if (!window.pdfjsLib) throw new Error('Der PDF-Leser konnte nicht geladen werden. Bitte die Seite neu laden.');
  pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_SRC;
  return pdfjsLib;
}

async function ensureMammoth() {
  if (!window.mammoth) await figLoadScript(MAMMOTH_SRC);
  if (!window.mammoth) throw new Error('Der Word-Leser konnte nicht geladen werden. Bitte die Seite neu laden.');
  return mammoth;
}

const STORAGE_KEY = 'notenmanager_pro_v2';
const LEGACY_KEY = 'notenmanager_pro_v1';
const SNAPSHOTS_KEY = 'notenmanager_pro_snapshots_v2';
const SB_CONFIG_KEY = 'notenmanager_sb_config_v2';
const AI_CONFIG_KEY = 'notenmanager_ai_config_v1';
const TABLE_NAME = 'notenmanager_data';
const LOCAL_RESCUE_KEY = 'notenmanager_pro_v2_unlesbar';   // Kopie eines unlesbaren Stands, wird nie überschrieben

const CAT_COLORS = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#0891b2', '#e11d48'];
const SUBCLASS_STYLES = [
  { bg: '#dbeafe', fg: '#1e40af' },
  { bg: '#fce7f3', fg: '#9d174d' },
  { bg: '#dcfce7', fg: '#166534' },
  { bg: '#fef3c7', fg: '#92400e' },
  { bg: '#f3e8ff', fg: '#6b21a8' }
];

let state = {
  activeCourseId: null,
  privacyMode: false,
  subClassFilter: 'ALL',
  sortMode: 'name',
  updatedAt: 0,
  courses: [],
  timetable: [],
  lessons: []
};

let supabaseClient = null;
let cloudConn = { url: '', key: '' };   // Server des aktuellen supabaseClient (für den KI-Server, account.js)
let currentUser = null;
let masterKey = '';
let pendingEncryptedPayload = null;
let pushTimer = null;
let isSyncing = false;
let lastSnapshotTime = 0;
let localSaveLock = '';      // '' | 'broken' (unlesbarer Stand ohne Kopie) | 'newer' (Stand einer neueren App-Fassung)
let localLoadProblem = '';   // '' | 'rescued' | 'broken': Hinweis nach dem Start
const LOCAL_LOCK_TEXT = {
  broken: 'Die gespeicherten Daten in diesem Browser ließen sich nicht lesen und werden nicht überschrieben. Bitte eine Sicherung (.json) importieren oder den Stand aus der Cloud laden.',
  newer: 'Die gespeicherten Daten stammen aus einer neueren Fassung der App. Bitte die Seite neu laden.'
};

let editingAssessmentId = null;
let editingStudentId = null;

let currentMondayStr = getMondayISO(new Date());
let editingLessonDraft = null;
let viewingAttachmentIndex = -1;
let showSolutions = true;
let activeAiLessonId = null;
let showPoints = false;

const AI_DEFAULT_MODEL = 'gemini-4-hydrogen';          // ohne Claude-Schlüssel
const AI_DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';     // sobald ein Claude-Schlüssel hinterlegt ist

/* provider: 'anthropic' (Claude) oder 'gemini'; thinking: Denktiefe einstellbar */
const AI_MODEL_OPTIONS = [
  { id: 'tp-included', provider: 'tp', thinking: true, label: 'Teacher’s Pet KI (im Konto enthalten)' },
  { id: 'claude-sonnet-5-5', provider: 'anthropic', thinking: true, label: 'Claude Sonnet 5.5 (empfohlen)' },
  { id: 'claude-opus-5-5', provider: 'anthropic', thinking: true, label: 'Claude Opus 5.5 (stärker, etwa doppelt so teuer)' },
  { id: 'gemini-4-hydrogen', provider: 'gemini', thinking: true, label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-4-neon', provider: 'gemini', thinking: true, label: 'Gemini 4 Neon (stärkste Stufe, ggf. Billing nötig)' },
  { id: 'gemini-3.8-flash', provider: 'gemini', thinking: false, label: 'Gemini 3.8 Flash' },
  { id: 'gemini-3.5-flash-lite', provider: 'gemini', thinking: false, label: 'Gemini 3.5 Flash-Lite (schnell, nur einfache Aufgaben)' }
];

const AI_PROVIDER_NAMES = { tp: 'Teacher’s Pet', anthropic: 'Claude (eigener Schlüssel)', gemini: 'Gemini (eigener Schlüssel)' };

const AI_THINKING_OPTIONS = [
  { id: 'medium', label: 'Mittel (schnell, günstig, reicht für die meisten Blätter)' },
  { id: 'high', label: 'Hoch (gründlicher, für anspruchsvolle Aufgaben)' },
  { id: 'xhigh', label: 'Sehr hoch (langsam, nur wenn Hoch nicht reicht)' }
];
const AI_THINKING_RANK = { low: 0, medium: 1, high: 2, xhigh: 3 };

/* Wann hohe Denktiefe empfohlen wird: Aufgabentypen und Fächer (Kursname, Thema oder Auftrag) */
const AI_HIGH_THINKING_TYPES = { exam: 'Klassenarbeit', full_lesson: 'ganze Stunde' };
const AI_HIGH_THINKING_SUBJECTS = /mathe|mathematik|\bma\b|physik|chemie|biolog|\bbio\b|informatik|naturwiss|\bnawi\b|\bnw\b|technik|\bmint\b/i;

const AI_BLOCK_TYPES = ['info', 'luecke', 'zuordnung', 'auswahl', 'freitext', 'fehlersuche', 'sonstige'];
const AI_BLOCK_TYPE_LABELS = {
  info: 'Infokasten', luecke: 'Lückentext', zuordnung: 'Zuordnung', auswahl: 'Ankreuzen',
  freitext: 'Schreibaufgabe', fehlersuche: 'Fehlersuche', sonstige: 'Aufgabe'
};
const AI_LINE_TYPES = ['freitext', 'fehlersuche', 'sonstige'];   // nur hier werden Schreiblinien gedruckt
const AI_POINT_PRESETS = ['test', 'exam'];            // nur hier sind Punkte standardmäßig an

const AI_FIGURE_SCHEMA = {
  type: 'object',
  description: 'Optionale Grafik zur Aufgabe. Die App zeichnet sie aus den Daten in specJson.',
  properties: {
    kind: { type: 'string', enum: Object.keys(FIGURE_KINDS) },
    size: { type: 'string', enum: ['small', 'medium', 'large'] },
    caption: { type: 'string', description: 'Kurze Bildunterschrift, darf leer sein.' },
    specJson: { type: 'string', description: 'Die Grafikdaten als JSON-Text im Format des gewählten kind.' }
  },
  required: ['kind', 'specJson']
};

const AI_WORKSHEET_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    notes: {
      type: 'string',
      description: 'Kurze Annahmen oder Hinweise an die Lehrkraft, z. B. wenn Informationen fehlten. Leer lassen, wenn nichts zu sagen ist.'
    },
    selfCheck: {
      type: 'array',
      description: '2 bis 4 Ich-kann-Sätze für den Selbstcheck am Ende, z. B. "Ich kann das Simple Past bilden."',
      items: { type: 'string' }
    },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Kurze Überschrift, z. B. "Aufgabe 1: Lückentext". Keine Punkte im Label.' },
          type: { type: 'string', enum: AI_BLOCK_TYPES },
          points: { type: 'integer', description: 'Punkte für diese Aufgabe, 0 wenn keine Bepunktung gewünscht ist.' },
          html: { type: 'string', description: 'Aufgabenstellung als einfaches HTML.' },
          lines: { type: 'integer', description: 'Anzahl Schreiblinien, nur bei freitext/fehlersuche, sonst 0.' },
          minutes: { type: 'integer', description: 'Geschätzte Bearbeitungszeit dieser Aufgabe in Minuten für eine durchschnittliche Schülerin bzw. einen durchschnittlichen Schüler.' },
          level: { type: 'integer', description: 'Niveau 1 (Basis), 2 (Standard) oder 3 (Experte). 0 bei info.' },
          tip: { type: 'string', description: 'Optionaler kurzer Tipp des Fuchses (ein Satz, ohne „Tipp:“), sonst leer.' },
          solutionHtml: { type: 'string', description: 'Vollständige Musterlösung bzw. Erwartungshorizont.' },
          figure: AI_FIGURE_SCHEMA
        },
        required: ['label', 'type', 'html', 'solutionHtml']
      }
    }
  },
  required: ['title', 'blocks']
};

function uid(prefix = 'id') {
  return prefix + '_' + Math.random().toString(36).slice(2, 9);
}

/* =========================================================
   DATUM & KALENDERWOCHEN-HELFER
   ========================================================= */
function toISODate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function getMondayISO(dateObj) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1 - day);
  d.setDate(d.getDate() + diff);
  return toISODate(d);
}

function addDaysISO(iso, days) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

function getISOWeekNumber(dateObj) {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function formatGermanDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/* =========================================================
   E2E VERSCHLÜSSELUNG (AES-256-GCM)
   ========================================================= */
function bufToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBuf(b64) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function deriveAesKey(passphrase, saltBytes) {
  const enc = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw', enc.encode(passphrase), { name: 'PBKDF2' }, false, ['deriveKey']
  );
  return window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations: 150000, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptStateObject(plainObj, passphrase) {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const aesKey = await deriveAesKey(passphrase, salt);
  const encoded = new TextEncoder().encode(JSON.stringify(plainObj));
  const cipherBuf = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
  return {
    e2e: true,
    v: 1,
    updatedAt: plainObj.updatedAt || Date.now(),
    salt: bufToBase64(salt),
    iv: bufToBase64(iv),
    ciphertext: bufToBase64(cipherBuf)
  };
}

async function decryptStateObject(envelope, passphrase) {
  const salt = new Uint8Array(base64ToBuf(envelope.salt));
  const iv = new Uint8Array(base64ToBuf(envelope.iv));
  const cipherBuf = base64ToBuf(envelope.ciphertext);
  const aesKey = await deriveAesKey(passphrase, salt);
  const plainBuf = await window.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, cipherBuf);
  const jsonStr = new TextDecoder().decode(plainBuf);
  return JSON.parse(jsonStr);
}

/* =========================================================
   STATE, STORAGE & CLOUD SYNC
   ========================================================= */
function createDefaultData() {
  const c1Id = uid('course');
  const cat1 = uid('cat'), cat2 = uid('cat');
  const a1 = uid('ass'), a2 = uid('ass'), a3 = uid('ass');
  const todayIso = toISODate(new Date());
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    activeCourseId: c1Id,
    privacyMode: false,
    subClassFilter: 'ALL',
    sortMode: 'subClass',
    updatedAt: 1000,
    timetable: [
      { id: uid('tt'), dayOfWeek: 1, courseId: c1Id, slot: '3./4. Std.' },
      { id: uid('tt'), dayOfWeek: 4, courseId: c1Id, slot: '2. Std.' }
    ],
    lessons: [
      {
        id: uid('les'),
        courseId: c1Id,
        date: todayIso,
        slot: '3./4. Std.',
        topic: 'Einführung Simple Past & Lektüre-Einstieg',
        status: 'planned',
        tags: '#SimplePast, #Unit2',
        bookInfo: 'Access 2, S. 38 Nr. 1–2; Workbook S. 24',
        cloudLink: '',
        content: 'Einstieg: Bildimpuls Wochenende\nErarbeitung: Bildung regelmäßiger & unregelmäßiger Verben\nSicherung: Tandembogen',
        handover: 'Unregelmäßige Verben (go, see, have) nächste Stunde kurz abfragen',
        reflection: '',
        checklist: [{ text: 'Hausaufgabe S. 37 kontrollieren', done: false }],
        attachments: [],
        generatedMaterials: [],
        participationMode: 'symbols',
        participation: {}
      }
    ],
    courses: [
      {
        id: c1Id,
        name: 'Englisch 6a/6b',
        term: '2026/27 – 1. Hj.',
        scale: '1-6',
        categories: [
          { id: cat1, name: 'Schriftlich (Klassenarbeiten)', weight: 50, color: '#2563eb' },
          { id: cat2, name: 'Mündlich / Epochal', weight: 50, color: '#16a34a' }
        ],
        assessments: [
          { id: a1, title: 'Klassenarbeit 1', categoryId: cat1, weight: 1, date: '2026-10-15', mode: 'points', maxPoints: 40 },
          { id: a2, title: 'Epochalnote 1. Quartal', categoryId: cat2, weight: 1, date: '2026-11-10', mode: 'direct', maxPoints: 0 },
          { id: a3, title: 'Vokabeltest Unit 1', categoryId: cat2, weight: 0.25, date: '2026-11-18', mode: 'points', maxPoints: 20 }
        ],
        students: [
          { id: uid('stu'), name: 'Mustermann, Max', subClass: '6a', grades: { [a1]: '34', [a2]: '2+', [a3]: '18' } },
          { id: uid('stu'), name: 'Beispiel, Lena', subClass: '6b', grades: { [a1]: '37', [a2]: '1-', [a3]: '19' } }
        ]
      }
    ]
  };
}

function ensureStateCollections() {
  if (!Array.isArray(state.drafts)) state.drafts = [];   // Entwürfe (drafts.js)
  if (!Array.isArray(state.pictures)) state.pictures = [];   // Bilder der Lehrkraft (pictures.js), nur die Angaben
  if (!Array.isArray(state.timetable)) state.timetable = [];
  if (!Array.isArray(state.lessons)) state.lessons = [];
  if (!Array.isArray(state.courses)) state.courses = [];
}

function createEmptyData() {
  return {
    schemaVersion: STATE_SCHEMA_VERSION,
    activeCourseId: null,
    privacyMode: false,
    subClassFilter: 'ALL',
    sortMode: 'name',
    updatedAt: 0,
    courses: [],
    timetable: [],
    lessons: [],
    drafts: []
  };
}

/* Lädt den Stand aus dem Browser. Beispieldaten nur beim allerersten Start (nichts gespeichert).
   Ein unlesbarer Stand wird nie überschrieben: Kopie unter LOCAL_RESCUE_KEY, sonst Speichern gesperrt. */
function loadLocalState() {
  let raw = null;
  try { raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY); } catch (e) {}
  if (!raw) {
    state = createDefaultData();
    saveLocalOnly();
    return;
  }
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch (e) {}
  if (parsed && stateIsFromNewerApp(parsed)) {
    // Neuere App-Fassung (z. B. in einem anderen Tab schon aktualisiert): anzeigen, aber nie mit altem Format überschreiben
    state = { ...state, ...parsed };
    ensureStateCollections();
    localSaveLock = 'newer';
    return;
  }
  const migrated = migrateState(parsed);
  if (migrated && Array.isArray(migrated.courses)) {
    state = { ...state, ...migrated };
    ensureStateCollections();
    if (!state.updatedAt) state.updatedAt = Date.now();
    return;
  }
  // Nicht lesbar: erst eine Kopie sichern, dann leer starten (keine Beispieldaten über echte Daten)
  let rescued = false;
  try { localStorage.setItem(LOCAL_RESCUE_KEY, raw); rescued = true; } catch (e) {}
  state = createEmptyData();
  if (!rescued) localSaveLock = 'broken';
  localLoadProblem = rescued ? 'rescued' : 'broken';
}

/* Speichert den Zustand im Browser. Gibt true zurück, wenn es geklappt hat.
   Ist der Speicher voll, werden zuerst alte Wiederherstellungspunkte geopfert
   (sie sind nur Kopien); reicht das nicht, erscheint eine deutliche Warnung. */
function saveLocalOnly() {
  if (localSaveLock) {
    reportLocalSaveFailure({ lockText: LOCAL_LOCK_TEXT[localSaveLock] });
    return false;
  }
  if (!state.schemaVersion) state.schemaVersion = STATE_SCHEMA_VERSION;
  let json;
  try {
    json = JSON.stringify(state);
  } catch (e) {
    reportLocalSaveFailure(e);
    return false;
  }
  let lastErr = null;
  let droppedSnapshots = 0;
  for (;;) {
    try {
      localStorage.setItem(STORAGE_KEY, json);
      if (droppedSnapshots) {
        showToast(droppedSnapshots === 1
          ? 'Speicher war voll: 1 älterer Wiederherstellungspunkt entfernt.'
          : `Speicher war voll: ${droppedSnapshots} ältere Wiederherstellungspunkte entfernt.`);
      }
      reportLocalSaveSuccess();
      return true;
    } catch (e) {
      lastErr = e;
      if (!isQuotaError(e) || !dropOldestSnapshot()) break;
      droppedSnapshots++;
    }
  }
  reportLocalSaveFailure(lastErr);
  return false;
}

/* Änderungen werden kurz gebündelt (LOCAL_SAVE_DELAY_MS), damit nicht jeder Tastendruck den ganzen Stand schreibt.
   Beim Verlassen oder Verstecken der Seite wird sofort gespeichert (flushLocalSave). */
const LOCAL_SAVE_DELAY_MS = 300;
let localSaveTimer = null;
let localSaveDirty = false;

function commitChange(immediatePush = false) {
  state.updatedAt = Date.now();
  localSaveDirty = true;
  clearTimeout(localSaveTimer);
  if (immediatePush) flushLocalSave(true);
  else if (document.visibilityState === 'hidden') flushLocalSave(false);   // Seite im Hintergrund: nicht warten
  else localSaveTimer = setTimeout(() => flushLocalSave(false), LOCAL_SAVE_DELAY_MS);
}

function flushLocalSave(immediatePush = false) {
  clearTimeout(localSaveTimer);
  localSaveTimer = null;
  if (!localSaveDirty) return;
  localSaveDirty = false;
  const savedLocally = saveLocalOnly();
  if (savedLocally) createSnapshotIfDue();

  if (!supabaseClient || !currentUser) {
    setSyncPill(savedLocally ? 'warn' : 'error', savedLocally ? 'Nur lokal gespeichert' : 'Nicht gespeichert');
    return;
  }
  if (!masterKey) {
    setSyncPill('warn', 'Daten-Passwort fehlt (klicken)');
    return;
  }
  if (syncBlockedNewer) return;

  setSyncPill('syncing', 'Verschlüssele & speichere...');
  clearTimeout(pushTimer);
  if (immediatePush) {
    pushStateToCloud();
  } else {
    pushTimer = setTimeout(() => pushStateToCloud(), 800);
  }
}

window.addEventListener('pagehide', () => flushLocalSave(false));
window.addEventListener('beforeunload', () => flushLocalSave(false));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushLocalSave(false);
});

function setSyncPill(mode, text) {
  const pill = document.getElementById('syncStatusPill');
  const label = document.getElementById('syncStatusText');
  pill.className = 'save-status ' + (mode || '');
  label.textContent = text;
  pill.title = text + ' – klicken für sofortigen Cloud-Abgleich';
  if (mode === 'synced') pcSync();   // Bilder erst nach gelungenem Abgleich (Daten-Passwort stimmt)
}

function showCloudError(msg) {
  const box = document.getElementById('cloudErrorBox');
  if (!msg) {
    box.style.display = 'none';
    box.textContent = '';
  } else {
    box.style.display = 'block';
    box.textContent = msg;
  }
}

function cloudConnect(url, key) {
  cloudConn = { url: url.trim(), key: key.trim() };
  supabaseClient = window.supabase.createClient(cloudConn.url, cloudConn.key);
  tpWatchAuth(supabaseClient);   // account.js: Link „Passwort zurücksetzen“ aus der E-Mail
  return supabaseClient;
}

async function initSupabase() {
  let cfg = null;
  try { cfg = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || 'null'); } catch (e) {}
  // Fester Server aus config.js (Beta): ohne eigene Einstellungen gilt er, auch für die Rückkehr über den Link aus der E-Mail
  const preset = tpCloudPreset();
  const conn = cfg && cfg.url && cfg.key ? { url: cfg.url, key: cfg.key } : preset;
  if (!conn) {
    setSyncPill('warn', 'Cloud nicht eingerichtet');
    return;
  }
  cfg = cfg || {};

  if (cfg.url) document.getElementById('sbUrlInput').value = cfg.url;
  if (cfg.key) document.getElementById('sbKeyInput').value = cfg.key;
  if (cfg.email) {
    document.getElementById('sbEmailInput').value = cfg.email;
    const tpEmail = document.getElementById('tpEmailInput');
    if (tpEmail) tpEmail.value = cfg.email;
  }
  if (cfg.masterKey) {
    masterKey = cfg.masterKey;
    document.getElementById('e2ePassInput').value = masterKey;
    document.getElementById('e2ePassConnectedInput').value = masterKey;
  }

  try {
    cloudConnect(conn.url, conn.key);
    const { data: { session }, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (session && session.user) {
      currentUser = session.user;
      if (!cfg.email && session.user.email) saveSbConfig(cfg.url || '', cfg.key || '', session.user.email, masterKey);   // über den Link angemeldet
      await tpRedeemPending(session.user);   // Zugangscode vom Konto-Erstellen (Bestätigung per Link)
      updateCloudModalUI();
      await syncOnStartupOrResume();
    } else {
      setSyncPill('warn', 'Bitte in Cloud anmelden');
      tpRenderPill();
      tpMaybeWelcome();   // account.js: Anmeldemaske beim allerersten Start
    }
  } catch (err) {
    setSyncPill('error', 'Cloud-Verbindungsfehler');
    showCloudError('Verbindungsfehler: ' + (err.message || err));
  }
}

/* ---------- Cloud-Abgleich ----------
   Die Cloud hält genau einen verschlüsselten Stand. Jedes Gerät merkt sich (lokal, datastore.js) den Stand, mit dem es
   zuletzt gleich war (Basis). Hat sich die Cloud seitdem geändert, werden Cloud, dieses Gerät und Basis zusammengeführt
   (syncMerge3), statt den älteren Stand zu überschreiben. Vor jedem Hochladen wird kurz nachgesehen, ob die Cloud
   noch dem bekannten Stand entspricht. */
let syncPushQueued = false;      // Änderung während eines laufenden Abgleichs: danach noch einmal hochladen
let syncBlockedNewer = false;    // Cloud-Stand stammt aus einer neueren App-Fassung: nichts mehr hochladen

function syncRowTs(row) {
  const env = row && row.data;
  return (row && Date.parse(row.updated_at)) || (env && env.updatedAt) || 0;
}

/* Liest den Cloud-Stand. Ergebnis: { exists, ts, state } oder { locked: true } (Master-Key fehlt/falsch, Dialog offen) */
async function syncFetchRemote() {
  const { data, error } = await supabaseClient
    .from(TABLE_NAME)
    .select('data, updated_at')
    .eq('user_id', currentUser.id)
    .maybeSingle();
  if (error) throw error;
  if (!data || !data.data) return { exists: false };
  const env = data.data;
  const ts = syncRowTs(data);
  let remoteState = null;
  if (env.e2e === true) {
    if (!masterKey) {
      pendingEncryptedPayload = env;
      setSyncPill('warn', 'Daten gesperrt (Master-Key)');
      openModal('unlockModal');
      return { locked: true };
    }
    try {
      remoteState = await decryptStateObject(env, masterKey);
    } catch (decErr) {
      pendingEncryptedPayload = env;
      setSyncPill('error', 'Falscher Master-Key!');
      document.getElementById('unlockErrorMsg').style.display = 'block';
      document.getElementById('unlockErrorMsg').textContent = 'Das Daten-Passwort passt nicht zu den Cloud-Daten.';
      openModal('unlockModal');
      return { locked: true };
    }
  } else {
    remoteState = env;   // sehr alte, unverschlüsselte Daten: nur lesen, hochgeladen wird immer verschlüsselt
  }
  if (stateIsFromNewerApp(remoteState)) return { exists: true, ts, newer: true };
  return { exists: true, ts, state: migrateState(remoteState) };
}

function syncBlockNewer() {
  syncBlockedNewer = true;
  clearTimeout(pushTimer);
  setSyncPill('error', 'Neue App-Fassung: bitte neu laden');
  showCloudError('In der Cloud liegt ein Stand aus einer neueren Fassung der App. Bitte die Seite neu laden, damit nichts überschrieben wird.');
}

/* Übernimmt einen Stand aus der Cloud oder der Zusammenführung in die App (Entwürfe und Ansicht inklusive) */
function syncApplyState(next, ts) {
  state = { ...state, ...next, updatedAt: ts };
  ensureStateCollections();
  if (localSaveLock === 'broken') localSaveLock = '';   // Cloud hat den unlesbaren Stand ersetzt
  localSaveDirty = false;
  clearTimeout(localSaveTimer);
  saveLocalOnly();
  renderAll();
}

function syncLocalIsPristine() {
  // Unveränderte Beispieldaten (createDefaultData setzt updatedAt 1000) oder ganz leer: nichts zum Zusammenführen
  return (state.updatedAt || 0) <= 1000 || (!state.courses.length && !state.lessons.length && !state.timetable.length);
}

async function syncOnStartupOrResume() {
  if (!supabaseClient || !currentUser) return;
  if (isSyncing) { syncPushQueued = true; return; }
  if (syncBlockedNewer) return syncBlockNewer();
  isSyncing = true;
  setSyncPill('syncing', 'Gleiche Cloud ab...');
  try {
    await syncRun();
  } catch (err) {
    setSyncPill('error', 'Sync-Fehler (klicken)');
    showCloudError('Fehler beim Abgleich: ' + (err.message || JSON.stringify(err)));
  } finally {
    isSyncing = false;
  }
  syncRunQueued();
}

function syncRunQueued() {
  if (!syncPushQueued || syncBlockedNewer) return;
  syncPushQueued = false;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => pushStateToCloud(), 300);
}

/* Ein vollständiger Abgleich. Läuft nur unter isSyncing. */
async function syncRun() {
  flushLocalSave(false);
  const remote = await syncFetchRemote();
  if (remote.locked) return;
  if (!remote.exists) {
    if (!masterKey) {
      setSyncPill('warn', 'Daten-Passwort festlegen');
      tpAskMasterKey();   // fester Server: Anmeldemaske, sonst Cloud-Dialog
      return;
    }
    await syncUpload(true);
    return;
  }
  if (remote.newer) return syncBlockNewer();

  const base = await syncBaseLoad(currentUser.id);
  const localTs = state.updatedAt || 0;
  const localChanged = !base || localTs !== ((base.state && base.state.updatedAt) || 0);
  const remoteChanged = !base || remote.ts !== base.ts;
  const remoteUsable = remote.state && Array.isArray(remote.state.courses);

  if (!remoteChanged && !localChanged) {
    const t = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    setSyncPill('synced', `🔐 E2E-synchron (${t})`);
    showCloudError('');
    return;
  }
  if (!remoteChanged || !remoteUsable) {
    await syncUpload(true);
    return;
  }
  if (!localChanged || (!base && syncLocalIsPristine())) {
    // Nur die Cloud hat sich geändert: übernehmen
    syncApplyState(remote.state, remote.ts);
    await syncBaseSave(currentUser.id, remote.ts, state);
    const t = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    setSyncPill('synced', `🔐 E2E-aktuell (${t})`);
    showCloudError('');
    showToast('Verschlüsselter Stand geladen.');
    return;
  }
  // Beide Seiten haben sich geändert: zusammenführen und das Ergebnis hochladen
  const merged = syncMerge3(base ? base.state : null, state, remote.state, localTs >= remote.ts);
  syncApplyState(merged, Math.max(Date.now(), remote.ts + 1, localTs + 1));
  await syncUpload(true);
  showToast('Änderungen von einem anderen Gerät wurden zusammengeführt.');
}

/* Hochladen nach einer Änderung: vorher prüfen, ob die Cloud noch dem bekannten Stand entspricht,
   sonst erst zusammenführen (syncRun). Läuft schon ein Abgleich, wird danach noch einmal hochgeladen. */
async function pushStateToCloud(silent = false) {
  if (!supabaseClient || !currentUser || !masterKey) return;
  if (syncBlockedNewer) return syncBlockNewer();
  if (isSyncing) { syncPushQueued = true; return; }
  isSyncing = true;
  setSyncPill('syncing', 'Verschlüssele...');
  try {
    flushLocalSave(false);
    const base = await syncBaseLoad(currentUser.id);
    const { data, error } = await supabaseClient
      .from(TABLE_NAME)
      .select('updated_at')
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (error) throw error;
    const remoteTs = data ? (Date.parse(data.updated_at) || 0) : 0;
    if (data && (!base || remoteTs !== base.ts)) await syncRun();   // Cloud hat sich geändert: zusammenführen
    else await syncUpload(silent);
  } catch (err) {
    setSyncPill('error', 'Speicherfehler!');
    showCloudError('Speichern fehlgeschlagen: ' + (err.message || JSON.stringify(err)));
  } finally {
    isSyncing = false;
  }
  syncRunQueued();
}

/* Verschlüsselt den aktuellen Stand und schreibt ihn in die Cloud, merkt ihn als neue Basis. Nur unter isSyncing. */
async function syncUpload(silent = true) {
  if (syncBlockedNewer) return;
  if (localSaveLock === 'newer') return;
  if (!state.schemaVersion) state.schemaVersion = STATE_SCHEMA_VERSION;
  const snapshot = JSON.parse(JSON.stringify(state));
  if (!snapshot.updatedAt) snapshot.updatedAt = Date.now();
  const encryptedEnvelope = await encryptStateObject(snapshot, masterKey);
  const payload = {
    user_id: currentUser.id,
    data: encryptedEnvelope,
    updated_at: new Date(snapshot.updatedAt).toISOString()
  };
  const { error } = await supabaseClient
    .from(TABLE_NAME)
    .upsert(payload, { onConflict: 'user_id' });
  if (error) throw error;
  await syncBaseSave(currentUser.id, snapshot.updatedAt, snapshot);
  if ((state.updatedAt || 0) !== snapshot.updatedAt) syncPushQueued = true;   // während des Hochladens geändert

  const t = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  setSyncPill('synced', `🔐 Gesichert (${t})`);
  showCloudError('');
  if (!silent) showToast('AES-256 verschlüsselt gespeichert.');
}

async function submitUnlockKey() {
  const keyAttempt = document.getElementById('unlockKeyInput').value;
  const errEl = document.getElementById('unlockErrorMsg');
  if (!keyAttempt || !pendingEncryptedPayload) return;
  try {
    await decryptStateObject(pendingEncryptedPayload, keyAttempt);   // nur prüfen, der Abgleich danach führt zusammen
  } catch (e) {
    errEl.style.display = 'block';
    errEl.textContent = 'Falsches Daten-Passwort.';
    return;
  }
  masterKey = keyAttempt;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}'); } catch (e) {}
  saveSbConfig(cfg.url || '', cfg.key || '', cfg.email || '', masterKey);
  document.getElementById('e2ePassConnectedInput').value = masterKey;
  errEl.style.display = 'none';
  pendingEncryptedPayload = null;
  closeModal('unlockModal');
  updateCloudModalUI();
  showToast('Erfolgreich entschlüsselt!');
  await syncOnStartupOrResume();
}

async function updateMasterKeyAndSync() {
  const newKey = document.getElementById('e2ePassConnectedInput').value;
  if (!newKey || newKey.length < 4) return showCloudError('Mindestens 4 Zeichen erforderlich.');
  await pcSync();   // fehlende Bilder noch mit dem alten Daten-Passwort holen, danach werden alle neu verschlüsselt
  masterKey = newKey;
  let cfg = {};
  try { cfg = JSON.parse(localStorage.getItem(SB_CONFIG_KEY) || '{}'); } catch (e) {}
  saveSbConfig(cfg.url || '', cfg.key || '', cfg.email || '', masterKey);
  updateCloudModalUI();
  showCloudError('');
  await forcePushToCloud();
}

async function manualSyncNow() {
  if (!supabaseClient || !currentUser) return openCloudLogin();
  await syncOnStartupOrResume();
}

/* „Hochladen“: Cloud bewusst mit dem Stand dieses Geräts überschreiben (ohne Zusammenführen) */
async function forcePushToCloud() {
  if (!supabaseClient || !currentUser || !masterKey) return openSyncModal();
  if (syncBlockedNewer) return syncBlockNewer();
  if (isSyncing) return showToast('Ein Abgleich läuft gerade. Bitte gleich noch einmal versuchen.');
  state.updatedAt = Date.now();
  localSaveDirty = false;
  clearTimeout(localSaveTimer);
  saveLocalOnly();
  isSyncing = true;
  try {
    await syncUpload(false);
  } catch (err) {
    setSyncPill('error', 'Speicherfehler!');
    showCloudError('Speichern fehlgeschlagen: ' + (err.message || JSON.stringify(err)));
  } finally {
    isSyncing = false;
  }
  syncRunQueued();
}

/* „Laden“: Stand dieses Geräts bewusst durch den Cloud-Stand ersetzen (ohne Zusammenführen) */
async function forcePullFromCloud() {
  if (!supabaseClient || !currentUser) return openSyncModal();
  if (isSyncing) return showToast('Ein Abgleich läuft gerade. Bitte gleich noch einmal versuchen.');
  isSyncing = true;
  try {
    const remote = await syncFetchRemote();
    if (remote.locked) return;
    if (!remote.exists || !remote.state) {
      if (remote.newer) syncBlockNewer();
      else showToast('In der Cloud liegt noch kein Stand.');
      return;
    }
    syncApplyState(remote.state, remote.ts);
    await syncBaseSave(currentUser.id, remote.ts, state);
    const t = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    setSyncPill('synced', `🔐 E2E-aktuell (${t})`);
    showCloudError('');
    showToast('Stand aus der Cloud geladen.');
  } catch (err) {
    setSyncPill('error', 'Sync-Fehler (klicken)');
    showCloudError('Fehler beim Laden: ' + (err.message || JSON.stringify(err)));
  } finally {
    isSyncing = false;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && supabaseClient && currentUser) syncOnStartupOrResume();
});
window.addEventListener('focus', () => {
  if (supabaseClient && currentUser) syncOnStartupOrResume();
});

function saveSbConfig(url, key, email, mKey) {
  localStorage.setItem(SB_CONFIG_KEY, JSON.stringify({ url, key, email, masterKey: mKey }));
}

async function cloudLogin() {
  const url = document.getElementById('sbUrlInput').value.trim() || (tpCloudPreset() || {}).url || '';
  const key = document.getElementById('sbKeyInput').value.trim() || (tpCloudPreset() || {}).key || '';
  const email = document.getElementById('sbEmailInput').value.trim();
  const password = document.getElementById('sbPassInput').value;
  const mKey = document.getElementById('e2ePassInput').value;

  if (!url || !key || !email || !password || !mKey || mKey.length < 4) {
    return showCloudError('Bitte alle Felder inkl. Daten-Passwort (mind. 4 Zeichen) ausfüllen.');
  }
  showCloudError('');
  try {
    masterKey = mKey;
    saveSbConfig(url, key, email, masterKey);
    document.getElementById('e2ePassConnectedInput').value = masterKey;
    cloudConnect(url, key);
    const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (error) throw error;
    currentUser = data.user;
    updateCloudModalUI();
    await syncOnStartupOrResume();
  } catch (err) {
    showCloudError('Anmeldung fehlgeschlagen: ' + (err.message || err));
  }
}

async function cloudSignUp() {
  const url = document.getElementById('sbUrlInput').value.trim() || (tpCloudPreset() || {}).url || '';
  const key = document.getElementById('sbKeyInput').value.trim() || (tpCloudPreset() || {}).key || '';
  const email = document.getElementById('sbEmailInput').value.trim();
  const password = document.getElementById('sbPassInput').value;
  const mKey = document.getElementById('e2ePassInput').value;

  if (!url || !key || !email || password.length < 6 || !mKey || mKey.length < 4) {
    return showCloudError('Bitte alle Felder ausfüllen.');
  }
  showCloudError('');
  try {
    masterKey = mKey;
    saveSbConfig(url, key, email, masterKey);
    cloudConnect(url, key);
    const { data, error } = await supabaseClient.auth.signUp({ email, password });
    if (error) throw error;
    if (data.session && data.user) {
      currentUser = data.user;
      updateCloudModalUI();
      await pushStateToCloud(false);
    } else {
      showCloudError('Konto erstellt! Falls nötig in Supabase unter Users bestätigen.');
    }
  } catch (err) {
    showCloudError('Registrierung fehlgeschlagen: ' + (err.message || err));
  }
}

async function cloudLogout() {
  if (supabaseClient) await supabaseClient.auth.signOut();
  currentUser = null;
  tpUsage = null;
  tpRescueAt = undefined;
  updateCloudModalUI();
  setSyncPill('warn', 'Abgemeldet');
}

function updateCloudModalUI() {
  const box = document.getElementById('cloudStatusBox');
  const info = document.getElementById('cloudUserInfo');
  const badge = document.getElementById('e2eStatusBadge');
  const loginForm = document.getElementById('cloudLoginForm');
  const connActions = document.getElementById('cloudConnectedActions');

  if (currentUser) {
    box.className = 'sync-box cloud-active';
    info.innerHTML = `✅ Verbunden als <strong>${escapeHtml(currentUser.email)}</strong>`;
    badge.style.display = masterKey ? 'inline-flex' : 'none';
    loginForm.style.display = 'none';
    connActions.style.display = 'flex';
  } else {
    box.className = 'sync-box';
    info.textContent = 'Nicht mit Supabase verbunden';
    badge.style.display = 'none';
    loginForm.style.display = 'block';
    connActions.style.display = 'none';
  }
  tpUpdateLoginUI();   // account.js: Anmeldung per Code, Daten-Passwort festlegen
  if (currentUser) tpFetchUsage();
}

function toggleSqlBox() {
  const w = document.getElementById('sqlBoxWrapper');
  w.style.display = w.style.display === 'none' ? 'block' : 'none';
}
function copySqlCode() {
  navigator.clipboard.writeText(document.getElementById('sqlCodeText').textContent).then(() => showToast('SQL kopiert!'));
}

function createSnapshotIfDue() {
  const now = Date.now();
  if (now - lastSnapshotTime < 15000) return;
  lastSnapshotTime = now;
  let snaps = [];
  try { snaps = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]'); } catch (e) {}
  snaps.unshift({ ts: now, label: new Date(now).toLocaleString('de-DE'), data: JSON.stringify(stateWithoutDrafts()) });   // ohne Entwürfe (drafts.js)
  snaps = snaps.slice(0, 10);
  // Passt es nicht, ältere Punkte weglassen – die Hauptdaten sind bereits gespeichert.
  while (snaps.length) {
    try {
      localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snaps));
      return;
    } catch (e) {
      if (!isQuotaError(e)) return;
      snaps.pop();
    }
  }
  try { localStorage.removeItem(SNAPSHOTS_KEY); } catch (e) {}
}

/* =========================================================
   SPEICHERPLATZ: WARNUNG & AUFRÄUMEN
   ========================================================= */
const LOCAL_QUOTA_HINT_BYTES = 5 * 1024 * 1024; // übliche Grenze je Website
let localSaveFailed = false;
let localSaveErrorText = '';

function isQuotaError(e) {
  if (!e) return false;
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014;
}

function dropOldestSnapshot() {
  try {
    const snaps = JSON.parse(localStorage.getItem(SNAPSHOTS_KEY) || '[]');
    if (!Array.isArray(snaps) || snaps.length === 0) return false;
    snaps.pop();
    if (snaps.length) localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snaps));
    else localStorage.removeItem(SNAPSHOTS_KEY);
    return true;
  } catch (e) {
    // Notfalls alle Punkte auf einmal entfernen
    try {
      if (localStorage.getItem(SNAPSHOTS_KEY) === null) return false;
      localStorage.removeItem(SNAPSHOTS_KEY);
      return true;
    } catch (e2) { return false; }
  }
}

function reportLocalSaveFailure(err) {
  const wasFailed = localSaveFailed;
  localSaveFailed = true;
  localSaveErrorText = err && err.lockText ? err.lockText : isQuotaError(err)
    ? 'Der Speicher dieses Browsers ist voll.'
    : 'Der Browser verweigert das Speichern' + (err && err.message ? ` (${err.message})` : '') + '.';
  console.error('Lokales Speichern fehlgeschlagen:', err);
  updateStorageWarningBanner();
  if (document.getElementById('storageModal')?.classList.contains('open')) renderStorageModal();
  if (!wasFailed) showToast('⚠️ Nicht gespeichert! ' + localSaveErrorText);
}

function reportLocalSaveSuccess() {
  if (!localSaveFailed) return;
  localSaveFailed = false;
  localSaveErrorText = '';
  updateStorageWarningBanner();
  showToast('✅ Alles wieder lokal gespeichert.');
}

function updateStorageWarningBanner() {
  const banner = document.getElementById('storageWarningBanner');
  if (!banner) return;
  banner.style.display = localSaveFailed ? 'flex' : 'none';
  document.body.classList.toggle('has-storage-warning', localSaveFailed);
  const txt = document.getElementById('storageWarningText');
  if (txt) {
    const cloudHint = (supabaseClient && currentUser && masterKey)
      ? ' Die Cloud-Sicherung läuft weiter, auf diesem Gerät gehen Änderungen aber beim Neuladen verloren.'
      : ' Änderungen seit dem Fehler gehen beim Neuladen oder Schließen verloren.';
    txt.textContent = 'Nicht gespeichert! ' + localSaveErrorText + cloudHint;
  }
}

window.addEventListener('beforeunload', (e) => {
  if (!localSaveFailed) return;
  e.preventDefault();
  e.returnValue = '';
});

/* Zeichen × 2 ≈ Bytes (localStorage speichert UTF-16) */
function storageSizeOf(str) { return (str ? str.length : 0) * 2; }

function formatStorageSize(bytes) {
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
  return Math.max(1, Math.round(bytes / 1024)) + ' KB';
}

function measureLocalStorage() {
  let total = 0, snapshots = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      const v = localStorage.getItem(k) || '';
      const size = storageSizeOf(k) + storageSizeOf(v);
      total += size;
      if (k === SNAPSHOTS_KEY) snapshots = size;
    }
  } catch (e) {}
  return { total, snapshots };
}

function listStoredWorksheets() {
  const out = [];
  (state.lessons || []).forEach(les => {
    (les.generatedMaterials || []).forEach(mat => {
      out.push({ les, mat, size: storedMaterialSize(mat) });
    });
  });
  return out.sort((a, b) => b.size - a.size);
}

/* Gezeichnete Grafiken (SVG) aus gespeicherten Blättern entfernen. Die Grafikdaten
   bleiben in data-figure, beim Öffnen zeichnet rerenderAllFigures sie neu. */
function compactWorksheetHtml(html) {
  if (!html) return html;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  tpl.content.querySelectorAll('figure.ws-figure[data-figure]').forEach(fig => {
    fig.innerHTML = '';
  });
  return tpl.innerHTML;
}

function compactStoredMaterial(mat) {
  mat.html = compactWorksheetHtml(mat.html);
  (mat.plan?.materials || []).forEach(m => { m.html = compactWorksheetHtml(m.html); });
  (mat.variants || []).forEach(v => { v.html = compactWorksheetHtml(v.html); });
  (mat.versions || []).forEach(v => { v.html = compactWorksheetHtml(v.html); });
}

function openStorageModal() {
  renderStorageModal();
  openModal('storageModal');
}

function renderStorageModal() {
  const { total, snapshots } = measureLocalStorage();
  const pct = localSaveFailed ? 100 : Math.min(100, Math.round(total / LOCAL_QUOTA_HINT_BYTES * 100));
  document.getElementById('storageUsageText').textContent =
    `Belegt: ca. ${formatStorageSize(total)}. Browser erlauben je Website meist nur 5–10 MB.`;
  const bar = document.getElementById('storageUsageBar');
  bar.style.width = pct + '%';
  bar.className = 'storage-bar-fill' + (localSaveFailed || pct >= 90 ? ' full' : pct >= 70 ? ' high' : '');

  const err = document.getElementById('storageErrorBox');
  err.style.display = localSaveFailed ? 'block' : 'none';
  err.textContent = localSaveFailed
    ? '⚠️ Deine letzten Änderungen sind NICHT gespeichert. ' + localSaveErrorText +
      ' Lade zuerst ein Backup herunter und schaffe dann unten Platz.'
    : '';

  const snapBtn = document.getElementById('storageClearSnapshotsBtn');
  snapBtn.textContent = `🗑️ Wiederherstellungspunkte löschen (${snapshots ? formatStorageSize(snapshots) : 'keine'})`;
  snapBtn.disabled = !snapshots;

  // Cloud: ein verschlüsselter Umschlag mit dem ganzen Stand (Base64, also etwa ein Drittel größer als der Text)
  const cloudBytes = Math.round(new Blob([JSON.stringify(state)]).size * 4 / 3);
  document.getElementById('storageCloudText').textContent = currentUser
    ? `In der Cloud (verschlüsselt): ca. ${formatStorageSize(cloudBytes)}. Wiederherstellungspunkte und Fotos gehen nie in die Cloud.`
    : `Cloud-Sync ist aus. Mit Sync wären es ca. ${formatStorageSize(cloudBytes)} (verschlüsselt, ohne Wiederherstellungspunkte und Fotos).`;
  if (typeof liveDrafts === 'function') {
    const nDrafts = liveDrafts().length;
    document.getElementById('storageDraftsText').innerHTML = nDrafts
      ? `${nDrafts} ${nDrafts === 1 ? 'ungespeicherter Entwurf' : 'ungespeicherte Entwürfe'}, komprimiert ca. ${escapeHtml(formatStorageSize(draftsTotalSize()))}. <button class="btn btn-xs" onclick="closeModal('storageModal'); openDraftsModal();">Ansehen</button> <button class="btn btn-xs btn-danger" onclick="clearAllDrafts()">🗑️ Alle löschen</button>`
      : 'Keine ungespeicherten Entwürfe.';
  }

  const sheets = listStoredWorksheets();
  const sheetsTotal = sheets.reduce((s, x) => s + x.size, 0);
  document.getElementById('storageCompactBtn').disabled = sheets.length === 0;
  document.getElementById('storageSheetsSummary').textContent = sheets.length
    ? `${sheets.length} gespeicherte KI-Blätter, zusammen ca. ${formatStorageSize(sheetsTotal)}:`
    : 'Keine gespeicherten KI-Blätter.';

  const list = document.getElementById('storageSheetsList');
  list.innerHTML = sheets.map(({ les, mat, size }) => {
    const course = (state.courses || []).find(c => c.id === les.courseId);
    const where = [course ? course.name : '', les.date ? formatGermanDate(les.date) : '', les.topic || ''].filter(Boolean).join(' · ');
    return `
      <div class="snapshot-item storage-sheet-item">
        <span><strong>${escapeHtml(mat.title || 'KI-Arbeitsblatt')}</strong><br><small class="hint">${escapeHtml(where)} – ${formatStorageSize(size)}</small></span>
        <span style="display:flex; gap:5px; flex-shrink:0;">
          <button class="btn btn-xs" onclick="exportStoredWorksheet('${les.id}','${mat.id}')" title="Als Word-Datei herunterladen">⬇️ Word</button>
          <button class="btn btn-xs btn-danger" onclick="deleteStoredWorksheet('${les.id}','${mat.id}')" title="Aus der App löschen">🗑️</button>
        </span>
      </div>`;
  }).join('');
}

function findStoredWorksheet(lessonId, matId) {
  const les = (state.lessons || []).find(l => l.id === lessonId);
  const mat = les && (les.generatedMaterials || []).find(m => m.id === matId);
  return { les, mat };
}

function exportStoredWorksheet(lessonId, matId) {
  const { mat } = findStoredWorksheet(lessonId, matId);
  if (!mat) return;
  if (mat.kind !== 'lessonplan' && typeof exportStoredWorksheetDocx === 'function') {
    exportStoredWorksheetDocx(mat).catch(err => { console.warn('docx-Export', err); exportStoredWorksheetLegacy(mat); });
    return;
  }
  exportStoredWorksheetLegacy(mat);
}

function exportStoredWorksheetLegacy(mat) {
  // Grafiken außerhalb des sichtbaren Bereichs neu zeichnen, dann exportieren
  const holder = document.createElement('div');
  holder.style.cssText = 'position:absolute; left:-10000px; top:0; width:210mm;';
  // Verlaufsplan: Plan-Blatt und danach alle Materialien in einer Datei
  const pageBreak = "<br clear=all style='page-break-before:always'>";
  holder.innerHTML = (mat.html || '') + (mat.plan?.materials || []).map(m => pageBreak + (m.html || '')).join('')
    + (mat.versions || []).map(v => pageBreak + (v.html || '')).join('');   // Fassungen eines Arbeitsblatts
  document.body.appendChild(holder);
  try {
    if (typeof rerenderAllFigures === 'function') rerenderAllFigures(holder);
    downloadWorksheetDoc(mat.title || 'Arbeitsblatt', holder.innerHTML, true, true, mat.kind === 'lessonplan' ? LP_DOC_CSS : '');
  } finally {
    holder.remove();
  }
}

function deleteStoredWorksheet(lessonId, matId) {
  const { les, mat } = findStoredWorksheet(lessonId, matId);
  if (!mat) return;
  if (!confirm(`„${mat.title || 'KI-Arbeitsblatt'}“ endgültig aus der App löschen?\nTipp: Vorher mit „⬇️ Word“ sichern.`)) return;
  les.generatedMaterials = les.generatedMaterials.filter(m => m.id !== matId);
  if (editingLessonDraft && editingLessonDraft.id === lessonId && editingLessonDraft.generatedMaterials) {
    editingLessonDraft.generatedMaterials = editingLessonDraft.generatedMaterials.filter(m => m.id !== matId);
    if (typeof renderLessonAttachments === 'function') renderLessonAttachments();
  }
  commitChange();
  renderPlanner();
  renderStorageModal();
}

function compactStoredWorksheets() {
  const before = listStoredWorksheets().reduce((s, x) => s + x.size, 0);
  (state.lessons || []).forEach(les => {
    (les.generatedMaterials || []).forEach(compactStoredMaterial);
  });
  if (editingLessonDraft && editingLessonDraft.generatedMaterials) {
    editingLessonDraft.generatedMaterials.forEach(compactStoredMaterial);
  }
  const after = listStoredWorksheets().reduce((s, x) => s + x.size, 0);
  commitChange();
  renderStorageModal();
  showToast(before > after ? `KI-Blätter verkleinert: ${formatStorageSize(before - after)} frei.` : 'Die KI-Blätter sind bereits verkleinert.');
}

function clearAllSnapshots() {
  if (!confirm('Alle lokalen Wiederherstellungspunkte löschen? Deine aktuellen Daten bleiben erhalten.')) return;
  try { localStorage.removeItem(SNAPSHOTS_KEY); } catch (e) {}
  lastSnapshotTime = Date.now(); // nicht sofort wieder einen neuen anlegen
  if (localSaveFailed) saveLocalOnly();
  renderSnapshotsList();
  renderStorageModal();
}

function retryLocalSave() {
  if (saveLocalOnly()) showToast('Gespeichert.');
  else showToast('Immer noch kein Platz. Bitte unten aufräumen.');
  renderStorageModal();
}

/* =========================================================
   TAB NAVIGATION & BLICKSCHUTZ
   ========================================================= */
/* Hauptbereiche: today (Heute), grades (Kurse), planner (Woche & Material), more (Mehr); Navigation in today.js */
function switchMainTab(tab) {
  tdApplyView(tab);
  if (tab === 'planner') { renderPlanner(); if (typeof renderLibrary === 'function') renderLibrary(); }
  else if (tab === 'grades') { renderGrades(); renderCourses(); }
  else if (tab === 'more') renderMoreView();
  else if (tab === 'plan') renderSchedule();
  else if (tab === 'lesson') renderCockpit();
  else renderToday();
  window.scrollTo(0, 0);
}

function formatDisplayName(fullName) {
  if (!state.privacyMode) return fullName;
  const parts = fullName.split(',').map(s => s.trim());
  if (parts.length === 2) return `${parts[0].charAt(0)}., ${parts[1].charAt(0)}.`;
  return fullName.split(/\s+/).map(p => p.charAt(0) + '.').join(' ');
}

function togglePrivacyMode() {
  state.privacyMode = !state.privacyMode;
  commitChange(true);
  renderAll();
}

function getActiveCourse() {
  return state.courses.find(c => c.id === state.activeCourseId) || state.courses[0];
}

function getCourseColor(courseId) {
  const idx = Math.max(0, state.courses.findIndex(c => c.id === courseId));
  return CAT_COLORS[idx % CAT_COLORS.length];
}

function renderAll() {
  renderGrades();
  renderCourses();       // Kursübersicht/Kursseite (courses.js)
  renderPlanner();
  if (typeof renderLibrary === 'function') renderLibrary();   // Material-Bibliothek (library.js)
  renderToday();
  renderMoreView();
  if (typeof tdView !== 'undefined' && tdView === 'plan') renderSchedule();   // Stundenplan (schedule.js)
  ckRefresh();          // Stunden-Cockpit, falls offen (cockpit.js)
  applySchoolBranding();
  if (typeof renderDraftIndicators === 'function') renderDraftIndicators();   // drafts.js
}
