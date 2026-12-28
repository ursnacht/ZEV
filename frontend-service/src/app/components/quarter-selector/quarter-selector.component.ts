import { Component, OnInit, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { jahr, quartal } from '../../utils/date-utils';

interface Quarter {
  label: string;      // z.B. "Q3/2024"
  von: string;        // z.B. "2024-07-01"
  bis: string;        // z.B. "2024-09-30"
}

@Component({
  selector: 'app-quarter-selector',
  standalone: true,
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="zev-quarter-selector">
      <span class="zev-quarter-selector__label">{{ 'QUARTAL_WAEHLEN' | translate }}:</span>
      @for (q of quarters; track q) {
        <button
          type="button"
          class="zev-quarter-button"
          [class.zev-quarter-button--active]="isSelected(q)"
          (click)="selectQuarter(q)">
          {{ q.label }}
        </button>
      }
      <!-- Ganze Jahre (Specs/Quartale.md): nur wo die Seite sie verlangt, Vorjahr vor dem laufenden -->
      @if (mitJahren) {
        <span class="zev-quarter-selector__years">
          @for (jahr of jahre; track jahr.label) {
            <button
              type="button"
              class="zev-quarter-button"
              [class.zev-quarter-button--active]="isSelected(jahr)"
              (click)="selectQuarter(jahr)">
              {{ jahr.label }}
            </button>
          }
        </span>
      }
      <!-- Aktions-Slot: z.B. "Anzeigen" direkt neben den Quartalen (Statistik). Ohne Inhalt
           blendet das Design System den Slot aus (:empty). -->
      <span class="zev-quarter-selector__actions"><ng-content></ng-content></span>
    </div>
    `
})
export class QuarterSelectorComponent implements OnInit {
  @Input() selectedVon: string = '';
  @Input() selectedBis: string = '';
  /**
   * Zusätzlich das vergangene und das laufende Jahr als Schaltflächen anbieten (Messwerte-Grafik,
   * Statistik). Vorgabe aus: Rechnungen, Debitoren und Solarberechnung arbeiten quartalsweise.
   */
  @Input() mitJahren = false;
  @Output() quarterSelected = new EventEmitter<{von: string, bis: string}>();

  quarters: Quarter[] = [];
  /** Vorjahr und laufendes Jahr, je 01.01.–31.12.; dieselbe Form wie ein Quartal. */
  jahre: Quarter[] = [];

  ngOnInit(): void {
    this.quarters = this.calculateQuarters();
    const laufendes = new Date().getFullYear();
    this.jahre = [laufendes - 1, laufendes].map(nummer => ({ label: `${nummer}`, ...jahr(nummer) }));
  }

  /**
   * Berechnet die letzten 5 Quartale ab dem aktuellen Datum.
   * Das aktuelle Quartal ist das letzte in der Liste.
   */
  private calculateQuarters(): Quarter[] {
    const quarters: Quarter[] = [];
    const today = new Date();

    // Aktuelles Quartal bestimmen
    let year = today.getFullYear();
    let quarter = Math.ceil((today.getMonth() + 1) / 3);

    // 5 Quartale rückwärts berechnen, dann umkehren für chronologische Reihenfolge
    for (let i = 0; i < 5; i++) {
      const q = this.createQuarter(year, quarter);
      quarters.unshift(q); // Am Anfang einfügen (ältestes zuerst)

      quarter--;
      if (quarter < 1) {
        quarter = 4;
        year--;
      }
    }

    return quarters;
  }

  /**
   * Erstellt ein Quarter-Objekt für das angegebene Jahr und Quartal.
   */
  private createQuarter(year: number, quarter: number): Quarter {
    return { label: `Q${quarter}/${year}`, ...quartal(year, quarter) };
  }

  /**
   * Wird aufgerufen, wenn ein Quartal ausgewählt wird.
   */
  selectQuarter(quarter: Quarter): void {
    this.quarterSelected.emit({ von: quarter.von, bis: quarter.bis });
  }

  /**
   * Prüft, ob das angegebene Quartal aktuell ausgewählt ist.
   */
  isSelected(quarter: Quarter): boolean {
    return this.selectedVon === quarter.von && this.selectedBis === quarter.bis;
  }
}
