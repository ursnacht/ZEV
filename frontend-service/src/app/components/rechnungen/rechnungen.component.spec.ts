import { createSpyObj, SpyObj } from '../../../testing/spy';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { fakeAsync, tick } from '../../../testing/fake-async';
import { RechnungenComponent } from './rechnungen.component';
import { EinheitService } from '../../services/einheit.service';
import { RechnungService, GeneratedRechnung, GenerateResponse } from '../../services/rechnung.service';
import { TranslationService } from '../../services/translation.service';
import { FeatureFlagService } from '../../services/feature-flag.service';
import { provideRouter } from '@angular/router';
import { Einheit, EinheitTyp } from '../../models/einheit.model';
import { of, throwError } from 'rxjs';

describe('RechnungenComponent', () => {
  let component: RechnungenComponent;
  let fixture: ComponentFixture<RechnungenComponent>;
  let einheitServiceSpy: SpyObj<EinheitService>;
  let rechnungServiceSpy: SpyObj<RechnungService>;
  let translationServiceSpy: SpyObj<TranslationService>;

  const mockConsumer: Einheit = { id: 1, name: 'Wohnung A', typ: EinheitTyp.CONSUMER };
  const mockConsumer2: Einheit = { id: 2, name: 'Wohnung B', typ: EinheitTyp.CONSUMER };
  const mockProducer: Einheit = { id: 3, name: 'Solar Anlage', typ: EinheitTyp.PRODUCER };
  const mockLadestation: Einheit = {
    id: 4, name: 'Ladestation 1', typ: EinheitTyp.LADESTATION, messpunkt: 'RFID-04711'
  };

  const mockEinheiten: Einheit[] = [mockProducer, mockConsumer2, mockConsumer, mockLadestation];

  const mockRechnung: GeneratedRechnung = {
    einheitId: 1,
    einheitName: 'Wohnung A',
    mieterName: 'Max Mustermann',
    endBetrag: 123.45,
    filename: 'rechnung-1.pdf',
    downloadKey: 'key-1'
  };

  const mockGenerateResponse: GenerateResponse = {
    rechnungen: [mockRechnung],
    count: 1
  };

  /** Zustand des Feature-Flags `NEBENKOSTENABRECHNUNG` fuer den jeweiligen Test. */
  let nkFlagAktiv = true;

  beforeEach(async () => {
    nkFlagAktiv = true;
    einheitServiceSpy = createSpyObj<EinheitService>('EinheitService', ['getAllEinheiten']);
    einheitServiceSpy.getAllEinheiten.mockReturnValue(of(mockEinheiten));

    rechnungServiceSpy = createSpyObj<RechnungService>('RechnungService', ['generateRechnungen', 'downloadRechnung']);
    rechnungServiceSpy.generateRechnungen.mockReturnValue(of(mockGenerateResponse));
    rechnungServiceSpy.downloadRechnung.mockReturnValue(undefined);

    translationServiceSpy = createSpyObj<TranslationService>('TranslationService', ['translate', 'getCurrentLanguage']);
    translationServiceSpy.translate.mockImplementation((key: string) => key);
    translationServiceSpy.getCurrentLanguage.mockReturnValue('de');

    await TestBed.configureTestingModule({
      imports: [RechnungenComponent],
      providers: [
        { provide: EinheitService, useValue: einheitServiceSpy },
        { provide: RechnungService, useValue: rechnungServiceSpy },
        { provide: TranslationService, useValue: translationServiceSpy },
        { provide: FeatureFlagService, useValue: { isEnabled: () => nkFlagAktiv } },
        // Der Hinweis auf den NK-Bereich traegt ein routerLink.
        provideRouter([])
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(RechnungenComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('should set default dates', () => {
      expect(component.dateFrom).toBeTruthy();
      expect(component.dateTo).toBeTruthy();
      expect(component.dateFrom.length).toBe(10);
      expect(component.dateTo.length).toBe(10);
    });

    it('should preselect the previous quarter', () => {
      vi.setSystemTime(new Date(2026, 4, 15)); // 15.05.2026 → Q2 → Vorquartal Q1/2026
      component.ngOnInit();
      expect(component.dateFrom).toBe('2026-01-01');
      expect(component.dateTo).toBe('2026-03-31');
    });

    it('should preselect Q4 of previous year when current quarter is Q1', () => {
      vi.setSystemTime(new Date(2026, 1, 10)); // 10.02.2026 → Q1 → Vorquartal Q4/2025
      component.ngOnInit();
      expect(component.dateFrom).toBe('2025-10-01');
      expect(component.dateTo).toBe('2025-12-31');
    });

    it('should preselect Q3 when current quarter is Q4', () => {
      vi.setSystemTime(new Date(2026, 10, 1)); // 01.11.2026 → Q4 → Vorquartal Q3/2026
      component.ngOnInit();
      expect(component.dateFrom).toBe('2026-07-01');
      expect(component.dateTo).toBe('2026-09-30');
    });
  });

  describe('onSelectionChange', () => {
    it('should update selectedEinheitIds from emitted einheiten', () => {
      component.onSelectionChange([mockConsumer, mockConsumer2]);
      expect(component.selectedEinheitIds.has(1)).toBe(true);
      expect(component.selectedEinheitIds.has(2)).toBe(true);
      expect(component.selectedEinheitIds.size).toBe(2);
    });

    it('should clear selectedEinheitIds when empty array emitted', () => {
      component.onSelectionChange([mockConsumer]);
      component.onSelectionChange([]);
      expect(component.selectedEinheitIds.size).toBe(0);
    });

    it('should accept a ladestation as selectable einheit', () => {
      component.onSelectionChange([mockLadestation]);
      expect(component.selectedEinheitIds.has(4)).toBe(true);
    });
  });

  // Specs/Tarifverwaltung.md, FR-8: Produzenten stehen in derselben Liste und sind einzeln
  // waehlbar; "Alle auswaehlen" erfasst nur Konsumenten und Ladestationen.
  describe('Produzent in der Einheiten-Auswahl', () => {
    const checkbox = (id: number): HTMLInputElement =>
      fixture.nativeElement.querySelector(`#einheit-${id}`) as HTMLInputElement;

    it('should list the producer and select it individually', () => {
      expect(checkbox(3)).not.toBeNull();
      expect(fixture.nativeElement.textContent).toContain('Solar Anlage');

      checkbox(3).click();
      fixture.detectChanges();

      expect(component.selectedEinheitIds.has(3)).toBe(true);
      expect(component.canGenerate()).toBe(true);
    });

    it('should leave the producer out of select all', () => {
      (fixture.nativeElement.querySelector('#einheit-select-all') as HTMLInputElement).click();
      fixture.detectChanges();

      expect(component.selectedEinheitIds.has(1)).toBe(true);
      expect(component.selectedEinheitIds.has(3)).toBe(false);
    });
  });

  describe('einheiten ohne rechnung', () => {
    beforeEach(() => {
      component.dateFrom = '2026-01-01';
      component.dateTo = '2026-03-31';
    });

    it('should warn with the name of a selected einheit that produced no rechnung', () => {
      // Bisher verschwanden uebersprungene Einheiten kommentarlos - z.B. eine Ladestation
      // ohne Positionen im Zeitraum (Specs/Ladestationen.md §5).
      component.onSelectionChange([mockConsumer, mockLadestation]);

      component.onGenerate();

      expect(component.messageType).toBe('warning');
      expect(component.message).toContain('KEINE_RECHNUNG_FUER_EINHEITEN');
      expect(component.message).toContain('Ladestation 1');
      expect(component.message).not.toContain('Wohnung A');
    });

    it('should list every skipped einheit by name', () => {
      component.onSelectionChange([mockConsumer, mockConsumer2, mockLadestation]);

      component.onGenerate();

      expect(component.message).toContain('Wohnung B');
      expect(component.message).toContain('Ladestation 1');
    });

    it('should keep the generated count in the warning message', () => {
      component.onSelectionChange([mockConsumer, mockLadestation]);

      component.onGenerate();

      expect(component.message).toContain('1 RECHNUNGEN_GENERIERT');
    });

    it('should show a plain success message when every einheit produced a rechnung', () => {
      component.onSelectionChange([mockConsumer]);

      component.onGenerate();

      expect(component.messageType).toBe('success');
      expect(component.message).not.toContain('KEINE_RECHNUNG_FUER_EINHEITEN');
    });

    it('should not warn when the ladestation is billed via the wohnung of its mieter', () => {
      // Ein Mieter mit Wohnung und Ladestation erhaelt genau eine Rechnung - die der Wohnung;
      // die Ladestation taucht dann als eigene Rechnung auf, nicht als uebersprungene Einheit.
      rechnungServiceSpy.generateRechnungen.mockReturnValue(of({
        rechnungen: [mockRechnung, { ...mockRechnung, einheitId: 4, einheitName: 'Ladestation 1' }],
        count: 2
      }));
      component.onSelectionChange([mockConsumer, mockLadestation]);

      component.onGenerate();

      expect(component.messageType).toBe('success');
    });

    it('should not auto-dismiss the warning message', fakeAsync(() => {
      component.onSelectionChange([mockConsumer, mockLadestation]);

      component.onGenerate();

      expect(component.messageType).toBe('warning');
      tick(5000);
      expect(component.messageType).toBe('warning');
      expect(component.message).not.toBe('');
    }));

    it('should not warn when nothing was selected before generating', () => {
      component.selectedEinheitIds.add(1);
      component.onGenerate();
      expect(component.messageType).toBe('success');
    });
  });

  describe('onDateFromChange', () => {
    it('should set dateTo to last day of dateFrom month', () => {
      component.dateFrom = '2024-02-15';
      component.onDateFromChange();
      expect(component.dateTo).toBe('2024-02-29');
    });

    it('should set dateTo for non-leap year February', () => {
      component.dateFrom = '2023-02-10';
      component.onDateFromChange();
      expect(component.dateTo).toBe('2023-02-28');
    });

    it('should not change dateTo when dateFrom is empty', () => {
      const prevDateTo = component.dateTo;
      component.dateFrom = '';
      component.onDateFromChange();
      expect(component.dateTo).toBe(prevDateTo);
    });
  });

  describe('onQuarterSelected', () => {
    it('should set dateFrom and dateTo from event', () => {
      component.onQuarterSelected({ von: '2024-01-01', bis: '2024-03-31' });
      expect(component.dateFrom).toBe('2024-01-01');
      expect(component.dateTo).toBe('2024-03-31');
    });
  });

  describe('canGenerate', () => {
    it('should return false when dateFrom is empty', () => {
      component.dateFrom = '';
      component.dateTo = '2024-12-31';
      component.selectedEinheitIds.add(1);
      expect(component.canGenerate()).toBe(false);
    });

    it('should return false when dateTo is empty', () => {
      component.dateFrom = '2024-01-01';
      component.dateTo = '';
      component.selectedEinheitIds.add(1);
      expect(component.canGenerate()).toBe(false);
    });

    it('should return false when no einheiten selected', () => {
      component.dateFrom = '2024-01-01';
      component.dateTo = '2024-12-31';
      expect(component.canGenerate()).toBe(false);
    });

    it('should return false when generating is in progress', () => {
      component.dateFrom = '2024-01-01';
      component.dateTo = '2024-12-31';
      component.selectedEinheitIds.add(1);
      component.generating = true;
      expect(component.canGenerate()).toBe(false);
    });

    it('should return true when all conditions are met', () => {
      component.dateFrom = '2024-01-01';
      component.dateTo = '2024-12-31';
      component.selectedEinheitIds.add(1);
      expect(component.canGenerate()).toBe(true);
    });
  });

  describe('onGenerate', () => {
    beforeEach(() => {
      component.dateFrom = '2024-01-01';
      component.dateTo = '2024-12-31';
      component.selectedEinheitIds.add(1);
    });

    it('should call rechnungService.generateRechnungen with correct params', () => {
      component.onGenerate();
      expect(rechnungServiceSpy.generateRechnungen).toHaveBeenCalledWith({
        von: '2024-01-01',
        bis: '2024-12-31',
        einheitIds: [1],
        sprache: 'de'
      });
    });

    it('should populate generatedRechnungen on success', () => {
      component.onGenerate();
      expect(component.generatedRechnungen).toEqual([mockRechnung]);
    });

    it('should show success message on success', fakeAsync(() => {
      component.onGenerate();
      expect(component.messageType).toBe('success');
      expect(component.message).toContain('RECHNUNGEN_GENERIERT');
      tick(5000);
      expect(component.message).toBe('');
    }));

    it('should show error message on failure', () => {
      rechnungServiceSpy.generateRechnungen.mockReturnValue(
        throwError(() => ({ error: { error: 'Tarif fehlt' } }))
      );
      component.onGenerate();
      expect(component.messageType).toBe('error');
      expect(component.message).toContain('Tarif fehlt');
    });

    it('should build a translated message from structured tariff gaps', () => {
      rechnungServiceSpy.generateRechnungen.mockReturnValue(
        throwError(() => ({
          error: {
            error: 'FEHLER_TARIF_LUECKEN',
            luecken: [{ tarifTyp: 'ZEV', datum: '01.01.2024', weitere: false }]
          }
        }))
      );
      component.onGenerate();
      expect(component.messageType).toBe('error');
      // translate() is identity-mocked → keys appear verbatim
      expect(component.message).toContain('FEHLER_TARIF_LUECKEN');
      expect(component.message).toContain('TARIF_LUECKE_ZEV');
      expect(component.message).toContain('01.01.2024');
    });

    it('should show error message when canGenerate is false', () => {
      component.selectedEinheitIds.clear();
      component.onGenerate();
      expect(component.messageType).toBe('error');
      expect(rechnungServiceSpy.generateRechnungen).not.toHaveBeenCalled();
    });

    it('should show error when dateFrom is after dateTo', () => {
      component.dateFrom = '2024-12-31';
      component.dateTo = '2024-01-01';
      component.onGenerate();
      expect(component.messageType).toBe('error');
      expect(rechnungServiceSpy.generateRechnungen).not.toHaveBeenCalled();
    });

    it('should reset generating flag after success', () => {
      component.onGenerate();
      expect(component.generating).toBe(false);
    });

    it('should reset generating flag after error', () => {
      rechnungServiceSpy.generateRechnungen.mockReturnValue(
        throwError(() => ({ message: 'error' }))
      );
      component.onGenerate();
      expect(component.generating).toBe(false);
      // Ohne Meldung des Backends nur das Praefix - kein haengender Doppelpunkt, kein HTTP-Text.
      expect(component.message).toBe('FEHLER_BEIM_GENERIEREN');
    });
  });

  describe('onDownload', () => {
    it('should call rechnungService.downloadRechnung', () => {
      component.onDownload(mockRechnung);
      expect(rechnungServiceSpy.downloadRechnung).toHaveBeenCalledWith('key-1', 'rechnung-1.pdf');
    });
  });

  describe('formatBetrag', () => {
    it('should format number with two decimal places', () => {
      expect(component.formatBetrag(123.45)).toBe('123.45');
    });

    it('should pad with zeros for whole numbers', () => {
      expect(component.formatBetrag(100)).toBe('100.00');
    });

    it('should truncate beyond two decimal places', () => {
      expect(component.formatBetrag(1.234)).toBe('1.23');
    });

    it('should group thousands with an apostrophe (Swiss format)', () => {
      expect(component.formatBetrag(1234.5)).toBe('1\'234.50');
      expect(component.formatBetrag(1234567.891)).toBe('1\'234\'567.89');
    });
  });

  describe('getTotalBetrag', () => {
    it('should return 0 when no rechnungen generated', () => {
      component.generatedRechnungen = [];
      expect(component.getTotalBetrag()).toBe(0);
    });

    it('should sum endBetrag of all generated rechnungen', () => {
      component.generatedRechnungen = [
        { ...mockRechnung, endBetrag: 100.50 },
        { ...mockRechnung, endBetrag: 49.50 },
        { ...mockRechnung, endBetrag: 0.25 }
      ];
      expect(component.getTotalBetrag()).toBeCloseTo(150.25, 2);
    });

    it('should match formatBetrag output for the total', () => {
      component.generatedRechnungen = [
        { ...mockRechnung, endBetrag: 10 },
        { ...mockRechnung, endBetrag: 5.5 }
      ];
      expect(component.formatBetrag(component.getTotalBetrag())).toBe('15.50');
    });
  });

  describe('error message persistence', () => {
    it('should not auto-dismiss error messages', fakeAsync(() => {
      component.dateFrom = '';
      component.dateTo = '2024-12-31';
      component.selectedEinheitIds.add(1);
      component.onGenerate();
      expect(component.messageType).toBe('error');
      tick(5000);
      expect(component.messageType).toBe('error');
      expect(component.message).not.toBe('');
    }));

    it('should auto-dismiss success messages after 5s', fakeAsync(() => {
      component.dateFrom = '2024-01-01';
      component.dateTo = '2024-12-31';
      component.selectedEinheitIds.add(1);
      component.onGenerate();
      expect(component.messageType).toBe('success');
      tick(5000);
      expect(component.message).toBe('');
      expect(component.messageType).toBe('');
    }));
  });

  // ============ Hinweis auf den NK-Bereich (RechnungenGenerieren.md, FR-7 und FR-9) ============

  describe('Hinweis auf die Nebenkosten', () => {
    function hinweis(): HTMLElement | null {
      return fixture.nativeElement.querySelector('.zev-message--info');
    }

    it('should point to the ancillary costs area while the feature flag is on', () => {
      // Wer Nebenkostenrechnungen hier sucht, findet hier den Weg dorthin - eine zweite
      // Bedienoberflaeche waere teurer als dieser Satz.
      expect(hinweis()).toBeTruthy();
      expect(hinweis()!.textContent).toContain('NK_HINWEIS_AUF_RECHNUNGEN_SEITE');
    });

    it('should link to the billing list', () => {
      const link = hinweis()!.querySelector('a') as HTMLAnchorElement;

      expect(link.getAttribute('href')).toBe('/nebenkosten/abrechnung');
    });

    /** Bei ausgeschaltetem Flag sieht die Seite aus wie vor dieser Aenderung. */
    it('should not show the hint while the feature flag is off', async () => {
      nkFlagAktiv = false;
      const eigenes = TestBed.createComponent(RechnungenComponent);
      eigenes.detectChanges();
      await eigenes.whenStable();

      expect(eigenes.nativeElement.querySelector('.zev-message--info')).toBeNull();
    });

    it('should leave the rest of the page untouched', () => {
      // Kein Umschalter der Rechnungsart: Die Erzeugung liegt vollstaendig im NK-Bereich.
      expect(fixture.nativeElement.querySelector('input[type="radio"]')).toBeNull();
      expect(fixture.nativeElement.querySelector('app-quarter-selector')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('app-einheit-selector')).toBeTruthy();
    });
  });

  describe('Ladeanzeige', () => {
    it('should show the loading indicator while generating', () => {
      component.generating = true;
      fixture.detectChanges();
      const anzeige = fixture.nativeElement.querySelector('app-loading-indicator');
      expect(anzeige).not.toBeNull();
      expect(anzeige.textContent).toContain('RECHNUNGEN_WERDEN_GENERIERT');
    });

    it('should not show the loading indicator when idle', () => {
      component.generating = false;
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-loading-indicator')).toBeNull();
    });
  });
});
