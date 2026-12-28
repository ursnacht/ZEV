import { createSpyObj, SpyObj } from '../../../testing/spy';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import Keycloak from 'keycloak-js';
import { MesswerteChartComponent } from './messwerte-chart.component';
import { MesswerteService, MesswertData } from '../../services/messwerte.service';
import { EinheitService } from '../../services/einheit.service';
import { TranslationService } from '../../services/translation.service';
import { Einheit, EinheitTyp, MesspunktGruppe } from '../../models/einheit.model';
import { By } from '@angular/platform-browser';
import { IconComponent } from '../icon/icon.component';
import { of, Subject, throwError } from 'rxjs';
import { PreiszeitreiheService } from '../../services/preiszeitreihe.service';
import { PreiszeitreihePunkt } from '../../models/preiszeitreihe.model';
import { chartFarben } from '../../utils/chart-farben';
import { FeatureFlagService } from '../../services/feature-flag.service';

/**
 * Unit-Tests der Messwerte-Grafik (`Specs/Grafiken.md`).
 *
 * <p><b>Das Zeichnen ist gestubbt.</b> ECharts wird dynamisch nachgeladen und braucht ein gemessenes
 * Element mit Canvas — in jsdom gibt es beides nicht. Ohne den Stub liefe nach dem Testende ein
 * `setTimeout` in eine Zeichnung, deren Fehler niemand mehr zuordnet. Geprüft wird deshalb die
 * Logik, und die Diagramm-Optionen werden als **reine Funktion** aufgerufen.
 *
 * <p>Dass beide Datenreihen tatsächlich gezeichnet werden, zeigt nur der E2E-Test
 * (`tests/messwerte-grafik.spec.ts`) — er vergleicht die bemalten Pixel eines Zeitraums mit und ohne
 * Messwerte.
 */
describe('MesswerteChartComponent', () => {
  let component: MesswerteChartComponent;
  let fixture: ComponentFixture<MesswerteChartComponent>;
  let messwerteServiceSpy: SpyObj<MesswerteService>;
  let einheitServiceSpy: SpyObj<EinheitService>;
  let translationServiceSpy: SpyObj<TranslationService>;
  let zeichnenSpy: ReturnType<typeof vi.spyOn>;

  const mockConsumer: Einheit = { id: 1, name: 'Wohnung A', typ: EinheitTyp.CONSUMER };
  const mockProducer: Einheit = { id: 2, name: 'Solar Anlage', typ: EinheitTyp.PRODUCER };

  const messwerte: MesswertData[] = [
    { zeit: '2026-01-15T10:00:00', total: 1.5, zev: 0.5 },
    { zeit: '2026-01-15T10:15:00', total: 2.25, zev: 1.25 }
  ];

  const mockBezug: Einheit = { id: 3, name: 'Bezug von BKW', typ: EinheitTyp.BEZUG, messpunkt: 'Bilanz' };
  const mockRuecklieferung: Einheit = {
    id: 4, name: 'Rücklieferung an BKW', typ: EinheitTyp.RUECKLIEFERUNG, messpunkt: 'Bilanz'
  };
  const bilanz: MesspunktGruppe = { messpunkt: 'Bilanz', einheiten: [mockBezug, mockRuecklieferung] };

  let preiszeitreiheServiceSpy: SpyObj<PreiszeitreiheService>;
  /** Permissions des Testbenutzers; `tarife:manage` gibt die Checkbox „Einspeisetarif" frei. */
  let rollen: string[];
  /** Feature-Flag PREISZEITREIHE, als Signal wie im Betrieb. */
  const preiszeitreiheAktiv = signal(true);

  const preise: PreiszeitreihePunkt[] = [
    { zeit: '2026-01-15T10:00:00', preis: 0.08125 },
    { zeit: '2026-01-15T10:15:00', preis: 0.1234567 }
  ];

  /** Zugriff auf die privaten Bausteine — Testcode darf das, Produktivcode nicht. */
  function privat(): {
    optionen: (data: MesswertData[], preise?: PreiszeitreihePunkt[], produzent?: boolean,
               stufe?: 'stunde' | 'tag' | 'monat') => Record<string, unknown>;
    optionenMesspunkt: (reihen: { einheit: Einheit; daten: MesswertData[] }[],
                        preise?: PreiszeitreihePunkt[],
                        vergleich?: boolean, stufe?: 'stunde' | 'tag' | 'monat') => Record<string, unknown>;
    legende: (key: string, summe: number | null, kwh: string) => string;
    reihe: (name: string, daten: number[][], farbe?: string, flaeche?: number) => Record<string, unknown>;
  } {
    return component as unknown as ReturnType<typeof privat>;
  }

  beforeEach(async () => {
    messwerteServiceSpy = createSpyObj<MesswerteService>('MesswerteService',
      ['getMesswerteByEinheit', 'getVerteilmodus']);
    messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of([]));
    messwerteServiceSpy.getVerteilmodus.mockReturnValue(of('PRODUCER_MESSUNG'));

    einheitServiceSpy = createSpyObj<EinheitService>('EinheitService', ['getAllEinheiten']);
    einheitServiceSpy.getAllEinheiten.mockReturnValue(of([mockConsumer, mockProducer]));

    translationServiceSpy = createSpyObj<TranslationService>('TranslationService', ['translate', 'getCurrentLanguage']);
    translationServiceSpy.translate.mockImplementation((key: string) => key);
    translationServiceSpy.getCurrentLanguage.mockReturnValue('de');

    preiszeitreiheServiceSpy = createSpyObj<PreiszeitreiheService>('PreiszeitreiheService', ['getPunkte']);
    preiszeitreiheServiceSpy.getPunkte.mockReturnValue(of(preise));
    rollen = ['tarife:manage'];
    preiszeitreiheAktiv.set(true);

    await TestBed.configureTestingModule({
      imports: [MesswerteChartComponent],
      providers: [
        { provide: MesswerteService, useValue: messwerteServiceSpy },
        { provide: EinheitService, useValue: einheitServiceSpy },
        { provide: TranslationService, useValue: translationServiceSpy },
        { provide: PreiszeitreiheService, useValue: preiszeitreiheServiceSpy },
        { provide: Keycloak, useValue: { hasRealmRole: (rolle: string) => rollen.includes(rolle) } },
        {
          provide: FeatureFlagService,
          useValue: { isEnabled: (flag: string) => flag === 'PREISZEITREIHE' && preiszeitreiheAktiv() }
        }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MesswerteChartComponent);
    component = fixture.componentInstance;
    // Stub VOR detectChanges: `onSubmit` zeichnet sonst wirklich und fasst ECharts an.
    zeichnenSpy = vi.spyOn(
      component as unknown as { createChartsSequentially: (d: Map<number, MesswertData[]>) => Promise<void> },
      'createChartsSequentially').mockResolvedValue(undefined);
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
    it('should update selectedEinheiten from emitted einheiten', () => {
      component.onSelectionChange([mockConsumer]);
      expect(component.selectedEinheiten).toEqual([mockConsumer]);
    });
  });

  describe('onQuarterSelected', () => {
    it('should set dateFrom and dateTo from event', () => {
      component.onQuarterSelected({ von: '2024-01-01', bis: '2024-03-31' });
      expect(component.dateFrom).toBe('2024-01-01');
      expect(component.dateTo).toBe('2024-03-31');
    });
  });

  describe('onDateFromChange', () => {
    it('should set dateTo to last day of dateFrom month', () => {
      component.dateFrom = '2024-02-15';
      component.onDateFromChange();
      expect(component.dateTo).toBe('2024-02-29');
    });

    it('should not change dateTo when dateFrom is empty', () => {
      const prevDateTo = component.dateTo;
      component.dateFrom = '';
      component.onDateFromChange();
      expect(component.dateTo).toBe(prevDateTo);
    });
  });

  describe('onSubmit', () => {
    it('should show error when no einheiten selected', () => {
      component.selectedEinheiten = [];
      component.onSubmit();
      expect(component.messageType).toBe('error');
      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
    });

    it('should show error when dateFrom is after dateTo', () => {
      component.selectedEinheiten = [mockConsumer];
      component.dateFrom = '2024-12-31';
      component.dateTo = '2024-01-01';
      component.onSubmit();
      expect(component.messageType).toBe('error');
      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
    });

    it('should load messwerte for selected einheiten', () => {
      component.selectedEinheiten = [mockConsumer];
      component.dateFrom = '2024-01-01';
      component.dateTo = '2024-03-31';
      component.onSubmit();
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledWith(1, '2024-01-01', '2024-03-31');
    });

    it('should create one chart entry per selected einheit', () => {
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.onSubmit();

      expect(component.charts.length).toBe(2);
      expect(component.charts[0].einheiten).toEqual([mockConsumer]);
      expect(component.charts[0].messpunkt).toBeUndefined();
      expect(component.charts[0].instanz).toBeNull();
      expect(zeichnenSpy).toHaveBeenCalled();
    });

    it('should report the number of loaded data points', () => {
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(messwerte));
      component.selectedEinheiten = [mockConsumer];

      component.onSubmit();

      expect(component.messageType).toBe('success');
      expect(component.message).toContain('2');
      expect(component.loading).toBe(false);
    });

    it('should show a readable error when loading fails', () => {
      messwerteServiceSpy.getMesswerteByEinheit
        .mockReturnValue(throwError(() => ({ status: 400, error: { error: 'ZEITRAUM_UNGUELTIG' } })));
      component.selectedEinheiten = [mockConsumer];

      component.onSubmit();

      // Die Meldung des Backends, nicht der technische Text des HTTP-Clients.
      expect(component.messageType).toBe('error');
      expect(component.message).toBe('FEHLER_BEIM_LADEN_DER_DATEN: ZEITRAUM_UNGUELTIG');
      expect(component.loading).toBe(false);

      // Netzwerkfehler: Der Rumpf ist ein Ereignis-Objekt - nur der Text, kein "[object …]".
      messwerteServiceSpy.getMesswerteByEinheit
        .mockReturnValue(throwError(() => ({ status: 0, message: 'Http failure', error: new Event('error') })));
      component.onSubmit();
      expect(component.message).toBe('FEHLER_BEIM_LADEN_DER_DATEN');
    });
  });

  /** Bedienung wie in der Statistik (Specs/Grafiken.md, FR-1a). */
  describe('Bedienung wie Statistik', () => {
    function knopf(id: string): HTMLButtonElement {
      return fixture.debugElement.query(By.css('#' + id)).nativeElement as HTMLButtonElement;
    }

    it('should place the submit button next to the quarter buttons', () => {
      const anzeigen = fixture.debugElement.query(By.css('app-quarter-selector #grafikAnzeigen'));
      expect(anzeigen).not.toBeNull();
      expect((anzeigen.nativeElement as HTMLButtonElement).type).toBe('submit');
      expect(fixture.debugElement.queryAll(By.css('button[type="submit"]')).length).toBe(1);
      expect(fixture.debugElement.query(By.css('.zev-date-range-row #grafikAnzeigen'))).toBeNull();
    });

    it('should keep the submit button disabled until a unit is selected', () => {
      fixture.detectChanges();
      expect(knopf('grafikAnzeigen').disabled).toBe(true);

      component.selectedEinheiten = [mockConsumer];
      fixture.detectChanges();
      expect(knopf('grafikAnzeigen').disabled).toBe(false);

      component.loading = true;
      fixture.detectChanges();
      expect(knopf('grafikAnzeigen').disabled).toBe(true);
    });

    it('should offer paging and today in the date row, without pdf export', () => {
      const zeile = fixture.debugElement.query(By.css('.zev-date-range-row'));
      const ids = zeile.queryAll(By.css('button')).map(b => (b.nativeElement as HTMLButtonElement).id);
      expect(ids).toEqual(['zeitraumZurueck', 'zeitraumVor', 'zeitraumHeute']);
      expect(fixture.nativeElement.textContent).not.toContain('PDF_EXPORTIEREN');
    });

    it('should render chevron icons with translated title and aria-label', () => {
      const pruefe = (id: string, icon: string, key: string) => {
        const el = knopf(id);
        expect(el.getAttribute('title')).toBe(key);
        expect(el.getAttribute('aria-label')).toBe(key);
        const symbol = fixture.debugElement.query(By.css('#' + id)).query(By.directive(IconComponent));
        expect(symbol.componentInstance.name).toBe(icon);
      };
      pruefe('zeitraumZurueck', 'chevron-left', 'ZEITRAUM_ZURUECK');
      pruefe('zeitraumVor', 'chevron-right', 'ZEITRAUM_VOR');
      expect(knopf('zeitraumHeute').textContent).toContain('HEUTE');
    });

    it('should disable paging and today without a unit or while loading', () => {
      fixture.detectChanges();
      expect(knopf('zeitraumVor').disabled).toBe(true);
      expect(knopf('zeitraumHeute').disabled).toBe(true);

      component.selectedEinheiten = [mockConsumer];
      fixture.detectChanges();
      expect(knopf('zeitraumVor').disabled).toBe(false);
      expect(knopf('zeitraumHeute').disabled).toBe(false);

      component.loading = true;
      fixture.detectChanges();
      expect(knopf('zeitraumZurueck').disabled).toBe(true);
      expect(knopf('zeitraumHeute').disabled).toBe(true);
    });

    describe('onBlaettern', () => {
      it('should move a quarter forward and load immediately', () => {
        component.selectedEinheiten = [mockConsumer];
        component.dateFrom = '2026-07-01';
        component.dateTo = '2026-09-30';

        component.onBlaettern(1);

        expect(component.dateFrom).toBe('2026-10-01');
        expect(component.dateTo).toBe('2026-12-31');
        expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledWith(1, '2026-10-01', '2026-12-31');
      });

      it('should move a day backwards', () => {
        component.selectedEinheiten = [mockConsumer];
        component.dateFrom = '2026-10-13';
        component.dateTo = '2026-10-13';

        component.onBlaettern(-1);

        expect(component.dateFrom).toBe('2026-10-12');
        expect(component.dateTo).toBe('2026-10-12');
      });

      it('should not move without a unit, while loading or with an invalid range', () => {
        component.dateFrom = '2026-10-01';
        component.dateTo = '2026-10-07';
        component.onBlaettern(1);
        expect(component.dateFrom).toBe('2026-10-01');

        component.selectedEinheiten = [mockConsumer];
        component.loading = true;
        component.onBlaettern(1);
        expect(component.dateFrom).toBe('2026-10-01');

        component.loading = false;
        component.dateFrom = '2026-10-14';
        component.onBlaettern(1);
        expect(component.dateFrom).toBe('2026-10-14');
        expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
      });
    });

    describe('onHeute', () => {
      beforeEach(() => {
        vi.useFakeTimers();
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      it('should set both dates to today and load immediately', () => {
        vi.setSystemTime(new Date(2026, 9, 7, 14, 30));
        component.selectedEinheiten = [mockConsumer];

        component.onHeute();

        expect(component.dateFrom).toBe('2026-10-07');
        expect(component.dateTo).toBe('2026-10-07');
        expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledWith(1, '2026-10-07', '2026-10-07');
      });

      /** 00:30 Ortszeit ist im Sommer 22:30 UTC des Vortags - toISOString() lieferte den 06.10. */
      it('should use the local date shortly after midnight', () => {
        vi.setSystemTime(new Date(2026, 9, 7, 0, 30));
        component.selectedEinheiten = [mockConsumer];

        component.onHeute();

        expect(component.dateFrom).toBe('2026-10-07');
      });

      it('should reload when today is already shown', () => {
        vi.setSystemTime(new Date(2026, 9, 7, 9, 0));
        component.selectedEinheiten = [mockConsumer];
        component.onHeute();
        messwerteServiceSpy.getMesswerteByEinheit.mockClear();

        component.onHeute();

        expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('optionen', () => {
    it('should build two filled series, the ZEV share inside the total', () => {
      const optionen = privat().optionen(messwerte);
      const serien = optionen['series'] as
        { name: string; data: number[][]; areaStyle?: { opacity: number }; itemStyle: { color: string } }[];

      expect(serien).toHaveLength(2);
      // Beide im gespeicherten Vorzeichen: Der ZEV-Anteil liegt INNERHALB des Totals, nicht
      // gespiegelt darunter - er ist der Teil des Verbrauchs, den die eigene Produktion deckt.
      expect(serien[0].data[0][1]).toBe(1.5);
      expect(serien[1].data[0][1]).toBe(0.5);
      // Zwei Flaechen in zwei Farben; die ZEV-Flaeche ist dichter und ueberdeckt das Total.
      expect(serien[0].areaStyle).toBeDefined();
      expect(serien[1].areaStyle).toBeDefined();
      expect(serien[1].areaStyle!.opacity).toBeGreaterThan(serien[0].areaStyle!.opacity);
      expect(serien[1].itemStyle.color).not.toBe(serien[0].itemStyle.color);
    });

    it('should draw a producer above zero, with total, ZEV share and both sums mirrored', () => {
      // Die Produktion ist negativ gespeichert - so, wie sie aus dem Backend kommt.
      const produktion: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: -2, zev: -1.5 },
        { zeit: '2026-01-15T10:15:00', total: 0, zev: 0 }
      ];

      const serien = privat().optionen(produktion, [], true)['series'] as { name: string; data: number[][] }[];

      expect(serien[0].data.map(p => p[1])).toEqual([2, 0, 0]);
      expect(serien[1].data.map(p => p[1])).toEqual([1.5, 0, 0]);
      // Die 0 bleibt eine 0 (kein -0), und die Legende nennt die Summen ebenfalls positiv.
      expect(Object.is(serien[0].data[1][1], -0)).toBe(false);
      expect(serien[0].name).toBe('TOTAL (Σ 2.000 KWH)');
      expect(serien[1].name).toBe('ZEV (Σ 1.500 KWH)');

      // Der Tooltip liest denselben Punkt: auch dort positiv.
      const formatter = (privat().optionen(produktion, [], true)['tooltip'] as
        { formatter: (p: unknown[]) => string }).formatter;
      expect(formatter([{ seriesName: 'TOTAL', value: serien[0].data[0] }]).split('<br>')[1]).toBe('TOTAL: 2.000 KWH');
    });

    it('should keep the stored sign of every other einheit', () => {
      // Z.B. eine Ruecklieferung: negativ gespeichert, sie bleibt unter der Nulllinie.
      const ruecklieferung: MesswertData[] = [{ zeit: '2026-01-15T10:00:00', total: -2, zev: 0 }];

      const serien = privat().optionen(ruecklieferung)['series'] as { name: string; data: number[][] }[];

      expect(serien[0].data[0][1]).toBe(-2);
      expect(serien[0].name).toBe('TOTAL (Σ -2.000 KWH)');
    });

    it('should turn the timestamps into numbers for the time axis', () => {
      const serien = privat().optionen(messwerte)['series'] as { data: number[][] }[];

      expect(serien[0].data[0][0]).toBe(new Date('2026-01-15T10:00:00').getTime());
      expect((privat().optionen(messwerte)['xAxis'] as { type: string })['type']).toBe('time');
    });

    it('should offer zoom inside and as a slider', () => {
      const dataZoom = privat().optionen(messwerte)['dataZoom'] as { type: string }[];

      expect(dataZoom.map(z => z.type)).toEqual(['inside', 'slider']);
    });

    it('should name the y axis from the translation service and leave the time axis untitled', () => {
      const optionen = privat().optionen(messwerte);

      expect((optionen['yAxis'] as { name: string })['name']).toBe('KWH');
      // Kein Titel an der Zeitachse: Er stand mitten im Zoom-Schieber.
      expect((optionen['xAxis'] as { name?: string })['name']).toBeUndefined();
    });

    it('should draw the total of a producer in yellow and leave its ZEV share in the second colour', () => {
      const farben = chartFarben();
      const farbe = (optionen: Record<string, unknown>) =>
        (optionen['series'] as { itemStyle: { color: string } }[]).map(reihe => reihe.itemStyle.color);

      expect(farbe(privat().optionen(messwerte, [], true))).toEqual([farben.solar, farben.sekundaer]);
      // Jede andere Einheit bleibt in der Primaerfarbe.
      expect(farbe(privat().optionen(messwerte))).toEqual([farben.primaer, farben.sekundaer]);
    });

    it('should work with an empty data set', () => {
      const serien = privat().optionen([])['series'] as { data: number[][] }[];

      expect(serien).toHaveLength(2);
      expect(serien[0].data).toEqual([]);
    });

    it('should show a dash instead of a sum when there are no measurements', () => {
      const serien = privat().optionen([])['series'] as { name: string }[];

      expect(serien.map(reihe => reihe.name)).toEqual(['TOTAL (Σ –)', 'ZEV (Σ –)']);
    });

    it('should keep a sum of zero as a number when measurements exist', () => {
      const serien = privat().optionen([{ zeit: '2026-01-15T10:00:00', total: 0, zev: 0 }])['series'] as
        { name: string }[];

      expect(serien[0].name).toBe('TOTAL (Σ 0.000 KWH)');
    });
  });

  describe('legende', () => {
    it('should combine the translated name with the swiss formatted sum', () => {
      // 1234.5 -> 1'234.500: Hochkomma als Tausendertrennzeichen, drei Nachkommastellen.
      expect(privat().legende('TOTAL', 1234.5, 'kWh')).toBe("TOTAL (Σ 1'234.500 kWh)");
    });

    it('should keep the sign of a negative sum', () => {
      expect(privat().legende('ZEV', -12.25, 'kWh')).toBe('ZEV (Σ -12.250 kWh)');
    });
  });

  describe('Lücken', () => {
    const mitLuecke: MesswertData[] = [
      { zeit: '2026-01-15T10:00:00', total: 1.5, zev: 0.5 },
      { zeit: '2026-01-15T10:45:00', total: 2.25, zev: 1.25 }
    ];
    const zeit = (text: string) => new Date(text).getTime();

    it('should fill every missing interval between two values with zero', () => {
      const serien = privat().optionen(mitLuecke)['series'] as { name: string; data: number[][] }[];

      // 10:15 und 10:30 fehlen: beide stehen mit 0 in der Reihe, als Luecke gekennzeichnet (2),
      // damit der Tooltip einen Strich statt der 0 nennt. Danach der Abschlusspunkt (1).
      expect(serien[0].data).toEqual([
        [zeit('2026-01-15T10:00:00'), 1.5],
        [zeit('2026-01-15T10:15:00'), 0, 2],
        [zeit('2026-01-15T10:30:00'), 0, 2],
        [zeit('2026-01-15T10:45:00'), 2.25],
        [zeit('2026-01-15T11:00:00'), 2.25, 1]
      ]);
      expect(serien[1].data.map(p => p[1])).toEqual([0.5, 0, 0, 1.25, 1.25]);
      // Die Summe bleibt die der Messwerte.
      expect(serien[0].name).toBe('TOTAL (Σ 3.750 KWH)');
    });

    it('should show a dash instead of zero in the tooltip of a filled interval', () => {
      const optionen = privat().optionen(mitLuecke);
      const serien = optionen['series'] as { data: number[][] }[];
      const formatter = (optionen['tooltip'] as
        { formatter: (p: { seriesName: string; value: number[] }[]) => string }).formatter;

      const text = formatter([{ seriesName: 'Total', value: serien[0].data[1] }]);

      expect(text).toContain('15.01.2026 10:15');
      expect(text).toContain('Total: –');
      expect(text).not.toContain('0.000');
    });

    it('should keep a measured zero as a number in the tooltip', () => {
      const gemessen: MesswertData[] = [{ zeit: '2026-01-15T10:00:00', total: 0, zev: 0 }];
      const optionen = privat().optionen(gemessen);
      const serien = optionen['series'] as { data: number[][] }[];
      const formatter = (optionen['tooltip'] as
        { formatter: (p: { seriesName: string; value: number[] }[]) => string }).formatter;

      expect(formatter([{ seriesName: 'Total', value: serien[0].data[0] }])).toContain('Total: 0.000 KWH');
    });

    it('should not invent a gap in the night of the change to winter time', () => {
      // Lueckenlos auf der Uhr - zwischen 02:45 (Sommerzeit) und 03:00 (Winterzeit) liegen in
      // Europe/Zurich aber 75 Minuten. Gezaehlt wird deshalb in Ortszeit. (In einer Zeitzone ohne
      // Umstellung ist der Test trivial gruen.)
      const umstellung: MesswertData[] = ['01:45', '02:00', '02:15', '02:30', '02:45', '03:00', '03:15']
        .map(uhrzeit => ({ zeit: `2026-10-25T${uhrzeit}:00`, total: 1, zev: 0 }));

      const serien = privat().optionen(umstellung)['series'] as { data: number[][] }[];

      expect(serien[0].data.map(p => p[1])).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    });

    it('should fill a real gap across the change to winter time', () => {
      const umstellung: MesswertData[] = ['01:45', '03:15']
        .map(uhrzeit => ({ zeit: `2026-10-25T${uhrzeit}:00`, total: 1, zev: 0 }));

      const serien = privat().optionen(umstellung)['series'] as { data: number[][] }[];

      // 02:00 bis 03:00 auf der Uhr: fuenf Intervalle.
      expect(serien[0].data.map(p => p[1])).toEqual([1, 0, 0, 0, 0, 0, 1, 1]);
    });

    it('should not add points to a series without gaps', () => {
      const serien = privat().optionen(messwerte)['series'] as { data: number[][] }[];

      expect(serien[0].data.map(p => p[1])).toEqual([1.5, 2.25, 2.25]);
    });

    it('should fill gaps per einheit in a comparison, also for a mirrored producer', () => {
      const produktion: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: -1, zev: -1 },
        { zeit: '2026-01-15T10:30:00', total: -2, zev: -1 }
      ];
      const serien = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: messwerte },
        { einheit: mockProducer, daten: produktion }
      ], [], true)['series'] as { data: number[][] }[];

      // Der Konsument ist lueckenlos und bleibt es; beim Produzenten steht 10:15 mit 0 (nicht -0).
      expect(serien[0].data.map(p => p[1])).toEqual([1.5, 2.25, 2.25]);
      expect(serien[1].data.map(p => p[1])).toEqual([1, 0, 2, 2]);
      // Das Kennzeichen der Luecke ueberlebt das Spiegeln - sonst stuende im Tooltip wieder die 0.
      expect(serien[1].data[1][2]).toBe(2);
    });

    it('should keep the covered share in the colour of its consumer when a producer comes first', () => {
      const serien = privat().optionenMesspunkt([
        { einheit: mockProducer, daten: messwerte },
        { einheit: mockConsumer, daten: messwerte }
      ], [], true)['series'] as { name: string; itemStyle: { color: string } }[];
      const farben = chartFarben();

      // Produzent gelb, Konsument in der ersten Palettenfarbe - und seine Flaeche ebenso, nicht gelb.
      expect(serien.map(reihe => reihe.itemStyle.color)).toEqual([farben.solar, farben.primaer, farben.primaer]);
      expect(serien[2].name).toContain('Wohnung A – ZEV');
    });

    it('should fill gaps in the covered share of a comparison', () => {
      const serien = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: mitLuecke },
        { einheit: mockProducer, daten: messwerte }
      ], [], true)['series'] as { data: number[][] }[];

      expect(serien[2].data.map(p => p[1])).toEqual([0.5, 0, 0, 1.25, 1.25]);
      // Auch hier als Luecke gekennzeichnet (2), der Abschlusspunkt als solcher (1).
      expect(serien[2].data.map(p => p[2])).toEqual([undefined, 2, 2, undefined, 1]);
    });
  });

  describe('reihe', () => {
    it('should build a step line with sampling and without symbols', () => {
      const reihe = privat().reihe('Total', [[1, 2]], '#4CAF50');

      expect(reihe['type']).toBe('line');
      expect(reihe['step']).toBe('end');
      expect(reihe['sampling']).toBe('lttb');
      expect(reihe['showSymbol']).toBe(false);
      expect(reihe['connectNulls']).toBe(false);
      // Ohne Angabe eine reine Linie - gefuellt wird nur auf Verlangen.
      expect(reihe['areaStyle']).toBeUndefined();
    });

    it('should fill the area down to zero only when an opacity is given', () => {
      const reihe = privat().reihe('Total', [[1, 2]], '#4CAF50', 0.25);

      expect(reihe['areaStyle']).toEqual({ opacity: 0.25 });
      // Weiterhin eine Stufenlinie.
      expect(reihe['step']).toBe('end');
    });
  });

  // Specs/Grafiken.md, FR-8: zusaetzliches Diagramm je Messpunkt mit mehreren Einheiten
  describe('Messpunkt-Diagramm', () => {
    const bezugWerte: MesswertData[] = [
      { zeit: '2026-01-15T10:00:00', total: 1.5, zev: 0 },
      { zeit: '2026-01-15T10:15:00', total: 0, zev: 0 }
    ];
    const ruecklieferungWerte: MesswertData[] = [
      { zeit: '2026-01-15T10:00:00', total: 0, zev: 0 },
      { zeit: '2026-01-15T10:15:00', total: -2.25, zev: 0 }
    ];

    it('should enable the submit button with only a messpunkt selected', () => {
      component.onGruppenChange([bilanz]);
      fixture.detectChanges();

      expect(component.hatAuswahl).toBe(true);
      expect(fixture.nativeElement.querySelector('#grafikAnzeigen').disabled).toBe(false);
      expect(component.kannBlaettern).toBe(true);
      // Auch Blaettern und "Heute" zaehlen den Messpunkt als Auswahl (FR-1a.5).
      expect(fixture.nativeElement.querySelector('#zeitraumVor').disabled).toBe(false);
      expect(fixture.nativeElement.querySelector('#zeitraumHeute').disabled).toBe(false);
    });

    it('should load both einheiten of a selected messpunkt and add one chart for it', () => {
      component.selectedGruppen = [bilanz];
      component.dateFrom = '2026-01-01';
      component.dateTo = '2026-03-31';

      component.onSubmit();

      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(2);
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledWith(3, '2026-01-01', '2026-03-31');
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledWith(4, '2026-01-01', '2026-03-31');
      expect(component.charts.length).toBe(1);
      expect(component.charts[0].messpunkt).toBe('Bilanz');
      expect(component.charts[0].einheiten).toEqual([mockBezug, mockRuecklieferung]);
    });

    it('should load an einheit only once when it is selected alone and as part of its messpunkt', () => {
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(messwerte));
      component.selectedEinheiten = [mockConsumer, mockBezug];
      component.selectedGruppen = [bilanz];

      component.onSubmit();

      // Wohnung, Bezug, Ruecklieferung - der Bezug nicht zweimal.
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(3);
      // Erst die Einheiten, danach der Messpunkt.
      expect(component.charts.map(c => c.schluessel)).toEqual(['1', '3', 'messpunkt-0']);
      // Gemeldet werden die geladenen Einheiten (3) und ihre Datenpunkte (3 x 2), nicht die Diagramme.
      expect(component.message).toBe('6 DATENPUNKTE_FUER 3 EINHEITEN_GELADEN');
    });

    it('should title the messpunkt panel with both einheiten and the messpunkt', () => {
      component.selectedEinheiten = [mockConsumer];
      component.selectedGruppen = [bilanz];

      component.onSubmit();
      fixture.detectChanges();

      const titel: HTMLElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('.zev-panel--chart .zev-panel__title'));
      expect(titel.map(t => t.textContent?.trim())).toEqual([
        'Wohnung A [KONSUMENT]',
        'Bezug von BKW [TYP_BEZUG] / Rücklieferung an BKW [TYP_RUECKLIEFERUNG] / [Bilanz]'
      ]);
      expect(fixture.nativeElement.querySelector('#chart-messpunkt-0')).not.toBeNull();
    });

    it('should draw one series per einheit with its stored sign and without a ZEV series', () => {
      const optionen = privat().optionenMesspunkt([
        { einheit: mockBezug, daten: bezugWerte },
        { einheit: mockRuecklieferung, daten: ruecklieferungWerte }
      ]);
      const series = optionen['series'] as { name: string; data: number[][]; lineStyle: { color?: string } }[];

      expect(series.length).toBe(2);
      // Name der Einheit samt Summe im Schweizer Format - kein TOTAL/ZEV.
      expect(series[0].name).toBe('Bezug von BKW (Σ 1.500 KWH)');
      expect(series[1].name).toBe('Rücklieferung an BKW (Σ -2.250 KWH)');
      // Nicht gespiegelt: Die Ruecklieferung ist negativ gespeichert und bleibt es.
      // Je Reihe die beiden Messwerte, dazu der Abschlusspunkt mit dem letzten Wert.
      expect(series[0].data.map(p => p[1])).toEqual([1.5, 0, 0]);
      expect(series[1].data.map(p => p[1])).toEqual([0, -2.25, -2.25]);
      // Zwei verschiedene Reihenfarben, beide gesetzt.
      expect(series[0].lineStyle.color).toBeTruthy();
      expect(series[1].lineStyle.color).toBeTruthy();
      expect(series[0].lineStyle.color).not.toBe(series[1].lineStyle.color);
    });

    it('should share axes, zoom and step line with the single-unit chart', () => {
      const einzeln = privat().optionen(messwerte);
      const messpunkt = privat().optionenMesspunkt([{ einheit: mockBezug, daten: bezugWerte }]);

      expect(JSON.stringify(messpunkt['dataZoom'])).toBe(JSON.stringify(einzeln['dataZoom']));
      expect((messpunkt['xAxis'] as { type: string; name: string }).type).toBe('time');
      expect((messpunkt['yAxis'] as { name: string }).name).toBe('KWH');
      // Einzeilig blaetternd: Mit den Namen der Einheiten braeche die Legende sonst um.
      expect((messpunkt['legend'] as { type: string }).type).toBe('scroll');
      const reihe = (messpunkt['series'] as Record<string, unknown>[])[0];
      expect(reihe['step']).toBe('end');
      expect(reihe['sampling']).toBe('lttb');
    });

    it('should give three producers three yellow tones and start again with the fourth', () => {
      const farben = chartFarben();
      const reihen = [1, 2, 3, 4].map(n => ({
        einheit: { id: 200 + n, name: `PV ${n}`, typ: EinheitTyp.PRODUCER } as Einheit,
        daten: [] as MesswertData[]
      }));

      const series = privat().optionenMesspunkt(reihen, [], true)['series'] as { lineStyle: { color?: string } }[];

      // Der vierte bleibt gelb (erster Ton) - lieber doppelt als eine Farbe ausserhalb der Gelbtoene.
      expect(series.map(reihe => reihe.lineStyle.color)).toEqual([...farben.solarReihen, farben.solarReihen[0]]);

      // Dasselbe im Messpunkt-Diagramm (ohne Vergleich), und die Legende traegt je den Ton der Linie.
      const messpunkt = privat().optionenMesspunkt(reihen)['series'] as
        { lineStyle: { color?: string }; itemStyle: { color?: string } }[];
      expect(messpunkt.map(reihe => reihe.lineStyle.color)).toEqual([...farben.solarReihen, farben.solarReihen[0]]);
      expect(messpunkt.map(reihe => reihe.itemStyle.color)).toEqual(messpunkt.map(reihe => reihe.lineStyle.color));
    });

    it('should give five series their own token colour, never yellow, and leave a sixth to the library', () => {
      const reihen = [1, 2, 3, 4, 5, 6].map(n => ({
        einheit: { id: 100 + n, name: `Einheit ${n}`, typ: EinheitTyp.CONSUMER } as Einheit,
        daten: [] as MesswertData[]
      }));

      const series = privat().optionenMesspunkt(reihen)['series'] as
        { lineStyle: { color?: string }; itemStyle?: unknown }[];

      // Fuenf verschiedene Farben: Zwei Kurven im selben Ton waeren in der Legende nicht zu
      // unterscheiden. Gelb ist nicht dabei - es gehoert der Produktion.
      const farben = series.slice(0, 5).map(reihe => reihe.lineStyle.color);
      expect(farben.every(farbe => !!farbe)).toBe(true);
      expect(new Set(farben).size).toBe(5);
      expect(farben).not.toContain(chartFarben().solar);
      // Danach ist die Token-Palette erschoepft - lieber die von ECharts als eine Farbe doppelt.
      expect(series[5].lineStyle.color).toBeUndefined();
      expect(series[5].itemStyle).toBeUndefined();
    });

    it('should draw every producer in a yellow tone and keep the order of colours for the others', () => {
      const einheit = (id: number, typ: EinheitTyp) =>
        ({ einheit: { id, name: `Einheit ${id}`, typ } as Einheit, daten: [] as MesswertData[] });
      const farben = chartFarben();

      // Der Produzent steht an erster und an dritter Stelle - an der Stelle haengt die Farbe nicht.
      const series = privat().optionenMesspunkt([
        einheit(1, EinheitTyp.PRODUCER), einheit(2, EinheitTyp.CONSUMER),
        einheit(3, EinheitTyp.PRODUCER), einheit(4, EinheitTyp.BEZUG)
      ], [], true)['series'] as { lineStyle: { color?: string }; itemStyle: { color?: string } }[];

      // Der zweite Produzent traegt den zweiten Gelbton, damit die beiden unterscheidbar bleiben.
      expect(series.map(reihe => reihe.lineStyle.color))
        .toEqual([farben.solar, farben.primaer, farben.solarReihen[1], farben.sekundaer]);
      // Linie und Legendensymbol tragen dieselbe Farbe.
      expect(series[0].itemStyle.color).toBe(farben.solar);
    });

    it('should draw an empty series when an einheit has no measurements', () => {
      const optionen = privat().optionenMesspunkt([
        { einheit: mockBezug, daten: bezugWerte },
        { einheit: mockRuecklieferung, daten: [] }
      ]);
      const series = optionen['series'] as { name: string; data: number[][] }[];

      expect(series[1].data).toEqual([]);
      expect(series[1].name).toBe('Rücklieferung an BKW (Σ –)');
    });
  });

  // Specs/Grafiken.md, FR-9: alle gewaehlten Einheiten in einem Diagramm
  describe('Vergleich', () => {
    const vergleichButton = (): HTMLButtonElement =>
      fixture.nativeElement.querySelector('#grafikVergleich');
    const panelTitel = (): string[] => Array.from(
      fixture.nativeElement.querySelectorAll('.zev-panel--chart .zev-panel__title') as NodeListOf<HTMLElement>)
      .map(titel => (titel.textContent ?? '').replace(/\s+/g, ' ').trim());

    it('should offer the button next to the submit button, disabled below two einheiten', () => {
      const slot: HTMLElement = fixture.nativeElement.querySelector('app-quarter-selector');
      expect(slot.querySelector('#grafikAnzeigen')).not.toBeNull();
      expect(slot.querySelector('#grafikVergleich')).not.toBeNull();
      expect(vergleichButton().textContent).toContain('GRAFIK_VERGLEICH');
      expect(vergleichButton().disabled).toBe(true);
      // Rechts von "Anzeigen", als sekundaere Schaltflaeche - und kein zweiter Submit-Button:
      // Enter im Formular soll weiterhin "Anzeigen" ausloesen.
      const knoepfe = Array.from(slot.querySelectorAll('button')).map(knopf => knopf.id);
      expect(knoepfe.indexOf('grafikVergleich')).toBe(knoepfe.indexOf('grafikAnzeigen') + 1);
      expect(vergleichButton().classList.contains('zev-button--secondary')).toBe(true);
      expect(vergleichButton().type).toBe('button');

      // Eine Einheit ist kein Vergleich.
      component.onSelectionChange([mockConsumer]);
      fixture.detectChanges();
      expect(component.kannVergleichen).toBe(false);
      expect(vergleichButton().disabled).toBe(true);

      component.onSelectionChange([mockConsumer, mockProducer]);
      fixture.detectChanges();
      expect(vergleichButton().disabled).toBe(false);
    });

    it('should disable the comparison while loading or without a complete period', () => {
      component.onSelectionChange([mockConsumer, mockProducer]);
      fixture.detectChanges();
      expect(vergleichButton().disabled).toBe(false);

      component.loading = true;
      fixture.detectChanges();
      expect(vergleichButton().disabled).toBe(true);

      component.loading = false;
      component.dateTo = '';
      fixture.detectChanges();
      expect(vergleichButton().disabled).toBe(true);
    });

    it('should enable the comparison for a single messpunkt with two einheiten', () => {
      component.onGruppenChange([bilanz]);
      fixture.detectChanges();

      expect(component.kannVergleichen).toBe(true);
      expect(vergleichButton().disabled).toBe(false);
    });

    it('should replace the single charts by one chart with all selected einheiten', () => {
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.onSubmit();
      fixture.detectChanges();
      expect(component.charts.length).toBe(2);

      vergleichButton().click();
      fixture.detectChanges();

      // Die zwei einzelnen Diagramme sind weg, es steht genau eines.
      expect(component.charts.length).toBe(1);
      expect(component.charts[0].vergleich).toBe(true);
      expect(component.charts[0].einheiten).toEqual([mockConsumer, mockProducer]);
      expect(fixture.nativeElement.querySelectorAll('.zev-panel--chart').length).toBe(1);
      expect(fixture.nativeElement.querySelector('#chart-vergleich')).not.toBeNull();
      expect(panelTitel()).toEqual(['GRAFIK_VERGLEICH: 2 EINHEITEN']);
    });

    it('should load each einheit once, also when it is selected through its messpunkt too', () => {
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(messwerte));
      component.selectedEinheiten = [mockConsumer, mockBezug];
      component.selectedGruppen = [bilanz];

      component.onVergleich();

      // Wohnung, Bezug, Ruecklieferung - der Bezug nicht zweimal, weder geladen noch gezeichnet.
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(3);
      expect(component.charts[0].einheiten).toEqual([mockConsumer, mockBezug, mockRuecklieferung]);
      expect(component.message).toBe('6 DATENPUNKTE_FUER 3 EINHEITEN_GELADEN');
    });

    it('should mirror only producers, including the sum, and leave a zero untouched', () => {
      const produktion: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: 0, zev: 0 },
        { zeit: '2026-01-15T10:15:00', total: -1.288, zev: -1 }
      ];
      const ruecklieferung: MesswertData[] = [{ zeit: '2026-01-15T10:15:00', total: -2.25, zev: 0 }];

      const serien = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: messwerte },
        { einheit: mockProducer, daten: produktion },
        { einheit: mockRuecklieferung, daten: ruecklieferung }
      ], [], true)['series'] as { name: string; data: number[][] }[];

      // Verbraucher unveraendert.
      expect(serien[0].data.map(p => p[1])).toEqual([1.5, 2.25, 2.25]);
      // Produzent gespiegelt: positiv, in Reihe und Summe. Die 0 bleibt eine 0 (kein -0).
      expect(serien[1].data.map(p => p[1])).toEqual([0, 1.288, 1.288]);
      expect(Object.is(serien[1].data[0][1], -0)).toBe(false);
      expect(serien[1].name).toBe('Solar Anlage (Σ 1.288 KWH)');
      // Die Ruecklieferung ist kein Produzent und bleibt unter der Nulllinie.
      expect(serien[2].data.map(p => p[1])).toEqual([-2.25, -2.25]);
      expect(serien[2].name).toBe('Rücklieferung an BKW (Σ -2.250 KWH)');
    });

    it('should add the covered share of each consumer as an area in its colour, after all lines', () => {
      const ohneAnteil: MesswertData[] = [{ zeit: '2026-01-15T10:00:00', total: 0.75, zev: 0 }];
      const produktion: MesswertData[] = [{ zeit: '2026-01-15T10:00:00', total: -2, zev: -1.5 }];
      const zweiter: Einheit = { ...mockConsumer, id: 99, name: 'Wohnung B' };

      const serien = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: messwerte },
        { einheit: mockProducer, daten: produktion },
        { einheit: zweiter, daten: ohneAnteil }
      ], [], true)['series'] as
        { name: string; data: number[][]; areaStyle?: { opacity: number };
          itemStyle: { color: string }; lineStyle: { width: number } }[];

      // Drei Linien in der Reihenfolge der Einheiten, danach EINE Flaeche: Der Produzent bekommt
      // keine (dieselbe Energie noch einmal), der Konsument ohne ZEV-Anteil auch nicht.
      expect(serien.map(reihe => reihe.name)).toEqual([
        'Wohnung A (Σ 3.750 KWH)', 'Solar Anlage (Σ 2.000 KWH)', 'Wohnung B (Σ 0.750 KWH)',
        'Wohnung A – ZEV (Σ 1.750 KWH)']);
      expect(serien.slice(0, 3).every(reihe => reihe.areaStyle === undefined)).toBe(true);
      const flaeche = serien[3];
      expect(flaeche.areaStyle).toBeDefined();
      // Der gedeckte Anteil im gespeicherten Vorzeichen, mit Abschlusspunkt.
      expect(flaeche.data.map(p => p[1])).toEqual([0.5, 1.25, 1.25]);
      // In der Farbe der Linie des Konsumenten, mit duennerem Rand.
      expect(flaeche.itemStyle.color).toBe(serien[0].itemStyle.color);
      expect(flaeche.lineStyle.width).toBeLessThan(serien[0].lineStyle.width);
    });

    describe('Überschuss', () => {
      type Reihe = { id?: string; name: string; data: number[][]; stack?: string; sampling?: string;
        areaStyle?: { opacity: number }; itemStyle?: { color: string }; lineStyle: { width: number } };
      const verbrauch: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: 0.5, zev: 0.25 },
        { zeit: '2026-01-15T10:15:00', total: 0.75, zev: 0.75 },
        { zeit: '2026-01-15T10:30:00', total: 0.25, zev: 0.25 }
      ];
      const produktion: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: -0.25, zev: -0.25 },
        { zeit: '2026-01-15T10:15:00', total: -2, zev: -0.75 },
        { zeit: '2026-01-15T10:30:00', total: -1, zev: -0.25 }
      ];
      const vergleich = (reihen: { einheit: Einheit; daten: MesswertData[] }[]) =>
        privat().optionenMesspunkt(reihen, [], true);

      it('should fill the band between one consumer and one producer where production is higher', () => {
        const serien = vergleich([
          { einheit: mockConsumer, daten: verbrauch },
          { einheit: mockProducer, daten: produktion }
        ])['series'] as Reihe[];

        // Zwei Linien, der gedeckte Verbrauch, dann Hilfsreihe und Band.
        expect(serien).toHaveLength(5);
        const [basis, band] = serien.slice(3);
        // Die Hilfsreihe traegt den Verbrauch und ist unsichtbar: keine Flaeche, keine Linie.
        expect(basis.data.map(p => p[1])).toEqual([0.5, 0.75, 0.25, 0.25]);
        expect(basis.areaStyle).toBeUndefined();
        expect(basis.lineStyle.width).toBe(0);
        // Das Band: Produktion minus Verbrauch, nie negativ (erstes Intervall: 0.25 < 0.5).
        expect(band.data.map(p => p[1])).toEqual([0, 1.25, 0.75, 0.75]);
        expect(band.name).toBe('STEUERUNG_UEBERSCHUSS (Σ 2.000 KWH)');
        expect(band.areaStyle).toBeDefined();
        expect(band.lineStyle.width).toBe(0);
        // Im Gelb des Produzenten, auf die Hilfsreihe gestapelt.
        expect(band.itemStyle?.color).toBe(serien[1].itemStyle?.color);
        expect(band.itemStyle?.color).toBe(chartFarben().solar);
        expect(band.stack).toBeDefined();
        expect(band.stack).toBe(basis.stack);
        // Immer auf die Hilfsreihe, auch bei negativem Verbrauch (Standard von ECharts: samesign).
        expect((band as unknown as { stackStrategy: string }).stackStrategy).toBe('all');
        // Gestapelt wird nach Position: gleiche Zeitpunkte, keine Ausduennung.
        expect(band.data.map(p => p[0])).toEqual(basis.data.map(p => p[0]));
        expect(band.sampling).toBeUndefined();
        expect(basis.sampling).toBeUndefined();
      });

      it('should list the band in the legend as filled, and hide the helper series from legend and tooltip', () => {
        const optionen = vergleich([
          { einheit: mockConsumer, daten: verbrauch },
          { einheit: mockProducer, daten: produktion }
        ]);
        const legende = (optionen['legend'] as { data: (string | { name: string; icon: string })[] }).data;

        expect(legende).toHaveLength(4);
        expect(legende[3]).toEqual({ name: 'STEUERUNG_UEBERSCHUSS (Σ 2.000 KWH)', icon: 'roundRect' });

        const formatter = (optionen['tooltip'] as { formatter: (p: unknown[]) => string }).formatter;
        const zeit = new Date('2026-01-15T10:15:00').getTime();
        const text = formatter([
          { seriesName: 'Wohnung A', value: [zeit, 0.75] },
          { seriesName: 'series', seriesId: 'ueberschuss-basis', value: [zeit, 0.75] },
          { seriesName: 'STEUERUNG_UEBERSCHUSS', value: [zeit, 1.25] }
        ]);
        expect(text.split('<br>').slice(1)).toEqual(['Wohnung A: 0.750 KWH', 'STEUERUNG_UEBERSCHUSS: 1.250 KWH']);
      });

      it('should not claim a surplus where one of the two has no measurement', () => {
        const optionen = vergleich([
          // Dem Konsumenten fehlt 10:15, dem Produzenten 10:30 (Luecke bis 10:45).
          { einheit: mockConsumer, daten: [verbrauch[0], verbrauch[2]] },
          { einheit: mockProducer, daten: [
            { zeit: '2026-01-15T10:00:00', total: -1, zev: 0 },
            { zeit: '2026-01-15T10:15:00', total: -2, zev: 0 },
            { zeit: '2026-01-15T10:45:00', total: -1, zev: 0 }
          ] }
        ]);
        const serien = optionen['series'] as Reihe[];
        const band = serien[serien.length - 1];

        // 10:00 gemessen (1 - 0.5); 10:15 und 10:30 als Luecke gekennzeichnet; 10:45 fehlt der Verbrauch.
        expect(band.data.slice(0, 4)).toEqual([
          [new Date('2026-01-15T10:00:00').getTime(), 0.5],
          [new Date('2026-01-15T10:15:00').getTime(), 0, 2],
          [new Date('2026-01-15T10:30:00').getTime(), 0, 2],
          [new Date('2026-01-15T10:45:00').getTime(), 0, 2]
        ]);
        expect(band.name).toBe('STEUERUNG_UEBERSCHUSS (Σ 0.500 KWH)');

        // Der Tooltip nennt dort den Strich statt "0.000 kWh" - beim Produzenten wie beim Konsumenten.
        const formatter = (optionen['tooltip'] as { formatter: (p: unknown[]) => string }).formatter;
        for (const punkt of band.data.slice(1, 4)) {
          expect(formatter([{ seriesName: 'STEUERUNG_UEBERSCHUSS', value: punkt }]).split('<br>')[1])
            .toBe('STEUERUNG_UEBERSCHUSS: –');
        }
      });

      it('should draw no band without a surplus, with several consumers or producers, or in a messpunkt chart', () => {
        const hatBand = (optionen: Record<string, unknown>) =>
          (optionen['series'] as Reihe[]).some(reihe => reihe.stack !== undefined);
        const zweiter: Einheit = { ...mockConsumer, id: 99, name: 'Wohnung B' };
        const zweiteAnlage: Einheit = { ...mockProducer, id: 98, name: 'PV 2' };

        // Die Produktion liegt in jedem Intervall unter dem Verbrauch.
        expect(hatBand(vergleich([
          { einheit: mockConsumer, daten: verbrauch },
          { einheit: mockProducer, daten: [{ zeit: '2026-01-15T10:00:00', total: -0.25, zev: -0.25 }] }
        ]))).toBe(false);
        expect(hatBand(vergleich([
          { einheit: mockConsumer, daten: verbrauch }, { einheit: zweiter, daten: verbrauch },
          { einheit: mockProducer, daten: produktion }
        ]))).toBe(false);
        expect(hatBand(vergleich([
          { einheit: mockConsumer, daten: verbrauch },
          { einheit: mockProducer, daten: produktion }, { einheit: zweiteAnlage, daten: produktion }
        ]))).toBe(false);
        // Andere Typen stoeren nicht: Bezug daneben, das Band bleibt.
        expect(hatBand(vergleich([
          { einheit: mockConsumer, daten: verbrauch }, { einheit: mockBezug, daten: verbrauch },
          { einheit: mockProducer, daten: produktion }
        ]))).toBe(true);
        // Im Messpunkt-Diagramm (ohne Vergleich) nie.
        expect(hatBand(privat().optionenMesspunkt([
          { einheit: mockConsumer, daten: verbrauch },
          { einheit: mockProducer, daten: produktion }
        ]))).toBe(false);
      });
    });

    it('should mark filled series with a filled legend symbol and list every series', () => {
      const optionen = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: messwerte },
        { einheit: mockProducer, daten: messwerte }
      ], [], true);
      const serien = optionen['series'] as { name: string }[];
      const legende = (optionen['legend'] as { data: (string | { name: string; icon: string })[] }).data;

      // Linien als blosser Name (Liniensymbol von ECharts), die Flaeche mit gefuelltem Rechteck -
      // und kein Eintrag fehlt: Mit `data` zeigt ECharts nur, was darin steht.
      expect(legende).toEqual([
        serien[0].name, serien[1].name, { name: 'Wohnung A – ZEV (Σ 1.750 KWH)', icon: 'roundRect' }]);
      expect(legende).toHaveLength(serien.length);
    });

    it('should keep the einspeisetarif in the legend, as a line, and mark total and ZEV as filled', () => {
      const legende = (privat().optionen(messwerte, preise)['legend'] as
        { data: (string | { name: string; icon: string })[] }).data;

      // Total und ZEV sind Flaechen, der Einspeisetarif eine Linie - und er fehlt nicht.
      expect(legende).toHaveLength(3);
      expect(legende.slice(0, 2).every(eintrag => typeof eintrag !== 'string' && eintrag.icon === 'roundRect'))
        .toBe(true);
      expect(legende[2]).toBe('GRAFIK_EINSPEISETARIF_CHF_KWH');
    });

    it('should not add covered areas to a messpunkt chart', () => {
      const serien = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: messwerte },
        { einheit: mockProducer, daten: messwerte }
      ])['series'] as { name: string; areaStyle?: unknown }[];

      expect(serien).toHaveLength(2);
      expect(serien.every(reihe => reihe.areaStyle === undefined)).toBe(true);
    });

    it('should show a dash as the sum of a producer without measurements', () => {
      const serien = privat().optionenMesspunkt([
        { einheit: mockConsumer, daten: messwerte },
        { einheit: mockProducer, daten: [] }
      ], [], true)['series'] as { name: string; data: number[][] }[];

      // Ohne Messwerte gibt es nichts zu spiegeln - auch keine Summe.
      expect(serien[1].name).toBe('Solar Anlage (Σ –)');
      expect(serien[1].data).toEqual([]);
    });

    it('should mirror producers outside the comparison too', () => {
      const produktion: MesswertData[] = [{ zeit: '2026-01-15T10:15:00', total: -1.288, zev: -1 }];

      // Ohne `vergleich`: das Messpunkt-Diagramm. Die Produktion steht auch dort positiv.
      const serien = privat().optionenMesspunkt([{ einheit: mockProducer, daten: produktion }])['series'] as
        { name: string; data: number[][] }[];

      expect(serien[0].data.map(p => p[1])).toEqual([1.288, 1.288]);
      expect(serien[0].name).toBe('Solar Anlage (Σ 1.288 KWH)');
    });

    it('should return to the single charts on Anzeigen', () => {
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.onVergleich();
      expect(component.modus).toBe('vergleich');

      component.onSubmit();

      expect(component.modus).toBe('einzeln');
      expect(component.charts.map(c => c.schluessel)).toEqual(['1', '2']);
    });

    it('should keep the comparison when paging and jumping to today', () => {
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.dateFrom = '2026-10-13';
      component.dateTo = '2026-10-13';
      component.onVergleich();

      component.onBlaettern(1);
      expect(component.dateFrom).toBe('2026-10-14');
      expect(component.charts.map(c => c.schluessel)).toEqual(['vergleich']);

      component.onHeute();
      expect(component.charts.map(c => c.schluessel)).toEqual(['vergleich']);
    });

    it('should stay with the single charts when paging after returning from the comparison', () => {
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.dateFrom = '2026-10-13';
      component.dateTo = '2026-10-13';
      component.onVergleich();
      component.onSubmit();

      component.onBlaettern(1);

      expect(component.charts.map(c => c.schluessel)).toEqual(['1', '2']);
    });

    it('should fall back to the single chart when the selection shrank below two einheiten', () => {
      // Nach dem Vergleich die Auswahl auf eine Einheit verkleinert, dann geblaettert: Ein
      // "Vergleich: 1 Einheiten" mit einer Linie waere keiner.
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.dateFrom = '2026-10-13';
      component.dateTo = '2026-10-13';
      component.onVergleich();

      component.onSelectionChange([mockConsumer]);
      component.onBlaettern(1);

      expect(component.modus).toBe('einzeln');
      expect(component.charts.map(c => c.schluessel)).toEqual(['1']);
      expect(component.charts[0].vergleich).toBeUndefined();
    });

    it('should do nothing without two einheiten', () => {
      component.selectedEinheiten = [mockConsumer];

      component.onVergleich();

      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
      expect(component.modus).toBe('einzeln');
      expect(component.charts).toEqual([]);
    });
  });

  // Specs/Grafiken.md, FR-10: Einspeisetarif einblenden
  describe('Einspeisetarif', () => {
    const checkbox = (): HTMLInputElement | null =>
      fixture.nativeElement.querySelector('#grafikEinspeisetarif');
    type Reihe = { id?: string; name: string; yAxisIndex?: number; step?: string; data: number[][];
      lineStyle: { color?: string; type?: string } };

    it('should offer the checkbox right of the comparison button, unchecked', () => {
      const slot: HTMLElement = fixture.nativeElement.querySelector('app-quarter-selector');
      const ids = Array.from(slot.querySelectorAll('button, input[type="checkbox"]')).map(e => e.id);

      expect(ids.indexOf('grafikEinspeisetarif')).toBe(ids.indexOf('grafikVergleich') + 1);
      expect(checkbox()!.checked).toBe(false);
      expect(slot.querySelector('label[for="grafikEinspeisetarif"]')?.textContent)
        .toContain('GRAFIK_EINSPEISETARIF');
    });

    it('should hide the checkbox without the permission tarife:manage', () => {
      // Die Preiszeitreihe verlangt tarife:manage - ohne sie liefe jeder Klick in ein 403.
      rollen = [];
      const ohneRecht = TestBed.createComponent(MesswerteChartComponent);
      ohneRecht.detectChanges();

      expect(ohneRecht.componentInstance.darfEinspeisetarif).toBe(false);
      expect(ohneRecht.nativeElement.querySelector('#grafikEinspeisetarif')).toBeNull();
      // Die uebrigen Schaltflaechen bleiben.
      expect(ohneRecht.nativeElement.querySelector('#grafikVergleich')).not.toBeNull();
    });

    it('should hide the checkbox while the feature PREISZEITREIHE is off', async () => {
      preiszeitreiheAktiv.set(false);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(checkbox()).toBeNull();
    });

    it('should disable the checkbox while loading', () => {
      // Ein Umschalten mitten im Laden startete einen zweiten Lauf neben dem ersten.
      component.loading = true;
      fixture.detectChanges();
      expect(checkbox()!.disabled).toBe(true);

      component.loading = false;
      fixture.detectChanges();
      expect(checkbox()!.disabled).toBe(false);
    });

    it('should not ask for prices while the checkbox is off', () => {
      component.selectedEinheiten = [mockConsumer];

      component.onSubmit();

      expect(preiszeitreiheServiceSpy.getPunkte).not.toHaveBeenCalled();
      expect(component.messageType).toBe('success');
    });

    it('should only remember the choice while no chart is shown', () => {
      component.selectedEinheiten = [mockConsumer];

      checkbox()!.click();

      expect(component.mitEinspeisetarif).toBe(true);
      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
      expect(preiszeitreiheServiceSpy.getPunkte).not.toHaveBeenCalled();
    });

    it('should load the prices of the period once, together with the measurements', () => {
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(messwerte));
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.dateFrom = '2026-01-15';
      component.dateTo = '2026-01-16';
      component.mitEinspeisetarif = true;

      component.onSubmit();

      // Ein Abruf fuer alle Diagramme, nicht einer je Einheit.
      expect(preiszeitreiheServiceSpy.getPunkte).toHaveBeenCalledTimes(1);
      expect(preiszeitreiheServiceSpy.getPunkte).toHaveBeenCalledWith('2026-01-15', '2026-01-16');
      expect(component.charts.length).toBe(2);
      expect(component.message).toBe('4 DATENPUNKTE_FUER 2 EINHEITEN_GELADEN');
      expect((component as unknown as { preise: PreiszeitreihePunkt[] }).preise).toEqual(preise);
    });

    it('should reload with and without prices when toggled while charts are shown', () => {
      component.selectedEinheiten = [mockConsumer];
      component.onSubmit();
      fixture.detectChanges();
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(1);

      checkbox()!.click();
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(2);
      expect(preiszeitreiheServiceSpy.getPunkte).toHaveBeenCalledTimes(1);

      // Waehrend des Ladens ist die Checkbox gesperrt - erst die Ansicht nachziehen.
      fixture.detectChanges();
      checkbox()!.click();
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(3);
      // Abgewaehlt: kein weiterer Preisabruf, und die Preise des letzten Laufs sind weg.
      expect(preiszeitreiheServiceSpy.getPunkte).toHaveBeenCalledTimes(1);
      expect((component as unknown as { preise: PreiszeitreihePunkt[] }).preise).toEqual([]);
    });

    it('should ask for the prices once in the comparison too', () => {
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.mitEinspeisetarif = true;

      component.onVergleich();

      expect(component.charts.map(c => c.schluessel)).toEqual(['vergleich']);
      expect(preiszeitreiheServiceSpy.getPunkte).toHaveBeenCalledTimes(1);
    });

    it('should still show the measurements and report the cause when the prices fail', () => {
      // Das Backend antwortet im Klartext, z.B. bei einer Spanne ueber 366 Tage.
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(
        throwError(() => ({ status: 400, error: 'Zeitraum zu lang' })));
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(messwerte));
      component.selectedEinheiten = [mockConsumer];
      component.mitEinspeisetarif = true;

      component.onSubmit();

      expect(component.charts.length).toBe(1);
      expect(component.loading).toBe(false);
      expect(component.message).toBe('Zeitraum zu lang');
      expect(component.messageType).toBe('error');
    });

    it('should show the key of the backend when the failure carries one', () => {
      // So antwortet der GlobalExceptionHandler, z.B. bei abgeschaltetem Feature (403).
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(
        throwError(() => ({ status: 403, error: { error: 'FEATURE_FLAG_DEAKTIVIERT' } })));
      component.selectedEinheiten = [mockConsumer];
      component.mitEinspeisetarif = true;

      component.onSubmit();

      // Der Key geht durch translate() - im Test liefert der Mock ihn unveraendert zurueck.
      expect(translationServiceSpy.translate).toHaveBeenCalledWith('FEATURE_FLAG_DEAKTIVIERT');
      expect(component.message).toBe('FEATURE_FLAG_DEAKTIVIERT');
      expect(component.messageType).toBe('error');
      expect(component.charts.length).toBe(1);
    });

    it('should not ask for prices once the feature is switched off, even with the box ticked', () => {
      // Abgeschaltet waehrend das Haekchen sitzt: Die Checkbox verschwindet, das Haekchen liesse
      // sich nicht mehr entfernen - ohne die Wache liefe jedes Laden in ein 403.
      component.selectedEinheiten = [mockConsumer];
      component.mitEinspeisetarif = true;
      preiszeitreiheAktiv.set(false);

      component.onSubmit();

      expect(preiszeitreiheServiceSpy.getPunkte).not.toHaveBeenCalled();
      expect(component.messageType).toBe('success');
    });

    it('should fall back to PREISE_ABRUF_FEHLGESCHLAGEN when the failure carries no text', () => {
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(
        throwError(() => ({ status: 502, error: { message: 'x' } })));
      component.selectedEinheiten = [mockConsumer];
      component.mitEinspeisetarif = true;

      component.onSubmit();

      // Kein [object Object] - ein Objekt-Rumpf ist kein Text.
      expect(component.message).toBe('PREISE_ABRUF_FEHLGESCHLAGEN');
      expect(component.messageType).toBe('error');
    });

    it('should warn when the period has no prices', () => {
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(of([]));
      component.selectedEinheiten = [mockConsumer];
      component.mitEinspeisetarif = true;

      component.onSubmit();

      expect(component.charts.length).toBe(1);
      expect(component.message).toBe('KEINE_PREISE_VORHANDEN');
      expect(component.messageType).toBe('warning');
    });

    it('should add the tariff as a dashed step line on its own right axis', () => {
      const optionen = privat().optionen(messwerte, preise);
      const achsen = optionen['yAxis'] as { name: string; position?: string }[];
      const serien = optionen['series'] as Reihe[];
      const tarif = serien[serien.length - 1];

      expect(achsen.length).toBe(2);
      expect(achsen[0].name).toBe('KWH');
      expect(achsen[1].name).toBe('PREIS_CHF_KWH');
      expect(achsen[1].position).toBe('right');
      // Total und ZEV bleiben, der Tarif kommt als dritte Reihe dazu.
      expect(serien.length).toBe(3);
      expect(tarif.name).toBe('GRAFIK_EINSPEISETARIF_CHF_KWH');
      expect(tarif.yAxisIndex).toBe(1);
      expect(tarif.step).toBe('end');
      expect(tarif.lineStyle.type).toBe('dashed');
      // Die Preise unveraendert, dazu der Abschlusspunkt des letzten Intervalls.
      expect(tarif.data.map(p => p[1])).toEqual([0.08125, 0.1234567, 0.1234567]);
      // Die rechte Achse braucht Platz fuer ihre Beschriftung.
      expect((optionen['grid'] as { right: number }).right).toBe(70);
      // Die Messreihen bleiben auf der linken Achse.
      expect(serien[0].yAxisIndex).toBeUndefined();
    });

    it('should draw the tariff in neutral grey and keep the grid to the energy axis', () => {
      // In jsdom greifen die Rueckfallwerte der Tokens: --color-gray-600 -> #666666.
      const optionen = privat().optionen(messwerte, preise);
      const achsen = optionen['yAxis'] as { splitLine: { show?: boolean } }[];
      const serien = optionen['series'] as Reihe[];

      expect(serien[2].lineStyle.color).toBe('#666666');
      // Zwei Gitter uebereinander waeren unlesbar: Die Hilfslinien gehoeren der Energie.
      expect(achsen[0].splitLine.show).toBeUndefined();
      expect(achsen[1].splitLine.show).toBe(false);
    });

    it('should still show the comparison when the prices fail', () => {
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(throwError(() => ({ status: 502 })));
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.mitEinspeisetarif = true;

      component.onVergleich();

      expect(component.charts.map(c => c.schluessel)).toEqual(['vergleich']);
      expect(component.message).toBe('PREISE_ABRUF_FEHLGESCHLAGEN');
    });

    it('should leave the chart unchanged without prices', () => {
      const optionen = privat().optionen(messwerte, []);

      expect(Array.isArray(optionen['yAxis'])).toBe(false);
      expect((optionen['series'] as Reihe[]).length).toBe(2);
      expect((optionen['grid'] as { right: number }).right).toBe(20);
    });

    it('should add the tariff to charts with one series per einheit too', () => {
      const optionen = privat().optionenMesspunkt([
        { einheit: mockBezug, daten: messwerte },
        { einheit: mockRuecklieferung, daten: messwerte }
      ], preise);
      const serien = optionen['series'] as Reihe[];

      expect(serien.length).toBe(3);
      expect(serien[2].id).toBe('einspeisetarif');
      // Grau und gestrichelt - keine Farbe der Reihenpalette.
      expect(serien.slice(0, 2).map(r => r.lineStyle.color)).not.toContain(serien[2].lineStyle.color);
    });

    it('should show the name of an einheit as text in the tooltip, never as markup', () => {
      // Der Name einer Einheit kommt aus der Datenbank; ECharts fuegt den Tooltip als HTML ein.
      const boese: Einheit = { ...mockConsumer, name: '<img src=x onerror=alert(1)>' };
      const optionen = privat().optionenMesspunkt([
        { einheit: boese, daten: messwerte },
        { einheit: mockProducer, daten: messwerte }
      ], [], true);
      const serien = optionen['series'] as { name: string; data: number[][] }[];
      const formatter = (optionen['tooltip'] as { formatter: (p: unknown[]) => string }).formatter;

      const text = formatter([
        { seriesName: serien[0].name, value: serien[0].data[0] },
        // Auch in einer Luecke und beim gedeckten Verbrauch steht der Name.
        { seriesName: serien[0].name, value: [serien[0].data[0][0], 0, 2] },
        { seriesName: serien[2].name, value: serien[2].data[0] }
      ]);

      expect(text).not.toContain('<img');
      expect(text).toContain('&lt;img src=x onerror=alert(1)&gt; (Σ 3.750 KWH): 1.500 KWH');
      // Die eigenen Zeilenumbrueche bleiben HTML.
      expect(text.split('<br>')).toHaveLength(4);
    });

    it('should format the tariff in the tooltip as a price with five decimals', () => {
      const optionen = privat().optionen(messwerte, preise);
      const formatter = (optionen['tooltip'] as {
        formatter: (p: { seriesName: string; seriesId?: string; value: number[] }[]) => string;
      }).formatter;

      const text = formatter([
        { seriesName: 'Total', value: [0, 1.5] },
        { seriesName: 'Einspeisetarif (CHF/kWh)', seriesId: 'einspeisetarif', value: [0, 0.1234567] }
      ]);

      expect(text).toContain('Total: 1.500 KWH');
      // Fuenf Stellen wie in der Preiszeitreihe, ohne angehaengtes kWh.
      expect(text).toContain('Einspeisetarif (CHF/kWh): 0.12346');
      expect(text).not.toContain('0.12346 KWH');
    });
  });

  // Specs/Grafiken.md, FR-1a.3: Die Seite springt beim Blaettern nicht
  describe('Diagramme bleiben während des Ladens stehen', () => {
    it('should keep the panels until the answer arrives and reuse them for the same units', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      component.selectedEinheiten = [mockConsumer, mockProducer];
      component.onSubmit();
      fixture.detectChanges();
      component.charts.forEach(chartData => chartData.instanz = instanz as never);
      const panels = (): HTMLElement[] => Array.from(fixture.nativeElement.querySelectorAll('.zev-panel--chart'));
      const vorher = panels();
      expect(vorher).toHaveLength(2);
      // Der Benutzer hat das erste Diagramm hoeher gezogen.
      const inhalt = vorher[0].querySelector<HTMLElement>('.zev-panel__content')!;
      inhalt.style.height = '612px';

      const antwort = new Subject<MesswertData[]>();
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(antwort);
      component.onBlaettern(1);
      fixture.detectChanges();

      // Unterwegs: Die Seite behaelt ihre Hoehe, nichts ist freigegeben.
      expect(component.loading).toBe(true);
      expect(panels()).toEqual(vorher);
      expect(instanz.dispose).not.toHaveBeenCalled();

      antwort.next(messwerte);
      antwort.complete();
      fixture.detectChanges();

      // Angekommen: alte Instanzen frei, DIESELBEN Panels weiter verwendet. `toBe` je Knoten:
      // `toEqual` vergliche nur die Struktur, neu erzeugte Panels saehen gleich aus.
      expect(instanz.dispose).toHaveBeenCalledTimes(2);
      panels().forEach((panel, index) => expect(panel).toBe(vorher[index]));
      expect(panels()[0].querySelector<HTMLElement>('.zev-panel__content')!.style.height).toBe('612px');
      expect(component.charts.every(chartData => chartData.instanz === null)).toBe(true);
    });

    it('should let only the latest drawing chain draw, with one observer per chart', async () => {
      // Die echte Kette statt des Stubs aus beforeEach.
      zeichnenSpy.mockRestore();
      vi.useFakeTimers();
      const beobachter: { getrennt: boolean }[] = [];
      vi.stubGlobal('ResizeObserver', class {
        private eintrag = { getrennt: false };
        constructor() { beobachter.push(this.eintrag); }
        observe(): void { /* nichts */ }
        disconnect(): void { this.eintrag.getrennt = true; }
      });
      const gezeichnet: unknown[] = [];
      const init = vi.fn(() => ({
        setOption: (optionen: Record<string, unknown>) => gezeichnet.push(optionen), resize: vi.fn(), dispose: vi.fn()
      }));
      (component as unknown as { echarts: unknown }).echarts = { init };
      try {
        component.selectedEinheiten = [mockConsumer, mockProducer];
        component.onSubmit();
        fixture.detectChanges();
        // Die erste Kette hat das erste Diagramm gezeichnet, das zweite steht noch aus (100ms, dann 50ms).
        await vi.advanceTimersByTimeAsync(120);
        expect(init).toHaveBeenCalledTimes(1);

        // Das naechste Laden trifft ein, waehrend die erste Kette noch laeuft.
        component.onBlaettern(1);
        fixture.detectChanges();
        await vi.advanceTimersByTimeAsync(1000);

        // 1 (erste Kette) + 2 (zweite Kette) - die erste hat ihr zweites Diagramm nicht mehr gezeichnet.
        expect(init).toHaveBeenCalledTimes(3);
        expect(gezeichnet).toHaveLength(3);
        // Je Diagramm genau ein lebender Beobachter.
        expect(beobachter.filter(b => !b.getrennt)).toHaveLength(2);
      } finally {
        vi.useRealTimers();
        vi.unstubAllGlobals();
      }
    });

    it('should remove the charts when loading fails', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      component.selectedEinheiten = [mockConsumer];
      component.onSubmit();
      component.charts[0].instanz = instanz as never;
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(throwError(() => ({ status: 500 })));

      component.onBlaettern(1);

      // Sie zeigten sonst einen anderen Zeitraum als die Datumsfelder.
      expect(component.charts).toEqual([]);
      expect(instanz.dispose).toHaveBeenCalledTimes(1);
      expect(component.messageType).toBe('error');
    });
  });

  // Specs/Grafiken.md, FR-1a.7: ganze Jahre als Schaltflaechen
  describe('Jahre im Quartal-Selektor', () => {
    it('should offer the previous and the current year and take over the whole year', () => {
      const jahr = new Date().getFullYear();
      const knoepfe: HTMLButtonElement[] =
        Array.from(fixture.nativeElement.querySelectorAll('.zev-quarter-selector__years button'));
      expect(knoepfe.map(k => k.textContent!.trim())).toEqual([`${jahr - 1}`, `${jahr}`]);

      knoepfe[0].click();
      fixture.detectChanges();

      expect(component.dateFrom).toBe(`${jahr - 1}-01-01`);
      expect(component.dateTo).toBe(`${jahr - 1}-12-31`);
      // Wie ein Quartal: Der Knopf setzt nur den Zeitraum, geladen wird mit "Anzeigen".
      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
      expect(knoepfe[0].classList).toContain('zev-quarter-button--active');
    });

    it('should page a whole year by one year', () => {
      component.selectedEinheiten = [mockConsumer];
      component.dateFrom = '2026-01-01';
      component.dateTo = '2026-12-31';

      component.onBlaettern(-1);

      expect(component.dateFrom).toBe('2025-01-01');
      expect(component.dateTo).toBe('2025-12-31');
    });
  });

  // Specs/Grafiken.md, FR-12: Summen je Zeitabschnitt als Balken
  describe('Balken', () => {
    const checkbox = (): HTMLInputElement => fixture.nativeElement.querySelector('#grafikBalken');
    type Balken = { name: string; type: string; barGap?: string; sampling?: string; data: number[][];
      itemStyle: { color?: string; opacity?: number } };
    /** Zwei Tage, am zweiten ein Messwert weniger. */
    const zweiTage: MesswertData[] = [
      { zeit: '2026-01-15T10:00:00', total: 1.5, zev: 0.5 },
      { zeit: '2026-01-15T10:15:00', total: 2.25, zev: 1.25 },
      { zeit: '2026-01-17T08:00:00', total: 4, zev: 1 }
    ];

    it('should offer the checkbox in the action slot, unchecked, for every user', () => {
      rollen = [];
      const ohneRecht = TestBed.createComponent(MesswerteChartComponent);
      ohneRecht.detectChanges();
      const box: HTMLInputElement = ohneRecht.nativeElement.querySelector(
        '.zev-quarter-selector__actions #grafikBalken');

      expect(box).not.toBeNull();
      expect(box.checked).toBe(false);
      expect(ohneRecht.nativeElement.querySelector('label[for="grafikBalken"]').textContent).toContain('DARSTELLUNG_BALKEN');
    });

    it('should disable the checkbox while loading', () => {
      component.loading = true;
      fixture.detectChanges();

      expect(checkbox().disabled).toBe(true);
    });

    it('should build one bar per day with the sums, the ZEV bar on top of the paler total', () => {
      const serien = privat().optionen(zweiTage, [], false, 'tag')['series'] as Balken[];

      expect(serien.map(s => s.type)).toEqual(['bar', 'bar']);
      // Der 16.01. hat keinen Messwert und bekommt keinen Balken - nur einen leeren Platzhalter,
      // damit die Bibliothek die Breite eines Balkens aus EINEM Tag ableitet.
      expect(serien[0].data.map(p => p[1])).toEqual([3.75, null, 4]);
      expect(serien[1].data.map(p => p[1])).toEqual([1.75, null, 1]);
      expect(serien[0].data[1][3]).toBe(new Date(2026, 0, 16).getTime());
      // Der Balken steht in der Mitte seines Tages.
      expect(serien[0].data[0][0]).toBe(new Date(2026, 0, 15, 12).getTime());
      // ZEV liegt AUF dem Total, das Total ist blass.
      expect(serien[1].barGap).toBe('-100%');
      expect(serien[0].itemStyle.opacity).toBeLessThan(1);
      expect(serien[1].itemStyle.opacity).toBeUndefined();
      expect(serien[1].itemStyle.color).not.toBe(serien[0].itemStyle.color);
      // Keine Ausduennung: Jeder Balken steht fuer sich.
      expect(serien[0].sampling).toBeUndefined();
    });

    it('should keep the sums of the legend unchanged', () => {
      const linien = privat().optionen(zweiTage)['series'] as Balken[];
      const balken = privat().optionen(zweiTage, [], false, 'tag')['series'] as Balken[];

      expect(balken.map(s => s.name)).toEqual(linien.map(s => s.name));
      expect(balken[0].name).toBe('TOTAL (Σ 7.750 KWH)');
    });

    it('should mirror the bars of a producer', () => {
      const produktion: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: -2, zev: -1.5 },
        { zeit: '2026-01-15T10:15:00', total: -1, zev: 0 }
      ];

      const serien = privat().optionen(produktion, [], true, 'tag')['series'] as Balken[];

      expect(serien[0].data.map(p => p[1])).toEqual([3]);
      expect(serien[1].data.map(p => p[1])).toEqual([1.5]);
    });

    it('should name the period of a bar in the tooltip, not the middle of it', () => {
      const tooltip = (stufe: 'stunde' | 'tag' | 'monat') => {
        const optionen = privat().optionen(zweiTage, [], false, stufe);
        const serien = optionen['series'] as Balken[];
        return (optionen['tooltip'] as { formatter: (p: unknown[]) => string }).formatter(
          serien.map(s => ({ seriesName: s.name, value: s.data[0] })));
      };

      expect(tooltip('tag')).toBe('15.01.2026<br>TOTAL (Σ 7.750 KWH): 3.750 KWH<br>ZEV (Σ 2.750 KWH): 1.750 KWH');
      expect(tooltip('stunde').split('<br>')[0]).toBe('15.01.2026 10:00');
      expect(tooltip('monat').split('<br>')[0]).toBe('01.2026');
    });

    it('should name period and sums even when the pointer only hits the feed-in tariff', () => {
      // Neben der Preisreihe (ein Punkt je Viertelstunde) uebergibt ECharts dem Tooltip fast nie
      // einen Balken: Der hat nur einen Punkt in der Mitte seines Abschnitts. Der Tooltip muss
      // Abschnitt und Summen deshalb selbst aus der Zeit bestimmen.
      const optionen = privat().optionen(zweiTage, preise, false, 'tag');
      const preisreihe = (optionen['series'] as (Balken & { id?: string })[])[2];
      const formatter = (optionen['tooltip'] as { formatter: (p: unknown[]) => string }).formatter;

      const text = formatter([{ seriesName: preisreihe.name, seriesId: 'einspeisetarif',
        value: [new Date(2026, 0, 15, 15, 0).getTime(), 0.08125] }]);

      expect(text.split('<br>')).toEqual([
        '15.01.2026', 'TOTAL (Σ 7.750 KWH): 3.750 KWH', 'ZEV (Σ 2.750 KWH): 1.750 KWH',
        `${preisreihe.name}: 0.08125`
      ]);
      // Ein Tag ohne Messwert: Strich statt einer erfundenen 0.
      const leer = formatter([{ seriesName: preisreihe.name, seriesId: 'einspeisetarif',
        value: [new Date(2026, 0, 16, 9, 0).getTime(), 0.1] }]);
      expect(leer.split('<br>').slice(0, 3)).toEqual(['16.01.2026', 'TOTAL (Σ 7.750 KWH): –', 'ZEV (Σ 2.750 KWH): –']);
    });

    it('should draw one bar series per unit in a messpunkt chart', () => {
      const serien = privat().optionenMesspunkt([
        { einheit: mockBezug, daten: zweiTage },
        { einheit: mockRuecklieferung, daten: [{ zeit: '2026-01-15T10:00:00', total: -2, zev: 0 }] }
      ], [], false, 'tag')['series'] as Balken[];

      expect(serien.map(s => s.type)).toEqual(['bar', 'bar']);
      // Die Ruecklieferung behaelt ihr gespeichertes Vorzeichen: Balken nach unten.
      expect(serien[1].data.map(p => p[1])).toEqual([-2, null, null]);
    });

    it('should draw one bar series per unit in the comparison, without areas and surplus band', () => {
      const reihen = [
        { einheit: mockConsumer, daten: zweiTage },
        { einheit: mockProducer, daten: [{ zeit: '2026-01-15T10:00:00', total: -9, zev: -1 }] }
      ];

      const serien = privat().optionenMesspunkt(reihen, [], true, 'tag')['series'] as Balken[];

      // Als Linien waeren es vier Reihen und die Hilfsreihe: zwei Einheiten, gedeckter Verbrauch, Ueberschuss.
      expect(serien.map(s => s.type)).toEqual(['bar', 'bar']);
      expect(serien[0].name).toContain('Wohnung A');
      // Der Produzent steht positiv und gelb wie in der Linienansicht.
      expect(serien[1].data.map(p => p[1])).toEqual([9, null, null]);
      const linien = privat().optionenMesspunkt(reihen, [], true)['series'] as Balken[];
      expect(serien[1].itemStyle.color).toBe(linien[1].itemStyle.color);
    });

    it('should keep the feed-in tariff as a line next to the bars', () => {
      const serien = privat().optionen(zweiTage, preise, false, 'tag')['series'] as (Balken & { id?: string })[];

      expect(serien.map(s => s.type)).toEqual(['bar', 'bar', 'line']);
      expect(serien[2].id).toBe('einspeisetarif');
    });

    it('should choose the period of a bar from the loaded period', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(zweiTage));
      component.selectedEinheiten = [mockConsumer];
      component.dateFrom = '2026-01-01';
      component.dateTo = '2026-12-31';
      component.onSubmit();
      component.charts[0].instanz = instanz as never;
      // Der Benutzer aendert das Datum, ohne neu zu laden: Die Balken bleiben die des geladenen Jahres.
      component.dateFrom = '2026-01-15';
      component.dateTo = '2026-01-15';

      component.onBalkenToggle();

      const serien = instanz.setOption.mock.calls[0][0]['series'] as Balken[];
      // Ein Jahr: ein Balken je Monat - alle drei Messwerte liegen im Januar.
      expect(serien[0].data.map(p => p[1])).toEqual([7.75, ...Array(11).fill(null)]);
      expect(serien[0].data[0][3]).toBe(new Date(2026, 0, 1).getTime());
    });

    it('should span the time axis over the loaded period and label every month under its bar', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(zweiTage));
      component.selectedEinheiten = [mockConsumer];
      component.dateFrom = '2026-01-01';
      component.dateTo = '2026-12-31';
      component.onSubmit();
      component.charts[0].instanz = instanz as never;

      component.onBalkenToggle();

      const achse = instanz.setOption.mock.calls[0][0]['xAxis'] as {
        min: number; max: number; axisTick: { customValues: number[] };
        axisLabel: { customValues: number[]; formatter: (zeit: number) => string };
      };
      // Das ganze Jahr, obwohl nur der Januar Messwerte hat - nicht bloss vom ersten zum letzten Balken.
      expect(achse.min).toBe(new Date(2026, 0, 1).getTime());
      expect(achse.max).toBe(new Date(2027, 0, 1).getTime());
      // Zwoelf Beschriftungen mit dem Monat (keine Tageszahlen), die erste unter dem Januar-Balken.
      expect(achse.axisLabel.customValues.map(achse.axisLabel.formatter)).toEqual([
        '01.2026', '02.2026', '03.2026', '04.2026', '05.2026', '06.2026',
        '07.2026', '08.2026', '09.2026', '10.2026', '11.2026', '12.2026'
      ]);
      const serien = instanz.setOption.mock.calls[0][0]['series'] as Balken[];
      expect(achse.axisLabel.customValues[0]).toBe(serien[0].data[0][0]);
      expect(achse.axisTick.customValues).toHaveLength(13);
    });

    it('should give every series a point per period, so a single bar keeps the width of its period', () => {
      // Nachgestellt mit ECharts 6.1: Ohne die Platzhalter leitet die Bibliothek die Balkenbreite
      // aus dem kleinsten Abstand zweier Punkte ab - bei einem einzigen Monat im Jahr war der
      // Balken breiter als sein Monat und die Achse auf die halbe Breite gestaucht.
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(zweiTage));
      component.selectedEinheiten = [mockConsumer];
      component.dateFrom = '2026-01-01';
      component.dateTo = '2026-12-31';
      component.onSubmit();
      component.charts[0].instanz = instanz as never;

      component.onBalkenToggle();

      const optionen = instanz.setOption.mock.calls[0][0];
      const achse = optionen['xAxis'] as { axisLabel: { customValues: number[] } };
      for (const reihe of optionen['series'] as Balken[]) {
        expect(reihe.data.map(p => p[0])).toEqual(achse.axisLabel.customValues);
      }
      // Ein Platzhalter ist kein Messwert: Der Tooltip nennt dort den Strich.
      const text = (optionen['tooltip'] as { formatter: (p: unknown[]) => string }).formatter(
        [{ seriesName: 'x', value: [new Date(2026, 5, 10).getTime(), null] }]);
      expect(text.split('<br>')).toEqual(['06.2026', 'TOTAL (Σ 7.750 KWH): –', 'ZEV (Σ 2.750 KWH): –']);
    });

    it('should leave the time axis of the line view to the library', () => {
      const achse = privat().optionen(zweiTage)['xAxis'] as Record<string, unknown>;

      expect(achse['min']).toBeUndefined();
      expect(achse['axisTick']).toBeUndefined();
      expect((achse['axisLabel'] as Record<string, unknown>)['customValues']).toBeUndefined();
    });

    it('should redraw the charts on toggle without loading again', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(zweiTage));
      component.selectedEinheiten = [mockConsumer];
      component.onSubmit();
      component.charts[0].instanz = instanz as never;
      messwerteServiceSpy.getMesswerteByEinheit.mockClear();
      fixture.detectChanges();

      checkbox().click();

      expect(component.balken).toBe(true);
      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();
      expect((instanz.setOption.mock.calls[0][0]['series'] as Balken[])[0].type).toBe('bar');
      // notMerge: Die Linienreihen duerfen nicht stehen bleiben.
      expect(instanz.setOption.mock.calls[0][1]).toBe(true);

      checkbox().click();

      expect(component.balken).toBe(false);
      expect((instanz.setOption.mock.calls[1][0]['series'] as Balken[])[0].type).toBe('line');
    });

    it('should only remember the choice while no chart is shown, and draw bars on the next load', () => {
      component.onBalkenToggle();

      expect(component.balken).toBe(true);
      expect(messwerteServiceSpy.getMesswerteByEinheit).not.toHaveBeenCalled();

      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      (component as unknown as { echarts: unknown }).echarts = { init: () => instanz };
      vi.stubGlobal('ResizeObserver', class { observe(): void { /* nichts */ } disconnect(): void { /* nichts */ } });
      const behaelter = document.createElement('div');
      behaelter.id = 'chart-1';
      document.body.appendChild(behaelter);
      try {
        (component as unknown as {
          createChart: (c: unknown, d: Map<number, MesswertData[]>) => void;
        }).createChart({ schluessel: '1', einheiten: [mockConsumer], instanz: null }, new Map([[1, zweiTage]]));

        expect((instanz.setOption.mock.calls[0][0]['series'] as Balken[])[0].type).toBe('bar');
      } finally {
        behaelter.remove();
        vi.unstubAllGlobals();
      }
    });
  });

  // Specs/Grafiken.md, FR-11: Hinweis unter dem Diagramm von Konsument und Produzent
  describe('Hinweis zum ZEV-Anteil', () => {
    /** Baut die Komponente neu auf, damit `ngOnInit` den vorgegebenen Verteilmodus liest. */
    function mitVerteilmodus(antwort: ReturnType<MesswerteService['getVerteilmodus']>): void {
      // Die Komponente aus dem beforeEach hat schon einmal abgerufen - gezaehlt wird ab hier.
      messwerteServiceSpy.getVerteilmodus.mockClear();
      messwerteServiceSpy.getVerteilmodus.mockReturnValue(antwort);
      fixture = TestBed.createComponent(MesswerteChartComponent);
      component = fixture.componentInstance;
      vi.spyOn(
        component as unknown as { createChartsSequentially: (d: Map<number, MesswertData[]>) => Promise<void> },
        'createChartsSequentially').mockResolvedValue(undefined);
      fixture.detectChanges();
    }
    const diagramm = (einheiten: Einheit[], zusatz: object = {}) =>
      ({ schluessel: 'x', einheiten, instanz: null, ...zusatz }) as never;

    it('should explain the ZEV share under the chart of a consumer and of a producer in the balance model', () => {
      mitVerteilmodus(of('BILANZ'));

      expect(component.zevHinweis(diagramm([mockConsumer]))).toBe('GRAFIK_ZEV_HINWEIS_KONSUMENT');
      expect(component.zevHinweis(diagramm([mockProducer]))).toBe('GRAFIK_ZEV_HINWEIS_PRODUZENT');
      // Einmal beim Oeffnen der Seite, nicht je Diagramm.
      expect(messwerteServiceSpy.getVerteilmodus).toHaveBeenCalledTimes(1);
    });

    it('should show no hint for other types, messpunkt charts and the comparison', () => {
      mitVerteilmodus(of('BILANZ'));

      expect(component.zevHinweis(diagramm([mockBezug]))).toBeNull();
      expect(component.zevHinweis(diagramm([mockRuecklieferung]))).toBeNull();
      expect(component.zevHinweis(diagramm([mockConsumer, mockProducer], { messpunkt: 'MP' }))).toBeNull();
      expect(component.zevHinweis(diagramm([mockConsumer, mockProducer], { vergleich: true }))).toBeNull();
    });

    it('should show no hint outside the balance model', () => {
      // Standard des beforeEach: PRODUCER_MESSUNG.
      expect(component.zevHinweis(diagramm([mockConsumer]))).toBeNull();
      expect(component.zevHinweis(diagramm([mockProducer]))).toBeNull();
    });

    it('should show no hint and no error when the verteilmodus cannot be loaded', () => {
      mitVerteilmodus(throwError(() => ({ status: 403 })));

      expect(component.zevHinweis(diagramm([mockConsumer]))).toBeNull();
      expect(component.message).toBe('');
    });

    it('should render the hint as a collapsed info box below the chart content and show the translated text on click', () => {
      mitVerteilmodus(of('BILANZ'));
      // Ein Text, der sich vom Key unterscheidet: sonst bliebe unbemerkt, wenn die Uebersetzung fehlt.
      translationServiceSpy.translate.mockImplementation((key: string) =>
        key === 'GRAFIK_ZEV_HINWEIS_KONSUMENT' ? 'Erklärung für Konsumenten' : key);
      component.charts = [
        { schluessel: '1', einheiten: [mockConsumer], instanz: null },
        { schluessel: '3', einheiten: [mockBezug], instanz: null }
      ] as never;
      (component as unknown as { cdr: { markForCheck: () => void } }).cdr.markForCheck();
      fixture.detectChanges();

      const hinweis = fixture.nativeElement.querySelector('#zev-hinweis-1') as HTMLElement;
      // Zuerst nur das Info-Symbol - der Text erscheint erst auf Klick.
      const knopf = hinweis.querySelector('.zev-info-box__toggle') as HTMLButtonElement;
      const meldung = hinweis.querySelector('.zev-info-box__inhalt') as HTMLElement;
      expect(knopf).not.toBeNull();
      expect(meldung.hidden).toBe(true);

      knopf.click();
      fixture.detectChanges();

      expect(meldung.hidden).toBe(false);
      expect(meldung.textContent?.trim()).toBe('Erklärung für Konsumenten');
      expect(meldung.classList.contains('zev-message--info')).toBe(true);
      expect(meldung.classList.contains('zev-message--statisch')).toBe(true);
      // Nach dem Inhalt (dem Diagramm), im selben Panel.
      expect(hinweis.previousElementSibling?.classList.contains('zev-panel__content')).toBe(true);
      expect(hinweis.parentElement?.classList.contains('zev-panel--chart')).toBe(true);
      // Der Bezug bekommt keinen.
      expect(fixture.nativeElement.querySelector('#zev-hinweis-3')).toBeNull();
    });
  });

  // Specs/Grafiken.md, FR-2: Auch das letzte Intervall ist zu sehen
  describe('Abschlusspunkt', () => {
    const tooltip = (optionen: Record<string, unknown>) =>
      (optionen['tooltip'] as { formatter: (p: { seriesName: string; value: number[] }[]) => string })
        .formatter;

    it('should draw a single measurement as one quarter-hour step', () => {
      // Ohne Abschlusspunkt hat die Stufenlinie nur EINEN Punkt und zeichnet nichts - die Legende
      // nennt aber eine Summe. So sah eine Einheit mit genau einem Intervall aus.
      const einer: MesswertData[] = [{ zeit: '2026-11-21T23:15:00', total: 0.14, zev: 0 }];
      const start = new Date('2026-11-21T23:15:00').getTime();

      const serien = privat().optionen(einer)['series'] as { name: string; data: number[][] }[];

      expect(serien[0].data).toEqual([[start, 0.14], [start + 15 * 60 * 1000, 0.14, 1]]);
      // Die Summe kommt aus dem Messwert, der Abschlusspunkt zaehlt nicht doppelt.
      expect(serien[0].name).toBe('TOTAL (Σ 0.140 KWH)');
    });

    it('should extend every series by the end of its last interval', () => {
      const serien = privat().optionen(messwerte)['series'] as { data: number[][] }[];
      const ende = new Date('2026-01-15T10:15:00').getTime() + 15 * 60 * 1000;

      expect(serien[0].data.length).toBe(3);
      expect(serien[0].data[2]).toEqual([ende, 2.25, 1]);
      // Auch die ZEV-Reihe traegt ihren letzten Wert bis ans Ende des Intervalls.
      expect(serien[1].data[2]).toEqual([ende, 1.25, 1]);
    });

    it('should not add a point to an empty series', () => {
      const serien = privat().optionen([])['series'] as { data: number[][] }[];

      expect(serien[0].data).toEqual([]);
    });

    it('should leave the closing point out of the tooltip', () => {
      const optionen = privat().optionen(messwerte);
      const serien = optionen['series'] as { name: string; data: number[][] }[];

      // Ueber einem Messwert: Zeit und Wert wie bisher.
      const echt = tooltip(optionen)([{ seriesName: 'Total', value: serien[0].data[1] }]);
      expect(echt).toContain('15.01.2026 10:15');
      expect(echt).toContain('Total: 2.250 KWH');

      // Ueber dem Abschlusspunkt: nichts - er ist kein Messwert.
      expect(tooltip(optionen)([{ seriesName: 'Total', value: serien[0].data[2] }])).toBe('');
    });
  });

  describe('Achsenbeschriftung', () => {
    it('should format the y axis labels in Swiss format', () => {
      const yAchse = privat().optionen(messwerte)['yAxis'] as
        { axisLabel: { formatter: (wert: number) => string } };

      // Hochkomma als Tausender-, Punkt als Dezimaltrennzeichen - auch an der Achse.
      expect(yAchse.axisLabel.formatter(1234.5)).toBe("1'234.500");
      expect(yAchse.axisLabel.formatter(-0.25)).toBe('-0.250');
    });

    it('should format tooltip values from 1000 with the thousands separator', () => {
      const optionen = privat().optionen(messwerte);
      const formatter = (optionen['tooltip'] as
        { formatter: (p: { seriesName: string; value: number[] }[]) => string }).formatter;

      expect(formatter([{ seriesName: 'Total', value: [0, 12345.6789] }]))
        .toContain("Total: 12'345.679 KWH");
    });
  });

  // Specs/Grafiken.md, FR-7: Nachladen der Bibliothek scheitert
  describe('Nachladen scheitert', () => {
    /** Wartet die Kette aus `onSubmit` ab: laden (scheitert), melden. */
    const warte = async (): Promise<void> => {
      await fixture.whenStable();
      await new Promise(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    let lader: ReturnType<typeof vi.fn<() => Promise<null>>>;

    beforeEach(() => {
      // Hier laeuft das echte Zeichnen - bis zum Lader, der nichts liefert.
      zeichnenSpy.mockRestore();
      lader = vi.fn<() => Promise<null>>().mockResolvedValue(null);
      (component as unknown as { lade: () => Promise<null> }).lade = lader;
    });

    it('should report DIAGRAMM_NICHT_LADBAR once and keep the page usable', async () => {
      messwerteServiceSpy.getMesswerteByEinheit.mockReturnValue(of(messwerte));
      component.selectedEinheiten = [mockConsumer, mockProducer];
      fixture.detectChanges();

      component.onSubmit();
      await warte();

      // Eine Meldung fuer zwei Einheiten, nicht eine je Einheit.
      expect(lader).toHaveBeenCalledTimes(1);
      expect(component.message).toBe('DIAGRAMM_NICHT_LADBAR');
      expect(component.messageType).toBe('error');
      expect(component.bibliothekFehlt).toBe(true);
      expect(component.bibliothekLaedt).toBe(false);
      // Die Panels stehen mit dem Hinweis, gezeichnet ist nichts.
      const hinweise: HTMLElement[] = Array.from(
        fixture.nativeElement.querySelectorAll('.messwerte-chart__hinweis'));
      expect(hinweise.map(h => h.textContent?.trim())).toEqual(
        ['DIAGRAMM_NICHT_LADBAR', 'DIAGRAMM_NICHT_LADBAR']);
      expect(component.charts.every(c => c.instanz === null)).toBe(true);
      // Die Seite bleibt bedienbar: nicht im Ladezustand, Anzeigen und Blaettern frei.
      expect(component.loading).toBe(false);
      expect(fixture.nativeElement.querySelector('#grafikAnzeigen').disabled).toBe(false);
      expect(component.kannBlaettern).toBe(true);
    });

    it('should not try to load again after a failure', async () => {
      component.selectedEinheiten = [mockConsumer];

      component.onSubmit();
      await warte();
      component.onSubmit();
      await warte();

      // Der Fehlschlag ist gemerkt: Der zweite Klick laedt die Messwerte, aber nicht die Bibliothek.
      expect(messwerteServiceSpy.getMesswerteByEinheit).toHaveBeenCalledTimes(2);
      expect(lader).toHaveBeenCalledTimes(1);
    });
  });

  // Specs/Grafiken.md, FR-7: Groessenanpassung
  describe('createChart', () => {
    let behaelter: HTMLElement;
    let beobachtet: Element[];
    let beobachterCallback: () => void;

    beforeEach(() => {
      behaelter = document.createElement('div');
      behaelter.id = 'chart-1';
      document.body.appendChild(behaelter);
      beobachtet = [];
      // jsdom kennt keinen ResizeObserver - und der Test will seinen Callback selbst ausloesen.
      vi.stubGlobal('ResizeObserver', class {
        constructor(callback: () => void) { beobachterCallback = callback; }
        observe(element: Element): void { beobachtet.push(element); }
        disconnect(): void { /* nichts */ }
      });
    });

    afterEach(() => {
      behaelter.remove();
      vi.unstubAllGlobals();
    });

    it('should observe the container and resize the chart when it changes', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      const init = vi.fn().mockReturnValue(instanz);
      (component as unknown as { echarts: unknown }).echarts = { init };
      const chartData = { schluessel: '1', einheiten: [mockConsumer], instanz: null };

      (component as unknown as {
        createChart: (c: typeof chartData, d: Map<number, MesswertData[]>) => void;
      }).createChart(chartData, new Map([[1, messwerte]]));

      // Gezeichnet in den Behaelter der Einheit, beobachtet wird genau dieser.
      expect(init).toHaveBeenCalledWith(behaelter);
      expect(instanz.setOption).toHaveBeenCalledTimes(1);
      expect(beobachtet).toEqual([behaelter]);
      expect(chartData.instanz).toBe(instanz);

      // Aendert der Behaelter seine Groesse, misst das Diagramm neu - ohne das bliebe es bei der
      // Groesse vom ersten Zeichnen.
      expect(instanz.resize).not.toHaveBeenCalled();
      beobachterCallback();
      expect(instanz.resize).toHaveBeenCalledTimes(1);
    });

    it('should draw one series per einheit into the comparison chart', () => {
      behaelter.id = 'chart-vergleich';
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      (component as unknown as { echarts: unknown }).echarts = { init: vi.fn().mockReturnValue(instanz) };
      const chartData = {
        schluessel: 'vergleich', einheiten: [mockConsumer, mockProducer], vergleich: true, instanz: null
      };

      // Die Produktion ist negativ gespeichert - so, wie sie aus dem Backend kommt.
      const produktion: MesswertData[] = [
        { zeit: '2026-01-15T10:00:00', total: -0.5, zev: -0.5 },
        { zeit: '2026-01-15T10:15:00', total: -1.25, zev: -1 }
      ];

      (component as unknown as {
        createChart: (c: typeof chartData, d: Map<number, MesswertData[]>) => void;
      }).createChart(chartData, new Map([[1, messwerte], [2, produktion]]));

      const optionen = instanz.setOption.mock.calls[0][0] as { series: { name: string; data: number[][] }[] };
      // Je Einheit ihr Total unter ihrem Namen. Die Produktion steht POSITIV:
      // Reihe und Summe sind gespiegelt, damit sie neben dem Verbrauch vergleichbar ist.
      // Nach den Linien folgt der gedeckte Verbrauch des Konsumenten als Flaeche.
      expect(optionen.series.map(reihe => reihe.name)).toEqual(
        ['Wohnung A (Σ 3.750 KWH)', 'Solar Anlage (Σ 1.750 KWH)', 'Wohnung A – ZEV (Σ 1.750 KWH)']);
      expect(optionen.series[0].data.map(punkt => punkt[1])).toEqual([1.5, 2.25, 2.25]);
      expect(optionen.series[1].data.map(punkt => punkt[1])).toEqual([0.5, 1.25, 1.25]);
    });

    it('should draw a producer above zero in a messpunkt chart', () => {
      // Tragen ein Produzent und eine andere Einheit denselben Messpunkt, steht die Produktion
      // auch dort positiv (FR-2, FR-8.5).
      behaelter.id = 'chart-messpunkt-0';
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      (component as unknown as { echarts: unknown }).echarts = { init: vi.fn().mockReturnValue(instanz) };
      const chartData = {
        schluessel: 'messpunkt-0', einheiten: [mockProducer, mockConsumer], messpunkt: 'MP', instanz: null
      };
      const produktion: MesswertData[] = [{ zeit: '2026-01-15T10:00:00', total: -0.5, zev: -0.5 }];

      (component as unknown as {
        createChart: (c: typeof chartData, d: Map<number, MesswertData[]>) => void;
      }).createChart(chartData, new Map([[2, produktion], [1, messwerte]]));

      const optionen = instanz.setOption.mock.calls[0][0] as { series: { name: string; data: number[][] }[] };
      expect(optionen.series[0].name).toBe('Solar Anlage (Σ 0.500 KWH)');
      expect(optionen.series[0].data.map(punkt => punkt[1])).toEqual([0.5, 0.5]);
      // Der Konsument daneben bleibt, wie er gespeichert ist.
      expect(optionen.series[1].data.map(punkt => punkt[1])).toEqual([1.5, 2.25, 2.25]);
    });

    it('should draw the chart of a producer in yellow and above zero', () => {
      // Der echte Weg: createChart leitet aus dem Typ der Einheit ab, dass sie ein Produzent ist.
      behaelter.id = 'chart-2';
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      (component as unknown as { echarts: unknown }).echarts = { init: vi.fn().mockReturnValue(instanz) };
      const chartData = { schluessel: '2', einheiten: [mockProducer], instanz: null };
      const farben = chartFarben();

      (component as unknown as {
        createChart: (c: typeof chartData, d: Map<number, MesswertData[]>) => void;
      }).createChart(chartData, new Map([[2, [{ zeit: '2026-01-15T10:00:00', total: -2, zev: -1.5 }]]]));

      const optionen = instanz.setOption.mock.calls[0][0] as
        { series: { name: string; data: number[][]; itemStyle: { color: string } }[] };
      expect(optionen.series.map(reihe => reihe.itemStyle.color)).toEqual([farben.solar, farben.sekundaer]);
      // Negativ gespeichert, positiv gezeichnet - Reihen und Summen.
      expect(optionen.series.map(reihe => reihe.data[0][1])).toEqual([2, 1.5]);
      expect(optionen.series.map(reihe => reihe.name)).toEqual(['TOTAL (Σ 2.000 KWH)', 'ZEV (Σ 1.500 KWH)']);
    });

    it('should draw the loaded tariff into the chart', () => {
      const instanz = { setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() };
      (component as unknown as { echarts: unknown }).echarts = { init: vi.fn().mockReturnValue(instanz) };
      (component as unknown as { preise: PreiszeitreihePunkt[] }).preise = preise;
      const chartData = { schluessel: '1', einheiten: [mockConsumer], instanz: null };

      (component as unknown as {
        createChart: (c: typeof chartData, d: Map<number, MesswertData[]>) => void;
      }).createChart(chartData, new Map([[1, messwerte]]));

      const optionen = instanz.setOption.mock.calls[0][0] as { series: { id?: string }[] };
      expect(optionen.series.map(reihe => reihe.id)).toEqual([undefined, undefined, 'einspeisetarif']);
    });

    it('should do nothing without a container', () => {
      const init = vi.fn();
      (component as unknown as { echarts: unknown }).echarts = { init };

      (component as unknown as {
        createChart: (c: unknown, d: Map<number, MesswertData[]>) => void;
      }).createChart({ schluessel: 'gibt-es-nicht', einheiten: [mockConsumer], instanz: null }, new Map());

      expect(init).not.toHaveBeenCalled();
      expect(beobachtet).toEqual([]);
    });
  });

  describe('ngOnDestroy', () => {
    it('should dispose every instance and disconnect every observer', () => {
      const dispose = vi.fn();
      const disconnect = vi.fn();
      component.charts = [{
        schluessel: '1', einheiten: [mockConsumer],
        instanz: { dispose } as unknown as import('echarts/core').ECharts
      }];
      (component as unknown as { observers: Map<string, { disconnect: () => void }> })
        .observers.set('1', { disconnect });

      component.ngOnDestroy();

      // Ohne Freigabe waechst der Speicher mit jedem "Anzeigen" - die Seite erlaubt beliebig
      // viele Diagramme.
      expect(dispose).toHaveBeenCalled();
      expect(disconnect).toHaveBeenCalled();
    });
  });
});
