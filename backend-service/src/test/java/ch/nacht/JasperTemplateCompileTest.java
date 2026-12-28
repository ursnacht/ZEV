package ch.nacht;

import ch.nacht.dto.NkRechnungDTO;
import ch.nacht.dto.NkRechnungZeileDTO;
import ch.nacht.dto.RechnungDTO;
import ch.nacht.dto.TarifZeileDTO;
import ch.nacht.entity.TarifTyp;
import ch.nacht.service.RechnungService;
import net.sf.jasperreports.engine.JasperCompileManager;
import net.sf.jasperreports.engine.JasperExportManager;
import net.sf.jasperreports.engine.JasperFillManager;
import net.sf.jasperreports.engine.JRPrintElement;
import net.sf.jasperreports.engine.JRPrintPage;
import net.sf.jasperreports.engine.JRPrintText;
import net.sf.jasperreports.engine.JasperPrint;
import net.sf.jasperreports.engine.JasperReport;
import net.sf.jasperreports.engine.data.JRBeanCollectionDataSource;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JasperTemplateCompileTest {

    @Test
    void testRechnungTemplateCompiles() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
        assertNotNull(stream, "rechnung.jrxml not found");
        JasperReport report = JasperCompileManager.compileReport(stream);
        assertNotNull(report);
        System.out.println("rechnung.jrxml compiled successfully");
    }

    @Test
    void testStatistikTemplateCompiles() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/statistik.jrxml");
        assertNotNull(stream, "statistik.jrxml not found");
        JasperReport report = JasperCompileManager.compileReport(stream);
        assertNotNull(report);
        System.out.println("statistik.jrxml compiled successfully");
    }

    @Test
    void testEinheitSummenTemplateCompiles() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/einheit-summen.jrxml");
        assertNotNull(stream, "einheit-summen.jrxml not found");
        JasperReport report = JasperCompileManager.compileReport(stream);
        assertNotNull(report);
        System.out.println("einheit-summen.jrxml compiled successfully");
    }

    /**
     * Fuellt das Rechnungs-Template mit einer echten {@link RechnungDTO} und exportiert ein PDF.
     *
     * <p><b>Warum zusaetzlich zum Kompilieren:</b> Ein Template kompiliert auch dann, wenn die
     * deklarierten Feldtypen nicht zu der Bean passen, die es spaeter befuellt - der
     * {@code ClassCastException} kommt erst beim Fuellen. Genau das trat beim Wechsel der Betraege
     * von {@code double} auf {@link BigDecimal} auf.
     *
     * <p><b>Warum hier und nicht ueber {@code RechnungPdfService}:</b> Der Service laedt das
     * fertige {@code /reports/rechnung.jasper}, das der {@code jasperreports-maven-plugin} erst in
     * der Phase {@code prepare-package} erzeugt. Bei {@code mvn test} liegt dort noch das Binary
     * des vorherigen Laufs - ein Test darauf pruefte ein veraltetes Artefakt. Deshalb wird hier aus
     * dem {@code .jrxml} kompiliert und unmittelbar gefuellt.
     */
    @Test
    void testRechnungTemplateFuelltBetraegeAlsBigDecimal() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
        assertNotNull(stream, "rechnung.jrxml not found");
        JasperReport report = JasperCompileManager.compileReport(stream);

        RechnungDTO rechnung = testRechnung();
        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        parameters.put("TRANSLATIONS", Map.of());
        // Wie im Betrieb, wenn die QR-Erzeugung scheitert: das Bildelement traegt
        // onErrorType="Blank" und muss null vertragen.
        parameters.put("QR_CODE_IMAGE", null);

        JasperPrint print = JasperFillManager.fillReport(report, parameters,
                new JRBeanCollectionDataSource(rechnung.getTarifZeilen()));
        byte[] pdf = JasperExportManager.exportReportToPdf(print);

        assertTrue(pdf.length > 0, "PDF darf nicht leer sein");
        assertEquals("%PDF", new String(pdf, 0, 4, StandardCharsets.US_ASCII),
                "Ergebnis muss ein PDF sein");
    }

    /**
     * Lange Bezeichnung (50 Zeichen) mit abweichendem Zeitraum bricht um, statt abgeschnitten zu
     * werden; die Werte daneben wachsen mit. Eine Position ueber den ganzen Rechnungszeitraum steht
     * ohne Zeitraum (Specs/RechnungenGenerieren.md).
     */
    @Test
    void testRechnungTemplate_LangeBezeichnungBrichtUm_ZeitraumNurWennAbweichend() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
        assertNotNull(stream, "rechnung.jrxml not found");
        JasperReport report = JasperCompileManager.compileReport(stream);

        String lang = "Strombezug Hochtarif Netz inkl. Abgaben und Gebühr"; // 50 Zeichen
        assertEquals(50, lang.length());
        RechnungDTO rechnung = testRechnung();
        rechnung.addTarifZeile(new TarifZeileDTO(lang,
                LocalDate.of(2026, 2, 1), LocalDate.of(2026, 3, 31),
                new BigDecimal("80"), new BigDecimal("0.34192"), new BigDecimal("27.35360"),
                TarifTyp.VNB));

        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        parameters.put("TRANSLATIONS", Map.of());
        parameters.put("QR_CODE_IMAGE", null);
        JasperPrint print = JasperFillManager.fillReport(report, parameters,
                new JRBeanCollectionDataSource(rechnung.getTarifZeilen()));

        JRPrintText ganzerZeitraum = textMit(print, "ZEV Solarstrom");
        assertEquals("ZEV Solarstrom", ganzerZeitraum.getFullText(),
                "Zeitraum gleich Rechnungszeitraum: nur die Bezeichnung");

        JRPrintText umgebrochen = textMit(print, lang);
        assertEquals(lang + "\n(01.02.2026 - 31.03.2026)", umgebrochen.getFullText());
        assertTrue(umgebrochen.getHeight() > 18,
                "Bezeichnung muss umbrechen und die Zeile erhoehen, war " + umgebrochen.getHeight());

        JRPrintText betrag = textMit(print, "27.35");
        assertEquals(umgebrochen.getY(), betrag.getY(), "Betrag auf derselben Zeile");
        assertEquals(umgebrochen.getHeight(), betrag.getHeight(), "Betrag waechst mit der Zeile");

        byte[] pdf = JasperExportManager.exportReportToPdf(print);
        assertEquals("%PDF", new String(pdf, 0, 4, StandardCharsets.US_ASCII));
    }

    /**
     * Jahrespreis (Specs/Tarifverwaltung.md, FR-6): Menge in Worten, Preis "CHF / Jahr".
     */
    @Test
    void testRechnungTemplate_JahrespreisZeigtMonateUndCHFproJahr() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
        JasperReport report = JasperCompileManager.compileReport(stream);

        RechnungDTO rechnung = testRechnung();
        // Die Einheit setzt im Betrieb der RechnungService; hier direkt
        rechnung.getTarifZeilen().get(0).setMengeEinheit("KWH");
        TarifZeileDTO jahr = new TarifZeileDTO("Messtarif", LocalDate.of(2026, 1, 1), LocalDate.of(2026, 3, 31),
                new BigDecimal("3"), new BigDecimal("120.00000"), new BigDecimal("30"),
                TarifTyp.GRUNDGEBUEHR, "MONAT");
        jahr.setPreisEinheit("JAHR");
        jahr.setMengeEinheit("MONATE");
        rechnung.addTarifZeile(jahr);

        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        parameters.put("TRANSLATIONS", Map.of("MONATE", "Monate", "JAHR", "Jahr", "MONAT", "Monat"));
        parameters.put("QR_CODE_IMAGE", null);
        JasperPrint print = JasperFillManager.fillReport(report, parameters,
                new JRBeanCollectionDataSource(rechnung.getTarifZeilen()));

        assertEquals("3 Monate", textMit(print, "3 Monate").getFullText());
        // Auch die normale Zeile traegt die Einheit (ohne Uebersetzung: der Key)
        assertEquals("123 KWH", textMit(print, "123").getFullText());
        assertEquals("CHF / Jahr", textMit(print, "CHF / Jahr").getFullText());
        assertEquals("120.00000", textMit(print, "120.00000").getFullText());
    }

    /**
     * Grundgebuehr ohne Jahrespreis (Specs/Tarifverwaltung.md, FR-3 und FR-6): Die Preisspalte nennt
     * die Mengeneinheit der Zeile - "CHF / Tag" bzw. "CHF / Monat".
     */
    @Test
    void testRechnungTemplate_OhneJahrespreisZeigtCHFproTagUndMonat() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
        JasperReport report = JasperCompileManager.compileReport(stream);

        RechnungDTO rechnung = testRechnung();
        rechnung.getTarifZeilen().get(0).setMengeEinheit("KWH");
        TarifZeileDTO proTag = new TarifZeileDTO("Messtarif Tag", LocalDate.of(2026, 1, 1),
                LocalDate.of(2026, 3, 31), new BigDecimal("90"), new BigDecimal("0.30000"),
                new BigDecimal("27"), TarifTyp.GRUNDGEBUEHR, "TAG");
        proTag.setMengeEinheit("TAGE");
        rechnung.addTarifZeile(proTag);
        TarifZeileDTO proMonat = new TarifZeileDTO("Messtarif Monat", LocalDate.of(2026, 1, 1),
                LocalDate.of(2026, 3, 31), new BigDecimal("3"), new BigDecimal("8.00000"),
                new BigDecimal("24"), TarifTyp.GRUNDGEBUEHR, "MONAT");
        proMonat.setMengeEinheit("MONATE");
        rechnung.addTarifZeile(proMonat);

        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        parameters.put("TRANSLATIONS", Map.of("TAG", "Tag", "TAGE", "Tage", "MONAT", "Monat",
                "MONATE", "Monate", "KWH", "kWh"));
        parameters.put("QR_CODE_IMAGE", null);
        JasperPrint print = JasperFillManager.fillReport(report, parameters,
                new JRBeanCollectionDataSource(rechnung.getTarifZeilen()));

        assertEquals("CHF / Tag", textMit(print, "CHF / Tag").getFullText());
        assertEquals("CHF / Monat", textMit(print, "CHF / Monat").getFullText());
    }

    // ==================== Anschrift (Specs/Mieterverwaltung.md, FR-4) ====================

    @Test
    void testRechnungTemplate_AnschriftMitZusatz_ZusatzZwischenNameUndStrasse() throws Exception {
        RechnungDTO rechnung = testRechnung();
        rechnung.setMieterZusatz("c/o Firma AG");

        List<JRPrintText> anschrift = anschrift(fuelleRechnungPrint(rechnung));

        assertEquals(List.of("Max Muster", "c/o Firma AG", "Musterstrasse 1", "8000 Zuerich"),
                anschrift.stream().map(JRPrintText::getFullText).toList());
        assertOhneLuecke(anschrift);
    }

    @Test
    void testRechnungTemplate_AnschriftOhneZusatz_StrasseDirektUnterDemNamen() throws Exception {
        for (String leer : new String[] {null, "", "   "}) {
            RechnungDTO rechnung = testRechnung();
            rechnung.setMieterZusatz(leer);

            List<JRPrintText> anschrift = anschrift(fuelleRechnungPrint(rechnung));

            assertEquals(List.of("Max Muster", "Musterstrasse 1", "8000 Zuerich"),
                    anschrift.stream().map(JRPrintText::getFullText).toList(),
                    "Zusatz «" + leer + "»");
            assertOhneLuecke(anschrift);
        }
    }

    @Test
    void testNkRechnungTemplate_AnschriftMitZusatz_ZusatzZwischenNameUndStrasse() throws Exception {
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.setMieterZusatz("c/o Firma AG");

        List<JRPrintText> anschrift = anschrift(fuelleNkPrint(kompiliereNkTemplate(), rechnung));

        assertEquals(List.of("Max Muster", "c/o Firma AG", "Musterstrasse 1", "8000 Zuerich"),
                anschrift.stream().map(JRPrintText::getFullText).toList());
        assertOhneLuecke(anschrift);
    }

    @Test
    void testNkRechnungTemplate_AnschriftOhneZusatz_StrasseDirektUnterDemNamen() throws Exception {
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));

        List<JRPrintText> anschrift = anschrift(fuelleNkPrint(kompiliereNkTemplate(), rechnung));

        assertEquals(List.of("Max Muster", "Musterstrasse 1", "8000 Zuerich"),
                anschrift.stream().map(JRPrintText::getFullText).toList());
        assertOhneLuecke(anschrift);
    }

    /**
     * Ein Feld der Anschrift darf 45 Zeichen lang sein — auch aus breiten Buchstaben wird es ganz
     * gedruckt (notfalls in kleinerer Schrift), nicht abgeschnitten.
     */
    @Test
    void testRechnungTemplates_Anschrift45BreiteZeichen_WirdNichtAbgeschnitten() throws Exception {
        String breit = "W".repeat(45);

        RechnungDTO rechnung = testRechnung();
        rechnung.setMieterName(breit);
        rechnung.setMieterZusatz("M".repeat(45));
        rechnung.setMieterStrasse(breit);
        rechnung.setMieterPlzOrt("8000 " + breit);
        List<JRPrintText> strom = anschrift(fuelleRechnungPrint(rechnung));
        assertEquals(List.of(breit, "M".repeat(45), breit, "8000 " + breit),
                strom.stream().map(JRPrintText::getFullText).toList());

        NkRechnungDTO nk = testNkRechnung(new BigDecimal("812.37"));
        nk.setMieterName(breit);
        nk.setMieterZusatz("M".repeat(45));
        nk.setMieterStrasse(breit);
        nk.setMieterPlzOrt("8000 " + breit);
        List<JRPrintText> nebenkosten = anschrift(fuelleNkPrint(kompiliereNkTemplate(), nk));
        assertEquals(List.of(breit, "M".repeat(45), breit, "8000 " + breit),
                nebenkosten.stream().map(JRPrintText::getFullText).toList());
    }

    /** Der Zahlteil kennt nur Name, Strasse, PLZ und Ort — der Zusatz steht nur in der Anschrift. */
    @Test
    void testRechnungTemplate_ZusatzStehtNurInDerAnschrift() throws Exception {
        RechnungDTO rechnung = testRechnung();
        rechnung.setMieterZusatz("c/o Firma AG");

        String text = gedruckterText(fuelleRechnungPrint(rechnung));

        assertEquals(1, text.split("c/o Firma AG", -1).length - 1,
                "Der Zusatz darf genau einmal gedruckt werden. Gedruckt wurde:\n" + text);
        // Gegenprobe: Anschrift, Empfangsschein und Zahlteil sind gedruckt - sonst bestuende der
        // Test auch ohne Zahlteil. Gezaehlt wird die Strasse, nicht der Name: Dessen Felder im
        // Zahlteil sind knapp bemessen und bleiben mit den Schriften der Testumgebung leer.
        assertEquals(3, text.split("Musterstrasse 1", -1).length - 1, "Gedruckt wurde:\n" + text);
    }

    /** Dasselbe fuer die Nebenkostenrechnung; Nachzahlung, damit der Zahlteil gedruckt wird. */
    @Test
    void testNkRechnungTemplate_ZusatzStehtNurInDerAnschrift() throws Exception {
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.setMieterZusatz("c/o Firma AG");

        String text = gedruckterText(fuelleNkPrint(kompiliereNkTemplate(), rechnung));

        assertEquals(1, text.split("c/o Firma AG", -1).length - 1,
                "Der Zusatz darf genau einmal gedruckt werden. Gedruckt wurde:\n" + text);
        assertEquals(3, text.split("Musterstrasse 1", -1).length - 1, "Gedruckt wurde:\n" + text);
    }

    private JasperPrint fuelleRechnungPrint(RechnungDTO rechnung) throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
        assertNotNull(stream, "rechnung.jrxml not found");
        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        parameters.put("TRANSLATIONS", Map.of());
        parameters.put("QR_CODE_IMAGE", null);
        return JasperFillManager.fillReport(JasperCompileManager.compileReport(stream), parameters,
                new JRBeanCollectionDataSource(rechnung.getTarifZeilen()));
    }

    /**
     * Die gedruckten Zeilen der Anschrift im Kopf der ersten Seite, von oben nach unten.
     *
     * <p>Erkannt an ihrer Spalte: x = 325 im Band plus 20 Seitenrand. Dort steht im Kopf sonst
     * nichts; der Zahlteil am Seitenende liegt bei x = 350. Leere Felder zaehlen nicht — sie
     * drucken nichts.
     */
    private static List<JRPrintText> anschrift(JasperPrint print) {
        List<JRPrintText> zeilen = new ArrayList<>();
        for (JRPrintElement element : print.getPages().get(0).getElements()) {
            if (element instanceof JRPrintText text && text.getX() == 345 && text.getY() < 150
                    && text.getFullText() != null && !text.getFullText().isEmpty()) {
                zeilen.add(text);
            }
        }
        zeilen.sort(Comparator.comparingInt(JRPrintText::getY));
        return zeilen;
    }

    /** Jede Zeile steht eine Zeilenhoehe (15 pt) unter der vorherigen — keine bleibt frei. */
    private static void assertOhneLuecke(List<JRPrintText> anschrift) {
        for (int i = 1; i < anschrift.size(); i++) {
            assertEquals(anschrift.get(i - 1).getY() + 15, anschrift.get(i).getY(),
                    "Luecke vor «" + anschrift.get(i).getFullText() + "»");
        }
    }

    // ==================== Beschriftungen im Zahlteil ====================

    /**
     * Die Beschriftungen von Zahlteil und Empfangsschein kommen alle vor und werden beim Füllen
     * nicht abgeschnitten, in Deutsch wie in Englisch.
     *
     * <p><b>Grenze:</b> Ob ein Text passt, hängt von den Schriften der Umgebung ab. Im Container war
     * «Währung» im Zahlteil abgeschnitten («Währun», Feld 40 pt breit bei 8 pt fett), auf dem
     * Entwicklungsrechner passte derselbe Text - dieser Test war dort auch mit der alten Breite grün.
     * Er fängt also nur grobe Fälle; den Nachweis für die Breite liefert das PDF aus dem Container.
     */
    @Test
    void testRechnungTemplates_BeschriftungenImZahlteil_WerdenNichtAbgeschnitten() throws Exception {
        for (Map<String, String> texte : List.of(QR_TEXTE_DE, QR_TEXTE_EN)) {
            RechnungDTO rechnung = testRechnung();
            Map<String, Object> parameters = new HashMap<>();
            parameters.put("RECHNUNG", rechnung);
            parameters.put("TRANSLATIONS", texte);
            parameters.put("QR_CODE_IMAGE", null);
            InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
            assertBeschriftungenVollstaendig(texte, JasperFillManager.fillReport(
                    JasperCompileManager.compileReport(stream), parameters,
                    new JRBeanCollectionDataSource(rechnung.getTarifZeilen())));

            NkRechnungDTO nk = testNkRechnung(new BigDecimal("812.37"));
            Map<String, Object> nkParameter = new HashMap<>();
            nkParameter.put("RECHNUNG", nk);
            nkParameter.put("TRANSLATIONS", texte);
            nkParameter.put("QR_CODE_IMAGE", null);
            assertBeschriftungenVollstaendig(texte, JasperFillManager.fillReport(kompiliereNkTemplate(),
                    nkParameter, new JRBeanCollectionDataSource(nk.getZeilen())));
        }
    }

    /** Die Texte der Migrationen (Spalten deutsch / englisch) für die Keys des Zahlteils. */
    private static final Map<String, String> QR_TEXTE_DE = Map.of(
            "QR_WAEHRUNG", "Währung", "QR_BETRAG", "Betrag", "QR_ANNAHMESTELLE", "Annahmestelle",
            "QR_EMPFANGSSCHEIN", "Empfangsschein", "QR_ZAHLTEIL", "Zahlteil",
            "QR_KONTO_ZAHLBAR_AN", "Konto / Zahlbar an", "QR_ZAHLBAR_DURCH", "Zahlbar durch",
            "QR_ZUSAETZLICHE_INFOS", "Zusätzliche Informationen");
    private static final Map<String, String> QR_TEXTE_EN = Map.of(
            "QR_WAEHRUNG", "Currency", "QR_BETRAG", "Amount", "QR_ANNAHMESTELLE", "Acceptance point",
            "QR_EMPFANGSSCHEIN", "Receipt", "QR_ZAHLTEIL", "Payment part",
            "QR_KONTO_ZAHLBAR_AN", "Account / Payable to", "QR_ZAHLBAR_DURCH", "Payable by",
            "QR_ZUSAETZLICHE_INFOS", "Additional information");

    /** Jede Beschriftung kommt vor, und keines ihrer Felder schneidet den Text ab. */
    private static void assertBeschriftungenVollstaendig(Map<String, String> texte, JasperPrint print) {
        for (String beschriftung : texte.values()) {
            int gefunden = 0;
            for (JRPrintPage seite : print.getPages()) {
                for (JRPrintElement element : seite.getElements()) {
                    if (element instanceof JRPrintText text && beschriftung.equals(text.getFullText())) {
                        gefunden++;
                        assertNull(text.getTextTruncateIndex(), "«" + beschriftung
                                + "» abgeschnitten im Feld bei x=" + text.getX() + ", Breite " + text.getWidth());
                    }
                }
            }
            assertTrue(gefunden > 0, "Beschriftung fehlt: " + beschriftung);
        }
    }

    /** Erstes Textelement, dessen Text mit {@code anfang} beginnt. */
    private static JRPrintText textMit(JasperPrint print, String anfang) {
        for (JRPrintPage page : print.getPages()) {
            for (JRPrintElement element : page.getElements()) {
                if (element instanceof JRPrintText text && text.getFullText() != null
                        && text.getFullText().startsWith(anfang)) {
                    return text;
                }
            }
        }
        throw new AssertionError("Kein Text beginnt mit: " + anfang);
    }

    /**
     * Rechnung mit einer Tarifzeile und einer Rundungsdifferenz ungleich null - damit auch die
     * bedingte Rundungszeile des Templates ({@code getRundung().signum() != 0}) gefuellt wird und
     * nicht bloss uebersprungen.
     */
    private static RechnungDTO testRechnung() {
        RechnungDTO rechnung = new RechnungDTO();
        rechnung.setEinheitName("Wohnung 1");
        rechnung.setMesspunkt("CH1018601234500000000000000123456");
        rechnung.setMieterId(1L);
        rechnung.setMieterName("Max Muster");
        rechnung.setMieterStrasse("Musterstrasse 1");
        rechnung.setMieterPlzOrt("8000 Zuerich");
        rechnung.setVon(LocalDate.of(2026, 1, 1));
        rechnung.setBis(LocalDate.of(2026, 3, 31));
        rechnung.setErstellungsdatum(LocalDate.of(2026, 4, 1));

        rechnung.addTarifZeile(new TarifZeileDTO("ZEV Solarstrom",
                LocalDate.of(2026, 1, 1), LocalDate.of(2026, 3, 31),
                new BigDecimal("123"), new BigDecimal("0.20000"), new BigDecimal("24.60000"),
                TarifTyp.ZEV));

        rechnung.setTotalBetrag(new BigDecimal("24.60000"));
        rechnung.setEndBetrag(new BigDecimal("24.60"));
        rechnung.setRundung(new BigDecimal("-0.00500"));

        rechnung.setZahlungsfrist("30 Tage");
        rechnung.setIban("CH93 0076 2011 6238 5295 7");
        rechnung.setStellerName("ZEV Musterhaus");
        rechnung.setStellerStrasse("Sonnenweg 5");
        rechnung.setStellerPlzOrt("3000 Bern");
        return rechnung;
    }

    // ==================== Nebenkostenrechnung ====================

    @Test
    void testNkRechnungTemplateCompiles() throws Exception {
        InputStream stream = getClass().getResourceAsStream("/reports/nk-rechnung.jrxml");
        assertNotNull(stream, "nk-rechnung.jrxml not found");
        JasperReport report = JasperCompileManager.compileReport(stream);
        assertNotNull(report);
        System.out.println("nk-rechnung.jrxml compiled successfully");
    }

    /**
     * Fuellt das NK-Template mit einer Nachzahlung — der Fall, in dem der QR-Zahlteil gedruckt
     * wird und alle Betragsfelder belegt sind.
     *
     * <p>Zum Warum siehe {@link #testRechnungTemplateFuelltBetraegeAlsBigDecimal()}: Ein Template
     * kompiliert auch mit falschen Feldtypen, der Fehler kommt erst beim Fuellen.
     */
    @Test
    void testNkRechnungTemplateFuelltNachzahlung() throws Exception {
        JasperReport report = kompiliereNkTemplate();
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));

        byte[] pdf = fuelleNk(report, rechnung);

        assertTrue(pdf.length > 0, "PDF darf nicht leer sein");
        assertEquals("%PDF", new String(pdf, 0, 4, StandardCharsets.US_ASCII),
                "Ergebnis muss ein PDF sein");
    }

    /**
     * Dasselbe Template mit einem <b>Guthaben</b>.
     *
     * <p>Eigener Test, weil hier andere Zweige des Templates greifen: Der ganze
     * {@code lastPageFooter} faellt ueber {@code printWhenExpression} weg, die Saldozeile
     * beschriftet sich als Guthaben, und der Hinweis „keine Forderung" erscheint. Ein Fehler in
     * einem dieser Ausdruecke waere im Nachzahlungsfall unsichtbar.
     */
    @Test
    void testNkRechnungTemplateFuelltGuthaben() throws Exception {
        JasperReport report = kompiliereNkTemplate();
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("-120.03"));

        byte[] pdf = fuelleNk(report, rechnung);

        assertEquals("%PDF", new String(pdf, 0, 4, StandardCharsets.US_ASCII),
                "Ergebnis muss ein PDF sein");
    }

    /**
     * Akonto-Zeile <b>mit</b> Korrektur — der Ausdruck fragt die Korrektur nach ihrem Vorzeichen
     * und wird nur in diesem Fall vollstaendig ausgewertet.
     *
     * <p>Eigener Test, weil der Zweig sonst nie laeuft: Die uebrigen Fuelltests tragen eine
     * Korrektur von 0. Ein Fehler im Ausdruck — etwa ein {@code null} auf der Korrektur — faellt
     * ausserdem erst beim Fuellen auf, nicht beim Kompilieren.
     */
    @Test
    void testNkRechnungTemplateFuelltAkontoKorrektur() throws Exception {
        JasperReport report = kompiliereNkTemplate();
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.setAkontoAnzahlMonate(new BigDecimal("13"));
        rechnung.setAkontoBetragProMonat(new BigDecimal("130.00"));
        rechnung.setAkontoKorrektur(new BigDecimal("-50.00"));

        String text = gedruckterText(fuelleNkPrint(report, rechnung));

        assertTrue(text.contains("(13 x 130.00, -50.00)"),
                "Die Korrektur muss in der Akonto-Zeile stehen. Gedruckt wurde:\n" + text);
    }

    /** Ohne Korrektur bleibt die Klammer bei der Herleitung — eine „0.00" erklaert nichts. */
    @Test
    void testNkRechnungTemplateOhneAkontoKorrektur() throws Exception {
        JasperReport report = kompiliereNkTemplate();
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.setAkontoAnzahlMonate(new BigDecimal("12"));
        rechnung.setAkontoBetragProMonat(new BigDecimal("50.00"));
        rechnung.setAkontoKorrektur(BigDecimal.ZERO);

        String text = gedruckterText(fuelleNkPrint(report, rechnung));

        assertTrue(text.contains("(12 x 50.00)"), "Gedruckt wurde:\n" + text);
        // Auf das Komma pruefen, nicht auf "0.00": Die Herleitung selbst endet auf "50.00)".
        assertFalse(text.contains(", 0.00)"), "Eine Korrektur von 0 darf nicht erscheinen");
    }

    /**
     * Zahlenformat nach {@code Specs/generell.md}: Punkt als Dezimal-, ASCII-Hochkomma als
     * Tausendertrenner. Ein {@code pattern} im Template oder ein {@code String.format} ohne
     * {@code Locale.ROOT} liefert je Umgebung ein Komma — und faellt auf einer Maschine mit
     * anderer Locale erst im Betrieb auf.
     */
    @Test
    void testNkRechnungTemplateFormatiertBetraegeSchweizerisch() throws Exception {
        JasperReport report = kompiliereNkTemplate();
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("1234.57"));
        rechnung.setKostentotal(new BigDecimal("1234.57"));

        String text = gedruckterText(fuelleNkPrint(report, rechnung));

        assertTrue(text.contains("1'234.55"),
                "Der zahlbare Betrag muss als 1'234.55 erscheinen. Gedruckt wurde:\n" + text);
        assertFalse(text.contains("1,234"), "Kein Komma als Tausendertrenner");
    }

    // ==================== Betrag im Zahlteil, Guthaben, Prozentspalte ====================

    /**
     * Der Betrag in Empfangsschein und Zahlteil trägt ein Leerzeichen als Tausendertrenner und einen
     * Punkt als Dezimalzeichen - in jeder Locale der JVM. Vorher formatierte ein {@code pattern} im
     * Template und lieferte je nach Umgebung «1.234,55», «1,234.55» oder «1’234.55».
     */
    @Test
    void testRechnungTemplates_BetragImZahlteil_LeerzeichenAlsTausendertrennerInJederLocale() throws Exception {
        java.util.Locale vorher = java.util.Locale.getDefault();
        try {
            for (java.util.Locale locale : new java.util.Locale[]{java.util.Locale.GERMANY,
                    java.util.Locale.US, java.util.Locale.forLanguageTag("de-CH")}) {
                java.util.Locale.setDefault(locale);

                RechnungDTO rechnung = testRechnung();
                rechnung.setEndBetrag(new BigDecimal("1234.55"));
                String strom = gedruckterText(fuelleRechnungPrint(rechnung));
                assertEquals(2, strom.split("\n1 234\\.55\n", -1).length - 1,
                        locale + ": Stromrechnung, Betrag in Empfangsschein und Zahlteil. Gedruckt:\n" + strom);

                NkRechnungDTO nk = testNkRechnung(new BigDecimal("1234.57"));
                String nebenkosten = gedruckterText(fuelleNkPrint(kompiliereNkTemplate(), nk));
                assertEquals(2, nebenkosten.split("\n1 234\\.55\n", -1).length - 1,
                        locale + ": NK-Rechnung, Betrag in Empfangsschein und Zahlteil. Gedruckt:\n" + nebenkosten);
            }
        } finally {
            java.util.Locale.setDefault(vorher);
        }
    }

    /** Bei einem Guthaben gibt es nichts einzuzahlen: weder Empfangsschein noch Zahlteil. */
    @Test
    void testNkRechnungTemplate_Guthaben_OhneZahlteilUndEmpfangsschein() throws Exception {
        JasperPrint guthaben = fuelleNkPrintMitTexten(testNkRechnung(new BigDecimal("-120.03")));
        JasperPrint genauNull = fuelleNkPrintMitTexten(testNkRechnung(BigDecimal.ZERO));
        JasperPrint nachzahlung = fuelleNkPrintMitTexten(testNkRechnung(new BigDecimal("812.37")));

        for (JasperPrint print : List.of(guthaben, genauNull)) {
            for (JRPrintPage seite : print.getPages()) {
                assertEquals(0, zaehle(seite, "Zahlteil"));
                assertEquals(0, zaehle(seite, "Empfangsschein"));
                assertEquals(0, zaehle(seite, "Konto / Zahlbar an"));
            }
        }
        // Gegenprobe: Bei einer Nachzahlung stehen sie da.
        assertEquals(1, zaehle(nachzahlung.getPages().get(0), "Zahlteil"));
        assertEquals(1, zaehle(nachzahlung.getPages().get(0), "Empfangsschein"));
    }

    /** Die Prozentspalte zeigt zwei Nachkommastellen, gerundet. */
    @Test
    void testNkRechnungTemplate_Prozentspalte_ZweiNachkommastellen() throws Exception {
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.getZeilen().get(2).setProzentsatz(new BigDecimal("11.116"));

        String text = gedruckterText(fuelleNkPrint(kompiliereNkTemplate(), rechnung));

        assertTrue(text.contains("\n11.12 %\n"), "Gedruckt wurde:\n" + text);
        assertFalse(text.contains("11.116"), "Der ungerundete Wert darf nicht erscheinen");
    }

    // ==================== Seitenumbruch der Stromrechnung ====================

    /**
     * Die Kopfzeile der Tarifzeilen steht nur auf Seiten, die Tarifzeilen tragen - nicht über einem
     * Zahlteil, der allein auf die nächste Seite gerutscht ist. Geprüft für 1 bis 40 Zeilen, damit
     * beide Fälle sicher vorkommen: Zahlteil allein auf einer Seite und Zeilen über zwei Seiten.
     */
    @Test
    void testRechnungTemplate_KopfzeileNurAufSeitenMitTarifzeilen() throws Exception {
        boolean zahlteilAllein = false;
        boolean zeilenAufFolgeseite = false;
        for (int anzahl = 1; anzahl <= 40; anzahl++) {
            RechnungDTO rechnung = testRechnung();
            rechnung.getTarifZeilen().clear();
            for (int i = 1; i <= anzahl; i++) {
                rechnung.addTarifZeile(new TarifZeileDTO("Position " + i,
                        LocalDate.of(2026, 1, 1), LocalDate.of(2026, 3, 31),
                        new BigDecimal("10"), new BigDecimal("0.20000"), new BigDecimal("2.00000"),
                        TarifTyp.ZEV));
            }
            Map<String, Object> parameters = new HashMap<>();
            parameters.put("RECHNUNG", rechnung);
            Map<String, String> texte = new HashMap<>(QR_TEXTE_DE);
            texte.put("BEZEICHNUNG", "Bezeichnung");
            parameters.put("TRANSLATIONS", texte);
            parameters.put("QR_CODE_IMAGE", null);
            InputStream stream = getClass().getResourceAsStream("/reports/rechnung.jrxml");
            JasperPrint print = JasperFillManager.fillReport(JasperCompileManager.compileReport(stream),
                    parameters, new JRBeanCollectionDataSource(rechnung.getTarifZeilen()));

            for (int seite = 0; seite < print.getPages().size(); seite++) {
                JRPrintPage inhalt = print.getPages().get(seite);
                boolean hatZeilen = inhalt.getElements().stream().anyMatch(e -> e instanceof JRPrintText t
                        && t.getFullText() != null && t.getFullText().startsWith("Position "));
                assertEquals(hatZeilen ? 1 : 0, zaehle(inhalt, "Bezeichnung"),
                        anzahl + " Zeilen, Seite " + (seite + 1) + ": Kopfzeile genau dann, wenn Tarifzeilen folgen");
                if (seite > 0 && !hatZeilen && zaehle(inhalt, "Zahlteil") == 1) {
                    zahlteilAllein = true;
                }
                if (seite > 0 && hatZeilen) {
                    zeilenAufFolgeseite = true;
                }
            }
        }
        assertTrue(zahlteilAllein, "Der Fall «Zahlteil allein auf einer Folgeseite» kam nicht vor");
        assertTrue(zeilenAufFolgeseite, "Der Fall «Tarifzeilen auf einer Folgeseite» kam nicht vor");
    }

    // ==================== Seitenumbruch und Zahlteil der Nebenkostenrechnung ====================

    /**
     * Rutscht nur der Zahlteil auf eine zweite Seite, steht dort keine Tabellenkopfzeile: Sie
     * gehört zu den Positionszeilen, und davon folgt keine mehr.
     *
     * <p>Der Zahlteil braucht 250 pt am Seitenende. Mit 13 Positionen passen Zeilen und Summen auf
     * Seite 1, der Zahlteil aber nicht mehr - Seite 2 trug oben nur die Kopfzeile ohne Zeilen.
     */
    @Test
    void testNkRechnungTemplate_ZahlteilAlleinAufSeite2_OhneTabellenkopf() throws Exception {
        JasperPrint print = fuelleNkPrintMitTexten(nkRechnungMitZeilen(13));

        assertEquals(2, print.getPages().size(), "Erwartet: Positionen auf Seite 1, Zahlteil auf Seite 2");
        assertEquals(1, zaehle(print.getPages().get(0), "Bezeichnung"));
        assertEquals(0, zaehle(print.getPages().get(1), "Bezeichnung"),
                "Auf der Seite des Zahlteils darf keine Tabellenkopfzeile stehen");
        assertEquals(1, zaehle(print.getPages().get(1), "Zahlteil"));
        assertEquals(0, zaehle(print.getPages().get(1), "Position 13"), "Alle Positionen stehen auf Seite 1");
    }

    /** Gehen die Positionen selbst über die Seite, wiederholt sich die Kopfzeile über ihnen. */
    @Test
    void testNkRechnungTemplate_PositionenUeberZweiSeiten_KopfzeileAufBeiden() throws Exception {
        JasperPrint print = fuelleNkPrintMitTexten(nkRechnungMitZeilen(45));

        assertTrue(print.getPages().size() >= 2);
        assertEquals(1, zaehle(print.getPages().get(0), "Bezeichnung"));
        assertEquals(1, zaehle(print.getPages().get(1), "Bezeichnung"),
                "Über den Positionen der zweiten Seite fehlt die Kopfzeile");
        assertEquals(1, zaehle(print.getPages().get(0), "Position 1"));
        assertTrue(zaehle(print.getPages().get(1), "Position 45") == 1
                || zaehle(print.getPages().get(print.getPages().size() - 1), "Position 45") == 1);
    }

    /** Wenige Positionen: alles auf einer Seite, mit Kopfzeile und Zahlteil. */
    @Test
    void testNkRechnungTemplate_WenigePositionen_EineSeite() throws Exception {
        JasperPrint print = fuelleNkPrintMitTexten(nkRechnungMitZeilen(3));

        assertEquals(1, print.getPages().size());
        assertEquals(1, zaehle(print.getPages().get(0), "Bezeichnung"));
        assertEquals(1, zaehle(print.getPages().get(0), "Zahlteil"));
    }

    /**
     * «Zusätzliche Informationen» im Zahlteil: derselbe Text wie im QR-Code, ohne das Wort
     * «Nebenkosten» zu verdoppeln, und auf einer Zeile.
     */
    @Test
    void testNkRechnungTemplate_MitteilungImZahlteil_OhneDoppelungUndNichtAbgeschnitten() throws Exception {
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.setBezeichnung("Nebenkostenabrechnung 2026");

        JasperPrint print = fuelleNkPrintMitTexten(rechnung);

        assertEquals("Nebenkostenabrechnung 2026", rechnung.getZahlteilMitteilung());
        // einmal als Untertitel im Kopf, einmal im Zahlteil
        JRPrintText imZahlteil = null;
        for (JRPrintElement element : print.getPages().get(0).getElements()) {
            if (element instanceof JRPrintText text && "Nebenkostenabrechnung 2026".equals(text.getFullText())
                    && text.getX() == 350) {
                imZahlteil = text;
            }
        }
        assertNotNull(imZahlteil, "Mitteilung fehlt im Zahlteil");
        assertNull(imZahlteil.getTextTruncateIndex(), "Mitteilung abgeschnitten");
    }

    @Test
    void zahlteilMitteilung_StelltNebenkostenVoran_AusserDieBezeichnungNenntSieSelbst() {
        NkRechnungDTO rechnung = new NkRechnungDTO();

        rechnung.setBezeichnung("2026");
        assertEquals("Nebenkosten 2026", rechnung.getZahlteilMitteilung());
        rechnung.setBezeichnung("  Abrechnung Mutachstrasse 2026 ");
        assertEquals("Nebenkosten Abrechnung Mutachstrasse 2026", rechnung.getZahlteilMitteilung());
        rechnung.setBezeichnung("Nebenkostenabrechnung 2026");
        assertEquals("Nebenkostenabrechnung 2026", rechnung.getZahlteilMitteilung());
        rechnung.setBezeichnung("NEBENKOSTEN 2026");
        assertEquals("NEBENKOSTEN 2026", rechnung.getZahlteilMitteilung());
        rechnung.setBezeichnung(null);
        assertEquals("Nebenkosten", rechnung.getZahlteilMitteilung());
        rechnung.setBezeichnung("   ");
        assertEquals("Nebenkosten", rechnung.getZahlteilMitteilung());
    }

    /** NK-Rechnung mit Nachzahlung (also mit Zahlteil) und {@code anzahl} Positionen «Position n». */
    private static NkRechnungDTO nkRechnungMitZeilen(int anzahl) {
        NkRechnungDTO rechnung = testNkRechnung(new BigDecimal("812.37"));
        rechnung.getZeilen().clear();
        for (int i = 1; i <= anzahl; i++) {
            NkRechnungZeileDTO zeile = new NkRechnungZeileDTO();
            zeile.setBezeichnung("Position " + i);
            zeile.setBetrag(new BigDecimal("10.00"));
            rechnung.getZeilen().add(zeile);
        }
        return rechnung;
    }

    /** Füllt das NK-Template mit den Texten der Kopfzeile und des Zahlteils statt leerer Übersetzungen. */
    private static JasperPrint fuelleNkPrintMitTexten(NkRechnungDTO rechnung) throws Exception {
        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        Map<String, String> texte = new HashMap<>(QR_TEXTE_DE);
        texte.put("BEZEICHNUNG", "Bezeichnung");
        parameters.put("TRANSLATIONS", texte);
        parameters.put("QR_CODE_IMAGE", null);
        return JasperFillManager.fillReport(kompiliereNkTemplate(), parameters,
                new JRBeanCollectionDataSource(rechnung.getZeilen()));
    }

    /** Anzahl Textelemente der Seite mit genau diesem Text. */
    private static int zaehle(JRPrintPage seite, String text) {
        int anzahl = 0;
        for (JRPrintElement element : seite.getElements()) {
            if (element instanceof JRPrintText t && text.equals(t.getFullText())) {
                anzahl++;
            }
        }
        return anzahl;
    }

    private static JasperReport kompiliereNkTemplate() throws Exception {
        InputStream stream = JasperTemplateCompileTest.class
                .getResourceAsStream("/reports/nk-rechnung.jrxml");
        assertNotNull(stream, "nk-rechnung.jrxml not found");
        return JasperCompileManager.compileReport(stream);
    }

    private static byte[] fuelleNk(JasperReport report, NkRechnungDTO rechnung) throws Exception {
        return JasperExportManager.exportReportToPdf(fuelleNkPrint(report, rechnung));
    }

    private static JasperPrint fuelleNkPrint(JasperReport report, NkRechnungDTO rechnung)
            throws Exception {
        Map<String, Object> parameters = new HashMap<>();
        parameters.put("RECHNUNG", rechnung);
        parameters.put("TRANSLATIONS", Map.of());
        // Wie im Betrieb, wenn die QR-Erzeugung scheitert oder ein Guthaben vorliegt:
        // das Bildelement traegt onErrorType="Blank" und muss null vertragen.
        parameters.put("QR_CODE_IMAGE", null);

        return JasperFillManager.fillReport(report, parameters,
                new JRBeanCollectionDataSource(rechnung.getZeilen()));
    }

    /**
     * Der gedruckte Text des Berichts.
     *
     * <p>Erst damit pruefen die Fuelltests, was auf dem Papier <b>steht</b>, und nicht nur, dass
     * das Fuellen nicht abbricht. Die Baender setzen ihre Elemente direkt, ohne Rahmen — eine
     * Rekursion ueber {@code JRPrintFrame} braucht es hier deshalb nicht.
     */
    private static String gedruckterText(JasperPrint print) {
        StringBuilder text = new StringBuilder();
        for (JRPrintPage seite : print.getPages()) {
            for (JRPrintElement element : seite.getElements()) {
                if (element instanceof JRPrintText t) {
                    text.append(t.getFullText()).append('\n');
                }
            }
        }
        return text.toString();
    }

    /**
     * NK-Rechnung mit einer Zeile je Positionsart, damit auch die Spalten getroffen werden, die
     * nur eine Art fuellt (Menge, Preis, Prozentsatz).
     *
     * @param saldo ungerundeter Saldo; er bestimmt Rundung und Endbetrag
     */
    private static NkRechnungDTO testNkRechnung(BigDecimal saldo) {
        NkRechnungDTO rechnung = new NkRechnungDTO();
        rechnung.setAbrechnungId(12L);
        rechnung.setBezeichnung("Nebenkosten 2026");
        rechnung.setVon(LocalDate.of(2026, 1, 1));
        rechnung.setBis(LocalDate.of(2026, 12, 31));
        rechnung.setErstellungsdatum(LocalDate.of(2027, 1, 15));

        rechnung.setMieterId(45L);
        rechnung.setMieterName("Max Muster");
        rechnung.setMieterStrasse("Musterstrasse 1");
        rechnung.setMieterPlzOrt("8000 Zuerich");

        NkRechnungZeileDTO umlage = new NkRechnungZeileDTO();
        umlage.setBezeichnung("Allgemeinstrom");
        umlage.setBetrag(new BigDecimal("240.55"));
        rechnung.getZeilen().add(umlage);

        NkRechnungZeileDTO verbrauch = new NkRechnungZeileDTO();
        verbrauch.setBezeichnung("Wasser");
        verbrauch.setMengeneinheit("M3");
        verbrauch.setMenge(new BigDecimal("34.500"));
        verbrauch.setBetragProEinheit(new BigDecimal("1.8500"));
        verbrauch.setBetrag(new BigDecimal("63.83"));
        rechnung.getZeilen().add(verbrauch);

        NkRechnungZeileDTO zuschlag = new NkRechnungZeileDTO();
        zuschlag.setBezeichnung("Verwaltungskosten");
        zuschlag.setProzentsatz(new BigDecimal("3.00"));
        zuschlag.setBetrag(new BigDecimal("9.13"));
        rechnung.getZeilen().add(zuschlag);

        rechnung.setKostentotal(new BigDecimal("313.51"));
        rechnung.setAkontoAnzahlMonate(new BigDecimal("12"));
        rechnung.setAkontoBetragProMonat(new BigDecimal("50.00"));
        rechnung.setAkontoKorrektur(BigDecimal.ZERO);
        rechnung.setAkontoTotal(new BigDecimal("600.00"));

        BigDecimal endBetrag = RechnungService.roundTo5Rappen(saldo);
        rechnung.setSaldo(saldo);
        rechnung.setEndBetrag(endBetrag);
        rechnung.setRundung(endBetrag.subtract(saldo));

        rechnung.setZahlungsfrist("30 Tage");
        rechnung.setIban("CH93 0076 2011 6238 5295 7");
        rechnung.setStellerName("ZEV Musterhaus");
        rechnung.setStellerStrasse("Sonnenweg 5");
        rechnung.setStellerPlzOrt("3000 Bern");
        return rechnung;
    }
}
