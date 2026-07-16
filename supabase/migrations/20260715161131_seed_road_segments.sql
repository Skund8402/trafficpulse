/*
# Seed road_segments

Populates the static list of monitored road segments with 12 urban segments
(synthetic but realistic street names + coordinates). Idempotent: only inserts
if the table is empty.
*/

INSERT INTO road_segments (name, lat, lng)
SELECT * FROM (VALUES
  ('Main St & 1st Ave',   47.6062, -122.3321),
  ('Pine St & 3rd Ave',   47.6140, -122.3210),
  ('Pike St & 5th Ave',   47.6108, -122.3340),
  ('Denny Way & Westlake', 47.6189, -122.3360),
  ('Mercer St & 9th Ave', 47.6240, -122.3270),
  ('Spring St & 4th Ave',  47.6075, -122.3295),
  ('Madison St & 2nd Ave', 47.6095, -122.3305),
  ('Yesler Way & 1st Ave', 47.6020, -122.3310),
  ('Jackson St & 3rd Ave', 47.5990, -122.3290),
  ('King St & 5th Ave',    47.5960, -122.3270),
  ('Roy St & Westlake',    47.6230, -122.3380),
  ('Battery St & 1st Ave', 47.6170, -122.3410)
) AS v(name, lat, lng)
WHERE NOT EXISTS (SELECT 1 FROM road_segments);
