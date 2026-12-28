package ch.nacht.config;

import ch.nacht.health.MqttHealthIndicator;
import ch.nacht.service.MqttIngestService;
import com.hivemq.client.mqtt.MqttClient;
import com.hivemq.client.mqtt.datatypes.MqttQos;
import com.hivemq.client.mqtt.mqtt3.Mqtt3BlockingClient;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.InOrder;
import org.springframework.boot.health.contributor.Status;
import org.springframework.context.ApplicationListener;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.MapPropertySource;
import org.springframework.integration.config.EnableIntegration;
import org.springframework.integration.mqtt.client.event.MqttSubscribedEvent;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.timeout;
import static org.mockito.Mockito.verify;

/**
 * MQTT-Empfang gegen einen echten Broker (Mosquitto im Container) - Specs/MQTT-Integration.md, FR-1.
 *
 * <p><b>Warum ein IT:</b> {@link MqttConfigTest} prüft nur, dass die Einstellungen beim Client
 * ankommen. Ob eine Meldung wirklich bis zum {@link MqttIngestService} gelangt und ob der Broker die
 * während eines Ausfalls gepufferten Meldungen nachliefert (FR-1.5), zeigt erst eine echte
 * Verbindung - und genau das hängt an der Client-Bibliothek, die mit Spring Integration 7.2 von
 * Eclipse Paho auf den HiveMQ-Client gewechselt hat (FR-1.7).
 *
 * <p>Ohne Datenbank und ohne Spring Boot: ein kleiner Kontext mit {@link MqttConfig} und einem
 * Mock des Ingest-Service.
 */
class MqttEmpfangIT {

    /** Dasselbe Image wie im Betrieb (pi-gateway/deploy/mosquitto), hier ohne Anmeldung. */
    private static final GenericContainer<?> BROKER = new GenericContainer<>("eclipse-mosquitto:2")
            .withCommand("mosquitto", "-c", "/mosquitto-no-auth.conf")
            .withExposedPorts(1883)
            .waitingFor(Wait.forListeningPort());

    static {
        BROKER.start();
    }

    private AnnotationConfigApplicationContext kontext;
    private TcpWeiche weiche;
    /** Zählt die bestätigten Abos des laufenden Kontexts ({@link MqttSubscribedEvent}). */
    private final Semaphore abos = new Semaphore(0);

    @AfterEach
    void schliesseKontext() {
        if (kontext != null) {
            kontext.close();
        }
        if (weiche != null) {
            weiche.stoppe();
        }
    }

    @Test
    void empfaengtMeldungenBeiderTopicsAlsUtf8() throws Exception {
        MqttIngestService ingest = mock(MqttIngestService.class);
        AtomicReference<String> thread = new AtomicReference<>();
        doAnswer(aufruf -> {
            thread.set(Thread.currentThread().getName());
            return null;
        }).when(ingest).handle(anyString(), anyString());
        starte(ingest, clientId());

        sende("zev/4/PV-SolarLog/messwert", "{\"einheit\":\"Küche\",\"total\":12.5}");
        sende("gPlug/4/BKW/tele/SENSOR", "{\"Time\":\"2026-12-28T08:17:20\"}");

        verify(ingest, timeout(10_000)).handle("zev/4/PV-SolarLog/messwert", "{\"einheit\":\"Küche\",\"total\":12.5}");
        verify(ingest, timeout(10_000)).handle("gPlug/4/BKW/tele/SENSOR", "{\"Time\":\"2026-12-28T08:17:20\"}");
        // FR-1.7: verarbeitet wird im eigenen Thread, nicht in denen des MQTT-Clients
        assertEquals("mqtt-ingest", thread.get());
    }

    /** Ein fremdes Topic gehört nicht zu den Abos und erreicht den Ingest-Service nicht. */
    @Test
    void ignoriertFremdeTopics() throws Exception {
        MqttIngestService ingest = mock(MqttIngestService.class);
        starte(ingest, clientId());

        sende("anderes/thema", "x");
        sende("zev/4/A/messwert", "danach");

        verify(ingest, timeout(10_000)).handle("zev/4/A/messwert", "danach");
        verify(ingest, timeout(500).times(1)).handle(anyString(), anyString());
    }

    /**
     * FR-1.5: Mit dauerhafter Sitzung (feste Client-ID, {@code clean-session: false}) behält der
     * Broker das Abo über einen Neustart des Backends und liefert die QoS-1-Meldungen nach, die
     * währenddessen eintrafen - in der Reihenfolge, in der sie gesendet wurden.
     */
    @Test
    void dauerhafteSitzung_LiefertWaehrendDesAusfallsGepufferteMeldungenInReihenfolge() throws Exception {
        String clientId = clientId();
        starte(mock(MqttIngestService.class), clientId);
        kontext.close();

        for (int i = 1; i <= 5; i++) {
            sende("zev/4/Zaehler/messwert", "meldung-" + i);
        }

        MqttIngestService ingest = mock(MqttIngestService.class);
        starte(ingest, clientId);

        verify(ingest, timeout(15_000)).handle("zev/4/Zaehler/messwert", "meldung-5");
        InOrder reihenfolge = inOrder(ingest);
        for (int i = 1; i <= 5; i++) {
            reihenfolge.verify(ingest).handle("zev/4/Zaehler/messwert", "meldung-" + i);
        }
    }

    /**
     * FR-1.8: Fehlt der Broker beim Start, startet das Backend trotzdem (Health DOWN) und empfängt,
     * sobald der Broker erreichbar ist.
     */
    @Test
    void brokerFehltBeimStart_StartetTrotzdemUndEmpfaengtSobaldErDaIst() throws Exception {
        weiche = new TcpWeiche(BROKER.getHost(), BROKER.getMappedPort(1883));
        MqttIngestService ingest = mock(MqttIngestService.class);

        assertTimeoutPreemptively(Duration.ofSeconds(20),
                () -> starteOhneAufDasAboZuWarten(ingest, clientId(), "tcp://localhost:" + weiche.port()));
        assertEquals(Status.DOWN, kontext.getBean(MqttHealthIndicator.class).health().getStatus());

        weiche.starte();
        assertTrue(abos.tryAcquire(60, TimeUnit.SECONDS), "Nach dem Erscheinen des Brokers kam kein Abo zustande");
        sende("zev/4/Spaet/messwert", "nach-dem-start");

        verify(ingest, timeout(10_000)).handle("zev/4/Spaet/messwert", "nach-dem-start");
        assertEquals(Status.UP, kontext.getBean(MqttHealthIndicator.class).health().getStatus());
    }

    /**
     * FR-1.4 / FR-1.5: Bricht die Verbindung ab, meldet der Health-Indicator DOWN, der Client
     * verbindet von selbst neu, und die Meldungen aus der Zwischenzeit kommen in Reihenfolge an.
     */
    @Test
    void verbindungBrichtAb_VerbindetNeuUndLiefertDieMeldungenDerZwischenzeit() throws Exception {
        weiche = new TcpWeiche(BROKER.getHost(), BROKER.getMappedPort(1883));
        weiche.starte();
        MqttIngestService ingest = mock(MqttIngestService.class);
        starteOhneAufDasAboZuWarten(ingest, clientId(), "tcp://localhost:" + weiche.port());
        assertTrue(abos.tryAcquire(15, TimeUnit.SECONDS), "Das Abo kam nicht zustande");
        sende("zev/4/Zaehler/messwert", "vorher");
        verify(ingest, timeout(10_000)).handle("zev/4/Zaehler/messwert", "vorher");

        weiche.stoppe();
        MqttHealthIndicator health = kontext.getBean(MqttHealthIndicator.class);
        for (int i = 0; i < 100 && health.health().getStatus() == Status.UP; i++) {
            Thread.sleep(100);
        }
        assertEquals(Status.DOWN, health.health().getStatus());
        sende("zev/4/Zaehler/messwert", "zwischenzeit-1");
        sende("zev/4/Zaehler/messwert", "zwischenzeit-2");

        weiche.starte();

        verify(ingest, timeout(60_000).atLeastOnce()).handle("zev/4/Zaehler/messwert", "zwischenzeit-2");
        // QoS 1 heisst «mindestens einmal»: Wurde die Verbindung getrennt, bevor die Bestätigung einer
        // Meldung beim Broker war, kommt sie nach dem Wiederverbinden nochmals (NFR-3, Upsert fängt es
        // auf). Geprüft wird deshalb die Reihenfolge ohne unmittelbare Wiederholungen.
        ArgumentCaptor<String> nutzlasten = ArgumentCaptor.forClass(String.class);
        verify(ingest, atLeast(3)).handle(eq("zev/4/Zaehler/messwert"), nutzlasten.capture());
        List<String> ohneWiederholung = new ArrayList<>();
        for (String nutzlast : nutzlasten.getAllValues()) {
            if (ohneWiederholung.isEmpty() || !ohneWiederholung.getLast().equals(nutzlast)) {
                ohneWiederholung.add(nutzlast);
            }
        }
        assertEquals(List.of("vorher", "zwischenzeit-1", "zwischenzeit-2"), ohneWiederholung);
        assertEquals(Status.UP, health.health().getStatus());
    }

    /**
     * NFR-3: Ein Fehler bei der Verarbeitung einer Meldung hält den Empfang nicht auf, und die
     * Meldung gilt trotzdem als zugestellt - der Broker liefert sie nach einem Neustart nicht erneut.
     */
    @Test
    void verarbeitungWirftFehler_NaechsteMeldungKommtUndDieFehlerhafteWirdNichtWiederholt() throws Exception {
        String clientId = clientId();
        MqttIngestService ingest = mock(MqttIngestService.class);
        doThrow(new IllegalStateException("kaputt")).when(ingest).handle("zev/4/A/messwert", "wirft");
        starte(ingest, clientId);

        sende("zev/4/A/messwert", "wirft");
        sende("zev/4/A/messwert", "danach");

        verify(ingest, timeout(15_000)).handle("zev/4/A/messwert", "danach");
        verify(ingest).handle("zev/4/A/messwert", "wirft");

        // Gegenprobe über die dauerhafte Sitzung: Wäre "wirft" unbestätigt geblieben, käme es jetzt wieder.
        kontext.close();
        MqttIngestService nachNeustart = mock(MqttIngestService.class);
        starte(nachNeustart, clientId);
        sende("zev/4/A/messwert", "kontrolle");

        verify(nachNeustart, timeout(15_000)).handle("zev/4/A/messwert", "kontrolle");
        verify(nachNeustart, never()).handle("zev/4/A/messwert", "wirft");
        verify(nachNeustart, never()).handle("zev/4/A/messwert", "danach");
    }

    /** FR-8.2: Mit laufendem Adapter und stehender Verbindung meldet der Health-Indicator UP. */
    @Test
    void healthIndicator_MitVerbindung_Up() throws Exception {
        starte(mock(MqttIngestService.class), clientId());

        var health = kontext.getBean(MqttHealthIndicator.class).health();

        assertEquals(Status.UP, health.getStatus());
        assertEquals(true, health.getDetails().get("verbunden"));
    }

    // ------------------------------------------------------------------------------------------

    private static String clientId() {
        return "zev-it-" + UUID.randomUUID();
    }

    /** Startet den Kontext und wartet, bis das Abo beim Broker steht. */
    private void starte(MqttIngestService ingest, String clientId) throws InterruptedException {
        starteOhneAufDasAboZuWarten(ingest, clientId,
                "tcp://" + BROKER.getHost() + ":" + BROKER.getMappedPort(1883));
        assertTrue(abos.tryAcquire(15, TimeUnit.SECONDS), "Das Abo kam nicht zustande");
    }

    private void starteOhneAufDasAboZuWarten(MqttIngestService ingest, String clientId, String brokerUrl) {
        abos.drainPermits();
        kontext = new AnnotationConfigApplicationContext();
        kontext.getEnvironment().setActiveProfiles("mqtt");
        kontext.getEnvironment().getPropertySources().addFirst(new MapPropertySource("mqtt-it", Map.of(
                "mqtt.broker.url", brokerUrl,
                "mqtt.client-id", clientId,
                "mqtt.clean-session", "false")));
        kontext.registerBean(MqttIngestService.class, () -> ingest);
        kontext.registerBean("abonniertListener", ApplicationListener.class,
                () -> (ApplicationListener<MqttSubscribedEvent>) event -> abos.release());
        kontext.register(IntegrationKontext.class, MqttConfig.class, MqttHealthIndicator.class);
        kontext.refresh();
    }

    /**
     * Leitet einen lokalen Port an den Broker weiter und lässt sich aus- und wieder einschalten: So
     * lässt sich «Broker nicht erreichbar» nachstellen, ohne den Container der anderen Tests zu stoppen.
     */
    private static final class TcpWeiche {
        private final String zielHost;
        private final int zielPort;
        private final int port;
        private final List<Socket> verbindungen = new CopyOnWriteArrayList<>();
        private volatile ServerSocket server;

        TcpWeiche(String zielHost, int zielPort) throws IOException {
            this.zielHost = zielHost;
            this.zielPort = zielPort;
            try (ServerSocket frei = new ServerSocket(0)) {
                this.port = frei.getLocalPort();
            }
        }

        int port() {
            return port;
        }

        void starte() throws IOException {
            ServerSocket neu = new ServerSocket();
            neu.setReuseAddress(true);
            neu.bind(new InetSocketAddress("localhost", port));
            server = neu;
            Thread annahme = new Thread(() -> {
                while (!neu.isClosed()) {
                    try {
                        Socket herein = neu.accept();
                        Socket hinaus = new Socket(zielHost, zielPort);
                        verbindungen.add(herein);
                        verbindungen.add(hinaus);
                        pumpe(herein, hinaus);
                        pumpe(hinaus, herein);
                    } catch (IOException geschlossen) {
                        return;
                    }
                }
            }, "tcp-weiche");
            annahme.setDaemon(true);
            annahme.start();
        }

        void stoppe() {
            schliesse(server);
            verbindungen.forEach(TcpWeiche::schliesse);
            verbindungen.clear();
        }

        private static void pumpe(Socket von, Socket nach) {
            Thread pumpe = new Thread(() -> {
                try {
                    von.getInputStream().transferTo(nach.getOutputStream());
                } catch (IOException geschlossen) {
                    // Verbindung beendet
                } finally {
                    schliesse(von);
                    schliesse(nach);
                }
            }, "tcp-weiche-pumpe");
            pumpe.setDaemon(true);
            pumpe.start();
        }

        private static void schliesse(java.io.Closeable c) {
            if (c != null) {
                try {
                    c.close();
                } catch (IOException ignoriert) {
                    // schon geschlossen
                }
            }
        }
    }

    /** Veröffentlicht mit QoS 1 über einen eigenen Client, wie der Pi bzw. die Bridge der gPlugs. */
    private static void sende(String topic, String nutzlast) {
        Mqtt3BlockingClient sender = MqttClient.builder()
                .useMqttVersion3()
                .identifier("zev-it-sender-" + UUID.randomUUID())
                .serverHost(BROKER.getHost())
                .serverPort(BROKER.getMappedPort(1883))
                .buildBlocking();
        sender.connect();
        try {
            sender.publishWith()
                    .topic(topic)
                    .qos(MqttQos.AT_LEAST_ONCE)
                    .payload(nutzlast.getBytes(StandardCharsets.UTF_8))
                    .send();
        } finally {
            sender.disconnect();
        }
    }

    @Configuration
    @EnableIntegration
    static class IntegrationKontext {
        /** Die {@code @Value}-Platzhalter in {@link MqttConfig} brauchen ihn ausserhalb von Spring Boot. */
        @Bean
        static org.springframework.context.support.PropertySourcesPlaceholderConfigurer platzhalter() {
            return new org.springframework.context.support.PropertySourcesPlaceholderConfigurer();
        }
    }
}
