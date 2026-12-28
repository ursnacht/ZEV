package ch.nacht.config;

import ch.nacht.service.MqttIngestService;
import com.hivemq.client.mqtt.MqttClient;
import com.hivemq.client.mqtt.datatypes.MqttQos;
import com.hivemq.client.mqtt.mqtt3.Mqtt3Client;
import com.hivemq.client.mqtt.mqtt3.Mqtt3ClientBuilder;
import com.hivemq.client.mqtt.mqtt3.Mqtt3ClientConfig;
import com.hivemq.client.mqtt.mqtt3.message.connect.Mqtt3Connect;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.integration.IntegrationMessageHeaderAccessor;
import org.springframework.integration.acks.SimpleAcknowledgment;
import org.springframework.integration.annotation.ServiceActivator;
import org.springframework.integration.channel.DirectChannel;
import org.springframework.integration.mqtt.client.core.Mqtt3ClientManager;
import org.springframework.integration.mqtt.client.inbound.Mqtt3MessageDrivenChannelAdapter;
import org.springframework.integration.mqtt.client.support.MqttHeaders;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.MessageHandler;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * MQTT-Subscriber (Spring Integration + HiveMQ-Client, Protokoll MQTT 3.1.1). NUR aktiv mit
 * Spring-Profil {@code mqtt} (siehe MQTT-Integration.md FR-1). Ohne Profil wird kein Broker-Client
 * gestartet.
 *
 * <p>Bis Spring Integration 7.1 lief der Empfang ueber {@code spring-integration-mqtt} mit Eclipse
 * Paho; das Modul ist seit 7.2 zum Entfernen markiert und durch {@code spring-integration-mqtt-client}
 * abgeloest (MQTT-Integration.md, FR-1.7).
 */
@Configuration
@Profile("mqtt")
public class MqttConfig {

    private static final Logger log = LoggerFactory.getLogger(MqttConfig.class);

    @Value("${mqtt.broker.url}")
    private String brokerUrl;

    @Value("${mqtt.broker.username:}")
    private String username;

    @Value("${mqtt.broker.password:}")
    private String password;

    @Value("${mqtt.client-id:zev-backend-subscriber}")
    private String clientId;

    @Value("${mqtt.topic:zev/+/+/messwert}")
    private String topic;

    /** Zweites Abo fuer die gPlugK (MQTT-Integration.md, FR-10); leer = kein gPlug-Abo. */
    @Value("${mqtt.topic-gplug:gPlug/+/+/tele/SENSOR}")
    private String topicGplug;

    @Value("${mqtt.qos:1}")
    private int qos;

    /**
     * {@code false} = dauerhafte Sitzung: Der Broker behält das Abo über einen Neustart des Backends
     * hinweg und sammelt die QoS-1-Nachrichten, bis es wieder verbunden ist. Mit {@code true} verwarf
     * er sie, solange das Backend fehlte - die Energie blieb dank absoluter Zählerstände zwar
     * erhalten, fiel aber gebündelt ins nächste Intervall (MQTT-Integration.md, FR-1.5).
     *
     * <p>Setzt eine feste Client-ID voraus, die nur <b>eine</b> Instanz je Broker verwendet.
     */
    @Value("${mqtt.clean-session:false}")
    private boolean cleanSession;

    /**
     * Verarbeitet die Meldungen <b>nacheinander</b> in einem eigenen Thread - wie zuvor der eine
     * Callback-Thread von Paho. Ohne ihn liefen die Datenbankzugriffe der Verarbeitung in den Threads
     * des MQTT-Clients, und zwei Meldungen desselben Zaehlers koennten sich ueberholen.
     *
     * <p>Bewusst <b>keine Bean</b>: Eine Bean vom Typ {@code Executor} liesse Spring Boot seinen
     * {@code applicationTaskExecutor} nicht mehr anlegen.
     */
    private final ExecutorService ingestExecutor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "mqtt-ingest");
        thread.setDaemon(true);
        return thread;
    });

    /**
     * Beim Herunterfahren die bereits uebernommenen Meldungen noch fertig verarbeiten. Der Adapter
     * ist dann schon gestoppt (er haengt von dieser Konfiguration ab), es kommt nichts mehr nach.
     */
    @PreDestroy
    void beendeIngestExecutor() {
        // Mit Frist: Nach einem Neustart mit grossem Rueckstau koennen viele Meldungen warten. Was nicht
        // mehr drankommt, ist unbestaetigt und wird vom Broker erneut zugestellt (manualAck).
        ingestExecutor.shutdown();
        try {
            if (!ingestExecutor.awaitTermination(20, TimeUnit.SECONDS)) {
                ingestExecutor.shutdownNow();
            }
        } catch (InterruptedException unterbrochen) {
            ingestExecutor.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }

    /**
     * Client und Verbindung. Der Manager verbindet beim Start und haelt den Client; der
     * Health-Indicator fragt den Adapter nach dem Verbindungsstatus (FR-8.2).
     *
     * <p>Automatischer Reconnect ist Pflicht: Ohne ihn bliebe das Backend nach einem Abbruch der
     * Verbindung fuer immer getrennt.
     */
    @Bean
    public Mqtt3ClientManager mqttClientManager() {
        BrokerAdresse adresse = BrokerAdresse.aus(brokerUrl);
        AtomicBoolean gestoppt = new AtomicBoolean();

        Mqtt3ClientBuilder builder = MqttClient.builder()
                .useMqttVersion3()
                .identifier(clientId)
                .serverHost(adresse.host())
                .serverPort(adresse.port())
                .automaticReconnectWithDefaultConfig()
                // Laeuft NACH dem Reconnect-Listener des Clients und kann dessen Entscheid aufheben.
                .addDisconnectedListener(kontext -> {
                    if (gestoppt.get()) {
                        // Beim Herunterfahren nicht weiter verbinden: Ein nie verbundener Client liesse
                        // sich sonst nicht stoppen und hielte mit seinem Thread die JVM offen.
                        kontext.getReconnector().reconnect(false);
                    } else {
                        // Der Client selbst meldet einen fehlenden Broker nirgends - ohne diese Zeile
                        // stuende ein Ausfall nur im Health-Status.
                        log.warn("MQTT: keine Verbindung zum Broker {}:{} ({}) - naechster Versuch folgt: {}",
                                adresse.host(), adresse.port(), kontext.getSource(), kontext.getCause().toString());
                    }
                });
        if (adresse.tls()) {
            builder = builder.sslWithDefaultConfig();
        }
        if (!username.isBlank()) {
            var anmeldung = builder.simpleAuth().username(username);
            builder = password.isEmpty()
                    ? anmeldung.applySimpleAuth()
                    : anmeldung.password(password.getBytes(StandardCharsets.UTF_8)).applySimpleAuth();
        }
        Mqtt3Client vorlage = builder.build();

        Mqtt3ClientManager manager = new NichtBlockierenderClientManager(vorlage.getConfig(), gestoppt);
        manager.setMqttConnect(Mqtt3Connect.builder().cleanSession(cleanSession).build());
        return manager;
    }

    /**
     * Verbindet beim Start, <b>ohne darauf zu warten</b>.
     *
     * <p>Der Manager des Frameworks verbindet blockierend. Mit automatischem Reconnect meldet der
     * HiveMQ-Client einen gescheiterten ersten Versuch aber nicht als Fehler, sondern versucht es
     * weiter - der Aufruf kehrte nie zurueck, und mit ihm blieb der Start der ganzen Anwendung
     * stehen (kein Webserver, keine Health-Endpunkte), solange der Broker fehlt. So startet das
     * Backend auch ohne Broker; der Adapter abonniert, sobald die Verbindung steht.
     */
    static class NichtBlockierenderClientManager extends Mqtt3ClientManager {

        /** Geteilt mit dem Listener in {@link #mqttClientManager()}, der den Reconnect abbricht. */
        private final AtomicBoolean gestoppt;
        private volatile boolean gestartet;

        NichtBlockierenderClientManager(Mqtt3ClientConfig config, AtomicBoolean gestoppt) {
            super(config);
            this.gestoppt = gestoppt;
        }

        @Override
        public void start() {
            gestoppt.set(false);
            gestartet = true;
            if (isConnected()) {
                return;
            }
            // Mit automatischem Reconnect endet dieses Future erst beim Erfolg; Fehlversuche meldet
            // der Listener in mqttClientManager().
            getClient().toAsync().connect(getMqttConnect()).whenComplete((bestaetigung, fehler) -> {
                if (fehler != null) {
                    log.warn("MQTT: Verbindung zum Broker gescheitert: {}", fehler.toString());
                } else {
                    log.info("MQTT: mit dem Broker verbunden");
                }
            });
        }

        /**
         * «Laeuft» heisst gestartet, nicht verbunden: Sonst riefe Spring {@code stop()} fuer einen
         * Client, der gerade neu verbindet, gar nicht erst auf.
         */
        @Override
        public boolean isRunning() {
            return gestartet;
        }

        @Override
        public void stop() {
            gestoppt.set(true);
            gestartet = false;
            if (isConnected()) {
                super.stop();
            }
            // Nicht verbunden: Der naechste gescheiterte Versuch bricht den Reconnect ab (Listener).
        }
    }

    /** Host, Port und TLS aus {@code mqtt.broker.url} ({@code <schema>://<host>[:<port>]}). */
    record BrokerAdresse(String host, int port, boolean tls) {

        // Eigenes Muster statt java.net.URI: Jene lehnt Hostnamen mit Unterstrich ab (getHost() == null),
        // wie sie Container-Namen haben koennen.
        private static final Pattern MUSTER = Pattern.compile("^([A-Za-z]+)://([^:/\\s@]+)(?::(\\d{1,5}))?/?$");

        static BrokerAdresse aus(String url) {
            Matcher treffer = MUSTER.matcher(url == null ? "" : url.trim());
            if (!treffer.matches()) {
                throw new IllegalArgumentException(
                        "mqtt.broker.url muss die Form <schema>://<host>[:<port>] haben: " + url);
            }
            String schema = treffer.group(1).toLowerCase(Locale.ROOT);
            boolean tls = switch (schema) {
                case "tcp", "mqtt" -> false;
                case "ssl", "tls", "mqtts" -> true;
                default -> throw new IllegalArgumentException(
                        "mqtt.broker.url: Schema '" + schema + "' wird nicht unterstuetzt (tcp, mqtt, ssl, tls, mqtts): "
                                + url);
            };
            int port = treffer.group(3) != null ? Integer.parseInt(treffer.group(3)) : (tls ? 8883 : 1883);
            return new BrokerAdresse(treffer.group(2), port, tls);
        }
    }

    @Bean
    public MessageChannel mqttInputChannel() {
        return new DirectChannel();
    }

    @Bean
    public Mqtt3MessageDrivenChannelAdapter mqttInbound(Mqtt3ClientManager mqttClientManager,
                                                        MessageChannel mqttInputChannel) {
        // Beide Abos ueber dieselbe Verbindung und Sitzung (eine Client-ID, FR-1.3).
        Mqtt3MessageDrivenChannelAdapter adapter =
                new Mqtt3MessageDrivenChannelAdapter(mqttClientManager, abonnierteTopics());
        MqttQos dienstguete = MqttQos.fromCode(qos);
        if (dienstguete == null) {
            throw new IllegalArgumentException("mqtt.qos muss 0, 1 oder 2 sein: " + qos);
        }
        adapter.setQos(dienstguete);
        // Nutzlast bleibt byte[] (Standard) und wird im Handler als UTF-8 gelesen: Mit einem Zieltyp
        // String liefe sie durch die Message-Converter von Spring Integration, und der JSON-Converter
        // versuchte, die Meldung zu deuten.
        adapter.setExecutor(ingestExecutor);
        // Bestaetigt wird erst NACH der Verarbeitung (im Handler unten). Sonst gaelte eine Meldung beim
        // Broker als zugestellt, sobald sie in der Warteschlange des Executors liegt - bei einem
        // Absturz oder Neustart ginge sie verloren (NFR-3: mindestens einmal).
        adapter.setManualAck(true);
        adapter.setOutputChannel(mqttInputChannel);
        return adapter;
    }

    /** Das Topic des Pi und - falls gesetzt - das der gPlugK (FR-10.2). */
    String[] abonnierteTopics() {
        return topicGplug == null || topicGplug.isBlank()
                ? new String[]{topic}
                : new String[]{topic, topicGplug};
    }

    @Bean
    @ServiceActivator(inputChannel = "mqttInputChannel")
    public MessageHandler mqttMessageHandler(MqttIngestService ingestService) {
        return message -> {
            try {
                Object topicHeader = message.getHeaders().get(MqttHeaders.RECEIVED_TOPIC);
                String receivedTopic = topicHeader != null ? topicHeader.toString() : null;
                Object nutzlast = message.getPayload();
                String payload = nutzlast instanceof byte[] bytes
                        ? new String(bytes, StandardCharsets.UTF_8)
                        : nutzlast.toString();
                ingestService.handle(receivedTopic, payload);
            } finally {
                // Immer bestaetigen, auch nach einem Fehler: Der Ingest-Service verwirft unlesbare
                // Meldungen selbst und protokolliert sie; eine unbestaetigte Meldung kaeme bei jedem
                // Verbinden wieder und hielte das Empfangsfenster des Clients belegt.
                SimpleAcknowledgment bestaetigung = message.getHeaders()
                        .get(IntegrationMessageHeaderAccessor.ACKNOWLEDGMENT_CALLBACK, SimpleAcknowledgment.class);
                if (bestaetigung != null) {
                    bestaetigung.acknowledge();
                }
            }
        };
    }
}
