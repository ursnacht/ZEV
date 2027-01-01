package ch.nacht.service;

import ch.nacht.dto.PreiszeitreiheDownloadDTO;
import ch.nacht.entity.FeatureFlag;
import ch.nacht.exception.PreiszeitreiheQuelleException;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

/**
 * Unit-Tests für {@link PreiszeitreiheDownloadJob}.
 *
 * <p>Zwei Zusicherungen, die im Betrieb zählen: Eine Installation, die das Feature nicht nutzt, ruft
 * <b>keine Fremd-API</b> auf; und ein Fehlschlag der Quelle reisst den geplanten Lauf nicht mit —
 * die Meldung an den Benutzer hat der Abruf-Service schon erfasst.
 */
@ExtendWith(MockitoExtension.class)
public class PreiszeitreiheDownloadJobTest {

    @Mock
    private PreiszeitreiheAbrufService abrufService;

    @Mock
    private FeatureFlagService featureFlagService;

    @InjectMocks
    private PreiszeitreiheDownloadJob job;

    /**
     * Der Abruf laeuft um 20:00 und um 02:00 - der Abendlauf bringt die Preise des Folgetages vor
     * Mitternacht in die Tabelle (Specs/Preiszeitreihe.md, FR-1). Mit 02:00 allein rechnete die
     * Einspeisesteuerung die ersten sieben Intervalle jedes Tages ohne Preis.
     */
    @Test
    void hole_DefaultCron_LaeuftUm20UhrUndUm2Uhr() throws NoSuchMethodException {
        String wert = PreiszeitreiheDownloadJob.class.getMethod("hole")
                .getAnnotation(org.springframework.scheduling.annotation.Scheduled.class).cron();
        org.junit.jupiter.api.Assertions.assertTrue(wert.startsWith("${preiszeitreihe.download.cron:"), wert);
        var cron = org.springframework.scheduling.support.CronExpression.parse(
                wert.substring(wert.indexOf(':') + 1, wert.length() - 1));

        var mittag = java.time.LocalDateTime.of(2027, 1, 1, 12, 0);
        var abend = cron.next(mittag);
        var nacht = cron.next(abend);
        var naechsterAbend = cron.next(nacht);

        org.junit.jupiter.api.Assertions.assertEquals(java.time.LocalDateTime.of(2027, 1, 1, 20, 0), abend);
        org.junit.jupiter.api.Assertions.assertEquals(java.time.LocalDateTime.of(2027, 1, 2, 2, 0), nacht);
        org.junit.jupiter.api.Assertions.assertEquals(java.time.LocalDateTime.of(2027, 1, 2, 20, 0), naechsterAbend);
    }

    /** Die Vorgabe in application.yml ist dieselbe wie im Code - sie gewinnt sonst stillschweigend. */
    @Test
    void hole_CronInApplicationYml_EntsprichtDemDefault() throws Exception {
        String yml = new String(getClass().getResourceAsStream("/application.yml").readAllBytes(),
                java.nio.charset.StandardCharsets.UTF_8);

        org.junit.jupiter.api.Assertions.assertTrue(yml.contains("cron: \"0 0 2,20 * * *\""),
                "preiszeitreihe.download.cron in application.yml");
    }

    @Test
    void hole_KeinMandantMitFlag_RuftDieQuelleNichtAuf() {
        when(featureFlagService.getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE))
                .thenReturn(List.of());

        job.hole();

        verifyNoInteractions(abrufService);
    }

    @Test
    void hole_MandantMitFlag_Ruft() {
        when(featureFlagService.getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE))
                .thenReturn(List.of(1L));
        when(abrufService.abrufen()).thenReturn(new PreiszeitreiheDownloadDTO(96, 96, 0, 0, null));

        job.hole();

        verify(abrufService).abrufen();
    }

    @Test
    void hole_QuelleVersagt_LaeuftDurchOhneAusnahme() {
        when(featureFlagService.getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE))
                .thenReturn(List.of(1L));
        when(abrufService.abrufen())
                .thenThrow(new PreiszeitreiheQuelleException("Quelle nicht erreichbar"));

        assertDoesNotThrow(() -> job.hole());
    }

    @Test
    void hole_UnerwarteteAusnahme_LaeuftDurchOhneAusnahme() {
        when(featureFlagService.getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE))
                .thenReturn(List.of(1L));
        when(abrufService.abrufen()).thenThrow(new IllegalStateException("unerwartet"));

        assertDoesNotThrow(() -> job.hole());
        verify(abrufService).abrufen();
    }

    @Test
    void hole_KeinMandantMitFlag_FragtNurDieFlagMenge() {
        when(featureFlagService.getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE))
                .thenReturn(List.of());

        job.hole();

        verify(featureFlagService).getOrgIdsMitAktivemFlag(FeatureFlag.PREISZEITREIHE);
        verify(abrufService, never()).abrufen();
    }
}
