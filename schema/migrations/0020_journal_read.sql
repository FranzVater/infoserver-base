-- Journal zeigt Änderungen an Belegen, Personen, Gruppen usw. Bisher schützte nur die
-- Seite, die #[Journal]# enthält; wer irgendeine Seite bearbeiten darf, hätte es dort
-- einbinden können. Jetzt sperrt lib/expand.js den Processor über needpriv.
-- Wer das Journal sehen soll, braucht journal_read (pro Instanz vergeben).
INSERT INTO infoserver.is_privileges (name, descr)
SELECT 'journal_read', 'Darf das Journal (Audit-Trail) sehen'
 WHERE NOT EXISTS (SELECT 1 FROM infoserver.is_privileges WHERE name = 'journal_read');
UPDATE infoserver.is_processors SET needpriv = 'journal_read'
 WHERE processor = 'Journal'
   AND COALESCE(needpriv, '') = '';
