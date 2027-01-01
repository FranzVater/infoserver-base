-- Randnotiz in der rechten Spalte (Platzhalter Sidenotes im Seitentemplate); ohne Privileg.
INSERT INTO infoserver.is_processors (processor, needpriv, description) VALUES ('Sidenote', '', 'Randnotiz in der rechten Spalte') ON CONFLICT DO NOTHING;
