import { Component, OnInit, inject, OnDestroy, HostListener, ChangeDetectionStrategy, ElementRef, NgZone, ViewChild } from '@angular/core';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

import Keycloak from 'keycloak-js';
import { AuthService } from '../../services/auth.service';
import { ThemeService } from '../../services/theme.service';
import { TranslationService } from '../../services/translation.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconComponent } from '../icon/icon.component';
import { FeatureFlagDirective } from '../../directives/feature-flag.directive';
import { PermissionDirective } from '../../directives/permission.directive';
import { routes } from '../../app.routes';

/** Ein Untereintrag des Menüs: Route, Beschriftung (Translation-Key), Icon und Permissions. */
export interface MenueEintrag {
  route: string;
  key: string;
  icon: string;
  permissions: string[];
}

/**
 * Die Permissions einer Route, gelesen aus der Routen-Konfiguration.
 *
 * <p>Eine Quelle für Menü und `AuthGuard`: Stünden sie hier ein zweites Mal, könnte das Menü
 * einen Eintrag zeigen, den die Route abweist - oder umgekehrt.
 */
function permissionsDerRoute(route: string): string[] {
  const pfad = route.replace(/^\//, '');
  return (routes.find(r => r.path === pfad)?.data?.['permissions'] as string[] | undefined) ?? [];
}

function eintrag(route: string, key: string, icon: string): MenueEintrag {
  return { route, key, icon, permissions: permissionsDerRoute(route) };
}

/** Ab dieser Scrollposition (px) wird die Kopfzeile frühestens schmal; bei hoher Kopfzeile später, siehe `kompaktAb()`. */
const KOMPAKT_AB = 80;
/** Unter dieser Scrollposition (px) wird sie wieder hoch. */
const HOCH_AB = 20;
/**
 * Niedriger wird die schmale Kopfzeile nie (gemessen: 61 px). Aus der Höhe der hohen Kopfzeile
 * minus diesem Wert ergibt sich, um wie viel die Seite beim Schmalwerden höchstens kürzer wird.
 */
const SCHMAL_MINDESTENS = 50;
/** Reserve über dem Höhenunterschied, damit die Position nach dem Wechsel nicht auf der Schwelle liegt. */
const RESERVE = 20;

@Component({
  selector: 'app-navigation',
  standalone: true,
  imports: [RouterModule, TranslatePipe, IconComponent, FeatureFlagDirective, PermissionDirective],
  templateUrl: './navigation.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./navigation.component.css']
})
export class NavigationComponent implements OnInit, OnDestroy {
  /**
   * Angezeigter Benutzername - aus dem Token, nicht ueber `loadUserProfile()`.
   *
   * <p>`loadUserProfile()` fragt die Account-API (`/realms/zev/account`) ab, und die antwortet
   * mit 401. keycloak-js 26 wirft dann; der Fehler brach `ngOnInit` nach dem `await` ab, und
   * Organisation, Sprache, Admin-Untermenue und Router-Abonnement wurden nie gesetzt (Angular-22-
   * Upgrade, 26.10.2026). Die Namens-Claims stehen ohnehin im Token.
   */
  userName = '';
  currentLang = 'de';
  organizationName: string | null = null;
  private readonly keycloak = inject(Keycloak);
  private readonly router = inject(Router);
  private routerSubscription: Subscription | null = null;

  private readonly ngZone = inject(NgZone);
  private readonly authService = inject(AuthService);
  private readonly themeService = inject(ThemeService);

  readonly isDarkMode = this.themeService.isDarkMode;

  isMenuOpen = false;
  isCompact = false;

  /**
   * Ob das erste `NavigationEnd` noch aussteht.
   *
   * <p>Beim Laden der Seite fuehrt der Router eine erste Navigation aus, die genauso ein
   * `NavigationEnd` ausloest wie ein Klick im Menue. Beides liesse sich sonst nicht
   * auseinanderhalten - und genau daran haengt, ob das Menue beim Neuladen aufspringt.
   */
  private ersteNavigationSteht = true;

  /**
   * Die selten gebrauchten Seiten im Untermenü "Admin", in Anzeigereihenfolge
   * (Specs/Hamburgermenü.md, FR-2).
   */
  readonly adminEintraege: MenueEintrag[] = [
    eintrag('/einheiten', 'EINHEITEN_VERWALTUNG', 'home'),
    eintrag('/messpunkt-empfang', 'MESSPUNKT_EMPFANG', 'radio'),
    eintrag('/solar-calculation', 'SOLAR_DISTRIBUTION', 'zap'),
    eintrag('/systemmeldungen', 'SYSTEMMELDUNGEN', 'file-text'),
    eintrag('/einstellungen', 'EINSTELLUNGEN', 'settings'),
    eintrag('/translations', 'TRANSLATION_EDITOR', 'globe'),
    eintrag('/lizenzen', 'LIZENZEN', 'shield')
  ];

  /** "Admin" erscheint mit einer dieser Permissions - also mit mindestens einem Untereintrag. */
  readonly adminPermissions: string[] =
    [...new Set(this.adminEintraege.flatMap(e => e.permissions))];

  /**
   * Aufklapp-Zustand von "Admin": zugeklappt, ausser die aktuelle Seite liegt darin. Ein Klick auf
   * "Admin" schaltet um - bis zur naechsten Navigation oder zum naechsten Oeffnen des Menues.
   */
  isAdminOpen = false;

  @ViewChild('menue') private menue?: ElementRef<HTMLElement>;
  @ViewChild('menueKnopf') private menueKnopf?: ElementRef<HTMLElement>;

  @ViewChild('kopfzeile') private kopfzeile?: ElementRef<HTMLElement>;
  /** Grösste gemessene Höhe der **hohen** Kopfzeile bei der aktuellen Fensterbreite. */
  private hoheHoehe = 0;

  /**
   * Die Kopfzeile wird beim Scrollen schmal (Specs/Hamburgermenü.md, FR-5) — mit **zwei** Schwellen:
   * schmal erst über {@link kompaktAb}, wieder hoch erst unter {@link HOCH_AB}.
   *
   * Mit einer einzigen Schwelle zitterte sie: Die schmale Kopfzeile ist niedriger, und der Browser
   * hält den Inhalt an seiner Stelle, indem er die Scrollposition um den Höhenunterschied
   * verschiebt. Die Position fiel so unter die Schwelle, die Kopfzeile wurde hoch, die Position
   * stieg wieder darüber — im Takt der Scroll-Ereignisse. Der Abstand der Schwellen muss deshalb
   * grösser sein als der Höhenunterschied, und der ist nicht fest: 14 px auf breiten Anzeigen, 86 px
   * bei 390 px Breite, wo der Titel hoch vier und schmal zwei Zeilen braucht.
   */
  @HostListener('window:scroll')
  onWindowScroll(): void {
    this.messeHoheKopfzeile();
    if (window.scrollY > this.kompaktAb()) {
      this.isCompact = true;
    } else if (window.scrollY < HOCH_AB) {
      this.isCompact = false;
    }
  }

  /** Eine andere Fensterbreite bricht den Titel anders um: Die gemessene Höhe gilt nicht mehr. */
  @HostListener('window:resize')
  onWindowResize(): void {
    this.hoheHoehe = 0;
    this.messeHoheKopfzeile();
  }

  /**
   * Merkt sich die Höhe der hohen Kopfzeile — das **Maximum**, weil der Wechsel von schmal zu hoch
   * animiert ist und die Höhe unterwegs noch zu klein wäre.
   */
  private messeHoheKopfzeile(): void {
    if (!this.isCompact) {
      this.hoheHoehe = Math.max(this.hoheHoehe, this.kopfzeile?.nativeElement.offsetHeight ?? 0);
    }
  }

  /**
   * Die Schwelle zum Schmalwerden: {@link HOCH_AB} plus der grösste mögliche Höhenunterschied plus
   * Reserve, mindestens {@link KOMPAKT_AB}. So liegt die Position nach dem Schmalwerden noch über
   * {@link HOCH_AB} und nach dem Hochwerden noch unter dieser Schwelle.
   */
  private kompaktAb(): number {
    return Math.max(KOMPAKT_AB, HOCH_AB + (this.hoheHoehe - SCHMAL_MINDESTENS) + RESERVE);
  }

  /**
   * Ein Klick neben dem geoeffneten Menue schliesst es (Specs/Hamburgermenü.md, FR-3).
   *
   * <p>Ausgenommen sind das Menue selbst - seine Eintraege schliessen beim Klick selbst, "Admin"
   * klappt nur auf - und der Hamburger-Knopf, der in `toggleMenu` umschaltet.
   *
   * <p><b>Wie im Kebab-Menue in der Capture-Phase und ausserhalb der Zone</b>, nicht als
   * `@HostListener('document:click')`:
   * <ul>
   *   <li>Der Weg des Klicks (`composedPath`) steht beim Ausloesen fest. `contains(event.target)`
   *       waere falsch, sobald das getroffene Element bis zum Dokument aus dem DOM verschwunden
   *       ist - ein Icon zeichnet seine Linien bei jeder Aenderungserkennung neu, ein Klick genau
   *       auf eine Linie von "Admin" haette das Menue geschlossen.</li>
   *   <li>Ein `stopPropagation` unterwegs (Spaltengriff der Tabellen) haelt den Klick nicht auf.</li>
   *   <li>Ausserhalb der Zone loest nicht jeder Klick in der Anwendung eine Aenderungserkennung
   *       aus - nur der, der das Menue wirklich schliesst.</li>
   * </ul>
   */
  private readonly beiDokumentKlick = (event: MouseEvent): void => {
    if (!this.isMenuOpen) {
      return;
    }
    const weg = event.composedPath();
    if ((this.menue && weg.includes(this.menue.nativeElement))
        || (this.menueKnopf && weg.includes(this.menueKnopf.nativeElement))) {
      return;
    }
    this.ngZone.run(() => this.closeMenu());
  };

  constructor(
    public translationService: TranslationService
  ) { }

  ngOnInit(): void {
    if (this.keycloak.authenticated) {
      this.userName = this.extractUserName();
      this.extractOrganization();
    }
    this.currentLang = this.translationService.currentLang();

    // Beim Laden der Seite NUR den Zustand des Untermenues setzen - das Hauptmenue bleibt zu (siehe
    // setzeMenueBeiNavigation).
    this.setzeUntermenueFuer(this.router.url);

    this.ngZone.runOutsideAngular(() => document.addEventListener('click', this.beiDokumentKlick, true));

    // Listen for route changes
    this.routerSubscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    // eslint-disable-next-line no-restricted-syntax -- Router-Events kennen keinen Fehlerfall
    ).subscribe((event: NavigationEnd) => {
      this.setzeMenueBeiNavigation(event.urlAfterRedirects || event.url);
    });
  }

  ngOnDestroy() {
    document.removeEventListener('click', this.beiDokumentKlick, true);
    if (this.routerSubscription) {
      this.routerSubscription.unsubscribe();
    }
  }

  /**
   * Klappt auf der Startseite das Menue auf - aber <b>nicht</b> beim Laden der Seite - und auf
   * jeder anderen Seite zu.
   *
   * <p>Auf der Startseite soll das Menue offen sein: Es gibt dort den Ueberblick ueber die
   * verfuegbaren Funktionen (`Specs/Startseite.md`, FR-1.3 und FR-5.4). Beim <b>Neuladen</b> stoert das jedoch - man will die
   * Seite sehen, nicht ein Menue wegklicken, und vor allem verschwindet es beim Reload nicht,
   * sondern kommt zurueck.
   *
   * <p><b>Warum ein Merker und keine Pruefung in `ngOnInit`:</b> Der Router fuehrt beim Laden
   * selbst eine erste Navigation aus, die hier ankommt wie ein Klick. Es genuegt also nicht, den
   * Aufruf in `ngOnInit` wegzulassen - das erste `NavigationEnd` haette das Menue trotzdem
   * geoeffnet.
   */
  private setzeMenueBeiNavigation(url: string): void {
    this.setzeUntermenueFuer(url);

    if (this.ersteNavigationSteht) {
      this.ersteNavigationSteht = false;
      return;
    }
    // Auf der Startseite auf, auf jeder anderen Seite zu: Sonst bliebe das dort geoeffnete Menue
    // nach dem Klick auf eine Kachel ueber der Zielseite liegen (Specs/Startseite.md, FR-5.4). Die
    // Eintraege des Menues schliessen es beim Klick ohnehin selbst.
    this.isMenuOpen = url === '/' || url === '/startseite';
  }

  /**
   * Setzt "Admin" auf den Zustand, den die Seite vorgibt: aufgeklappt genau dann, wenn sie darin
   * liegt (FR-2.3, FR-2.4).
   *
   * <p>Beim Laden, nach jeder Navigation und beim Oeffnen des Menues - so verhaelt sich das Menue
   * nach einem Klick wie nach einem Reload. Das Oeffnen braucht es zusaetzlich: Ein Klick auf die
   * bereits aktive Seite loest keine Navigation aus.
   */
  private setzeUntermenueFuer(url: string): void {
    this.isAdminOpen = this.adminEintraege.some(e => url === e.route
        || url.startsWith(e.route + '/') || url.startsWith(e.route + '?'));
  }

  private extractOrganization(): void {
    try {
      const token = this.keycloak.tokenParsed;
      // Keycloak Organizations liefert den Claim "organization" (Singular):
      // { "<alias>": { "id": "uuid", "displayName": ["Name"] } }
      const organizations = token?.['organization'] as
        | Record<string, { id?: string; displayName?: string[] }>
        | undefined;
      if (organizations) {
        const aliases = Object.keys(organizations);
        if (aliases.length > 0) {
          const alias = aliases[0];
          // Optionalen Anzeigenamen (displayName) verwenden, sonst Alias als Fallback
          const displayName = organizations[alias]?.displayName?.[0];
          this.organizationName = displayName?.trim() || alias;
        }
      }
    } catch (e) {
      console.warn('Could not extract organization from token', e);
    }
  }

  /** Vor- und Nachname aus dem Token, sonst der Benutzername. */
  private extractUserName(): string {
    const token = this.keycloak.tokenParsed;
    const firstName = (token?.['given_name'] as string | undefined) || '';
    const lastName = (token?.['family_name'] as string | undefined) || '';
    const fullName = `${firstName} ${lastName}`.trim();
    return fullName || (token?.['preferred_username'] as string | undefined) || '';
  }


  logout() {
    this.closeMenu();
    // Notify the backend while the token is still valid, then always redirect to the
    // Keycloak logout - even if the notification fails - so the user can always log out.
    this.authService.notifyLogout().subscribe({
      next: () => this.keycloak.logout(),
      error: () => this.keycloak.logout()
    });
  }

  toggleDarkMode(): void {
    this.themeService.toggleTheme();
  }

  switchLanguage() {
    this.currentLang = this.currentLang === 'de' ? 'en' : 'de';
    this.translationService.setLanguage(this.currentLang as 'de' | 'en');
    this.closeMenu();
  }

  toggleMenu() {
    this.isMenuOpen = !this.isMenuOpen;
    if (this.isMenuOpen) {
      this.setzeUntermenueFuer(this.router.url);
    }
  }

  closeMenu() {
    this.isMenuOpen = false;
  }

  /**
   * Klappt "Admin" auf/zu. Der Elterneintrag ist ein Button, kein Link: Er navigiert nicht.
   */
  toggleAdmin(): void {
    this.isAdminOpen = !this.isAdminOpen;
  }
}
