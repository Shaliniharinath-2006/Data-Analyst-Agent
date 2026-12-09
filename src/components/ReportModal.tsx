import { Download, FileText, X } from 'lucide-react';
import type { DatasetProfile, ExecutiveReport } from '../shared/types';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  profile: DatasetProfile;
  report: ExecutiveReport | null;
  loading: boolean;
  error: string | null;
  onRegenerate: () => void;
}

function buildMarkdownReport(profile: DatasetProfile, report: ExecutiveReport): string {
  return [
    `# ${report.headline}`,
    '',
    `**Dataset:** ${profile.name}  `,
    `**Dimensions:** ${profile.rowCount.toLocaleString()} rows × ${profile.columnCount} columns · ${profile.quality.completenessPct}% completeness  `,
    `**Generated:** ${new Date(report.generatedAt).toLocaleString()}`,
    '',
    '## Executive Summary',
    report.executiveSummary,
    '',
    '## Data Quality Assessment',
    report.dataQualityAssessment,
    '',
    '## Key Statistical Findings',
    ...report.keyStatisticalFindings.map((f) => `- ${f}`),
    '',
    '## Trend & Correlation Insights',
    ...report.trendAndCorrelationInsights.map((f) => `- ${f}`),
    '',
    '## Anomaly Highlights',
    ...report.anomalyHighlights.map((f) => `- ${f}`),
    '',
    '## Recommended Actions',
    ...report.recommendedActions.map((f) => `- ${f}`),
  ].join('\n');
}

export function ReportModal({
  open,
  onClose,
  profile,
  report,
  loading,
  error,
  onRegenerate,
}: ReportModalProps) {
  if (!open) return null;

  function handleDownload() {
    if (!report) return;
    const md = buildMarkdownReport(profile, report);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_analysis_report.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-blue-600" />
            <div>
              <h2 id="report-modal-title" className="text-base font-semibold text-slate-900">
                Automated Executive Report
              </h2>
              <p className="text-xs text-slate-500">
                {profile.name} · Grounded in verified statistical calculations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close report dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          {loading ? (
            <div className="space-y-3 py-8">
              <div className="flex items-center gap-2.5 text-sm font-medium text-slate-900">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                Drafting executive narrative from verified dataset metrics…
              </div>
              <div className="h-3 w-4/5 rounded bg-slate-100" />
              <div className="h-3 w-3/4 rounded bg-slate-100" />
              <div className="h-3 w-2/3 rounded bg-slate-100" />
            </div>
          ) : error ? (
            <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <p>{error}</p>
              <button
                type="button"
                onClick={onRegenerate}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
              >
                Retry Report Generation
              </button>
            </div>
          ) : report ? (
            <div className="space-y-6 text-sm text-slate-700">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">{report.headline}</h3>
                <p className="mt-2 whitespace-pre-line leading-relaxed">{report.executiveSummary}</p>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <h4 className="text-xs font-semibold text-slate-500">Data Quality Assessment</h4>
                <p className="mt-1.5 leading-relaxed">{report.dataQualityAssessment}</p>
              </div>

              <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-4 md:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Key Statistical Findings</h4>
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed">
                    {report.keyStatisticalFindings.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Trends & Correlations</h4>
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed">
                    {report.trendAndCorrelationInsights.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-4 md:grid-cols-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Anomaly Highlights</h4>
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed">
                    {report.anomalyHighlights.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-red-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-slate-500">Recommended Next Steps</h4>
                  <ul className="mt-2 space-y-2 text-xs leading-relaxed">
                    {report.recommendedActions.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-700" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={onRegenerate}
            disabled={loading}
            className="text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 disabled:opacity-50"
          >
            Refresh Report
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleDownload}
              disabled={!report || loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Markdown
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
