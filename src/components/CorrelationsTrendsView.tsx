import { useEffect, useState } from 'react';
import type { ChartSpec, CorrelationPair, DatasetProfile, TrendAnalysis } from '../shared/types';
import { DynamicChart } from './DynamicChart';

interface CorrelationsTrendsViewProps {
  profile: DatasetProfile;
  onAskAgent: (question: string) => void;
}

function getHeatmapCellColor(r: number, isDiagonal: boolean): string {
  if (isDiagonal) return 'bg-slate-100 text-slate-400';
  const abs = Math.abs(r);
  if (r > 0) {
    if (abs >= 0.75) return 'bg-blue-600 text-white';
    if (abs >= 0.5) return 'bg-blue-500/80 text-white';
    if (abs >= 0.3) return 'bg-blue-100 text-blue-900';
    return 'bg-slate-50 text-slate-700';
  }
  if (abs >= 0.75) return 'bg-amber-600 text-white';
  if (abs >= 0.5) return 'bg-amber-500/80 text-white';
  if (abs >= 0.3) return 'bg-amber-100 text-amber-950';
  return 'bg-slate-50 text-slate-700';
}

export function CorrelationsTrendsView({ profile, onAskAgent }: CorrelationsTrendsViewProps) {
  const numericCols = profile.columns.filter((c) => c.type === 'numeric' && (c.numericStats?.stdDev ?? 0) > 0);
  const dateCols = profile.columns.filter((c) => c.type === 'date');
  const catCols = profile.columns.filter(
    (c) => c.type === 'categorical' && c.uniqueCount >= 2 && c.uniqueCount <= 30
  );

  const topPair = profile.correlations[0];
  const [colA, setColA] = useState<string>(topPair?.colA ?? numericCols[0]?.name ?? '');
  const [colB, setColB] = useState<string>(topPair?.colB ?? numericCols[1]?.name ?? '');
  const [pairDetail, setPairDetail] = useState<{
    pair: CorrelationPair;
    points: Array<{ x: number; y: number; trendY: number; label: string }>;
  } | null>(null);
  const [loadingPair, setLoadingPair] = useState(false);

  // Trend explorer state
  const [trendDateCol, setTrendDateCol] = useState<string>(dateCols[0]?.name ?? '');
  const [trendMetric, setTrendMetric] = useState<string>(numericCols[0]?.name ?? '');
  const [trendAgg, setTrendAgg] = useState<'mean' | 'sum' | 'median'>('mean');
  const [trendGran, setTrendGran] = useState<'month' | 'week' | 'day'>('month');
  const [trendFilterCol, setTrendFilterCol] = useState<string>('');
  const [trendFilterVal, setTrendFilterVal] = useState<string>('');
  const [trendResult, setTrendResult] = useState<TrendAnalysis | null>(profile.defaultTrend);
  const [loadingTrend, setLoadingTrend] = useState(false);

  useEffect(() => {
    const first = profile.correlations[0];
    setColA(first?.colA ?? numericCols[0]?.name ?? '');
    setColB(first?.colB ?? numericCols[1]?.name ?? '');
    setTrendDateCol(dateCols[0]?.name ?? '');
    setTrendMetric(numericCols[0]?.name ?? '');
    setTrendFilterCol('');
    setTrendFilterVal('');
    setTrendResult(profile.defaultTrend);
  }, [profile.id]);

  useEffect(() => {
    if (!colA || !colB || colA === colB) return;
    let cancelled = false;
    setLoadingPair(true);
    fetch(
      `/api/datasets/${encodeURIComponent(profile.id)}/correlation?colA=${encodeURIComponent(colA)}&colB=${encodeURIComponent(colB)}`
    )
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && data.pair) setPairDetail(data);
      })
      .catch(() => {
        if (!cancelled) setPairDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPair(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id, colA, colB]);

  useEffect(() => {
    if (!trendDateCol || !trendMetric) return;
    let cancelled = false;
    setLoadingTrend(true);
    const params = new URLSearchParams({
      dateColumn: trendDateCol,
      metricColumn: trendMetric,
      aggregation: trendAgg,
      granularity: trendGran,
    });
    if (trendFilterCol && trendFilterVal) {
      params.set('filterColumn', trendFilterCol);
      params.set('filterValue', trendFilterVal);
    }
    fetch(`/api/datasets/${encodeURIComponent(profile.id)}/trend?${params.toString()}`)
      .then((r) => r.json())
      .then((data: { trend?: TrendAnalysis | null }) => {
        if (!cancelled) setTrendResult(data.trend ?? null);
      })
      .catch(() => {
        if (!cancelled) setTrendResult(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingTrend(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile.id, trendDateCol, trendMetric, trendAgg, trendGran, trendFilterCol, trendFilterVal]);

  function findPairR(a: string, b: string): number {
    if (a === b) return 1;
    const hit = profile.correlations.find(
      (p) => (p.colA === a && p.colB === b) || (p.colA === b && p.colB === a)
    );
    return hit ? hit.pearsonR : 0;
  }

  const scatterSpec: ChartSpec | null = pairDetail
    ? {
        chartType: 'scatter',
        title: `${pairDetail.pair.colA} vs. ${pairDetail.pair.colB}`,
        subtitle: `Pearson r = ${pairDetail.pair.pearsonR} · R² = ${pairDetail.pair.rSquared} · Spearman ρ = ${pairDetail.pair.spearmanRho} · p = ${pairDetail.pair.pValue < 0.0001 ? '< 0.0001' : pairDetail.pair.pValue}`,
        xKey: 'x',
        xLabel: pairDetail.pair.colA,
        yLabel: pairDetail.pair.colB,
        series: [{ key: 'y', label: pairDetail.pair.colB, color: '#2563EB', kind: 'scatter' }],
        data: pairDetail.points.map((pt) => ({
          x: pt.x,
          y: pt.y,
          label: pt.label,
        })),
      }
    : null;

  const trendChartSpec: ChartSpec | null = trendResult
    ? {
        chartType: 'composed',
        title: `${trendResult.metricColumn} (${trendResult.granularity}ly ${trendResult.aggregation})`,
        subtitle: `${trendResult.direction} trend · ${trendResult.percentChange >= 0 ? '+' : ''}${trendResult.percentChange}% start-to-end · Slope ${trendResult.slopePerPeriod}/period`,
        xKey: 'period',
        xLabel: trendResult.dateColumn,
        yLabel: trendResult.metricColumn,
        series: [
          { key: 'value', label: trendResult.metricColumn, color: '#2563EB', kind: 'line' },
          { key: 'movingAvg', label: '3-Period MA', color: '#0F766E', kind: 'line' },
          { key: 'trendLine', label: 'Linear Trend', color: '#94A3B8', kind: 'line' },
        ],
        data: trendResult.points.map((p) => ({
          period: p.period,
          value: p.value,
          movingAvg: p.movingAvg,
          trendLine: p.trendLine,
        })),
      }
    : null;

  const filterColProfile = catCols.find((c) => c.name === trendFilterCol);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Correlation Section */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Correlation Matrix & Scatter Inspector</h3>
            <p className="text-xs text-slate-500">
              Click any cell in the Pearson correlation matrix to inspect the pairwise scatter plot and regression fit.
            </p>
          </div>
          {pairDetail && (
            <button
              type="button"
              onClick={() =>
                onAskAgent(`Explain the relationship between ${pairDetail.pair.colA} and ${pairDetail.pair.colB}.`)
              }
              className="text-xs font-medium text-blue-600 transition-colors hover:text-blue-700"
            >
              Ask agent to explain this pair →
            </button>
          )}
        </div>

        {numericCols.length < 2 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            At least two numeric columns with non-zero variance are required for correlation analysis.
          </p>
        ) : (
          <div className="mt-5 grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Heatmap Table */}
            <div className="overflow-x-auto xl:col-span-6">
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead>
                  <tr>
                    <th className="p-1.5 text-left font-medium text-slate-400" />
                    {numericCols.slice(0, 8).map((c) => (
                      <th
                        key={c.name}
                        className="max-w-[74px] truncate p-1.5 text-center font-medium text-slate-600"
                        title={c.name}
                      >
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {numericCols.slice(0, 8).map((rowCol) => (
                    <tr key={rowCol.name}>
                      <td
                        className="max-w-[110px] truncate py-1.5 pr-2 font-medium text-slate-700"
                        title={rowCol.name}
                      >
                        {rowCol.name}
                      </td>
                      {numericCols.slice(0, 8).map((colCol) => {
                        const isDiag = rowCol.name === colCol.name;
                        const r = findPairR(rowCol.name, colCol.name);
                        const isActive =
                          !isDiag &&
                          ((colA === rowCol.name && colB === colCol.name) ||
                            (colA === colCol.name && colB === rowCol.name));
                        return (
                          <td key={colCol.name} className="p-0.5">
                            <button
                              type="button"
                              disabled={isDiag}
                              onClick={() => {
                                setColA(rowCol.name);
                                setColB(colCol.name);
                              }}
                              className={`flex h-9 w-full items-center justify-center rounded font-mono text-[11px] font-medium transition-transform ${getHeatmapCellColor(
                                r,
                                isDiag
                              )} ${
                                isActive ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                              } ${isDiag ? 'cursor-default' : 'cursor-pointer hover:opacity-90'}`}
                            >
                              {isDiag ? '1.00' : r.toFixed(2)}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                <span>Blue = positive correlation</span>
                <span>Amber = inverse correlation</span>
              </div>
            </div>

            {/* Scatter Inspector */}
            <div className="border-t border-slate-200 pt-4 xl:col-span-6 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-6">
              {loadingPair ? (
                <div className="h-72 animate-pulse rounded-lg bg-slate-100" />
              ) : scatterSpec && pairDetail ? (
                <div>
                  <DynamicChart spec={scatterSpec} height={270} />
                  <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500">Strength</span>
                      <p className="mt-0.5 font-semibold text-slate-900">
                        {pairDetail.pair.strength} {pairDetail.pair.direction}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Linear Fit</span>
                      <p className="mt-0.5 font-mono text-slate-900">
                        y = {pairDetail.pair.slope}x + {pairDetail.pair.intercept}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Sample Size</span>
                      <p className="mt-0.5 font-mono text-slate-900">
                        n = {pairDetail.pair.sampleSize.toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </section>

      {/* Time-Series Trend Explorer */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Time-Series Trend Explorer</h3>
            <p className="text-xs text-slate-500">
              Track metric evolution with 3-period moving averages and OLS trend trajectories.
            </p>
          </div>

          {dateCols.length > 0 && numericCols.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={trendMetric}
                onChange={(e) => setTrendMetric(e.target.value)}
                aria-label="Trend metric column"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                {numericCols.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={trendAgg}
                onChange={(e) => setTrendAgg(e.target.value as 'mean' | 'sum' | 'median')}
                aria-label="Trend aggregation"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                <option value="mean">Average</option>
                <option value="median">Median</option>
                <option value="sum">Total Sum</option>
              </select>

              <select
                value={trendGran}
                onChange={(e) => setTrendGran(e.target.value as 'month' | 'week' | 'day')}
                aria-label="Trend granularity"
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
              >
                <option value="month">Monthly</option>
                <option value="week">Weekly</option>
                <option value="day">Daily</option>
              </select>

              {catCols.length > 0 && (
                <select
                  value={trendFilterCol}
                  onChange={(e) => {
                    setTrendFilterCol(e.target.value);
                    setTrendFilterVal('');
                  }}
                  aria-label="Filter trend by category column"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">All segments</option>
                  {catCols.map((c) => (
                    <option key={c.name} value={c.name}>
                      Filter: {c.name}
                    </option>
                  ))}
                </select>
              )}

              {filterColProfile && filterColProfile.topCategories && (
                <select
                  value={trendFilterVal}
                  onChange={(e) => setTrendFilterVal(e.target.value)}
                  aria-label="Filter value"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">All {filterColProfile.name}</option>
                  {filterColProfile.topCategories.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.value}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        {dateCols.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No date or timestamp column was detected in this dataset for time-series trending.
          </p>
        ) : loadingTrend ? (
          <div className="mt-5 h-72 animate-pulse rounded-lg bg-slate-100" />
        ) : trendChartSpec && trendResult ? (
          <div className="mt-5">
            <DynamicChart spec={trendChartSpec} height={310} />
            <div className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 text-xs tabular-nums sm:grid-cols-4">
              <div>
                <span className="text-slate-500">Overall direction</span>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {trendResult.direction} ({trendResult.percentChange >= 0 ? '+' : ''}
                  {trendResult.percentChange}%)
                </p>
              </div>
              <div>
                <span className="text-slate-500">Peak period</span>
                <p className="mt-0.5 font-mono font-medium text-slate-900">
                  {trendResult.peakPeriod} · {trendResult.peakValue}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Trough period</span>
                <p className="mt-0.5 font-mono font-medium text-slate-900">
                  {trendResult.troughPeriod} · {trendResult.troughValue}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Period volatility (σ)</span>
                <p className="mt-0.5 font-mono font-medium text-slate-900">
                  {trendResult.volatility}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <p className="py-10 text-center text-xs text-slate-500">
            Insufficient time periods for the selected filter combination.
          </p>
        )}
      </section>
    </div>
  );
}
