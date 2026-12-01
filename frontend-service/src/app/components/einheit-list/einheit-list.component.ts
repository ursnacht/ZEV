import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
import Keycloak from 'keycloak-js';
import { WithMessage } from '../../utils/with-message';
import { backendMeldung, fehlerMitBackendMeldung } from '../../utils/backend-fehler';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { EinheitService } from '../../services/einheit.service';
import { Einheit, MAX_MESSPUNKT_LAENGE } from '../../models/einheit.model';
import { EinheitTypPipe } from '../../pipes/einheit-typ.pipe';
import { EinheitFormComponent } from '../einheit-form/einheit-form.component';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { KebabMenuComponent, KebabMenuItem } from '../kebab-menu/kebab-menu.component';
import { ColumnResizeDirective } from '../../directives/column-resize.directive';
import { IconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-einheit-list',
  standalone: true,
  imports: [CommonModule, EinheitFormComponent, TranslatePipe, EinheitTypPipe, KebabMenuComponent, ColumnResizeDirective, IconComponent],
  templateUrl: './einheit-list.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./einheit-list.component.css']
})
export class EinheitListComponent extends WithMessage implements OnInit {
  einheiten: Einheit[] = [];
  selectedEinheit: Einheit | null = null;
  showForm = false;
  /** Messpunkt für eine neue Einheit aus der URL (FR-8); die übrigen Vorgaben setzt das Formular. */
  messpunktVorgabe: string | null = null;

  sortColumn: 'id' | 'name' | 'typ' | 'messpunkt' | null = 'name';
  sortDirection: 'asc' | 'desc' = 'asc';

  /**
   * Anlegen, Bearbeiten und Loeschen verlangen `einheit:write`; die Seite selbst nur `einheit:read`.
   * Ohne die Permission sind die Aktionen ausgeblendet, statt beim Speichern mit 403 zu scheitern
   * (Specs/Einheitenverwaltung.md, FR-1).
   */
  readonly canWrite = inject(Keycloak).hasRealmRole('einheit:write');

  menuItems: KebabMenuItem[] = [
    { label: 'BEARBEITEN', action: 'edit', icon: 'edit-2' },
    { label: 'TARIFPOSITIONEN', action: 'tarifpositionen', icon: 'zap' },
    { label: 'LOESCHEN', action: 'delete', danger: true, icon: 'trash-2' }
  ].filter(item => this.canWrite || item.action === 'tarifpositionen');

  constructor(
    private einheitService: EinheitService,
    private translationService: TranslationService,
    private router: Router,
    private route: ActivatedRoute
  ) { super(); }

  ngOnInit(): void {
    this.loadEinheiten();
    this.oeffneNeueEinheitAusUrl();
  }

  /**
   * `/einheiten?neu=1&messpunkt=…` öffnet das Formular für eine neue Einheit mit vorausgefülltem
   * Messpunkt – aufgerufen aus der Ansicht Messpunkt-Empfang (Specs/Einheitenverwaltung.md, FR-8).
   *
   * Ohne `einheit:write` bleibt es bei der Liste. Ein Messpunkt über 50 Zeichen wird nicht
   * übernommen: Das Feld schnitte ihn still ab (`maxlength`), und die Einheit passte wieder nicht.
   * Danach verschwinden die Parameter aus der URL, damit Neuladen oder Zurück das Formular nicht
   * erneut öffnet.
   */
  private oeffneNeueEinheitAusUrl(): void {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('neu') !== '1' || !this.canWrite) {
      return;
    }
    const messpunkt = params.get('messpunkt')?.trim() ?? '';
    this.selectedEinheit = null;
    this.messpunktVorgabe = messpunkt.length > 0 && messpunkt.length <= MAX_MESSPUNKT_LAENGE ? messpunkt : null;
    this.showForm = true;
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  loadEinheiten(): void {
    this.einheitService.getAllEinheiten().subscribe({
      next: (data) => {
        this.einheiten = data;
        // Die gewaehlte Sortierung gilt auch nach Speichern/Loeschen, nicht nur die des Servers
        this.sortiere();
      },
      error: (error) => {
        this.showMessage(this.fehlertext('FEHLER_LADEN_EINHEITEN', error), 'error');
      }
    });
  }

  onCreateNew(): void {
    this.selectedEinheit = null;
    this.messpunktVorgabe = null;
    this.showForm = true;
  }

  onEdit(einheit: Einheit): void {
    this.messpunktVorgabe = null;
    this.selectedEinheit = { ...einheit };
    this.showForm = true;
  }

  onDelete(id: number | undefined): void {
    if (!id) return;

    if (confirm(this.translationService.translate('CONFIRM_DELETE_EINHEIT'))) {
      this.einheitService.deleteEinheit(id).subscribe({
        next: () => {
          this.showMessage(this.translationService.translate('EINHEIT_GELOESCHT'), 'success');
          this.loadEinheiten();
        },
        error: (error) => {
          // Der Loeschschutz liefert einen Key ({ error }) oder den Text mit der Anzahl Mieter -
          // `error.message` waere nur "Http failure response ...".
          const meldung = error.error?.error
            || (typeof error.error === 'string' && error.error)
            || 'FEHLER_LOESCHEN_EINHEIT';
          this.showMessage(this.translationService.translate(meldung), 'error');
        }
      });
    }
  }

  onMenuAction(action: string, einheit: Einheit): void {
    switch (action) {
      case 'edit':
        this.onEdit(einheit);
        break;
      case 'tarifpositionen':
        this.onTarifpositionen(einheit);
        break;
      case 'delete':
        this.onDelete(einheit.id);
        break;
    }
  }

  /**
   * Sprung auf die Tarifpositionen-Seite mit vorgewaehlter Einheit.
   * Der Eintrag steht hier statt beim Mieter, weil die Position an der Einheit haengt
   * (Specs/Ladestationen.md).
   */
  onTarifpositionen(einheit: Einheit): void {
    this.router.navigate(['/tarifpositionen'], { queryParams: { einheitId: einheit.id } });
  }

  onFormSubmit(einheit: Einheit): void {
    if (einheit.id) {
      this.einheitService.updateEinheit(einheit.id, einheit).subscribe({
        next: () => {
          this.showMessage(this.translationService.translate('EINHEIT_AKTUALISIERT'), 'success');
          this.showForm = false;
          this.loadEinheiten();
        },
        error: (error) => {
          this.showMessage(this.translationService.translate(
            this.fehlerKey(error) ?? backendMeldung(error) ?? 'FEHLER_AKTUALISIEREN_EINHEIT'), 'error');
        }
      });
    } else {
      this.einheitService.createEinheit(einheit).subscribe({
        next: () => {
          this.showMessage(this.translationService.translate('EINHEIT_ERSTELLT'), 'success');
          this.showForm = false;
          this.loadEinheiten();
        },
        error: (error) => {
          this.showMessage(this.translationService.translate(
            this.fehlerKey(error) ?? backendMeldung(error) ?? 'FEHLER_ERSTELLEN_EINHEIT'), 'error');
        }
      });
    }
  }

  /** `<Text zum Key>: <Meldung des Backends>`, ohne Meldung nur der Text. */
  private fehlertext(key: string, error: unknown): string {
    return fehlerMitBackendMeldung(this.translationService.translate(key), error,
      meldung => this.translationService.translate(meldung));
  }

  /**
   * Translation-Key aus der Fehlerantwort: `{ error: <Key> }` der Service-Regeln oder – bei der
   * Bean-Validation – der Feld-Rumpf `{ <feld>: <Key> }`, von dem die erste Meldung genuegt.
   */
  private fehlerKey(error: any): string | undefined {
    const rumpf = error?.error;
    if (!rumpf || typeof rumpf !== 'object') {
      return undefined;
    }
    if (typeof rumpf.error === 'string') {
      return rumpf.error;
    }
    return Object.values(rumpf).find((wert): wert is string => typeof wert === 'string');
  }

  onFormCancel(): void {
    this.showForm = false;
    this.selectedEinheit = null;
  }

  onSort(column: 'id' | 'name' | 'typ' | 'messpunkt'): void {
    if (this.sortColumn === column) {
      this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortColumn = column;
      this.sortDirection = 'asc';
    }
    this.sortiere();
  }

  /** Wendet die gewaehlte Spalte und Richtung an; der Typ zaehlt mit dem angezeigten Text. */
  private sortiere(): void {
    const column = this.sortColumn;
    if (!column) {
      return;
    }
    const typText = new EinheitTypPipe(this.translationService);

    this.einheiten.sort((a, b) => {
      let aValue: any = column === 'typ' ? typText.transform(a.typ) : a[column];
      let bValue: any = column === 'typ' ? typText.transform(b.typ) : b[column];

      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      if (typeof aValue === 'string') {
        aValue = aValue.toLowerCase();
        bValue = bValue.toLowerCase();
      }

      if (aValue < bValue) {
        return this.sortDirection === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return this.sortDirection === 'asc' ? 1 : -1;
      }
      return 0;
    });
  }

}
