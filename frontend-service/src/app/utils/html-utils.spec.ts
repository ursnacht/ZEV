import { escapeHtml } from './html-utils';

describe('HTML Utils', () => {
  describe('escapeHtml', () => {
    it('should escape markup so it is shown as text', () => {
      expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe('&lt;img src=x onerror=alert(1)&gt;');
    });

    it('should escape ampersand and both kinds of quotes', () => {
      expect(escapeHtml(`Müller & Söhne "A" 'B'`)).toBe('Müller &amp; Söhne &quot;A&quot; &#39;B&#39;');
    });

    it('should not escape twice what it produced itself only when asked once', () => {
      expect(escapeHtml('a < b')).toBe('a &lt; b');
      // Ein bereits maskierter Text wird erneut maskiert: Die Funktion kennt keinen Zustand.
      expect(escapeHtml('&lt;')).toBe('&amp;lt;');
    });

    it('should leave ordinary text untouched, including umlauts and the sum sign', () => {
      expect(escapeHtml('Wohnung 1.OG links (Σ 1.500 kWh) – ZEV')).toBe('Wohnung 1.OG links (Σ 1.500 kWh) – ZEV');
    });

    it('should return an empty string for null and undefined', () => {
      expect(escapeHtml(null)).toBe('');
      expect(escapeHtml(undefined)).toBe('');
    });
  });
});
