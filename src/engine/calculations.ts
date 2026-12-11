import {
  INVENTORY_INAPPLICABLE_SECTORS,
  METRIC_BY_KEY,
  NON_WC_BRIDGE_ADJUSTMENT_KEYS,
  WORKING_CAPITAL_COMPONENT_KEYS,
} from './metricsCatalog';
import { buildMissingFieldHints, generateFindings } from './findings';
import type {
  BridgeStep,
  CashConversionResult,
  Company,
  DoubleCountNotice,
  FiscalPeriodRecord,
  MetricKey,
  PeriodAnalysis,
  YoyGrowthResult,
} from './types';
import { formatMoney } from './units';

const ZERO_TOLERANCE = 1e-6;
const MATERIAL_RESIDUAL_TOLERANCE = 1e-4;

export function roundClean(val: number): number {
  const rounded = Math.round(val * 1e8) / 1e8;
  return Math.abs(rounded) < ZERO_TOLERANCE ? 0 : rounded;
}

export function computeCashConversion(
  netIncome: number | null,
  operatingCashFlow: number | null,
  currency: string,
  unitScale: Company['unitScale']
): CashConversionResult {
  if (netIncome === null || operatingCashFlow === null) {
    return {
      status: 'missing',
      ratio: null,
      display: '—',
      explanation: 'Both Net Income and Operating Cash Flow are required to calculate cash conversion.',
    };
  }

  if (Math.abs(netIncome) < ZERO_TOLERANCE) {
    return {
      status: 'zero_profit',
      ratio: null,
      display: 'N/A (zero profit)',
      explanation: `Cash conversion is unavailable because Net Income was ${formatMoney(0, currency, unitScale)}, while Operating Cash Flow was ${formatMoney(operatingCashFlow, currency, unitScale)}.`,
    };
  }

  if (netIncome < 0) {
    const gap = roundClean(operatingCashFlow - netIncome);
    return {
      status: 'negative_profit',
      ratio: null,
      display: 'N/A (net loss)',
      explanation: `Cash conversion multiple is not meaningful on a net loss (${formatMoney(netIncome, currency, unitScale)}). Operating Cash Flow was ${formatMoney(operatingCashFlow, currency, unitScale)}, a profit-to-cash difference of ${formatMoney(gap, currency, unitScale, { signed: true })}.`,
    };
  }

  const ratio = roundClean(operatingCashFlow / netIncome);
  return {
    status: 'valid',
    ratio,
    display: `${ratio.toFixed(2)}×`,
    explanation: `Operating Cash Flow (${formatMoney(operatingCashFlow, currency, unitScale)}) divided by Net Income (${formatMoney(netIncome, currency, unitScale)}) = ${ratio.toFixed(2)}×.`,
  };
}

export function computeYoyGrowth(
  currentPeriod: FiscalPeriodRecord,
  priorPeriod: FiscalPeriodRecord | null,
  metricKey: MetricKey,
  currency: string,
  unitScale: Company['unitScale']
): YoyGrowthResult {
  const currentField = currentPeriod.fields[metricKey];
  const metricLabel = METRIC_BY_KEY[metricKey].label;

  if (!currentField) {
    return {
      status: 'missing_current',
      percentage: null,
      absoluteChange: null,
      currentValue: null,
      priorValue: priorPeriod?.fields[metricKey]?.value ?? null,
      priorPeriodLabel: priorPeriod?.periodLabel ?? null,
      display: '—',
      explanation: `${metricLabel} is not reported in ${currentPeriod.periodLabel}.`,
    };
  }

  const currentValue = currentField.value;

  if (!priorPeriod) {
    return {
      status: 'missing_prior',
      percentage: null,
      absoluteChange: null,
      currentValue,
      priorValue: null,
      priorPeriodLabel: null,
      display: 'N/A (no prior year)',
      explanation: `No prior fiscal year is available to compute ${metricLabel} growth.`,
    };
  }

  if (priorPeriod.fiscalYear !== currentPeriod.fiscalYear - 1) {
    return {
      status: 'non_consecutive',
      percentage: null,
      absoluteChange: null,
      currentValue,
      priorValue: priorPeriod.fields[metricKey]?.value ?? null,
      priorPeriodLabel: priorPeriod.periodLabel,
      display: 'N/A (non-consecutive)',
      explanation: `${priorPeriod.periodLabel} and ${currentPeriod.periodLabel} are not consecutive fiscal years; YoY growth is suppressed.`,
    };
  }

  const priorField = priorPeriod.fields[metricKey];
  if (!priorField) {
    return {
      status: 'missing_prior',
      percentage: null,
      absoluteChange: null,
      currentValue,
      priorValue: null,
      priorPeriodLabel: priorPeriod.periodLabel,
      display: 'N/A (prior missing)',
      explanation: `${metricLabel} was not reported in ${priorPeriod.periodLabel}.`,
    };
  }

  const priorValue = priorField.value;
  const absoluteChange = roundClean(currentValue - priorValue);

  if (Math.abs(priorValue) < ZERO_TOLERANCE) {
    return {
      status: 'zero_base',
      percentage: null,
      absoluteChange,
      currentValue,
      priorValue,
      priorPeriodLabel: priorPeriod.periodLabel,
      display: `N/A (${formatMoney(absoluteChange, currency, unitScale, { signed: true })} from 0)`,
      explanation: `YoY % is undefined because ${priorPeriod.periodLabel} ${metricLabel} was 0; absolute change was ${formatMoney(absoluteChange, currency, unitScale, { signed: true })} (to ${formatMoney(currentValue, currency, unitScale)}).`,
    };
  }

  if (priorValue < 0) {
    return {
      status: 'negative_base',
      percentage: null,
      absoluteChange,
      currentValue,
      priorValue,
      priorPeriodLabel: priorPeriod.periodLabel,
      display: `N/A (${formatMoney(priorValue, currency, unitScale)} → ${formatMoney(currentValue, currency, unitScale)})`,
      explanation: `YoY % is suppressed because ${priorPeriod.periodLabel} ${metricLabel} was negative (${formatMoney(priorValue, currency, unitScale)}). Underlying move: ${formatMoney(priorValue, currency, unitScale)} to ${formatMoney(currentValue, currency, unitScale)} (${formatMoney(absoluteChange, currency, unitScale, { signed: true })}).`,
    };
  }

  const percentage = roundClean((currentValue - priorValue) / priorValue);
  const pctFormatted = `${percentage >= 0 ? '+' : ''}${(percentage * 100).toFixed(1)}%`;

  return {
    status: 'valid',
    percentage,
    absoluteChange,
    currentValue,
    priorValue,
    priorPeriodLabel: priorPeriod.periodLabel,
    display: pctFormatted,
    explanation: `Changed from ${formatMoney(priorValue, currency, unitScale)} in ${priorPeriod.periodLabel} to ${formatMoney(currentValue, currency, unitScale)} in ${currentPeriod.periodLabel} (${pctFormatted}).`,
  };
}

export interface BridgeComputationResult {
  steps: BridgeStep[];
  mappedAdjustmentsTotal: number;
  unexplainedAdjustment: number | null;
  hasMaterialUnexplained: boolean;
  doubleCountNotice: DoubleCountNotice | null;
}

export function computeWaterfallBridge(
  period: FiscalPeriodRecord,
  currency: string,
  unitScale: Company['unitScale']
): BridgeComputationResult {
  const niField = period.fields.netIncome;
  const ocfField = period.fields.operatingCashFlow;

  if (!niField || !ocfField) {
    return {
      steps: [],
      mappedAdjustmentsTotal: 0,
      unexplainedAdjustment: null,
      hasMaterialUnexplained: false,
      doubleCountNotice: null,
    };
  }

  const netIncome = niField.value;
  const ocf = ocfField.value;

  const steps: BridgeStep[] = [
    {
      id: 'start-netIncome',
      key: 'netIncome',
      label: 'Net Income',
      kind: 'start',
      amount: netIncome,
      runningTotal: netIncome,
      barStart: 0,
      barEnd: netIncome,
      isPositive: netIncome >= 0,
      provenance: niField.provenance,
    },
  ];

  let running = netIncome;
  let mappedAdjustmentsTotal = 0;

  // 1. Non-working-capital cash flow adjustments
  for (const key of NON_WC_BRIDGE_ADJUSTMENT_KEYS) {
    const field = period.fields[key];
    if (!field) continue;
    const amt = field.value;
    const nextRunning = roundClean(running + amt);
    steps.push({
      id: `adj-${key}`,
      key,
      label: METRIC_BY_KEY[key].shortLabel,
      kind: 'adjustment',
      amount: amt,
      runningTotal: nextRunning,
      barStart: running,
      barEnd: nextRunning,
      isPositive: amt >= 0,
      provenance: field.provenance,
    });
    running = nextRunning;
    mappedAdjustmentsTotal = roundClean(mappedAdjustmentsTotal + amt);
  }

  // 2. Working capital adjustments (with double-count prevention against workingCapitalSubtotal)
  const presentWcComponents = WORKING_CAPITAL_COMPONENT_KEYS.filter(
    (key) => period.fields[key] !== undefined
  );
  const wcSubtotalField = period.fields.workingCapitalSubtotal;
  let doubleCountNotice: DoubleCountNotice | null = null;

  if (presentWcComponents.length > 0) {
    let wcComponentsSum = 0;
    for (const key of presentWcComponents) {
      const field = period.fields[key]!;
      const amt = field.value;
      const nextRunning = roundClean(running + amt);
      steps.push({
        id: `adj-${key}`,
        key,
        label: METRIC_BY_KEY[key].shortLabel,
        kind: 'adjustment',
        amount: amt,
        runningTotal: nextRunning,
        barStart: running,
        barEnd: nextRunning,
        isPositive: amt >= 0,
        provenance: field.provenance,
      });
      running = nextRunning;
      mappedAdjustmentsTotal = roundClean(mappedAdjustmentsTotal + amt);
      wcComponentsSum = roundClean(wcComponentsSum + amt);
    }

    if (wcSubtotalField) {
      const subtotalDiff = roundClean(wcSubtotalField.value - wcComponentsSum);
      const diffText =
        Math.abs(subtotalDiff) > MATERIAL_RESIDUAL_TOLERANCE
          ? ` Note: excluded subtotal differs from the sum of mapped WC components (${formatMoney(wcComponentsSum, currency, unitScale, { signed: true })}) by ${formatMoney(subtotalDiff, currency, unitScale, { signed: true })}.`
          : ' The excluded subtotal matches the sum of mapped working-capital lines.';

      doubleCountNotice = {
        excludedSubtotalValue: wcSubtotalField.value,
        mappedComponentsSum: wcComponentsSum,
        subtotalDifference: subtotalDiff,
        message: `Working Capital Subtotal (${formatMoney(wcSubtotalField.value, currency, unitScale, { signed: true })}) was excluded from the bridge because granular working-capital components are mapped, preventing double counting.${diffText}`,
      };
    }
  } else if (wcSubtotalField) {
    const amt = wcSubtotalField.value;
    const nextRunning = roundClean(running + amt);
    steps.push({
      id: 'adj-workingCapitalSubtotal',
      key: 'workingCapitalSubtotal',
      label: METRIC_BY_KEY.workingCapitalSubtotal.shortLabel,
      kind: 'adjustment',
      amount: amt,
      runningTotal: nextRunning,
      barStart: running,
      barEnd: nextRunning,
      isPositive: amt >= 0,
      provenance: wcSubtotalField.provenance,
    });
    running = nextRunning;
    mappedAdjustmentsTotal = roundClean(mappedAdjustmentsTotal + amt);
  }

  // 3. Any custom mapped adjustments
  if (period.customAdjustments && period.customAdjustments.length > 0) {
    for (const custom of period.customAdjustments) {
      const amt = custom.value;
      const nextRunning = roundClean(running + amt);
      steps.push({
        id: `adj-custom-${custom.id}`,
        label: custom.label,
        kind: 'adjustment',
        amount: amt,
        runningTotal: nextRunning,
        barStart: running,
        barEnd: nextRunning,
        isPositive: amt >= 0,
        provenance: custom.provenance,
      });
      running = nextRunning;
      mappedAdjustmentsTotal = roundClean(mappedAdjustmentsTotal + amt);
    }
  }

  // 4. Unexplained residual = reported OCF - (NI + sum of mapped adjustments)
  const unexplained = roundClean(ocf - (netIncome + mappedAdjustmentsTotal));
  const hasMaterialUnexplained = Math.abs(unexplained) > MATERIAL_RESIDUAL_TOLERANCE;

  if (hasMaterialUnexplained) {
    const nextRunning = roundClean(running + unexplained);
    steps.push({
      id: 'unexplained-residual',
      label: 'Unexplained',
      kind: 'unexplained',
      amount: unexplained,
      runningTotal: nextRunning,
      barStart: running,
      barEnd: nextRunning,
      isPositive: unexplained >= 0,
    });
    running = nextRunning;
  }

  // 5. End bar: Reported Operating Cash Flow
  steps.push({
    id: 'end-operatingCashFlow',
    key: 'operatingCashFlow',
    label: 'Operating CF',
    kind: 'end',
    amount: ocf,
    runningTotal: ocf,
    barStart: 0,
    barEnd: ocf,
    isPositive: ocf >= 0,
    provenance: ocfField.provenance,
  });

  return {
    steps,
    mappedAdjustmentsTotal,
    unexplainedAdjustment: hasMaterialUnexplained ? unexplained : 0,
    hasMaterialUnexplained,
    doubleCountNotice,
  };
}

function computeBalanceChange(
  current: FiscalPeriodRecord,
  prior: FiscalPeriodRecord | null,
  key: MetricKey
): number | null {
  if (!prior || prior.fiscalYear !== current.fiscalYear - 1) return null;
  const curVal = current.fields[key]?.value;
  const prevVal = prior.fields[key]?.value;
  if (curVal === undefined || prevVal === undefined) return null;
  return roundClean(curVal - prevVal);
}

export function analyzePeriod(
  company: Company,
  period: FiscalPeriodRecord,
  allCompanyPeriods: FiscalPeriodRecord[]
): PeriodAnalysis {
  const sorted = [...allCompanyPeriods].sort((a, b) => a.fiscalYear - b.fiscalYear);
  const idx = sorted.findIndex((p) => p.fiscalYear === period.fiscalYear);
  const priorPeriod = idx > 0 ? sorted[idx - 1] : null;

  const netIncome = period.fields.netIncome?.value ?? null;
  const operatingCashFlow = period.fields.operatingCashFlow?.value ?? null;
  const revenue = period.fields.revenue?.value ?? null;
  const hasCoreInputs = netIncome !== null && operatingCashFlow !== null;

  const cashConversion = computeCashConversion(
    netIncome,
    operatingCashFlow,
    company.currency,
    company.unitScale
  );

  const profitToCashGap =
    netIncome !== null && operatingCashFlow !== null
      ? roundClean(operatingCashFlow - netIncome)
      : null;

  const ocfMargin =
    operatingCashFlow !== null && revenue !== null && Math.abs(revenue) > ZERO_TOLERANCE && revenue > 0
      ? roundClean(operatingCashFlow / revenue)
      : null;

  const netMargin =
    netIncome !== null && revenue !== null && Math.abs(revenue) > ZERO_TOLERANCE && revenue > 0
      ? roundClean(netIncome / revenue)
      : null;

  const netIncomeYoy = computeYoyGrowth(period, priorPeriod, 'netIncome', company.currency, company.unitScale);
  const ocfYoy = computeYoyGrowth(period, priorPeriod, 'operatingCashFlow', company.currency, company.unitScale);
  const revenueYoy = computeYoyGrowth(period, priorPeriod, 'revenue', company.currency, company.unitScale);

  const bridge = computeWaterfallBridge(period, company.currency, company.unitScale);

  const receivablesBalanceChange = computeBalanceChange(period, priorPeriod, 'receivables');
  const inventoryBalanceChange = computeBalanceChange(period, priorPeriod, 'inventory');
  const payablesBalanceChange = computeBalanceChange(period, priorPeriod, 'payables');

  const sectorSuppressesInventory =
    INVENTORY_INAPPLICABLE_SECTORS.has(company.sector) &&
    !period.fields.inventory &&
    !period.fields.inventoryAdjustment;

  const { findings, headlineFinding } = generateFindings({
    company,
    period,
    priorPeriod,
    netIncome,
    operatingCashFlow,
    revenue,
    cashConversion,
    profitToCashGap,
    netIncomeYoy,
    ocfYoy,
    bridgeSteps: bridge.steps,
    unexplainedAdjustment: bridge.unexplainedAdjustment,
    hasMaterialUnexplained: bridge.hasMaterialUnexplained,
    doubleCountNotice: bridge.doubleCountNotice,
    receivablesBalanceChange,
    inventoryBalanceChange,
    payablesBalanceChange,
    sectorSuppressesInventory,
  });

  const missingHints = buildMissingFieldHints(company, period, sectorSuppressesInventory);

  return {
    company,
    period,
    priorPeriod,
    hasCoreInputs,
    netIncome,
    operatingCashFlow,
    revenue,
    cashConversion,
    profitToCashGap,
    ocfMargin,
    netMargin,
    netIncomeYoy,
    ocfYoy,
    revenueYoy,
    bridgeSteps: bridge.steps,
    mappedAdjustmentsTotal: bridge.mappedAdjustmentsTotal,
    unexplainedAdjustment: bridge.unexplainedAdjustment,
    hasMaterialUnexplained: bridge.hasMaterialUnexplained,
    doubleCountNotice: bridge.doubleCountNotice,
    receivablesBalanceChange,
    inventoryBalanceChange,
    payablesBalanceChange,
    sectorSuppressesInventory,
    findings,
    headlineFinding,
    missingHints,
  };
}

export function analyzeCompanyHistory(
  company: Company,
  periods: FiscalPeriodRecord[]
): PeriodAnalysis[] {
  const sorted = [...periods].sort((a, b) => a.fiscalYear - b.fiscalYear);
  return sorted.map((p) => analyzePeriod(company, p, sorted));
}
