export type ColumnType = 'numeric' | 'categorical' | 'date' | 'boolean';

export type CellValue = string | number | boolean | null;

export type DataRow = Record<string, CellValue>;

export interface NumericStats {
  count: number;
  mean: number;
  median: number;
  stdDev: number;
  variance: number;
  min: number;
  q1: number;
  q3: number;
  iqr: number;
  max: number;
  sum: number;
  skewness: number;
  zeroCount: number;
  negativeCount: number;
}

export interface CategoryFrequency {
  value: string;
  count: number;
  pct: number;
}

export interface ColumnProfile {
  name: string;
  type: ColumnType;
  nonNullCount: number;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: string[];
  numericStats?: NumericStats;
  topCategories?: CategoryFrequency[];
}

export interface QualityIssue {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'missing' | 'duplicates' | 'constant' | 'outliers' | 'formatting';
  column?: string;
  message: string;
  recommendation: string;
}

export interface DataQualityReport {
  totalRows: number;
  totalColumns: number;
  completenessPct: number;
  totalMissingCells: number;
  duplicateRowCount: number;
  constantColumns: string[];
  dateSpan?: {
    column: string;
    start: string;
    end: string;
    days: number;
  };
  issues: QualityIssue[];
  cleaningHistory: string[];
}

export interface CorrelationPair {
  colA: string;
  colB: string;
  pearsonR: number;
  rSquared: number;
  spearmanRho: number;
  pValue: number;
  sampleSize: number;
  strength: 'Very Strong' | 'Strong' | 'Moderate' | 'Weak' | 'Negligible';
  direction: 'Positive' | 'Negative' | 'None';
  slope: number;
  intercept: number;
}

export interface OutlierRecord {
  rowIndex: number;
  value: number;
  zScore: number;
  method: 'IQR' | 'Z-Score' | 'Both';
  direction: 'High' | 'Low';
  contextLabel: string;
  rowData: DataRow;
}

export interface OutlierAnalysis {
  column: string;
  totalValid: number;
  iqrOutlierCount: number;
  zScoreOutlierCount: number;
  combinedOutlierCount: number;
  outlierPct: number;
  mean: number;
  stdDev: number;
  q1: number;
  median: number;
  q3: number;
  iqr: number;
  lowerFence: number;
  upperFence: number;
  min: number;
  max: number;
  outliers: OutlierRecord[];
  scatterSeries: Array<{
    index: number;
    value: number;
    label: string;
    isOutlier: boolean;
    zScore: number;
  }>;
}

export interface HistogramBin {
  range: string;
  start: number;
  end: number;
  count: number;
  pct: number;
}

export interface TrendPoint {
  period: string;
  value: number;
  count: number;
  movingAvg: number;
  trendLine: number;
}

export interface TrendAnalysis {
  dateColumn: string;
  metricColumn: string;
  aggregation: 'mean' | 'sum' | 'median' | 'count';
  granularity: 'day' | 'week' | 'month';
  points: TrendPoint[];
  slopePerPeriod: number;
  percentChange: number;
  direction: 'Upward' | 'Downward' | 'Stable';
  peakPeriod: string;
  peakValue: number;
  troughPeriod: string;
  troughValue: number;
  volatility: number;
}

export interface DatasetProfile {
  id: string;
  name: string;
  description?: string;
  source: 'upload' | 'sample';
  uploadedAt: string;
  rowCount: number;
  columnCount: number;
  columns: ColumnProfile[];
  quality: DataQualityReport;
  correlations: CorrelationPair[];
  outlierSummaries: Array<{
    column: string;
    iqrCount: number;
    zScoreCount: number;
    combinedCount: number;
    outlierPct: number;
    maxZScore: number;
  }>;
  defaultTrend: TrendAnalysis | null;
  previewRows: DataRow[];
  suggestedQuestions: string[];
}

export interface ChartSeriesSpec {
  key: string;
  label: string;
  color: string;
  kind?: 'bar' | 'line' | 'area' | 'scatter';
}

export interface ChartReferenceLine {
  y?: number;
  x?: number | string;
  label: string;
  color: string;
}

export interface ChartSpec {
  chartType: 'bar' | 'line' | 'area' | 'scatter' | 'composed';
  title: string;
  subtitle?: string;
  xKey: string;
  xLabel?: string;
  yLabel?: string;
  series: ChartSeriesSpec[];
  data: Array<Record<string, string | number | boolean | null>>;
  referenceLines?: ChartReferenceLine[];
}

export interface ResultTable {
  caption: string;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
}

export interface AgentStep {
  id: string;
  phase: 'plan' | 'execute' | 'validate' | 'synthesize';
  title: string;
  detail: string;
  toolName?: string;
  status: 'done' | 'warning';
}

export interface AgentValidation {
  verified: boolean;
  checks: string[];
}

export interface AgentResponse {
  id: string;
  question: string;
  timestamp: string;
  answer: string;
  keyFindings: string[];
  chart?: ChartSpec;
  table?: ResultTable;
  pythonCode: string;
  steps: AgentStep[];
  validation: AgentValidation;
  followUpQuestions: string[];
}

export interface ExecutiveReport {
  headline: string;
  executiveSummary: string;
  dataQualityAssessment: string;
  keyStatisticalFindings: string[];
  trendAndCorrelationInsights: string[];
  anomalyHighlights: string[];
  recommendedActions: string[];
  generatedAt: string;
}
