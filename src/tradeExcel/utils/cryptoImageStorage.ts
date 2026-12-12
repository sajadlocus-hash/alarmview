import { CryptoTradeImage, CryptoTradeRow } from '../types/cryptoTrade';
import { ExcelMode } from '../types/trade';

const DB_NAME = 'alarmview_trade_excel_v1';
const DB_VERSION = 1;
const STORE_NAME = 'mode_rows';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IDB'));
  });
}

export async function loadCryptoRowsFromIdb(
  mode: ExcelMode,
  userScopeKey: string
): Promise<CryptoTradeRow[] | null> {
  try {
    const db = await openDb();
    const scopedKey = `${userScopeKey}:${mode}`;
    return await new Promise<CryptoTradeRow[] | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(scopedKey);
      req.onsuccess = () => {
        const res = req.result;
        resolve(Array.isArray(res) ? (res as CryptoTradeRow[]) : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveCryptoRowsToIdb(
  rows: CryptoTradeRow[],
  mode: ExcelMode,
  userScopeKey: string
): Promise<void> {
  try {
    const db = await openDb();
    const scopedKey = `${userScopeKey}:${mode}`;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(rows, scopedKey);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    // Ignore IDB quota/unavailable errors
  }
}

export async function compressImageFile(file: File): Promise<CryptoTradeImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });

  const compressedUrl = await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1440;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      try {
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });

  return {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: file.name || 'chart.jpg',
    dataUrl: compressedUrl,
    addedAt: new Date().toISOString(),
  };
}
