package ch.nacht.controller;

import ch.nacht.entity.Mieter;
import ch.nacht.service.MieterService;
import ch.nacht.service.OrganisationService;
import ch.nacht.service.OrganizationContextService;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(MieterController.class)
@AutoConfigureMockMvc(addFilters = false)
public class MieterControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private MieterService mieterService;

    @MockitoBean
    private OrganizationContextService organizationContextService;

    @MockitoBean
    private OrganisationService organisationService;

    private ObjectMapper objectMapper;

    private Mieter testMieter;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper();
        objectMapper.registerModule(new JavaTimeModule());

        testMieter = new Mieter("Max Muster", LocalDate.of(2024, 1, 1), 1L);
        testMieter.setId(1L);
        testMieter.setStrasse("Teststrasse 1");
        testMieter.setPlz("3000");
        testMieter.setOrt("Bern");
        testMieter.setMietende(LocalDate.of(2024, 12, 31));
    }

    // ==================== GET /api/mieter Tests ====================

    @Test
    void getAllMieter_ReturnsList() throws Exception {
        Mieter mieter2 = new Mieter("Anna Beispiel", LocalDate.of(2024, 4, 1), 2L);
        mieter2.setId(2L);
        mieter2.setStrasse("Andere Strasse 2");
        mieter2.setPlz("8000");
        mieter2.setOrt("Zürich");

        when(mieterService.getAllMieter()).thenReturn(Arrays.asList(testMieter, mieter2));

        mockMvc.perform(get("/api/mieter"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(2)))
                .andExpect(jsonPath("$[0].name", is("Max Muster")))
                .andExpect(jsonPath("$[1].name", is("Anna Beispiel")));

        verify(mieterService).getAllMieter();
    }

    @Test
    void getAllMieter_EmptyList_ReturnsEmptyArray() throws Exception {
        when(mieterService.getAllMieter()).thenReturn(Collections.emptyList());

        mockMvc.perform(get("/api/mieter"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
    }

    // ==================== GET /api/mieter/{id} Tests ====================

    @Test
    void getMieterById_Found_ReturnsMieter() throws Exception {
        when(mieterService.getMieterById(1L)).thenReturn(Optional.of(testMieter));

        mockMvc.perform(get("/api/mieter/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name", is("Max Muster")))
                .andExpect(jsonPath("$.strasse", is("Teststrasse 1")))
                .andExpect(jsonPath("$.plz", is("3000")))
                .andExpect(jsonPath("$.ort", is("Bern")))
                .andExpect(jsonPath("$.mietbeginn", is("2024-01-01")))
                .andExpect(jsonPath("$.mietende", is("2024-12-31")))
                .andExpect(jsonPath("$.einheitIds[0]", is(1)));
    }

    @Test
    void getMieterById_NotFound_Returns404() throws Exception {
        when(mieterService.getMieterById(99L)).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/mieter/99"))
                .andExpect(status().isNotFound());
    }

    // ==================== POST /api/mieter Tests ====================

    @Test
    void createMieter_ValidInput_ReturnsCreated() throws Exception {
        Mieter newMieter = new Mieter("Neue Mieterin", LocalDate.of(2025, 1, 1), 2L);
        newMieter.setStrasse("Neue Strasse 1");
        newMieter.setPlz("8000");
        newMieter.setOrt("Zürich");
        newMieter.setMietende(LocalDate.of(2025, 12, 31));

        Mieter savedMieter = new Mieter("Neue Mieterin", LocalDate.of(2025, 1, 1), 2L);
        savedMieter.setId(2L);
        savedMieter.setStrasse("Neue Strasse 1");
        savedMieter.setPlz("8000");
        savedMieter.setOrt("Zürich");
        savedMieter.setMietende(LocalDate.of(2025, 12, 31));

        when(mieterService.saveMieter(any(Mieter.class))).thenReturn(savedMieter);

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(newMieter)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id", is(2)))
                .andExpect(jsonPath("$.name", is("Neue Mieterin")));
    }

    @Test
    void createMieter_OverlappingDates_ReturnsBadRequest() throws Exception {
        Mieter newMieter = new Mieter("Overlap", LocalDate.of(2024, 6, 1), 1L);
        newMieter.setStrasse("Strasse");
        newMieter.setPlz("3000");
        newMieter.setOrt("Bern");
        newMieter.setMietende(LocalDate.of(2024, 12, 31));

        when(mieterService.saveMieter(any(Mieter.class)))
                .thenThrow(new IllegalArgumentException("Mietzeit überschneidet sich mit bestehendem Mieter"));

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(newMieter)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void createMieter_MissingName_ReturnsBadRequest() throws Exception {
        String json = """
                {
                    "name": "",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2024-01-01",
                    "einheitId": 1
                }
                """;

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isBadRequest());

        verify(mieterService, never()).saveMieter(any());
    }

    @Test
    void createMieter_MissingMietbeginn_ReturnsBadRequest() throws Exception {
        String json = """
                {
                    "name": "Test",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "einheitId": 1
                }
                """;

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isBadRequest());

        verify(mieterService, never()).saveMieter(any());
    }

    @Test
    void createMieter_MissingEinheiten_ReturnsBadRequest() throws Exception {
        String json = """
                {
                    "name": "Test",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2024-01-01"
                }
                """;

        // Die Pflichtpruefung "mindestens eine Einheit" liegt seit Specs/Ladestationen.md im
        // Service, nicht mehr als @NotNull am Feld - der Controller macht daraus ein 400.
        when(mieterService.saveMieter(any()))
                .thenThrow(new IllegalArgumentException("Mindestens eine Einheit ist erforderlich"));

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isBadRequest());
    }

    // ==================== PUT /api/mieter/{id} Tests ====================

    @Test
    void updateMieter_ValidInput_ReturnsOk() throws Exception {
        when(mieterService.getMieterById(1L)).thenReturn(Optional.of(testMieter));

        Mieter updated = new Mieter("Max Muster Updated", LocalDate.of(2024, 1, 1), 1L);
        updated.setId(1L);
        updated.setStrasse("Neue Strasse");
        updated.setPlz("3001");
        updated.setOrt("Bern");
        updated.setMietende(LocalDate.of(2025, 6, 30));

        when(mieterService.saveMieter(any(Mieter.class))).thenReturn(updated);

        mockMvc.perform(put("/api/mieter/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(testMieter)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name", is("Max Muster Updated")));
    }

    @Test
    void updateMieter_NotFound_Returns404() throws Exception {
        when(mieterService.getMieterById(99L)).thenReturn(Optional.empty());

        mockMvc.perform(put("/api/mieter/99")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(testMieter)))
                .andExpect(status().isNotFound());

        verify(mieterService, never()).saveMieter(any());
    }

    @Test
    void updateMieter_InvalidDates_ReturnsBadRequest() throws Exception {
        when(mieterService.getMieterById(1L)).thenReturn(Optional.of(testMieter));
        when(mieterService.saveMieter(any(Mieter.class)))
                .thenThrow(new IllegalArgumentException("Mietende muss nach Mietbeginn liegen"));

        mockMvc.perform(put("/api/mieter/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(testMieter)))
                .andExpect(status().isBadRequest());
    }

    // ==================== DELETE /api/mieter/{id} Tests ====================

    @Test
    void deleteMieter_Exists_ReturnsNoContent() throws Exception {
        when(mieterService.deleteMieter(1L)).thenReturn(true);

        mockMvc.perform(delete("/api/mieter/1"))
                .andExpect(status().isNoContent());
    }

    @Test
    void deleteMieter_NotFound_Returns404() throws Exception {
        when(mieterService.deleteMieter(99L)).thenReturn(false);

        mockMvc.perform(delete("/api/mieter/99"))
                .andExpect(status().isNotFound());
    }

    @Test
    void deleteMieter_MitTarifpositionen_ReturnsBadRequestMitMeldung() throws Exception {
        // Der Loeschschutz des Service nennt die Anzahl - ohne catch im Controller waere daraus
        // ein 500 geworden und die Meldung nie beim Benutzer angekommen.
        when(mieterService.deleteMieter(1L)).thenThrow(new IllegalArgumentException(
                "Mieter kann nicht gelöscht werden: 2 Tarifposition(en) vorhanden"));

        mockMvc.perform(delete("/api/mieter/1"))
                .andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("2 Tarifposition")));
    }

    // ==================== Zuordnung mehrerer Einheiten (Specs/Ladestationen.md) ====================

    @Test
    void createMieter_MehrereEinheiten_ReichtAlleIdsWeiter() throws Exception {
        // Wohnung + zwei Ladestationen in einem Request
        String json = """
                {
                    "name": "Mit Wohnung und Ladestationen",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2026-01-01",
                    "einheitIds": [1, 2, 3]
                }
                """;

        when(mieterService.saveMieter(any(Mieter.class))).thenAnswer(invocation -> {
            Mieter uebergeben = invocation.getArgument(0);
            uebergeben.setId(7L);
            return uebergeben;
        });

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.einheitIds", hasSize(3)))
                .andExpect(jsonPath("$.einheitIds[2]", is(3)));

        ArgumentCaptor<Mieter> captor = ArgumentCaptor.forClass(Mieter.class);
        verify(mieterService).saveMieter(captor.capture());
        assertEquals(List.of(1L, 2L, 3L), captor.getValue().getEinheitIds());
    }

    /** Specs/Mieterverwaltung.md, FR-1: Der Zusatz wird gespeichert und zurueckgegeben. */
    @Test
    void createMieter_MitZusatz_ReichtZusatzWeiter() throws Exception {
        String json = """
                {
                    "name": "Max Muster",
                    "zusatz": "c/o Firma AG",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2026-01-01",
                    "einheitIds": [1]
                }
                """;

        when(mieterService.saveMieter(any(Mieter.class))).thenAnswer(invocation -> invocation.getArgument(0));

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.zusatz", is("c/o Firma AG")));

        ArgumentCaptor<Mieter> gespeichert = ArgumentCaptor.forClass(Mieter.class);
        verify(mieterService).saveMieter(gespeichert.capture());
        assertEquals("c/o Firma AG", gespeichert.getValue().getZusatz());
    }

    /** Der Zusatz ist optional: Ohne ihn wird gespeichert, das Feld bleibt leer. */
    @Test
    void createMieter_OhneZusatz_ReturnsCreated() throws Exception {
        String json = """
                {
                    "name": "Max Muster",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2026-01-01",
                    "einheitIds": [1]
                }
                """;

        when(mieterService.saveMieter(any(Mieter.class))).thenAnswer(invocation -> invocation.getArgument(0));

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.zusatz").doesNotExist());
    }

    /** Name, Zusatz, Strasse und Ort: hoechstens 45 Zeichen - eine Zeile der Anschrift (FR-4). */
    @Test
    void createMieter_AnschriftfeldZuLang_ReturnsBadRequest() throws Exception {
        for (String feld : List.of("name", "zusatz", "strasse", "ort")) {
            mockMvc.perform(post("/api/mieter")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(mieterJson(feld, "x".repeat(46))))
                    .andExpect(status().isBadRequest());
        }

        verify(mieterService, never()).saveMieter(any(Mieter.class));
    }

    @Test
    void createMieter_AnschriftfelderMit45Zeichen_ReturnsCreated() throws Exception {
        when(mieterService.saveMieter(any(Mieter.class))).thenAnswer(invocation -> invocation.getArgument(0));

        for (String feld : List.of("name", "zusatz", "strasse", "ort")) {
            mockMvc.perform(post("/api/mieter")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(mieterJson(feld, "x".repeat(45))))
                    .andExpect(status().isCreated());
        }
    }

    /** Gueltiger Mieter als JSON, ein Feld der Anschrift ersetzt. */
    private String mieterJson(String feld, String wert) throws Exception {
        Map<String, Object> mieter = new LinkedHashMap<>();
        mieter.put("name", "Max Muster");
        mieter.put("zusatz", "c/o Firma AG");
        mieter.put("strasse", "Strasse 1");
        mieter.put("plz", "3000");
        mieter.put("ort", "Bern");
        mieter.put("mietbeginn", "2026-01-01");
        mieter.put("einheitIds", List.of(1));
        mieter.put(feld, wert);
        return objectMapper.writeValueAsString(mieter);
    }

    @Test
    void createMieter_NurLadestation_ReturnsCreated() throws Exception {
        // Nutzer ohne Wohnung
        String json = """
                {
                    "name": "Nutzer ohne Wohnung",
                    "strasse": "Ladeweg 7",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2026-01-01",
                    "einheitIds": [42]
                }
                """;

        when(mieterService.saveMieter(any(Mieter.class))).thenAnswer(invocation -> {
            Mieter uebergeben = invocation.getArgument(0);
            uebergeben.setId(9L);
            return uebergeben;
        });

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.einheitIds", hasSize(1)))
                .andExpect(jsonPath("$.einheitIds[0]", is(42)));
    }

    @Test
    void createMieter_LeereEinheitenListe_ReturnsBadRequest() throws Exception {
        String json = """
                {
                    "name": "Ohne Einheit",
                    "strasse": "Strasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2026-01-01",
                    "einheitIds": []
                }
                """;

        when(mieterService.saveMieter(any()))
                .thenThrow(new IllegalArgumentException("Mindestens eine Einheit ist erforderlich"));

        mockMvc.perform(post("/api/mieter")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateMieter_LetzteEinheitEntfernt_ReturnsBadRequest() throws Exception {
        String json = """
                {
                    "name": "Max Muster",
                    "strasse": "Teststrasse 1",
                    "plz": "3000",
                    "ort": "Bern",
                    "mietbeginn": "2024-01-01",
                    "einheitIds": []
                }
                """;

        when(mieterService.getMieterById(1L)).thenReturn(Optional.of(testMieter));
        when(mieterService.saveMieter(any(Mieter.class)))
                .thenThrow(new IllegalArgumentException("Mindestens eine Einheit ist erforderlich"));

        mockMvc.perform(put("/api/mieter/1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(json))
                .andExpect(status().isBadRequest());
    }

    @Test
    void getAllMieter_LieferteinheitIdsMit() throws Exception {
        Mieter mitLadestation = new Mieter("Mit Ladestation", LocalDate.of(2026, 1, 1), 1L);
        mitLadestation.setId(3L);
        mitLadestation.setStrasse("Strasse 1");
        mitLadestation.setPlz("3000");
        mitLadestation.setOrt("Bern");
        mitLadestation.setEinheitIds(List.of(1L, 900L));

        when(mieterService.getAllMieter()).thenReturn(List.of(mitLadestation));

        mockMvc.perform(get("/api/mieter"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].einheitIds", hasSize(2)))
                .andExpect(jsonPath("$[0].einheitIds[1]", is(900)));
    }

    /** id und orgId aus dem Request-Body werden nicht uebernommen (FremdeIdBeimSpeichernIT). */
    @Test
    void createMieter_IdUndOrgIdImBody_WerdenIgnoriert() throws Exception {
        when(mieterService.saveMieter(any(Mieter.class))).thenReturn(new Mieter());

        mockMvc.perform(post("/api/mieter")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"id\":4711,\"orgId\":99,\"name\":\"Gekapert\",\"strasse\":\"Teststrasse 1\","
                    + "\"plz\":\"3000\",\"ort\":\"Bern\",\"mietbeginn\":\"2024-01-01\",\"einheitIds\":[1]}"))
                .andExpect(status().isCreated());

        verify(mieterService).saveMieter(argThat(m -> m.getId() == null && m.getOrgId() == null));
    }
}
