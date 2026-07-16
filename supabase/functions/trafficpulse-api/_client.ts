import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// Shared Supabase client (service role so the orchestrator can write to all tables).
// The service role key bypasses RLS; this is a backend-only edge function.
const url = Deno.env.get("SUPABASE_URL") ?? "";
const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

export const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

export type Segment = {
  id: string;
  name: string;
  lat: number;
  lng: number;
};

export type Reading = {
  segment_id: string;
  timestamp: string;
  speed: number;
  volume: number;
};

export type Prediction = {
  segment_id: string;
  timestamp: string;
  predicted_congestion: number;
  confidence_low: number;
  confidence_high: number;
};

export type Incident = {
  segment_id: string;
  timestamp: string;
  severity: "low" | "medium" | "high";
  status: "active" | "resolved";
};
