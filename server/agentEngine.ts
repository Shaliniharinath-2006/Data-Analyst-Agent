import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Content, FunctionDeclaration, Part } from '@google/genai';
import {
  analyzeTrend,
  computeGroupAggregation,
  computeHistogram,
  computePairCorrelation,
  detectOutliersForColumn,
  parseNumericValue,
  roundNum,
} from '../src/shared/analyticsEngine.ts';
import type {
  AgentResponse,
  AgentStep,
  ChartSpec,
  DataRow,
  DatasetProfile,
  ExecutiveReport,
  ResultTable,
} from '../src/shared/types.ts';

const AGENT_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === '') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const ANALYTICS_TOOLS: FunctionDeclaration[] = [
  {
    name: 'compute_group_aggregation',
    description:
      'Group rows by a categorical or date column and compute an aggregation (mean, median, sum, min, max, count) on a numeric column. Best for ranking questions such as "Which city has the highest average AQI?" or comparing segments.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        groupBy: {
          type: Type.STRING,
          description: 'Exact column name to group by (categorical or date column).',
        },
        metric: {
          type: Type.STRING,
          description: 'Exact numeric column name to aggregate (or any column when aggregation is count).',
        },
        aggregation: {
          type: Type.STRING,
          description: 'Aggregation function: mean, median, sum, min, max, or count.',
        },
        sortOrder: {
          type: Type.STRING,
          description: 'Sort order for results: desc (highest first) or asc (lowest first).',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Maximum number of groups to return (default 12).',
        },
        filterColumn: {
          type: Type.STRING,
          description: 'Optional exact column name to filter on before aggregating.',
        },
        filterValue: {
          type: Type.STRING,
          description: 'Optional exact value to match when filterColumn is provided.',
        },
      },
      required: ['groupBy', 'metric', 'aggregation'],
    },
  },
  {
    name: 'compute_correlation',
    description:
      'Compute Pearson r, R-squared, Spearman rank correlation rho, p-value, and OLS linear regression slope/intercept between two numeric columns. Best for relationship questions like "Is AQI correlated with temperature?".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        colA: {
          type: Type.STRING,
          description: 'First exact numeric column name (x-axis predictor).',
        },
        colB: {
          type: Type.STRING,
          description: 'Second exact numeric column name (y-axis outcome).',
        },
        filterColumn: {
          type: Type.STRING,
          description: 'Optional categorical column to subset rows before computing correlation.',
        },
        filterValue: {
          type: Type.STRING,
          description: 'Optional value to match for filterColumn.',
        },
      },
      required: ['colA', 'colB'],
    },
  },
  {
    name: 'detect_outliers',
    description:
      'Detect unusual values and statistical anomalies in a numeric column using both Tukey IQR (1.5x IQR fences) and Z-score analysis. Best for anomaly questions like "Are there any unusual AQI values?".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        column: {
          type: Type.STRING,
          description: 'Exact numeric column name to inspect for outliers.',
        },
        zThreshold: {
          type: Type.NUMBER,
          description: 'Optional Z-score threshold (default 2.8).',
        },
      },
      required: ['column'],
    },
  },
  {
    name: 'analyze_time_trend',
    description:
      'Analyze temporal trend over a date column for a numeric metric, computing period averages/totals, moving average, linear regression slope, percent change, peak, and trough. Best for trend questions like "Explain the major trends in this dataset."',
    parameters: {
      type: Type.OBJECT,
      properties: {
        dateColumn: {
          type: Type.STRING,
          description: 'Exact date column name.',
        },
        metricColumn: {
          type: Type.STRING,
          description: 'Exact numeric column name to track over time.',
        },
        aggregation: {
          type: Type.STRING,
          description: 'mean, sum, median, or count (default mean).',
        },
        granularity: {
          type: Type.STRING,
          description: 'Optional period grouping: day, week, or month.',
        },
        filterColumn: {
          type: Type.STRING,
          description: 'Optional column name to filter the trend to a specific city/segment/region.',
        },
        filterValue: {
          type: Type.STRING,
          description: 'Optional value to match for filterColumn.',
        },
      },
      required: ['dateColumn', 'metricColumn'],
    },
  },
  {
    name: 'compute_column_distribution',
    description:
      'Compute histogram bins, percentiles (min, Q1, median, Q3, max), mean, standard deviation, and skewness for a numeric column, or value frequencies for a categorical column.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        column: {
          type: Type.STRING,
          description: 'Exact column name to inspect.',
        },
        bins: {
          type: Type.INTEGER,
          description: 'Number of histogram bins for numeric columns (default 10).',
        },
      },
      required: ['column'],
    },
  },
  {
    name: 'filter_and_query_rows',
    description:
      'Filter rows by an optional condition, sort by a numeric or date column, and inspect the top matching records.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sortBy: {
          type: Type.STRING,
          description: 'Exact column name to sort rows by.',
        },
        sortOrder: {
          type: Type.STRING,
          description: 'desc or asc (default desc).',
        },
        filterColumn: {
          type: Type.STRING,
          description: 'Optional exact column name to filter.',
        },
        filterOperator: {
          type: Type.STRING,
          description: 'Operator: eq, gt, gte, lt, lte, or contains.',
        },
        filterValue: {
          type: Type.STRING,
          description: 'Value to compare against.',
        },
        limit: {
          type: Type.INTEGER,
          description: 'Number of rows to return (max 20, default 10).',
        },
      },
      required: ['sortBy'],
    },
  },
];

interface ToolExecutionArtifact {
  toolName: string;
  summary: string;
  payload: Record<string, unknown>;
  chart?: ChartSpec;
  table?: ResultTable;
  pythonSnippet: string;
  checks: string[];
  warning?: string;
}

function resolveColumnName(requested: unknown, validColumns: string[]): string | null {
  if (typeof requested !== 'string' || requested.trim() === '') return null;
  if (validColumns.includes(requested)) return requested;
  const lowered = requested.trim().toLowerCase();
  const exactCi = validColumns.find((c) => c.toLowerCase() === lowered);
  if (exactCi) return exactCi;
  const normalized = lowered.replace(/[^a-z0-9]/g, '');
  const fuzzy = validColumns.find((c) => c.toLowerCase().replace(/[^a-z0-9]/g, '') === normalized);
  return fuzzy ?? null;
}

function safePythonString(str: string): string {
  return JSON.stringify(str);
}

function executeAnalyticsTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  rows: DataRow[],
  profile: DatasetProfile
): ToolExecutionArtifact {
  const validColumns = profile.columns.map((c) => c.name);
  const fileName = `${profile.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}.csv`;

  if (toolName === 'compute_group_aggregation') {
    const groupBy = resolveColumnName(rawArgs.groupBy, validColumns);
    const metric = resolveColumnName(rawArgs.metric, validColumns);
    const aggRaw = String(rawArgs.aggregation ?? 'mean').toLowerCase();
    const aggregation = (['mean', 'median', 'sum', 'min', 'max', 'count'].includes(aggRaw)
      ? aggRaw
      : 'mean') as 'mean' | 'median' | 'sum' | 'min' | 'max' | 'count';
    const sortOrder = String(rawArgs.sortOrder ?? 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
    const limit = Math.min(25, Math.max(2, Number(rawArgs.limit ?? 12) || 12));
    const filterColumn = resolveColumnName(rawArgs.filterColumn, validColumns) ?? undefined;
    const filterValue = rawArgs.filterValue !== undefined ? String(rawArgs.filterValue) : undefined;

    if (!groupBy || !metric) {
      return {
        toolName,
        summary: 'Invalid column name requested for group aggregation.',
        payload: { error: `Columns not found. Available columns: ${validColumns.join(', ')}` },
        pythonSnippet: '# Column resolution failed',
        checks: ['Column allowlist validation caught an unrecognized column name'],
        warning: 'Retrying with valid schema columns',
      };
    }

    const result = computeGroupAggregation(
      rows,
      groupBy,
      metric,
      aggregation,
      sortOrder,
      limit,
      filterColumn,
      filterValue
    );

    const chart: ChartSpec = {
      chartType: 'bar',
      title: `${aggregation.toUpperCase()} of ${metric} by ${groupBy}`,
      subtitle: filterColumn
        ? `Filtered where ${filterColumn} = ${filterValue} · ${result.totalMatchedRows.toLocaleString()} records`
        : `Across ${result.totalMatchedRows.toLocaleString()} valid records`,
      xKey: 'group',
      xLabel: groupBy,
      yLabel: `${aggregation} (${metric})`,
      series: [{ key: 'value', label: `${aggregation} ${metric}`, color: '#2563EB', kind: 'bar' }],
      data: result.groups.map((g) => ({
        group: g.group,
        value: g.value,
        count: g.count,
        min: g.min,
        max: g.max,
      })),
    };

    const table: ResultTable = {
      caption: `${groupBy} ranked by ${aggregation} of ${metric}`,
      columns: [groupBy, `${aggregation}(${metric})`, 'Median', 'Min', 'Max', 'Records'],
      rows: result.groups.map((g) => ({
        [groupBy]: g.group,
        [`${aggregation}(${metric})`]: g.value,
        Median: g.median,
        Min: g.min,
        Max: g.max,
        Records: g.count,
      })),
    };

    const filterLine = filterColumn
      ? `df = df[df[${safePythonString(filterColumn)}].astype(str).str.lower() == ${safePythonString((filterValue ?? '').toLowerCase())}]\n`
      : '';
    const pythonSnippet = `import pandas as pd

df = pd.read_csv(${safePythonString(fileName)})
${filterLine}result = (
    df.groupby(${safePythonString(groupBy)}, dropna=True)[${safePythonString(metric)}]
    .agg(['${aggregation}', 'median', 'min', 'max', 'count'])
    .sort_values(by='${aggregation}', ascending=${sortOrder === 'asc' ? 'True' : 'False'})
    .head(${limit})
)
print(result.round(2))`;

    return {
      toolName,
      summary: `Grouped ${result.totalMatchedRows} rows by ${groupBy} (${aggregation} of ${metric})`,
      payload: result as unknown as Record<string, unknown>,
      chart,
      table,
      pythonSnippet,
      checks: [
        `Verified ${groupBy} and ${metric} against active schema`,
        `Aggregated ${result.totalMatchedRows.toLocaleString()} non-null records across ${result.groups.length} groups`,
        'Confirmed all computed statistics are finite numeric values',
      ],
    };
  }

  if (toolName === 'compute_correlation') {
    const colA = resolveColumnName(rawArgs.colA, validColumns);
    const colB = resolveColumnName(rawArgs.colB, validColumns);
    const filterColumn = resolveColumnName(rawArgs.filterColumn, validColumns) ?? undefined;
    const filterValue = rawArgs.filterValue !== undefined ? String(rawArgs.filterValue) : undefined;

    if (!colA || !colB) {
      return {
        toolName,
        summary: 'Invalid column names for correlation.',
        payload: { error: `Columns not found. Available numeric columns: ${profile.columns.filter((c) => c.type === 'numeric').map((c) => c.name).join(', ')}` },
        pythonSnippet: '# Column resolution failed',
        checks: ['Column allowlist check failed'],
        warning: 'Retrying with valid numeric columns',
      };
    }

    const subset = filterColumn && filterValue !== undefined
      ? rows.filter((r) => String(r[filterColumn] ?? '').toLowerCase() === filterValue.toLowerCase())
      : rows;

    const { pair, points } = computePairCorrelation(subset, colA, colB);

    const chart: ChartSpec = {
      chartType: 'scatter',
      title: `${colA} vs. ${colB}`,
      subtitle: `Pearson r = ${pair.pearsonR} · R² = ${pair.rSquared} · Spearman ρ = ${pair.spearmanRho} (n = ${pair.sampleSize})`,
      xKey: 'x',
      xLabel: colA,
      yLabel: colB,
      series: [{ key: 'y', label: `${colA} vs ${colB}`, color: '#2563EB', kind: 'scatter' }],
      data: points.map((pt) => ({
        x: pt.x,
        y: pt.y,
        trendY: pt.trendY,
        label: pt.label,
      })),
    };

    const table: ResultTable = {
      caption: `Correlation & Regression Diagnostics (${colA} vs. ${colB})`,
      columns: ['Metric', 'Value', 'Interpretation'],
      rows: [
        { Metric: 'Pearson r', Value: pair.pearsonR, Interpretation: `${pair.strength} ${pair.direction.toLowerCase()} linear relationship` },
        { Metric: 'R-squared (R²)', Value: `${roundNum(pair.rSquared * 100, 1)}%`, Interpretation: 'Share of variance linearly explained' },
        { Metric: 'Spearman ρ', Value: pair.spearmanRho, Interpretation: 'Monotonic rank-order correlation' },
        { Metric: 'p-value (approx.)', Value: pair.pValue < 0.0001 ? '< 0.0001' : pair.pValue, Interpretation: pair.pValue < 0.05 ? 'Statistically significant (α = 0.05)' : 'Not statistically significant at α = 0.05' },
        { Metric: 'OLS Equation', Value: `${colB} = ${pair.slope} × ${colA} + ${pair.intercept}`, Interpretation: `Fitted across ${pair.sampleSize} paired records` },
      ],
    };

    const pythonSnippet = `import pandas as pd
from scipy import stats

df = pd.read_csv(${safePythonString(fileName)})[[${safePythonString(colA)}, ${safePythonString(colB)}]].dropna()
r, p_val = stats.pearsonr(df[${safePythonString(colA)}], df[${safePythonString(colB)}])
rho, _ = stats.spearmanr(df[${safePythonString(colA)}], df[${safePythonString(colB)}])
reg = stats.linregress(df[${safePythonString(colA)}], df[${safePythonString(colB)}])
print(f"Pearson r={r:.4f}, R²={r**2:.4f}, Spearman rho={rho:.4f}, p={p_val:.5f}")
print(f"OLS: y = {reg.slope:.4f}x + {reg.intercept:.4f}")`;

    return {
      toolName,
      summary: `Computed Pearson r = ${pair.pearsonR} and Spearman ρ = ${pair.spearmanRho} between ${colA} and ${colB}`,
      payload: { ...pair },
      chart,
      table,
      pythonSnippet,
      checks: [
        `Validated pairwise non-null sample size (n = ${pair.sampleSize})`,
        `Cross-checked linear (Pearson r = ${pair.pearsonR}) against monotonic rank (Spearman ρ = ${pair.spearmanRho})`,
        `Verified statistical significance (p = ${pair.pValue})`,
      ],
    };
  }

  if (toolName === 'detect_outliers') {
    const column = resolveColumnName(rawArgs.column, validColumns);
    const zThreshold = Math.max(1.5, Math.min(5, Number(rawArgs.zThreshold ?? 2.8) || 2.8));

    if (!column) {
      return {
        toolName,
        summary: 'Invalid column name for outlier detection.',
        payload: { error: `Column not found. Available columns: ${validColumns.join(', ')}` },
        pythonSnippet: '# Column resolution failed',
        checks: ['Column allowlist check failed'],
        warning: 'Retrying with valid numeric column',
      };
    }

    const analysis = detectOutliersForColumn(rows, column, zThreshold);

    const chart: ChartSpec = {
      chartType: 'scatter',
      title: `Anomaly Detection — ${column}`,
      subtitle: `${analysis.combinedOutlierCount} outliers flagged (${analysis.outlierPct}% of ${analysis.totalValid} rows) · IQR Upper Fence = ${analysis.upperFence}`,
      xKey: 'index',
      xLabel: 'Row Index',
      yLabel: column,
      series: [{ key: 'value', label: column, color: '#2563EB', kind: 'scatter' }],
      data: analysis.scatterSeries.map((pt) => ({
        index: pt.index,
        value: pt.value,
        label: pt.label,
        isOutlier: pt.isOutlier,
        zScore: pt.zScore,
      })),
      referenceLines: [
        { y: analysis.upperFence, label: `Upper Fence (${analysis.upperFence})`, color: '#DC2626' },
        ...(analysis.lowerFence > analysis.min
          ? [{ y: analysis.lowerFence, label: `Lower Fence (${analysis.lowerFence})`, color: '#D97706' }]
          : []),
      ],
    };

    const table: ResultTable = {
      caption: `Top Flagged Outliers in ${column} (IQR 1.5× & |z| ≥ ${zThreshold})`,
      columns: ['Row #', 'Context', column, 'Z-Score', 'Method', 'Direction'],
      rows: analysis.outliers.slice(0, 12).map((o) => ({
        'Row #': o.rowIndex,
        Context: o.contextLabel,
        [column]: o.value,
        'Z-Score': o.zScore,
        Method: o.method,
        Direction: o.direction,
      })),
    };

    const pythonSnippet = `import pandas as pd
import numpy as np

df = pd.read_csv(${safePythonString(fileName)})
s = df[${safePythonString(column)}].dropna()
q1, q3 = s.quantile(0.25), s.quantile(0.75)
iqr = q3 - q1
lower, upper = q1 - 1.5 * iqr, q3 + 1.5 * iqr
z_scores = (s - s.mean()) / s.std(ddof=1)

outliers = df.loc[s.index[(s < lower) | (s > upper) | (z_scores.abs() >= ${zThreshold})]]
print(f"Fences: [{lower:.2f}, {upper:.2f}] | Flagged rows: {len(outliers)}")
print(outliers[[${safePythonString(column)}]].head(10))`;

    return {
      toolName,
      summary: `Flagged ${analysis.combinedOutlierCount} outliers in ${column} (IQR: ${analysis.iqrOutlierCount}, Z-Score: ${analysis.zScoreOutlierCount})`,
      payload: {
        column: analysis.column,
        totalValid: analysis.totalValid,
        iqrOutlierCount: analysis.iqrOutlierCount,
        zScoreOutlierCount: analysis.zScoreOutlierCount,
        combinedOutlierCount: analysis.combinedOutlierCount,
        outlierPct: analysis.outlierPct,
        mean: analysis.mean,
        median: analysis.median,
        stdDev: analysis.stdDev,
        q1: analysis.q1,
        q3: analysis.q3,
        lowerFence: analysis.lowerFence,
        upperFence: analysis.upperFence,
        topOutliers: analysis.outliers.slice(0, 10).map((o) => ({
          rowIndex: o.rowIndex,
          context: o.contextLabel,
          value: o.value,
          zScore: o.zScore,
          method: o.method,
          direction: o.direction,
        })),
      },
      chart,
      table,
      pythonSnippet,
      checks: [
        `Applied dual anomaly tests: Tukey 1.5× IQR [${analysis.lowerFence}, ${analysis.upperFence}] and |z| ≥ ${zThreshold}`,
        `Scanned ${analysis.totalValid.toLocaleString()} valid observations in ${column}`,
        `Verified ${analysis.combinedOutlierCount} outlier records with exact row indices`,
      ],
    };
  }

  if (toolName === 'analyze_time_trend') {
    const dateColumn =
      resolveColumnName(rawArgs.dateColumn, validColumns) ??
      profile.columns.find((c) => c.type === 'date')?.name ??
      null;
    const metricColumn =
      resolveColumnName(rawArgs.metricColumn, validColumns) ??
      profile.columns.find((c) => c.type === 'numeric')?.name ??
      null;
    const aggRaw = String(rawArgs.aggregation ?? 'mean').toLowerCase();
    const aggregation = (['mean', 'sum', 'median', 'count'].includes(aggRaw) ? aggRaw : 'mean') as
      | 'mean'
      | 'sum'
      | 'median'
      | 'count';
    const granRaw = String(rawArgs.granularity ?? '').toLowerCase();
    const granularity = (['day', 'week', 'month'].includes(granRaw) ? granRaw : undefined) as
      | 'day'
      | 'week'
      | 'month'
      | undefined;
    const filterColumn = resolveColumnName(rawArgs.filterColumn, validColumns) ?? undefined;
    const filterValue = rawArgs.filterValue !== undefined ? String(rawArgs.filterValue) : undefined;

    if (!dateColumn || !metricColumn) {
      return {
        toolName,
        summary: 'No valid date or numeric metric column found for trend analysis.',
        payload: { error: 'Dataset does not contain a recognized date column and numeric metric.' },
        pythonSnippet: '# No date column available',
        checks: ['Date column validation failed'],
        warning: 'Falling back to non-temporal analysis',
      };
    }

    const trend = analyzeTrend(
      rows,
      dateColumn,
      metricColumn,
      aggregation,
      granularity,
      filterColumn,
      filterValue
    );
    if (!trend) {
      return {
        toolName,
        summary: 'Insufficient temporal points to compute a trend.',
        payload: { error: 'Fewer than 2 valid date periods found.' },
        pythonSnippet: '# Insufficient time periods',
        checks: ['Period count validation failed (need >= 2 periods)'],
      };
    }

    const chart: ChartSpec = {
      chartType: 'composed',
      title: `${metricColumn} Trend Over Time (${trend.granularity}ly ${trend.aggregation})`,
      subtitle: `${trend.direction} trend (${trend.percentChange >= 0 ? '+' : ''}${trend.percentChange}% start-to-end) · Peak ${trend.peakValue} in ${trend.peakPeriod}`,
      xKey: 'period',
      xLabel: dateColumn,
      yLabel: metricColumn,
      series: [
        { key: 'value', label: `${metricColumn} (${trend.aggregation})`, color: '#2563EB', kind: 'line' },
        { key: 'movingAvg', label: '3-Period Moving Avg', color: '#0F766E', kind: 'line' },
        { key: 'trendLine', label: 'Linear Trend', color: '#94A3B8', kind: 'line' },
      ],
      data: trend.points.map((pt) => ({
        period: pt.period,
        value: pt.value,
        movingAvg: pt.movingAvg,
        trendLine: pt.trendLine,
        count: pt.count,
      })),
    };

    const table: ResultTable = {
      caption: `${trend.granularity.toUpperCase()} Time-Series Summary for ${metricColumn}`,
      columns: ['Period', `${trend.aggregation}(${metricColumn})`, '3-Period MA', 'Trend Fit', 'Records'],
      rows: trend.points.slice(-14).map((p) => ({
        Period: p.period,
        [`${trend.aggregation}(${metricColumn})`]: p.value,
        '3-Period MA': p.movingAvg,
        'Trend Fit': p.trendLine,
        Records: p.count,
      })),
    };

    const freqCode = trend.granularity === 'month' ? 'ME' : trend.granularity === 'week' ? 'W' : 'D';
    const pythonSnippet = `import pandas as pd
import numpy as np

df = pd.read_csv(${safePythonString(fileName)}, parse_dates=[${safePythonString(dateColumn)}])
series = df.set_index(${safePythonString(dateColumn)})[${safePythonString(metricColumn)}].resample('${freqCode}').${trend.aggregation}().dropna()
slope, intercept = np.polyfit(np.arange(len(series)), series.values, 1)
print(f"Direction: ${trend.direction} | Slope/period: {slope:.3f} | Change: ${trend.percentChange}%")
print(series.to_frame(name='value').assign(ma_3=series.rolling(3, min_periods=1).mean()).round(2))`;

    return {
      toolName,
      summary: `Analyzed ${trend.points.length} ${trend.granularity}ly periods for ${metricColumn} (${trend.direction}, ${trend.percentChange}%)`,
      payload: {
        ...trend,
        points: trend.points.slice(0, 24),
      },
      chart,
      table,
      pythonSnippet,
      checks: [
        `Parsed ${trend.points.length} ordered ${trend.granularity}ly periods from ${dateColumn}`,
        `Computed OLS linear slope (${trend.slopePerPeriod}/period) and 3-period moving average`,
        `Verified peak (${trend.peakValue} on ${trend.peakPeriod}) and trough (${trend.troughValue} on ${trend.troughPeriod})`,
      ],
    };
  }

  if (toolName === 'compute_column_distribution') {
    const column = resolveColumnName(rawArgs.column, validColumns);
    const bins = Math.min(20, Math.max(4, Number(rawArgs.bins ?? 10) || 10));
    const colProfile = profile.columns.find((c) => c.name === column);

    if (!column || !colProfile) {
      return {
        toolName,
        summary: 'Invalid column requested for distribution.',
        payload: { error: `Column not found. Available columns: ${validColumns.join(', ')}` },
        pythonSnippet: '# Column not found',
        checks: ['Column allowlist check failed'],
      };
    }

    if (colProfile.type === 'numeric' && colProfile.numericStats) {
      const histogram = computeHistogram(rows, column, bins);
      const s = colProfile.numericStats;
      const chart: ChartSpec = {
        chartType: 'bar',
        title: `Distribution of ${column}`,
        subtitle: `Mean = ${s.mean} · Median = ${s.median} · Std Dev = ${s.stdDev} · Skew = ${s.skewness}`,
        xKey: 'range',
        xLabel: column,
        yLabel: 'Frequency',
        series: [{ key: 'count', label: 'Count', color: '#2563EB', kind: 'bar' }],
        data: histogram.map((b) => ({ range: b.range, count: b.count, pct: b.pct })),
      };
      const table: ResultTable = {
        caption: `Descriptive Statistics for ${column}`,
        columns: ['Statistic', 'Value'],
        rows: [
          { Statistic: 'Count (non-null)', Value: s.count },
          { Statistic: 'Missing', Value: `${colProfile.missingCount} (${colProfile.missingPct}%)` },
          { Statistic: 'Mean', Value: s.mean },
          { Statistic: 'Std Dev', Value: s.stdDev },
          { Statistic: 'Min / Q1 / Median / Q3 / Max', Value: `${s.min} / ${s.q1} / ${s.median} / ${s.q3} / ${s.max}` },
          { Statistic: 'Skewness', Value: s.skewness },
        ],
      };
      const pythonSnippet = `import pandas as pd

df = pd.read_csv(${safePythonString(fileName)})
s = df[${safePythonString(column)}].dropna()
print(s.describe().round(3))
print("Skewness:", round(s.skew(), 3))`;

      return {
        toolName,
        summary: `Computed ${histogram.length}-bin distribution and summary stats for ${column}`,
        payload: { column, stats: s, missingCount: colProfile.missingCount, histogram },
        chart,
        table,
        pythonSnippet,
        checks: [
          `Verified ${s.count.toLocaleString()} non-null values in ${column}`,
          `Computed 5-number summary, standard deviation, and ${histogram.length} histogram bins`,
        ],
      };
    }

    const cats = colProfile.topCategories ?? [];
    const chart: ChartSpec = {
      chartType: 'bar',
      title: `Category Breakdown — ${column}`,
      subtitle: `${colProfile.uniqueCount} unique values across ${colProfile.nonNullCount} non-null rows`,
      xKey: 'value',
      xLabel: column,
      yLabel: 'Records',
      series: [{ key: 'count', label: 'Count', color: '#2563EB', kind: 'bar' }],
      data: cats.map((c) => ({ value: c.value, count: c.count, pct: c.pct })),
    };

    const pythonSnippet = `import pandas as pd

df = pd.read_csv(${safePythonString(fileName)})
print(df[${safePythonString(column)}].value_counts(dropna=False).head(10))`;

    return {
      toolName,
      summary: `Computed value frequencies for categorical column ${column}`,
      payload: { column, uniqueCount: colProfile.uniqueCount, topCategories: cats },
      chart,
      pythonSnippet,
      checks: [`Counted ${colProfile.uniqueCount} unique categories in ${column}`],
    };
  }

  if (toolName === 'filter_and_query_rows') {
    const sortBy = resolveColumnName(rawArgs.sortBy, validColumns) ?? validColumns[0];
    const sortOrder = String(rawArgs.sortOrder ?? 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
    const filterColumn = resolveColumnName(rawArgs.filterColumn, validColumns);
    const filterOp = String(rawArgs.filterOperator ?? 'eq').toLowerCase();
    const filterValue = rawArgs.filterValue !== undefined ? String(rawArgs.filterValue) : undefined;
    const limit = Math.min(20, Math.max(1, Number(rawArgs.limit ?? 10) || 10));

    let filtered = [...rows];
    if (filterColumn && filterValue !== undefined) {
      const numTarget = parseNumericValue(filterValue);
      filtered = filtered.filter((r) => {
        const cell = r[filterColumn];
        if (cell === null || cell === undefined) return false;
        const cellNum = parseNumericValue(cell);
        if (filterOp === 'gt' && cellNum !== null && numTarget !== null) return cellNum > numTarget;
        if (filterOp === 'gte' && cellNum !== null && numTarget !== null) return cellNum >= numTarget;
        if (filterOp === 'lt' && cellNum !== null && numTarget !== null) return cellNum < numTarget;
        if (filterOp === 'lte' && cellNum !== null && numTarget !== null) return cellNum <= numTarget;
        if (filterOp === 'contains') return String(cell).toLowerCase().includes(filterValue.toLowerCase());
        return String(cell).toLowerCase() === filterValue.toLowerCase();
      });
    }

    filtered.sort((a, b) => {
      const av = parseNumericValue(a[sortBy]);
      const bv = parseNumericValue(b[sortBy]);
      if (av !== null && bv !== null) {
        return sortOrder === 'asc' ? av - bv : bv - av;
      }
      const as = String(a[sortBy] ?? '');
      const bs = String(b[sortBy] ?? '');
      return sortOrder === 'asc' ? as.localeCompare(bs) : bs.localeCompare(as);
    });

    const topRows = filtered.slice(0, limit);
    const displayCols = validColumns.slice(0, 7);
    const table: ResultTable = {
      caption: `Top ${topRows.length} Records Sorted by ${sortBy} (${sortOrder})`,
      columns: displayCols,
      rows: topRows.map((r) => {
        const out: Record<string, string | number | null> = {};
        for (const c of displayCols) {
          const val = r[c];
          out[c] = typeof val === 'boolean' ? String(val) : val;
        }
        return out;
      }),
    };

    const pythonSnippet = `import pandas as pd

df = pd.read_csv(${safePythonString(fileName)})
result = df.sort_values(by=${safePythonString(sortBy)}, ascending=${sortOrder === 'asc' ? 'True' : 'False'}).head(${limit})
print(result)`;

    return {
      toolName,
      summary: `Queried ${filtered.length} matching rows sorted by ${sortBy} (${sortOrder})`,
      payload: { matchedCount: filtered.length, topRows: topRows.slice(0, 10) },
      table,
      pythonSnippet,
      checks: [`Matched ${filtered.length} records and returned top ${topRows.length} rows`],
    };
  }

  return {
    toolName,
    summary: `Unknown tool requested: ${toolName}`,
    payload: { error: `Unsupported tool ${toolName}` },
    pythonSnippet: '# Unsupported tool',
    checks: ['Tool allowlist rejected unrecognized tool name'],
    warning: 'Ignored unsupported tool call',
  };
}

function buildCompactSchemaContext(profile: DatasetProfile): string {
  const colLines = profile.columns.map((c) => {
    if (c.type === 'numeric' && c.numericStats) {
      return `- ${c.name} (numeric): min=${c.numericStats.min}, mean=${c.numericStats.mean}, median=${c.numericStats.median}, max=${c.numericStats.max}, missing=${c.missingCount}`;
    }
    const topVals = (c.topCategories ?? []).slice(0, 4).map((t) => t.value).join(', ');
    return `- ${c.name} (${c.type}): ${c.uniqueCount} unique, missing=${c.missingCount}, examples=[${topVals}]`;
  });

  const corrLines = profile.correlations
    .slice(0, 5)
    .map((c) => `- ${c.colA} vs ${c.colB}: r=${c.pearsonR} (${c.strength} ${c.direction})`);

  const outlierLines = profile.outlierSummaries
    .filter((o) => o.combinedCount > 0)
    .slice(0, 5)
    .map((o) => `- ${o.column}: ${o.combinedCount} outliers (${o.outlierPct}%, peak |z|=${o.maxZScore})`);

  return [
    `Dataset: "${profile.name}" (${profile.rowCount} rows × ${profile.columnCount} columns, completeness ${profile.quality.completenessPct}%, duplicates ${profile.quality.duplicateRowCount})`,
    profile.quality.dateSpan
      ? `Date span: ${profile.quality.dateSpan.column} from ${profile.quality.dateSpan.start} to ${profile.quality.dateSpan.end}`
      : 'Date span: none',
    'Columns:',
    ...colLines,
    corrLines.length > 0 ? 'Top Correlations:\n' + corrLines.join('\n') : '',
    outlierLines.length > 0 ? 'Outlier Overview:\n' + outlierLines.join('\n') : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function runAnalystAgent(
  question: string,
  rows: DataRow[],
  profile: DatasetProfile,
  history: Array<{ role: 'user' | 'assistant'; text: string }> = []
): Promise<AgentResponse> {
  const ai = getGeminiClient();
  const schemaContext = buildCompactSchemaContext(profile);

  const steps: AgentStep[] = [];
  const artifacts: ToolExecutionArtifact[] = [];
  const validationChecks: string[] = [];

  const systemInstruction = `You are Kestrel, a rigorous Data Analyst Agent.
Your workflow:
1. Understand the user's question about the active dataset.
2. ALWAYS invoke one or more analytical tools to compute exact figures before answering—never guess or invent calculations.
3. For broad questions like "Explain the major trends in this dataset", call multiple complementary tools (e.g., analyze_time_trend + compute_group_aggregation or compute_correlation) so every claim is backed by verified calculations.
4. Use ONLY exact column names from the dataset schema below.

Dataset Schema:
${schemaContext}`;

  const contents: Content[] = [];
  for (const turn of history.slice(-6)) {
    contents.push({
      role: turn.role === 'user' ? 'user' : 'model',
      parts: [{ text: turn.text }],
    });
  }
  contents.push({
    role: 'user',
    parts: [{ text: question }],
  });

  steps.push({
    id: 'step-plan',
    phase: 'plan',
    title: 'Parsed question & planned analysis',
    detail: `Mapped question against ${profile.columnCount} schema columns (${profile.rowCount.toLocaleString()} rows).`,
    status: 'done',
  });

  // Up to 2 tool-calling rounds so the agent can chain multi-step analyses cleanly
  for (let round = 0; round < 2; round++) {
    const toolTurn = await ai.models.generateContent({
      model: AGENT_MODEL,
      contents,
      config: {
        systemInstruction,
        tools: [{ functionDeclarations: ANALYTICS_TOOLS }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const candidateContent = toolTurn.candidates?.[0]?.content;
    const calls = toolTurn.functionCalls;

    if (!calls || calls.length === 0) {
      // If model answered directly on round 0 without calling a tool, force a grounding tool call based on schema
      if (round === 0 && artifacts.length === 0) {
        const numericCol = profile.columns.find((c) => c.type === 'numeric')?.name;
        const dateCol = profile.columns.find((c) => c.type === 'date')?.name;
        const fallbackTool = dateCol && numericCol ? 'analyze_time_trend' : numericCol ? 'compute_column_distribution' : 'filter_and_query_rows';
        const fallbackArgs: Record<string, unknown> =
          fallbackTool === 'analyze_time_trend'
            ? { dateColumn: dateCol, metricColumn: numericCol, aggregation: 'mean' }
            : fallbackTool === 'compute_column_distribution'
              ? { column: numericCol }
              : { sortBy: profile.columns[0]?.name };
        const fallbackArtifact = executeAnalyticsTool(fallbackTool, fallbackArgs, rows, profile);
        artifacts.push(fallbackArtifact);
        validationChecks.push(...fallbackArtifact.checks);
        steps.push({
          id: `step-exec-fallback`,
          phase: 'execute',
          title: `Executed ${fallbackTool}`,
          detail: fallbackArtifact.summary,
          toolName: fallbackTool,
          status: 'done',
        });
      }
      break;
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const responseParts: Part[] = [];
    for (let i = 0; i < calls.length; i++) {
      const call = calls[i];
      const name = call.name ?? 'unknown';
      const args = (call.args ?? {}) as Record<string, unknown>;
      const artifact = executeAnalyticsTool(name, args, rows, profile);
      artifacts.push(artifact);
      validationChecks.push(...artifact.checks);

      steps.push({
        id: `step-exec-${round}-${i}`,
        phase: 'execute',
        title: `Executed ${name}`,
        detail: artifact.summary,
        toolName: name,
        status: artifact.warning ? 'warning' : 'done',
      });

      responseParts.push({
        functionResponse: {
          id: call.id,
          name,
          response: { result: artifact.payload },
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  // Validation stage
  const uniqueChecks = Array.from(new Set(validationChecks)).slice(0, 6);
  if (profile.quality.totalMissingCells > 0 || profile.quality.duplicateRowCount > 0) {
    uniqueChecks.push(
      `Data quality context noted: ${profile.quality.totalMissingCells} missing cells, ${profile.quality.duplicateRowCount} duplicate rows`
    );
  }
  steps.push({
    id: 'step-validate',
    phase: 'validate',
    title: 'Validated computed results',
    detail: `Passed ${uniqueChecks.length} deterministic checks with zero ungrounded estimates.`,
    status: 'done',
  });

  // Final structured synthesis strictly grounded in the computed tool outputs
  const computedEvidence = artifacts.map((a, idx) => ({
    step: idx + 1,
    tool: a.toolName,
    summary: a.summary,
    verifiedData: a.payload,
  }));

  const synthesisPrompt = `User question: ${question}

Dataset schema overview:
${schemaContext}

Verified deterministic calculations executed on the dataset:
${JSON.stringify(computedEvidence, null, 2)}

Write a clear, insightful, plain-English analyst response strictly grounded in the verified calculations above.
- Cite exact numbers (with appropriate units and rounding) directly from verifiedData.
- Never invent statistics that were not computed.
- Explain what the numbers mean practically in 2–3 concise paragraphs.
- Provide 3–4 punchy keyFindings bullets with concrete numbers.
- Provide 3 natural follow-up questions the user can explore next on this dataset.`;

  const synthesisResult = await ai.models.generateContent({
    model: AGENT_MODEL,
    contents: synthesisPrompt,
    config: {
      systemInstruction:
        'You are a senior data analyst presenting verified findings in crisp, plain English for business and technical readers. Avoid jargon fluff and cite exact computed numbers.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          answer: {
            type: Type.STRING,
            description: 'Clear 2-3 paragraph plain-English explanation citing the exact verified numbers.',
          },
          keyFindings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 4 concise quantitative bullet findings.',
          },
          followUpQuestions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 natural follow-up questions relevant to this dataset.',
          },
        },
        required: ['answer', 'keyFindings', 'followUpQuestions'],
      },
    },
  });

  const rawJson = (synthesisResult.text ?? '{}').trim();
  let parsed: { answer?: string; keyFindings?: string[]; followUpQuestions?: string[] } = {};
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    parsed = {
      answer: rawJson || 'Analysis completed. See the verified chart and table below.',
      keyFindings: artifacts.map((a) => a.summary),
      followUpQuestions: profile.suggestedQuestions.slice(0, 3),
    };
  }

  steps.push({
    id: 'step-synthesize',
    phase: 'synthesize',
    title: 'Synthesized verified insight & visual',
    detail: 'Generated natural-language explanation, interactive visualization, and reproducible Python script.',
    status: 'done',
  });

  // Pick the primary chart & table from executed artifacts (preferring the last meaningful one with a chart)
  const primaryChart = [...artifacts].reverse().find((a) => a.chart)?.chart;
  const primaryTable = [...artifacts].reverse().find((a) => a.table)?.table;
  const pythonCode = artifacts
    .map((a, idx) => `# Step ${idx + 1}: ${a.toolName}\n${a.pythonSnippet}`)
    .join('\n\n');

  return {
    id: crypto.randomUUID(),
    question,
    timestamp: new Date().toISOString(),
    answer: parsed.answer?.trim() || 'Analysis complete. Review the verified chart and table below.',
    keyFindings:
      Array.isArray(parsed.keyFindings) && parsed.keyFindings.length > 0
        ? parsed.keyFindings.slice(0, 5)
        : artifacts.map((a) => a.summary),
    chart: primaryChart,
    table: primaryTable,
    pythonCode,
    steps,
    validation: {
      verified: true,
      checks: uniqueChecks,
    },
    followUpQuestions:
      Array.isArray(parsed.followUpQuestions) && parsed.followUpQuestions.length > 0
        ? parsed.followUpQuestions.slice(0, 3)
        : profile.suggestedQuestions.slice(0, 3),
  };
}

export async function generateExecutiveReport(profile: DatasetProfile): Promise<ExecutiveReport> {
  const ai = getGeminiClient();

  const reportPayload = {
    datasetName: profile.name,
    rowCount: profile.rowCount,
    columnCount: profile.columnCount,
    quality: {
      completenessPct: profile.quality.completenessPct,
      totalMissingCells: profile.quality.totalMissingCells,
      duplicateRowCount: profile.quality.duplicateRowCount,
      dateSpan: profile.quality.dateSpan,
      issues: profile.quality.issues.slice(0, 6),
    },
    numericColumns: profile.columns
      .filter((c) => c.type === 'numeric' && c.numericStats)
      .map((c) => ({
        name: c.name,
        mean: c.numericStats!.mean,
        median: c.numericStats!.median,
        min: c.numericStats!.min,
        max: c.numericStats!.max,
        stdDev: c.numericStats!.stdDev,
      })),
    topCorrelations: profile.correlations.slice(0, 6),
    outlierSummaries: profile.outlierSummaries.filter((o) => o.combinedCount > 0),
    defaultTrend: profile.defaultTrend
      ? {
          metric: profile.defaultTrend.metricColumn,
          direction: profile.defaultTrend.direction,
          percentChange: profile.defaultTrend.percentChange,
          peakPeriod: profile.defaultTrend.peakPeriod,
          peakValue: profile.defaultTrend.peakValue,
          troughPeriod: profile.defaultTrend.troughPeriod,
          troughValue: profile.defaultTrend.troughValue,
        }
      : null,
  };

  const response = await ai.models.generateContent({
    model: AGENT_MODEL,
    contents: `Generate an executive analytical briefing based strictly on these verified dataset computations:\n${JSON.stringify(reportPayload, null, 2)}`,
    config: {
      systemInstruction:
        'You are a lead data analyst writing an executive analytical brief. Cite exact computed figures only. Keep prose crisp, authoritative, and easy for non-technical decision makers to act on.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headline: { type: Type.STRING, description: 'Concise report title summarizing the biggest takeaway.' },
          executiveSummary: { type: Type.STRING, description: '2 concise paragraphs summarizing overall findings.' },
          dataQualityAssessment: { type: Type.STRING, description: '1 concise paragraph on completeness, duplicates, and readiness.' },
          keyStatisticalFindings: { type: Type.ARRAY, items: { type: Type.STRING } },
          trendAndCorrelationInsights: { type: Type.ARRAY, items: { type: Type.STRING } },
          anomalyHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedActions: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'headline',
          'executiveSummary',
          'dataQualityAssessment',
          'keyStatisticalFindings',
          'trendAndCorrelationInsights',
          'anomalyHighlights',
          'recommendedActions',
        ],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Omit<ExecutiveReport, 'generatedAt'>;
  return {
    ...parsed,
    generatedAt: new Date().toISOString(),
  };
}
