/**
 * Die Meldung des Backends aus einer fehlgeschlagenen HTTP-Antwort.
 *
 * Beide Formen kommen vor (`.claude/commands/2_umsetzung.md`, Error-Handling): Controller antworten
 * mit reinem Text (`badRequest().body(e.getMessage())`), der `GlobalExceptionHandler` mit
 * `{ "error": "…" }`. Die Meldung ist ein Translation-Key oder Klartext — `translate()` gibt
 * Klartext unverändert zurück.
 *
 * `undefined`, wenn die Antwort keine lesbare Meldung trägt: kein Rumpf (Netzwerkfehler, der Rumpf
 * ist dann ein `ProgressEvent`), ein `Blob` (Datei-Downloads) oder ein anderes Objekt. Solche
 * Rümpfe erschienen sonst als `[object Object]` in der Meldung.
 *
 * Nicht `error.message`: Das ist der technische Text von Angular
 * (`Http failure response for …: 500`), nicht die Meldung des Backends.
 */
export function backendMeldung(error: unknown): string | undefined {
  const rumpf = (error as { error?: unknown } | null | undefined)?.error;
  if (typeof rumpf === 'string') {
    return rumpf || undefined;
  }
  if (rumpf == null || typeof rumpf !== 'object') {
    return undefined;
  }
  const meldung = (rumpf as { error?: unknown }).error;
  return typeof meldung === 'string' && meldung ? meldung : undefined;
}

/**
 * Fehlertext für die Anzeige: `<Präfix>: <Meldung des Backends>`, ohne Meldung nur das Präfix.
 *
 * @param praefix   bereits übersetzter Text, z.B. „Fehler beim Laden der Daten"
 * @param error     die Fehlerantwort
 * @param uebersetze übersetzt einen Key; Klartext kommt unverändert zurück
 */
export function fehlerMitBackendMeldung(praefix: string, error: unknown,
                                        uebersetze: (key: string) => string): string {
  const meldung = backendMeldung(error);
  return meldung ? `${praefix}: ${uebersetze(meldung)}` : praefix;
}
