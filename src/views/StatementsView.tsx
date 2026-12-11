import { FileSpreadsheet, PenLine, Trash2 } from 'lucide-react';
import {
  formatMoney,
  formatPercent,
  METRIC_DEFINITIONS,
  UNIT_LABELS,
} from '../engine';
import type { Company, FiscalPeriodRecord, PeriodAnalysis } from '../engine';
import { ClickableFigure } from '../components/ClickableFigure';
import type { InspectedFigure } from '../components/ProvenanceDrawer';

interface StatementsViewProps {
  company: Company;
  periods: FiscalPeriodRecord[];
  analyses: PeriodAnalysis[];
  onInspect: (figure: InspectedFigure) => void;
  onEditPeriod: (period: FiscalPeriodRecord) => void;
  onDeletePeriod: (period: FiscalPeriodRecord) => void;
  onOpenImport: (mode: 'spreadsheet' | 'manual') => void;
}

export function StatementsView({
  company,
  periods,
  analyses,
  onInspect,
  onEditPeriod,
  onDeletePeriod,
  onOpenImport,
}: StatementsViewProps) {
  const analysisByYear = new Map<number, PeriodAnalysis>(
    analyses.map((a) => [a.period.fiscalYear, a])
  );

  const fmt = (v: number | null | undefined, signed = false) =>
    formatMoney(v, company.currency, company.unitScale, { signed });

  const incomeRows = METRIC_DEFINITIONS.filter((d) => d.statement === 'income');
  const cashflowRows = METRIC_DEFINITIONS.filter((d) => d.statement === 'cashflow');
  const balanceRows = METRIC_DEFINITIONS.filter((d) => d.statement === 'balance');
  const customLabels = Array.from(
    new Set(periods.flatMap((p) => (p.customAdjustments ?? []).map((c) => c.label)))
  );

  return (
    <div className="panel">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">Financial Statements &amp; Provenance Ledger</h2>
          <p className="panel-subtitle">
            {company.name} · {company.currency} {UNIT_LABELS[company.unitScale]} · Click any figure to view raw value,
            unit, cell reference, and source note
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => onOpenImport('manual')}>
            <PenLine size={13} /> Add / Edit period
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenImport('spreadsheet')}>
            <FileSpreadsheet size={13} /> Import spreadsheet
          </button>
        </div>
      </div>

      {periods.length === 0 ? (
        <div className="panel-body" style={{ textAlign: 'center', padding: 36, color: 'var(--ink-muted)' }}>
          No fiscal periods stored for this company yet. Import a spreadsheet or enter one period manually.
        </div>
      ) : (
        <div className="table-scroll">
          <table className="fin-table">
            <thead>
              <tr>
                <th style={{ minWidth: 250 }}>Line Item</th>
                {periods.map((p) => (
                  <th key={p.id} className="right" style={{ minWidth: 130 }}>
                    <div>{p.periodLabel}</div>
                    <div className="num" style={{ fontSize: 10.5, fontWeight: 400, color: 'var(--ink-muted)' }}>
                      FYE {p.fiscalYearEndDate}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="section-row">
                <td colSpan={periods.length + 1}>Income &amp; Top-Line</td>
              </tr>
              {incomeRows.map((def) => (
                <tr key={def.key}>
                  <td style={{ fontWeight: def.requiredForCore ? 600 : 400 }}>{def.label}</td>
                  {periods.map((p) => {
                    const field = p.fields[def.key];
                    return (
                      <td key={p.id} className="right num">
                        {field ? (
                          <ClickableFigure
                            figure={{
                              label: def.label,
                              fiscalPeriod: p.periodLabel,
                              fiscalYearEndDate: p.fiscalYearEndDate,
                              normalizedValueFormatted: fmt(field.value),
                              currency: company.currency,
                              unitScale: company.unitScale,
                              provenance: field.provenance,
                            }}
                            onInspect={onInspect}
                          >
                            {fmt(field.value)}
                          </ClickableFigure>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}

              <tr className="section-row">
                <td colSpan={periods.length + 1}>Cash Flow Statement &amp; Adjustments</td>
              </tr>
              {cashflowRows.map((def) => (
                <tr key={def.key} className={def.key === 'operatingCashFlow' ? 'total-row' : undefined}>
                  <td style={{ fontWeight: def.requiredForCore ? 600 : 400 }}>{def.label}</td>
                  {periods.map((p) => {
                    const field = p.fields[def.key];
                    const signed = def.isBridgeAdjustment;
                    return (
                      <td key={p.id} className="right num">
                        {field ? (
                          <ClickableFigure
                            figure={{
                              label: def.label,
                              fiscalPeriod: p.periodLabel,
                              fiscalYearEndDate: p.fiscalYearEndDate,
                              normalizedValueFormatted: fmt(field.value, signed),
                              currency: company.currency,
                              unitScale: company.unitScale,
                              provenance: field.provenance,
                            }}
                            onInspect={onInspect}
                          >
                            {fmt(field.value, signed)}
                          </ClickableFigure>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {customLabels.map((label) => (
                <tr key={`custom-${label}`}>
                  <td>
                    {label} <span className="badge badge-slate">Custom CF</span>
                  </td>
                  {periods.map((p) => {
                    const item = (p.customAdjustments ?? []).find((c) => c.label === label);
                    return (
                      <td key={p.id} className="right num">
                        {item ? (
                          <ClickableFigure
                            figure={{
                              label: item.label,
                              fiscalPeriod: p.periodLabel,
                              fiscalYearEndDate: p.fiscalYearEndDate,
                              normalizedValueFormatted: fmt(item.value, true),
                              currency: company.currency,
                              unitScale: company.unitScale,
                              provenance: item.provenance,
                            }}
                            onInspect={onInspect}
                          >
                            {fmt(item.value, true)}
                          </ClickableFigure>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}

              <tr className="section-row">
                <td colSpan={periods.length + 1}>Balance Sheet Context (Separate from CF Attribution)</td>
              </tr>
              {balanceRows.map((def) => (
                <tr key={def.key}>
                  <td>{def.label}</td>
                  {periods.map((p) => {
                    const field = p.fields[def.key];
                    return (
                      <td key={p.id} className="right num">
                        {field ? (
                          <ClickableFigure
                            figure={{
                              label: def.label,
                              fiscalPeriod: p.periodLabel,
                              fiscalYearEndDate: p.fiscalYearEndDate,
                              normalizedValueFormatted: fmt(field.value),
                              currency: company.currency,
                              unitScale: company.unitScale,
                              provenance: field.provenance,
                            }}
                            onInspect={onInspect}
                          >
                            {fmt(field.value)}
                          </ClickableFigure>
                        ) : (
                          <span style={{ color: 'var(--ink-muted)' }}>—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}

              <tr className="section-row">
                <td colSpan={periods.length + 1}>Derived Cash Conversion &amp; Reconciliation</td>
              </tr>
              <tr>
                <td style={{ fontWeight: 600 }}>Cash Conversion (OCF / Net Income)</td>
                {periods.map((p) => {
                  const a = analysisByYear.get(p.fiscalYear);
                  return (
                    <td key={p.id} className="right num" style={{ fontWeight: 600 }}>
                      {a?.cashConversion.display ?? '—'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td style={{ fontWeight: 600 }}>Profit-to-Cash Gap (OCF − Net Income)</td>
                {periods.map((p) => {
                  const a = analysisByYear.get(p.fiscalYear);
                  const gap = a?.profitToCashGap;
                  return (
                    <td
                      key={p.id}
                      className="right num"
                      style={{
                        fontWeight: 600,
                        color: gap === null || gap === undefined ? 'var(--ink)' : gap < 0 ? 'var(--amber-dark)' : 'var(--teal-dark)',
                      }}
                    >
                      {fmt(gap, true)}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td>Unexplained Bridge Residual</td>
                {periods.map((p) => {
                  const a = analysisByYear.get(p.fiscalYear);
                  return (
                    <td
                      key={p.id}
                      className="right num"
                      style={{ color: a?.hasMaterialUnexplained ? 'var(--amber-dark)' : 'var(--ink-muted)' }}
                    >
                      {a?.unexplainedAdjustment !== null && a?.unexplainedAdjustment !== undefined
                        ? fmt(a.unexplainedAdjustment, true)
                        : '—'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td>Net Income YoY Growth</td>
                {periods.map((p) => {
                  const a = analysisByYear.get(p.fiscalYear);
                  return (
                    <td key={p.id} className="right num">
                      {a?.netIncomeYoy.status === 'valid'
                        ? formatPercent(a.netIncomeYoy.percentage, { signed: true })
                        : a?.netIncomeYoy.display ?? '—'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td>Operating CF YoY Growth</td>
                {periods.map((p) => {
                  const a = analysisByYear.get(p.fiscalYear);
                  return (
                    <td key={p.id} className="right num">
                      {a?.ocfYoy.status === 'valid'
                        ? formatPercent(a.ocfYoy.percentage, { signed: true })
                        : a?.ocfYoy.display ?? '—'}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td>Period Source Note</td>
                {periods.map((p) => (
                  <td key={p.id} className="right" style={{ fontSize: 11.5, color: 'var(--ink-muted)', maxWidth: 180 }}>
                    {p.sourceNote || '—'}
                  </td>
                ))}
              </tr>
              <tr>
                <td>Actions</td>
                {periods.map((p) => (
                  <td key={p.id} className="right">
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onEditPeriod(p)}
                        title={`Edit ${p.periodLabel}`}
                      >
                        <PenLine size={12} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onDeletePeriod(p)}
                        title={`Delete ${p.periodLabel}`}
                        aria-label={`Delete ${p.periodLabel}`}
                      >
                        <Trash2 size={12} color="#B91C1C" />
                      </button>
                    </div>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
