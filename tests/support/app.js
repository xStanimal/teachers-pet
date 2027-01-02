// Gemeinsame Helfer für alle Tests: App aus dem Repo laden, Cloud und KI simulieren.
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..', '..');
const APP_URL = 'https://app.test/index.html';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
  '.json': 'application/json', '.txt': 'text/plain'
};

const KEYS = {
  state: 'notenmanager_pro_v2',
  snapshots: 'notenmanager_pro_snapshots_v2',
  sb: 'notenmanager_sb_config_v2',
  ai: 'notenmanager_ai_config_v1',
  privacy: 'notenmanager_privacy_ack_v1',
  support: 'notenmanager_support_v1',
  rescue: 'notenmanager_pro_v2_unlesbar'
};

/* Liefert die Dateien des Repos unter https://app.test aus (sicherer Kontext, sonst fehlt WebCrypto) und sperrt jedes andere Ziel im Netz. */
async function serveApp(context) {
  await context.route(() => true, route => route.abort());
  await context.route(/^https:\/\/app\.test\//, route => {
    const url = new URL(route.request().url());
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    // Fester Server aus config.js nie in Tests: ohne eigene Vorgabe (support/beta.js) läuft die App wie ohne festen Server.
    if (rel === '/config.js') {
      return route.fulfill({ status: 200, contentType: MIME['.js'], body: "const TP_CLOUD = { url: '', key: '' };" });
    }
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      return route.fulfill({ status: 404, body: 'nicht gefunden' });
    }
    return route.fulfill({ status: 200, contentType: MIME[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  });
}

/* Setzt localStorage-Einträge vor dem ersten Laden (bei späterem Neuladen nicht noch einmal). */
async function seedStorage(context, entries) {
  await context.addInitScript((data) => {
    if (sessionStorage.getItem('__seeded')) return;
    sessionStorage.setItem('__seeded', '1');
    for (const [k, v] of Object.entries(data)) {
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
    }
  }, entries);
}

/* Öffnet die App und sammelt JavaScript-Fehler (pageErrors). */
async function openApp(page) {
  const pageErrors = [];
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('dialog', d => d.accept());
  await page.goto(APP_URL);
  await page.waitForFunction(() => typeof renderAll === 'function' && document.readyState === 'complete');
  return pageErrors;
}

/* Ein kleiner, gut prüfbarer Stand mit eindeutigen Namen und Noten */
function sampleState(overrides = {}) {
  return {
    schemaVersion: 1,
    activeCourseId: 'course_t1',
    privacyMode: false,
    subClassFilter: 'ALL',
    sortMode: 'name',
    updatedAt: 1765800000000,
    timetable: [{ id: 'tt_1', dayOfWeek: 1, courseId: 'course_t1', slot: '1. Std.' }],
    lessons: [{
      id: 'les_1', courseId: 'course_t1', date: '2026-12-07', slot: '1. Std.', topic: 'Simple Past',
      status: 'done', tags: '', bookInfo: 'Access 2, S. 38', cloudLink: '',
      content: 'Quirinus Zebrowski hat heute die Regel erklärt.', handover: '', reflection: '',
      checklist: [], attachments: [], generatedMaterials: [], participationMode: 'symbols', participation: {}
    }],
    courses: [{
      id: 'course_t1', name: 'Englisch 7c', term: '2026/27 – 1. Hj.', scale: '1-6',
      profile: { state: 'NW', schoolType: 'gym', grade: '7', subject: 'Englisch' },
      categories: [
        { id: 'cat_s', name: 'Schriftlich', weight: 50, color: '#2563eb' },
        { id: 'cat_m', name: 'Mündlich', weight: 50, color: '#16a34a' }
      ],
      assessments: [
        { id: 'ass_1', title: 'Klassenarbeit 1', categoryId: 'cat_s', weight: 1, date: '2026-10-15', mode: 'points', maxPoints: 40 },
        { id: 'ass_2', title: 'Epochalnote', categoryId: 'cat_m', weight: 1, date: '2026-11-10', mode: 'direct', maxPoints: 0 }
      ],
      students: [
        { id: 'stu_1', name: 'Zebrowski, Quirinus', subClass: '', grades: { ass_1: '37', ass_2: '2+' } },
        { id: 'stu_2', name: 'Wolkenstein, Philippa', subClass: '', grades: { ass_1: '21', ass_2: '4-' } }
      ]
    }],
    drafts: [],
    ...overrides
  };
}

module.exports = { ROOT, APP_URL, KEYS, serveApp, seedStorage, openApp, sampleState };
