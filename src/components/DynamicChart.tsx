import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type { ChartSpec } from '../shared/types';

interface DynamicChartProps {
  spec: ChartSpec;
  height?: number;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#FFFFFF',
  borderColor: '#E2E8F0',
  borderRadius: '8px',
  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
  fontSize: '12px',
  fontFamily: '"JetBrains Mono", monospace',
  color: '#0F172A',
};

function formatTickValue(val: unknown): string {
  if (typeof val === 'number') {
    if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
    if (Math.abs(val) >= 10_000) return `${(val / 1_000).toFixed(1)}k`;
    return Number.isInteger(val) ? String(val) : val.toFixed(1);
  }
  const s = String(val ?? '');
  return s.length > 14 ? `${s.slice(0, 13)}…` : s;
}

export function DynamicChart({ spec, height = 310 }: DynamicChartProps) {
  if (!spec.data || spec.data.length === 0) {
    return (
      <div className="flex h-52 items-center justify-center border border-slate-200 bg-slate-50/60 text-sm text-slate-500">
        No data points available for this visualization.
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{spec.title}</h4>
          {spec.subtitle && (
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{spec.subtitle}</p>
          )}
        </div>
      </div>

      <div style={{ width: '100%', height }} className="tabular-nums">
        <ResponsiveContainer width="100%" height="100%">
          {spec.chartType === 'bar' ? (
            <BarChart data={spec.data} margin={{ top: 10, right: 16, left: 4, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey={spec.xKey}
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
                interval={0}
                angle={spec.data.length > 7 ? -22 : 0}
                textAnchor={spec.data.length > 7 ? 'end' : 'middle'}
                height={spec.data.length > 7 ? 48 : 28}
              />
              <YAxis
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgba(37, 99, 235, 0.06)' }} />
              {spec.referenceLines?.map((ref, idx) => (
                <ReferenceLine
                  key={idx}
                  y={ref.y}
                  stroke={ref.color}
                  strokeDasharray="4 4"
                  label={{ value: ref.label, fill: ref.color, fontSize: 11, position: 'insideTopRight' }}
                />
              ))}
              {spec.series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={s.color || '#2563EB'}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={44}
                />
              ))}
            </BarChart>
          ) : spec.chartType === 'line' ? (
            <LineChart data={spec.data} margin={{ top: 10, right: 18, left: 4, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey={spec.xKey}
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
              {spec.series.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  activeDot={{ r: 5 }}
                />
              ))}
            </LineChart>
          ) : spec.chartType === 'area' ? (
            <AreaChart data={spec.data} margin={{ top: 10, right: 18, left: 4, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey={spec.xKey}
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              {spec.series.map((s) => (
                <Area
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  fill={s.color}
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
              ))}
            </AreaChart>
          ) : spec.chartType === 'scatter' ? (
            <ScatterChart margin={{ top: 12, right: 20, left: 6, bottom: 18 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                type="number"
                dataKey={spec.xKey}
                name={spec.xLabel || spec.xKey}
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
                label={
                  spec.xLabel
                    ? { value: spec.xLabel, position: 'insideBottom', offset: -10, fontSize: 11, fill: '#64748B' }
                    : undefined
                }
              />
              <YAxis
                type="number"
                dataKey={spec.series[0]?.key || 'y'}
                name={spec.yLabel || spec.series[0]?.label}
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={false}
                tickLine={false}
                width={54}
              />
              <ZAxis range={[44, 44]} />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                contentStyle={TOOLTIP_STYLE}
                formatter={(val, name) => [
                  typeof val === 'number' ? val.toFixed(2) : String(val ?? ''),
                  String(name),
                ]}
                labelFormatter={(_label, payload) => {
                  const pt = payload?.[0]?.payload as { label?: string } | undefined;
                  return pt?.label ? String(pt.label) : '';
                }}
              />
              {spec.referenceLines?.map((ref, idx) => (
                <ReferenceLine
                  key={idx}
                  y={ref.y}
                  stroke={ref.color}
                  strokeDasharray="4 4"
                  label={{ value: ref.label, fill: ref.color, fontSize: 11, position: 'insideTopRight' }}
                />
              ))}
              <Scatter name={spec.series[0]?.label || 'Observations'} data={spec.data} fill="#2563EB">
                {spec.data.map((entry, idx) => {
                  const isOutlier = Boolean(entry.isOutlier);
                  return (
                    <Cell
                      key={idx}
                      fill={isOutlier ? '#DC2626' : '#2563EB'}
                      fillOpacity={isOutlier ? 0.92 : 0.58}
                    />
                  );
                })}
              </Scatter>
            </ScatterChart>
          ) : (
            <ComposedChart data={spec.data} margin={{ top: 10, right: 18, left: 4, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <XAxis
                dataKey={spec.xKey}
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={{ stroke: '#CBD5E1' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#475569', fontSize: 11 }}
                tickFormatter={formatTickValue}
                axisLine={false}
                tickLine={false}
                width={52}
              />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
              {spec.referenceLines?.map((ref, idx) => (
                <ReferenceLine
                  key={idx}
                  y={ref.y}
                  stroke={ref.color}
                  strokeDasharray="4 4"
                  label={{ value: ref.label, fill: ref.color, fontSize: 11, position: 'insideTopRight' }}
                />
              ))}
              {spec.series.map((s) =>
                s.kind === 'bar' ? (
                  <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[3, 3, 0, 0]} />
                ) : (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={s.color}
                    strokeWidth={s.key === 'trendLine' ? 1.5 : 2.2}
                    strokeDasharray={s.key === 'trendLine' ? '5 4' : undefined}
                    dot={s.key === 'value' ? { r: 2.5 } : false}
                  />
                )
              )}
            </ComposedChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
