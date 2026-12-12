import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, PenLine, Upload, X } from 'lucide-react';
import {
  computeFiscalYearEndDate,
  formatMoney,
  METRIC_DEFINITIONS,
  normalizeUnitValue,
  UNIT_LABELS,
  WORKING_CAPITAL_COMPONENT_KEYS,
} from '../engine';
import type {
  Company,
  CustomAdjustment,
  FieldValue,
  FiscalPeriodRecord,
  MetricKey,
  UnitScale,
} from '../engine';
import {
  buildAutoRowMappings,
  buildFiscalPeriodRecordsFromSheet,
  detectYearColumnsForHeader,
  downloadTemplateXlsx,
  parseFinancialNumber,
  parseSpreadsheetBuffer,
  transposeParsedSheet,
  type NumberFormatConvention,
  type ParsedSheet,
  type ParsedWorkbook,
  type RowMappingEntry,
} from '../import';
import { findDuplicatePeriods, type DuplicatePeriodStrategy } from '../storage/db';

interface ImportStatementsModalProps {
  open: boolean;
  company: Company | null;
  initialMode?: 'spreadsheet' | 'manual';
  editPeriod?: FiscalPeriodRecord | null;
  onClose: () => void;
  onSavePeriods: (
    records: FiscalPeriodRecord[],
    options: { duplicateStrategy: DuplicatePeriodStrategy }
  ) => Promise<void>;
}

const CORE_AND_OPTIONAL_MANUAL_KEYS: MetricKey[] = METRIC_DEFINITIONS.map((d) => d.key);

export function ImportStatementsModal({
  open,
  company,
  initialMode = 'spreadsheet',
  editPeriod = null,
  onClose,
  onSavePeriods,
}: ImportStatementsModalProps) {
  const [mode, setMode] = useState<'spreadsheet' | 'manual'>(initialMode);

  // Spreadsheet state
  const [workbook, setWorkbook] = useState<ParsedWorkbook | null>(null);
  const [selectedSheetName, setSelectedSheetName] = useState<string>('');
  const [transposeSheet, setTransposeSheet] = useState<boolean>(false);
  const [headerRowIndex, setHeaderRowIndex] = useState<number>(0);
  const [labelColIndex, setLabelColIndex] = useState<number>(0);
  const [importUnitScale, setImportUnitScale] = useState<UnitScale>('millions');
  const [numberFormat, setNumberFormat] = useState<NumberFormatConvention>('us');
  const [formatConfirmed, setFormatConfirmed] = useState<boolean>(true);
  const [defaultSourceNote, setDefaultSourceNote] = useState<string>('');
  const [yearColumns, setYearColumns] = useState<Array<{ colIndex: number; headerText: string; fiscalYear: number | null; include: boolean }>>([]);
  const [rowMappings, setRowMappings] = useState<RowMappingEntry[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);

  // Manual entry state
  const [manualYear, setManualYear] = useState<number>(2025);
  const [manualUnitScale, setManualUnitScale] = useState<UnitScale>('millions');
  const [manualNumberFormat, setManualNumberFormat] = useState<NumberFormatConvention>('us');
  const [manualSourceNote, setManualSourceNote] = useState<string>('');
  const [manualInputs, setManualInputs] = useState<Partial<Record<MetricKey, string>>>({});
  const [manualCustomAdjustments, setManualCustomAdjustments] = useState<
    Array<{ id: string; label: string; rawValue: string; existing?: CustomAdjustment }>
  >([]);
  const [manualError, setManualError] = useState<string | null>(null);

  // Duplicate preview state
  const [pendingRecords, setPendingRecords] = useState<FiscalPeriodRecord[] | null>(null);
  const [duplicateExisting, setDuplicateExisting] = useState<FiscalPeriodRecord[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !company) return;
    setMode(editPeriod ? 'manual' : initialMode);
    setImportUnitScale(company.unitScale);
    setManualUnitScale(company.unitScale);
    setManualNumberFormat('us');
    setPendingRecords(null);
    setDuplicateExisting([]);
    setParseError(null);
    setParseWarnings([]);
    setManualError(null);

    if (editPeriod) {
      setManualYear(editPeriod.fiscalYear);
      setManualSourceNote(editPeriod.sourceNote ?? '');
      const nextInputs: Partial<Record<MetricKey, string>> = {};
      for (const k of CORE_AND_OPTIONAL_MANUAL_KEYS) {
        const f = editPeriod.fields[k];
        if (f) {
          nextInputs[k] = String(f.value);
        }
      }
      setManualInputs(nextInputs);
      setManualCustomAdjustments(
        (editPeriod.customAdjustments ?? []).map((c) => ({
          id: c.id,
          label: c.label,
          rawValue: String(c.value),
          existing: c,
        }))
      );
    } else {
      setManualYear(2025);
      setManualSourceNote('');
      setManualInputs({});
      setManualCustomAdjustments([]);
    }
  }, [open, company, initialMode, editPeriod]);

  const rawSheet = workbook && selectedSheetName ? workbook.sheets[selectedSheetName] : null;
  const activeSheet: ParsedSheet | null = useMemo(() => {
    if (!rawSheet) return null;
    return transposeSheet ? transposeParsedSheet(rawSheet) : rawSheet;
  }, [rawSheet, transposeSheet]);

  function applySheetLayout(
    sheet: ParsedSheet | null,
    nextHeaderRow: number,
    nextLabelCol: number
  ) {
    if (!sheet) return;
    setHeaderRowIndex(nextHeaderRow);
    setLabelColIndex(nextLabelCol);
    const cols = detectYearColumnsForHeader(sheet, nextHeaderRow, nextLabelCol);
    setYearColumns(
      cols.map((col) => ({
        ...col,
        include: col.fiscalYear !== null,
      }))
    );
    setRowMappings(buildAutoRowMappings(sheet, nextLabelCol, nextHeaderRow));
    setParseWarnings([]);
  }

  function initSheetState(wb: ParsedWorkbook, sheetName: string, shouldTranspose = false) {
    setSelectedSheetName(sheetName);
    setTransposeSheet(shouldTranspose);
    const raw = wb.sheets[sheetName];
    if (!raw) return;
    const sheet = shouldTranspose ? transposeParsedSheet(raw) : raw;
    applySheetLayout(sheet, sheet.detectedHeaderRowIndex, 0);
    setNumberFormat(sheet.formatDetection.recommended);
    setFormatConfirmed(!sheet.formatDetection.hasAmbiguity);
  }

  async function handleFileSelect(file: File) {
    setParseError(null);
    setPendingRecords(null);
    try {
      const buffer = await file.arrayBuffer();
      const parsed = parseSpreadsheetBuffer(buffer, file.name);
      if (parsed.sheetNames.length === 0) {
        setParseError('No worksheets were found in this file.');
        return;
      }
      setWorkbook(parsed);
      initSheetState(parsed, parsed.sheetNames[0]);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Could not parse spreadsheet: ${err.message}`
          : 'Could not parse spreadsheet.'
      );
    }
  }

  const hasDoubleCountMapping = useMemo(() => {
    const mapped = new Set(rowMappings.map((m) => m.targetMetric));
    const hasSubtotal = mapped.has('workingCapitalSubtotal');
    const hasComponent = WORKING_CAPITAL_COMPONENT_KEYS.some((k) => mapped.has(k));
    return hasSubtotal && hasComponent;
  }, [rowMappings]);

  if (!open || !company) return null;

  async function stageRecordsForSave(records: FiscalPeriodRecord[]) {
    if (!company) return;
    const duplicates = await findDuplicatePeriods(
      company.id,
      records.map((r) => r.fiscalYear)
    );
    if (duplicates.length > 0 && !editPeriod) {
      setPendingRecords(records);
      setDuplicateExisting(duplicates);
      return;
    }

    setSaving(true);
    try {
      await onSavePeriods(records, { duplicateStrategy: 'replace' });
      setPendingRecords(null);
      setDuplicateExisting([]);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  async function handleSpreadsheetCommit() {
    if (!company || !workbook || !activeSheet) return;
    if (!formatConfirmed && activeSheet.formatDetection.hasAmbiguity) {
      setParseError('Please confirm the number format convention (US vs European) above before importing.');
      return;
    }

    const activeYears = yearColumns.filter((y) => y.include && y.fiscalYear !== null);
    if (activeYears.length === 0) {
      setParseError('Select at least one column with a valid 4-digit fiscal year.');
      return;
    }

    const hasMappedMetric = rowMappings.some(
      (m) => m.targetMetric !== 'ignore' && m.targetMetric !== 'source_note'
    );
    if (!hasMappedMetric) {
      setParseError('Map at least one financial statement row before importing.');
      return;
    }

    const result = buildFiscalPeriodRecordsFromSheet({
      companyId: company.id,
      fiscalYearEndMonthDay: company.fiscalYearEndMonthDay,
      companyUnitScale: company.unitScale,
      importUnitScale,
      workbookName: workbook.fileName,
      sheet: activeSheet,
      labelColIndex,
      yearColumns: activeYears.map((y) => ({
        colIndex: y.colIndex,
        fiscalYear: y.fiscalYear!,
      })),
      rowMappings,
      numberFormat,
      defaultSourceNote,
    });

    setParseWarnings(result.warnings);

    if (result.records.length === 0) {
      setParseError('No usable numeric values were extracted from the mapped rows and year columns.');
      return;
    }

    setParseError(null);
    await stageRecordsForSave(result.records);
  }

  async function handleManualCommit() {
    if (!company) return;
    if (!Number.isInteger(manualYear) || manualYear < 1900 || manualYear > 2100) {
      setManualError('Enter a valid 4-digit fiscal year (e.g., 2025).');
      return;
    }

    const timestamp = new Date().toISOString();
    const fields: Partial<Record<MetricKey, FieldValue>> = {};

    for (const key of CORE_AND_OPTIONAL_MANUAL_KEYS) {
      const raw = manualInputs[key];
      if (raw === undefined || raw.trim() === '') continue;
      const parsed = parseFinancialNumber(raw, manualNumberFormat);
      if (parsed.kind === 'missing') continue;
      if (parsed.kind === 'invalid' || parsed.value === null) {
        setManualError(`Invalid numeric value for ${METRIC_DEFINITIONS.find((d) => d.key === key)?.label}: "${raw}"`);
        return;
      }

      fields[key] = {
        value: normalizeUnitValue(parsed.value, manualUnitScale, company.unitScale),
        provenance: {
          kind: 'manual',
          note: manualSourceNote.trim() || undefined,
          rawDisplay: raw.trim(),
          originalValue: parsed.value,
          originalUnit: manualUnitScale,
          normalizedUnit: company.unitScale,
          importedAt: timestamp,
        },
      };
    }

    const customAdjustments: CustomAdjustment[] = [];
    for (const item of manualCustomAdjustments) {
      const raw = item.rawValue.trim();
      if (!raw) continue;
      const parsed = parseFinancialNumber(raw, manualNumberFormat);
      if (parsed.kind === 'missing') continue;
      if (parsed.kind === 'invalid' || parsed.value === null) {
        setManualError(`Invalid numeric value for custom adjustment "${item.label}": "${raw}"`);
        return;
      }
      customAdjustments.push({
        id: item.id,
        label: item.label.trim() || 'Custom Adjustment',
        value: normalizeUnitValue(parsed.value, manualUnitScale, company.unitScale),
        provenance: item.existing
          ? {
              ...item.existing.provenance,
              note: manualSourceNote.trim() || item.existing.provenance.note,
            }
          : {
              kind: 'manual',
              note: manualSourceNote.trim() || undefined,
              rawDisplay: raw,
              originalValue: parsed.value,
              originalUnit: manualUnitScale,
              normalizedUnit: company.unitScale,
              importedAt: timestamp,
            },
      });
    }

    if (fields.netIncome === undefined || fields.operatingCashFlow === undefined) {
      setManualError('Minimum inputs required: Net Income and Operating Cash Flow.');
      return;
    }

    setManualError(null);
    const record: FiscalPeriodRecord = {
      id: `${company.id}::${manualYear}`,
      companyId: company.id,
      fiscalYear: manualYear,
      periodLabel: `FY${manualYear}`,
      fiscalYearEndDate: computeFiscalYearEndDate(manualYear, company.fiscalYearEndMonthDay),
      sourceNote: manualSourceNote.trim() || undefined,
      fields,
      customAdjustments: customAdjustments.length > 0 ? customAdjustments : undefined,
      updatedAt: timestamp,
    };

    await stageRecordsForSave([record]);
  }

  async function handleDuplicateDecision(duplicateStrategy: DuplicatePeriodStrategy) {
    if (!pendingRecords) return;
    setSaving(true);
    try {
      await onSavePeriods(pendingRecords, { duplicateStrategy });
      setPendingRecords(null);
      setDuplicateExisting([]);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label={`Import or edit statements for ${company.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-dialog wide">
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
              {editPeriod ? `Edit ${editPeriod.periodLabel}` : 'Import / Enter Financial Statements'}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--ink-muted)' }}>
              {company.name} {company.ticker ? `(${company.ticker})` : ''} · Canonical unit: {company.currency}{' '}
              {UNIT_LABELS[company.unitScale]} · FYE {company.fiscalYearEndMonthDay}
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="Close import modal">
            <X size={15} />
          </button>
        </div>

        {/* Duplicate Preview Interstitial */}
        {pendingRecords && duplicateExisting.length > 0 ? (
          <>
            <div className="modal-body">
              <div className="finding-card attention" style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, marginBottom: 4 }}>
                  <AlertTriangle size={16} color="#B45309" /> Duplicate Company-Period Records Detected
                </div>
                <div style={{ fontSize: 13 }}>
                  {duplicateExisting.length} fiscal year(s) in this import already exist for{' '}
                  <strong>{company.name}</strong>. Review the comparison below and choose whether to replace existing
                  data or cancel without making changes.
                </div>
              </div>

              <div className="table-scroll">
                <table className="fin-table">
                  <thead>
                    <tr>
                      <th>Fiscal Period</th>
                      <th className="right">Existing Net Income</th>
                      <th className="right">Incoming Net Income</th>
                      <th className="right">Existing Operating CF</th>
                      <th className="right">Incoming Operating CF</th>
                    </tr>
                  </thead>
                  <tbody>
                    {duplicateExisting.map((existing) => {
                      const incoming = pendingRecords.find((r) => r.fiscalYear === existing.fiscalYear);
                      return (
                        <tr key={existing.id}>
                          <td style={{ fontWeight: 600 }}>{existing.periodLabel}</td>
                          <td className="right num">
                            {formatMoney(existing.fields.netIncome?.value, company.currency, company.unitScale)}
                          </td>
                          <td className="right num" style={{ fontWeight: 600 }}>
                            {formatMoney(incoming?.fields.netIncome?.value, company.currency, company.unitScale)}
                          </td>
                          <td className="right num">
                            {formatMoney(existing.fields.operatingCashFlow?.value, company.currency, company.unitScale)}
                          </td>
                          <td className="right num" style={{ fontWeight: 600, color: 'var(--teal-dark)' }}>
                            {formatMoney(incoming?.fields.operatingCashFlow?.value, company.currency, company.unitScale)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  // Cancel replacement and preserve existing data untouched
                  setPendingRecords(null);
                  setDuplicateExisting([]);
                }}
                disabled={saving}
              >
                Cancel (preserve existing)
              </button>
              {pendingRecords.length > duplicateExisting.length && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => handleDuplicateDecision('skip')}
                  disabled={saving}
                >
                  Skip duplicates &amp; save new only
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleDuplicateDecision('merge')}
                disabled={saving}
                title="Keep existing fields (e.g. from another statement tab) and add/update incoming fields"
              >
                Merge fields into existing period
              </button>
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => handleDuplicateDecision('replace')}
                disabled={saving}
              >
                Replace duplicates completely
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ padding: '0 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div className="nav-tabs">
                <button
                  type="button"
                  className={`nav-tab ${mode === 'spreadsheet' ? 'active' : ''}`}
                  onClick={() => setMode('spreadsheet')}
                >
                  <FileSpreadsheet size={14} /> Spreadsheet (.xlsx / .csv)
                </button>
                <button
                  type="button"
                  className={`nav-tab ${mode === 'manual' ? 'active' : ''}`}
                  onClick={() => setMode('manual')}
                >
                  <PenLine size={14} /> Manual Entry
                </button>
              </div>
              <div style={{ display: 'flex', gap: 8, padding: '6px 0' }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => downloadTemplateXlsx(true)}
                  title="Download sample-filled template you can inspect and re-import directly"
                >
                  <Download size={13} /> Sample Template (.xlsx)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => downloadTemplateXlsx(false)}
                >
                  <Download size={13} /> Blank Template
                </button>
              </div>
            </div>

            <div className="modal-body">
              {mode === 'spreadsheet' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div
                    style={{
                      border: '1.5px dashed var(--border-strong)',
                      borderRadius: 'var(--radius-md)',
                      padding: 16,
                      background: 'var(--bg-canvas)',
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                        Upload Excel (.xlsx, .xls) or CSV statement
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                        Supports annual-report layout (metrics in rows, fiscal years in columns) &amp; accounting negatives like (1,250).
                      </div>
                    </div>
                    <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
                      <Upload size={14} /> {workbook ? 'Choose another file' : 'Select file'}
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        style={{ display: 'none' }}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleFileSelect(f);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>

                  {parseError && (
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
                      {parseError}
                    </div>
                  )}

                  {workbook && activeSheet && (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={transposeSheet}
                            onChange={(e) => {
                              initSheetState(workbook, selectedSheetName, e.target.checked);
                            }}
                          />
                          <span>Transpose rows ↔ columns (use if fiscal years are in rows)</span>
                        </label>
                        {(!rowMappings.some((m) => m.targetMetric === 'netIncome') ||
                          !rowMappings.some((m) => m.targetMetric === 'operatingCashFlow')) && (
                          <span style={{ fontSize: 12, color: 'var(--amber-dark)' }}>
                            Partial statement: you can import this tab now and merge remaining tabs for the same years.
                          </span>
                        )}
                      </div>

                      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                        <div className="form-field">
                          <label className="form-label" htmlFor="imp-sheet">
                            Worksheet ({workbook.sheetNames.length})
                          </label>
                          <select
                            id="imp-sheet"
                            className="select"
                            value={selectedSheetName}
                            onChange={(e) => initSheetState(workbook, e.target.value, transposeSheet)}
                          >
                            {workbook.sheetNames.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-field">
                          <label className="form-label" htmlFor="imp-header-row">
                            Header Row
                          </label>
                          <select
                            id="imp-header-row"
                            className="select"
                            value={headerRowIndex}
                            onChange={(e) =>
                              applySheetLayout(
                                activeSheet,
                                Number(e.target.value),
                                labelColIndex
                              )
                            }
                          >
                            {activeSheet.rows.slice(0, 15).map((row, rIdx) => (
                              <option key={rIdx} value={rIdx}>
                                Row {rIdx + 1}: {row[labelColIndex]?.rawDisplay || row[0]?.rawDisplay || '(empty)'}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-field">
                          <label className="form-label" htmlFor="imp-label-col">
                            Label Column
                          </label>
                          <select
                            id="imp-label-col"
                            className="select"
                            value={labelColIndex}
                            onChange={(e) =>
                              applySheetLayout(
                                activeSheet,
                                headerRowIndex,
                                Number(e.target.value)
                              )
                            }
                          >
                            {Array.from({ length: Math.min(activeSheet.colCount, 6) }).map((_, cIdx) => (
                              <option key={cIdx} value={cIdx}>
                                Col {String.fromCharCode(65 + cIdx)} ({activeSheet.rows[headerRowIndex]?.[cIdx]?.rawDisplay || 'Labels'})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-field">
                          <label className="form-label" htmlFor="imp-unit">
                            Unit Scale in File
                          </label>
                          <select
                            id="imp-unit"
                            className="select"
                            value={importUnitScale}
                            onChange={(e) => setImportUnitScale(e.target.value as UnitScale)}
                          >
                            {(Object.keys(UNIT_LABELS) as UnitScale[]).map((u) => (
                              <option key={u} value={u}>
                                {UNIT_LABELS[u]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="form-field">
                          <label className="form-label" htmlFor="imp-numfmt">
                            Number Format
                          </label>
                          <select
                            id="imp-numfmt"
                            className="select"
                            value={numberFormat}
                            onChange={(e) => {
                              setNumberFormat(e.target.value as NumberFormatConvention);
                              setFormatConfirmed(true);
                            }}
                          >
                            <option value="us">US / Intl (1,250.00)</option>
                            <option value="eu">European (1.250,00)</option>
                          </select>
                        </div>

                        <div className="form-field">
                          <label className="form-label" htmlFor="imp-note">
                            Default Source Note
                          </label>
                          <input
                            id="imp-note"
                            type="text"
                            className="input"
                            placeholder="e.g., FY2025 annual report, p. 84"
                            value={defaultSourceNote}
                            onChange={(e) => setDefaultSourceNote(e.target.value)}
                          />
                        </div>
                      </div>

                      {parseWarnings.length > 0 && (
                        <div className="finding-card attention">
                          <strong>Cell Parse Warnings ({parseWarnings.length}):</strong>
                          <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 12.5 }}>
                            {parseWarnings.slice(0, 5).map((w, i) => (
                              <li key={i}>{w}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {activeSheet.formatDetection.hasAmbiguity && !formatConfirmed && (
                        <div className="finding-card attention">
                          <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>
                            Confirm Ambiguous Number Format
                          </div>
                          <div style={{ fontSize: 12.5, marginBottom: 8 }}>
                            Detected values like{' '}
                            <span className="num">
                              {activeSheet.formatDetection.ambiguousSamples.slice(0, 3).join(', ')}
                            </span>{' '}
                            that depend on whether comma/dot represents thousands or decimals. Confirm which format this
                            sheet uses:
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              onClick={() => {
                                setNumberFormat('us');
                                setFormatConfirmed(true);
                              }}
                            >
                              Confirm US / Intl (1,250 = one thousand two hundred fifty)
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                setNumberFormat('eu');
                                setFormatConfirmed(true);
                              }}
                            >
                              Confirm European (1.250 = one thousand two hundred fifty)
                            </button>
                          </div>
                        </div>
                      )}

                      {hasDoubleCountMapping && (
                        <div className="finding-card attention">
                          <strong>Double-count guard active:</strong> Both Working Capital Subtotal and individual
                          working-capital components are mapped. The engine will automatically exclude the subtotal so
                          adjustments are never counted twice.
                        </div>
                      )}

                      {/* Detected Year Columns */}
                      <div>
                        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)', marginBottom: 6 }}>
                          Fiscal Year Columns
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                          {yearColumns.map((col, idx) => (
                            <div
                              key={col.colIndex}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '6px 10px',
                                border: '1px solid var(--border)',
                                borderRadius: 'var(--radius-md)',
                                background: col.include ? 'var(--bg-canvas)' : '#f3f2ef',
                                opacity: col.include ? 1 : 0.65,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={col.include}
                                onChange={(e) => {
                                  const next = [...yearColumns];
                                  next[idx] = { ...col, include: e.target.checked };
                                  setYearColumns(next);
                                }}
                                aria-label={`Include column ${col.headerText}`}
                              />
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>{col.headerText || `Col ${col.colIndex + 1}`}:</span>
                              <input
                                type="number"
                                className="input num"
                                style={{ width: 76, padding: '3px 6px', fontSize: 12.5 }}
                                value={col.fiscalYear ?? ''}
                                placeholder="YYYY"
                                onChange={(e) => {
                                  const yr = e.target.value ? Number(e.target.value) : null;
                                  const next = [...yearColumns];
                                  next[idx] = { ...col, fiscalYear: yr, include: yr !== null };
                                  setYearColumns(next);
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Row Label Mapping Preview Table */}
                      <div className="table-scroll" style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-md)' }}>
                        <table className="fin-table">
                          <thead>
                            <tr>
                              <th>Source Row Label</th>
                              <th>Mapped Field</th>
                              {yearColumns
                                .filter((y) => y.include)
                                .slice(0, 4)
                                .map((y) => (
                                  <th key={y.colIndex} className="right">
                                    FY{y.fiscalYear ?? '?'} (Raw)
                                  </th>
                                ))}
                            </tr>
                          </thead>
                          <tbody>
                            {rowMappings.map((mapping, idx) => (
                              <tr key={mapping.rowIndex}>
                                <td style={{ fontWeight: 500 }}>{mapping.sourceLabel}</td>
                                <td>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                    <select
                                      className="select"
                                      style={{ padding: '4px 8px', fontSize: 12.5, minWidth: 210 }}
                                      value={mapping.targetMetric}
                                      onChange={(e) => {
                                        const next = [...rowMappings];
                                        next[idx] = {
                                          ...mapping,
                                          targetMetric: e.target.value as RowMappingEntry['targetMetric'],
                                        };
                                        setRowMappings(next);
                                      }}
                                    >
                                      <option value="ignore">— Ignore row —</option>
                                      <option value="source_note">Source Note (text)</option>
                                      <option value="custom_adjustment">Custom CF Adjustment (use row label)</option>
                                      <optgroup label="Core & Optional Statement Fields">
                                        {METRIC_DEFINITIONS.map((def) => (
                                          <option key={def.key} value={def.key}>
                                            {def.label}
                                            {def.requiredForCore ? ' *' : ''}
                                          </option>
                                        ))}
                                      </optgroup>
                                    </select>
                                    {mapping.targetMetric === 'custom_adjustment' && (
                                      <input
                                        type="text"
                                        className="input"
                                        style={{ padding: '3px 7px', fontSize: 12 }}
                                        placeholder="Custom adjustment label"
                                        value={mapping.customLabel ?? mapping.sourceLabel}
                                        onChange={(e) => {
                                          const next = [...rowMappings];
                                          next[idx] = { ...mapping, customLabel: e.target.value };
                                          setRowMappings(next);
                                        }}
                                      />
                                    )}
                                  </div>
                                </td>
                                {yearColumns
                                  .filter((y) => y.include)
                                  .slice(0, 4)
                                  .map((y) => {
                                    const cell = activeSheet.rows[mapping.rowIndex]?.[y.colIndex];
                                    const raw = cell?.rawDisplay || '';
                                    const parsed =
                                      mapping.targetMetric !== 'ignore' &&
                                      mapping.targetMetric !== 'source_note' &&
                                      raw !== ''
                                        ? parseFinancialNumber(raw, numberFormat)
                                        : null;
                                    const normalized =
                                      parsed && parsed.value !== null
                                        ? normalizeUnitValue(parsed.value, importUnitScale, company.unitScale)
                                        : null;
                                    return (
                                      <td key={y.colIndex} className="right num" style={{ fontSize: 12.5 }}>
                                        <div>{raw || '—'}</div>
                                        {normalized !== null && importUnitScale !== company.unitScale && (
                                          <div style={{ fontSize: 10.5, color: 'var(--teal-dark)' }}>
                                            → {formatMoney(normalized, company.currency, company.unitScale)}
                                          </div>
                                        )}
                                        {parsed?.kind === 'invalid' && (
                                          <div style={{ fontSize: 10.5, color: 'var(--danger)' }}>
                                            Invalid #
                                          </div>
                                        )}
                                      </td>
                                    );
                                  })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                /* Manual Entry Tab */
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {manualError && (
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
                      {manualError}
                    </div>
                  )}

                  <div className="form-grid" style={{ gridTemplateColumns: '115px 160px 160px 1fr' }}>
                    <div className="form-field">
                      <label className="form-label" htmlFor="man-fy">
                        Fiscal Year *
                      </label>
                      <input
                        id="man-fy"
                        type="number"
                        className="input num"
                        value={manualYear}
                        disabled={Boolean(editPeriod)}
                        onChange={(e) => setManualYear(Number(e.target.value))}
                      />
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="man-unit">
                        Entry Unit Scale
                      </label>
                      <select
                        id="man-unit"
                        className="select"
                        value={manualUnitScale}
                        onChange={(e) => setManualUnitScale(e.target.value as UnitScale)}
                      >
                        {(Object.keys(UNIT_LABELS) as UnitScale[]).map((u) => (
                          <option key={u} value={u}>
                            {UNIT_LABELS[u]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="man-numfmt">
                        Number Format
                      </label>
                      <select
                        id="man-numfmt"
                        className="select"
                        value={manualNumberFormat}
                        onChange={(e) => setManualNumberFormat(e.target.value as NumberFormatConvention)}
                      >
                        <option value="us">US / Intl (1,250.00)</option>
                        <option value="eu">European (1.250,00)</option>
                      </select>
                    </div>

                    <div className="form-field">
                      <label className="form-label" htmlFor="man-note">
                        Source Note (e.g. FY2025 annual report, page 84)
                      </label>
                      <input
                        id="man-note"
                        type="text"
                        className="input"
                        placeholder="Filing, page, or internal ledger reference"
                        value={manualSourceNote}
                        onChange={(e) => setManualSourceNote(e.target.value)}
                      />
                    </div>
                  </div>

                  {manualCustomAdjustments.length > 0 && (
                    <div style={{ padding: 12, borderRadius: 'var(--radius-md)', border: '1px solid var(--border)', background: 'var(--bg-canvas)' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, color: 'var(--ink-secondary)' }}>
                        Custom Cash Flow Adjustments (preserved from spreadsheet mapping)
                      </div>
                      <div className="form-grid">
                        {manualCustomAdjustments.map((item, idx) => (
                          <div className="form-field" key={item.id}>
                            <label className="form-label" htmlFor={`man-custom-${item.id}`}>
                              {item.label}
                            </label>
                            <input
                              id={`man-custom-${item.id}`}
                              type="text"
                              className="input num"
                              value={item.rawValue}
                              onChange={(e) => {
                                const next = [...manualCustomAdjustments];
                                next[idx] = { ...item, rawValue: e.target.value };
                                setManualCustomAdjustments(next);
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="form-grid">
                    {METRIC_DEFINITIONS.map((def) => (
                      <div className="form-field" key={def.key}>
                        <label className="form-label" htmlFor={`man-${def.key}`}>
                          {def.label} {def.requiredForCore ? '*' : ''}
                        </label>
                        <input
                          id={`man-${def.key}`}
                          type="text"
                          className="input num"
                          placeholder={def.requiredForCore ? 'Required (e.g. 120 or (40))' : 'Optional (blank or - if omitted)'}
                          value={manualInputs[def.key] ?? ''}
                          onChange={(e) =>
                            setManualInputs((prev) => ({ ...prev, [def.key]: e.target.value }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn" onClick={onClose} disabled={saving}>
                Cancel
              </button>
              {mode === 'spreadsheet' ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSpreadsheetCommit}
                  disabled={!workbook || saving}
                >
                  Import mapped statements
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleManualCommit}
                  disabled={saving}
                >
                  {editPeriod ? 'Save period changes' : 'Save fiscal period'}
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
