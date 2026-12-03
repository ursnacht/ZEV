// Setzt das Farbschema, BEVOR die Seite zum ersten Mal gezeichnet wird - sonst blitzt beim Laden
// kurz das helle Schema auf. Deshalb als blockierendes Skript im <head> der index.html.
//
// Eigene Datei statt Inline-Skript: Die Content-Security-Policy (script-src 'self', siehe
// ContentSecurityPolicy.java) erlaubt keine Inline-Skripte.
(function () {
  try {
    var theme = localStorage.getItem('zev-theme');
    if (!theme) {
      theme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    // Kein Zugriff auf localStorage (z.B. gesperrte Website-Daten): Es bleibt beim Standard.
  }
})();
