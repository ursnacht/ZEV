package ch.nacht.config;

import com.hivemq.client.mqtt.MqttClientConfig;
import com.hivemq.client.mqtt.MqttClientState;
import com.hivemq.client.mqtt.mqtt3.Mqtt3ClientConfig;
import org.junit.jupiter.api.Test;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.integration.mqtt.client.core.Mqtt3ClientManager;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Unit-Tests für die Verbindung in {@link MqttConfig} (Specs/MQTT-Integration.md, FR-1): Sitzungsart
 * (FR-1.5), automatischer Reconnect, Broker-Adresse, Anmeldung und die abonnierten Topics.
 *
 * <p>Mit {@code cleanSession = true} verwarf der Broker alle Nachrichten, die während eines Updates
 * des Backends eintrafen. Geprüft wird, dass die Einstellung bei der Verbindung ankommt und dass der
 * Standard aus {@code application-mqtt.yml} die dauerhafte Sitzung ist - ohne Broker. Den Empfang
 * gegen einen echten Broker prüft {@code MqttEmpfangIT}.
 */
class MqttConfigTest {

    private MqttConfig configMit(String brokerUrl, String username, String password, boolean cleanSession) {
        MqttConfig config = new MqttConfig();
        ReflectionTestUtils.setField(config, "brokerUrl", brokerUrl);
        ReflectionTestUtils.setField(config, "username", username);
        ReflectionTestUtils.setField(config, "password", password);
        ReflectionTestUtils.setField(config, "clientId", "zev-backend-subscriber");
        ReflectionTestUtils.setField(config, "cleanSession", cleanSession);
        return config;
    }

    private Mqtt3ClientManager managerMit(boolean cleanSession) {
        return configMit("tcp://localhost:1883", "", "", cleanSession).mqttClientManager();
    }

    /** Die Einstellungen des Clients, den der Manager aufbaut. */
    private Mqtt3ClientConfig clientConfig(Mqtt3ClientManager manager) {
        return (Mqtt3ClientConfig) ReflectionTestUtils.getField(manager, "mqttClientConfig");
    }

    @Test
    void mqttClientManager_CleanSessionFalse_DauerhafteSitzung() {
        assertFalse(managerMit(false).getMqttConnect().isCleanSession());
    }

    @Test
    void mqttClientManager_CleanSessionTrue_SitzungOhnePuffer() {
        assertTrue(managerMit(true).getMqttConnect().isCleanSession());
    }

    /** Auf Hene ist {@code MQTT_CLEAN_SESSION} nicht gesetzt - dort gilt der Standard der Datei. */
    @Test
    void applicationMqttYml_OhneUmgebungsvariable_DauerhafteSitzung() throws IOException {
        assertEquals("false", ausApplicationMqttYml("mqtt.clean-session"));
    }

    /** Nach einem Broker-Abbruch verbindet sich der Client selbst wieder (FR-1). */
    @Test
    void mqttClientManager_AutomatischerReconnektAktiv() {
        assertTrue(clientConfig(managerMit(false)).getAutomaticReconnect().isPresent());
    }

    /**
     * Der Manager baut seinen Client aus der Vorlage neu auf - geprüft wird deshalb der Client, der
     * wirklich verbindet: Reconnect, Client-ID und Anmeldung müssen dort angekommen sein.
     */
    @Test
    void mqttClientManager_GebauterClient_TraegtReconnectClientIdUndAnmeldung() {
        Mqtt3ClientManager manager =
                configMit("tcp://localhost:1883", "zevbackend", "geheim", false).mqttClientManager();
        manager.afterPropertiesSet();

        Mqtt3ClientConfig gebaut = manager.getClient().getConfig();
        assertTrue(gebaut.getAutomaticReconnect().isPresent());
        assertEquals("zev-backend-subscriber", gebaut.getClientIdentifier().orElseThrow().toString());
        assertEquals("zevbackend", gebaut.getSimpleAuth().orElseThrow().getUsername().toString());
    }

    /**
     * FR-1.8: Fehlt der Broker, kehrt der Start trotzdem sofort zurück. Der Manager des Frameworks
     * verbindet blockierend und käme mit automatischem Reconnect nie zurück - der Start der ganzen
     * Anwendung bliebe stehen.
     */
    @Test
    void mqttClientManager_BrokerNichtErreichbar_StartBlockiertNicht() throws Exception {
        int geschlossenerPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            geschlossenerPort = socket.getLocalPort();
        }
        Mqtt3ClientManager manager =
                configMit("tcp://localhost:" + geschlossenerPort, "", "", false).mqttClientManager();
        manager.afterPropertiesSet();
        try {
            assertTimeoutPreemptively(Duration.ofSeconds(5), manager::start);
            assertFalse(manager.isConnected());
            // «Läuft» heisst gestartet: Nur dann ruft Spring beim Herunterfahren stop() auf.
            assertTrue(manager.isRunning());
        } finally {
            manager.stop();
        }
    }

    /**
     * Ein Client, der nie verbunden war, muss sich trotzdem stoppen lassen: Sonst versuchte er es
     * nach dem Schliessen des Kontexts weiter und hielte mit seinem Thread die JVM offen.
     */
    @Test
    void mqttClientManager_NieVerbundenUndGestoppt_VersuchtEsNichtWeiter() throws Exception {
        int geschlossenerPort;
        try (ServerSocket socket = new ServerSocket(0)) {
            geschlossenerPort = socket.getLocalPort();
        }
        Mqtt3ClientManager manager =
                configMit("tcp://localhost:" + geschlossenerPort, "", "", false).mqttClientManager();
        manager.afterPropertiesSet();
        manager.start();

        manager.stop();

        assertFalse(manager.isRunning());
        // Der nächste gescheiterte Versuch (nach rund 1 s) bricht den Reconnect ab.
        for (int i = 0; i < 150 && manager.getClient().getState() != MqttClientState.DISCONNECTED; i++) {
            Thread.sleep(100);
        }
        assertEquals(MqttClientState.DISCONNECTED, manager.getClient().getState());
    }

    /** Die dauerhafte Sitzung haengt an der festen Client-ID (FR-1.5). */
    @Test
    void mqttClientManager_UebernimmtClientId() {
        assertEquals("zev-backend-subscriber",
                clientConfig(managerMit(false)).getClientIdentifier().orElseThrow().toString());
    }

    @Test
    void mqttClientManager_TcpUrl_HostUndPortOhneTls() {
        MqttClientConfig config = clientConfig(
                configMit("tcp://mosquitto:1883", "", "", false).mqttClientManager());

        assertEquals("mosquitto", config.getServerHost());
        assertEquals(1883, config.getServerPort());
        assertTrue(config.getSslConfig().isEmpty());
    }

    @Test
    void mqttClientManager_MqttUrl_OhneTlsMitStandardPort() {
        MqttClientConfig config = clientConfig(configMit("mqtt://mosquitto", "", "", false).mqttClientManager());

        assertEquals("mosquitto", config.getServerHost());
        assertEquals(1883, config.getServerPort());
        assertTrue(config.getSslConfig().isEmpty());
    }

    /** Container-Namen dürfen Unterstriche tragen; {@code java.net.URI} lieferte dafür keinen Host. */
    @Test
    void mqttClientManager_HostMitUnterstrich_WirdAngenommen() {
        MqttClientConfig config = clientConfig(
                configMit("tcp://zev_mosquitto:1883/", "", "", false).mqttClientManager());

        assertEquals("zev_mosquitto", config.getServerHost());
        assertEquals(1883, config.getServerPort());
    }

    @Test
    void mqttClientManager_TlsUrl_MitTlsUndStandardPort() {
        for (String url : new String[]{"tls://nas.local", "ssl://nas.local", "mqtts://nas.local"}) {
            MqttClientConfig config = clientConfig(configMit(url, "", "", false).mqttClientManager());

            assertEquals("nas.local", config.getServerHost(), url);
            assertEquals(8883, config.getServerPort(), url);
            assertTrue(config.getSslConfig().isPresent(), url);
        }
    }

    @Test
    void mqttClientManager_TcpUrlOhnePort_StandardPort1883() {
        assertEquals(1883, clientConfig(configMit("tcp://localhost", "", "", false).mqttClientManager()).getServerPort());
    }

    @Test
    void mqttClientManager_UnbekanntesSchemaOderOhneHost_WirdAbgewiesen() {
        assertThrows(IllegalArgumentException.class,
                () -> configMit("http://localhost:1883", "", "", false).mqttClientManager());
        assertThrows(IllegalArgumentException.class,
                () -> configMit("localhost:1883", "", "", false).mqttClientManager());
        assertThrows(IllegalArgumentException.class,
                () -> configMit("tcp:///", "", "", false).mqttClientManager());
        assertThrows(IllegalArgumentException.class,
                () -> configMit("tcp://benutzer:geheim@localhost:1883", "", "", false).mqttClientManager());
        assertThrows(IllegalArgumentException.class,
                () -> configMit("tcp://localhost:1883/pfad", "", "", false).mqttClientManager());
    }

    @Test
    void mqttClientManager_MitBenutzer_MeldetSichAn() {
        Mqtt3ClientConfig config = clientConfig(
                configMit("tcp://localhost:1883", "zevbackend", "geheim-ä", false).mqttClientManager());

        var auth = config.getSimpleAuth().orElseThrow();
        assertEquals("zevbackend", auth.getUsername().toString());
        assertEquals("geheim-ä", StandardCharsets.UTF_8.decode(auth.getPassword().orElseThrow()).toString());
    }

    @Test
    void mqttClientManager_BenutzerOhnePasswort_SendetKeinPasswort() {
        Mqtt3ClientConfig config = clientConfig(
                configMit("tcp://localhost:1883", "zevbackend", "", false).mqttClientManager());

        assertEquals("zevbackend", config.getSimpleAuth().orElseThrow().getUsername().toString());
        assertTrue(config.getSimpleAuth().orElseThrow().getPassword().isEmpty());
    }

    @Test
    void mqttClientManager_OhneBenutzer_KeineAnmeldung() {
        assertTrue(clientConfig(managerMit(false)).getSimpleAuth().isEmpty());
    }

    /** Ohne {@code MQTT_TOPIC} abonniert das Backend das Topic-Muster des Pi. */
    @Test
    void applicationMqttYml_OhneUmgebungsvariable_TopicDefault() throws IOException {
        assertEquals("zev/+/+/messwert", ausApplicationMqttYml("mqtt.topic"));
    }

    @Test
    void abonnierteTopics_OhneGplugTopic_NurPiTopic() {
        MqttConfig config = new MqttConfig();
        ReflectionTestUtils.setField(config, "topic", "zev/+/+/messwert");

        assertArrayEquals(new String[]{"zev/+/+/messwert"}, config.abonnierteTopics());
    }

    /** FR-10.2: das zweite Abo fuer die gPlugK laeuft ueber denselben Adapter. */
    @Test
    void abonnierteTopics_MitGplugTopic_BeideTopics() {
        MqttConfig config = new MqttConfig();
        ReflectionTestUtils.setField(config, "topic", "zev/+/+/messwert");
        ReflectionTestUtils.setField(config, "topicGplug", "gPlug/+/+/tele/SENSOR");

        assertArrayEquals(new String[]{"zev/+/+/messwert", "gPlug/+/+/tele/SENSOR"}, config.abonnierteTopics());
    }

    /** Leeres {@code MQTT_TOPIC_GPLUG} schaltet das gPlug-Abo ab. */
    @Test
    void abonnierteTopics_GplugTopicLeer_NurPiTopic() {
        MqttConfig config = new MqttConfig();
        ReflectionTestUtils.setField(config, "topic", "zev/+/+/messwert");
        ReflectionTestUtils.setField(config, "topicGplug", " ");

        assertArrayEquals(new String[]{"zev/+/+/messwert"}, config.abonnierteTopics());
    }

    @Test
    void mqttInbound_UngueltigeQos_WirdAbgewiesen() {
        MqttConfig config = configMit("tcp://localhost:1883", "", "", false);
        ReflectionTestUtils.setField(config, "topic", "zev/+/+/messwert");
        ReflectionTestUtils.setField(config, "qos", 3);

        assertThrows(IllegalArgumentException.class,
                () -> config.mqttInbound(config.mqttClientManager(), config.mqttInputChannel()));
    }

    /** Ohne {@code MQTT_TOPIC_GPLUG} abonniert das Backend die SENSOR-Meldungen der gPlugK. */
    @Test
    void applicationMqttYml_OhneUmgebungsvariable_GplugTopicDefault() throws IOException {
        assertEquals("gPlug/+/+/tele/SENSOR", ausApplicationMqttYml("mqtt.topic-gplug"));
    }

    private String ausApplicationMqttYml(String schluessel) throws IOException {
        StandardEnvironment env = new StandardEnvironment();
        env.getPropertySources().remove(StandardEnvironment.SYSTEM_ENVIRONMENT_PROPERTY_SOURCE_NAME);
        new YamlPropertySourceLoader()
                .load("application-mqtt", new ClassPathResource("application-mqtt.yml"))
                .forEach(env.getPropertySources()::addLast);
        return env.getProperty(schluessel);
    }
}
