-- Apply after 004 in an empty exercise cluster. Only workers get this role.
\getenv graph_password DESK_GRAPH_PASSWORD
CREATE ROLE desk_graph LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD :'graph_password';
CREATE DATABASE desk_checkpoints OWNER desk_graph;
REVOKE ALL ON DATABASE desk_checkpoints FROM PUBLIC;
BEGIN;
ALTER TABLE tool_flows
 ADD COLUMN engine text NOT NULL DEFAULT 'manual' CHECK(engine IN ('manual','graph')),
 ADD COLUMN graph_pending boolean NOT NULL DEFAULT false,
 ADD COLUMN graph_snapshot text,
 ADD COLUMN graph_detail jsonb NOT NULL DEFAULT '{}',
 ADD FOREIGN KEY(tenant,graph_snapshot) REFERENCES kb_versions(tenant,snapshot),
 ADD CHECK ((engine='graph')=(graph_snapshot IS NOT NULL)),
 ADD CHECK (NOT graph_pending OR (engine='graph' AND state IN ('lookup','approved','rejected')));
CREATE INDEX graph_ready ON tool_flows(tenant,due) WHERE graph_pending;
CREATE FUNCTION graph_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.engine='graph' THEN
    SELECT snapshot INTO STRICT NEW.graph_snapshot FROM kb_versions WHERE tenant=NEW.tenant AND active;
    NEW.graph_pending=true;
  END IF;
 ELSIF (NEW.engine,NEW.graph_snapshot,NEW.order_id,NEW.goal,NEW.actor) IS DISTINCT FROM
       (OLD.engine,OLD.graph_snapshot,OLD.order_id,OLD.goal,OLD.actor) THEN
  RAISE EXCEPTION 'job binding cannot change';
 ELSIF NEW.engine='graph' AND OLD.state='review' AND NEW.state IN ('approved','rejected') THEN
  NEW.graph_pending=true;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER bind_graph BEFORE INSERT OR UPDATE ON tool_flows FOR EACH ROW EXECUTE FUNCTION graph_binding();
COMMIT;
