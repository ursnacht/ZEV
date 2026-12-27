# Harness für Claude Code

Dieses Dokument beschreibt die Hooks und das Prüfskript, die Regeln aus `CLAUDE.md` **mechanisch
durchsetzen**, statt sie nur als Text zu beschreiben. Übernommen aus dem Projekt `glue-starter`
(dort `etc/Harness.md`) und an ZEV angepasst.

## Grundidee

* **Durchsetzen statt beschreiben:** Was sich prüfen lässt, prüft ein Hook oder ein Skript. Der Text
  in `CLAUDE.md` bleibt die Karte, nicht das Regelwerk.
* **Schnelle, eindeutige Rückmeldung:** Ein Befehl (`node scripts/verify.mjs`) gibt nur Fehler aus,
  mit Datei, Zeile und dem Befehl zum Reproduzieren.
* **Kein stilles Grün:** Ein Prüfschritt, der nichts prüft (z.B. ein Testmuster ohne Treffer),
  schlägt fehl.

## Übersicht

| Komponente | Datei | Wirkung |
|------------|-------|---------|
| Verifikation | `scripts/verify.mjs` | Baut und prüft geänderte Module; eine Prüfung für Mensch, Agent und Hooks |
| Plan-Prüfung | `scripts/plan-check.mjs` | Prüft, ob als erledigt markierte Phasen eines Umsetzungsplans im Code stehen (Spalte „Nachweis“) |
| Hooks | `.claude/hooks/*.mjs` | Git-Stand zum Sitzungsbeginn, Migrations-Guard, Build-Prüfung am Ende jedes Zugs |
| Backend-Regeln | `backend-service/src/test/java/ch/nacht/architecture/ProjektKonventionen.java` | ArchUnit-Regeln für Services (Transaktion, Mandantenfilter) |
| Frontend-Regeln | `frontend-service/eslint.config.mjs` | ESLint-Regeln für Templates, `subscribe` und Fehleranzeige |
| Projekt-Settings | `.claude/settings.json` | Trägt die drei Hooks ein; Rückfragen bei Commit, Push und Docker; MCP-Freigabe |
| Commands | `.claude/commands/2_…`, `7_…`, `9_…` | Verweisen auf `verify.mjs`, statt die Regeln zu wiederholen |

---

## `scripts/verify.mjs`

```bash
node scripts/verify.mjs                  # geänderte Module (git status), ohne Unit-Tests
node scripts/verify.mjs --tests          # geänderte Module, inkl. Unit-Tests
node scripts/verify.mjs backend frontend # bestimmte Module
node scripts/verify.mjs all --tests      # alles
```

**Module und Schritte:**

| Modul | Erkannt an | Schritte |
|-------|-----------|----------|
| `ds` | `design-system/src/**`, `design-system/package.json` | `npm run build` (zieht `frontend` nach) |
| `backend` | `backend-service/**`, Root-`pom.xml` | `mvn compile`; ArchUnit (`ArchitectureTest*`, `ProjektKonventionenTest`, siehe `docs/archunit-tests.md`); mit `--tests` alle Unit-Tests |
| `admin` | `admin-service/**`, Root-`pom.xml` | `mvn compile` |
| `frontend` | `frontend-service/src/**`, `package.json`, `angular.json`, `tsconfig*`, `eslint.config*` | `npm run lint`; `ng build --configuration=development`; mit `--tests` Vitest |
| `plans` | `Specs/*_Umsetzungsplan.md` | `scripts/plan-check.mjs`: Jede als `[x]` markierte Phase mit Nachweis muss im Code stehen. Bei `changed` nur die geänderten Pläne, bei `all`/`plans` alle |

Änderungen ausserhalb dieser Pfade (übrige Specs, Doku, `frontend-service/tests/`, Compose-Dateien)
lösen keine Prüfung aus.

### `scripts/plan-check.mjs` – Nachweise im Umsetzungsplan

```
node scripts/plan-check.mjs Startseite     # ein Plan (Feature-Name oder Pfad)
node scripts/plan-check.mjs --all          # alle Pläne
```

Phasen-Tabellen mit der Spalte „Nachweis“ (`| Status | Phase | Beschreibung | Nachweis |`) tragen je
Phase prüfbare Einträge: `datei:<pfad>`, `grep:<pfad>:<regex>`, `fehlt:<pfad>:<regex>`,
`test:<pfad>:<testname>`, `manuell:<text>` (Format und Beispiele: `.claude/commands/1_umsetzungsplan.md`).
Ein `[x]`, dessen Nachweis nicht erfüllt ist, ist ein `FEHLER` (Exit 1) – der Plan behauptet etwas, das
nicht im Code steht.

**Nur für Neues:** Die Spalte gilt für neue Pläne und neue Nachträge (seit 27.12.2026). Die bestehenden
Pläne haben sie nicht und werden nicht nachgerüstet; `plan-check` meldet sie als „nicht prüfbar“
(`WARNUNG`), nie als Fehler. Der Schutz wächst also mit den Änderungen, statt einmalig rund fünfzig
Pläne umzuschreiben.

**Ausgabe:** eine Zeile pro Schritt (`OK`/`FAIL` mit Dauer). Bei `FAIL` nur die relevanten Zeilen
(Maven `[ERROR]`, TypeScript `TSxxxx` mit Dateiposition, ArchUnit-Verletzungen, ESLint mit Datei:Zeile,
Vitest `FAIL`/`×`)
und der Befehl zum Reproduzieren. Der erste Fehler stoppt den Lauf. Exit-Code 1 bei Fehler.

**Plattform-Hinweise:**
* Unter Windows laufen die Befehle über `cmd.exe`: Argumente mit doppelten Anführungszeichen
  (einfache bleiben stehen; ein `-Dtest='…'` träfe keinen Test).
* `git status` mit `core.quotePath=false`, damit Pfade mit Umlauten lesbar sind.

---

## Hooks (`.claude/hooks/`, eingetragen in `.claude/settings.json`)

| Hook | Ereignis | Verhalten |
|------|----------|-----------|
| `session-start.mjs` | SessionStart | Gibt dem Agenten Branch, Default-Branch und Anzahl geänderter Dateien mit; warnt bei Detached HEAD oder wenn weder der Default-Branch noch ein Feature-Branch (`feature/`, `fix/`, `bugfix/`, `chore/`) ausgecheckt ist. Kein Netzwerkzugriff. |
| `guard-migrations.mjs` | PreToolUse (`Edit\|Write\|MultiEdit`) | Blockiert Änderungen an **committeten** `backend-service/src/main/resources/db/migration/V*__*.sql` und schlägt die nächste freie Nummer vor. Neue Migrationen sind erlaubt. Versteht Windows-, Git-Bash- und POSIX-Pfade. |
| `stop-verify.mjs` | Stop | Führt `verify.mjs` (ohne Unit-Tests) für die Module mit uncommitteten Änderungen aus. Rot → der Agent muss weiterarbeiten oder erklären. Ergebnis pro Änderungsstand gecacht (`.claude/.verify-cache.json`, von Git ignoriert). Mit `stop_hook_active` nur noch Meldung an den User, keine Endlosschleife. |

**Grenzen:**
* Der Migrations-Guard greift bei Edit/Write, nicht bei Änderungen per Shell (`sed`, Python-Skript u.ä.).
* Der Migrations-Guard kennt nur den Git-Stand. Eine **noch nicht committete** Migration kann in der
  lokalen Datenbank schon ausgeführt sein — die Prüfung über den `zev-db`-MCP-Server
  (`flyway_schema_history`) bleibt deshalb Pflicht (`CLAUDE.md`, `/10_vibe`).
* Der Stop-Hook prüft nur Kompilieren, ArchUnit und Lint. Unit-Tests laufen nur mit `--tests` von Hand,
  E2E-Tests gar nicht.
* Der Stop-Hook baut nichts in Docker und verändert die laufende Umgebung nicht; `ng build` schreibt
  nach `frontend-service/dist/`.
* Hooks laufen erst nach `/hooks` oder einem Neustart von Claude Code; beim ersten Start fragt
  Claude Code, ob den Projekt-Hooks vertraut wird.
* Voraussetzung: `node`, `git`, `mvn` und `npm` im Pfad.

---

## `.claude/settings.json`

* **`permissions.ask`** (Bash und PowerShell): `git commit`, `git push`, `docker compose up/down/build`
  (auch `docker-compose`). Claude Code fragt vor jedem dieser Befehle nach — die Regeln aus
  `CLAUDE.md` („kein Commit ohne Anweisung", „die Umgebung gehört dem User") sind damit nicht mehr
  nur Text.
* Eine `ask`-Regel geht einer `allow`-Regel vor: Der Eintrag `Bash(git commit:*)` in
  `.claude/settings.local.json` erspart die Rückfrage nicht mehr.
* **MCP:** `enabledMcpjsonServers: ["zev-db"]` — nur dieser eine Server aus `.mcp.json` ist
  freigegeben. Bewusst **ohne** `enableAllProjectMcpServers`: Sonst startete jeder Server, der
  künftig in `.mcp.json` landet, ohne Rückfrage. `.mcp.json` nennt das Paket mit fester Version
  (`@modelcontextprotocol/server-postgres@0.6.2`), damit `npx -y` keine neue Fassung unbesehen lädt.
* `.claude/settings.local.json` ist **nicht mehr eingecheckt** (`.gitignore`) und nur noch für
  persönliche Einstellungen gedacht. Die lokale Datei bleibt beim Entfernen aus dem Repository
  erhalten.
* **Grenze:** Die Regeln treffen den Befehlsanfang. Ein Commit hinter `cd … && git commit …` wird von
  Claude Code als Teilbefehl erkannt, ein Aufruf über ein Skript nicht.

---

## Backend-Regeln (ArchUnit)

`ProjektKonventionen.java` definiert die Regeln, `ArchitectureTest` (Nested-Klasse
„Projekt-Konventionen") wendet sie auf `ch.nacht` an:

| Regel | Ausnahmeliste |
|-------|---------------|
| Öffentliche Service-Methoden mit Repository-Zugriff sind `@Transactional` (Methode oder Klasse) | – |
| Bei Entities mit `@Filter(name = "orgFilter")` steht `hibernateFilterService.enableOrgFilter()` **vor dem ersten Repository-Zugriff** jeder öffentlichen Service-Methode, die deren Repository nutzt | `OHNE_ORG_FILTER_ERLAUBT`: zehn Methoden, die die `org_id` selbst mitgeben oder absichtlich über alle Mandanten laufen (MQTT-Ingest, geplante Jobs, native und Bulk-Abfragen) |

* **Selbsttest:** `ProjektKonventionenTest` prüft jede Regel gegen Fixtures in
  `backend-service/src/test/java/archfixtures/` (ein falscher und ein richtiger Service). Die
  Fixtures liegen ausserhalb von `ch.nacht`, damit der Spring-Component-Scan sie nicht registriert.
* **Ausnahme hinzufügen:** in `OHNE_ORG_FILTER_ERLAUBT` eintragen und dort begründen — nicht die
  Regel abschwächen.
* **Grenzen:** Geprüft werden nur die direkten Aufrufe einer öffentlichen Methode. Ein
  Repository-Zugriff in einer privaten Hilfsmethode bleibt unbemerkt, ebenso ein Filter, der nur in
  einem Zweig aktiviert wird. Verglichen werden Zeilennummern, nicht der tatsächliche Ablauf.
* Die Autorisierung der Controller prüft `ArchitectureTest` („Security-Invarianten") schon länger.

## Frontend-Regeln (ESLint)

`frontend-service/eslint.config.mjs` (ESLint 10, angular-eslint 22, typescript-eslint 8), `npm run lint`:

| Regel | Meldung |
|-------|---------|
| `@angular-eslint/template/prefer-control-flow` | `@if`/`@for`/`@switch` statt `*ngIf`/`*ngFor`/`*ngSwitch` |
| `no-restricted-syntax`: Callback in `subscribe(...)` | `subscribe({ next: …, error: … })` verwenden |
| `no-restricted-syntax`: `error.message` | `error.error?.error \|\| error.error \|\| 'FALLBACK_KEY'` anzeigen |

* Spec-Dateien (`*.spec.ts`) sind ausgenommen, `frontend-service/tests/` (Playwright) wird nicht geprüft.
* Die allgemeinen Empfehlungen (`angular.configs.tsRecommended`) sind bewusst nicht aktiv.
* **Baustein für die Fehleranzeige:** `utils/backend-fehler.ts` — `backendMeldung(error)` liest
  die Meldung aus beiden Antwortformen (reiner Text, `{ error }`) und liefert `undefined`, wenn der
  Rumpf keine lesbare Meldung trägt (Netzwerkfehler, Blob); `fehlerMitBackendMeldung(…)` baut
  daraus `<Präfix>: <Meldung>`. Beim Einführen der Regel zeigten zehn Stellen in sechs Komponenten
  `error.message`; sie sind auf den Baustein umgestellt.
* Kein `eslint-disable` für neue Verstösse — den Baustein verwenden.
* **Nicht durch eine Regel gedeckt — HTML in Diagramm-Tooltips:** ECharts fügt das Ergebnis eines
  Tooltip-`formatter` als HTML ein. Jeder Text, der nicht aus dem eigenen Code stammt (Namen aus
  der Datenbank, Übersetzungen), geht dort durch `escapeHtml()` aus `utils/html-utils.ts`. Belegt
  am 01.12.2026: Der Name einer Einheit lief im Tooltip der Messwerte-Grafik als Skript.
* **Dauerhafte Ausnahme:** `navigation.component.ts` abonniert die Router-Events mit einem
  Callback — dort gibt es keinen Fehlerfall.
* **Grenze:** Die Regel zu `error.message` erkennt nur eine Variable namens `error`; ein Parameter
  `err` oder `e` fällt nicht auf.

---

## Abweichungen von `glue-starter`

| Dort | Hier |
|------|------|
| Spalte „Nachweis“ in jedem Umsetzungsplan (`plan-check`) | nur in neuen Plänen und Nachträgen (seit 27.12.2026); ältere Pläne gelten als nicht prüfbar |
| Regeln „`@PreAuthorize` auf Klassen-Ebene" und „kein `@PreAuthorize` auf Methoden" | nicht übernommen — ZEV autorisiert permission-basiert, oft je Methode; `ArchitectureTest` prüft bereits „Klasse **oder** jede Mapping-Methode" |
| `enableOrgFilter()` als **allererster** Aufruf der Methode | **vor dem ersten Repository-Zugriff** — in ZEV stehen davor oft die Feature-Flag-Prüfung oder `getCurrentOrgId()` |
| `settings.json` mit `permissions.ask` auch für `git stash`, `git reset --hard` und `kcadm`, dazu `allow` für `verify.mjs` | `ask` nur für Commit, Push und Docker; persönliche Freigaben bleiben in `.claude/settings.local.json` |
| Doku unter `etc/Harness.md` | `docs/Harness.md` |
