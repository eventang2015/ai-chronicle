-- Migration 001: the exercise starts with a fresh database.
BEGIN;
CREATE TABLE tenants(
 tenant text PRIMARY KEY,
 available integer NOT NULL DEFAULT 120 CHECK(available>=0),
 held integer NOT NULL DEFAULT 0 CHECK(held>=0),
 spent integer NOT NULL DEFAULT 0 CHECK(spent>=0),
 CHECK(available+held+spent=120)
);
CREATE TABLE members(
 tenant text REFERENCES tenants, actor text, role text NOT NULL CHECK(role IN('agent','reviewer')),
 enabled boolean NOT NULL DEFAULT true, PRIMARY KEY(tenant,actor)
);
CREATE TABLE tickets(
 tenant text REFERENCES tenants, id text, subject text NOT NULL, PRIMARY KEY(tenant,id)
);
CREATE TABLE releases(
 tenant text REFERENCES tenants, rev integer, manual text NOT NULL, active boolean NOT NULL,
 PRIMARY KEY(tenant,rev)
);
CREATE UNIQUE INDEX one_active ON releases(tenant) WHERE active;
CREATE TABLE runs(
 tenant text, id text, ticket text NOT NULL, actor text NOT NULL, rev integer NOT NULL,
 state text NOT NULL CHECK(state IN('queued','running','review','approved','rejected','failed')),
 attempt integer NOT NULL DEFAULT 0 CHECK(attempt BETWEEN 0 AND 3), lease_until timestamptz,
 draft text, reviewer text, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,ticket) REFERENCES tickets,
 FOREIGN KEY(tenant,actor) REFERENCES members, FOREIGN KEY(tenant,reviewer) REFERENCES members,
 FOREIGN KEY(tenant,rev) REFERENCES releases,
 CHECK((state='running')=(lease_until IS NOT NULL)),
 CHECK((state IN('review','approved','rejected'))=(draft IS NOT NULL)),
 CHECK((state IN('approved','rejected'))=(reviewer IS NOT NULL))
);
CREATE TABLE outbox(
 tenant text, id text, next_at timestamptz NOT NULL DEFAULT now(),
 deliveries integer NOT NULL DEFAULT 0, PRIMARY KEY(tenant,id),
 FOREIGN KEY(tenant,id) REFERENCES runs
);
CREATE INDEX next_delivery ON outbox(next_at,tenant,id);
CREATE TABLE ledger(
 tenant text, id text, points integer NOT NULL CHECK(points BETWEEN 1 AND 12),
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,id) REFERENCES runs
);
CREATE TABLE events(
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, tenant text NOT NULL, id text NOT NULL,
 event text NOT NULL, who text NOT NULL, at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant,id) REFERENCES runs
);
CREATE INDEX run_events ON events(tenant,id,seq);
INSERT INTO tenants(tenant) VALUES ('A'),('B');
INSERT INTO members(tenant,actor,role) VALUES
 ('A','alice','agent'),('A','ann','reviewer'),('B','bob','agent'),('B','ben','reviewer');
INSERT INTO releases VALUES ('A',7,'请补充购买凭证',true),('A',8,'请提供电子订单号',false),('B',7,'请联系本店售后',true);
INSERT INTO tickets VALUES ('A','T1','破损退换'),('A','T2','延迟到货'),('A','T3','缺失配件'),('B','T1','保修咨询');
COMMIT;
