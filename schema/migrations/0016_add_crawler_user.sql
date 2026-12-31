-- Systemkonto für den Volltext-Crawler (tools/crawler.js).
-- login bleibt NULL: mit diesem Konto kann sich niemand anmelden, auch nicht per SuperPass.
-- Der Crawler legt für seine Läufe selbst Sessions mit genau den Gruppen an, die er braucht;
-- das Konto erhält deshalb keine Gruppenmitgliedschaften und keine Privilegien.

-- Ältere Datenbanken haben die Sequenz für pids nicht (nur base.sql legt sie an; PersonEditForm
-- braucht sie ebenfalls): anlegen und hinter die höchste vorhandene pid setzen.
DO $$
BEGIN
   IF to_regclass('infoserver.is_persons_pid_seq') IS NULL THEN
      CREATE SEQUENCE infoserver.is_persons_pid_seq START WITH 1 INCREMENT BY 1 NO MINVALUE NO MAXVALUE CACHE 1;
      PERFORM setval('infoserver.is_persons_pid_seq',
                     GREATEST((SELECT max(pid) FROM infoserver.is_persons), 999));
   END IF;
END $$;

DO $$
DECLARE
   newpid bigint;
BEGIN
   IF NOT EXISTS (SELECT 1 FROM infoserver.is_users WHERE nickname = 'crawler') THEN
      newpid := nextval('infoserver.is_persons_pid_seq');
      INSERT INTO infoserver.is_persons (pid, uuid, name, displayname, note)
      VALUES (newpid, gen_random_uuid()::text, 'Crawler', 'Crawler (Volltextsuche)',
              'Systemkonto für tools/crawler.js, kein Login');
      INSERT INTO infoserver.is_users (pid, nickname, login, status, privileges, note)
      VALUES (newpid, 'crawler', NULL, 1, '{}', 'Systemkonto Volltextsuche');
   END IF;
END $$;
