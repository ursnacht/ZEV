package ch.nacht.health;

import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.context.annotation.Profile;
import org.springframework.integration.mqtt.client.inbound.Mqtt3MessageDrivenChannelAdapter;
import org.springframework.stereotype.Component;

/**
 * Health-Indicator für den MQTT-Subscriber (FR-8.2): {@code /actuator/health/mqtt}.
 * NUR aktiv mit Spring-Profil {@code mqtt}. Meldet UP, solange der Inbound-Adapter läuft
 * <b>und</b> mit dem Broker verbunden ist, sonst DOWN.
 *
 * <p>{@code isRunning()} allein genügt nicht: Der Adapter läuft auch weiter, während der Client nach
 * einem Verbindungsabbruch im Hintergrund neu verbindet. Den Verbindungsstatus liefert der Adapter
 * selbst (Zustand des HiveMQ-Clients).
 */
@Component
@Profile("mqtt")
public class MqttHealthIndicator implements HealthIndicator {

    private final Mqtt3MessageDrivenChannelAdapter mqttInbound;

    public MqttHealthIndicator(Mqtt3MessageDrivenChannelAdapter mqttInbound) {
        this.mqttInbound = mqttInbound;
    }

    @Override
    public Health health() {
        boolean running = mqttInbound.isRunning();
        boolean verbunden = mqttInbound.isConnected();
        Health.Builder builder = running && verbunden ? Health.up() : Health.down();
        return builder.withDetail("running", running).withDetail("verbunden", verbunden).build();
    }
}
