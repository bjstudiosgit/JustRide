CREATE EXTENSION IF NOT EXISTS postgis;
ALTER TABLE drivers ADD COLUMN IF NOT EXISTS position geography(Point,4326) GENERATED ALWAYS AS
 (CASE WHEN location IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint((location->>1)::float8,(location->>0)::float8),4326)::geography END) STORED;
CREATE INDEX IF NOT EXISTS driver_proximity ON drivers USING gist(position);
ALTER TABLE areas ADD COLUMN IF NOT EXISTS outline geometry(Geometry,4326) GENERATED ALWAYS AS (ST_SetSRID(ST_GeomFromGeoJSON(bounds::text),4326)) STORED;
CREATE INDEX IF NOT EXISTS operating_boundaries ON areas USING gist(outline);
