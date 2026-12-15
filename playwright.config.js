// Automatische Tests (Sicherheitsnetz). Die App wird ohne Server direkt aus den Dateien geladen (tests/support/app.js),
// KI und Cloud sind simuliert: kein Netz, keine Kosten, keine echten Daten.
const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 60000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    trace: 'off',
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    acceptDownloads: true
  }
});
