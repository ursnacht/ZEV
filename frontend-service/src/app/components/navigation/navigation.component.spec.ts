import { Component, signal, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import { provideRouter, Router } from '@angular/router';
import Keycloak from 'keycloak-js';
import { of } from 'rxjs';
import { NavigationComponent } from './navigation.component';
import { AuthService } from '../../services/auth.service';
import { FeatureFlagService } from '../../services/feature-flag.service';
import { ThemeService } from '../../services/theme.service';
import { TranslationService } from '../../services/translation.service';

/** Ziel jeder Navigation im Test - die echten Seiten braucht es nicht. */
@Component({ standalone: true, changeDetection: ChangeDetectionStrategy.Eager,
 template: '' })
class LeereSeite {}

/**
 * Tests des Untermenüs "Admin" (Specs/Hamburgermenü.md, FR-2).
 *
 * <p>Die Rollen kommen wie im Betrieb aus dem Token (`realmAccess`); die Permissions der
 * Untereinträge liest die Komponente aus `app.routes.ts`.
 */
describe('NavigationComponent', () => {
  let fixture: ComponentFixture<NavigationComponent>;
  let component: NavigationComponent;

  const ALLE_ADMIN_PERMISSIONS = [
    'einheit:read', 'messwerte:write', 'systemmeldungen:read', 'einstellungen:write', 'translations:manage',
    'lizenzen:read'
  ];

  /** Kein `createSpyObj`: Die Direktive liest Felder (`realmAccess`), keine Methoden. */
  const keycloakMit = (rollen: string[]): Keycloak => ({
    authenticated: false,
    realmAccess: { roles: rollen },
    resourceAccess: {}
  } as unknown as Keycloak);

  /**
   * Baut die Komponente je Test statt in `beforeEach`: Rollen und aufgerufene URL wirken schon in
   * `ngOnInit` und unterscheiden sich von Test zu Test.
   */
  const baue = async (rollen: string[], url = '/', keycloak: Keycloak = keycloakMit(rollen)): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [NavigationComponent],
      providers: [
        provideRouter([{ path: '**', component: LeereSeite }]),
        { provide: Keycloak, useValue: keycloak },
        { provide: AuthService, useValue: { notifyLogout: () => of(void 0) } },
        { provide: ThemeService, useValue: { isDarkMode: signal(false), toggleTheme: () => {} } },
        { provide: FeatureFlagService, useValue: { isEnabled: () => false } },
        {
          provide: TranslationService,
          useValue: { translate: (k: string) => k, currentLang: () => 'de', setLanguage: () => {} }
        }
      ]
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue(url);

    fixture = TestBed.createComponent(NavigationComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const adminToggle = (): HTMLButtonElement | null =>
    el().querySelector('.zev-navbar__submenu-toggle');
  const submenu = (): HTMLElement | null => el().querySelector('.zev-navbar__submenu');
  const hrefs = (wurzel: Element | null): string[] =>
    Array.from(wurzel?.querySelectorAll('a') ?? []).map(a => a.getAttribute('href') ?? '');

  describe('Admin-Untermenü', () => {
    it('should list the seven admin entries in order inside the submenu', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);

      expect(adminToggle()?.textContent).toContain('ADMIN');
      expect(hrefs(submenu())).toEqual([
        '/einheiten', '/messpunkt-empfang', '/solar-calculation', '/systemmeldungen', '/einstellungen',
        '/translations', '/lizenzen'
      ]);
      // In der ersten Ebene steht keiner davon mehr
      const ersteEbene = Array.from(el().querySelectorAll('.zev-navbar__menu > li > a'))
        .map(a => a.getAttribute('href'));
      for (const href of hrefs(submenu())) {
        expect(ersteEbene).not.toContain(href);
      }
    });

    it('should place Messpunkt-Empfang directly after Einheiten with icon radio', async () => {
      // Specs/Messpunkt-Empfang.md, FR-2.1
      await baue(ALLE_ADMIN_PERMISSIONS);

      const index = component.adminEintraege.findIndex(e => e.route === '/messpunkt-empfang');
      expect(component.adminEintraege[index - 1].route).toBe('/einheiten');
      expect(component.adminEintraege[index]).toEqual(expect.objectContaining({
        key: 'MESSPUNKT_EMPFANG', icon: 'radio', permissions: ['einheit:read']
      }));
    });

    it('should show only the entries the user is permitted to open', async () => {
      // Wie zev_user: alle *:read, keine Schreibrechte
      await baue(['systemmeldungen:read', 'lizenzen:read']);

      expect(adminToggle()).not.toBeNull();
      expect(hrefs(submenu())).toEqual(['/systemmeldungen', '/lizenzen']);
    });

    it('should hide Admin when no entry is permitted', async () => {
      await baue(['tarife:manage']);

      expect(adminToggle()).toBeNull();
      expect(submenu()).toBeNull();
    });

    it('should start collapsed and toggle on click', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);

      expect(component.isAdminOpen).toBe(false);
      expect(submenu()?.classList.contains('zev-navbar__submenu--open')).toBe(false);
      expect(adminToggle()?.getAttribute('aria-expanded')).toBe('false');

      adminToggle()!.click();
      fixture.detectChanges();
      expect(submenu()?.classList.contains('zev-navbar__submenu--open')).toBe(true);
      expect(adminToggle()?.getAttribute('aria-expanded')).toBe('true');

      adminToggle()!.click();
      fixture.detectChanges();
      expect(submenu()?.classList.contains('zev-navbar__submenu--open')).toBe(false);
    });

    it('should open the submenu when the current page lies in it', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS, '/einstellungen');

      expect(component.isAdminOpen).toBe(true);
      expect(submenu()?.classList.contains('zev-navbar__submenu--open')).toBe(true);
    });

    it('should keep the submenu closed on a page outside of it', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS, '/statistik');

      expect(component.isAdminOpen).toBe(false);
    });

    it('should collapse Admin after navigating to a page outside of it', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);
      const router = TestBed.inject(Router);
      component.toggleAdmin();
      expect(component.isAdminOpen).toBe(true);

      await router.navigateByUrl('/statistik');

      expect(component.isAdminOpen).toBe(false);
    });

    it('should keep Admin open after navigating to a page inside of it', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);
      const router = TestBed.inject(Router);
      component.toggleAdmin();

      await router.navigateByUrl('/einstellungen');

      expect(component.isAdminOpen).toBe(true);
    });

    it('should collapse a manually opened Admin when the menu is opened again', async () => {
      // Ein Klick auf die bereits aktive Seite navigiert nicht - das erneute Oeffnen setzt zurueck
      await baue(ALLE_ADMIN_PERMISSIONS, '/statistik');
      component.toggleMenu();
      component.toggleAdmin();
      component.closeMenu();

      component.toggleMenu();

      expect(component.isAdminOpen).toBe(false);
    });

    it('should take the permissions of the entries from the routes', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);

      // Einheiten und Messpunkt-Empfang teilen sich einheit:read (Specs/Messpunkt-Empfang.md)
      expect(component.adminEintraege.map(e => e.permissions)).toEqual(
        [ALLE_ADMIN_PERMISSIONS[0], ...ALLE_ADMIN_PERMISSIONS].map(p => [p]));
      expect(component.adminPermissions).toEqual(ALLE_ADMIN_PERMISSIONS);
    });
  });

  /** Specs/Startseite.md, FR-5.4: Das Menü steht auf der Startseite offen, sonst nirgends. */
  describe('Hauptmenü bei Navigation', () => {
    it('should stay closed on the first navigation (page load)', async () => {
      await baue([]);
      await TestBed.inject(Router).navigateByUrl('/startseite');

      expect(component.isMenuOpen).toBe(false);
    });

    it('should open on a later navigation to the start page', async () => {
      await baue([]);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/statistik');

      await router.navigateByUrl('/startseite');

      expect(component.isMenuOpen).toBe(true);
    });

    it('should close when leaving the start page, e.g. via a tile', async () => {
      await baue([]);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/statistik');
      await router.navigateByUrl('/startseite');
      expect(component.isMenuOpen).toBe(true);

      await router.navigateByUrl('/chart');

      expect(component.isMenuOpen).toBe(false);
    });
  });

  /** Specs/Hamburgermenü.md, FR-3: Ein Klick neben dem geöffneten Menü schliesst es. */
  describe('Klick neben dem Menü', () => {
    const hamburger = (): HTMLButtonElement => el().querySelector('.zev-hamburger[aria-label="Menu"]')!;

    it('should close the open menu on a click outside of it', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);
      hamburger().click();
      expect(component.isMenuOpen).toBe(true);

      // Irgendwo auf der Seite, ausserhalb der Navigation
      document.body.click();
      fixture.detectChanges();

      expect(component.isMenuOpen).toBe(false);
      expect(el().querySelector('.zev-navbar__menu--open')).toBeNull();
    });

    it('should close the open menu on a click in the navbar next to the menu', async () => {
      await baue([]);
      hamburger().click();
      expect(component.isMenuOpen).toBe(true);

      (el().querySelector('.zev-navbar__container') as HTMLElement).click();

      expect(component.isMenuOpen).toBe(false);
    });

    it('should open the menu with the hamburger button, not close it right away', async () => {
      await baue([]);

      hamburger().click();
      expect(component.isMenuOpen).toBe(true);

      // Auch ein Klick auf einen Strich des Knopfs zählt zum Knopf
      (hamburger().querySelector('.bar') as HTMLElement).click();
      expect(component.isMenuOpen).toBe(false);
    });

    it('should keep the menu open on a click inside of it that does not navigate', async () => {
      await baue(ALLE_ADMIN_PERMISSIONS);
      hamburger().click();
      fixture.detectChanges();

      adminToggle()!.click();
      (el().querySelector('.zev-navbar__menu') as HTMLElement).click();

      expect(component.isMenuOpen).toBe(true);
      expect(component.isAdminOpen).toBe(true);
    });

    it('should keep the menu open when the clicked element inside of it is replaced during the click', async () => {
      // Wie ein Icon, das seine Linien bei der Änderungserkennung neu zeichnet: Das getroffene
      // Element hängt nicht mehr im DOM, wenn der Klick beim Dokument ankommt.
      await baue(ALLE_ADMIN_PERMISSIONS);
      hamburger().click();
      const linie = document.createElement('span');
      adminToggle()!.appendChild(linie);
      linie.addEventListener('click', () => linie.remove());

      linie.click();

      expect(linie.isConnected).toBe(false);
      expect(component.isMenuOpen).toBe(true);
    });

    it('should close the menu even if the click is stopped on its way up', async () => {
      // z.B. der Spaltengriff der Tabellen (column-resize.directive.ts) ruft stopPropagation
      await baue([]);
      hamburger().click();
      const griff = document.createElement('span');
      document.body.appendChild(griff);
      griff.addEventListener('click', event => event.stopPropagation());

      griff.click();
      griff.remove();

      expect(component.isMenuOpen).toBe(false);
    });

    it('should stop listening after destroy', async () => {
      await baue([]);
      hamburger().click();

      fixture.destroy();
      document.body.click();

      expect(component.isMenuOpen).toBe(true);
    });

    it('should ignore clicks while the menu is closed', async () => {
      await baue([]);

      document.body.click();

      expect(component.isMenuOpen).toBe(false);
    });
  });

  // Specs/Hamburgermenü.md, FR-5: schmale Kopfzeile beim Scrollen, ohne Zittern
  describe('Kopfzeile beim Scrollen', () => {
    const scrolleAuf = (position: number): void => {
      Object.defineProperty(window, 'scrollY', { value: position, configurable: true });
      component.onWindowScroll();
    };

    beforeEach(async () => {
      await baue([]);
    });

    afterEach(() => {
      Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    });

    it('should become compact beyond 80px and tall again below 20px', () => {
      scrolleAuf(80);
      expect(component.isCompact).toBe(false);
      scrolleAuf(81);
      expect(component.isCompact).toBe(true);

      scrolleAuf(20);
      expect(component.isCompact).toBe(true);
      scrolleAuf(19);
      expect(component.isCompact).toBe(false);
    });

    it('should widen the gap of the thresholds to the height the header loses', () => {
      // Gemessen bei 390px Breite: hoch 147px (Titel auf vier Zeilen), schmal 61px. Der Browser
      // verschiebt die Scrollposition beim Wechsel um diese 86px - mit den festen Schwellen 20/80
      // sprang sie zwischen 4 und 90 und die Kopfzeile wechselte 60-mal je Sekunde.
      const kopf: HTMLElement = fixture.nativeElement.querySelector('.zev-navbar');
      let hoehe = 147;
      Object.defineProperty(kopf, 'offsetHeight', { get: () => hoehe, configurable: true });

      scrolleAuf(90);
      expect(component.isCompact).toBe(false);
      // Schwelle: 20 + (147 - 50) + 20 = 137
      scrolleAuf(137);
      expect(component.isCompact).toBe(false);
      scrolleAuf(138);
      expect(component.isCompact).toBe(true);

      // Die Position faellt um 86 auf 52: ueber 20, bleibt schmal.
      hoehe = 61;
      scrolleAuf(52);
      expect(component.isCompact).toBe(true);

      // Hoch bei 19; waehrend der Animation ist die Kopfzeile erst 70px hoch, die Position
      // springt um 86 auf 105 - unter 137, bleibt hoch. Die kleinere Zwischenhoehe zaehlt nicht.
      scrolleAuf(19);
      expect(component.isCompact).toBe(false);
      hoehe = 70;
      scrolleAuf(105);
      expect(component.isCompact).toBe(false);
    });

    it('should measure the header anew after the window was resized', () => {
      const kopf: HTMLElement = fixture.nativeElement.querySelector('.zev-navbar');
      let hoehe = 147;
      Object.defineProperty(kopf, 'offsetHeight', { get: () => hoehe, configurable: true });
      scrolleAuf(0);

      // Breiteres Fenster: Der Titel passt auf eine Zeile, die Kopfzeile ist 75px hoch.
      hoehe = 75;
      component.onWindowResize();

      // Schwelle wieder beim Mindestwert 80 (20 + 25 + 20 = 65 liegt darunter).
      scrolleAuf(81);
      expect(component.isCompact).toBe(true);
    });

    it('should keep its state between the two thresholds instead of flickering', () => {
      // Breite Anzeige: Die schmale Kopfzeile ist 14px niedriger, die Position faellt nur wenig
      // zurueck - hier grosszuegig von 81 auf 51 - und muss schmal bleiben.
      scrolleAuf(81);
      scrolleAuf(51);
      expect(component.isCompact).toBe(true);

      // Und umgekehrt: Von oben kommend bleibt sie bei derselben Position hoch.
      scrolleAuf(0);
      scrolleAuf(51);
      expect(component.isCompact).toBe(false);
    });

    it('should set the compact class on the navbar', () => {
      // Ueber das echte Ereignis: So laeuft der HostListener samt Aenderungserkennung.
      Object.defineProperty(window, 'scrollY', { value: 200, configurable: true });
      window.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.zev-navbar').classList).toContain('zev-navbar--compact');
    });
  });

  /** Specs/Hamburgermenü.md, FR-4: Der Titel samt Icon führt auf die Startseite. */
  describe('Titel', () => {
    const hamburger = (): HTMLButtonElement => el().querySelector('.zev-hamburger[aria-label="Menu"]')!;
    const titelLink = (): HTMLAnchorElement => el().querySelector('.zev-navbar__title a')!;

    it('should wrap title text and icon in one link to the start page', async () => {
      await baue([]);

      expect(titelLink().getAttribute('href')).toBe('/startseite');
      expect(titelLink().querySelector('app-icon')).not.toBeNull();
      expect(titelLink().textContent).toContain('ZEV_MANAGEMENT');
      // Der ganze Titel ist der Link: Neben ihm steht im h1 nichts
      expect(el().querySelector('.zev-navbar__title')!.textContent!.trim()).toBe(titelLink().textContent!.trim());
    });

    it('should include the organization name in the link', async () => {
      const keycloak = {
        authenticated: true, realmAccess: { roles: [] }, resourceAccess: {},
        tokenParsed: { organization: { nafam: { displayName: ['Mutachstrasse 13, Bern'] } } }
      } as unknown as Keycloak;
      await baue([], '/', keycloak);

      expect(titelLink().textContent).toContain('Mutachstrasse 13, Bern');
    });

    it('should navigate to the start page on a click on the title', async () => {
      await baue([]);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/statistik');

      titelLink().click();
      await fixture.whenStable();

      // `router.url` ist in `baue` vorgegeben - die tatsächliche Adresse kennt `Location`.
      expect(TestBed.inject(Location).path()).toBe('/startseite');
    });

    it('should leave the menu open after a click on the title from another page', async () => {
      await baue([]);
      await TestBed.inject(Router).navigateByUrl('/statistik');
      hamburger().click();

      titelLink().click();
      await fixture.whenStable();

      // Der Klick daneben schliesst (FR-3), die Navigation auf die Startseite öffnet wieder
      expect(TestBed.inject(Location).path()).toBe('/startseite');
      expect(component.isMenuOpen).toBe(true);
    });

    it('should just close the open menu on a click on the title on the start page itself', async () => {
      await baue([]);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/statistik');
      await router.navigateByUrl('/startseite');
      expect(component.isMenuOpen).toBe(true);

      titelLink().click();
      await fixture.whenStable();

      // Gleiche Adresse, keine Navigation: Es bleibt beim Schliessen
      expect(component.isMenuOpen).toBe(false);
    });

    it('should navigate to the start page on a click on the icon', async () => {
      await baue([]);
      const router = TestBed.inject(Router);
      await router.navigateByUrl('/statistik');

      (titelLink().querySelector('app-icon') as HTMLElement).click();
      await fixture.whenStable();

      // `router.url` ist in `baue` vorgegeben - die tatsächliche Adresse kennt `Location`.
      expect(TestBed.inject(Location).path()).toBe('/startseite');
    });
  });

  /**
   * Angular-22-Upgrade (keycloak-js 26): `loadUserProfile()` fragte die Account-API ab, die mit 401
   * antwortet - keycloak-js 26 wirft dann, und `ngOnInit` brach nach dem `await` ab. Der Name kommt
   * jetzt aus dem Token; die Mock-Instanz hat kein `loadUserProfile`, ein Aufruf liesse den Test
   * scheitern.
   */
  describe('angemeldeter Benutzer', () => {
    const angemeldet = (claims: Record<string, unknown>): Keycloak => ({
      authenticated: true,
      realmAccess: { roles: [] },
      resourceAccess: {},
      tokenParsed: {
        organization: { 'hene': { id: 'x', displayName: ['Hene AG'] } },
        ...claims
      }
    } as unknown as Keycloak);

    it('should show first and last name from the token', async () => {
      await baue([], '/', angemeldet({ given_name: 'Urs', family_name: 'Muster', preferred_username: 'urs' }));

      expect(component.userName).toBe('Urs Muster');
    });

    it('should fall back to the username when the token has no name', async () => {
      await baue([], '/', angemeldet({ preferred_username: 'testuser' }));

      expect(component.userName).toBe('testuser');
    });

    it('should complete ngOnInit and read the organization', async () => {
      await baue([], '/', angemeldet({ preferred_username: 'testuser' }));

      expect(component.organizationName).toBe('Hene AG');
      expect(component.currentLang).toBe('de');
    });
  });
});
