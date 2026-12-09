import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Info,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type { DatasetProfile } from '../shared/types';

interface DataQualityViewProps {
  profile: DatasetProfile;
  cleaning: boolean;
  onCleanDataset: (options: {
    dropDuplicates: boolean;
    fillNumericWithMedian: boolean;
    fillCategoricalUnknown: boolean;
  }) => Promise<void>;
}

export function DataQualityView({ profile, cleaning, onCleanDataset }: DataQualityViewProps) {
  const [search, setSearch] = useState('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [dropDuplicates, setDropDuplicates] = useState(profile.quality.duplicateRowCount > 0);
  const [fillNumericWithMedian, setFillNumericWithMedian] = useState(
    profile.columns.some((c) => c.type === 'numeric' && c.missingCount > 0)
  );
  const [fillCategoricalUnknown, setFillCategoricalUnknown] = useState(
    profile.columns.some((c) => c.type === 'categorical' && c.missingCount > 0)
  );

  const hasIssuesToClean =
    profile.quality.duplicateRowCount > 0 || profile.quality.totalMissingCells > 0;

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = profile.previewRows;
    if (q) {
      rows = rows.filter((row) =>
        Object.values(row).some((val) => val !== null && String(val).toLowerCase().includes(q))
      );
    }
    if (sortCol) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        if (av === null && bv === null) return 0;
        if (av === null) return 1;
        if (bv === null) return -1;
        if (typeof av === 'number' && typeof bv === 'number') {
          return sortDir === 'asc' ? av - bv : bv - av;
        }
        return sortDir === 'asc'
          ? String(av).localeCompare(String(bv))
          : String(bv).localeCompare(String(av));
      });
    }
    return rows.slice(0, 60);
  }, [profile.previewRows, search, sortCol, sortDir]);

  function toggleSort(col: string) {
    if (sortCol === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Top KPI Summary Row */}
      <div className="grid grid-cols-2 gap-4 border-b border-slate-200 pb-6 sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-500">Completeness</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {profile.quality.completenessPct}%
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {profile.quality.totalMissingCells.toLocaleString()} missing cells
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Duplicate rows</p>
          <p
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              profile.quality.duplicateRowCount > 0 ? 'text-amber-600' : 'text-emerald-600'
            }`}
          >
            {profile.quality.duplicateRowCount}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {profile.quality.duplicateRowCount > 0 ? 'Action recommended' : 'No duplicates found'}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Detected schema</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {profile.columnCount} cols
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {profile.columns.filter((c) => c.type === 'numeric').length} numeric ·{' '}
            {profile.columns.filter((c) => c.type === 'categorical').length} categorical
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Time coverage</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums">
            {profile.quality.dateSpan ? `${profile.quality.dateSpan.days} days` : 'Static snapshot'}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {profile.quality.dateSpan
              ? `${profile.quality.dateSpan.start} to ${profile.quality.dateSpan.end}`
              : 'No date column detected'}
          </p>
        </div>
      </div>

      {/* Audit Findings & One-Click Preprocessing */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="flex items-baseline justify-between border-b border-slate-200 pb-3">
            <h3 className="text-sm font-semibold text-slate-900">Automated Quality Audit</h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {profile.quality.issues.length} findings
            </span>
          </div>

          {profile.quality.issues.length === 0 ? (
            <div className="mt-5 flex items-start gap-2.5 text-sm text-emerald-700">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-medium">No data quality issues detected</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  All cells are populated, no duplicate rows exist, and every column exhibits healthy variance.
                </p>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {profile.quality.issues.map((issue) => (
                <li key={issue.id} className="py-3.5 first:pt-4 last:pb-1">
                  <div className="flex items-start gap-2.5">
                    {issue.severity === 'critical' || issue.severity === 'warning' ? (
                      <AlertTriangle
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          issue.severity === 'critical' ? 'text-red-600' : 'text-amber-600'
                        }`}
                      />
                    ) : (
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            issue.severity === 'critical'
                              ? 'text-red-700'
                              : issue.severity === 'warning'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {issue.severity === 'critical'
                            ? 'Critical'
                            : issue.severity === 'warning'
                              ? 'Warning'
                              : 'Note'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-slate-900">{issue.message}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">{issue.recommendation}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <SlidersHorizontal className="h-4 w-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-900">Preprocessing & Cleaning</h3>
          </div>

          <div className="mt-4 space-y-3">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={dropDuplicates}
                onChange={(e) => setDropDuplicates(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>
                <strong className="font-medium text-slate-900">Remove exact duplicate rows</strong>
                <span className="block text-slate-500">
                  {profile.quality.duplicateRowCount} duplicate records currently present
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={fillNumericWithMedian}
                onChange={(e) => setFillNumericWithMedian(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>
                <strong className="font-medium text-slate-900">Impute missing numeric values</strong>
                <span className="block text-slate-500">
                  Replaces nulls with each column's robust median value
                </span>
              </span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={fillCategoricalUnknown}
                onChange={(e) => setFillCategoricalUnknown(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>
                <strong className="font-medium text-slate-900">Fill blank categorical cells</strong>
                <span className="block text-slate-500">Assigns "Unknown" to missing text categories</span>
              </span>
            </label>

            <button
              type="button"
              disabled={
                cleaning ||
                !hasIssuesToClean ||
                (!dropDuplicates && !fillNumericWithMedian && !fillCategoricalUnknown)
              }
              onClick={() =>
                void onCleanDataset({
                  dropDuplicates,
                  fillNumericWithMedian,
                  fillCategoricalUnknown,
                })
              }
              className="mt-2 w-full rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cleaning
                ? 'Applying Cleaning Rules…'
                : hasIssuesToClean
                  ? 'Apply Cleaning & Re-Profile'
                  : 'Dataset Already Clean'}
            </button>
          </div>

          {profile.quality.cleaningHistory.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-3.5">
              <p className="text-xs font-semibold text-slate-600">Applied preprocessing log</p>
              <ul className="mt-2 space-y-1.5 text-xs text-emerald-700">
                {profile.quality.cleaningHistory.map((entry, idx) => (
                  <li key={idx} className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{entry}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* Schema Detection Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900">Detected Schema & Column Health</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="px-5 py-2.5 font-medium">Column</th>
                <th className="px-4 py-2.5 font-medium">Detected Type</th>
                <th className="px-4 py-2.5 text-right font-medium">Non-Null</th>
                <th className="px-4 py-2.5 text-right font-medium">Missing</th>
                <th className="px-4 py-2.5 text-right font-medium">Unique</th>
                <th className="px-5 py-2.5 font-medium">Sample Values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profile.columns.map((col) => (
                <tr key={col.name} className="hover:bg-slate-50/80">
                  <td className="px-5 py-2.5 font-medium text-slate-900 whitespace-nowrap">{col.name}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600 capitalize whitespace-nowrap">
                    {col.type}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                    {col.nonNullCount.toLocaleString()}
                  </td>
                  <td
                    className={`px-4 py-2.5 text-right font-mono ${
                      col.missingCount > 0 ? 'font-medium text-amber-700' : 'text-slate-500'
                    }`}
                  >
                    {col.missingCount} ({col.missingPct}%)
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                    {col.uniqueCount.toLocaleString()}
                  </td>
                  <td className="max-w-xs truncate px-5 py-2.5 text-slate-500">
                    {col.sampleValues.join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Data Preview Table */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Data Preview</h3>
            <p className="text-xs text-slate-500 tabular-nums">
              Showing {filteredRows.length} of {profile.previewRows.length} loaded preview rows ({profile.rowCount.toLocaleString()} total in dataset)
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter rows…"
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        </div>

        <div className="max-h-96 overflow-auto">
          <table className="w-full border-collapse text-left text-xs tabular-nums">
            <thead className="sticky top-0 z-10 bg-slate-50">
              <tr className="border-b border-slate-200 text-slate-600">
                {profile.columns.map((col) => (
                  <th key={col.name} className="px-4 py-2.5 font-medium whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort(col.name)}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      <span>{col.name}</span>
                      <ArrowUpDown className="h-3 w-3 text-slate-400" />
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-50/70">
                  {profile.columns.map((col) => {
                    const val = row[col.name];
                    const isNum = col.type === 'numeric';
                    return (
                      <td
                        key={col.name}
                        className={`px-4 py-2 whitespace-nowrap ${
                          val === null
                            ? 'text-amber-600'
                            : isNum
                              ? 'text-right font-mono text-slate-900'
                              : 'text-slate-700'
                        }`}
                      >
                        {val === null ? 'missing' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
