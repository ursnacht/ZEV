package ch.nacht.service;

import ch.nacht.dto.RechnungDTO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.test.util.ReflectionTestUtils;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit-Tests für die Formatierer des Schweizer QR-Zahlteils in {@link RechnungPdfService}.
 *
 * <p>Beide Methoden sind {@code static} und rein — sie brauchen weder Spring noch das
 * Jasper-Template. Getestet wird genau das, was {@code JasperTemplateCompileTest} <b>nicht</b>
 * abdeckt: Der Kompiliertest prüft, dass das Template übersetzbar ist, nicht was darin steht.
 *
 * <p>Warum das zählt: Ein falsch formatierter Betrag oder eine falsch gruppierte IBAN im
 * QR-Zahlteil ergibt eine Rechnung, die der Zahlungsempfänger nicht einlesen kann — der Fehler
 * fällt erst beim Kunden auf.
 */
public class RechnungPdfServiceTest {

    // ==================== QR-Code (qrbill-generator) ====================

    /**
     * Der QR-Code entsteht wirklich. {@code generateQrCodePng} fängt jeden Fehler ab und liefert
     * dann {@code null} - die Rechnung käme ohne QR-Code heraus, ohne dass ein Test rot würde. Nach
     * einem Update von qrbill-generator ist das der Nachweis, dass die Bibliothek noch liefert.
     */
    @Test
    void generateQrCodePng_GueltigeRechnung_LiefertQuadratischesPng() throws Exception {
        byte[] png = ReflectionTestUtils.invokeMethod(new RechnungPdfService(null), "generateQrCodePng", rechnung());

        assertNotNull(png, "QR-Code wurde nicht erzeugt");
        BufferedImage bild = ImageIO.read(new ByteArrayInputStream(png));
        assertNotNull(bild, "Kein lesbares Bild");
        assertEquals(bild.getWidth(), bild.getHeight());
        // 261 px wie mit qrbill-generator 3.4.0 - das Template skaliert das Bild in den Zahlteil
        assertEquals(261, bild.getWidth());
        // Ein QR-Code hat dunkle und helle Module - kein leeres und kein einfarbiges Bild
        int dunkel = 0;
        int hell = 0;
        for (int x = 0; x < bild.getWidth(); x++) {
            for (int y = 0; y < bild.getHeight(); y++) {
                int farbe = bild.getRGB(x, y);
                boolean deckend = (farbe >>> 24) > 0;
                if (deckend && (farbe & 0xFFFFFF) == 0) {
                    dunkel++;
                } else {
                    hell++;
                }
            }
        }
        int pixel = bild.getWidth() * bild.getHeight();
        assertTrue(dunkel > pixel / 5 && hell > pixel / 5,
                "Erwartet dunkle und helle Module, dunkel=" + dunkel + ", hell=" + hell);
    }

    /** Eine IBAN, die keine ist, ergibt keinen QR-Code - und keinen Abbruch der Rechnung. */
    @Test
    void generateQrCodePng_UngueltigeIban_LiefertNull() {
        RechnungDTO rechnung = rechnung();
        rechnung.setIban("CH00 0000 0000 0000 0000 0");

        byte[] png = ReflectionTestUtils.invokeMethod(new RechnungPdfService(null), "generateQrCodePng", rechnung);

        assertNull(png);
    }

    private static RechnungDTO rechnung() {
        RechnungDTO rechnung = new RechnungDTO();
        rechnung.setEinheitName("Wohnung 1");
        rechnung.setEndBetrag(new BigDecimal("24.60"));
        rechnung.setIban("CH93 0076 2011 6238 5295 7");
        rechnung.setStellerName("ZEV Musterhaus");
        rechnung.setStellerStrasse("Sonnenweg 5");
        rechnung.setStellerPlzOrt("3000 Bern");
        rechnung.setMieterName("Max Muster");
        rechnung.setMieterStrasse("Musterstrasse 1");
        rechnung.setMieterPlzOrt("8000 Zürich");
        return rechnung;
    }

    // ==================== formatIban ====================

    @Test
    void formatIban_SchweizerIban_GruppiertZuViererbloecken() {
        // Beispiel aus dem Javadoc der Methode
        assertThat(RechnungPdfService.formatIban("CH1234567890123456789"),
                is("CH12 3456 7890 1234 5678 9"));
    }

    @Test
    void formatIban_BereitsFormatiert_BleibtUnveraendert() {
        // Vorhandene Leerzeichen werden zuerst entfernt, danach neu gruppiert
        assertThat(RechnungPdfService.formatIban("CH12 3456 7890 1234 5678 9"),
                is("CH12 3456 7890 1234 5678 9"));
    }

    @Test
    void formatIban_UnregelmaessigeLeerzeichen_WerdenNormalisiert() {
        assertThat(RechnungPdfService.formatIban("CH12   34567890 123456789"),
                is("CH12 3456 7890 1234 5678 9"));
    }

    @Test
    void formatIban_Null_ReturnsEmptyString() {
        // Kein NPE im PDF-Lauf: Ohne IBAN bleibt das Feld leer
        assertThat(RechnungPdfService.formatIban(null), is(""));
    }

    @Test
    void formatIban_LeererString_ReturnsEmptyString() {
        assertThat(RechnungPdfService.formatIban(""), is(""));
    }

    @ParameterizedTest
    @CsvSource({
            "'C', 'C'",
            "'CH', 'CH'",
            "'CH12', 'CH12'",
            "'CH123', 'CH12 3'",
            "'CH1234', 'CH12 34'"
    })
    void formatIban_KuerzerAlsEinBlock_GruppiertKorrekt(String eingabe, String erwartet) {
        assertThat(RechnungPdfService.formatIban(eingabe), is(erwartet));
    }

    // ==================== formatBetragQrBill ====================

    @ParameterizedTest
    @CsvSource({
            "0,           '0.00'",
            "5,           '5.00'",
            "12.5,        '12.50'",
            "999.99,      '999.99'",
            "1000,        '1 000.00'",
            "1234.5,      '1 234.50'",
            "12345.67,    '12 345.67'",
            "1234567.89,  '1 234 567.89'"
    })
    void formatBetragQrBill_FormatiertMitLeerzeichenUndZweiNachkommastellen(BigDecimal betrag, String erwartet) {
        assertThat(RechnungPdfService.formatBetragQrBill(betrag), is(erwartet));
    }

    @Test
    void formatBetragQrBill_TausendertrennerIstEinNormalesLeerzeichen() {
        // Entscheidend für den QR-Zahlteil: ein gewöhnliches Leerzeichen (U+0020). Ein geschütztes
        // Leerzeichen (U+00A0) sieht identisch aus, wird von Lesegeräten aber nicht akzeptiert -
        // deshalb wird hier das Zeichen selbst geprüft und nicht nur die Zeichenkette verglichen.
        String formatiert = RechnungPdfService.formatBetragQrBill(new BigDecimal("1234.50"));

        assertEquals(' ', formatiert.charAt(1),
                "Tausendertrenner muss ein normales Leerzeichen sein, kein geschütztes");
        assertThat(formatiert, is("1 234.50"));
    }

    @Test
    void formatBetragQrBill_DezimaltrennerIstEinPunkt() {
        String formatiert = RechnungPdfService.formatBetragQrBill(new BigDecimal("7.25"));

        assertEquals('.', formatiert.charAt(1),
                "Dezimaltrenner muss ein Punkt sein - ein Komma wäre im QR-Zahlteil unzulässig");
    }

    @Test
    void formatBetragQrBill_MehrAlsZweiNachkommastellen_WirdGerundet() {
        // Rechnungsbetraege sind auf 5 Rappen gerundet; ein laengerer Wert darf den Zahlteil
        // trotzdem nicht sprengen.
        assertThat(RechnungPdfService.formatBetragQrBill(new BigDecimal("10.999")), is("11.00"));
        assertThat(RechnungPdfService.formatBetragQrBill(new BigDecimal("10.001")), is("10.00"));
    }

    @Test
    void formatBetragQrBill_Null_FormatiertAlsNullKommaNull() {
        // Eine Rechnung ueber 0.00 ist fachlich moeglich (alle Mengen null) und darf kein
        // leeres Betragsfeld ergeben
        assertThat(RechnungPdfService.formatBetragQrBill(BigDecimal.ZERO), is("0.00"));
    }

}
