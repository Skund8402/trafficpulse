// anomaly.ts — Anomaly Agent
//
// Responsibility: compare the current reading of each segment to its rolling
// baseline (from the feature agent). If the deviation exceeds a threshold,
// flag the segment as an incident in the `incidents` table.
//
// THRESHOLD:
//   If the latest speed drops more than ANOMALY_DROP_PCT below the rolling
//   average speed, the segment is flagged. Severity is proportional to the
//   drop magnitude. We also auto-resolve previously active incidents for a
//   segment once its reading returns within the threshold, so the incident
//   feed reflects current reality rather than stale history.

import { supabase } from "./_client.ts";
import type { SegmentFeatures } from "./features.ts";

const ANOMALY_DROP_PCT = 0.35; // 35% speed drop vs rolling avg => incident
const SEVERITY_HIGH_PCT = 0.55; // >55% drop => high severity

export async function runAnomaly(features: SegmentFeatures[]): Promise<{ created: number; resolved: number }> {
  if (features.length === 0) return { created: 0, resolved: 0 };

  const toInsert: { segment_id: string; timestamp: string; severity: "low" | "medium" | "high"; status: "active" }[] = [];
  const toResolve: string[] = []; // segment_ids returning to normal

  for (const f of features) {
    if (f.avg_speed <= 0) continue;
    const drop = (f.avg_speed - f.latest_speed) / f.avg_speed;

    if (drop >= ANOMALY_DROP_PCT) {
      const severity: "low" | "medium" | "high" =
        drop >= SEVERITY_HIGH_PCT ? "high" : drop >= (ANOMALY_DROP_PCT + SEVERITY_HIGH_PCT) / 2 ? "medium" : "low";
      toInsert.push({
        segment_id: f.segment_id,
        timestamp: new Date().toISOString(),
        severity,
        status: "active",
      });
    } else {
      // Segment is back to normal — mark for resolution if it had an active incident.
      toResolve.push(f.segment_id);
    }
  }

  let created = 0;
  let resolved = 0;

  if (toInsert.length > 0) {
    const { error } = await supabase.from("incidents").insert(toInsert);
    if (error) throw new Error(`anomaly: insert: ${error.message}`);
    created = toInsert.length;
  }

  if (toResolve.length > 0) {
    const { data, error } = await supabase
      .from("incidents")
      .update({ status: "resolved" })
      .in("segment_id", toResolve)
      .eq("status", "active")
      .select("id");
    if (error) throw new Error(`anomaly: resolve: ${error.message}`);
    resolved = data ? data.length : 0;
  }

  return { created, resolved };
}
