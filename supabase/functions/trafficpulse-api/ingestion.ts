// ingestion.ts — Ingestion Agent
//
// Responsibility: pull / generate new raw readings and write them to `readings`.
//
// DATA SOURCE:
//   MVP uses a synthetic generator (no public dataset wired up). Each segment
//   gets a realistic speed (km/h) and volume (vehicles/min) reading derived
//   from a per-segment sinusoidal daily pattern + random noise. To swap in a
//   real data source later, replace the body of `generateReadings()` with a
//   fetch() call to an upstream traffic API and map the response into the same
//   { segment_id, speed, volume } shape — the rest of the pipeline is unchanged.
//
// DATA CLEANING (documented here, applied before insert):
//   1. NULL handling   — any generated field that is null/NaN is dropped; we
//                        never insert a partial reading.
//   2. Duplicate removal — we de-dup by (segment_id, timestamp) before insert;
//                        the table also has a unique index to enforce this.
//   3. Outlier clipping — speed is clipped to [0, 130] km/h and volume to
//                        [0, 200] veh/min to remove physically impossible
//                        sensor spikes before they enter the time-series.

import { supabase, type Segment, type Reading } from "./_client.ts";

const MAX_SPEED = 130;
const MIN_SPEED = 0;
const MAX_VOLUME = 200;
const MIN_VOLUME = 0;

function clip(value: number, lo: number, hi: number): number {
  if (Number.isNaN(value)) return lo;
  return Math.min(hi, Math.max(lo, value));
}

// Synthetic reading generator: daily sinusoidal pattern + noise + random congestion events.
function generateReadings(segments: Segment[]): Reading[] {
  const now = Date.now();
  const dayPhase = (now / 1000 / 86400) * Math.PI * 2; // one cycle per day
  const t = new Date(now).toISOString();

  const seen = new Set<string>(); // (segment_id, timestamp) dedup set
  const out: Reading[] = [];

  for (const s of segments) {
    const key = `${s.id}|${t}`;
    if (seen.has(key)) continue; // duplicate removal
    seen.add(key);

    // Per-segment phase offset so segments don't all peak together.
    const phase = (s.lat + s.lng) * 10;
    const baseSpeed = 55 + 25 * Math.sin(dayPhase + phase); // 30..80 km/h baseline
    const baseVolume = 60 + 50 * Math.sin(dayPhase + phase + 1); // 10..110 veh/min

    let speed = clip(baseSpeed + (Math.random() - 0.5) * 20, MIN_SPEED, MAX_SPEED);
    let volume = clip(baseVolume + (Math.random() - 0.5) * 30, MIN_VOLUME, MAX_VOLUME);

    // Random congestion event: ~12% chance per segment per cycle, drops speed 40-70%.
    // This ensures the anomaly agent has real deviations to detect.
    if (Math.random() < 0.12) {
      const dropPct = 0.4 + Math.random() * 0.3; // 40%–70% speed drop
      speed = clip(speed * (1 - dropPct), MIN_SPEED, MAX_SPEED);
      volume = clip(volume * 1.5, MIN_VOLUME, MAX_VOLUME); // volume spikes during congestion
    }

    // NULL handling: skip if anything went non-numeric.
    if (Number.isNaN(speed) || Number.isNaN(volume)) continue;

    out.push({ segment_id: s.id, timestamp: t, speed, volume });
  }
  return out;
}

export async function runIngestion(): Promise<{ inserted: number }> {
  const { data: segments, error } = await supabase.from("road_segments").select("id, name, lat, lng");
  if (error) throw new Error(`ingestion: fetch segments: ${error.message}`);
  if (!segments || segments.length === 0) return { inserted: 0 };

  const readings = generateReadings(segments as Segment[]);

  const { error: insErr } = await supabase.from("readings").insert(readings);
  if (insErr) throw new Error(`ingestion: insert readings: ${insErr.message}`);

  return { inserted: readings.length };
}
