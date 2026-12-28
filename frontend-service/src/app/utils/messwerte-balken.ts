import { formatSwissDate, formatSwissDateTime, isoZuDatum, tageImZeitraum } from './date-utils';

/**
 * Zeitabschnitt, über den die Balken der Messwerte-Grafik summieren (Specs/Grafiken.md, FR-12).
 */
export type BalkenStufe = 'stunde' | 'tag' | 'monat';

/** Bis zu so vielen Tagen steht ein Balken je Stunde (höchstens 48 Balken). */
const TAGE_FUER_STUNDEN = 2;
/** Bis zu so vielen Tagen steht ein Balken je Tag: Ein Quartal hat höchstens 92 Tage. */
const TAGE_FUER_TAGE = 92;

/**
 * Wählt den Zeitabschnitt eines Balkens aus der Länge des geladenen Zeitraums: Stunden bis zwei
 * Tage, Tage bis zu einem Quartal, darüber Monate.
 *
 * Aus dem **Zeitraum**, nicht aus den vorhandenen Messwerten: Dieselbe Auswahl ergibt so immer
 * dieselbe Einteilung, auch wenn eine Einheit erst seit gestern misst.
 *
 * @param von ISO-Datum (yyyy-MM-dd)
 * @param bis ISO-Datum (yyyy-MM-dd)
 * @returns bei ungültiger Eingabe `tag`
 */
export function balkenStufe(von: string, bis: string): BalkenStufe {
  const start = isoZuDatum(von);
  const ende = isoZuDatum(bis);
  if (!start || !ende) {
    return 'tag';
  }
  const tage = tageImZeitraum(start, ende);
  if (tage <= TAGE_FUER_STUNDEN) {
    return 'stunde';
  }
  return tage <= TAGE_FUER_TAGE ? 'tag' : 'monat';
}

/** Beginn des Abschnitts, in dem `zeit` liegt — in Ortszeit, wie die Messwerte gespeichert sind. */
export function abschnittBeginn(zeit: Date, stufe: BalkenStufe): Date {
  switch (stufe) {
    case 'stunde': return new Date(zeit.getFullYear(), zeit.getMonth(), zeit.getDate(), zeit.getHours());
    case 'tag': return new Date(zeit.getFullYear(), zeit.getMonth(), zeit.getDate());
    case 'monat': return new Date(zeit.getFullYear(), zeit.getMonth(), 1);
  }
}

/** Beginn des folgenden Abschnitts; über den Kalender gerechnet, damit Monatslängen und Zeitumstellung stimmen. */
function abschnittEnde(beginn: Date, stufe: BalkenStufe): Date {
  switch (stufe) {
    case 'stunde': return new Date(beginn.getFullYear(), beginn.getMonth(), beginn.getDate(), beginn.getHours() + 1);
    case 'tag': return new Date(beginn.getFullYear(), beginn.getMonth(), beginn.getDate() + 1);
    case 'monat': return new Date(beginn.getFullYear(), beginn.getMonth() + 1, 1);
  }
}

/**
 * Summiert Viertelstundenwerte je Zeitabschnitt zu Balken.
 *
 * Jeder Punkt ist `[Mitte, Summe, 0, Beginn]`: Der Balken steht auf einer Zeitachse in der **Mitte**
 * seines Abschnitts — am Beginn stünde der Balken eines Tages über Mitternacht und zur Hälfte im
 * Vortag. Der Beginn im vierten Element ist für die Beschriftung im Tooltip
 * ({@link balkenBeschriftung}); das dritte bleibt 0, dort tragen Linien ihre Kennzeichen.
 *
 * Abschnitte **ohne** Messwert ergeben keinen Balken: Eine 0 behauptete eine Messung.
 *
 * @param werte Messwerte aufsteigend nach Zeit, `zeit` als zonenlose Ortszeit
 * @param wert liest den Wert eines Messwerts (im gewünschten Vorzeichen)
 */
export function balkenSummen<T extends { zeit: string }>(werte: T[], stufe: BalkenStufe,
                                                         wert: (messwert: T) => number): number[][] {
  const summen = new Map<number, number>();
  for (const messwert of werte) {
    const beginn = abschnittBeginn(new Date(messwert.zeit), stufe).getTime();
    summen.set(beginn, (summen.get(beginn) ?? 0) + wert(messwert));
  }
  return [...summen.entries()]
    .sort(([a], [b]) => a - b)
    .map(([beginn, summe]) => {
      const ende = abschnittEnde(new Date(beginn), stufe).getTime();
      return [(beginn + ende) / 2, summe, 0, beginn];
    });
}

/**
 * Beschriftung eines Balkens im Tooltip: `14.03.2026 13:00` für eine Stunde, `14.03.2026` für
 * einen Tag, `03.2026` für einen Monat.
 *
 * @param beginn Beginn des Abschnitts in Millisekunden (viertes Element aus {@link balkenSummen})
 */
export function balkenBeschriftung(beginn: number, stufe: BalkenStufe): string {
  const datum = new Date(beginn);
  switch (stufe) {
    case 'stunde': return formatSwissDateTime(datum);
    case 'tag': return formatSwissDate(datum);
    case 'monat': return `${String(datum.getMonth() + 1).padStart(2, '0')}.${datum.getFullYear()}`;
  }
}

/**
 * Einteilung der Zeitachse in der Balkenansicht: je Abschnitt des Zeitraums eine Beschriftung unter
 * der Mitte (dort steht der Balken) und ein Teilstrich an jeder Grenze.
 *
 * Ohne sie teilt ECharts die Zeitachse nach eigenem Raster ein — unter Monatsbalken standen
 * Tageszahlen (`17`, `21`, `25` …), und die Achse reichte nur vom ersten bis zum letzten Balken
 * statt über den gewählten Zeitraum.
 *
 * @param von Beginn des Zeitraums (ein Zeitpunkt im ersten Abschnitt)
 * @param bis Ende des Zeitraums (ein Zeitpunkt im letzten Abschnitt)
 * @returns `mitten` und `grenzen` in Millisekunden; `grenzen` hat einen Eintrag mehr als `mitten`
 */
export function balkenAchse(stufe: BalkenStufe, von: Date, bis: Date): { mitten: number[]; grenzen: number[] } {
  const mitten: number[] = [];
  const grenzen: number[] = [];
  let beginn = abschnittBeginn(von, stufe);
  while (beginn.getTime() <= bis.getTime()) {
    const ende = abschnittEnde(beginn, stufe);
    grenzen.push(beginn.getTime());
    mitten.push((beginn.getTime() + ende.getTime()) / 2);
    beginn = ende;
  }
  grenzen.push(beginn.getTime());
  return { mitten, grenzen };
}

/**
 * Beschriftung eines Abschnitts an der Zeitachse — kürzer als im Tooltip ({@link balkenBeschriftung}),
 * weil dort bis zu 92 nebeneinander stehen: `13:00` für eine Stunde, `14.03.` für einen Tag,
 * `03.2026` für einen Monat.
 *
 * @param zeit ein Zeitpunkt im Abschnitt in Millisekunden (z.B. seine Mitte)
 */
export function balkenAchsenText(zeit: number, stufe: BalkenStufe): string {
  const datum = abschnittBeginn(new Date(zeit), stufe);
  const zwei = (teil: number) => String(teil).padStart(2, '0');
  switch (stufe) {
    case 'stunde': return `${zwei(datum.getHours())}:00`;
    case 'tag': return `${zwei(datum.getDate())}.${zwei(datum.getMonth() + 1)}.`;
    case 'monat': return `${zwei(datum.getMonth() + 1)}.${datum.getFullYear()}`;
  }
}
