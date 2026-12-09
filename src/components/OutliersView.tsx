import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { ChartSpec, DatasetProfile, OutlierAnalysis } from '../shared/types';
import { DynamicChart } from './DynamicChart';

interface OutliersViewProps {
  profile: DatasetProfile;
  onAskAgent: (question: string) => void;
}

export function OutliersView({ profile, onAskAgent }: OutliersViewProps) {
  const numericCols = profile.columns.filter((c) => c.type === 'numeric');
  const defaultCol =
    [...profile.outlierSummaries].sort((a, b) => b.combinedCount - a.combinedCount)[0]?.column ??
    numericCols[0]?.name ??
    '';

  const [selectedCol, setSelectedCol] = useState<string>(defaultCol);
  const [zThreshold, setZThreshold] = useState<number>(2.8);
  const [iqrMultiplier, setIqrMultiplier] = useState<number>(1.5);
  const [analysis, setAnalysis] = useState<OutlierAnalysis | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const best =
      [...profile.outlierSummaries].sort((a, b) => b.combinedCount - a.combinedCount)[0]?.column ??
      numericCols[0]?.name ??
      '';
    setSelectedCol(best);
  }, [profile.id]);

  useEffect(() => {
    if (!selectedCol) return;
    let cancelled = false;
    setLoading(true);
    fetch(
      `/api/datasets/${encodeURIComponent(profile.id)}/outliers?column=${encodeURIComponent(
        selectedCol
      )}&zThreshold=${zThreshold}&iqrMultiplier=${iqrMultiplier}`
    )
      .then((r) => r.json())
      .then((data: { analysis?: OutlierAnalysis }) => {
        if (!cancelled) setAnalysis(data.analysis ?? null);
      })
      .catch(() => {
        if (!cancelled) setAnalysis(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id, selectedCol, zThreshold, iqrMultiplier]);

  const chartSpec: ChartSpec | null = analysis
    ? {
        chartType: 'scatter',
        title: `Outlier Distribution — ${analysis.column}`,
        subtitle: `Red points exceed Tukey ${iqrMultiplier}× IQR [${analysis.lowerFence}, ${analysis.upperFence}] or |z| ≥ ${zThreshold}`,
        xKey: 'index',
        xLabel: 'Row Index',
        yLabel: analysis.column,
        series: [{ key: 'value', label: analysis.column, color: '#2563EB', kind: 'scatter' }],
        data: analysis.scatterSeries.map((pt) => ({
          index: pt.index,
          value: pt.value,
          label: `${pt.label} (z = ${pt.zScore})`,
          isOutlier: pt.isOutlier,
        })),
        referenceLines: [
          { y: analysis.upperFence, label: `Upper Fence (${analysis.upperFence})`, color: '#DC2626' },
          ...(analysis.lowerFence > analysis.min
            ? [{ y: analysis.lowerFence, label: `Lower Fence (${analysis.lowerFence})`, color: '#D97706' }]
            : []),
        ],
      }
    : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="outlier-col-select" className="block text-[11px] font-medium text-slate-500">
              Target column
            </label>
            <select
              id="outlier-col-select"
              value={selectedCol}
              onChange={(e) => setSelectedCol(e.target.value)}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              {profile.outlierSummaries.map((s) => (
                <option key={s.column} value={s.column}>
                  {s.column} ({s.combinedCount} flagged)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="iqr-select" className="block text-[11px] font-medium text-slate-500">
              IQR Fence
            </label>
            <select
              id="iqr-select"
              value={iqrMultiplier}
              onChange={(e) => setIqrMultiplier(Number(e.target.value))}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value={1.5}>1.5× IQR (Standard)</option>
              <option value={2.0}>2.0× IQR (Moderate)</option>
              <option value={3.0}>3.0× IQR (Extreme only)</option>
            </select>
          </div>

          <div>
            <label htmlFor="z-select" className="block text-[11px] font-medium text-slate-500">
              Z-Score Cutoff
            </label>
            <select
              id="z-select"
              value={zThreshold}
              onChange={(e) => setZThreshold(Number(e.target.value))}
              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value={2.5}>|z| ≥ 2.5</option>
              <option value={2.8}>|z| ≥ 2.8</option>
              <option value={3.0}>|z| ≥ 3.0</option>
              <option value={3.5}>|z| ≥ 3.5</option>
            </select>
          </div>
        </div>

        {selectedCol && (
          <button
            type="button"
            onClick={() => onAskAgent(`Are there any unusual ${selectedCol} values and what explains them?`)}
            className="rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-medium text-blue-700 whitespace-nowrap transition-colors hover:bg-blue-100/70"
          >
            Investigate with Analyst Agent
          </button>
        )}
      </div>

      {/* Metrics Strip */}
      {analysis && (
        <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-5 sm:grid-cols-4">
          <div>
            <p className="text-xs text-slate-500">Flagged anomalies</p>
            <p
              className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                analysis.combinedOutlierCount > 0 ? 'text-red-600' : 'text-emerald-600'
              }`}
            >
              {analysis.combinedOutlierCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {analysis.outlierPct}% of {analysis.totalValid.toLocaleString()} rows
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Tukey IQR fences</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              [{analysis.lowerFence}, {analysis.upperFence}]
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {analysis.iqrOutlierCount} outside IQR bounds
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Z-Score anomalies</p>
            <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
              {analysis.zScoreOutlierCount}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Mean {analysis.mean} · σ = {analysis.stdDev}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Observed range</p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
              {analysis.min} – {analysis.max}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">Median {analysis.median}</p>
          </div>
        </div>
      )}

      {/* Scatter Plot */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        {loading ? (
          <div className="h-72 animate-pulse rounded-lg bg-slate-100" />
        ) : chartSpec ? (
          <DynamicChart spec={chartSpec} height={310} />
        ) : (
          <p className="py-12 text-center text-sm text-slate-500">
            Select a numeric column to run outlier detection.
          </p>
        )}
      </section>

      {/* Flagged Records Table */}
      {analysis && (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-900">Flagged Outlier Records</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              Sorted by |Z-Score| descending
            </span>
          </div>

          {analysis.outliers.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No anomalies found in {analysis.column} at the current threshold settings.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="px-5 py-2.5 font-medium">Row #</th>
                    <th className="px-4 py-2.5 font-medium">Record Context</th>
                    <th className="px-4 py-2.5 text-right font-medium">{analysis.column}</th>
                    <th className="px-4 py-2.5 text-right font-medium">Z-Score</th>
                    <th className="px-4 py-2.5 font-medium">Flagged By</th>
                    <th className="px-5 py-2.5 font-medium">Direction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.outliers.map((o) => (
                    <tr key={`${o.rowIndex}-${o.value}`} className="hover:bg-slate-50/80">
                      <td className="px-5 py-2.5 font-mono text-slate-600">{o.rowIndex}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{o.contextLabel}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-red-700">
                        {o.value}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-800">
                        {o.zScore > 0 ? `+${o.zScore}` : o.zScore}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{o.method}</td>
                      <td className="px-5 py-2.5">
                        <span className="inline-flex items-center gap-1 font-medium text-red-700">
                          <AlertCircle className="h-3.5 w-3.5" />
                          {o.direction} anomaly
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
