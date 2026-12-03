package ch.nacht.controller;

import ch.nacht.entity.Einheit;
import ch.nacht.entity.EinheitTyp;
import ch.nacht.entity.FeatureFlag;
import ch.nacht.entity.MeldungLevel;
import ch.nacht.entity.Verteilmodus;
import ch.nacht.service.CalculationProgressService;
import ch.nacht.service.EinheitService;
import ch.nacht.service.EinstellungenService;
import ch.nacht.service.FeatureFlagService;
import ch.nacht.service.MesswerteService;
import ch.nacht.service.MetricsService;
import ch.nacht.service.OrganisationService;
import ch.nacht.service.OrganizationContextService;
import ch.nacht.service.SystemmeldungService;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(MesswerteController.class)
@AutoConfigureMockMvc(addFilters = false)
public class MesswerteControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private MesswerteService messwerteService;

    @MockitoBean
    private MetricsService metricsService;

    @MockitoBean
    private EinheitService einheitService;

    @MockitoBean
    private OrganizationContextService organizationContextService;

    @MockitoBean
    private CalculationProgressService calculationProgressService;

    @MockitoBean
    private OrganisationService organisationService;

    @MockitoBean
    private FeatureFlagService featureFlagService;

    @MockitoBean
    private SystemmeldungService systemmeldungService;

    @MockitoBean
    private EinstellungenService einstellungenService;

    private Einheit testEinheit;

    @BeforeEach
    void setUp() {
        testEinheit = new Einheit("Wohnung A", EinheitTyp.CONSUMER);
        testEinheit.setId(1L);
        // Feature-Flag standardmässig aktiv, damit der Upload-Endpunkt nicht gesperrt wird.
        when(featureFlagService.isEnabled(any(), eq(FeatureFlag.MESSWERTE_UPLOAD))).thenReturn(true);
    }

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
    }

    /**
     * Setzt einen angemeldeten Benutzer im Security-Kontext. Der {@code jwt()}-Postprocessor von
     * Spring Security Test greift hier nicht: mit {@code addFilters = false} fehlt der Filter,
     * der den Kontext aus dem Request lädt – {@code @AuthenticationPrincipal} bliebe {@code null}.
     */
    private void angemeldetAls(String benutzername) {
        Jwt jwt = Jwt.withTokenValue("test-token")
                .header("alg", "none")
                .claim("preferred_username", benutzername)
                .build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt,
                List.of(new SimpleGrantedAuthority("messwerte:write"))));
    }

    // ==================== Upload Endpoint Tests ====================

    @Test
    void uploadCsv_ValidFile_ReturnsSuccess() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "test.csv", "text/csv", "Time,Total,ZEV\n00:00,1.5,0.8\n".getBytes());

        Map<String, Object> serviceResult = Map.of(
            "status", "success",
            "count", 1,
            "einheitId", 1L,
            "einheitName", "Wohnung A"
        );

        when(messwerteService.processCsvUpload(any(), eq(1L), eq("2024-01-15")))
            .thenReturn(serviceResult);
        when(einheitService.getEinheitById(1L)).thenReturn(Optional.of(testEinheit));

        mockMvc.perform(multipart("/api/messwerte/upload")
                .file(file)
                .param("date", "2024-01-15")
                .param("einheitId", "1"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("success")))
            .andExpect(jsonPath("$.count", is(1)))
            .andExpect(jsonPath("$.einheitName", is("Wohnung A")));

        verify(metricsService).recordMessdatenUpload("Wohnung A");
    }

    @Test
    void uploadCsv_ServiceThrowsException_ReturnsBadRequest() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "test.csv", "text/csv", "invalid".getBytes());

        when(messwerteService.processCsvUpload(any(), eq(1L), eq("2024-01-15")))
            .thenThrow(new RuntimeException("CSV parsing failed"));

        mockMvc.perform(multipart("/api/messwerte/upload")
                .file(file)
                .param("date", "2024-01-15")
                .param("einheitId", "1"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.status", is("error")))
            .andExpect(jsonPath("$.message", is("CSV parsing failed")));
    }

    @Test
    void uploadCsv_EinheitNotFound_MetricsRecordedWithUnbekannt() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "test.csv", "text/csv", "Time,Total,ZEV\n00:00,1.5,0.8\n".getBytes());

        Map<String, Object> serviceResult = Map.of(
            "status", "success",
            "count", 1,
            "einheitId", 1L,
            "einheitName", "Wohnung A"
        );

        when(messwerteService.processCsvUpload(any(), eq(1L), eq("2024-01-15")))
            .thenReturn(serviceResult);
        when(einheitService.getEinheitById(1L)).thenReturn(Optional.empty());

        mockMvc.perform(multipart("/api/messwerte/upload")
                .file(file)
                .param("date", "2024-01-15")
                .param("einheitId", "1"))
            .andExpect(status().isOk());

        verify(metricsService).recordMessdatenUpload("unbekannt");
    }

    @Test
    void uploadCsv_FeatureDisabled_ReturnsForbidden() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "test.csv", "text/csv", "Time,Total,ZEV\n00:00,1.5,0.8\n".getBytes());

        // Feature-Flag deaktiviert -> Upload wird unabhängig von der Rolle gesperrt.
        when(featureFlagService.isEnabled(any(), eq(FeatureFlag.MESSWERTE_UPLOAD))).thenReturn(false);

        mockMvc.perform(multipart("/api/messwerte/upload")
                .file(file)
                .param("date", "2024-01-15")
                .param("einheitId", "1"))
            .andExpect(status().isForbidden());

        verify(messwerteService, never()).processCsvUpload(any(), anyLong(), anyString());
    }

    // ==================== Upload Bilanz Endpoint Tests ====================

    @Test
    void uploadBilanzCsv_ValidFile_ReturnsSuccess() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "2026-06-Bilanz.csv", "text/csv",
            "category;Bezug;Rücklieferung\nMon Jun 01 2026;1.5;\n".getBytes());

        Map<String, Object> serviceResult = Map.of(
            "status", "success",
            "count", 2,
            "bezugEinheit", "Bezug",
            "ruecklieferungEinheit", "Rücklieferung"
        );

        when(messwerteService.processBilanzCsvUpload(any(), any())).thenReturn(serviceResult);

        mockMvc.perform(multipart("/api/messwerte/upload-bilanz")
                .file(file)
                .param("date", "2026-06-01"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("success")))
            .andExpect(jsonPath("$.count", is(2)))
            .andExpect(jsonPath("$.bezugEinheit", is("Bezug")))
            .andExpect(jsonPath("$.ruecklieferungEinheit", is("Rücklieferung")));
    }

    @Test
    void uploadBilanzCsv_ServiceThrowsException_ReturnsBadRequest() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "2026-06-Bilanz.csv", "text/csv", "invalid".getBytes());

        when(messwerteService.processBilanzCsvUpload(any(), any()))
            .thenThrow(new IllegalArgumentException("BILANZ_EINHEIT_FEHLT"));

        mockMvc.perform(multipart("/api/messwerte/upload-bilanz")
                .file(file)
                .param("date", "2026-06-01"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.status", is("error")))
            .andExpect(jsonPath("$.message", is("BILANZ_EINHEIT_FEHLT")));
    }

    @Test
    void uploadBilanzCsv_FeatureDisabled_ReturnsForbidden() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
            "file", "2026-06-Bilanz.csv", "text/csv",
            "category;Bezug;Rücklieferung\nMon Jun 01 2026;1.5;\n".getBytes());

        // Feature-Flag deaktiviert -> Upload wird unabhängig von der Rolle gesperrt.
        when(featureFlagService.isEnabled(any(), eq(FeatureFlag.MESSWERTE_UPLOAD))).thenReturn(false);

        mockMvc.perform(multipart("/api/messwerte/upload-bilanz")
                .file(file)
                .param("date", "2026-06-01"))
            .andExpect(status().isForbidden());

        verify(messwerteService, never()).processBilanzCsvUpload(any(), any());
    }

    // ==================== Calculate Distribution Endpoint Tests ====================

    @Test
    void calculateDistribution_ValidRequest_ReturnsSuccess() throws Exception {
        MesswerteService.CalculationResult calcResult = new MesswerteService.CalculationResult(
            10, 50,
            LocalDateTime.of(2024, 1, 1, 0, 0),
            LocalDateTime.of(2024, 1, 31, 23, 59, 59),
            100.5, 95.2
        );

        when(messwerteService.calculateSolarDistribution(any(), any(), eq("EQUAL_SHARE")))
            .thenReturn(calcResult);

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31")
                .param("algorithm", "EQUAL_SHARE"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("success")))
            .andExpect(jsonPath("$.algorithm", is("EQUAL_SHARE")))
            .andExpect(jsonPath("$.processedTimestamps", is(10)))
            .andExpect(jsonPath("$.processedRecords", is(50)))
            .andExpect(jsonPath("$.totalSolarProduced", is(100.5)))
            .andExpect(jsonPath("$.totalDistributed", is(95.2)));

        verify(metricsService).recordSolarverteilungBerechnung();
    }

    @Test
    void calculateDistribution_DefaultAlgorithm_UsesEqualShare() throws Exception {
        MesswerteService.CalculationResult calcResult = new MesswerteService.CalculationResult(
            0, 0,
            LocalDateTime.of(2024, 1, 1, 0, 0),
            LocalDateTime.of(2024, 1, 31, 23, 59, 59),
            0.0, 0.0
        );

        when(messwerteService.calculateSolarDistribution(any(), any(), eq("EQUAL_SHARE")))
            .thenReturn(calcResult);

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("success")));

        verify(messwerteService).calculateSolarDistribution(any(), any(), eq("EQUAL_SHARE"));
    }

    @Test
    void calculateDistribution_ProportionalAlgorithm_PassesAlgorithm() throws Exception {
        MesswerteService.CalculationResult calcResult = new MesswerteService.CalculationResult(
            5, 20,
            LocalDateTime.of(2024, 1, 1, 0, 0),
            LocalDateTime.of(2024, 1, 31, 23, 59, 59),
            50.0, 48.0
        );

        when(messwerteService.calculateSolarDistribution(any(), any(), eq("PROPORTIONAL")))
            .thenReturn(calcResult);

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31")
                .param("algorithm", "PROPORTIONAL"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.algorithm", is("PROPORTIONAL")));
    }

    @Test
    void calculateDistribution_ServiceThrowsException_ReturnsBadRequest() throws Exception {
        when(messwerteService.calculateSolarDistribution(any(), any(), anyString()))
            .thenThrow(new RuntimeException("Calculation failed"));

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.status", is("error")))
            .andExpect(jsonPath("$.message", is("Calculation failed")));
    }

    // ==================== Audit-Systemmeldung (manueller Verteillauf) ====================

    @Test
    void calculateDistribution_ValidRequest_ErfasstAuditSystemmeldung() throws Exception {
        angemeldetAls("testuser");
        // OrganizationInterceptor läuft vor @PreAuthorize und würde ohne Organisation 403 werfen.
        when(organizationContextService.hasOrganization()).thenReturn(true);
        when(organizationContextService.getCurrentOrgId()).thenReturn(42L);
        when(messwerteService.calculateSolarDistribution(any(), any(), anyString()))
            .thenReturn(new MesswerteService.CalculationResult(
                1, 1,
                LocalDateTime.of(2024, 1, 1, 0, 0),
                LocalDateTime.of(2024, 1, 31, 23, 59, 59),
                1.0, 1.0));

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31")
                .param("algorithm", "PROPORTIONAL"))
            .andExpect(status().isOk());

        ArgumentCaptor<String> parameter = ArgumentCaptor.forClass(String.class);
        verify(systemmeldungService).erfasseAudit(eq(42L), eq(MeldungLevel.INFO),
                eq(SystemmeldungService.KATEGORIE_VERTEILUNG),
                eq(SystemmeldungService.KEY_VERTEILUNG_MANUELL), parameter.capture());
        assertEquals("testuser, 01.01.2024–31.01.2024, PROPORTIONAL", parameter.getValue());
    }

    @Test
    void calculateDistribution_OhneJwt_ErfasstAuditMitUnbekanntemBenutzer() throws Exception {
        when(messwerteService.calculateSolarDistribution(any(), any(), anyString()))
            .thenReturn(new MesswerteService.CalculationResult(
                0, 0,
                LocalDateTime.of(2024, 1, 1, 0, 0),
                LocalDateTime.of(2024, 1, 31, 23, 59, 59),
                0.0, 0.0));

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isOk());

        ArgumentCaptor<String> parameter = ArgumentCaptor.forClass(String.class);
        verify(systemmeldungService).erfasseAudit(any(), eq(MeldungLevel.INFO), anyString(), anyString(),
                parameter.capture());
        assertTrue(parameter.getValue().startsWith("unbekannt, "), parameter.getValue());
    }

    @Test
    void calculateDistribution_LaufSchlaegtFehl_AuditSystemmeldungTrotzdemErfasst() throws Exception {
        when(messwerteService.calculateSolarDistribution(any(), any(), anyString()))
            .thenThrow(new IllegalStateException("BILANZMODELL_KEINE_BILANZDATEN"));

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isBadRequest());

        // Die Meldung wird VOR dem Lauf geschrieben – ein abgebrochener Lauf ist damit belegt.
        verify(systemmeldungService).erfasseAudit(any(), eq(MeldungLevel.INFO), anyString(), anyString(), anyString());
    }

    @Test
    void calculateDistribution_UngueltigesDatum_KeineAuditSystemmeldung() throws Exception {
        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "kein-datum")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isBadRequest());

        verify(systemmeldungService, never()).erfasseAudit(any(), any(), anyString(), anyString(), anyString());
        verify(messwerteService, never()).calculateSolarDistribution(any(), any(), anyString());
    }

    @Test
    void calculateDistribution_AuditErfassungSchlaegtFehl_LaufBleibtErfolgreich() throws Exception {
        doThrow(new RuntimeException("DB weg"))
            .when(systemmeldungService).erfasseAudit(any(), any(), anyString(), anyString(), anyString());
        when(messwerteService.calculateSolarDistribution(any(), any(), anyString()))
            .thenReturn(new MesswerteService.CalculationResult(
                1, 1,
                LocalDateTime.of(2024, 1, 1, 0, 0),
                LocalDateTime.of(2024, 1, 31, 23, 59, 59),
                1.0, 1.0));

        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status", is("success")));

        verify(messwerteService).calculateSolarDistribution(any(), any(), anyString());
    }

    @Test
    void calculateDistribution_InvalidDateFormat_ReturnsBadRequest() throws Exception {
        mockMvc.perform(post("/api/messwerte/calculate-distribution")
                .param("dateFrom", "invalid-date")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isBadRequest());
    }

    // ==================== Get Messwerte by Einheit Tests ====================

    @Test
    void getMesswerteByEinheit_ValidRequest_ReturnsList() throws Exception {
        List<Map<String, Object>> serviceResult = Arrays.asList(
            Map.of("zeit", "2024-01-15T00:00", "total", 5.0, "zev", 1.8),
            Map.of("zeit", "2024-01-15T00:15", "total", 3.0, "zev", 1.2)
        );

        when(messwerteService.getMesswerteByEinheit(
            eq(1L), eq(LocalDate.of(2024, 1, 1)), eq(LocalDate.of(2024, 1, 31))))
            .thenReturn(serviceResult);

        mockMvc.perform(get("/api/messwerte/by-einheit")
                .param("einheitId", "1")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(2)))
            .andExpect(jsonPath("$[0].zeit", is("2024-01-15T00:00")))
            .andExpect(jsonPath("$[0].total", is(5.0)))
            .andExpect(jsonPath("$[0].zev", is(1.8)));
    }

    @Test
    void getVerteilmodus_ReturnsModusOfCurrentOrg() throws Exception {
        when(organizationContextService.getCurrentOrgId()).thenReturn(7L);
        when(einstellungenService.getVerteilmodus(7L)).thenReturn(Verteilmodus.BILANZ);

        mockMvc.perform(get("/api/messwerte/verteilmodus"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.verteilmodus", is("BILANZ")))
            // Genau ein Feld: Der Endpunkt gibt keine weiteren Einstellungen preis.
            .andExpect(jsonPath("$.length()", is(1)));

        // Nur dieser eine Wert, keine weiteren Einstellungen.
        verify(einstellungenService, never()).getEinstellungen();
    }

    @Test
    void getMesswerteByEinheit_EmptyResult_ReturnsEmptyList() throws Exception {
        when(messwerteService.getMesswerteByEinheit(eq(1L), any(), any()))
            .thenReturn(Collections.emptyList());

        mockMvc.perform(get("/api/messwerte/by-einheit")
                .param("einheitId", "1")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void getMesswerteByEinheit_ServiceThrowsException_ReturnsBadRequest() throws Exception {
        when(messwerteService.getMesswerteByEinheit(eq(999L), any(), any()))
            .thenThrow(new RuntimeException("Einheit not found"));

        mockMvc.perform(get("/api/messwerte/by-einheit")
                .param("einheitId", "999")
                .param("dateFrom", "2024-01-01")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isBadRequest());
    }

    @Test
    void getMesswerteByEinheit_InvalidDateFormat_ReturnsBadRequest() throws Exception {
        mockMvc.perform(get("/api/messwerte/by-einheit")
                .param("einheitId", "1")
                .param("dateFrom", "not-a-date")
                .param("dateTo", "2024-01-31"))
            .andExpect(status().isBadRequest());
    }
}
