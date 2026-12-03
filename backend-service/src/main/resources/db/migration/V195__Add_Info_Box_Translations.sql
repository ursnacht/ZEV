-- Info-Box zum Aufklappen (app-info-box): Beschriftung der Schaltfläche mit dem Info-Symbol
-- (Specs/Grafiken.md, FR-11.3; Specs/generell.md, Design System)
INSERT INTO zev.translation (key, deutsch, englisch) VALUES
('HINWEIS_ANZEIGEN', 'Hinweis anzeigen', 'Show info'),
('HINWEIS_AUSBLENDEN', 'Hinweis ausblenden', 'Hide info')
ON CONFLICT (key) DO NOTHING;
