import type { Company, FieldValue, FiscalPeriodRecord, MetricKey, UnitScale } from './types';
import { computeFiscalYearEndDate } from './units';

function demoField(
  value: number,
  unit: UnitScale,
  note: string,
  sheet: string,
  cellRef: string
): FieldValue {
  return {
    value,
    provenance: {
      kind: 'demo',
      note,
      workbook: 'demo-fixture',
      sheet,
      cellRef,
      rawDisplay: value < 0 ? `(${Math.abs(value)})` : String(value),
      originalValue: value,
      originalUnit: unit,
      normalizedUnit: unit,
      importedAt: '2026-01-15T09:00:00.000Z',
    },
  };
}

function buildDemoPeriod(
  company: Company,
  fiscalYear: number,
  note: string,
  values: Partial<Record<MetricKey, { val: number; sheet: string; cell: string }>>
): FiscalPeriodRecord {
  const fields: Partial<Record<MetricKey, FieldValue>> = {};
  (Object.keys(values) as MetricKey[]).forEach((key) => {
    const entry = values[key];
    if (entry) {
      fields[key] = demoField(entry.val, company.unitScale, note, entry.sheet, entry.cell);
    }
  });
  return {
    id: `${company.id}::${fiscalYear}`,
    companyId: company.id,
    fiscalYear,
    periodLabel: `FY${fiscalYear}`,
    fiscalYearEndDate: computeFiscalYearEndDate(fiscalYear, company.fiscalYearEndMonthDay),
    sourceNote: note,
    fields,
    updatedAt: '2026-01-15T09:00:00.000Z',
  };
}

export const DEMO_MERIDIAN: Company = {
  id: 'demo-meridian-precision',
  name: 'Meridian Precision Components Ltd.',
  ticker: 'MPC',
  sector: 'Manufacturing & Industrial',
  currency: 'USD',
  unitScale: 'millions',
  fiscalYearEndMonthDay: '12-31',
  entityType: 'listed',
  isDemo: true,
  demoBadgeText: 'DEMO DATA · FICTIONAL',
  description:
    'Fictional industrial manufacturer illustrating earnings-to-cash divergence: FY2025 profit rises while operating cash flow drops due to customer receivables expansion.',
  createdAt: '2026-01-15T09:00:00.000Z',
  updatedAt: '2026-01-15T09:00:00.000Z',
};

export const DEMO_VANDENBERG: Company = {
  id: 'demo-vandenberg-logistics',
  name: 'Vandenberg Logistics BV',
  sector: 'Logistics & Transportation',
  currency: 'EUR',
  unitScale: 'millions',
  fiscalYearEndMonthDay: '03-31',
  entityType: 'private',
  isDemo: true,
  demoBadgeText: 'DEMO DATA · FICTIONAL',
  description:
    'Fictional private European freight operator reporting in EUR on a March 31 fiscal calendar, including a FY2022 net loss followed by >1.4× cash conversion.',
  createdAt: '2026-01-15T09:00:00.000Z',
  updatedAt: '2026-01-15T09:00:00.000Z',
};

export const DEMO_MERIDIAN_PERIODS: FiscalPeriodRecord[] = [
  buildDemoPeriod(DEMO_MERIDIAN, 2021, 'Fictional Demo Dataset — Meridian FY2021 Summary', {
    revenue: { val: 620, sheet: 'Income Statement', cell: 'B4' },
    netIncome: { val: 58, sheet: 'Income Statement', cell: 'B14' },
    operatingCashFlow: { val: 72, sheet: 'Cash Flows', cell: 'B18' },
    depreciation: { val: 22, sheet: 'Cash Flows', cell: 'B7' },
    deferredTaxes: { val: 3, sheet: 'Cash Flows', cell: 'B9' },
    receivablesAdjustment: { val: -8, sheet: 'Cash Flows', cell: 'B12' },
    inventoryAdjustment: { val: -6, sheet: 'Cash Flows', cell: 'B13' },
    payablesAdjustment: { val: 3, sheet: 'Cash Flows', cell: 'B14' },
    receivables: { val: 78, sheet: 'Balance Sheet', cell: 'B6' },
    inventory: { val: 64, sheet: 'Balance Sheet', cell: 'B7' },
    payables: { val: 45, sheet: 'Balance Sheet', cell: 'B16' },
  }),
  buildDemoPeriod(DEMO_MERIDIAN, 2022, 'Fictional Demo Dataset — Meridian FY2022 Summary', {
    revenue: { val: 710, sheet: 'Income Statement', cell: 'C4' },
    netIncome: { val: 68, sheet: 'Income Statement', cell: 'C14' },
    operatingCashFlow: { val: 80, sheet: 'Cash Flows', cell: 'C18' },
    depreciation: { val: 24, sheet: 'Cash Flows', cell: 'C7' },
    deferredTaxes: { val: 2, sheet: 'Cash Flows', cell: 'C9' },
    receivablesAdjustment: { val: -10, sheet: 'Cash Flows', cell: 'C12' },
    inventoryAdjustment: { val: -8, sheet: 'Cash Flows', cell: 'C13' },
    payablesAdjustment: { val: 4, sheet: 'Cash Flows', cell: 'C14' },
    receivables: { val: 88, sheet: 'Balance Sheet', cell: 'C6' },
    inventory: { val: 72, sheet: 'Balance Sheet', cell: 'C7' },
    payables: { val: 49, sheet: 'Balance Sheet', cell: 'C16' },
  }),
  buildDemoPeriod(DEMO_MERIDIAN, 2023, 'Fictional Demo Dataset — Meridian FY2023 Summary', {
    revenue: { val: 805, sheet: 'Income Statement', cell: 'D4' },
    netIncome: { val: 82, sheet: 'Income Statement', cell: 'D14' },
    operatingCashFlow: { val: 94, sheet: 'Cash Flows', cell: 'D18' },
    depreciation: { val: 26, sheet: 'Cash Flows', cell: 'D7' },
    deferredTaxes: { val: 3, sheet: 'Cash Flows', cell: 'D9' },
    receivablesAdjustment: { val: -12, sheet: 'Cash Flows', cell: 'D12' },
    inventoryAdjustment: { val: -9, sheet: 'Cash Flows', cell: 'D13' },
    payablesAdjustment: { val: 4, sheet: 'Cash Flows', cell: 'D14' },
    receivables: { val: 100, sheet: 'Balance Sheet', cell: 'D6' },
    inventory: { val: 81, sheet: 'Balance Sheet', cell: 'D7' },
    payables: { val: 53, sheet: 'Balance Sheet', cell: 'D16' },
  }),
  buildDemoPeriod(DEMO_MERIDIAN, 2024, 'Fictional Demo Dataset — Meridian FY2024 Annual Report (Demo)', {
    revenue: { val: 910, sheet: 'Income Statement', cell: 'E4' },
    netIncome: { val: 100, sheet: 'Income Statement', cell: 'E14' },
    operatingCashFlow: { val: 120, sheet: 'Cash Flows', cell: 'E18' },
    depreciation: { val: 28, sheet: 'Cash Flows', cell: 'E7' },
    stockBasedComp: { val: 4, sheet: 'Cash Flows', cell: 'E8' },
    deferredTaxes: { val: 2, sheet: 'Cash Flows', cell: 'E9' },
    receivablesAdjustment: { val: -11, sheet: 'Cash Flows', cell: 'E12' },
    inventoryAdjustment: { val: -8, sheet: 'Cash Flows', cell: 'E13' },
    payablesAdjustment: { val: 5, sheet: 'Cash Flows', cell: 'E14' },
    receivables: { val: 111, sheet: 'Balance Sheet', cell: 'E6' },
    inventory: { val: 89, sheet: 'Balance Sheet', cell: 'E7' },
    payables: { val: 58, sheet: 'Balance Sheet', cell: 'E16' },
  }),
  buildDemoPeriod(DEMO_MERIDIAN, 2025, 'Fictional Demo Dataset — Meridian FY2025 Annual Report (Demo)', {
    revenue: { val: 1040, sheet: 'Income Statement', cell: 'F4' },
    netIncome: { val: 124, sheet: 'Income Statement', cell: 'F14' },
    operatingCashFlow: { val: 88, sheet: 'Cash Flows', cell: 'F18' },
    depreciation: { val: 30, sheet: 'Cash Flows', cell: 'F7' },
    stockBasedComp: { val: 5, sheet: 'Cash Flows', cell: 'F8' },
    deferredTaxes: { val: 3, sheet: 'Cash Flows', cell: 'F9' },
    receivablesAdjustment: { val: -54, sheet: 'Cash Flows', cell: 'F12' },
    inventoryAdjustment: { val: -24, sheet: 'Cash Flows', cell: 'F13' },
    payablesAdjustment: { val: 4, sheet: 'Cash Flows', cell: 'F14' },
    receivables: { val: 165, sheet: 'Balance Sheet', cell: 'F6' },
    inventory: { val: 113, sheet: 'Balance Sheet', cell: 'F7' },
    payables: { val: 62, sheet: 'Balance Sheet', cell: 'F16' },
  }),
];

export const DEMO_VANDENBERG_PERIODS: FiscalPeriodRecord[] = [
  buildDemoPeriod(DEMO_VANDENBERG, 2021, 'Fictional Demo Dataset — Vandenberg FY2021 Statutory Accounts', {
    revenue: { val: 280, sheet: 'Financials', cell: 'B4' },
    netIncome: { val: 14, sheet: 'Financials', cell: 'B11' },
    operatingCashFlow: { val: 26, sheet: 'Financials', cell: 'B22' },
    depreciation: { val: 16, sheet: 'Financials', cell: 'B14' },
    deferredTaxes: { val: 1, sheet: 'Financials', cell: 'B15' },
    receivablesAdjustment: { val: -4, sheet: 'Financials', cell: 'B17' },
    payablesAdjustment: { val: 1, sheet: 'Financials', cell: 'B18' },
    otherWorkingCapital: { val: -2, sheet: 'Financials', cell: 'B19' },
    receivables: { val: 38, sheet: 'Financials', cell: 'B26' },
    payables: { val: 24, sheet: 'Financials', cell: 'B28' },
  }),
  buildDemoPeriod(DEMO_VANDENBERG, 2022, 'Fictional Demo Dataset — Vandenberg FY2022 Statutory Accounts', {
    revenue: { val: 255, sheet: 'Financials', cell: 'C4' },
    netIncome: { val: -8, sheet: 'Financials', cell: 'C11' },
    operatingCashFlow: { val: 11, sheet: 'Financials', cell: 'C22' },
    depreciation: { val: 17, sheet: 'Financials', cell: 'C14' },
    deferredTaxes: { val: -2, sheet: 'Financials', cell: 'C15' },
    receivablesAdjustment: { val: 6, sheet: 'Financials', cell: 'C17' },
    payablesAdjustment: { val: -1, sheet: 'Financials', cell: 'C18' },
    otherOperatingAdjustments: { val: -1, sheet: 'Financials', cell: 'C20' },
    receivables: { val: 32, sheet: 'Financials', cell: 'C26' },
    payables: { val: 23, sheet: 'Financials', cell: 'C28' },
  }),
  buildDemoPeriod(DEMO_VANDENBERG, 2023, 'Fictional Demo Dataset — Vandenberg FY2023 Statutory Accounts', {
    revenue: { val: 310, sheet: 'Financials', cell: 'D4' },
    netIncome: { val: 12, sheet: 'Financials', cell: 'D11' },
    operatingCashFlow: { val: 29, sheet: 'Financials', cell: 'D22' },
    depreciation: { val: 18, sheet: 'Financials', cell: 'D14' },
    deferredTaxes: { val: 1, sheet: 'Financials', cell: 'D15' },
    receivablesAdjustment: { val: -5, sheet: 'Financials', cell: 'D17' },
    payablesAdjustment: { val: 3, sheet: 'Financials', cell: 'D18' },
    receivables: { val: 37, sheet: 'Financials', cell: 'D26' },
    payables: { val: 26, sheet: 'Financials', cell: 'D28' },
  }),
  buildDemoPeriod(DEMO_VANDENBERG, 2024, 'Fictional Demo Dataset — Vandenberg FY2024 Statutory Accounts', {
    revenue: { val: 355, sheet: 'Financials', cell: 'E4' },
    netIncome: { val: 24, sheet: 'Financials', cell: 'E11' },
    operatingCashFlow: { val: 38, sheet: 'Financials', cell: 'E22' },
    depreciation: { val: 19, sheet: 'Financials', cell: 'E14' },
    deferredTaxes: { val: 1, sheet: 'Financials', cell: 'E15' },
    receivablesAdjustment: { val: -6, sheet: 'Financials', cell: 'E17' },
    payablesAdjustment: { val: 2, sheet: 'Financials', cell: 'E18' },
    otherWorkingCapital: { val: -2, sheet: 'Financials', cell: 'E19' },
    receivables: { val: 43, sheet: 'Financials', cell: 'E26' },
    payables: { val: 28, sheet: 'Financials', cell: 'E28' },
  }),
  buildDemoPeriod(DEMO_VANDENBERG, 2025, 'Fictional Demo Dataset — Vandenberg FY2025 Statutory Accounts', {
    revenue: { val: 390, sheet: 'Financials', cell: 'F4' },
    netIncome: { val: 30, sheet: 'Financials', cell: 'F11' },
    operatingCashFlow: { val: 42, sheet: 'Financials', cell: 'F22' },
    depreciation: { val: 20, sheet: 'Financials', cell: 'F14' },
    deferredTaxes: { val: 1, sheet: 'Financials', cell: 'F15' },
    receivablesAdjustment: { val: -7, sheet: 'Financials', cell: 'F17' },
    payablesAdjustment: { val: 1, sheet: 'Financials', cell: 'F18' },
    otherWorkingCapital: { val: -3, sheet: 'Financials', cell: 'F19' },
    receivables: { val: 50, sheet: 'Financials', cell: 'F26' },
    payables: { val: 29, sheet: 'Financials', cell: 'F28' },
  }),
];

export const DEMO_BUNDLE = [
  { company: DEMO_MERIDIAN, periods: DEMO_MERIDIAN_PERIODS },
  { company: DEMO_VANDENBERG, periods: DEMO_VANDENBERG_PERIODS },
];
