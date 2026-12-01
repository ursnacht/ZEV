import { backendMeldung, fehlerMitBackendMeldung } from './backend-fehler';

describe('Backend-Fehler Utils', () => {
  describe('backendMeldung', () => {
    it('should return a plain text body', () => {
      expect(backendMeldung({ status: 400, error: 'Zeitraum zu lang' })).toBe('Zeitraum zu lang');
    });

    it('should return the error field of a JSON body', () => {
      expect(backendMeldung({ status: 403, error: { error: 'FEATURE_FLAG_DEAKTIVIERT' } }))
        .toBe('FEATURE_FLAG_DEAKTIVIERT');
    });

    it('should return undefined without a readable message', () => {
      // Netzwerkfehler: kein Rumpf, oder ein ProgressEvent als Rumpf.
      expect(backendMeldung(new Error('Network error'))).toBeUndefined();
      expect(backendMeldung({ status: 0, error: new Event('error') })).toBeUndefined();
      // Datei-Download: Der Rumpf ist ein Blob.
      expect(backendMeldung({ status: 500, error: new Blob(['x']) })).toBeUndefined();
      // Anderes Objekt, leerer Text, nichts.
      expect(backendMeldung({ error: { message: 'x' } })).toBeUndefined();
      expect(backendMeldung({ error: { error: { verschachtelt: true } } })).toBeUndefined();
      expect(backendMeldung({ error: '' })).toBeUndefined();
      expect(backendMeldung(null)).toBeUndefined();
      expect(backendMeldung(undefined)).toBeUndefined();
    });

    it('should not fall back to the technical message of the HTTP client', () => {
      expect(backendMeldung({ message: 'Http failure response for /api/x: 500', error: null })).toBeUndefined();
    });
  });

  describe('fehlerMitBackendMeldung', () => {
    const uebersetze = (key: string) => key === 'KEY' ? 'Übersetzt' : key;

    it('should append the translated backend message to the prefix', () => {
      expect(fehlerMitBackendMeldung('Fehler beim Laden', { error: { error: 'KEY' } }, uebersetze))
        .toBe('Fehler beim Laden: Übersetzt');
    });

    it('should keep plain text of the backend unchanged', () => {
      expect(fehlerMitBackendMeldung('Fehler beim Laden', { error: 'Zeitraum zu lang' }, uebersetze))
        .toBe('Fehler beim Laden: Zeitraum zu lang');
    });

    it('should show only the prefix without a backend message', () => {
      expect(fehlerMitBackendMeldung('Fehler beim Laden', new Error('Network error'), uebersetze))
        .toBe('Fehler beim Laden');
    });
  });
});
