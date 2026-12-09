import { Bot, RotateCcw, X } from 'lucide-react';
import type { AgentResponse, DatasetProfile } from '../shared/types';
import { AnalystView } from './AnalystView';

interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  profile: DatasetProfile;
  responses: AgentResponse[];
  loading: boolean;
  pendingQuestion: string | null;
  error: string | null;
  onAskQuestion: (question: string) => Promise<void>;
  onClearChat: () => void;
}

export function ChatDrawer({
  open,
  onClose,
  profile,
  responses,
  loading,
  pendingQuestion,
  error,
  onAskQuestion,
  onClearChat,
}: ChatDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Analyst Chatbot">
      <div className="fixed inset-0 bg-slate-950/30" onClick={onClose} />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-slate-50 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Analyst Chatbot</h2>
              <p className="max-w-[260px] truncate text-xs text-slate-500">{profile.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {responses.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                disabled={loading}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label="Close analyst chat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 p-4">
          <AnalystView
            profile={profile}
            responses={responses}
            loading={loading}
            pendingQuestion={pendingQuestion}
            error={error}
            onAskQuestion={onAskQuestion}
            onClearChat={onClearChat}
            compact
          />
        </div>
      </aside>
    </div>
  );
}
