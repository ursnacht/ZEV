# Umsetzungsplan: Generierung Quartalsrechnungen

## Übersicht

Basierend auf der Spezifikation `RechnungenGenerieren.md` und dem Beispiel-PDF `StromRechnungAllgemein.pdf`.

**Ausgabeformat:** PDF mit Schweizer QR-Einzahlungsschein
**Konfiguration:** Alle Rechnungsparameter in `application.yml`

---

## Phase 1: Backend - Datenmodell erweitern

### 1.1 Flyway Migration für Einheit-Erweiterung
**Datei:** `V19__Add_Einheit_Mieter_Messpunkt.sql`

```sql
ALTER TABLE zev.einheit ADD COLUMN mietername VARCHAR(100);
ALTER TABLE zev.einheit ADD COLUMN messpunkt VARCHAR(50);
```

### 1.2 Entity Einheit erweitern
**Datei:** `backend-service/src/main/java/ch/nacht/entity/Einheit.java`

Neue Felder hinzufügen:
- `mietername` (String, max 100 Zeichen, nullable)
- `messpunkt` (String, max 50 Zeichen, nullable)

Mit Gettern/Settern und Validierung.

### 1.3 EinheitDTO erweitern
**Datei:** `backend-service/src/main/java/ch/nacht/dto/EinheitDTO.java`

Entsprechende Felder für API-Response/Request hinzufügen.

---

## Phase 2: Backend - Konfiguration

### 2.1 application.yml erweitern
**Datei:** `backend-service/src/main/resources/application.yml`

```yaml
rechnung:
  zahlungsfrist: "30 Tage"
  iban: "CH70 0630 0016 9464 5991 0"
  steller:
    name: "Urs Nacht"
    strasse: "Hangstrasse 14a"
    plz: "3044"
    ort: "Innerberg"
  adresse:
    strasse: "Mutachstrasse 13"
    plz: "3008"
    ort: "Bern"
  tarif:
    zev:
      bezeichnung: "vZEV PV Tarif"
      preis: 0.2
    ewb:
      bezeichnung: "Strombezug EWB"
      preis: 0.34192
```

### 2.2 Konfigurationsklasse erstellen
**Datei:** `backend-service/src/main/java/ch/nacht/config/RechnungConfig.java`

Spring `@ConfigurationProperties` Klasse für typsichere Konfiguration mit verschachtelten Klassen für:
- `Steller` (name, strasse, plz, ort)
- `Adresse` (strasse, plz, ort)
- `Tarif` mit `ZevTarif` und `EwbTarif` (bezeichnung, preis)

---

## Phase 3: Backend - Rechnungsgenerierung

### 3.1 RechnungDTO erstellen
**Datei:** `backend-service/src/main/java/ch/nacht/dto/RechnungDTO.java`

Enthält alle Daten für eine einzelne Rechnung:
- Einheit-ID, Name, Mietername, Messpunkt
- Zeitraum (von, bis)
- Erstellungsdatum
- ZEV-Menge und Betrag
- EWB-Menge und Betrag
- Total, Rundung, Endbetrag

### 3.2 RechnungService erstellen
**Datei:** `backend-service/src/main/java/ch/nacht/service/RechnungService.java`

Methoden:
- `berechneRechnung(Einheit, LocalDate von, LocalDate bis)` → RechnungDTO
  - Summe `zev_calculated` aus Messwerte für Zeitraum
  - Summe `total` aus Messwerte für Zeitraum
  - EWB = total - zev_calculated
  - Beträge berechnen (Menge × Preis)
  - Rundung auf 5 Rappen

### 3.3 RechnungPdfService erstellen
**Datei:** `backend-service/src/main/java/ch/nacht/service/RechnungPdfService.java`

Verwendet bestehende Bibliothek **OpenHTMLToPDF** (wie StatistikPdfService).

Methoden:
- `generateRechnung(RechnungDTO, String language)` → byte[]
- `generateRechnungen(List<RechnungDTO>, String language)` → Map<Long, byte[]>

PDF-Struktur (gemäss Vorlage):
1. **Seite 1:** Kopfdaten + Rechnungstabelle
   - Kopf: Datum, Zahlungsfrist, Zeitraum, Rechnungssteller, Empfänger
   - Tabelle: Messpunkt, ZEV-Tarif, EWB-Tarif, Total
2. **Seite 2:** Optional (nicht notwendig laut Spec)
3. **Seite 3:** QR-Einzahlungsschein (Empfangsschein + Zahlteil)

### 3.4 QR-Code Generierung
**Neue Abhängigkeit in pom.xml:**
```xml
<dependency>
    <groupId>net.codecrete.qrbill</groupId>
    <artifactId>qrbill-generator</artifactId>
    <version>3.3.0</version>
</dependency>
```

Die Bibliothek `qrbill-generator` ist speziell für Schweizer QR-Rechnungen und generiert:
- Korrekten Swiss QR Code
- Empfangsschein-Layout
- Zahlteil-Layout
- Adresstyp "S" (strukturiert) wie spezifiziert

### 3.5 RechnungController erstellen
**Datei:** `backend-service/src/main/java/ch/nacht/controller/RechnungController.java`

Endpoints:
```
POST /api/rechnungen/generate
  Body: { "von": "2024-01-01", "bis": "2024-03-31", "einheitIds": [1, 2, 3] }
  Response: { "rechnungen": [{ "einheitId": 1, "einheitName": "Wohnung A", "filename": "Wohnung_A.pdf" }] }

GET /api/rechnungen/download/{einheitName}
  Response: PDF-Datei als Attachment
  Filename: {einheitName}.pdf (z.B. "Wohnung_A.pdf")
```

Sicherheit: `@PreAuthorize("hasRole('zev_admin')")`

### 3.6 Temporäre Speicherung
**Datei:** `backend-service/src/main/java/ch/nacht/service/RechnungStorageService.java`

- In-Memory Cache (ConcurrentHashMap) für generierte PDFs
- **Einheitenname als Key** (URL-encoded für Sonderzeichen)
- Automatische Bereinigung nach 30 Minuten (ScheduledExecutorService)
- Keine Datenbankpersistenz

**Dateinamen-Format:** `{Einheitenname}.pdf`
- Leerzeichen werden durch Unterstriche ersetzt
- Sonderzeichen werden entfernt oder ersetzt
- Beispiel: "Wohnung A" → "Wohnung_A.pdf"

---

## Phase 4: Frontend - Einheit-Formular erweitern

### 4.1 Einheit Model erweitern
**Datei:** `frontend-service/src/app/models/einheit.model.ts`

```typescript
export interface Einheit {
  id?: number;
  name: string;
  typ: 'PRODUCER' | 'CONSUMER';
  mietername?: string;    // NEU
  messpunkt?: string;     // NEU
}
```

### 4.2 EinheitFormComponent erweitern
**Datei:** `frontend-service/src/app/components/einheit-form/einheit-form.component.html`

Zwei neue Eingabefelder hinzufügen (nur für CONSUMER sichtbar):
- Mietername (Text, max 100 Zeichen)
- Messpunkt (Text, max 50 Zeichen)

---

## Phase 5: Frontend - Rechnungsseite

### 5.1 Routing erweitern
**Datei:** `frontend-service/src/app/app.routes.ts`

Neue Route: `/rechnungen` → RechnungenComponent

### 5.2 Navigation erweitern
**Datei:** `frontend-service/src/app/components/navbar/navbar.component.html`

Neuer Menüeintrag "Rechnungen" (nur für zev_admin)

### 5.3 RechnungenComponent erstellen
**Dateien:**
- `frontend-service/src/app/components/rechnungen/rechnungen.component.ts`
- `frontend-service/src/app/components/rechnungen/rechnungen.component.html`
- `frontend-service/src/app/components/rechnungen/rechnungen.component.css`

**Layout:**
1. **Zeitraum-Auswahl** (analog Statistik)
   - Datum von / Datum bis
   - Auto-Fill: Bei Änderung von "Datum von" wird "Datum bis" auf Monatsende gesetzt

2. **Konsumenten-Auswahl** (analog Grafiken Messwerte)
   - Checkbox-Liste aller Consumer
   - "Alle auswählen" Checkbox
   - Scrollbar bei vielen Einheiten

3. **Generieren-Button**
   - Disabled wenn: kein Zeitraum oder keine Auswahl
   - Loading-State während Generierung

4. **Ergebnisliste** (nach Generierung)
   - Tabelle mit: Einheit-Name, Mietername, Betrag
   - Download-Button pro Rechnung
   - Hinweis: "Rechnungen sind nur temporär verfügbar"

### 5.4 RechnungService (Frontend)
**Datei:** `frontend-service/src/app/services/rechnung.service.ts`

Methoden:
- `generateRechnungen(von, bis, einheitIds)` → Observable<GenerierteRechnungen>
- `downloadRechnung(downloadId, filename)` → Blob-Download

---

## Phase 6: Übersetzungen

### 6.1 Flyway Migration für Translations
**Datei:** `V20__Add_Rechnung_Translations.sql`

Neue Übersetzungsschlüssel (DE/EN):
- RECHNUNGEN / Invoices
- RECHNUNGEN_GENERIEREN / Generate Invoices
- ZEITRAUM_WAEHLEN / Select Period
- KONSUMENTEN_WAEHLEN / Select Consumers
- ALLE_AUSWAEHLEN / Select All
- GENERIEREN / Generate
- DOWNLOAD / Download
- MIETERNAME / Tenant Name
- MESSPUNKT / Metering Point
- RECHNUNG_ERSTELLT / Invoice Created
- RECHNUNGEN_TEMPORAER / Invoices are temporary
- STROMRECHNUNG / Electricity Invoice
- ZAHLUNGSFRIST / Payment Terms
- RECHNUNGSSTELLER / Invoicer
- ENERGIEBEZUG / Energy Consumption
- ZEV_TARIF / ZEV Tariff
- EWB_TARIF / Grid Tariff
- TOTAL_BETRAG / Total Amount
- RUNDUNG / Rounding
- EMPFANGSSCHEIN / Receipt
- ZAHLTEIL / Payment Part
- KONTO_ZAHLBAR_AN / Account/Payable to
- ZAHLBAR_DURCH / Payable by
- WAEHRUNG / Currency
- BETRAG / Amount

---

## Phase 7: Testing

### 7.1 Unit Tests
**Dateien:**
- `RechnungServiceTest.java` - Berechnungslogik testen
- `RechnungPdfServiceTest.java` - PDF-Generierung testen

### 7.2 Integration Tests
**Datei:** `RechnungControllerIT.java`
- Endpoint-Tests mit Testcontainers
- Validierung der generierten PDFs

### 7.3 E2E Tests
**Datei:** `frontend-service/tests/rechnungen.spec.ts`
- Navigation zur Rechnungsseite
- Zeitraum- und Konsumenten-Auswahl
- Generierung und Download

---

## Technische Details

### Rundung auf 5 Rappen
```java
public static double roundTo5Rappen(double amount) {
    return Math.round(amount * 20.0) / 20.0;
}
```

### QR-Code Daten (Swiss QR Bill)
```
Adresstyp: S (strukturiert)
IBAN: aus application.yml
Empfänger: Rechnungssteller aus application.yml
Zahler: Mietername + Adresse aus application.yml
Betrag: Gerundeter Endbetrag
Währung: CHF
Zusätzliche Informationen: "Stromrechnung [Einheit-Name]"
```

### Berechnung Beispiel
```
Zeitraum: 01.07.2025 - 30.09.2025
Einheit: Wohnung A

Aus Messwerte:
- Summe zev_calculated: 1182 kWh
- Summe total: 1335 kWh

Berechnung:
- ZEV: 1182 kWh × 0.20 CHF = 236.40 CHF
- EWB: (1335 - 1182) kWh × 0.34192 CHF = 153 × 0.34192 = 52.31 CHF
- Total: 288.71 CHF
- Rundung: -0.01 CHF
- Endbetrag: 288.70 CHF
```

---

## Abhängigkeiten

### Neue Maven Dependencies
```xml
<!-- Swiss QR Bill Generator -->
<dependency>
    <groupId>net.codecrete.qrbill</groupId>
    <artifactId>qrbill-generator</artifactId>
    <version>3.3.0</version>
</dependency>
```

### Bestehende Dependencies (bereits vorhanden)
- OpenHTMLToPDF (für PDF-Generierung)
- Spring Security (für Rollenprüfung)

---

## Reihenfolge der Umsetzung

1. **Backend Datenmodell** (Phase 1) - Basis für alles
2. **Backend Konfiguration** (Phase 2) - Rechnungsparameter
3. **Frontend Einheit-Formular** (Phase 4) - Mietername/Messpunkt erfassen
4. **Backend Rechnungsgenerierung** (Phase 3) - Kernlogik
5. **Frontend Rechnungsseite** (Phase 5) - UI für Generierung
6. **Übersetzungen** (Phase 6) - Mehrsprachigkeit
7. **Testing** (Phase 7) - Qualitätssicherung

---

## Offene Punkte / Annahmen

1. **Keine Rechnungsnummer:** Wie spezifiziert wird keine Rechnungsnummer generiert
2. **Seite 2 nicht notwendig:** Die Info-Seite aus dem Beispiel-PDF wird weggelassen
3. **Temporäre Speicherung:** PDFs werden 30 Minuten im Speicher gehalten
4. **Nur Consumer:** Rechnungen werden nur für Einheiten vom Typ CONSUMER generiert
5. **Validierung:** Mietername und Messpunkt müssen für Rechnungsgenerierung vorhanden sein

---

## Nachträgliche Ergänzungen

### Total der generierten Rechnungen (Frontend)

Über der Tabelle der generierten Rechnungen wird die Summe aller Endbeträge angezeigt.

- **`rechnungen.component.ts`**: Methode `getTotalBetrag()` summiert `endBetrag` aller `generatedRechnungen`.
- **`rechnungen.component.html`**: Total-Zeile (`zev-rechnungen-total`) zwischen temporär-Hinweis und Tabelle, innerhalb des bestehenden `@if (generatedRechnungen.length > 0)`-Blocks (also nur sichtbar wenn Rechnungen vorhanden).
- **`rechnungen.component.css`**: Klasse `.zev-rechnungen-total` (Design-System-Tokens `--font-size-lg`, `--font-weight-semibold`, Spacing).
- **Übersetzung**: Flyway `V61__Add_Rechnung_Gesamtbetrag_Translation.sql`, Key `GESAMTBETRAG` (de: "Gesamtbetrag", en: "Total amount").
- **Rein clientseitig**: keine Backend-Änderung nötig – die Endbeträge liegen bereits in der Generierungs-Antwort vor.
- **E2E**: `tests/rechnungen.spec.ts` – Test prüft, dass das Total (`.zev-rechnungen-total`, inkl. "CHF") nach erfolgreicher Generierung über der Tabelle erscheint.

### "Alle auswählen" selektiert nur Konsumenten (Frontend)

Auf der Rechnungen-Seite markiert "Alle auswählen" ausschliesslich Konsumenten.

- **`einheit-selector.component.ts`**: neuer `@Input() onlyConsumers` (default `false`). Neuer Getter `selectableEinheiten` (alle bzw. nur `CONSUMER`). `onSelectAllToggle()`/`allSelected()`/`someSelected()` arbeiten auf `selectableEinheiten` statt auf allen Einheiten – **rückwärtskompatibel** (default = alle, wie bisher, z.B. Chart-Seite).
- **`rechnungen.component.html`**: `<app-einheit-selector [onlyConsumers]="true" ...>`.
- **Wiederverwendung**: Der Selector wird auch von `messwerte-chart` genutzt – dort ohne Input, Verhalten unverändert.
- **Tests**: neuer `einheit-selector.component.spec.ts` (Default = alle inkl. Produzenten; `onlyConsumers` = nur Konsumenten). E2E in `tests/rechnungen.spec.ts`: Select-all markiert Konsumenten (checked), Produzenten bleiben unmarkiert.
- **Keine neuen Texte/Backend**: rein clientseitig.

### Vorangehendes Quartal beim Öffnen vorselektiert (Frontend)

Beim Öffnen von `/rechnungen` ist neu das vorangehende Quartal (statt des Vormonats) als Zeitraum vorbelegt.

- **`rechnungen.component.ts`**: `setDefaultDates()` berechnet das Vorquartal relativ zum aktuellen Datum (Jahreswechsel: im Q1 wird Q4 des Vorjahres gesetzt) und belegt `dateFrom`/`dateTo` mit erstem/letztem Tag des Quartals.
- **Quartal-Button aktiv**: keine Änderung am `QuarterSelectorComponent` nötig – über das bestehende Binding `[selectedVon]`/`[selectedBis]` wird der passende Button automatisch als aktiv markiert (`isSelected()` vergleicht die Datums-Strings).
- **Tests**: `rechnungen.component.spec.ts` – Initialisierungs-Tests mit `jasmine.clock().mockDate()` (Vorquartal inkl. Jahreswechsel-Fall). E2E in `tests/rechnungen.spec.ts`: Default-Daten entsprechen Quartalsgrenzen, Vorquartal-Button hat `zev-quarter-button--active`.
- **Keine neuen Texte/Backend**: rein clientseitig.

### Tarif-Validierungsfehler beim Generieren als 400 statt 500 (Backend)

Beim Generieren von Rechnungen mit fehlenden/lückenhaften Tarifen wurde "Internal Server Error" (HTTP 500) angezeigt statt der aussagekräftigen Lücken-Meldung.

- **Ursache**: `RechnungController.generateRechnungen` ist `@Transactional` (für den Debitor-Upsert eingeführt). `berechneRechnungen` ruft `tarifService.validateTarifAbdeckung()`, das bei Lücken eine `IllegalStateException` wirft. Diese markierte die Transaktion als rollback-only; der lokale `catch` im Controller gab zwar 400 zurück, doch der anschliessende Commit der rollback-only-Transaktion warf `UnexpectedRollbackException` → 500.
- **`RechnungController`**: lokalen `try/catch (IllegalStateException)` um `berechneRechnungen` entfernt – die Exception propagiert nun aus der `@Transactional`-Methode heraus (sauberer Rollback, kein Commit-Versuch).
- **`GlobalExceptionHandler`**: neuer `@ExceptionHandler(IllegalStateException.class)` → HTTP 400 mit `{ "error": <message> }`. Damit erreicht die Lücken-Meldung aus `validateTarifAbdeckung` das Frontend (gleicher Wortlaut wie in der Tarifverwaltung).
- **Frontend**: keine Änderung nötig – `rechnungen.component.ts` zeigt bereits `error.error?.error` an.
- **Tests**: `RechnungControllerTest.generateRechnungen_TarifValidationFails_ReturnsBadRequest` prüft 400 und dass `$.error` exakt die Lücken-Meldung enthält. (Hinweis: `@WebMvcTest` hat keinen Transaction-Manager, daher trat dort die `UnexpectedRollbackException` nie auf – der Bug war nur produktiv sichtbar.)
- **Keine neuen Texte/Migrationen**: die Meldung ist backend-generiert (kein Translation-Key); `FEHLER_BEIM_GENERIEREN` existiert bereits.

### Geldtyp: Beträge als `BigDecimal` statt `double` (Backend, PDF)

Die Rechnungsgenerierung rechnete mit `double`, die Debitorenkontrolle und die
Nebenkostenabrechnung dagegen mit `BigDecimal`. Der Übergang zur Forderung musste deshalb
konvertieren. Umgestellt wurde die Rechnungsgenerierung — nicht die beiden anderen
(Entscheid vom 24.08.2026; hebt die als Ausnahme festgehaltene Abweichung in
`Specs/Nebenkosten/Abrechnung.md`, Abschnitt „Geldtyp und Rundung", auf).

- **`TarifZeileDTO`**: `menge`, `preis`, `betrag` → `BigDecimal`. `preis` kommt jetzt unverändert
  aus `Tarif.preis` (`NUMERIC(10,5)`) statt über `doubleValue()`; `betrag` ist das exakte Produkt
  `menge.multiply(preis)`.
- **`RechnungDTO`**: `totalBetrag`, `rundung`, `endBetrag` → `BigDecimal`, vorbelegt mit
  `BigDecimal.ZERO` (die Primitiven waren implizit `0.0`; `null` würde im PDF und im QR-Code
  scheitern).
- **`RechnungService`**: Summen über `add()` statt `+=`. `roundTo5Rappen(BigDecimal)` rechnet
  `amount.divide(0.05, 0, HALF_UP).multiply(0.05).setScale(2, HALF_UP)` — kaufmännisch und von
  Null weg, damit symmetrisch für negative Beträge (das frühere `Math.round(x * 20.0) / 20.0`
  rundete `-0.5` gegen `+∞`). Das Ergebnis trägt zwei Nachkommastellen.
- **Unverändert `double`**: `mengeRaw`, `total`, `zev` in `berechneTarifZeilen` — das sind
  kWh-Summen, die `MesswerteRepository` als `Double` liefert und die direkt danach auf ganze kWh
  gerundet werden (`BigDecimal.valueOf(Math.round(mengeRaw))`).
- **`RechnungController`**: `BigDecimal.valueOf(rechnung.getEndBetrag()).setScale(2, HALF_UP)`
  entfällt — der Endbetrag geht direkt an `DebitorService.upsertFromRechnung`. Import
  `java.math.RoundingMode` dort nicht mehr nötig.
- **`RechnungPdfService`**: `bill.setAmount(rechnung.getEndBetrag())` ohne Umrechnung;
  `formatBetragQrBill` nimmt `BigDecimal`.
- **`reports/rechnung.jrxml`**: Felder `menge`, `preis`, `betrag` als `java.math.BigDecimal`.
  `PdfNumberFormat` nimmt `Number` und bleibt unberührt. Die bedingte Rundungszeile prüft
  `$P{RECHNUNG}.getRundung().signum() != 0` statt `Math.abs(...) > 0.001` — `Math.abs` hat keine
  `BigDecimal`-Überladung, und die Schwelle war ohnehin nur ein Behelf gegen die Unschärfe von
  `double`.
- **Keine Migration, keine neuen Texte, kein Frontend**: Die Entities (`Tarif`, `Tarifposition`,
  `Debitor`) waren schon `BigDecimal`/`NUMERIC`, und `BigDecimal` serialisiert wie `double` als
  JSON-Zahl — `rechnung.service.ts` (`endBetrag: number`) bleibt gültig.

**Tests**
- **`RechnungServiceTest`**: neuer Helfer `assertBetrag(String, BigDecimal)` (Vergleich über
  `compareTo`, weil `BigDecimal.equals` auch die Skalierung vergleicht). Die 53 Erwartungswerte
  stimmen **exakt** — die vorher nötigen Toleranzen von 0.01 fingen allein die
  `double`-Unschärfe auf. Vier Assertions waren zweiargumentig
  (`assertEquals(100.0, zeile.getMenge())`); sie hätten nach der Umstellung stillschweigend
  fehlgeschlagen, weil `assertEquals(Object, Object)` einen `Double` nie einem `BigDecimal`
  gleich findet.
- **`JasperTemplateCompileTest`**: neuer Test `testRechnungTemplateFuelltBetraegeAlsBigDecimal`
  füllt das Template mit einer echten `RechnungDTO` und exportiert ein PDF. Grund: Das Template
  kompiliert auch mit Feldtypen, die nicht zur Bean passen — der `ClassCastException` kommt erst
  beim Füllen und trat bei dieser Umstellung genau so auf. Der Test kompiliert aus dem `.jrxml`
  und **nicht** über `RechnungPdfService`, weil dieser `/reports/rechnung.jasper` lädt, das der
  `jasperreports-maven-plugin` erst in der Phase `prepare-package` erzeugt — bei `mvn test` läge
  dort das Binary des vorherigen Laufs.
- **`RechnungPdfServiceTest`**, **`RechnungControllerTest`**: Betragsliterale als
  `new BigDecimal("…")`; der `@CsvSource`-Parameter von `formatBetragQrBill` ist `BigDecimal`
  (JUnit konvertiert implizit).

---

## Ergänzung 10.10.2026: Längere Bezeichnung, Umbruch, Zeitraum nur bei Abweichung

| Status | Phase | Beschreibung |
|--------|-------|--------------|
|  [x]   | 1. DB-Migration | `V175__Tarif_Bezeichnung_50_Zeichen.sql`: `ALTER TABLE zev.tarif ALTER COLUMN bezeichnung TYPE VARCHAR(50)` |
|  [x]   | 2. Backend-Entity | `Tarif.bezeichnung`: `@Size(max = 50)`, `@Column(length = 50)` |
|  [x]   | 3. Formatierung | Neu `ch.nacht.util.RechnungZeilenText.bezeichnung(...)`: Zeitraum nur bei Abweichung vom Rechnungszeitraum; über 60 Zeichen steht der Zeitraum nach einem Zeilenumbruch |
|  [x]   | 4. PDF-Template | `rechnung.jrxml`, Detailband: Bezeichnung `textAdjust="StretchHeight"` und Aufruf von `RechnungZeilenText`; Menge, Preis, Einheit, Betrag `stretchType="ContainerHeight"` |
|  [x]   | 5. Frontend | `tarif-form.component.html`: `maxlength="50"`; E2E-Helfer in `tarif-verwaltung.spec.ts` auf 50 Zeichen |
|  [x]   | 6. Tests | `RechnungZeilenTextTest` (neu); `JasperTemplateCompileTest`: Fülltest mit zweizeiliger Position (Höhe > 18, Betrag auf derselben Zeile und gleich hoch, Text ohne Zeitraum bei vollem Zeitraum) |

**Warum der Zeilenumbruch im Text und nicht JasperReports überlassen:** Jasper bricht nach dem
Bindestrich um und trennt die beiden Daten („… (16.08.2026 -" / „30.09.2026)"). Ein geschütztes
Leerzeichen hilft nicht, weil der Bindestrich selbst Trennstelle ist; ein nicht trennender
Bindestrich (U+2011) fehlt in Helvetica, mit der das PDF ohne Schrift-Erweiterung erzeugt wird. Bei
9 pt passen rund 64 Zeichen in die 305 pt breite Spalte; die Schwelle 60 lässt Reserve für breite
Buchstaben. Bricht ein Text trotzdem früher, wird er umgebrochen und nicht abgeschnitten.

**Sichtprüfung:** Das gefüllte Template wurde mit PDFBox als Bild gerendert und geprüft (vier
Positionen: voller Zeitraum, kurzer Text mit Zeitraum, 50 Zeichen mit Zeitraum, 50 Zeichen ohne
Zeitraum).

## Nachtrag 28.12.2026 – Kopfzeile nur über Tarifzeilen

Wie in der Nebenkostenrechnung (`Specs/Nebenkosten/RechnungenGenerieren.md`, FR-8): Rutscht der Zahlteil allein auf eine Folgeseite, stand dort oben die Messpunkt-Zeile mit dem Tabellenkopf ohne Zeilen darunter. Ab 11 Tarifzeilen tritt das auf.

| Status | Phase | Beschreibung | Nachweis |
|--------|-------|--------------|----------|
| [x] | 1. Tabellenkopf als Gruppenkopf | `rechnung.jrxml`: Messpunkt-Zeile und Tabellenkopf als Kopf der Gruppe «Positionen» mit `reprintHeaderOnEachPage` statt als `columnHeader` | `grep:backend-service/src/main/resources/reports/rechnung.jrxml:<group name="Positionen" reprintHeaderOnEachPage="true">` `fehlt:backend-service/src/main/resources/reports/rechnung.jrxml:<columnHeader` |
| [x] | 2. Test | Kopfzeile genau auf den Seiten mit Tarifzeilen, geprüft für 1 bis 40 Zeilen; Gegenprobe gegen das alte Template rot (11 Zeilen, Seite 2) | `test:backend-service/src/test/java/ch/nacht/JasperTemplateCompileTest.java:testRechnungTemplate_KopfzeileNurAufSeitenMitTarifzeilen` |
