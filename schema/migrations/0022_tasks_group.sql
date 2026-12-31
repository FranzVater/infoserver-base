-- Aufgaben gehören einer Gruppe (Benutzergruppe oder PeerGroup, wie der owner der ToDos ohne
-- Fremdschlüssel): nur deren Mitglieder sehen die Aufgabe und tragen sich ein. Anlegen, ändern
-- und löschen darf, wer auf der Seite der Aufgabenliste contribute hat, und nur in eigenen
-- Gruppen (TaskList, TaskForm). Vorhandene Aufgaben bekommen die audience-Gruppe ihrer Seite,
-- also die Gruppe, die sie bisher gesehen hat.

-- Ältere Datenbanken haben den Aufgabenplan noch nicht (nur base.sql legt ihn an):
-- Tabellen gleich in der neuen Form anlegen, die Schritte danach ändern dann nichts.
CREATE TABLE IF NOT EXISTS infoserver.is_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL PRIMARY KEY,
    docdir text NOT NULL,
    title text NOT NULL,
    description text,
    due_date date,
    signal_token text UNIQUE,
    signal_active boolean,
    signal_value text,
    signal_updated_at timestamp with time zone,
    signal_stale_after interval DEFAULT '48:00:00'::interval NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ugid bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS infoserver.is_task_signups (
    task_id uuid NOT NULL REFERENCES infoserver.is_tasks(id) ON DELETE CASCADE,
    person_id bigint NOT NULL,
    signed_up_at timestamp with time zone DEFAULT now() NOT NULL,
    PRIMARY KEY (task_id, person_id)
);

ALTER TABLE infoserver.is_tasks ADD COLUMN IF NOT EXISTS ugid bigint;

UPDATE infoserver.is_tasks t
   SET ugid = d.audience
  FROM infoserver.is_docs d
 WHERE t.ugid IS NULL AND d.path = 'works/de/' || t.docdir AND d.audience IS NOT NULL;

-- Ohne passende Seite: Portal-Admins
UPDATE infoserver.is_tasks SET ugid = 2005000 WHERE ugid IS NULL;

ALTER TABLE infoserver.is_tasks ALTER COLUMN ugid SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_is_tasks_docdir_ugid ON infoserver.is_tasks USING btree (docdir, ugid);
DROP INDEX IF EXISTS infoserver.idx_is_tasks_docdir;
