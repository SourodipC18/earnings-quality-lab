# Earnings Quality Lab

An offline-capable financial research web application built with React, TypeScript, Vite, SheetJS, Recharts, and IndexedDB. It answers one core analytical question for any listed, private, or international company:

> **How much of reported profit turned into operating cash flow, and what explains the difference?**

**Live Deployment:** https://earnings-quality-lab.vercel.app

## Key Capabilities

- **Any Company, Zero External APIs**: Searchable company selector with quick search-to-add creation, company metadata edit/delete (with automatic unit re-normalization), and support for listed stocks (optional ticker), private businesses, and international entities. Never fetches or invents financial figures.
- **Bundled Fictional Demo Datasets**: Two clearly labeled 5-year fictional companies (`Meridian Precision Components Ltd.` in USD and `Vandenberg Logistics BV` in EUR), including a divergence case where Net Income rises while Operating Cash Flow falls due to receivables expansion.
- **Flexible Spreadsheet Import, Manual Entry & Template Round-Trip**: Local SheetJS parsing for `.xlsx`, `.xls`, and `.csv` supporting both metrics-in-rows × fiscal-years-in-columns and transposed years-in-rows layouts, worksheet picker, Header Row / Label Column overrides, accounting negatives `(1,250)`, blanks/dashes vs. explicit `0`, ambiguous US/EU format confirmation, custom cash-flow adjustments, and downloadable `.xlsx` templates.
- **Duplicate Period Protection & Multi-Tab Field Merging**: Side-by-side preview of overlapping company-period records before saving, with options to **Cancel** (preserve existing data), **Merge fields** across separate statement tabs (e.g., Income Statement + Cash Flow Statement), **Skip duplicates**, or **Replace** completely.
- **Traceable Calculation Engine**: Pure TypeScript functions (`src/engine/`) shared identically by Overview, Statements, Compare, and Report. Every figure links to its fiscal period, normalized value, original value, original unit, workbook/sheet/cell reference, and source note.
- **Deterministic Bridge & Rules**: Waterfall reconciliation from Net Income to Operating Cash Flow with double-count prevention (excluding working-capital subtotals when granular components are mapped), explicit unexplained residual reporting, strict separation of balance-sheet balances from cash-flow adjustments, sector-aware metric suppression, and safe handling of zero/negative profit denominators.
- **Multi-Company Comparison & Print-Ready A4 Report**: Side-by-side comparison with searchable stock pickers, Cash Conversion vs. OCF Margin toggle, exact fiscal year-end dates, currency-separated monetary columns (never silently converting currencies), visible missing years, and an A4 print-CSS one-page Analyst Report (`Print / Save PDF`).
- **Portable Backup & Offline-First Production Build**: JSON workspace export/restore (`Backup`), locally bundled `@fontsource` fonts and `lucide-react` icons, lazy-loaded importer chunks, and a Vite build plugin that precaches every production asset in `public/sw.js` for offline reopening.

## Project Structure

```text
src/
  engine/          # Pure TypeScript domain models, unit helpers, formulas, deterministic findings, demo data
  import/          # SheetJS .xlsx/.csv parser, accounting number parser, row mapper, template generator
  storage/         # IndexedDB persistence & duplicate period checks
  components/      # Charts, CompanySelector, ProvenanceDrawer, AddCompanyModal, ImportStatementsModal
  views/           # WelcomeView, OverviewView, StatementsView, CompareView, ReportView
samples/           # Standalone demo .xlsx/.csv datasets and downloadable import template
public/sw.js       # Service worker populated with hashed build asset manifest at production build time
```

## Setup & Verification Commands

```bash
npm install
npm run dev          # Local development server
npm run typecheck    # TypeScript check (tsc --noEmit)
npm test             # Run Vitest unit & UI integration tests
npm run build        # Type check + production Vite build + SW precache manifest injection
npm run preview      # Serve production build locally
```

## Formulas & Data Conventions

- **Cash Conversion**: `Operating Cash Flow / Net Income`, formatted as a multiple (e.g., `0.75×`). When Net Income is `0` or negative, the multiple is suppressed (`N/A (zero profit)` / `N/A (net loss)`) and the underlying figures are shown instead of `Infinity` or misleading negative multiples.
- **Profit-to-Cash Gap**: `Operating Cash Flow − Net Income`. Negative values indicate operating cash flow fell short of reported profit.
- **Bridge & Sign Convention**: Cash flow statement signs are preserved (`+` adds cash relative to Net Income; `−` reduces cash).
- **Unexplained Adjustment**: `Reported Operating Cash Flow − (Net Income + Sum of Mapped Adjustments)`. Displayed explicitly whenever non-zero; the engine never guesses which unmapped account caused a residual.
- **Double-Count Prevention**: If both `CF Working Capital Subtotal` and any individual working-capital line (`CF Change in Receivables`, `Inventory`, `Payables`, `Other WC`) are mapped for the same period, the subtotal is automatically excluded from the bridge sum and noted to the user.
- **YoY Growth**: Computed only across consecutive fiscal years (`FY[t]` vs `FY[t-1]`) with a positive prior denominator (`> 0`). Zero, negative, or non-consecutive bases suppress percentages and display underlying amounts.

## Offline Behavior

During `npm run build`, the Vite plugin in `vite.config.ts` scans `dist/` and injects every generated HTML, JS, CSS, SVG, and locally bundled font file into `dist/sw.js`. Once loaded once online in production (`npm run preview` or static hosting), the browser caches the application shell and all runtime assets while all financial data remains persisted locally in IndexedDB (`earnings-quality-lab-db`).

## Short Demo Walkthrough

1. Launch the app and click **Explore demo** to load `Meridian Precision Components Ltd.` (`DEMO DATA · FICTIONAL`, FY2021–FY2025).
2. Inspect **FY2025**: Net Income rose `+24.0%` to `$124.0M` while Operating Cash Flow fell `-26.7%` to `$88.0M` (`0.71×` conversion, `-$36.0M` gap), driven primarily by `CF Change in Receivables (-$54.0M)`.
3. Click any KPI, bridge bar, or statement cell to open the **Figure Provenance** drawer and view its raw value, unit scale, sheet, and cell reference.
4. Open **Compare** to compare `Meridian Precision Components Ltd.` (USD, FYE `12-31`) against `Vandenberg Logistics BV` (EUR, FYE `03-31`, private company with no ticker) on a currency-neutral ratio basis.
5. Open **Report** and click **Print / Save PDF** to produce a one-page A4 summary.
6. Use **+ Add company** and **Import / Enter Data** (or download the `.xlsx` template) to analyze any real company locally.
