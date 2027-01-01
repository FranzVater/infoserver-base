-- Sicherheit: Auf den Systemseiten (Anmeldeseite usw. unter site, help.site und den Portalseiten)
-- durften alle angemeldeten Benutzer Quelltext und Dateien ändern. Schreiben dürfen dort nur noch
-- die Verwalter (publisher/owner). Wer Diskussionen, Protokolle usw. anlegen darf, regeln
-- unabhängig davon die Einträge data/*.
UPDATE infoserver.is_docs SET
   contribute = CASE WHEN contribute IN (1, 2, 3) THEN NULL ELSE contribute END,
   upload     = CASE WHEN upload     IN (1, 2, 3) THEN NULL ELSE upload     END,
   publisher  = CASE WHEN publisher  IN (1, 2, 3) THEN NULL ELSE publisher  END
 WHERE path ~ '^works/[a-z]{2}/(site|help\.site|portal\.(threads|minutes|issues|todos|todos\.edit|admin\.comlogs))$'
   AND (contribute IN (1, 2, 3) OR upload IN (1, 2, 3) OR publisher IN (1, 2, 3));
