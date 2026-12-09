import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import {
  analyzeTrend,
  buildDatasetProfile,
  cleanDatasetRows,
  computeHistogram,
  computePairCorrelation,
  detectOutliersForColumn,
  normalizeRawRows,
} from './src/shared/analyticsEngine.ts';
import { getSampleDatasets } from './src/shared/sampleDatasets.ts';
import type { DataRow, DatasetProfile } from './src/shared/types.ts';
import { generateExecutiveReport, runAnalystAgent } from './server/agentEngine.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_ROWS = 50000;
const MAX_STORED_DATASETS = 25;

interface StoredDataset {
  id: string;
  name: string;
  description?: string;
  source: 'upload' | 'sample';
  headers: string[];
  rows: DataRow[];
  cleaningHistory: string[];
  profile: DatasetProfile;
  lastAccessed: number;
}

const datasetStore = new Map<string, StoredDataset>();

function seedSampleDatasets(): void {
  const samples = getSampleDatasets();
  for (const sample of samples) {
    const { headers, rows } = normalizeRawRows(sample.rows);
    const profile = buildDatasetProfile(
      sample.id,
      sample.name,
      rows,
      headers,
      'sample',
      sample.description
    );
    datasetStore.set(sample.id, {
      id: sample.id,
      name: sample.name,
      description: sample.description,
      source: 'sample',
      headers,
      rows,
      cleaningHistory: [],
      profile,
      lastAccessed: Date.now(),
    });
  }
}

function evictIfNeeded(): void {
  const uploaded = Array.from(datasetStore.values())
    .filter((d) => d.source === 'upload')
    .sort((a, b) => a.lastAccessed - b.lastAccessed);
  while (uploaded.length > MAX_STORED_DATASETS) {
    const oldest = uploaded.shift();
    if (oldest) datasetStore.delete(oldest.id);
  }
}

function getDatasetOrNull(id: string): StoredDataset | null {
  const found = datasetStore.get(id);
  if (!found) return null;
  found.lastAccessed = Date.now();
  return found;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('GEMINI_API_KEY')) {
    return {
      status: 400,
      message: 'Please check your Gemini API key in Settings > Secrets and try again.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'API rate limit reached. Please wait a moment or check your quota in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected error occurred while running the analysis.',
  };
}

async function startServer(): Promise<void> {
  seedSampleDatasets();

  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // List available datasets (samples + active session uploads)
  app.get('/api/datasets', (_req, res) => {
    const list = Array.from(datasetStore.values()).map((d) => ({
      id: d.id,
      name: d.name,
      description: d.description,
      source: d.source,
      rowCount: d.profile.rowCount,
      columnCount: d.profile.columnCount,
      completenessPct: d.profile.quality.completenessPct,
      uploadedAt: d.profile.uploadedAt,
    }));
    res.json({ datasets: list });
  });

  // Get full profile for a dataset
  app.get('/api/datasets/:id', (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    res.json({ profile: dataset.profile });
  });

  // Upload parsed CSV / Excel dataset rows
  app.post('/api/datasets', (req, res) => {
    const body = req.body as {
      name?: unknown;
      rows?: unknown;
      description?: unknown;
    };

    if (typeof body.name !== 'string' || body.name.trim() === '') {
      res.status(400).json({ error: 'Dataset name is required.' });
      return;
    }
    if (!Array.isArray(body.rows) || body.rows.length === 0) {
      res.status(400).json({ error: 'Uploaded file must contain at least one data row.' });
      return;
    }
    if (body.rows.length > MAX_UPLOAD_ROWS) {
      res.status(400).json({
        error: `Dataset exceeds the ${MAX_UPLOAD_ROWS.toLocaleString()}-row limit. Please upload a smaller slice.`,
      });
      return;
    }

    const cleanName = body.name.trim().slice(0, 120);
    const { headers, rows } = normalizeRawRows(body.rows as Array<Record<string, unknown>>);
    if (headers.length === 0 || rows.length === 0) {
      res.status(400).json({ error: 'Could not extract valid columns and rows from the uploaded file.' });
      return;
    }

    const id = `ds-${crypto.randomUUID()}`;
    const description =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 300)
        : `Uploaded dataset with ${rows.length.toLocaleString()} rows and ${headers.length} columns.`;

    const profile = buildDatasetProfile(id, cleanName, rows, headers, 'upload', description);

    datasetStore.set(id, {
      id,
      name: cleanName,
      description,
      source: 'upload',
      headers,
      rows,
      cleaningHistory: [],
      profile,
      lastAccessed: Date.now(),
    });
    evictIfNeeded();

    res.status(201).json({ profile });
  });

  // Apply deterministic preprocessing & cleaning to a dataset
  app.post('/api/datasets/:id/clean', (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }

    const opts = (req.body ?? {}) as {
      dropDuplicates?: boolean;
      fillNumericWithMedian?: boolean;
      fillCategoricalUnknown?: boolean;
    };

    const { rows: cleanedRows, actionsApplied } = cleanDatasetRows(dataset.rows, dataset.headers, {
      dropDuplicates: Boolean(opts.dropDuplicates),
      fillNumericWithMedian: Boolean(opts.fillNumericWithMedian),
      fillCategoricalUnknown: Boolean(opts.fillCategoricalUnknown),
    });

    if (actionsApplied.length > 0) {
      dataset.rows = cleanedRows;
      dataset.cleaningHistory = [...dataset.cleaningHistory, ...actionsApplied];
      dataset.profile = buildDatasetProfile(
        dataset.id,
        dataset.name,
        dataset.rows,
        dataset.headers,
        dataset.source,
        dataset.description,
        dataset.cleaningHistory
      );
    }

    res.json({ profile: dataset.profile, actionsApplied });
  });

  // Column histogram & stats detail
  app.get('/api/datasets/:id/distribution', (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const column = String(req.query.column ?? '');
    if (!dataset.headers.includes(column)) {
      res.status(400).json({ error: 'Invalid column name.' });
      return;
    }
    const bins = Math.min(20, Math.max(4, Number(req.query.bins ?? 12) || 12));
    const histogram = computeHistogram(dataset.rows, column, bins);
    res.json({ column, histogram });
  });

  // Pairwise correlation + scatter points
  app.get('/api/datasets/:id/correlation', (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const colA = String(req.query.colA ?? '');
    const colB = String(req.query.colB ?? '');
    if (!dataset.headers.includes(colA) || !dataset.headers.includes(colB)) {
      res.status(400).json({ error: 'Invalid column pair requested.' });
      return;
    }
    const result = computePairCorrelation(dataset.rows, colA, colB);
    res.json(result);
  });

  // Outlier analysis for a specific column
  app.get('/api/datasets/:id/outliers', (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const column = String(req.query.column ?? '');
    if (!dataset.headers.includes(column)) {
      res.status(400).json({ error: 'Invalid column name.' });
      return;
    }
    const zThreshold = Math.min(5, Math.max(1.5, Number(req.query.zThreshold ?? 2.8) || 2.8));
    const iqrMultiplier = Math.min(3, Math.max(1, Number(req.query.iqrMultiplier ?? 1.5) || 1.5));
    const analysis = detectOutliersForColumn(dataset.rows, column, zThreshold, iqrMultiplier);
    res.json({ analysis });
  });

  // Trend analysis for a date column + metric column
  app.get('/api/datasets/:id/trend', (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    const dateColumn = String(req.query.dateColumn ?? '');
    const metricColumn = String(req.query.metricColumn ?? '');
    if (!dataset.headers.includes(dateColumn) || !dataset.headers.includes(metricColumn)) {
      res.status(400).json({ error: 'Invalid date or metric column.' });
      return;
    }
    const aggRaw = String(req.query.aggregation ?? 'mean');
    const aggregation = (['mean', 'sum', 'median', 'count'].includes(aggRaw) ? aggRaw : 'mean') as
      | 'mean'
      | 'sum'
      | 'median'
      | 'count';
    const granRaw = String(req.query.granularity ?? '');
    const granularity = (['day', 'week', 'month'].includes(granRaw) ? granRaw : undefined) as
      | 'day'
      | 'week'
      | 'month'
      | undefined;

    const filterCol = typeof req.query.filterColumn === 'string' && dataset.headers.includes(req.query.filterColumn)
      ? req.query.filterColumn
      : undefined;
    const filterVal = typeof req.query.filterValue === 'string' && req.query.filterValue !== ''
      ? req.query.filterValue
      : undefined;

    const trend = analyzeTrend(
      dataset.rows,
      dateColumn,
      metricColumn,
      aggregation,
      granularity,
      filterCol,
      filterVal
    );
    res.json({ trend });
  });

  // Natural-language Data Analyst Agent endpoint
  app.post('/api/agent/ask', async (req, res) => {
    const body = req.body as {
      datasetId?: unknown;
      question?: unknown;
      history?: unknown;
    };

    if (typeof body.datasetId !== 'string') {
      res.status(400).json({ error: 'datasetId is required.' });
      return;
    }
    if (typeof body.question !== 'string' || body.question.trim() === '') {
      res.status(400).json({ error: 'Please enter a question to analyze.' });
      return;
    }

    const dataset = getDatasetOrNull(body.datasetId);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset session expired or not found. Please re-select or re-upload.' });
      return;
    }

    const safeHistory: Array<{ role: 'user' | 'assistant'; text: string }> = Array.isArray(body.history)
      ? body.history
          .filter(
            (h): h is { role: 'user' | 'assistant'; text: string } =>
              Boolean(h) &&
              typeof h === 'object' &&
              ((h as { role?: unknown }).role === 'user' || (h as { role?: unknown }).role === 'assistant') &&
              typeof (h as { text?: unknown }).text === 'string'
          )
          .slice(-6)
      : [];

    try {
      const result = await runAnalystAgent(
        body.question.trim().slice(0, 1000),
        dataset.rows,
        dataset.profile,
        safeHistory
      );
      res.json({ response: result });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Automated AI Executive Report grounded in verified computations
  app.post('/api/datasets/:id/report', async (req, res) => {
    const dataset = getDatasetOrNull(req.params.id);
    if (!dataset) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    try {
      const report = await generateExecutiveReport(dataset.profile);
      res.json({ report });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Vite middleware in dev; static dist serving in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kestrel Data Analyst server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
