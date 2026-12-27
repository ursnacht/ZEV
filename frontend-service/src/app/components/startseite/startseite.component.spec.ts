import { createSpyObj, SpyObj } from '../../../testing/spy';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, ChangeDetectionStrategy, VERSION } from '@angular/core';
import { provideRouter, Router, Routes } from '@angular/router';
import Keycloak from 'keycloak-js';
import { of, throwError } from 'rxjs';
import { StartseiteComponent, STARTSEITE_KACHELN } from './startseite.component';
import { FeatureFlagService } from '../../services/feature-flag.service';
import { routes } from '../../app.routes';
import { IconComponent } from '../icon/icon.component';
import { VersionInfo, VersionService } from '../../services/version.service';
import { TranslationService } from '../../services/translation.service';

/** Ziel der Kacheln im Test - die echten Seiten braucht es nicht. */
@Component({ standalone: true, changeDetection: ChangeDetectionStrategy.Eager, template: '' })
class LeereSeite {}

/** Versionszeile (FR-4) und Kachel-Navigation (FR-5) der Startseite (Specs/Startseite.md). */
describe('StartseiteComponent', () => {
  let fixture: ComponentFixture<StartseiteComponent>;
  let versionServiceSpy: SpyObj<VersionService>;

  /**
   * Die echten Routen der Kachel-Ziele (Permissions und Feature-Flag aus `app.routes.ts`), aber mit
   * leerer Seite und ohne Guards - die Komponente liest sie aus der Konfiguration des Routers.
   */
  const testRouten: Routes = [
    ...routes.filter(r => STARTSEITE_KACHELN.some(k => k.route === '/' + r.path))
      .map(r => ({ path: r.path, data: r.data, component: LeereSeite })),
    { path: '**', component: LeereSeite }
  ];

  /** Permissions der drei Zielseiten, wie sie `zev_admin` im Token trägt. */
  const ALLE = ['tarife:manage', 'messwerte:read', 'statistik:read'];
  /** Rollen im Token und aktive Feature-Flags; je Test überschreibbar. */
  let rollen: string[];
  let aktiveFlags: string[];

  const vollstaendig: VersionInfo = {
    schemaVersion: '188', buildTime: '26.10.2026 10:09', springBootVersion: '4.1.2'
  };

  async function erzeuge(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [StartseiteComponent],
      providers: [
        provideRouter(testRouten),
        { provide: VersionService, useValue: versionServiceSpy },
        { provide: TranslationService, useValue: { translate: (k: string) => k } },
        // Kein createSpyObj: Die Komponente liest Felder (realmAccess), keine Methoden.
        { provide: Keycloak, useValue: { realmAccess: { roles: rollen }, resourceAccess: {} } },
        { provide: FeatureFlagService, useValue: { isEnabled: (flag: string) => aktiveFlags.includes(flag) } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(StartseiteComponent);
    fixture.detectChanges();
  }

  /** Die Versionszeile als Text, Leerraum zusammengezogen. */
  const zeile = (): string =>
    (fixture.nativeElement.querySelector('.startseite__version')?.textContent ?? '').replace(/\s+/g, ' ').trim();

  beforeEach(() => {
    versionServiceSpy = createSpyObj<VersionService>('VersionService', ['getVersion']);
    versionServiceSpy.getVersion.mockReturnValue(of(vollstaendig));
    rollen = ALLE;
    aktiveFlags = ['EINSPEISESTEUERUNG'];
  });

  it('should show all four parts in order, separated by a middle dot', async () => {
    versionServiceSpy.getVersion.mockReturnValue(of(vollstaendig));
    await erzeuge();

    expect(zeile()).toBe(
      `Spring Boot 4.1.2 · Angular ${VERSION.full} · DB_SCHEMA_VERSION: V188 · BUILD_DATUM: 26.10.2026 10:09`);
  });

  it('should be the target of the root URL and open to every role', () => {
    // FR-1.2: `/` leitet auf die Startseite; sie verlangt keine Permission (NFR-2).
    expect(routes.find(r => r.path === '')?.redirectTo).toBe('/startseite');
    const startseite = routes.find(r => r.path === 'startseite');
    expect(startseite?.component).toBe(StartseiteComponent);
    expect(startseite?.data?.['permissions']).toBeUndefined();
    expect(startseite?.data?.['featureFlag']).toBeUndefined();
  });

  it('should show the image and the greeting with sun icon, title and description', async () => {
    await erzeuge();
    const hero = fixture.nativeElement.querySelector('.startseite__hero') as HTMLElement;

    expect(hero.querySelector('img')?.getAttribute('src')).toBe('assets/vZEV.png');
    const titel = hero.querySelector('h1') as HTMLElement;
    expect(titel.textContent?.trim()).toBe('WILLKOMMEN_ZEV');
    const sonne = TestBed.createComponent(IconComponent);
    sonne.componentInstance.name = 'sun';
    sonne.detectChanges();
    expect(titel.querySelector('app-icon svg')?.innerHTML).toBe(sonne.nativeElement.querySelector('svg').innerHTML);
    expect(hero.querySelector('.startseite__subtitle')?.textContent?.trim()).toBe('STARTSEITE_BESCHREIBUNG');
    // Bild vor Titel vor Beschreibung
    const folge = Array.from(hero.children).map(e => e.tagName);
    expect(folge).toEqual(['IMG', 'H1', 'P']);
  });

  it('should show the Spring Boot version delivered by the backend', async () => {
    versionServiceSpy.getVersion.mockReturnValue(of(vollstaendig));
    await erzeuge();

    expect(zeile()).toContain('Spring Boot 4.1.2');
  });

  it('should show the Angular version of the delivered frontend', async () => {
    versionServiceSpy.getVersion.mockReturnValue(of(vollstaendig));
    await erzeuge();

    expect(fixture.componentInstance.angularVersion).toBe(VERSION.full);
    expect(zeile()).toContain(`Angular ${VERSION.full}`);
  });

  it('should omit missing parts without a stray separator', async () => {
    versionServiceSpy.getVersion.mockReturnValue(of({ schemaVersion: '188', buildTime: null, springBootVersion: null }));
    await erzeuge();

    expect(zeile()).toBe(`Angular ${VERSION.full} · DB_SCHEMA_VERSION: V188`);
  });

  it('should not leave a separator at either end when only the build time is missing', async () => {
    versionServiceSpy.getVersion.mockReturnValue(of({ schemaVersion: '188', buildTime: null, springBootVersion: '4.1.2' }));
    await erzeuge();

    expect(zeile()).toBe(`Spring Boot 4.1.2 · Angular ${VERSION.full} · DB_SCHEMA_VERSION: V188`);
  });

  it('should keep only the Angular version when the version call fails, without an error message', async () => {
    versionServiceSpy.getVersion.mockReturnValue(throwError(() => new Error('500')));
    await erzeuge();

    expect(zeile()).toBe(`Angular ${VERSION.full}`);
    expect(fixture.nativeElement.querySelector('.zev-message')).toBeNull();
  });

  describe('Kachel-Navigation (FR-5)', () => {
    const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
    const kacheln = (): HTMLAnchorElement[] => Array.from(el().querySelectorAll('a.zev-tile'));
    const beschriftungen = (): string[] =>
      kacheln().map(k => k.querySelector('.zev-tile__label')?.textContent?.trim() ?? '');

    it('should show the tiles Einspeisesteuerung, Messwerte-Grafik and Statistik in this order below the greeting', async () => {
      await erzeuge();

      expect(beschriftungen()).toEqual(['EINSPEISESTEUERUNG', 'MESSWERTE_GRAFIK', 'STATISTIK']);
      const bereich = el().querySelector('.startseite__funktionen') as HTMLElement;
      expect(bereich.querySelector('h2')?.textContent?.trim()).toBe('STARTSEITE_FUNKTIONEN');
      // Im Dokument nach der Begruessung und vor der Versionszeile
      const hero = el().querySelector('.startseite__hero') as HTMLElement;
      const version = el().querySelector('.startseite__version') as HTMLElement;
      expect(hero.compareDocumentPosition(bereich) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(bereich.compareDocumentPosition(version) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('should show icon and label of the menu entry on every tile, as a link to its page', async () => {
      await erzeuge();

      expect(kacheln().map(k => k.getAttribute('href'))).toEqual(['/einspeisesteuerung', '/chart', '/statistik']);
      expect(beschriftungen()).toEqual(['EINSPEISESTEUERUNG', 'MESSWERTE_GRAFIK', 'STATISTIK']);
      // Das gezeichnete Icon je Kachel (FR-5.2, wie im Menü): verglichen mit einem Icon desselben Namens.
      const erwartet = ['zap', 'bar-chart-2', 'pie-chart'].map(name => {
        const icon = TestBed.createComponent(IconComponent);
        icon.componentInstance.name = name;
        icon.detectChanges();
        return icon.nativeElement.querySelector('svg').innerHTML as string;
      });
      const icons = kacheln().map(k => k.querySelector('app-icon svg')?.innerHTML ?? '');
      expect(erwartet.every(svg => svg.length > 0)).toBe(true);
      expect(icons).toEqual(erwartet);
      expect(kacheln().every(k => k.closest('.zev-tile-grid') !== null)).toBe(true);
    });

    it('should find a route for every tile (no tile dropped silently)', () => {
      for (const kachel of STARTSEITE_KACHELN) {
        expect(routes.some(r => '/' + r.path === kachel.route), kachel.route).toBe(true);
      }
    });

    it('should navigate directly to the target page when a tile is clicked', async () => {
      await erzeuge();
      const router = TestBed.inject(Router);

      kacheln()[2].click();
      await fixture.whenStable();

      expect(router.url).toBe('/statistik');
    });

    it('should hide the tile Einspeisesteuerung when its feature flag is off', async () => {
      aktiveFlags = [];
      await erzeuge();

      expect(beschriftungen()).toEqual(['MESSWERTE_GRAFIK', 'STATISTIK']);
    });

    it('should show the tile Einspeisesteuerung as soon as the flag becomes active', async () => {
      aktiveFlags = [];
      await erzeuge();
      expect(beschriftungen()).not.toContain('EINSPEISESTEUERUNG');

      // Die Flags werden nach dem Start geladen: Die Kachel muss ohne Neuladen erscheinen.
      aktiveFlags = ['EINSPEISESTEUERUNG'];
      fixture.detectChanges();

      expect(beschriftungen()).toEqual(['EINSPEISESTEUERUNG', 'MESSWERTE_GRAFIK', 'STATISTIK']);
    });

    it('should hide a tile whose target page the user may not open (permission of the route)', async () => {
      // zev_user: liest Messwerte und Statistik, verwaltet aber keine Tarife - trotz aktivem Flag
      rollen = ['messwerte:read', 'statistik:read'];
      await erzeuge();
      expect(beschriftungen()).toEqual(['MESSWERTE_GRAFIK', 'STATISTIK']);
    });

    it('should hide each tile on its own permission', async () => {
      rollen = ['tarife:manage', 'statistik:read'];
      await erzeuge();
      expect(beschriftungen()).toEqual(['EINSPEISESTEUERUNG', 'STATISTIK']);
    });

    it('should omit the whole section when no tile is visible', async () => {
      rollen = [];
      await erzeuge();

      expect(kacheln().length).toBe(0);
      expect(el().querySelector('.startseite__funktionen')).toBeNull();
      expect(el().textContent).not.toContain('STARTSEITE_FUNKTIONEN');
    });
  });
});
