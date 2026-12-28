package ch.nacht.service;

import ch.nacht.dto.NkBerechnungDTO;
import ch.nacht.dto.NkMieterAbrechnungDTO;
import ch.nacht.dto.NkMieterBasisDTO;
import ch.nacht.dto.NkPositionSummeDTO;
import ch.nacht.dto.NkZeileDTO;
import ch.nacht.entity.Mengeneinheit;
import ch.nacht.entity.NkAbrechnung;
import ch.nacht.entity.NkAkonto;
import ch.nacht.entity.NkPerson;
import ch.nacht.entity.NkPosition;
import ch.nacht.entity.NkPositionsart;
import ch.nacht.entity.NkVerbrauch;
import ch.nacht.entity.NkZusatz;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Tests der Rechenregeln aus {@code Specs/Nebenkosten/Abrechnung.md} (FR-2 bis FR-5).
 *
 * <p>Der Service ist rein — keine Mocks noetig, keine Datenbank. Genau deshalb liegt hier der
 * Schwerpunkt: Die zeitanteilige Umlage, die Zuschlagskaskade und die Rundung je Zeile sind die
 * Stellen, an denen ein Fehler Geld kostet und erst auf dem Beleg des Mieters auffiele.
 *
 * <p>Zwei Zahlenbeispiele der Spec sind woertlich uebernommen und dienen als Referenz:
 * <ul>
 *   <li>FR-2: 9 Wohnungen, 365 Tage, 900.00 CHF, eine Wohnung 90 Tage leer
 *       → Nenner 3285, voller Mieter 100.00, verteilt 875.34, nicht verteilt 24.66</li>
 *   <li>FR-4: Mietbeginn 15. Februar, Zeitraum 1.1.–30.6. eines Nicht-Schaltjahres → A = 4.50</li>
 * </ul>
 */
public class NkBerechnungServiceTest {

    /** Nicht-Schaltjahr — Voraussetzung beider Referenzbeispiele der Spec. */
    private static final LocalDate JAHR_VON = LocalDate.of(2025, 1, 1);
    private static final LocalDate JAHR_BIS = LocalDate.of(2025, 12, 31);

    private NkBerechnungService berechnungService;

    private NkMieterBasisDTO testMieter1;
    private NkMieterBasisDTO testMieter2;

    @BeforeEach
    void setUp() {
        berechnungService = new NkBerechnungService();

        testMieter1 = new NkMieterBasisDTO(1L, "Anna Achtsam", JAHR_VON, null, 1, new BigDecimal("150.00"));
        testMieter2 = new NkMieterBasisDTO(2L, "Bruno Bedacht", JAHR_VON, null, 1, new BigDecimal("200.00"));
    }

    // ==================== miettageImZeitraum ====================

    @Test
    void miettageImZeitraum_VollerZeitraum_ReturnsAlleTage() {
        assertEquals(365, berechnungService.miettageImZeitraum(testMieter1, JAHR_VON, JAHR_BIS));
    }

    @Test
    void miettageImZeitraum_OhneMietende_ZaehltBisZeitraumende() {
        // Fehlendes Mietende heisst "laeuft weiter", nicht "nie".
        NkMieterBasisDTO offen = mieter(3L, LocalDate.of(2025, 7, 1), null, 1);

        assertEquals(184, berechnungService.miettageImZeitraum(offen, JAHR_VON, JAHR_BIS));
    }

    @Test
    void miettageImZeitraum_AuszugZurMonatsmitte_ZaehltTaggenau() {
        // Akzeptanzkriterium: geprueft mit einem Mieter, der zur Monatsmitte auszieht.
        NkMieterBasisDTO auszug = mieter(3L, JAHR_VON, LocalDate.of(2025, 6, 15), 1);

        // Januar 31 + Februar 28 + Maerz 31 + April 30 + Mai 31 + 15 = 166
        assertEquals(166, berechnungService.miettageImZeitraum(auszug, JAHR_VON, JAHR_BIS));
    }

    @Test
    void miettageImZeitraum_MietbeginnVorZeitraum_ZaehltAbZeitraumbeginn() {
        NkMieterBasisDTO alt = mieter(3L, LocalDate.of(2020, 5, 1), null, 1);

        assertEquals(365, berechnungService.miettageImZeitraum(alt, JAHR_VON, JAHR_BIS));
    }

    @Test
    void miettageImZeitraum_AusserhalbDesZeitraums_ReturnsZero() {
        NkMieterBasisDTO frueher = mieter(3L, LocalDate.of(2020, 1, 1), LocalDate.of(2020, 12, 31), 1);

        assertEquals(0, berechnungService.miettageImZeitraum(frueher, JAHR_VON, JAHR_BIS));
    }

    // ==================== anzahlMonate (FR-4) ====================

    @Test
    void anzahlMonate_MietbeginnMitteFebruar_Returns4Punkt50() {
        // Referenzwert der Spec (FR-4): Januar 0, Februar 14/28 = 0.50, Maerz bis Juni je 1.00.
        NkMieterBasisDTO neu = mieter(3L, LocalDate.of(2025, 2, 15), null, 1);

        BigDecimal result = berechnungService.anzahlMonate(
                neu, LocalDate.of(2025, 1, 1), LocalDate.of(2025, 6, 30));

        assertEquals(new BigDecimal("4.50"), result);
    }

    @Test
    void anzahlMonate_GanzesJahr_Returns12() {
        assertEquals(new BigDecimal("12.00"),
                berechnungService.anzahlMonate(testMieter1, JAHR_VON, JAHR_BIS));
    }

    @Test
    void anzahlMonate_AngebrochenerMonat_ZaehltAnteiligNichtVoll() {
        // Ein einzelner Tag im Januar ist 1/31, nicht ein ganzer Monat.
        NkMieterBasisDTO einTag = mieter(3L, LocalDate.of(2025, 1, 31), LocalDate.of(2025, 1, 31), 1);

        assertEquals(new BigDecimal("0.03"),
                berechnungService.anzahlMonate(einTag, JAHR_VON, JAHR_BIS));
    }

    @Test
    void anzahlMonate_AusserhalbDesZeitraums_ReturnsZero() {
        NkMieterBasisDTO frueher = mieter(3L, LocalDate.of(2020, 1, 1), LocalDate.of(2020, 12, 31), 1);

        assertEquals(new BigDecimal("0.00"),
                berechnungService.anzahlMonate(frueher, JAHR_VON, JAHR_BIS));
    }

    // ==================== Umlage (FR-2) ====================

    @Test
    void berechne_NeunWohnungenEineNeunzigTageLeer_EntsprichtDemBeispielDerSpec() {
        // Referenzbeispiel aus FR-2: 9 Wohnungen, 365 Tage, Allgemeinstrom 900.00,
        // Wohnung 5 steht 90 Tage leer -> Nenner 3285, voller Mieter 100.00,
        // Summe verteilt 875.34, nicht verteilt 24.66.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 9);
        NkPosition allgemeinstrom = umlage(10L, 1, "Allgemeinstrom", "900.00", null);

        List<NkMieterBasisDTO> mieter = new ArrayList<>();
        for (int i = 1; i <= 8; i++) {
            mieter.add(mieter((long) i, JAHR_VON, null, 1));
        }
        // Wohnung 5 ist die ersten 90 Tage (1.1.-31.3.) leer.
        mieter.add(mieter(9L, LocalDate.of(2025, 4, 1), null, 1));

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(allgemeinstrom), List.of(), List.of(), List.of(), List.of(), mieter);

        assertEquals(3285, result.getNenner());
        assertEquals(3195, result.getSummeTage());

        // Mieter mit voller Dauer: 900.00 x 365 / 3285 = 100.00
        assertEquals(new BigDecimal("100.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        // Mieter mit 275 Tagen: 900.00 x 275 / 3285 = 75.34
        assertEquals(new BigDecimal("75.34"), result.getMieter().get(8).getZeilen().get(0).getBetrag());

        NkPositionSummeDTO info = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("900.00"), info.getTotalbetrag());
        assertEquals(new BigDecimal("875.34"), info.getSummeKosten());
        assertEquals(new BigDecimal("24.66"), info.getNichtVerteilt());
    }

    @Test
    void berechne_AlleWohnungenGanzenZeitraum_JederErhaeltDenselbenAnteil() {
        // "1/9 Allgemeinstrom" entsteht von selbst, ohne dass ein Schluessel zu erfassen waere.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "400.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        assertEquals(new BigDecimal("200.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("200.00"), result.getMieter().get(1).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("0.00"), result.getPositionSummen().get(0).getNichtVerteilt());
    }

    @Test
    void berechne_MieterMitZweiWohnungen_TraegtDenDoppeltenAnteil() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 3);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "300.00", null);
        NkMieterBasisDTO doppelt = mieter(3L, JAHR_VON, null, 2);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, doppelt));

        assertEquals(365, result.getMieter().get(0).getTage());
        assertEquals(730, result.getMieter().get(1).getTage());
        assertEquals(new BigDecimal("100.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("200.00"), result.getMieter().get(1).getZeilen().get(0).getBetrag());
    }

    @Test
    void berechne_MieterOhneWohnung_ErhaeltKeinenUmlageanteil() {
        // Edge Case: Tage(i) = 0. Zulaessig, aber fast immer ein Datenfehler - deshalb markiert.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "400.00", null);
        NkMieterBasisDTO ohneEinheit = mieter(3L, JAHR_VON, null, 0);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, ohneEinheit));

        NkMieterAbrechnungDTO block = result.getMieter().get(1);
        assertTrue(block.isOhneWohnung());
        assertEquals(0, block.getTage());
        assertEquals(new BigDecimal("0.00"), block.getZeilen().get(0).getBetrag());
    }

    @Test
    void berechne_UmlageMitGesamtmenge_VerteiltAuchDieMenge() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition position = umlage(10L, 1, "Regenwasser", "400.00", "500.000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        assertEquals(new BigDecimal("250.000"), result.getMieter().get(0).getZeilen().get(0).getMenge());
        assertEquals(Mengeneinheit.M3, result.getMieter().get(0).getZeilen().get(0).getEinheit());
    }

    @Test
    void berechne_UmlageOhneGesamtmenge_MengeBleibtLeer() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "400.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        assertNull(result.getMieter().get(0).getZeilen().get(0).getMenge());
        assertNotNull(result.getMieter().get(0).getZeilen().get(0).getBetrag());
    }

    // ==================== Anteil (FR-2) ====================
    // Heizkosten: Der Totalbetrag steht an der Position, der Verteilschluessel je Mieter in
    // Prozent. Der Prozentsatz liegt dort, wo bei VERBRAUCH die Menge liegt.

    @Test
    void berechne_Anteil_VerteiltDenTotalbetragNachProzentsatz() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition heizung = anteil(10L, 1, "Heizkosten", "2400.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(heizung),
                List.of(new NkVerbrauch(10L, 1L, new BigDecimal("60.000")),
                        new NkVerbrauch(10L, 2L, new BigDecimal("40.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        // 2400.00 x 60% = 1440.00 / x 40% = 960.00
        assertEquals(new BigDecimal("1440.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("960.00"), result.getMieter().get(1).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("60.000"), result.getMieter().get(0).getZeilen().get(0).getProzentsatz());
    }

    @Test
    void berechne_Anteil_WeistDieSummeDerProzentsaetzeAus() {
        // Die Kontrollzahl, um die es fachlich geht: Ergeben die Anteile zusammen 100%?
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition heizung = anteil(10L, 1, "Heizkosten", "2400.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(heizung),
                List.of(new NkVerbrauch(10L, 1L, new BigDecimal("60.000")),
                        new NkVerbrauch(10L, 2L, new BigDecimal("40.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        NkPositionSummeDTO info = result.getPositionSummen().get(0);
        assertEquals(NkPositionsart.ANTEIL, info.getArt());
        assertEquals(new BigDecimal("100.000"), info.getSummeProzent());
        assertEquals(new BigDecimal("2400.00"), info.getSummeKosten());
        assertEquals(new BigDecimal("0.00"), info.getNichtVerteilt());
    }

    @Test
    void berechne_AnteilUnter100Prozent_LaesstDenRestUnverteilt() {
        // Nicht abgewiesen, nur ausgewiesen: Eine halb erfasste Abrechnung muss speicherbar sein.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition heizung = anteil(10L, 1, "Heizkosten", "1000.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(heizung),
                List.of(new NkVerbrauch(10L, 1L, new BigDecimal("30.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        NkPositionSummeDTO info = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("30.000"), info.getSummeProzent());
        assertEquals(new BigDecimal("300.00"), info.getSummeKosten());
        assertEquals(new BigDecimal("700.00"), info.getNichtVerteilt());
        assertEquals(new BigDecimal("0.00"), result.getMieter().get(1).getZeilen().get(0).getBetrag());
    }

    @Test
    void berechne_Anteil_IstUnabhaengigVonDenMiettagen() {
        // Anders als die Umlage: Der Schluessel kommt von aussen, ein Leerstand veraendert ihn nicht.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 9);
        NkPosition heizung = anteil(10L, 1, "Heizkosten", "1000.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(heizung),
                List.of(new NkVerbrauch(10L, 1L, new BigDecimal("100.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        assertEquals(new BigDecimal("1000.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("0.00"), result.getPositionSummen().get(0).getNichtVerteilt());
    }

    @Test
    void berechne_AnteilVorZuschlag_ZaehltInDieBemessungsgrundlage() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition heizung = anteil(10L, 1, "Heizkosten", "1000.00");
        NkPosition verwaltung = zuschlag(11L, 2, "Verwaltung", "10.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(heizung, verwaltung),
                List.of(new NkVerbrauch(10L, 1L, new BigDecimal("50.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        // 1000.00 x 50% = 500.00, davon 10% = 50.00
        assertEquals(new BigDecimal("500.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("50.00"), result.getMieter().get(0).getZeilen().get(1).getBetrag());
    }

    // ==================== Verbrauch (FR-2 / FR-3) ====================

    @Test
    void berechne_Verbrauch_BetragIstMengeMalBetragProEinheit() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition warmwasser = verbrauch(10L, 1, "Warmwasser", "3.5000");
        NkVerbrauch menge = new NkVerbrauch(10L, testMieter1.getMieterId(), new BigDecimal("12.500"));

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(warmwasser), List.of(menge), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        // 12.500 x 3.5000 = 43.75
        assertEquals(new BigDecimal("43.75"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("3.5000"), result.getMieter().get(0).getZeilen().get(0).getBetragProEinheit());
    }

    @Test
    void berechne_VerbrauchOhneErfassteMenge_ZaehltAlsNullUndNichtAlsFehler() {
        // Edge Case: sonst liesse sich eine Abrechnung nicht zwischenspeichern.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition warmwasser = verbrauch(10L, 1, "Warmwasser", "3.5000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(warmwasser), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertNull(zeile.getMenge());
        assertEquals(new BigDecimal("0.00"), zeile.getBetrag());
    }

    @Test
    void berechne_VerbrauchJeMieterUnterschiedlich_TrenntDieMengen() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition warmwasser = verbrauch(10L, 1, "Warmwasser", "2.0000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(warmwasser),
                List.of(new NkVerbrauch(10L, 1L, new BigDecimal("10.000")),
                        new NkVerbrauch(10L, 2L, new BigDecimal("30.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        assertEquals(new BigDecimal("20.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("60.00"), result.getMieter().get(1).getZeilen().get(0).getBetrag());
    }

    // ==================== Zuschlag / Kaskade (FR-2) ====================

    @Test
    void berechne_Zuschlag_RechnetAufDieSummeDerZeilenDavor() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition umlage = umlage(10L, 1, "Allgemeinstrom", "200.00", null);
        NkPosition verwaltung = zuschlag(11L, 2, "Verwaltung", "5.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(umlage, verwaltung), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1));

        assertEquals(new BigDecimal("200.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("10.00"), result.getMieter().get(0).getZeilen().get(1).getBetrag());
    }

    @Test
    void berechne_ZweiZuschlaege_KaskadierenAufeinander() {
        // Ein zweiter Zuschlag schliesst den ersten ein (FR-2).
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition umlage = umlage(10L, 1, "Allgemeinstrom", "100.00", null);
        NkPosition ersterZuschlag = zuschlag(11L, 2, "Verwaltung", "10.00");
        NkPosition zweiterZuschlag = zuschlag(12L, 3, "Bearbeitung", "10.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(umlage, ersterZuschlag, zweiterZuschlag),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1));

        List<NkZeileDTO> zeilen = result.getMieter().get(0).getZeilen();
        assertEquals(new BigDecimal("10.00"), zeilen.get(1).getBetrag());
        // 10 % auf 110.00, nicht auf 100.00 - der zweite Zuschlag schliesst den ersten ein.
        assertEquals(new BigDecimal("11.00"), zeilen.get(2).getBetrag());
        assertEquals(new BigDecimal("121.00"), result.getMieter().get(0).getKostentotal());
    }

    @Test
    void berechne_UmgekehrteReihenfolge_AendertDasErgebnisDesZuschlags() {
        // Die reihenfolge ist fachlich tragend, nicht bloss Anzeige.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition zuschlagVorne = zuschlag(11L, 1, "Verwaltung", "10.00");
        NkPosition umlageHinten = umlage(10L, 2, "Allgemeinstrom", "100.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(umlageHinten, zuschlagVorne),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1));

        List<NkZeileDTO> zeilen = result.getMieter().get(0).getZeilen();
        // Der Zuschlag steht vorne - vor ihm liegt nichts, also 0.00.
        assertEquals(NkPositionsart.ZUSCHLAG, zeilen.get(0).getArt());
        assertEquals(new BigDecimal("0.00"), zeilen.get(0).getBetrag());
        assertEquals(new BigDecimal("100.00"), result.getMieter().get(0).getKostentotal());
    }

    // ==================== Zusatzpositionen (FR-3) ====================

    @Test
    void berechne_Zusatzposition_BetragIstMengeMalBetragProEinheit() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkZusatz zusatz = zusatz(20L, testMieter1.getMieterId(), 1, "Saunagaenge", "4.000", "6.5000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(zusatz), List.of(), List.of(), List.of(testMieter1));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertEquals(Long.valueOf(20L), zeile.getZusatzId());
        assertNull(zeile.getPositionId());
        assertEquals(new BigDecimal("26.00"), zeile.getBetrag());
        // Auf der Rechnung: Preis je Einheit, die Prozentspalte und der Bezugsbetrag bleiben leer
        // (Specs/Nebenkosten/RechnungenGenerieren.md, FR-9).
        assertEquals(0, new BigDecimal("6.5").compareTo(zeile.getBetragProEinheit()));
        assertNull(zeile.getProzentsatz());
        assertNull(zeile.getBezugsbetrag());
    }

    @Test
    void berechne_Zusatzposition_ZaehltInDieZuschlagskaskade() {
        // Ohne den gemeinsamen Nummernraum waeren Zusatzpositionen von der Kaskade nicht erfasst.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkZusatz zusatz = zusatz(20L, testMieter1.getMieterId(), 1, "Saunagaenge", "10.000", "5.0000");
        NkPosition verwaltung = zuschlag(11L, 2, "Verwaltung", "10.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(verwaltung), List.of(), List.of(zusatz), List.of(), List.of(),
                List.of(testMieter1));

        List<NkZeileDTO> zeilen = result.getMieter().get(0).getZeilen();
        assertEquals(new BigDecimal("50.00"), zeilen.get(0).getBetrag());
        assertEquals(new BigDecimal("5.00"), zeilen.get(1).getBetrag());
    }

    @Test
    void berechne_GleicheReihenfolge_AllgemeinePositionVorZusatzposition() {
        // Bei Gleichstand kommt die allgemeine Position zuerst - damit ist die Kaskade
        // deterministisch (FR-2).
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition umlage = umlage(10L, 1, "Allgemeinstrom", "100.00", null);
        NkPosition verwaltung = zuschlag(11L, 2, "Verwaltung", "10.00");
        NkZusatz zusatz = zusatz(20L, testMieter1.getMieterId(), 2, "Saunagaenge", "10.000", "5.0000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(umlage, verwaltung), List.of(), List.of(zusatz), List.of(), List.of(),
                List.of(testMieter1));

        List<NkZeileDTO> zeilen = result.getMieter().get(0).getZeilen();
        assertEquals("Allgemeinstrom", zeilen.get(0).getBezeichnung());
        assertEquals("Verwaltung", zeilen.get(1).getBezeichnung());
        assertEquals("Saunagaenge", zeilen.get(2).getBezeichnung());
        // Der Zuschlag rechnet auf 100.00, nicht auf 150.00.
        assertEquals(new BigDecimal("10.00"), zeilen.get(1).getBetrag());
        assertEquals(new BigDecimal("160.00"), result.getMieter().get(0).getKostentotal());
    }

    @Test
    void berechne_ZusatzpositionEinesAnderenMieters_ErscheintNichtImFremdenBlock() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkZusatz nurFuerMieter1 = zusatz(20L, 1L, 1, "Saunagaenge", "4.000", "6.5000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(nurFuerMieter1), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        assertEquals(1, result.getMieter().get(0).getZeilen().size());
        assertTrue(result.getMieter().get(1).getZeilen().isEmpty());
    }

    // ==================== Kostentotal und Rundung (FR-5) ====================

    @Test
    void berechne_Kostentotal_IstSummeAllerZeilenDesMieters() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition umlage = umlage(10L, 1, "Allgemeinstrom", "120.00", null);
        NkPosition warmwasser = verbrauch(11L, 2, "Warmwasser", "2.0000");
        NkZusatz zusatz = zusatz(20L, 1L, 3, "Sauna", "2.000", "5.0000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(umlage, warmwasser),
                List.of(new NkVerbrauch(11L, 1L, new BigDecimal("5.000"))),
                List.of(zusatz), List.of(), List.of(), List.of(testMieter1));

        // 120.00 + 10.00 + 10.00
        assertEquals(new BigDecimal("140.00"), result.getMieter().get(0).getKostentotal());
    }

    @Test
    void berechne_Zeilenbetrag_WirdAufEinenRappenGerundet() {
        // 100.00 / 3 = 33.333... -> 33.33 je Zeile; die Summe bleibt bei 99.99 stehen.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 3);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "100.00", null);
        List<NkMieterBasisDTO> mieter = List.of(
                mieter(1L, JAHR_VON, null, 1), mieter(2L, JAHR_VON, null, 1), mieter(3L, JAHR_VON, null, 1));

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(), mieter);

        assertEquals(new BigDecimal("33.33"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("99.99"), result.getPositionSummen().get(0).getSummeKosten());
        // Die Differenz wird ausgewiesen, nicht ausgeglichen.
        assertEquals(new BigDecimal("0.01"), result.getPositionSummen().get(0).getRundungsdifferenz());
    }

    @Test
    void berechne_RundungsdifferenzUndLeerstand_WerdenGetrenntAusgewiesen() {
        // 3 Wohnungen, nur 2 belegt: 33.33 Leerstandsanteil, zusaetzlich 0.01 aus dem Runden.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 3);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "100.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        NkPositionSummeDTO info = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("66.66"), info.getSummeKosten());
        assertEquals(new BigDecimal("33.33"), info.getNichtVerteilt());
        assertEquals(new BigDecimal("0.01"), info.getRundungsdifferenz());
    }

    // ==================== Akonto und Saldo (FR-4) ====================

    @Test
    void berechne_ErfasstesAkonto_TotalIstMonateMalBetragPlusKorrektur() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "1200.00", null);
        NkAkonto akonto = akonto(1L, "12.00", "150.00", "50.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(akonto), List.of(),
                List.of(testMieter1));

        NkMieterAbrechnungDTO block = result.getMieter().get(0);
        // 12.00 x 150.00 + 50.00 = 1850.00
        assertEquals(new BigDecimal("1850.00"), block.getAkontoTotal());
        // Kostentotal 1200.00 - 1850.00 = -650.00 -> Guthaben
        assertEquals(new BigDecimal("-650.00"), block.getSaldo());
    }

    @Test
    void berechne_NegativeKorrektur_ReduziertDasAkontoTotal() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkAkonto akonto = akonto(1L, "12.00", "100.00", "-200.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(akonto), List.of(), List.of(testMieter1));

        assertEquals(new BigDecimal("1000.00"), result.getMieter().get(0).getAkontoTotal());
    }

    @Test
    void berechne_PositiverSaldo_IstEineNachzahlung() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "1500.00", null);
        NkAkonto akonto = akonto(1L, "12.00", "100.00", "0.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(akonto), List.of(),
                List.of(testMieter1));

        assertEquals(new BigDecimal("300.00"), result.getMieter().get(0).getSaldo());
    }

    @Test
    void berechne_OhneErfasstesAkonto_SchlaegtMietdauerUndStammdatumVor() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(), List.of(), List.of(testMieter1));

        NkMieterAbrechnungDTO block = result.getMieter().get(0);
        assertEquals(new BigDecimal("12.00"), block.getAkontoAnzahlMonate());
        assertEquals(new BigDecimal("150.00"), block.getAkontoBetragProMonat());
        assertEquals(new BigDecimal("0.00"), block.getAkontoKorrektur());
        assertEquals(new BigDecimal("1800.00"), block.getAkontoTotal());
    }

    @Test
    void berechne_OhneAkontoStammdatum_BleibtDerVorschlagNull() {
        // Bestandsmieter haben keinen Wert - die Abrechnung muss trotzdem rechenbar bleiben.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkMieterBasisDTO ohneStammdatum = new NkMieterBasisDTO(3L, "Carla Cool", JAHR_VON, null, 1, null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(), List.of(), List.of(ohneStammdatum));

        assertEquals(new BigDecimal("0.00"), result.getMieter().get(0).getAkontoBetragProMonat());
        assertEquals(new BigDecimal("0.00"), result.getMieter().get(0).getAkontoTotal());
    }

    @Test
    void berechne_ErfasstesAkonto_UeberschreibtDenVorschlag() {
        // Der Vorschlag waere 12.00 x 150.00; erfasst ist etwas anderes und das gilt.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkAkonto abweichend = akonto(testMieter1.getMieterId(), "6.00", "80.00", "0.00");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(abweichend), List.of(), List.of(testMieter1));

        NkMieterAbrechnungDTO block = result.getMieter().get(0);
        assertEquals(new BigDecimal("6.00"), block.getAkontoAnzahlMonate());
        assertEquals(new BigDecimal("80.00"), block.getAkontoBetragProMonat());
        assertEquals(new BigDecimal("480.00"), block.getAkontoTotal());
    }

    // ==================== Edge Cases ====================

    @Test
    void berechne_OhneMieter_LiefertKeineBloeckeUndKeineDivisionDurchNull() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 9);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "900.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(), List.of());

        assertTrue(result.getMieter().isEmpty());
        assertEquals(0, result.getSummeTage());
        // Alles bleibt unverteilt, aber es fliegt keine ArithmeticException.
        assertEquals(new BigDecimal("900.00"), result.getPositionSummen().get(0).getNichtVerteilt());
    }

    @Test
    void berechne_NennerNull_ErgibtNullBetraegeStattDivisionDurchNull() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 0);
        NkPosition position = umlage(10L, 1, "Allgemeinstrom", "900.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(position), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1));

        assertEquals(0, result.getNenner());
        assertEquals(new BigDecimal("0.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
    }

    @Test
    void berechne_LeerePositionsliste_LiefertLeereBloeckeOhneFehler() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        assertEquals(2, result.getMieter().size());
        assertTrue(result.getMieter().get(0).getZeilen().isEmpty());
        assertEquals(new BigDecimal("0.00"), result.getMieter().get(0).getKostentotal());
        assertTrue(result.getPositionSummen().isEmpty());
    }

    @Test
    void berechne_UnsortiertePositionen_WerdenSelbstNachReihenfolgeGeordnet() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkPosition verwaltung = zuschlag(11L, 2, "Verwaltung", "10.00");
        NkPosition umlage = umlage(10L, 1, "Allgemeinstrom", "100.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(verwaltung, umlage), List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1));

        List<NkZeileDTO> zeilen = result.getMieter().get(0).getZeilen();
        assertEquals("Allgemeinstrom", zeilen.get(0).getBezeichnung());
        assertEquals(new BigDecimal("10.00"), zeilen.get(1).getBetrag());
    }

    // ==================== Testdaten ====================

    // ==================== UMLAGE_PERSON (FR-2) ====================

    @Test
    void umlagePerson_OhneErfassteZahlen_RechnetWieUmlageProWohnung() {
        // Der eigentliche Schutz dieser Erweiterung: Vorschlag "Personen = Wohnungen" plus Vorgabe
        // "1 Person je Mieter" muss dieselben Betraege ergeben wie die Umlage pro Wohnung. Sonst
        // aendert eine bestehende Abrechnung ihre Zahlen, bloss weil es die neue Art gibt.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkPosition proWohnung = umlage(10L, 1, "Allgemeinstrom", "1000.00", null);
        NkPosition proPerson = umlagePerson(11L, 2, "Gruenabfuhr", "1000.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(proWohnung, proPerson), List.of(), List.of(), List.of(),
                List.of(), List.of(testMieter1, testMieter2));

        NkMieterAbrechnungDTO block = result.getMieter().get(0);
        assertEquals(block.getZeilen().get(0).getBetrag(), block.getZeilen().get(1).getBetrag());
        assertEquals(new BigDecimal("500.00"), block.getZeilen().get(1).getBetrag());
    }

    @Test
    void umlagePerson_UnterschiedlicheHaushaltsgroessen_VerteiltNachKoepfen() {
        // 5 Personen im Nenner, Mieter 1 mit 3, Mieter 2 mit 2 Personen, beide ganzjaehrig.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2, 5);
        NkPosition gruenabfuhr = umlagePerson(11L, 1, "Gruenabfuhr", "1000.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(gruenabfuhr), List.of(), List.of(), List.of(),
                List.of(person(1L, 3), person(2L, 2)), List.of(testMieter1, testMieter2));

        assertEquals(5 * 365, result.getNennerPerson());
        assertEquals(5 * 365, result.getSummePersonenTage());
        assertEquals(new BigDecimal("600.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
        assertEquals(new BigDecimal("400.00"), result.getMieter().get(1).getZeilen().get(0).getBetrag());
    }

    @Test
    void umlagePerson_PersonenTage_SindTageMalPersonen() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2, 5);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(),
                List.of(person(1L, 3)), List.of(testMieter1, testMieter2));

        assertEquals(3, result.getMieter().get(0).getAnzahlPersonen());
        assertEquals(3 * 365, result.getMieter().get(0).getPersonenTage());
        // Ohne Eintrag gilt die Vorgabe 1.
        assertEquals(1, result.getMieter().get(1).getAnzahlPersonen());
        assertEquals(365, result.getMieter().get(1).getPersonenTage());
    }

    @Test
    void umlagePerson_MehrereWohnungen_ZaehlenPersonenJeWohnung() {
        // "Personen je Wohnung": Wer zwei Wohnungen mit je drei Personen mietet, traegt sechs
        // Anteile. Die Zahl liegt deshalb ueber den Wohnungstagen, nicht ueber den Miettagen.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 3, 9);
        NkMieterBasisDTO zweiWohnungen = mieter(1L, JAHR_VON, null, 2);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(), List.of(), List.of(), List.of(),
                List.of(person(1L, 3)), List.of(zweiWohnungen));

        assertEquals(2 * 365, result.getMieter().get(0).getTage());
        assertEquals(6 * 365, result.getMieter().get(0).getPersonenTage());
    }

    @Test
    void umlagePerson_ZuKleineHaushalte_LassenAnteilUnverteilt() {
        // Leerstand bei Koepfen: 5 Personen im Nenner, erfasst sind nur 4 → ein Fuenftel bleibt
        // beim Eigentuemer, genau wie bei einer leer stehenden Wohnung.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2, 5);
        NkPosition gruenabfuhr = umlagePerson(11L, 1, "Gruenabfuhr", "1000.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(gruenabfuhr), List.of(), List.of(), List.of(),
                List.of(person(1L, 3), person(2L, 1)), List.of(testMieter1, testMieter2));

        NkPositionSummeDTO info = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("800.00"), info.getSummeKosten());
        assertEquals(new BigDecimal("200.00"), info.getNichtVerteilt());
    }

    @Test
    void umlagePerson_MitGesamtmenge_VerteiltAuchDieMenge() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2, 4);
        NkPosition gruenabfuhr = umlagePerson(11L, 1, "Gruenabfuhr", "800.00", "40.000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(gruenabfuhr), List.of(), List.of(), List.of(),
                List.of(person(1L, 3), person(2L, 1)), List.of(testMieter1, testMieter2));

        assertEquals(new BigDecimal("30.000"), result.getMieter().get(0).getZeilen().get(0).getMenge());
        assertEquals(new BigDecimal("10.000"), result.getMieter().get(1).getZeilen().get(0).getMenge());
    }

    @Test
    void umlagePerson_AnzahlPersonenNull_ErgibtKeinenBetragStattDivisionDurchNull() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        abrechnung.setAnzahlPersonen(null);
        NkPosition gruenabfuhr = umlagePerson(11L, 1, "Gruenabfuhr", "1000.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(gruenabfuhr), List.of(), List.of(), List.of(),
                List.of(), List.of(testMieter1));

        assertEquals(0, result.getNennerPerson());
        assertEquals(new BigDecimal("0.00"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
    }

    @Test
    void umlagePerson_AnteiligeMietdauer_WirktWieBeiDerWohnungsumlage() {
        // Halbes Jahr gemietet, 3 Personen: 3 x 181 von 5 x 365 Personentagen.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2, 5);
        NkMieterBasisDTO halbesJahr = mieter(1L, JAHR_VON, LocalDate.of(2025, 6, 30), 1);
        NkPosition gruenabfuhr = umlagePerson(11L, 1, "Gruenabfuhr", "1000.00", null);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(gruenabfuhr), List.of(), List.of(), List.of(),
                List.of(person(1L, 3)), List.of(halbesJahr));

        assertEquals(3 * 181, result.getMieter().get(0).getPersonenTage());
        // 1000.00 x 543 / 1825 = 297.53
        assertEquals(new BigDecimal("297.53"), result.getMieter().get(0).getZeilen().get(0).getBetrag());
    }

    // ==================== Bezugsgroesse je Zeile (Rechnung) ====================

    /**
     * Die Wohnungsnamen reicht der Rechenservice nur durch — er braucht sie nicht.
     *
     * <p>Trotzdem ein Test: Ohne das Durchreichen bliebe die Klammer im Blockkopf leer, und der
     * Fehler waere in der Maske zu suchen statt hier.
     */
    @Test
    void berechne_BlockTraegtDieWohnungsnamenDerBasis() {
        NkMieterBasisDTO basis = new NkMieterBasisDTO(1L, "Anna Beispiel", JAHR_VON, null, 2, null);
        basis.setEinheiten(List.of("Wohnung 3", "Wohnung 4"));

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(), List.of(), List.of(), List.of(),
                List.of(), List.of(basis));

        assertEquals(List.of("Wohnung 3", "Wohnung 4"), result.getMieter().get(0).getEinheiten());
    }

    /** Ohne gesetzte Namen eine leere Liste und kein {@code null} — die Maske prueft die Laenge. */
    @Test
    void berechne_OhneWohnungsnamen_LeereListe() {
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(), List.of(), List.of(), List.of(),
                List.of(), List.of(testMieter1));

        assertNotNull(result.getMieter().get(0).getEinheiten());
        assertTrue(result.getMieter().get(0).getEinheiten().isEmpty());
    }

    @Test
    void zeile_Umlage_TraegtTotalbetragUndZeitanteilAlsProzentsatz() {
        // Fuer die Rechnung: Bezugsbetrag x Prozentsatz muss den Zeilenbetrag ergeben, sonst
        // widerspricht sich der Beleg. Zwei ganzjaehrige Mieter von zwei Wohnungen: je 50 %.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(umlage(10L, 1, "Strom", "1000.00", null)),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertEquals(new BigDecimal("1000.00"), zeile.getBezugsbetrag());
        assertEquals(new BigDecimal("50.000"), zeile.getProzentsatz());
        // Die Rechenprobe: 1000.00 x 50 % = 500.00
        assertEquals(new BigDecimal("500.00"), zeile.getBetrag());
    }

    @Test
    void zeile_UmlageMitLeerstand_ProzentsatzEntsprichtDemZeitanteil() {
        // Neun Wohnungen, ein ganzjaehriger Mieter: 365/3285 = 11.111 %.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 9), List.of(umlage(10L, 1, "Strom", "900.00", null)),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertEquals(new BigDecimal("11.111"), zeile.getProzentsatz());
        assertEquals(new BigDecimal("900.00"), zeile.getBezugsbetrag());
        assertEquals(new BigDecimal("100.00"), zeile.getBetrag());
    }

    @Test
    void zeile_UmlagePerson_ProzentsatzEntsprichtDemPersonenanteil() {
        // 5 Personen im Nenner, dieser Mieter mit 3 - also 60 %, nicht der Zeitanteil.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2, 5),
                List.of(umlagePerson(11L, 1, "Gruenabfuhr", "1000.00", null)),
                List.of(), List.of(), List.of(),
                List.of(person(1L, 3), person(2L, 2)), List.of(testMieter1, testMieter2));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertEquals(new BigDecimal("60.000"), zeile.getProzentsatz());
        assertEquals(new BigDecimal("600.00"), zeile.getBetrag());
        // In der Preisspalte steht der Totalbetrag der Position, nicht der Anteil des Mieters.
        assertEquals(new BigDecimal("1000.00"), zeile.getBezugsbetrag());
    }

    @Test
    void zeile_Anteil_TraegtDenTotalbetragAlsBezugsbetrag() {
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(anteil(13L, 1, "Heizkosten", "2400.00")),
                List.of(new NkVerbrauch(13L, 1L, new BigDecimal("60.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertEquals(new BigDecimal("2400.00"), zeile.getBezugsbetrag());
        // Die Einheit «Fr.» bekommt die Zeile erst auf der Rechnung; in der Web-Maske bleibt sie leer.
        assertNull(zeile.getEinheit());
        // Der Prozentsatz bleibt der ERFASSTE, nicht ein gerechneter.
        assertEquals(new BigDecimal("60.000"), zeile.getProzentsatz());
        assertEquals(new BigDecimal("1440.00"), zeile.getBetrag());
    }

    @Test
    void zeile_Zuschlag_TraegtDasZwischentotalAlsBezugsbetrag() {
        // Der Zuschlag rechnet auf die Summe der Zeilen DAVOR - genau die muss auf der Rechnung
        // stehen, sonst ist der Betrag nicht nachvollziehbar.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2),
                List.of(umlage(10L, 1, "Strom", "1000.00", null),
                        zuschlag(14L, 2, "Verwaltung", "10.00")),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        List<NkZeileDTO> zeilen = result.getMieter().get(0).getZeilen();
        assertEquals(new BigDecimal("500.00"), zeilen.get(0).getBetrag());
        // Zwischentotal = die 500.00 der Zeile davor
        assertEquals(new BigDecimal("500.00"), zeilen.get(1).getBezugsbetrag());
        assertEquals(new BigDecimal("50.00"), zeilen.get(1).getBetrag());
        // Auch der Zuschlag traegt in der Web-Maske keine Einheit.
        assertNull(zeilen.get(1).getEinheit());
    }

    @Test
    void zeile_Verbrauch_OhneBezugsbetrag() {
        // Dort ist der Preis je Einheit die Bezugsgroesse; die Spalte bleibt fuer ihn frei.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(verbrauch(11L, 1, "Wasser", "3.5000")),
                List.of(new NkVerbrauch(11L, 1L, new BigDecimal("12.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        NkZeileDTO zeile = result.getMieter().get(0).getZeilen().get(0);
        assertNull(zeile.getBezugsbetrag());
        assertEquals(new BigDecimal("3.5000"), zeile.getBetragProEinheit());
        assertNull(zeile.getProzentsatz());
    }

    // ==================== Positionsuebersicht (FR-10) ====================

    @Test
    void positionSummen_SummeKosten_EntsprichtDemKostentotalAllerMieter() {
        // Das Kernversprechen: Beide zaehlen dieselben Zeilenbetraege, nur einmal je Position und
        // einmal je Mieter gebuendelt. Absichtlich mit ALLEN Arten plus Zusatzposition - fehlte
        // eine Quelle in der Uebersicht, faellt es genau hier auf.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2, 4);
        NkPosition strom = umlage(10L, 1, "Allgemeinstrom", "1000.00", "500.000");
        NkPosition gruen = umlagePerson(11L, 2, "Gruenabfuhr", "400.00", null);
        NkPosition wasser = verbrauch(12L, 3, "Warmwasser", "3.5000");
        NkPosition heizung = anteil(13L, 4, "Heizkosten", "2000.00");
        NkPosition verwaltung = zuschlag(14L, 5, "Verwaltung", "5.00");
        NkZusatz schluessel = zusatz(20L, 1L, 6, "Schluessel", "2.000", "25.0000");

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(strom, gruen, wasser, heizung, verwaltung),
                List.of(new NkVerbrauch(12L, 1L, new BigDecimal("12.000")),
                        new NkVerbrauch(12L, 2L, new BigDecimal("8.000")),
                        new NkVerbrauch(13L, 1L, new BigDecimal("60.000")),
                        new NkVerbrauch(13L, 2L, new BigDecimal("40.000"))),
                List.of(schluessel), List.of(),
                List.of(person(1L, 3), person(2L, 1)), List.of(testMieter1, testMieter2));

        BigDecimal kostentotal = result.getMieter().stream()
                .map(NkMieterAbrechnungDTO::getKostentotal)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
        assertEquals(kostentotal, result.getSummeKosten());
    }

    /**
     * Die Summe der nicht verteilten Betraege — was keinem Mieter belastet wird.
     *
     * <p>Zwei Umlagen bei doppeltem Nenner: Jede laesst die Haelfte liegen, zusammen also
     * {@code 500.00 + 200.00}. Der Verbrauch bleibt aussen vor, er kennt den Begriff nicht.
     */
    @Test
    void positionSummen_SummeNichtVerteilt_ZaehltNurWasLiegenBleibt() {
        // Nenner 2 Wohnungen x 365 Tage, aber nur ein Mieter mit einer Wohnung: die Haelfte
        // bleibt unverteilt.
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung,
                List.of(umlage(10L, 1, "Strom", "1000.00", null),
                        umlage(11L, 2, "Wasser", "400.00", null),
                        verbrauch(12L, 3, "Warmwasser", "3.5000")),
                List.of(new NkVerbrauch(12L, 1L, new BigDecimal("10.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        assertEquals(new BigDecimal("700.00"), result.getSummeNichtVerteilt());
    }

    /**
     * Ohne eine Zeile, die etwas liegen lassen KANN, steht {@code 0.00} — nicht {@code null}.
     *
     * <p>In der einzelnen Zeile bleibt die Zelle leer, weil eine {@code 0.00} dort wie ein
     * vergessener Wert aussaehe. In der Fusszeile ist die {@code 0.00} eine gerechnete Aussage:
     * Es blieb nichts liegen.
     */
    @Test
    void positionSummen_SummeNichtVerteilt_OhneUmlage_IstNull_NichtLeer() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 1);
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(verbrauch(12L, 1, "Warmwasser", "3.5000")),
                List.of(new NkVerbrauch(12L, 1L, new BigDecimal("10.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        assertNotNull(result.getSummeNichtVerteilt());
        assertEquals(new BigDecimal("0.00"), result.getSummeNichtVerteilt());
    }

    /** Voll belegt: Es bleibt nichts liegen, obwohl Umlagen im Spiel sind. */
    @Test
    void positionSummen_SummeNichtVerteilt_VollBelegt_IstNull() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung, List.of(umlage(10L, 1, "Strom", "1000.00", null)),
                List.of(), List.of(), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        assertEquals(new BigDecimal("0.00"), result.getSummeNichtVerteilt());
    }

    @Test
    void positionSummen_FuehrtJedeArtAuf_PlusEinerZusatzZeile() {
        NkAbrechnung abrechnung = abrechnung(JAHR_VON, JAHR_BIS, 2);
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung,
                List.of(umlage(10L, 1, "Strom", "1000.00", null),
                        verbrauch(11L, 2, "Wasser", "3.5000"),
                        zuschlag(12L, 3, "Verwaltung", "5.00")),
                List.of(), List.of(zusatz(20L, 1L, 4, "Schluessel", "2.000", "25.0000")),
                List.of(), List.of(), List.of(testMieter1));

        // Drei Positionen und eine Sammelzeile - keine Zeile je Zusatzposition.
        assertEquals(4, result.getPositionSummen().size());
        assertFalse(result.getPositionSummen().get(0).isZusatz());
        NkPositionSummeDTO zusatzZeile = result.getPositionSummen().get(3);
        assertTrue(zusatzZeile.isZusatz());
        // Die Beschriftung liefert die Maske, nicht der Server.
        assertNull(zusatzZeile.getBezeichnung());
        assertEquals(new BigDecimal("50.00"), zusatzZeile.getSummeKosten());
    }

    @Test
    void positionSummen_OhneZusatzpositionen_KeineSammelzeile() {
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(umlage(10L, 1, "Strom", "1000.00", null)),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1));

        assertEquals(1, result.getPositionSummen().size());
        assertFalse(result.getPositionSummen().get(0).isZusatz());
    }

    @Test
    void positionSummen_Umlage_SummiertDieVerteilteMenge() {
        // Gesamtmenge 500 auf zwei ganzjaehrige Mieter von zwei Wohnungen: je 250.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(umlage(10L, 1, "Wasser", "1000.00", "500.000")),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        NkPositionSummeDTO summe = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("500.000"), summe.getSummeMenge());
        assertEquals(Mengeneinheit.M3, summe.getEinheit());
    }

    @Test
    void positionSummen_Verbrauch_SummiertDieErfassteMenge() {
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(verbrauch(11L, 1, "Warmwasser", "3.5000")),
                List.of(new NkVerbrauch(11L, 1L, new BigDecimal("12.000")),
                        new NkVerbrauch(11L, 2L, new BigDecimal("8.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1, testMieter2));

        NkPositionSummeDTO summe = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("20.000"), summe.getSummeMenge());
        // 20 x 3.50 = 70.00
        assertEquals(new BigDecimal("70.00"), summe.getSummeKosten());
        // Eine Verbrauchsposition kennt keinen Gesamtbetrag - die Zelle bleibt leer.
        assertNull(summe.getTotalbetrag());
        assertNull(summe.getNichtVerteilt());
    }

    @Test
    void positionSummen_VerbrauchOhneErfassteMenge_LaesstDieMengeLeer() {
        // Eine 0 saehe aus wie eine gemessene Null - hier hat nur noch niemand etwas eingetragen.
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(verbrauch(11L, 1, "Warmwasser", "3.5000")),
                List.of(), List.of(), List.of(), List.of(), List.of(testMieter1));

        assertNull(result.getPositionSummen().get(0).getSummeMenge());
        assertEquals(new BigDecimal("0.00"), result.getPositionSummen().get(0).getSummeKosten());
    }

    @Test
    void positionSummen_ZuschlagUndAnteil_OhneMengeUndOhneEinheit() {
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2),
                List.of(anteil(13L, 1, "Heizkosten", "1000.00"), zuschlag(14L, 2, "Verwaltung", "5.00")),
                List.of(new NkVerbrauch(13L, 1L, new BigDecimal("100.000"))),
                List.of(), List.of(), List.of(), List.of(testMieter1));

        NkPositionSummeDTO anteilSumme = result.getPositionSummen().get(0);
        // Bei ANTEIL steht der Prozentsatz in der eigenen Spalte, nicht in der Mengenspalte.
        assertNull(anteilSumme.getSummeMenge());
        assertNull(anteilSumme.getEinheit());
        assertEquals(new BigDecimal("100.000"), anteilSumme.getSummeProzent());

        NkPositionSummeDTO zuschlagSumme = result.getPositionSummen().get(1);
        assertNull(zuschlagSumme.getSummeMenge());
        assertNull(zuschlagSumme.getEinheit());
        assertNull(zuschlagSumme.getTotalbetrag());
        assertNull(zuschlagSumme.getSummeProzent());
        // 5 % auf die 1000.00 des Anteils
        assertEquals(new BigDecimal("50.00"), zuschlagSumme.getSummeKosten());
    }

    @Test
    void positionSummen_ZusatzpositionenMitGleicherEinheit_SummierenDieMenge() {
        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(),
                List.of(),
                List.of(zusatz(20L, 1L, 1, "Schluessel", "2.000", "25.0000"),
                        zusatz(21L, 2L, 1, "Schluessel", "3.000", "25.0000")),
                List.of(), List.of(), List.of(testMieter1, testMieter2));

        NkPositionSummeDTO zusatzZeile = result.getPositionSummen().get(0);
        assertEquals(new BigDecimal("5.000"), zusatzZeile.getSummeMenge());
        assertEquals(Mengeneinheit.STUECK, zusatzZeile.getEinheit());
        assertEquals(new BigDecimal("125.00"), zusatzZeile.getSummeKosten());
    }

    @Test
    void positionSummen_ZusatzpositionenMitGemischtenEinheiten_LassenDieMengeLeer() {
        // "2 Stueck plus 3 m3" ist keine Menge, sondern zwei. Die Kosten bleiben summierbar.
        NkZusatz stueck = zusatz(20L, 1L, 1, "Schluessel", "2.000", "25.0000");
        NkZusatz kubik = zusatz(21L, 2L, 1, "Wasser", "3.000", "10.0000");
        kubik.setEinheit(Mengeneinheit.M3);

        NkBerechnungDTO result = berechnungService.berechne(
                abrechnung(JAHR_VON, JAHR_BIS, 2), List.of(), List.of(),
                List.of(stueck, kubik), List.of(), List.of(),
                List.of(testMieter1, testMieter2));

        NkPositionSummeDTO zusatzZeile = result.getPositionSummen().get(0);
        assertNull(zusatzZeile.getSummeMenge());
        assertNull(zusatzZeile.getEinheit());
        assertEquals(new BigDecimal("80.00"), zusatzZeile.getSummeKosten());
    }

    private NkAbrechnung abrechnung(LocalDate von, LocalDate bis, int anzahlWohnungen) {
        NkAbrechnung abrechnung = new NkAbrechnung();
        abrechnung.setId(1L);
        abrechnung.setOrgId(1L);
        abrechnung.setBezeichnung("Nebenkostenabrechnung 2025");
        abrechnung.setDatumVon(von);
        abrechnung.setDatumBis(bis);
        abrechnung.setAnzahlWohnungen(anzahlWohnungen);
        // Vorschlag der Maske: Anzahl Personen = Anzahl Wohnungen
        abrechnung.setAnzahlPersonen(anzahlWohnungen);
        return abrechnung;
    }

    private NkAbrechnung abrechnung(LocalDate von, LocalDate bis, int anzahlWohnungen,
                                    int anzahlPersonen) {
        NkAbrechnung abrechnung = abrechnung(von, bis, anzahlWohnungen);
        abrechnung.setAnzahlPersonen(anzahlPersonen);
        return abrechnung;
    }

    private NkPosition umlagePerson(Long id, int reihenfolge, String bezeichnung,
                                    String totalbetrag, String gesamtmenge) {
        NkPosition position = basisPosition(id, reihenfolge, bezeichnung,
                NkPositionsart.UMLAGE_PERSON);
        position.setEinheit(Mengeneinheit.CHF);
        position.setTotalbetrag(new BigDecimal(totalbetrag));
        position.setGesamtmenge(gesamtmenge != null ? new BigDecimal(gesamtmenge) : null);
        return position;
    }

    private NkPerson person(Long mieterId, int anzahlPersonen) {
        return new NkPerson(1L, 1L, mieterId, anzahlPersonen);
    }

    private NkMieterBasisDTO mieter(Long id, LocalDate von, LocalDate bis, int anzahlWohnungen) {
        return new NkMieterBasisDTO(id, "Mieter " + id, von, bis, anzahlWohnungen, new BigDecimal("100.00"));
    }

    private NkPosition umlage(Long id, int reihenfolge, String bezeichnung,
                              String totalbetrag, String gesamtmenge) {
        NkPosition position = basisPosition(id, reihenfolge, bezeichnung, NkPositionsart.UMLAGE);
        position.setEinheit(Mengeneinheit.M3);
        position.setTotalbetrag(new BigDecimal(totalbetrag));
        position.setGesamtmenge(gesamtmenge != null ? new BigDecimal(gesamtmenge) : null);
        return position;
    }

    private NkPosition verbrauch(Long id, int reihenfolge, String bezeichnung, String betragProEinheit) {
        NkPosition position = basisPosition(id, reihenfolge, bezeichnung, NkPositionsart.VERBRAUCH);
        position.setEinheit(Mengeneinheit.M3);
        position.setBetragProEinheit(new BigDecimal(betragProEinheit));
        return position;
    }

    private NkPosition anteil(Long id, int reihenfolge, String bezeichnung, String totalbetrag) {
        NkPosition position = basisPosition(id, reihenfolge, bezeichnung, NkPositionsart.ANTEIL);
        position.setTotalbetrag(new BigDecimal(totalbetrag));
        return position;
    }

    private NkPosition zuschlag(Long id, int reihenfolge, String bezeichnung, String prozentsatz) {
        NkPosition position = basisPosition(id, reihenfolge, bezeichnung, NkPositionsart.ZUSCHLAG);
        position.setProzentsatz(new BigDecimal(prozentsatz));
        return position;
    }

    private NkPosition basisPosition(Long id, int reihenfolge, String bezeichnung, NkPositionsart art) {
        NkPosition position = new NkPosition();
        position.setId(id);
        position.setOrgId(1L);
        position.setAbrechnungId(1L);
        position.setArt(art);
        position.setBezeichnung(bezeichnung);
        position.setReihenfolge(reihenfolge);
        return position;
    }

    private NkZusatz zusatz(Long id, Long mieterId, int reihenfolge, String bezeichnung,
                            String menge, String betragProEinheit) {
        NkZusatz zusatz = new NkZusatz();
        zusatz.setId(id);
        zusatz.setOrgId(1L);
        zusatz.setAbrechnungId(1L);
        zusatz.setMieterId(mieterId);
        zusatz.setReihenfolge(reihenfolge);
        zusatz.setBezeichnung(bezeichnung);
        zusatz.setEinheit(Mengeneinheit.STUECK);
        zusatz.setMenge(new BigDecimal(menge));
        zusatz.setBetragProEinheit(new BigDecimal(betragProEinheit));
        return zusatz;
    }

    private NkAkonto akonto(Long mieterId, String anzahlMonate, String betragProMonat, String korrektur) {
        NkAkonto akonto = new NkAkonto();
        akonto.setId(30L);
        akonto.setOrgId(1L);
        akonto.setAbrechnungId(1L);
        akonto.setMieterId(mieterId);
        akonto.setAnzahlMonate(new BigDecimal(anzahlMonate));
        akonto.setBetragProMonat(new BigDecimal(betragProMonat));
        akonto.setKorrektur(new BigDecimal(korrektur));
        return akonto;
    }
}
