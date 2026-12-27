# Anforderungsdokument konsolidieren

Bringe ein über viele Nachträge gewachsenes Anforderungsdokument auf einen lesbaren **aktuellen
Stand**, ohne Wissen zu verlieren.

## Input

$ARGUMENTS

* **Feature-Name**: (z.B. `Einspeisesteuerung`) → liest `Specs/[Feature-Name].md`
  Falls nicht angegeben: nachfragen. Kandidaten zeigt `wc -l Specs/*.md | sort -n | tail`.
* **Optional `--voll`** (z.B. `/15_anforderungen_konsolidieren Einspeisesteuerung --voll`): zusätzlich
  den **Anhang auflösen** (Gültiges einarbeiten, Anhang löschen) und den **Umsetzungsplan
  konsolidieren**. Ablauf siehe Abschnitt „Modus `--voll`“. Ohne den Parameter gilt der
  Standardablauf: Geschichte in den Anhang, Umsetzungsplan unverändert.

## Warum

Specs wachsen mit jedem `/10_vibe` um Nachträge („geändert am …", „vorher …", „bis 14.10.2026 …").
Das Wissen darin ist wertvoll – die Begründungen haben schon mehrfach verhindert, dass ein gelöster
Fehler neu eingebaut wird –, aber es ist bei über 1000 Zeilen kaum noch zu finden. Wer wissen will,
**wie es heute ist**, muss die Geschichte mitlesen.

Ziel: **oben der aktuelle Stand, unten die Geschichte.** Gekürzt wird an der Form, nicht am Inhalt.

---

## Grundregeln

* **Nichts geht verloren.** Jede Anforderung, jedes Akzeptanzkriterium, jeder Edge Case und jede
  Begründung steht danach entweder im aktuellen Teil oder im Anhang. Im Zweifel in den Anhang, nicht
  weg.
* **Nummern bleiben stabil.** `FR-x`, `NFR-x` und Abschnittsnummern werden **nicht** umnummeriert,
  auch nicht bei Lücken – der Code verweist darauf (`// Specs/Einspeisesteuerung.md, FR-4`; allein
  auf diese Spec verweisen rund 50 Dateien). Ein entfallenes FR bleibt als Überschrift mit
  „Entfallen am …, siehe Anhang" stehen.
* **Fachlich ändert sich nichts.** Kein neues Verhalten, keine neuen Kriterien, keine
  „Verbesserungen". Fallen beim Lesen Widersprüche oder Lücken auf: **berichten, nicht lösen**.
* **Checkbox-Status bleibt.** `[ ]` wird nicht ohne Prüfung zu `[x]`. Dafür gibt es
  `/7_akzeptanzkriterien-check` – im Bericht vorschlagen, wenn viele offen sind.
* **Struktur nach `Specs/SPEC.md`** (8 Abschnitte), ergänzt um den Anhang am Ende.

---

## Vorgehen

### Phase 1: Bestand aufnehmen
1. Lies `Specs/[Feature-Name].md` vollständig, dazu `Specs/SPEC.md`.
2. Lies `Specs/[Feature-Name]_Umsetzungsplan.md` (falls vorhanden) – nur als Kontext, um Nachträge
   zeitlich einzuordnen.
3. Ermittle die Verweise aus dem Code:
   `grep -rnoE "Specs/[Feature-Name]\.md[^\"']{0,40}" backend-service/src frontend-service/src design-system/src`
   – diese Nummern und Abschnittsnamen müssen danach noch auffindbar sein.
4. Prüfe, dass die Spec im Git sauber ist (`git status Specs/[Feature-Name].md`). Ist sie geändert:
   abbrechen und den User fragen – sonst vermischt sich seine Änderung mit der Konsolidierung.

### Phase 2: Umbauen
Für jeden Abschnitt:

| Im Bestand | Im Ergebnis |
|---|---|
| Aktuell gültige Anforderung | bleibt im Abschnitt, **im Präsens**, ohne „neu seit …" |
| Ersetzte Fassung („vorher …", „bis 14.10.2026 …") | → Anhang, mit Datum und Verweis auf das FR |
| Kurze Begründung („Warum …", 1–3 Sätze) | bleibt als `>`-Block direkt bei der Anforderung |
| Lange Begründung, Fehlergeschichte, Messung, „belegt am …" | → Anhang; beim FR ein Satz Kern + „(Hintergrund: Anhang A.n)" |
| Mehrfach gesagte Regel | einmal an der passenden Stelle, sonst Verweis |
| Akzeptanzkriterien aus Nachträgen | in Abschnitt 3 unter der passenden Gruppe, Status unverändert |
| Ersetztes Akzeptanzkriterium | → Anhang (nicht stehen lassen – es wäre ein falscher Prüfauftrag) |
| Beantwortete offene Frage | Antwort in die Anforderung, Frage + Antwort in den Anhang |
| Umsetzungsstand im Fliesstext („umgesetzt", „Stand …", „fehlt noch") | → Anhang (Verlauf); im aktuellen Teil nur das Soll — den Stand zeigen Checkboxen und Umsetzungsplan |
| Test-Verweise an Kriterien (`(Test: …)`) | bleiben unverändert am Kriterium |

**Anhang** am Ende, nach Abschnitt 8:
```markdown
## Anhang A – Entscheidungen und Verlauf

### A.1 <Thema> (FR-4, 14.10.2026)
Was vorher galt, was sich warum geändert hat, Belege.
```
Chronologisch oder nach FR gruppiert – je nachdem, was bei dieser Spec besser lesbar ist.

### Phase 3: Verlustprüfung (Sub-Agent)
Starte einen Sub-Agenten mit dem `Agent`-Tool – der Autor übersieht, was er selbst weggelassen hat:

- **description:** `"Konsolidierung prüfen: [Feature-Name]"`
- **prompt:**
```
Pruefe, ob bei der Konsolidierung von Specs/[Feature-Name].md Inhalt verloren ging.
Alte Fassung: `git show HEAD:Specs/[Feature-Name].md`, neue Fassung: die Datei im Arbeitsverzeichnis.

Gehe die ALTE Fassung Aussage fuer Aussage durch (jede Anforderung, jedes Akzeptanzkriterium mit
Checkbox-Status, jeder Edge Case, jede Begruendung, jede Zahl/jedes Datum) und finde sie in der
neuen wieder - im aktuellen Teil oder im Anhang. Pruefe zusaetzlich:
- Sind alle FR-/NFR-Nummern der alten Fassung noch als Ueberschrift vorhanden?
- Hat sich ein Checkbox-Status geaendert?
- Steht eine ERSETZTE Regel noch im aktuellen Teil (Widerspruch)?
- Behauptet der aktuelle Teil etwas, das in der alten Fassung nicht stand?

Berichte als Tabelle: Aussage (alt) | gefunden wo (neu) | Befund (OK / FEHLT / VERAENDERT / WIDERSPRUCH).
Nur OK-Zeilen weglassen, wenn es mehr als 30 sind - dann ihre Anzahl nennen.

Leitplanken: READ-ONLY. Nichts aendern, nicht committen/stagen/pushen - siehe CLAUDE.md.
```
Jeden Befund `FEHLT`/`VERAENDERT`/`WIDERSPRUCH` beheben und – bei mehr als einer Handvoll – die
Prüfung wiederholen.

### Phase 4: Bericht
Im Chat:
* Zeilen vorher / nachher, davon Anhang
* Was in den Anhang gewandert ist (Themen, nicht Zeilen)
* Ergebnis der Verlustprüfung (Anzahl geprüft, behobene Befunde)
* Aufgefallene Widersprüche oder Lücken, die **nicht** gelöst wurden (für den User)
* Anzahl offener Akzeptanzkriterien, ggf. Empfehlung `/7_akzeptanzkriterien-check`

## Output (Standard, ohne `--voll`)
* Überarbeitete `Specs/[Feature-Name].md` – nur diese Datei.
* Der Umsetzungsplan bleibt unverändert: Er ist ein Protokoll, seine Nachträge sind dort richtig.
* Kein Code, keine Tests, keine Migration.

---

## Modus `--voll`: Anhang auflösen und Umsetzungsplan konsolidieren

Für Specs, deren Anhang selbst unübersichtlich geworden ist. Danach gibt es **keinen Anhang mehr**:
Der aktuelle Teil trägt alles, was heute noch gilt; die Geschichte steht im Git-Verlauf.
Die Phasen 1–4 oben gelten weiter, mit diesen Abweichungen:

### Abweichende Grundregeln
* **Verlauf darf wegfallen:** „Vorher …“, frühere Fassungen, alte Kriterien im Zitat, wer wann was
  wünschte, Migrationsgeschichte, beantwortete Fragen, deren Antwort schon in den Anforderungen steht.
* **Gültiges bleibt und wird eingearbeitet** – als kurzer Satz bzw. `>`-Block bei der betroffenen
  Anforderung, nicht als Nachtrag:
  * noch gültige **Regeln**, die nur im Anhang standen;
  * **Gründe gegen bekannte Fehler** (Ursache eines gelösten Bugs, technische Einschränkung) – sie
    verhindern, dass der Fehler wieder eingebaut wird;
  * **bewusste Entscheide** mit Grund (z.B. „zweiter Pfeil statt Doppelklick, weil …“).
* Nummern, Kriterien, Checkboxen und Test-Verweise bleiben wie im Standardablauf unverändert.

### Phase 1 (zusätzlich)
1. Alle Verweise auf den Anhang erheben:
   * im aktuellen Teil: `(Hintergrund: Anhang A.n)`, `; Hintergrund: Anhang A.n`, Abschnitt 8
     („Fragen und Antworten im Anhang …“);
   * von aussen: `grep -rnE "[Feature-Name]\.md[^\"']{0,60}Anhang A\.[0-9]+" backend-service/src frontend-service/src frontend-service/tests design-system/src admin-service/src docs Specs .claude/commands CLAUDE.md`,
     dazu unqualifizierte „Anhang A.n“ in Kommentaren der Komponenten des Features;
   * Verweise auf **Abschnitt 8**, falls er geleert wird (beantwortete Fragen entfallen): im aktuellen
     Teil („(Hintergrund: Abschnitt 8)“, „bestätigt (Abschnitt 8)“) und von aussen
     (`grep -rnE "[Feature-Name]\.md[^\"']{0,40}Abschnitt 8" …`). Sie zeigen danach ins Leere und
     werden auf die Stelle umgestellt, an der die Antwort steht.
2. `git status` des Umsetzungsplans prüfen (sauber, sonst nachfragen) und den Ausgangswert notieren:
   die **Tabellenzeilen** des Plans, sortiert
   (`git show "HEAD:Specs/[Feature-Name]_Umsetzungsplan.md" | grep -E "^\|" | sort > <scratchpad>/plan-vorher.txt`).
   Dazu `node scripts/plan-check.mjs [Feature-Name]` – Anzahl `OK`, `FEHLER`, `WARNUNG`. Beides ist die
   Messlatte für Phase 2b: `plan-check` prüft nur Phasen mit Nachweis (neue Pläne und Nachträge seit
   27.12.2026), der Zeilenvergleich deckt die älteren Tabellen ohne Nachweis-Spalte.
3. **Andere Specs und Pläne** prüfen, nicht nur die eigenen: Sie können auf Einträge des Anhangs oder
   auf Nachträge des Plans verweisen, und `grep:`-Nachweise anderer Pläne können nach Überschriften
   des Anhangs suchen. `scripts/verify.mjs` prüft nur geänderte Pläne und meldet einen fremden roten
   Nachweis deshalb nicht: `node scripts/plan-check.mjs --all | grep "✗"` vorher und nachher.
   (`grep -rnE "[Feature-Name](_Umsetzungsplan)?\.md[^\"']{0,80}(Anhang A\.[0-9]+|Nachtrag)" Specs docs`).

### Phase 2 (statt des Anhangs)
**Technik – aus Erfahrung verbindlich:**
* Die neue Fassung **aus `git show HEAD:Specs/[Feature-Name].md` aufbauen** (Arbeitskopie im
  Scratchpad), nicht schrittweise in der Datei – so lässt sich jeder Schritt wiederholen.
* **Nur gezielte Ersetzungen** mit genauem Text und Prüfung, dass er genau einmal vorkommt. **Keine
  globalen Ersetzungen von Leerzeichen oder Satzzeichen** (z.B. „ .“ → „.“): Sie zerstören
  CSS-Selektoren (`.zev-form-row + .zev-form-actions`) und Testtitel (`… in .zev-text--danger …`),
  ein Test-Verweis passt dann nicht mehr.
* Verweise per Regex entfernen: ` (Hintergrund: Anhang A.n)` samt Varianten (`, A.m`, `und A.m`,
  `dieser Spec`) und `[;,] Hintergrund: Anhang A.n` vor `)` oder `;`. Verweise auf Anhänge **anderer**
  Specs bleiben.
* Zeilenenden (CRLF/LF) der Datei beibehalten.

**Ablauf:**
1. Jeden Anhang-Eintrag lesen und einordnen: reiner Verlauf (weg) oder Gültiges (einarbeiten, siehe
   Grundregeln). Zuerst prüfen, ob der aktuelle Teil Regel und Grund schon enthält – meist ist das so.
2. Gültiges an der Stelle einfügen, an der der Eintrag verwiesen wurde; dann alle Verweise entfernen
   und den Anhang samt Überschrift löschen. Abschnitt 8 ohne Verweis auf den Anhang.
3. **Verweise von aussen** auf die passende Stelle umstellen (FR/Punkt, „fachliches Modell“,
   „Layout & Navigation“): Kommentare in Code und Tests, andere Specs und deren Pläne. Das ist keine
   Verhaltensänderung, nur Kommentare. **Ausnahme:** ausgeführte Flyway-Migrationen nie ändern
   (CLAUDE.md) – ihr Verweis bleibt und wird im Bericht genannt.
4. **Plan-Nachweise:** `grep:`-Nachweise in Umsetzungsplänen, die nach Überschriften oder Sätzen des
   Anhangs suchen, auf einen gleichwertigen Text des aktuellen Teils umstellen (`plan-check` zeigt sie
   als `FEHLER`).
5. **Nachweise mit Zeilennummern:** Durch das Einarbeiten verschieben sich Zeilen der Spec. Verweise
   der Form `[Feature-Name].md:<Zeile>` in anderen Specs, Plänen und Kommentaren suchen
   (`grep -rnE "[Feature-Name]\.md:[0-9]+" Specs docs backend-service/src frontend-service/src frontend-service/tests`)
   und nachführen.

### Phase 2b: Umsetzungsplan konsolidieren
`Specs/[Feature-Name]_Umsetzungsplan.md` neu aufbauen (ebenfalls aus `git show HEAD:…`):

| Im Bestand | Im Ergebnis |
|---|---|
| Zusammenfassung | auf den heutigen Stand; ein Satz „Konsolidiert am …“ mit Hinweis auf den Git-Verlauf |
| Betroffene Komponenten (neu/geändert) | Abschnitt 6 der Spec („Aus der Spec, Abschnitt 6“) |
| Hauptphasentabelle | `## Phasen` → `### Grundumsetzung (bis …)`, Zeilen **unverändert** |
| Nachträge (`## Nachtrag <Datum> – <Thema>` bzw. `> **Nachtrag …**`) mit Tabelle | je `### <Thema> (<Datum>)` mit der Tabelle, Zeilen **unverändert**; erzählender Text (Auslöser, „Kurzer Weg“, …) entfällt |
| Nachträge ohne Tabelle | entfallen; einen noch nützlichen Hinweis (z.B. bewusst negative `fehlt:`-Nachweise) als Satz unter `## Phasen` |
| Datenmodell, API, Validierungen, Übersetzungen | **1:1 aus der aktuellen Spec** (Abschnitt 2), nicht die alte Kopie |
| Offene Punkte / Annahmen | beantwortete Fragen entfallen, wenn die Spec keine offenen mehr hat („Offene Fragen: keine“); Umsetzungsannahmen bleiben |
| Verweise „Anhang A.n“ der eigenen Spec | entfernen |

Status, Beschreibung und Nachweise der Phasen ändern sich nicht. **Prüfung:** `plan-check` meldet
danach dieselbe Anzahl `OK` wie vorher und kein `FEHLER` – für **alle** Pläne (`--all`), weil fremde
Nachweise auf den gelöschten Anhang zeigen können. Zusätzlich, für Tabellen ohne Nachweis: Die Tabellenzeilen
der Phasen- und Nachtragstabellen stehen danach unverändert im Plan – Vergleich gegen den Ausgangswert
aus Phase 1 Punkt 2 (`comm -23 <scratchpad>/plan-vorher.txt <(grep -E "^\|" "Specs/[Feature-Name]_Umsetzungsplan.md" | sort)`
zeigt jede weggefallene oder veränderte Zeile; jede davon begründen: aus der Spec neu übernommene
Tabelle, entfallene beantwortete Frage). Andere Pläne, die auf einen Nachtrag verweisen (z.B.
„Nachtrag 26.10.2026“), finden ihn über das Datum in der neuen Überschrift; die Treffer aus Phase 1
Punkt 3 einzeln nachprüfen.

### Phase 3 (Verlustprüfung, angepasster Auftrag)
Im Prompt des Sub-Agenten zusätzlich sagen: Der User hat das Auflösen des Anhangs verlangt; **reiner
Verlauf ist kein Befund**. Befund ist eine noch gültige Regel, ein Grund gegen einen bekannten Fehler
oder ein bewusster Entscheid aus dem Anhang, der im aktuellen Teil fehlt – mit Vorschlag für Satz und
Stelle; ausserdem jede Änderung am aktuellen Teil ausser den entfernten Verweisen und den eingefügten
Sätzen (Wort-Diff gegen `HEAD`, auch Leerzeichen). Befunde beheben und die Prüfung **ein zweites Mal**
laufen lassen; sie bestätigt die Behebung und findet meist noch kleinere Gründe.

### Phase 4 (Bericht, zusätzlich)
* Zeilen von Spec und Plan vorher / nachher
* eingearbeitete Punkte nach Art (Regeln, Gründe gegen Fehler, Entscheide)
* umgestellte Verweise ausserhalb (Dateien) und die bewusst stehen gelassenen (ausgeführte Migrationen)
* `plan-check` vorher / nachher; Tabellenzeilen des Plans vorher / nachher, mit Grund für jede weggefallene

### Output (`--voll`)
* `Specs/[Feature-Name].md` ohne Anhang, `Specs/[Feature-Name]_Umsetzungsplan.md` konsolidiert.
* Kommentare in Code und Tests, andere Specs und Pläne mit umgestellten Verweisen – kein Verhalten,
  keine Migration.

---

## Leitplanken
* Nicht committen, stagen oder pushen ohne Freigabe des Users (CLAUDE.md).
* Eine Spec pro Aufruf – der Diff muss reviewbar bleiben. Mit `--voll` gehören ihr Umsetzungsplan und
  die umgestellten Verweise dazu.

## Referenz
* `Specs/SPEC.md` – Template-Struktur
* `.claude/commands/10_vibe.md` – erzeugt die Nachträge, die hier aufgeräumt werden
