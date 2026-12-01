package ch.nacht.architecture;

import ch.nacht.service.HibernateFilterService;
import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.domain.JavaMethodCall;
import com.tngtech.archunit.core.domain.JavaParameterizedType;
import com.tngtech.archunit.core.domain.JavaType;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;
import org.hibernate.annotations.Filter;
import org.springframework.data.repository.Repository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Comparator;
import java.util.Optional;
import java.util.Set;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.methods;

/**
 * Projekt-Konventionen aus {@code .claude/commands/2_umsetzung.md} als ArchUnit-Regeln.
 *
 * <p>Die Regeln stehen hier statt nur als Text im Command, damit sie bei jedem Build geprüft werden
 * ({@code ArchitectureTest}, {@code scripts/verify.mjs}). Jede Meldung sagt, was zu tun ist.
 * {@code ProjektKonventionenTest} prüft die Regeln gegen absichtlich falsche Fixture-Klassen.
 *
 * <p>Nur Service-Regeln: Die Autorisierung der Controller prüft {@code ArchitectureTest}
 * („Security-Invarianten") bereits in der Form, die zu den Permissions von ZEV passt —
 * {@code @PreAuthorize} auf der Klasse <b>oder</b> auf jeder Mapping-Methode.
 *
 * <p>Bewusste Ausnahmen stehen in {@link #OHNE_ORG_FILTER_ERLAUBT}, je mit Begründung — nicht die
 * Regel abschwächen.
 */
public final class ProjektKonventionen {

    /**
     * Service-Methoden, die bewusst <b>ohne</b> {@code enableOrgFilter()} auf mandantengefilterte
     * Entities zugreifen (Format {@code Klasse.methode}). Jeder Eintrag braucht einen Grund — in
     * allen Fällen trägt die Abfrage die {@code org_id} selbst oder läuft absichtlich über alle
     * Mandanten.
     */
    static final Set<String> OHNE_ORG_FILTER_ERLAUBT = Set.of(
        // Natives Upsert mit expliziter org_id aus dem Security-Kontext; Hibernate-Filter greifen
        // bei nativen Abfragen nicht.
        "ch.nacht.service.DebitorService.upsertFromRechnung",
        // Bulk-DELETE (JPQL) mit expliziter org_id: Hibernate-Filter greifen dort nicht.
        "ch.nacht.service.SystemmeldungService.loescheAlleErledigten",
        // Org-explizit, ohne Request-Kontext (Aufruf aus Hintergrund-Jobs und dem MQTT-Ingest).
        "ch.nacht.service.SystemmeldungService.erfasse",
        "ch.nacht.service.SystemmeldungService.erfasseAudit",
        "ch.nacht.service.SystemmeldungService.autoResolve",
        "ch.nacht.service.MesspunktEmpfangService.halteFest",
        // MQTT-Ingest: kein Request-Kontext, der Mandant kommt aus dem Topic.
        "ch.nacht.service.MqttIngestService.handle",
        // Geplante Jobs über alle Mandanten (Retention, Aufräumen, Aggregation).
        "ch.nacht.service.SystemmeldungService.loescheErledigteAelterAls",
        "ch.nacht.service.MesspunktEmpfangService.raeumeAuf",
        "ch.nacht.service.ZaehlerAggregationService.aggregiere"
    );

    static final String ORG_FILTER = "orgFilter";

    private ProjektKonventionen() {
    }

    /** Service: öffentliche Methoden mit Repository-Zugriff sind transaktional. */
    public static ArchRule serviceMethodenMitRepositoryZugriffSindTransaktional() {
        return methods()
            .that().arePublic()
            .and().areDeclaredInClassesThat().areAnnotatedWith(Service.class)
            .and(rufenRepositoryAuf())
            .should(seiTransaktional())
            .because("Lese-Methoden brauchen @Transactional(readOnly = true), Schreib-Methoden @Transactional "
                + "(Konvention Service).")
            .allowEmptyShould(true);
    }

    /** Service: Zugriff auf mandantengefilterte Entities beginnt mit {@code enableOrgFilter()}. */
    public static ArchRule orgGefilterteZugriffeAktivierenDenFilterZuerst() {
        return methods()
            .that().arePublic()
            .and().areDeclaredInClassesThat().areAnnotatedWith(Service.class)
            .and(rufenRepositoryEinerOrgGefiltertenEntityAuf())
            .and(DescribedPredicate.describe("nicht in OHNE_ORG_FILTER_ERLAUBT",
                (JavaMethod m) -> !OHNE_ORG_FILTER_ERLAUBT.contains(m.getOwner().getName() + "." + m.getName())))
            .should(rufenEnableOrgFilterVorDemZugriffAuf())
            .because("ohne aktiven orgFilter liest der Service Daten aller Mandanten. "
                + "hibernateFilterService.enableOrgFilter() muss vor dem ersten Repository-Zugriff der Methode stehen "
                + "(Konvention Service). Bewusste Ausnahmen in ProjektKonventionen.OHNE_ORG_FILTER_ERLAUBT begründen.")
            .allowEmptyShould(true);
    }

    // --- Prädikate und Bedingungen -------------------------------------------------------------

    private static boolean istRepository(JavaClass c) {
        return c.isAssignableTo(Repository.class);
    }

    private static DescribedPredicate<JavaMethod> rufenRepositoryAuf() {
        return DescribedPredicate.describe("ein Repository aufrufen", (JavaMethod m) ->
            m.getMethodCallsFromSelf().stream().anyMatch(call -> istRepository(call.getTargetOwner())));
    }

    private static DescribedPredicate<JavaMethod> rufenRepositoryEinerOrgGefiltertenEntityAuf() {
        return DescribedPredicate.describe("ein Repository einer Entity mit @Filter(\"orgFilter\") aufrufen", (JavaMethod m) ->
            m.getMethodCallsFromSelf().stream()
                .map(JavaMethodCall::getTargetOwner)
                .filter(ProjektKonventionen::istRepository)
                .map(ProjektKonventionen::entityVon)
                .flatMap(Optional::stream)
                .anyMatch(ProjektKonventionen::istOrgGefiltert));
    }

    private static boolean istOrgGefiltert(JavaClass entity) {
        return entity.tryGetAnnotationOfType(Filter.class)
            .map(f -> ORG_FILTER.equals(f.name()))
            .orElse(false);
    }

    /** Entity-Typ eines Repositories, z.B. {@code Raum} aus {@code JpaRepository<Raum, Long>}. */
    static Optional<JavaClass> entityVon(JavaClass repository) {
        for (JavaType iface : repository.getInterfaces()) {
            if (iface instanceof JavaParameterizedType typ
                && iface.toErasure().isAssignableTo(Repository.class)
                && !typ.getActualTypeArguments().isEmpty()) {
                return Optional.of(typ.getActualTypeArguments().get(0).toErasure());
            }
        }
        return Optional.empty();
    }

    private static ArchCondition<JavaMethod> seiTransaktional() {
        return new ArchCondition<>("mit @Transactional annotiert sein (Methode oder Klasse)") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                boolean ok = method.isAnnotatedWith(Transactional.class)
                    || method.getOwner().isAnnotatedWith(Transactional.class);
                if (!ok) {
                    events.add(SimpleConditionEvent.violated(method, method.getFullName()
                        + " greift auf ein Repository zu, hat aber kein @Transactional"));
                }
            }
        };
    }

    private static ArchCondition<JavaMethod> rufenEnableOrgFilterVorDemZugriffAuf() {
        return new ArchCondition<>("hibernateFilterService.enableOrgFilter() vor dem ersten Repository-Zugriff aufrufen") {
            @Override
            public void check(JavaMethod method, ConditionEvents events) {
                Optional<JavaMethodCall> ersterZugriff = method.getMethodCallsFromSelf().stream()
                    .filter(call -> istRepository(call.getTargetOwner()))
                    .filter(call -> entityVon(call.getTargetOwner()).filter(ProjektKonventionen::istOrgGefiltert).isPresent())
                    .min(Comparator.comparingInt(JavaMethodCall::getLineNumber));
                if (ersterZugriff.isEmpty()) {
                    return;
                }
                // Zeilen statt Aufruf-Reihenfolge: ArchUnit kennt von einem Aufruf nur die Zeile. Der
                // Filter muss in einer Zeile VOR dem ersten Zugriff stehen.
                boolean ok = method.getMethodCallsFromSelf().stream()
                    .filter(call -> call.getTargetOwner().isEquivalentTo(HibernateFilterService.class))
                    .filter(call -> call.getName().equals("enableOrgFilter"))
                    .anyMatch(call -> call.getLineNumber() < ersterZugriff.get().getLineNumber());
                if (!ok) {
                    events.add(SimpleConditionEvent.violated(method, method.getFullName()
                        + " greift auf eine mandantengefilterte Entity zu, ohne vorher enableOrgFilter() aufzurufen"
                        + " (erster Zugriff: " + ersterZugriff.get().getTarget().getFullName() + ")"));
                }
            }
        };
    }
}
