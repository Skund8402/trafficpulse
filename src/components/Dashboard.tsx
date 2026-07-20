import { api, congestionColor, congestionLabel, type SegmentItem, type IncidentItem } from "../lib/api";
import { PredictionChart } from "./PredictionChart";
import { useEffect, useRef, useState } from "react";

const REFRESH_MS = 30000;

export function Dashboard() {
  const [segments, setSegments] = useState<SegmentItem[]>([]);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [selectedSegment, setSelectedSegment] = useState<{ id: string; name: string } | null>(null);
  const [orchestrating, setOrchestrating] = useState(false);
  const [orchestrateMsg, setOrchestrateMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  async function loadAll() {
    try {
      const [segs, incs] = await Promise.all([api.getSegments(), api.getIncidents()]);
      setSegments(segs);
      setIncidents(incs);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      setLastUpdated(new Date());
    }
  }

  useEffect(() => {
    loadAll();
    timerRef.current = window.setInterval(async () => {
      try {
        await api.orchestrate();
      } catch {
        // pipeline error is non-fatal for the refresh cycle
      }
      loadAll();
    }, REFRESH_MS);
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

  async function handleOrchestrate() {
    setOrchestrating(true);
    setOrchestrateMsg(null);
    try {
      await api.orchestrate();
      setOrchestrateMsg("Pipeline cycle complete.");
      await loadAll();
    } catch (e) {
      setOrchestrateMsg(`Pipeline error: ${(e as Error).message}`);
    } finally {
      setOrchestrating(false);
    }
  }

  const activeIncidentIds = new Set(incidents.map((i) => i.segment_id));

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/20 text-sky-400">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
              </svg>
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">TrafficPulse</h1>
              <p className="text-xs text-slate-500">Agentic congestion & incident early-warning</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {lastUpdated && (
              <span className="hidden text-xs text-slate-500 sm:inline">
                Updated {lastUpdated.toLocaleTimeString()} · auto-refresh 30s
              </span>
            )}
            <button
              onClick={handleOrchestrate}
              disabled={orchestrating}
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-sky-500/20 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {orchestrating ? "Running…" : "Run pipeline"}
            </button>
          </div>
        </div>
      </header>

      {/* Incident banner */}
      {incidents.length > 0 && (
        <div className="border-b border-red-900/40 bg-red-950/40">
          <div className="mx-auto max-w-7xl px-6 py-2">
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="shrink-0 rounded-full bg-red-500/20 px-2.5 py-0.5 text-xs font-semibold text-red-300">
                ACTIVE INCIDENTS
              </span>
              {incidents.slice(0, 6).map((inc) => (
                <span
                  key={inc.id}
                  className="shrink-0 rounded-md bg-slate-800/80 px-2.5 py-1 text-xs text-slate-200"
                >
                  <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${inc.severity === "high" ? "bg-red-500" : inc.severity === "medium" ? "bg-orange-500" : "bg-amber-500"}`} />
                  {inc.road_segments?.name ?? inc.segment_id.slice(0, 8)} · {inc.severity}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-6 py-8">
        {orchestrateMsg && (
          <div className="mb-6 rounded-lg border border-slate-700 bg-slate-800/50 px-4 py-2 text-sm text-slate-300">
            {orchestrateMsg}
          </div>
        )}
        {error && (
          <div className="mb-6 rounded-lg border border-red-800 bg-red-950/50 px-4 py-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Segments grid */}
          <div className="lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Road segments</h2>
              <span className="text-sm text-slate-500">{segments.length} monitored</span>
            </div>

            {loading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-800/50" />
                ))}
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {segments.map((s) => {
                  const score = s.latest_prediction?.predicted_congestion ?? null;
                  const color = congestionColor(score);
                  const hasIncident = activeIncidentIds.has(s.id);
                  return (
                    <button
                      key={s.id}
                      onClick={() => setSelectedSegment({ id: s.id, name: s.name })}
                      className="group relative overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-left transition hover:border-slate-600 hover:bg-slate-800/60"
                    >
                      {/* left color bar */}
                      <div className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: color }} />
                      {hasIncident && (
                        <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
                          INCIDENT
                        </span>
                      )}
                      <div className="pl-2">
                        <h3 className="font-semibold text-white">{s.name}</h3>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className="text-2xl font-bold" style={{ color }}>
                            {score != null ? `${score.toFixed(0)}%` : "—"}
                          </span>
                          <span className="text-xs text-slate-400">{congestionLabel(score)}</span>
                        </div>
                        <div className="mt-2 flex gap-4 text-xs text-slate-500">
                          <span>
                            Speed: {s.latest_reading ? `${s.latest_reading.speed.toFixed(0)} km/h` : "—"}
                          </span>
                          <span>
                            Vol: {s.latest_reading ? `${s.latest_reading.volume.toFixed(0)}/min` : "—"}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Incident feed */}
          <div>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Incident feed</h2>
              <span className="text-sm text-slate-500">{incidents.length} active</span>
            </div>
            {incidents.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-400">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </div>
                <p className="text-sm text-slate-400">No active incidents. All segments within normal range.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {incidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/60 p-4"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{inc.road_segments?.name ?? "Unknown segment"}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                          inc.severity === "high"
                            ? "bg-red-500/20 text-red-300"
                            : inc.severity === "medium"
                            ? "bg-orange-500/20 text-orange-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`
                      >
                        {inc.severity}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Detected {new Date(inc.timestamp).toLocaleTimeString()}
                    </p>
                    <button
                      onClick={() =>
                        inc.road_segments?.name &&
                        setSelectedSegment({ id: inc.segment_id, name: inc.road_segments.name })
                      }
                      className="mt-2 text-xs font-medium text-sky-400 hover:text-sky-300"
                    >
                      View prediction →
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Legend */}
            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <h3 className="mb-3 text-sm font-semibold text-slate-300">Congestion scale</h3>
              <div className="space-y-2">
                {[
                  { label: "Free flow", color: "#10b981", range: "0–30%" },
                  { label: "Moderate", color: "#f59e0b", range: "30–55%" },
                  { label: "Heavy", color: "#f97316", range: "55–75%" },
                  { label: "Gridlock", color: "#ef4444", range: "75–100%" },
                ].map((l) => (
                  <div key={l.label} className="flex items-center gap-3 text-xs">
                    <span className="h-3 w-3 rounded-full" style={{ backgroundColor: l.color }} />
                    <span className="text-slate-300">{l.label}</span>
                    <span className="ml-auto text-slate-500">{l.range}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </main>

      {selectedSegment && (
        <PredictionChart
          segmentId={selectedSegment.id}
          segmentName={selectedSegment.name}
          onClose={() => setSelectedSegment(null)}
        />
      )}
    </div>
  );
}
