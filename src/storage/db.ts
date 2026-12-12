import { DEMO_BUNDLE } from '../engine';
import type { Company, FiscalPeriodRecord } from '../engine';

const DB_NAME = 'earnings-quality-lab-db';
const DB_VERSION = 1;

const STORE_COMPANIES = 'companies';
const STORE_PERIODS = 'periods';
const STORE_META = 'meta';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_COMPANIES)) {
        db.createObjectStore(STORE_COMPANIES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_PERIODS)) {
        const periodStore = db.createObjectStore(STORE_PERIODS, { keyPath: 'id' });
        periodStore.createIndex('by_company', 'companyId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

function txPromise<T>(
  mode: IDBTransactionMode,
  storeNames: string[],
  fn: (stores: Record<string, IDBObjectStore>) => IDBRequest<T> | void
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeNames, mode);
        const stores: Record<string, IDBObjectStore> = {};
        for (const name of storeNames) {
          stores[name] = tx.objectStore(name);
        }

        let reqResult: T | undefined;
        const maybeReq = fn(stores);
        if (maybeReq) {
          maybeReq.onsuccess = () => {
            reqResult = maybeReq.result;
          };
          maybeReq.onerror = () => {
            reject(maybeReq.error ?? new Error('IndexedDB request failed'));
          };
        }

        tx.oncomplete = () => {
          db.close();
          resolve(reqResult as T);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction failed'));
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error ?? new Error('IndexedDB transaction aborted'));
        };
      })
  );
}

export async function listCompanies(): Promise<Company[]> {
  const companies = await txPromise<Company[]>('readonly', [STORE_COMPANIES], (s) =>
    s[STORE_COMPANIES].getAll()
  );
  return (companies ?? []).sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveCompany(company: Company): Promise<void> {
  await txPromise('readwrite', [STORE_COMPANIES], (s) => {
    s[STORE_COMPANIES].put(company);
  });
}

export async function deleteCompany(companyId: string): Promise<void> {
  const periods = await getPeriodsForCompany(companyId);
  await txPromise('readwrite', [STORE_COMPANIES, STORE_PERIODS], (s) => {
    s[STORE_COMPANIES].delete(companyId);
    for (const p of periods) {
      s[STORE_PERIODS].delete(p.id);
    }
  });
}

export async function getPeriodsForCompany(companyId: string): Promise<FiscalPeriodRecord[]> {
  const records = await txPromise<FiscalPeriodRecord[]>('readonly', [STORE_PERIODS], (s) => {
    const index = s[STORE_PERIODS].index('by_company');
    return index.getAll(companyId);
  });
  return (records ?? []).sort((a, b) => a.fiscalYear - b.fiscalYear);
}

export async function getAllPeriods(): Promise<FiscalPeriodRecord[]> {
  const records = await txPromise<FiscalPeriodRecord[]>('readonly', [STORE_PERIODS], (s) =>
    s[STORE_PERIODS].getAll()
  );
  return records ?? [];
}

export async function findDuplicatePeriods(
  companyId: string,
  fiscalYears: number[]
): Promise<FiscalPeriodRecord[]> {
  const existing = await getPeriodsForCompany(companyId);
  const yearSet = new Set(fiscalYears);
  return existing.filter((p) => yearSet.has(p.fiscalYear));
}

export type DuplicatePeriodStrategy = 'replace' | 'merge' | 'skip';

export async function savePeriods(
  incoming: FiscalPeriodRecord[],
  options: { replaceDuplicates?: boolean; duplicateStrategy?: DuplicatePeriodStrategy }
): Promise<{ saved: FiscalPeriodRecord[]; skippedYears: number[] }> {
  if (incoming.length === 0) {
    return { saved: [], skippedYears: [] };
  }

  const strategy: DuplicatePeriodStrategy =
    options.duplicateStrategy ?? (options.replaceDuplicates ? 'replace' : 'skip');

  const companyId = incoming[0].companyId;
  const existing = await getPeriodsForCompany(companyId);
  const existingByYear = new Map(existing.map((p) => [p.fiscalYear, p]));

  const toWrite: FiscalPeriodRecord[] = [];
  const skippedYears: number[] = [];

  for (const record of incoming) {
    const prev = existingByYear.get(record.fiscalYear);
    if (!prev) {
      toWrite.push(record);
      continue;
    }

    if (strategy === 'skip') {
      skippedYears.push(record.fiscalYear);
    } else if (strategy === 'replace') {
      toWrite.push(record);
    } else {
      // Field-level merge: keep untouched existing fields and overlay incoming fields
      const mergedFields = { ...prev.fields, ...record.fields };
      const customByLabel = new Map(
        (prev.customAdjustments ?? []).map((c) => [c.label.toLowerCase(), c])
      );
      for (const incCustom of record.customAdjustments ?? []) {
        customByLabel.set(incCustom.label.toLowerCase(), incCustom);
      }
      const mergedCustom = Array.from(customByLabel.values());

      const notes = [prev.sourceNote, record.sourceNote].filter(
        (n): n is string => Boolean(n && n.trim())
      );
      const uniqueNotes = Array.from(new Set(notes));

      toWrite.push({
        ...prev,
        ...record,
        sourceNote: uniqueNotes.length > 0 ? uniqueNotes.join(' ; ') : undefined,
        fields: mergedFields,
        customAdjustments: mergedCustom.length > 0 ? mergedCustom : undefined,
      });
    }
  }

  if (toWrite.length > 0) {
    await txPromise('readwrite', [STORE_PERIODS], (s) => {
      for (const rec of toWrite) {
        s[STORE_PERIODS].put(rec);
      }
    });
  }

  return { saved: toWrite, skippedYears };
}

export async function deletePeriod(periodId: string): Promise<void> {
  await txPromise('readwrite', [STORE_PERIODS], (s) => {
    s[STORE_PERIODS].delete(periodId);
  });
}

export async function getMeta<T = unknown>(key: string): Promise<T | null> {
  const record = await txPromise<{ key: string; value: T } | undefined>(
    'readonly',
    [STORE_META],
    (s) => s[STORE_META].get(key)
  );
  return record ? record.value : null;
}

export async function setMeta<T = unknown>(key: string, value: T): Promise<void> {
  await txPromise('readwrite', [STORE_META], (s) => {
    s[STORE_META].put({ key, value });
  });
}

export async function seedDemoCompanies(): Promise<void> {
  await txPromise('readwrite', [STORE_COMPANIES, STORE_PERIODS], (s) => {
    for (const { company, periods } of DEMO_BUNDLE) {
      s[STORE_COMPANIES].put(company);
      for (const period of periods) {
        s[STORE_PERIODS].put(period);
      }
    }
  });
}

export interface WorkspaceSnapshot {
  schemaVersion: 1;
  exportedAt: string;
  companies: Company[];
  periods: FiscalPeriodRecord[];
}

export async function exportWorkspaceSnapshot(): Promise<WorkspaceSnapshot> {
  const [companies, periods] = await Promise.all([listCompanies(), getAllPeriods()]);
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    companies,
    periods,
  };
}

export function parseWorkspaceSnapshot(rawJson: string): WorkspaceSnapshot {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid workspace backup format.');
  }

  const obj = parsed as Partial<WorkspaceSnapshot>;
  if (obj.schemaVersion !== 1 || !Array.isArray(obj.companies) || !Array.isArray(obj.periods)) {
    throw new Error('Unsupported or incomplete workspace backup schema.');
  }

  for (const c of obj.companies) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || typeof c.currency !== 'string') {
      throw new Error('Backup contains an invalid company record.');
    }
  }

  for (const p of obj.periods) {
    if (
      !p ||
      typeof p.id !== 'string' ||
      typeof p.companyId !== 'string' ||
      typeof p.fiscalYear !== 'number' ||
      !p.fields
    ) {
      throw new Error('Backup contains an invalid fiscal period record.');
    }
  }

  return obj as WorkspaceSnapshot;
}

export async function findWorkspaceConflicts(snapshot: WorkspaceSnapshot): Promise<{
  conflictingCompanyIds: string[];
  conflictingPeriodIds: string[];
}> {
  const [existingCompanies, existingPeriods] = await Promise.all([listCompanies(), getAllPeriods()]);
  const companyIds = new Set(existingCompanies.map((c) => c.id));
  const periodIds = new Set(existingPeriods.map((p) => p.id));

  return {
    conflictingCompanyIds: snapshot.companies.filter((c) => companyIds.has(c.id)).map((c) => c.id),
    conflictingPeriodIds: snapshot.periods.filter((p) => periodIds.has(p.id)).map((p) => p.id),
  };
}

export async function importWorkspaceSnapshot(
  snapshot: WorkspaceSnapshot,
  options: { replaceConflicts: boolean }
): Promise<{
  addedCompanies: number;
  updatedCompanies: number;
  addedPeriods: number;
  updatedPeriods: number;
  skippedPeriods: number;
}> {
  const [existingCompanies, existingPeriods] = await Promise.all([listCompanies(), getAllPeriods()]);
  const existingCompanyIds = new Set(existingCompanies.map((c) => c.id));
  const existingPeriodIds = new Set(existingPeriods.map((p) => p.id));

  let addedCompanies = 0;
  let updatedCompanies = 0;
  let addedPeriods = 0;
  let updatedPeriods = 0;
  let skippedPeriods = 0;

  const companiesToWrite: Company[] = [];
  for (const c of snapshot.companies) {
    if (existingCompanyIds.has(c.id)) {
      if (options.replaceConflicts) {
        companiesToWrite.push(c);
        updatedCompanies++;
      }
    } else {
      companiesToWrite.push(c);
      addedCompanies++;
    }
  }

  const periodsToWrite: FiscalPeriodRecord[] = [];
  for (const p of snapshot.periods) {
    if (existingPeriodIds.has(p.id)) {
      if (options.replaceConflicts) {
        periodsToWrite.push(p);
        updatedPeriods++;
      } else {
        skippedPeriods++;
      }
    } else {
      periodsToWrite.push(p);
      addedPeriods++;
    }
  }

  if (companiesToWrite.length > 0 || periodsToWrite.length > 0) {
    await txPromise('readwrite', [STORE_COMPANIES, STORE_PERIODS], (s) => {
      for (const c of companiesToWrite) s[STORE_COMPANIES].put(c);
      for (const p of periodsToWrite) s[STORE_PERIODS].put(p);
    });
  }

  return {
    addedCompanies,
    updatedCompanies,
    addedPeriods,
    updatedPeriods,
    skippedPeriods,
  };
}
