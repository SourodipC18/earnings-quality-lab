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

export async function savePeriods(
  incoming: FiscalPeriodRecord[],
  options: { replaceDuplicates: boolean }
): Promise<{ saved: FiscalPeriodRecord[]; skippedYears: number[] }> {
  if (incoming.length === 0) {
    return { saved: [], skippedYears: [] };
  }

  const companyId = incoming[0].companyId;
  const existing = await getPeriodsForCompany(companyId);
  const existingYears = new Set(existing.map((p) => p.fiscalYear));

  const toWrite: FiscalPeriodRecord[] = [];
  const skippedYears: number[] = [];

  for (const record of incoming) {
    if (existingYears.has(record.fiscalYear) && !options.replaceDuplicates) {
      skippedYears.push(record.fiscalYear);
    } else {
      toWrite.push(record);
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
