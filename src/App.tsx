import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Database,
  FileText,
  Menu,
  MessageSquareText,
  ShieldCheck,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import { AnalystView } from './components/AnalystView';
import { ChatDrawer } from './components/ChatDrawer';
import { CorrelationsTrendsView } from './components/CorrelationsTrendsView';
import { DataQualityView } from './components/DataQualityView';
import { OutliersView } from './components/OutliersView';
import { ReportModal } from './components/ReportModal';
import { StatisticsView } from './components/StatisticsView';
import { UploadModal } from './components/UploadModal';
import type { AgentResponse, DatasetProfile, ExecutiveReport } from './shared/types';
import type { ParsedUploadResult } from './utils/fileParser';

type WorkspaceTab = 'analyst' | 'quality' | 'statistics' | 'correlations' | 'outliers';

interface DatasetListItem {
  id: string;
  name: string;
  description?: string;
  source: 'upload' | 'sample';
  rowCount: number;
  columnCount: number;
  completenessPct: number;
  uploadedAt: string;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof MessageSquareText }> = [
  { id: 'analyst', label: 'Analyst Chat', icon: MessageSquareText },
  { id: 'quality', label: 'Data Quality', icon: ShieldCheck },
  { id: 'statistics', label: 'Statistics', icon: BarChart3 },
  { id: 'correlations', label: 'Correlations & Trends', icon: TrendingUp },
  { id: 'outliers', label: 'Outliers', icon: AlertTriangle },
];

export default function App() {
  const [datasets, setDatasets] = useState<DatasetListItem[]>([]);
  const [activeDatasetId, setActiveDatasetId] = useState<string>('');
  const [profile, setProfile] = useState<DatasetProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState<boolean>(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('analyst');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);

  // Per-dataset chronological chat history (oldest first)
  const [responsesByDataset, setResponsesByDataset] = useState<Record<string, AgentResponse[]>>({});
  const [agentLoading, setAgentLoading] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);

  // Cleaning state
  const [cleaning, setCleaning] = useState(false);

  // Executive report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportByDataset, setReportByDataset] = useState<Record<string, ExecutiveReport>>({});
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  async function fetchDatasetList(selectId?: string) {
    const res = await fetch('/api/datasets');
    if (!res.ok) throw new Error('Unable to load datasets from server.');
    const data = (await res.json()) as { datasets: DatasetListItem[] };
    setDatasets(data.datasets);
    const targetId = selectId ?? (data.datasets[0]?.id || '');
    if (targetId) {
      await loadDatasetProfile(targetId);
    }
  }

  async function loadDatasetProfile(id: string) {
    setLoadingProfile(true);
    setBootError(null);
    setAgentError(null);
    try {
      const res = await fetch(`/api/datasets/${encodeURIComponent(id)}`);
      if (!res.ok) throw new Error('Failed to load dataset profile.');
      const data = (await res.json()) as { profile: DatasetProfile };
      setActiveDatasetId(id);
      setProfile(data.profile);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to load dataset.');
    } finally {
      setLoadingProfile(false);
    }
  }

  useEffect(() => {
    void fetchDatasetList().catch((err) => {
      setBootError(err instanceof Error ? err.message : 'Server connection failed.');
      setLoadingProfile(false);
    });
  }, []);

  async function handleUploadComplete(parsed: ParsedUploadResult) {
    const res = await fetch('/api/datasets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: parsed.name,
        rows: parsed.rows,
      }),
    });
    const data = (await res.json()) as { profile?: DatasetProfile; error?: string };
    if (!res.ok || !data.profile) {
      throw new Error(data.error || 'Failed to ingest dataset.');
    }
    setProfile(data.profile);
    setActiveDatasetId(data.profile.id);
    setActiveTab('analyst');
    setAgentError(null);
    await fetchDatasetList(data.profile.id);
  }

  async function handleAskQuestion(question: string, openInDrawer = false) {
    if (!profile) return;
    if (openInDrawer && activeTab !== 'analyst') {
      setChatDrawerOpen(true);
    } else if (!chatDrawerOpen) {
      setActiveTab('analyst');
    }
    setAgentLoading(true);
    setPendingQuestion(question);
    setAgentError(null);

    const prior = responsesByDataset[profile.id] ?? [];
    const history = prior.slice(-3).flatMap((r) => [
      { role: 'user' as const, text: r.question },
      { role: 'assistant' as const, text: r.answer },
    ]);

    try {
      const res = await fetch('/api/agent/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          datasetId: profile.id,
          question,
          history,
        }),
      });
      const data = (await res.json()) as { response?: AgentResponse; error?: string };
      if (!res.ok || !data.response) {
        throw new Error(data.error || 'Analyst agent could not complete the request.');
      }
      setResponsesByDataset((prev) => ({
        ...prev,
        [profile.id]: [...(prev[profile.id] ?? []), data.response!],
      }));
    } catch (err) {
      setAgentError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setAgentLoading(false);
      setPendingQuestion(null);
    }
  }

  function handleClearChat() {
    if (!profile) return;
    setResponsesByDataset((prev) => ({
      ...prev,
      [profile.id]: [],
    }));
    setAgentError(null);
  }

  async function handleCleanDataset(options: {
    dropDuplicates: boolean;
    fillNumericWithMedian: boolean;
    fillCategoricalUnknown: boolean;
  }) {
    if (!profile) return;
    setCleaning(true);
    try {
      const res = await fetch(`/api/datasets/${encodeURIComponent(profile.id)}/clean`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      });
      const data = (await res.json()) as { profile?: DatasetProfile; error?: string };
      if (!res.ok || !data.profile) {
        throw new Error(data.error || 'Failed to clean dataset.');
      }
      setProfile(data.profile);
      setDatasets((prev) =>
        prev.map((d) =>
          d.id === data.profile!.id
            ? {
                ...d,
                rowCount: data.profile!.rowCount,
                completenessPct: data.profile!.quality.completenessPct,
              }
            : d
        )
      );
      setReportByDataset((prev) => {
        const next = { ...prev };
        delete next[profile.id];
        return next;
      });
    } finally {
      setCleaning(false);
    }
  }

  async function handleOpenReport(forceRegenerate = false) {
    if (!profile) return;
    setReportOpen(true);
    if (!forceRegenerate && reportByDataset[profile.id]) {
      return;
    }
    setReportLoading(true);
    setReportError(null);
    try {
      const res = await fetch(`/api/datasets/${encodeURIComponent(profile.id)}/report`, {
        method: 'POST',
      });
      const data = (await res.json()) as { report?: ExecutiveReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Unable to generate executive report.');
      }
      setReportByDataset((prev) => ({
        ...prev,
        [profile.id]: data.report!,
      }));
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setReportLoading(false);
    }
  }

  const activeTabLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Analyst Chat';
  const currentResponses = profile ? responsesByDataset[profile.id] ?? [] : [];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white">
      <div className="flex h-14 items-center justify-between border-b border-slate-200 px-5">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
          Kestrel
        </span>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="space-y-1 px-3 py-4" aria-label="Workspace sections">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                if (item.id === 'analyst') setChatDrawerOpen(false);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex-1 overflow-y-auto border-t border-slate-200 px-3 py-4">
        <div className="flex items-center justify-between px-2 pb-2">
          <span className="text-xs font-semibold text-slate-500">Datasets</span>
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setUploadOpen(true);
            }}
            className="text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            + Upload
          </button>
        </div>

        <ul className="space-y-1">
          {datasets.map((ds) => {
            const isSelected = ds.id === activeDatasetId;
            return (
              <li key={ds.id}>
                <button
                  type="button"
                  onClick={() => {
                    void loadDatasetProfile(ds.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Database
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-blue-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate text-xs font-medium">{ds.name}</span>
                  </div>
                  <p className="mt-1 pl-5.5 text-[11px] text-slate-500 tabular-nums">
                    {ds.rowCount.toLocaleString()} rows · {ds.columnCount} cols · {ds.completenessPct}%
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {profile && (
        <div className="border-t border-slate-200 px-4 py-3 text-[11px] text-slate-500 tabular-nums">
          <p className="truncate font-medium text-slate-700">{profile.name}</p>
          <p className="mt-0.5">
            {profile.source === 'upload' ? 'Uploaded file' : 'Sample dataset'} ·{' '}
            {profile.quality.completenessPct}% complete
          </p>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:fixed lg:inset-y-0 lg:block">
        {sidebarContent}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/35"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[82vw] border-r border-slate-200 bg-white">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500">
              <span className="hidden whitespace-nowrap sm:inline">Workspace</span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                /
              </span>
              <span className="max-w-[180px] truncate font-medium text-slate-800 sm:max-w-[280px]">
                {profile?.name ?? 'Loading…'}
              </span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="font-medium text-slate-900 whitespace-nowrap">{activeTabLabel}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              disabled={!profile}
              onClick={() => void handleOpenReport(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 whitespace-nowrap transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Executive Report</span>
              <span className="sm:hidden">Report</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-700"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload CSV / Excel</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-8 sm:py-6">
          {bootError ? (
            <div className="mx-auto max-w-xl rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
              <p className="font-semibold">Unable to load workspace</p>
              <p className="mt-1 text-xs">{bootError}</p>
            </div>
          ) : loadingProfile || !profile ? (
            <div className="mx-auto max-w-5xl space-y-6">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="h-16 animate-pulse rounded-lg bg-slate-200/70" />
                ))}
              </div>
              <div className="h-44 animate-pulse rounded-xl bg-slate-200/70" />
              <div className="h-64 animate-pulse rounded-xl bg-slate-200/70" />
            </div>
          ) : activeTab === 'analyst' ? (
            <AnalystView
              profile={profile}
              responses={currentResponses}
              loading={agentLoading}
              pendingQuestion={pendingQuestion}
              error={agentError}
              onAskQuestion={(q) => handleAskQuestion(q, false)}
              onClearChat={handleClearChat}
            />
          ) : activeTab === 'quality' ? (
            <DataQualityView
              profile={profile}
              cleaning={cleaning}
              onCleanDataset={handleCleanDataset}
            />
          ) : activeTab === 'statistics' ? (
            <StatisticsView profile={profile} />
          ) : activeTab === 'correlations' ? (
            <CorrelationsTrendsView
              profile={profile}
              onAskAgent={(q) => void handleAskQuestion(q, true)}
            />
          ) : (
            <OutliersView
              profile={profile}
              onAskAgent={(q) => void handleAskQuestion(q, true)}
            />
          )}
        </main>
      </div>

      {/* Persistent Floating Chatbot Launcher on Secondary Tabs */}
      {profile && activeTab !== 'analyst' && !chatDrawerOpen && (
        <button
          type="button"
          onClick={() => setChatDrawerOpen(true)}
          className="fixed right-6 bottom-6 z-30 inline-flex items-center gap-2 rounded-full bg-blue-600 px-4 py-2.5 text-xs font-medium text-white shadow-lg transition-colors hover:bg-blue-700"
        >
          <Bot className="h-4 w-4" />
          <span>Analyst Chat</span>
        </button>
      )}

      {/* Slide-Over Analyst Chatbot Drawer */}
      {profile && (
        <ChatDrawer
          open={chatDrawerOpen}
          onClose={() => setChatDrawerOpen(false)}
          profile={profile}
          responses={currentResponses}
          loading={agentLoading}
          pendingQuestion={pendingQuestion}
          error={agentError}
          onAskQuestion={(q) => handleAskQuestion(q, true)}
          onClearChat={handleClearChat}
        />
      )}

      {/* Modals */}
      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploadComplete={handleUploadComplete}
      />

      {profile && (
        <ReportModal
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          profile={profile}
          report={reportByDataset[profile.id] ?? null}
          loading={reportLoading}
          error={reportError}
          onRegenerate={() => void handleOpenReport(true)}
        />
      )}
    </div>
  );
}
