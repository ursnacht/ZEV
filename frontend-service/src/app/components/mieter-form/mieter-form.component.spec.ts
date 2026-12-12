import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MieterFormComponent } from './mieter-form.component';
import { Mieter } from '../../models/mieter.model';
import { Einheit, EinheitTyp } from '../../models/einheit.model';
import { TranslationService } from '../../services/translation.service';
import { toIsoDate } from '../../utils/date-utils';

describe('MieterFormComponent', () => {
  let component: MieterFormComponent;
  let fixture: ComponentFixture<MieterFormComponent>;

  const mockTranslationService = {
    translate: (key: string) => key
  };

  const mockEinheiten: Einheit[] = [
    { id: 1, name: 'Wohnung A', typ: EinheitTyp.CONSUMER },
    { id: 2, name: 'Wohnung B', typ: EinheitTyp.CONSUMER },
    { id: 3, name: 'Ladestation 1', typ: EinheitTyp.LADESTATION, messpunkt: 'RFID-04711' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MieterFormComponent],
      providers: [
        { provide: TranslationService, useValue: mockTranslationService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MieterFormComponent);
    component = fixture.componentInstance;
    component.einheiten = mockEinheiten;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should initialize with default form data when no mieter input', () => {
      expect(component.formData.name).toBe('');
      expect(component.formData.zusatz).toBe('');
      expect(component.formData.strasse).toBe('');
      expect(component.formData.plz).toBe('');
      expect(component.formData.ort).toBe('');
      expect(component.formData.einheitIds).toEqual([]);
    });

    it('should show the zusatz field between name and strasse, with label and hint', () => {
      const felder = Array.from(fixture.nativeElement.querySelectorAll('input[type="text"]')) as HTMLInputElement[];
      expect(felder.map(feld => feld.id).slice(0, 3)).toEqual(['name', 'zusatz', 'strasse']);

      const zusatz = fixture.nativeElement.querySelector('#zusatz') as HTMLInputElement;
      expect(zusatz.required).toBe(false);
      expect(zusatz.maxLength).toBe(45);
      const gruppe = zusatz.closest('.zev-form-group') as HTMLElement;
      expect(gruppe.querySelector('label')?.textContent).toContain('ADRESSZUSATZ');
      expect(gruppe.querySelector('.zev-form-hint')?.textContent).toContain('ADRESSZUSATZ_HINT');
    });

    it('should limit name, zusatz, strasse and ort to 45 characters, one line of the invoice address', () => {
      for (const id of ['name', 'zusatz', 'strasse', 'ort']) {
        expect((fixture.nativeElement.querySelector('#' + id) as HTMLInputElement).maxLength, id).toBe(45);
      }
    });

    it('should populate the zusatz of an existing mieter', () => {
      component.mieter = {
        id: 1, name: 'Max Muster', zusatz: 'c/o Firma AG', strasse: 'Musterstr. 1', plz: '8000', ort: 'Zürich',
        mietbeginn: '2024-01-01', einheitIds: [1]
      };
      component.ngOnInit();

      expect(component.formData.zusatz).toBe('c/o Firma AG');
    });

    it('should set default mietbeginn to today', () => {
      // Lokales Datum, nicht toISOString(): Das liefert das UTC-Datum, und zwischen Mitternacht
      // und 01:00 bzw. 02:00 Ortszeit ist dort noch der Vortag - der Test schlug dann fehl.
      const today = toIsoDate(new Date());
      expect(component.formData.mietbeginn).toBe(today);
    });

    it('should populate form with mieter data when input is provided', () => {
      const inputMieter: Mieter = {
        id: 1,
        name: 'Max Muster',
        strasse: 'Musterstr. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        mietende: '2025-12-31',
        einheitIds: [1]
      };

      component.mieter = inputMieter;
      component.ngOnInit();

      expect(component.formData.name).toBe('Max Muster');
      expect(component.formData.strasse).toBe('Musterstr. 1');
      expect(component.formData.plz).toBe('8000');
      expect(component.formData.ort).toBe('Zürich');
      expect(component.formData.mietbeginn).toBe('2024-01-01');
      expect(component.formData.mietende).toBe('2025-12-31');
      expect(component.formData.einheitIds).toEqual([1]);
    });

    it('should populate the form with several assigned einheiten', () => {
      // Wohnung + Ladestation an einem Mieter (Specs/Ladestationen.md FR-3).
      component.mieter = {
        id: 1, name: 'Max Muster', strasse: 'Musterstr. 1', plz: '8000', ort: 'Zürich',
        mietbeginn: '2024-01-01', einheitIds: [1, 3]
      };
      component.ngOnInit();

      expect(component.formData.einheitIds).toEqual([1, 3]);
    });

    it('should copy the einheitIds array instead of referencing it', () => {
      const inputMieter: Mieter = {
        id: 1, name: 'Max Muster', strasse: 'Musterstr. 1', plz: '8000', ort: 'Zürich',
        mietbeginn: '2024-01-01', einheitIds: [1]
      };

      component.mieter = inputMieter;
      component.ngOnInit();
      component.toggleEinheit(3);

      expect(inputMieter.einheitIds).toEqual([1]);
      expect(component.formData.einheitIds).toEqual([1, 3]);
    });

    it('should fall back to an empty assignment when the mieter has none', () => {
      component.mieter = {
        id: 1, name: 'Max Muster', mietbeginn: '2024-01-01',
        einheitIds: undefined as unknown as number[]
      };
      component.ngOnInit();

      expect(component.formData.einheitIds).toEqual([]);
    });
  });

  describe('isFormValid', () => {
    it('should return false when name is empty', () => {
      component.formData = {
        name: '',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when name is only whitespace', () => {
      component.formData = {
        name: '   ',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when strasse is empty', () => {
      component.formData = {
        name: 'Max',
        strasse: '',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when plz is empty', () => {
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when ort is empty', () => {
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '8000',
        ort: '',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when mietbeginn is empty', () => {
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when no einheit is assigned', () => {
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: []
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return false when mietende is before mietbeginn', () => {
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-12-31',
        mietende: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(false);
    });

    it('should return true when all fields are valid', () => {
      component.formData = {
        name: 'Max Muster',
        strasse: 'Musterstr. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(true);
    });

    it('should return true without a zusatz, it is optional', () => {
      for (const zusatz of ['', undefined, null]) {
        component.formData = {
          name: 'Max Muster', zusatz, strasse: 'Musterstr. 1', plz: '8000', ort: 'Zürich',
          mietbeginn: '2024-01-01', einheitIds: [1]
        };
        expect(component.isFormValid()).toBe(true);
      }
    });

    it('should return true when mietende is not set', () => {
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        mietende: '',
        einheitIds: [1]
      };
      expect(component.isFormValid()).toBe(true);
    });

    it('should return true when several einheiten are assigned', () => {
      component.formData = {
        name: 'Max Muster',
        strasse: 'Musterstr. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1, 3]
      };
      expect(component.isFormValid()).toBe(true);
    });

    it('should return true when only a ladestation is assigned (nutzer ohne wohnung)', () => {
      // Ein Nutzer ohne Wohnung wird ausschliesslich ueber seine Ladestation abgerechnet
      // (Specs/Ladestationen.md, Akzeptanzkriterium "Mieter").
      component.formData = {
        name: 'Besucher',
        strasse: 'Fremdweg 9',
        plz: '3000',
        ort: 'Bern',
        mietbeginn: '2026-01-01',
        einheitIds: [3]
      };
      expect(component.isFormValid()).toBe(true);
    });
  });

  describe('isDateRangeValid', () => {
    it('should return true when mietende is not set', () => {
      component.formData.mietbeginn = '2024-01-01';
      component.formData.mietende = '';
      expect(component.isDateRangeValid()).toBe(true);
    });

    it('should return true when both dates are empty', () => {
      component.formData.mietbeginn = '';
      component.formData.mietende = '';
      expect(component.isDateRangeValid()).toBe(true);
    });

    it('should return true when mietende is after mietbeginn', () => {
      component.formData.mietbeginn = '2024-01-01';
      component.formData.mietende = '2024-12-31';
      expect(component.isDateRangeValid()).toBe(true);
    });

    it('should return false when mietende is before mietbeginn', () => {
      component.formData.mietbeginn = '2024-12-31';
      component.formData.mietende = '2024-01-01';
      expect(component.isDateRangeValid()).toBe(false);
    });

    it('should return false when mietende equals mietbeginn', () => {
      component.formData.mietbeginn = '2024-06-15';
      component.formData.mietende = '2024-06-15';
      expect(component.isDateRangeValid()).toBe(false);
    });
  });

  describe('events', () => {
    it('should emit save event with form data on valid submit', () => {
      const saveSpy = vi.spyOn(component.save, 'emit');
      component.formData = {
        name: 'Max Muster',
        strasse: 'Musterstr. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };

      component.onSubmit();

      expect(saveSpy).toHaveBeenCalled();
    });

    it('should not emit save event on invalid submit', () => {
      const saveSpy = vi.spyOn(component.save, 'emit');
      component.formData = {
        name: '',
        strasse: '',
        plz: '',
        ort: '',
        mietbeginn: '',
        einheitIds: []
      };

      component.onSubmit();

      expect(saveSpy).not.toHaveBeenCalled();
    });

    it('should emit cancel event', () => {
      const cancelSpy = vi.spyOn(component.cancel, 'emit');

      component.onCancel();

      expect(cancelSpy).toHaveBeenCalled();
    });

    it('should emit the trimmed zusatz on submit', () => {
      const saveSpy = vi.spyOn(component.save, 'emit');
      component.formData = {
        name: 'Max', zusatz: '  c/o Firma AG ', strasse: 'Str. 1', plz: '8000', ort: 'Zürich',
        mietbeginn: '2024-01-01', einheitIds: [1]
      };

      component.onSubmit();

      expect((saveSpy.mock.calls[0][0] as Mieter).zusatz).toBe('c/o Firma AG');
    });

    it('should not emit an empty or blank zusatz on submit', () => {
      for (const zusatz of ['', '   ', null, undefined]) {
        const saveSpy = vi.spyOn(component.save, 'emit');
        component.formData = {
          name: 'Max', zusatz, strasse: 'Str. 1', plz: '8000', ort: 'Zürich',
          mietbeginn: '2024-01-01', einheitIds: [1]
        };

        component.onSubmit();

        expect((saveSpy.mock.calls[0][0] as Mieter).zusatz).toBeUndefined();
        saveSpy.mockRestore();
      }
    });

    it('should convert empty mietende to undefined on submit', () => {
      const saveSpy = vi.spyOn(component.save, 'emit');
      component.formData = {
        name: 'Max',
        strasse: 'Str. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        mietende: '',
        einheitIds: [1]
      };

      component.onSubmit();

      const emittedMieter = saveSpy.mock.calls[0][0] as Mieter;
      expect(emittedMieter.mietende).toBeUndefined();
    });
  });

  describe('getEinheitDisplayName', () => {
    it('should format einheit name with ID', () => {
      const einheit: Einheit = { id: 1, name: 'Wohnung A', typ: EinheitTyp.CONSUMER };
      expect(component.getEinheitDisplayName(einheit)).toBe('Wohnung A (ID: 1)');
    });

    it('should format a ladestation the same way', () => {
      expect(component.getEinheitDisplayName(mockEinheiten[2])).toBe('Ladestation 1 (ID: 3)');
    });
  });

  describe('isEinheitSelected', () => {
    it('should return false when nothing is assigned', () => {
      expect(component.isEinheitSelected(1)).toBe(false);
    });

    it('should return true for an assigned einheit', () => {
      component.formData.einheitIds = [1, 3];
      expect(component.isEinheitSelected(3)).toBe(true);
    });

    it('should return false for an unassigned einheit', () => {
      component.formData.einheitIds = [1];
      expect(component.isEinheitSelected(3)).toBe(false);
    });

    it('should return false for an undefined id', () => {
      component.formData.einheitIds = [1];
      expect(component.isEinheitSelected(undefined)).toBe(false);
    });
  });

  describe('toggleEinheit', () => {
    it('should add an einheit that is not assigned yet', () => {
      component.toggleEinheit(1);
      expect(component.formData.einheitIds).toEqual([1]);
    });

    it('should assign several einheiten (wohnung plus ladestation)', () => {
      component.toggleEinheit(1);
      component.toggleEinheit(3);
      expect(component.formData.einheitIds).toEqual([1, 3]);
    });

    it('should remove an already assigned einheit', () => {
      component.formData.einheitIds = [1, 3];
      component.toggleEinheit(1);
      expect(component.formData.einheitIds).toEqual([3]);
    });

    it('should ignore an undefined id', () => {
      component.formData.einheitIds = [1];
      component.toggleEinheit(undefined);
      expect(component.formData.einheitIds).toEqual([1]);
    });

    it('should make the form invalid when the last einheit is removed', () => {
      component.formData = {
        name: 'Max Muster',
        strasse: 'Musterstr. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: [1]
      };

      component.toggleEinheit(1);

      expect(component.formData.einheitIds).toEqual([]);
      expect(component.isFormValid()).toBe(false);
    });

    it('should emit all assigned einheiten on submit', () => {
      const saveSpy = vi.spyOn(component.save, 'emit');
      component.formData = {
        name: 'Max Muster',
        strasse: 'Musterstr. 1',
        plz: '8000',
        ort: 'Zürich',
        mietbeginn: '2024-01-01',
        einheitIds: []
      };
      component.toggleEinheit(1);
      component.toggleEinheit(3);

      component.onSubmit();

      const emitted = saveSpy.mock.calls[0][0] as Mieter;
      expect(emitted.einheitIds).toEqual([1, 3]);
    });
  });
});
