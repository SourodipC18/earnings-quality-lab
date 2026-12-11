import { X, FileSpreadsheet, PenLine, FlaskConical, Calculator } from 'lucide-react';
import { UNIT_LABELS, formatMoney } from '../engine';
import type { SourceProvenance, UnitScale } from '../engine';

export interface InspectedFigure {
  label: string;
  fiscalPeriod: string;
  fiscalYearEndDate?: string;
  normalizedValueFormatted: string;
  currency: string;
  unitScale: UnitScale;
  provenance?: SourceProvenance;
  formulaDescription?: string;
}

interface ProvenanceDrawerProps {
  figure: InspectedFigure | null;
  onClose: () => void;
}

export function ProvenanceDrawer({ figure, onClose }: ProvenanceDrawerProps) {
  if (!figure) return null;

  const p = figure.provenance;

  return (
    <div
      className="drawer-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Provenance for ${figure.label}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="modal-header">
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Figure Provenance
            </div>
            <h3 style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 600 }}>{figure.label}</h3>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close provenance inspector"
          >
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              padding: '14px 16px',
              borderRadius: 'var(--radius-md)',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border)',
            }}
          >
            <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginBottom: 4 }}>
              Normalized Value ({figure.currency} {UNIT_LABELS[figure.unitScale]})
            </div>
            <div className="num" style={{ fontSize: 24, fontWeight: 600 }}>
              {figure.normalizedValueFormatted}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 4 }}>
              Period: <strong>{figure.fiscalPeriod}</strong>
              {figure.fiscalYearEndDate ? ` · FYE ${figure.fiscalYearEndDate}` : ''}
            </div>
          </div>

          {figure.formulaDescription && (
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--slate-soft)',
                border: '1px solid var(--slate-border)',
                fontSize: 12.5,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, marginBottom: 4 }}>
                <Calculator size={14} /> Deterministic Formula
              </div>
              <div>{figure.formulaDescription}</div>
            </div>
          )}

          {p ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--ink-muted)' }}>
                Source Trace
              </div>

              <table className="fin-table">
                <tbody>
                  <tr>
                    <td style={{ color: 'var(--ink-muted)', width: 135 }}>Source Type</td>
                    <td>
                      <span className="badge badge-slate">
                        {p.kind === 'spreadsheet' && <FileSpreadsheet size={12} />}
                        {p.kind === 'manual' && <PenLine size={12} />}
                        {p.kind === 'demo' && <FlaskConical size={12} />}
                        {p.kind === 'spreadsheet'
                          ? 'Spreadsheet Import'
                          : p.kind === 'manual'
                          ? 'Manual Entry'
                          : 'Fictional Demo Fixture'}
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td style={{ color: 'var(--ink-muted)' }}>Original Value</td>
                    <td className="num">
                      {formatMoney(p.originalValue, figure.currency, p.originalUnit)}{' '}
                      <span style={{ color: 'var(--ink-muted)' }}>
                        ({UNIT_LABELS[p.originalUnit]})
                      </span>
                    </td>
                  </tr>
                  {p.rawDisplay && (
                    <tr>
                      <td style={{ color: 'var(--ink-muted)' }}>Raw Text</td>
                      <td className="num">{p.rawDisplay}</td>
                    </tr>
                  )}
                  {p.workbook && (
                    <tr>
                      <td style={{ color: 'var(--ink-muted)' }}>Workbook</td>
                      <td className="num">{p.workbook}</td>
                    </tr>
                  )}
                  {p.sheet && (
                    <tr>
                      <td style={{ color: 'var(--ink-muted)' }}>Worksheet</td>
                      <td>{p.sheet}</td>
                    </tr>
                  )}
                  {p.cellRef && (
                    <tr>
                      <td style={{ color: 'var(--ink-muted)' }}>Cell Reference</td>
                      <td className="num">{p.cellRef}</td>
                    </tr>
                  )}
                  <tr>
                    <td style={{ color: 'var(--ink-muted)' }}>Source Note</td>
                    <td>{p.note || <span style={{ color: 'var(--ink-muted)' }}>None recorded</span>}</td>
                  </tr>
                  <tr>
                    <td style={{ color: 'var(--ink-muted)' }}>Captured At</td>
                    <td className="num" style={{ fontSize: 11.5 }}>
                      {new Date(p.importedAt).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)' }}>
              Derived metric computed directly from reported statement inputs in {figure.fiscalPeriod}.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
