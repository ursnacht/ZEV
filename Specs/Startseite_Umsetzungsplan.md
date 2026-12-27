# Umsetzungsplan: Startseite

## Zusammenfassung

Die Startseite ist das Ziel nach dem Login (`/` leitet auf `/startseite`). Sie zeigt das Bild `assets/vZEV.png`, die Begrüssung, eine Kachel-Navigation zu Einspeisesteuerung (nur mit Feature-Flag), Messwerte-Grafik und Statistik sowie unten eine Zeile mit Spring-Boot-, Angular- und Datenbank-Version und Build-Datum (`GET /api/version`). Das Hamburger-Menü steht auf der Startseite offen – nach einer Navigation dorthin, nicht beim Laden.

Konsolidiert am 27.12.2026: Die Nachträge sind unter «Phasen» zusammengeführt, die ursprüngliche «Detaillierte Umsetzung» (Code-Skizzen der ersten Fassung) und der erzählende Text der Nachträge stehen im Git-Verlauf.

---

## Betroffene Komponenten

Ausführlicher als Abschnitt 6 der Spec, mit vollen Pfaden.

| Typ | Datei |
|-----|-------|
| Angular Component | `frontend-service/src/app/components/startseite/startseite.component.ts`, `.html`, `.css`, `.spec.ts` |
| Angular Service | `frontend-service/src/app/services/version.service.ts` (+ `.spec.ts`) |
| Angular Routing | `frontend-service/src/app/app.routes.ts` (Redirect `/` → `/startseite`; `data.permissions` und `data.featureFlag` der Kachel-Ziele) |
| Angular Navigation | `frontend-service/src/app/components/navigation/navigation.component.ts` (`setzeMenueBeiNavigation`), `.html` (Eintrag «Startseite»), `.spec.ts` |
| Rollen | `frontend-service/src/app/utils/permissions.ts` (`grantedRolesAus`, auch von der `PermissionDirective` genutzt) |
| Design System | `design-system/src/components/tile/tile.css`, eingebunden in `design-system/src/components/index.css`; Demo im Design-System-Showcase |
| Asset | `frontend-service/src/assets/vZEV.png` |
| Backend | `backend-service/src/main/java/ch/nacht/controller/VersionController.java`, `service/VersionService.java` (+ Tests) |
| Flyway Migration | `V43__Add_Startseite_Translations.sql`, `V82__Add_SchemaVersion_Translation.sql`, `V83__Add_BuildDatum_Translation.sql`, `V197__Add_Startseite_Funktionen_Translation.sql` |
| E2E | `frontend-service/tests/startseite.spec.ts` |

---

## Phasen

Die Tabellen stammen aus der Zeit vor der Spalte «Nachweis» (`scripts/plan-check.mjs`) und sind unverändert übernommen. Hinweise aus den Nachträgen, die bei einer Änderung zu beachten sind:

* **Menü bleibt beim Laden zu:** Es genügt nicht, das Öffnen in `ngOnInit` wegzulassen. Der Router führt beim Laden selbst eine erste Navigation aus, die dasselbe `NavigationEnd` auslöst wie ein Klick im Menü; der Merker `ersteNavigationSteht` überspringt sie. Das Untermenü «Admin» klappt auch beim Laden auf, sonst wäre der aktive Eintrag nach einem Reload nicht sichtbar.
* **E2E-Helfer:** `openHamburgerMenu` schaltet den Hamburger um; weil das Menü nach `goto('/')` zu ist, öffnet der Klick es wirklich. Der `goto`-Rückfall in `navigateViaMenu` bleibt als Absicherung stehen.
* **Kachel, Abweichungen von `gluebudget`:** im hellen Thema ein eigenes dunkleres Grün (`#2e7d32`, Kontrast zur weissen Schrift 5.1:1; auf `--color-primary` wären es 2.8:1, auf `--color-primary-dark` 4.1:1), im dunklen `--color-primary-dark` (4.8:1); 160 statt 140 px, damit «Einspeisesteuerung» auf eine Zeile passt – die Trennstellen-Markierung `&shy;` wurde deshalb nicht übernommen. Statt eines eigenen Menü-Service schliesst die Navigation das Menü bei jedem Wechsel weg von der Startseite.
* **Hover der Kachel:** Die Hintergrundfarbe wechselt in die Richtung, in der der Kontrast zur Schrift steigt (hell `#1b5e20`, dunkel `--color-primary-hover`).

### Grundumsetzung (30.01.2026)

| Status | Phase | Beschreibung |
|--------|-------|--------------|
| [x] | 1. Asset erstellen | SVG-Bild für Startseite: `frontend-service/src/assets/solar-home.svg` |
| [x] | 2. Startseite-Komponente | Neue Komponente: `frontend-service/src/app/components/startseite/` |
| [x] | 3. Navigation anpassen | Logik für automatisches Aufklappen auf Startseite hinzufügen |
| [x] | 4. Routing anpassen | Redirect von `/` auf `/startseite` ändern |
| [x] | 5. Navigation-Link | Home-Icon als Link zur Startseite in Navigation hinzufügen |
| [x] | 6. Übersetzungen | Flyway-Migration für neue Übersetzungskeys |

Abweichend von Phase 1 zeigt die Startseite heute `assets/vZEV.png` (Spec FR-3); `solar-home.svg` liegt noch unter `assets/`, wird aber nicht mehr eingebunden.

### Kachel-Navigation (26.12.2026)

| Bereich | Änderung |
|---|---|
| Design System | neu `components/tile/tile.css` (`.zev-tile-grid`, `.zev-tile`, `.zev-tile__label`), in `components/index.css` eingebunden; Demo «Tiles» im Showcase; Zeile in `Specs/generell.md` |
| Startseite | `STARTSEITE_KACHELN` (Ziel, Key, Icon); `kacheln` filtert nach `data.permissions` und `data.featureFlag` der Route; Bereich `.startseite__funktionen`, `.startseite__inhalt` zentriert Begrüssung und Kacheln |
| Navigation | `setzeMenueBeiNavigation` (vorher `oeffneMenueBeiNavigation`): Menü offen genau auf der Startseite, beim Wechsel auf eine andere Seite zu |
| Datenbank | `V197__Add_Startseite_Funktionen_Translation.sql` (`STARTSEITE_FUNKTIONEN`) |
| Tests | `startseite.component.spec.ts` (+9), `navigation.component.spec.ts` (+3), E2E `tests/startseite.spec.ts` (3, nur lesend) |

### Bereinigung der Spec (27.12.2026)

| Status | Phase | Beschreibung | Nachweis |
|--------|-------|--------------|----------|
| [x] | 1. Spec auf den Stand des Codes | FR-1 (Menü beim Laden zu), FR-3 (Begrüssung), Abschnitt 6 ergänzt; Kriterien mit Test-Verweisen; «E2E (3)» in der Kachel-Tabelle | `grep:Specs/Startseite.md:## 6\. Abhängigkeiten & betroffene Funktionalität` `grep:Specs/Startseite.md:Das Hamburger-Menü ist dabei zu` |
| [x] | 2. Tests zu Root-URL und Begrüssung | Zwei Tests in `startseite.component.spec.ts`; E2E prüft die Adresse nach dem Login | `test:frontend-service/src/app/components/startseite/startseite.component.spec.ts:should be the target of the root URL and open to every role` `test:frontend-service/src/app/components/startseite/startseite.component.spec.ts:should show the image and the greeting with sun icon, title and description` `grep:frontend-service/tests/startseite.spec.ts:toHaveURL\(/\\/startseite\$/\)` |
| [x] | 3. Kommentar der Navigation | Grund für das offene Menü ohne die überholte Aussage «nichts als den Weg weiter» | `fehlt:frontend-service/src/app/components/navigation/navigation.component.ts:nichts als den Weg weiter` |

---

## API

Aus der Spec (FR-4): `GET /api/version` (`VersionController`, `@PreAuthorize("isAuthenticated()")`) liefert `{ schemaVersion, buildTime, springBootVersion }`; nicht ermittelbare Werte sind `null`. Die Angular-Version kommt aus `VERSION.full` im Browser, ohne Backend-Aufruf.

## Übersetzungen

| Key | Migration |
|-----|-----------|
| `STARTSEITE`, `WILLKOMMEN_ZEV`, `STARTSEITE_BESCHREIBUNG` | `V43__Add_Startseite_Translations.sql` |
| `DB_SCHEMA_VERSION` | `V82__Add_SchemaVersion_Translation.sql` |
| `BUILD_DATUM` | `V83__Add_BuildDatum_Translation.sql` |
| `STARTSEITE_FUNKTIONEN` | `V197__Add_Startseite_Funktionen_Translation.sql` |

Die Kacheln verwenden die Keys der Menüeinträge (`EINSPEISESTEUERUNG`, `MESSWERTE_GRAFIK`, `STATISTIK`); «Spring Boot» und «Angular» sind Eigennamen und werden nicht übersetzt.

## Validierungen

Keine – die Startseite hat keine Eingaben.

---

## Offene Punkte / Annahmen

1. **Annahme:** Das Menü wird nur auf der Startseite automatisch aufgeklappt – es gibt dem Benutzer dort den Überblick über die verfügbaren Funktionen –, nicht auf anderen Seiten.
2. **Annahme:** Das Bild wird als statisches Asset eingebunden (kein dynamischer Inhalt) und passt sich der Bildschirmgrösse an.
3. **Annahme:** Die Startseite ist für alle authentifizierten Benutzer zugänglich (jede Rolle, Spec NFR-2).
4. **Entschieden:** «Startseite» mit Home-Icon ist der erste Eintrag des Menüs.
