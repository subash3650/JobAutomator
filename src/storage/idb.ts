const DB_NAME = 'ai-job-hunter';
const DB_VERSION = 1;
const FILE_STORE = 'files';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILE_STORE)) {
        db.createObjectStore(FILE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db: IDBDatabase, mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(FILE_STORE, mode);
    const request = fn(t.objectStore(FILE_STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function putFile(key: string, data: ArrayBuffer | Blob): Promise<void> {
  const db = await openDb();
  try {
    await tx(db, 'readwrite', (s) => s.put(data, key));
  } finally {
    db.close();
  }
}

export async function getFile(key: string): Promise<ArrayBuffer | undefined> {
  const db = await openDb();
  try {
    return (await tx(db, 'readonly', (s) => s.get(key))) as ArrayBuffer | undefined;
  } finally {
    db.close();
  }
}

export async function deleteFile(key: string): Promise<void> {
  const db = await openDb();
  try {
    await tx(db, 'readwrite', (s) => s.delete(key));
  } finally {
    db.close();
  }
}

export async function getAllFileKeys(): Promise<string[]> {
  const db = await openDb();
  try {
    return (await tx(db, 'readonly', (s) => s.getAllKeys())) as string[];
  } finally {
    db.close();
  }
}
