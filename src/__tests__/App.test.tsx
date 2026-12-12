import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../App';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Stub ResizeObserver for Recharts ResponsiveContainer in jsdom
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;

async function flush() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
}

async function waitFor<T>(getter: () => T | null | undefined, timeoutMs = 2000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const val = getter();
    if (val) return val;
    await flush();
  }
  throw new Error('Timed out waiting for element');
}

function setInputValue(el: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Earnings Quality Lab UI user journey', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(async () => {
    // Reset IndexedDB between tests
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('earnings-quality-lab-db');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('supports Explore demo, provenance inspection, Statements, Compare, Report, and persistent new company creation', async () => {
    await act(async () => {
      root.render(<App />);
    });
    await flush();

    // 1. Welcome screen shows Explore demo & Add company
    expect(container.textContent).toContain('Explore demo');
    expect(container.textContent).toContain('Add company');

    // 2. Click Explore demo
    const exploreBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Explore demo')
    );
    expect(exploreBtn).toBeDefined();
    await act(async () => {
      exploreBtn!.click();
    });
    await flush();

    expect(container.textContent).toContain('Meridian Precision Components Ltd.');
    expect(container.textContent).toContain('DEMO DATA · FICTIONAL');
    expect(container.textContent).toContain('$124.0M');
    expect(container.textContent).toContain('$88.0M');
    expect(container.textContent).toContain('0.71×');
    expect(container.textContent).toContain('-$36.0M');
    expect(container.textContent).toContain('Earnings rose');

    // 3. Click a figure to inspect provenance
    const clickableOcf = Array.from(container.querySelectorAll('button.clickable-figure')).find((b) =>
      b.textContent?.includes('$88.0M')
    ) as HTMLButtonElement | undefined;
    expect(clickableOcf).toBeDefined();
    await act(async () => {
      clickableOcf!.click();
    });
    await flush();
    expect(container.textContent).toContain('Figure Provenance');
    expect(container.textContent).toContain('Cash Flows');
    expect(container.textContent).toContain('F18');

    const closeDrawerBtn = container.querySelector('button[aria-label="Close provenance inspector"]') as HTMLButtonElement;
    await act(async () => {
      closeDrawerBtn.click();
    });

    // 4. Switch to Statements view
    const statementsTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Statements')
    ) as HTMLButtonElement;
    await act(async () => {
      statementsTab.click();
    });
    await flush();
    expect(container.textContent).toContain('Financial Statements & Provenance Ledger');
    expect(container.textContent).toContain('FY2021');
    expect(container.textContent).toContain('FY2025');

    // 5. Switch to Compare view
    const compareTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Compare')
    ) as HTMLButtonElement;
    await act(async () => {
      compareTab.click();
    });
    await flush();
    expect(container.textContent).toContain('Vandenberg Logistics BV');
    expect(container.textContent).toContain('Reporting currencies differ');
    expect(container.textContent).toContain('2025-12-31');
    expect(container.textContent).toContain('2025-03-31');
    expect(container.textContent).toContain('OCF Margin');

    const ocfMarginToggle = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('OCF Margin (%)')
    ) as HTMLButtonElement;
    await act(async () => {
      ocfMarginToggle.click();
    });
    expect(container.textContent).toContain('Operating Cash Flow Margin Comparison');

    // 6. Switch to Report view
    const reportTab = Array.from(container.querySelectorAll('button[role="tab"]')).find((b) =>
      b.textContent?.includes('Report')
    ) as HTMLButtonElement;
    await act(async () => {
      reportTab.click();
    });
    await flush();
    expect(container.textContent).toContain('Print / Save PDF');
    expect(container.querySelector('#analyst-report-sheet')).not.toBeNull();

    // 7. Add a brand-new company & enter FY2024 + FY2025 fixture manually
    const addCoBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.trim() === 'Add company'
    ) as HTMLButtonElement;
    await act(async () => {
      addCoBtn.click();
    });
    await flush();

    const nameInput = container.querySelector('#co-name') as HTMLInputElement;
    await act(async () => {
      setInputValue(nameInput, 'Fixture Private Holdings');
    });

    const createAndImportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Create & import statements')
    ) as HTMLButtonElement;
    await act(async () => {
      createAndImportBtn.click();
    });
    await flush();

    // Switch to Manual Entry tab (wait for React.lazy ImportStatementsModal chunk)
    const manualTabBtn = await waitFor(
      () =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Manual Entry')
        ) as HTMLButtonElement | undefined
    );
    await act(async () => {
      manualTabBtn.click();
    });
    await flush();

    // Enter FY2024: NI 100, OCF 120
    await act(async () => {
      setInputValue(container.querySelector('#man-fy') as HTMLInputElement, '2024');
      setInputValue(container.querySelector('#man-netIncome') as HTMLInputElement, '100');
      setInputValue(container.querySelector('#man-operatingCashFlow') as HTMLInputElement, '120');
    });
    await act(async () => {
      const savePeriodBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Save fiscal period')
      ) as HTMLButtonElement;
      savePeriodBtn.click();
    });
    await flush();

    // Open Import / Enter Data again -> Manual Entry for FY2025
    const importDataBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Import / Enter Data')
    ) as HTMLButtonElement;
    await act(async () => {
      importDataBtn.click();
    });
    await flush();
    const manualTabBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Manual Entry')
    ) as HTMLButtonElement;
    await act(async () => {
      manualTabBtn2.click();
    });
    await flush();

    await act(async () => {
      setInputValue(container.querySelector('#man-fy') as HTMLInputElement, '2025');
      setInputValue(container.querySelector('#man-netIncome') as HTMLInputElement, '120');
      setInputValue(container.querySelector('#man-operatingCashFlow') as HTMLInputElement, '90');
      setInputValue(container.querySelector('#man-depreciation') as HTMLInputElement, '20');
      setInputValue(container.querySelector('#man-receivablesAdjustment') as HTMLInputElement, '(40)');
      setInputValue(container.querySelector('#man-inventoryAdjustment') as HTMLInputElement, '-15');
      setInputValue(container.querySelector('#man-payablesAdjustment') as HTMLInputElement, '5');
      setInputValue(container.querySelector('#man-note') as HTMLInputElement, 'FY2025 annual report, page 84');
    });
    await act(async () => {
      const savePeriodBtn2 = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Save fiscal period')
      ) as HTMLButtonElement;
      savePeriodBtn2.click();
    });
    await flush();

    expect(container.textContent).toContain('0.75×');
    expect(container.textContent).toContain('-$30.0M');
    expect(container.textContent).toContain('+20.0%');
    expect(container.textContent).toContain('-25.0%');
    expect(container.textContent).toContain('Bridge reconciled (0 residual)');

    // 8. Simulate full page reload by unmounting and remounting <App />
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await act(async () => {
      root.render(<App />);
    });
    await flush();

    expect(container.textContent).toContain('Fixture Private Holdings');
    expect(container.textContent).toContain('0.75×');

    // 9. Edit company unit scale & name, verify re-normalization, then delete company
    const editCoBtn = container.querySelector(
      'button[aria-label="Edit Fixture Private Holdings"]'
    ) as HTMLButtonElement;
    expect(editCoBtn).not.toBeNull();
    await act(async () => {
      editCoBtn.click();
    });
    await flush();

    await act(async () => {
      setInputValue(container.querySelector('#co-name') as HTMLInputElement, 'Fixture Holdings Corp');
      setInputValue(container.querySelector('#co-unit') as HTMLSelectElement, 'thousands');
    });
    await act(async () => {
      const saveEditBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Save company changes')
      ) as HTMLButtonElement;
      saveEditBtn.click();
    });
    await flush();

    expect(container.textContent).toContain('Fixture Holdings Corp');
    expect(container.textContent).toContain('$120,000.0K');
    expect(container.textContent).toContain('0.75×');

    const deleteCoBtn = container.querySelector(
      'button[aria-label="Delete Fixture Holdings Corp"]'
    ) as HTMLButtonElement;
    await act(async () => {
      deleteCoBtn.click();
    });
    await flush();
    await act(async () => {
      const confirmDeleteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Delete company')
      ) as HTMLButtonElement;
      confirmDeleteBtn.click();
    });
    await flush();

    expect(container.textContent).not.toContain('Fixture Holdings Corp');
  });
});
