import type { UnitScale } from './types';

export const UNIT_MULTIPLIERS: Record<UnitScale, number> = {
  ones: 1,
  thousands: 1_000,
  millions: 1_000_000,
  billions: 1_000_000_000,
};

export const UNIT_LABELS: Record<UnitScale, string> = {
  ones: 'exact units',
  thousands: 'thousands',
  millions: 'millions',
  billions: 'billions',
};

export const UNIT_SHORT_SUFFIX: Record<UnitScale, string> = {
  ones: '',
  thousands: 'K',
  millions: 'M',
  billions: 'B',
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  INR: '₹',
  CAD: 'CA$',
  AUD: 'A$',
  CHF: 'CHF ',
};

export function getCurrencyPrefix(currency: string): string {
  const upper = currency.trim().toUpperCase();
  return CURRENCY_SYMBOLS[upper] ?? `${upper} `;
}

export function normalizeUnitValue(
  rawValue: number,
  fromUnit: UnitScale,
  toUnit: UnitScale
): number {
  if (fromUnit === toUnit) return rawValue;
  const factor = UNIT_MULTIPLIERS[fromUnit] / UNIT_MULTIPLIERS[toUnit];
  return Math.round(rawValue * factor * 1e8) / 1e8;
}

export function formatMoney(
  value: number | null | undefined,
  currency: string,
  unitScale: UnitScale,
  options?: { signed?: boolean; decimals?: number; includeUnitSuffix?: boolean }
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }

  const decimals = options?.decimals ?? (unitScale === 'ones' && Number.isInteger(value) ? 0 : 1);
  const abs = Math.abs(value);
  const formattedNum = abs.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

  const prefix = getCurrencyPrefix(currency);
  const suffix = options?.includeUnitSuffix === false ? '' : UNIT_SHORT_SUFFIX[unitScale];

  if (value < 0) {
    return `-${prefix}${formattedNum}${suffix}`;
  }
  if (options?.signed && value > 0) {
    return `+${prefix}${formattedNum}${suffix}`;
  }
  return `${prefix}${formattedNum}${suffix}`;
}

export function formatSignedNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const abs = Math.abs(value);
  const effectiveDecimals = Number.isInteger(value) ? 0 : decimals;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: effectiveDecimals,
    maximumFractionDigits: effectiveDecimals,
  });
  if (value < 0) return `-${formatted}`;
  if (value > 0) return `+${formatted}`;
  return formatted;
}

export function formatPercent(ratio: number | null | undefined, options?: { signed?: boolean; decimals?: number }): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) {
    return '—';
  }
  const pct = ratio * 100;
  const decimals = options?.decimals ?? 1;
  const abs = Math.abs(pct).toFixed(decimals);
  if (pct < 0) return `-${abs}%`;
  if (options?.signed && pct > 0) return `+${abs}%`;
  return `${abs}%`;
}

export function computeFiscalYearEndDate(fiscalYear: number, monthDay: string): string {
  const clean = /^\d{2}-\d{2}$/.test(monthDay) ? monthDay : '12-31';
  return `${fiscalYear}-${clean}`;
}
