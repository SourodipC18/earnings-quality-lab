import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { analyzeCompanyHistory, DEMO_MERIDIAN, DEMO_VANDENBERG } from '../engine';
import type { Company } from '../engine';
import {
  buildAutoRowMappings,
  buildFiscalPeriodRecordsFromSheet,
  parseSpreadsheetBuffer,
} from '../import';

const ROOT = process.cwd();

function loadBuffer(relPath: string): ArrayBuffer {
  const buf = fs.readFileSync(path.join(ROOT, relPath));
  const copy = new Uint8Array(buf.length);
  copy.set(buf);
  return copy.buffer;
}

describe('Phase 12: Sample files round-trip, offline precache & print CSS verification', () => {
  it('imports samples/earnings-quality-lab-template.xlsx cleanly and matches hand-worked fixture', () => {
    const buffer = loadBuffer('samples/earnings-quality-lab-template.xlsx');
    const wb = parseSpreadsheetBuffer(buffer, 'earnings-quality-lab-template.xlsx');
    const sheet = wb.sheets['Financial Statements'];
    expect(sheet).toBeDefined();

    const company: Company = {
      id: 'sample-template-co',
      name: 'Template Check Co.',
      sector: 'Manufacturing & Industrial',
      currency: 'USD',
      unitScale: 'millions',
      fiscalYearEndMonthDay: '12-31',
      entityType: 'listed',
      isDemo: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    const mappings = buildAutoRowMappings(sheet);
    const { records, warnings } = buildFiscalPeriodRecordsFromSheet({
      companyId: company.id,
      fiscalYearEndMonthDay: company.fiscalYearEndMonthDay,
      companyUnitScale: company.unitScale,
      importUnitScale: 'millions',
      workbookName: wb.fileName,
      sheet,
      labelColIndex: 0,
      yearColumns: sheet.detectedYearColumns.map((c) => ({
        colIndex: c.colIndex,
        fiscalYear: c.fiscalYear!,
      })),
      rowMappings: mappings,
      numberFormat: 'us',
    });

    expect(warnings).toHaveLength(0);
    expect(records).toHaveLength(2);

    const analyses = analyzeCompanyHistory(company, records);
    const fy2025 = analyses[1];
    expect(fy2025.cashConversion.display).toBe('0.75×');
    expect(fy2025.profitToCashGap).toBe(-30);
    expect(fy2025.netIncomeYoy.display).toBe('+20.0%');
    expect(fy2025.ocfYoy.display).toBe('-25.0%');
    expect(fy2025.unexplainedAdjustment).toBe(0);
  });

  it('imports samples/meridian-precision-demo.xlsx and samples/vandenberg-logistics-demo.csv with zero unexplained residuals', () => {
    const mBuf = loadBuffer('samples/meridian-precision-demo.xlsx');
    const mWb = parseSpreadsheetBuffer(mBuf, 'meridian-precision-demo.xlsx');
    const mSheet = mWb.sheets['Financial Statements'];
    const mRes = buildFiscalPeriodRecordsFromSheet({
      companyId: DEMO_MERIDIAN.id,
      fiscalYearEndMonthDay: DEMO_MERIDIAN.fiscalYearEndMonthDay,
      companyUnitScale: DEMO_MERIDIAN.unitScale,
      importUnitScale: DEMO_MERIDIAN.unitScale,
      workbookName: mWb.fileName,
      sheet: mSheet,
      labelColIndex: 0,
      yearColumns: mSheet.detectedYearColumns.map((c) => ({
        colIndex: c.colIndex,
        fiscalYear: c.fiscalYear!,
      })),
      rowMappings: buildAutoRowMappings(mSheet),
      numberFormat: 'us',
    });
    expect(mRes.warnings).toHaveLength(0);
    expect(mRes.records).toHaveLength(5);
    const mHistory = analyzeCompanyHistory(DEMO_MERIDIAN, mRes.records);
    mHistory.forEach((a) => expect(a.unexplainedAdjustment).toBe(0));

    const vBuf = loadBuffer('samples/vandenberg-logistics-demo.csv');
    const vWb = parseSpreadsheetBuffer(vBuf, 'vandenberg-logistics-demo.csv');
    const vSheet = vWb.sheets[vWb.sheetNames[0]];
    const vRes = buildFiscalPeriodRecordsFromSheet({
      companyId: DEMO_VANDENBERG.id,
      fiscalYearEndMonthDay: DEMO_VANDENBERG.fiscalYearEndMonthDay,
      companyUnitScale: DEMO_VANDENBERG.unitScale,
      importUnitScale: DEMO_VANDENBERG.unitScale,
      workbookName: vWb.fileName,
      sheet: vSheet,
      labelColIndex: 0,
      yearColumns: vSheet.detectedYearColumns.map((c) => ({
        colIndex: c.colIndex,
        fiscalYear: c.fiscalYear!,
      })),
      rowMappings: buildAutoRowMappings(vSheet),
      numberFormat: 'us',
    });
    expect(vRes.warnings).toHaveLength(0);
    expect(vRes.records).toHaveLength(5);
    const vHistory = analyzeCompanyHistory(DEMO_VANDENBERG, vRes.records);
    vHistory.forEach((a) => expect(a.unexplainedAdjustment).toBe(0));
  });

  it('verifies production dist/ assets contain zero external CDNs and are fully precached in dist/sw.js', () => {
    const distDir = path.join(ROOT, 'dist');
    const swPath = path.join(distDir, 'sw.js');
    const htmlPath = path.join(distDir, 'index.html');

    expect(fs.existsSync(swPath)).toBe(true);
    expect(fs.existsSync(htmlPath)).toBe(true);

    const html = fs.readFileSync(htmlPath, 'utf-8');
    expect(html).not.toMatch(/https?:\/\//i);

    const sw = fs.readFileSync(swPath, 'utf-8');
    expect(sw).not.toContain('__CACHE_VERSION__');
    expect(sw).not.toContain('__PRECACHE_URLS__');
    expect(sw).toContain('"/index.html"');

    const assetFiles = fs.readdirSync(path.join(distDir, 'assets'));
    expect(assetFiles.some((f) => f.endsWith('.js'))).toBe(true);
    expect(assetFiles.some((f) => f.endsWith('.css'))).toBe(true);
    expect(assetFiles.some((f) => f.endsWith('.woff2'))).toBe(true);

    for (const file of assetFiles) {
      expect(sw).toContain(`"/assets/${file}"`);
    }
  });

  it('verifies print CSS defines A4 page formatting and no-print hiding rules', () => {
    const printCss = fs.readFileSync(path.join(ROOT, 'src/print.css'), 'utf-8');
    expect(printCss).toContain('@page');
    expect(printCss).toContain('size: A4 portrait');
    expect(printCss).toContain('@media print');
    expect(printCss).toContain('.no-print');
  });
});
