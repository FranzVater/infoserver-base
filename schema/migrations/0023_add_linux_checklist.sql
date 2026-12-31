-- Linux-Checkliste (LinuxChecklist, LinuxChecklistForm, LinuxChecklistList): Antworten je
-- E-Mail-Adresse mit Bestätigungs-Token. Ältere Datenbanken haben die Tabelle nicht
-- (nur base.sql legt sie an).
CREATE TABLE IF NOT EXISTS infoserver.is_linux_checklist (
    id text DEFAULT (gen_random_uuid())::text NOT NULL,
    email character varying(255) NOT NULL,
    confirm_token character varying(64) NOT NULL,
    confirmed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    answers jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT is_linux_checklist_pkey PRIMARY KEY (id)
);
CREATE UNIQUE INDEX IF NOT EXISTS is_linux_checklist_confirm_token_idx ON infoserver.is_linux_checklist USING btree (confirm_token);
CREATE INDEX IF NOT EXISTS is_linux_checklist_email_idx ON infoserver.is_linux_checklist USING btree (email);
