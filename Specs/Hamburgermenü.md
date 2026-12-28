# Hamburgermenü

## 1. Ziel & Kontext - Warum wird das Feature benötigt?
* **Was soll erreicht werden:** Ein einheitlich gestaltetes Menü, in dem die täglich gebrauchten Seiten vorne stehen und die selten gebrauchten Admin-Seiten in einem zugeklappten Untermenü „Admin“ liegen.
* **Warum machen wir das:** Das Menü ist mit über 15 Einträgen lang geworden. Einheiten, Solarverteilung, Systemmeldungen, Einstellungen, Übersetzungen und Lizenzen braucht man selten; zugeklappt verkürzen sie das Menü, ohne zu verschwinden.
* **Ausgangslage:** Alle Einträge stehen flach untereinander. Die meisten Einträge zeigt das Menü unabhängig von den Permissions; erst die Route weist ab.

## 2. Funktionale Anforderungen (FR) - Was soll das System tun?

### FR-1: Einheitliche Einträge
1. Alle Einträge – auch Dark Mode, Sprachwahl und Logout – sind gleich gestaltet und werden beim Überfahren mit der Maus gleich hervorgehoben (`.zev-navbar__link`).

### FR-2: Untermenü „Admin“
1. Das Menü enthält einen Eintrag **„Admin“** (Feather-Icon `tool`) mit den Untereinträgen, in dieser Reihenfolge:

   | Untereintrag     | Route                | Permission (aus `app.routes.ts`) | Icon        |
   |------------------|----------------------|----------------------------------|-------------|
   | Einheiten        | `/einheiten`         | `einheit:read`                   | `home`      |
   | Messpunkt-Empfang | `/messpunkt-empfang` | `einheit:read`                   | `radio`     |
   | Solarverteilung  | `/solar-calculation` | `messwerte:write`                | `zap`       |
   | Systemmeldungen  | `/systemmeldungen`   | `systemmeldungen:read`           | `file-text` |
   | Einstellungen    | `/einstellungen`     | `einstellungen:write`            | `settings`  |
   | Übersetzungen    | `/translations`      | `translations:manage`            | `globe`     |
   | Lizenzen         | `/lizenzen`          | `lizenzen:read`                  | `shield`    |

   Diese Einträge stehen nicht mehr in der ersten Ebene. „Admin“ steht nach „Statistik“, vor Dark Mode, Sprachwahl und Logout. (Hintergrund: Anhang A.4)
2. **Sichtbarkeit:** Ein Untereintrag erscheint nur mit der Permission seiner Route. „Admin“ erscheint nur, wenn **mindestens ein** Untereintrag erlaubt ist.
   > Die Permissions liest das Menü aus der Routen-Konfiguration, damit Menü und Route nicht unterschiedlich entscheiden. Da `zev_user` alle `*:read`-Permissions hat, sieht jeder angemeldete Benutzer „Admin“ mit mindestens Einheiten, Messpunkt-Empfang, Systemmeldungen und Lizenzen. Einheiten und Messpunkt-Empfang teilen sich `einheit:read`; die sieben Untereinträge verlangen zusammen sechs Permissions.
3. **Zugeklappt:** „Admin“ ist zugeklappt – beim Laden, nach jeder Navigation und bei jedem Öffnen des Menüs. Ein Klick auf „Admin“ klappt auf bzw. zu; „Admin“ selbst navigiert nicht. Nach einem Klick auf einen Eintrag ausserhalb von „Admin“ ist es also zugeklappt, wie nach einem Neuladen.
   > Auch ein Klick auf die bereits aktive Seite klappt zu: Er löst keine Navigation aus, deshalb gilt die Regel auch beim Öffnen des Menüs. (Hintergrund: Anhang A.3)
4. **Ausnahme:** Liegt die aktuelle Seite im Untermenü, ist es aufgeklappt – sonst wäre der aktive Eintrag nicht zu sehen. Ein Klick auf einen Untereintrag lässt „Admin“ deshalb offen.
5. **Zugeklappte Einträge sind nicht erreichbar:** weder sichtbar noch per Tastatur fokussierbar.

### FR-3: Schliessen durch Klick daneben
1. Ist das Menü geöffnet, schliesst es ein Klick irgendwo ausserhalb des Menüs – auf den Seiteninhalt wie auf die übrige Kopfzeile, auch wenn das getroffene Element den Klick selbst abfängt (z.B. der Spaltengriff einer Tabelle).
2. Ein Klick im Menü schliesst es dadurch nicht – gleich, ob er Text, Fläche oder ein Icon trifft: Die Einträge schliessen es beim Navigieren selbst, „Admin“ klappt nur auf bzw. zu (FR-2.3).
3. Der Hamburger-Knopf schaltet wie bisher um – ein Klick öffnet das geschlossene und schliesst das offene Menü.
4. Der Klick daneben wirkt zusätzlich wie gewohnt: Trifft er einen Link oder eine Schaltfläche, wird diese ausgelöst.

### FR-4: Titel führt auf die Startseite
1. Der Titel in der Kopfzeile – Icon, Name der Anwendung und, falls vorhanden, Name der Organisation – ist als Ganzes ein Link auf die Startseite (`/startseite`).
2. Er sieht aus wie bisher (Farbe und Schrift des Titels, nicht unterstrichen) und ist per Tastatur erreichbar.
3. Führt der Klick von einer anderen Seite auf die Startseite, steht das Menü danach offen – wie nach jeder Navigation dorthin (`Specs/Startseite.md`, FR-5.4). Auf der Startseite selbst navigiert der Klick nicht; ein offenes Menü schliesst er (FR-3).

### FR-5: Schmale Kopfzeile beim Scrollen

1. Die Kopfzeile bleibt beim Scrollen oben stehen und wird dabei **schmal** (kleinerer Titel, weniger Innenabstand, `zev-navbar--compact`).
2. **Zwei Schwellen:** wieder hoch wird sie erst unter **20 px** Scrollposition; schmal erst über einer Schwelle, die sich nach ihrer Höhe richtet: 20 px + (Höhe der hohen Kopfzeile − 50 px) + 20 px Reserve, **mindestens 80 px**. Dazwischen behält sie ihren Zustand. Die Höhe wird gemessen und nach einer Änderung der Fensterbreite neu bestimmt.

   | Anzeige | Kopfzeile hoch / schmal | Schwelle zum Schmalwerden |
   |---|---|---|
   | breit (Titel einzeilig) | 75 px / 61 px | 80 px |
   | 480 px (Titel hoch zwei Zeilen) | 90 px / 61 px | 80 px |
   | 390 px (Titel hoch vier, schmal zwei Zeilen) | 147 px / 61 px | 137 px |
   | 360 / 320 px (Titel hoch und schmal vier Zeilen) | 147 px / 98 px | 137 px |

   > Die schmale Kopfzeile ist niedriger, und der Browser verschiebt die Scrollposition um den Höhenunterschied, damit der Inhalt an seiner Stelle bleibt. Mit einer einzigen Schwelle — und auch mit einem festen Abstand von 60 px auf schmalen Anzeigen, wo der Unterschied 86 px beträgt — wechselte die Kopfzeile im Takt der Scroll-Ereignisse zwischen schmal und hoch. Der Abstand der Schwellen ist deshalb immer grösser als der Höhenunterschied.

### Datenmodell & Persistierung
* n/a – reine Darstellung, der Aufklapp-Zustand wird nicht gespeichert.
* **Multi-Tenancy (`org_id`):** n/a – keine Daten.
* **Flyway-Migration:** `V184__Add_Admin_Menu_Translations.sql` (nur Übersetzung).

### API-Endpunkte
* n/a – keine neuen Endpunkte.

### Validierungen
* n/a – keine Eingaben.

### Übersetzungen (i18n)

| Key     | Deutsch | Englisch |
|---------|---------|----------|
| `ADMIN` | Admin   | Admin    |

Die Untereinträge behalten ihre bestehenden Keys (`EINHEITEN_VERWALTUNG`, `MESSPUNKT_EMPFANG`, `SOLAR_DISTRIBUTION`, `SYSTEMMELDUNGEN`, `EINSTELLUNGEN`, `TRANSLATION_EDITOR`, `LIZENZEN`).

### Layout & Navigation
* **Menüeintrag:** `frontend-service/src/app/components/navigation/navigation.component.html`
* **Titel:** `.zev-navbar__title-link` (`navbar.css`) – Link im Aussehen des Titels.
* **Design-System-Klassen:** Untermenü aus `design-system/src/components/navigation/navbar.css`: `.zev-navbar__submenu-toggle` (+ `--open`), `.zev-navbar__submenu-label`, `.zev-navbar__submenu-icon`, `.zev-navbar__submenu` (+ `--open`). Kein Komponenten-CSS.

## 3. Akzeptanzkriterien - Wann ist die Anforderung erfüllt? (testbar)

### Einheitliche Einträge
* [x] Dark Mode, Sprachwahl und Logout tragen dieselbe Klasse `.zev-navbar__link` wie die übrigen Einträge (Nachweis: navigation.component.html:145, :151, :157)

### Untermenü „Admin“
* [x] Mit allen Permissions zeigt „Admin“ die sieben Untereinträge in der Reihenfolge Einheiten, Messpunkt-Empfang, Solarverteilung, Systemmeldungen, Einstellungen, Übersetzungen, Lizenzen; keiner davon steht in der ersten Ebene (Test: navigation.component.spec.ts › Admin-Untermenü › should list the seven admin entries in order inside the submenu; navigation.component.spec.ts › Admin-Untermenü › should place Messpunkt-Empfang directly after Einheiten with icon radio)
* [x] Ohne die Permission eines Untereintrags fehlt dieser Untereintrag, die übrigen bleiben (Test: navigation.component.spec.ts › Admin-Untermenü › should show only the entries the user is permitted to open; navigation.component.spec.ts › Admin-Untermenü › should take the permissions of the entries from the routes)
* [x] Ohne jede der sechs Permissions fehlt „Admin“ ganz (Test: navigation.component.spec.ts › Admin-Untermenü › should hide Admin when no entry is permitted)
* [x] „Admin“ ist nach dem Laden zugeklappt; ein Klick klappt auf, ein zweiter zu (Test: navigation.component.spec.ts › Admin-Untermenü › should start collapsed and toggle on click)
* [x] Liegt die aufgerufene Seite im Untermenü, ist es aufgeklappt (Test: navigation.component.spec.ts › Admin-Untermenü › should open the submenu when the current page lies in it; navigation.component.spec.ts › Admin-Untermenü › should keep the submenu closed on a page outside of it)
* [x] Nach einem Klick auf einen Eintrag ausserhalb von „Admin“ ist „Admin“ zugeklappt; nach einem Klick auf einen Untereintrag bleibt es offen (Test: navigation.component.spec.ts › Admin-Untermenü › should collapse Admin after navigating to a page outside of it; navigation.component.spec.ts › Admin-Untermenü › should keep Admin open after navigating to a page inside of it)
* [x] Ein von Hand aufgeklapptes „Admin“ ist beim nächsten Öffnen des Menüs wieder zugeklappt, auch ohne Navigation (Test: navigation.component.spec.ts › Admin-Untermenü › should collapse a manually opened Admin when the menu is opened again)
* [x] Die Untereinträge navigieren über das Menü (E2E: systemmeldungen.spec.ts › Systemmeldungen - Seite und Filter › should be reachable from the menu and render the filter row; einstellungen.spec.ts › Einstellungen - Navigation and Display › should navigate to Einstellungen page and display form)
* [x] Ein zugeklapptes Untermenü ist unsichtbar (`visibility: hidden`), seine Einträge also nicht fokussierbar (Nachweis: design-system/src/components/navigation/navbar.css:186-203, `.zev-navbar__submenu`)

### Schliessen durch Klick daneben
* [x] Ein Klick ausserhalb des geöffneten Menüs schliesst es – auf der Seite wie in der Kopfzeile neben dem Menü. (Test: navigation.component.spec.ts › NavigationComponent › Klick neben dem Menü › should close the open menu on a click outside of it; … › should close the open menu on a click in the navbar next to the menu; E2E: navigation.spec.ts › Navigation - Menü und Titel › should close the open menu on a click next to it)
* [x] Ein Klick im Menü, der nicht navigiert (z.B. auf „Admin“), lässt es offen – auch wenn das getroffene Element während des Klicks ersetzt wird (Icon). (Test: navigation.component.spec.ts › NavigationComponent › Klick neben dem Menü › should keep the menu open on a click inside of it that does not navigate; … › should keep the menu open when the clicked element inside of it is replaced during the click)
* [x] Der Klick daneben schliesst auch dann, wenn das getroffene Element ihn abfängt (`stopPropagation`). (Test: navigation.component.spec.ts › NavigationComponent › Klick neben dem Menü › should close the menu even if the click is stopped on its way up)
* [x] Der Hamburger-Knopf öffnet das Menü weiterhin und schliesst es beim zweiten Klick; bei geschlossenem Menü bewirkt ein Klick daneben nichts. (Test: navigation.component.spec.ts › NavigationComponent › Klick neben dem Menü › should open the menu with the hamburger button, not close it right away; … › should ignore clicks while the menu is closed)

### Kopfzeile beim Scrollen
* [x] Die Kopfzeile wird über der Schwelle (mindestens 80 px, bei hoher Kopfzeile entsprechend mehr) schmal und unter 20 px wieder hoch; dazwischen behält sie ihren Zustand. Sie wechselt nicht hin und her, wenn die Scrollposition durch den Wechsel um den Höhenunterschied springt — auch nicht bei 390 px Breite mit mehrzeiligem Titel. (Test: navigation.component.spec.ts › NavigationComponent › Kopfzeile beim Scrollen › should become compact beyond 80px and tall again below 20px; Test: navigation.component.spec.ts › NavigationComponent › Kopfzeile beim Scrollen › should keep its state between the two thresholds instead of flickering; Test: navigation.component.spec.ts › NavigationComponent › Kopfzeile beim Scrollen › should set the compact class on the navbar; Test: navigation.component.spec.ts › NavigationComponent › Kopfzeile beim Scrollen › should widen the gap of the thresholds to the height the header loses; Test: navigation.component.spec.ts › NavigationComponent › Kopfzeile beim Scrollen › should measure the header anew after the window was resized; E2E: navigation.spec.ts › Navigation - Menü und Titel › should not flicker between tall and compact on a narrow screen)

### Titel
* [x] Icon, Titel und Name der Organisation stehen zusammen in einem Link auf `/startseite`. (Test: navigation.component.spec.ts › NavigationComponent › Titel › should wrap title text and icon in one link to the start page; … › should include the organization name in the link)
* [x] Ein Klick auf den Titel oder auf sein Icon führt von einer anderen Seite auf die Startseite. (Test: navigation.component.spec.ts › NavigationComponent › Titel › should navigate to the start page on a click on the title; … › should navigate to the start page on a click on the icon; E2E: navigation.spec.ts › Navigation - Menü und Titel › should lead to the start page via the title and via its icon)
* [x] Nach dem Klick auf den Titel von einer anderen Seite steht das Menü offen; auf der Startseite selbst schliesst der Klick ein offenes Menü nur. (Test: navigation.component.spec.ts › NavigationComponent › Titel › should leave the menu open after a click on the title from another page; … › should just close the open menu on a click on the title on the start page itself)

## 4. Nicht-funktionale Anforderungen (NFR)

### NFR-1: Performance
* n/a – reine Darstellung.

### NFR-2: Sicherheit
* Das Ausblenden ist **Bedienkomfort, keine Sicherheit**: Geschützt bleiben die Routen (`AuthGuard`, `data.permissions`) und die Endpunkte (`@PreAuthorize`).
* **Fachrollen:** siehe `Specs/Berechtigungen.md`.

### NFR-3: Kompatibilität
* Routen und URLs bleiben unverändert; Lesezeichen funktionieren weiter.

## 5. Edge Cases & Fehlerbehandlung
* Benutzer ohne jede der sechs Permissions → kein „Admin“ (theoretisch; `zev_user` hat `einheit:read` und `lizenzen:read`).
* Aufruf einer Admin-Seite per URL oder Neuladen → Untermenü beim Öffnen des Menüs aufgeklappt (FR-2.4).
* Klick auf die bereits aktive Seite ausserhalb von „Admin“ → keine Navigation; „Admin“ ist beim nächsten Öffnen des Menüs zugeklappt (FR-2.3).
* Klick auf den Titel auf der Startseite → keine Navigation; ein offenes Menü schliesst (FR-4.3).
* Rollen ändern sich in der Sitzung → wirkt erst nach erneutem Anmelden (Rollen stehen im Token, `PermissionDirective`).

## 6. Abhängigkeiten & betroffene Funktionalität
* **Voraussetzungen:** Untermenü-Variante im Design System (`navbar.css`), `PermissionDirective`, Permissions der Routen in `app.routes.ts`.
* **Betroffener Code:** `navigation.component.html/.ts` (Untermenü; `beiDokumentKlick` für FR-3; Titel-Link für FR-4), `icons.ts` (Icon `tool`), `navbar.css` (Untermenü, `.zev-navbar__title-link`), E2E-Helfer `oeffneUntermenue`/`navigateViaMenu` in `tests/helpers.ts`, E2E `tests/navigation.spec.ts`.
* **Datenmigration:** keine.

## 7. Abgrenzung / Out of Scope
* Weitere Untermenüs oder eine Umgruppierung der übrigen Einträge.
* Merken des Aufklapp-Zustands über das Schliessen des Menüs hinaus.
* Datenbank-Ansicht und Feature-Flags erscheinen weiterhin nicht im Menü.

## 8. Offene Fragen
* keine

## Anhang A – Entscheidungen und Verlauf

### A.1 Ursprüngliche Fassung (FR-1)
Die Spec bestand zuerst nur aus der Anforderung, dass Sprachwahl und Logout beim Überfahren wie die übrigen Einträge hervorgehoben werden („Das Menu soll einheitlich gestaltet werden“). Sie ist als FR-1 erhalten; die Spec wurde für das Admin-Untermenü auf die Struktur von `SPEC.md` gebracht.

### A.2 Warum ein Untermenü, obwohl das Nebenkosten-Untermenü entfernt wurde (FR-2, 17.10.2026)
Das Untermenü „Nebenkosten“ wurde entfernt, weil es die einzige echte Seite hinter einem zusätzlichen Klick verbarg. Hier ist der zusätzliche Klick gewollt: Die fünf Admin-Seiten werden selten gebraucht, und das Menü wird um vier Einträge kürzer. Die Untermenü-Mechanik (Komponente, Design System, E2E-Helfer) war dafür aufbewahrt worden.

### A.3 Zuklappen nach einem Klick ausserhalb (FR-2.3, 17.10.2026)
Vorher galt: „Admin“ ist standardmässig zugeklappt und klappt auf, wenn die aufgerufene Seite darin liegt. Einmal aufgeklappt, blieb es aber über jede Navigation hinweg offen – auch nach einem Klick auf einen Eintrag ausserhalb. Zugeklappt war es erst nach einem Neuladen. Gewünscht ist, dass sich ein Klick wie ein Neuladen verhält. Der Zustand ergibt sich deshalb jetzt bei jeder Navigation und bei jedem Öffnen des Menüs aus der aktuellen Seite.

### A.4 Einheiten im Untermenü (FR-2.1, 17.10.2026)
Zuerst lagen nur Solarverteilung, Systemmeldungen, Einstellungen, Übersetzungen und Lizenzen in „Admin“; „Einheiten“ stand in der ersten Ebene, und „Admin“ folgte darauf. Auch die Einheiten werden selten gepflegt. Sie stehen jetzt als Stammdaten zuoberst im Untermenü, und „Admin“ folgt auf „Statistik“.

### A.5 Messpunkt-Empfang im Untermenü (FR-2.1)
FR-2.1 und das erste Kriterium zum Untermenü nannten sechs Untereinträge. Mit `Specs/Messpunkt-Empfang.md` kam „Messpunkt-Empfang“ (`/messpunkt-empfang`, Icon `radio`) direkt nach „Einheiten“ dazu; die Tabelle und das Kriterium wurden erst am 26.12.2026 nachgeführt. Die Zahl der Permissions blieb bei sechs, weil der neue Eintrag `einheit:read` mit den Einheiten teilt.
