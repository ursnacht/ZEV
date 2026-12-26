# Generelle Anforderungen

## 1. Ziel & Kontext
* **Was soll erreicht werden:** Hier sind generelle Anforderungen aufgeführt, die bei jeder Umsetzung einer Anforderung
    berücksichtigt werden sollen.
* **Warum machen wir das:**
  * Deterministische Umsetzung wird so erreicht.
  * Die Anwendung wird einheitlich erstellt und bekommt ein einheitliches Look & Feel.

## 2. Funktionale Anforderungen (Functional Requirements)
* Die funktionalen Anforderungen werden in User Stories aufgeführt.

## 3. Technische Spezifikationen (Technical Specs)

### Backend
* Spring Boot 4 mit Java 25

### Frontend
* Angular 22 mit TypeScript
* Verwende immer das Schweizer Datumsformat dd.MM.yyyy
* Verwende wo möglich und sinnvoll ein Feather Icon: Navigation, Seitentitel

### Zahlenformatierung
Zahlen werden **locale-unabhängig** im Schweizer Format dargestellt – überall gleich (Bildschirm **und** PDF):
* **Dezimaltrennzeichen:** Punkt (`.`)
* **Tausendertrennzeichen:** Hochkomma (`'`) – Beispiel: `1'234.567`
* **Prozentwerte:** 1 Nachkommastelle mit `%` (z.B. `60.0 %`); Anteile (0..1) werden mit 100 multipliziert
* **Fehlwert / n/a:** `–` (Gedankenstrich) bei `null`/nicht ermittelbar

**Nicht** auf die JVM-/Browser-Locale verlassen (kein blosses `String.format("%.3f", …)` ohne Locale, kein Jasper-`pattern="#,##0.000"`, **keine Angular-`number`-Pipe**, kein `toLocaleString()`) – diese liefern je nach Umgebung ein Komma (`en-US`) oder ein typografisches Apostroph U+2019 (`de-CH`) statt des ASCII-Hochkommas.

* **Frontend:** `SwissNumberPipe` im Template (`{{ wert | swissNumber:2 }}`) bzw. `formatSwissNumber()` / `formatSwissNumberOrFallback()` aus `src/app/utils/number-utils.ts` im TypeScript. Beide sind die **einzige** Quelle der Formatierung; komponenteneigene Helfer (`formatBetrag`, `formatPreis`, `StatistikComponent.formatSwissNumber`) delegieren dorthin.
* **Backend / PDF (JasperReports):** über `ch.nacht.util.PdfNumberFormat` (`decimals(wert, n)` / `kwh()` / `chf()` / `kwhSigned()` / `percent()`), das `String.format(Locale.ROOT, …)` mit Gruppierungs-Ersatz `,`→`'` kapselt. In `.jrxml` die Werte über diesen Helfer ausgeben statt über `pattern`.
* **Ausnahme QR-Rechnung:** Die Betragsfelder im Einzahlungsschein (`rechnung.jrxml`, Empfangsschein und Zahlteil) folgen den Vorgaben der QR-Rechnung und **nicht** dieser Regel – dort gilt das vorgeschriebene Format des Standards, nicht das Hochkomma.

### Design System
Das Design System (`/design-system`) enthält alle wiederverwendbaren UI-Komponenten und Styles.

**Wichtig:** Vor dem Erstellen neuer Styles immer prüfen, ob bereits eine passende Klasse existiert!

Die folgende Tabelle ist ein **Überblick, nicht vollständig**. Massgeblich (Quelle der Wahrheit) sind die CSS-Dateien in `design-system/src/components/*.css` sowie der **Design-System-Showcase** (`DesignSystemShowcaseComponent`, Route `/design-system`) zum Ansehen aller Bausteine. Neue wiederverwendbare Bausteine dort ergänzen.

| Kategorie | Verfügbare Klassen |
|-----------|-------------------|
| Container | `.zev-container`, `.zev-card`, `.zev-panel` |
| Formulare | `.zev-form-container`, `.zev-form-group`, `.zev-form-row`, `.zev-form-actions`, `.zev-form-section`, `.zev-date-range-row` |
| Inputs | `.zev-input`, `.zev-select`, `.zev-form-error`, `.zev-form-hint` |
| Buttons | `.zev-button`, `.zev-button--primary`, `.zev-button--secondary`, `.zev-button--danger`, `.zev-button--compact` |
| Tabellen | `.zev-table`, `.zev-table__header--sortable`, `.zev-table__sort-indicator`, `.zev-table--compact`, `.zev-table--auto` (Inhaltsbreite), `.zev-table__number` (rechtsbündig), `.zev-table-scroll` (Rahmen um breite Tabellen, scrollt seitwärts) |
| Paginierung | `.zev-pagination` (zentriert), `.zev-pagination--start` (linksbündig), `.zev-pagination--inline` (in einer Aktionszeile, ohne Abstand oben) |
| Messages | `.zev-message`, `.zev-message--success`, `.zev-message--error`, `.zev-message--warning`, `.zev-message--info`, `.zev-message--statisch` (im Textfluss statt fixiert), `.zev-message--dismissible` |
| Info-Box zum Aufklappen | `.zev-info-box` — in Angular immer über `<app-info-box>…</app-info-box>`: zuerst nur ein Info-Symbol, ein Klick zeigt die Meldung. Für Erklärungen, die nicht jeder jedes Mal lesen muss; Warnungen und Sperren bleiben sichtbare Messages |
| Navigation | `.zev-navbar`, `.zev-navbar__link`, `.zev-navbar__link--active`, `.zev-hamburger` |
| Kebab-Menü | `.zev-kebab-container`, `.zev-kebab-button`, `.zev-kebab-menu`, `.zev-kebab-menu__item`, `.zev-kebab-menu__item--danger` |
| Spinner / Ladezustand | `.zev-spinner`, `.zev-busy` (Inhalt bleibt stehen, gedimmt + gesperrt – verhindert Layout-Sprünge beim Aktualisieren) |
| Status | `.zev-status` |
| Drop-Zone | `.zev-drop-zone` |
| Collapsible | `.zev-collapsible` |
| Quarter-Selector | `.zev-quarter-selector` |
| Checkbox | `.zev-checkbox` |
| Icon | `.zev-icon` |
| Typographie | `.zev-text--primary`, `.zev-text--secondary`, `.zev-text--danger`, `.zev-text--muted`, `.zev-code-block` (Festbreitenschrift, z.B. Meldungs-Payload) |
| Statistik | `.zev-info-row`, `.zev-bar-container`, `.zev-empty-state` |
| Kacheln | `.zev-tile-grid` (umbrechender Container), `.zev-tile` (Link als farbige Kachel mit grossem Icon), `.zev-tile__label` |

**Regeln:**
* Komponenten-CSS-Dateien minimal halten (nur komponentenspezifische Styles)
* Neue wiederverwendbare Styles in `design-system/src/components/` hinzufügen
* Nach Änderungen am Design System: `cd design-system && npm run build`

### Navigation
* In der Navigationsbar (rechts, links vom Darkmode-Toggle) wird Vorname und Nachname des eingeloggten Benutzers angezeigt
* Fallback: Benutzername (username), falls kein Vor-/Nachname in Keycloak hinterlegt
* Kein Org-Alias in diesem Bereich

### Datenbank / Migrationen (Flyway)
* Ändere **NIEMALS** ein bereits ausgeführtes Migrationsskript. Vor jeder Änderung an einer Migration via MCP-Server `zev-db` prüfen, ob sie schon ausgeführt wurde (`SELECT version, success FROM zev.flyway_schema_history WHERE version = '<NR>';`); wurde sie ausgeführt, **neue** Migration mit nächsthöherer Versionsnummer anlegen (gilt auch für kleine Ergänzungen wie Übersetzungs-Keys).
* Neue Übersetzungen immer mit `ON CONFLICT (key) DO NOTHING`.

### Multi-Tenancy
* Jede Entity muss eine `org_id` (BIGINT / `Long`) Spalte haben (interne Mandanten-ID, analog `messwerte`/`zaehler_rohdaten`; **nicht** UUID)
* Hibernate-Filter (`@Filter`, `@FilterDef`) für automatische Mandantentrennung verwenden
* `OrganizationContextService` liefert die aktuelle `org_id` aus dem Keycloak-Token
* Flyway-Migrationen: Neue Tabellen immer mit `org_id` Spalte anlegen

### Mehrsprachigkeit (i18n)
* Alle UI-Texte via `TranslationService` / `TranslatePipe` - keine hartcodierten Texte
* Neue Übersetzungen als Flyway-Migration mit `ON CONFLICT (key) DO NOTHING`
* Übersetzungen in Deutsch und Englisch
* **Deutsche Texte immer mit Umlauten** (`ä`, `ö`, `ü`, `Ä`, `Ö`, `Ü`) – **nie** die Ersatzschreibung `ae`/`oe`/`ue`. Die Texte erscheinen unverändert auf dem Bildschirm und auf den PDF der Mieter; „lueckenhaft" oder „Gruenabfuhr" ist dort schlicht falsch geschrieben.
  * **Kein `ß`:** Schweizer Schreibweise, also `ss` – „Strasse", „ausschliesslich", „gemäss". Das ist keine Ersatzschreibung, sondern richtig und bleibt so.
  * Gilt für die Spalte `deutsch` in `zev.translation`, also für jede Übersetzungs-Migration. Die Dateien sind UTF-8; Umlaute sind darin unproblematisch.
  * **Nicht** betroffen: Bezeichner (Übersetzungs-Keys, Spalten- und Tabellennamen, Enum-Konstanten) – die bleiben ASCII.
  * Für Kommentare in SQL, Java und TypeScript gibt es keine Vorgabe; nur der ausgelieferte Text zählt.
* **Eine Änderung über die Übersetzungsverwaltung ersetzt keine Migration.** Sie wirkt in genau *einer* Datenbank; eine frisch aufgesetzte bekommt weiterhin den Text der Migration. Wer einen Text im Editor korrigiert, zieht ihn mit einem `UPDATE` nach — abgesichert über den **alten** Wert in der `WHERE`-Klausel, damit eine eigene Anpassung nicht überschrieben wird (Muster: V128, V138, V142).
  * Umgekehrt gilt: Eine saubere laufende Datenbank ist **kein** Beweis, dass die Migrationen stimmen. Geprüft wird gegen den letzten in einer Migration deklarierten Wert je Key, nicht gegen `zev.translation`.

### Fehleranzeige
* Frontend: Fehlermeldungen als `.zev-message--error` anzeigen
* Frontend: Erfolgreiche Aktionen mit `.zev-message--success` quittieren
* Backend: Sinnvolle HTTP-Status-Codes und Fehlermeldungen zurückgeben

### Git-Konventionen
* Commit-Messages: Kurz und prägnant, beschreiben was geändert wurde
* Keine Secrets oder Credentials committen

### Code-Vorlagen
Bei der Code-Generierung die Vorlagen-Tabelle in `CLAUDE.md` (Abschnitt "Code-Vorlagen für deterministische Generierung") beachten und deren Struktur exakt übernehmen.

## 4. Nicht-funktionale Anforderungen

### Authentifizierung & Autorisierung
* Alle Benutzer sind via Keycloak authentifiziert
* **Permission-basiert:** Geprüft werden feingranulare Permissions (z.B. `tarife:manage`), nicht Fachrollen.
  Die Fachrollen sind Keycloak Composite Roles (`zev_user ⊂ org_admin ⊂ zev_admin`); welche Rolle welche
  Permission hat, steht in `Specs/Berechtigungen.md`.
* Backend: `@PreAuthorize("hasAuthority('<permission>')")` auf Klassenebene
* Frontend: `AuthGuard` mit `data: { permissions: [...] }` je Route

### Logging
* INFO: Wichtige Geschäftsvorgänge (z.B. Upload, Berechnung)
* WARN: Unerwartete aber behandelbare Situationen
* ERROR: Fehler mit Stacktrace

### Exception Handling
* Backend: Exceptions abfangen, ins Log schreiben, sinnvolle HTTP-Response an Frontend
* Frontend: Fehler abfangen und dem Benutzer anzeigen

### Validierung
* Backend: Eingaben validieren bevor sie verarbeitet werden
* Frontend: Formularvalidierung mit sofortigem Feedback

## 5. Edge Cases & Fehlerbehandlung (Generelle Patterns)
* Leere Listen: Hilfreiche Meldung anzeigen ("Keine Daten vorhanden")
* Netzwerkfehler: Retry-Möglichkeit oder klare Fehlermeldung
* Ungültige IDs: 404 zurückgeben, nicht 500

## 6. Zusätzliche Infos
* Zugriff auf die Datenbank
  * via MCP-Server 'zev-db'
  * via docker container
    * Beispiel um alle Übersetzungskeys zu lesen: "docker exec zev-postgres psql -U postgres -d zev -c "SELECT key FROM zev.translation ORDER BY key;"
