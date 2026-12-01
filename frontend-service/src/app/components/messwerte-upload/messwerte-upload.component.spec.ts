import { createSpyObj, SpyObj } from '../../../testing/spy';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { fakeAsync, tick } from '../../../testing/fake-async';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { MesswerteUploadComponent, UploadEntry } from './messwerte-upload.component';
import { EinheitService, EinheitMatchResponse } from '../../services/einheit.service';
import { TranslationService } from '../../services/translation.service';
import { Einheit, EinheitTyp } from '../../models/einheit.model';
import { of, throwError } from 'rxjs';

describe('MesswerteUploadComponent', () => {
  let component: MesswerteUploadComponent;
  let fixture: ComponentFixture<MesswerteUploadComponent>;
  let einheitServiceSpy: SpyObj<EinheitService>;
  let httpMock: HttpTestingController;

  const mockEinheiten: Einheit[] = [
    { id: 1, name: 'Allgemein', typ: EinheitTyp.CONSUMER },
    { id: 2, name: '1. Stock links', typ: EinheitTyp.CONSUMER },
    { id: 3, name: 'PV-Anlage', typ: EinheitTyp.PRODUCER }
  ];

  const mockMatchResponse: EinheitMatchResponse = {
    einheitId: 1,
    einheitName: 'Allgemein',
    confidence: 0.9,
    matched: true,
    message: null,
    bilanz: false
  };

  const mockTranslationService = {
    translate: (key: string) => key
  };

  function makeCsvFile(name = 'test.csv'): File {
    return new File(['date,value\nJan 01 2025,42'], name, { type: 'text/csv' });
  }

  function dropFiles(files: File[]): void {
    const dataTransfer = new DataTransfer();
    files.forEach(f => dataTransfer.items.add(f));
    const event = new DragEvent('drop', { dataTransfer });
    component.onDrop(event);
  }

  beforeEach(async () => {
    einheitServiceSpy = createSpyObj<EinheitService>('EinheitService', [
      'getAllEinheiten',
      'matchEinheitByFilename'
    ]);
    einheitServiceSpy.getAllEinheiten.mockReturnValue(of(mockEinheiten));
    einheitServiceSpy.matchEinheitByFilename.mockReturnValue(of(mockMatchResponse));

    await TestBed.configureTestingModule({
      imports: [MesswerteUploadComponent, HttpClientTestingModule],
      providers: [
        { provide: EinheitService, useValue: einheitServiceSpy },
        { provide: TranslationService, useValue: mockTranslationService }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(MesswerteUploadComponent);
    component = fixture.componentInstance;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('initialization', () => {
    it('should load einheiten on init', () => {
      expect(einheitServiceSpy.getAllEinheiten).toHaveBeenCalled();
      expect(component.einheiten.length).toBe(3);
    });

    it('should sort einheiten alphabetically', () => {
      expect(component.einheiten[0].name).toBe('1. Stock links');
      expect(component.einheiten[1].name).toBe('Allgemein');
      expect(component.einheiten[2].name).toBe('PV-Anlage');
    });

    it('should start with empty entries list', () => {
      expect(component.entries.length).toBe(0);
    });

    it('should show error when loading einheiten fails', () => {
      einheitServiceSpy.getAllEinheiten.mockReturnValue(throwError(() => new Error('Network error')));
      component.loadEinheiten();
      expect(component.messageType).toBe('error');
      expect(component.message).toBe('FEHLER_LADEN_EINHEITEN');
    });
  });

  describe('isAnyMatching', () => {
    it('should return false when entries is empty', () => {
      expect(component.isAnyMatching).toBe(false);
    });

    it('should return true when at least one entry is matching', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false },
        { file: makeCsvFile('b.csv'), einheitId: 1, date: '', status: 'matching', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      expect(component.isAnyMatching).toBe(true);
    });

    it('should return false when all entries are ready', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      expect(component.isAnyMatching).toBe(false);
    });
  });

  describe('canImport', () => {
    it('should return false when entries is empty', () => {
      expect(component.canImport).toBe(false);
    });

    it('should return false when any entry is matching', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'matching', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      expect(component.canImport).toBe(false);
    });

    it('should return false when any entry has no einheitId', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: null, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      expect(component.canImport).toBe(false);
    });

    it('should return false when any entry has no date', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      expect(component.canImport).toBe(false);
    });

    it('should return true when all entries are valid and ready', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      expect(component.canImport).toBe(true);
    });

    it('should return true for a bilanz entry with a date but no einheitId', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: null, date: '2026-06-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: true }
      ];
      expect(component.canImport).toBe(true);
    });

    it('should return false for a bilanz entry without a date', () => {
      component.entries = [
        { file: makeCsvFile(), einheitId: null, date: '', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: true }
      ];
      expect(component.canImport).toBe(false);
    });
  });

  describe('removeEntry', () => {
    it('should remove the specified entry from the list', () => {
      const entry: UploadEntry = { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false };
      component.entries = [entry];
      component.removeEntry(entry);
      expect(component.entries.length).toBe(0);
    });

    it('should only remove the specified entry', () => {
      const entry1: UploadEntry = { file: makeCsvFile('a.csv'), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false };
      const entry2: UploadEntry = { file: makeCsvFile('b.csv'), einheitId: 2, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false };
      component.entries = [entry1, entry2];
      component.removeEntry(entry1);
      expect(component.entries).toEqual([entry2]);
    });
  });

  describe('drag and drop', () => {
    it('should set isDragOver on dragover', () => {
      component.onDragOver(new DragEvent('dragover'));
      expect(component.isDragOver).toBe(true);
    });

    it('should reset isDragOver on dragleave', () => {
      component.isDragOver = true;
      component.onDragLeave(new DragEvent('dragleave'));
      expect(component.isDragOver).toBe(false);
    });

    it('should reset isDragOver on drop', fakeAsync(() => {
      component.isDragOver = true;
      dropFiles([makeCsvFile()]);
      tick();
      expect(component.isDragOver).toBe(false);
    }));

    it('should add CSV file to entries on drop', fakeAsync(() => {
      dropFiles([makeCsvFile('upload.csv')]);
      tick();
      expect(component.entries.length).toBe(1);
      expect(component.entries[0].file.name).toBe('upload.csv');
    }));

    it('should reject non-CSV files on drop', () => {
      const txtFile = new File(['test'], 'test.txt', { type: 'text/plain' });
      dropFiles([txtFile]);
      expect(component.entries.length).toBe(0);
      expect(component.messageType).toBe('error');
    });

    it('should reject duplicate file names', fakeAsync(() => {
      dropFiles([makeCsvFile('dup.csv')]);
      tick();
      dropFiles([makeCsvFile('dup.csv')]);
      tick();
      expect(component.entries.length).toBe(1);
      expect(component.messageType).toBe('error');
    }));

    it('should call matchEinheitByFilename for each dropped CSV', fakeAsync(() => {
      dropFiles([makeCsvFile('upload.csv')]);
      tick();
      expect(einheitServiceSpy.matchEinheitByFilename).toHaveBeenCalledWith('upload.csv');
    }));

    it('should set entry status to ready after matching', fakeAsync(() => {
      dropFiles([makeCsvFile()]);
      tick();
      expect(component.entries[0].status).toBe('ready');
    }));

    it('should set entry status to ready even on match error', fakeAsync(() => {
      einheitServiceSpy.matchEinheitByFilename.mockReturnValue(throwError(() => new Error('fail')));
      dropFiles([makeCsvFile()]);
      tick();
      expect(component.entries[0].status).toBe('ready');
    }));
  });

  describe('importAll', () => {
    it('should do nothing when no ready entries exist', () => {
      component.entries = [];
      component.importAll();
      expect(component.importing).toBe(false);
    });

    it('should upload entries and show success message', fakeAsync(() => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      component.importAll();

      const req = httpMock.expectOne('http://localhost:8090/api/messwerte/upload');
      req.flush({ status: 'success' });
      tick();

      expect(component.entries.length).toBe(0);
      expect(component.messageType).toBe('success');
    }));

    it('should upload a bilanz entry to the bilanz endpoint with the date', fakeAsync(() => {
      component.entries = [
        { file: makeCsvFile(), einheitId: null, date: '2026-06-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: true }
      ];
      component.importAll();

      const req = httpMock.expectOne('http://localhost:8090/api/messwerte/upload-bilanz');
      const body = req.request.body as FormData;
      expect(body.get('date')).toBe('2026-06-01');
      expect(body.get('file')).toBeTruthy();
      expect(body.get('einheitId')).toBeNull();
      req.flush({ status: 'success' });
      tick();

      expect(component.messageType).toBe('success');
    }));

    it('should set entry status to error on upload failure', fakeAsync(() => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      component.importAll();

      const req = httpMock.expectOne('http://localhost:8090/api/messwerte/upload');
      req.flush({ status: 'error', message: 'Ungültige Datei' });
      tick();

      expect(component.messageType).toBe('error');
    }));

    it('should note the backend message of a failed request, and nothing without one', fakeAsync(() => {
      const eintrag = () => ({
        file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready' as const,
        errorMessage: null, matchConfidence: null, bilanz: false
      });
      const url = 'http://localhost:8090/api/messwerte/upload';

      // Der Upload antwortet mit { status, message }.
      component.entries = [eintrag()];
      component.importAll();
      httpMock.expectOne(url).flush({ status: 'error', message: 'UNGUELTIGE_DATEI' }, { status: 400, statusText: 'Bad Request' });
      tick();
      expect(component.entries[0].status).toBe('error');
      expect(component.entries[0].errorMessage).toBe('UNGUELTIGE_DATEI');

      // Andere Fehler (z.B. fehlende Berechtigung) mit { error }.
      component.entries = [eintrag()];
      component.importAll();
      httpMock.expectOne(url).flush({ error: 'KEINE_BERECHTIGUNG' }, { status: 403, statusText: 'Forbidden' });
      tick();
      expect(component.entries[0].errorMessage).toBe('KEINE_BERECHTIGUNG');

      // Ohne lesbare Meldung bleibt der Hinweis leer - nicht der technische Text des HTTP-Clients.
      component.entries = [eintrag()];
      component.importAll();
      httpMock.expectOne(url).flush(null, { status: 500, statusText: 'Server Error' });
      tick();
      expect(component.entries[0].status).toBe('error');
      expect(component.entries[0].errorMessage).toBeNull();
    }));

    it('should reset importing flag after completion', fakeAsync(() => {
      component.entries = [
        { file: makeCsvFile(), einheitId: 1, date: '2025-01-01', status: 'ready', errorMessage: null, matchConfidence: null, bilanz: false }
      ];
      component.importAll();

      const req = httpMock.expectOne('http://localhost:8090/api/messwerte/upload');
      req.flush({ status: 'success' });
      tick();

      expect(component.importing).toBe(false);
    }));
  });

  describe('formatFileSize', () => {
    it('should return "0 Bytes" for zero bytes', () => {
      expect(component.formatFileSize(0)).toBe('0 Bytes');
    });

    it('should format bytes correctly', () => {
      expect(component.formatFileSize(500)).toBe('500 Bytes');
    });

    it('should format kilobytes correctly', () => {
      expect(component.formatFileSize(1024)).toBe('1 KB');
      expect(component.formatFileSize(1536)).toBe('1.5 KB');
    });

    it('should format megabytes correctly', () => {
      expect(component.formatFileSize(1048576)).toBe('1 MB');
    });
  });

  describe('message display', () => {
    it('should clear success message after 5s', fakeAsync(() => {
      component['showMessage']('Test', 'success');
      expect(component.message).toBe('Test');
      tick(5000);
      expect(component.message).toBe('');
    }));

    it('should not auto-dismiss error messages', fakeAsync(() => {
      component['showMessage']('Fehler', 'error');
      tick(5000);
      expect(component.message).toBe('Fehler');
    }));

    it('should not auto-dismiss warning messages', fakeAsync(() => {
      component['showMessage']('Warnung', 'warning');
      tick(5000);
      expect(component.message).toBe('Warnung');
    }));
  });
});
