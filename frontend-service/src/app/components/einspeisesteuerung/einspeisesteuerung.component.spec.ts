import { ComponentFixture, TestBed } from '@angular/core/testing';
import { createSpyObj, SpyObj } from '../../../testing/spy';
import { NEVER, of, throwError } from 'rxjs';
import { Router } from '@angular/router';
import { EinspeisesteuerungComponent } from './einspeisesteuerung.component';
import { EinspeisesteuerungService } from '../../services/einspeisesteuerung.service';
import { PreiszeitreiheService } from '../../services/preiszeitreihe.service';
import { TranslationService } from '../../services/translation.service';
import { Prognosepunkt, Steuerentscheid } from '../../models/einspeisesteuerung.model';
import { PreiszeitreihePunkt } from '../../models/preiszeitreihe.model';

/**
 * Unit-Tests der Einspeisesteuerung (Specs/Einspeisesteuerung.md, FR-5).
 *
 * <p><b>Das Zeichnen ist gestubbt</b>, wie bei der Preiszeitreihe: ECharts wird dynamisch
 * nachgeladen und braucht ein gemessenes Element samt Canvas, das jsdom nicht hat. Geprüft wird
 * die Logik, die die Serien und den Tooltip erzeugt — als reine Funktionen.
 *
 * <p><b>Worauf es hier besonders ankommt.</b> Drei Reihen unterschiedlicher Länge liegen auf
 * derselben Zeitachse: Preise für den ganzen Tag, Entscheide nur für abgeschlossene Intervalle,
 * die Prognose mit Lücken. Fehler in dieser Zuordnung erzeugen keine Ausnahme und keine leere
 * Fläche — sie zeigen plausible Werte an der falschen Stelle. Genau das ist in diesem Feature
 * schon zweimal passiert.
 */
describe('EinspeisesteuerungComponent', () => {
  let component: EinspeisesteuerungComponent;
  let fixture: ComponentFixture<EinspeisesteuerungComponent>;

  let steuerungServiceSpy: SpyObj<EinspeisesteuerungService>;
  let preiszeitreiheServiceSpy: SpyObj<PreiszeitreiheService>;
  let translationServiceSpy: SpyObj<TranslationService>;
  let routerSpy: SpyObj<Router>;

  /** Ein Entscheid mit allen Pflichtfeldern; einzelne werden je Test überschrieben. */
  function entscheid(zeit: string, ueberschreibungen: Partial<Steuerentscheid> = {}): Steuerentscheid {
    return {
      zeit,
      preis: 0.12,
      preisTiefRest: 0.08,
      produktion: 1.5,
      verbrauch: 0.4,
      bezug: 0,
      ruecklieferung: 0,
      soc: 50,
      speicherLadung: null,
      speicherEntladung: null,
      ueberschuss: 1.1,
      regel: 'LADEN',
      batterieladung: 'FREI',
      einspeisung: 'FREI',
      schwellwert: 0.15,
      speicherwert: 0.1,
      socMinimum: 20,
      socHysterese: 5,
      mindestAbstand: 0.02,
      verfahren: 'REGEL',
      ladeplanBatterieladung: null,
      prognoseUeberschuss: null,
      gti: null,
      prognoseFaktor: null,
      rang: null,
      rangBenoetigt: null,
      kapazitaetFrei: null,
      ...ueberschreibungen
    } as Steuerentscheid;
  }

  function preispunkt(zeit: string, preis: number): PreiszeitreihePunkt {
    return { zeit, preis };
  }

  function prognosepunkt(zeit: string, gti: number,
                         erwarteteErzeugung: number | null = 0.5): Prognosepunkt {
    return { zeit, gti, erwarteteErzeugung, faktor: 0.005 };
  }

  /** Zugriff auf die privaten Bausteine — Testcode darf das, Produktivcode nicht. */
  function privat(): {
    zeichne: () => Promise<void>;
    preisReihe: () => (number | null)[][];
    prognoseReihe: () => (number | null)[][];
    tooltip: (zeitpunkt: number) => string;
    optionen: () => {
      series: {
        name: string,
        data: unknown[],
        itemStyle?: { opacity?: number },
        markArea?: { itemStyle?: { opacity?: number } }
      }[],
      grid: { bottom: number }
    };
    achseMinMitBaendern: () => number;
  } {
    return component as unknown as ReturnType<typeof privat>;
  }

  /** Millisekunden eines Ortszeit-Zeitstempels — dieselbe Umrechnung wie im Diagramm. */
  function ms(zeit: string): number {
    return new Date(zeit).getTime();
  }

  beforeEach(async () => {
    steuerungServiceSpy = createSpyObj<EinspeisesteuerungService>('EinspeisesteuerungService', [
      'getEntscheide', 'getEntscheideSimuliert', 'getPrognose', 'simuliere'
    ]);
    steuerungServiceSpy.getEntscheide.mockReturnValue(of([]));
    steuerungServiceSpy.getPrognose.mockReturnValue(of([]));

    preiszeitreiheServiceSpy = createSpyObj<PreiszeitreiheService>('PreiszeitreiheService', [
      'getPunkte', 'download'
    ]);
    preiszeitreiheServiceSpy.getPunkte.mockReturnValue(of([]));

    translationServiceSpy = createSpyObj<TranslationService>('TranslationService', ['translate']);
    translationServiceSpy.translate.mockImplementation((key: string) => key);

    routerSpy = createSpyObj<Router>('Router', ['navigate']);

    await TestBed.configureTestingModule({
      imports: [EinspeisesteuerungComponent],
      providers: [
        { provide: EinspeisesteuerungService, useValue: steuerungServiceSpy },
        { provide: PreiszeitreiheService, useValue: preiszeitreiheServiceSpy },
        { provide: TranslationService, useValue: translationServiceSpy },
        { provide: Router, useValue: routerSpy }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(EinspeisesteuerungComponent);
    component = fixture.componentInstance;
    // Stub VOR detectChanges: ngOnInit laedt und wuerde sonst ECharts anfassen.
    vi.spyOn(privat(), 'zeichne').mockResolvedValue(undefined);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // ==================== Sprung in die Statistik (FR-5) ====================

  describe('zurStatistik', () => {
    it('should open the statistics for the displayed day', () => {
      component.datum = '2026-10-21';

      component.zurStatistik();

      expect(routerSpy.navigate).toHaveBeenCalledWith(['/statistik'],
        { queryParams: { von: '2026-10-21', bis: '2026-10-21' } });
    });

    it('should place the button directly to the right of "Nachrechnen"', () => {
      const knoepfe = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('.zev-date-range-row > button'));
      const nachrechnen = knoepfe.findIndex(b => b.textContent?.includes('STEUERUNG_NACHRECHNEN'));
      const statistik = knoepfe.findIndex(b => b.id === 'zur-statistik');

      expect(nachrechnen).toBeGreaterThanOrEqual(0);
      expect(statistik).toBe(nachrechnen + 1);

      (knoepfe[statistik] as HTMLButtonElement).click();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/statistik'],
        { queryParams: { von: component.datum, bis: component.datum } });
    });
  });

  // ==================== Laden ====================

  describe('initialization', () => {
    it('should load decisions, forecast and prices on init', () => {
      expect(steuerungServiceSpy.getEntscheide).toHaveBeenCalledWith(component.datum);
      expect(steuerungServiceSpy.getPrognose).toHaveBeenCalledWith(component.datum);
      expect(preiszeitreiheServiceSpy.getPunkte).toHaveBeenCalledWith(component.datum,
        component.datum);
    });

    /**
     * Die Preise werden fuer **einen** Tag geholt, von und bis gleich.
     *
     * <p>Der Endpunkt nimmt eine Spanne, beide Grenzen einschliesslich. Ein zweiter Tag brachte
     * Punkte ausserhalb der Achse mit — sichtbar erst am Rand des Diagramms.
     */
    it('should request prices for exactly the displayed day', () => {
      const aufruf = preiszeitreiheServiceSpy.getPunkte.mock.calls[0];

      expect(aufruf[0]).toBe(aufruf[1]);
    });
  });

  /**
   * <b>Ein Fehler beim Preisabruf bleibt stumm.</b> Er darf die Seite nicht mit einer Meldung
   * belegen: Das Protokoll ist der Kern der Ansicht und bleibt ohne die Preiskurve vollstaendig
   * lesbar. Dasselbe gilt fuer die Prognose.
   */
  describe('error handling', () => {
    it('should keep the page usable when the price request fails', () => {
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(throwError(() => new Error('kaputt')));
      steuerungServiceSpy.getEntscheide.mockReturnValue(of([entscheid('2026-09-30T08:00:00')]));
      // Der Fehler geht nur in die Konsole; abgefangen, damit er die Testausgabe nicht füllt.
      const warnung = vi.spyOn(console, 'warn').mockImplementation(() => {});

      component.ladeTag();

      expect(warnung).toHaveBeenCalledTimes(1);
      warnung.mockRestore();
      expect(component.preise).toEqual([]);
      expect(component.entscheide.length).toBe(1);
      expect(component.message).toBe('');
    });

    it('should show a message when the decisions fail to load', () => {
      steuerungServiceSpy.getEntscheide.mockReturnValue(
        throwError(() => ({ error: 'STEUERUNG_FEHLER_LADEN' })));

      component.ladeTag();

      expect(component.entscheide).toEqual([]);
      expect(component.messageType).toBe('error');
    });

    /** Der GlobalExceptionHandler liefert `{ "error": KEY }` - sonst stand "[object Object]" da. */
    it('should show the key from the error body when loading fails', () => {
      steuerungServiceSpy.getEntscheide.mockReturnValue(
        throwError(() => ({ error: { error: 'FEATURE_FLAG_DEAKTIVIERT' } })));

      component.ladeTag();

      expect(component.message).toBe('FEATURE_FLAG_DEAKTIVIERT');
    });

    it('should show the key from the error body when the simulation fails', () => {
      steuerungServiceSpy.simuliere.mockReturnValue(
        throwError(() => ({ error: { error: 'FEATURE_FLAG_DEAKTIVIERT' } })));
      component.simulationSchwellwert = 0.05;

      component.rechneNach();

      expect(component.simulationLaeuft).toBe(false);
      expect(component.message).toBe('FEATURE_FLAG_DEAKTIVIERT');
    });
  });

  // ==================== Die Preisreihe ====================

  describe('preisReihe', () => {
    /**
     * <b>Der Kern der Aenderung.</b> Die Preise decken den ganzen Tag ab, die Entscheide nur die
     * abgeschlossenen Intervalle. Kaeme die Kurve weiter aus den Entscheiden, endete sie mittags —
     * und gerade der Resttag ist die Frage, an der sich Warten oder Laden entscheidet.
     */
    it('should span the whole day even when decisions end at noon', () => {
      component.entscheide = [entscheid('2026-09-30T00:00:00'), entscheid('2026-09-30T00:15:00')];
      component.preise = [
        preispunkt('2026-09-30T00:00:00', 0.10),
        preispunkt('2026-09-30T00:15:00', 0.11),
        preispunkt('2026-09-30T12:00:00', 0.18),
        preispunkt('2026-09-30T23:45:00', 0.14)
      ];

      const reihe = privat().preisReihe();

      expect(reihe.length).toBe(4);
      expect(reihe[3]).toEqual([ms('2026-09-30T23:45:00'), 0.14]);
    });

    /**
     * Ohne Preise greift der Rueckfall auf die Entscheide.
     *
     * <p>Er ist keine Zier: Das Flag {@code PREISZEITREIHE} ist ein anderes als das der
     * Einspeisesteuerung, und die Abfrage kann scheitern. Dann soll die Kurve aussehen wie
     * vorher — nicht verschwinden.
     */
    it('should fall back to the prices in the decisions', () => {
      component.entscheide = [entscheid('2026-09-30T08:00:00', { preis: 0.155 })];
      component.preise = [];

      const reihe = privat().preisReihe();

      expect(reihe).toEqual([[ms('2026-09-30T08:00:00'), 0.155]]);
    });

    /** Ein negativer Preis bleibt erhalten — er ist die Begruendung fuer `PREIS_NEGATIV`. */
    it('should keep negative prices', () => {
      component.preise = [preispunkt('2026-09-30T12:00:00', -0.002)];

      expect(privat().preisReihe()[0][1]).toBe(-0.002);
    });

    /** Die Preisreihe landet auch wirklich in der ersten Serie des Diagramms. */
    it('should feed the price series of the chart', () => {
      component.entscheide = [entscheid('2026-09-30T00:00:00')];
      component.preise = [
        preispunkt('2026-09-30T00:00:00', 0.10),
        preispunkt('2026-09-30T23:45:00', 0.14)
      ];

      expect(privat().optionen().series[0].data.length).toBe(2);
    });
  });

  // ==================== Einstrahlung in der Protokolltabelle (Specs/Ladeplanung.md, FR-7) ====================

  describe('Einstrahlung in der Tabelle', () => {
    /**
     * Die Einstrahlung (W/m²) steht als eigene Spalte im Protokoll - neben der gemessenen
     * Produktion, damit sich die Prognose nachrechnen laesst. Ganzzahlig: W/m² mit Nachkommastellen
     * waere Scheingenauigkeit.
     */
    it('should render the irradiance of the matching forecast in its own column', () => {
      steuerungServiceSpy.getEntscheide.mockReturnValue(of([entscheid('2026-10-15T12:00:00')]));
      steuerungServiceSpy.getPrognose.mockReturnValue(of([prognosepunkt('2026-10-15T12:00:00', 640.4)]));

      component.ladeTag();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      const kopf = Array.from(el.querySelectorAll('table.zev-table thead th')).map(th => th.textContent ?? '');
      const spalte = kopf.findIndex(text => text.includes('LADEPLANUNG_EINSTRAHLUNG'));
      expect(spalte).toBeGreaterThan(-1);
      // Die Einheit steht im Spaltenkopf - die Zelle selbst traegt nur die Zahl
      expect(kopf[spalte]).toContain('W/m²');
      const zelle = el.querySelectorAll('table.zev-table tbody tr')[0].querySelectorAll('td')[spalte];
      expect(zelle.textContent?.trim()).toBe('640');
    });

    /**
     * Ohne Prognose fuer DIESES Intervall bleibt die Zelle leer - keine 0, die "keine Sonne" hiesse.
     * Die Prognose eines anderen Intervalls darf nicht hineinrutschen.
     */
    it('should leave the cell empty without a forecast for the interval', () => {
      steuerungServiceSpy.getPrognose.mockReturnValue(of([prognosepunkt('2026-10-15T12:15:00', 700)]));
      component.ladeTag();

      expect(component.einstrahlung(entscheid('2026-10-15T12:00:00'))).toBe('');
      expect(component.einstrahlung(entscheid('2026-10-15T12:15:00'))).toBe('700');
    });
  });

  // ==================== Der Tooltip ====================

  describe('tooltip', () => {
    /**
     * <b>Aufgeloest ueber die Zeit, nicht ueber den Datenindex.</b>
     *
     * <p>Zuvor nahm der Tooltip {@code params[0].dataIndex} — den Index in der <i>Preisreihe</i> —
     * und schlug damit in den Entscheiden nach. Solange beide Reihen gleich lang waren, stimmte
     * das. Deckt die Preisreihe den ganzen Tag ab, zeigt derselbe Index in beiden Reihen auf
     * verschiedene Uhrzeiten.
     *
     * <p>Dieser Test stellt genau das her: Der Entscheid von 12:00 steht an Position 0 der
     * Entscheide, aber an Position 48 der Preise. Ueber den Index gesucht, kaeme der Entscheid von
     * 12:00 beim Preispunkt 00:00 heraus — plausible Zahlen zur falschen Zeit, und niemand saehe
     * es.
     */
    it('should resolve the decision by time, not by index', () => {
      component.entscheide = [entscheid('2026-09-30T12:00:00', { produktion: 3.737 })];
      component.preise = [
        preispunkt('2026-09-30T00:00:00', 0.10),
        preispunkt('2026-09-30T12:00:00', 0.18)
      ];

      const beiMittag = privat().tooltip(ms('2026-09-30T12:00:00'));
      const beiMitternacht = privat().tooltip(ms('2026-09-30T00:00:00'));

      expect(beiMittag).toContain('3.737');
      expect(beiMitternacht).not.toContain('3.737');
    });

    /**
     * Fuer ein Intervall des Resttages nennt der Tooltip Zeit, Preis und den Hinweis.
     *
     * <p>Ohne ihn wirkte die Kurve dort tot, und es bliebe offen, ob die Steuerung ausgefallen ist
     * oder das Intervall schlicht noch nicht an der Reihe war.
     */
    it('should show price and a hint for an interval without a decision', () => {
      component.entscheide = [entscheid('2026-09-30T08:00:00')];
      component.preise = [preispunkt('2026-09-30T20:00:00', 0.19)];

      const text = privat().tooltip(ms('2026-09-30T20:00:00'));

      expect(text).toContain('STEUERUNG_NOCH_KEIN_ENTSCHEID');
      expect(text).toContain('PREIS_CHF_KWH');
    });

    /** Ein Zeitpunkt ohne Entscheid UND ohne Preis ergibt nichts — kein leerer Rahmen. */
    it('should return nothing for a time with neither decision nor price', () => {
      component.entscheide = [];
      component.preise = [];

      expect(privat().tooltip(ms('2026-09-30T20:00:00'))).toBe('');
    });

    /** Liegt ein Entscheid vor, gilt er — auch wenn fuer dieselbe Zeit ein Preispunkt existiert. */
    it('should prefer the decision over the bare price', () => {
      component.entscheide = [entscheid('2026-09-30T08:00:00')];
      component.preise = [preispunkt('2026-09-30T08:00:00', 0.19)];

      const text = privat().tooltip(ms('2026-09-30T08:00:00'));

      expect(text).not.toContain('STEUERUNG_NOCH_KEIN_ENTSCHEID');
      expect(text).toContain('STEUERUNG_UEBERSCHUSS');
    });

    /**
     * Auch fuer ein Intervall MIT Entscheid nennt der Tooltip die Einstrahlung - aus der Prognose
     * genau dieses Intervalls. Die eines Nachbarintervalls darf nicht hineinrutschen.
     */
    it('should show the irradiance of the matching forecast for an interval with a decision', () => {
      steuerungServiceSpy.getEntscheide.mockReturnValue(of([
        entscheid('2026-10-15T12:00:00'), entscheid('2026-10-15T12:15:00')]));
      steuerungServiceSpy.getPrognose.mockReturnValue(of([prognosepunkt('2026-10-15T12:00:00', 640.4)]));
      component.ladeTag();

      expect(privat().tooltip(ms('2026-10-15T12:00:00'))).toContain('LADEPLANUNG_EINSTRAHLUNG: 640');
      expect(privat().tooltip(ms('2026-10-15T12:15:00'))).not.toContain('LADEPLANUNG_EINSTRAHLUNG');
    });

    /** Morgen liegt oft NUR die Prognose vor - der Tooltip nennt sie, statt leer zu bleiben. */
    it('should show the forecast for an interval with neither decision nor price', () => {
      component.entscheide = [];
      component.preise = [];
      component.prognose = [prognosepunkt('2026-10-15T12:00:00', 640, 4.25)];

      const text = privat().tooltip(ms('2026-10-15T12:00:00'));

      expect(text).toContain('15.10.2026 12:00');
      expect(text).toContain('LADEPLANUNG_EINSTRAHLUNG: 640');
      expect(text).toContain('LADEPLANUNG_PROGNOSE: 4.250');
      expect(text).toContain('STEUERUNG_NOCH_KEIN_ENTSCHEID');
      expect(text).not.toContain('PREIS_CHF_KWH');
    });

    /** Liegen Preis und Prognose vor, aber kein Entscheid, nennt der Tooltip beide. */
    it('should show price and forecast together for an interval without a decision', () => {
      component.entscheide = [];
      component.preise = [preispunkt('2026-10-15T12:00:00', 0.19)];
      component.prognose = [prognosepunkt('2026-10-15T12:00:00', 640, null)];

      const text = privat().tooltip(ms('2026-10-15T12:00:00'));

      expect(text).toContain('PREIS_CHF_KWH');
      expect(text).toContain('LADEPLANUNG_EINSTRAHLUNG');
      // Ohne gelernten Faktor keine erwartete Erzeugung - auch keine leere Zeile
      expect(text).not.toContain('LADEPLANUNG_PROGNOSE');
    });
  });

  // ==================== Teilweise Daten (14.10.2026) ====================

  describe('hatKurven', () => {
    it('should be false when nothing is available', () => {
      component.entscheide = [];
      component.preise = [];
      component.prognose = [];

      expect(component.hatKurven()).toBe(false);
    });

    /** Der Anlass der Aenderung: Fuer morgen liegt nur die Prognose vor - gezeichnet wird trotzdem. */
    it('should be true with only the forecast', () => {
      component.entscheide = [];
      component.preise = [];
      component.prognose = [prognosepunkt('2026-10-15T12:00:00', 640)];

      expect(component.hatKurven()).toBe(true);
    });

    it('should be true with only prices', () => {
      component.entscheide = [];
      component.preise = [preispunkt('2026-10-15T12:00:00', 0.19)];
      component.prognose = [];

      expect(component.hatKurven()).toBe(true);
    });

    it('should be true with decisions', () => {
      component.entscheide = [entscheid('2026-10-14T08:00:00')];
      component.preise = [];
      component.prognose = [];

      expect(component.hatKurven()).toBe(true);
    });
  });

  describe('Tageswechsel', () => {
    /**
     * Seit das Diagramm schon mit einer Kurve zeichnet, darf die Prognose des Vortages nicht stehen
     * bleiben, bis die Antwort fuer den neuen Tag da ist - sonst stuende sie allein im Bild.
     */
    it('should drop forecast and prices of the previous day', () => {
      component.prognose = [prognosepunkt('2026-10-14T12:00:00', 640)];
      component.preise = [preispunkt('2026-10-14T12:00:00', 0.19)];
      steuerungServiceSpy.getPrognose.mockReturnValue(NEVER);
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(NEVER);

      component.naechsterTag();

      expect(component.prognose).toEqual([]);
      expect(component.preise).toEqual([]);
      expect(component.hatKurven()).toBe(false);
    });

    /** Aktualisieren bleibt beim selben Tag - die Kurven bleiben bis zur neuen Antwort stehen. */
    it('should keep forecast and prices when refreshing the same day', () => {
      component.prognose = [prognosepunkt('2026-10-14T12:00:00', 640)];
      component.preise = [preispunkt('2026-10-14T12:00:00', 0.19)];
      steuerungServiceSpy.getPrognose.mockReturnValue(NEVER);
      preiszeitreiheServiceSpy.getPunkte.mockReturnValue(NEVER);

      component.aktualisieren();

      expect(component.prognose.length).toBe(1);
      expect(component.preise.length).toBe(1);
    });
  });

  // ==================== Die Prognosereihe ====================

  describe('prognoseReihe', () => {
    /**
     * <b>Luecken werden ausdruecklich mit {@code null} belegt.</b>
     *
     * <p>{@code connectNulls: false} greift nur bei einem gesetzten {@code null}. Fehlt eine ganze
     * Zeile — und genau so kommen Luecken aus der Datenbank —, zieht ECharts eine Gerade zwischen
     * den Nachbarn: Das Fehlen einer Vorhersage saehe aus wie eine Vorhersage.
     */
    it('should fill gaps with explicit null', () => {
      component.prognose = [
        prognosepunkt('2026-09-30T10:00:00', 200, 1.0),
        // 10:15 fehlt
        prognosepunkt('2026-09-30T10:30:00', 400, 2.0)
      ];

      const reihe = privat().prognoseReihe();

      expect(reihe.length).toBe(3);
      expect(reihe[1]).toEqual([ms('2026-09-30T10:15:00'), null]);
    });

    /** Ohne Prognose bleibt die Reihe leer — nicht eine Reihe aus lauter `null`. */
    it('should return an empty series without forecast data', () => {
      component.prognose = [];

      expect(privat().prognoseReihe()).toEqual([]);
    });

    /**
     * Eine erwartete Erzeugung von {@code null} — der Faktor ist noch nicht gelernt — bleibt
     * {@code null} und wird <b>nicht</b> zu 0.
     *
     * <p>Eine 0 hiesse „nichts erwartet". Der Grund ist aber „noch nicht gelernt", und das ist eine
     * andere Aussage: Die erste wuerde die spaetere Merit-Order zum Laden bewegen.
     */
    it('should keep a null expectation as null', () => {
      component.prognose = [prognosepunkt('2026-09-30T10:00:00', 200, null)];

      expect(privat().prognoseReihe()).toEqual([[ms('2026-09-30T10:00:00'), null]]);
    });

    /**
     * <b>Die doppelte Stunde der Winterzeit bekommt keine `null`-Punkte.</b>
     *
     * <p>Die Zeitstempel sind zonenlose Ortszeit: „02:00" bis „02:45" gibt es am 25.10.2026 nur
     * einmal, die Uhr läuft aber zweimal durch. Ein Raster in absoluten 15 Minuten setzte in die
     * zweite Stunde vier `null`-Punkte ohne Entscheid und Preis — der Tooltip rastete darauf ein
     * und blieb leer (Hene, 25.10.2026). Die Zone wird fest gesetzt, sonst prüfte der Test auf
     * einem Rechner in UTC nichts.
     */
    describe('an der Umstellung auf Winterzeit', () => {
      beforeEach(() => vi.stubEnv('TZ', 'Europe/Zurich'));

      afterEach(() => vi.unstubAllEnvs());

      it('should not add null points in the repeated hour', () => {
        const zeiten = ['01:45', '02:00', '02:15', '02:30', '02:45', '03:00', '03:15'];
        component.prognose = zeiten.map(z => prognosepunkt(`2026-10-25T${z}:00`, 0, 0));

        const reihe = privat().prognoseReihe();

        expect(reihe.map(punkt => punkt[0])).toEqual(zeiten.map(z => ms(`2026-10-25T${z}:00`)));
        expect(reihe.every(punkt => punkt[1] === 0)).toBe(true);
      });

      it('should show a tooltip for every point of the forecast series', () => {
        const zeiten = ['02:00', '02:15', '02:30', '02:45', '03:00'];
        component.entscheide = zeiten.map(z => entscheid(`2026-10-25T${z}:00`));
        component.prognose = zeiten.map(z => prognosepunkt(`2026-10-25T${z}:00`, 0, 0));

        for (const [zeitpunkt] of privat().prognoseReihe()) {
          expect(privat().tooltip(zeitpunkt as number)).not.toBe('');
        }
      });
    });
  });

  // ==================== Die verrechnete Produktion ====================

  describe('produktionVerrechnet', () => {
    /** Zaehlerwert plus Ladung minus Entladung — was in die Batterie ging, hat die Anlage erzeugt. */
    it('should add charging and subtract discharging', () => {
      const e = entscheid('2026-09-30T12:00:00',
        { produktion: 0.337, speicherLadung: 3.4, speicherEntladung: 0 });

      expect(component.produktionVerrechnet(e)).toBeCloseTo(3.737, 3);
    });

    /**
     * Das Ergebnis wird bei 0 gekappt.
     *
     * <p>Nachts meldet der Erzeugungszaehler durch die Rundung auf eine Nachkommastelle kleine
     * Werte, waehrend die Batterie entlaedt. Ohne die Kappung zeigte die Kurve eine negative
     * Produktion — der Fall vom 18.09.2026.
     */
    it('should never go below zero', () => {
      const e = entscheid('2026-09-30T02:00:00',
        { produktion: 0.2, speicherLadung: 0, speicherEntladung: 1.5 });

      expect(component.produktionVerrechnet(e)).toBe(0);
    });

    /**
     * Laden aus dem Netz: Der Wechselrichter bezieht netto, die Produktion kommt negativ an, und die
     * Ladung hebt sie auf. Werte von Hene, 04.11.2026 18:45 - mit der Produktion als Betrag (+1.321)
     * zeigte die Kurve dort 2.52 kWh.
     */
    it('should stay at zero when the inverter charges the battery from the grid', () => {
      const e = entscheid('2026-11-04T18:45:00',
        { produktion: -1.321, speicherLadung: 1.2, speicherEntladung: 0 });

      expect(component.produktionVerrechnet(e)).toBe(0);
    });
  });

  // ==================== Die Schattenrechnung (FR-1a) ====================

  describe('Schattenrechnung', () => {
    /** Ein Entscheid, fuer den die Merit-Order gerechnet hat. */
    function mitLadeplan(zeit: string, ladeplan: string, batterieladung = 'FREI') {
      return entscheid(zeit, {
        batterieladung: batterieladung as 'FREI' | 'GESPERRT',
        ladeplanBatterieladung: ladeplan,
        rang: 34,
        rangBenoetigt: 12
      });
    }

    describe('hatLadeplan', () => {
      it('should be false when no interval was planned', () => {
        component.entscheide = [entscheid('2026-10-03T10:00:00')];

        expect(component.hatLadeplan()).toBe(false);
      });

      it('should be true as soon as one interval has a result', () => {
        component.entscheide = [
          entscheid('2026-10-03T10:00:00'),
          mitLadeplan('2026-10-03T10:15:00', 'GESPERRT')
        ];

        expect(component.hatLadeplan()).toBe(true);
      });
    });

    describe('Zustandsband', () => {
      /** Ohne Schattenrechnung bleibt es bei zwei Baendern — wie vor der Ladeplanung. */
      it('should not draw the shadow band without planning results', () => {
        component.entscheide = [entscheid('2026-10-03T10:00:00')];

        const namen = privat().optionen().series.map(s => s.name);

        expect(namen).not.toContain('STEUERUNG_LADEPLAN_GESPERRT');
        expect(namen).toContain('STEUERUNG_EINSPEISUNG');
      });

      it('should draw the shadow band when planning results exist', () => {
        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT')];

        const namen = privat().optionen().series.map(s => s.name);

        expect(namen).toContain('STEUERUNG_LADEPLAN_GESPERRT');
        expect(namen).toContain('STEUERUNG_BATTERIELADUNG');
        expect(namen).toContain('STEUERUNG_EINSPEISUNG');
      });

      /**
       * <b>Legendensymbol und Flaeche tragen denselben Stil.</b>
       *
       * <p>Die Legende zeichnet aus dem {@code itemStyle} der SERIE, die Flaeche aus dem der
       * {@code markArea}. Zuerst stand die Deckkraft nur bei der Flaeche: In der Legende sahen
       * beide Baender gleich aus, obwohl sie es im Diagramm nicht sind — wer sie las, ordnete das
       * falsche Band zu.
       */
      it('should style legend symbol and area identically', () => {
        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT', 'GESPERRT')];

        const serien = privat().optionen().series;
        const batterie = serien.find(s => s.name === 'STEUERUNG_BATTERIELADUNG');
        const schatten = serien.find(s => s.name === 'STEUERUNG_LADEPLAN_GESPERRT');

        expect(batterie?.itemStyle?.opacity).toBe(batterie?.markArea?.itemStyle?.opacity);
        expect(schatten?.itemStyle?.opacity).toBe(schatten?.markArea?.itemStyle?.opacity);
      });

      /** Das Schattenband ist blasser — es zeigt einen Zustand, der gegolten HAETTE. */
      it('should draw the shadow band fainter than the real one', () => {
        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT', 'GESPERRT')];

        const serien = privat().optionen().series;
        const batterie = serien.find(s => s.name === 'STEUERUNG_BATTERIELADUNG');
        const schatten = serien.find(s => s.name === 'STEUERUNG_LADEPLAN_GESPERRT');

        expect(schatten!.itemStyle!.opacity!).toBeLessThan(batterie!.itemStyle!.opacity!);
      });

      /**
       * <b>Die Legende braucht mit dem siebten Eintrag zwei Zeilen</b> — und wuchs zuvor nach oben
       * in die Zeitachse hinein: Die Uhrzeiten standen mitten in den Legendentexten.
       *
       * <p>Nicht fest auf den groesseren Wert gesetzt, weil sonst an jedem Tag ohne
       * Schattenrechnung ein leerer Streifen bliebe.
       */
      it('should reserve more room below for the two-line legend', () => {
        component.entscheide = [entscheid('2026-10-03T10:00:00')];
        const ohne = privat().optionen().grid.bottom;

        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT')];
        const mit = privat().optionen().grid.bottom;

        expect(mit).toBeGreaterThan(ohne);
      });

      /**
       * <b>Die Achse reicht nur dann tiefer, wenn das dritte Band wirklich da ist.</b>
       *
       * <p>Fest auf drei Ebenen gesetzt bliebe an jedem Tag vor der Schattenrechnung ein leerer
       * Streifen unter den Baendern — und die Kurven waeren flacher, ohne Grund.
       */
      it('should lower the axis only when the shadow band is drawn', () => {
        component.entscheide = [entscheid('2026-10-03T10:00:00')];
        const ohne = privat().achseMinMitBaendern();

        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT')];
        const mit = privat().achseMinMitBaendern();

        expect(mit).toBeLessThan(ohne);
      });
    });

    describe('tooltip', () => {
      /** Ohne Ergebnis der Merit-Order bleibt der Tooltip so hoch wie bisher. */
      it('should omit the charging plan line when nothing was planned', () => {
        component.entscheide = [entscheid('2026-10-03T10:00:00')];

        expect(privat().tooltip(ms('2026-10-03T10:00:00')))
          .not.toContain('STEUERUNG_LADEPLAN');
      });

      it('should show state and rank in a single line', () => {
        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT', 'GESPERRT')];

        const text = privat().tooltip(ms('2026-10-03T10:00:00'));

        expect(text).toContain('STEUERUNG_LADEPLAN');
        expect(text).toContain('34/12');
      });

      /**
       * Eine Abweichung wird hervorgehoben.
       *
       * <p>Sie ist der Ertrag der Schattenrechnung und ginge in einer Liste aus dreizehn Zeilen
       * sonst unter.
       */
      it('should mark a disagreement between the two methods', () => {
        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'GESPERRT', 'FREI')];

        const text = privat().tooltip(ms('2026-10-03T10:00:00'));

        expect(text).toContain('STEUERUNG_ABWEICHUNG');
        expect(text).toContain('<b>');
      });

      it('should not mark agreement', () => {
        component.entscheide = [mitLadeplan('2026-10-03T10:00:00', 'FREI', 'FREI')];

        expect(privat().tooltip(ms('2026-10-03T10:00:00')))
          .not.toContain('STEUERUNG_ABWEICHUNG');
      });
    });
  });

  // ==================== Tagessummen (FR-5) ====================

  describe('Tagessummen', () => {
    /**
     * Die Produktion wird <b>verrechnet</b> summiert — wie die gelbe Kurve. Sonst stünde unter
     * „Produktion (mit Speicher)" eine Zahl, die zu keiner Kurve passt.
     */
    it('should sum the production including battery charging', () => {
      component.entscheide = [
        entscheid('2026-10-07T12:00:00', { produktion: 0.3, speicherLadung: 1.2, speicherEntladung: 0 }),
        entscheid('2026-10-07T12:15:00', { produktion: 0.5, speicherLadung: 0, speicherEntladung: 0 })
      ];

      expect(component.summeProduktion()).toBeCloseTo(2.0, 3);
    });

    it('should sum the consumption', () => {
      component.entscheide = [
        entscheid('2026-10-07T12:00:00', { verbrauch: 0.4 }),
        entscheid('2026-10-07T12:15:00', { verbrauch: 0.6 })
      ];

      expect(component.summeVerbrauch()).toBeCloseTo(1.0, 3);
    });

    /** Ohne Entscheide „–", nicht 0: Der Grund ist „noch nichts ausgewertet", nicht „nichts produziert". */
    it('should report no sum without decisions', () => {
      component.entscheide = [];

      expect(component.summeProduktion()).toBeNull();
      expect(component.summeVerbrauch()).toBeNull();
      expect(component.summeAnzeige(component.summeProduktion())).toBe('–');
    });

    it('should sum the expected generation over the whole day', () => {
      component.prognose = [
        prognosepunkt('2026-10-07T10:00:00', 200, 1.0),
        prognosepunkt('2026-10-07T20:00:00', 300, 1.5)   // noch in der Zukunft - zählt mit
      ];

      expect(component.summeErwarteteErzeugung()).toBeCloseTo(2.5, 3);
    });

    /** Ohne gelernten Faktor „–" — eine 0 sähe aus wie „keine Sonne erwartet". */
    it('should report no expected sum while no factor is learned', () => {
      component.prognose = [prognosepunkt('2026-10-07T10:00:00', 200, null)];

      expect(component.summeErwarteteErzeugung()).toBeNull();
    });

    it('should format a sum with unit', () => {
      expect(component.summeAnzeige(12.3456)).toBe('12.346 kWh');
    });

    describe('summeBis', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      /**
       * Heute: das <b>Ende</b> des letzten ausgewerteten Intervalls. Ein Intervall ab 14:15 läuft
       * bis 14:30 — mit dem Beginn stünde da eine Viertelstunde zu früh.
       */
      it('should name the end of the last interval today', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 7, 14, 40));
        component.datum = '2026-10-07';
        component.entscheide = [
          entscheid('2026-10-07T14:00:00'),
          entscheid('2026-10-07T14:15:00')
        ];

        expect(component.summeBis()).toBe('STEUERUNG_BIS_ZEIT'.replace('{0}', '14:30'));
      });

      /** Ein vergangener Tag ist vollständig — kein Zusatz. */
      it('should add nothing for a past day', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 7, 14, 40));
        component.datum = '2026-10-06';
        component.entscheide = [entscheid('2026-10-06T23:45:00')];

        expect(component.summeBis()).toBe('');
      });
    });

    describe('summeErwarteteErzeugungBisJetzt', () => {
      afterEach(() => {
        vi.useRealTimers();
      });

      /**
       * Nur die Viertelstunden, die auch die Produktionssumme enthält — erst dann sind die beiden
       * vergleichbar. Der Punkt um 15:00 liegt nach dem letzten Entscheid und zählt nicht.
       */
      it('should sum the forecast up to the last evaluated interval', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 7, 14, 40));
        component.datum = '2026-10-07';
        component.entscheide = [entscheid('2026-10-07T14:00:00'), entscheid('2026-10-07T14:15:00')];
        component.prognose = [
          prognosepunkt('2026-10-07T14:00:00', 200, 1.0),
          prognosepunkt('2026-10-07T14:15:00', 200, 0.5),
          prognosepunkt('2026-10-07T15:00:00', 200, 9.9)
        ];

        expect(component.summeErwarteteErzeugungBisJetzt()).toBeCloseTo(1.5, 3);
        expect(component.summeErwarteteErzeugung()).toBeCloseTo(11.4, 3);
      });

      /** Vergangener Tag: Sie wäre gleich der Tagessumme — keine eigene Zeile. */
      it('should be null for a past day', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 7, 14, 40));
        component.datum = '2026-10-06';
        component.entscheide = [entscheid('2026-10-06T23:45:00')];
        component.prognose = [prognosepunkt('2026-10-06T12:00:00', 200, 1.0)];

        expect(component.summeErwarteteErzeugungBisJetzt()).toBeNull();
      });

      it('should be null while no factor is learned', () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 9, 7, 14, 40));
        component.datum = '2026-10-07';
        component.entscheide = [entscheid('2026-10-07T14:00:00')];
        component.prognose = [prognosepunkt('2026-10-07T14:00:00', 200, null)];

        expect(component.summeErwarteteErzeugungBisJetzt()).toBeNull();
      });
    });

    it('should show the totals panel between chart and table', () => {
      component.loading = false;
      component.entscheide = [entscheid('2026-10-07T12:00:00', { verbrauch: 0.4 })];
      component.prognose = [prognosepunkt('2026-10-07T12:00:00', 200, 1.0)];
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('#summe-verbrauch')?.textContent).toContain('0.400 kWh');
      expect(el.querySelector('#summe-prognose')?.textContent).toContain('STEUERUNG_GANZER_TAG');

      // Reihenfolge: Diagramm, dann Summen, dann Protokoll
      const panelSumme = el.querySelector('#summe-verbrauch')!;
      const tabelle = el.querySelector('table.zev-table')!;
      expect(panelSumme.compareDocumentPosition(tabelle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });
});
