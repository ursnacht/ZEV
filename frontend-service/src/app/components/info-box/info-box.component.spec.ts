import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InfoBoxComponent } from './info-box.component';
import { TranslationService } from '../../services/translation.service';

/** Wirt mit zwei Boxen: prüft die Projektion des Inhalts und die Unabhängigkeit der Instanzen. */
@Component({
  standalone: true,
  imports: [InfoBoxComponent],
  template: `
    <app-info-box id="erste">Erste Erklärung</app-info-box>
    <app-info-box id="zweite" [offen]="true">Zweite Erklärung</app-info-box>
  `
})
class WirtComponent {}

describe('InfoBoxComponent', () => {
  let fixture: ComponentFixture<WirtComponent>;

  const box = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLElement;
  const knopf = (id: string) => box(id).querySelector('.zev-info-box__toggle') as HTMLButtonElement;
  const inhalt = (id: string) => box(id).querySelector('.zev-info-box__inhalt') as HTMLElement;
  /** Die Meldung bleibt im DOM und ist zugeklappt nur versteckt (`hidden`). */
  const sichtbar = (id: string) => !inhalt(id).hidden;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WirtComponent],
      providers: [
        {
          provide: TranslationService,
          // Texte, die sich vom Key unterscheiden: Sonst fiele eine fehlende Uebersetzung nicht auf.
          useValue: {
            translate: (k: string) =>
              ({ HINWEIS_ANZEIGEN: 'Hinweis anzeigen', HINWEIS_AUSBLENDEN: 'Hinweis ausblenden' } as Record<string, string>)[k] ?? k
          }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(WirtComponent);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(box('erste').querySelector('.zev-info-box')).toBeTruthy();
  });

  describe('initialization', () => {
    it('should show only the info icon at first, not the message', () => {
      expect(knopf('erste').querySelector('app-icon')).not.toBeNull();
      expect(sichtbar('erste')).toBe(false);
      expect(inhalt('erste').hasAttribute('hidden')).toBe(true);
    });

    it('should label the icon button with a translated text and mark it as collapsed', () => {
      expect(knopf('erste').getAttribute('aria-label')).toBe('Hinweis anzeigen');
      expect(knopf('erste').getAttribute('title')).toBe('Hinweis anzeigen');
      expect(knopf('erste').getAttribute('aria-expanded')).toBe('false');
      // Eine echte Schaltflaeche: per Tastatur erreichbar und ausloesbar, ohne ein Formular abzusenden.
      expect(knopf('erste').tagName).toBe('BUTTON');
      expect(knopf('erste').getAttribute('type')).toBe('button');
    });

    it('should relabel the button and report the expanded state once the message is shown', () => {
      knopf('erste').click();
      fixture.detectChanges();

      expect(knopf('erste').getAttribute('aria-label')).toBe('Hinweis ausblenden');
      expect(knopf('erste').getAttribute('title')).toBe('Hinweis ausblenden');
      expect(knopf('erste').getAttribute('aria-expanded')).toBe('true');
    });

    it('should start open when asked to', () => {
      expect(sichtbar('zweite')).toBe(true);
      expect(inhalt('zweite').textContent?.trim()).toBe('Zweite Erklärung');
    });
  });

  describe('toggle', () => {
    it('should show the projected message as a static info message on click', () => {
      knopf('erste').click();
      fixture.detectChanges();

      const meldung = inhalt('erste');
      expect(sichtbar('erste')).toBe(true);
      expect(meldung.textContent?.trim()).toBe('Erste Erklärung');
      expect(meldung.classList.contains('zev-message--info')).toBe(true);
      expect(meldung.classList.contains('zev-message--statisch')).toBe(true);
      // Die Schaltflaeche bleibt stehen und sagt jetzt, dass sie ausblendet.
      expect(knopf('erste').getAttribute('aria-expanded')).toBe('true');
      expect(knopf('erste').getAttribute('aria-controls')).toBe(meldung.id);
      expect(box('erste').querySelector('.zev-info-box')?.classList.contains('zev-info-box--offen')).toBe(true);
    });

    it('should hide the message again on a second click', () => {
      knopf('erste').click();
      fixture.detectChanges();
      knopf('erste').click();
      fixture.detectChanges();

      expect(sichtbar('erste')).toBe(false);
      expect(knopf('erste').getAttribute('aria-expanded')).toBe('false');
    });

    it('should keep several boxes independent, each with its own id', () => {
      knopf('erste').click();
      fixture.detectChanges();
      knopf('zweite').click();
      fixture.detectChanges();

      expect(sichtbar('erste')).toBe(true);
      expect(sichtbar('zweite')).toBe(false);

      // Jede Meldung hat ihre eigene ID, und jede Schaltflaeche zeigt auf die eigene.
      expect(inhalt('erste').id).not.toBe(inhalt('zweite').id);
      expect(knopf('erste').getAttribute('aria-controls')).toBe(inhalt('erste').id);
      expect(knopf('zweite').getAttribute('aria-controls')).toBe(inhalt('zweite').id);
    });
  });
});
