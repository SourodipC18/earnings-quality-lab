import * as XLSX from 'xlsx';
import { METRIC_DEFINITIONS } from '../engine';
import type { FieldValue, FiscalPeriodRecord, MetricKey, UnitScale } from '../engine';
import { computeFiscalYearEndDate, normalizeUnitValue } from '../engine';
import {
  detectSheetNumberFormat,
  parseFinancialNumber,
  type NumberFormatConvention,
} from './numberParser';

export interface ParsedCell {
  row: number;
  col: number;
  cellRef: string;
  rawDisplay: string;
  numericHint: number | null;
}

export interface ParsedSheet {
  name: string;
  rowCount: number;
  colCount: number;
  rows: ParsedCell[][];
  detectedHeaderRowIndex: number;
  detectedYearColumns: Array<{ colIndex: number; headerText: string; fiscalYear: number | null }>;
  formatDetection: {
    recommended: NumberFormatConvention;
    hasAmbiguity: boolean;
    ambiguousSamples: string[];
  };
}

export interface ParsedWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, ParsedSheet>;
}

export interface RowMappingEntry {
  rowIndex: number;
  sourceLabel: string;
  targetMetric: MetricKey | 'ignore' | 'custom_adjustment' | 'source_note';
  customLabel?: string;
}

export function extractFiscalYearFromHeader(header: string): number | null {
  const trimmed = header.trim();
  if (!trimmed) return null;

  // Match FY2025, FY 2025, 2025, 2025-12-31, Dec 31, 2025
  const fourDigitMatch = trimmed.match(/(?:FY\s*)?(19\d{2}|20\d{2})\b/i);
  if (fourDigitMatch) {
    return Number(fourDigitMatch[1]);
  }

  // Match FY25 -> 2025
  const shortFyMatch = trimmed.match(/^FY\s*'?(\d{2})$/i);
  if (shortFyMatch) {
    const yy = Number(shortFyMatch[1]);
    return yy >= 80 ? 1900 + yy : 2000 + yy;
  }

  return null;
}

const EXACT_AND_SYNONYM_MAP: Array<{ metric: MetricKey; patterns: RegExp[] }> = [
  {
    metric: 'netIncome',
    patterns: [
      /^net\s*income$/i,
      /^net\s*profit$/i,
      /^net\s*earnings$/i,
      /^profit\s*(for\s*the\s*(year|period)|after\s*tax)$/i,
      /^income\s*after\s*tax$/i,
    ],
  },
  {
    metric: 'operatingCashFlow',
    patterns: [
      /^operating\s*cash\s*flow$/i,
      /^cash\s*(flow\s*)?(from|generated\s*from|provided\s*by)\s*operating\s*activities$/i,
      /^net\s*cash\s*(provided\s*by|from)\s*operating/i,
      /^operating\s*cf$/i,
      /^ocf$/i,
    ],
  },
  {
    metric: 'revenue',
    patterns: [/^revenue$/i, /^total\s*revenue$/i, /^net\s*sales$/i, /^sales$/i, /^turnover$/i],
  },
  {
    metric: 'depreciation',
    patterns: [
      /depreciation/i,
      /^d\s*&\s*a$/i,
      /amortization/i,
    ],
  },
  {
    metric: 'stockBasedComp',
    patterns: [
      /stock[\s-]*based\s*comp/i,
      /share[\s-]*based\s*(comp|payment)/i,
      /^stock\s*comp$/i,
      /^sbc$/i,
    ],
  },
  {
    metric: 'deferredTaxes',
    patterns: [/deferred\s*(income\s*)?tax/i],
  },
  {
    metric: 'receivablesAdjustment',
    patterns: [
      /^cf\s*(change\s*in\s*)?receivables$/i,
      /^(cf|cash\s*flow)\s*.*receivables/i,
      /^(increase|decrease|change)\s*(in|\/decrease\s*in)\s*(accounts\s*|trade\s*)?receivables/i,
    ],
  },
  {
    metric: 'inventoryAdjustment',
    patterns: [
      /^cf\s*(change\s*in\s*)?inventor(y|ies)$/i,
      /^(cf|cash\s*flow)\s*.*inventor(y|ies)/i,
      /^(increase|decrease|change)\s*(in|\/decrease\s*in)\s*inventor(y|ies)/i,
    ],
  },
  {
    metric: 'payablesAdjustment',
    patterns: [
      /^cf\s*(change\s*in\s*)?payables$/i,
      /^(cf|cash\s*flow)\s*.*payables/i,
      /^(increase|decrease|change)\s*(in|\/decrease\s*in)\s*(accounts\s*|trade\s*)?payables/i,
    ],
  },
  {
    metric: 'otherWorkingCapital',
    patterns: [
      /^cf\s*other\s*working\s*capital$/i,
      /other\s*working\s*capital/i,
      /other\s*operating\s*assets\s*(and|&)\s*liabilities/i,
    ],
  },
  {
    metric: 'workingCapitalSubtotal',
    patterns: [
      /working\s*capital\s*subtotal/i,
      /total\s*(changes\s*in\s*)?working\s*capital/i,
      /^(cf\s*)?working\s*capital\s*changes$/i,
      /^changes\s*in\s*operating\s*assets\s*and\s*liabilities$/i,
    ],
  },
  {
    metric: 'otherOperatingAdjustments',
    patterns: [
      /other\s*(non-?cash|operating)\s*adjustments?/i,
      /other\s*reconciling\s*items?/i,
    ],
  },
  {
    metric: 'receivables',
    patterns: [
      /accounts?\s*receivable\s*\(balance\)/i,
      /receivables?\s*\(balance\)/i,
      /^(accounts?|trade)\s*receivables?$/i,
      /^receivables\s*balance$/i,
    ],
  },
  {
    metric: 'inventory',
    patterns: [
      /inventor(y|ies)\s*\(balance\)/i,
      /^inventor(y|ies)$/i,
      /^inventory\s*balance$/i,
    ],
  },
  {
    metric: 'payables',
    patterns: [
      /accounts?\s*payable\s*\(balance\)/i,
      /payables?\s*\(balance\)/i,
      /^(accounts?|trade)\s*payables?$/i,
      /^payables\s*balance$/i,
    ],
  },
];

export function suggestMetricMapping(label: string): MetricKey | 'ignore' | 'source_note' {
  const clean = label.trim();
  if (!clean) return 'ignore';
  if (/^source\s*note/i.test(clean)) return 'source_note';

  // Exact match to canonical metric label
  for (const def of METRIC_DEFINITIONS) {
    if (clean.toLowerCase() === def.label.toLowerCase() || clean.toLowerCase() === def.shortLabel.toLowerCase()) {
      return def.key;
    }
  }

  for (const rule of EXACT_AND_SYNONYM_MAP) {
    if (rule.patterns.some((rx) => rx.test(clean))) {
      return rule.metric;
    }
  }

  return 'ignore';
}

export function parseSpreadsheetBuffer(buffer: ArrayBuffer, fileName: string): ParsedWorkbook {
  const workbook = XLSX.read(buffer, { type: 'array', raw: false });
  const sheets: Record<string, ParsedSheet> = {};

  for (const sheetName of workbook.SheetNames) {
    const ws = workbook.Sheets[sheetName];
    const ref = ws['!ref'];
    if (!ref) {
      sheets[sheetName] = {
        name: sheetName,
        rowCount: 0,
        colCount: 0,
        rows: [],
        detectedHeaderRowIndex: 0,
        detectedYearColumns: [],
        formatDetection: { recommended: 'us', hasAmbiguity: false, ambiguousSamples: [] },
      };
      continue;
    }

    const range = XLSX.utils.decode_range(ref);
    const rows: ParsedCell[][] = [];
    const rawValueSamples: string[] = [];

    for (let r = range.s.r; r <= range.e.r; r++) {
      const rowCells: ParsedCell[] = [];
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        const cell = ws[cellRef] as XLSX.CellObject | undefined;
        let rawDisplay = '';
        let numericHint: number | null = null;

        if (cell) {
          if (typeof cell.w === 'string' && cell.w.trim() !== '') {
            rawDisplay = cell.w.trim();
          } else if (cell.v !== undefined && cell.v !== null) {
            rawDisplay = String(cell.v).trim();
          }
          if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
            numericHint = cell.v;
          }
        }

        if (c > range.s.c && rawDisplay) {
          rawValueSamples.push(rawDisplay);
        }

        rowCells.push({
          row: r,
          col: c,
          cellRef,
          rawDisplay,
          numericHint,
        });
      }
      rows.push(rowCells);
    }

    // Detect best header row (row with most fiscal year columns)
    let bestHeaderRowIndex = 0;
    let bestYearCount = -1;
    for (let r = 0; r < Math.min(rows.length, 10); r++) {
      let count = 0;
      for (let c = 1; c < rows[r].length; c++) {
        if (extractFiscalYearFromHeader(rows[r][c].rawDisplay) !== null) {
          count++;
        }
      }
      if (count > bestYearCount) {
        bestYearCount = count;
        bestHeaderRowIndex = r;
      }
    }

    const headerRow = rows[bestHeaderRowIndex] ?? [];
    const detectedYearColumns = headerRow
      .slice(1)
      .map((cell, idx) => ({
        colIndex: idx + 1,
        headerText: cell.rawDisplay,
        fiscalYear: extractFiscalYearFromHeader(cell.rawDisplay),
      }))
      .filter((col) => col.headerText !== '' || col.fiscalYear !== null);

    const formatDetection = detectSheetNumberFormat(rawValueSamples);

    sheets[sheetName] = {
      name: sheetName,
      rowCount: rows.length,
      colCount: rows[0]?.length ?? 0,
      rows,
      detectedHeaderRowIndex: bestHeaderRowIndex,
      detectedYearColumns,
      formatDetection,
    };
  }

  return {
    fileName,
    sheetNames: workbook.SheetNames,
    sheets,
  };
}

export function transposeParsedSheet(sheet: ParsedSheet): ParsedSheet {
  const origRows = sheet.rows;
  if (origRows.length === 0) return sheet;

  const maxCols = Math.max(...origRows.map((r) => r.length));
  const transposedRows: ParsedCell[][] = [];

  for (let c = 0; c < maxCols; c++) {
    const newRow: ParsedCell[] = [];
    for (let r = 0; r < origRows.length; r++) {
      const origCell = origRows[r]?.[c];
      newRow.push({
        row: c,
        col: r,
        // Preserve exact original Excel cellRef for full provenance traceability
        cellRef: origCell?.cellRef ?? XLSX.utils.encode_cell({ r, c }),
        rawDisplay: origCell?.rawDisplay ?? '',
        numericHint: origCell?.numericHint ?? null,
      });
    }
    transposedRows.push(newRow);
  }

  let bestHeaderRowIndex = 0;
  let bestYearCount = -1;
  for (let r = 0; r < Math.min(transposedRows.length, 10); r++) {
    let count = 0;
    for (let c = 1; c < transposedRows[r].length; c++) {
      if (extractFiscalYearFromHeader(transposedRows[r][c].rawDisplay) !== null) {
        count++;
      }
    }
    if (count > bestYearCount) {
      bestYearCount = count;
      bestHeaderRowIndex = r;
    }
  }

  const headerRow = transposedRows[bestHeaderRowIndex] ?? [];
  const detectedYearColumns = headerRow
    .slice(1)
    .map((cell, idx) => ({
      colIndex: idx + 1,
      headerText: cell.rawDisplay,
      fiscalYear: extractFiscalYearFromHeader(cell.rawDisplay),
    }))
    .filter((col) => col.headerText !== '' || col.fiscalYear !== null);

  const rawSamples: string[] = [];
  for (let r = bestHeaderRowIndex + 1; r < transposedRows.length; r++) {
    for (let c = 1; c < transposedRows[r].length; c++) {
      if (transposedRows[r][c].rawDisplay) {
        rawSamples.push(transposedRows[r][c].rawDisplay);
      }
    }
  }

  return {
    name: sheet.name,
    rowCount: transposedRows.length,
    colCount: origRows.length,
    rows: transposedRows,
    detectedHeaderRowIndex: bestHeaderRowIndex,
    detectedYearColumns,
    formatDetection: detectSheetNumberFormat(rawSamples),
  };
}

export function detectYearColumnsForHeader(
  sheet: ParsedSheet,
  headerRowIndex: number,
  labelColIndex = 0
): Array<{ colIndex: number; headerText: string; fiscalYear: number | null }> {
  const headerRow = sheet.rows[headerRowIndex] ?? [];
  return headerRow
    .map((cell, colIndex) => ({
      colIndex,
      headerText: cell.rawDisplay,
      fiscalYear: extractFiscalYearFromHeader(cell.rawDisplay),
    }))
    .filter(
      (col) =>
        col.colIndex > labelColIndex && (col.headerText !== '' || col.fiscalYear !== null)
    );
}

export function buildAutoRowMappings(
  sheet: ParsedSheet,
  labelColIndex = 0,
  headerRowIndex = sheet.detectedHeaderRowIndex
): RowMappingEntry[] {
  const mappings: RowMappingEntry[] = [];
  for (let r = headerRowIndex + 1; r < sheet.rows.length; r++) {
    const labelCell = sheet.rows[r]?.[labelColIndex];
    const label = labelCell?.rawDisplay ?? '';
    if (!label) continue;

    // Skip rows that have no values at all in data columns
    const hasAnyData = sheet.rows[r].slice(labelColIndex + 1).some((c) => c.rawDisplay !== '');
    if (!hasAnyData) continue;

    const suggested = suggestMetricMapping(label);
    mappings.push({
      rowIndex: r,
      sourceLabel: label,
      targetMetric: suggested,
    });
  }
  return mappings;
}

export interface BuildRecordsFromSheetInput {
  companyId: string;
  fiscalYearEndMonthDay: string;
  companyUnitScale: UnitScale;
  importUnitScale: UnitScale;
  workbookName: string;
  sheet: ParsedSheet;
  labelColIndex: number;
  yearColumns: Array<{ colIndex: number; fiscalYear: number }>;
  rowMappings: RowMappingEntry[];
  numberFormat: NumberFormatConvention;
  defaultSourceNote?: string;
  importedAt?: string;
}

export interface BuildRecordsResult {
  records: FiscalPeriodRecord[];
  warnings: string[];
  ambiguousCellsCount: number;
}

export function buildFiscalPeriodRecordsFromSheet(
  input: BuildRecordsFromSheetInput
): BuildRecordsResult {
  const timestamp = input.importedAt ?? new Date().toISOString();
  const warnings: string[] = [];
  let ambiguousCellsCount = 0;
  const records: FiscalPeriodRecord[] = [];

  for (const yCol of input.yearColumns) {
    const fields: Partial<Record<MetricKey, FieldValue>> = {};
    const customAdjustments: NonNullable<FiscalPeriodRecord['customAdjustments']> = [];
    let periodSourceNote = input.defaultSourceNote?.trim() || undefined;

    for (const mapping of input.rowMappings) {
      if (mapping.targetMetric === 'ignore') continue;

      const cell = input.sheet.rows[mapping.rowIndex]?.[yCol.colIndex];
      if (!cell || cell.rawDisplay === '') continue;

      if (mapping.targetMetric === 'source_note') {
        periodSourceNote = cell.rawDisplay;
        continue;
      }

      // If Excel gave an exact numericHint AND rawDisplay is not ambiguous text-formatted, still parse rawDisplay
      // with selected numberFormat so user-confirmed convention applies consistently (or fallback to numericHint if formatted)
      let parsed = parseFinancialNumber(cell.rawDisplay, input.numberFormat);
      if (parsed.kind === 'invalid' && cell.numericHint !== null) {
        parsed = parseFinancialNumber(cell.numericHint, input.numberFormat);
      }

      if (parsed.kind === 'missing') continue;
      if (parsed.kind === 'invalid') {
        warnings.push(
          `Row "${mapping.sourceLabel}" (${cell.cellRef}): could not parse "${cell.rawDisplay}" as a number.`
        );
        continue;
      }

      if (parsed.ambiguousFormat) {
        ambiguousCellsCount++;
      }

      const originalVal = parsed.value!;
      const normalizedVal = normalizeUnitValue(
        originalVal,
        input.importUnitScale,
        input.companyUnitScale
      );

      const provenance = {
        kind: 'spreadsheet' as const,
        note: periodSourceNote,
        workbook: input.workbookName,
        sheet: input.sheet.name,
        cellRef: cell.cellRef,
        rawDisplay: cell.rawDisplay,
        originalValue: originalVal,
        originalUnit: input.importUnitScale,
        normalizedUnit: input.companyUnitScale,
        importedAt: timestamp,
      };

      if (mapping.targetMetric === 'custom_adjustment') {
        customAdjustments.push({
          id: `${mapping.rowIndex}-${yCol.fiscalYear}`,
          label: mapping.customLabel?.trim() || mapping.sourceLabel,
          value: normalizedVal,
          provenance,
        });
      } else {
        fields[mapping.targetMetric] = {
          value: normalizedVal,
          provenance,
        };
      }
    }

    // Only include period if at least one mapped metric is present
    if (Object.keys(fields).length > 0 || customAdjustments.length > 0) {
      records.push({
        id: `${input.companyId}::${yCol.fiscalYear}`,
        companyId: input.companyId,
        fiscalYear: yCol.fiscalYear,
        periodLabel: `FY${yCol.fiscalYear}`,
        fiscalYearEndDate: computeFiscalYearEndDate(
          yCol.fiscalYear,
          input.fiscalYearEndMonthDay
        ),
        sourceNote: periodSourceNote,
        fields,
        customAdjustments: customAdjustments.length > 0 ? customAdjustments : undefined,
        updatedAt: timestamp,
      });
    }
  }

  return { records, warnings, ambiguousCellsCount };
}
