ALTER TABLE pricing ADD COLUMN IF NOT EXISTS extras jsonb NOT NULL DEFAULT '{"unit":"mile","per_km":103,"night":0,"peak":0,"airport":0,"toll":0}';
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS auto_progress boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS private_places(id text PRIMARY KEY, owner text NOT NULL REFERENCES users, name text NOT NULL, area text NOT NULL REFERENCES areas, coord jsonb NOT NULL);
