-- psql, after 001, in a fresh exercise cluster
\getenv app_password DESK_APP
BEGIN;
CREATE ROLE desk_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'app_password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO desk_app;
GRANT SELECT ON tenants,members,tickets,releases,runs,events,ledger,outbox TO desk_app;
GRANT INSERT ON runs,events,ledger,outbox TO desk_app;
GRANT UPDATE ON runs,outbox TO desk_app;
GRANT UPDATE(available,held,spent) ON tenants TO desk_app;
-- PostgreSQL needs an UPDATE privilege for SELECT ... FOR SHARE.
GRANT UPDATE(enabled) ON members TO desk_app;
GRANT DELETE ON outbox TO desk_app;
GRANT USAGE ON SEQUENCE events_seq_seq TO desk_app;
DO $$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['tenants','members','tickets','releases','runs','events','ledger','outbox']
 LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
   EXECUTE format('CREATE POLICY scope ON %I TO desk_app USING (tenant=current_setting(''desk.tenant'',true)) WITH CHECK (tenant=current_setting(''desk.tenant'',true))',tab);
 END LOOP;
END $$;
CREATE POLICY no_member_changes ON members AS RESTRICTIVE FOR UPDATE TO desk_app USING (tenant=current_setting('desk.tenant',true)) WITH CHECK(false);
COMMIT;
