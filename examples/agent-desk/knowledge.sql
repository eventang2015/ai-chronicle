-- 003 after schema.sql and isolate.sql
\getenv import_password DESK_IMPORT
BEGIN;
CREATE EXTENSION IF NOT EXISTS vector;
CREATE ROLE desk_loader LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'import_password';
CREATE TABLE kb_versions (
 tenant text REFERENCES tenants, snapshot text, encoder text NOT NULL,
 active boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant,snapshot)
);
CREATE UNIQUE INDEX kb_one_active ON kb_versions(tenant) WHERE active;
CREATE TABLE kb_chunks (
 tenant text, snapshot text, ref text, doc text NOT NULL, section text NOT NULL,
 line_no integer NOT NULL, body text NOT NULL, lex tsvector NOT NULL, embedding vector(512) NOT NULL,
 PRIMARY KEY(tenant,snapshot,ref), FOREIGN KEY(tenant,snapshot) REFERENCES kb_versions
);
CREATE INDEX kb_terms ON kb_chunks USING gin(lex);
GRANT USAGE ON SCHEMA public TO desk_loader;
GRANT SELECT ON kb_versions,kb_chunks TO desk_app,desk_loader;
GRANT INSERT ON kb_versions,kb_chunks TO desk_loader;
GRANT UPDATE(active) ON kb_versions TO desk_loader;
ALTER TABLE kb_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb_chunks ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON kb_versions TO desk_app,desk_loader
 USING (tenant=current_setting('desk.tenant',true)) WITH CHECK (tenant=current_setting('desk.tenant',true));
CREATE POLICY scope ON kb_chunks TO desk_app,desk_loader
 USING (tenant=current_setting('desk.tenant',true)) WITH CHECK (tenant=current_setting('desk.tenant',true));
ALTER TABLE runs ADD COLUMN kb_snapshot text,
 ADD COLUMN citations jsonb NOT NULL DEFAULT '[]'::jsonb,
 ADD FOREIGN KEY(tenant,kb_snapshot) REFERENCES kb_versions;
CREATE FUNCTION pin_knowledge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT snapshot INTO STRICT NEW.kb_snapshot FROM kb_versions WHERE tenant=NEW.tenant AND active;
 ELSIF NEW.kb_snapshot IS DISTINCT FROM OLD.kb_snapshot THEN
  RAISE EXCEPTION 'cannot rebind an existing job';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER kb_pin BEFORE INSERT OR UPDATE OF kb_snapshot ON runs
 FOR EACH ROW EXECUTE FUNCTION pin_knowledge();
COMMIT;
