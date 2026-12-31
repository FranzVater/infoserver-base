CREATE TABLE IF NOT EXISTS infoserver.is_page_shares (
   id           BIGSERIAL PRIMARY KEY,
   doc_path     VARCHAR(200) NOT NULL,
   token_hash   CHAR(64)     NOT NULL UNIQUE,
   created_by   BIGINT,
   created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
   expires_at   TIMESTAMPTZ,
   revoked      BOOLEAN      NOT NULL DEFAULT false,
   last_access  TIMESTAMPTZ,
   access_count INTEGER      NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS is_page_shares_doc_path_idx ON infoserver.is_page_shares (doc_path);
