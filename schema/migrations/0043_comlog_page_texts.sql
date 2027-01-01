-- Feste Texte der Comlog-Seite als Textbausteine (die englische Seite nutzt dieselbe Datei)
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_act_as', 'de', 'Kommuniziere als:') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_act_as', 'en', 'Communicate as:') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_tab_person', 'de', 'Personen') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_tab_person', 'en', 'People') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_tab_ou', 'de', 'Organisationen') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_tab_ou', 'en', 'Organisations') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_tab_group', 'de', 'Gruppen') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_tab_group', 'en', 'Groups') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_search', 'de', 'Suchen…') ON CONFLICT DO NOTHING;
INSERT INTO infoserver.is_texts (symbol, language, text) VALUES ('comlog_search', 'en', 'Search…') ON CONFLICT DO NOTHING;
