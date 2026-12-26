# Umsetzungsplan: Startseite

## Zusammenfassung

Implementierung einer neuen Startseite, die nach dem Login angezeigt wird. Die Seite zeigt ein passendes Bild (Sonnen-Illustration passend zum ZEV-Thema) und die Navigation ist standardmässig aufgeklappt, um dem Benutzer einen schnellen Überblick über die verfügbaren Funktionen zu geben.

---

## Betroffene Komponenten

| Typ | Datei | Aktion |
|-----|-------|--------|
| Angular Component | `frontend-service/src/app/components/startseite/startseite.component.ts` | Neu |
| Angular Component | `frontend-service/src/app/components/startseite/startseite.component.html` | Neu |
| Angular Component | `frontend-service/src/app/components/startseite/startseite.component.css` | Neu |
| Angular Routing | `frontend-service/src/app/app.routes.ts` | Änderung |
| Angular Navigation | `frontend-service/src/app/components/navigation/navigation.component.ts` | Änderung |
| Angular Navigation | `frontend-service/src/app/components/navigation/navigation.component.html` | Änderung |
| Asset | `frontend-service/src/assets/solar-home.svg` | Neu |
| Flyway Migration | `backend-service/src/main/resources/db/migration/V[XX]__Add_Startseite_Translations.sql` | Neu |

---

## Phasen-Tabelle

| Status | Phase | Beschreibung |
|--------|-------|--------------|
| [x] | 1. Asset erstellen | SVG-Bild für Startseite: `frontend-service/src/assets/solar-home.svg` |
| [x] | 2. Startseite-Komponente | Neue Komponente: `frontend-service/src/app/components/startseite/` |
| [x] | 3. Navigation anpassen | Logik für automatisches Aufklappen auf Startseite hinzufügen |
| [x] | 4. Routing anpassen | Redirect von `/` auf `/startseite` ändern |
| [x] | 5. Navigation-Link | Home-Icon als Link zur Startseite in Navigation hinzufügen |
| [x] | 6. Übersetzungen | Flyway-Migration für neue Übersetzungskeys |

---

## Detaillierte Umsetzung

### Phase 1: Asset erstellen

**Datei:** `frontend-service/src/assets/solar-home.svg`

Ein dekoratives SVG-Bild, das zum ZEV-Thema (Solarenergie/Eigenverbrauch) passt. Beispielsweise:
- Sonne mit Strahlen
- Haus mit Solarpanels
- Stilisiertes Energie-Symbol

Das Bild sollte die Projektfarben verwenden:
- Grün (#4CAF50) - Hauptfarbe
- Blau (#2196F3) - Akzentfarbe
- Gelb (#FFEB3B) - Sonnenfarbe

### Phase 2: Startseite-Komponente

**Dateien:**
- `frontend-service/src/app/components/startseite/startseite.component.ts`
- `frontend-service/src/app/components/startseite/startseite.component.html`
- `frontend-service/src/app/components/startseite/startseite.component.css`

```typescript
// startseite.component.ts
@Component({
  selector: 'app-startseite',
  standalone: true,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './startseite.component.html',
  styleUrls: ['./startseite.component.css']
})
export class StartseiteComponent implements OnInit {
  ngOnInit(): void {
    // Navigation aufklappen via Service oder Event
  }
}
```

```html
<!-- startseite.component.html -->
<div class="zev-container startseite">
  <div class="startseite__hero">
    <img src="assets/solar-home.svg" alt="ZEV Solar" class="startseite__image">
    <h1 class="startseite__title">
      <app-icon name="sun" size="lg"></app-icon>
      {{ 'WILLKOMMEN_ZEV' | translate }}
    </h1>
    <p class="startseite__subtitle">{{ 'STARTSEITE_BESCHREIBUNG' | translate }}</p>
  </div>
</div>
```

### Phase 3: Navigation anpassen

**Datei:** `frontend-service/src/app/components/navigation/navigation.component.ts`

Zwei Optionen:

**Option A: Router-basiert (empfohlen)**
```typescript
import { Router, NavigationEnd } from '@angular/router';

export class NavigationComponent implements OnInit {
  constructor(private router: Router) {}

  ngOnInit() {
    // Bei Navigation zur Startseite: Menu öffnen
    this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      if (event.url === '/' || event.url === '/startseite') {
        this.isMenuOpen = true;
      }
    });

    // Initial prüfen
    if (this.router.url === '/' || this.router.url === '/startseite') {
      this.isMenuOpen = true;
    }
  }
}
```

**Option B: Service-basiert**
Ein NavigationService, der den Menu-Status steuert.

### Phase 4: Routing anpassen

**Datei:** `frontend-service/src/app/app.routes.ts`

```typescript
export const routes: Routes = [
  { path: '', redirectTo: '/startseite', pathMatch: 'full' },
  { path: 'startseite', component: StartseiteComponent, canActivate: [AuthGuard], data: { roles: ['zev', 'zev_admin'] } },
  // ... bestehende Routes
];
```

### Phase 5: Navigation-Link

**Datei:** `frontend-service/src/app/components/navigation/navigation.component.html`

Home-Icon als ersten Link in der Navigation hinzufügen:

```html
<li>
  <a routerLink="/startseite" routerLinkActive="zev-navbar__link--active" class="zev-navbar__link"
    (click)="closeMenu()">
    <app-icon name="home"></app-icon>
    {{ 'STARTSEITE' | translate }}
  </a>
</li>
```

### Phase 6: Übersetzungen

**Datei:** `backend-service/src/main/resources/db/migration/V[XX]__Add_Startseite_Translations.sql`

```sql
INSERT INTO zev.translation (key, deutsch, englisch) VALUES
('STARTSEITE', 'Startseite', 'Home'),
('WILLKOMMEN_ZEV', 'Willkommen bei ZEV Management', 'Welcome to ZEV Management'),
('STARTSEITE_BESCHREIBUNG', 'Verwalten Sie Ihre Solarstrom-Gemeinschaft effizient und fair.', 'Manage your solar energy community efficiently and fairly.')
ON CONFLICT (key) DO NOTHING;
```

---

## Validierungen

### Frontend-Validierungen
- Keine spezifischen Validierungen erforderlich (reine Anzeigeseite)

### Backend-Validierungen
- Keine (kein Backend-Code erforderlich)

---

## Offene Punkte / Annahmen

1. **Annahme:** Die Navigation wird nur auf der Startseite automatisch aufgeklappt, nicht auf anderen Seiten
2. **Annahme:** Das SVG-Bild wird als statisches Asset eingebunden (kein dynamischer Inhalt)
3. **Annahme:** Die Startseite ist für alle authentifizierten Benutzer zugänglich (Rollen: `zev`, `zev_admin`)
4. **Entschieden:** Ein Home-Icon wird als erster Link in der Navigation hinzugefügt
5. **Entschieden:** Das Bild wird als SVG-Illustration erstellt (passend zum ZEV-Thema)
6. **Annahme:** Das SVG-Bild ist responsiv und passt sich der Bildschirmgrösse an

---

## Nachtrag — Beim Laden der Seite bleibt das Menü zu (17.09.2026)

Das Menü klappt auf der Startseite weiterhin auf, **aber nicht beim Laden oder Neuladen der
Seite**. Ein Reload soll die Seite zeigen, nicht ein Menü, das man erst wegklickt — und das nach
jedem weiteren Reload wiederkommt.

**Es genügte nicht, den Aufruf in `ngOnInit` wegzulassen.** Der Router führt beim Laden selbst eine
erste Navigation aus, und die löst dasselbe `NavigationEnd` aus wie ein Klick im Menü. Der Aufruf
in `ngOnInit` war also nur der eine von **zwei** Auslösern; ohne den zweiten wäre die Änderung
wirkungslos geblieben und hätte am Bildschirm genauso ausgesehen wie vorher.

Gelöst über einen Merker (`ersteNavigationSteht`), der das erste `NavigationEnd` überspringt.
Danach gilt die ursprüngliche Regel unverändert: Navigation zur Startseite klappt das Menü auf.

**Das Untermenü bleibt davon unberührt** und klappt auch beim Laden auf — sonst wäre der aktive
Eintrag nach einem Reload nicht sichtbar.

**Nebenwirkung auf die E2E-Tests:** `navigateViaMenu` ruft `navigateToHome` und danach
`openHamburgerMenu`, das den Hamburger **umschaltet**. Bisher war das Menü nach `goto('/')` bereits
offen, der Klick schloss es also — der Helfer fängt das über seinen `goto`-Rueckfall ab
(`helpers.ts`). Jetzt öffnet derselbe Klick das Menü wirklich.

**Nachgewiesen** (17.09.2026): Die vollständige E2E-Suite lief nach dem Rebuild durch — 492 Tests
grün, 90 übersprungen, keiner gescheitert. Der `goto`-Rückfall in `navigateViaMenu` wird damit
nicht mehr gebraucht, um die Menünavigation zu retten; er bleibt als Absicherung stehen.

## Nachtrag — Spring-Boot- und Angular-Version (26.10.2026)

Die Versionszeile zeigt zusätzlich `Spring Boot <x.y.z>` (Backend, `SpringBootVersion.getVersion()`
über `GET /api/version` → `springBootVersion`) und `Angular <x.y.z>` (`VERSION.full` aus
`@angular/core`, im Browser). Template auf ` · `-getrennte Teile umgestellt; die Angular-Version steht
auch, wenn `/api/version` scheitert. Keine Migration (Eigennamen, keine Übersetzung). Tests:
`VersionServiceTest` (5), `VersionControllerTest` (2), `ControllerAuthorizationTest` (+2),
`startseite.component.spec.ts` (5), `version.service.spec.ts` (2) – zur Versionszeile gab es
bisher keine Tests.

## Nachtrag — Reihenfolge der Versionszeile (26.10.2026)

Reihenfolge auf `Spring Boot · Angular · Datenbank-Version · Build` umgestellt (Anpassung des Users).
Die Trenner hängen jetzt am Angular zugewandten Teil, sonst blieb bei fehlendem Build-Datum oder
gescheitertem `/api/version` ein ` · ` am Zeilenende. Tests angepasst, einer neu
(`should not leave a separator at either end when only the build time is missing`).

## Nachtrag — Kachel-Navigation (26.12.2026)

Kacheln nach dem Vorbild von `gluebudget` (FR-5): Einspeisesteuerung (nur mit Feature-Flag),
Messwerte-Grafik, Statistik.

| Bereich | Änderung |
|---|---|
| Design System | neu `components/tile/tile.css` (`.zev-tile-grid`, `.zev-tile`, `.zev-tile__label`), in `components/index.css` eingebunden; Demo «Tiles» im Showcase; Zeile in `Specs/generell.md` |
| Startseite | `STARTSEITE_KACHELN` (Ziel, Key, Icon); `kacheln` filtert nach `data.permissions` und `data.featureFlag` der Route; Bereich `.startseite__funktionen`, `.startseite__inhalt` zentriert Begrüssung und Kacheln |
| Navigation | `setzeMenueBeiNavigation` (vorher `oeffneMenueBeiNavigation`): Menü offen genau auf der Startseite, beim Wechsel auf eine andere Seite zu |
| Datenbank | `V197__Add_Startseite_Funktionen_Translation.sql` (`STARTSEITE_FUNKTIONEN`) |
| Tests | `startseite.component.spec.ts` (+9), `navigation.component.spec.ts` (+3), E2E `tests/startseite.spec.ts` (2, nur lesend) |

`grantedRolesAus` in `utils/permissions.ts` liefert die Rollen aus dem Token für Direktive und
Startseite (vorher eine private Methode der `PermissionDirective`).

Abweichungen von `gluebudget`: Die Kachel steht im hellen Thema auf einem eigenen dunkleren Grün
(`#2e7d32`, Kontrast zur weissen Schrift 5.1:1; auf `--color-primary` wären es 2.8:1, auf
`--color-primary-dark` 4.1:1), im dunklen auf `--color-primary-dark` (4.8:1) und ist 160 statt 140 px gross, damit «Einspeisesteuerung»
auf eine Zeile passt; die Trennstellen-Markierung `&shy;` wurde deshalb nicht übernommen. Statt eines
eigenen Menü-Service schliesst die Navigation das Menü bei jedem Wechsel weg von der Startseite.

## Nachtrag — Hover der Kacheln (26.12.2026)

Wie in `gluebudget` wechselt die Kachel beim Überfahren auch die Hintergrundfarbe (zusätzlich zu
Schatten und Anheben): im hellen Thema auf `#1b5e20`, im dunklen auf `--color-primary-hover` – jeweils
in die Richtung, in der der Kontrast zur Schrift steigt. Nur `tile.css`, kein neues Verhalten.
