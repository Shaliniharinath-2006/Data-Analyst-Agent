import type {
  CellValue,
  ColumnProfile,
  ColumnType,
  CorrelationPair,
  DataQualityReport,
  DataRow,
  DatasetProfile,
  HistogramBin,
  NumericStats,
  OutlierAnalysis,
  OutlierRecord,
  QualityIssue,
  TrendAnalysis,
  TrendPoint,
} from './types.ts';

export function roundNum(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function isNullishValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') return Number.isNaN(val);
  if (typeof val === 'string') {
    const trimmed = val.trim().toLowerCase();
    return trimmed === '' || trimmed === 'null' || trimmed === 'na' || trimmed === 'n/a' || trimmed === 'nan' || trimmed === 'none' || trimmed === '-';
  }
  return false;
}

export function parseNumericValue(val: CellValue): number | null {
  if (isNullishValue(val)) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return null;
  const cleaned = String(val).trim().replace(/[$,%\s]/g, '').replace(/,/g, '');
  if (cleaned === '') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

const ISO_DATE_RE = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?/;
const US_DATE_RE = /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}$/;
const MONTH_YEAR_RE = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s-]+\d{4}$/i;

export function parseDateValue(val: CellValue): Date | null {
  if (isNullishValue(val) || typeof val === 'number' || typeof val === 'boolean') return null;
  const str = String(val).trim();
  if (str.length < 6 || str.length > 32) return null;
  if (!ISO_DATE_RE.test(str) && !US_DATE_RE.test(str) && !MONTH_YEAR_RE.test(str)) {
    return null;
  }
  const timestamp = Date.parse(str);
  if (Number.isNaN(timestamp)) return null;
  const d = new Date(timestamp);
  const year = d.getUTCFullYear();
  if (year < 1900 || year > 2100) return null;
  return d;
}

export function normalizeRawRows(rawRows: Array<Record<string, unknown>>): {
  headers: string[];
  rows: DataRow[];
} {
  if (!rawRows || rawRows.length === 0) {
    return { headers: [], rows: [] };
  }

  const headerSet = new Set<string>();
  for (const row of rawRows.slice(0, 200)) {
    if (row && typeof row === 'object') {
      for (const key of Object.keys(row)) {
        const cleanKey = key.trim();
        if (cleanKey !== '') headerSet.add(cleanKey);
      }
    }
  }
  const headers = Array.from(headerSet).slice(0, 100);

  const normalizedRows: DataRow[] = [];
  for (const raw of rawRows) {
    if (!raw || typeof raw !== 'object') continue;
    const row: DataRow = {};
    let hasAnyValue = false;
    for (const h of headers) {
      const val = raw[h];
      if (isNullishValue(val)) {
        row[h] = null;
      } else if (typeof val === 'number') {
        row[h] = Number.isFinite(val) ? val : null;
        if (row[h] !== null) hasAnyValue = true;
      } else if (typeof val === 'boolean') {
        row[h] = val;
        hasAnyValue = true;
      } else if (val instanceof Date && !Number.isNaN(val.getTime())) {
        row[h] = val.toISOString().slice(0, 10);
        hasAnyValue = true;
      } else {
        const str = String(val).trim();
        row[h] = str;
        if (str !== '') hasAnyValue = true;
      }
    }
    if (hasAnyValue) normalizedRows.push(row);
  }

  // Convert predominantly numeric columns to numbers for fast deterministic calculations
  for (const h of headers) {
    let nonNull = 0;
    let numericHits = 0;
    for (let i = 0; i < Math.min(normalizedRows.length, 500); i++) {
      const v = normalizedRows[i][h];
      if (v === null) continue;
      nonNull++;
      if (parseNumericValue(v) !== null) numericHits++;
    }
    if (nonNull > 0 && numericHits / nonNull >= 0.85) {
      for (const r of normalizedRows) {
        const n = parseNumericValue(r[h]);
        if (n !== null) r[h] = n;
      }
    }
  }

  return { headers, rows: normalizedRows };
}

export function detectColumnType(rows: DataRow[], col: string): ColumnType {
  let nonNull = 0;
  let numericCount = 0;
  let dateCount = 0;
  let boolCount = 0;

  const limit = Math.min(rows.length, 1000);
  for (let i = 0; i < limit; i++) {
    const val = rows[i][col];
    if (isNullishValue(val)) continue;
    nonNull++;
    if (typeof val === 'boolean') {
      boolCount++;
      continue;
    }
    if (typeof val === 'string') {
      const low = val.toLowerCase();
      if (low === 'true' || low === 'false' || low === 'yes' || low === 'no') {
        boolCount++;
        continue;
      }
    }
    if (parseDateValue(val) !== null) {
      dateCount++;
      continue;
    }
    if (parseNumericValue(val) !== null) {
      numericCount++;
    }
  }

  if (nonNull === 0) return 'categorical';
  if (dateCount / nonNull >= 0.8) return 'date';
  if (boolCount / nonNull >= 0.9) return 'boolean';
  if (numericCount / nonNull >= 0.8) return 'numeric';
  return 'categorical';
}

export function quantile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeNumericStats(values: number[]): NumericStats {
  const n = values.length;
  if (n === 0) {
    return {
      count: 0,
      mean: 0,
      median: 0,
      stdDev: 0,
      variance: 0,
      min: 0,
      q1: 0,
      q3: 0,
      iqr: 0,
      max: 0,
      sum: 0,
      skewness: 0,
      zeroCount: 0,
      negativeCount: 0,
    };
  }

  const sorted = [...values].sort((a, b) => a - b);
  let sum = 0;
  let zeroCount = 0;
  let negativeCount = 0;
  for (const v of sorted) {
    sum += v;
    if (v === 0) zeroCount++;
    if (v < 0) negativeCount++;
  }
  const mean = sum / n;

  let sqDiffSum = 0;
  let cubeDiffSum = 0;
  for (const v of sorted) {
    const diff = v - mean;
    sqDiffSum += diff * diff;
    cubeDiffSum += diff * diff * diff;
  }
  const variance = n > 1 ? sqDiffSum / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);
  const skewness = stdDev > 0 && n > 2 ? (cubeDiffSum / n) / (stdDev ** 3) : 0;

  const q1 = quantile(sorted, 0.25);
  const median = quantile(sorted, 0.5);
  const q3 = quantile(sorted, 0.75);

  return {
    count: n,
    mean: roundNum(mean, 3),
    median: roundNum(median, 3),
    stdDev: roundNum(stdDev, 3),
    variance: roundNum(variance, 3),
    min: roundNum(sorted[0], 3),
    q1: roundNum(q1, 3),
    q3: roundNum(q3, 3),
    iqr: roundNum(q3 - q1, 3),
    max: roundNum(sorted[n - 1], 3),
    sum: roundNum(sum, 2),
    skewness: roundNum(skewness, 3),
    zeroCount,
    negativeCount,
  };
}

export function profileColumns(rows: DataRow[], headers: string[]): ColumnProfile[] {
  const total = rows.length;
  return headers.map((name) => {
    const type = detectColumnType(rows, name);
    let nonNullCount = 0;
    const uniqueSet = new Set<string>();
    const samples: string[] = [];
    const numValues: number[] = [];
    const freqMap = new Map<string, number>();

    for (const row of rows) {
      const val = row[name];
      if (isNullishValue(val)) continue;
      nonNullCount++;
      const strVal = String(val);
      uniqueSet.add(strVal);
      if (samples.length < 4 && !samples.includes(strVal)) {
        samples.push(strVal);
      }
      if (type === 'numeric') {
        const num = parseNumericValue(val);
        if (num !== null) numValues.push(num);
      } else {
        freqMap.set(strVal, (freqMap.get(strVal) ?? 0) + 1);
      }
    }

    const missingCount = total - nonNullCount;
    const missingPct = total > 0 ? roundNum((missingCount / total) * 100, 1) : 0;

    const profile: ColumnProfile = {
      name,
      type,
      nonNullCount,
      missingCount,
      missingPct,
      uniqueCount: uniqueSet.size,
      sampleValues: samples,
    };

    if (type === 'numeric') {
      profile.numericStats = computeNumericStats(numValues);
    } else {
      profile.topCategories = Array.from(freqMap.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([value, count]) => ({
          value,
          count,
          pct: nonNullCount > 0 ? roundNum((count / nonNullCount) * 100, 1) : 0,
        }));
    }

    return profile;
  });
}

// Normal CDF approximation for p-value estimation
function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-a * a);
  return sign * y;
}

function approximateCorrelationPValue(r: number, n: number): number {
  if (n <= 2) return 1;
  if (Math.abs(r) >= 0.999999) return 0;
  const t = Math.abs(r) * Math.sqrt((n - 2) / (1 - r * r));
  // For n >= 30, t-distribution approximates standard normal closely; for smaller n apply conservative correction
  const z = n > 30 ? t : t * (1 - 1 / (4 * Math.max(2, n - 2)));
  const p = 1 - erf(z / Math.SQRT2);
  return Math.max(0, Math.min(1, roundNum(p, 5)));
}

function rankArray(values: number[]): number[] {
  const indexed = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(values.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

function pearsonCore(xs: number[], ys: number[]): { r: number; slope: number; intercept: number } {
  const n = xs.length;
  if (n < 2) return { r: 0, slope: 0, intercept: 0 };
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  if (varX === 0 || varY === 0) return { r: 0, slope: 0, intercept: meanY };
  const r = cov / Math.sqrt(varX * varY);
  const slope = cov / varX;
  const intercept = meanY - slope * meanX;
  return { r, slope, intercept };
}

export function classifyCorrelationStrength(r: number): CorrelationPair['strength'] {
  const abs = Math.abs(r);
  if (abs >= 0.8) return 'Very Strong';
  if (abs >= 0.6) return 'Strong';
  if (abs >= 0.4) return 'Moderate';
  if (abs >= 0.2) return 'Weak';
  return 'Negligible';
}

export function computePairCorrelation(
  rows: DataRow[],
  colA: string,
  colB: string
): { pair: CorrelationPair; points: Array<{ x: number; y: number; trendY: number; label: string }> } {
  const xs: number[] = [];
  const ys: number[] = [];
  const labels: string[] = [];

  // Find a good context label column (categorical or date)
  const sampleKeys = rows.length > 0 ? Object.keys(rows[0]) : [];
  const labelCol = sampleKeys.find(
    (k) => k !== colA && k !== colB && typeof rows[0][k] === 'string'
  );

  for (let i = 0; i < rows.length; i++) {
    const a = parseNumericValue(rows[i][colA]);
    const b = parseNumericValue(rows[i][colB]);
    if (a !== null && b !== null) {
      xs.push(a);
      ys.push(b);
      labels.push(labelCol && rows[i][labelCol] !== null ? String(rows[i][labelCol]) : `Row ${i + 1}`);
    }
  }

  const { r, slope, intercept } = pearsonCore(xs, ys);
  const spearman = xs.length >= 2 ? pearsonCore(rankArray(xs), rankArray(ys)).r : 0;
  const clampedR = Math.max(-1, Math.min(1, r));
  const clampedRho = Math.max(-1, Math.min(1, spearman));

  const pair: CorrelationPair = {
    colA,
    colB,
    pearsonR: roundNum(clampedR, 4),
    rSquared: roundNum(clampedR * clampedR, 4),
    spearmanRho: roundNum(clampedRho, 4),
    pValue: approximateCorrelationPValue(clampedR, xs.length),
    sampleSize: xs.length,
    strength: classifyCorrelationStrength(clampedR),
    direction: Math.abs(clampedR) < 0.05 ? 'None' : clampedR > 0 ? 'Positive' : 'Negative',
    slope: roundNum(slope, 4),
    intercept: roundNum(intercept, 4),
  };

  // Sample up to 240 evenly spaced points for crisp scatter visualization
  const step = Math.max(1, Math.floor(xs.length / 240));
  const points: Array<{ x: number; y: number; trendY: number; label: string }> = [];
  for (let i = 0; i < xs.length; i += step) {
    points.push({
      x: roundNum(xs[i], 3),
      y: roundNum(ys[i], 3),
      trendY: roundNum(slope * xs[i] + intercept, 3),
      label: labels[i],
    });
  }

  return { pair, points };
}

export function computeCorrelationMatrix(rows: DataRow[], columns: ColumnProfile[]): CorrelationPair[] {
  const numericCols = columns.filter((c) => c.type === 'numeric' && (c.numericStats?.stdDev ?? 0) > 0);
  const pairs: CorrelationPair[] = [];
  for (let i = 0; i < numericCols.length; i++) {
    for (let j = i + 1; j < numericCols.length; j++) {
      const { pair } = computePairCorrelation(rows, numericCols[i].name, numericCols[j].name);
      pairs.push(pair);
    }
  }
  return pairs.sort((a, b) => Math.abs(b.pearsonR) - Math.abs(a.pearsonR));
}

export function detectOutliersForColumn(
  rows: DataRow[],
  column: string,
  zThreshold = 2.8,
  iqrMultiplier = 1.5
): OutlierAnalysis {
  const validEntries: Array<{ rowIndex: number; value: number; rowData: DataRow }> = [];
  for (let i = 0; i < rows.length; i++) {
    const num = parseNumericValue(rows[i][column]);
    if (num !== null) {
      validEntries.push({ rowIndex: i + 1, value: num, rowData: rows[i] });
    }
  }

  const values = validEntries.map((e) => e.value);
  const stats = computeNumericStats(values);
  const lowerFence = roundNum(stats.q1 - iqrMultiplier * stats.iqr, 3);
  const upperFence = roundNum(stats.q3 + iqrMultiplier * stats.iqr, 3);

  const sampleKeys = rows.length > 0 ? Object.keys(rows[0]) : [];
  const labelCols = sampleKeys
    .filter((k) => k !== column && typeof rows[0][k] === 'string')
    .slice(0, 2);

  let iqrOutlierCount = 0;
  let zScoreOutlierCount = 0;
  const outliers: OutlierRecord[] = [];
  const scatterSeries: OutlierAnalysis['scatterSeries'] = [];
  const step = Math.max(1, Math.floor(validEntries.length / 260));

  for (let idx = 0; idx < validEntries.length; idx++) {
    const entry = validEntries[idx];
    const zScore = stats.stdDev > 0 ? (entry.value - stats.mean) / stats.stdDev : 0;
    const isIqr = stats.iqr > 0 && (entry.value < lowerFence || entry.value > upperFence);
    const isZ = Math.abs(zScore) >= zThreshold;

    if (isIqr) iqrOutlierCount++;
    if (isZ) zScoreOutlierCount++;

    const labelParts = labelCols
      .map((k) => entry.rowData[k])
      .filter((v) => !isNullishValue(v))
      .map(String);
    const contextLabel = labelParts.length > 0 ? labelParts.join(' · ') : `Row ${entry.rowIndex}`;

    if (isIqr || isZ) {
      outliers.push({
        rowIndex: entry.rowIndex,
        value: roundNum(entry.value, 3),
        zScore: roundNum(zScore, 2),
        method: isIqr && isZ ? 'Both' : isIqr ? 'IQR' : 'Z-Score',
        direction: entry.value > stats.median ? 'High' : 'Low',
        contextLabel,
        rowData: entry.rowData,
      });
    }

    if (idx % step === 0 || isIqr || isZ) {
      scatterSeries.push({
        index: entry.rowIndex,
        value: roundNum(entry.value, 3),
        label: contextLabel,
        isOutlier: isIqr || isZ,
        zScore: roundNum(zScore, 2),
      });
    }
  }

  outliers.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));

  return {
    column,
    totalValid: validEntries.length,
    iqrOutlierCount,
    zScoreOutlierCount,
    combinedOutlierCount: outliers.length,
    outlierPct: validEntries.length > 0 ? roundNum((outliers.length / validEntries.length) * 100, 2) : 0,
    mean: stats.mean,
    stdDev: stats.stdDev,
    q1: stats.q1,
    median: stats.median,
    q3: stats.q3,
    iqr: stats.iqr,
    lowerFence,
    upperFence,
    min: stats.min,
    max: stats.max,
    outliers: outliers.slice(0, 100),
    scatterSeries: scatterSeries.slice(0, 320),
  };
}

export function computeHistogram(rows: DataRow[], column: string, binCount = 12): HistogramBin[] {
  const values: number[] = [];
  for (const r of rows) {
    const n = parseNumericValue(r[column]);
    if (n !== null) values.push(n);
  }
  if (values.length === 0) return [];

  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min === max) {
    return [{ range: String(roundNum(min, 2)), start: min, end: max, count: values.length, pct: 100 }];
  }

  const effectiveBins = Math.min(binCount, Math.max(4, Math.ceil(Math.sqrt(values.length))));
  const width = (max - min) / effectiveBins;
  const counts = new Array<number>(effectiveBins).fill(0);

  for (const v of values) {
    const rawIdx = Math.floor((v - min) / width);
    const idx = Math.min(effectiveBins - 1, Math.max(0, rawIdx));
    counts[idx]++;
  }

  return counts.map((count, idx) => {
    const start = min + idx * width;
    const end = start + width;
    return {
      range: `${roundNum(start, 1)}–${roundNum(end, 1)}`,
      start: roundNum(start, 2),
      end: roundNum(end, 2),
      count,
      pct: roundNum((count / values.length) * 100, 1),
    };
  });
}

function formatPeriodKey(d: Date, granularity: 'day' | 'week' | 'month'): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  if (granularity === 'month') return `${y}-${m}`;
  if (granularity === 'week') {
    const copy = new Date(Date.UTC(y, d.getUTCMonth(), d.getUTCDate()));
    const dayOfWeek = copy.getUTCDay() || 7;
    copy.setUTCDate(copy.getUTCDate() - dayOfWeek + 1);
    const wy = copy.getUTCFullYear();
    const wm = String(copy.getUTCMonth() + 1).padStart(2, '0');
    const wd = String(copy.getUTCDate()).padStart(2, '0');
    return `${wy}-${wm}-${wd}`;
  }
  return `${y}-${m}-${day}`;
}

export function analyzeTrend(
  rows: DataRow[],
  dateColumn: string,
  metricColumn: string,
  aggregation: 'mean' | 'sum' | 'median' | 'count' = 'mean',
  requestedGranularity?: 'day' | 'week' | 'month',
  filterColumn?: string,
  filterValue?: string
): TrendAnalysis | null {
  const parsed: Array<{ date: Date; value: number }> = [];
  for (const r of rows) {
    if (filterColumn && filterValue !== undefined) {
      if (String(r[filterColumn] ?? '').toLowerCase() !== filterValue.toLowerCase()) continue;
    }
    const d = parseDateValue(r[dateColumn]);
    const v = aggregation === 'count' ? 1 : parseNumericValue(r[metricColumn]);
    if (d !== null && v !== null) {
      parsed.push({ date: d, value: v });
    }
  }
  if (parsed.length < 2) return null;

  parsed.sort((a, b) => a.date.getTime() - b.date.getTime());
  const spanDays =
    (parsed[parsed.length - 1].date.getTime() - parsed[0].date.getTime()) / (1000 * 60 * 60 * 24);
  const granularity: 'day' | 'week' | 'month' =
    requestedGranularity ?? (spanDays > 180 ? 'month' : spanDays > 45 ? 'week' : 'day');

  const buckets = new Map<string, number[]>();
  for (const item of parsed) {
    const key = formatPeriodKey(item.date, granularity);
    const list = buckets.get(key) ?? [];
    list.push(item.value);
    buckets.set(key, list);
  }

  const orderedKeys = Array.from(buckets.keys()).sort();
  if (orderedKeys.length < 2) return null;

  const rawPoints = orderedKeys.map((period) => {
    const vals = buckets.get(period)!;
    let value = 0;
    if (aggregation === 'sum' || aggregation === 'count') {
      value = vals.reduce((a, b) => a + b, 0);
    } else if (aggregation === 'median') {
      value = quantile([...vals].sort((a, b) => a - b), 0.5);
    } else {
      value = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    return { period, value: roundNum(value, 2), count: vals.length };
  });

  const xs = rawPoints.map((_, i) => i);
  const ys = rawPoints.map((p) => p.value);
  const { slope, intercept } = pearsonCore(xs, ys);

  const points: TrendPoint[] = rawPoints.map((p, idx) => {
    const start = Math.max(0, idx - 2);
    const window = rawPoints.slice(start, idx + 1);
    const movingAvg = window.reduce((s, w) => s + w.value, 0) / window.length;
    return {
      ...p,
      movingAvg: roundNum(movingAvg, 2),
      trendLine: roundNum(slope * idx + intercept, 2),
    };
  });

  const first = points[0].value;
  const last = points[points.length - 1].value;
  const percentChange = first !== 0 ? roundNum(((last - first) / Math.abs(first)) * 100, 1) : 0;

  let peak = points[0];
  let trough = points[0];
  for (const p of points) {
    if (p.value > peak.value) peak = p;
    if (p.value < trough.value) trough = p;
  }

  const valStats = computeNumericStats(ys);
  const relativeSlope = valStats.mean !== 0 ? (slope * points.length) / Math.abs(valStats.mean) : 0;
  const direction: TrendAnalysis['direction'] =
    Math.abs(relativeSlope) < 0.04 ? 'Stable' : slope > 0 ? 'Upward' : 'Downward';

  return {
    dateColumn,
    metricColumn,
    aggregation,
    granularity,
    points,
    slopePerPeriod: roundNum(slope, 3),
    percentChange,
    direction,
    peakPeriod: peak.period,
    peakValue: peak.value,
    troughPeriod: trough.period,
    troughValue: trough.value,
    volatility: valStats.stdDev,
  };
}

export interface GroupAggregationResult {
  groupBy: string;
  metric: string;
  aggregation: 'mean' | 'median' | 'sum' | 'min' | 'max' | 'count';
  totalMatchedRows: number;
  groups: Array<{
    group: string;
    value: number;
    count: number;
    min: number;
    max: number;
    mean: number;
    median: number;
  }>;
}

export function computeGroupAggregation(
  rows: DataRow[],
  groupBy: string,
  metric: string,
  aggregation: 'mean' | 'median' | 'sum' | 'min' | 'max' | 'count' = 'mean',
  sortOrder: 'desc' | 'asc' = 'desc',
  limit = 15,
  filterColumn?: string,
  filterValue?: string
): GroupAggregationResult {
  const buckets = new Map<string, number[]>();
  let totalMatchedRows = 0;

  for (const r of rows) {
    if (filterColumn && filterValue !== undefined) {
      if (String(r[filterColumn] ?? '').toLowerCase() !== filterValue.toLowerCase()) continue;
    }
    const gVal = r[groupBy];
    if (isNullishValue(gVal)) continue;
    const key = String(gVal);
    if (aggregation === 'count') {
      totalMatchedRows++;
      const list = buckets.get(key) ?? [];
      list.push(1);
      buckets.set(key, list);
    } else {
      const num = parseNumericValue(r[metric]);
      if (num === null) continue;
      totalMatchedRows++;
      const list = buckets.get(key) ?? [];
      list.push(num);
      buckets.set(key, list);
    }
  }

  const groups = Array.from(buckets.entries()).map(([group, vals]) => {
    const sorted = [...vals].sort((a, b) => a - b);
    const sum = vals.reduce((a, b) => a + b, 0);
    const mean = sum / vals.length;
    const median = quantile(sorted, 0.5);
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    let value = mean;
    if (aggregation === 'sum') value = sum;
    else if (aggregation === 'median') value = median;
    else if (aggregation === 'min') value = min;
    else if (aggregation === 'max') value = max;
    else if (aggregation === 'count') value = vals.length;

    return {
      group,
      value: roundNum(value, 2),
      count: vals.length,
      min: roundNum(min, 2),
      max: roundNum(max, 2),
      mean: roundNum(mean, 2),
      median: roundNum(median, 2),
    };
  });

  groups.sort((a, b) => (sortOrder === 'asc' ? a.value - b.value : b.value - a.value));

  return {
    groupBy,
    metric,
    aggregation,
    totalMatchedRows,
    groups: groups.slice(0, Math.max(1, Math.min(50, limit))),
  };
}

export function buildQualityReport(
  rows: DataRow[],
  columns: ColumnProfile[],
  cleaningHistory: string[] = []
): DataQualityReport {
  const totalRows = rows.length;
  const totalColumns = columns.length;
  const totalCells = totalRows * totalColumns;
  const totalMissingCells = columns.reduce((s, c) => s + c.missingCount, 0);
  const completenessPct =
    totalCells > 0 ? roundNum(((totalCells - totalMissingCells) / totalCells) * 100, 2) : 100;

  const seenRows = new Set<string>();
  let duplicateRowCount = 0;
  for (const r of rows) {
    const signature = columns.map((c) => String(r[c.name] ?? '')).join('\u0001');
    if (seenRows.has(signature)) duplicateRowCount++;
    else seenRows.add(signature);
  }

  const constantColumns = columns.filter((c) => c.uniqueCount <= 1 && totalRows > 1).map((c) => c.name);

  let dateSpan: DataQualityReport['dateSpan'];
  const firstDateCol = columns.find((c) => c.type === 'date');
  if (firstDateCol) {
    const dates = rows
      .map((r) => parseDateValue(r[firstDateCol.name]))
      .filter((d): d is Date => d !== null)
      .sort((a, b) => a.getTime() - b.getTime());
    if (dates.length >= 2) {
      const start = dates[0].toISOString().slice(0, 10);
      const end = dates[dates.length - 1].toISOString().slice(0, 10);
      const days = Math.round((dates[dates.length - 1].getTime() - dates[0].getTime()) / (1000 * 60 * 60 * 24));
      dateSpan = { column: firstDateCol.name, start, end, days };
    }
  }

  const issues: QualityIssue[] = [];
  if (duplicateRowCount > 0) {
    issues.push({
      id: 'dup-rows',
      severity: duplicateRowCount > totalRows * 0.05 ? 'critical' : 'warning',
      category: 'duplicates',
      message: `${duplicateRowCount} duplicate ${duplicateRowCount === 1 ? 'row' : 'rows'} detected (${roundNum((duplicateRowCount / Math.max(1, totalRows)) * 100, 1)}% of dataset).`,
      recommendation: 'Remove exact duplicate rows before computing totals or averages.',
    });
  }

  for (const col of columns) {
    if (col.missingCount > 0) {
      issues.push({
        id: `missing-${col.name}`,
        severity: col.missingPct >= 15 ? 'critical' : col.missingPct >= 3 ? 'warning' : 'info',
        category: 'missing',
        column: col.name,
        message: `${col.name} has ${col.missingCount} missing ${col.missingCount === 1 ? 'value' : 'values'} (${col.missingPct}%).`,
        recommendation:
          col.type === 'numeric'
            ? 'Impute missing numeric values with the column median or exclude nulls during aggregation.'
            : 'Fill blank categorical entries with "Unknown" or filter incomplete records.',
      });
    }
  }

  for (const colName of constantColumns) {
    issues.push({
      id: `const-${colName}`,
      severity: 'info',
      category: 'constant',
      column: colName,
      message: `${colName} contains only a single unique value across all rows.`,
      recommendation: 'Exclude from correlation or variance modeling.',
    });
  }

  return {
    totalRows,
    totalColumns,
    completenessPct,
    totalMissingCells,
    duplicateRowCount,
    constantColumns,
    dateSpan,
    issues,
    cleaningHistory,
  };
}

export function cleanDatasetRows(
  rows: DataRow[],
  headers: string[],
  options: { dropDuplicates?: boolean; fillNumericWithMedian?: boolean; fillCategoricalUnknown?: boolean }
): { rows: DataRow[]; actionsApplied: string[] } {
  let working = rows.map((r) => ({ ...r }));
  const actionsApplied: string[] = [];

  if (options.dropDuplicates) {
    const seen = new Set<string>();
    const deduped: DataRow[] = [];
    for (const r of working) {
      const sig = headers.map((h) => String(r[h] ?? '')).join('\u0001');
      if (!seen.has(sig)) {
        seen.add(sig);
        deduped.push(r);
      }
    }
    const removed = working.length - deduped.length;
    if (removed > 0) {
      working = deduped;
      actionsApplied.push(`Removed ${removed} duplicate ${removed === 1 ? 'row' : 'rows'}`);
    }
  }

  const profiles = profileColumns(working, headers);

  if (options.fillNumericWithMedian) {
    let filledTotal = 0;
    for (const col of profiles) {
      if (col.type === 'numeric' && col.missingCount > 0 && col.numericStats) {
        const med = col.numericStats.median;
        for (const r of working) {
          if (isNullishValue(r[col.name])) {
            r[col.name] = med;
            filledTotal++;
          }
        }
      }
    }
    if (filledTotal > 0) {
      actionsApplied.push(`Imputed ${filledTotal} missing numeric cells with column medians`);
    }
  }

  if (options.fillCategoricalUnknown) {
    let filledCat = 0;
    for (const col of profiles) {
      if (col.type === 'categorical' && col.missingCount > 0) {
        for (const r of working) {
          if (isNullishValue(r[col.name])) {
            r[col.name] = 'Unknown';
            filledCat++;
          }
        }
      }
    }
    if (filledCat > 0) {
      actionsApplied.push(`Filled ${filledCat} blank categorical values with "Unknown"`);
    }
  }

  return { rows: working, actionsApplied };
}

export function generateSuggestedQuestions(
  columns: ColumnProfile[],
  correlations: CorrelationPair[]
): string[] {
  const numCols = columns.filter((c) => c.type === 'numeric');
  const catCols = columns.filter(
    (c) => c.type === 'categorical' && c.uniqueCount >= 2 && c.uniqueCount <= 40
  );
  const dateCol = columns.find((c) => c.type === 'date');
  const questions: string[] = [];

  // Special natural questions if AQI + City + Temperature exist (matches the classic example)
  const hasCity = catCols.find((c) => c.name.toLowerCase() === 'city');
  const hasAqi = numCols.find((c) => c.name.toLowerCase() === 'aqi');
  const hasTemp = numCols.find((c) => c.name.toLowerCase().includes('temp'));

  if (hasCity && hasAqi) {
    questions.push(`Which ${hasCity.name.toLowerCase()} has the highest average ${hasAqi.name}?`);
  } else if (catCols[0] && numCols[0]) {
    questions.push(`Which ${catCols[0].name} has the highest average ${numCols[0].name}?`);
  }

  if (hasAqi && hasTemp) {
    questions.push(`Is ${hasAqi.name} correlated with ${hasTemp.name.toLowerCase()}?`);
  } else if (correlations[0]) {
    questions.push(`Is ${correlations[0].colA} correlated with ${correlations[0].colB}?`);
  } else if (numCols.length >= 2) {
    questions.push(`Is ${numCols[0].name} correlated with ${numCols[1].name}?`);
  }

  if (hasAqi) {
    questions.push(`Are there any unusual ${hasAqi.name} values or outliers?`);
  } else if (numCols[0]) {
    questions.push(`Are there any unusual ${numCols[0].name} values or outliers?`);
  }

  if (dateCol && numCols[0]) {
    questions.push('Explain the major trends in this dataset.');
  } else {
    questions.push('Summarize the key patterns and quality issues in this dataset.');
  }

  return questions.slice(0, 4);
}

export function buildDatasetProfile(
  id: string,
  name: string,
  rows: DataRow[],
  headers: string[],
  source: 'upload' | 'sample',
  description?: string,
  cleaningHistory: string[] = []
): DatasetProfile {
  const columns = profileColumns(rows, headers);
  const quality = buildQualityReport(rows, columns, cleaningHistory);
  const correlations = computeCorrelationMatrix(rows, columns);

  const numericCols = columns.filter((c) => c.type === 'numeric');
  const outlierSummaries = numericCols.map((col) => {
    const analysis = detectOutliersForColumn(rows, col.name);
    const maxZScore =
      analysis.outliers.length > 0
        ? Math.max(...analysis.outliers.map((o) => Math.abs(o.zScore)))
        : 0;
    return {
      column: col.name,
      iqrCount: analysis.iqrOutlierCount,
      zScoreCount: analysis.zScoreOutlierCount,
      combinedCount: analysis.combinedOutlierCount,
      outlierPct: analysis.outlierPct,
      maxZScore: roundNum(maxZScore, 2),
    };
  });

  // Add outlier issue summary to quality report if notable anomalies exist
  const topOutlierCol = [...outlierSummaries].sort((a, b) => b.combinedCount - a.combinedCount)[0];
  if (topOutlierCol && topOutlierCol.combinedCount > 0) {
    quality.issues.push({
      id: `outliers-${topOutlierCol.column}`,
      severity: topOutlierCol.outlierPct >= 5 ? 'warning' : 'info',
      category: 'outliers',
      column: topOutlierCol.column,
      message: `${topOutlierCol.combinedCount} statistical ${topOutlierCol.combinedCount === 1 ? 'outlier' : 'outliers'} flagged in ${topOutlierCol.column} (peak |z| = ${topOutlierCol.maxZScore}).`,
      recommendation: 'Inspect anomalies in the Outliers view to verify genuine extreme events vs. sensor/entry errors.',
    });
  }

  const dateCol = columns.find((c) => c.type === 'date');
  const defaultTrend =
    dateCol && numericCols[0] ? analyzeTrend(rows, dateCol.name, numericCols[0].name) : null;

  const suggestedQuestions = generateSuggestedQuestions(columns, correlations);

  return {
    id,
    name,
    description,
    source,
    uploadedAt: new Date().toISOString(),
    rowCount: rows.length,
    columnCount: headers.length,
    columns,
    quality,
    correlations,
    outlierSummaries,
    defaultTrend,
    previewRows: rows.slice(0, 120),
    suggestedQuestions,
  };
}
