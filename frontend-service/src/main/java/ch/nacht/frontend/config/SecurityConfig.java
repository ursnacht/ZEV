package ch.nacht.frontend.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.provisioning.InMemoryUserDetailsManager;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Zwei Filterketten:
 * <ul>
 *   <li><b>Actuator</b> mit Basic Auth: health/info/prometheus bleiben oeffentlich
 *       (Prometheus-Scrape), alle uebrigen (env, loggers, heapdump, ...) erfordern Basic Auth.</li>
 *   <li><b>Angular-Frontend</b> (statische Ressourcen, /assets/config.json): weiterhin ohne
 *       Authentifizierung ausgeliefert (Login erfolgt clientseitig via Keycloak). Die Kette
 *       setzt nur Sicherheits-Header - allen voran die Content-Security-Policy.</li>
 * </ul>
 */
@Configuration
@EnableWebSecurity
public class SecurityConfig {

    /** Basic-Auth-Zugangsdaten fuer die geschuetzten Actuator-Endpoints (Abruf durch SBA). */
    @Value("${actuator.user:actuator}")
    private String actuatorUser;

    @Value("${actuator.password:actuator}")
    private String actuatorPassword;

    @Bean
    @Order(1)
    public SecurityFilterChain actuatorFilterChain(HttpSecurity http) throws Exception {
        http
                .securityMatcher("/actuator/**")
                // SBA sendet POSTs (z.B. Loglevel via /actuator/loggers) ohne CSRF-Token.
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/actuator/health", "/actuator/health/**",
                                "/actuator/info", "/actuator/prometheus").permitAll()
                        .anyRequest().authenticated())
                .httpBasic(Customizer.withDefaults());
        return http.build();
    }

    /**
     * Alles ausser dem Actuator: das Frontend. Jeder darf es laden, die Kette setzt nur Header.
     *
     * <p>{@code defaultsDisabled()}: Die Standard-Header von Spring Security passen hier nicht -
     * {@code Cache-Control: no-store} naehme den Dateien mit Hash im Namen den Browser-Cache.
     * Gesetzt werden nur die drei unten.
     */
    @Bean
    @Order(2)
    public SecurityFilterChain frontendFilterChain(HttpSecurity http, FrontendConfigProperties config)
            throws Exception {
        http
                // Nur statische Auslieferung per GET, keine Sitzung, kein Formular.
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
                .headers(headers -> headers
                        .defaultsDisabled()
                        .contentSecurityPolicy(csp -> csp.policyDirectives(ContentSecurityPolicy.fuer(config)))
                        .contentTypeOptions(Customizer.withDefaults())
                        .frameOptions(frame -> frame.sameOrigin()));
        return http.build();
    }

    /** Nutzer fuer die Basic-Auth der Actuator-Endpoints. */
    @Bean
    public InMemoryUserDetailsManager actuatorUserDetailsManager() {
        return new InMemoryUserDetailsManager(User.withUsername(actuatorUser)
                .password("{noop}" + actuatorPassword)
                .roles("ACTUATOR")
                .build());
    }
}
