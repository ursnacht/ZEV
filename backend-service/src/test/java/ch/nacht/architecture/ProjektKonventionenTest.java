package ch.nacht.architecture;

import archfixtures.FalscherService;
import archfixtures.OrgEntity;
import archfixtures.OrgEntityRepository;
import archfixtures.RichtigerService;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.EvaluationResult;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Prüft die Regeln aus {@link ProjektKonventionen} gegen die Fixtures in {@code archfixtures}:
 * Jede Regel muss ihre absichtlich falsche Klasse finden und die richtige durchlassen. Ohne diesen
 * Test fiele eine Regel, die im Produktivcode (noch) nichts findet, nicht auf, wenn sie kaputt ist.
 */
@DisplayName("Projekt-Konventionen: Regeln finden Verletzungen")
class ProjektKonventionenTest {

    private static JavaClasses fixtures;

    @BeforeAll
    static void setup() {
        fixtures = new ClassFileImporter().importClasses(
            OrgEntity.class, OrgEntityRepository.class, RichtigerService.class, FalscherService.class);
    }

    private static List<String> verletzungen(ArchRule rule) {
        EvaluationResult result = rule.evaluate(fixtures);
        return result.getFailureReport().getDetails();
    }

    @Test
    @DisplayName("Service-Methoden ohne @Transactional werden gemeldet, die richtige nicht")
    void ohneTransactional() {
        assertThat(verletzungen(ProjektKonventionen.serviceMethodenMitRepositoryZugriffSindTransaktional()))
            .hasSize(2)
            .anyMatch(v -> v.contains("FalscherService.ohneFilter()"))
            .anyMatch(v -> v.contains("FalscherService.filterZuSpaet()"))
            .noneMatch(v -> v.contains("RichtigerService"));
    }

    @Test
    @DisplayName("Fehlendes oder zu spätes enableOrgFilter() wird gemeldet, die richtige Methode nicht")
    void orgFilterFehltOderZuSpaet() {
        assertThat(verletzungen(ProjektKonventionen.orgGefilterteZugriffeAktivierenDenFilterZuerst()))
            .hasSize(2)
            .anyMatch(v -> v.contains("FalscherService.ohneFilter()"))
            .anyMatch(v -> v.contains("FalscherService.filterZuSpaet()"))
            .noneMatch(v -> v.contains("RichtigerService"));
    }

    @Test
    @DisplayName("Entity eines Repositories wird aus den Typ-Argumenten erkannt")
    void entityVonRepository() {
        assertThat(ProjektKonventionen.entityVon(fixtures.get(OrgEntityRepository.class)))
            .hasValueSatisfying(e -> assertThat(e.getName()).isEqualTo(OrgEntity.class.getName()));
    }
}
