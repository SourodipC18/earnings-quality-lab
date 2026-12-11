import { ArrowRight, FlaskConical, Plus, ShieldCheck } from 'lucide-react';
import { DEMO_MERIDIAN, DEMO_VANDENBERG } from '../engine';

interface WelcomeViewProps {
  onExploreDemo: (companyId?: string) => void;
  onAddCompany: () => void;
}

export function WelcomeView({ onExploreDemo, onAddCompany }: WelcomeViewProps) {
  return (
    <div className="welcome-grid">
      <section className="welcome-hero">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <span className="badge badge-teal">
            <ShieldCheck size={12} /> 100% Local &amp; Offline-Capable · Zero External APIs
          </span>
        </div>
        <h1 className="serif" style={{ margin: '0 0 10px', fontSize: 30, fontWeight: 600, letterSpacing: '-0.02em' }}>
          How much of reported profit turned into operating cash flow—and what explains the difference?
        </h1>
        <p style={{ margin: '0 0 22px', fontSize: 15, color: 'var(--ink-secondary)', maxWidth: 740 }}>
          Earnings Quality Lab is a deterministic financial statement review workspace. Choose any listed, private, or
          international company, import Excel/CSV filings or enter figures manually, and trace every ratio and bridge
          adjustment back to its exact fiscal period, unit scale, and source cell.
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '10px 18px', fontSize: 14 }}
            onClick={() => onExploreDemo(DEMO_MERIDIAN.id)}
          >
            <FlaskConical size={16} /> Explore demo <ArrowRight size={15} />
          </button>
          <button
            type="button"
            className="btn"
            style={{ padding: '10px 18px', fontSize: 14 }}
            onClick={onAddCompany}
          >
            <Plus size={16} /> Add company
          </button>
        </div>
      </section>

      <section className="welcome-cards">
        <div className="panel">
          <div className="panel-body">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="badge badge-demo">{DEMO_MERIDIAN.demoBadgeText}</span>
              <span className="num" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {DEMO_MERIDIAN.currency} · 5 fiscal years
              </span>
            </div>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 600 }}>
              {DEMO_MERIDIAN.name} ({DEMO_MERIDIAN.ticker})
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--ink-secondary)' }}>
              {DEMO_MERIDIAN.description}
            </p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onExploreDemo(DEMO_MERIDIAN.id)}
            >
              Open Meridian demo <ArrowRight size={13} />
            </button>
          </div>
        </div>

        <div className="panel">
          <div className="panel-body">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="badge badge-demo">{DEMO_VANDENBERG.demoBadgeText}</span>
              <span className="num" style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                {DEMO_VANDENBERG.currency} · 5 fiscal years
              </span>
            </div>
            <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 600 }}>
              {DEMO_VANDENBERG.name} <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>(Private · No ticker)</span>
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--ink-secondary)' }}>
              {DEMO_VANDENBERG.description}
            </p>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onExploreDemo(DEMO_VANDENBERG.id)}
            >
              Open Vandenberg demo <ArrowRight size={13} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
