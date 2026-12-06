-- Apply as the database owner after creating the ordinary LOGIN role counter_app.
BEGIN;
CREATE SCHEMA IF NOT EXISTS cloud_counter;
REVOKE ALL ON SCHEMA cloud_counter FROM PUBLIC;

CREATE TABLE IF NOT EXISTS cloud_counter.state (
  singleton boolean PRIMARY KEY CHECK (singleton),
  snapshot jsonb NOT NULL DEFAULT '{"count":0,"allowNegative":false,"totalOperations":0,"highest":0,"lowest":0,"history":[],"undoStack":[],"revision":0}'::jsonb
);
INSERT INTO cloud_counter.state (singleton) VALUES (true) ON CONFLICT DO NOTHING;

-- IDs survive retries and instance restarts, including for commands that changed nothing.
CREATE TABLE IF NOT EXISTS cloud_counter.requests (
  id uuid PRIMARY KEY,
  command jsonb NOT NULL
);

REVOKE ALL ON TABLE cloud_counter.state, cloud_counter.requests FROM PUBLIC;
GRANT USAGE ON SCHEMA cloud_counter TO counter_app;
GRANT SELECT, UPDATE (snapshot) ON cloud_counter.state TO counter_app;
GRANT SELECT, INSERT (id, command) ON cloud_counter.requests TO counter_app;
COMMIT;
