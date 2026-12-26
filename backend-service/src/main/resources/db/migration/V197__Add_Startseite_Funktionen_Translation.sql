-- Überschrift der Kachel-Navigation auf der Startseite (Specs/Startseite.md, FR-5)
INSERT INTO zev.translation (key, deutsch, englisch) VALUES
('STARTSEITE_FUNKTIONEN', 'Funktionen', 'Functions')
ON CONFLICT (key) DO NOTHING;
