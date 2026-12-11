import * as XLSX from 'xlsx';
import { METRIC_DEFINITIONS } from '../engine';

export interface TemplateSampleColumn {
  fiscalYear: number;
  values: Partial<Record<string, number | string>>;
}

export function buildTemplateWorkbookBuffer(
  sampleColumns?: TemplateSampleColumn[],
  options?: { includeExampleValues?: boolean }
): ArrayBuffer {
  const defaultCols: TemplateSampleColumn[] = sampleColumns ?? [
    {
      fiscalYear: 2024,
      values: options?.includeExampleValues
        ? {
            netIncome: 100,
            operatingCashFlow: 120,
            revenue: 850,
            depreciation: 20,
            stockBasedComp: 0,
            deferredTaxes: 0,
            receivablesAdjustment: -10,
            inventoryAdjustment: -5,
            payablesAdjustment: 5,
            receivables: 95,
            inventory: 70,
            payables: 52,
            sourceNote: 'FY2024 Annual Report, Cash Flow Statement',
          }
        : {},
    },
    {
      fiscalYear: 2025,
      values: options?.includeExampleValues
        ? {
            netIncome: 120,
            operatingCashFlow: 90,
            revenue: 940,
            depreciation: 20,
            stockBasedComp: 0,
            deferredTaxes: 0,
            receivablesAdjustment: -40,
            inventoryAdjustment: -15,
            payablesAdjustment: 5,
            receivables: 135,
            inventory: 85,
            payables: 57,
            sourceNote: 'FY2025 Annual Report, page 84',
          }
        : {},
    },
  ];

  const headers = ['Line Item (Metric)', ...defaultCols.map((c) => `FY${c.fiscalYear}`)];
  const rows: (string | number)[][] = [headers];

  for (const def of METRIC_DEFINITIONS) {
    const row: (string | number)[] = [def.label];
    for (const col of defaultCols) {
      const val = col.values[def.key];
      row.push(val !== undefined ? val : '');
    }
    rows.push(row);
  }

  // Add optional Source Note row at bottom
  rows.push([
    'Source Note',
    ...defaultCols.map((c) => (c.values.sourceNote !== undefined ? c.values.sourceNote : '')),
  ]);

  const wb = XLSX.utils.book_new();
  const wsStatements = XLSX.utils.aoa_to_sheet(rows);
  wsStatements['!cols'] = [{ wch: 36 }, ...defaultCols.map(() => ({ wch: 18 }))];
  XLSX.utils.book_append_sheet(wb, wsStatements, 'Financial Statements');

  const instructionsRows = [
    ['Earnings Quality Lab — Import Template Guide'],
    [''],
    ['1. Layout', 'Metrics are in rows (Column A), and fiscal years are in columns (FY2024, FY2025, etc.).'],
    ['2. Units', 'Keep all figures in a consistent unit scale (e.g., USD millions) and select that unit during import.'],
    ['3. Sign Convention', 'Use cash-flow statement signs for adjustments: positive (+) adds to cash relative to Net Income; negative (-) reduces cash (e.g., -40 or (40) for receivables build).'],
    ['4. Missing vs Zero', 'Leave blank or enter "-" for unreported items. Enter 0 only when the reported value is explicitly zero.'],
    ['5. Double-Counting', 'Do not map both Working Capital Subtotal and individual WC components unless you want the app to auto-exclude the subtotal.'],
    ['6. Minimum Required', 'Net Income and Operating Cash Flow for at least one fiscal year. All other lines are optional.'],
  ];
  const wsGuide = XLSX.utils.aoa_to_sheet(instructionsRows);
  wsGuide['!cols'] = [{ wch: 22 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, wsGuide, 'Instructions');

  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return out;
}

export function downloadTemplateXlsx(includeExampleValues = true): void {
  const buffer = buildTemplateWorkbookBuffer(undefined, { includeExampleValues });
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = includeExampleValues
    ? 'earnings-quality-lab-template-with-sample.xlsx'
    : 'earnings-quality-lab-template-blank.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
