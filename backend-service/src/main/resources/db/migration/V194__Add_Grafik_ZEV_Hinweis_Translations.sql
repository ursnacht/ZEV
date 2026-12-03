-- Messwerte-Grafik: Hinweis unter den Diagrammen von Konsument und Produzent, wie der ZEV-Anteil
-- im Bilanzmodell zustande kommt (Specs/Grafiken.md, FR-11; Rechnung: Specs/Bilanzmodell.md, FR-2)
INSERT INTO zev.translation (key, deutsch, englisch) VALUES
('GRAFIK_ZEV_HINWEIS_KONSUMENT',
 'ZEV-Anteil bei Verteilmodus «Bilanzmessung»: Vom Verbrauch aller Konsumenten wird je Viertelstunde der Bezug vom Netz abgezogen; der Rest ist Eigenverbrauch und wird auf die Konsumenten verteilt. Die Summe kann vom ZEV-Anteil der Produzenten abweichen: Jener stammt aus einer anderen Messung (Produktion − Rücklieferung).',
 'ZEV share with distribution mode "Balance measurement": per quarter hour, the grid supply is subtracted from the consumption of all consumers; the remainder is self-consumption and is distributed among the consumers. The total can differ from the ZEV share of the producers, which comes from a different measurement (production − feed-in).'),
('GRAFIK_ZEV_HINWEIS_PRODUZENT',
 'ZEV-Anteil bei Verteilmodus «Bilanzmessung»: Produktion − Rücklieferung ins Netz, je Viertelstunde (bei mehreren Produzenten anteilig). Er kann vom ZEV-Anteil der Konsumenten (Verbrauch − Bezug) abweichen, nach oben wie nach unten: Verbraucher ohne eigene Einheit, ein Speicher, der Wechselrichter und Messtoleranzen wirken auf die beiden Messungen unterschiedlich. Für die Abrechnung zählt der ZEV-Anteil der Konsumenten.',
 'ZEV share with distribution mode "Balance measurement": production − feed-in to the grid, per quarter hour (split proportionally among several producers). It can differ from the ZEV share of the consumers (consumption − grid supply), upwards or downwards: loads without a unit of their own, a battery, the inverter and metering tolerances affect the two measurements differently. Billing uses the ZEV share of the consumers.')
ON CONFLICT (key) DO NOTHING;
