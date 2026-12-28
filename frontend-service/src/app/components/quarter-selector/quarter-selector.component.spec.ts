import { Component, ChangeDetectionStrategy } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { QuarterSelectorComponent } from './quarter-selector.component';
import { TranslationService } from '../../services/translation.service';

describe('QuarterSelectorComponent', () => {
  let component: QuarterSelectorComponent;
  let fixture: ComponentFixture<QuarterSelectorComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuarterSelectorComponent],
      providers: [
        { provide: TranslationService, useValue: { translate: (k: string) => k } }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(QuarterSelectorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should calculate 5 quarters on init', () => {
      expect(component.quarters.length).toBe(5);
    });

    it('should have quarters in chronological order (oldest first)', () => {
      const labels = component.quarters.map(q => q.label);
      // First quarter should be older than last
      const firstYear = parseInt(labels[0].split('/')[1]);
      const lastYear = parseInt(labels[4].split('/')[1]);
      const firstQ = parseInt(labels[0].charAt(1));
      const lastQ = parseInt(labels[4].charAt(1));

      // Either year is smaller, or same year with smaller quarter
      const isChronological = firstYear < lastYear ||
        (firstYear === lastYear && firstQ < lastQ);
      expect(isChronological).toBe(true);
    });

    it('should format quarter labels correctly', () => {
      component.quarters.forEach(q => {
        expect(q.label).toMatch(/^Q[1-4]\/\d{4}$/);
      });
    });

    it('should format von date as YYYY-MM-DD', () => {
      component.quarters.forEach(q => {
        expect(q.von).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      });
    });

    it('should format bis date as YYYY-MM-DD', () => {
      component.quarters.forEach(q => {
        expect(q.bis).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      });
    });

    it('should set correct start dates for each quarter', () => {
      component.quarters.forEach(q => {
        const quarterNum = parseInt(q.label.charAt(1));
        const expectedStartMonth = ((quarterNum - 1) * 3) + 1; // 1, 4, 7, 10
        const actualMonth = parseInt(q.von.split('-')[1]);
        expect(actualMonth).toBe(expectedStartMonth);
      });
    });

    it('should set correct end dates for each quarter', () => {
      component.quarters.forEach(q => {
        const quarterNum = parseInt(q.label.charAt(1));
        const expectedEndMonth = quarterNum * 3; // 3, 6, 9, 12
        const actualMonth = parseInt(q.bis.split('-')[1]);
        expect(actualMonth).toBe(expectedEndMonth);
      });
    });

    it('should set correct last day of quarter', () => {
      component.quarters.forEach(q => {
        const day = parseInt(q.bis.split('-')[2]);
        const month = parseInt(q.bis.split('-')[1]);

        // Q1 ends March 31, Q2 ends June 30, Q3 ends Sept 30, Q4 ends Dec 31
        if (month === 3 || month === 12) {
          expect(day).toBe(31);
        } else if (month === 6 || month === 9) {
          expect(day).toBe(30);
        }
      });
    });
  });

  describe('selectQuarter', () => {
    it('should emit quarterSelected event with von and bis', () => {
      vi.spyOn(component.quarterSelected, 'emit');

      const testQuarter = component.quarters[0];
      component.selectQuarter(testQuarter);

      expect(component.quarterSelected.emit).toHaveBeenCalledWith({
        von: testQuarter.von,
        bis: testQuarter.bis
      });
    });

    it('should emit correct values for each quarter', () => {
      vi.spyOn(component.quarterSelected, 'emit');

      component.quarters.forEach(q => {
        component.selectQuarter(q);
        expect(component.quarterSelected.emit).toHaveBeenCalledWith({
          von: q.von,
          bis: q.bis
        });
      });
    });
  });

  describe('isSelected', () => {
    it('should return true when selectedVon and selectedBis match quarter', () => {
      const testQuarter = component.quarters[2];
      component.selectedVon = testQuarter.von;
      component.selectedBis = testQuarter.bis;

      expect(component.isSelected(testQuarter)).toBe(true);
    });

    it('should return false when selectedVon does not match', () => {
      const testQuarter = component.quarters[2];
      component.selectedVon = '2000-01-01';
      component.selectedBis = testQuarter.bis;

      expect(component.isSelected(testQuarter)).toBe(false);
    });

    it('should return false when selectedBis does not match', () => {
      const testQuarter = component.quarters[2];
      component.selectedVon = testQuarter.von;
      component.selectedBis = '2000-12-31';

      expect(component.isSelected(testQuarter)).toBe(false);
    });

    it('should return false when both inputs are empty', () => {
      component.selectedVon = '';
      component.selectedBis = '';

      expect(component.isSelected(component.quarters[0])).toBe(false);
    });

    it('should return false for non-matching quarter', () => {
      const firstQuarter = component.quarters[0];
      const lastQuarter = component.quarters[4];
      component.selectedVon = firstQuarter.von;
      component.selectedBis = firstQuarter.bis;

      expect(component.isSelected(lastQuarter)).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle year boundary correctly (Q1 follows Q4 of previous year)', () => {
      // Find if there's a Q1 in the quarters
      const q1 = component.quarters.find(q => q.label.startsWith('Q1'));
      if (q1) {
        const q1Index = component.quarters.indexOf(q1);
        if (q1Index > 0) {
          const previousQuarter = component.quarters[q1Index - 1];
          expect(previousQuarter.label).toMatch(/^Q4/);

          const q1Year = parseInt(q1.label.split('/')[1]);
          const q4Year = parseInt(previousQuarter.label.split('/')[1]);
          expect(q4Year).toBe(q1Year - 1);
        } else {
          // Q1 is first element, boundary check not applicable
          expect(q1Index).toBe(0);
        }
      } else {
        // No Q1 in current 5 quarters - verify quarters are consecutive
        expect(component.quarters.length).toBe(5);
      }
    });

    it('should include current quarter as last element', () => {
      const today = new Date();
      const currentQuarter = Math.ceil((today.getMonth() + 1) / 3);
      const currentYear = today.getFullYear();
      const expectedLabel = `Q${currentQuarter}/${currentYear}`;

      const lastQuarter = component.quarters[component.quarters.length - 1];
      expect(lastQuarter.label).toBe(expectedLabel);
    });
  });
});

/** Host mit projiziertem Inhalt - wie die Statistik mit ihrem Knopf "Anzeigen". */
@Component({
  standalone: true,
  imports: [QuarterSelectorComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: '<app-quarter-selector><button id="projiziert">Anzeigen</button></app-quarter-selector>'
})
class HostMitAktionComponent {}

describe('QuarterSelectorComponent - Jahre', () => {
  let fixture: ComponentFixture<QuarterSelectorComponent>;
  const jahr = new Date().getFullYear();
  const knoepfe = (): HTMLButtonElement[] =>
    Array.from(fixture.nativeElement.querySelectorAll('.zev-quarter-selector__years button'));

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuarterSelectorComponent],
      providers: [{ provide: TranslationService, useValue: { translate: (k: string) => k } }]
    }).compileComponents();
    fixture = TestBed.createComponent(QuarterSelectorComponent);
  });

  it('should not offer year buttons by default', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.zev-quarter-selector__years')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.zev-quarter-button').length).toBe(5);
  });

  it('should offer the previous and the current year after the quarters', () => {
    fixture.componentRef.setInput('mitJahren', true);
    fixture.detectChanges();

    expect(knoepfe().map(k => k.textContent!.trim())).toEqual([`${jahr - 1}`, `${jahr}`]);
    // Nach dem letzten Quartalsknopf, vor dem Aktions-Slot
    const kinder = Array.from(fixture.nativeElement.querySelector('.zev-quarter-selector').children) as HTMLElement[];
    const gruppe = kinder.findIndex(k => k.classList.contains('zev-quarter-selector__years'));
    expect(kinder[gruppe - 1].textContent).toContain(fixture.componentInstance.quarters[4].label);
    expect(kinder[gruppe + 1].classList).toContain('zev-quarter-selector__actions');
  });

  it('should emit the whole year on click', () => {
    fixture.componentRef.setInput('mitJahren', true);
    fixture.detectChanges();
    const gewaehlt: { von: string; bis: string }[] = [];
    fixture.componentInstance.quarterSelected.subscribe(zeitraum => gewaehlt.push(zeitraum));

    knoepfe()[0].click();
    knoepfe()[1].click();

    expect(gewaehlt).toEqual([
      { von: `${jahr - 1}-01-01`, bis: `${jahr - 1}-12-31` },
      { von: `${jahr}-01-01`, bis: `${jahr}-12-31` }
    ]);
  });

  it('should mark the year button whose period is selected, and no quarter', () => {
    fixture.componentRef.setInput('mitJahren', true);
    fixture.componentRef.setInput('selectedVon', `${jahr}-01-01`);
    fixture.componentRef.setInput('selectedBis', `${jahr}-12-31`);
    fixture.detectChanges();

    const aktiv = Array.from(fixture.nativeElement.querySelectorAll('.zev-quarter-button--active')) as HTMLElement[];
    expect(aktiv.map(k => k.textContent!.trim())).toEqual([`${jahr}`]);
  });
});

describe('QuarterSelectorComponent - Aktions-Slot', () => {
  it('should render projected content after the quarter buttons', async () => {
    await TestBed.configureTestingModule({
      imports: [HostMitAktionComponent],
      providers: [
        { provide: TranslationService, useValue: { translate: (k: string) => k } }
      ]
    }).compileComponents();
    const fixture = TestBed.createComponent(HostMitAktionComponent);
    fixture.detectChanges();

    const selektor: HTMLElement = fixture.nativeElement.querySelector('.zev-quarter-selector');
    const slot = selektor.querySelector('.zev-quarter-selector__actions')!;
    expect(slot.querySelector('#projiziert')).not.toBeNull();
    // Der Slot steht nach dem letzten Quartalsknopf
    expect(selektor.lastElementChild).toBe(slot);
  });
});
