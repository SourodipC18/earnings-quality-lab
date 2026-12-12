import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Search, Building2 } from 'lucide-react';
import type { Company } from '../engine';

interface CompanySelectorProps {
  companies: Company[];
  selectedCompanyId: string | null;
  periodCountsByCompany: Record<string, number>;
  onSelect: (companyId: string) => void;
  onAddCompany: (initialQuery?: string) => void;
}

export function CompanySelector({
  companies,
  selectedCompanyId,
  periodCountsByCompany,
  onSelect,
  onAddCompany,
}: CompanySelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = companies.find((c) => c.id === selectedCompanyId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.ticker?.toLowerCase().includes(q) ?? false) ||
        c.sector.toLowerCase().includes(q) ||
        c.currency.toLowerCase().includes(q)
    );
  }, [companies, query]);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchRef.current?.focus(), 20);
    } else {
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  return (
    <div className="selector-wrap" ref={wrapRef}>
      <button
        type="button"
        className="btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        style={{ minWidth: 220, justifyContent: 'space-between' }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, overflow: 'hidden', textOverflow: 'ellipsis' }}>
          <Building2 size={14} style={{ flexShrink: 0, color: 'var(--ink-muted)' }} />
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {selected ? (
              <>
                {selected.name}
                {selected.ticker ? ` (${selected.ticker})` : ''}
              </>
            ) : (
              'Select company…'
            )}
          </span>
        </span>
        <ChevronDown size={14} style={{ flexShrink: 0, color: 'var(--ink-muted)' }} />
      </button>

      {open && (
        <div className="selector-dropdown" role="listbox" aria-label="Companies">
          <div style={{ padding: 8, borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <Search size={14} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
            <input
              ref={searchRef}
              type="text"
              className="input"
              style={{ border: 'none', padding: '4px 2px', width: '100%', boxShadow: 'none', outline: 'none' }}
              placeholder="Search name, ticker, currency…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>

          <div className="selector-list">
            {filtered.length === 0 ? (
              <div style={{ padding: '14px 12px', fontSize: 12.5, color: 'var(--ink-muted)', textAlign: 'center' }}>
                No saved companies match "{query}".
              </div>
            ) : (
              filtered.map((c) => {
                const count = periodCountsByCompany[c.id] ?? 0;
                const isSelected = c.id === selectedCompanyId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`selector-item ${isSelected ? 'active' : ''}`}
                    onClick={() => {
                      onSelect(c.id);
                      setOpen(false);
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {c.name}{' '}
                        {c.ticker && (
                          <span className="num" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                            {c.ticker}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                        {c.currency} · {c.unitScale} · FYE {c.fiscalYearEndMonthDay} · {count} yr{count === 1 ? '' : 's'}
                      </div>
                    </div>
                    {c.isDemo && (
                      <span className="badge badge-demo" style={{ flexShrink: 0 }}>
                        DEMO
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>

          <div style={{ padding: 8, borderTop: '1px solid var(--border)', background: 'var(--bg-canvas)' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              onClick={() => {
                const q = query.trim();
                setOpen(false);
                onAddCompany(q || undefined);
              }}
            >
              <Plus size={14} /> {query.trim() ? `Add "${query.trim()}"` : 'Add company'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
