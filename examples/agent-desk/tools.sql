-- Applied after 003 in a fresh exercise database.
\getenv tool_password DESK_TOOL
BEGIN;
CREATE ROLE desk_tool LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'tool_password';
GRANT USAGE ON SCHEMA public TO desk_tool;
CREATE TABLE shop_orders(
 tenant text REFERENCES tenants, order_id text, item text NOT NULL,
 shipping text NOT NULL CHECK (shipping IN ('delivered','moving')),
 tracking text NOT NULL, PRIMARY KEY(tenant,order_id)
);
INSERT INTO shop_orders VALUES
 ('A','O100','便携音箱','delivered','A-5566'),
 ('A','O101','键盘','moving','A-5567'),
 ('B','O100','保温杯','delivered','B-3366');
CREATE TABLE tool_flows(
 tenant text, id text, actor text NOT NULL, order_id text NOT NULL,
 goal text NOT NULL CHECK(goal IN ('track','damage')),
 state text NOT NULL DEFAULT 'lookup' CHECK(state IN ('lookup','review','approved','rejected','done','blocked','failed')),
 facts jsonb NOT NULL DEFAULT '{}', trace jsonb NOT NULL DEFAULT '[]',
 reviewer text, rev int NOT NULL DEFAULT 0, attempts int NOT NULL DEFAULT 0,
 lease uuid, due timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,order_id) REFERENCES shop_orders,
 FOREIGN KEY(tenant,actor) REFERENCES members, FOREIGN KEY(tenant,reviewer) REFERENCES members,
 CHECK(reviewer IS DISTINCT FROM actor),
 CHECK(state<>'approved' OR (reviewer IS NOT NULL AND goal='damage'))
);
CREATE INDEX flow_ready ON tool_flows(tenant,due) WHERE state IN ('lookup','approved');
CREATE TABLE return_requests(
 tenant text, order_id text, flow_id text NOT NULL, receipt uuid DEFAULT gen_random_uuid() NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant,order_id), UNIQUE(tenant,flow_id),
 FOREIGN KEY(tenant,flow_id) REFERENCES tool_flows, FOREIGN KEY(tenant,order_id) REFERENCES shop_orders
);
GRANT SELECT ON shop_orders,tool_flows,return_requests TO desk_app,desk_tool;
GRANT INSERT,UPDATE ON tool_flows TO desk_app;
GRANT INSERT ON return_requests TO desk_tool;
GRANT SELECT ON members TO desk_tool;
-- FOR SHARE requires an UPDATE grant. RLS still forbids changes.
GRANT UPDATE(enabled) ON members TO desk_tool;
GRANT UPDATE(lease) ON tool_flows TO desk_tool;
GRANT UPDATE(shipping) ON shop_orders TO desk_tool;
CREATE POLICY member_tool ON members FOR SELECT TO desk_tool USING(tenant=current_setting('desk.tenant',true));
CREATE POLICY member_lock ON members FOR UPDATE TO desk_tool USING(tenant=current_setting('desk.tenant',true)) WITH CHECK(false);
DO $$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['shop_orders','tool_flows','return_requests']
 LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
   EXECUTE format('CREATE POLICY scope ON %I TO desk_app,desk_tool USING (tenant=current_setting(''desk.tenant'',true)) WITH CHECK (tenant=current_setting(''desk.tenant'',true))',tab);
   EXECUTE format('CREATE POLICY immutable ON %I AS RESTRICTIVE FOR UPDATE TO desk_tool USING (tenant=current_setting(''desk.tenant'',true)) WITH CHECK(false)',tab);
 END LOOP;
END $$;
COMMIT;
