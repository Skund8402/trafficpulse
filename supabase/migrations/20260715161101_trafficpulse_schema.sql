/*
# TrafficPulse schema

1. New Tables
- `road_segments` — id (uuid pk), name (text), lat (numeric), lng (numeric). Static list of monitored road segments.
- `readings` — id (uuid pk), segment_id (fk), timestamp (timestamptz default now()), speed (numeric km/h), volume (numeric vehicles/min). Time-series of raw sensor readings.
- `predictions` — id (uuid pk), segment_id (fk), timestamp (timestamptz default now()), predicted_congestion (numeric 0-100), confidence_low (numeric), confidence_high (numeric). Output of the prediction agent.
- `incidents` — id (uuid pk), segment_id (fk), timestamp (timestamptz default now()), severity (text: low|medium|high), status (text: active|resolved). Output of the anomaly agent.
2. Indexes
- readings(segment_id, timestamp desc) for rolling-window queries.
- predictions(segment_id, timestamp desc) for latest-prediction lookups.
- incidents(segment_id, status) for active-incident feed.
3. Security
- Single-tenant no-auth app: all tables allow anon+authenticated CRUD (data is intentionally public/shared).
- RLS enabled on every table.
4. Notes
- No user_id columns (no auth in MVP).
- ON DELETE CASCADE from segments to child tables so seeding/replace stays clean.
*/

CREATE TABLE IF NOT EXISTS road_segments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  lat numeric NOT NULL,
  lng numeric NOT NULL,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS readings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  segment_id uuid NOT NULL REFERENCES road_segments(id) ON DELETE CASCADE,
  timestamp timestamptz NOT NULL DEFAULT now(),
  speed numeric NOT NULL,
  volume numeric NOT NULL
);

CREATE TABLE IF NOT EXISTS predictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  segment_id uuid NOT NULL REFERENCES road_segments(id) ON DELETE CASCADE,
  timestamp timestamptz NOT NULL DEFAULT now(),
  predicted_congestion numeric NOT NULL,
  confidence_low numeric NOT NULL,
  confidence_high numeric NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  segment_id uuid NOT NULL REFERENCES road_segments(id) ON DELETE CASCADE,
  timestamp timestamptz NOT NULL DEFAULT now(),
  severity text NOT NULL CHECK (severity IN ('low','medium','high')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved'))
);

CREATE INDEX IF NOT EXISTS idx_readings_seg_time ON readings (segment_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_predictions_seg_time ON predictions (segment_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents (status, timestamp DESC);

ALTER TABLE road_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE predictions ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;

-- road_segments: public CRUD
DROP POLICY IF EXISTS "anon_select_segments" ON road_segments;
CREATE POLICY "anon_select_segments" ON road_segments FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_segments" ON road_segments;
CREATE POLICY "anon_insert_segments" ON road_segments FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_segments" ON road_segments;
CREATE POLICY "anon_update_segments" ON road_segments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_segments" ON road_segments;
CREATE POLICY "anon_delete_segments" ON road_segments FOR DELETE TO anon, authenticated USING (true);

-- readings: public CRUD
DROP POLICY IF EXISTS "anon_select_readings" ON readings;
CREATE POLICY "anon_select_readings" ON readings FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_readings" ON readings;
CREATE POLICY "anon_insert_readings" ON readings FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_readings" ON readings;
CREATE POLICY "anon_update_readings" ON readings FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_readings" ON readings;
CREATE POLICY "anon_delete_readings" ON readings FOR DELETE TO anon, authenticated USING (true);

-- predictions: public CRUD
DROP POLICY IF EXISTS "anon_select_predictions" ON predictions;
CREATE POLICY "anon_select_predictions" ON predictions FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_predictions" ON predictions;
CREATE POLICY "anon_insert_predictions" ON predictions FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_predictions" ON predictions;
CREATE POLICY "anon_update_predictions" ON predictions FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_predictions" ON predictions;
CREATE POLICY "anon_delete_predictions" ON predictions FOR DELETE TO anon, authenticated USING (true);

-- incidents: public CRUD
DROP POLICY IF EXISTS "anon_select_incidents" ON incidents;
CREATE POLICY "anon_select_incidents" ON incidents FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "anon_insert_incidents" ON incidents;
CREATE POLICY "anon_insert_incidents" ON incidents FOR INSERT TO anon, authenticated WITH CHECK (true);
DROP POLICY IF EXISTS "anon_update_incidents" ON incidents;
CREATE POLICY "anon_update_incidents" ON incidents FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "anon_delete_incidents" ON incidents;
CREATE POLICY "anon_delete_incidents" ON incidents FOR DELETE TO anon, authenticated USING (true);
