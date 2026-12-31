-- 006: separate metering identity. No prompts, vectors, documents or credentials.
\getenv meter_password DESK_METER
BEGIN;
CREATE ROLE desk_meter LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'meter_password';
GRANT USAGE ON SCHEMA public TO desk_meter;
CREATE TABLE model_usage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant text NOT NULL REFERENCES tenants,
 started timestamptz NOT NULL DEFAULT clock_timestamp(),
 capability text NOT NULL CHECK(capability IN ('generate','embed','rerank')),
 provider text NOT NULL, model text NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','settled','unknown')),
 held integer NOT NULL CHECK(held>0),
 input_tokens integer, output_tokens integer, units integer, unit_kind text,
 nanos bigint, tariff text NOT NULL, outcome text,
 CHECK(state<>'settled' OR (input_tokens>=0 AND output_tokens>=0 AND nanos>=0 AND units>=0 AND unit_kind IS NOT NULL))
);
CREATE INDEX model_window ON model_usage(tenant,started);
GRANT SELECT,INSERT ON model_usage TO desk_meter;
GRANT UPDATE(state,input_tokens,output_tokens,units,unit_kind,nanos,outcome) ON model_usage TO desk_meter;
GRANT SELECT ON model_usage TO desk_app;
ALTER TABLE model_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY scope ON model_usage TO desk_meter,desk_app USING(tenant=current_setting('desk.tenant',true)) WITH CHECK(tenant=current_setting('desk.tenant',true));
COMMIT;
