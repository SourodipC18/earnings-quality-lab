import { useState } from 'react';
import { AlertTriangle, Download, Upload, X } from 'lucide-react';
import {
  exportWorkspaceSnapshot,
  findWorkspaceConflicts,
  importWorkspaceSnapshot,
  parseWorkspaceSnapshot,
  type WorkspaceSnapshot,
} from '../storage/db';

interface WorkspaceBackupModalProps {
  open: boolean;
  companyCount: number;
  periodCount: number;
  onClose: () => void;
  onRestored: () => Promise<void>;
}

export function WorkspaceBackupModal({
  open,
  companyCount,
  periodCount,
  onClose,
  onRestored,
}: WorkspaceBackupModalProps) {
  const [pendingSnapshot, setPendingSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [conflicts, setConflicts] = useState<{
    conflictingCompanyIds: string[];
    conflictingPeriodIds: string[];
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function handleExport() {
    setErrorMsg(null);
    setBusy(true);
    try {
      const snapshot = await exportWorkspaceSnapshot();
      const json = JSON.stringify(snapshot, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `earnings-quality-lab-workspace-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setStatusMsg(
        `Exported ${snapshot.companies.length} companies and ${snapshot.periods.length} fiscal periods with full provenance.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to export workspace.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFileSelect(file: File) {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const text = await file.text();
      const snapshot = parseWorkspaceSnapshot(text);
      const conflictInfo = await findWorkspaceConflicts(snapshot);
      if (conflictInfo.conflictingCompanyIds.length === 0 && conflictInfo.conflictingPeriodIds.length === 0) {
        await applyImport(snapshot, false);
      } else {
        setPendingSnapshot(snapshot);
        setConflicts(conflictInfo);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to read backup JSON.');
    }
  }

  async function applyImport(snapshot: WorkspaceSnapshot, replaceConflicts: boolean) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await importWorkspaceSnapshot(snapshot, { replaceConflicts });
      await onRestored();
      setPendingSnapshot(null);
      setConflicts(null);
      setStatusMsg(
        `Imported ${res.addedCompanies} new company(s) (${res.updatedCompanies} updated) and ${res.addedPeriods} new period(s) (${res.updatedPeriods} replaced, ${res.skippedPeriods} skipped).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import workspace.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace backup and restore"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-dialog" style={{ maxWidth: 580 }}>
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>Workspace Backup &amp; Restore</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>
              Currently stored locally: {companyCount} company(s) · {periodCount} fiscal period(s)
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close backup modal">
            <X size={15} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--danger-soft)',
                color: 'var(--danger)',
                fontSize: 13,
              }}
            >
              {errorMsg}
            </div>
          )}

          {statusMsg && (
            <div className="finding-card positive" style={{ fontSize: 13 }}>
              {statusMsg}
            </div>
          )}

          {pendingSnapshot && conflicts ? (
            <div className="finding-card attention" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                <AlertTriangle size={16} color="#B45309" /> Overlapping Companies or Periods Detected
              </div>
              <div style={{ fontSize: 13 }}>
                Backup contains <strong>{pendingSnapshot.companies.length}</strong> company(s) and{' '}
                <strong>{pendingSnapshot.periods.length}</strong> period(s).{' '}
                {conflicts.conflictingCompanyIds.length} company ID(s) and {conflicts.conflictingPeriodIds.length}{' '}
                period ID(s) already exist in this browser.
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setPendingSnapshot(null);
                    setConflicts(null);
                  }}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => applyImport(pendingSnapshot, false)}
                  disabled={busy}
                >
                  Merge new only (keep existing)
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-amber"
                  onClick={() => applyImport(pendingSnapshot, true)}
                  disabled={busy}
                >
                  Replace conflicts &amp; merge
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="panel" style={{ padding: 14, background: 'var(--bg-canvas)' }}>
                <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>
                  Export Workspace Snapshot (.json)
                </div>
                <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  Downloads all saved companies, fiscal statements, source notes, and cell provenance as a portable
                  JSON file so you can move analyses across devices or browsers.
                </p>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleExport} disabled={busy}>
                  <Download size={14} /> Export Workspace (.json)
                </button>
              </div>

              <div className="panel" style={{ padding: 14, background: 'var(--bg-canvas)' }}>
                <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 4 }}>
                  Import / Restore Workspace (.json)
                </div>
                <p style={{ margin: '0 0 10px', fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  Restore a previously exported `.json` backup into IndexedDB. Overlapping records are previewed
                  before overwriting.
                </p>
                <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                  <Upload size={14} /> Choose backup .json
                  <input
                    type="file"
                    accept=".json,application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileSelect(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
