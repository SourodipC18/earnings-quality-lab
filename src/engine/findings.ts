import { INVENTORY_INAPPLICABLE_SECTORS, METRIC_BY_KEY } from './metricsCatalog';
import type {
  AnalysisFinding,
  BridgeStep,
  CashConversionResult,
  Company,
  DoubleCountNotice,
  FiscalPeriodRecord,
  MissingFieldHint,
  YoyGrowthResult,
} from './types';
import { formatMoney, formatPercent } from './units';

interface FindingsInput {
  company: Company;
  period: FiscalPeriodRecord;
  priorPeriod: FiscalPeriodRecord | null;
  netIncome: number | null;
  operatingCashFlow: number | null;
  revenue: number | null;
  cashConversion: CashConversionResult;
  profitToCashGap: number | null;
  netIncomeYoy: YoyGrowthResult;
  ocfYoy: YoyGrowthResult;
  bridgeSteps: BridgeStep[];
  unexplainedAdjustment: number | null;
  hasMaterialUnexplained: boolean;
  doubleCountNotice: DoubleCountNotice | null;
  receivablesBalanceChange: number | null;
  inventoryBalanceChange: number | null;
  payablesBalanceChange: number | null;
  sectorSuppressesInventory: boolean;
}

export function buildMissingFieldHints(
  company: Company,
  period: FiscalPeriodRecord,
  sectorSuppressesInventory: boolean
): MissingFieldHint[] {
  const hints: MissingFieldHint[] = [];
  const f = period.fields;

  if (!f.revenue) {
    hints.push({
      key: 'revenue',
      label: METRIC_BY_KEY.revenue.label,
      unlocks: 'Operating cash flow margin (OCF / Revenue), net margin, and top-line growth context.',
    });
  }

  const hasAnyAdjustment =
    Boolean(
      f.depreciation ||
        f.stockBasedComp ||
        f.deferredTaxes ||
        f.receivablesAdjustment ||
        f.inventoryAdjustment ||
        f.payablesAdjustment ||
        f.otherWorkingCapital ||
        f.workingCapitalSubtotal ||
        f.otherOperatingAdjustments
    ) || (period.customAdjustments?.length ?? 0) > 0;

  if (!hasAnyAdjustment) {
    hints.push({
      key: 'cashFlowAdjustments',
      label: 'Cash Flow Adjustments (D&A, Working Capital, SBC, Deferred Tax)',
      unlocks: 'Profit-to-cash waterfall bridge explaining how Net Income reconciled to Operating Cash Flow.',
    });
  } else {
    if (!f.depreciation) {
      hints.push({
        key: 'depreciation',
        label: METRIC_BY_KEY.depreciation.label,
        unlocks: 'Separates non-cash D&A add-backs from working capital effects in the bridge.',
      });
    }
    if (!f.receivablesAdjustment) {
      hints.push({
        key: 'receivablesAdjustment',
        label: METRIC_BY_KEY.receivablesAdjustment.label,
        unlocks: 'Direct cash flow attribution for customer collections / receivables expansion.',
      });
    }
    if (!f.inventoryAdjustment) {
      if (sectorSuppressesInventory) {
        hints.push({
          key: 'inventoryAdjustment',
          label: METRIC_BY_KEY.inventoryAdjustment.label,
          unlocks: 'Cash flow impact of inventory changes.',
          suppressed: true,
          suppressionReason: `Suppressed by default for ${company.sector}, where physical inventory is typically not material.`,
        });
      } else {
        hints.push({
          key: 'inventoryAdjustment',
          label: METRIC_BY_KEY.inventoryAdjustment.label,
          unlocks: 'Direct cash flow attribution for inventory build or drawdown.',
        });
      }
    }
  }

  if (!f.receivables) {
    hints.push({
      key: 'receivables',
      label: METRIC_BY_KEY.receivables.label,
      unlocks: 'Year-over-year receivables balance trend context alongside cash flow adjustments.',
    });
  }

  if (!f.inventory && sectorSuppressesInventory) {
    hints.push({
      key: 'inventory',
      label: METRIC_BY_KEY.inventory.label,
      unlocks: 'Balance sheet inventory trend context.',
      suppressed: true,
      suppressionReason: `Suppressed by default for ${company.sector}.`,
    });
  }

  return hints;
}

export function generateFindings(input: FindingsInput): {
  findings: AnalysisFinding[];
  headlineFinding: AnalysisFinding | null;
} {
  const {
    company,
    period,
    priorPeriod,
    netIncome,
    operatingCashFlow,
    cashConversion,
    profitToCashGap,
    netIncomeYoy,
    ocfYoy,
    bridgeSteps,
    unexplainedAdjustment,
    hasMaterialUnexplained,
    doubleCountNotice,
    receivablesBalanceChange,
    inventoryBalanceChange,
    payablesBalanceChange,
  } = input;

  if (netIncome === null || operatingCashFlow === null) {
    return {
      headlineFinding: {
        id: 'missing-core',
        severity: 'neutral',
        category: 'missing_data',
        title: `Core inputs required for ${period.periodLabel}`,
        summary: `Both Net Income and Operating Cash Flow are required for ${period.periodLabel} before cash conversion and the profit-to-cash gap can be evaluated.`,
        citations: [],
      },
      findings: [],
    };
  }

  const fmt = (v: number, signed = false) =>
    formatMoney(v, company.currency, company.unitScale, { signed });
  const fy = period.fiscalYear;
  const label = period.periodLabel;
  const findings: AnalysisFinding[] = [];

  // Identify largest reported negative & positive drivers from CF adjustments only
  const adjustmentSteps = bridgeSteps.filter((s) => s.kind === 'adjustment');
  const sortedByMagnitude = [...adjustmentSteps].sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
  const negativeDrivers = adjustmentSteps
    .filter((s) => s.amount < 0)
    .sort((a, b) => a.amount - b.amount);
  const positiveDrivers = adjustmentSteps
    .filter((s) => s.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const primaryDrag = negativeDrivers[0] ?? null;
  const primaryLift = positiveDrivers[0] ?? null;

  // Determine divergence story (e.g., NI rose while OCF fell)
  const hasDivergence =
    netIncomeYoy.status === 'valid' &&
    ocfYoy.status === 'valid' &&
    (netIncomeYoy.percentage ?? 0) > 0 &&
    (ocfYoy.percentage ?? 0) < 0;

  let headlineSeverity: AnalysisFinding['severity'] = 'neutral';
  let headlineTitle = '';
  let headlineSummary = '';

  const gapAbs = profitToCashGap ?? 0;

  if (netIncome <= 0) {
    headlineSeverity = operatingCashFlow < 0 ? 'attention' : 'neutral';
    headlineTitle =
      netIncome === 0
        ? `${label}: Zero reported profit with ${fmt(operatingCashFlow)} operating cash flow`
        : `${label}: Net loss of ${fmt(netIncome)} vs. ${fmt(operatingCashFlow)} operating cash flow`;
    headlineSummary = `In ${label}, reported Net Income was ${fmt(netIncome)} and Operating Cash Flow was ${fmt(operatingCashFlow)} (profit-to-cash gap: ${fmt(gapAbs, true)}). ${cashConversion.explanation}`;
  } else if (hasDivergence && priorPeriod) {
    headlineSeverity = 'attention';
    headlineTitle = `${label}: Earnings rose ${formatPercent(netIncomeYoy.percentage, { signed: true })}, while operating cash flow fell ${formatPercent(ocfYoy.percentage, { signed: true })}`;
    const driverText = primaryDrag
      ? ` The largest reported cash-flow drag was ${primaryDrag.label} (${fmt(primaryDrag.amount, true)}), explaining ${
          gapAbs < 0 ? `${Math.min(100, Math.round((Math.abs(primaryDrag.amount) / Math.abs(gapAbs)) * 100))}% of the ${fmt(gapAbs, true)} profit-to-cash gap` : 'part of the working-capital absorption'
        }.`
      : hasMaterialUnexplained && unexplainedAdjustment !== null
      ? ` Mapped cash flow adjustments leave an unexplained residual of ${fmt(unexplainedAdjustment, true)}.`
      : '';
    headlineSummary = `In ${label}, Net Income grew from ${fmt(netIncomeYoy.priorValue!)} in ${priorPeriod.periodLabel} to ${fmt(netIncome)} (${formatPercent(netIncomeYoy.percentage, { signed: true })}), whereas Operating Cash Flow declined from ${fmt(ocfYoy.priorValue!)} to ${fmt(operatingCashFlow)} (${formatPercent(ocfYoy.percentage, { signed: true })}), lowering cash conversion to ${cashConversion.display}.${driverText}`;
  } else if (gapAbs < 0) {
    headlineSeverity = (cashConversion.ratio ?? 1) < 0.85 ? 'attention' : 'neutral';
    headlineTitle = `${label}: Cash conversion of ${cashConversion.display} (${fmt(gapAbs, true)} profit-to-cash gap)`;
    const driverClause = primaryDrag
      ? ` Reported ${primaryDrag.label} (${fmt(primaryDrag.amount, true)}) was the largest negative cash flow adjustment.`
      : '';
    headlineSummary = `In ${label}, Operating Cash Flow (${fmt(operatingCashFlow)}) trailed Net Income (${fmt(netIncome)}) by ${fmt(Math.abs(gapAbs))}, yielding ${cashConversion.display} cash conversion.${driverClause}`;
  } else {
    headlineSeverity = 'positive';
    headlineTitle = `${label}: Cash conversion of ${cashConversion.display} (${fmt(gapAbs, true)} above net income)`;
    const liftClause = primaryLift
      ? ` The largest positive reconciling item was ${primaryLift.label} (${fmt(primaryLift.amount, true)}).`
      : '';
    headlineSummary = `In ${label}, Operating Cash Flow (${fmt(operatingCashFlow)}) exceeded Net Income (${fmt(netIncome)}) by ${fmt(gapAbs)}, representing ${cashConversion.display} cash conversion.${liftClause}`;
  }

  const headlineFinding: AnalysisFinding = {
    id: `headline-${fy}`,
    severity: headlineSeverity,
    category: 'headline',
    title: headlineTitle,
    summary: headlineSummary,
    citations: [
      { label: 'Net Income', metricKey: 'netIncome', fiscalYear: fy, formattedValue: fmt(netIncome) },
      { label: 'Operating Cash Flow', metricKey: 'operatingCashFlow', fiscalYear: fy, formattedValue: fmt(operatingCashFlow) },
      ...(primaryDrag && primaryDrag.key
        ? [{ label: primaryDrag.label, metricKey: primaryDrag.key, fiscalYear: fy, formattedValue: fmt(primaryDrag.amount, true) }]
        : []),
    ],
  };
  findings.push(headlineFinding);

  // Reported CF drivers finding
  if (sortedByMagnitude.length > 0) {
    const topDrivers = sortedByMagnitude.slice(0, 3);
    const driverParts = topDrivers.map((d) => `${d.label} (${fmt(d.amount, true)})`);
    findings.push({
      id: `reported-drivers-${fy}`,
      severity: 'neutral',
      category: 'reported_driver',
      title: `${label} reported cash-flow drivers`,
      summary: `Direct cash flow statement adjustments in ${label} were led by ${driverParts.join(', ')}. These figures come from mapped cash flow statement lines rather than balance sheet approximations.`,
      citations: topDrivers
        .filter((d) => d.key)
        .map((d) => ({
          label: d.label,
          metricKey: d.key,
          fiscalYear: fy,
          formattedValue: fmt(d.amount, true),
        })),
    });
  }

  // Material unexplained residual finding
  if (hasMaterialUnexplained && unexplainedAdjustment !== null) {
    const mappedSum = adjustmentSteps.reduce((acc, s) => acc + s.amount, 0);
    findings.push({
      id: `unexplained-${fy}`,
      severity: 'attention',
      category: 'residual',
      title: `${label}: Unexplained bridge residual of ${fmt(unexplainedAdjustment, true)}`,
      summary: `In ${label}, Net Income (${fmt(netIncome)}) plus mapped cash flow adjustments (${fmt(mappedSum, true)}) equals ${fmt(netIncome + mappedSum)}, leaving an unexplained difference of ${fmt(unexplainedAdjustment, true)} against reported Operating Cash Flow (${fmt(operatingCashFlow)}). This gap reflects unmapped or omitted cash flow lines and is not attributed to any balance sheet account automatically.`,
      citations: [
        { label: 'Net Income', metricKey: 'netIncome', fiscalYear: fy, formattedValue: fmt(netIncome) },
        { label: 'Operating Cash Flow', metricKey: 'operatingCashFlow', fiscalYear: fy, formattedValue: fmt(operatingCashFlow) },
      ],
    });
  }

  // Double count prevention notice
  if (doubleCountNotice) {
    findings.push({
      id: `double-count-${fy}`,
      severity: 'neutral',
      category: 'reported_driver',
      title: `${label}: Working capital subtotal excluded to prevent double counting`,
      summary: doubleCountNotice.message,
      citations: [
        {
          label: 'WC Subtotal (excluded)',
          metricKey: 'workingCapitalSubtotal',
          fiscalYear: fy,
          formattedValue: fmt(doubleCountNotice.excludedSubtotalValue, true),
        },
      ],
    });
  }

  // Balance sheet trend observation (strictly separated from CF attribution)
  const bsNotes: string[] = [];
  const bsCitations: AnalysisFinding['citations'] = [];

  if (receivablesBalanceChange !== null && priorPeriod) {
    const dir = receivablesBalanceChange > 0 ? 'rose' : receivablesBalanceChange < 0 ? 'declined' : 'was unchanged';
    const hasCfRec = Boolean(period.fields.receivablesAdjustment);
    bsNotes.push(
      `Accounts Receivable balance ${dir} by ${fmt(receivablesBalanceChange, true)} from ${priorPeriod.periodLabel} to ${label}${
        hasCfRec
          ? ` (supporting the reported CF receivables line of ${fmt(period.fields.receivablesAdjustment!.value, true)}).`
          : '; this is a balance-sheet trend observation only and is not treated as an explicit cash flow line because no CF receivables adjustment was reported.'
      }`
    );
    bsCitations.push({
      label: 'Receivables Balance',
      metricKey: 'receivables',
      fiscalYear: fy,
      formattedValue: fmt(period.fields.receivables!.value),
    });
  }

  const suppressInv = INVENTORY_INAPPLICABLE_SECTORS.has(company.sector) && !period.fields.inventory && !period.fields.inventoryAdjustment;
  if (!suppressInv && inventoryBalanceChange !== null && priorPeriod) {
    const dir = inventoryBalanceChange > 0 ? 'increased' : inventoryBalanceChange < 0 ? 'decreased' : 'was flat';
    bsNotes.push(
      `Inventory balance ${dir} by ${fmt(inventoryBalanceChange, true)} vs. ${priorPeriod.periodLabel} (balance-sheet context).`
    );
    bsCitations.push({
      label: 'Inventory Balance',
      metricKey: 'inventory',
      fiscalYear: fy,
      formattedValue: fmt(period.fields.inventory!.value),
    });
  }

  if (payablesBalanceChange !== null && priorPeriod) {
    const dir = payablesBalanceChange > 0 ? 'increased' : payablesBalanceChange < 0 ? 'decreased' : 'was flat';
    bsNotes.push(
      `Accounts Payable balance ${dir} by ${fmt(payablesBalanceChange, true)} vs. ${priorPeriod.periodLabel} (balance-sheet context).`
    );
    bsCitations.push({
      label: 'Payables Balance',
      metricKey: 'payables',
      fiscalYear: fy,
      formattedValue: fmt(period.fields.payables!.value),
    });
  }

  if (bsNotes.length > 0) {
    findings.push({
      id: `bs-context-${fy}`,
      severity: 'neutral',
      category: 'balance_sheet_signal',
      title: `${label}: Balance-sheet working capital context (separate from CF attribution)`,
      summary: bsNotes.join(' '),
      citations: bsCitations,
    });
  }

  return { findings, headlineFinding };
}
