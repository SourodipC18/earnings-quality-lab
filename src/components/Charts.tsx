import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney, formatSignedNumber, UNIT_SHORT_SUFFIX } from '../engine';
import type { BridgeStep, PeriodAnalysis, UnitScale } from '../engine';
import type { InspectedFigure } from './ProvenanceDrawer';

interface EarningsVsCashChartProps {
  analyses: PeriodAnalysis[];
  currency: string;
  unitScale: UnitScale;
  selectedYear: number;
  onSelectYear?: (year: number) => void;
  compact?: boolean;
}

export function EarningsVsCashChart({
  analyses,
  currency,
  unitScale,
  selectedYear,
  onSelectYear,
  compact = false,
}: EarningsVsCashChartProps) {
  const data = analyses.map((a) => ({
    fiscalYear: a.period.fiscalYear,
    periodLabel: a.period.periodLabel,
    netIncome: a.netIncome ?? 0,
    operatingCashFlow: a.operatingCashFlow ?? 0,
    conversionLabel: a.cashConversion.status === 'valid' ? a.cashConversion.display : 'N/A',
    isSelected: a.period.fiscalYear === selectedYear,
  }));

  const height = compact ? 195 : 290;
  const suffix = UNIT_SHORT_SUFFIX[unitScale];

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 22, right: 14, left: 4, bottom: 4 }}
          barGap={4}
          onClick={(state) => {
            if (onSelectYear && state?.activePayload?.[0]?.payload?.fiscalYear) {
              onSelectYear(state.activePayload[0].payload.fiscalYear);
            }
          }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D6" vertical={false} />
          <XAxis
            dataKey="periodLabel"
            tick={{ fontSize: compact ? 10.5 : 12, fill: '#474D59' }}
            axisLine={{ stroke: '#C5BDB0' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: compact ? 10 : 11.5, fill: '#6C727F' }}
            axisLine={false}
            tickLine={false}
            width={compact ? 42 : 52}
            tickFormatter={(v: number) => `${v}${suffix}`}
          />
          <ReferenceLine y={0} stroke="#9CA3AF" strokeWidth={1} />
          <Tooltip
            cursor={{ fill: 'rgba(239, 236, 228, 0.5)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0].payload as (typeof data)[number];
              return (
                <div
                  style={{
                    background: '#FCFBF8',
                    border: '1px solid #C5BDB0',
                    borderRadius: 6,
                    padding: '8px 10px',
                    fontSize: 12,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                  }}
                >
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{row.periodLabel}</div>
                  <div>
                    Net Income:{' '}
                    <span className="num" style={{ fontWeight: 600 }}>
                      {formatMoney(row.netIncome, currency, unitScale)}
                    </span>
                  </div>
                  <div style={{ color: '#0F766E' }}>
                    Operating CF:{' '}
                    <span className="num" style={{ fontWeight: 600 }}>
                      {formatMoney(row.operatingCashFlow, currency, unitScale)}
                    </span>
                  </div>
                  <div style={{ color: '#6C727F', marginTop: 2 }}>
                    Cash Conversion: <span className="num">{row.conversionLabel}</span>
                  </div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="netIncome"
            name="Net Income"
            fill="#334155"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
            maxBarSize={compact ? 26 : 36}
          >
            {data.map((entry) => (
              <Cell
                key={`ni-${entry.fiscalYear}`}
                fill={entry.isSelected ? '#1E293B' : '#64748B'}
                cursor={onSelectYear ? 'pointer' : 'default'}
              />
            ))}
            <LabelList
              dataKey="netIncome"
              position="top"
              formatter={(v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
              style={{ fontSize: compact ? 9.5 : 11, fill: '#334155', fontFamily: 'IBM Plex Mono' }}
            />
          </Bar>
          <Bar
            dataKey="operatingCashFlow"
            name="Operating Cash Flow"
            fill="#0F766E"
            radius={[3, 3, 0, 0]}
            isAnimationActive={false}
            maxBarSize={compact ? 26 : 36}
          >
            {data.map((entry) => (
              <Cell
                key={`ocf-${entry.fiscalYear}`}
                fill={entry.isSelected ? '#0F766E' : '#2A9D8F'}
                cursor={onSelectYear ? 'pointer' : 'default'}
              />
            ))}
            <LabelList
              dataKey="operatingCashFlow"
              position="top"
              formatter={(v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))}
              style={{ fontSize: compact ? 9.5 : 11, fill: '#0F766E', fontWeight: 600, fontFamily: 'IBM Plex Mono' }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface WaterfallBridgeChartProps {
  steps: BridgeStep[];
  currency: string;
  unitScale: UnitScale;
  fiscalPeriod: string;
  fiscalYearEndDate: string;
  onInspectStep: (figure: InspectedFigure) => void;
}

export function WaterfallBridgeChart({
  steps,
  currency,
  unitScale,
  fiscalPeriod,
  fiscalYearEndDate,
  onInspectStep,
}: WaterfallBridgeChartProps) {
  const chartData = steps.map((step) => {
    const low = Math.min(step.barStart, step.barEnd);
    const high = Math.max(step.barStart, step.barEnd);
    return {
      ...step,
      range: [low, high] as [number, number],
      displayDelta:
        step.kind === 'start' || step.kind === 'end'
          ? Number.isInteger(step.amount)
            ? String(step.amount)
            : step.amount.toFixed(1)
          : formatSignedNumber(step.amount),
    };
  });

  function getStepFill(step: BridgeStep): string {
    if (step.kind === 'start') return '#334155';
    if (step.kind === 'end') return '#0F766E';
    if (step.kind === 'unexplained') return '#B45309';
    return step.amount >= 0 ? '#14B8A6' : '#D97706';
  }

  return (
    <div style={{ width: '100%', height: 295 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={chartData} margin={{ top: 24, right: 12, left: 4, bottom: 26 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D6" vertical={false} />
          <XAxis
            dataKey="label"
            interval={0}
            angle={chartData.length > 6 ? -18 : 0}
            textAnchor={chartData.length > 6 ? 'end' : 'middle'}
            height={chartData.length > 6 ? 46 : 28}
            tick={{ fontSize: 11, fill: '#474D59' }}
            axisLine={{ stroke: '#C5BDB0' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fontSize: 11.5, fill: '#6C727F' }}
            axisLine={false}
            tickLine={false}
            width={50}
            tickFormatter={(v: number) => `${v}${UNIT_SHORT_SUFFIX[unitScale]}`}
          />
          <ReferenceLine y={0} stroke="#9CA3AF" strokeWidth={1} />
          <Tooltip
            cursor={{ fill: 'rgba(239, 236, 228, 0.5)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const step = payload[0].payload as (typeof chartData)[number];
              return (
                <div
                  style={{
                    background: '#FCFBF8',
                    border: '1px solid #C5BDB0',
                    borderRadius: 6,
                    padding: '8px 10px',
                    fontSize: 12,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
                  }}
                >
                  <div style={{ fontWeight: 600 }}>{step.label}</div>
                  <div>
                    {step.kind === 'start' || step.kind === 'end' ? 'Level: ' : 'Adjustment: '}
                    <span className="num" style={{ fontWeight: 600 }}>
                      {formatMoney(step.amount, currency, unitScale, {
                        signed: step.kind !== 'start' && step.kind !== 'end',
                      })}
                    </span>
                  </div>
                  <div style={{ color: '#6C727F' }}>
                    Running total: <span className="num">{formatMoney(step.runningTotal, currency, unitScale)}</span>
                  </div>
                  <div style={{ color: '#0F766E', fontSize: 11, marginTop: 3 }}>
                    Click bar to inspect provenance
                  </div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="range"
            isAnimationActive={false}
            maxBarSize={42}
            onClick={(barData) => {
              const step = barData as unknown as BridgeStep;
              if (!step) return;
              onInspectStep({
                label: step.label,
                fiscalPeriod,
                fiscalYearEndDate,
                normalizedValueFormatted: formatMoney(step.amount, currency, unitScale, {
                  signed: step.kind === 'adjustment' || step.kind === 'unexplained',
                }),
                currency,
                unitScale,
                provenance: step.provenance,
                formulaDescription:
                  step.kind === 'unexplained'
                    ? 'Reported Operating Cash Flow − (Net Income + Sum of Mapped Cash Flow Adjustments)'
                    : undefined,
              });
            }}
          >
            {chartData.map((entry) => (
              <Cell key={entry.id} fill={getStepFill(entry)} cursor="pointer" />
            ))}
            <LabelList
              dataKey="displayDelta"
              position="top"
              style={{ fontSize: 11, fill: '#1A1D21', fontWeight: 600, fontFamily: 'IBM Plex Mono' }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
