-- Adresszusatz des Mieters (z.B. «c/o», Firmenname) zwischen Name und Strasse
-- (Specs/Mieterverwaltung.md, FR-1 und FR-4). Optional: Bestandsmieter haben keinen.
ALTER TABLE zev.mieter ADD COLUMN zusatz VARCHAR(150);

COMMENT ON COLUMN zev.mieter.zusatz IS 'Adresszusatz zwischen Name und Strasse (z.B. c/o); optional, steht nur in der Anschrift der Rechnung';

INSERT INTO zev.translation (key, deutsch, englisch) VALUES
('ADRESSZUSATZ', 'Zusatz', 'Address line 2'),
('ADRESSZUSATZ_HINT', 'Optional, z.B. «c/o» oder ein Firmenname. Steht auf der Rechnung zwischen Name und Strasse.', 'Optional, e.g. "c/o" or a company name. Printed on the invoice between name and street.')
ON CONFLICT (key) DO NOTHING;
