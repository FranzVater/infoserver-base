-- Personenauswahl (PersonSelect): globale benannte Filter-Presets
-- Anlegen/Löschen erfordert das Privileg admin_person_filters
CREATE TABLE IF NOT EXISTS infoserver.is_person_select_presets (
    preset_id  bigserial    PRIMARY KEY,
    name       varchar(100) NOT NULL UNIQUE,
    params     jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_by bigint,
    created_at timestamptz  NOT NULL DEFAULT now()
);
ALTER TABLE infoserver.is_person_select_presets OWNER TO infoserver;
