import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { analyzePeriod } from '../../engine';
import type { Company, FieldValue, FiscalPeriodRecord } from '../../engine';
import {
  buildAutoRowMappings,
  buildFiscalPeriodRecordsFromSheet,
  buildTemplateWorkbookBuffer,
  detectSheetNumberFormat,
  detectYearColumnsForHeader,
  parseFinancialNumber,
  parseSpreadsheetBuffer,
  transposeParsedSheet,
} from '../../import';
import {
  exportWorkspaceSnapshot,
  findDuplicatePeriods,
  findWorkspaceConflicts,
  getPeriodsForCompany,
  importWorkspaceSnapshot,
  parseWorkspaceSnapshot,
  saveCompany,
  savePeriods,
} from '../../storage/db';

const sampleCompany: Company = {
  id: 'co-template-parity',
  name: 'Parity Corp',
  sector: 'Manufacturing & Industrial',
  currency: 'USD',
  unitScale: 'millions',
  fiscalYearEndMonthDay: '12-31',
  entityType: 'listed',
  isDemo: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function manualField(value: number): FieldValue {
  return {
    value,
    provenance: {
      kind: 'manual',
      originalValue: value,
      originalUnit: 'millions',
      normalizedUnit: 'millions',
      importedAt: '2026-01-01T00:00:00.000Z',
    },
  };
}

describe('Number parser, spreadsheet importer, template parity, and IndexedDB duplicate handling', () => {
  it('recognizes accounting negatives, blanks/dashes vs explicit zeroes, and ambiguous formats', () => {
    expect(parseFinancialNumber('(1,250)', 'us')).toMatchObject({
      kind: 'number',
      value: -1250,
      ambiguousFormat: true,
    });
    expect(parseFinancialNumber('-$40.50', 'us')).toMatchObject({
      kind: 'number',
      value: -40.5,
    });
    expect(parseFinancialNumber('-', 'us')).toMatchObject({
      kind: 'missing',
      value: null,
    });
    expect(parseFinancialNumber('—', 'us')).toMatchObject({
      kind: 'missing',
      value: null,
    });
    expect(parseFinancialNumber('', 'us')).toMatchObject({
      kind: 'missing',
      value: null,
    });
    expect(parseFinancialNumber('0', 'us')).toMatchObject({
      kind: 'explicit_zero',
      value: 0,
    });

    const detection = detectSheetNumberFormat(['1.250', '(400)']);
    expect(detection.hasAmbiguity).toBe(true);
    expect(parseFinancialNumber('1.250', 'eu').value).toBe(1250);
    expect(parseFinancialNumber('1.250', 'us').value).toBe(1.25);
  });

  it('produces identical analysis results between template import and manual entry', () => {
    const buffer = buildTemplateWorkbookBuffer([
      {
        fiscalYear: 2024,
        values: {
          netIncome: 100,
          operatingCashFlow: 120,
        },
      },
      {
        fiscalYear: 2025,
        values: {
          netIncome: 120,
          operatingCashFlow: 90,
          depreciation: 20,
          receivablesAdjustment: -40,
          inventoryAdjustment: -15,
          payablesAdjustment: 5,
          sourceNote: 'FY2025 annual report, page 84',
        },
      },
    ]);

    const workbook = parseSpreadsheetBuffer(buffer, 'template.xlsx');
    const sheet = workbook.sheets['Financial Statements'];
    expect(sheet).toBeDefined();
    expect(sheet.detectedYearColumns.map((c) => c.fiscalYear)).toEqual([2024, 2025]);

    const mappings = buildAutoRowMappings(sheet);
    const { records, warnings } = buildFiscalPeriodRecordsFromSheet({
      companyId: sampleCompany.id,
      fiscalYearEndMonthDay: sampleCompany.fiscalYearEndMonthDay,
      companyUnitScale: 'millions',
      importUnitScale: 'millions',
      workbookName: workbook.fileName,
      sheet,
      labelColIndex: 0,
      yearColumns: sheet.detectedYearColumns.map((c) => ({
        colIndex: c.colIndex,
        fiscalYear: c.fiscalYear!,
      })),
      rowMappings: mappings,
      numberFormat: 'us',
    });

    expect(warnings).toHaveLength(0);
    expect(records).toHaveLength(2);
    expect(records[1].sourceNote).toBe('FY2025 annual report, page 84');
    expect(records[1].fields.receivablesAdjustment?.provenance.sheet).toBe('Financial Statements');
    expect(records[1].fields.receivablesAdjustment?.provenance.cellRef).toBeTruthy();

    // Manual equivalent
    const manual2024: FiscalPeriodRecord = {
      id: `${sampleCompany.id}::2024`,
      companyId: sampleCompany.id,
      fiscalYear: 2024,
      periodLabel: 'FY2024',
      fiscalYearEndDate: '2024-12-31',
      fields: {
        netIncome: manualField(100),
        operatingCashFlow: manualField(120),
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    const manual2025: FiscalPeriodRecord = {
      id: `${sampleCompany.id}::2025`,
      companyId: sampleCompany.id,
      fiscalYear: 2025,
      periodLabel: 'FY2025',
      fiscalYearEndDate: '2025-12-31',
      fields: {
        netIncome: manualField(120),
        operatingCashFlow: manualField(90),
        depreciation: manualField(20),
        receivablesAdjustment: manualField(-40),
        inventoryAdjustment: manualField(-15),
        payablesAdjustment: manualField(5),
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const importedAnalysis = analyzePeriod(sampleCompany, records[1], records);
    const manualAnalysis = analyzePeriod(sampleCompany, manual2025, [manual2024, manual2025]);

    expect(importedAnalysis.cashConversion.ratio).toBe(manualAnalysis.cashConversion.ratio);
    expect(importedAnalysis.profitToCashGap).toBe(manualAnalysis.profitToCashGap);
    expect(importedAnalysis.netIncomeYoy.percentage).toBe(manualAnalysis.netIncomeYoy.percentage);
    expect(importedAnalysis.ocfYoy.percentage).toBe(manualAnalysis.ocfYoy.percentage);
    expect(importedAnalysis.unexplainedAdjustment).toBe(manualAnalysis.unexplainedAdjustment);
  });

  it('preserves existing IndexedDB records when duplicate replacement is canceled, and updates when confirmed', async () => {
    await saveCompany(sampleCompany);
    const initial2025: FiscalPeriodRecord = {
      id: `${sampleCompany.id}::2025`,
      companyId: sampleCompany.id,
      fiscalYear: 2025,
      periodLabel: 'FY2025',
      fiscalYearEndDate: '2025-12-31',
      fields: {
        netIncome: manualField(120),
        operatingCashFlow: manualField(90),
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    await savePeriods([initial2025], { replaceDuplicates: true });

    const duplicates = await findDuplicatePeriods(sampleCompany.id, [2025]);
    expect(duplicates).toHaveLength(1);

    const incoming2025: FiscalPeriodRecord = {
      ...initial2025,
      fields: {
        netIncome: manualField(999),
        operatingCashFlow: manualField(888),
      },
    };

    // Simulate user canceling duplicate replacement
    const canceled = await savePeriods([incoming2025], { replaceDuplicates: false });
    expect(canceled.saved).toHaveLength(0);
    expect(canceled.skippedYears).toEqual([2025]);

    const afterCancel = await getPeriodsForCompany(sampleCompany.id);
    expect(afterCancel[0].fields.netIncome?.value).toBe(120);

    // Simulate user confirming duplicate replacement
    const confirmed = await savePeriods([incoming2025], { replaceDuplicates: true });
    expect(confirmed.saved).toHaveLength(1);

    const afterConfirm = await getPeriodsForCompany(sampleCompany.id);
    expect(afterConfirm[0].fields.netIncome?.value).toBe(999);
  });

  it('parses CSV with European formatting and normalizes thousands to millions while preserving original provenance', () => {
    const csv = [
      'Line Item;FY2024;FY2025',
      'Net Income;"100.000,00";"120.000,00"',
      'Operating Cash Flow;"120.000,00";"90.000,00"',
      'Depreciation;"20.000,00";"20.000,00"',
      'CF Change in Receivables;"(10.000,00)";"(40.000,00)"',
      'CF Change in Inventory;"(5.000,00)";"(15.000,00)"',
      'CF Change in Payables;"5.000,00";"5.000,00"',
    ].join('\n');

    const buffer = new TextEncoder().encode(csv).buffer;
    const wb = parseSpreadsheetBuffer(buffer, 'eu-filing.csv');
    const sheet = wb.sheets[wb.sheetNames[0]];
    expect(sheet.formatDetection.recommended).toBe('eu');

    const mappings = buildAutoRowMappings(sheet);
    const { records, warnings } = buildFiscalPeriodRecordsFromSheet({
      companyId: sampleCompany.id,
      fiscalYearEndMonthDay: '12-31',
      companyUnitScale: 'millions',
      importUnitScale: 'thousands',
      workbookName: 'eu-filing.csv',
      sheet,
      labelColIndex: 0,
      yearColumns: sheet.detectedYearColumns.map((c) => ({
        colIndex: c.colIndex,
        fiscalYear: c.fiscalYear!,
      })),
      rowMappings: mappings,
      numberFormat: 'eu',
      defaultSourceNote: 'European Statutory Filing',
    });

    expect(warnings).toHaveLength(0);
    expect(records[1].fields.netIncome?.value).toBe(120);
    expect(records[1].fields.netIncome?.provenance.originalValue).toBe(120000);
    expect(records[1].fields.netIncome?.provenance.originalUnit).toBe('thousands');
    expect(records[1].fields.receivablesAdjustment?.value).toBe(-40);
  });

  it('supports custom headerRowIndex, labelColIndex, and surfaces invalid-cell warnings', () => {
    const csv = [
      'Annual Report Extract,,',
      'Note,Metric,FY2024,FY2025',
      'p.42,Net Income,100,120',
      'p.45,Operating Cash Flow,120,90',
      'p.45,Depreciation,20,bad_text',
    ].join('\n');

    const buffer = new TextEncoder().encode(csv).buffer;
    const wb = parseSpreadsheetBuffer(buffer, 'offset-layout.csv');
    const sheet = wb.sheets[wb.sheetNames[0]];

    const cols = detectYearColumnsForHeader(sheet, 1, 1);
    expect(cols.map((c) => c.fiscalYear)).toEqual([2024, 2025]);

    const mappings = buildAutoRowMappings(sheet, 1, 1);
    const { records, warnings } = buildFiscalPeriodRecordsFromSheet({
      companyId: sampleCompany.id,
      fiscalYearEndMonthDay: '12-31',
      companyUnitScale: 'millions',
      importUnitScale: 'millions',
      workbookName: 'offset-layout.csv',
      sheet,
      labelColIndex: 1,
      yearColumns: cols.map((c) => ({ colIndex: c.colIndex, fiscalYear: c.fiscalYear! })),
      rowMappings: mappings,
      numberFormat: 'us',
    });

    expect(records).toHaveLength(2);
    expect(records[1].fields.netIncome?.value).toBe(120);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('bad_text');
  });

  it('exports, validates, and merges/replaces workspace JSON snapshots', async () => {
    const snapshot = await exportWorkspaceSnapshot();
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.companies.length).toBeGreaterThanOrEqual(1);

    expect(() => parseWorkspaceSnapshot('{bad json')).toThrow('not valid JSON');
    expect(() => parseWorkspaceSnapshot('{"schemaVersion":99}')).toThrow('Unsupported');

    const roundTrip = parseWorkspaceSnapshot(JSON.stringify(snapshot));
    const conflicts = await findWorkspaceConflicts(roundTrip);
    expect(conflicts.conflictingCompanyIds).toContain(sampleCompany.id);

    const mergeSkip = await importWorkspaceSnapshot(roundTrip, { replaceConflicts: false });
    expect(mergeSkip.addedCompanies).toBe(0);

    const mergeReplace = await importWorkspaceSnapshot(roundTrip, { replaceConflicts: true });
    expect(mergeReplace.updatedCompanies).toBeGreaterThanOrEqual(1);
  });

  it('merges partial multi-tab imports field-by-field and supports transposed years-in-rows sheets', async () => {
    const mergeCompany: Company = {
      ...sampleCompany,
      id: 'co-merge-test',
      name: 'Multi-Tab Corp',
    };
    await saveCompany(mergeCompany);

    const isRecord: FiscalPeriodRecord = {
      id: `${mergeCompany.id}::2025`,
      companyId: mergeCompany.id,
      fiscalYear: 2025,
      periodLabel: 'FY2025',
      fiscalYearEndDate: '2025-12-31',
      sourceNote: 'Income Statement Tab',
      fields: {
        netIncome: manualField(120),
        revenue: manualField(940),
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await savePeriods([isRecord], { duplicateStrategy: 'replace' });

    const cfRecord: FiscalPeriodRecord = {
      id: `${mergeCompany.id}::2025`,
      companyId: mergeCompany.id,
      fiscalYear: 2025,
      periodLabel: 'FY2025',
      fiscalYearEndDate: '2025-12-31',
      sourceNote: 'Cash Flow Tab',
      fields: {
        operatingCashFlow: manualField(90),
        depreciation: manualField(20),
        receivablesAdjustment: manualField(-40),
        inventoryAdjustment: manualField(-15),
        payablesAdjustment: manualField(5),
      },
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    await savePeriods([cfRecord], { duplicateStrategy: 'merge' });

    const mergedPeriods = await getPeriodsForCompany(mergeCompany.id);
    expect(mergedPeriods).toHaveLength(1);
    expect(mergedPeriods[0].fields.netIncome?.value).toBe(120);
    expect(mergedPeriods[0].fields.revenue?.value).toBe(940);
    expect(mergedPeriods[0].fields.operatingCashFlow?.value).toBe(90);
    expect(mergedPeriods[0].sourceNote).toContain('Income Statement Tab');
    expect(mergedPeriods[0].sourceNote).toContain('Cash Flow Tab');

    const analysis = analyzePeriod(mergeCompany, mergedPeriods[0], mergedPeriods);
    expect(analysis.cashConversion.display).toBe('0.75×');
    expect(analysis.unexplainedAdjustment).toBe(0);

    // Transposed sheet: fiscal years in rows, metrics in columns
    const transposedCsv = [
      'Year,Net Income,Operating Cash Flow',
      'FY2024,100,120',
      'FY2025,120,90',
    ].join('\n');
    const wb = parseSpreadsheetBuffer(new TextEncoder().encode(transposedCsv).buffer, 'years-in-rows.csv');
    const transposed = transposeParsedSheet(wb.sheets[wb.sheetNames[0]]);
    expect(transposed.detectedYearColumns.map((c) => c.fiscalYear)).toEqual([2024, 2025]);

    const tMappings = buildAutoRowMappings(transposed);
    const tRes = buildFiscalPeriodRecordsFromSheet({
      companyId: mergeCompany.id,
      fiscalYearEndMonthDay: '12-31',
      companyUnitScale: 'millions',
      importUnitScale: 'millions',
      workbookName: 'years-in-rows.csv',
      sheet: transposed,
      labelColIndex: 0,
      yearColumns: transposed.detectedYearColumns.map((c) => ({
        colIndex: c.colIndex,
        fiscalYear: c.fiscalYear!,
      })),
      rowMappings: tMappings,
      numberFormat: 'us',
    });

    expect(tRes.warnings).toHaveLength(0);
    expect(tRes.records[1].fields.netIncome?.value).toBe(120);
    // Preserves original Excel cellRef (B3 = row 2, col 1 in original sheet!)
    expect(tRes.records[1].fields.netIncome?.provenance.cellRef).toBe('B3');
  });
});
