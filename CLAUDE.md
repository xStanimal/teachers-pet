# Teacher’s Pet (früher NotenManager Pro)

Web-App für Lehrkräfte (Repo `teachers-pet`, interne Schlüssel heißen weiter `notenmanager_*` und bleiben so): Noten verwalten, Wochenplanung (Stundenplan, Unterrichtsstunden,
Material) und KI-generierte Arbeitsblätter. Reines HTML/CSS/JS ohne Build-Schritt,
Daten in `localStorage`, optionaler Cloud-Sync über Supabase. UI-Sprache: Deutsch.

## Aufbau

- `index.html` – Grundgerüst mit Navigation Heute | Kurse (`#gradesView`) | Material (`#plannerView`, Woche & KI) | Mehr (`#moreView`,
  alle Einstellungen), Kopfzeile `.tp-top`, Symbol-Sprite (`#i-…`), und allen Modals (`.modal-backdrop`). Kein CDN mehr: supabase-js liegt in `vendor/` und wird beim Start geladen,
  pdf.js und mammoth erst bei Bedarf (`ensurePdfJs`, `ensureMammoth` in app.js). Neue Version = Datei aus dem npm-Paket
  nach `vendor/` kopieren, Versionsnummer im Dateinamen, Lizenz daneben.
  Handler laufen über `onclick="…"`, Funktionen müssen also global bleiben (klassische Skripte, kein `type="module"`).
- `style.css` – oben die Farbpalette der App-Oberfläche (`--slate-*`, `--petrol-*`, `--blue-*` …, darauf `--bg`, `--primary` usw.):
  neue Oberflächen-Farben nur als Variable, nie als festen Wert; Arbeitsblätter, Grafiken und Druck haben eigene Farben (`--ws-*`).
  Layout, Notentabelle, Planer, A4-Editor (`.a4-sheet`, `.ws-block`),
  Druckregeln (`@page`, `@media print`), `.print-measure` zur Seitenschätzung.
- Die frühere große `app.js` ist auf sechs Dateien verteilt, geladen direkt nacheinander in dieser Reihenfolge:
  `app.js` (Datum, Verschlüsselung, Zustand, Speichern, Sync, Speicherplatz, Reiter) → `grades.js` (Notenrechner) →
  `planner.js` (Wochenplaner, Stunden-Dialog, Material-Upload, Mitarbeit) → `ai.js` (KI-Einstellungen, Assistent, Prompt,
  Claude/Gemini, `aiGenerate`, Grafik-Reparatur, `sanitizeAiHtml`) → `editor.js` (Arbeitsblatt-Editor, Gestaltung, Speichern an der Stunde) →
  `main.js` (Sync-Dialog, Sicherungen, Helfer wie `openModal`/`downloadBlob`, und **ganz am Ende der Start**: `loadLocalState(); renderAll(); …`).
  Funktionen dürfen sich gegenseitig aufrufen; Code, der schon beim Laden läuft (z. B. `const X = f()`), darf nur Funktionen aus
  derselben oder einer früher geladenen Datei nutzen. Was „vor app.js“ geladen wird, nutzt deren Funktionen erst zur Laufzeit.
- `datastore.js` – Datenformat (`STATE_SCHEMA_VERSION`, `migrateState`) und Zusammenführen beim Sync (`syncMerge3`,
  Sync-Basis in IndexedDB). Wird vor `privacy.js` geladen.
- `config.js` – fester Cloud-Server für alle Lehrkräfte (`TP_CLOUD { url, key }`, Publishable-Schlüssel ist öffentlich). Leer = wie früher
  URL/Schlüssel im Cloud-Dialog. Wird als erstes Skript nach supabase-js geladen.
- `feedback.js` – „Problem melden“ (Dialog mit Vorschau, letzte Fehler, App-Stand). Wird im Kopf nach `config.js` geladen, damit auch Startfehler auffallen.
- `account.js` – Konto & KI von Teacher’s Pet (Beta): Anmeldemaske (E-Mail + Passwort), Zugangscode als Gutschein, „Konto & Abo“,
  Daten-Passwort mit Wiederherstellungs-Code, KI über den eigenen Server mit Kontingent je Modell (Haiku/Sonnet). Wird vor `app.js` geladen.
- `supabase/` – `beta.sql` (Tabellen `tp_plans`, `tp_accounts`, `tp_codes`, `tp_schools`, `tp_ai_usage`, Funktionen `tp_quota`, `tp_my_quota`,
  `tp_check_code`, `tp_redeem_code`, `tp_make_codes`, `tp_set_plan`, Ansicht `tp_overview`, Tabelle `tp_key_backup`; mehrfach ausführbar) und `functions/ai/index.ts` (Edge Function „ai“ = KI-Proxy).
- `privacy.js` – Datenschutz: Schülernamen vor jedem KI-Aufruf durch Kürzel ersetzen, Hinweis-Dialog. Wird vor `app.js` geladen.
- `keywords.js` – Stichworte aus erkannten Textzeilen (`Stichworte.extract/payload/SYSTEM`), `bookpage.js` – Buchseiten auf dem Gerät auslesen (Dialog, Anhänge,
  Inhaltsverzeichnis). Werden nach `privacy.js` geladen. `ocr-worker.js`/`ocr-core.js` + `vendor/ocr/` = Texterkennung, erst bei Bedarf geladen.
- `classprofile.js` – Klassenprofil pro Kurs (Kurs-Dialog `openCourseModal`/`saveCourse`, Prompt-Text, Hinweise). Wird vor `app.js` geladen.
- `curriculum.js` – Lehrplan & Stoff pro Kurs (Behandelt, Lehrplan-Kompetenzen, Inhaltsverzeichnis, Stoffverteilung). Wird vor `app.js` geladen.
- `support.js` – Förderhinweise pro Schüler (nur lokal), Übersicht, Gruppen für Testfassungen. Wird vor `app.js` geladen.
- `schoolcal.js` – Schuljahr, Ferien und Feiertage je Bundesland, Dialog „Schuljahr & Ferien“, Schulwochen. Wird vor `app.js` geladen.
- `school.js` – Schule (Name, Logo im Blattkopf) und Fachschaftsvorlagen (Notenschlüssel, Klassenarbeiten je Jahrgang, Absprachen),
  Teilen per Datei. Wird vor `app.js` geladen.
- `examrules.js` – Klassenarbeitsvorgaben je Jahrgang (Regelwerk in Fachschaftsvorlage/Klassenprofil, Einlesen per Foto/PDF). Wird vor `app.js` geladen.
- `review.js` – Rückblick pro Klasse bzw. pro Schüler (Stunden, Themen, Leistungsnachweise, Notenverlauf, Druck). Wird vor `app.js` geladen.
- `today.js` – Navigation (`switchMainTab` → `tdApplyView`), Heute-Seite, Stundenzeiten, To-dos, schnelle Notiz, Mehr. Wird vor `app.js` geladen.
- `cockpit.js` – Stunden-Cockpit (Ansicht `lesson`): Plan/Material, Anwesenheit, mündliche Mitarbeit, Notizen, Folgestunde. Wird nach `today.js` geladen.
- `schedule.js` – Stundenplan als eigener Bereich (Ansicht `plan`, Nav „Plan“): Raster Stunden × Tage, Kurs per Antippen (`schPick`/`schChoose`
  → `schSetCell`, gleicher Kurs hintereinander = Doppelstunde „3./4. Std.“, trennen über `state.scheduleSettings.splits`), Zeiten & Pausen
  (`state.scheduleSettings { start, duration, gap, count, sat, merge, breaks[{ id, after, minutes }] }` → `schComputePeriods` → `state.periodTimes`),
  Zeit direkt in der Zeitspalte (`schSetTime`). `schLessonMinutes(key)` = Länge der Stunde; ganze Stunde planen nutzt sie (`lpDefaultMinutes`).
  `openTimetableModal` führt jetzt hierher. Wird nach `cockpit.js` geladen.
- `courses.js` – Bereich Kurse: Kursübersicht (Kacheln), Kursseite (Kopf, Chips, Kennzahlen, Klassenliste, Mitarbeit je Stunde), Seitenblatt.
  Wird nach `cockpit.js` geladen.
- `figures.js` – Grafik-Kern im Arbeitsblatt (Diagramm, Klima, Zeitstrahl, Schaubild,
  Koordinatensystem, Zahlenstrahl, Verbinden), Bearbeiten-Dialog. Wird vor `app.js` geladen.
- `figures-subjects.js` – Fachgrafiken: Karte, Strukturformel, Schaltplan, Skizzenbibliothek
  (`FIG_SKETCHES`), freie KI-Skizze. Wird nach `figures.js` geladen.
- `figures-scenes.js` – gezeichnete Szenen: Stadtplan mit berechneten Wegen (`town`), Raum mit Möbeln (`room`). Wird nach `figures-subjects.js` geladen.
- `figures-society.js` – Schaubilder für Geschichte/Politik: Verfassungen (`state`), Gesellschaftspyramide (`society`), Sitzverteilung (`parliament`).
  Wird nach `figures-scenes.js` geladen.
- `figures-sketches.js` – Skizzenbibliothek Teil 2 (`SK_LIBRARY` → `FIG_SKETCHES`): gezeichnete, beschriftbare Vorlagen für Bio, Physik, Chemie, Erdkunde, Grundschule.
- `figures-calc.js` – berechnete Grafiken: Strahlengang, Schalenmodell, Kreuzungsschema, Uhr, Brüche, Zahlenmauer, Punktefeld, Körper, Dreieck.
  Beide werden nach `figures-society.js`, vor `pictures.js` geladen.
- `pictures.js` – Bilder der Lehrkraft (Karikatur, Foto, Zeichnung aus PDF/Word/Foto ausschneiden, Grafik-Typ `picture`, eigener Speicher und
  verschlüsselter Abgleich). Wird nach `figures-society.js` geladen.
- `lessonplan.js` – Lehreransicht für „Komplette Stunde“/„Stundenphase“ (Verlaufsplan, Material, Druckpaket).
  Wird nach `main.js` geladen.
- `quicktest.js` – Kurztests (HÜ, Vokabel-/Grammatiktest): Buchseiten-Foto, Kontrollliste, Prüfungslayout, Varianten.
  Wird nach `lessonplan.js` geladen.
- `exam.js` – Klassenarbeiten (Typ `exam`): Optionen, Prompt, AFB, Erwartungshorizont, Prüfliste, Begleitblatt, Korrektur je Aufgabe mit Auswertung und Rückmeldebogen.
  Wird nach `quicktest.js` geladen.
- `materials.js` – Materialarten Vokabelliste, Merkkarten zum Ausschneiden, Tafelbild (eigene Prompts/Schemas, Darstellung im Editor, Druckbögen).
  Wird nach `exam.js` geladen.
- `versions.js` – Fassungen eines Arbeitsblatts (KI-Differenzierung: leichter, schwerer, einfache Sprache) als Reiter am Original.
  Wird nach `materials.js` geladen.
- `docx.js` – Word-Export als echte .docx im Drucklayout (eigenes Zip/OOXML, keine Bibliothek). Wird nach `versions.js` geladen.
- `drafts.js` – Entwürfe: ungespeichertes KI-Material automatisch sichern, „🕓 Zuletzt erstellt“. Wird nach `docx.js` geladen.
- `studio.js` – Erstellen in 3 Schritten und Editor-Rahmen (Kopf, Schalter, ⋯, Werkzeuge an der Aufgabe, Autospeichern). Wird nach `drafts.js` geladen.
- `library.js` – Material-Bibliothek (Liste mit Vorschau, Filter, Suche, Entwürfe). Wird als letztes geladen.
- `vendor/` – lokal statt CDN: `supabase-2.120.1.min.js` (MIT), nachgeladen bei Bedarf `pdf-3.11.174.min.js` + Worker (Apache-2.0),
  `mammoth-1.6.0.browser.min.js` (BSD-2), `mapdata.js` (Natural Earth, gemeinfrei, vereinfacht), `smiles-drawer.min.js` (MIT),
  `fonts/` Fredoka + Nunito + Caveat (Handschrift der Lösungen; variabel, nur Latin, OFL, aus @fontsource-variable). Lizenzen daneben.
- `tests/` – automatische Tests (Playwright, `npm test`, auf GitHub bei jedem PR über `.github/workflows/tests.yml`).
  Die App wird ohne Server aus den Dateien geladen (`tests/support/app.js`, Adresse `https://app.test`), KI und Cloud sind
  simuliert (`support/ai.js`, `support/cloud.js`), alles andere im Netz ist gesperrt. `package.json` gibt es nur für die Tests,
  die App selbst hat weiter keinen Build-Schritt.

## Navigation und Heute (today.js)

- Hauptbereiche `today | plan | grades | planner | more` über `switchMainTab(tab)` (app.js) → `tdApplyView` (Sichtbarkeit, `data-nav`-Knöpfe,
  Kopfzeile `#topKicker`/`#topTitle`, `body[data-view]`). Kurse = Übersicht/Kursseite (courses.js), Material = Bibliothek (library.js) mit Umschalter zur bisherigen Woche (`#mtWeek`).
  Ab 761 px Seitenleiste `.tp-nav` links (body `padding-left`), darunter Leiste unten mit Notiz-Knopf (`.tp-nav-note`). IDs `tabBtnGrades`/`tabBtnPlanner` bleiben.
- Design: Klassen `tp-*`, Farben `--cream-*`, `--ink-*`, `--fox-*`, `--mint-*` (oben in style.css), Überschriften/Knöpfe/Zahlen Fredoka, Text Nunito
  (nur App-Oberfläche; Blätter behalten Arial über `.a4-sheet`). Petrol = primär, Fuchs-Orange (`--fox-600`) nur für Erstellen/Notiz/Fehlt-Hinweise,
  höchstens ein Fuchs pro Ansicht. Knöpfe `.tp-btn` + `-white|-plain|-fox|-petrol|-glass`, Karten `.tp-card`.
- Stunden eines Tages `tdDayEntries(iso)`: angelegte Stunden + Stunden der Vorlage, die noch fehlen (virtuell, Schlüssel `tt:<ttId>:<iso>`, nicht an
  freien Tagen); `tdEnsureLesson` legt sie erst bei Bedarf an (`blankLesson`, planner.js). Uhrzeit aus dem Text der Stunde: `tdSlotRange`
  („2. Std.“, „3./4. Std.“, „08:00“) mit `periodTimes()` = `state.periodTimes [{ id, n, from, to }]` oder Standardraster `TD_DEFAULT_PERIODS`
  (Dialog `#periodTimesModal`, in Mehr und in der Stundenplan-Vorlage).
- Gezählt wird immer in Unterrichtsstunden (`tdSlotCount(slot)`, `tdCountHours(entries)`): drei Stunden am Stück sind ein Eintrag, zählen aber 3.
- Zustand je Stunde `tdLessonState`: `ok` (Thema + Material), `notopic`, `nomat`, `cancelled`. Material = `generatedMaterials` + `attachments` + `cloudLink`.
- Karten: große Stunde (jetzt mit Restzeit-Ring, sonst als Nächstes; „Stunde starten“ öffnet das Cockpit, `tdOpenLesson` → `openCockpit`), danach, Tagesweg,
  Zu erledigen, Nachbereiten (Stunden der letzten 7 Tage, vorbei, Status noch `planned`), Woche. Wochenende/Ferien/Feierabend: nächster Schultag,
  Kennzahlen der Woche, Korrekturen (`tdOpenCorrections`: Spalten mit `tasks` und fehlenden Noten). Alle 30 s neu gezeichnet, solange sichtbar.
- To-dos: eigene `state.todos [{ id, text, done, createdAt, doneAt }]`, automatische (Nachbereiten `nb:`, Korrektur `ex:`, Material/Planung `mat:`,
  Klassenprofil `cp:`) ausblenden über `state.todoDismissed { key: Datum }`; `nb:` abhaken = Stunde gehalten. Aufräumen nur beim Schreiben.
- Notiz `#quickNoteModal` (`openQuickNote`, Diktat per Web Speech, wenn vorhanden): hängt `🗒 HH:MM Text` an `lesson.content` der laufenden
  bzw. letzten Stunde oder wird ein To-do. Name für die Begrüßung nur lokal (`TD_UI_KEY` = `notenmanager_ui_v1`).
- Tests stellen die Uhr mit `page.clock.setFixedTime` (tests/heute.spec.js).

## Stunden-Cockpit (cockpit.js)

- Eigene Ansicht `#cockpitView` (`TD_VIEWS.lesson`, Navigation markiert Heute, Kopfzeile `.tp-top` ausgeblendet). `openCockpit(key)` nimmt
  Stunden-ID oder virtuellen Schlüssel `tt:…`, `ckLessonId` = offene Stunde, `renderCockpit` zeichnet alles neu, `ckRefresh` (aus `renderAll`
  und `saveLesson`) nur, wenn gerade kein Feld im Cockpit den Fokus hat. „⋯“ öffnet den alten Stunden-Dialog (`openLessonModal`).
- Plan-Band: Phasen aus einem gespeicherten Verlaufsplan (`generatedMaterials` mit `kind: 'lessonplan'`, laufende Phase aus der Uhrzeit), sonst
  Material als Kacheln; „Tafelbild zeigen“ öffnet das Tafelbild im Editor und startet `tbPresent(true)`.
- Daten an der Stunde: `absent { stuId: 'absent'|'late' }` (fehlt = alle da), `participation` wie bisher, `classLog` (Klassengeschehen,
  Zeilen „HH:MM Text“), `content` (Zur Stunde, „🗒 HH:MM Text“ wie die schnelle Notiz). Notiz mit erkanntem Vornamen (`ckDetectKid`) bzw.
  gewähltem Kind geht in `participation[stuId].note`. `classLog` und Kind-Notizen gehen nicht in Prompts.
- Mündliche Noten: `lesson.partToGrades = true` (gesetzt beim Bewerten im Cockpit oder im Dialog) → `olSyncGrades(courseId, stuIds)`
  schreibt je Kind den Schnitt aller solcher Stunden (`symbolToNumericGrade`) in die Spalte `ass_mdl_<kursId>` „Mitarbeit (aus den Stunden)“,
  Kategorie mündlich (`olOralCategory`), `auto: 'lessons'`. Feste id = auf allen Geräten dieselbe Spalte. Ältere Bewertungen ohne
  `partToGrades` zählen nicht automatisch (könnten schon als Einzelnote übernommen sein).
- Folgestunde: `ckNextLesson` (angelegt oder aus der Vorlage), Vorschlag `ckSuggestTopic` (Prüfung/Test bzw. nächstes noch nicht behandeltes Thema
  der Einheit aus Stoffverteilung + Inhaltsverzeichnis, sonst „… – Fortsetzung“), Übergabe = `lesson.handover`. „Folgestunde planen“ legt die
  Stunde an, setzt das Thema und öffnet den KI-Assistenten.

## Material, Erstellen, Editor (library.js, studio.js)

- `#plannerView` = `.mt-page` mit Umschalter Bibliothek/Woche (`mtSetMode('lib'|'week')`, `#mtRoot` bzw. `#mtWeek` = alter Wochenplaner).
  Bibliothek `renderLibrary` (aus `switchMainTab('planner')` und `renderAll`): `mtItems` = alle `generatedMaterials` aller Stunden, Filter
  `mtFilter { course, kind, q }` (nur im Speicher), Vorschau `mtThumbHtml` über `wdSheetCopy`, Entwürfe als eigene Reihe oben, Öffnen `mtOpen`.
- `#aiAssistantModal` ist Vollbild mit zwei Modi (`edSetMode('create'|'edit')`, Klassen `ed-create`/`ed-edit`). Erstellen: Schritt 1 Kacheln
  (`CR_KINDS`, `crPick(type)` setzt `#aiPresetType`), Schritt 2 Kurs/Stunde/Thema/Wunsch (`#crLessonSelect`, auch virtuelle `tt:`-Stunden, angelegt
  erst beim Erstellen über `edOnNewSession`), „Mehr Optionen“ (`#crMore`: Dauer, Denktiefe, Kontext, Prompt kopieren). Letzte Wahl je Kurs lokal
  unter `notenmanager_create_v1` (`crRemember`/`crApplyRemembered`). `openAiAssistantModal` ruft `crOnOpen`, alte IDs und Funktionen bleiben.
- Zur Stunde in Schritt 2 (`#crLessonBox`, `crRenderLessonBox`): Hinweis der Stunde davor (`handover`), Buch & Seiten (`lesson.bookInfo`, `crSetBookInfo`),
  Anhänge (`lesson.attachments`, `crAttachFiles` → `materialFileToAttachment` in planner.js: PDF/Word/Text; alles über `bpFilesToAttachments`, siehe Buchseiten).
  Ohne Stunde landet alles in `crLoose` (nur im Speicher, bis der Assistent neu geöffnet wird); `crOwn()` = Stunde + `crLoose`, in den Prompt über
  `crLoosePromptText`/`pcPromptText`. Wird vor dem Erstellen doch eine Stunde gewählt, übernimmt sie es (`crLooseToLesson`).
  Eine Stunde der Vorlage (`tt:`) wird erst beim Eintragen angelegt (`crEnsureLesson`). Beim Erstellen bekommt eine Stunde ohne Thema das Thema (`crTopicToLesson`).
- Editor-Kopf: Zurück (`edClose`), Titel/Speicherstand (`edSyncChrome`), Schalter Beispiele (`edSetExamples`, alle Aufgaben aller Fassungen) und
  Lösungen (`setSolutionsVisible`), Drucken, Word, ⋯ (`#edMore`: Speichern, Aussehen, die alten Werkzeugleisten, Neu). `edSyncSwitches` setzt
  einen Schalter nicht zurück, während er gerade umgelegt wird. Aussehen schlicht = `ws-plain` (`notenmanager_ws_plain`).
- Drucken-Menü `#edPrintMenu` (`edTogglePrint`, studio.js): Blätter (dieses / alle Fassungen bzw. Gruppen), Schüler- und/oder Lösungsblatt,
  beim Verlaufsplan Plan/Tafelbild/Material; Drucken bzw. „Als PDF speichern“ (Hinweis, dann Druckfenster) als ein Auftrag über `edBuildPrintBundle`
  → `printBundle()`, Word mit derselben Auswahl (`edPrintWord`, Lösungsblatt mit „– Lösung“ im Titel). Vor dem Druck `edAutoSaveToLesson`, unten der
  Speicherstand (`edSaveText`) bzw. „An Stunde speichern“. `printCurrentAiView` bleibt für alte Aufrufe.
- Schreiblinien entfernen: Löschtaste (`beforeinput` → `wsDeleteLineAtCaret`, editor.js) und „− Linie“ (`wsRemoveLine`, holt bei der letzten Linie die
  Musterlösung zurück in den Kasten). Gespeicherte Blätter enthalten ihre Kastenleiste: Änderungen daran auch in `wsUpdateBlockControls`.
- Werkzeuge an der angetippten Aufgabe: `#edTaskBar` (unten, sichtbar per `:has(:focus-within)`), `edCurBlock` aus `focusin`.
- Autospeichern: gehört das Material zu einer Stunde (`edSaveTarget`/`activeAiLessonId`), speichert `draftSaveInner` über `edAutoSaveToLesson`
  direkt an der Stunde (gleicher Eintrag über `wsSavedTo` bzw. `savedTo`, keine Doppelten), sonst bleibt es ein Entwurf.

## Woche und Stunde als Seitenblatt (planner.js)

- Woche (`#mtWeek`, `renderPlanner`): Kopf mit Wochenwahl (`#weekTitleBadge`), „Heute“ nur außerhalb der aktuellen Woche, Erstellen (`wkCreate`) und ⋯
  (`#wkMoreMenu`: Woche aus Stundenplan füllen, Stundenplan bearbeiten, Schuljahr & Ferien, Zuletzt erstellt). Kurse als Chips (`wkSetCourse`, Wert im
  versteckten `#plannerCourseFilter`), Suche hinter 🔍 (`#plannerTagFilter`). Stunden je Tag über `tdDayEntries` (Vorlage-Stunden gestrichelt `.virt`,
  angelegt erst beim Speichern: `wkOpenVirtual` → `openLessonModal(null, iso, { courseId, slot })`). Karte `wkCard` ohne Knöpfe, Statuspunkt aus `tdLessonState`.
  Handy: Tagesleiste `#wkDays`, nur `.wk-day.sel` sichtbar (`wkDaySel`). Samstag nur, wenn der Stundenplan ihn hat (`wkDayCount`).
- Stunde (`#lessonModal` = `.ls-sheet`, rechts bzw. am Handy von unten): Kopf `#lsMeta` (antippen öffnet Kurs/Datum/Stunde `#lsBasics`), Thema `#lesTopicInput`,
  Status-Umschalter (`lsSetStatus`, Wert im versteckten `#lesStatusInput`), „Stunde öffnen“ (`lsOpenCockpit`) und „Material erstellen“, Vorbereitung offen
  (Hinweis der Stunde davor, Buch & Seiten, Material/Anhänge als Kacheln in `#lesAttachmentsList`), Rest eingeklappt (`.ls-sec`, Vorschau über `lsSyncSummaries`).
  Verschieben/Löschen hinter ⋯ (`#lsMoreMenu`). Alle alten Feld-IDs und `saveLesson` bleiben.

## Lösungen im Antwortfeld (editor.js)

- Lücken tragen die Lösung als Text (`<span class="blank-inline">played</span>`), `wsPrepareAnswers` macht daraus `.ws-fill` (rote Handschrift
  Caveat, im Schülerblatt `visibility: hidden`, Lücke bleibt gleich lang). Ankreuzen: `.ws-mark` (Lösung = rotes ✗). Musterlösung zu Schreiblinien
  steht auf den Linien (`.ws-sol-lines` in `.writing-lines-wrap`, `--n` Linien). Blöcke, deren Lösung ganz in den Feldern steht, bekommen
  `ws-ans-in` (kein Lösungskasten darunter); `data-sol="off"` blendet eine Aufgabe einzeln aus. Für Prompts `wsStripAnswers`.
- Word: `.ws-fill` → rote Schrift 'Segoe Print' in der unterstrichenen Lücke, `.ws-mark` → ☒, Lösung auf Linien → `wdSolutionLines`.

## Kurse (courses.js)

- `#gradesView` enthält `#csRoot` (Übersicht bzw. Kursseite), `#csTableView` (volle Notentabelle = bisheriger Notenrechner, alle alten IDs)
  und das Seitenblatt `#csSheet`. Modus `csMode` = `home | course | table` (nur im Speicher); Navigation `csOpenHome`, `csOpenCourse(id)`
  (setzt `state.activeCourseId`), `csOpenTable`, gezeichnet von `renderCourses` (aus `switchMainTab('grades')` und `renderAll`). Nav-Knopf Kurse = Übersicht.
- Kursseite: Kopf mit nächster Stunde (`csNextEntry`, auch virtuelle Stunden der Vorlage) und Chips Stunden (Seitenblatt) · Stoff (`openCurriculumModal`) ·
  Material (Wochenplaner mit Kursfilter) · Klassenarbeiten (Seitenblatt: Korrektur je Spalte mit `tasks`, neue KA) · Rückblick. Kennzahlen Kursschnitt,
  offene Noten (`csOpenGrades`: Spalten bis heute ohne Wert, ohne `auto`), Fehlquote (Fehlstunden / Kinder × gehaltene Stunden).
- Klassenliste: Schnitt mündlich (`olOralCategory`) / schriftlich (`csWrittenCategory`) / gesamt, Fehlstunden aus `lesson.absent`, Punkte Förderhinweis
  (lila, nur lokal) und neue Notiz (`participation[].note` der letzten 14 Tage); sortierbar (`csSort`). Tipp aufs Kind = `csOpenKid` (Seitenblatt, Handy von unten).
- Notentabelle (Etappe 5): `#csTableView.gt-page`, Kopfleiste mit Kurswahl als Titel, „+ Spalte“, Menü ⋯ (`gtToggleMore`, `#gtMoreMenu`),
  Spaltenkopf antippen = bearbeiten. Spalte `ass_mdl_…` ist kein Eingabefeld, sondern Schnitt (`.gt-oral-val`, Tipp klappt Stunden auf). Aufgeklappte
  Stunden sind Eingabefelder (`gtSetLessonGrade` → `lesson.participation`, `partToGrades`, `olSyncGrades`), Kopf öffnet die Stunde (Cockpit);
  „+ Datum“ / Menü `gtAddOralDate(iso)` nimmt die Stunde des Tages oder legt sie an.
- Mitarbeit aus den Stunden: `csOralLessons` (gehaltene Stunden mit Bewertung/Notiz/Anwesenheit) als Tabelle aller einzelnen Stunden, ausklappbar auf der
  Kursseite (`csOralOpen`) und in der Notentabelle an der Spalte `ass_mdl_…` (`csOralColsOpen`, Hook in `renderGrades`). Stunden ohne `partToGrades` grau.
- Alles wird lokal gerechnet; nichts davon geht an die KI.

## Wichtige Funktionen (app.js bis main.js)

- Zustand: globales `state` (courses, timetable, lessons); `loadLocalState`,
  `saveLocalOnly`, `commitChange` (bündelt 300 ms, dann `flushLocalSave`: lokal speichern + Cloud-Push planen; beim Verlassen
  der Seite sofort), `renderAll`. Beispieldaten (`createDefaultData`) nur, wenn noch gar nichts gespeichert ist. Ein unlesbarer Stand
  wird nie überschrieben: Kopie unter `LOCAL_RESCUE_KEY`, sonst `localSaveLock` (Speichern gesperrt, Warnbalken).
- Krypto: `deriveAesKey`, `encryptStateObject`, `decryptStateObject`.
- Sync: `initSupabase`, `syncOnStartupOrResume` → `syncRun`, `pushStateToCloud` (prüft vorher `updated_at`), `syncUpload`,
  `submitUnlockKey`, `forcePushToCloud`/`forcePullFromCloud` (bewusst überschreiben, ohne Zusammenführen), `cloudLogin`/`cloudSignUp`/`cloudLogout`.
- Noten: `parseGradeValue`, `computeStudentResults`, `renderGrades`, `handleGradeInput`,
  Kurs-/Kategorie-/Leistungs-/Schüler-Modals (`saveCourse`, `saveAssessment`, …).
- Planer: `renderPlanner`, `applyTimetableToWeek`, `openLessonModal`, `saveLesson`,
  `handleMaterialUpload` (PDF/DOCX/Bild), Mitarbeit (`pushLessonParticipationToGrades`),
  Epochalnoten (`computeEpochalSuggestions`, `transferEpochalToGrades`).
- KI: `buildAiPromptPayload`, `geminiFetch`, `runAiGeneration`, `parseAiJson`,
  `sanitizeAiHtml`, `renderGeneratedSheetInEditor`, `estimateWorksheetPages`,
  `extractOwnPhotoText` (planner.js, nur eigenes Material).
- Arbeitsblatt-Editor: `addWorksheetBlock`, `toggleSolutionsView`, `setPointsVisible`,
  `recalcWorksheetPoints`, `saveWorksheetToLesson`, `exportWorksheetDoc`.
- Backup: `exportJSONBackup`, `importJSONBackup`, Snapshots, `exportCourseCSV`.
- Gemeinsame Bausteine (bitte nutzen statt neu schreiben): KI-Aufträge `aiPrepare()` (Schlüssel + Modell + Denktiefe),
  `aiTimeoutMs(model, kind)` (`AI_TIMEOUTS`), `aiErrorText(err)`, `aiFallbackNote(usedFallback)`; Fotos `photoAddFiles(list, input, max)` +
  `photoThumbsHtml(list, removeCall)`; Druckpaket `printBundle()` (lessonplan.js), Druck im eigenen Fenster `exPrintFrame` (exam.js);
  Download `downloadBlob(blob, name)` + `safeFileName(text)`.
- Eingabe-Raster: `gridKeyNav(event, selector)` (grades.js) = Pfeiltasten/Enter von Feld zu Feld (Notentabelle `.grade-input`
  mit `data-gkey="stuId|assId"`, Cockpit `.ck-val`); `renderGrades` behält Cursor und Bildlauf, Neuzeichnen nach Eingabe über `gradeCellChanged`.
- Meldungen: `showToast` zeigt reine Speicher-Bestätigungen („… gespeichert.“, `isSaveOnlyMessage`) nur als Häkchen (`flashSaved`: an
  `#syncStatusPill`, bei offenem Dialog `#savedFlash`), alles andere als Text unten Mitte. KI-Meldung `#aiStatusBanner` wird von `edSyncAiStatus`
  (studio.js) zum Chip `#aiStatusChip` verkleinert, ganzer Text auf Antippen; Fehler bleiben offen.
- Kopfleiste: Cloud-Anzeige `#syncStatusPill` (Wolke + Punkt), Blickschutz `#privacyToggleBtn` nur Symbol (`i-eye`/`i-eye-off`, `.tp-top-icon`).
- Beispiele aus: steht das Beispiel allein in seiner Zeile (p/li/tr ohne weitere Antwortfelder, `wsLineHasOtherAnswers`), wird die Zeile
  `ws-ex-line-hidden` statt einer leeren Lücke.
- Passwortmanager: `type="password"` nur für Anmelde-Passwörter (Cloud-Login, Anmeldemaske, Konto & Abo); Schlüssel/Master-Key sind `.secret-input` (Text mit `-webkit-text-security`),
  normale Felder bekommen `autocomplete="off"` (`noAutofill`, main.js).
- Grafik-Achsen: Nachkommastellen immer über `figStepDecimals(step)` (figures.js), nie aus `log10` raten.

## Supabase-Sync mit E2E-Verschlüsselung (nie brechen!)

- Tabelle `notenmanager_data` (`user_id`, `data`, `updated_at`), Upsert pro Nutzer.
- In der Cloud liegt **ausschließlich** ein verschlüsselter Umschlag
  `{ e2e: true, v: 1, updatedAt, salt, iv, ciphertext }`.
- AES-256-GCM, Schlüssel per PBKDF2 (SHA-256, 150 000 Iterationen) aus dem Master-Key;
  pro Push zufälliges Salt (16 B) und IV (12 B).
- Zusammenführen (datastore.js): Jedes Gerät merkt sich lokal in IndexedDB den Stand, mit dem es zuletzt mit der Cloud gleich war
  (Basis, nie in der Cloud). Hat sich die Cloud seitdem geändert (`updated_at` ≠ Basis), führt `syncMerge3(Basis, Gerät, Cloud)`
  zusammen: Objekte je Schlüssel, Listen mit `id` je Eintrag (neu = übernehmen, gelöscht und anderswo unverändert = löschen,
  gelöscht gegen geändert = Änderung bleibt), sonst gilt die Seite, die geändert hat, bei beiden der neuere Gesamtstand.
  Ohne Basis (erster Abgleich eines Geräts) wird vereinigt, unberührte Beispieldaten übernehmen einfach die Cloud.
  Neue Listen in `state` brauchen eindeutige `id`s an den Einträgen, sonst werden sie nur als Ganzes verglichen.
- Datenformat: `state.schemaVersion` (`STATE_SCHEMA_VERSION`). Formatänderung = Zahl hochzählen und in `migrateState` einen Schritt
  ergänzen; `migrateState` läuft beim Laden, Import, Wiederherstellen und Abholen aus der Cloud. Ein Stand aus einer neueren
  App-Fassung wird nie überschrieben (`stateIsFromNewerApp`, lokal `localSaveLock = 'newer'`, Cloud `syncBlockNewer`).
- Der Master-Key verlässt nie den Browser. Niemals Klartext-Schülerdaten an Supabase
  senden, Verschlüsselung abschwächen (Iterationen, Algorithmus, IV-Wiederverwendung)
  oder umgehen. Formatänderungen nur mit neuer Version `v`, alte bleiben entschlüsselbar.

## Beta-Zugang: Konto, Tarif, KI über den eigenen Server (account.js, supabase/)

- Fester Server: `tpCloudPreset()` aus `config.js`. `initSupabase` nimmt gespeicherte URL/Schlüssel, sonst den festen Server (auch für die
  Rückkehr über den Link aus der E-Mail, supabase-js liest die Anmeldung aus der Adresse). Neue Clients nur über `cloudConnect(url, key)`
  (setzt `cloudConn`). Gespeichert wird bei fester Anmeldung `url: ''`, damit ein Serverwechsel in `config.js` greift.
- Anmeldung (fester Server, eigene Maske `#tpAuthModal`, Schritte über `data-step` an `.tp-auth`, `tpAuthStep(step)`, Öffnen `tpOpenAuth`):
  E-Mail + Anmelde-Passwort (`tpLogin` → `signInWithPassword`), Konto erstellen (`tpSignUp`: Zugangscode Pflicht solange `TP_SIGNUP_NEEDS_CODE`,
  vorher `tp_check_code` (anon), dann `signUp`; vorhandene E-Mail = `identities: []`), Bestätigen (`tpConfirmSignup`, `verifyOtp` type `signup`
  oder Link), Passwort vergessen (`tpForgot` → `resetPasswordForEmail`, `tpResetPassword`: `verifyOtp` type `recovery` + `updateUser`; über den
  Link meldet supabase-js `PASSWORD_RECOVERY`, `tpWatchAuth` aus `cloudConnect`). Konten aus der Code-Zeit ohne Passwort nehmen „Passwort vergessen?“.
  Danach `tpAfterSignIn` → `cloudSignedIn` → `tpRedeemPending` (Zugangscode als Gutschein einlösen, bis zur Bestätigung per Link in
  `TP_PENDING_CODE_KEY`) → Abgleich. Beim allerersten Start öffnet `tpMaybeWelcome` die Maske einmal (`TP_AUTH_SEEN_KEY`).
- Anmelde-Passwort (Supabase Auth, `type=password`) und Daten-Passwort (Master-Key, `.secret-input`, nie ans Netz) bleiben getrennt. Ohne
  Daten-Passwort: liegen Daten in der Cloud, fragt der Abgleich (`#unlockModal`), sonst `tpAskMasterKey` → Schritt `key` → `cloudSetMasterKey`
  (zweimal, mind. 8 Zeichen), danach automatisch der Wiederherstellungs-Code.
- Wiederherstellungs-Code (`tpRescueCreate`): 20 Zeichen aus `TP_RESCUE_ALPHABET` (100 Bit). Tabelle `tp_key_backup` (eigene Zeile, RLS) hält
  nur `encryptStateObject({ k: Daten-Passwort }, Code)`; der Code wird nie gespeichert. Schritt `rescue` mit Drucken (Notfallblatt), Datei, Kopieren.
  Im Entsperren-Dialog „Daten-Passwort vergessen?“ (`tpRescueUnlock`): entschlüsselt die Sicherung, prüft gegen die Cloud-Daten und trägt das
  Passwort ein (und zeigt es). Ein neuer Code ersetzt den alten.
- „Konto & Abo“ (`#tpAccountModal`, `tpOpenAccount`, Kachel in Mehr, Pille `#tpPlanPill` oben neben der Cloud, `tpRenderPill`): Tarif,
  Kontingent je Modell als Balken (`tpRenderAccount`), Code einlösen (`tpAccRedeem` → `tpRedeemCode(code, { show })`), Wiederherstellungs-Code,
  Anmelde-Passwort ändern, Abmelden. Im Cloud-Dialog steht am festen Server nur „Anmelden oder Konto erstellen“; eigener Server bleibt (`tpPasswordMode`).
- KI: Modell `tp-included` (`TP_AI_MODEL`, Anbieter `tp`), Standard ohne eigene Schlüssel, wenn `tpAiOffered()`; dann liegen Modellwahl und
  Schlüsselfelder eingeklappt unter „Eigenen KI-Schlüssel verwenden“ (`aiSettingsOwnKeyUI`). Gleicher Auftrag wie an Claude (`aiIsClaude`),
  `claudeStream` schickt ihn mit Anmelde-Token an `/functions/v1/ai` als `{ job, want, body }`. `job` = `draftSession.job` (`tpAiJobId`, bleibt beim Autospeichern gleich, anders als `draftSession.id`):
  ein Material zählt einmal, auch mit Grafik-Nachbesserung und Material zum Verlaufsplan. `want: 'sonnet'` bei anspruchsvollen Aufträgen
  (`TP_SONNET_TYPES`: Klassenarbeit, ganze Stunde, Stundenphase, dazu Oberstufentests über 20 Minuten; `tpTypeNeedsSonnet`, `tpWantSonnet`), sonst Standardmodell des Tarifs. Kontingent je Modell:
  `tpFetchUsage` (`{ action: 'status' }` → `{ plan, planLabel, model, period, admin, haiku{used,limit}, sonnet{used,limit} }`) bzw. Kopfzeilen
  `x-tp-used/-limit/-model/-fallback`, Anzeige `tpUsageText` in `#tpQuotaLine`/`#aiTpQuota`, in Schritt 2 `#crTpModel` (`tpRenderCreateModel`).
  `tpUsageStamp` verhindert, dass eine ältere Abfrage einen neueren Stand überschreibt.
- Server (`supabase/functions/ai/index.ts`, Deno, eine Datei ohne Importe): prüft Anmeldung (`/auth/v1/user`), `tp_quota` (Woche ab Montag
  bzw. Monat, deutsche Zeit; gezählt werden Aufträge mit mindestens einem erfolgreichen Aufruf, je Modell `tier`), Tageslimit `MAX_CALLS_PER_DAY`,
  wählt das Modell per `chooseTier` (begonnenes Material bleibt beim Modell; Sonnet aufgebraucht/nicht im Tarif → Haiku mit `x-tp-fallback`,
  nie Haiku → Sonnet), begrenzt `max_tokens` (32000) und Denktiefe (höchstens hoch), lässt nur bekannte Felder durch
  (`cleanBody`), reicht den SSE-Strom durch und schreibt Tokens in `tp_ai_usage`. Anbieter per Secret `AI_PROVIDER`: `bedrock` (Standard, bedrock-runtime
  `…/model/{id}/invoke-with-response-stream` in `AI_REGION` (Standard `eu-central-1` Frankfurt), EU-Profile `eu.anthropic.claude-haiku-4-5-20251001-v1:0` und
  `eu.anthropic.claude-sonnet-4-6`, Schlüssel als `Authorization: Bearer`, Auftrag ohne `model`/`stream` mit `anthropic_version: bedrock-2023-05-31`,
  Sonnet 4.6 mit Denk-Richtwert `THINKING_BUDGET` je Denktiefe (`budget_tokens`, sonst verbraucht das Denken die ganze Antwortlänge), Haiku 4.5 ohne `effort`; der binäre AWS-Ereignisstrom wird in `eventStreamToSse` zu SSE wie bei Claude),
  `bedrock-mantle` (`bedrock-mantle.{AI_REGION}.api.aws/anthropic/v1/messages`, EU nur `eu-west-1`/`eu-north-1`, IDs ohne Präfix; für Stans neues
  AWS-Konto gesperrt) oder `anthropic`. 5.5er-Modelle per Secret `MODEL_HAIKU`/`MODEL_SONNET`, sobald AWS sie freigibt; kein `fallbacks` bei Bedrock.
  Fehler des Anbieters nie als 401/403 weitergeben (die App hielte sonst die Anmeldung für ungültig); Überlastung als 529 (App wiederholt).
- Tarife `tp_plans` (`model` = Standardmodell, `haiku_quota`/`sonnet_quota` je Zeitraum, 0 = nicht enthalten; `none`, `beta_haiku`,
  `beta_sonnet`, `free`, `plus`, `pro`, `school`, Werte außer Beta vorläufig), Konto `tp_accounts` (neues Konto per Trigger im Tarif `none`,
  eigene Kontingente überschreiben den Tarif, `is_admin` = ohne Limit, `access_code`, `school_id` vorbereitet), Zugangscodes `tp_codes`
  (`tp_make_codes(plan, anzahl, max_uses)` im SQL-Editor). Lehrkräfte lesen nur ihr eigenes Konto; schreiben dürfen nur `tp_redeem_code`,
  der Service-Schlüssel bzw. der SQL-Editor (`tp_set_plan`).
- Gewichtung: ganze Stundenplanung zählt 3, Stundenphase 2 Materialien (`JOB_UNITS` im Server, `TP_JOB_UNITS` in account.js, App schickt `kind`
  über `tpAiJobKind`, Spalte `tp_ai_usage.units`, `tp_quota` summiert je Auftrag `max(units)`). Ein neuer Auftrag braucht so viele freie Materialien.
- Grenze Supabase Free: eine Edge Function darf höchstens 150 s laufen (Pro: 400 s). Der Server bricht vorher selbst ab (`deadlineStream`,
  `MAX_STREAM_SECONDS`, Standard 140) und schickt einen Fehler `tp_timeout`. Die Grenze gilt je Worker ab dessen Start, und ein Worker bedient oft mehrere
  Anfragen nacheinander (erst Kontingent-Abfrage, dann KI-Auftrag): `streamLimitMs` zieht die schon verbrauchte Zeit ab (`WORKER_WALL_SECONDS`, Free 150, Pro 400); die App meldet einen Strom ohne `stop_reason` als Abbruch statt
  „kein gültiges JSON“. Material zum Verlaufsplan läuft deshalb mit höchstens mittlerer Denktiefe (`lpMaterialEffort`).
- Tests: `tests/ki-server.spec.js` (Funktion allein), `tests/beta-zugang.spec.js` (App + echte Funktion, Datenbank/Bedrock simuliert, `tests/support/beta.js`).

## Problem melden (feedback.js)

- `openFeedback(kind)` (`bug|material|idea`): Kachel in Mehr → Hilfe, ⋯ im Editor, unter `#crError`, Anmeldemaske. Gesendet wird per `tp_send_report` in
  `tp_reports` (beta.sql), NICHT verschlüsselt. Vorschau und Versand kommen beide aus `fbPayload()`: nie etwas senden, das dort nicht steht.
- Nie mitschicken: Noten, Schülerlisten, Kursnamen, Notizen. Materialtext nur mit Haken (bei jedem Öffnen wieder aus). Namen aus den Kurslisten → `[Name]`.
- Fehler sammeln `window.onerror`/`unhandledrejection` und `aiErrorText` über `fbLogError` (nur `sessionStorage`); `fbCleanError` entfernt alles in
  Anführungszeichen, weil Fehlermeldungen Inhalte zitieren können. App-Stand = `document.lastModified` (Zeit der Veröffentlichung), keine Pflege von Hand.
- Ohne Anmeldung am festen Server oder bei Fehlern: „Text kopieren“. Tests: `tests/problem-melden.spec.js`.

## Datenschutz (privacy.js, nie brechen!)

- Noten, Schülerlisten (`course.students`), Mitarbeit und Förderhinweise kommen nie in einen Prompt.
- Förderhinweise liegen nur lokal unter `SUPPORT_KEY` (`notenmanager_support_v1`), nie im `state` (also nicht im Cloud-Sync,
  nicht in Snapshots). JSON-Backup: Feld `supportLocal`, `importJSONBackup` löst es heraus, bevor der Rest in den `state` geht.
- `aiGenerate` filtert jeden Nutzertext mit `privacyPrepareRequest`: Vor- und Nachnamen aller Schülerinnen und Schüler
  (alle Kurse) werden zu `[S1]`, `[S2]` …, die Antwort bekommt die Namen lokal zurück (`privacyRestore`, bei JSON escaped).
  Nachname allein nach Artikel/Begleiter („der Bauer“, „zum Beispiel“) bleibt stehen. Auch „Prompt kopieren“ filtert.
- Die Systemanweisung wird nicht gefiltert (fester App-Text). Deshalb nie Nutzerdaten in `system` schreiben, immer in `userText`.
- Vor dem ersten KI-Aufruf muss der Hinweis (`#privacyModal`) einmal bestätigt sein (`PRIVACY_ACK_KEY`, `ensurePrivacyAck`).
- Bilder (eigene Fotos, Lehrplan, Vorgaben) kann die App nicht anonymisieren, der Hinweis sagt das.

## Buchseiten auf dem Gerät (bookpage.js, keywords.js, nie brechen!)

- Foto und Seitentext einer Buchseite gehen NIE an die KI (Schulbuchverlage erlauben das nicht) und werden nach dem Lesen verworfen. An die KI geht genau
  `bpPayload()`, das der Dialog anzeigt: gewählte Begriffe, Formeln, Beschriftungen, Arbeitsformen, Überschriften (wörtlich im Buch, deshalb standardmäßig aus).
- Erkennung: PP-OCRv6 tiny über ONNX Runtime Web (1 Thread, im Worker, Rückfall auf der Seite), Modelle im Cache-Speicher `BP_CACHE` (neue Modelle = Nummer
  hochzählen), nach dem Schließen wird der Speicher freigegeben (`bpEndEngine`). Modelle als ArrayBuffer übergeben (`.buffer`), sonst fehlt SharedArrayBuffer.
- Dialog `#bookPageModal` (`bpOpen`): `mode: 'lesson'` → Thema, Fachbegriffe, Regeln als Anhang (`bpFilesToAttachments`, Thema nur in ein leeres Feld), `mode: 'list'` →
  Kontrollliste. Vokabelpaare kommen ohne KI in die Liste; angehakte gehen erst beim Erstellen mit. Allgemeiner Anhang fragt zuerst (`choose`), ob Buchseite
  oder eigenes Material; nur eigenes geht als Foto an die KI (`bpOwn`).
- PDF, Word, Textdatei als Anhang: Der Dialog fragt zuerst (`choose`): „Eigenes Material“ → ganzer Text wie bisher (`materialFileToAttachment`), „Aus Schulbuch oder Verlag“
  → `bpDocPages` liest auf dem Gerät (PDF-Text mit Lage, Word/Text über `bpTextLines`, gescannte Seiten per Texterkennung), danach wie eine Buchseite nur Stichworte.
  Höchstens `BP_MAX_DOC_PAGES` Seiten je PDF, sonst Schritt `pages`. Neue Wege, Dateien anzuhängen, immer über `bpFilesToAttachments`.
- Inhaltsverzeichnis: `bpReadToc`/`bpTocUnits` ohne KI. Lehrplan und Klassenarbeitsvorgaben (amtlich bzw. schulintern) liest weiter die KI.
- Die App versteht keine Bilder, nur Text („Was ist abgebildet?“). Fremdsprachen gezielt bisher nur Englisch (`PATTERNS`, `EN_COMMON`). Tests: `tests/buchseite.spec.js`.

## Klassenprofil (classprofile.js)

- `course.profile`: `state` (Kürzel aus `CP_STATES`), `schoolType`, `grade`, `subject`, `courseType`, `bilingual`, `textbook`,
  `gradeKey`/`gradeKeyCustom` (Schlüssel aus `QT_SCHEMES`), `exams { perTerm, minutes }`, `learning`, `templateId` (Fachschaftsvorlage), `updatedAt`.
  Immer über `courseProfile(course)` lesen (normalisiert, alte Kurse ohne Profil gehen).
- Pflicht für „vollständig“: Bundesland, Schulform, Jahrgang, Fach (`CP_REQUIRED`). Fehlt etwas: Hinweis im Notenrechner
  (`#courseProfileBanner`) und im KI-Assistenten (`#aiCourseProfileLine`). Beim ersten Öffnen raten aus dem Kursnamen
  (`cpGuessFromName`) und Bundesland/Schulform/Bewertung aus dem zuletzt bearbeiteten Profil übernehmen.
- `courseProfilePromptText(course, type)` steht in jedem Prompt direkt nach dem Kursnamen (KLASSENPROFIL + LEHRPLANBEZUG,
  bei Klassenarbeit auch Notenschlüssel und Dauer). Fach fürs Blatt-Design: `detectCourseSubject` bzw. `data-subject-hint` am Blattkopf.
- „Anteil schriftlich“ schreibt die Gewichte der beiden Kategorien schriftlich/mündlich, nur wenn der Kurs genau diese zwei hat.

## Förderhinweise (support.js)

- Pro Schüler-ID: `needs` (`SP_NEEDS`), Maßnahmen `m` (`time` in %, `aids`, Blatt-Flags `SP_SHEET_FLAGS`: font, space, simple, easier,
  noSpelling; Organisatorisches `SP_ORG_FLAGS`: readAloud, room, breaks), `note`, `until` (abgelaufen = bei Tests ignoriert).
  Immer über `studentSupport(id)` lesen, über `setStudentSupport` schreiben; Löschen von Schüler/Kurs räumt mit `removeStudentSupport` auf.
- Eingabe im Schüler-Dialog (`renderStudentSupportForm`/`readStudentSupportForm`), Übersicht `#supportModal` (`openSupportOverview`),
  🧩 am Namen im Notenrechner (`studentSupportBadge`).
- `courseSupportGroups(course)` fasst Kinder mit gleichen Blatt-Maßnahmen zu einer Fassung zusammen (`spSheetKey`).
- Kurztest (quicktest.js): Nach dem Erzeugen legt `createSupportVersions({ auto: true })` die Fassungen ohne KI an (Kopie von Gruppe A,
  `applySupportToHtml`: Zeit, Hilfsmittel-Zeile `.qt-aids`, Bewertungshinweis `.ws-sp-note` nur im Lösungsblatt; Klassen `ws-nta-font`/
  `ws-nta-space` setzt `qtApplyVariantClasses`). Einfache Sprache/leichtere Fassung per KI (`createSupportAiVersion`), der feste Auftrag steht
  in der Systemanweisung (sonst könnte der Namensfilter Wörter ersetzen). Fassungen tragen nur `sp` + `baseSig`, nie Namen oder IDs;
  wer welche Fassung bekommt, rechnet `renderQuickTestSupportInfo` lokal aus. Geänderte Gruppe A → „🔄 Fassungen aktualisieren“.

## Lehrplan & Stoff (curriculum.js)

- `course.curriculum` (immer über `courseCurriculum(course)` lesen): `comp { source, origin: upload|ai|manual, items[{ area, text, on }] }`,
  `toc { source, items[{ unit, title, topics, pages }] }`, `plan { from, to, items[{ kind: unit|exam|test, title, from, to }] }`.
- Dialog `#curriculumModal` mit Reitern Behandelt / Lehrplan / Lehrwerk / Stoffverteilung. „Behandelt“ = vergangene, nicht ausgefallene
  Stunden des Kurses (`cuCoveredLessons`), nichts Eigenes gespeichert.
- Auslesen per Foto (bis 4, nur im Speicher) oder PDF-Text (Seitenbereich, max. 40 Seiten): Lehrplan per KI (`CU_COMP_SCHEMA`), Inhaltsverzeichnis ohne KI (`cuReadTocLocal`);
  Ergebnisse werden angehängt, Doppeltes fällt weg. KI-Vorschlag ohne Vorlage bleibt `origin: 'ai'` und wird im Prompt als ungeprüft markiert.
- Stoffverteilung: „Gleichmäßig verteilen“ (ohne KI) oder KI-Vorschlag (`CU_PLAN_SCHEMA`); Leiste `#plannerStoffBar` im Wochenplaner.
  Wochen zählen über `cuWeeks(from, to, course)` = Schulwochen aus schoolcal.js (ohne Bundesland: Kalenderwochen). Halbjahr aus
  `course.term` über `scTermRange` (echte Grenzen des Landes), sonst geraten (1. Hj. ab 1.9., 2. Hj. ab 1.2.).
- `curriculumPromptText(course, type, { examSince })` steht vor „BISHERIGE STUNDEN“. Klassenarbeit: „Stoff seit“ aus `#aiExamSince`
  (Vorschlag: Tag nach der letzten Notenspalte in der Kategorie schriftlich, `cuDefaultExamSince`).

## Schuljahr, Ferien, Feiertage (schoolcal.js)

- Daten fest im Code: `SC_HOLIDAYS[Startjahr][Land]` (Ferien aus den KMK-ICS-Dateien, Daten inklusive, DTEND der ICS ist exklusiv!),
  `SC_SUMMER` (Sommerferien laut KMK-Regelung), Quelle in `SC_SOURCE`. Neues Schuljahr = Ferien von kmk.org nachtragen
  (curl ist dort gesperrt, WebFetch geht). Fehlen die Ferien eines Jahres, zeigt der Dialog einen Hinweis, Feiertage gehen trotzdem.
- Feiertage berechnet `scPublicHolidays(land, jahr)` (Ostern per `scEaster`), nur landesweite. Bewegliche Ferientage legt die Schule fest
  (`SC_MOVABLE_DAYS`), die trägt die Lehrkraft als eigene freie Tage ein.
- Einstellungen in `state.schoolCalendar` (`state` fest gewähltes Land oder leer = aus den Klassenprofilen, `extra[{ id, name, from, to }]`,
  `split{ Startjahr: Datum }` = eigener Halbjahreswechsel), lesen über `scConfig`, schreiben über `scSetConfig` (leert den Cache).
- Land eines Kurses: `scState(course)` = fest gewähltes Land, sonst Profil des Kurses, sonst häufigstes Land der Profile.
- `scDayInfo(iso, course)` → `{ kind: ferien|feiertag|eigen, name }` oder null (nur Mo–Fr). Wochenplaner markiert freie Tage
  (`.day-free`), „Woche füllen“ und `findNextCourseDate` überspringen sie.
- `scSchoolWeeks(from, to, course)` = Montage der Wochen mit mindestens 2 Unterrichtstagen im Zeitraum; Grundlage für Stoffverteilung,
  Leiste „Woche n von m“ und den KI-Vorschlag (bekommt Schulwochen + Ferienliste, Klassenarbeit nie in Ferien).

## Schule & Fachschaftsvorlagen (school.js)

- `state.school { name, logo, logoRatio, brand: tests|all|off }`, lesen über `schoolInfo()` (prüft das Logo: nur PNG/JPEG/WebP-Data-URL,
  max. `SCHOOL_LOGO_MAX_CHARS`). Upload wird per Canvas auf max. 480 × 160 px verkleinert. Name und Logo gehen nie an die KI.
- Blattkopf: `wsApplyBrand(sheet)` (aus `ensureWorksheetDecor` und `setQuickTestLayout`) setzt `.ws-brand-school` statt Teacher’s Pet,
  bei `brand: tests` nur für `ws-test` und Klassenarbeiten (`.a4-header-box[data-kind="exam"]`, gesetzt in `renderGeneratedSheetInEditor`).
  Das Logo kommt als CSS-Variable `--ws-school-logo` (`applySchoolBranding`, auch in `renderAll`), steht also nie im gespeicherten HTML;
  der Word-Export bettet es als Bild in der Größe des Druckkastens ein (docx.js `wdSchoolLogoPiece`, altes .doc: `wsSchoolLogoForDoc`).
- `state.fsTemplates[]`: `{ id, shareId, name, subject, gradeKey, gradeKeyCustom, exams[{ from, to, perTerm, minutes }], writtenShare, agreements }`,
  immer über `normalizeFsTemplate`. Verknüpfte Kurse (`profile.templateId`) bekommen die Werte per `fsApplyToCourse` kopiert (Notenschlüssel,
  Zeile für ihren Jahrgang, Gewichtung) – beim Speichern der Vorlage und beim Import. Im Kurs-Dialog sind diese Felder dann gesperrt (`cpFsApplyToForm`).
- Absprachen gehen über `fsPromptLine` ins KLASSENPROFIL (Nutzertext, wird gefiltert).
- Teilen: Datei `{ kind: 'teachers-pet-fachschaftsvorlage', v: 1, school, template }` ohne lokale `id`, nie Kurse oder Namen.
  Import mit gleicher `shareId` aktualisiert die Vorlage samt verknüpften Kursen; Schule wird nur übernommen, wenn noch keine eingetragen ist.

## Rückblick (review.js)

- Dialog `#reviewModal` (Knopf „📈 Rückblick“ im Notenrechner), Zustand `rvState { courseId, range: term|year|all|custom, from, to, view }`,
  `view` = `class` oder eine Schüler-ID. Zeitraum über `rvRange` (Halbjahr aus `cuGuessTermRange`, Schuljahr aus schoolcal.js).
- `rvData(course)` rechnet alles lokal: gehaltene/ausgefallene Stunden (nur Vergangenheit), Leistungsnachweise im Zeitraum (ohne Datum zählen mit),
  Gesamtnoten per `computeStudentResults` auf einer Kurskopie nur mit diesen Leistungen, Tendenz (erste gegen zweite Hälfte), Mitarbeit,
  Einheiten aus der Stoffverteilung. Nichts davon geht an die KI; Förderhinweise stehen nur in der Schüleransicht und nie im Druck (`.no-print`).
- Diagramme als SVG (`rvSvg`, nur `createElementNS`/`textContent`), Breite = echte Breite des Kastens (deshalb erst `openModal`, dann rendern).
  Farben: eine Reihe `RV_COLOR_MAIN`, Vergleich Klassenschnitt `RV_COLOR_CLASS`; Werte per Tooltip (`rvBindTip`) und immer auch als Tabelle.
- Drucken: `printReview` → `rvPrintLayout(true)` zeichnet die Diagramme in Satzbreite 186 mm neu und setzt `body.rv-print`
  (nur `#reviewModal` sichtbar), nach `afterprint` zurück. Blickschutz kürzt Namen wie im Notenrechner (`formatDisplayName`).

## KI (Claude und Gemini)

- Zwei Anbieter, gewählt über das Modell in `AI_MODEL_OPTIONS` (`provider`). Alle Aufrufe laufen über
  `aiGenerate` (Schema, Denktiefe, Bild), darunter `claudeGenerate`/`claudeStream` bzw. `geminiGenerate`.
- Claude: `api.anthropic.com/v1/messages`, gestreamt, Header `x-api-key`, `anthropic-version`,
  `anthropic-dangerous-direct-browser-access` (eigener Schlüssel der Lehrkraft, direkt aus dem Browser).
  Standard `claude-sonnet-5-5`; Denktiefe = `output_config.effort`, Denken adaptiv (kein `thinking`-Feld),
  JSON per `output_config.format` (`claudeJsonSchema` setzt `additionalProperties:false`), `fallbacks: 'default'`.
- Gemini: `generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, Key im Header
  (nicht in der URL). Standard ohne Claude-Schlüssel: `gemini-4-hydrogen` (`AI_DEFAULT_MODEL`).
- Schlüssel (`apiKey`, `anthropicKey`) nur lokal in `localStorage` (`AI_CONFIG_KEY`), nie in den Cloud-Sync.
- Denktiefe pro Auftrag im Assistenten; Hinweis „hoch empfohlen“ über `aiHighThinkingReasons`
  (`AI_HIGH_THINKING_TYPES`, `AI_HIGH_THINKING_SUBJECTS`).
- Mindestprüfung (ai.js): Arbeitsblatt, Kurztest und Klassenarbeit laufen über `aiGenerateChecked(opts, goal)`. `aiThinProblem` = zu dünn (keine Aufgaben,
  Test ohne Punkte, unter der Hälfte von Zeit bzw. Mindestpunkten, Arbeitsblatt ab 20 Minuten mit nur einer Aufgabe außer Schreibaufgabe) → genau ein zweiter
  Versuch mit derselben Auftrags-ID (zählt im Kontingent nicht doppelt); sonst bleibt das bessere Ergebnis mit Hinweis `thinNote`.
- Arbeitsblätter kommen als JSON (`AI_WORKSHEET_SCHEMA`); KI-HTML immer via `sanitizeAiHtml`.

## Grafiken (figures.js)

- Die KI liefert pro Aufgabe optional `figure: { kind, size, caption, specJson }`, nie SVG.
  Die App zeichnet daraus SVG (nur `createElementNS` + `textContent`, kein innerHTML mit KI-Daten).
- Typen in `FIGURE_KINDS`; Prompt-Beschreibung in `FIGURE_PROMPT_PARTS` (Schema-Enum
  `AI_FIGURE_SCHEMA` liest die Typen automatisch) – bei neuem Typ Renderer + Beschreibung pflegen.
- Große Daten nachladen: Renderer werfen `figNeedAsset(kind)`; vor dem Zeichnen eines KI-Blatts
  `ensureFigureAssets`, damit die Seitenschätzung stimmt.
- `freesketch` (KI-SVG) wird nie übernommen, sondern per Allowlist neu aufgebaut
  (`renderFreeSketchFigure`, keine href/style/url()/Skripte) und als „bitte prüfen“ markiert.
- Nach dem Generieren bessert `repairProblemFigures` fehlerhafte/überlappende Grafiken einmal
  per KI nach; „🔄 KI“ an jeder Grafik ruft `regenerateFigureWithAi`.
- Seitenschätzung simuliert Seitenumbrüche (`simulatePageBreaks`), weil Blöcke nicht trennbar sind.
- Daten liegen in `<figure class="ws-figure" data-figure="…">`; beim Laden gespeicherter Blätter
  wird mit `rerenderAllFigures` neu gezeichnet (gespeichertes SVG wird verworfen).
- Lückenbeschriftungen: `.fig-stu` (nur Schülerblatt), `.fig-sol` (nur Lösung).
- SVG-Breite 700 Einheiten = 186 mm; Größenstufen begrenzen die Höhe (`FIGURE_SIZES`).
- Farbe: `WS_SUBJECTS` (app.js) erkennt das Fach am Kursnamen und gibt Farbe + Kopfgrafik vor; `applyWorksheetTheme`
  setzt die `--ws-*`-Variablen inline am `#printArea` (hellere Töne per `wsMixColor`). Modus `subject` | `petrol` | `bw`
  (`WS_COLOR_MODE_KEY`, lokal gemerkt, Standard Fachfarbe); `.ws-color` am `#printArea` = farbig.
- Formeln nur über `compileMathExpr` (eigener Parser, kein eval).
- Karte mit Gradnetz: `grid: true|Gradabstand` (Gradzahlen am Rand, Äquator/Nullmeridian fett), `gridNames`, `gridNamesBlank`. Geografische
  Koordinaten laut Prompt immer über `map`, nie über `coordinates`.
- Schaubild passt immer auf die Breite: `diagramLeftRight` (Spalten nach Inhalt, sonst Schlangenlinie, dann kleinere Schrift), zu breite Ebenen bei
  `top-down` versetzt in mehreren Reihen (`via` = Knickpunkt der Pfeile). Pfeilbeschriftung ohne freien Platz wird Nummer am Pfeil + Liste darunter.
- CSS: Regeln `.ws-color … .fig-sN` füllen; Linien (`.fig-plot`, `.fig-line`) brauchen ihr `fill: none` deshalb auch im Farbblock.

## Gezeichnete Szenen (figures-scenes.js)

- Zeichnungen sind fester Code (`SA_PLACES`, `SA_FURNITURE`, `SA_WALL`, `SA_THINGS`, Stift `saPen`), die KI nennt nur Typ, Name und Lage. Neuer Baustein = ein
  Eintrag dort (der Prompt liest die Listen selbst), andere Namen in `SA_PLACE_ALIASES`/`SA_ROOM_ALIASES`. Farben nur über Klassen `sa-…` = Variablen `--sa-*`
  in style.css, je einmal grau und einmal unter `.ws-color`.
- Stadtplan: Häuserblöcke als Raster `rows`, dazwischen Straßen. Wege (`routes`, `show: text|line|solution`) und die Wegbeschreibung rechnet `townRoute` +
  `townDirections` (de, en, fr, es, it); die KI darf keine eigenen Wegbeschreibungen schreiben. Text steht als HTML unter dem SVG (`figRouteNotes`), ohne `.ws-fill`.
- Raum: Möbel in Reihenfolge, Gegenstände über `rel` + `of`. Unmögliches („unter dem Schrank“) kommt als `svg.dataset.figProblem` in `checkFigureLayout`
  und damit in die einmalige KI-Nachbesserung.
- Eigene Größenstufen je Typ über `FIGURE_KINDS[kind].sizes` (mm).

## Schaubilder Geschichte/Politik (figures-society.js)

- Inhalte sind möglichst geprüfte Vorlagen im Code, die KI nennt dann nur `template` und die Lücken (`blank`, `blankLinks`, wörtlich): `SO_STATES` (Organe mit Lage + Pfeile),
  `SO_SOCIETIES`, `SO_PARLIAMENTS` (echte Sitzzahlen, Quellen im Kommentar). Neue Vorlage = Eintrag dort, der Prompt liest die Listen selbst. Fakten vorher nachschlagen.
- Ohne passende Vorlage baut die KI ein Verfassungsschaubild selbst (`organs` mit `row`/`col`, `links`): `soOwnState` rechnet Größen und Wege der Pfeile
  (nie durch Kästen), `soOwnLabels` sucht Platz für die Pfeiltexte, sonst Nummer am Pfeil + Liste darunter.
- Hinweis „Inhalt von der KI, bitte prüfen“ (nicht im Druck): `normalizeAiFigure` setzt `ai: true`, `figIsOwnContent` = `diagram` oder state/society/parliament ohne
  Vorlage; „✓ Geprüft“ setzt `checked` an den Grafikdaten.
- `words: true` druckt unter state/society die Wortliste (`soWordList`, genau die geleerten Begriffe); die KI darf keine eigene in die Aufgabe schreiben,
  sonst entfernt `soTidyTask` sie. Leere Lücken in
  `diagram` (blank ohne label) melden `figProblem` und gehen damit in die einmalige Nachbesserung.
- Zeitabhängig und bei Änderungen nachzutragen: neue Bundestagswahl, Abgeordnetenzahlen (EU-Parlament, Bundestag), Zahl der EU-Staaten, Großbritannien (Zusammensetzung des Oberhauses; Wahlalter steht bewusst nicht im Bild).
- Sitzverteilung: Mehrheit, Bündnisse und Sitze aus Stimmen (Sainte-Laguë, `soSeatsFromVotes`) rechnet die App, die Ergebnisse stehen nur im Lösungsblatt.
- Eigene Schichten (`levels`) und erfundene Parteien sind erlaubt, Figuren kommen aus `SO_PEOPLE`. Vergleiche über `soKey` (mit Ziffern), nicht `saKey`.
- Einträge in `FIGURE_PROMPT_PARTS` dürfen Funktionen des Fachs sein (`getFigurePromptGuide(course)`): Der Teil fehlt in Mathe, Naturwissenschaften usw. (`SO_NOT_FOR`).

## Skizzen und berechnete Grafiken (figures-sketches.js, figures-calc.js)

- Skizze = fester Code auf 320 × 260 (`skPen`: `t` Röhre, `l` Linie, `f` Pfeil), Eintrag `{ label, for: [Fächer], box, draw, parts { schlüssel: [x, y, Name] } }`. Die KI nennt nur
  `template`, `labels[{ part, text, blank, mark }]`. `skPromptText` baut den Auftrag aus der Bibliothek, gefiltert nach Fach (`skSubjectKeys`: NaWi, Sachunterricht, Technik
  decken mehrere Bereiche ab, `null` = alles). Neue Vorlage = Eintrag dort, Anker einzeln ansehen, Fakten nachschlagen.
- Berechnete Typen: Die KI gibt nur die Angaben, die App rechnet (`caLens`, `caSnell`, `caShells`, `caCross`, `caTimeWords`, `caWall`/`caWallGiven`, `caSolveTriangle`).
  Ergebnisse nur in `.fig-sol`, Schreiblinien in `.fig-stu`. Unmögliche Angaben werfen einen Fehler oder setzen `svg.dataset.figProblem` (KI-Nachbesserung).
  Auftragstexte mit Fach und Jahrgang in `CA_PROMPTS`; jeder Typ in `FIGURE_KINDS` muss im Auftrag vorkommen (Test).
- Pflege: Pflichtausstattung am Fahrrad folgt der StVZO (Quelle ADFC, Stand 01.2027).
- `figPlainSpec` wandelt `<sup>`/`<sub>` der KI in Zeichen um und entfernt andere Tags. Haiku läuft auf dem eigenen Server ohne Denktiefe (`tpRunsWithoutThinking`), die App sagt das.

## Bilder der Lehrkraft (pictures.js)

- Das Bild geht NIE an die KI, nur Titel, Quelle, Beschreibung und Nummern als Text (`pcPromptText`, Kürzel B1, B2 … → `pcAliases`). Die KI antwortet mit
  `figure.kind: 'picture'`, `specJson {"bild":"B1","beschriften":bool}`; `pcSpecFromAi` (aus `normalizeAiFigure`) baut die Daten immer aus `state.pictures`,
  unbekannte Bilder fallen weg. Nicht verwendete Bilder der Stunde setzt `pcEnsureUsed` als Materialkasten nach oben. Keine KI-Nachbesserung, kein „🔄 KI“.
- Angaben `state.pictures [{ id, title, source, desc, dim, marks[{ label, pos[x %, y %] }], createdAt }]`, an der Stunde `lesson.pictures [{ id }]`.
  Bilddaten (JPEG, höchstens `PC_MAX_CHARS`) nur in IndexedDB `notenmanager_pictures_v1` (`pcMem`), nie im `state` und nie im gespeicherten HTML.
- Cloud: Tabelle `tp_pictures` (beta.sql), je Bild ein Umschlag wie beim Stand. `pcSync` läuft nur nach gelungenem Abgleich (`setSyncPill('synced')`), `up` merkt
  Konto + Daten-Passwort (neues Passwort = alle neu hochladen). Fehlt die Tabelle (eigener Server): `pcCloudMissing`, Bilder bleiben auf dem Gerät. JSON-Backup: `picturesLocal`.
- Dialog `#pictureModal` (`pcOpen('create'|'lesson'|'editor', id)`): Datei → Rahmen ziehen → Angaben und Nummern. PDF-Ausschnitte werden in hoher Auflösung neu gezeichnet.

## Druck: Arbeitsblätter auf A4

- Arbeitsblätter müssen sauber auf A4 drucken: `@page { size: A4; margin: 0 }` (so druckt der Browser
  keine Kopf-/Fußzeile mit Link und Datum), den Rand von 12 mm liefert `.a4-sheet` als Innenabstand mit
  `box-decoration-break: clone` (wiederholt sich auf jeder Seite). Im Druck nur `#aiAssistantModal` sichtbar,
  `.no-print` ausgeblendet.
- Kastenrahmen (`.ws-block`) nur im Editor (gestrichelt), im Druck, in `.print-measure` und im Word-Export ohne Rahmen.
- Gestaltung: Logo + „Teacher’s Pet“ im Kopf (`.ws-brand`, bei Tests ggf. Schullogo, siehe school.js), Fachgrafik im Kopf (`ensureWorksheetDecor`),
  Aufgabenkopf mit Nummernkreis, Typ-Symbol (`WS_TYPE_ICONS`) und Niveau-Sternen (`level`), Fuchs-Tipps und
  Lob-Fuchs (`.ws-fox`, Posen `icons/fox-*.png` aus Stans Grafik, `WS_FOX_POSES`, im Editor ✕ löschen, 🔄 Pose wechseln),
  Selbstcheck (`.ws-selfcheck`, an/aus wie Punkte), Schriftgröße `ws-fs-s|m|l|xl` (lokal gemerkt).
- Logo: `icons/logo-original.jpg` (Stans Logo mit Schriftzug), `logo-head.png`/`logo-64.png`/Favicons = Kopf ohne
  Schriftzug, `icon-192/512.png`/`apple-touch-icon.png` = ganzer Fuchs ohne Schriftzug. Petrol des Logos: #0c7f92.
  Favicon, Apple-Touch-Icon, Manifest und Manifest-Icons haben `?v=N`: bei jeder Icon-Änderung hochzählen (Browser-Cache).
- Vorgelöste Beispiele markiert die KI mit `.ws-ex`; Zuordnungen als Grafik `matching` (erstes Paar = Beispiel).
- Aufgabenblöcke nicht trennen (`break-inside: avoid`), Überschriften nicht allein am
  Seitenende, keine Leerseiten (`display:none` statt `visibility`).
- Satzbreite 186 mm (`.print-measure`) muss zu den Rändern passen; nach Änderungen
  am Editor oder CSS die Druckvorschau prüfen.
- Achtung: Die globale Regel `th, td { white-space: nowrap }` (Notentabelle) gilt überall. Tabellen im Blatt
  brauchen `white-space: normal`, sonst ragen sie über den Rand.

## Lehreransicht: Verlaufsplan (lessonplan.js)

- `full_lesson`/`lesson_phase` (`LP_TYPES`) erzeugen kein Schülerblatt, sondern einen Verlaufsplan (`AI_LESSON_PLAN_SCHEMA`,
  `lessonPlanSystemInstruction`). Wahl „Normale Stunde“ (schlicht) oder „Unterrichtsbesuch“ (ausführlich, Querformat).
- Danach je Material (M1, M2, …) ein eigener Aufruf mit dem normalen Arbeitsblatt-Prompt (`buildAiPromptPayload({ type, minutes, extra })`),
  gezeichnet im bestehenden Editor (`#printArea`), HTML in `activeLessonPlan.materials[].html`.
- Plan in `#planArea` (eigene Daten, `data-lp`-Felder schreiben bei Eingabe zurück), Reiter `#lpTabs`, Klassen `lp-active`/`lp-on-plan` am Modal.
- Prüfung nach dem Erzeugen: `lpPlanProblem` (zu wenig Minuten, doppelte Phasen, beim Unterrichtsbesuch fehlendes Schülerhandeln, fehlendes Tafelbild)
  → einmal automatisch neu planen (gleicher Auftrag, zählt nicht doppelt).
- Anführungszeichen: Jede KI-Antwort mit Schema bekommt `AI_JSON_QUOTE_RULE` (ai.js) an die Systemanweisung: nur »…«, nie ". Ein gerades "
  beendet bei strukturierter Ausgabe das Feld, das Modell schreibt dann im nächsten Feld weiter (Inhalte in falschen Spalten, Plan bricht ab).
- Drucken: Paket in `#lpBundle` + `body.lp-print-bundle`; Querformat über benannte Seite `@page lp-land`.
- Gespeichert als `generatedMaterials`-Eintrag mit `kind: 'lessonplan'` und `plan` (Material-HTML ohne SVG).
- Reflexionen (`lesson.reflection`) früherer Stunden zum selben Thema gehen in jeden KI-Kontext (`relatedReflections`).

## Kurztests (quicktest.js)

- Typ `test` im Assistenten läuft über `runQuickTestGeneration` (eigener Prompt `quickTestSystemInstruction`, Schema
  `AI_QUICKTEST_SCHEMA`): Prüfungsstil ohne Fuchs, Tipps, Beispiele, Niveau und Selbstcheck (Klasse `ws-test` am `#printArea`).
- Buchseiten-Foto: bis 4 Bilder (`qtPhotos`, nur im Speicher, nie gespeichert), gelesen auf dem Gerät (`readQuickTestPhotos` → `bpOpen({ mode: 'list' })`);
  nur eigene Blätter liest die KI als Bild (`readOwnQuickTestPhotos`). Die Lehrkraft prüft die Kontrollliste (`qtList`: Paare Vokabel/Begriff + Regeln/Merksätze/Formeln),
  nur angehakte Einträge gehen als „BESTÄTIGTE INHALTE“ in den Prompt. Liste wird an der Stunde gespeichert (`lesson.testLists`).
- Umfang über `qtTestProfile(course)`/`qtScopeRules`: Oberstufe (`erDefaults().upper`) über `QT_UPPER_SHORT_MAX` (20) Minuten wie eine kleine Klausur
  (Material, offene Aufgaben, AFB 30/40/30, Punkte nach Zeit), sonst kurz und schnell korrigierbar.
- Formeln oder Format „Rechnen“ → Denktiefe automatisch mindestens hoch (`qtNeedsHighThinking`).
- Kopf: zweite Zeile `.ws-test-meta` (Thema, Zeit, Gruppe). Punkte je Aufgabe als Kästchen, Summe über `recalcWorksheetPoints`.
- Notenschlüssel `.ws-gradekey` (nur Lösungsblatt), Schema in `data-scheme`/`data-custom`, Grenzen in Prozent (`QT_SCHEMES`,
  0–15: `QT_SCHEME_15`), Punkte auf halbe aufgerundet (`gradeKeyMinPoints`). „Als Notenspalte übernehmen“ speichert
  `assessment.gradeKey`, `parseGradeValue` nutzt dann die festen Grenzen statt linear.
- Varianten in `activeQuickTest.variants` (A, B, N = Nachschreiben, NTA-… = Nachteilsausgleich mit Klasse `ws-nta`, F1… = Förderfassungen
  aus support.js mit `sp`), Reiter `#qtTabs`,
  gespeichert als `generatedMaterials`-Eintrag mit `kind: 'quicktest'` und `variants`.
- Abbildungen beschriften (Foto zuschneiden, nummerieren) ist bewusst noch nicht drin.

## Klassenarbeitsvorgaben (examrules.js)

- Regeln `{ tasksMin, tasksMax, afb{I,II,III}|null, afbShow: auto|on|off, parts[], aids, approval, notes, source, origin }`, immer über
  `normalizeExamRules`. Liegen an `fsTemplate.exams[].rules` (Knopf 📋 je Zeile, `fsRulesOpen`) bzw. `course.profile.exams.rules`
  (`#cpExamRulesBox`, gesperrt, wenn die Vorlagenzeile Regeln hat; eigene bleiben in `erCourseOwnRules`). `fsApplyToCourse` kopiert sie.
- `courseExamRules(course)` = gültige Regeln (Vorlage vor Profil) plus Standardwerte (`erDefaults`: Sek I 4–7 Aufgaben, AFB 40/40/20 intern;
  ab Jg. 11 bzw. Grund-/Leistungskurs 2–4, 30/40/30 sichtbar), Genehmigungsgrenze Standard 33 %.
- `erPromptLines` hängt KLASSENARBEITSVORGABEN an `courseProfilePromptText(course, 'exam')` (Nutzertext). „Nur intern“ heißt: kein „AFB“ im Schülerblatt.
- Einlesen: Fotos (nur im Speicher) oder PDF-Text (`cuPdfText`) mit `ER_READ_SCHEMA`; `erApplyRead` füllt nur das Formular, gespeichert wird erst mit dem Dialog.

## Klassenarbeiten (exam.js)

- Läuft über die Kurztest-Werkzeuge: `isQuickTestType` gilt für `test` und `exam`, `activeQuickTest.type`, `qtMode()`, `qtSchema()`
  (`AI_EXAM_SCHEMA`), Klasse `ex-active` am Modal (Leiste „Klassenarbeit:“, Knöpfe `.ex-only`, `#exCheckPanel`). Gespeichert als
  `generatedMaterials`-Eintrag `kind: 'exam'` mit `variants` und `afbOn`.
- Optionen in `#aiExamOptions`: Stoff seit Datum mit abwählbaren Stunden (`cuExamExcluded`, `aiExamExcluded()` → `curriculumPromptText(…, { exclude })`),
  Zeile mit den Vorgaben, AFB sichtbar, vorgelöste Beispiele, Kompetenzliste, Bausteine für Fremdsprachen (`EX_MODULES`). Fotos/Kontrollliste wie beim Kurztest.
- Prompt `examSystemInstruction` + `examContextLines`. Je Aufgabe `afb`, `minutes`, `expectations[{text, points}]`, `competence`, `part`, `stoff`.
  `finishExamRender` schreibt `data-afb/-minutes/-part/-stoff/-competence` an `.ws-block`, AFB-Marke `.ws-afb` (sichtbar nur mit `.ws-afb-on` am
  `#printArea`), AFB/Minuten änderbar in der Kastenleiste (`.ex-ctl`), Erwartungshorizont `.ws-eh` (Teilpunkte in `td.eh-p`) im Lösungskasten,
  Hilfsmittel `.ex-aids`, Stoffliste `.ex-meta` (hidden).
- Prüfliste `examCheckItems`/`refreshExamCheck`: Zeit (Ziel 80–100 % der Arbeitszeit), Aufgabenzahl, AFB nach Punkten (±10 ok, ±15 gelb; bei Richtwert nie rot),
  Pflichtteile (`data-part` oder Wort im Aufgabenkopf), Stoffbezug, Teilpunkte = Aufgabenpunkte. `examPrintOk` fragt beim Schülerdruck mit roten Punkten nach.
- Begleitblatt `examCompanionHtml` (Druck per iframe `exPrintFrame`, Word als .docx über docx.js): Stoff, Aufgabenübersicht mit AFB/Zeit/Kompetenz, Prüfung, Erwartungshorizont, Notenschlüssel.
- „Als Notenspalte übernehmen“ ruft bei Klassenarbeiten `createExamAssessment`: Spalte in der Kategorie schriftlich, Gewicht 1, `tasks[{ n, title, max, afb }]`,
  `gradeKey`, `examMatId` (Verbindung zum gespeicherten Material).
- Korrektur `#examCorrectionModal` (`openExamCorrection(courseId, assId)`, ✍️ im Spaltenkopf bei Spalten mit `tasks`): Punkte je Aufgabe in
  `student.taskPoints[assId]` (Array, null = leer), Summe in `student.grades[assId]`, Note über `parseGradeValue` mit `gradeKey`. Löschen der Spalte räumt
  `taskPoints` mit auf. Reiter Auswertung (`exStats`: Notenspiegel, Schnitt, Lösungsquote je Aufgabe/AFB, Genehmigungshinweis ab `courseExamRules().approval`,
  Druck ohne Namen) und Rückmeldebögen (ein Blatt pro Kind, „klappt gut“ ab 80 %, „üben“ unter 50 % je Aufgabe). Druck per iframe, nichts davon geht an die KI.

## Vokabelliste, Merkkarten, Tafelbild (materials.js)

- Typen `vocab_list`, `rule_card`, `board` (`MAT_TYPES`) im Assistenten; `runAiGeneration` → `runMaterialGeneration`, Prompt über
  `buildAiPromptPayload` (ohne Punkte/Dauer) + `materialSystemInstruction(type)` + `materialContextLines(type)`, Schemas `AI_VOCAB_SCHEMA`,
  `AI_CARDS_SCHEMA`, `AI_BOARD_SCHEMA`. Alles liegt in `#printArea` und wird wie ein Arbeitsblatt gespeichert (`generatedMaterials` mit `kind: vocab|cards|board`).
- Modus: `matSetMode('cards'|'board'|null)` setzt `ws-cards-mode`/`ws-board-mode` am Blatt (Kopf und Namenszeile aus) und `mat-cards`/`mat-board`
  am Modal (eigene Leiste, Editor-Leiste nur noch `.ws-keep`). `ensureWorksheetDecor` ruft `matSyncMode` → nach jedem Laden erkannt am Inhalt.
- Vokabelliste: `.ws-vocab-block` mit `table.ws-vocab`, Spalten `word|phon|meaning|example` (+ `write` beim Abdecken), Optionen in `data-phon`,
  `data-example`, `data-cover` (`meaning`|`word`: abgedeckte Spalten rechts hinter der Knicklinie `.v-fold`), Spaltennamen in `data-l-*`.
  Immer `vocabRead` → ändern → `vocabRender`. Kurztest-Kontrollliste → „📒 Lernliste daraus“ (`vocabFromQuickTestList`, ohne KI);
  „✨ Ergänzen“ (`vocabAiComplete`) füllt nur leere Lautschrift-/Beispielfelder; „📝 Test daraus“ (`vocabToTest`) setzt `qtList`.
  Foto/Kontrollliste des Kurztests gibt es auch bei `vocab_list` und `rule_card` (`MAT_PHOTO_TYPES`, `qtPurposeName`).
- Merkkarten: `.mk-card` (93 × 136 mm bzw. ½ Seite über `#wsBlocksContainer[data-mk-size]`), `mkFit` verkleinert die Schrift bis 72 %,
  sonst Warnung `.mk-overflow`. Druck `mkPrint` → `matPrintSheets` (Druckpaket `#lpBundle`), jede Karte `mkCopies()`-mal mit Schnittlinien.
- Tafelbild: `.tb-wrap > .tb-canvas` (273 × 153,5 mm, 16:9), `tb-dark` (Kreide) oder `tb-light`, Kästen `.tb-node` absolut in %
  (`data-id`, `data-parent`), Pfeile in `data-edges` am Canvas, gezeichnet von `tbDrawArrows` (SVG, nur `createElementNS`, Bogen um Kästen herum).
  Erste Anordnung `tbLayout(canvas, layout)` (flow|center|tree|columns|cycle|free) mit Schriftanpassung `--tb-node-scale`; `tbAutoEdges`
  ergänzt die Pfeile des Layouts. Im Editor skaliert `tbFit` per transform, im Druck 1:1 (Folie, A4 quer über `lp-landscape`) bzw. per `zoom`
  (Hefteintrag 2 pro Seite; transform rechnet Chrome im Druck falsch). `tbPresent(stepwise)` = Vollbild-Overlay, Schritt für Schritt aufdecken.
- Word: über docx.js (Merkkarten als Tabelle mit gestrichelten Schnittkanten, Tafelbild als Bild auf A4 quer); `matExportDoc` ist nur noch der Rückfall.

## Fassungen eines Arbeitsblatts (versions.js)

- „🪄 KI-Differenzierung“ (`differentiateCurrentSheet`) öffnet `#wvModal`: Art (`WV_KINDS`: easy ●, hard ●●●, simple ▲) + optionaler Wunsch.
  Nur für normale Arbeitsblätter (`wvBlockedReason`: nicht im Kurztest/in der Klassenarbeit, im Verlaufsplan, bei Vokabelliste/Merkkarten/Tafelbild).
- Zustand `wsVersions { versions[{ key, kind, label, symbol, html }], current, savedTo }`, `versions[0]` = Original (key `O`, Symbol ●●).
  Reiter `#wvTabs` in `.wv-toolbar` (sichtbar über Klasse `wv-active` am Modal), Wechsel über `switchWsVersion` (speichert vorher `wvStoreCurrent`).
- `createWsVersion`: Prompt = normale Arbeitsblatt-Systemanweisung + `wvSystemPart(kind)` (fester Text), Nutzertext = Kontext + Wunsch + ORIGINAL
  (`wvOriginalForPrompt`, Aufgaben wie `quickTestBlocksSummary` plus Niveau und Selbstcheck). Danach gleicht `wvAlignWithOriginal` Nummern,
  Niveau-Sterne, Punkte, Titel und Kopfzeile an das Original an (Aufgaben = Blöcke außer info/Selbstcheck/Schluss-Fuchs, `wvTaskBlocks`).
- Symbol im Blattkopf: `.ws-ver-mark` hinter dem Fach (`wvApplyMark`), gehört zum HTML der Fassung; nur solange es mindestens zwei Fassungen gibt.
- Drucken: `printAllWsVersions` (alle Fassungen über `#lpBundle`, Lösungen wie im Editor). Word: docx.js schreibt alle Fassungen in eine Datei (Seitenumbruch); `wvExportDoc` ist nur noch der Rückfall.
- Speichern: ein `generatedMaterials`-Eintrag, `html` = Original, `origSymbol`, `versions` = die weiteren Fassungen (ohne SVG). Speichern aktualisiert
  den Eintrag (`savedTo`); wer ein gespeichertes Blatt öffnet (`wvAfterOpenStored`) und eine Fassung erstellt, ergänzt dessen Eintrag.
- Vor einem anderen Blatt fragt `closeWsVersions` nach, wenn ungespeicherte Fassungen offen sind (aufgerufen neben `closeQuickTest`).

## Word-Export (docx.js)

- „📝 Word (.docx)“ im Editor → `exportWorksheetDoc` → `exportWorksheetDocx` ; Speicherübersicht
  „⬇️ Word“ → `exportStoredWorksheet` → `exportStoredWorksheetDocx` (alle Varianten bzw. Fassungen, mit Lösungen und Punkten).
  Verlaufsplan `exportLessonPlanDoc` → `exportLessonPlanDocx` (Plan, beim Unterrichtsbesuch quer, dann Material wie im Druckpaket),
  Begleitblatt `exportExamCompanionDoc` → `exportExamCompanionDocx` (CSS `EX_COMPANION_CSS` per `wdScopedCss` auf `.wd-companion` begrenzt).
  Bei einem Fehler fällt alles auf das alte HTML-.doc zurück (`exportWorksheetDocLegacy`, `exportStoredWorksheetLegacy`,
  `exportLessonPlanDocLegacy`, `exportExamCompanionDocLegacy`).
- `wdBuildDocx` nimmt HTML (über `wdSheetCopy`) oder fertige Elemente (`wdPrepareCopy(el, quer)`); wechselt Hoch-/Querformat, beginnt ein
  neuer Word-Abschnitt (`wdSectPr`).
- Ablauf: `wdBuildDocx(sheets, opts)` baut je Blatt eine unsichtbare Druckkopie (`wdSheetCopy`: Klasse `print-measure`, 186 mm bzw. 273 mm beim
  Tafelbild, Lösungen/Punkte/Selbstcheck wie im Editor, `wdApplyTheme` für gespeicherte Blätter) und überträgt sie per `wdBlock`/`wdBlocks`
  nach WordprocessingML. Maße, Farben, Rahmen und Schrift kommen aus `getComputedStyle`/`getBoundingClientRect`, also aus dem Druck-CSS:
  CSS-Änderungen am Blatt wirken automatisch auch in Word.
- Abbildung: Text bleibt Text; Lücken = unterstrichene geschützte Leerzeichen + U+2060 (`wdBlankPieces`, sonst fehlt der Strich am Zeilenende);
  Schreiblinien = Absätze mit Unter-/Zwischenlinie (`wdWritingLines`); Kästen mit Fläche/Rahmen = 1-Zellen-Tabelle (`wdBox`);
  Nebeneinander (Flex/Grid) = Tabelle ohne Rahmen (`wdLayoutTable`); SVG-Grafiken, Fuchs, Logo, Kopfgrafik = PNG (`wdSvgPiece`, `wdImgPiece`);
  Tafelbild = ein Bild per SVG-foreignObject (`wdBoardImage`, Seite quer). Aufgabenkästen halten per „mit nächstem Absatz zusammen“.
- Word ist streng bei der Reihenfolge der Kindelemente (pPr, rPr, tblPr, tcPr): bei neuen Eigenschaften die Schema-Reihenfolge einhalten,
  sonst meldet Word eine beschädigte Datei. Zip ohne Kompression (`wdZip`), Bilder als `word/media/imageN.png`.
- Nichts davon geht an die KI oder ins Netz; alles läuft im Browser.

## Entwürfe (drafts.js)

- Jedes KI-Ergebnis im Editor und jede spätere Änderung wird nach 3 s Ruhe als Entwurf gesichert (`draftSaveNow`), egal welche Art
  (Arbeitsblatt, Fassungen, Kurztest/Klassenarbeit, Verlaufsplan, Vokabelliste, Merkkarten, Tafelbild). „An Stunde speichern“ ruft
  `draftOnSaved` und räumt den Entwurf ab; Änderungen danach werden ein neuer Entwurf („nach dem Speichern geändert“).
- Inhalt = derselbe Eintrag wie an der Stunde, über die Builder `buildWorksheetEntry(forDraft)`, `buildQuickTestEntry`, `buildLessonPlanEntry`,
  `buildWsVersionsEntry` (die Speicherfunktionen nutzen sie auch). Neuer Builder-Inhalt = automatisch im Entwurf.
- Sitzung `draftSession { id, armed, baseline }`: `draftNewSession()` am Anfang jedes KI-Auftrags (run…Generation) und beim Öffnen gespeicherten
  Materials (`baseline` = Fingerabdruck, unveränderte Blätter werden kein Entwurf), `draftArm()` in `aiGenerate` nach jeder Antwort.
  Ein MutationObserver auf `#printArea`/`#planArea` sichert, wenn die Sitzung „scharf“ ist oder die Lehrkraft gerade im Editor getippt/geklickt hat.
- Gespeichert in `state.drafts[{ id, mode, kind, title, courseId, lessonId, wasSaved, createdAt, updatedAt, sig, enc: gz|json, z }]`:
  gzip per `CompressionStream`, Base64. Damit geht es über den normalen E2E-Sync auf alle Geräte (kein Klartext, keine eigene Tabelle).
  Grenzen `DRAFT_MAX` (25), `DRAFT_MAX_DAYS` (14), `DRAFT_MAX_CHARS`; aufgeräumt wird nur beim Sichern (`draftPrune`), sonst blendet
  `liveDrafts` Abgelaufenes aus (Aufräumen beim Start würde `updatedAt` hochsetzen und einen neueren Cloud-Stand überschreiben).
- Fehlgeschlagene KI-Aufträge: die Abläufe rufen `draftNewSession({ ai: true })` (Sitzung `pending`, nichts wird gesichert), nach dem Zeichnen des
  Ergebnisses `draftAiFinished(true)`, im Fehlerfall `draftAiFinished(false)`: alte Sitzung und `wsSavedTo` zurück, `edAiFailed` (studio.js) zeigt
  wieder Schritt 2 mit der Meldung in `#crError`. Alte KI-Meldungen löscht `edClearAiStatus` beim Öffnen des Assistenten und von Material.
  Verbindungsabbrüche („Load failed“, „Failed to fetch“) übersetzt `aiErrorText`.
- Nicht in Wiederherstellungspunkten (`stateWithoutDrafts`), `restoreSnapshot` behält die aktuellen Entwürfe.
- Öffnen `openDraft` → `openMaterialInEditor` (wie `loadSavedMaterialIntoEditor`), `savedTo` nur, wenn das Material an der Stunde noch existiert.
  „💾 An Stunde“ ohne Öffnen: `saveDraftToLesson` (ersetzt den gespeicherten Eintrag, sonst Stunde des Auftrags bzw. letzte des Kurses).
- `beforeunload` fragt nur nach, solange eine Sicherung aussteht; beim Schließen des Editors und beim Verstecken der Seite wird sofort gesichert.
