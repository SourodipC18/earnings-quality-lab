import type { MetricDefinition, MetricKey, Sector } from './types';

export const METRIC_DEFINITIONS: MetricDefinition[] = [
  {
    key: 'netIncome',
    label: 'Net Income',
    shortLabel: 'Net Income',
    statement: 'income',
    requiredForCore: true,
    isBridgeAdjustment: false,
    isWorkingCapitalComponent: false,
    description: 'Reported profit (or loss) after tax for the fiscal period.',
  },
  {
    key: 'operatingCashFlow',
    label: 'Operating Cash Flow',
    shortLabel: 'Operating CF',
    statement: 'cashflow',
    requiredForCore: true,
    isBridgeAdjustment: false,
    isWorkingCapitalComponent: false,
    description: 'Cash flow generated from (or used in) operating activities.',
  },
  {
    key: 'revenue',
    label: 'Revenue',
    shortLabel: 'Revenue',
    statement: 'income',
    requiredForCore: false,
    isBridgeAdjustment: false,
    isWorkingCapitalComponent: false,
    description: 'Top-line net sales or operating revenue.',
  },
  {
    key: 'depreciation',
    label: 'Depreciation & Amortization',
    shortLabel: 'D&A',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: false,
    description: 'Non-cash depreciation and amortization added back in operating cash flow.',
  },
  {
    key: 'stockBasedComp',
    label: 'Stock-Based Compensation',
    shortLabel: 'Stock Comp',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: false,
    description: 'Non-cash equity compensation expense added back in operating cash flow.',
  },
  {
    key: 'deferredTaxes',
    label: 'Deferred Income Taxes',
    shortLabel: 'Deferred Tax',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: false,
    description: 'Cash flow impact of deferred tax assets and liabilities.',
  },
  {
    key: 'receivablesAdjustment',
    label: 'CF Change in Receivables',
    shortLabel: 'CF Receivables',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: true,
    description: 'Cash flow statement working-capital line for accounts receivable (negative = cash outflow).',
  },
  {
    key: 'inventoryAdjustment',
    label: 'CF Change in Inventory',
    shortLabel: 'CF Inventory',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: true,
    description: 'Cash flow statement working-capital line for inventory (negative = cash outflow).',
  },
  {
    key: 'payablesAdjustment',
    label: 'CF Change in Payables',
    shortLabel: 'CF Payables',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: true,
    description: 'Cash flow statement working-capital line for accounts payable (positive = cash inflow).',
  },
  {
    key: 'otherWorkingCapital',
    label: 'CF Other Working Capital',
    shortLabel: 'CF Other WC',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: true,
    description: 'Other working capital adjustments reported in operating cash flow.',
  },
  {
    key: 'workingCapitalSubtotal',
    label: 'CF Working Capital Subtotal',
    shortLabel: 'WC Subtotal',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: false,
    description: 'Aggregate working capital subtotal; automatically excluded if individual WC components are mapped.',
  },
  {
    key: 'otherOperatingAdjustments',
    label: 'Other Non-Cash / Operating Adjustments',
    shortLabel: 'Other Adj.',
    statement: 'cashflow',
    requiredForCore: false,
    isBridgeAdjustment: true,
    isWorkingCapitalComponent: false,
    description: 'Other operating cash flow reconciling items (provisions, impairments, etc.).',
  },
  {
    key: 'receivables',
    label: 'Accounts Receivable (Balance)',
    shortLabel: 'Receivables Bal.',
    statement: 'balance',
    requiredForCore: false,
    isBridgeAdjustment: false,
    isWorkingCapitalComponent: false,
    description: 'Period-end balance sheet accounts receivable (used for trend context, not direct CF attribution).',
  },
  {
    key: 'inventory',
    label: 'Inventory (Balance)',
    shortLabel: 'Inventory Bal.',
    statement: 'balance',
    requiredForCore: false,
    isBridgeAdjustment: false,
    isWorkingCapitalComponent: false,
    description: 'Period-end balance sheet inventory.',
  },
  {
    key: 'payables',
    label: 'Accounts Payable (Balance)',
    shortLabel: 'Payables Bal.',
    statement: 'balance',
    requiredForCore: false,
    isBridgeAdjustment: false,
    isWorkingCapitalComponent: false,
    description: 'Period-end balance sheet accounts payable.',
  },
];

export const METRIC_BY_KEY: Record<MetricKey, MetricDefinition> = METRIC_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.key] = def;
    return acc;
  },
  {} as Record<MetricKey, MetricDefinition>
);

export const WORKING_CAPITAL_COMPONENT_KEYS: MetricKey[] = METRIC_DEFINITIONS.filter(
  (m) => m.isWorkingCapitalComponent
).map((m) => m.key);

export const NON_WC_BRIDGE_ADJUSTMENT_KEYS: MetricKey[] = [
  'depreciation',
  'stockBasedComp',
  'deferredTaxes',
  'otherOperatingAdjustments',
];

export const SECTORS: Sector[] = [
  'Manufacturing & Industrial',
  'Technology & Software',
  'Retail & Consumer',
  'Logistics & Transportation',
  'Healthcare & Life Sciences',
  'Financial Services',
  'Energy & Utilities',
  'Professional Services',
  'Other',
];

export const INVENTORY_INAPPLICABLE_SECTORS: Set<Sector> = new Set<Sector>([
  'Technology & Software',
  'Financial Services',
  'Professional Services',
]);
