import { Printer } from 'lucide-react';
import { formatMoney, formatPercent, UNIT_LABELS } from '../engine';
import type { Company, PeriodAnalysis } from '../engine';
import { EarningsVsCashChart } from '../components/Charts';

interface ReportViewProps {
  company: Company;
  analyses: PeriodAnalysis[];
  selectedAnalysis: PeriodAnalysis | null;
}

export function ReportView({ company, analyses, selectedAnalysis }: ReportViewProps) {
  if (!selectedAnalysis) {
    return (
      <div className="panel">
        <div className="panel-body" style={{ padding: 32, textAlign: 'center', color: 'var(--ink-muted)' }}>
          Import or enter at least one fiscal period for {company.name} to generate an Analyst Report.
        </div>
      </div>
    );
  }

  const a = selectedAnalysis;
  const p = a.period;
  const fmt = (v: number | null, signed = false) =>
    formatMoney(v, company.currency, company.unitScale, { signed });

  // Collect unique workbook/sheet/note provenance summaries for this period
  const sourceItems = new Set<string>();
  if (p.sourceNote) sourceItems.add(p.sourceNote);
  const allProvenances = [
    ...Object.values(p.fields).map((fv) => fv?.provenance),
    ...(p.customAdjustments ?? []).map((ca) => ca.provenance),
  ];
  allProvenances.forEach((prov) => {
    if (!prov) return;
    const parts: string[] = [];
    if (prov.workbook) parts.push(prov.workbook);
    if (prov.sheet) parts.push(prov.sheet);
    if (prov.cellRef) parts.push(`cell ${prov.cellRef}`);
    if (prov.note && prov.note !== p.sourceNote) parts.push(prov.note);
    if (parts.length > 0) {
      sourceItems.add(parts.join(' · '));
    }
  });

  return (
    <div>
      {/* Print Action Bar */}
      <div
        className="no-print"
        style={{
          maxWidth: 960,
          margin: '0 auto 14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
          One-page A4 print-ready summary for <strong>{company.name}</strong> ({p.periodLabel}). Full cell-level
          provenance remains inspectable in Statements.
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => window.print()}
        >
          <Printer size={15} /> Print / Save PDF
        </button>
      </div>

      {/* A4 Printable Sheet */}
      <article className="report-sheet" id="analyst-report-sheet">
        {/* Masthead */}
        <header
          style={{
            borderBottom: '2px solid var(--ink)',
            paddingBottom: 10,
            marginBottom: 12,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--teal-dark)' }}>
              Earnings Quality Lab · Analyst Summary
            </div>
            <h1 className="serif" style={{ margin: '2px 0 3px', fontSize: 23, fontWeight: 600, lineHeight: 1.15 }}>
              {company.name} {company.ticker ? `(${company.ticker})` : ''}
            </h1>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              {company.sector} · {company.entityType} · {company.currency} ({UNIT_LABELS[company.unitScale]})
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            {company.isDemo && (
              <div style={{ marginBottom: 4 }}>
                <span className="badge badge-demo">{company.demoBadgeText}</span>
              </div>
            )}
            <div className="num" style={{ fontSize: 14, fontWeight: 600 }}>
              {p.periodLabel}
            </div>
            <div className="num" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              FYE {p.fiscalYearEndDate}
            </div>
          </div>
        </header>

        {/* Headline Finding */}
        {a.headlineFinding && (
          <section className={`finding-card ${a.headlineFinding.severity}`} style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>
              {a.headlineFinding.title}
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-secondary)' }}>
              {a.headlineFinding.summary}
            </p>
          </section>
        )}

        {/* 4 Summary Metrics */}
        <section className="report-kpi-row">
          <div className="report-kpi-box">
            <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'var(--ink-muted)', fontWeight: 600 }}>
              Net Income
            </div>
            <div className="num" style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
              {fmt(a.netIncome)}
            </div>
            <div className="num" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
              YoY: {a.netIncomeYoy.status === 'valid' ? formatPercent(a.netIncomeYoy.percentage, { signed: true }) : a.netIncomeYoy.display}
            </div>
          </div>

          <div className="report-kpi-box">
            <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'var(--ink-muted)', fontWeight: 600 }}>
              Operating Cash Flow
            </div>
            <div className="num" style={{ fontSize: 18, fontWeight: 600, color: 'var(--teal-dark)', marginTop: 2 }}>
              {fmt(a.operatingCashFlow)}
            </div>
            <div className="num" style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
              YoY: {a.ocfYoy.status === 'valid' ? formatPercent(a.ocfYoy.percentage, { signed: true }) : a.ocfYoy.display}
            </div>
          </div>

          <div className="report-kpi-box">
            <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'var(--ink-muted)', fontWeight: 600 }}>
              Cash Conversion
            </div>
            <div className="num" style={{ fontSize: 18, fontWeight: 600, marginTop: 2 }}>
              {a.cashConversion.display}
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
              OCF / Net Income
            </div>
          </div>

          <div className="report-kpi-box">
            <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'var(--ink-muted)', fontWeight: 600 }}>
              Profit-to-Cash Gap
            </div>
            <div
              className="num"
              style={{
                fontSize: 18,
                fontWeight: 600,
                marginTop: 2,
                color: (a.profitToCashGap ?? 0) < 0 ? 'var(--amber-dark)' : 'var(--teal-dark)',
              }}
            >
              {fmt(a.profitToCashGap, true)}
            </div>
            <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>
              {a.hasMaterialUnexplained && a.unexplainedAdjustment !== null
                ? `Unexplained: ${fmt(a.unexplainedAdjustment, true)}`
                : 'Bridge reconciled'}
            </div>
          </div>
        </section>

        {/* Chart + Numerical Bridge */}
        <section className="report-grid-two" style={{ marginBottom: 12 }}>
          <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', padding: '10px 12px' }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 2 }}>
              Multi-Year Profit vs. Operating Cash Flow
            </div>
            <div style={{ fontSize: 10.5, color: 'var(--ink-muted)', marginBottom: 6 }}>
              Slate: Net Income · Teal: Operating Cash Flow ({company.currency} {UNIT_LABELS[company.unitScale]})
            </div>
            <EarningsVsCashChart
              analyses={analyses}
              currency={company.currency}
              unitScale={company.unitScale}
              selectedYear={p.fiscalYear}
              compact
            />
          </div>

          <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
            <div style={{ padding: '8px 10px', background: 'var(--bg-subtle)', borderBottom: '1px solid var(--border)', fontSize: 12, fontWeight: 600 }}>
              {p.periodLabel} Profit-to-Cash Bridge ({company.currency} {UNIT_LABELS[company.unitScale]})
            </div>
            <table className="fin-table">
              <thead>
                <tr>
                  <th>Reconciliation Item</th>
                  <th className="right">Amount</th>
                  <th className="right">Cumulative</th>
                </tr>
              </thead>
              <tbody>
                {a.bridgeSteps.map((step) => {
                  const isEndpoint = step.kind === 'start' || step.kind === 'end';
                  return (
                    <tr key={step.id} className={isEndpoint ? 'total-row' : undefined}>
                      <td style={{ fontWeight: isEndpoint || step.kind === 'unexplained' ? 600 : 400 }}>
                        {step.label}
                      </td>
                      <td
                        className="right num"
                        style={{
                          color:
                            step.kind === 'unexplained' || (!isEndpoint && step.amount < 0)
                              ? 'var(--amber-dark)'
                              : !isEndpoint && step.amount > 0
                              ? 'var(--teal-dark)'
                              : 'var(--ink)',
                        }}
                      >
                        {fmt(step.amount, !isEndpoint)}
                      </td>
                      <td className="right num">{fmt(step.runningTotal)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Additional Observations & Source Notes */}
        <footer
          style={{
            borderTop: '1px solid var(--border-strong)',
            paddingTop: 10,
            display: 'grid',
            gap: 6,
            fontSize: 11.5,
            color: 'var(--ink-secondary)',
          }}
        >
          {a.findings
            .filter((f) => f.category === 'balance_sheet_signal' || f.category === 'residual')
            .slice(0, 2)
            .map((f) => (
              <div key={f.id}>
                <strong>{f.title}:</strong> {f.summary}
              </div>
            ))}
          <div>
            <strong>Sources &amp; Provenance:</strong>{' '}
            {sourceItems.size > 0
              ? Array.from(sourceItems).slice(0, 4).join(' | ')
              : 'User-entered figures (no external data sources).'}
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--ink-muted)' }}>
            Definitions: Cash conversion = Operating Cash Flow / Net Income; Profit-to-cash gap = Operating Cash Flow −
            Net Income; Unexplained adjustment = Operating Cash Flow − (Net Income + Sum of Mapped Cash Flow Adjustments).
            Generated locally by Earnings Quality Lab.
          </div>
        </footer>
      </article>
    </div>
  );
}
