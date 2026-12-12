import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Database,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GitCompare,
  Pencil,
  Plus,
  Table2,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  analyzeCompanyHistory,
  computeFiscalYearEndDate,
  DEMO_MERIDIAN,
  normalizeUnitValue,
  UNIT_LABELS,
} from './engine';
import type { Company, FieldValue, FiscalPeriodRecord, MetricKey } from './engine';
import {
  deleteCompany,
  deletePeriod,
  getAllPeriods,
  getMeta,
  listCompanies,
  saveCompany,
  savePeriods,
  seedDemoCompanies,
  setMeta,
  type DuplicatePeriodStrategy,
} from './storage/db';
import { CompanySelector } from './components/CompanySelector';
import { AddCompanyModal } from './components/AddCompanyModal';
import { ProvenanceDrawer, type InspectedFigure } from './components/ProvenanceDrawer';
import { WorkspaceBackupModal } from './components/WorkspaceBackupModal';

const ImportStatementsModal = lazy(() =>
  import('./components/ImportStatementsModal').then((m) => ({ default: m.ImportStatementsModal }))
);
import { WelcomeView } from './views/WelcomeView';
import { OverviewView } from './views/OverviewView';
import { StatementsView } from './views/StatementsView';
import { CompareView } from './views/CompareView';
import { ReportView } from './views/ReportView';

type AppView = 'overview' | 'statements' | 'compare' | 'report';

export function App() {
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [periodsByCompany, setPeriodsByCompany] = useState<Record<string, FiscalPeriodRecord[]>>({});
  const [workspaceInitialized, setWorkspaceInitialized] = useState(false);

  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [activeView, setActiveView] = useState<AppView>('overview');

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [swReady, setSwReady] = useState(false);

  const [companyModalState, setCompanyModalState] = useState<{
    open: boolean;
    editCompany: Company | null;
    initialQuery: string;
  }>({ open: false, editCompany: null, initialQuery: '' });
  const [importModalState, setImportModalState] = useState<{
    open: boolean;
    mode: 'spreadsheet' | 'manual';
    editPeriod: FiscalPeriodRecord | null;
  }>({ open: false, mode: 'spreadsheet', editPeriod: null });
  const [inspectedFigure, setInspectedFigure] = useState<InspectedFigure | null>(null);
  const [periodToDelete, setPeriodToDelete] = useState<FiscalPeriodRecord | null>(null);
  const [companyToDelete, setCompanyToDelete] = useState<Company | null>(null);
  const [backupOpen, setBackupOpen] = useState(false);

  const reloadWorkspace = useCallback(async () => {
    const [allCompanies, allPeriods, initFlag, savedCoId, savedYear] = await Promise.all([
      listCompanies(),
      getAllPeriods(),
      getMeta<boolean>('workspace_initialized'),
      getMeta<string>('active_company_id'),
      getMeta<number>('active_fiscal_year'),
    ]);

    const grouped: Record<string, FiscalPeriodRecord[]> = {};
    for (const p of allPeriods) {
      if (!grouped[p.companyId]) grouped[p.companyId] = [];
      grouped[p.companyId].push(p);
    }
    for (const k of Object.keys(grouped)) {
      grouped[k].sort((a, b) => a.fiscalYear - b.fiscalYear);
    }

    setCompanies(allCompanies);
    setPeriodsByCompany(grouped);
    setWorkspaceInitialized(Boolean(initFlag) || allCompanies.length > 0);

    if (allCompanies.length > 0) {
      const targetCo =
        (savedCoId && allCompanies.find((c) => c.id === savedCoId)) || allCompanies[0];
      setSelectedCompanyId(targetCo.id);
      const coPeriods = grouped[targetCo.id] ?? [];
      if (coPeriods.length > 0) {
        const hasSavedYr = savedYear && coPeriods.some((p) => p.fiscalYear === savedYear);
        setSelectedYear(hasSavedYr ? savedYear : coPeriods[coPeriods.length - 1].fiscalYear);
      } else {
        setSelectedYear(null);
      }
    } else {
      setSelectedCompanyId(null);
      setSelectedYear(null);
    }
  }, []);

  useEffect(() => {
    reloadWorkspace().finally(() => setLoading(false));
  }, [reloadWorkspace]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then(() => setSwReady(true))
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const periodCountsByCompany = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of companies) {
      counts[c.id] = periodsByCompany[c.id]?.length ?? 0;
    }
    return counts;
  }, [companies, periodsByCompany]);

  const selectedCompany = useMemo(
    () => companies.find((c) => c.id === selectedCompanyId) ?? null,
    [companies, selectedCompanyId]
  );

  const selectedPeriods = useMemo(
    () => (selectedCompany ? periodsByCompany[selectedCompany.id] ?? [] : []),
    [selectedCompany, periodsByCompany]
  );

  const analyses = useMemo(
    () => (selectedCompany ? analyzeCompanyHistory(selectedCompany, selectedPeriods) : []),
    [selectedCompany, selectedPeriods]
  );

  const selectedAnalysis = useMemo(() => {
    if (analyses.length === 0) return null;
    if (selectedYear !== null) {
      const match = analyses.find((a) => a.period.fiscalYear === selectedYear);
      if (match) return match;
    }
    return analyses[analyses.length - 1];
  }, [analyses, selectedYear]);

  async function handleSelectCompany(companyId: string) {
    setSelectedCompanyId(companyId);
    await setMeta('active_company_id', companyId);
    const coPeriods = periodsByCompany[companyId] ?? [];
    const latestYear = coPeriods.length > 0 ? coPeriods[coPeriods.length - 1].fiscalYear : null;
    setSelectedYear(latestYear);
    if (latestYear !== null) {
      await setMeta('active_fiscal_year', latestYear);
    }
  }

  async function handleSelectYear(year: number) {
    setSelectedYear(year);
    await setMeta('active_fiscal_year', year);
  }

  async function handleExploreDemo(preferredId?: string) {
    await seedDemoCompanies();
    await setMeta('workspace_initialized', true);
    const targetId = preferredId ?? DEMO_MERIDIAN.id;
    await setMeta('active_company_id', targetId);
    await setMeta('active_fiscal_year', 2025);
    await reloadWorkspace();
    setActiveView('overview');
  }

  async function handleCreateCompany(company: Company, openImportAfter: boolean) {
    await saveCompany(company);
    await setMeta('workspace_initialized', true);
    await setMeta('active_company_id', company.id);
    setCompanyModalState({ open: false, editCompany: null, initialQuery: '' });
    await reloadWorkspace();
    setSelectedCompanyId(company.id);
    setSelectedYear(null);
    setActiveView('overview');
    if (openImportAfter) {
      setImportModalState({ open: true, mode: 'spreadsheet', editPeriod: null });
    }
  }

  async function handleUpdateCompany(updated: Company) {
    const previous = companies.find((c) => c.id === updated.id);
    await saveCompany(updated);
    if (
      previous &&
      (previous.unitScale !== updated.unitScale ||
        previous.fiscalYearEndMonthDay !== updated.fiscalYearEndMonthDay)
    ) {
      const existingPeriods = periodsByCompany[updated.id] ?? [];
      if (existingPeriods.length > 0) {
        const updatedPeriods: FiscalPeriodRecord[] = existingPeriods.map((period) => {
          const nextFields: Partial<Record<MetricKey, FieldValue>> = {};
          (Object.keys(period.fields) as MetricKey[]).forEach((k) => {
            const f = period.fields[k];
            if (!f) return;
            const newValue = normalizeUnitValue(
              f.provenance.originalValue,
              f.provenance.originalUnit,
              updated.unitScale
            );
            nextFields[k] = {
              value: newValue,
              provenance: {
                ...f.provenance,
                normalizedUnit: updated.unitScale,
              },
            };
          });
          const nextCustom = period.customAdjustments?.map((c) => ({
            ...c,
            value: normalizeUnitValue(
              c.provenance.originalValue,
              c.provenance.originalUnit,
              updated.unitScale
            ),
            provenance: {
              ...c.provenance,
              normalizedUnit: updated.unitScale,
            },
          }));
          return {
            ...period,
            fiscalYearEndDate: computeFiscalYearEndDate(
              period.fiscalYear,
              updated.fiscalYearEndMonthDay
            ),
            fields: nextFields,
            customAdjustments: nextCustom,
            updatedAt: updated.updatedAt,
          };
        });
        await savePeriods(updatedPeriods, { replaceDuplicates: true });
      }
    }
    setCompanyModalState({ open: false, editCompany: null, initialQuery: '' });
    await reloadWorkspace();
  }

  async function handleConfirmDeleteCompany() {
    if (!companyToDelete) return;
    const deletedId = companyToDelete.id;
    await deleteCompany(deletedId);
    setCompanyToDelete(null);
    if (selectedCompanyId === deletedId) {
      await setMeta('active_company_id', null);
      await setMeta('active_fiscal_year', null);
    }
    await reloadWorkspace();
  }

  async function handleSavePeriods(
    records: FiscalPeriodRecord[],
    options: { duplicateStrategy: DuplicatePeriodStrategy }
  ) {
    const result = await savePeriods(records, options);
    await reloadWorkspace();
    if (result.saved.length > 0) {
      const latest = [...result.saved].sort((a, b) => a.fiscalYear - b.fiscalYear).pop()!;
      setSelectedYear(latest.fiscalYear);
      await setMeta('active_fiscal_year', latest.fiscalYear);
    }
  }

  async function handleConfirmDeletePeriod() {
    if (!periodToDelete) return;
    await deletePeriod(periodToDelete.id);
    setPeriodToDelete(null);
    await reloadWorkspace();
  }

  const hasDemoLoaded = companies.some((c) => c.isDemo);

  return (
    <div className="app-shell">
      {/* Persistent Header */}
      <header className="topbar no-print">
        <div className="topbar-inner">
          <div className="brand-group">
            <button
              type="button"
              className="brand-mark"
              onClick={() => setActiveView('overview')}
            >
              <svg width="24" height="24" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <rect width="32" height="32" rx="6" fill="#F7F5F0" stroke="#C5BDB0" strokeWidth="1.5" />
                <rect x="6" y="15" width="5" height="11" rx="1" fill="#334155" />
                <rect x="13.5" y="9" width="5" height="17" rx="1" fill="#0F766E" />
                <rect x="21" y="12" width="5" height="6" rx="1" fill="#B45309" />
              </svg>
              <span className="brand-title">Earnings Quality Lab</span>
            </button>

            <span
              className={`status-pill ${isOnline ? 'online' : 'offline'}`}
              title={
                swReady
                  ? 'Offline cache ready via local Service Worker'
                  : 'Local IndexedDB workspace'
              }
            >
              {isOnline ? <Wifi size={11} /> : <WifiOff size={11} />}
              {isOnline ? (swReady ? 'Offline-ready' : 'Local') : 'Offline mode'}
            </span>
          </div>

          <div className="topbar-controls">
            {workspaceInitialized && (
              <>
                <CompanySelector
                  companies={companies}
                  selectedCompanyId={selectedCompanyId}
                  periodCountsByCompany={periodCountsByCompany}
                  onSelect={handleSelectCompany}
                  onAddCompany={(initialQuery) =>
                    setCompanyModalState({
                      open: true,
                      editCompany: null,
                      initialQuery: initialQuery ?? '',
                    })
                  }
                />

                {selectedCompany && selectedPeriods.length > 0 && (
                  <select
                    aria-label="Select fiscal period"
                    className="select num"
                    value={selectedAnalysis?.period.fiscalYear ?? ''}
                    onChange={(e) => handleSelectYear(Number(e.target.value))}
                    style={{ padding: '7px 10px' }}
                  >
                    {selectedPeriods.map((p) => (
                      <option key={p.id} value={p.fiscalYear}>
                        {p.periodLabel} (FYE {p.fiscalYearEndDate})
                      </option>
                    ))}
                  </select>
                )}

                {selectedCompany && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() =>
                      setImportModalState({ open: true, mode: 'spreadsheet', editPeriod: null })
                    }
                  >
                    <FileSpreadsheet size={14} /> Import / Enter Data
                  </button>
                )}
              </>
            )}

            {!hasDemoLoaded && workspaceInitialized && (
              <button
                type="button"
                className="btn"
                onClick={() => handleExploreDemo()}
              >
                <FlaskConical size={14} /> Load demo
              </button>
            )}

            {workspaceInitialized && (
              <button
                type="button"
                className="btn"
                onClick={() => setBackupOpen(true)}
                title="Export or restore workspace JSON backup"
              >
                <Database size={14} /> Backup
              </button>
            )}

            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                setCompanyModalState({ open: true, editCompany: null, initialQuery: '' })
              }
            >
              <Plus size={14} /> Add company
            </button>
          </div>
        </div>
      </header>

      {/* Primary View Navigation Bar */}
      {workspaceInitialized && selectedCompany && (
        <nav className="nav-bar no-print" aria-label="Primary views">
          <div className="nav-bar-inner">
            <div className="nav-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'overview'}
                className={`nav-tab ${activeView === 'overview' ? 'active' : ''}`}
                onClick={() => setActiveView('overview')}
              >
                <BarChart3 size={14} /> Overview
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'statements'}
                className={`nav-tab ${activeView === 'statements' ? 'active' : ''}`}
                onClick={() => setActiveView('statements')}
              >
                <Table2 size={14} /> Statements
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'compare'}
                className={`nav-tab ${activeView === 'compare' ? 'active' : ''}`}
                onClick={() => setActiveView('compare')}
              >
                <GitCompare size={14} /> Compare
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeView === 'report'}
                className={`nav-tab ${activeView === 'report' ? 'active' : ''}`}
                onClick={() => setActiveView('report')}
              >
                <FileText size={14} /> Report
              </button>
            </div>

            <div className="context-strip">
              {selectedCompany.isDemo && (
                <span className="badge badge-demo">{selectedCompany.demoBadgeText}</span>
              )}
              <span style={{ fontWeight: 600, color: 'var(--ink)' }}>
                {selectedCompany.name}
                {selectedCompany.ticker ? ` (${selectedCompany.ticker})` : ''}
              </span>
              <span>·</span>
              <span>{selectedCompany.sector}</span>
              <span>·</span>
              <span className="num">
                {selectedCompany.currency} {UNIT_LABELS[selectedCompany.unitScale]}
              </span>
              {selectedAnalysis && (
                <>
                  <span>·</span>
                  <span className="num" style={{ fontWeight: 600, color: 'var(--teal-dark)' }}>
                    {selectedAnalysis.period.periodLabel}
                  </span>
                </>
              )}
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '2px 7px', marginLeft: 4 }}
                onClick={() =>
                  setCompanyModalState({
                    open: true,
                    editCompany: selectedCompany,
                    initialQuery: '',
                  })
                }
                title={`Edit ${selectedCompany.name}`}
                aria-label={`Edit ${selectedCompany.name}`}
              >
                <Pencil size={12} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: '2px 7px' }}
                onClick={() => setCompanyToDelete(selectedCompany)}
                title={`Delete ${selectedCompany.name}`}
                aria-label={`Delete ${selectedCompany.name}`}
              >
                <Trash2 size={12} color="#B91C1C" />
              </button>
            </div>
          </div>
        </nav>
      )}

      {/* Main Content */}
      <main className="main-container">
        {loading ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--ink-muted)' }}>
            Loading local workspace…
          </div>
        ) : !workspaceInitialized || companies.length === 0 ? (
          <WelcomeView
            onExploreDemo={handleExploreDemo}
            onAddCompany={() =>
              setCompanyModalState({ open: true, editCompany: null, initialQuery: '' })
            }
          />
        ) : activeView === 'overview' && selectedCompany ? (
          <OverviewView
            company={selectedCompany}
            analyses={analyses}
            selectedAnalysis={selectedAnalysis}
            onSelectYear={handleSelectYear}
            onInspect={setInspectedFigure}
            onOpenImport={(mode) =>
              setImportModalState({ open: true, mode, editPeriod: null })
            }
          />
        ) : activeView === 'statements' && selectedCompany ? (
          <StatementsView
            company={selectedCompany}
            periods={selectedPeriods}
            analyses={analyses}
            onInspect={setInspectedFigure}
            onEditPeriod={(period) =>
              setImportModalState({ open: true, mode: 'manual', editPeriod: period })
            }
            onDeletePeriod={setPeriodToDelete}
            onOpenImport={(mode) =>
              setImportModalState({ open: true, mode, editPeriod: null })
            }
          />
        ) : activeView === 'compare' ? (
          <CompareView
            companies={companies}
            periodsByCompany={periodsByCompany}
            initialCompanyId={selectedCompanyId}
            hasDemoLoaded={hasDemoLoaded}
            onInspect={setInspectedFigure}
            onAddCompany={(initialQuery) =>
              setCompanyModalState({
                open: true,
                editCompany: null,
                initialQuery: initialQuery ?? '',
              })
            }
            onLoadDemo={() => handleExploreDemo()}
          />
        ) : activeView === 'report' && selectedCompany ? (
          <ReportView
            company={selectedCompany}
            analyses={analyses}
            selectedAnalysis={selectedAnalysis}
          />
        ) : null}
      </main>

      {/* Modals & Drawers */}
      <AddCompanyModal
        open={companyModalState.open}
        editCompany={companyModalState.editCompany}
        initialQuery={companyModalState.initialQuery}
        onClose={() =>
          setCompanyModalState({ open: false, editCompany: null, initialQuery: '' })
        }
        onCreate={handleCreateCompany}
        onUpdate={handleUpdateCompany}
      />

      {importModalState.open && (
        <Suspense fallback={null}>
          <ImportStatementsModal
            open={importModalState.open}
            company={selectedCompany}
            initialMode={importModalState.mode}
            editPeriod={importModalState.editPeriod}
            onClose={() =>
              setImportModalState({ open: false, mode: 'spreadsheet', editPeriod: null })
            }
            onSavePeriods={handleSavePeriods}
          />
        </Suspense>
      )}

      <ProvenanceDrawer
        figure={inspectedFigure}
        onClose={() => setInspectedFigure(null)}
      />

      <WorkspaceBackupModal
        open={backupOpen}
        companyCount={companies.length}
        periodCount={Object.values(periodsByCompany).reduce((sum, list) => sum + list.length, 0)}
        onClose={() => setBackupOpen(false)}
        onRestored={async () => {
          await setMeta('workspace_initialized', true);
          await reloadWorkspace();
        }}
      />

      {periodToDelete && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm period deletion"
        >
          <div className="modal-dialog" style={{ maxWidth: 420 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16 }}>Delete {periodToDelete.periodLabel}?</h3>
            </div>
            <div className="modal-body" style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              This will permanently remove {periodToDelete.periodLabel} (FYE {periodToDelete.fiscalYearEndDate}) from
              your local workspace.
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setPeriodToDelete(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmDeletePeriod}>
                Delete period
              </button>
            </div>
          </div>
        </div>
      )}

      {companyToDelete && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm company deletion"
        >
          <div className="modal-dialog" style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, fontSize: 16 }}>Delete {companyToDelete.name}?</h3>
            </div>
            <div className="modal-body" style={{ fontSize: 13.5, color: 'var(--ink-secondary)' }}>
              This will permanently remove <strong>{companyToDelete.name}</strong> and all of its stored fiscal periods
              from IndexedDB in this browser.
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setCompanyToDelete(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={handleConfirmDeleteCompany}>
                Delete company
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
