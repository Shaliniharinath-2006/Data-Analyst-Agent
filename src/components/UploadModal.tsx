import { useRef, useState } from 'react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { parseDatasetFile } from '../utils/fileParser';
import type { ParsedUploadResult } from '../utils/fileParser';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploadComplete: (parsed: ParsedUploadResult) => Promise<void>;
}

export function UploadModal({ open, onClose, onUploadComplete }: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [parsed, setParsed] = useState<ParsedUploadResult | null>(null);
  const [datasetName, setDatasetName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  async function handleFile(file: File) {
    setError(null);
    try {
      const result = await parseDatasetFile(file);
      setParsed(result);
      setDatasetName(result.name);
    } catch (err) {
      setParsed(null);
      setError(err instanceof Error ? err.message : 'Unable to parse the selected file.');
    }
  }

  async function handleSubmit() {
    if (!parsed) return;
    setSubmitting(true);
    setError(null);
    try {
      await onUploadComplete({
        ...parsed,
        name: datasetName.trim() || parsed.name,
      });
      setParsed(null);
      setDatasetName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  function resetAndClose() {
    if (submitting) return;
    setParsed(null);
    setDatasetName('');
    setError(null);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="upload-modal-title" className="text-base font-semibold text-slate-900">
              Upload CSV or Excel Dataset
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Automatic schema detection, quality audit, and statistical profiling run on ingestion.
            </p>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close upload dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            onClick={() => inputRef.current?.click()}
            className={`cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
              dragging
                ? 'border-blue-600 bg-blue-50/60'
                : 'border-slate-300 bg-slate-50/70 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.tsv,.xlsx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700">
              {parsed ? <FileSpreadsheet className="h-5 w-5 text-blue-600" /> : <Upload className="h-5 w-5" />}
            </div>
            <p className="mt-3 text-sm font-medium text-slate-900">
              {parsed ? 'File parsed — click to replace' : 'Drop a .csv or .xlsx file here, or browse'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Supports UTF-8 CSV, TSV, and Excel workbooks (.xlsx) up to 50,000 rows
            </p>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              {error}
            </div>
          )}

          {parsed && (
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div>
                <label htmlFor="dataset-name-input" className="block text-xs font-medium text-slate-700">
                  Dataset Title
                </label>
                <input
                  id="dataset-name-input"
                  type="text"
                  value={datasetName}
                  onChange={(e) => setDatasetName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  placeholder="Enter a descriptive name"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums">
                <span className="font-medium text-slate-900">
                  {parsed.rows.length.toLocaleString()} rows
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-900">{parsed.headers.length} columns</span>
                <span aria-hidden="true">·</span>
                <span className="truncate text-slate-500">
                  {parsed.headers.slice(0, 6).join(', ')}
                  {parsed.headers.length > 6 ? `, +${parsed.headers.length - 6} more` : ''}
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={resetAndClose}
            disabled={submitting}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!parsed || submitting}
            className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? 'Profiling Dataset…' : 'Load & Analyze'}
          </button>
        </div>
      </div>
    </div>
  );
}
