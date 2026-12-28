import { Component, OnDestroy, OnInit, ChangeDetectorRef, ChangeDetectionStrategy, inject } from '@angular/core';
import Keycloak from 'keycloak-js';
import { WithMessage } from '../../utils/with-message';
import { fehlerMitBackendMeldung } from '../../utils/backend-fehler';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MesswerteService, MesswertData } from '../../services/messwerte.service';
import { Einheit, EinheitTyp, MesspunktGruppe } from '../../models/einheit.model';
import { MesspunktGruppePipe } from '../../pipes/messpunkt-gruppe.pipe';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { PreiszeitreiheService } from '../../services/preiszeitreihe.service';
import { PreiszeitreihePunkt } from '../../models/preiszeitreihe.model';
import { FeatureFlagDirective } from '../../directives/feature-flag.directive';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { TranslationService } from '../../services/translation.service';
import { QuarterSelectorComponent } from '../quarter-selector/quarter-selector.component';
import { IconComponent } from '../icon/icon.component';
import { EinheitSelectorComponent } from '../einheit-selector/einheit-selector.component';
import { InfoBoxComponent } from '../info-box/info-box.component';
import { formatSwissNumber } from '../../utils/number-utils';
import { escapeHtml } from '../../utils/html-utils';
import { blaettereZeitraum, formatSwissDateTime, isoZuDatum, monatsende, toIsoDate, vorquartal } from '../../utils/date-utils';
import { ChartFarben, chartFarben } from '../../utils/chart-farben';
import { ladeECharts } from '../../utils/echarts-loader';
import { formatPreis, preisPunkte } from '../../utils/chart-preis';
import { BalkenStufe, abschnittBeginn, balkenAchse, balkenAchsenText, balkenBeschriftung, balkenStufe, balkenSummen } from '../../utils/messwerte-balken';
import { FeatureFlagService } from '../../services/feature-flag.service';

/** Länge eines Messintervalls: `messwerte.zeit` trägt den Beginn einer Viertelstunde. */
const INTERVALL_MS = 15 * 60 * 1000;
/**
 * Kennzeichen im dritten Element eines Datenpunkts `[Zeit, Wert, Kennzeichen]` für den
 * Abschlusspunkt einer Reihe (Specs/Grafiken.md, FR-2). Er ist kein Messwert: Der Tooltip
 * überspringt ihn.
 */
const PUNKT_ABSCHLUSS = 1;
/**
 * Kennzeichen für eine mit 0 gefüllte Lücke. Auch sie ist kein Messwert: Der Tooltip nennt dort
 * {@link KEIN_WERT} statt der 0.
 */
const PUNKT_LUECKE = 2;
/**
 * Steht anstelle einer Zahl, wo es keinen Messwert gibt — im Tooltip einer Lücke und als Summe
 * einer leeren Reihe. Ein Halbgeviertstrich wie in der Einspeisesteuerung, kein Bindestrich: Der
 * sähe neben einer negativen Summe aus wie ein Minus ohne Zahl. Ein Zeichen wie `Σ`, kein
 * übersetzbarer Text.
 */
const KEIN_WERT = '–';

/** Kennung der Preisreihe im Diagramm - der Tooltip erkennt sie daran und formatiert als Preis. */
const EINSPEISETARIF_ID = 'einspeisetarif';

/** Deckkraft der Total-Fläche im Diagramm einer Einheit (Specs/Grafiken.md, FR-2): blass, sie liegt unten. */
const FLAECHE_TOTAL = 0.25;
/** Deckkraft der ZEV-Fläche darüber: dicht genug, um das Total zu überdecken. */
const FLAECHE_ZEV = 0.6;
/** Deckkraft des gedeckten Verbrauchs im Vergleich (FR-9.3): Mehrere Flächen liegen übereinander und müssen durchscheinen. */
const FLAECHE_GEDECKT = 0.35;
/** Deckkraft des Überschuss-Bands im Vergleich (FR-9.3): blass, es liegt zwischen zwei Linien und neben dem gedeckten Verbrauch. */
const FLAECHE_UEBERSCHUSS = 0.3;
/** Deckkraft des Total-Balkens im Diagramm einer Einheit (FR-12): blass, der ZEV-Balken liegt darauf. */
const BALKEN_TOTAL = 0.4;
/** Breiter wird ein Balken nicht - ein einzelner Monat füllte sonst die ganze Zeichenfläche. */
const BALKEN_MAX_BREITE = 60;

/**
 * Kennung der unsichtbaren Hilfsreihe unter dem Überschuss-Band (siehe `ueberschuss()`): Legende
 * und Tooltip lassen sie aus.
 */
const UEBERSCHUSS_BASIS_ID = 'ueberschuss-basis';
/** Stapel, der das Überschuss-Band auf seine Hilfsreihe setzt. */
const UEBERSCHUSS_STAPEL = 'ueberschuss';

interface ChartData {
  /** Eindeutig je Diagramm: die Einheit-ID oder `messpunkt-<n>`. Teil der DOM-ID des Behälters. */
  schluessel: string;
  /** Eine Einheit — oder alle Einheiten eines Messpunkts (Specs/Grafiken.md, FR-8). */
  einheiten: Einheit[];
  /** Nur beim Diagramm eines Messpunkts gesetzt. */
  messpunkt?: string;
  /** Vergleichsdiagramm: alle gewählten Einheiten in einem (Specs/Grafiken.md, FR-9). */
  vergleich?: boolean;
  /** ECharts-Instanz; `null`, solange nicht gezeichnet. */
  instanz: import('echarts/core').ECharts | null;
}

@Component({
  selector: 'app-messwerte-chart',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, MesspunktGruppePipe, QuarterSelectorComponent, IconComponent,
    EinheitSelectorComponent, FeatureFlagDirective, InfoBoxComponent],
  templateUrl: './messwerte-chart.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./messwerte-chart.component.css']
})
export class MesswerteChartComponent extends WithMessage implements OnInit, OnDestroy {
  dateFrom: string = '';
  dateTo: string = '';
  selectedEinheiten: Einheit[] = [];
  /** Gewählte Messpunkte mit mehreren Einheiten — je einer ein zusätzliches Diagramm (FR-8). */
  selectedGruppen: MesspunktGruppe[] = [];
  loading = false;
  /**
   * Was zuletzt verlangt wurde: `einzeln` = ein Diagramm je Einheit und Messpunkt („Anzeigen"),
   * `vergleich` = alle gewählten Einheiten in einem („Vergleich", FR-9). Blättern und „Heute"
   * laden in der Ansicht neu, die gerade steht — ausser im Vergleich sind weniger als zwei
   * Einheiten übrig, dann fällt sie auf `einzeln` zurück.
   */
  modus: 'einzeln' | 'vergleich' = 'einzeln';

  /**
   * Darf der Benutzer den Einspeisetarif sehen? Die Preiszeitreihe verlangt `tarife:manage`
   * (Specs/Berechtigungen.md) - ohne die Permission gibt es die Checkbox nicht, sonst liefe jeder
   * Klick in ein 403. Das Feature-Flag `PREISZEITREIHE` prüft das Template (`*appFeature`) und
   * zusätzlich die Wache vor dem Preisabruf.
   *
   * Über `hasRealmRole` wie in den übrigen Komponenten (z.B. Einheiten-Liste) und wie im Backend,
   * das nur die Realm-Rollen auswertet.
   */
  readonly darfEinspeisetarif = inject(Keycloak).hasRealmRole('tarife:manage');
  /** Checkbox „Einspeisetarif": blendet den dynamischen Einspeisepreis in jedes Diagramm ein (FR-10). */
  mitEinspeisetarif = false;
  /** Die Preise des zuletzt geladenen Zeitraums; leer, wenn nicht verlangt oder keine vorhanden. */
  private preise: PreiszeitreihePunkt[] = [];

  /** Checkbox „Balken": Summen je Zeitabschnitt als Balken statt der Viertelstunden als Linien (FR-12). */
  balken = false;
  /**
   * Die zuletzt geladenen Messwerte je Einheit. Sie bleiben stehen, damit „Balken" die Diagramme
   * ohne neuen Server-Aufruf umzeichnen kann.
   */
  private geladen = new Map<number, MesswertData[]>();
  /**
   * Der Zeitabschnitt eines Balkens, bestimmt aus dem **geladenen** Zeitraum - nicht aus den
   * Datumsfeldern, die der Benutzer seither geändert haben kann.
   */
  private stufe: BalkenStufe = 'tag';
  /** Der geladene Zeitraum: Über ihn reicht die Zeitachse der Balkenansicht, auch wo Messwerte fehlen. */
  private zeitraum?: { von: Date; bis: Date };

  charts: ChartData[] = [];
  /** Solange die Bibliothek nachgeladen wird, zeigt jedes Panel einen Hinweis. */
  bibliothekLaedt = false;
  /** Nachladen gescheitert - einmal gemeldet, nicht je Einheit. */
  bibliothekFehlt = false;

  /**
   * ECharts wird **dynamisch** nachgeladen (`utils/echarts-loader.ts`): `/chart` ist eine eager
   * Route, ein statischer Import landete im Initial-Bundle und jede Seite der Anwendung lüde die
   * Bibliothek mit (Specs/Grafiken.md, NFR-1).
   */
  private echarts?: typeof import('echarts/core');
  /**
   * Der Lader als Feld, damit ein Test das Scheitern des Nachladens vorgeben kann. Das Modul
   * selbst lässt sich im Test nicht ersetzen, und ein echter Fehlschlag bräuchte einen fehlenden
   * Chunk.
   */
  private lade: typeof ladeECharts = ladeECharts;
  /** Zählt die Zeichenketten ({@link createChartsSequentially}); nur die jüngste zeichnet weiter. */
  private zeichenLauf = 0;
  /** Je Diagramm ein Beobachter - ersetzt die frühere manuelle Canvas-Berechnung. */
  private observers = new Map<string, ResizeObserver>();

  /** Der Mandant verteilt nach dem Bilanzmodell — dann erscheint der Hinweis zum ZEV-Anteil (FR-11). */
  bilanzmodell = false;

  constructor(
    private messwerteService: MesswerteService,
    private preiszeitreiheService: PreiszeitreiheService,
    private featureFlagService: FeatureFlagService,
    private translationService: TranslationService,
    private cdr: ChangeDetectorRef
  ) { super(); }

  ngOnInit(): void {
    this.setDefaultDates();
    // Der Hinweis zum ZEV-Anteil gilt nur im Bilanzmodell (FR-11). Er ist Beiwerk: Scheitert der
    // Abruf, erscheint er nicht - ohne Fehlermeldung, die Diagramme sind davon nicht betroffen.
    this.messwerteService.getVerteilmodus().subscribe({
      next: (modus) => {
        this.bilanzmodell = modus === 'BILANZ';
        this.cdr.markForCheck();
      },
      error: () => {
        this.bilanzmodell = false;
      }
    });
  }

  /**
   * Translation-Key des Hinweises unter dem Diagramm einer Einheit (Specs/Grafiken.md, FR-11) —
   * oder `null`, wenn keiner erscheint.
   *
   * Nur im Bilanzmodell und nur beim Diagramm **eines** Konsumenten oder Produzenten: Dort stehen
   * `Total` und `ZEV`, und der ZEV-Anteil der beiden stammt aus verschiedenen Messungen
   * (Verbrauch − Bezug bzw. Produktion − Rücklieferung). Bei allen anderen Typen ist `zev` 0, im
   * Messpunkt-Diagramm und im Vergleich gibt es keine ZEV-Reihe dieser Art.
   */
  zevHinweis(chartData: ChartData): string | null {
    if (!this.bilanzmodell || chartData.messpunkt || chartData.vergleich) {
      return null;
    }
    switch (chartData.einheiten[0]?.typ) {
      case EinheitTyp.CONSUMER: return 'GRAFIK_ZEV_HINWEIS_KONSUMENT';
      case EinheitTyp.PRODUCER: return 'GRAFIK_ZEV_HINWEIS_PRODUZENT';
      default: return null;
    }
  }

  ngOnDestroy(): void {
    this.gebeDiagrammeFrei();
  }

  /**
   * Gibt alle Instanzen und Beobachter frei.
   *
   * Nötig an zwei Stellen: beim Verlassen der Seite und vor jedem neuen „Anzeigen". Ohne die
   * Freigabe wächst der Speicher mit jedem Klick, denn die Seite erlaubt beliebig viele Diagramme.
   */
  private gebeDiagrammeFrei(): void {
    this.observers.forEach(observer => observer.disconnect());
    this.observers.clear();
    this.charts.forEach(chartData => chartData.instanz?.dispose());
  }

  onSelectionChange(einheiten: Einheit[]): void {
    this.selectedEinheiten = einheiten;
  }

  onGruppenChange(gruppen: MesspunktGruppe[]): void {
    this.selectedGruppen = gruppen;
  }

  /** Mindestens eine Einheit oder ein Messpunkt gewählt — sonst gibt es nichts zu zeichnen. */
  get hatAuswahl(): boolean {
    return this.selectedEinheiten.length > 0 || this.selectedGruppen.length > 0;
  }

  /**
   * Ein Vergleich braucht mindestens zwei Einheiten - mit einer gäbe es nichts zu vergleichen.
   * Gezählt wird, was geladen würde: Ein Messpunkt mit zwei Einheiten genügt.
   */
  get kannVergleichen(): boolean {
    return this.zuLadendeEinheiten().length >= 2;
  }

  /**
   * Die Einheiten, deren Messwerte geladen werden: die gewählten und die der gewählten Messpunkte,
   * **jede einmal**. Wer Bezug, Rücklieferung und ihren Messpunkt wählt, löst zwei Abfragen aus,
   * nicht vier.
   */
  private zuLadendeEinheiten(): Einheit[] {
    const jeId = new Map<number, Einheit>();
    [...this.selectedEinheiten, ...this.selectedGruppen.flatMap(g => g.einheiten)]
      .forEach(e => jeId.set(e.id!, e));
    return [...jeId.values()];
  }

  /**
   * Belegt den Zeitraum mit dem vorangehenden Quartal vor
   * (im Q1 wird Q4 des Vorjahres gesetzt).
   */
  private setDefaultDates(): void {
    const { von, bis } = vorquartal();
    this.dateFrom = von;
    this.dateTo = bis;
  }

  onDateFromChange(): void {
    if (this.dateFrom) {
      this.dateTo = monatsende(this.dateFrom);
    }
  }

  onQuarterSelected(event: {von: string, bis: string}): void {
    this.dateFrom = event.von;
    this.dateTo = event.bis;
  }

  /**
   * Setzt den Zeitraum auf heute–heute und zeigt die Grafik sofort an — wie in der Statistik
   * (Specs/Grafiken.md, FR-1a). Auch ein zweiter Klick lädt: Für den laufenden Tag kommen laufend
   * Messwerte dazu.
   *
   * <p>Über {@link toIsoDate} statt {@code toISOString()}: Letzteres liefert das UTC-Datum, und
   * kurz nach Mitternacht stünde dann der Vortag im Feld.
   */
  onHeute(): void {
    const heute = toIsoDate(new Date());
    this.dateFrom = heute;
    this.dateTo = heute;
    this.ladeUndZeichne();
  }

  /**
   * Blättert den Zeitraum um seine eigene Länge und lädt sofort — dieselbe Regel wie in der
   * Statistik (`blaettereZeitraum`, Specs/Statistik.md, FR-4).
   */
  onBlaettern(richtung: 1 | -1): void {
    if (!this.kannBlaettern) {
      return;
    }
    const neu = blaettereZeitraum(this.dateFrom, this.dateTo, richtung);
    this.dateFrom = neu.von;
    this.dateTo = neu.bis;
    this.ladeUndZeichne();
  }

  /**
   * Blättern nur mit gültigem Zeitraum, einer Auswahl und nicht während des Ladens.
   * Ohne Auswahl liefe das sofortige Laden nur in die Fehlermeldung.
   */
  get kannBlaettern(): boolean {
    return !this.loading && this.hatAuswahl
      && !!this.dateFrom && !!this.dateTo && this.dateFrom <= this.dateTo;
  }

  /** „Anzeigen": ein Diagramm je gewählter Einheit und je gewähltem Messpunkt. */
  onSubmit(): void {
    this.modus = 'einzeln';
    this.ladeUndZeichne();
  }

  /**
   * „Vergleich": alle gewählten Einheiten in **einem** Diagramm; die einzelnen Diagramme
   * verschwinden (Specs/Grafiken.md, FR-9).
   */
  onVergleich(): void {
    if (!this.kannVergleichen) {
      return;
    }
    this.modus = 'vergleich';
    this.ladeUndZeichne();
  }

  /**
   * Checkbox „Einspeisetarif" (Specs/Grafiken.md, FR-10). Stehen schon Diagramme, werden sie neu
   * geladen und gezeichnet - mit bzw. ohne Preisreihe. Ohne Diagramme merkt sich die Maske nur
   * die Wahl; sie gilt beim nächsten Laden.
   */
  onEinspeisetarifToggle(): void {
    this.mitEinspeisetarif = !this.mitEinspeisetarif;
    if (this.charts.length > 0) {
      this.ladeUndZeichne();
    }
  }

  /**
   * Checkbox „Balken" (Specs/Grafiken.md, FR-12). Stehen schon Diagramme, werden sie aus den
   * geladenen Messwerten neu gezeichnet - **ohne** Server-Aufruf. Diagramme, die die gestaffelte
   * Zeichenkette noch nicht erreicht hat, zeichnet sie selbst in der neuen Darstellung.
   */
  onBalkenToggle(): void {
    this.balken = !this.balken;
    this.charts.forEach(chartData => chartData.instanz?.setOption(this.optionenFuer(chartData, this.geladen), true));
  }

  /** Lädt die Messwerte der Auswahl und zeichnet sie in der Ansicht von {@link modus}. */
  private ladeUndZeichne(): void {
    if (!this.dateFrom || !this.dateTo || !this.hatAuswahl) {
      this.showMessage(this.translationService.translate('BITTE_ALLE_FELDER_AUSFUELLEN'), 'error');
      return;
    }

    if (this.dateFrom > this.dateTo) {
      this.showMessage(this.translationService.translate('START_DATUM_MUSS_VOR_END_DATUM_LIEGEN'), 'error');
      return;
    }

    this.loading = true;
    // Die stehenden Diagramme bleiben, bis die Antwort da ist: Wuerden sie hier schon entfernt,
    // fiele die Seite fuer die Dauer des Abrufs zusammen und spraenge danach wieder auf - mit
    // mehreren Diagrammen verlor der Benutzer beim Blaettern jedes Mal seine Stelle.

    // Auswahl festhalten: Sie kann sich aendern, waehrend die Antwort unterwegs ist.
    const einheiten = this.zuLadendeEinheiten();
    const einzelne = [...this.selectedEinheiten];
    const gruppen = [...this.selectedGruppen];
    // Ein Vergleich mit weniger als zwei Einheiten ist keiner: Wurde die Auswahl seit dem Klick
    // auf "Vergleich" verkleinert und dann geblaettert, geht es zurueck zu den einzelnen
    // Diagrammen - sonst stuende dort "Vergleich: 1 Einheiten" mit einer einzigen Einheit.
    if (this.modus === 'vergleich' && einheiten.length < 2) {
      this.modus = 'einzeln';
    }
    const modus = this.modus;
    const stufe = balkenStufe(this.dateFrom, this.dateTo);
    const von = isoZuDatum(this.dateFrom);
    const bis = isoZuDatum(this.dateTo);
    // Bis zum Ende des letzten Tages: `bis` ist eingeschlossen.
    const zeitraum = von && bis
      ? { von, bis: new Date(bis.getFullYear(), bis.getMonth(), bis.getDate(), 23, 59) } : undefined;
    const requests = einheiten.map(e =>
      this.messwerteService.getMesswerteByEinheit(e.id!, this.dateFrom, this.dateTo)
    );

    // Der Einspeisetarif ist Beiwerk: Scheitert sein Abruf, erscheinen die Messwerte trotzdem -
    // ohne Preisreihe und mit der Meldung, warum sie fehlt.
    // Auch das Flag gehoert zur Wache: Wird es abgeschaltet, waehrend das Haekchen sitzt,
    // verschwindet die Checkbox - das Haekchen liesse sich nicht mehr entfernen und jedes Laden
    // liefe in ein 403.
    const mitPreis = this.mitEinspeisetarif && this.darfEinspeisetarif
      && this.featureFlagService.isEnabled('PREISZEITREIHE');
    let preisFehler: string | null = null;
    const preise$ = mitPreis
      ? this.preiszeitreiheService.getPunkte(this.dateFrom, this.dateTo).pipe(
        catchError(error => {
          // Das Backend antwortet mit einem Key ({ error }, z.B. FEATURE_FLAG_DEAKTIVIERT) oder
          // im Klartext (z.B. bei einer Spanne ueber 366 Tage). Ein Key wird uebersetzt, Klartext
          // kommt aus translate() unveraendert zurueck.
          preisFehler = this.translationService.translate(error?.error?.error
            || (typeof error?.error === 'string' && error.error)
            || 'PREISE_ABRUF_FEHLGESCHLAGEN');
          return of<PreiszeitreihePunkt[]>([]);
        }))
      : of<PreiszeitreihePunkt[]>([]);

    forkJoin({ messwerte: forkJoin(requests), preise: preise$ }).subscribe({
      next: ({ messwerte: results, preise }) => {
        this.preise = preise ?? [];
        let totalDataPoints = 0;
        const datenJeEinheit = new Map<number, MesswertData[]>();

        results.forEach((data, index) => {
          totalDataPoints += data.length;
          datenJeEinheit.set(einheiten[index].id!, data);
        });
        this.geladen = datenJeEinheit;
        this.stufe = stufe;
        this.zeitraum = zeitraum;

        // Erst jetzt die alten Instanzen freigeben. Die Panels selbst bleiben, wo der Schluessel
        // derselbe ist (`track chartData.schluessel`) - samt ihrer vom Benutzer gezogenen Hoehe.
        this.gebeDiagrammeFrei();
        // Vergleich: EIN Diagramm mit allen geladenen Einheiten. Sonst erst je Einheit ein
        // Diagramm, danach je Messpunkt eines - dieselbe Reihenfolge wie in der Auswahl.
        this.charts = modus === 'vergleich'
          ? [{ schluessel: 'vergleich', einheiten, vergleich: true, instanz: null }]
          : [
            ...einzelne.map(e => ({ schluessel: `${e.id}`, einheiten: [e], instanz: null })),
            ...gruppen.map((g, index) => ({
              schluessel: `messpunkt-${index}`, einheiten: g.einheiten, messpunkt: g.messpunkt, instanz: null
            }))
          ];

        this.cdr.detectChanges();
        void this.createChartsSequentially(datenJeEinheit);
        // Gezaehlt werden die geladenen Einheiten, nicht die Diagramme: Ein Messpunkt-Diagramm
        // laedt keine eigenen Daten.
        if (preisFehler) {
          this.showMessage(preisFehler, 'error');
        } else if (mitPreis && this.preise.length === 0) {
          // Verlangt, aber nichts da: sagen statt ein Diagramm ohne die erwartete Linie zu zeigen.
          this.showMessage(this.translationService.translate('KEINE_PREISE_VORHANDEN'), 'warning');
        } else {
          this.showMessage(`${totalDataPoints} ${this.translationService.translate('DATENPUNKTE_FUER')} ${einheiten.length} ${this.translationService.translate('EINHEITEN_GELADEN')}`, 'success');
        }
        this.loading = false;
      },
      error: (error) => {
        this.showMessage(fehlerMitBackendMeldung(this.translationService.translate('FEHLER_BEIM_LADEN_DER_DATEN'),
          error, meldung => this.translationService.translate(meldung)), 'error');
        // Die alten Diagramme zeigten einen anderen Zeitraum als die Datumsfelder.
        this.gebeDiagrammeFrei();
        this.charts = [];
        this.loading = false;
      }
    });
  }

  /**
   * Lädt die Bibliothek **einmal** und zeichnet die Diagramme danach nacheinander.
   *
   * <p>Die Staffelung (100 ms, dann 50 ms je weiteres) stammt aus der Zeit vor ECharts und **bleibt**,
   * begruendet durch eine Messung mit „Alle auswaehlen" (16 Einheiten, 113'568 Datenpunkte):
   * Mit ECharts sind alle Diagramme nach 1'817 ms bemalt, davon sind 850 ms diese Staffelung — die
   * Zeichenzeit selbst liegt bei rund 60 ms je Diagramm. Alle 16 unmittelbar hintereinander zu
   * zeichnen hiesse, den Haupt-Thread rund eine Sekunde am Stueck zu blockieren. Gestaffelt
   * beantwortet die Maske einen Klick in 64 ms (vorher: 739 ms bei 9'078 ms Gesamtzeit).
   * Die Kette kostet also weniger als das, was sie staffelt.
   *
   * <p>Der Fehlschlag des Nachladens wird **einmal** gemeldet, nicht je Einheit: Bei „Alle
   * auswählen" stünden sonst zehn identische Meldungen.
   */
  private async createChartsSequentially(datenJeEinheit: Map<number, MesswertData[]>): Promise<void> {
    if (!await this.ladeBibliothek()) {
      return;
    }

    // Nur die juengste Kette zeichnet. Seit die Diagramme waehrend des Ladens stehen bleiben, kann
    // die Antwort des naechsten Ladens eintreffen, waehrend diese Kette noch laeuft - sie zeichnete
    // sonst mit ihren alten Messwerten in die neuen Panels.
    const lauf = ++this.zeichenLauf;
    let index = 0;
    const createNext = () => {
      if (lauf !== this.zeichenLauf || index >= this.charts.length) return;
      this.createChart(this.charts[index], datenJeEinheit);
      index++;
      if (index < this.charts.length) setTimeout(createNext, 50);
    };
    setTimeout(createNext, 100);
  }

  /** Lädt `echarts` beim ersten Zeichnen nach. `false`, wenn das misslingt. */
  private async ladeBibliothek(): Promise<boolean> {
    if (this.echarts) {
      return true;
    }
    if (this.bibliothekFehlt) {
      return false;
    }
    this.bibliothekLaedt = true;
    this.cdr.detectChanges();
    const geladen = await this.lade();
    this.bibliothekLaedt = false;
    if (!geladen) {
      this.bibliothekFehlt = true;
      this.showMessage(this.translationService.translate('DIAGRAMM_NICHT_LADBAR'), 'error');
      this.cdr.detectChanges();
      return false;
    }
    this.echarts = geladen;
    this.cdr.detectChanges();
    return true;
  }

  /**
   * Zeichnet ein Diagramm in seinen Behälter — für eine Einheit oder für einen Messpunkt.
   *
   * <p>Die Optionen sind mit Absicht denen der Preiszeitreihe nachgebaut — zwei Diagramme, die
   * gleich aussehen und gleich gebaut sind, sind zusammen billiger zu pflegen als zwei eigene Welten.
   */
  private createChart(chartData: ChartData, datenJeEinheit: Map<number, MesswertData[]>): void {
    const behaelter = document.getElementById(`chart-${chartData.schluessel}`);
    if (!behaelter || !this.echarts) {
      return;
    }

    const instanz = this.echarts.init(behaelter);
    chartData.instanz = instanz;

    // Ersetzt die frühere manuelle Canvas-Berechnung samt `responsive: false` (und dem Kommentar
    // "WICHTIG! Funktioniert mit true nicht."): ECharts misst selbst, sobald wir es anstossen.
    // Ein Beobachter je Behaelter: Ein frueherer unter demselben Schluessel bliebe sonst haengen,
    // denn freigegeben wird nur, was in der Map steht.
    this.observers.get(chartData.schluessel)?.disconnect();
    const observer = new ResizeObserver(() => instanz.resize());
    observer.observe(behaelter);
    this.observers.set(chartData.schluessel, observer);

    instanz.setOption(this.optionenFuer(chartData, datenJeEinheit), true);
  }

  /** Die Optionen eines Diagramms in der gewählten Darstellung (Linien oder Balken, FR-12). */
  private optionenFuer(chartData: ChartData, datenJeEinheit: Map<number, MesswertData[]>): Record<string, unknown> {
    const daten = (einheit: Einheit) => datenJeEinheit.get(einheit.id!) ?? [];
    const stufe = this.balken ? this.stufe : undefined;
    // Messpunkt und Vergleich zeichnen eine Reihe je Einheit; nur der Vergleich ergaenzt den
    // gedeckten Verbrauch und den Ueberschuss als Flaechen (FR-9.3).
    return chartData.messpunkt || chartData.vergleich
      ? this.optionenMesspunkt(
        chartData.einheiten.map(einheit => ({ einheit, daten: daten(einheit) })), this.preise,
        !!chartData.vergleich, stufe)
      : this.optionen(daten(chartData.einheiten[0]), this.preise,
        chartData.einheiten[0].typ === EinheitTyp.PRODUCER, stufe);
  }

  /**
   * Diagramm-Optionen für eine Einheit.
   *
   * <p><b>Stufenlinie</b> (`step: 'end'`): Ein Messwert gilt für die **ganze** Viertelstunde. Die
   * frühere geglättete Linie (`tension: 0.1`) behauptete einen stetigen Verlauf zwischen den
   * Intervallen, den es nicht gibt.
   *
   * <p><b>Zwei Flächen übereinander</b> (FR-2): das Total und darüber, in der zweiten Farbe, der
   * ZEV-Anteil — der Teil, den die eigene Produktion deckt. Beide haben dasselbe Vorzeichen, der
   * ZEV-Anteil liegt also **innerhalb** des Totals; was vom Total sichtbar bleibt, kommt aus dem
   * Netz. Die ZEV-Fläche ist dichter, damit sie das Total darunter überdeckt.
   *
   * <p>Bei einem **Produzenten** (`produzent`) sind beide Reihen und ihre Summen gespiegelt: Die
   * Produktion ist negativ gespeichert, steht aber in jedem Diagramm über der Nulllinie.
   */
  private optionen(data: MesswertData[], preise: PreiszeitreihePunkt[] = [],
                   produzent = false, stufe?: BalkenStufe): Record<string, unknown> {
    const farben = chartFarben();
    const kwh = this.translationService.translate('KWH');

    if (stufe) {
      // Balken (FR-12): dieselben zwei Reihen, je Zeitabschnitt summiert. Der ZEV-Balken liegt
      // AUF dem des Totals (`barGap: '-100%'`) wie die ZEV-Flaeche auf der des Totals - was vom
      // blassen Total sichtbar bleibt, kommt aus dem Netz.
      return this.diagrammOptionen([
        this.balkenReihe(this.legende('TOTAL', this.summe(data, 'total', produzent), kwh),
          this.balkenWerte(data, 'total', stufe, produzent), produzent ? farben.solar : farben.primaer, BALKEN_TOTAL),
        { ...this.balkenReihe(this.legende('ZEV', this.summe(data, 'zev', produzent), kwh),
          this.balkenWerte(data, 'zev', stufe, produzent), farben.sekundaer), barGap: '-100%' }
      ], farben, kwh, preise, stufe);
    }

    return this.diagrammOptionen([
      // Die Produktion ist in jedem Diagramm gelb (FR-4); ihr ZEV-Anteil bleibt in der Sekundaerfarbe.
      // Und sie steht positiv (FR-2): Total und ZEV-Anteil eines Produzenten werden gespiegelt.
      this.reihe(this.legende('TOTAL', this.summe(data, 'total', produzent), kwh),
        this.zeitreihe(data, 'total', produzent), produzent ? farben.solar : farben.primaer, FLAECHE_TOTAL),
      this.reihe(this.legende('ZEV', this.summe(data, 'zev', produzent), kwh),
        this.zeitreihe(data, 'zev', produzent), farben.sekundaer, FLAECHE_ZEV)
    ], farben, kwh, preise);
  }

  /**
   * Diagramm-Optionen für mehrere Einheiten in einem Diagramm — einen Messpunkt (Specs/Grafiken.md,
   * FR-8) oder den Vergleich aller gewählten Einheiten (FR-9): **eine Reihe je Einheit**, jeweils
   * ihr `total` — im gespeicherten Vorzeichen, ausser bei Produzenten.
   *
   * <p>Die Reihen der **Produzenten** werden gespiegelt, damit die Produktion über der Nulllinie
   * neben dem Verbrauch steht (FR-2). Im Vergleich (`vergleich`) bekommt dazu jeder
   * **Konsument** mit ZEV-Anteil eine Fläche in seiner Farbe: den Teil seines Verbrauchs, den die
   * eigene Produktion deckt. Die Flächen stehen **nach** allen Linien, damit die Reihenfolge der
   * Einheiten und ihre Farben bleiben. Stehen genau ein Konsument und ein Produzent im Vergleich,
   * folgt das Band des Überschusses ({@link ueberschuss}).
   *
   * <p>Bei Bezug und Rücklieferung ergibt das gespeicherte Vorzeichen von selbst das gewünschte
   * Bild: Der Bezug ist positiv, die Rücklieferung negativ gespeichert — die eine Linie liegt über,
   * die andere unter der Nulllinie. Gespiegelt werden **nur Produzenten** — alle übrigen Typen bleiben,
   * wie sie gespeichert sind.
   *
   * <p>Im Messpunkt-Diagramm gibt es keine ZEV-Reihe: Für Bezug und Rücklieferung ist `zev` 0.
   *
   * <p>Die Farben vergibt {@link reihenfarben}: Produzenten gelb, alle übrigen der Reihe nach aus
   * der Reihenpalette.
   */
  private optionenMesspunkt(reihen: { einheit: Einheit; daten: MesswertData[] }[],
                            preise: PreiszeitreihePunkt[] = [],
                            vergleich = false, stufe?: BalkenStufe): Record<string, unknown> {
    const farben = chartFarben();
    const reihenfarben = this.reihenfarben(reihen.map(reihe => reihe.einheit), farben);
    const kwh = this.translationService.translate('KWH');

    if (stufe) {
      // Balken (FR-12): je Einheit ein Balken je Zeitabschnitt, nebeneinander. Gedeckter Verbrauch
      // und Ueberschuss-Band des Vergleichs entfallen - sie sind Flaechen zwischen Linien.
      return this.diagrammOptionen(reihen.map(({ einheit, daten }, index) => {
        const spiegeln = einheit.typ === EinheitTyp.PRODUCER;
        return this.balkenReihe(this.legendeText(einheit.name, this.summe(daten, 'total', spiegeln), kwh),
          this.balkenWerte(daten, 'total', stufe, spiegeln), reihenfarben[index]);
      }), farben, kwh, preise, stufe);
    }

    const linien = reihen.map(({ einheit, daten }, index) => {
      // Die Produktion steht ueber der Nulllinie (FR-2), neben Verbrauch und Bezug: Gespeichert
      // ist sie negativ, und unter der Nulllinie liesse sie sich mit den uebrigen Kurven nicht
      // vergleichen. Reihe UND Summe drehen, sonst widerspraeche die Legende dem Bild.
      const spiegeln = einheit.typ === EinheitTyp.PRODUCER;
      return this.reihe(this.legendeText(einheit.name, this.summe(daten, 'total', spiegeln), kwh),
        this.zeitreihe(daten, 'total', spiegeln), reihenfarben[index]);
    });
    return this.diagrammOptionen(
      vergleich
        ? [...linien, ...this.gedeckteFlaechen(reihen, reihenfarben, kwh), ...this.ueberschuss(reihen, reihenfarben, kwh)]
        : linien,
      farben, kwh, preise);
  }

  /**
   * Der Solarstrom-Überschuss im Vergleich (Specs/Grafiken.md, FR-9.3): das Band zwischen der Linie
   * des Konsumenten und der des Produzenten, wo die Produktion höher ist — im Gelb des Produzenten.
   *
   * Nur bei **genau einem** Konsumenten und **genau einem** Produzenten: Mit mehreren gäbe es kein
   * eindeutiges "Dazwischen". Und nur, wenn im Zeitraum überhaupt ein Überschuss vorkommt — ein
   * leerer Eintrag füllte bloss die Legende.
   *
   * ECharts füllt Flächen nur bis zur Nulllinie oder bis zur Reihe darunter im selben Stapel.
   * Deshalb zwei Reihen: eine **unsichtbare Hilfsreihe** mit dem Verbrauch und darauf gestapelt
   * der Überschuss (`max(Produktion − Verbrauch, 0)`). Beide haben dieselben Zeitpunkte, denn
   * ECharts stapelt auf einer Zeitachse nach Position. Und beide tragen **kein** `sampling`: Das
   * Band zeigt jede Viertelstunde, wie sie gemessen ist. Bei sehr weitem Zeitraum sind die Linien
   * der Einheiten ausgedünnt, das Band nicht — es kann dann stellenweise leicht neben ihnen liegen.
   *
   * Fehlt in einem Intervall einer der beiden Messwerte, gibt es dort keinen Überschuss: 0 mit
   * {@link PUNKT_LUECKE}, der Tooltip nennt den Strich.
   */
  private ueberschuss(reihen: { einheit: Einheit; daten: MesswertData[] }[],
                      reihenfarben: (string | undefined)[], kwh: string): Record<string, unknown>[] {
    const konsumenten = reihen.filter(reihe => reihe.einheit.typ === EinheitTyp.CONSUMER);
    const produzenten = reihen.filter(reihe => reihe.einheit.typ === EinheitTyp.PRODUCER);
    if (konsumenten.length !== 1 || produzenten.length !== 1) {
      return [];
    }
    const verbrauch = new Map(konsumenten[0].daten.map(d => [new Date(d.zeit).getTime(), d.total ?? 0]));
    const basis: number[][] = [];
    const band: number[][] = [];
    let summe = 0;
    for (const [zeit, produktion, kennzeichen] of this.zeitreihe(produzenten[0].daten, 'total', true)) {
      const verbraucht = verbrauch.get(zeit);
      const mehr = kennzeichen === PUNKT_LUECKE || verbraucht === undefined
        ? null : Math.max(produktion - verbraucht, 0);
      summe += mehr ?? 0;
      basis.push([zeit, verbraucht ?? 0]);
      band.push(mehr === null ? [zeit, 0, PUNKT_LUECKE] : [zeit, mehr]);
    }
    if (summe === 0) {
      return [];
    }
    const name = this.legende('STEUERUNG_UEBERSCHUSS', summe, kwh);
    return [
      {
        ...this.reihe('', basis, undefined, undefined, 0),
        id: UEBERSCHUSS_BASIS_ID, stack: UEBERSCHUSS_STAPEL, sampling: undefined, silent: true
      },
      // Ohne Rand (Breite 0): Das Band liegt zwischen den Linien der beiden Einheiten.
      // `stackStrategy: 'all'`: immer auf die Hilfsreihe setzen - der Standard (`samesign`)
      // liesse einen negativen Verbrauch aus und zoege das Band dort bis zur Nulllinie.
      {
        ...this.reihe(name, band, reihenfarben[reihen.indexOf(produzenten[0])], FLAECHE_UEBERSCHUSS, 0),
        stack: UEBERSCHUSS_STAPEL, stackStrategy: 'all', sampling: undefined
      }
    ];
  }

  /**
   * Der gedeckte Verbrauch im Vergleich (Specs/Grafiken.md, FR-9.3): je Konsument eine Fläche mit
   * seinem ZEV-Anteil, in der Farbe seiner Linie. Die Linie zeigt den ganzen Verbrauch — gefüllt
   * ist, was die eigene Produktion deckt.
   *
   * Nur Konsumenten: Der ZEV-Anteil des Produzenten ist dieselbe Energie noch einmal. Und nur mit
   * einem Anteil im Zeitraum — eine leere Fläche je Einheit füllte bloss die Legende.
   */
  private gedeckteFlaechen(reihen: { einheit: Einheit; daten: MesswertData[] }[],
                           reihenfarben: (string | undefined)[], kwh: string): Record<string, unknown>[] {
    const zev = this.translationService.translate('ZEV');
    return reihen
      .map(({ einheit, daten }, index) => ({ einheit, daten, farbe: reihenfarben[index] }))
      .filter(({ einheit, daten }) => einheit.typ === EinheitTyp.CONSUMER && daten.some(d => (d.zev ?? 0) !== 0))
      // Rand duenner als die Linie der Einheit: Die Flaeche traegt die Aussage, nicht ihr Rand.
      .map(({ einheit, daten, farbe }) => this.reihe(
        this.legendeText(`${einheit.name} – ${zev}`, this.summe(daten, 'zev'), kwh),
        this.zeitreihe(daten, 'zev'), farbe, FLAECHE_GEDECKT, 1));
  }

  /**
   * Die Farbe je Einheit in einem Diagramm mit einer Reihe je Einheit (Specs/Grafiken.md, FR-4).
   *
   * **Produzenten sind immer gelb** — Gelb heisst in jedem Diagramm Produktion. Mehrere
   * Produzenten bekommen der Reihe nach die Gelbtöne aus `solarReihen`; sind es mehr als Töne,
   * beginnt die Vergabe wieder beim ersten (lieber zweimal derselbe Gelbton als eine Farbe, die
   * nicht nach Produktion aussieht).
   *
   * Alle
   * übrigen Einheiten bekommen der Reihe nach die Reihenpalette; sie enthält kein Gelb. Ist sie
   * erschöpft, bleibt die Farbe offen (`undefined`) und ECharts nimmt seine eigene Palette —
   * unterscheidbar, statt eine Farbe zweimal zu vergeben. Jene Palette kennt allerdings auch
   * Gelbtöne: Die Zusage "kein Gelb für andere" gilt für die Token-Farben, nicht darüber hinaus.
   */
  private reihenfarben(einheiten: Einheit[], farben: ChartFarben): (string | undefined)[] {
    let naechste = 0;
    let naechsterGelbton = 0;
    return einheiten.map(einheit => einheit.typ === EinheitTyp.PRODUCER
      ? farben.solarReihen[naechsterGelbton++ % farben.solarReihen.length]
      : farben.reihen[naechste++]);
  }

  /**
   * Dreht das Vorzeichen; eine 0 bleibt 0 statt `-0`. Angezeigt sähen beide gleich aus, `-0`
   * unterscheidet sich aber in `Object.is`/`toEqual` von `0`.
   */
  private gespiegelt(wert: number): number {
    return wert === 0 ? 0 : -wert;
  }

  /**
   * `total` oder `zev` als Zeitreihe `[Zeitpunkt, Wert]` (gefüllte Lücken zusätzlich mit
   * Kennzeichen), im gespeicherten Vorzeichen — mit `spiegeln` (Produzenten, FR-2) im
   * umgekehrten. `zev` ist der Teil des Totals, den die eigene Produktion deckt.
   *
   * Fehlende Viertelstunden **zwischen** zwei Messwerten werden mit 0 gefüllt (Specs/Grafiken.md,
   * FR-2): Die Stufenlinie zöge sonst den letzten Wert über die ganze Lücke — eine Energie, die
   * nie gemessen wurde. Gefüllt wird jedes Intervall, nicht nur das erste, damit der Tooltip an
   * jeder Stelle der Lücke etwas nennt. Die Punkte tragen {@link PUNKT_LUECKE}: Der Tooltip
   * schreibt dort {@link KEIN_WERT} statt `0.000 kWh`, damit eine Lücke nicht wie eine gemessene
   * Null aussieht. Vor dem ersten und nach dem letzten Messwert bleibt die
   * Reihe leer: Dort ist nichts gemessen worden, auch keine 0 (z.B. der Rest des heutigen Tages).
   *
   * Erwartet die Messwerte aufsteigend nach Zeit, wie das Backend sie liefert.
   *
   * Weitergezählt wird in **Ortszeit** ({@link naechstesIntervall}), nicht in Millisekunden: Die
   * Zeitstempel sind zonenlose Ortszeit, und in der Nacht der Umstellung auf Winterzeit liegen
   * zwischen 02:45 und 03:00 fünfundsiebzig Minuten — eine lückenlose Reihe bekäme sonst eine
   * Stunde lang erfundene Nullen.
   */
  private zeitreihe(data: MesswertData[], feld: 'total' | 'zev', spiegeln = false): number[][] {
    const punkte: number[][] = [];
    for (const d of data) {
      const zeit = new Date(d.zeit).getTime();
      if (punkte.length > 0) {
        for (let luecke = this.naechstesIntervall(punkte[punkte.length - 1][0]); luecke < zeit;
             luecke = this.naechstesIntervall(luecke)) {
          punkte.push([luecke, 0, PUNKT_LUECKE]);
        }
      }
      punkte.push([zeit, spiegeln ? this.gespiegelt(d[feld] ?? 0) : d[feld] ?? 0]);
    }
    return punkte;
  }

  /** Der Beginn der nächsten Viertelstunde auf der Uhr (Ortszeit) — siehe {@link zeitreihe}. */
  private naechstesIntervall(zeit: number): number {
    const naechste = new Date(zeit);
    naechste.setMinutes(naechste.getMinutes() + INTERVALL_MS / 60_000);
    return naechste.getTime();
  }

  /**
   * Summe der Messwerte — `null`, wenn es keine gibt: Die Legende nennt dann {@link KEIN_WERT}
   * statt 0. Mit `spiegeln` im umgekehrten Vorzeichen, passend zur gespiegelten Reihe.
   */
  private summe(data: MesswertData[], feld: 'total' | 'zev', spiegeln = false): number | null {
    if (data.length === 0) {
      return null;
    }
    const summe = data.reduce((zwischensumme, d) => zwischensumme + (d[feld] ?? 0), 0);
    return spiegeln ? this.gespiegelt(summe) : summe;
  }

  /** Was beide Diagrammarten teilen: Achsen, Tooltip, Legende, Zoom — nur die Reihen unterscheiden sich. */
  private diagrammOptionen(reihen: Record<string, unknown>[], farben: ChartFarben, kwh: string,
                           preise: PreiszeitreihePunkt[] = [], stufe?: BalkenStufe): Record<string, unknown> {
    const zeigtPreis = preise.length > 0;
    // Balken (FR-12.2): Jede Reihe bekommt fuer JEDEN Abschnitt des Zeitraums einen Punkt - leere
    // Platzhalter, wo sie keinen Messwert hat. ECharts leitet die Breite eines Balkens aus dem
    // kleinsten Abstand zwischen zwei Punkten ab: Mit einem einzigen Monat im Jahr war der Balken
    // breiter als sein Monat, und die Achse schrumpfte auf die halbe Breite.
    const raster = stufe ? this.balkenRaster(reihen, stufe) : undefined;
    const series: Record<string, unknown>[] = raster
      ? reihen.map(reihe => ({ ...reihe, data: this.aufRaster(reihe['data'] as number[][], raster) }))
      : reihen;
    const energieAchse = {
      ...this.wertAchse(kwh, farben),
      splitLine: { lineStyle: { color: farben.gitter } }
    };
    const alleReihen = zeigtPreis ? [...series, this.preisReihe(preise, farben)] : series;
    return {
      animation: false,
      // top 55: Die Legende steht oben ueber die ganze Breite, sobald sie blaettert (Vergleich mit
      // vielen Einheiten, schmale Anzeige). Mit 40 lag sie auf dem Achsentitel "kWh".
      // Mit Preisreihe braucht die zweite Achse rechts Platz fuer ihre Beschriftung.
      grid: { left: 70, right: zeigtPreis ? 70 : 20, top: 55, bottom: 70 },
      // `scroll`: Die Legende bleibt einzeilig und blaettert, wenn sie nicht passt. Beim
      // Messpunkt-Diagramm stehen die Namen der Einheiten darin; auf schmalen Anzeigen brach sie
      // sonst auf zwei Zeilen um und lag ueber dem Achsentitel und der Zeichenflaeche.
      // Eine Flaeche traegt ein gefuelltes Rechteck statt des Liniensymbols (FR-2): Im Vergleich
      // haben Linie und gedeckter Verbrauch einer Einheit dieselbe Farbe und waeren sonst in der
      // Legende nicht zu unterscheiden. Mit `data` zeigt ECharts nur, was darin steht - also alle
      // ausser der Hilfsreihe unter dem Ueberschuss-Band: Sie ist keine Reihe fuer den Benutzer.
      legend: {
        type: 'scroll',
        top: 0,
        textStyle: { color: farben.text },
        data: alleReihen.filter(reihe => reihe['id'] !== UEBERSCHUSS_BASIS_ID).map(reihe => reihe['areaStyle'] ? { name: reihe['name'], icon: 'roundRect' } : reihe['name'])
      },
      tooltip: {
        trigger: 'axis',
        formatter: (alle: { seriesName: string; seriesId?: string; value: number[] }[]) => {
          // Der Abschlusspunkt (siehe mitAbschluss) ist kein Messwert und hat keinen Tooltip.
          // Die Hilfsreihe unter dem Ueberschuss-Band wiederholte nur den Verbrauch.
          const params = alle.filter(p => p.value[2] !== PUNKT_ABSCHLUSS && p.seriesId !== UEBERSCHUSS_BASIS_ID);
          if (params.length === 0) {
            return '';
          }
          const einheitKwh = escapeHtml(kwh);
          if (stufe) {
            // Balken (FR-12): Der Kopf nennt Stunde, Tag oder Monat, darunter die Summen ALLER
            // Balkenreihen dieses Abschnitts - nachgeschlagen in den Reihen, nicht aus `params`.
            // ECharts uebergibt nur die Reihen, deren naechster Punkt dem Zeiger am naechsten
            // liegt: Neben der Viertelstunden-Linie des Einspeisetarifs waere das fast nie ein
            // Balken, der nur einen Punkt in der Mitte seines Abschnitts hat.
            const beginn = abschnittBeginn(new Date(params[0].value[0]), stufe).getTime();
            const summen = series.map(reihe => {
              const punkt = (reihe['data'] as (number | null)[][]).find(p => p[3] === beginn);
              const name = escapeHtml(reihe['name'] as string);
              return punkt && punkt[1] !== null ? `${name}: ${formatSwissNumber(punkt[1], 3)} ${einheitKwh}` : `${name}: ${KEIN_WERT}`;
            });
            const preis = params.find(p => p.seriesId === EINSPEISETARIF_ID);
            return [balkenBeschriftung(beginn, stufe), ...summen,
              ...(preis ? [`${escapeHtml(preis.seriesName)}: ${formatPreis(preis.value[1])}`] : [])].join('<br>');
          }
          const kopf = formatSwissDateTime(new Date(params[0].value[0]));
          // Der Einspeisetarif ist ein Preis: fuenf Stellen wie in der Preiszeitreihe und ohne
          // die Einheit kWh - sie steht bei ihm im Namen (CHF/kWh).
          // Eine gefuellte Luecke ist kein Messwert: Strich statt "0.000 kWh" (FR-2).
          // ECharts fuegt das Ergebnis als HTML ein. Der Reihenname ist im Messpunkt-Diagramm und
          // im Vergleich der Name einer Einheit - ein Text aus der Datenbank, den ein Benutzer
          // eingibt. Unmaskiert liefe `<img src=x onerror=…>` als Skript (Stored XSS).
          const zeilen = params.map(p => {
            const name = escapeHtml(p.seriesName);
            if (p.seriesId === EINSPEISETARIF_ID) {
              return `${name}: ${formatPreis(p.value[1])}`;
            }
            return p.value[2] === PUNKT_LUECKE
              ? `${name}: ${KEIN_WERT}`
              : `${name}: ${formatSwissNumber(p.value[1], 3)} ${einheitKwh}`;
          });
          return [kopf, ...zeilen].join('<br>');
        }
      },
      // Kein Achsentitel: "Zeit" stand mitten im Zoom-Schieber darunter, und dass die Achse die
      // Zeit zeigt, sagen die Uhrzeiten an ihr ohnehin (Specs/Grafiken.md, FR-2).
      xAxis: {
        type: 'time',
        axisLine: { lineStyle: { color: farben.achse } },
        // hideOverlap: Bei schmaler Anzeige liefen die Uhrzeiten sonst ineinander.
        axisLabel: { color: farben.text, hideOverlap: true },
        ...(stufe && raster ? this.balkenZeitachse(raster, stufe, farben) : {})
      },
      // Ohne Preis EINE Achse wie bisher; mit Preis kommt rechts eine zweite fuer CHF/kWh dazu -
      // Energie und Preis haben keine gemeinsame Skala.
      yAxis: zeigtPreis ? [energieAchse, this.preisAchse(farben)] : energieAchse,
      dataZoom: [{ type: 'inside' }, { type: 'slider', bottom: 10 }],
      series: alleReihen
    };
  }

  /**
   * Zeitachse der Balkenansicht (Specs/Grafiken.md, FR-12.2): Sie reicht über den **geladenen
   * Zeitraum**, trägt unter jedem Abschnitt dessen Beschriftung (Stunde, Tag oder Monat) und an
   * jeder Grenze einen Teilstrich.
   *
   * Das eigene Raster von ECharts passte nicht zu den Balken: Unter zwei Monatsbalken standen
   * Tageszahlen, und die Achse endete am letzten Balken. Ist kein Zeitraum bekannt, reicht sie vom
   * ersten bis zum letzten Balken.
   */
  private balkenZeitachse({ mitten, grenzen }: { mitten: number[]; grenzen: number[] }, stufe: BalkenStufe,
                          farben: ChartFarben): Record<string, unknown> {
    return {
      min: grenzen[0],
      max: grenzen[grenzen.length - 1],
      axisLabel: {
        color: farben.text, hideOverlap: true, customValues: mitten,
        formatter: (zeit: number) => balkenAchsenText(zeit, stufe)
      },
      axisTick: { customValues: grenzen }
    };
  }

  /** Die Abschnitte des geladenen Zeitraums; ohne bekannten Zeitraum die vom ersten bis zum letzten Balken. */
  private balkenRaster(reihen: Record<string, unknown>[],
                       stufe: BalkenStufe): { mitten: number[]; grenzen: number[] } | undefined {
    const beginne = reihen.flatMap(reihe => (reihe['data'] as number[][]).map(punkt => punkt[3]));
    const zeitraum = this.zeitraum
      ?? (beginne.length > 0
        ? { von: new Date(Math.min(...beginne)), bis: new Date(Math.max(...beginne)) } : undefined);
    return zeitraum ? balkenAchse(stufe, zeitraum.von, zeitraum.bis) : undefined;
  }

  /**
   * Die Balken einer Reihe über alle Abschnitte des Rasters: wo sie keinen hat, ein Platzhalter
   * `[Mitte, null, 0, Beginn]` - er zeichnet nichts, und der Tooltip nennt dort {@link KEIN_WERT}.
   */
  private aufRaster(balken: number[][], raster: { mitten: number[]; grenzen: number[] }): (number | null)[][] {
    const jeBeginn = new Map(balken.map(punkt => [punkt[3], punkt]));
    return raster.mitten.map((mitte, index) => jeBeginn.get(raster.grenzen[index]) ?? [mitte, null, 0, raster.grenzen[index]]);
  }

  /** Was beide y-Achsen teilen: Titel, Farben und die Beschriftung im Schweizer Format. */
  private wertAchse(name: string, farben: ChartFarben): Record<string, unknown> {
    return {
      type: 'value',
      name,
      nameTextStyle: { color: farben.text },
      axisLine: { lineStyle: { color: farben.achse } },
      axisLabel: {
        color: farben.text,
        formatter: (wert: number) => formatSwissNumber(wert, 3)
      }
    };
  }

  /** Rechte Achse für den Einspeisetarif in CHF/kWh, ohne eigene Hilfslinien. */
  private preisAchse(farben: ChartFarben): Record<string, unknown> {
    return {
      ...this.wertAchse(this.translationService.translate('PREIS_CHF_KWH'), farben),
      position: 'right',
      // Die rechte Achsenlinie zeichnet ECharts nur auf Verlangen.
      axisLine: { show: true, lineStyle: { color: farben.achse } },
      // Zwei Gitter uebereinander waeren unlesbar - das Gitter gehoert der Energie.
      splitLine: { show: false }
    };
  }

  /**
   * Die Reihe des Einspeisetarifs (Specs/Grafiken.md, FR-10): Stufenlinie wie die Messwerte - ein
   * Preis gilt für die ganze Viertelstunde -, auf der rechten Achse.
   *
   * Gestrichelt und in neutralem Grau: Die Farben der Reihenpalette sind in einem Vergleich alle
   * vergeben, und der Preis ist keine Energie. Strich und Ton setzen ihn von jeder Messreihe ab.
   */
  private preisReihe(preise: PreiszeitreihePunkt[], farben: ChartFarben): Record<string, unknown> {
    return {
      id: EINSPEISETARIF_ID,
      name: this.translationService.translate('GRAFIK_EINSPEISETARIF_CHF_KWH'),
      type: 'line',
      step: 'end',
      showSymbol: false,
      connectNulls: false,
      sampling: 'lttb',
      yAxisIndex: 1,
      lineStyle: { color: farben.bandZwei, width: 1.5, type: 'dashed' },
      itemStyle: { color: farben.bandZwei },
      data: this.mitAbschluss(preisPunkte(preise))
    };
  }

  /**
   * Legendenname samt Summe, z.B. `Total (Σ 1'234.567 kWh)`.
   *
   * Der Name kommt aus dem `TranslationService` (die Keys `TOTAL` und `ZEV` sind vorhanden), die
   * Summe im Schweizer Format über `formatSwissNumber` — früher stand hier fester Text und
   * eine feste Rundung ohne Tausendertrennzeichen.
   */
  private legende(key: string, summe: number | null, kwh: string): string {
    return this.legendeText(this.translationService.translate(key), summe, kwh);
  }

  /**
   * Wie {@link legende}, aber mit fertigem Namen — beim Messpunkt-Diagramm ist das der Name der Einheit.
   * Ohne Summe (`null`, Reihe ohne Messwerte) steht {@link KEIN_WERT} ohne Einheit.
   */
  private legendeText(name: string, summe: number | null, kwh: string): string {
    return summe === null ? `${name} (Σ ${KEIN_WERT})` : `${name} (Σ ${formatSwissNumber(summe, 3)} ${kwh})`;
  }

  /**
   * Eine Datenreihe.
   *
   * `sampling: 'lttb'` ist der Standard jeder Reihe: Ein Quartal sind bis zu 8'832 Punkte je Reihe, und bei
   * „Alle auswählen" liegen mehrere Diagramme gleichzeitig auf der Seite. Bei kleinen Mengen ist die
   * Ausdünnung unschädlich, bei grossen ist sie der Unterschied zwischen flüssig und zäh.
   * Einzige Ausnahme sind die zwei Reihen des Überschuss-Bands, siehe {@link ueberschuss}.
   *
   * Mit `flaeche` (Deckkraft) ist der Raum zwischen Linie und Nulllinie gefüllt — bei einer
   * gestapelten Reihe bis zur Reihe darunter; ohne Angabe bleibt die Reihe eine reine Linie.
   */
  private reihe(name: string, daten: number[][], farbe?: string, flaeche?: number,
                linienbreite = 2): Record<string, unknown> {
    return {
      name,
      type: 'line',
      step: 'end',
      showSymbol: false,
      connectNulls: false,
      sampling: 'lttb',
      // Ohne Farbe (Token-Palette erschoepft, siehe reihenfarben) waehlt ECharts aus seiner Palette.
      lineStyle: farbe ? { color: farbe, width: linienbreite } : { width: linienbreite },
      ...(farbe ? { itemStyle: { color: farbe } } : {}),
      ...(flaeche === undefined ? {} : { areaStyle: { opacity: flaeche } }),
      data: this.mitAbschluss(daten)
    };
  }

  /**
   * Eine Balkenreihe (Specs/Grafiken.md, FR-12): ein Balken je Zeitabschnitt mit dessen Summe.
   *
   * Ohne `sampling` und ohne Abschlusspunkt: Es sind höchstens einige Dutzend Balken, und jeder
   * steht für sich. Mit `deckkraft` ist der Balken blass (Total unter dem ZEV-Balken).
   */
  private balkenReihe(name: string, daten: number[][], farbe?: string, deckkraft?: number): Record<string, unknown> {
    return {
      name,
      type: 'bar',
      barMaxWidth: BALKEN_MAX_BREITE,
      // Ohne Farbe (Token-Palette erschoepft, siehe reihenfarben) waehlt ECharts aus seiner Palette.
      itemStyle: { ...(farbe ? { color: farbe } : {}), ...(deckkraft === undefined ? {} : { opacity: deckkraft }) },
      data: daten
    };
  }

  /** `total` oder `zev` je Zeitabschnitt summiert — mit `spiegeln` (Produzenten, FR-2) im umgekehrten Vorzeichen. */
  private balkenWerte(data: MesswertData[], feld: 'total' | 'zev', stufe: BalkenStufe, spiegeln = false): number[][] {
    return balkenSummen(data, stufe, d => d[feld] ?? 0)
      .map(punkt => spiegeln ? [punkt[0], this.gespiegelt(punkt[1]), punkt[2], punkt[3]] : punkt);
  }

  /**
   * Hängt an eine Reihe den **Abschlusspunkt** an: das Ende des letzten Intervalls, mit dessen Wert.
   *
   * Eine Stufenlinie (`step: 'end'`) zeichnet jeden Wert als waagrechtes Stück bis zum **nächsten**
   * Punkt. Der letzte Punkt hat keinen nächsten: Seine Viertelstunde fehlte im Bild, und eine
   * Reihe mit einem einzigen Messwert zeichnete gar nichts — obwohl die Legende eine Summe
   * nannte. Belegt am 21.11.2026 an einer frisch angelegten Einheit mit genau einem Intervall.
   *
   * Der Punkt trägt als drittes Element {@link PUNKT_ABSCHLUSS}, damit der Tooltip ihn überspringt: Er ist kein
   * Messwert. In die Summe der Legende geht er nicht ein, sie wird aus den Messwerten gebildet.
   */
  private mitAbschluss(daten: number[][]): number[][] {
    if (daten.length === 0) {
      return daten;
    }
    const letzter = daten[daten.length - 1];
    return [...daten, [letzter[0] + INTERVALL_MS, letzter[1], PUNKT_ABSCHLUSS]];
  }

}
