CREATE TABLE IF NOT EXISTS dispatch_clock (
  singleton boolean PRIMARY KEY CHECK (singleton),
  last_tick timestamptz NOT NULL DEFAULT '-infinity',
  revision bigint NOT NULL DEFAULT 0
);
INSERT INTO dispatch_clock(singleton) VALUES(true) ON CONFLICT DO NOTHING;
ALTER TABLE private_places ADD COLUMN IF NOT EXISTS sync_id bigserial;
CREATE UNIQUE INDEX IF NOT EXISTS private_places_sync ON private_places(sync_id);
