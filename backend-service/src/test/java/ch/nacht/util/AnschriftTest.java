package ch.nacht.util;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** Specs/Mieterverwaltung.md, FR-4: Anschrift ohne Lücke. */
class AnschriftTest {

    @Test
    void zeilen_MitZusatz_VierZeilenInReihenfolge() {
        assertEquals(List.of("Max Muster", "c/o Firma AG", "Musterweg 5", "3000 Bern"),
                Anschrift.zeilen("Max Muster", "c/o Firma AG", "Musterweg 5", "3000 Bern"));
    }

    @Test
    void zeilen_ZusatzNull_StrasseRuecktNach() {
        assertEquals(List.of("Max Muster", "Musterweg 5", "3000 Bern"),
                Anschrift.zeilen("Max Muster", null, "Musterweg 5", "3000 Bern"));
    }

    @Test
    void zeilen_ZusatzLeerOderNurLeerzeichen_FaelltWeg() {
        assertEquals(List.of("Max Muster", "Musterweg 5", "3000 Bern"),
                Anschrift.zeilen("Max Muster", "", "Musterweg 5", "3000 Bern"));
        assertEquals(List.of("Max Muster", "Musterweg 5", "3000 Bern"),
                Anschrift.zeilen("Max Muster", "   ", "Musterweg 5", "3000 Bern"));
    }

    @Test
    void zeilen_LeerzeichenAmRand_WerdenEntfernt() {
        assertEquals(List.of("Max Muster", "c/o Firma AG"),
                Anschrift.zeilen("Max Muster", "  c/o Firma AG "));
    }

    @Test
    void zeilen_AllesLeer_LeereListe() {
        assertEquals(List.of(), Anschrift.zeilen(null, null, null, null));
    }

    @Test
    void zeile_LiefertDieZeileAmIndex() {
        assertEquals("Max Muster", Anschrift.zeile(0, "Max Muster", null, "Musterweg 5", "3000 Bern"));
        assertEquals("Musterweg 5", Anschrift.zeile(1, "Max Muster", null, "Musterweg 5", "3000 Bern"));
        assertEquals("3000 Bern", Anschrift.zeile(2, "Max Muster", null, "Musterweg 5", "3000 Bern"));
    }

    @Test
    void zeile_HinterDerLetztenZeile_Null() {
        assertNull(Anschrift.zeile(3, "Max Muster", null, "Musterweg 5", "3000 Bern"));
        assertNull(Anschrift.zeile(-1, "Max Muster"));
    }
}
