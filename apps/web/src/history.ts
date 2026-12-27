import type { ChartIR } from "@chartear/ir";

/** 最近记录（手册 §10.1 / §21）：只存本机 IndexedDB，上限 20 条，可清空。 */
export interface RecentRecord {
  id: string;
  createdAt: number;
  title: string;
  chartType: ChartIR["chartType"];
  thumbnail: string;
  ir: ChartIR;
}

export const RECENT_LIMIT = 20;
const DB_NAME = "chartear";
const DB_VERSION = 1;
const STORE = "recent";

/** 纯函数：按时间倒序截断到上限（便于单测）。 */
export function trimRecent<T extends { createdAt: number }>(
  records: T[],
  limit = RECENT_LIMIT,
): T[] {
  return [...records].sort((a, b) => b.createdAt - a.createdAt).slice(0, Math.max(0, limit));
}

export function makeRecentRecord(ir: ChartIR, thumbnail: string, now = Date.now()): RecentRecord {
  const random = Math.random().toString(36).slice(2, 8);
  return {
    id: `r-${now.toString(36)}-${random}`,
    createdAt: now,
    title: ir.title?.text ?? "未命名图表",
    chartType: ir.chartType,
    thumbnail,
    ir,
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB 不可用"));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("打开本地历史失败"));
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("本地历史读写失败"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("本地历史事务失败"));
    tx.onabort = () => reject(tx.error ?? new Error("本地历史事务中止"));
  });
}

/** 保存一条最近记录并裁剪到 20 条；不可用/配额满时静默失败，不影响当前会话。 */
export async function saveRecent(record: RecentRecord, limit = RECENT_LIMIT): Promise<void> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      store.put(record);
      await txDone(tx);

      const all = (await requestToPromise(store.getAll())) as RecentRecord[];
      const kept = new Set(trimRecent(all, limit).map((r) => r.id));
      const extra = all.filter((r) => !kept.has(r.id));
      if (extra.length > 0) {
        const cleanup = db.transaction(STORE, "readwrite");
        for (const r of extra) cleanup.objectStore(STORE).delete(r.id);
        await txDone(cleanup);
      }
    } finally {
      db.close();
    }
  } catch {
    // 隐私模式 / 配额不足时静默
  }
}

export async function listRecent(limit = RECENT_LIMIT): Promise<RecentRecord[]> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, "readonly");
      const all = (await requestToPromise(tx.objectStore(STORE).getAll())) as RecentRecord[];
      return trimRecent(all, limit);
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

export async function clearRecent(): Promise<void> {
  try {
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      await txDone(tx);
    } finally {
      db.close();
    }
  } catch {
    // 忽略
  }
}
