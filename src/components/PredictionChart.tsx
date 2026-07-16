import { useEffect, useState } from "react";
import { api, type PredictionResponse } from "../lib/api";

type Props = { segmentId: string; segmentName: string; onClose: () => void };

export function PredictionChart({ segmentId, segmentName, onClose }: Props) {
  const [data, setData] = useState<PredictionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .getPrediction(segmentId)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      })
      .catch((e) => !cancelled && setError((e as Error).message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [segmentId]);

  const W = 640;
  const H = 260;
  const PAD = { top: 24, right: 24, bottom: 40, left: 44 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const trend = data?.trend ?? [];
  const hasData = trend.length > 0;

  const xFor = (i: number) => PAD.left + (trend.length <= 1 ? plotW / 2 : (i / (trend.length - 1)) * plotW);
  const yFor = (v: number) => PAD.top + (1 - v / 100) * plotH;

  const linePath = trend.map((p, i) => `${i === 0 ? "M" : "L"}${xFor(i)},${yFor(p.predicted_congestion)}`).join(" ");
  const bandPath =
    trend.length > 0
      ? [
          ...trend.map((p, i) => `${i === 0 ? "M" : "L"}${xFor(i)},${yFor(p.confidence_high)}`),
          ...trend.slice().reverse().map((p, i) => `L${xFor(trend.length - 1 - i)},${yFor(p.confidence_low)}`),
          "Z",
        ].join(" ")
      : "";

  const latest = data?.latest;
  const yTicks = [0, 25, 50, 75, 100];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-700/60 bg-slate-900 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-white">{segmentName}</h2>
            <p className="text-sm text-slate-400">Predicted congestion trend with confidence band</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="px-6 py-5">
          {loading && <p className="py-12 text-center text-slate-400">Loading prediction…</p>}
          {error && <p className="py-12 text-center text-red-400">{error}</p>}
          {!loading && !error && (
            <>
              <div className="mb-4 flex flex-wrap gap-4">
                <Stat label="Predicted" value={latest ? `${latest.predicted_congestion.toFixed(1)}%` : "—"} />
                <Stat label="Confidence" value={latest ? `${latest.confidence_low.toFixed(0)}–${latest.confidence_high.toFixed(0)}%` : "—"} />
                <Stat label="Samples" value={`${trend.length}`} />
              </div>

              {hasData ? (
                <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
                  {/* grid */}
                  {yTicks.map((t) => (
                    <g key={t}>
                      <line x1={PAD.left} x2={W - PAD.right} y1={yFor(t)} y2={yFor(t)} stroke="#1e293b" strokeWidth="1" />
                      <text x={PAD.left - 8} y={yFor(t) + 4} textAnchor="end" fill="#64748b" fontSize="11">
                        {t}
                      </text>
                    </g>
                  ))}
                  {/* confidence band */}
                  <path d={bandPath} fill="#3b82f6" fillOpacity="0.15" stroke="none" />
                  {/* prediction line */}
                  <path d={linePath} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                  {/* points */}
                  {trend.map((p, i) => (
                    <circle key={i} cx={xFor(i)} cy={yFor(p.predicted_congestion)} r="3" fill="#38bdf8" />
                  ))}
                  {/* x labels: first + last timestamp */}
                  {trend.length > 0 && (
                    <>
                      <text x={xFor(0)} y={H - 10} textAnchor="middle" fill="#64748b" fontSize="10">
                        {new Date(trend[0].timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </text>
                      <text x={xFor(trend.length - 1)} y={H - 10} textAnchor="middle" fill="#64748b" fontSize="10">
                        {new Date(trend[trend.length - 1].timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                      </text>
                    </>
                  )}
                </svg>
              ) : (
                <p className="py-12 text-center text-slate-400">No prediction history yet for this segment.</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-slate-800/60 px-4 py-2">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-lg font-semibold text-white">{value}</div>
    </div>
  );
}
