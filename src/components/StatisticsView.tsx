import { useEffect, useState } from 'react';
import type { ChartSpec, DatasetProfile, HistogramBin } from '../shared/types';
import { DynamicChart } from './DynamicChart';

interface StatisticsViewProps {
  profile: DatasetProfile;
}

export function StatisticsView({ profile }: StatisticsViewProps) {
  const numericCols = profile.columns.filter((c) => c.type === 'numeric' && c.numericStats);
  const categoricalCols = profile.columns.filter((c) => c.type === 'categorical' || c.type === 'boolean');

  const [selectedNumCol, setSelectedNumCol] = useState<string>(numericCols[0]?.name ?? '');
  const [selectedCatCol, setSelectedCatCol] = useState<string>(categoricalCols[0]?.name ?? '');
  const [histogram, setHistogram] = useState<HistogramBin[]>([]);
  const [loadingHist, setLoadingHist] = useState(false);

  useEffect(() => {
    if (!numericCols.some((c) => c.name === selectedNumCol)) {
      setSelectedNumCol(numericCols[0]?.name ?? '');
    }
    if (!categoricalCols.some((c) => c.name === selectedCatCol)) {
      setSelectedCatCol(categoricalCols[0]?.name ?? '');
    }
  }, [profile.id]);

  useEffect(() => {
    if (!selectedNumCol) return;
    let cancelled = false;
    setLoadingHist(true);
    fetch(
      `/api/datasets/${encodeURIComponent(profile.id)}/distribution?column=${encodeURIComponent(selectedNumCol)}&bins=12`
    )
      .then((res) => res.json())
      .then((data: { histogram?: HistogramBin[] }) => {
        if (!cancelled) setHistogram(data.histogram ?? []);
      })
      .catch(() => {
        if (!cancelled) setHistogram([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingHist(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id, selectedNumCol]);

  const activeNumProfile = numericCols.find((c) => c.name === selectedNumCol);
  const activeCatProfile = categoricalCols.find((c) => c.name === selectedCatCol);

  const histogramChart: ChartSpec | null =
    activeNumProfile && activeNumProfile.numericStats && histogram.length > 0
      ? {
          chartType: 'bar',
          title: `Frequency Distribution — ${activeNumProfile.name}`,
          subtitle: `Mean ${activeNumProfile.numericStats.mean} · Median ${activeNumProfile.numericStats.median} · IQR ${activeNumProfile.numericStats.iqr} · Skewness ${activeNumProfile.numericStats.skewness}`,
          xKey: 'range',
          xLabel: activeNumProfile.name,
          yLabel: 'Records',
          series: [{ key: 'count', label: 'Records', color: '#2563EB', kind: 'bar' }],
          data: histogram.map((b) => ({ range: b.range, count: b.count, pct: b.pct })),
        }
      : null;

  const categoryChart: ChartSpec | null =
    activeCatProfile && activeCatProfile.topCategories && activeCatProfile.topCategories.length > 0
      ? {
          chartType: 'bar',
          title: `Top Categories — ${activeCatProfile.name}`,
          subtitle: `${activeCatProfile.uniqueCount} unique values across ${activeCatProfile.nonNullCount.toLocaleString()} records`,
          xKey: 'value',
          xLabel: activeCatProfile.name,
          yLabel: 'Records',
          series: [{ key: 'count', label: 'Records', color: '#0F766E', kind: 'bar' }],
          data: activeCatProfile.topCategories.map((c) => ({
            value: c.value,
            count: c.count,
            pct: c.pct,
          })),
        }
      : null;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Numeric Summary Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Descriptive Statistics</h3>
            <p className="text-xs text-slate-500">
              Select any numeric column row below to inspect its frequency distribution and quartiles.
            </p>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {numericCols.length} numeric columns
          </span>
        </div>

        {numericCols.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No numeric columns were detected in this dataset.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs tabular-nums">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="px-5 py-2.5 font-medium">Column</th>
                  <th className="px-3 py-2.5 text-right font-medium">Count</th>
                  <th className="px-3 py-2.5 text-right font-medium">Mean</th>
                  <th className="px-3 py-2.5 text-right font-medium">Std Dev</th>
                  <th className="px-3 py-2.5 text-right font-medium">Min</th>
                  <th className="px-3 py-2.5 text-right font-medium">Q1</th>
                  <th className="px-3 py-2.5 text-right font-medium">Median</th>
                  <th className="px-3 py-2.5 text-right font-medium">Q3</th>
                  <th className="px-3 py-2.5 text-right font-medium">Max</th>
                  <th className="px-5 py-2.5 text-right font-medium">Skew</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {numericCols.map((col) => {
                  const s = col.numericStats!;
                  const isSelected = col.name === selectedNumCol;
                  return (
                    <tr
                      key={col.name}
                      onClick={() => setSelectedNumCol(col.name)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">
                        <span className={isSelected ? 'text-blue-700' : ''}>{col.name}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">
                        {s.count.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-900">
                        {s.mean}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">{s.stdDev}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">{s.min}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">{s.q1}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-900">
                        {s.median}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">{s.q3}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">{s.max}</td>
                      <td className="px-5 py-2.5 text-right font-mono text-slate-600">{s.skewness}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Interactive Distribution & Category Panels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">Numeric Distribution</h3>
            {numericCols.length > 0 && (
              <select
                value={selectedNumCol}
                onChange={(e) => setSelectedNumCol(e.target.value)}
                aria-label="Select numeric column for histogram"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {numericCols.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {loadingHist ? (
            <div className="h-72 animate-pulse rounded-lg bg-slate-100" />
          ) : histogramChart ? (
            <DynamicChart spec={histogramChart} height={290} />
          ) : (
            <p className="py-12 text-center text-xs text-slate-500">
              Select a numeric column to plot its histogram.
            </p>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">Categorical Breakdown</h3>
            {categoricalCols.length > 0 && (
              <select
                value={selectedCatCol}
                onChange={(e) => setSelectedCatCol(e.target.value)}
                aria-label="Select categorical column"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {categoricalCols.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {categoryChart ? (
            <DynamicChart spec={categoryChart} height={290} />
          ) : (
            <p className="py-12 text-center text-xs text-slate-500">
              No categorical columns available in this dataset.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
