import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { SECTORS, UNIT_LABELS } from '../engine';
import type { Company, EntityType, Sector, UnitScale } from '../engine';

interface AddCompanyModalProps {
  open: boolean;
  editCompany?: Company | null;
  initialQuery?: string;
  onClose: () => void;
  onCreate: (company: Company, openImportAfter: boolean) => Promise<void>;
  onUpdate?: (company: Company) => Promise<void>;
}

const PRESET_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'INR', 'CAD', 'CHF', 'AUD'];
const PRESET_FYE = [
  { value: '12-31', label: 'December 31 (12-31)' },
  { value: '03-31', label: 'March 31 (03-31)' },
  { value: '06-30', label: 'June 30 (06-30)' },
  { value: '09-30', label: 'September 30 (09-30)' },
];

export function AddCompanyModal({
  open,
  editCompany = null,
  initialQuery = '',
  onClose,
  onCreate,
  onUpdate,
}: AddCompanyModalProps) {
  const [name, setName] = useState('');
  const [ticker, setTicker] = useState('');
  const [entityType, setEntityType] = useState<EntityType>('listed');
  const [sector, setSector] = useState<Sector>('Manufacturing & Industrial');
  const [currency, setCurrency] = useState('USD');
  const [customCurrency, setCustomCurrency] = useState('');
  const [unitScale, setUnitScale] = useState<UnitScale>('millions');
  const [fyePreset, setFyePreset] = useState('12-31');
  const [customFye, setCustomFye] = useState('12-31');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editCompany) {
      setName(editCompany.name);
      setTicker(editCompany.ticker ?? '');
      setEntityType(editCompany.entityType);
      setSector(editCompany.sector);
      if (PRESET_CURRENCIES.includes(editCompany.currency)) {
        setCurrency(editCompany.currency);
        setCustomCurrency('');
      } else {
        setCurrency('OTHER');
        setCustomCurrency(editCompany.currency);
      }
      setUnitScale(editCompany.unitScale);
      if (PRESET_FYE.some((f) => f.value === editCompany.fiscalYearEndMonthDay)) {
        setFyePreset(editCompany.fiscalYearEndMonthDay);
        setCustomFye(editCompany.fiscalYearEndMonthDay);
      } else {
        setFyePreset('CUSTOM');
        setCustomFye(editCompany.fiscalYearEndMonthDay);
      }
    } else {
      const q = initialQuery.trim();
      const looksLikeTicker = /^[A-Z0-9.]{1,6}$/.test(q);
      setName(looksLikeTicker ? '' : q);
      setTicker(looksLikeTicker ? q : '');
      setEntityType('listed');
      setSector('Manufacturing & Industrial');
      setCurrency('USD');
      setCustomCurrency('');
      setUnitScale('millions');
      setFyePreset('12-31');
      setCustomFye('12-31');
    }
  }, [open, editCompany, initialQuery]);

  if (!open) return null;

  async function handleSubmit(openImportAfter: boolean) {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Company name is required.');
      return;
    }

    const finalCurrency = (currency === 'OTHER' ? customCurrency : currency).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(finalCurrency)) {
      setError('Please enter a valid 3-letter ISO currency code (e.g., USD, EUR, SEK).');
      return;
    }

    const finalFye = fyePreset === 'CUSTOM' ? customFye.trim() : fyePreset;
    if (!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(finalFye)) {
      setError('Fiscal year-end must use MM-DD format (e.g., 12-31 or 03-31).');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      if (editCompany && onUpdate) {
        const updated: Company = {
          ...editCompany,
          name: trimmedName,
          ticker: ticker.trim() ? ticker.trim().toUpperCase() : undefined,
          sector,
          currency: finalCurrency,
          unitScale,
          fiscalYearEndMonthDay: finalFye,
          entityType,
          updatedAt: now,
        };
        await onUpdate(updated);
      } else {
        const slug = trimmedName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 32);
        const id = `co-${slug || 'company'}-${Date.now().toString(36)}`;

        const company: Company = {
          id,
          name: trimmedName,
          ticker: ticker.trim() ? ticker.trim().toUpperCase() : undefined,
          sector,
          currency: finalCurrency,
          unitScale,
          fiscalYearEndMonthDay: finalFye,
          entityType,
          isDemo: false,
          createdAt: now,
          updatedAt: now,
        };

        await onCreate(company, openImportAfter);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save company.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label={editCompany ? 'Edit company' : 'Add company'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-dialog" style={{ maxWidth: 620 }}>
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
              {editCompany ? 'Edit Company Details' : 'Add Company'}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>
              Identifiers only — no financial figures are ever invented or fetched externally.
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close modal">
            <X size={15} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              {error}
            </div>
          )}

          <div className="form-grid">
            <div className="form-field full">
              <label className="form-label" htmlFor="co-name">
                Company Name *
              </label>
              <input
                id="co-name"
                type="text"
                className="input"
                placeholder="e.g., Nordiska Precision AB, Acme Manufacturing LLC, Toyota Motor Corp"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="co-ticker">
                Ticker Symbol (optional)
              </label>
              <input
                id="co-ticker"
                type="text"
                className="input"
                placeholder="Leave blank for private firms"
                value={ticker}
                onChange={(e) => setTicker(e.target.value)}
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="co-entity">
                Entity Type
              </label>
              <select
                id="co-entity"
                className="select"
                value={entityType}
                onChange={(e) => setEntityType(e.target.value as EntityType)}
              >
                <option value="listed">Listed Company</option>
                <option value="private">Private Business</option>
                <option value="international">International Company</option>
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="co-sector">
                Sector
              </label>
              <select
                id="co-sector"
                className="select"
                value={sector}
                onChange={(e) => setSector(e.target.value as Sector)}
              >
                {SECTORS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="co-currency">
                Reporting Currency
              </label>
              <select
                id="co-currency"
                className="select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                {PRESET_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value="OTHER">Other ISO code…</option>
              </select>
              {currency === 'OTHER' && (
                <input
                  type="text"
                  className="input"
                  placeholder="3-letter code e.g. SEK, BRL"
                  maxLength={3}
                  value={customCurrency}
                  onChange={(e) => setCustomCurrency(e.target.value)}
                  style={{ marginTop: 6 }}
                />
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="co-unit">
                Canonical Unit Scale
              </label>
              <select
                id="co-unit"
                className="select"
                value={unitScale}
                onChange={(e) => setUnitScale(e.target.value as UnitScale)}
              >
                {(Object.keys(UNIT_LABELS) as UnitScale[]).map((u) => (
                  <option key={u} value={u}>
                    {UNIT_LABELS[u]}
                  </option>
                ))}
              </select>
              {editCompany && unitScale !== editCompany.unitScale && (
                <div style={{ fontSize: 11.5, color: 'var(--amber-dark)', marginTop: 4 }}>
                  Existing periods will be re-normalized to {UNIT_LABELS[unitScale]} from stored original values.
                </div>
              )}
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="co-fye">
                Fiscal Year-End
              </label>
              <select
                id="co-fye"
                className="select"
                value={fyePreset}
                onChange={(e) => setFyePreset(e.target.value)}
              >
                {PRESET_FYE.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
                <option value="CUSTOM">Custom MM-DD…</option>
              </select>
              {fyePreset === 'CUSTOM' && (
                <input
                  type="text"
                  className="input num"
                  placeholder="MM-DD e.g. 06-28"
                  value={customFye}
                  onChange={(e) => setCustomFye(e.target.value)}
                  style={{ marginTop: 6 }}
                />
              )}
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          {editCompany ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleSubmit(false)}
              disabled={submitting}
            >
              Save company changes
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => handleSubmit(false)}
                disabled={submitting}
              >
                Create only
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleSubmit(true)}
                disabled={submitting}
              >
                Create &amp; import statements
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
