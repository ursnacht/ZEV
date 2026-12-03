package ch.nacht.controller;

import ch.nacht.entity.Einheit;
import ch.nacht.entity.FeatureFlag;
import ch.nacht.entity.MeldungLevel;
import ch.nacht.exception.FeatureDisabledException;
import ch.nacht.service.CalculationProgressService;
import ch.nacht.service.EinheitService;
import ch.nacht.service.EinstellungenService;
import ch.nacht.service.FeatureFlagService;
import ch.nacht.service.MesswerteService;
import ch.nacht.service.MetricsService;
import ch.nacht.service.OrganizationContextService;
import ch.nacht.service.SystemmeldungService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/messwerte")
public class MesswerteController {

    private static final Logger log = LoggerFactory.getLogger(MesswerteController.class);

    /** Datumsformat für den Zeitraum in der Audit-Systemmeldung (Schweizer Format). */
    private static final DateTimeFormatter DATUM_FORMAT = DateTimeFormatter.ofPattern("dd.MM.yyyy");

    private final MesswerteService messwerteService;
    private final MetricsService metricsService;
    private final EinheitService einheitService;
    private final CalculationProgressService calculationProgressService;
    private final OrganizationContextService organizationContextService;
    private final FeatureFlagService featureFlagService;
    private final SystemmeldungService systemmeldungService;
    private final EinstellungenService einstellungenService;

    public MesswerteController(MesswerteService messwerteService, MetricsService metricsService,
                               EinheitService einheitService,
                               CalculationProgressService calculationProgressService,
                               OrganizationContextService organizationContextService,
                               FeatureFlagService featureFlagService,
                               SystemmeldungService systemmeldungService,
                               EinstellungenService einstellungenService) {
        this.messwerteService = messwerteService;
        this.metricsService = metricsService;
        this.einheitService = einheitService;
        this.calculationProgressService = calculationProgressService;
        this.organizationContextService = organizationContextService;
        this.featureFlagService = featureFlagService;
        this.systemmeldungService = systemmeldungService;
        this.einstellungenService = einstellungenService;
        log.info("MesswerteController initialized");
    }

    @PostMapping("/upload")
    @PreAuthorize("hasAuthority('messwerte:write')")
    public ResponseEntity<Map<String, Object>> uploadCsv(
            @RequestParam("date") String dateStr,
            @RequestParam("einheitId") Long einheitId,
            @RequestParam("file") MultipartFile file) {

        log.info("CSV upload request received - einheitId: {}, date: {}, filename: {}",
                einheitId, dateStr, file.getOriginalFilename());

        // Feature-Gate: Upload nur bei aktivem Flag zulassen (unabhängig von der Rolle).
        Long orgId = organizationContextService.getCurrentOrgId();
        if (!featureFlagService.isEnabled(orgId, FeatureFlag.MESSWERTE_UPLOAD)) {
            log.warn("Upload rejected - feature MESSWERTE_UPLOAD disabled for org: {}", orgId);
            throw new FeatureDisabledException("FEATURE_FLAG_DEAKTIVIERT");
        }

        try {
            Map<String, Object> result = messwerteService.processCsvUpload(file, einheitId, dateStr);

            // Einheit-Namen für Metrik abrufen
            String einheitName = einheitService.getEinheitById(einheitId)
                    .map(Einheit::getName)
                    .orElse("unbekannt");
            metricsService.recordMessdatenUpload(einheitName);

            log.info("CSV upload successful - einheitId: {}, result: {}", einheitId, result);
            return ResponseEntity.ok(result);

        } catch (Exception e) {
            log.error("CSV upload failed - einheitId: {}, date: {}, error: {}",
                    einheitId, dateStr, e.getMessage(), e);
            return ResponseEntity.badRequest().body(Map.of(
                    "status", "error",
                    "message", e.getMessage()));
        }
    }

    @PostMapping("/upload-bilanz")
    @PreAuthorize("hasAuthority('messwerte:write')")
    public ResponseEntity<Map<String, Object>> uploadBilanzCsv(
            @RequestParam("file") MultipartFile file,
            @RequestParam("date") String date) {

        log.info("Bilanz CSV upload request received - filename: {}, date: {}", file.getOriginalFilename(), date);

        // Feature-Gate wie beim Einheiten-Upload (unabhängig von der Rolle).
        Long orgId = organizationContextService.getCurrentOrgId();
        if (!featureFlagService.isEnabled(orgId, FeatureFlag.MESSWERTE_UPLOAD)) {
            log.warn("Bilanz upload rejected - feature MESSWERTE_UPLOAD disabled for org: {}", orgId);
            throw new FeatureDisabledException("FEATURE_FLAG_DEAKTIVIERT");
        }

        try {
            Map<String, Object> result = messwerteService.processBilanzCsvUpload(file, date);
            log.info("Bilanz CSV upload successful - result: {}", result);
            return ResponseEntity.ok(result);

        } catch (Exception e) {
            log.error("Bilanz CSV upload failed - filename: {}, error: {}",
                    file.getOriginalFilename(), e.getMessage(), e);
            return ResponseEntity.badRequest().body(Map.of(
                    "status", "error",
                    "message", e.getMessage()));
        }
    }

    @PostMapping("/calculate-distribution")
    @PreAuthorize("hasAuthority('messwerte:write')")
    public ResponseEntity<Map<String, Object>> calculateDistribution(
            @RequestParam("dateFrom") String dateFromStr,
            @RequestParam("dateTo") String dateToStr,
            @RequestParam(value = "algorithm", defaultValue = "EQUAL_SHARE") String algorithm,
            @AuthenticationPrincipal Jwt jwt) {

        log.info("Distribution calculation request - dateFrom: {}, dateTo: {}, algorithm: {}",
                dateFromStr, dateToStr, algorithm);

        try {
            LocalDate dateFrom = LocalDate.parse(dateFromStr);
            LocalDate dateTo = LocalDate.parse(dateToStr);

            // Convert to LocalDateTime (start of day and end of day)
            LocalDateTime dateTimeFrom = dateFrom.atStartOfDay();
            LocalDateTime dateTimeTo = dateTo.atTime(23, 59, 59);

            log.debug("Parsed date range - from: {}, to: {}", dateTimeFrom, dateTimeTo);

            // Audit-Systemmeldung VOR dem Lauf – so ist auch ein abgebrochener Lauf belegt.
            erfasseManuellenStart(jwt, dateFrom, dateTo, algorithm);

            // Call the service to calculate distribution with selected algorithm
            MesswerteService.CalculationResult result = messwerteService.calculateSolarDistribution(dateTimeFrom,
                    dateTimeTo, algorithm);

            metricsService.recordSolarverteilungBerechnung();
            log.info(
                    "Distribution calculation completed - algorithm: {}, timestamps: {}, records: {}, totalProduced: {}, totalDistributed: {}",
                    algorithm, result.getProcessedTimestamps(), result.getProcessedRecords(),
                    result.getTotalSolarProduced(), result.getTotalDistributed());

            return ResponseEntity.ok(Map.of(
                    "status", "success",
                    "algorithm", algorithm,
                    "processedTimestamps", result.getProcessedTimestamps(),
                    "processedRecords", result.getProcessedRecords(),
                    "dateFrom", result.getDateFrom().toString(),
                    "dateTo", result.getDateTo().toString(),
                    "totalSolarProduced", result.getTotalSolarProduced(),
                    "totalDistributed", result.getTotalDistributed()));

        } catch (Exception e) {
            log.error("Distribution calculation failed - dateFrom: {}, dateTo: {}, algorithm: {}, error: {}",
                    dateFromStr, dateToStr, algorithm, e.getMessage(), e);
            return ResponseEntity.badRequest().body(Map.of(
                    "status", "error",
                    "message", e.getMessage()));
        }
    }

    /**
     * Erfasst eine INFO-Systemmeldung als Audit-Spur für den <b>manuell</b> gestarteten
     * Verteillauf (der MQTT-Auto-Lauf erzeugt sie bewusst nicht). Ein Eintrag pro Lauf,
     * mit Benutzer, Zeitraum und Algorithmus.
     *
     * <p>Der Aufruf darf den Verteillauf nie beeinträchtigen: Fehler beim Erfassen werden
     * nur geloggt (analog Spec „Fehler beim Schreiben der Systemmeldung").
     */
    private void erfasseManuellenStart(Jwt jwt, LocalDate dateFrom, LocalDate dateTo, String algorithm) {
        try {
            String benutzer = jwt != null ? jwt.getClaimAsString("preferred_username") : null;
            // Nur die dynamischen Teile; die Beschriftung steckt im übersetzten Meldungstext (i18n).
            String parameter = (benutzer != null && !benutzer.isBlank() ? benutzer : "unbekannt")
                    + ", " + dateFrom.format(DATUM_FORMAT) + "–" + dateTo.format(DATUM_FORMAT)
                    + ", " + algorithm;
            systemmeldungService.erfasseAudit(organizationContextService.getCurrentOrgId(),
                    MeldungLevel.INFO, SystemmeldungService.KATEGORIE_VERTEILUNG,
                    SystemmeldungService.KEY_VERTEILUNG_MANUELL, parameter);
        } catch (Exception e) {
            log.warn("Audit-Systemmeldung für manuellen Verteillauf nicht erfasst: {}", e.getMessage());
        }
    }

    @GetMapping("/by-einheit")
    @PreAuthorize("hasAuthority('messwerte:read')")
    public ResponseEntity<List<Map<String, Object>>> getMesswerteByEinheit(
            @RequestParam("einheitId") Long einheitId,
            @RequestParam("dateFrom") String dateFromStr,
            @RequestParam("dateTo") String dateToStr) {

        log.info("Get messwerte request - einheitId: {}, dateFrom: {}, dateTo: {}",
                einheitId, dateFromStr, dateToStr);

        try {
            LocalDate dateFrom = LocalDate.parse(dateFromStr);
            LocalDate dateTo = LocalDate.parse(dateToStr);

            List<Map<String, Object>> result = messwerteService.getMesswerteByEinheit(einheitId, dateFrom, dateTo);

            log.info("Retrieved {} messwerte records for einheitId: {}", result.size(), einheitId);
            return ResponseEntity.ok(result);

        } catch (Exception e) {
            log.error("Failed to retrieve messwerte - einheitId: {}, error: {}",
                    einheitId, e.getMessage(), e);
            return ResponseEntity.badRequest().build();
        }
    }

    /**
     * Der Verteilmodus des Mandanten - nur dieser eine Wert, für alle mit Lesezugriff auf die
     * Messwerte. Die Messwerte-Grafik erklärt damit, wie der ZEV-Anteil zustande kommt
     * (Specs/Grafiken.md, FR-11). Die übrigen Einstellungen bleiben {@code einstellungen:write}
     * vorbehalten.
     */
    @GetMapping("/verteilmodus")
    @PreAuthorize("hasAuthority('messwerte:read')")
    public ResponseEntity<Map<String, String>> getVerteilmodus() {
        Long orgId = organizationContextService.getCurrentOrgId();
        return ResponseEntity.ok(Map.of("verteilmodus", einstellungenService.getVerteilmodus(orgId).name()));
    }

    @GetMapping("/calculation-progress")
    @PreAuthorize("hasAuthority('messwerte:write')")
    public ResponseEntity<Map<String, Object>> getCalculationProgress() {
        CalculationProgressService.CalculationProgress progress =
                calculationProgressService.getProgress(organizationContextService.getCurrentOrgId());
        return ResponseEntity.ok(Map.of(
                "total", progress.total(),
                "processed", progress.processed()));
    }
}
