import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  GitBranch,
  RotateCcw,
  Send,
  Table2,
  User,
} from 'lucide-react';
import type { AgentResponse, DatasetProfile } from '../shared/types';
import { DynamicChart } from './DynamicChart';

interface AnalystViewProps {
  profile: DatasetProfile;
  responses: AgentResponse[];
  loading: boolean;
  pendingQuestion: string | null;
  error: string | null;
  onAskQuestion: (question: string) => Promise<void>;
  onClearChat: () => void;
  compact?: boolean;
}

type InspectorTab = 'none' | 'table' | 'pipeline' | 'python';

function AssistantMessage({
  item,
  onSelectFollowUp,
  disabled,
  compact,
}: {
  item: AgentResponse;
  onSelectFollowUp: (q: string) => void;
  disabled: boolean;
  compact?: boolean;
}) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('none');
  const [copied, setCopied] = useState(false);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(item.pythonCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  const paragraphs = item.answer
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="flex items-start gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600">
        <Bot className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 text-xs">
          <span className="font-semibold text-slate-900">Kestrel Analyst</span>
          <div className="flex items-center gap-2 text-slate-500 tabular-nums">
            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Verified
            </span>
            <span aria-hidden="true">·</span>
            <span>{item.steps.length} steps</span>
          </div>
        </div>

        {/* Natural-language explanation */}
        <div className="mt-3 space-y-2.5 text-sm leading-relaxed text-slate-700">
          {paragraphs.map((p, idx) => (
            <p key={idx}>{p}</p>
          ))}
        </div>

        {/* Key quantitative findings */}
        {item.keyFindings.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold text-slate-500">Key findings</p>
            <ul className={`mt-2 grid grid-cols-1 gap-1.5 ${compact ? '' : 'md:grid-cols-2'}`}>
              {item.keyFindings.map((finding, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 text-xs leading-relaxed text-slate-700 tabular-nums"
                >
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-600" />
                  <span>{finding}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Interactive Chart */}
        {item.chart && (
          <div className="mt-4 border-t border-slate-100 pt-4">
            <DynamicChart spec={item.chart} height={compact ? 220 : 280} />
          </div>
        )}

        {/* Inspector Segmented Controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {item.table && (
              <button
                type="button"
                onClick={() => setActiveTab(activeTab === 'table' ? 'none' : 'table')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                  activeTab === 'table'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'pipeline' ? 'none' : 'pipeline')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'pipeline'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GitBranch className="h-3.5 w-3.5" />
              Trace ({item.steps.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'python' ? 'none' : 'python')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === 'python'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              Python
            </button>
          </div>
        </div>

        {/* Expandable Inspector Content */}
        {activeTab === 'table' && item.table && (
          <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-600">
              {item.table.caption}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-200 bg-white text-slate-500">
                    {item.table.columns.map((col) => (
                      <th key={col} className="px-3.5 py-2 font-medium whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {item.table.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50/80">
                      {item.table!.columns.map((col) => {
                        const val = row[col];
                        const isNum = typeof val === 'number';
                        return (
                          <td
                            key={col}
                            className={`px-3.5 py-2 whitespace-nowrap ${
                              isNum ? 'font-mono text-slate-900' : 'text-slate-700'
                            }`}
                          >
                            {val === null || val === undefined ? '—' : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {activeTab === 'pipeline' && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
            <ol className="space-y-2">
              {item.steps.map((st, idx) => (
                <li key={st.id} className="flex items-start gap-2">
                  <span className="font-mono text-[11px] font-medium text-slate-400">
                    0{idx + 1}.
                  </span>
                  <div>
                    <p className="font-medium text-slate-900">{st.title}</p>
                    <p className="text-slate-600">{st.detail}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="mt-3 border-t border-slate-200 pt-2.5">
              <p className="font-semibold text-slate-700">Validation checks</p>
              <ul className="mt-1.5 space-y-1 text-slate-600">
                {item.validation.checks.map((chk, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                    <span>{chk}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {activeTab === 'python' && (
          <div className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100">
            <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2 text-xs text-slate-400">
              <span className="font-mono">analysis.py</span>
              <button
                type="button"
                onClick={() => void handleCopyCode()}
                className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-slate-200">
              <code>{item.pythonCode}</code>
            </pre>
          </div>
        )}

        {/* Follow-Up Suggestions */}
        {item.followUpQuestions.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {item.followUpQuestions.map((fq, idx) => (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => onSelectFollowUp(fq)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700 disabled:opacity-50"
              >
                <span>{fq}</span>
                <ArrowRight className="h-3 w-3 shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function AnalystView({
  profile,
  responses,
  loading,
  pendingQuestion,
  error,
  onAskQuestion,
  onClearChat,
  compact = false,
}: AnalystViewProps) {
  const [question, setQuestion] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [responses.length, loading, pendingQuestion]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || loading) return;
    setQuestion('');
    await onAskQuestion(trimmed);
  }

  return (
    <div
      className={`mx-auto flex flex-col ${
        compact ? 'h-full' : 'h-[calc(100vh-7.25rem)] max-w-5xl'
      }`}
    >
      {/* Compact Header Strip (Full Page Mode) */}
      {!compact && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
            <span className="font-semibold text-slate-900">{profile.name}</span>
            <span aria-hidden="true">·</span>
            <span>{profile.rowCount.toLocaleString()} rows</span>
            <span aria-hidden="true">·</span>
            <span>{profile.columnCount} columns</span>
            <span aria-hidden="true">·</span>
            <span>{profile.quality.completenessPct}% complete</span>
          </div>

          {responses.length > 0 && (
            <button
              type="button"
              onClick={onClearChat}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Chat
            </button>
          )}
        </div>
      )}

      {/* Scrollable Conversation Thread */}
      <div className="flex-1 space-y-5 overflow-y-auto pr-1 pb-4">
        {/* Opening Welcome Message from Chatbot */}
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900">Kestrel Analyst</span>
              <span className="text-slate-400">Ready</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              I've profiled <strong className="font-semibold text-slate-900">{profile.name}</strong> (
              {profile.rowCount.toLocaleString()} rows across {profile.columnCount} columns,{' '}
              {profile.quality.completenessPct}% complete). Ask me any question in plain English—I'll run
              verified statistical calculations, generate interactive charts, and provide reproducible
              Python code.
            </p>

            <div className="mt-3.5 flex flex-wrap gap-2">
              {profile.suggestedQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => void onAskQuestion(q)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700 disabled:opacity-50"
                >
                  <span>{q}</span>
                  <ArrowRight className="h-3 w-3 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Chronological Conversation Turns */}
        {responses.map((item) => (
          <div key={item.id} className="space-y-4">
            {/* User Bubble */}
            <div className="flex items-start justify-end gap-3">
              <div className="max-w-[82%] rounded-xl bg-blue-600 px-4 py-2.5 text-sm leading-relaxed text-white">
                {item.question}
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700">
                <User className="h-4 w-4" />
              </div>
            </div>

            {/* Analyst Bubble */}
            <AssistantMessage
              item={item}
              onSelectFollowUp={(q) => void onAskQuestion(q)}
              disabled={loading}
              compact={compact}
            />
          </div>
        ))}

        {/* Active Pending User Question + Thinking Bubble */}
        {loading && pendingQuestion && (
          <div className="space-y-4">
            <div className="flex items-start justify-end gap-3">
              <div className="max-w-[82%] rounded-xl bg-blue-600 px-4 py-2.5 text-sm leading-relaxed text-white">
                {pendingQuestion}
              </div>
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700">
                <User className="h-4 w-4" />
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-blue-600">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-2.5 text-xs font-medium text-slate-700">
                  <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  <span>Planning tools, executing calculations, and validating results…</span>
                </div>
                <div className="mt-3 space-y-2">
                  <div className="h-2.5 w-4/5 rounded bg-slate-100" />
                  <div className="h-2.5 w-3/5 rounded bg-slate-100" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Docked Bottom Chat Input Bar */}
      <div className="border-t border-slate-200 bg-slate-50 pt-3">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white p-1.5 focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/15"
        >
          <input
            id={compact ? 'drawer-chat-input' : 'analyst-chat-input'}
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={loading}
            placeholder={`Message Kestrel Analyst about ${profile.name}…`}
            className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={loading || question.trim() === ''}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white whitespace-nowrap transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{loading ? 'Sending…' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
