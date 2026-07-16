// index.ts — TrafficPulse API + Orchestrator entrypoint
//
// Routes:
//   GET  /segments                 — all segments with latest reading + latest prediction
//   GET  /predictions/:segmentId   — latest prediction + confidence band + recent trend
//   GET  /incidents                — active incidents
//   POST /orchestrate              — run the agent pipeline once (timer-triggered)
//   GET  /docs                     — this route list
//
// The pipeline is designed to be called on a timer (e.g. every 30s) by an
// external scheduler hitting POST /orchestrate. Each agent module lives in
// its own file (ingestion.ts, features.ts, prediction.ts, anomaly.ts,
// orchestrator.ts).

import { supabase, corsHeaders } from "./_client.ts";
import { runOrchestrator } from "./orchestrator.ts";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function route(req: Request, url: URL): Promise<Response> {
  const path = url.pathname.replace(/^\/trafficpulse-api/, "").replace(/^\/+/, "");

  // /docs
  if (path === "docs") {
    return json({
      name: "TrafficPulse API",
      routes: [
        { method: "GET", path: "/segments", desc: "All segments with latest reading + latest prediction" },
        { method: "GET", path: "/predictions/:segmentId", desc: "Latest prediction + confidence band + recent trend" },
        { method: "GET", path: "/incidents", desc: "Active incidents" },
        { method: "POST", path: "/orchestrate", desc: "Run the agent pipeline once" },
        { method: "GET", path: "/docs", desc: "This documentation" },
      ],
      pipeline: ["ingestion", "features", "prediction", "anomaly"],
      timer: "POST /orchestrate every 30s",
    });
  }

  // /segments
  if (path === "segments") {
    // Latest reading per segment via a windowed fetch + JS grouping.
    const [{ data: segments, error: segErr }, { data: readings, error: rErr }, { data: preds, error: pErr }] =
      await Promise.all([
        supabase.from("road_segments").select("id,name,lat,lng").order("name"),
        supabase
          .from("readings")
          .select("segment_id,timestamp,speed,volume")
          .order("timestamp", { ascending: false })
          .limit(500),
        supabase
          .from("predictions")
          .select("segment_id,timestamp,predicted_congestion,confidence_low,confidence_high")
          .order("timestamp", { ascending: false })
          .limit(500),
      ]);

    if (segErr || rErr || pErr) return json({ error: "query failed" }, 500);

    const latestReading = new Map<string, (typeof readings)[number]>();
    for (const r of readings ?? []) {
      if (!latestReading.has(r.segment_id)) latestReading.set(r.segment_id, r);
    }
    const latestPred = new Map<string, (typeof preds)[number]>();
    for (const p of preds ?? []) {
      if (!latestPred.has(p.segment_id)) latestPred.set(p.segment_id, p);
    }

    const out = (segments ?? []).map((s) => ({
      ...s,
      latest_reading: latestReading.get(s.id) ?? null,
      latest_prediction: latestPred.get(s.id) ?? null,
    }));
    return json(out);
  }

  // /predictions/:segmentId
  const predMatch = path.match(/^predictions\/([^/]+)$/);
  if (predMatch) {
    const segmentId = decodeURIComponent(predMatch[1]);
    const [{ data: seg }, { data: latest }, { data: trend }] = await Promise.all([
      supabase.from("road_segments").select("id,name,lat,lng").eq("id", segmentId).maybeSingle(),
      supabase
        .from("predictions")
        .select("segment_id,timestamp,predicted_congestion,confidence_low,confidence_high")
        .eq("segment_id", segmentId)
        .order("timestamp", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("predictions")
        .select("segment_id,timestamp,predicted_congestion,confidence_low,confidence_high")
        .eq("segment_id", segmentId)
        .order("timestamp", { ascending: false })
        .limit(24),
    ]);

    if (!seg) return json({ error: "segment not found" }, 404);
    // trend is oldest->latest for charting
    const trendAsc = (trend ?? []).slice().reverse();
    return json({ segment: seg, latest, trend: trendAsc });
  }

  // /incidents
  if (path === "incidents") {
    const { data, error } = await supabase
      .from("incidents")
      .select("id,segment_id,timestamp,severity,status,road_segments(name)")
      .eq("status", "active")
      .order("timestamp", { ascending: false })
      .limit(50);
    if (error) return json({ error: error.message }, 500);
    return json(data);
  }

  // /orchestrate
  if (path === "orchestrate") {
    if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
    try {
      const result = await runOrchestrator();
      return json(result);
    } catch (e) {
      return json({ error: (e as Error).message }, 500);
    }
  }

  return json({ error: "not found", path }, 404);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  const url = new URL(req.url);
  try {
    return await route(req, url);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
