// orchestrator.ts — Orchestrator
//
// Responsibility: run the agentic pipeline in sequence and return a summary.
//   1. Ingestion agent  -> new readings in `readings`
//   2. Feature agent     -> rolling averages (in-memory)
//   3. Prediction agent  -> forecast rows in `predictions`
//   4. Anomaly agent     -> incident rows in `incidents` (create + auto-resolve)
//
// Each agent is its own module; the orchestrator only sequences them and
// propagates the feature table between prediction and anomaly. It owns no
// business logic itself.

import { runIngestion } from "./ingestion.ts";
import { runFeatures, type SegmentFeatures } from "./features.ts";
import { runPrediction } from "./prediction.ts";
import { runAnomaly } from "./anomaly.ts";

export type OrchestratorResult = {
  ingestion: { inserted: number };
  features: { segments: number };
  prediction: { written: number };
  anomaly: { created: number; resolved: number };
  durationMs: number;
};

export async function runOrchestrator(): Promise<OrchestratorResult> {
  const t0 = Date.now();

  const ingestion = await runIngestion();

  const features: SegmentFeatures[] = await runFeatures();

  const prediction = await runPrediction(features);

  const anomaly = await runAnomaly(features);

  return {
    ingestion,
    features: { segments: features.length },
    prediction,
    anomaly,
    durationMs: Date.now() - t0,
  };
}
