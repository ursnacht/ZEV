-- Fehlertexte statt fest codierter deutscher Meldungen mit technischem HTTP-Text
-- (Einheitenverwaltung, Solarverteilung; docs/Harness.md, Frontend-Regeln)
INSERT INTO zev.translation (key, deutsch, englisch) VALUES
('FEHLER_AKTUALISIEREN_EINHEIT', 'Fehler beim Aktualisieren der Einheit', 'Error updating the unit'),
('FEHLER_ERSTELLEN_EINHEIT', 'Fehler beim Erstellen der Einheit', 'Error creating the unit'),
('FEHLER_BEI_BERECHNUNG', 'Fehler bei der Berechnung', 'Error during calculation')
ON CONFLICT (key) DO NOTHING;
