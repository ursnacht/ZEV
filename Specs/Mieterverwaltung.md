# Mieterverwaltung

## 1. Ziel & Kontext - Warum wird das Feature benötigt?
* **Was soll erreicht werden:** Die Mieter sollen unabhängig von der Einheit verwaltet und einer Einheit zugeordnet werden können.
* **Warum machen wir das:** Bei einem Mieterwechsel innerhalb eines Quartals müssen beide Mieter einer Einheit eine Quartalsrechnung erhalten.
* **Aktueller Stand:** Da keine Mietdauer angegeben werden kann, ist nur ein Mieter pro Quartal in einer Einheit möglich.

## 2. Funktionale Anforderungen (FR) - Was soll das System tun?
### FR-1: Ablauf / Flow
1. Neue Seite aus dem Menü erreichbar: Mieterverwaltung
2. Das System erlaubt die Verwaltung von Mietern mit folgenden Attributen:
   * Name
   * Zusatz (optional) – Adresszusatz wie «c/o» oder ein Firmenname. Im Formular steht das Feld zwischen Name und Strasse, mit einem Hinweis zum Zweck. Leer oder nur aus Leerzeichen wird es nicht gespeichert; Leerzeichen am Rand fallen weg – im Formular wie bei direktem Aufruf der API.
   * Strasse
   * PLZ
   * Ort
   * Name, Zusatz, Strasse und Ort sind je höchstens 45 Zeichen lang – so viel fasst eine Zeile der Anschrift auf der Rechnung (FR-4).
   * Mietbeginn (Datum), Pflichtattribut
   * Mietende (Datum), optionales Attribut
   * Einheit (Auswahl mit einer Dropdown-Liste). Speichert nur die ID der Einheit.
3. Das System kann für mehrere Mieter einer Einheit während eines Quartals (Mieterwechsel innerhalb des Quartals) eine Rechnung erstellen
4. In der Rechnung wird maximal die Zeitspanne (Mietbeinn, Mietende) berücksichtigt, in der der Mieter auch tatsächlich Mieter war.
5. Wenn das Mietende fehlt, gilt die Miete bis zum Quartalsende. 

### FR-2: Persistierung
* Das System speichert die Mieter in der Datenbank
* Das Attribut "mietername" wird nicht mehr benötigt und soll aus der Einheit entfernt werden. 

### FR-3: Layout
* Vorlage für Layout: Tarifverwaltung
* Mieter ohne Mietende ("aktueller Mieter") werden in der Spalte "Mietende" mit dem Design-System-Badge `zev-status--success` ("Aktuell") dargestellt.

### FR-4: Anschrift auf der Rechnung
* Die Anschrift im Kopf der Stromrechnung und der Nebenkostenrechnung besteht aus den Zeilen Name, Zusatz, Strasse, «PLZ Ort» – in dieser Reihenfolge.
* Der Zusatz steht nur, wenn er nicht leer ist. Ohne Zusatz rückt die Strasse direkt unter den Namen: In der Anschrift entsteht keine Leerzeile.
* Im Zahlteil und im Empfangsschein («Zahlbar durch») steht der Zusatz nicht.
* Jede Zeile der Anschrift fasst die 45 Zeichen, die ein Feld lang sein darf. Reicht der Platz bei lauter breiten Buchstaben nicht, wird die Schrift der Zeile verkleinert; abgeschnitten wird nichts.

> Die QR-Rechnung kennt für den Zahlungspflichtigen nur Name, Strasse, PLZ und Ort. Die Mieterliste zeigt den Zusatz ebenfalls nicht – er dient allein der Anschrift.

## 3. Akzeptanzkriterien - Wann ist die Anforderung erfüllt? (testbar)
* [x] Die Mieterverwaltung ist aus dem Menü mit der Rolle "zev_admin" aufrufbar
* [x] Mieter können erfasst, bearbeitet und gelöscht werden (Kebabmenü)
* [x] Falls "Mietende" erfasst ist, muss dieses nach dem "Mietbeginn" liegen
* [x] Die Zeitspannen von mehreren Mietern der gleichen Einheiten dürfen sich nicht überschneiden.
* [x] Nur der Mieter mit dem jüngsten Mietbeginn einer Einheit darf kein Mietende haben (aktueller Mieter). Die andern Mieter müssen ein Mietend haben.
* [x] Bei einem Mieterwechsel innerhalb eines Quartals, muss für jeden Mieter eine Quartalsrechnung erstellt werden.
* [ ] `id` und `orgId` im Body von `POST /api/mieter` werden nicht übernommen. (Test: MieterControllerTest#createMieter_IdUndOrgIdImBody_WerdenIgnoriert)
* [ ] Speichern mit der ID eines Mieters, der nicht zum eigenen Mandanten gehört, wird abgewiesen; der fremde Mieter bleibt unverändert. (Test: MieterServiceTest#saveMieter_IdNichtImEigenenMandanten_ThrowsException; Test: FremdeIdBeimSpeichernIT#saveMieter_MitFremderId_WirdAbgewiesenUndFremderMieterBleibtUnveraendert)
* [ ] Beim Ändern bleibt der Mieter im eigenen Mandanten, auch wenn der Body eine andere `orgId` trägt. (Test: MieterServiceTest#saveMieter_Update_UebernimmtOrgIdVomBestehendenMieter; Test: FremdeIdBeimSpeichernIT#saveMieter_EigenerMieterMitFremderOrgId_BleibtImEigenenMandanten)
* [ ] Ein Mieter lässt sich nur Einheiten des eigenen Mandanten zuordnen; sonst wird das Speichern abgewiesen („Einheit nicht gefunden“). (Test: MieterServiceTest#saveMieter_EinheitNichtImEigenenMandanten_ThrowsException; Test: FremdeIdBeimSpeichernIT#saveMieter_MitFremderEinheit_WirdAbgewiesen)
* [x] Das Formular zeigt das Feld «Zusatz» zwischen Name und Strasse, mit übersetzter Beschriftung und Hinweis; es ist kein Pflichtfeld. (Test: mieter-form.component.spec.ts „should show the zusatz field between name and strasse, with label and hint“; Test: mieter-form.component.spec.ts „should return true without a zusatz, it is optional“)
* [x] Der Zusatz wird gespeichert und beim Bearbeiten wieder angezeigt. (Test: MieterControllerTest#createMieter_MitZusatz_ReichtZusatzWeiter; Test: MieterControllerTest#createMieter_OhneZusatz_ReturnsCreated; Test: mieter-form.component.spec.ts „should populate the zusatz of an existing mieter“)
* [x] Name, Zusatz, Strasse und Ort nehmen höchstens 45 Zeichen an: Das Formular begrenzt die Eingabe, der Server weist längere Werte ab. (Test: mieter-form.component.spec.ts „should limit name, zusatz, strasse and ort to 45 characters, one line of the invoice address“; Test: MieterControllerTest#createMieter_AnschriftfeldZuLang_ReturnsBadRequest; Test: MieterControllerTest#createMieter_AnschriftfelderMit45Zeichen_ReturnsCreated)
* [x] Ein leerer oder nur aus Leerzeichen bestehender Zusatz wird nicht gespeichert, Leerzeichen am Rand fallen weg. (Test: mieter-form.component.spec.ts „should not emit an empty or blank zusatz on submit“; Test: mieter-form.component.spec.ts „should emit the trimmed zusatz on submit“; Test: MieterServiceTest#saveMieter_Zusatz_WirdGetrimmtUndLeerZuNull)
* [x] Auf der Stromrechnung und der Nebenkostenrechnung steht der Zusatz in der Anschrift zwischen Name und Strasse. (Test: JasperTemplateCompileTest#testRechnungTemplate_AnschriftMitZusatz_ZusatzZwischenNameUndStrasse; Test: JasperTemplateCompileTest#testNkRechnungTemplate_AnschriftMitZusatz_ZusatzZwischenNameUndStrasse; Test: RechnungServiceTest#berechneRechnung_WithTenant_IncludesTenantData; Test: RechnungServiceTest#berechneRechnungen_LadestationOhneWohnung_ErzeugtEigeneRechnung; Test: NkRechnungServiceTest#baueRechnungen_UebernimmtZusatzDesMieters)
* [x] Ist der Zusatz leer, steht die Strasse direkt unter dem Namen – ohne Leerzeile in der Anschrift. (Test: JasperTemplateCompileTest#testRechnungTemplate_AnschriftOhneZusatz_StrasseDirektUnterDemNamen; Test: JasperTemplateCompileTest#testNkRechnungTemplate_AnschriftOhneZusatz_StrasseDirektUnterDemNamen; Test: AnschriftTest#zeilen_ZusatzLeerOderNurLeerzeichen_FaelltWeg)
* [x] Ein Anschriftfeld mit 45 Zeichen wird auf beiden Rechnungen ganz gedruckt, auch aus breiten Buchstaben. (Test: JasperTemplateCompileTest#testRechnungTemplates_Anschrift45BreiteZeichen_WirdNichtAbgeschnitten)
* [x] Im Zahlteil und im Empfangsschein steht der Zusatz nicht. (Test: JasperTemplateCompileTest#testRechnungTemplate_ZusatzStehtNurInDerAnschrift; Test: JasperTemplateCompileTest#testNkRechnungTemplate_ZusatzStehtNurInDerAnschrift)


## 3. Nicht-funktionale Anforderungen (NFR)

### NFR-1: Performance
* -

### NFR-2: Sicherheit
* Für die Mieterverwaltung ist die Rolle "zev_admin" notwendig.
* `id` und `orgId` aus dem Request-Body übernimmt der Server nicht (`@JsonProperty(access = READ_ONLY)`); `PUT` nimmt die ID aus dem Pfad. Beim Ändern lädt der Service den bestehenden Mieter unter dem Mandantenfilter – fehlt er, wird abgewiesen („Mieter nicht gefunden“) – und übernimmt dessen `org_id`. Die zugeordneten Einheiten müssen dem eigenen Mandanten gehören (Hintergrund: Anhang A.1).
 

### NFR-3: Kompatibilität
* -

## 4. Edge Cases & Fehlerbehandlung
* -

## 5. Abgrenzung / Out of Scope
* Leerstände sind möglich, d.h. es kann Lücken geben

## 6. Offene Fragen
* -

## Anhang A – Entscheidungen und Verlauf

### A.1 Mitgeschickte `id`, `orgId` und fremde Einheiten (NFR-2, 18.10.2026)
Gefunden beim Security-Check zur Einheitenverwaltung (OWASP A01, `Specs/Einheitenverwaltung.md`, Anhang A.4). `saveMieter` dient für Anlegen und Ändern und setzte `org_id` nur bei `id == null`; sonst kam sie aus dem Request-Body. Folgen: Ein `POST` mit fremder `id` und `orgId` überschrieb einen fremden Mieter (`save` → `merge` lädt ungefiltert), ein `PUT` mit fremder `orgId` schob einen eigenen Mieter in einen anderen Mandanten. Zudem wurden die `einheitIds` ungeprüft übernommen, ein Mieter liess sich so einer fremden Einheit zuordnen. `FremdeIdBeimSpeichernIT` war gegen den alten Code rot (der Test zur fremden Einheit kam nach der ersten Gegenprobe dazu). Behoben durch die Regel in NFR-2.
