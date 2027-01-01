package ch.nacht.service;

import ch.nacht.entity.FeatureFlag;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * Holt die dynamischen Einspeisepreise taeglich (Specs/Preiszeitreihe.md, FR-1).
 *
 * <p>Der taegliche Lauf ist keine Bequemlichkeit: Die Quelle liefert nur das laufende Fenster von
 * rund 24 Stunden und <b>keine Historie</b>. Jeder Tag ohne Abruf ist eine dauerhafte Luecke in der
 * Reihe.
 *
 * <p><b>{@code @Component}, nicht {@code @Service}:</b> Die ArchUnit-Regel
 * {@code servicesShouldEndWithService} prueft {@code @Service}-Klassen auf das Namenssuffix. Vorbild
 * ist {@link SystemmeldungCleanupJob}.
 *
 * <p>Der Job prueft das Feature-Flag nicht ueber einen Mandantenkontext — den hat er nicht. Er
 * ermittelt die Mandanten mit aktivem Flag und laeuft nur, wenn es mindestens einen gibt; damit ruft
 * eine Installation, die das Feature nicht nutzt, auch keine Fremd-API auf.
 */
@Component
public class PreiszeitreiheDownloadJob {

    private static final Logger log = LoggerFactory.getLogger(PreiszeitreiheDownloadJob.class);

    private final PreiszeitreiheAbrufService abrufService;
    private final FeatureFlagService featureFlagService;

    public PreiszeitreiheDownloadJob(PreiszeitreiheAbrufService abrufService,
                                     FeatureFlagService featureFlagService) {
        this.abrufService = abrufService;
        this.featureFlagService = featureFlagService;
    }

    /**
     * Abruf zweimal taeglich, per Default um 20:00 und um 02:00 (konfigurierbar).
     *
     * <p><b>Warum 20:00.</b> Die Quelle publiziert die Preise des Folgetages am Vortag gegen 16:00.
     * Mit dem Lauf um 02:00 allein kamen sie erst zwei Stunden nach Tagesbeginn in die Tabelle: Die
     * Einspeisesteuerung rechnete die Intervalle 00:00 bis 01:30 jeden Tag ohne Preis, und dem
     * Intervall 23:45 fehlte der Tiefstpreis des Resttages (belegt auf Hene, 18.12.2026 bis
     * 01.01.2027: taeglich sieben Entscheide ohne Preis).
     *
     * <p><b>Warum weiterhin 02:00.</b> Als zweiter Versuch, falls der Abendlauf scheitert oder die
     * Quelle spaeter publiziert - die Quelle liefert nur das laufende Fenster, ein verpasster Tag
     * ist eine dauerhafte Luecke. Der Upsert macht den zweiten Lauf unschaedlich.
     *
     * <p>Faengt jede Ausnahme: Ein geworfener Fehler wuerde den Scheduler-Thread nicht toeten, aber
     * als Stacktrace ohne Zusammenhang im Log landen. Die Meldung an den Benutzer hat
     * {@link PreiszeitreiheAbrufService} bereits erfasst (Systemmeldung, FR-7).
     */
    @Scheduled(cron = "${preiszeitreihe.download.cron:0 0 2,20 * * *}")
    public void hole() {
        List<Long> orgIds = featureFlagService.getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE);
        if (orgIds.isEmpty()) {
            log.debug("Preiszeitreihe: kein Mandant hat das Feature aktiv - kein Abruf");
            return;
        }
        try {
            abrufService.abrufen();
        } catch (RuntimeException e) {
            log.warn("Preiszeitreihe: geplanter Abruf fehlgeschlagen - {}", e.getMessage());
        }
    }
}
