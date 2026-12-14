import type {
  AuthStatus,
  DiaryImageRef,
  VaultData,
} from '../types/vault';
import { decryptBytesWithDek, encryptBytesWithDek } from './diaryCrypto';

const DB_NAME = 'my-vault-local-db';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_DIARY_MEDIA = 'diaryMedia';

const KEY_AUTH = 'auth';
const KEY_VAULT = 'vault';
const SESSION_AUTH_KEY = 'mv_browser_authenticated';
const PBKDF2_ITERATIONS = 210_000;

interface LocalAuthRecord {
  salt: string;
  passwordHash: string;
  iterations: number;
  createdAt: number;
}

interface DiaryMediaRecord {
  id: string;
  cipherBase64: string;
}

const DEFAULT_VAULT_DATA: VaultData = {
  checklists: [],
  questions: [],
  prompts: {
    columns: [
      { id: 'col_first', title: 'First', createdAt: 1 },
      { id: 'col_second', title: 'Second', createdAt: 2 },
    ],
    kanbanPrompts: [],
    listPrompts: [],
  },
  diaryEntries: [],
  diaryKeyMeta: null,
  images: [],
  thoughts: [],
};

const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const len = hex.length / 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePasswordHash(
  password: string,
  saltHex: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  const saltBytes = hexToBytes(saltHex);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return bytesToHex(new Uint8Array(bits));
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Browser storage (IndexedDB) is unavailable.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_DIARY_MEDIA)) {
        db.createObjectStore(STORE_DIARY_MEDIA, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error('Failed to open local vault database.'));
  });
}

async function idbGet<T>(storeName: string, key: string): Promise<T | undefined> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result as T | undefined);
    req.onerror = () => reject(req.error || new Error('Failed to read local storage.'));
    tx.oncomplete = () => db.close();
  });
}

async function idbPut<T>(
  storeName: string,
  value: T,
  key?: string
): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    if (key !== undefined) {
      store.put(value, key);
    } else {
      store.put(value);
    }
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () =>
      reject(tx.error || new Error('Failed to write local storage.'));
  });
}

async function idbDelete(storeName: string, key: string): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () =>
      reject(tx.error || new Error('Failed to delete from local storage.'));
  });
}

function isSessionAuthenticated(): boolean {
  try {
    return window.sessionStorage.getItem(SESSION_AUTH_KEY) === '1';
  } catch {
    return false;
  }
}

function setSessionAuthenticated(active: boolean): void {
  try {
    if (active) {
      window.sessionStorage.setItem(SESSION_AUTH_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SESSION_AUTH_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

async function requireLocalAuth(): Promise<void> {
  const record = await idbGet<LocalAuthRecord>(STORE_KV, KEY_AUTH);
  if (!record || !isSessionAuthenticated()) {
    throw new Error('Authentication required.');
  }
}

export async function getLocalAuthStatus(): Promise<AuthStatus> {
  const record = await idbGet<LocalAuthRecord>(STORE_KV, KEY_AUTH);
  const needsSetup = !record;
  const authenticated = Boolean(record) && isSessionAuthenticated();
  return {
    needsSetup,
    authenticated,
    envPasscodeActive: false,
    storageMode: 'browser',
  };
}

export async function setupLocalVaultPassword(
  password: string
): Promise<{ ok: boolean; authenticated: boolean }> {
  const existing = await idbGet<LocalAuthRecord>(STORE_KV, KEY_AUTH);
  if (existing) {
    throw new Error('Vault password is already configured.');
  }
  if (password.length < 6) {
    throw new Error('Choose a vault password with at least 6 characters.');
  }

  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const passwordHash = await derivePasswordHash(password, salt);
  await idbPut<LocalAuthRecord>(
    STORE_KV,
    {
      salt,
      passwordHash,
      iterations: PBKDF2_ITERATIONS,
      createdAt: Date.now(),
    },
    KEY_AUTH
  );

  setSessionAuthenticated(true);
  return { ok: true, authenticated: true };
}

export async function loginLocalVault(
  password: string
): Promise<{ ok: boolean; authenticated: boolean }> {
  if (!password) {
    throw new Error('Enter your vault password.');
  }
  const existing = await idbGet<LocalAuthRecord>(STORE_KV, KEY_AUTH);
  if (!existing) {
    throw new Error('Vault password has not been set up yet.');
  }

  const candidateHash = await derivePasswordHash(
    password,
    existing.salt,
    existing.iterations || PBKDF2_ITERATIONS
  );
  if (!timingSafeEqualHex(candidateHash, existing.passwordHash)) {
    throw new Error('Incorrect vault password.');
  }

  setSessionAuthenticated(true);
  return { ok: true, authenticated: true };
}

export async function logoutLocalVault(): Promise<{ ok: boolean }> {
  setSessionAuthenticated(false);
  return { ok: true };
}

export async function changeLocalVaultPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  await requireLocalAuth();
  const existing = await idbGet<LocalAuthRecord>(STORE_KV, KEY_AUTH);
  if (!existing) {
    throw new Error('Vault password has not been set up yet.');
  }

  const candidateHash = await derivePasswordHash(
    currentPassword,
    existing.salt,
    existing.iterations || PBKDF2_ITERATIONS
  );
  if (!timingSafeEqualHex(candidateHash, existing.passwordHash)) {
    throw new Error('Current password is incorrect.');
  }
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  const salt = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
  const passwordHash = await derivePasswordHash(newPassword, salt);
  await idbPut<LocalAuthRecord>(
    STORE_KV,
    {
      salt,
      passwordHash,
      iterations: PBKDF2_ITERATIONS,
      createdAt: Date.now(),
    },
    KEY_AUTH
  );

  return { ok: true };
}

export async function fetchLocalVaultData(): Promise<VaultData> {
  await requireLocalAuth();
  const stored = await idbGet<Partial<VaultData>>(STORE_KV, KEY_VAULT);
  const storedPrompts = stored?.prompts;
  return {
    checklists: Array.isArray(stored?.checklists) ? stored.checklists : DEFAULT_VAULT_DATA.checklists,
    questions: Array.isArray(stored?.questions) ? stored.questions : DEFAULT_VAULT_DATA.questions,
    prompts: {
      columns: Array.isArray(storedPrompts?.columns)
        ? storedPrompts.columns
        : DEFAULT_VAULT_DATA.prompts.columns,
      kanbanPrompts: Array.isArray(storedPrompts?.kanbanPrompts)
        ? storedPrompts.kanbanPrompts
        : DEFAULT_VAULT_DATA.prompts.kanbanPrompts,
      listPrompts: Array.isArray(storedPrompts?.listPrompts)
        ? storedPrompts.listPrompts
        : DEFAULT_VAULT_DATA.prompts.listPrompts,
    },
    diaryEntries: Array.isArray(stored?.diaryEntries) ? stored.diaryEntries : DEFAULT_VAULT_DATA.diaryEntries,
    diaryKeyMeta: stored?.diaryKeyMeta ?? null,
    images: Array.isArray(stored?.images) ? stored.images : DEFAULT_VAULT_DATA.images,
    thoughts: Array.isArray(stored?.thoughts) ? stored.thoughts : DEFAULT_VAULT_DATA.thoughts,
  };
}

export async function saveLocalVaultCollection<K extends keyof VaultData>(
  name: K,
  value: VaultData[K]
): Promise<{ ok: boolean }> {
  const current = await fetchLocalVaultData();
  const next: VaultData = {
    ...current,
    [name]: value,
  };
  await idbPut<VaultData>(STORE_KV, next, KEY_VAULT);
  return { ok: true };
}

export async function uploadLocalEncryptedDiaryImage(
  dek: CryptoKey,
  file: File
): Promise<DiaryImageRef> {
  await requireLocalAuth();
  const buffer = await file.arrayBuffer();
  const plainBytes = new Uint8Array(buffer);
  const { iv, cipherBase64 } = await encryptBytesWithDek(dek, plainBytes);
  const id = `dimg_${crypto.randomUUID().replace(/-/g, '')}`;
  await idbPut<DiaryMediaRecord>(STORE_DIARY_MEDIA, { id, cipherBase64 });
  return {
    id,
    name: file.name || 'diary-image.jpg',
    mimeType: file.type || 'image/jpeg',
    iv,
  };
}

export async function loadLocalDecryptedDiaryImageUrl(
  dek: CryptoKey,
  ref: DiaryImageRef
): Promise<string> {
  await requireLocalAuth();
  const rec = await idbGet<DiaryMediaRecord>(STORE_DIARY_MEDIA, ref.id);
  if (!rec) {
    throw new Error('Encrypted media not found.');
  }
  const plainBytes = await decryptBytesWithDek(dek, ref.iv, rec.cipherBase64);
  const copy = new Uint8Array(plainBytes.byteLength);
  copy.set(plainBytes);
  const blob = new Blob([copy.buffer], {
    type: ref.mimeType || 'image/jpeg',
  });
  return URL.createObjectURL(blob);
}

export async function deleteLocalEncryptedDiaryImage(
  id: string
): Promise<{ ok: boolean }> {
  await requireLocalAuth();
  await idbDelete(STORE_DIARY_MEDIA, id);
  return { ok: true };
}
