// Alle KI-Abläufe mit simulierter KI bis zum fertigen Ergebnis: Absicherung, bevor die KI-Aufrufe vereinheitlicht werden.
const { test, expect } = require('@playwright/test');
const { serveApp, seedStorage, openApp, sampleState, KEYS } = require('./support/app');
const { fakeAi } = require('./support/ai');
const { autoResponder } = require('./support/ai-responses');

for (const provider of ['gemini', 'anthropic']) {
  test.describe(provider, () => {
    let requests;
    test.beforeEach(async ({ context, page }) => {
      await serveApp(context);
      requests = await fakeAi(context, autoResponder);
      await seedStorage(context, {
        [KEYS.state]: sampleState(),
        [KEYS.privacy]: '2026-12-01T10:00:00.000Z',
        [KEYS.ai]: provider === 'gemini' ? { apiKey: 'test-gemini', model: 'gemini-4-hydrogen' } : { anthropicKey: 'test-claude', model: 'claude-sonnet-5-5' }
      });
      page.__errors = await openApp(page);
    });
    test.afterEach(async ({ page }) => { expect(page.__errors).toEqual([]); });

    const start = (page, type) => page.evaluate((t) => {
      openAiForLessonId('les_1');
      document.getElementById('aiPresetType').value = t;
      document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
      runAiGeneration();
    }, type);
    const done = (page) => expect(page.locator('#aiStatusBanner')).toContainText(/✅|Fertig/, { timeout: 20000 });

    test('Kurztest: Prüfungslayout, Notenschlüssel, Notenspalte', async ({ page }) => {
      await start(page, 'test');
      await done(page);
      await expect(page.locator('#printArea.ws-test')).toHaveCount(1);
      await expect(page.locator('#printArea .ws-gradekey')).toHaveCount(1);
      const n = await page.evaluate(() => { createAssessmentFromWorksheet(); const a = state.courses[0].assessments; return a[a.length - 1]; });
      expect(n.maxPoints).toBe(10);
      expect(n.gradeKey && n.gradeKey.thresholds.length).toBeGreaterThan(0);
      await page.evaluate(() => saveQuickTestToLesson());
      expect(await page.evaluate(() => state.lessons[0].generatedMaterials.map(m => m.kind))).toEqual(['quicktest']);
    });

    test('Kurztest: eigenes Blatt von der KI lesen lassen füllt die Kontrollliste', async ({ page }) => {
      await page.evaluate(() => {
        openAiForLessonId('les_1');
        document.getElementById('aiPresetType').value = 'test';
        document.getElementById('aiPresetType').dispatchEvent(new Event('change'));
        qtPhotos.push({ b64: 'AAAA', name: 'seite.jpg' });
        renderQuickTestPhotos();
        readOwnQuickTestPhotos();
      });
      await expect(page.locator('#aiStatusBanner')).toContainText('Erkannt', { timeout: 20000 });
      expect(await page.evaluate(() => qtList.pairs.length)).toBe(2);
      const img = requests.find(r => JSON.stringify(r.body).includes('AAAA'));
      expect(img).toBeTruthy();
    });

    test('Klassenarbeit: AFB, Prüfliste, Notenspalte mit Aufgaben, Korrektur', async ({ page }) => {
      await start(page, 'exam');
      await done(page);
      await expect(page.locator('#printArea .ws-block[data-afb]')).toHaveCount(3);
      expect(await page.evaluate(() => examCheckItems().length)).toBeGreaterThan(3);
      const ass = await page.evaluate(() => { createAssessmentFromWorksheet(); const a = state.courses[0].assessments; return a[a.length - 1]; });
      expect(ass.tasks.map(t => t.max)).toEqual([10, 10, 10]);
      expect(ass.tasks.map(t => t.afb)).toEqual(['I', 'II', 'III']);
      await page.evaluate((id) => { closeModal('aiAssistantModal'); openExamCorrection('course_t1', id); }, ass.id);
      await expect(page.locator('#examCorrectionModal')).toBeVisible();
    });

    test('Komplette Stunde: Verlaufsplan und Material M1', async ({ page }) => {
      await start(page, 'full_lesson');
      await expect.poll(() => page.evaluate(() => activeLessonPlan && activeLessonPlan.materials.filter(m => m.html).length), { timeout: 20000 }).toBe(1);
      await expect(page.locator('#planArea')).toContainText('Erarbeitung');
      await page.evaluate(() => saveLessonPlanToLesson());
      expect(await page.evaluate(() => state.lessons[0].generatedMaterials.map(m => m.kind))).toEqual(['lessonplan']);
    });

    test('Komplette Stunde: unvollständiger Plan wird einmal neu geplant, Anführungszeichen-Regel im Auftrag', async ({ page }) => {
      // Erster Plan wie im Fehlerfall vom 19.12.: zu wenig Minuten, Phase doppelt, kein Material
      await page.evaluate(() => { window.__lpBroken = true; });
      requests.length = 0;
      await page.evaluate(() => {
        const orig = window.aiGenerate;
        window.aiGenerate = async (opts) => {
          const r = await orig(opts);
          if (window.__lpBroken && opts.schema === AI_LESSON_PLAN_SCHEMA) {
            window.__lpBroken = false;
            const p = JSON.parse(r.text);
            p.phases = [p.phases[0], p.phases[0]];
            p.materials = [];
            return { ...r, text: JSON.stringify(p) };
          }
          return r;
        };
      });
      await start(page, 'full_lesson');
      await expect.poll(() => page.evaluate(() => activeLessonPlan && activeLessonPlan.materials.filter(m => m.html).length), { timeout: 20000 }).toBe(1);
      const planCalls = requests.filter(r => JSON.stringify(r.body).includes('"phases"'));
      expect(planCalls.length).toBe(2);
      expect(JSON.stringify(planCalls[1].body)).toContain('Ein erster Entwurf war unvollständig');
      expect(JSON.stringify(planCalls[0].body)).toContain('ANFÜHRUNGSZEICHEN');
      expect(await page.evaluate(() => activeLessonPlan.phases.length)).toBe(3);
    });

    test('Vokabelliste, Merkkarten, Tafelbild', async ({ page }) => {
      await start(page, 'vocab_list');
      await done(page);
      await expect(page.locator('#printArea table.ws-vocab tbody tr')).toHaveCount(2);
      await start(page, 'rule_card');
      await done(page);
      await expect(page.locator('#printArea .mk-card')).toHaveCount(2);
      await start(page, 'board');
      await done(page);
      await expect(page.locator('#printArea .tb-node')).toHaveCount(3);
    });

    test('Arbeitsblatt und leichtere Fassung (Differenzierung)', async ({ page }) => {
      await start(page, 'worksheet');
      await done(page);
      await page.evaluate(() => createWsVersion('easy', ''));
      await expect.poll(() => page.evaluate(() => wsVersions && wsVersions.versions.length), { timeout: 20000 }).toBe(2);
      await page.evaluate(() => saveWsVersionsToLesson());
      const m = await page.evaluate(() => state.lessons[0].generatedMaterials[0]);
      expect(m.versions.length).toBe(1);
    });

    test('Lehrplan-Vorschlag, Inhaltsverzeichnis, Stoffverteilung', async ({ page }) => {
      await page.evaluate(() => openCurriculumModal('course_t1', 'comp'));
      await page.evaluate(() => cuSuggestCompetencies());
      await expect.poll(() => page.evaluate(() => courseCurriculum(state.courses[0]).comp.items.length), { timeout: 20000 }).toBe(2);
      await page.evaluate(() => { cuRunRead('toc', { pdfText: '--- Seite 2 ---\nUnit 1 Back to school .... 8\nSimple Present 10\nUnit 2 My week .... 30' }); });
      await expect.poll(() => page.evaluate(() => courseCurriculum(state.courses[0]).toc.items.length), { timeout: 20000 }).toBe(2);
      await page.evaluate(() => cuSuggestPlan());
      await expect.poll(() => page.evaluate(() => courseCurriculum(state.courses[0]).plan.items.length), { timeout: 20000 }).toBeGreaterThan(0);
    });

    test('Kurztest mit Förderhinweisen: Fassungen ohne Namen, einfache Sprache per KI', async ({ page }) => {
      await page.evaluate(() => {
        setStudentSupport('stu_1', { needs: [], m: { time: 25 }, note: '' });
        setStudentSupport('stu_2', { needs: [], m: { simple: true }, note: '' });
      });
      await start(page, 'test');
      await done(page);
      await expect.poll(() => page.evaluate(() => activeQuickTest.variants.filter(v => v.sp).length), { timeout: 10000 }).toBe(1);
      await page.evaluate(() => createMissingSupportVersions());
      await expect.poll(() => page.evaluate(() => activeQuickTest.variants.filter(v => v.sp).length), { timeout: 20000 }).toBe(2);
      const v = await page.evaluate(() => JSON.stringify(activeQuickTest.variants.filter(v => v.sp)));
      expect(v).not.toContain('Zebrowski');
      expect(v).not.toContain('stu_1');
      expect(v).not.toContain('Wolkenstein');
    });

    test('Fehler der KI: verständliche Meldung, Knopf wieder frei', async ({ page, context }) => {
      await context.unroute(/^https:\/\/generativelanguage\.googleapis\.com\//);
      await context.unroute(/^https:\/\/api\.anthropic\.com\//);
      await fakeAi(context, () => ({ status: 400 }));
      await start(page, 'worksheet');
      await expect(page.locator('#aiStatusBanner')).toContainText('❌', { timeout: 20000 });
      await expect(page.locator('#aiGenerateBtn')).toBeEnabled();
    });
  });
}
