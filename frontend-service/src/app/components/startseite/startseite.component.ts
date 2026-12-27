import { Component, OnInit, ChangeDetectionStrategy, VERSION, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import Keycloak from 'keycloak-js';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { IconComponent } from '../icon/icon.component';
import { VersionService } from '../../services/version.service';
import { FeatureFlagService } from '../../services/feature-flag.service';
import { grantedRolesAus, hasAnyPermission } from '../../utils/permissions';

/** Eine Kachel der Startseite: Ziel, Beschriftung (Translation-Key) und Icon. */
export interface Kachel {
  route: string;
  key: string;
  icon: string;
}

/**
 * Kacheln der Startseite in Anzeigereihenfolge (Specs/Startseite.md, FR-5). Icon und Beschriftung
 * sind die des Menüeintrags mit gleichem Ziel (`navigation.component.html`).
 *
 * <p>Permission und Feature-Flag stehen bewusst **nicht** hier: Sie werden aus der Route gelesen
 * (Konfiguration des Routers), damit Kachel und `AuthGuard`/`FeatureFlagGuard` nie unterschiedlich
 * entscheiden.
 */
export const STARTSEITE_KACHELN: Kachel[] = [
  { route: '/einspeisesteuerung', key: 'EINSPEISESTEUERUNG', icon: 'zap' },
  { route: '/chart', key: 'MESSWERTE_GRAFIK', icon: 'bar-chart-2' },
  { route: '/statistik', key: 'STATISTIK', icon: 'pie-chart' }
];

@Component({
  selector: 'app-startseite',
  standalone: true,
  imports: [TranslatePipe, IconComponent, RouterLink],
  templateUrl: './startseite.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./startseite.component.css']
})
export class StartseiteComponent implements OnInit {
  schemaVersion: string | null = null;
  buildTime: string | null = null;
  springBootVersion: string | null = null;

  /**
   * Angular-Version des ausgelieferten Frontends - direkt aus `@angular/core`, ohne Backend-Aufruf
   * (Specs/Startseite.md, FR-4.4). Sie steht darum auch dann, wenn `/api/version` scheitert.
   */
  readonly angularVersion = VERSION.full;

  private readonly keycloak = inject(Keycloak);
  private readonly featureFlagService = inject(FeatureFlagService);
  /**
   * Die Routen kommen vom Router, nicht per Import aus `app.routes.ts`: Jene Datei importiert diese
   * Komponente - ein Import zurück wäre ein Kreis, und je nach Ladereihenfolge stünde in der Route
   * `component: undefined`.
   */
  private readonly router = inject(Router);

  constructor(private versionService: VersionService) {}

  /**
   * Die Kacheln, deren Zielseite der Benutzer aufrufen darf (FR-5.3): Permission und Feature-Flag
   * der Route, dieselbe Prüfung wie Menü und Guards. Ein Getter, kein Feld: Die Flags werden nach
   * dem Start geladen und lassen sich zur Laufzeit umschalten.
   */
  get kacheln(): Kachel[] {
    const rollen = grantedRolesAus(this.keycloak);
    return STARTSEITE_KACHELN.filter(kachel => {
      const route = this.router.config.find(r => r.path === kachel.route.replace(/^\//, ''));
      if (!route) {
        return false;
      }
      // Ohne Angaben an der Route gilt wie in den Guards: fuer jeden angemeldeten Benutzer offen.
      const flag = route.data?.['featureFlag'] as string | undefined;
      return hasAnyPermission(rollen, (route.data?.['permissions'] as string[] | undefined) ?? [])
        && (!flag || this.featureFlagService.isEnabled(flag));
    });
  }

  ngOnInit(): void {
    this.versionService.getVersion().subscribe({
      next: (version) => {
        this.schemaVersion = version.schemaVersion;
        this.buildTime = version.buildTime;
        this.springBootVersion = version.springBootVersion;
      },
      error: () => {
        // Rein informativ: Die Backend-Teile entfallen, die Angular-Version bleibt stehen - keine
        // Fehlermeldung (Specs/Startseite.md, FR-4.6)
        this.schemaVersion = null;
        this.buildTime = null;
        this.springBootVersion = null;
      }
    });
  }
}
