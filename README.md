# TrafficPulse

Agentic traffic congestion & incident early-warning system. An MVP that ingests segment-level traffic readings, forecasts congestion, detects anomalies, and surfaces everything on a live dashboard.

## Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  Ingestion   │────▶│   Features   │────▶│  Prediction  │────▶│   Anomaly    │
│   agent      │     │    agent     │     │    agent     │     │    agent     │
│ readings ←   │     │ rolling avg  │     │ predictions ←│     │ incidents ←  │
└──────────────┘     └──────────────┘     └──────────────┘     └──────────────┘
                          ▲                                              │
                          └──────────── orchestrator (sequences all) ────┘
```

Each agent is a separate module so the architecture boundary is explicit:

| File | Role |
|------|------|
| `supabase/functions/trafficpulse-api/ingestion.ts` | Pulls/generates raw readings → `readings` |
| `supabase/functions/trafficpulse-api/features.ts` | Aggregates last N readings into rolling averages |
| `supabase/functions/trafficpulse-api/prediction.ts` | Moving-average forecast + confidence band → `predictions` |
| `supabase/functions/trafficpulse-api/anomaly.ts` | Compares current vs baseline, flags incidents → `incidents` |
| `supabase/functions/trafficpulse-api/orchestrator.ts` | Runs the four agents in sequence |
| `supabase/functions/trafficpulse-api/index.ts` | HTTP API + route handler |
| `supabase/functions/trafficpulse-api/_client.ts` | Shared Supabase client + types |

## Database

Four tables in Supabase (Postgres):

- **road_segments** — `id, name, lat, lng` (static list of 12 seeded urban segments)
- **readings** — `segment_id, timestamp, speed, volume` (time-series, one row per segment per cycle)
- **predictions** — `segment_id, timestamp, predicted_congestion, confidence_low, confidence_high`
- **incidents** — `segment_id, timestamp, severity, status`

RLS is enabled on all tables with anon+authenticated CRUD (single-tenant, no auth).

## Data handling

The ingestion agent (`ingestion.ts`) documents and applies three cleaning steps before insert:

1. **NULL handling** — any generated field that is null/NaN is dropped; partial readings never enter the table.
2. **Duplicate removal** — de-dup by `(segment_id, timestamp)` before insert.
3. **Outlier clipping** — speed clipped to `[0, 130]` km/h, volume to `[0, 200]` veh/min.

## API

All routes live in the `trafficpulse-api` edge function:

| Method | Route | Description |
|--------|-------|-------------|
| GET | `/segments` | All segments with latest reading + latest prediction |
| GET | `/predictions/:segmentId` | Latest prediction + confidence band + recent trend (24 pts) |
| GET | `/incidents` | Active incidents |
| POST | `/orchestrate` | Run the agent pipeline once |
| GET | `/docs` | Inline API docs |

## How the pipeline runs

The orchestrator runs on a timer. In production, a scheduler hits `POST /orchestrate` every 30s. Each cycle:

1. **Ingestion** generates a synthetic reading per segment (daily sinusoidal pattern + noise) and writes to `readings`.
2. **Features** reads the last 20 readings per segment and computes rolling averages (in-memory).
3. **Prediction** uses the rolling average speed to derive a congestion score (`100 - speed/freeflow * 100`) with a variance-based confidence band, writes to `predictions`.
4. **Anomaly** compares the latest speed to the rolling average; a drop ≥35% flags an incident (auto-resolves when the segment returns to normal).

The frontend polls `/segments` and `/incidents` every 30s — no websockets.

## Setup

```bash
npm install
npm run dev
```

The Supabase project is pre-provisioned; env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) are in `.env`. The edge function is already deployed. To seed initial data, hit `POST /orchestrate` a few times (the "Run pipeline" button does this).

## Swapping in a real data source

Replace the body of `generateReadings()` in `ingestion.ts` with a `fetch()` call to your traffic API (e.g. HERE, TomTom, or a Kaggle CSV loaded into a static table). Map the response into the same `{ segment_id, speed, volume }` shape — the rest of the pipeline is unchanged.

## Swapping in a real ML model

Replace the body of `predict()` in `prediction.ts` with a call to your model endpoint (LSTM/Prophet). Keep the same output shape `{ segment_id, predicted_congestion, confidence_low, confidence_high }`. No other file needs to change.

## Out of scope (modular for later)

- Real ML model (LSTM/Prophet) — prediction agent is isolated
- User auth / multi-user roles — RLS uses anon role
- WebSocket push — frontend polls on a timer
- Multi-city support — single segment set
- Alert notifications (email/SMS) — anomaly agent writes incidents only.
