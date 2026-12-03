# Content-Security-Policy des Frontends

Der `frontend-service` liefert das Angular-Frontend mit einer Content-Security-Policy (CSP) aus.
Sie ist die zweite Verteidigungslinie gegen XSS: Landet doch einmal fremder Text als HTML im
Dokument, führt der Browser darin kein Skript aus.

**Anlass:** Am 01.12.2026 lief der Name einer Einheit im Tooltip der Messwerte-Grafik als Skript
(behoben mit `escapeHtml()`, siehe `docs/Harness.md`, „Frontend-Regeln"). Die Policy hätte den
Angriff auch ohne die Korrektur gestoppt.

## Wo sie gesetzt wird

| Datei | Aufgabe |
|-------|---------|
| `frontend-service/src/main/java/ch/nacht/frontend/config/ContentSecurityPolicy.java` | baut den Wert des Headers |
| `frontend-service/src/main/java/ch/nacht/frontend/config/SecurityConfig.java` | `frontendFilterChain` setzt ihn auf jede Antwort ausser `/actuator/**` |

Im `frontend-service` und nicht in Caddy: So gilt die Policy in jeder Umgebung gleich (lokal,
NAS, mit und ohne HTTPS), ohne dass mehrere Caddyfiles gepflegt werden müssen. Antworten des
Backends (`/api`) und von Keycloak (`/auth`) tragen diesen Header nicht — Keycloak setzt für
seine Seiten eine eigene Policy.

## Die Policy

| Direktive | Wert | Grund |
|-----------|------|-------|
| `default-src` | `'self'` | Grundregel: nur die eigene Origin |
| `script-src` | `'self'` | **der eigentliche Schutz** — keine Inline-Skripte, keine Event-Attribute (`onerror=…`), kein `eval` |
| `style-src` | `'self' 'unsafe-inline'` | Angular hängt Komponenten-Styles als `<style>` ein, ECharts setzt `style`-Attribute |
| `img-src` | `'self' data: blob:` | eingebettete Bilder, erzeugte Downloads |
| `font-src` | `'self' data:` | |
| `connect-src` | `'self'` + Ziele | Aufrufe an API und Keycloak |
| `frame-src` | `'self'` + Ziele | |
| `form-action` | `'self'` + Ziele | |
| `frame-ancestors` | `'self'` | die Anwendung lässt sich nicht in fremde Seiten einbetten (Clickjacking) |
| `object-src` | `'none'` | |
| `base-uri` | `'self'` | |

**Ziele:** die Origins von `FRONTEND_API_BASE_URL` und `FRONTEND_KEYCLOAK_URL`, wenn sie absolut
sind. Hinter dem Reverse-Proxy sind sie leer, relativ oder zeigen auf dieselbe Origin — dann
steht nur `'self'`. Dazu kommen `X-Content-Type-Options: nosniff` und `X-Frame-Options: SAMEORIGIN`.

## Was dafür am Frontend geändert wurde

* **Kein Inline-Skript mehr in `index.html`:** Das Skript, das vor dem ersten Zeichnen das
  Farbschema setzt, liegt in `src/assets/theme-init.js`.
* **Kein Inlining des kritischen CSS** (`angular.json`, `optimization.styles.inlineCritical: false`):
  Angular fügte dafür ein Inline-Skript ein, das die Policy sperrt — das Stylesheet wäre nie aktiv
  geworden.

## Regeln für neuen Code

* Kein `<script>…</script>` mit Inhalt und kein Event-Attribut (`onclick="…"`) in `index.html`
  oder in Dateien unter `src/assets/`.
* Keine Skripte, Styles, Schriften oder Bilder von fremden Hosts (CDN). Braucht es doch eine
  fremde Quelle, gehört sie begründet in `ContentSecurityPolicy.java`.
* `src/assets/silent-check-sso.html` und `src/assets/sun-icon.html` enthalten Inline-Skripte und
  funktionieren unter dieser Policy **nicht**. Die Anwendung verwendet sie nicht
  (`checkLoginIframe: false`, kein `silentCheckSsoRedirectUri`).

## Prüfen

```bash
curl -skI https://localhost:8443/ | grep -i content-security-policy
```

Verstösse meldet der Browser in der Konsole (`Refused to …` / `violates the following Content
Security Policy directive`). Tests: `ContentSecurityPolicyTest`.
