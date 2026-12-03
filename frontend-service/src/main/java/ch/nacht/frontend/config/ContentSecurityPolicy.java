package ch.nacht.frontend.config;

import java.net.URI;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Baut die Content-Security-Policy für das ausgelieferte Angular-Frontend.
 *
 * <p>Zweite Verteidigungslinie gegen XSS: Sollte doch einmal fremder Text als HTML im Dokument
 * landen (am 01.12.2026 der Name einer Einheit im Tooltip eines Diagramms), führt der Browser
 * darin kein Skript aus — {@code script-src 'self'} erlaubt nur die eigenen Skript-Dateien, keine
 * Inline-Skripte und keine Event-Attribute wie {@code onerror}.
 *
 * <p>Die Ziele für API und Keycloak stehen in der Laufzeit-Konfiguration
 * ({@link FrontendConfigProperties}). Hinter dem Reverse-Proxy sind sie relativ oder zeigen auf
 * dieselbe Origin und brauchen keinen Eintrag; im Betrieb ohne Proxy (eigene Ports) kommen ihre
 * Origins zu {@code connect-src}, {@code frame-src} und {@code form-action} dazu.
 */
public final class ContentSecurityPolicy {

    private ContentSecurityPolicy() {
    }

    /** Die Policy für die gegebene Laufzeit-Konfiguration, als Wert des Headers. */
    public static String fuer(FrontendConfigProperties config) {
        Set<String> ziele = new LinkedHashSet<>();
        ergaenzeOrigin(ziele, config.getApiBaseUrl());
        ergaenzeOrigin(ziele, config.getKeycloak().getUrl());
        String fremde = ziele.isEmpty() ? "" : " " + String.join(" ", ziele);

        return String.join("; ",
                "default-src 'self'",
                // Kein 'unsafe-inline', kein 'unsafe-eval': Das ist der eigentliche Schutz.
                "script-src 'self'",
                // Angular haengt die Styles der Komponenten als <style> ein, ECharts setzt
                // style-Attribute: ohne 'unsafe-inline' waere die Anwendung ungestaltet.
                "style-src 'self' 'unsafe-inline'",
                // blob: fuer erzeugte Downloads (PDF, CSV), data: fuer eingebettete Bilder.
                "img-src 'self' data: blob:",
                "font-src 'self' data:",
                "connect-src 'self'" + fremde,
                "frame-src 'self'" + fremde,
                "form-action 'self'" + fremde,
                // Die Anwendung laesst sich nicht in fremde Seiten einbetten (Clickjacking).
                "frame-ancestors 'self'",
                "object-src 'none'",
                "base-uri 'self'");
    }

    /**
     * Nimmt die Origin ({@code schema://host[:port]}) einer absoluten URL auf. Leere und relative
     * Werte ({@code ""}, {@code /auth}) meinen dieselbe Origin — die deckt {@code 'self'} ab.
     * Ein nicht lesbarer Wert wird übergangen: Die Policy bleibt dann strenger, nicht offener.
     */
    private static void ergaenzeOrigin(Set<String> ziele, String url) {
        if (url == null || url.isBlank()) {
            return;
        }
        try {
            URI uri = URI.create(url.trim());
            if (uri.getScheme() == null || uri.getHost() == null) {
                return;
            }
            String schema = uri.getScheme().toLowerCase();
            if (!schema.equals("http") && !schema.equals("https")) {
                return;
            }
            ziele.add(schema + "://" + uri.getHost() + (uri.getPort() == -1 ? "" : ":" + uri.getPort()));
        } catch (IllegalArgumentException e) {
            // Unlesbare URL: kein Eintrag.
        }
    }
}
