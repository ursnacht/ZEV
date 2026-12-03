const ERSATZ: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/**
 * Maskiert einen Text für die Ausgabe in einem **HTML-String**.
 *
 * Angular-Templates brauchen das nicht — die Interpolation `{{ … }}` maskiert selbst. Nötig ist es
 * dort, wo ein String von Hand zu HTML zusammengesetzt wird: im Tooltip eines ECharts-Diagramms.
 * ECharts fügt, was der `formatter` liefert, als HTML ein. Ein Name wie
 * `<img src=x onerror=…>` lief sonst als Skript (belegt am 01.12.2026 mit dem Namen einer Einheit).
 *
 * Gehört an **jeden** Text, der nicht aus dem eigenen Code stammt: Namen aus der Datenbank,
 * Meldungen des Backends und auch Übersetzungen (sie sind in der Anwendung editierbar).
 */
export function escapeHtml(text: string | null | undefined): string {
  return (text ?? '').replace(/[&<>"']/g, zeichen => ERSATZ[zeichen]);
}
