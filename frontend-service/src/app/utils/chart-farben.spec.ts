import { chartFarben } from './chart-farben';

/**
 * Tests für `chart-farben.ts`.
 *
 * Der Baustein hat genau eine Aufgabe und zwei Fälle: Token vorhanden → Token, Token fehlt →
 * Rückfallwert. Der zweite Fall ist der wichtigere: Ohne ihn wäre ein Diagramm unsichtbar, sobald
 * ein Token umbenannt wird oder der Stil noch nicht geladen ist.
 */
describe('chartFarben', () => {

  afterEach(() => {
    // Gesetzte Eigenschaften wieder entfernen, sonst faerbt ein Test den naechsten.
    ['--color-gray-500', '--color-gray-700', '--color-gray-300',
      '--color-primary', '--color-secondary', '--color-primary-light', '--color-warning']
      .forEach(name => document.documentElement.style.removeProperty(name));
  });

  it('should deliver a colour for every purpose', () => {
    const farben = chartFarben();

    expect(farben.achse).toBeTruthy();
    expect(farben.text).toBeTruthy();
    expect(farben.gitter).toBeTruthy();
    expect(farben.primaer).toBeTruthy();
    expect(farben.solar).toBeTruthy();
    expect(farben.sekundaer).toBeTruthy();
    expect(farben.flaeche).toBeTruthy();
  });

  it('should offer a palette of five distinct colours without yellow for charts with one series per unit', () => {
    const farben = chartFarben();

    // Fuenf verschiedene Toene: Zwei gleiche Kurven waeren in der Legende nicht zu unterscheiden.
    expect(farben.reihen.length).toBe(5);
    expect(new Set(farben.reihen).size).toBe(5);
    // Gelb gehoert der Produktion (FR-4) und steht deshalb nicht in der Palette.
    expect(farben.reihen).not.toContain(farben.solar);
    // Die ersten beiden sind die bisherigen Reihenfarben - Diagramme mit zwei Reihen sehen aus
    // wie zuvor.
    expect(farben.reihen.slice(0, 2)).toEqual([farben.primaer, farben.sekundaer]);
  });

  it('should offer three distinct yellow tones for producers, starting with the solar colour', () => {
    const farben = chartFarben();

    expect(farben.solarReihen.length).toBe(3);
    expect(new Set(farben.solarReihen).size).toBe(3);
    expect(farben.solarReihen[0]).toBe(farben.solar);
    // Kein Gelbton ist zugleich eine Farbe der uebrigen Einheiten.
    expect(farben.solarReihen.some(ton => farben.reihen.includes(ton))).toBe(false);
  });

  it('should fall back when a token is missing', () => {
    // In jsdom sind die Design-Tokens nicht geladen - genau der Fall, den die Rueckfallwerte
    // abdecken. Ohne sie waere das Diagramm hier unsichtbar.
    const farben = chartFarben();

    expect(farben.primaer).toBe('#4CAF50');
    expect(farben.sekundaer).toBe('#2196F3');
  });

  it('should prefer the token over the fallback', () => {
    document.documentElement.style.setProperty('--color-primary', 'rgb(1, 2, 3)');
    document.documentElement.style.setProperty('--color-secondary', 'rgb(4, 5, 6)');

    const farben = chartFarben();

    expect(farben.primaer).toBe('rgb(1, 2, 3)');
    expect(farben.sekundaer).toBe('rgb(4, 5, 6)');
  });

  it('should read the tokens on every call', () => {
    const vorher = chartFarben().primaer;
    document.documentElement.style.setProperty('--color-primary', 'rgb(9, 9, 9)');

    const nachher = chartFarben().primaer;

    // Kein Zwischenspeicher: Der Dark-Mode-Wechsel wirkt beim naechsten Zeichnen, und genau dafuer
    // muss jeder Aufruf neu lesen.
    expect(vorher).not.toBe(nachher);
    expect(nachher).toBe('rgb(9, 9, 9)');
  });

  it('should use different colours for the two series', () => {
    const farben = chartFarben();

    // Zwei Reihen im selben Diagramm muessen unterscheidbar bleiben.
    expect(farben.primaer).not.toBe(farben.sekundaer);
  });

  it('should keep every colour of one chart distinguishable', () => {
    const farben = chartFarben();

    // Die Einspeisesteuerung zeigt SECHS Farben nebeneinander: drei Kurven und zwei
    // Zustandsbaender. Zwei davon waren gleich - in der Legende standen "Produktion" und
    // "Batterieladung" beide gruen, "Verbrauch" und "Einspeisung" beide blau. Der bisherige Test
    // verglich nur zwei Farben und sah das nicht.
    const verwendet = [
      farben.solar,      // Produktion (gelb, vorher gruen)
      farben.sekundaer,  // Verbrauch
      farben.akzent,     // Preis
      farben.bandEins,   // Batterieladung
      farben.bandZwei,   // Einspeisung
      farben.soc         // Ladezustand
    ];

    expect(new Set(verwendet).size).toBe(verwendet.length);
  });

  it('should keep production and the state band off the status colour', () => {
    // `--color-warning` ist eine STATUSfarbe: hell orange, im Dark Mode gelb (#ffd43b). Solange
    // das Band daraus kam, trug es im dunklen Thema genau den Ton, den die Solarproduktion jetzt
    // hat - beide waren gelb. Greift wieder jemand zu diesem Token, faellt es hier auf.
    document.documentElement.style.setProperty('--color-warning', 'rgb(7, 7, 7)');

    const farben = chartFarben();

    expect(farben.solar).not.toBe('rgb(7, 7, 7)');
    expect(farben.bandEins).not.toBe('rgb(7, 7, 7)');
  });
});
