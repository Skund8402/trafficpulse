import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const FUNCTION_URL = `${supabaseUrl}/functions/v1/trafficpulse-api`;
const HEADERS = {
  Authorization: `Bearer ${supabaseAnonKey}`,
  "Content-Type": "application/json",
};

export type SegmentReading = {
  segment_id: string;
  timestamp: string;
  speed: number;
  volume: number;
};

export type SegmentPrediction = {
  segment_id: string;
  timestamp: string;
  predicted_congestion: number;
  confidence_low: number;
  confidence_high: number;
};

export type SegmentItem = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  latest_reading: SegmentReading | null;
  latest_prediction: SegmentPrediction | null;
};

export type IncidentItem = {
  id: string;
  segment_id: string;
  timestamp: string;
  severity: "low" | "medium" | "high";
  status: "active" | "resolved";
  road_segments: { name: string } | null;
};

export type PredictionTrendPoint = {
  segment_id: string;
  timestamp: string;
  predicted_congestion: number;
  confidence_low: number;
  confidence_high: number;
};

export type PredictionResponse = {
  segment: { id: string; name: string; lat: number; lng: number };
  latest: SegmentPrediction | null;
  trend: PredictionTrendPoint[];
};

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${FUNCTION_URL}${path}`, { headers: HEADERS, ...init });
  if (!res.ok) throw new Error(`API ${path} failed (${res.status})`);
  return (await res.json()) as T;
}

export const api = {
  getSegments: () => apiFetch<SegmentItem[]>("/segments"),
  getIncidents: () => apiFetch<IncidentItem[]>("/incidents"),
  getPrediction: (segmentId: string) =>
    apiFetch<PredictionResponse>(`/predictions/${encodeURIComponent(segmentId)}`),
  orchestrate: () => apiFetch<unknown>("/orchestrate", { method: "POST" }),
};

export function congestionColor(score: number | null | undefined): string {
  if (score == null) return "#64748b"; // slate-500 — no data
  if (score < 30) return "#10b981"; // emerald — free flow
  if (score < 55) return "#f59e0b"; // amber — moderate
  if (score < 75) return "#f97316"; // orange — heavy
  return "#ef4444"; // red — gridlock
}

export function congestionLabel(score: number | null | undefined): string {
  if (score == null) return "No data";
  if (score < 30) return "Free flow";
  if (score < 55) return "Moderate";
  if (score < 75) return "Heavy";
  return "Gridlock";
}
