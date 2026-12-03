package ch.nacht.frontend.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ContentSecurityPolicyTest {

    private static FrontendConfigProperties config(String apiBaseUrl, String keycloakUrl) {
        FrontendConfigProperties config = new FrontendConfigProperties();
        config.setApiBaseUrl(apiBaseUrl);
        config.getKeycloak().setUrl(keycloakUrl);
        return config;
    }

    @Test
    void fuer_HinterDemProxy_ErlaubtNurDieEigeneOrigin() {
        String policy = ContentSecurityPolicy.fuer(config("", "/auth"));

        assertThat(policy).contains("script-src 'self';");
        assertThat(policy).contains("connect-src 'self';");
        assertThat(policy).contains("frame-ancestors 'self'");
        assertThat(policy).contains("object-src 'none'");
        assertThat(policy).doesNotContain("http");
    }

    @Test
    void fuer_SkripteNieInlineOderPerEval() {
        String policy = ContentSecurityPolicy.fuer(config("http://localhost:8090", "http://localhost:9000"));

        String skripte = policy.substring(policy.indexOf("script-src"), policy.indexOf(";", policy.indexOf("script-src")));
        assertThat(skripte).isEqualTo("script-src 'self'");
        assertThat(policy).doesNotContain("unsafe-eval");
    }

    @Test
    void fuer_OhneProxy_NimmtDieOriginsVonApiUndKeycloakAuf() {
        String policy = ContentSecurityPolicy.fuer(config("http://localhost:8090", "https://nafam.zev:8443/auth"));

        // Nur die Origin, ohne Pfad - und fuer Aufrufe, Frames und Formulare.
        assertThat(policy).contains("connect-src 'self' http://localhost:8090 https://nafam.zev:8443;");
        assertThat(policy).contains("frame-src 'self' http://localhost:8090 https://nafam.zev:8443;");
        assertThat(policy).contains("form-action 'self' http://localhost:8090 https://nafam.zev:8443;");
        assertThat(policy).doesNotContain("/auth");
    }

    @Test
    void fuer_GleicheOriginZweimal_StehtEinmal() {
        String policy = ContentSecurityPolicy.fuer(config("http://localhost:8000", "http://localhost:8000/auth"));

        assertThat(policy).contains("connect-src 'self' http://localhost:8000;");
    }

    @Test
    void fuer_UnlesbareOderFremdeWerte_BleibtStreng() {
        String policy = ContentSecurityPolicy.fuer(config("javascript:alert(1)", "kein url mit leerzeichen"));

        assertThat(policy).contains("connect-src 'self';");
        assertThat(policy).doesNotContain("javascript");

        assertThat(ContentSecurityPolicy.fuer(config(null, null))).contains("connect-src 'self';");
    }
}
