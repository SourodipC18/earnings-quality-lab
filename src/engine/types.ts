export type UnitScale = 'ones' | 'thousands' | 'millions' | 'billions';

export type Sector =
  | 'Manufacturing & Industrial'
  | 'Technology & Software'
  | 'Retail & Consumer'
  | 'Logistics & Transportation'
  | 'Healthcare & Life Sciences'
  | 'Financial Services'
  | 'Energy & Utilities'
  | 'Professional Services'
  | 'Other';

export type EntityType = 'listed' | 'private' | 'international';

export type SourceKind = 'demo' | 'manual' | 'spreadsheet';

export type MetricKey =
  | 'netIncome'
  | 'operatingCashFlow'
  | 'revenue'
  | 'receivables'
  | 'inventory'
  | 'payables'
  | 'depreciation'
  | 'stockBasedComp'
  | 'deferredTaxes'
  | 'receivablesAdjustment'
  | 'inventoryAdjustment'
  | 'payablesAdjustment'
  | 'otherWorkingCapital'
  | 'workingCapitalSubtotal'
  | 'otherOperatingAdjustments';

export interface SourceProvenance {
  kind: SourceKind;
  note?: string;
  workbook?: string;
  sheet?: string;
  cellRef?: string;
  rawDisplay?: string;
  originalValue: number;
  originalUnit: UnitScale;
  normalizedUnit: UnitScale;
  importedAt: string;
}

export interface FieldValue {
  value: number;
  provenance: SourceProvenance;
}

export interface CustomAdjustment {
  id: string;
  label: string;
  value: number;
  provenance: SourceProvenance;
}

export interface FiscalPeriodRecord {
  id: string; // `${companyId}::${fiscalYear}`
  companyId: string;
  fiscalYear: number;
  periodLabel: string; // e.g. "FY2025"
  fiscalYearEndDate: string; // ISO YYYY-MM-DD
  sourceNote?: string;
  fields: Partial<Record<MetricKey, FieldValue>>;
  customAdjustments?: CustomAdjustment[];
  updatedAt: string;
}

export interface Company {
  id: string;
  name: string;
  ticker?: string;
  sector: Sector;
  currency: string; // ISO 4217 e.g. USD, EUR, GBP
  unitScale: UnitScale;
  fiscalYearEndMonthDay: string; // MM-DD e.g. "12-31"
  entityType: EntityType;
  isDemo: boolean;
  demoBadgeText?: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MetricDefinition {
  key: MetricKey;
  label: string;
  shortLabel: string;
  statement: 'income' | 'cashflow' | 'balance';
  requiredForCore: boolean;
  isBridgeAdjustment: boolean;
  isWorkingCapitalComponent: boolean;
  description: string;
}

export type CashConversionStatus = 'valid' | 'zero_profit' | 'negative_profit' | 'missing';

export interface CashConversionResult {
  status: CashConversionStatus;
  ratio: number | null;
  display: string;
  explanation: string;
}

export type YoyStatus = 'valid' | 'missing_prior' | 'non_consecutive' | 'zero_base' | 'negative_base' | 'missing_current';

export interface YoyGrowthResult {
  status: YoyStatus;
  percentage: number | null; // e.g. 0.20 for +20%
  absoluteChange: number | null;
  currentValue: number | null;
  priorValue: number | null;
  priorPeriodLabel: string | null;
  display: string;
  explanation: string;
}

export interface BridgeStep {
  id: string;
  key?: MetricKey;
  label: string;
  kind: 'start' | 'adjustment' | 'unexplained' | 'end';
  amount: number; // signed delta for adjustments/unexplained, absolute level for start/end
  runningTotal: number;
  barStart: number;
  barEnd: number;
  isPositive: boolean;
  provenance?: SourceProvenance;
}

export interface DoubleCountNotice {
  excludedSubtotalValue: number;
  mappedComponentsSum: number;
  subtotalDifference: number;
  message: string;
}

export interface FindingCitation {
  label: string;
  metricKey?: MetricKey;
  fiscalYear: number;
  formattedValue: string;
}

export interface AnalysisFinding {
  id: string;
  severity: 'attention' | 'positive' | 'neutral';
  category: 'headline' | 'reported_driver' | 'balance_sheet_signal' | 'residual' | 'missing_data';
  title: string;
  summary: string;
  citations: FindingCitation[];
}

export interface MissingFieldHint {
  key: MetricKey | 'cashFlowAdjustments';
  label: string;
  unlocks: string;
  suppressed?: boolean;
  suppressionReason?: string;
}

export interface PeriodAnalysis {
  company: Company;
  period: FiscalPeriodRecord;
  priorPeriod: FiscalPeriodRecord | null;
  hasCoreInputs: boolean;
  netIncome: number | null;
  operatingCashFlow: number | null;
  revenue: number | null;
  cashConversion: CashConversionResult;
  profitToCashGap: number | null;
  ocfMargin: number | null;
  netMargin: number | null;
  netIncomeYoy: YoyGrowthResult;
  ocfYoy: YoyGrowthResult;
  revenueYoy: YoyGrowthResult;
  bridgeSteps: BridgeStep[];
  mappedAdjustmentsTotal: number;
  unexplainedAdjustment: number | null;
  hasMaterialUnexplained: boolean;
  doubleCountNotice: DoubleCountNotice | null;
  receivablesBalanceChange: number | null;
  inventoryBalanceChange: number | null;
  payablesBalanceChange: number | null;
  sectorSuppressesInventory: boolean;
  findings: AnalysisFinding[];
  headlineFinding: AnalysisFinding | null;
  missingHints: MissingFieldHint[];
}
