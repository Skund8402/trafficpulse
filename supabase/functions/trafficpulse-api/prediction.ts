// prediction.ts — Prediction Agent
//
// Responsibility: produce a short-term congestion forecast for every segment
// and write it to the `predictions` table.
//
// MODEL (MVP):
//   A moving-average forecast + a noise-derived confidence band. This is
//   intentionally lightweight — it is NOT a deep learning model. The
//   predicted_congestion score is derived from the rolling average speed:
//   lower speed => higher congestion. The confidence band widens with the
//   observed variance of the window, so volatile segments get wider bands.
//
//   predicted_congestion = clamp(100 - (avg_speed / free_flow_speed) * 100, 0, 100)
//   band = predicted_congestion ± k * stddev_speed_scaled
//
//   To swap in a real model (LSTM/Prophet) later, replace the body of
//   `predict()` with a call to the model endpoint and keep the same output
//   shape { segment_id, predicted_congestion, confidence_low, confidence_high }.

import { supabase } from "./_client.ts";
import type { SegmentFeatures } from "./features.ts";

const FREE_FLOW_SPEED = 80; // km/h at which congestion is considered 0
const CONFIDENCE_K = 1.96; // 95% interval-ish scaling
const MAX_HISTORY = 20;

export async function runPrediction(features: SegmentFeatures[]): Promise<{ written: number }> {
  if (features.length === 0) return { written: 0 };

  // Fetch recent speeds per segment to compute variance for the confidence band.
  const segIds = features.map((f) => f.segment_id);
  const { data: hist, error } = await supabase
    .from("readings")
    .select("segment_id, speed")
    .in("segment_id", segIds)
    .order("timestamp", { ascending: false })
    .limit(MAX_HISTORY * segIds.length);

  if (error) throw new Error(`prediction: fetch history: ${error.message}`);

  const speedsBySegment = new Map<string, number[]>();
  for (const r of hist ?? []) {
    let arr = speedsBySegment.get(r.segment_id);
    if (!arr) {
      arr = [];
      speedsBySegment.set(r.segment_id, arr);
    }
    if (arr.length < MAX_HISTORY) arr.push(Number(r.speed));
  }

  const rows = features.map((f) => {
    const speeds = speedsBySegment.get(f.segment_id) ?? [f.avg_speed];
    const n = speeds.length;
    const mean = speeds.reduce((a, b) => a + b, 0) / n;
    const variance = speeds.reduce((a, b) => a + (b - mean) ** 2, 0) / n;
    const stddev = Math.sqrt(variance);

    const predicted_congestion = Math.min(100, Math.max(0, 100 - (f.avg_speed / FREE_FLOW_SPEED) * 100));
    const band = Math.min(50, (stddev / FREE_FLOW_SPEED) * 100 * CONFIDENCE_K);
    const confidence_low = Math.max(0, predicted_congestion - band);
    const confidence_high = Math.min(100, predicted_congestion + band);

    return {
      segment_id: f.segment_id,
      timestamp: new Date().toISOString(),
      predicted_congestion: Math.round(predicted_congestion * 100) / 100,
      confidence_low: Math.round(confidence_low * 100) / 100,
      confidence_high: Math.round(confidence_high * 100) / 100,
    };
  });

  const { error: insErr } = await supabase.from("predictions").insert(rows);
  if (insErr) throw new Error(`prediction: insert: ${insErr.message}`);

  return { written: rows.length };
}
