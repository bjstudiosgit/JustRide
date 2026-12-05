-- Update the original demonstration defaults while preserving operator customisations.
UPDATE settings
SET value = value || jsonb_build_object(
  'name', CASE WHEN value->>'name' = 'DirectRide' THEN 'JUST RIDE' ELSE value->>'name' END,
  'colour', CASE WHEN lower(value->>'colour') = '#115949' THEN '#E30613' ELSE value->>'colour' END
)
WHERE key = 'brand' AND (value->>'name' = 'DirectRide' OR lower(value->>'colour') = '#115949');

UPDATE users
SET login = id || '@justride.invalid'
WHERE demo AND login = id || '@directride.invalid'
  AND NOT EXISTS (SELECT 1 FROM users other WHERE other.login = users.id || '@justride.invalid');
