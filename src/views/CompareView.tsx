import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowLeftRight, Info } from 'lucide-react';
import {
  analyzeCompanyHistory,
  formatMoney,
  formatPercent,
  UNIT_LABELS,
} from '../engine';
import type { Company, FiscalPeriodRecord, PeriodAnalysis } from '../engine';

interface CompareViewProps {
  companies: Company[];
  periodsByCompany: Record<string, FiscalPeriodRecord[]>;
  initialCompanyId: string | null;
}

export function CompareView({
  companies,
  periodsByCompany,
  initialCompanyId,
}: CompareViewProps) {
  const [leftId, setLeftId] = useState<string>(initialCompanyId ?? companies[0]?.id ?? '');
  const [rightId, setRightId] = useState<string>(
    companies.find((c) => c.id !== (initialCompanyId ?? companies[0]?.id))?.id ?? companies[0]?.id ?? ''
  );

  useEffect(() => {
    if (companies.length === 0) return;
    if (!companies.some((c) => c.id === leftId)) {
      setLeftId(initialCompanyId ?? companies[0].id);
    }
    if (!companies.some((c) => c.id === rightId)) {
      setRightId(companies.find((c) => c.id !== leftId)?.id ?? companies[0].id);
    }
  }, [companies, leftId, rightId, initialCompanyId]);

  const leftCompany = companies.find((c) => c.id === leftId) ?? null;
  const rightCompany = companies.find((c) => c.id === rightId) ?? null;

  const leftAnalyses = useMemo(
    () =>
      leftCompany
        ? analyzeCompanyHistory(leftCompany, periodsByCompany[leftCompany.id] ?? [])
        : [],
    [leftCompany, periodsByCompany]
  );

  const rightAnalyses = useMemo(
    () =>
      rightCompany
        ? analyzeCompanyHistory(rightCompany, periodsByCompany[rightCompany.id] ?? [])
        : [],
    [rightCompany, periodsByCompany]
  );

  const unifiedYears = useMemo(() => {
    const yearSet = new Set<number>();
    leftAnalyses.forEach((a) => yearSet.add(a.period.fiscalYear));
    rightAnalyses.forEach((a) => yearSet.add(a.period.fiscalYear));
    if (yearSet.size === 0) return [];
    const sorted = Array.from(yearSet).sort((a, b) => a - b);
    // Include intermediate missing calendar years between min and max so gaps are explicitly visible
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const fullRange: number[] = [];
    for (let y = min; y <= max; y++) {
      fullRange.push(y);
    }
    return fullRange;
  }, [leftAnalyses, rightAnalyses]);

  if (companies.length < 2) {
    return (
      <div className="panel">
        <div className="panel-body" style={{ padding: 32, textAlign: 'center', maxWidth: 560, margin: '0 auto' }}>
          <h2 className="serif" style={{ margin: '0 0 8px', fontSize: 21 }}>
            Add a second company to compare
          </h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            Side-by-side comparison requires at least two saved companies. Use "+ Add company" in the top bar or load
            the bundled demo companies.
          </p>
        </div>
      </div>
    );
  }

  if (!leftCompany || !rightCompany) return null;

  const differentCurrency = leftCompany.currency !== rightCompany.currency;
  const differentFye = leftCompany.fiscalYearEndMonthDay !== rightCompany.fiscalYearEndMonthDay;

  const leftByYear = new Map<number, PeriodAnalysis>(leftAnalyses.map((a) => [a.period.fiscalYear, a]));
  const rightByYear = new Map<number, PeriodAnalysis>(rightAnalyses.map((a) => [a.period.fiscalYear, a]));

  const chartData = unifiedYears.map((fy) => {
    const l = leftByYear.get(fy);
    const r = rightByYear.get(fy);
    return {
      periodLabel: `FY${fy}`,
      fiscalYear: fy,
      leftConversion: l?.cashConversion.status === 'valid' ? l.cashConversion.ratio : null,
      rightConversion: r?.cashConversion.status === 'valid' ? r.cashConversion.ratio : null,
      leftStatus: l ? l.cashConversion.display : 'Not reported',
      rightStatus: r ? r.cashConversion.display : 'Not reported',
      leftFye: l?.period.fiscalYearEndDate ?? 'Missing year',
      rightFye: r?.period.fiscalYearEndDate ?? 'Missing year',
    };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Company Selection & Currency/FYE Notice */}
      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <div className="form-field" style={{ flex: '1 1 250px' }}>
              <label className="form-label" htmlFor="cmp-left">
                Company A (Slate)
              </label>
              <select
                id="cmp-left"
                className="select"
                value={leftId}
                onChange={(e) => setLeftId(e.target.value)}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.ticker ? `(${c.ticker})` : ''} · {c.currency} · FYE {c.fiscalYearEndMonthDay}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              style={{ marginTop: 18 }}
              onClick={() => {
                setLeftId(rightId);
                setRightId(leftId);
              }}
              aria-label="Swap companies"
            >
              <ArrowLeftRight size={14} />
            </button>

            <div className="form-field" style={{ flex: '1 1 250px' }}>
              <label className="form-label" htmlFor="cmp-right">
                Company B (Teal)
              </label>
              <select
                id="cmp-right"
                className="select"
                value={rightId}
                onChange={(e) => setRightId(e.target.value)}
              >
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.ticker ? `(${c.ticker})` : ''} · {c.currency} · FYE {c.fiscalYearEndMonthDay}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className={`finding-card ${differentCurrency || differentFye ? 'attention' : 'neutral'}`}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5 }}>
              <Info size={15} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Comparison Basis:</strong>{' '}
                {differentCurrency ? (
                  <>
                    Reporting currencies differ (<strong>{leftCompany.currency}</strong> vs.{' '}
                    <strong>{rightCompany.currency}</strong>). Charts default to dimensionless ratios (cash conversion
                    &amp; growth rates), and monetary amounts are shown separately in each company&apos;s own currency—never
                    silently converted or combined.
                  </>
                ) : (
                  <>
                    Both companies report in <strong>{leftCompany.currency}</strong>. Cash conversion ratios and
                    comparable YoY growth rates are aligned alongside each period&apos;s exact fiscal year-end date.
                  </>
                )}
                {differentFye && (
                  <>
                    {' '}
                    Fiscal calendars also differ (FYE{' '}
                    <span className="num">{leftCompany.fiscalYearEndMonthDay}</span> vs.{' '}
                    <span className="num">{rightCompany.fiscalYearEndMonthDay}</span>); exact FYE dates are listed per
                    row below.
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Side-by-Side Cash Conversion Ratio Chart */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Cash Conversion Multiple Comparison (OCF / Net Income)</h2>
            <p className="panel-subtitle">
              Currency-neutral ratio · Missing or non-meaningful loss years appear as explicit gaps
            </p>
          </div>
          <div style={{ display: 'flex', gap: 14, fontSize: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#334155', display: 'inline-block' }} />
              {leftCompany.name}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#0F766E', display: 'inline-block' }} />
              {rightCompany.name}
            </span>
          </div>
        </div>
        <div className="panel-body">
          {unifiedYears.length === 0 ? (
            <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-muted)' }}>
              Neither selected company has recorded fiscal periods yet.
            </div>
          ) : (
            <div style={{ width: '100%', height: 280 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 22, right: 16, left: 4, bottom: 4 }} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E0D6" vertical={false} />
                  <XAxis dataKey="periodLabel" tick={{ fontSize: 12, fill: '#474D59' }} tickLine={false} />
                  <YAxis
                    tick={{ fontSize: 11.5, fill: '#6C727F' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                    tickFormatter={(v: number) => `${v.toFixed(1)}×`}
                  />
                  <ReferenceLine y={1} stroke="#0F766E" strokeDasharray="4 4" label={{ value: '1.0×', position: 'insideTopRight', fontSize: 11, fill: '#0F766E' }} />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as (typeof chartData)[number];
                      return (
                        <div
                          style={{
                            background: '#FCFBF8',
                            border: '1px solid #C5BDB0',
                            borderRadius: 6,
                            padding: '8px 10px',
                            fontSize: 12,
                          }}
                        >
                          <div style={{ fontWeight: 600, marginBottom: 4 }}>{row.periodLabel}</div>
                          <div>
                            {leftCompany.name} ({row.leftFye}): <strong className="num">{row.leftStatus}</strong>
                          </div>
                          <div style={{ color: '#0F766E' }}>
                            {rightCompany.name} ({row.rightFye}): <strong className="num">{row.rightStatus}</strong>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="leftConversion"
                    name={leftCompany.name}
                    fill="#334155"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                    maxBarSize={34}
                  >
                    <LabelList
                      dataKey="leftConversion"
                      position="top"
                      formatter={(v: number | null) => (v !== null ? `${v.toFixed(2)}×` : '')}
                      style={{ fontSize: 10.5, fill: '#334155', fontFamily: 'IBM Plex Mono' }}
                    />
                  </Bar>
                  <Bar
                    dataKey="rightConversion"
                    name={rightCompany.name}
                    fill="#0F766E"
                    radius={[3, 3, 0, 0]}
                    isAnimationActive={false}
                    maxBarSize={34}
                  >
                    <LabelList
                      dataKey="rightConversion"
                      position="top"
                      formatter={(v: number | null) => (v !== null ? `${v.toFixed(2)}×` : '')}
                      style={{ fontSize: 10.5, fill: '#0F766E', fontFamily: 'IBM Plex Mono', fontWeight: 600 }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Detailed Side-by-Side Table */}
      <section className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Side-by-Side Period Comparison</h2>
            <p className="panel-subtitle">
              {leftCompany.name} ({leftCompany.currency} {UNIT_LABELS[leftCompany.unitScale]}) vs. {rightCompany.name} (
              {rightCompany.currency} {UNIT_LABELS[rightCompany.unitScale]})
            </p>
          </div>
        </div>
        <div className="table-scroll">
          <table className="fin-table">
            <thead>
              <tr>
                <th>Fiscal Year</th>
                <th>{leftCompany.name} FYE</th>
                <th className="right">Conv. (A)</th>
                <th className="right">NI YoY (A)</th>
                <th className="right">OCF YoY (A)</th>
                <th className="right">OCF ({leftCompany.currency})</th>
                <th>{rightCompany.name} FYE</th>
                <th className="right">Conv. (B)</th>
                <th className="right">NI YoY (B)</th>
                <th className="right">OCF YoY (B)</th>
                <th className="right">OCF ({rightCompany.currency})</th>
              </tr>
            </thead>
            <tbody>
              {unifiedYears.map((fy) => {
                const l = leftByYear.get(fy);
                const r = rightByYear.get(fy);
                return (
                  <tr key={fy}>
                    <td style={{ fontWeight: 600 }}>FY{fy}</td>
                    <td className="num" style={{ fontSize: 12 }}>
                      {l ? l.period.fiscalYearEndDate : <span className="badge badge-amber">Missing</span>}
                    </td>
                    <td className="right num" style={{ fontWeight: 600 }}>
                      {l ? l.cashConversion.display : 'Not reported'}
                    </td>
                    <td className="right num">
                      {l
                        ? l.netIncomeYoy.status === 'valid'
                          ? formatPercent(l.netIncomeYoy.percentage, { signed: true })
                          : l.netIncomeYoy.display
                        : '—'}
                    </td>
                    <td className="right num">
                      {l
                        ? l.ocfYoy.status === 'valid'
                          ? formatPercent(l.ocfYoy.percentage, { signed: true })
                          : l.ocfYoy.display
                        : '—'}
                    </td>
                    <td className="right num">
                      {l ? formatMoney(l.operatingCashFlow, leftCompany.currency, leftCompany.unitScale) : '—'}
                    </td>
                    <td className="num" style={{ fontSize: 12 }}>
                      {r ? r.period.fiscalYearEndDate : <span className="badge badge-amber">Missing</span>}
                    </td>
                    <td className="right num" style={{ fontWeight: 600, color: 'var(--teal-dark)' }}>
                      {r ? r.cashConversion.display : 'Not reported'}
                    </td>
                    <td className="right num">
                      {r
                        ? r.netIncomeYoy.status === 'valid'
                          ? formatPercent(r.netIncomeYoy.percentage, { signed: true })
                          : r.netIncomeYoy.display
                        : '—'}
                    </td>
                    <td className="right num">
                      {r
                        ? r.ocfYoy.status === 'valid'
                          ? formatPercent(r.ocfYoy.percentage, { signed: true })
                          : r.ocfYoy.display
                        : '—'}
                    </td>
                    <td className="right num" style={{ color: 'var(--teal-dark)' }}>
                      {r ? formatMoney(r.operatingCashFlow, rightCompany.currency, rightCompany.unitScale) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
