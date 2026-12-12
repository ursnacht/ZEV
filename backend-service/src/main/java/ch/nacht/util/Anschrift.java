package ch.nacht.util;

import java.util.Arrays;
import java.util.List;

/**
 * Zeilen einer Anschrift auf der Rechnung ({@code reports/rechnung.jrxml},
 * {@code reports/nk-rechnung.jrxml}; Specs/Mieterverwaltung.md, FR-4).
 *
 * <p>Leere Teile fallen weg, die folgenden rücken nach: Ein Mieter ohne Zusatz hat die Strasse
 * direkt unter dem Namen, ohne Leerzeile dazwischen.
 *
 * <p>In Java statt als Ausdruck im Template, damit die Regel testbar ist: Ein Template-Ausdruck
 * fällt erst beim Füllen auf, und auch dann nur, wenn der Testfall die Bedingung trifft.
 */
public final class Anschrift {

    private Anschrift() {
    }

    /**
     * Die Teile der Anschrift in der gegebenen Reihenfolge, ohne die leeren.
     *
     * @param teile z.B. Name, Zusatz, Strasse, «PLZ Ort»; einzelne dürfen {@code null} oder leer sein
     * @return die nicht leeren Teile, je ohne Leerzeichen am Rand
     */
    public static List<String> zeilen(String... teile) {
        return Arrays.stream(teile)
                .filter(teil -> teil != null && !teil.isBlank())
                .map(String::trim)
                .toList();
    }

    /**
     * Eine einzelne Zeile der Anschrift — für die Textfelder des Templates, die an festen
     * Positionen untereinander stehen.
     *
     * @param index Zeile, ab 0
     * @param teile wie bei {@link #zeilen(String...)}
     * @return der Text der Zeile oder {@code null}, wenn die Anschrift weniger Zeilen hat
     */
    public static String zeile(int index, String... teile) {
        List<String> zeilen = zeilen(teile);
        return index >= 0 && index < zeilen.size() ? zeilen.get(index) : null;
    }
}
