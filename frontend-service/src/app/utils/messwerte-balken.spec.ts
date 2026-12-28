import { balkenAchse, balkenAchsenText, balkenBeschriftung, balkenStufe, balkenSummen } from './messwerte-balken';

describe('messwerte-balken', () => {
  describe('balkenStufe', () => {
    it('should use hours up to two days', () => {
      expect(balkenStufe('2026-03-14', '2026-03-14')).toBe('stunde');
      expect(balkenStufe('2026-03-14', '2026-03-15')).toBe('stunde');
    });

    it('should use days from three days up to a quarter', () => {
      expect(balkenStufe('2026-03-14', '2026-03-16')).toBe('tag');
      expect(balkenStufe('2026-03-01', '2026-03-31')).toBe('tag');
      // Das laengste Quartal hat 92 Tage.
      expect(balkenStufe('2026-07-01', '2026-09-30')).toBe('tag');
    });

    it('should use months beyond a quarter', () => {
      expect(balkenStufe('2026-07-01', '2026-10-01')).toBe('monat');
      expect(balkenStufe('2026-01-01', '2026-12-31')).toBe('monat');
    });

    it('should fall back to days for an invalid period', () => {
      expect(balkenStufe('', '2026-12-31')).toBe('tag');
    });
  });

  describe('balkenSummen', () => {
    const werte = [
      { zeit: '2026-03-14T10:00:00', total: 1 },
      { zeit: '2026-03-14T10:45:00', total: 2 },
      { zeit: '2026-03-14T11:00:00', total: 4 },
      { zeit: '2026-03-16T00:00:00', total: 8 },
      { zeit: '2026-04-01T00:00:00', total: 16 }
    ];
    const total = (w: { total: number }) => w.total;

    it('should sum per hour and place the bar in the middle of the hour', () => {
      const balken = balkenSummen(werte, 'stunde', total);

      expect(balken.map(b => b[1])).toEqual([3, 4, 8, 16]);
      const beginn = new Date(2026, 2, 14, 10).getTime();
      expect(balken[0]).toEqual([beginn + 30 * 60_000, 3, 0, beginn]);
    });

    it('should sum per day and skip days without measurements', () => {
      const balken = balkenSummen(werte, 'tag', total);

      // Der 15.03. hat keinen Messwert: kein Balken, auch keiner mit 0.
      expect(balken.map(b => b[1])).toEqual([7, 8, 16]);
      expect(balken.map(b => b[3])).toEqual([
        new Date(2026, 2, 14).getTime(), new Date(2026, 2, 16).getTime(), new Date(2026, 3, 1).getTime()
      ]);
      // Mittag des Tages
      expect(balken[0][0]).toBe(new Date(2026, 2, 14, 12).getTime());
    });

    it('should sum per month with the bar in the middle of the month', () => {
      const balken = balkenSummen(werte, 'monat', total);

      expect(balken.map(b => b[1])).toEqual([15, 16]);
      const maerz = new Date(2026, 2, 1).getTime();
      const april = new Date(2026, 3, 1).getTime();
      expect(balken[0]).toEqual([(maerz + april) / 2, 15, 0, maerz]);
    });

    it('should count the last quarter hour of a day to that day', () => {
      const balken = balkenSummen([
        { zeit: '2026-03-14T23:45:00', total: 1 },
        { zeit: '2026-03-15T00:00:00', total: 2 }
      ], 'tag', total);

      expect(balken.map(b => b[1])).toEqual([1, 2]);
    });

    it('should return no bars without measurements', () => {
      expect(balkenSummen([], 'tag', total)).toEqual([]);
    });
  });

  describe('balkenAchse', () => {
    it('should give one label per month in the middle and a tick at every month boundary', () => {
      const { mitten, grenzen } = balkenAchse('monat', new Date(2026, 0, 1), new Date(2026, 11, 31, 23, 59));

      expect(mitten).toHaveLength(12);
      expect(grenzen).toHaveLength(13);
      expect(grenzen[0]).toBe(new Date(2026, 0, 1).getTime());
      expect(grenzen[12]).toBe(new Date(2027, 0, 1).getTime());
      // Die Beschriftung steht dort, wo balkenSummen den Balken hinstellt.
      const balken = balkenSummen([{ zeit: '2026-02-10T08:00:00', total: 1 }], 'monat', w => w.total);
      expect(mitten[1]).toBe(balken[0][0]);
    });

    it('should cover every day of the period, also days without measurements', () => {
      const { mitten, grenzen } = balkenAchse('tag', new Date(2026, 2, 14), new Date(2026, 2, 16, 23, 59));

      expect(mitten.map(m => new Date(m).getDate())).toEqual([14, 15, 16]);
      expect(grenzen[3]).toBe(new Date(2026, 2, 17).getTime());
    });

    it('should cover 24 hours of a single day', () => {
      const { mitten } = balkenAchse('stunde', new Date(2026, 2, 14), new Date(2026, 2, 14, 23, 59));

      expect(mitten).toHaveLength(24);
    });
  });

  describe('balkenAchsenText', () => {
    it('should name hour, day and month briefly', () => {
      const mitte = new Date(2026, 2, 14, 13, 30).getTime();

      expect(balkenAchsenText(mitte, 'stunde')).toBe('13:00');
      expect(balkenAchsenText(mitte, 'tag')).toBe('14.03.');
      expect(balkenAchsenText(mitte, 'monat')).toBe('03.2026');
    });
  });

  describe('balkenBeschriftung', () => {
    it('should name hour, day and month in Swiss notation', () => {
      const beginn = new Date(2026, 2, 14, 13).getTime();

      expect(balkenBeschriftung(beginn, 'stunde')).toBe('14.03.2026 13:00');
      expect(balkenBeschriftung(beginn, 'tag')).toBe('14.03.2026');
      expect(balkenBeschriftung(new Date(2026, 2, 1).getTime(), 'monat')).toBe('03.2026');
    });
  });
});
