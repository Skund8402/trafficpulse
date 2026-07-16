// features.ts — Feature Agent
//
// Responsibility: aggregate the last N readings per segment into rolling
// averages (speed + volume) that downstream agents use as a baseline.
//
// This agent does NOT write to the database — it returns an in-memory feature
// table consumed by the prediction and anomaly agents. Keeping it as a pure
// read+transform step makes the agent boundary explicit for architecture
// review.

import { supabase } from "./_client.ts";

export type SegmentFeatures = {
  segment_id: string;
  avg_speed: number;
  avg_volume: number;
  latest_speed: number;
  latest_volume: number;
  latest_timestamp: string;
  count: number;
};

const WINDOW = 20; // rolling window size (last N readings per segment)

export async function runFeatures(): Promise<SegmentFeatures[]> {
  // Fetch the latest WINDOW readings per segment. We pull a bit more than
  // WINDOW*segments rows and group in JS — simplest correct approach for MVP.
  const { data, error } = await supabase
    .from("readings")
    .select("segment_id, timestamp, speed, volume")
    .order("timestamp", { ascending: false })
    .limit(WINDOW * 50); // generous upper bound for 12 segments

  if (error) throw new Error(`features: fetch readings: ${error.message}`);
  if (!data || data.length === 0) return [];

  // Group by segment_id, keeping only the most recent WINDOW per segment.
  const bySegment = new Map<string, typeof data>();
  for (const r of data) {
    let arr = bySegment.get(r.segment_id);
    if (!arr) {
      arr = [];
      bySegment.set(r.segment_id, arr);
    }
    if (arr.length < WINDOW) arr.push(r);
  }

  const out: SegmentFeatures[] = [];
  for (const [segmentId, rows] of bySegment) {
    const n = rows.length;
    const avg_speed = rows.reduce((a, r) => a + Number(r.speed), 0) / n;
    const avg_volume = rows.reduce((a, r) => a + Number(r.volume), 0) / n;
    out.push({
      segment_id: segmentId,
      avg_speed,
      avg_volume,
      latest_speed: Number(rows[0].speed),
      latest_volume: Number(rows[0].volume),
      latest_timestamp: rows[0].timestamp,
      count: n,
    });
  }
  return out;
}
