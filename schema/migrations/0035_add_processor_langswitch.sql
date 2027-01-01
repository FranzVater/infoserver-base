-- Sprachumschalter im Seitenkopf; ohne Privileg.
INSERT INTO infoserver.is_processors (processor, needpriv, description) VALUES ('LangSwitch', '', 'Sprachumschalter: dieselbe Seite in den anderen Sprachen') ON CONFLICT DO NOTHING;
