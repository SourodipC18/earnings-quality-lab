import { describe, expect, it } from 'vitest';
import {
  analyzeCompanyHistory,
  analyzePeriod,
  DEMO_MERIDIAN,
  DEMO_MERIDIAN_PERIODS,
  DEMO_VANDENBERG,
  DEMO_VANDENBERG_PERIODS,
  normalizeUnitValue,
} from '../index';
import type { Company, FieldValue, FiscalPeriodRecord, MetricKey, UnitScale } from '../types';

function mkField(value: number, unit: UnitScale = 'millions'): FieldValue {
  return {
    value,
    provenance: {
      kind: 'manual',
      originalValue: value,
      originalUnit: unit,
      normalizedUnit: unit,
      importedAt: '2026-01-01T00:00:00.000Z',
    },
  };
}

function mkCompany(overrides: Partial<Company> = {}): Company {
  return {
    id: 'test-co',
    name: 'Test Industrial Co.',
    sector: 'Manufacturing & Industrial',
    currency: 'USD',
    unitScale: 'millions',
    fiscalYearEndMonthDay: '12-31',
    entityType: 'listed',
    isDemo: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function mkPeriod(
  companyId: string,
  fiscalYear: number,
  values: Partial<Record<MetricKey, number>>,
  unit: UnitScale = 'millions'
): FiscalPeriodRecord {
  const fields: Partial<Record<MetricKey, FieldValue>> = {};
  (Object.keys(values) as MetricKey[]).forEach((k) => {
    const v = values[k];
    if (v !== undefined) {
      fields[k] = mkField(v, unit);
    }
  });
  return {
    id: `${companyId}::${fiscalYear}`,
    companyId,
    fiscalYear,
    periodLabel: `FY${fiscalYear}`,
    fiscalYearEndDate: `${fiscalYear}-12-31`,
    fields,
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

describe('Earnings Quality Lab calculation engine', () => {
  it('matches the hand-worked FY2024/FY2025 acceptance fixture exactly', () => {
    const company = mkCompany();
    const fy2024 = mkPeriod(company.id, 2024, {
      netIncome: 100,
      operatingCashFlow: 120,
    });
    const fy2025 = mkPeriod(company.id, 2025, {
      netIncome: 120,
      operatingCashFlow: 90,
      depreciation: 20,
      receivablesAdjustment: -40,
      inventoryAdjustment: -15,
      payablesAdjustment: 5,
    });

    const result = analyzePeriod(company, fy2025, [fy2024, fy2025]);

    expect(result.netIncomeYoy.status).toBe('valid');
    expect(result.netIncomeYoy.percentage).toBeCloseTo(0.2, 6);
    expect(result.netIncomeYoy.display).toBe('+20.0%');

    expect(result.ocfYoy.status).toBe('valid');
    expect(result.ocfYoy.percentage).toBeCloseTo(-0.25, 6);
    expect(result.ocfYoy.display).toBe('-25.0%');

    expect(result.cashConversion.status).toBe('valid');
    expect(result.cashConversion.ratio).toBeCloseTo(0.75, 6);
    expect(result.cashConversion.display).toBe('0.75×');

    expect(result.profitToCashGap).toBe(-30);
    expect(result.mappedAdjustmentsTotal).toBe(-30);
    expect(result.unexplainedAdjustment).toBe(0);
    expect(result.hasMaterialUnexplained).toBe(false);

    const endStep = result.bridgeSteps[result.bridgeSteps.length - 1];
    expect(endStep.label).toBe('Operating CF');
    expect(endStep.amount).toBe(90);
    expect(result.bridgeSteps.some((s) => s.kind === 'unexplained')).toBe(false);
  });

  it('computes unexplained adjustment of -15 when inventory adjustment is omitted and never guesses inventory', () => {
    const company = mkCompany();
    const fy2024 = mkPeriod(company.id, 2024, {
      netIncome: 100,
      operatingCashFlow: 120,
      inventory: 70,
    });
    const fy2025 = mkPeriod(company.id, 2025, {
      netIncome: 120,
      operatingCashFlow: 90,
      depreciation: 20,
      receivablesAdjustment: -40,
      // inventoryAdjustment intentionally omitted
      payablesAdjustment: 5,
      inventory: 85, // balance sheet changed, must NOT be used to guess cash adjustment
    });

    const result = analyzePeriod(company, fy2025, [fy2024, fy2025]);

    expect(result.unexplainedAdjustment).toBe(-15);
    expect(result.hasMaterialUnexplained).toBe(true);

    const unexplainedStep = result.bridgeSteps.find((s) => s.kind === 'unexplained');
    expect(unexplainedStep).toBeDefined();
    expect(unexplainedStep?.amount).toBe(-15);

    const residualFinding = result.findings.find((f) => f.category === 'residual');
    expect(residualFinding).toBeDefined();
    expect(residualFinding?.summary.toLowerCase()).not.toContain('came from inventory');
    expect(residualFinding?.summary).toContain('not attributed to any balance sheet account');
  });

  it('prevents double counting when working capital subtotal and components are both mapped', () => {
    const company = mkCompany();
    const fy2025 = mkPeriod(company.id, 2025, {
      netIncome: 120,
      operatingCashFlow: 90,
      depreciation: 20,
      receivablesAdjustment: -40,
      inventoryAdjustment: -15,
      payablesAdjustment: 5,
      workingCapitalSubtotal: -50, // redundant subtotal
    });

    const result = analyzePeriod(company, fy2025, [fy2025]);

    expect(result.doubleCountNotice).not.toBeNull();
    expect(result.doubleCountNotice?.excludedSubtotalValue).toBe(-50);
    expect(result.doubleCountNotice?.mappedComponentsSum).toBe(-50);
    expect(result.unexplainedAdjustment).toBe(0);
    expect(result.bridgeSteps.some((s) => s.key === 'workingCapitalSubtotal')).toBe(false);
  });

  it('handles zero profit and net losses safely without Infinity or misleading YoY %', () => {
    const company = mkCompany();
    const fy2023 = mkPeriod(company.id, 2023, { netIncome: 0, operatingCashFlow: 15 });
    const fy2024 = mkPeriod(company.id, 2024, { netIncome: -20, operatingCashFlow: 10 });
    const fy2025 = mkPeriod(company.id, 2025, { netIncome: 25, operatingCashFlow: 30 });

    const r2023 = analyzePeriod(company, fy2023, [fy2023, fy2024, fy2025]);
    expect(r2023.cashConversion.status).toBe('zero_profit');
    expect(r2023.cashConversion.ratio).toBeNull();
    expect(r2023.cashConversion.display).not.toContain('Infinity');

    const r2024 = analyzePeriod(company, fy2024, [fy2023, fy2024, fy2025]);
    expect(r2024.cashConversion.status).toBe('negative_profit');
    expect(r2024.cashConversion.ratio).toBeNull();
    expect(r2024.netIncomeYoy.status).toBe('zero_base');
    expect(r2024.netIncomeYoy.percentage).toBeNull();

    const r2025 = analyzePeriod(company, fy2025, [fy2023, fy2024, fy2025]);
    expect(r2025.netIncomeYoy.status).toBe('negative_base');
    expect(r2025.netIncomeYoy.percentage).toBeNull();
    expect(r2025.ocfYoy.status).toBe('valid');
    expect(r2025.ocfYoy.percentage).toBeCloseTo(2.0, 6);
  });

  it('suppresses YoY growth for non-consecutive years and suppresses inventory hints for software sector', () => {
    const swCompany = mkCompany({ sector: 'Technology & Software' });
    const fy2023 = mkPeriod(swCompany.id, 2023, { netIncome: 50, operatingCashFlow: 65 });
    const fy2025 = mkPeriod(swCompany.id, 2025, { netIncome: 80, operatingCashFlow: 92, depreciation: 12 });

    const result = analyzePeriod(swCompany, fy2025, [fy2023, fy2025]);

    expect(result.netIncomeYoy.status).toBe('non_consecutive');
    expect(result.netIncomeYoy.percentage).toBeNull();
    expect(result.sectorSuppressesInventory).toBe(true);
    const invHint = result.missingHints.find((h) => h.key === 'inventoryAdjustment');
    expect(invHint?.suppressed).toBe(true);
  });

  it('normalizes unit scales cleanly', () => {
    expect(normalizeUnitValue(120_000, 'thousands', 'millions')).toBe(120);
    expect(normalizeUnitValue(1.5, 'billions', 'millions')).toBe(1500);
    expect(normalizeUnitValue(90, 'millions', 'thousands')).toBe(90_000);
  });

  it('validates both bundled 5-year demo companies reconcile with zero unexplained gap', () => {
    const meridianAnalyses = analyzeCompanyHistory(DEMO_MERIDIAN, DEMO_MERIDIAN_PERIODS);
    expect(meridianAnalyses).toHaveLength(5);
    for (const a of meridianAnalyses) {
      expect(a.unexplainedAdjustment).toBe(0);
    }
    const m2025 = meridianAnalyses[4];
    expect(m2025.netIncomeYoy.percentage).toBeGreaterThan(0);
    expect(m2025.ocfYoy.percentage).toBeLessThan(0);
    expect(m2025.headlineFinding?.summary).toContain('Receivables');

    const vandenbergAnalyses = analyzeCompanyHistory(DEMO_VANDENBERG, DEMO_VANDENBERG_PERIODS);
    expect(vandenbergAnalyses).toHaveLength(5);
    for (const a of vandenbergAnalyses) {
      expect(a.unexplainedAdjustment).toBe(0);
    }
    expect(vandenbergAnalyses[1].cashConversion.status).toBe('negative_profit');
  });
});
