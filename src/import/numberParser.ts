export type NumberFormatConvention = 'us' | 'eu';

export interface ParsedCellNumber {
  kind: 'missing' | 'explicit_zero' | 'number' | 'invalid';
  value: number | null;
  rawDisplay: string;
  ambiguousFormat: boolean;
  ambiguityReason?: string;
}

const MISSING_TOKENS = new Set(['', '-', '–', '—', '--', 'n/a', 'na', 'nil', 'null']);

// Single dot with exactly 3 trailing digits, e.g. 1.250 or (1.250)
const AMBIGUOUS_DOT_3 = /^\(?[+-]?[€£$¥₹\s]*\d{1,3}\.\d{3}\)?$/;
// Single comma with exactly 3 trailing digits, e.g. 1,250 or (1,250)
const AMBIGUOUS_COMMA_3 = /^\(?[+-]?[€£$¥₹\s]*\d{1,3},\d{3}\)?$/;

export function detectSheetNumberFormat(rawSamples: string[]): {
  recommended: NumberFormatConvention;
  hasAmbiguity: boolean;
  ambiguousSamples: string[];
} {
  let usClearEvidence = 0;
  let euClearEvidence = 0;
  const ambiguousSamples: string[] = [];

  for (const raw of rawSamples) {
    const trimmed = raw.trim();
    if (!trimmed || MISSING_TOKENS.has(trimmed.toLowerCase())) continue;

    // Unambiguous US: 1,234.56 or 1,234,567 or 12.34 (2 decimals)
    if (/\d,\d{3}(\.\d+)?/.test(trimmed) || /\d+\.\d{1,2}$/.test(trimmed.replace(/[()€£$¥₹\s+-]/g, ''))) {
      if (!AMBIGUOUS_DOT_3.test(trimmed) && !AMBIGUOUS_COMMA_3.test(trimmed)) {
        usClearEvidence++;
      }
    }
    // Unambiguous EU: 1.234,56 or 1.234.567 or 12,34 (2 decimals)
    if (/\d\.\d{3}(,\d+)?/.test(trimmed) || /\d+,\d{1,2}$/.test(trimmed.replace(/[()€£$¥₹\s+-]/g, ''))) {
      if (!AMBIGUOUS_DOT_3.test(trimmed) && !AMBIGUOUS_COMMA_3.test(trimmed)) {
        euClearEvidence++;
      }
    }

    if (AMBIGUOUS_DOT_3.test(trimmed) || AMBIGUOUS_COMMA_3.test(trimmed)) {
      ambiguousSamples.push(trimmed);
    }
  }

  if (euClearEvidence > usClearEvidence && euClearEvidence > 0) {
    return {
      recommended: 'eu',
      hasAmbiguity: ambiguousSamples.length > 0 && usClearEvidence > 0,
      ambiguousSamples,
    };
  }

  // If there is no clear multi-separator evidence and we see ambiguous 3-digit separator tokens
  const hasAmbiguity = ambiguousSamples.length > 0 && usClearEvidence === 0 && euClearEvidence === 0;

  return {
    recommended: 'us',
    hasAmbiguity,
    ambiguousSamples,
  };
}

export function parseFinancialNumber(
  rawInput: string | number | null | undefined,
  convention: NumberFormatConvention = 'us'
): ParsedCellNumber {
  if (rawInput === null || rawInput === undefined) {
    return { kind: 'missing', value: null, rawDisplay: '', ambiguousFormat: false };
  }

  if (typeof rawInput === 'number') {
    if (!Number.isFinite(rawInput)) {
      return { kind: 'invalid', value: null, rawDisplay: String(rawInput), ambiguousFormat: false };
    }
    if (rawInput === 0) {
      return { kind: 'explicit_zero', value: 0, rawDisplay: '0', ambiguousFormat: false };
    }
    return { kind: 'number', value: rawInput, rawDisplay: String(rawInput), ambiguousFormat: false };
  }

  const rawDisplay = rawInput.trim();
  const lower = rawDisplay.toLowerCase();

  if (MISSING_TOKENS.has(lower)) {
    return { kind: 'missing', value: null, rawDisplay, ambiguousFormat: false };
  }

  // Check accounting parentheses negative e.g. (1,250) or ($1,250.00)
  let isNegative = false;
  let cleaned = rawDisplay.replace(/−/g, '-'); // unicode minus

  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Strip common currency symbols and spaces
  cleaned = cleaned.replace(/[€£$¥₹\s]/g, '');

  if (cleaned.startsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }

  if (!cleaned || MISSING_TOKENS.has(cleaned.toLowerCase())) {
    return { kind: 'missing', value: null, rawDisplay, ambiguousFormat: false };
  }

  const isAmbiguousToken = AMBIGUOUS_DOT_3.test(rawDisplay) || AMBIGUOUS_COMMA_3.test(rawDisplay);

  let normalizedStr = cleaned;
  if (convention === 'us') {
    // US: commas are thousands separators, dot is decimal
    normalizedStr = normalizedStr.replace(/,/g, '');
  } else {
    // EU: dots are thousands separators, comma is decimal
    normalizedStr = normalizedStr.replace(/\./g, '').replace(/,/g, '.');
  }

  // Validate numeric string
  if (!/^\d+(\.\d+)?$/.test(normalizedStr)) {
    return {
      kind: 'invalid',
      value: null,
      rawDisplay,
      ambiguousFormat: false,
    };
  }

  const parsed = Number(normalizedStr);
  if (!Number.isFinite(parsed)) {
    return { kind: 'invalid', value: null, rawDisplay, ambiguousFormat: false };
  }

  const finalValue = parsed === 0 ? 0 : isNegative ? -parsed : parsed;

  if (finalValue === 0) {
    return {
      kind: 'explicit_zero',
      value: 0,
      rawDisplay,
      ambiguousFormat: false,
    };
  }

  return {
    kind: 'number',
    value: finalValue,
    rawDisplay,
    ambiguousFormat: isAmbiguousToken,
    ambiguityReason: isAmbiguousToken
      ? `"${rawDisplay}" could represent a thousands separator or a 3-decimal fraction depending on regional number format.`
      : undefined,
  };
}
