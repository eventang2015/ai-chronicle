-- Ephemeral practice database only. Each tenant has 20,000 matching rows.
SET enable_seqscan = on;
CREATE TABLE tickets (
  id integer PRIMARY KEY,
  tenant integer NOT NULL,
  state text NOT NULL,
  created_at integer NOT NULL,
  title text NOT NULL
);
INSERT INTO tickets
SELECT n, n % 2, 'done', n / 6, 'ticket-' || n
FROM generate_series(1,40000) AS g(n);
ANALYZE tickets;
