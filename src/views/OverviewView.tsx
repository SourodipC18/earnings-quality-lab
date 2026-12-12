import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Info, PenLine, Plus, TrendingDown, TrendingUp } from 'lucide-react';
import { formatMoney, formatPercent, UNIT_LABELS } from '../engine';
import type { Company, PeriodAnalysis } from '../engine';
import { ClickableFigure } from '../components/ClickableFigure';
import { EarningsVsCashChart, WaterfallBridgeChart } from '../components/Charts';
import type { InspectedFigure } from '../components/ProvenanceDrawer';

interface OverviewViewProps {
  company: Company;
  analyses: PeriodAnalysis[];
  selectedAnalysis: PeriodAnalysis | null;
  onSelectYear: (year: number) => void;
  onInspect: (figure: InspectedFigure) => void;
  onOpenImport: (mode: 'spreadsheet' | 'manual') => void;
}

export function OverviewView({
  company,
  analyses,
  selectedAnalysis,
  onSelectYear,
  onInspect,
  onOpenImport,
}: OverviewViewProps) {
  if (!selectedAnalysis || analyses.length === 0) {
    return (
      <div className="panel">
        <div className="panel-body" style={{ padding: 36, textAlign: 'center', maxWidth: 600, margin: '0 auto' }}>
          <h2 className="serif" style={{ margin: '0 0 8px', fontSize: 22 }}>
            No financial statements recorded for {company.name}
          </h2>
          <p style={{ margin: '0 0 20px', fontSize: 13.5, color: 'var(--ink-secondary)' }}>
            Import an Excel (.xlsx) or CSV statement, or enter at least Net Income and Operating Cash Flow manually for
            one fiscal period. Units: {company.currency} {UNIT_LABELS[company.unitScale]}.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => onOpenImport('spreadsheet')}>
              <FileSpreadsheet size={15} /> Import spreadsheet
            </button>
            <button type="button" className="btn" onClick={() => onOpenImport('manual')}>
              <PenLine size={15} /> Enter manually
            </button>
            <button
              type="button"
              className="btn"
              onClick={async () => {
                const { downloadTemplateXlsx } = await import('../import');
                downloadTemplateXlsx(true);
              }}
            >
              <Download size={15} /> Download .xlsx template
            </button>
          </div>
        </div>
      </div>
    );
  }

  const a = selectedAnalysis;
  const p = a.period;
  const fyLabel = p.periodLabel;
  const fmt = (v: number | null, signed = false) =>
    formatMoney(v, company.currency, company.unitScale, { signed });

  const conversionColor =
    a.cashConversion.status === 'valid'
      ? (a.cashConversion.ratio ?? 0) >= 0.9
        ? 'teal'
        : 'amber'
      : 'amber';

  const gapColor =
    a.profitToCashGap === null ? '' : a.profitToCashGap >= 0 ? 'teal' : 'amber';

  return (
    <div>
      {/* KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Net Income ({fyLabel})</span>
            <span className="badge badge-slate">Profit</span>
          </div>
          <div className="kpi-value">
            {a.netIncome !== null ? (
              <ClickableFigure
                figure={{
                  label: 'Net Income',
                  fiscalPeriod: fyLabel,
                  fiscalYearEndDate: p.fiscalYearEndDate,
                  normalizedValueFormatted: fmt(a.netIncome),
                  currency: company.currency,
                  unitScale: company.unitScale,
                  provenance: p.fields.netIncome?.provenance,
                }}
                onInspect={onInspect}
              >
                {fmt(a.netIncome)}
              </ClickableFigure>
            ) : (
              '—'
            )}
          </div>
          <div className="kpi-meta">
            {a.netIncomeYoy.status === 'valid' ? (
              <span
                className={`badge ${(a.netIncomeYoy.percentage ?? 0) >= 0 ? 'badge-teal' : 'badge-amber'}`}
              >
                {(a.netIncomeYoy.percentage ?? 0) >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                {a.netIncomeYoy.display} YoY
              </span>
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{a.netIncomeYoy.display}</span>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Operating Cash Flow</span>
            <span className="badge badge-teal">Cash</span>
          </div>
          <div className="kpi-value teal">
            {a.operatingCashFlow !== null ? (
              <ClickableFigure
                figure={{
                  label: 'Operating Cash Flow',
                  fiscalPeriod: fyLabel,
                  fiscalYearEndDate: p.fiscalYearEndDate,
                  normalizedValueFormatted: fmt(a.operatingCashFlow),
                  currency: company.currency,
                  unitScale: company.unitScale,
                  provenance: p.fields.operatingCashFlow?.provenance,
                }}
                onInspect={onInspect}
              >
                {fmt(a.operatingCashFlow)}
              </ClickableFigure>
            ) : (
              '—'
            )}
          </div>
          <div className="kpi-meta">
            {a.ocfYoy.status === 'valid' ? (
              <span
                className={`badge ${(a.ocfYoy.percentage ?? 0) >= 0 ? 'badge-teal' : 'badge-amber'}`}
              >
                {(a.ocfYoy.percentage ?? 0) >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                {a.ocfYoy.display} YoY
              </span>
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{a.ocfYoy.display}</span>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Cash Conversion</span>
            <span className="num" style={{ fontSize: 11, fontWeight: 500 }}>OCF / NI</span>
          </div>
          <div className={`kpi-value ${conversionColor}`}>
            <ClickableFigure
              figure={{
                label: 'Cash Conversion Ratio',
                fiscalPeriod: fyLabel,
                fiscalYearEndDate: p.fiscalYearEndDate,
                normalizedValueFormatted: a.cashConversion.display,
                currency: company.currency,
                unitScale: company.unitScale,
                formulaDescription: a.cashConversion.explanation,
              }}
              onInspect={onInspect}
            >
              {a.cashConversion.display}
            </ClickableFigure>
          </div>
          <div className="kpi-meta">
            {a.ocfMargin !== null ? (
              <span>
                OCF Margin: <strong className="num">{formatPercent(a.ocfMargin)}</strong>
              </span>
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {a.cashConversion.status === 'valid' ? 'Operating cash per $1 profit' : a.cashConversion.status.replace('_', ' ')}
              </span>
            )}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Profit-to-Cash Gap</span>
            <span className="num" style={{ fontSize: 11, fontWeight: 500 }}>OCF − NI</span>
          </div>
          <div className={`kpi-value ${gapColor}`}>
            {a.profitToCashGap !== null ? (
              <ClickableFigure
                figure={{
                  label: 'Profit-to-Cash Gap',
                  fiscalPeriod: fyLabel,
                  fiscalYearEndDate: p.fiscalYearEndDate,
                  normalizedValueFormatted: fmt(a.profitToCashGap, true),
                  currency: company.currency,
                  unitScale: company.unitScale,
                  formulaDescription: `Operating Cash Flow (${fmt(a.operatingCashFlow)}) − Net Income (${fmt(a.netIncome)}) = ${fmt(a.profitToCashGap, true)}`,
                }}
                onInspect={onInspect}
              >
                {fmt(a.profitToCashGap, true)}
              </ClickableFigure>
            ) : (
              '—'
            )}
          </div>
          <div className="kpi-meta">
            {a.hasMaterialUnexplained && a.unexplainedAdjustment !== null ? (
              <span className="badge badge-amber">
                <AlertTriangle size={11} /> Unexplained: {fmt(a.unexplainedAdjustment, true)}
              </span>
            ) : a.bridgeSteps.length > 2 ? (
              <span className="badge badge-teal">
                <CheckCircle2 size={11} /> Bridge reconciled (0 residual)
              </span>
            ) : (
              <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>Add CF adjustments to bridge</span>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Year Trend Chart + Most Material Finding */}
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Reported Profit vs. Operating Cash Flow</h2>
              <p className="panel-subtitle">
                {company.currency} {UNIT_LABELS[company.unitScale]} · Click any fiscal year bar to focus analysis
              </p>
            </div>
            <div style={{ display: 'flex', gap: 12, fontSize: 12 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: '#334155', display: 'inline-block' }} />
                Net Income
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: '#0F766E', display: 'inline-block' }} />
                Operating Cash Flow
              </span>
            </div>
          </div>
          <div className="panel-body">
            <EarningsVsCashChart
              analyses={analyses}
              currency={company.currency}
              unitScale={company.unitScale}
              selectedYear={p.fiscalYear}
              onSelectYear={onSelectYear}
            />
          </div>
        </section>

        <section className="panel" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Most Material Finding ({fyLabel})</h2>
              <p className="panel-subtitle">Rule-based synthesis · FYE {p.fiscalYearEndDate}</p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => onOpenImport('spreadsheet')}>
              <Plus size={13} /> Add period
            </button>
          </div>
          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1 }}>
            {a.headlineFinding && (
              <div className={`finding-card ${a.headlineFinding.severity}`}>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 6 }}>
                  {a.headlineFinding.title}
                </div>
                <p style={{ margin: 0, fontSize: 13.5, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>
                  {a.headlineFinding.summary}
                </p>
                {a.headlineFinding.citations.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                    {a.headlineFinding.citations.map((cit, idx) => (
                      <ClickableFigure
                        key={`${cit.label}-${idx}`}
                        figure={{
                          label: cit.label,
                          fiscalPeriod: `FY${cit.fiscalYear}`,
                          fiscalYearEndDate: p.fiscalYearEndDate,
                          normalizedValueFormatted: cit.formattedValue,
                          currency: company.currency,
                          unitScale: company.unitScale,
                          provenance: cit.metricKey ? p.fields[cit.metricKey]?.provenance : undefined,
                        }}
                        onInspect={onInspect}
                        className="num"
                      >
                        <span style={{ fontSize: 12 }}>
                          {cit.label}: <strong>{cit.formattedValue}</strong>
                        </span>
                      </ClickableFigure>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Supporting deterministic findings */}
            {a.findings
              .filter((f) => f.category !== 'headline')
              .map((finding) => (
                <div key={finding.id} className={`finding-card ${finding.severity}`} style={{ padding: '10px 13px' }}>
                  <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 3 }}>{finding.title}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>{finding.summary}</div>
                </div>
              ))}
          </div>
        </section>
      </div>

      {/* Profit-to-Cash Waterfall Bridge & Numerical Breakdown */}
      <div className="overview-bridge-grid">
        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Net Income → Operating Cash Flow Bridge ({fyLabel})</h2>
              <p className="panel-subtitle">
                Cash-flow statement sign convention · Click any bar to inspect source cell &amp; note
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, fontSize: 11.5 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: '#14B8A6', display: 'inline-block' }} />
                + Cash lift
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: '#D97706', display: 'inline-block' }} />
                − Cash drag
              </span>
              {a.hasMaterialUnexplained && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 9, height: 9, borderRadius: 2, background: '#B45309', display: 'inline-block' }} />
                  Unexplained
                </span>
              )}
            </div>
          </div>
          <div className="panel-body">
            {a.bridgeSteps.length > 0 ? (
              <WaterfallBridgeChart
                steps={a.bridgeSteps}
                currency={company.currency}
                unitScale={company.unitScale}
                fiscalPeriod={fyLabel}
                fiscalYearEndDate={p.fiscalYearEndDate}
                onInspectStep={onInspect}
              />
            ) : (
              <div style={{ padding: 24, textAlign: 'center', color: 'var(--ink-muted)' }}>
                Enter Net Income and Operating Cash Flow for {fyLabel} to render the bridge.
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Reconciliation Schedule ({fyLabel})</h2>
              <p className="panel-subtitle">Click any figure to inspect original unit &amp; provenance</p>
            </div>
          </div>
          <div className="table-scroll">
            <table className="fin-table">
              <thead>
                <tr>
                  <th>Bridge Component</th>
                  <th className="right">Amount ({company.currency})</th>
                  <th className="right">Running Total</th>
                </tr>
              </thead>
              <tbody>
                {a.bridgeSteps.map((step) => {
                  const isStartOrEnd = step.kind === 'start' || step.kind === 'end';
                  const isUnexplained = step.kind === 'unexplained';
                  return (
                    <tr
                      key={step.id}
                      className={isStartOrEnd ? 'total-row' : undefined}
                      style={isUnexplained ? { background: '#FFFBEB' } : undefined}
                    >
                      <td style={{ fontWeight: isStartOrEnd || isUnexplained ? 600 : 400 }}>
                        {step.label}
                        {isUnexplained && (
                          <span className="badge badge-amber" style={{ marginLeft: 6 }}>
                            Residual
                          </span>
                        )}
                      </td>
                      <td
                        className="right num"
                        style={{
                          color: isUnexplained
                            ? 'var(--amber-dark)'
                            : !isStartOrEnd && step.amount < 0
                            ? 'var(--amber-dark)'
                            : !isStartOrEnd && step.amount > 0
                            ? 'var(--teal-dark)'
                            : 'var(--ink)',
                        }}
                      >
                        <ClickableFigure
                          figure={{
                            label: step.label,
                            fiscalPeriod: fyLabel,
                            fiscalYearEndDate: p.fiscalYearEndDate,
                            normalizedValueFormatted: fmt(step.amount, !isStartOrEnd),
                            currency: company.currency,
                            unitScale: company.unitScale,
                            provenance: step.provenance,
                            formulaDescription: isUnexplained
                              ? 'Reported Operating Cash Flow − (Net Income + Sum of Mapped Cash Flow Adjustments)'
                              : undefined,
                          }}
                          onInspect={onInspect}
                        >
                          {fmt(step.amount, !isStartOrEnd)}
                        </ClickableFigure>
                      </td>
                      <td className="right num" style={{ color: 'var(--ink-secondary)' }}>
                        {fmt(step.runningTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Missing Optional Inputs / Unlocked Analyses */}
      {a.missingHints.length > 0 && (
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">
              <Info size={15} style={{ color: 'var(--ink-muted)' }} /> Statement Completeness &amp; Optional Fields ({fyLabel})
            </h2>
          </div>
          <div className="panel-body">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
              {a.missingHints.map((hint) => (
                <div
                  key={hint.key}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border)',
                    background: hint.suppressed ? '#f4f2ec' : 'var(--bg-canvas)',
                    opacity: hint.suppressed ? 0.78 : 1,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    <strong style={{ fontSize: 12.5 }}>{hint.label}</strong>
                    <span className={`badge ${hint.suppressed ? 'badge-slate' : 'badge-amber'}`}>
                      {hint.suppressed ? 'Suppressed' : 'Optional'}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {hint.suppressed ? hint.suppressionReason : `Unlocks: ${hint.unlocks}`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
