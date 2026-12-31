-- Fresh demo database only. All resource references include the tenant.
BEGIN;
CREATE TABLE wallet(
 tenant text PRIMARY KEY,
 available integer NOT NULL CHECK(available>=0),
 held integer NOT NULL DEFAULT 0 CHECK(held>=0),
 spent integer NOT NULL DEFAULT 0 CHECK(spent>=0),
 CHECK(available+held+spent=40)
);
CREATE TABLE member_access(
 tenant text REFERENCES wallet, actor text, enabled boolean NOT NULL,
 PRIMARY KEY(tenant,actor)
);
CREATE TABLE releases(
 tenant text REFERENCES wallet, rev integer, kb text NOT NULL, tool text NOT NULL,
 tariff text NOT NULL, PRIMARY KEY(tenant,rev)
);
CREATE TABLE registry(
 tenant text PRIMARY KEY, active integer NOT NULL,
 FOREIGN KEY(tenant,active) REFERENCES releases(tenant,rev)
);
CREATE TABLE tickets(
 tenant text REFERENCES wallet, ticket text, owner_id text NOT NULL,
 PRIMARY KEY(tenant,ticket), FOREIGN KEY(tenant,owner_id) REFERENCES member_access(tenant,actor)
);
CREATE TABLE documents(
 tenant text REFERENCES wallet, kb text, body text NOT NULL, PRIMARY KEY(tenant,kb)
);
CREATE TABLE runs(
 tenant text, id text, actor text NOT NULL, ticket text NOT NULL, rev integer NOT NULL,
 state text NOT NULL CHECK(state IN ('queued','succeeded','rejected')),
 result text, PRIMARY KEY(tenant,id),
 FOREIGN KEY(tenant,actor) REFERENCES member_access(tenant,actor),
 FOREIGN KEY(tenant,ticket) REFERENCES tickets(tenant,ticket),
 FOREIGN KEY(tenant,rev) REFERENCES releases(tenant,rev)
);
CREATE TABLE outbox(
 tenant text, id text, sent boolean NOT NULL DEFAULT false,
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,id) REFERENCES runs(tenant,id)
);
CREATE TABLE usage_ledger(
 tenant text, id text, model text NOT NULL, tariff text NOT NULL,
 input_tokens integer NOT NULL CHECK(input_tokens>=0),
 output_tokens integer NOT NULL CHECK(output_tokens>=0),
 charge integer NOT NULL CHECK(charge BETWEEN 0 AND 12),
 PRIMARY KEY(tenant,id), FOREIGN KEY(tenant,id) REFERENCES runs(tenant,id)
);
INSERT INTO wallet(tenant,available) VALUES ('A',40),('B',40);
INSERT INTO member_access VALUES ('A','u1',true),('B','u2',true);
INSERT INTO tickets VALUES ('A','T1','u1'),('A','T2','u1'),('B','T1','u2');
INSERT INTO releases VALUES ('A',7,'A7','ticket.read','v1'),('A',8,'A8','ticket.read','v1'),('B',7,'B7','ticket.read','v1');
INSERT INTO registry VALUES ('A',7),('B',7);
INSERT INTO documents VALUES ('A','A7','A · 请补充购买凭证'),('A','A8','A · 请提供电子订单号'),('B','B7','B · 请联系本店售后');
COMMIT;
