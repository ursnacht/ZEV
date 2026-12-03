import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { IconComponent } from '../icon/icon.component';
import { TranslatePipe } from '../../pipes/translate.pipe';

let naechsteNummer = 0;

/**
 * Info-Box zum Aufklappen: Zuerst steht nur ein kleines Info-Symbol, ein Klick zeigt die
 * Meldung daneben, ein weiterer blendet sie wieder aus.
 *
 * Für Erklärungen, die nicht jeder jedes Mal lesen muss — als dauerhaft sichtbare Meldung nähmen
 * sie unter jedem Diagramm Platz weg (Specs/Grafiken.md, FR-11). Was der Benutzer **wissen muss**
 * (Warnungen, Sperren), gehört weiterhin in eine sichtbare `.zev-message`.
 *
 * Das Aussehen kommt aus dem Design System (`.zev-info-box`, `message.css`); die Meldung selbst ist
 * eine `.zev-message--info.zev-message--statisch`.
 *
 * Verwendung: `<app-info-box>{{ 'MEIN_HINWEIS' | translate }}</app-info-box>`
 */
@Component({
  selector: 'app-info-box',
  standalone: true,
  imports: [IconComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <div class="zev-info-box" [class.zev-info-box--offen]="offen">
      <button type="button" class="zev-info-box__toggle" (click)="offen = !offen"
        [attr.aria-expanded]="offen" [attr.aria-controls]="inhaltId"
        [attr.aria-label]="(offen ? 'HINWEIS_AUSBLENDEN' : 'HINWEIS_ANZEIGEN') | translate"
        [title]="(offen ? 'HINWEIS_AUSBLENDEN' : 'HINWEIS_ANZEIGEN') | translate">
        <app-icon name="info" size="lg"></app-icon>
      </button>
      <!-- Immer im DOM und nur versteckt: Angular raet von ng-content in einem @if ab - der
           projizierte Inhalt wird ohnehin immer erzeugt, und aria-controls hat so stets ein Ziel. -->
      <div class="zev-message zev-message--info zev-message--statisch zev-info-box__inhalt" [id]="inhaltId"
        [hidden]="!offen">
        <ng-content></ng-content>
      </div>
    </div>
  `,
  // Das Element der Komponente waere sonst inline: Abstaende des Aufrufers griffen nicht.
  styles: [':host { display: block; }']
})
export class InfoBoxComponent {
  /** Die Meldung ist sichtbar. Anfangs zu: Es steht nur das Symbol. */
  @Input() offen = false;

  /** Verknüpft die Schaltfläche mit der Meldung (`aria-controls`); je Instanz eindeutig. */
  readonly inhaltId = `zev-info-box-${naechsteNummer++}`;
}
