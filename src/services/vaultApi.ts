import type {
  AuthStatus,
  DiaryImageRef,
  VaultData,
} from '../types/vault';
import { decryptBytesWithDek, encryptBytesWithDek } from './diaryCrypto';
import {
  changeLocalVaultPassword,
  deleteLocalEncryptedDiaryImage,
  fetchLocalVaultData,
  getLocalAuthStatus,
  loadLocalDecryptedDiaryImageUrl,
  loginLocalVault,
  logoutLocalVault,
  saveLocalVaultCollection,
  setupLocalVaultPassword,
  uploadLocalEncryptedDiaryImage,
} from './localVaultStore';

export type VaultCollectionName =
  | 'checklists'
  | 'questions'
  | 'prompts'
  | 'diaryEntries'
  | 'diaryKeyMeta'
  | 'images'
  | 'thoughts';

type BackendMode = 'server' | 'browser';
let detectedMode: BackendMode | null = null;

function isValidAuthStatus(value: unknown): value is AuthStatus {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.needsSetup === 'boolean' &&
    typeof obj.authenticated === 'boolean' &&
    typeof obj.envPasscodeActive === 'boolean'
  );
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const errMsg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed (${res.status})`;
    throw new Error(errMsg);
  }

  if (parsed === null) {
    throw new Error('Server returned an unexpected non-JSON response.');
  }

  return parsed as T;
}

async function detectBackendMode(): Promise<BackendMode> {
  if (detectedMode) return detectedMode;
  await getAuthStatus();
  return detectedMode || 'browser';
}

export async function getAuthStatus(): Promise<AuthStatus> {
  try {
    const res = await fetch('/api/auth/status', {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
      credentials: 'include',
    });
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const parsed: unknown = await res.json().catch(() => null);
      if (isValidAuthStatus(parsed)) {
        detectedMode = 'server';
        return { ...parsed, storageMode: 'server' };
      }
    }
  } catch {
    // Backend API unreachable; fall back to browser-local vault storage
  }

  detectedMode = 'browser';
  return getLocalAuthStatus();
}

export async function setupVaultPassword(
  password: string
): Promise<{ ok: boolean; authenticated: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return setupLocalVaultPassword(password);
  }
  return apiRequest('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function loginVault(
  password: string
): Promise<{ ok: boolean; authenticated: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return loginLocalVault(password);
  }
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
}

export async function logoutVault(): Promise<{ ok: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return logoutLocalVault();
  }
  return apiRequest('/api/auth/logout', {
    method: 'POST',
  });
}

export async function changeVaultPassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return changeLocalVaultPassword(currentPassword, newPassword);
  }
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchVaultData(): Promise<VaultData> {
  if ((await detectBackendMode()) === 'browser') {
    return fetchLocalVaultData();
  }
  return apiRequest<VaultData>('/api/vault/data');
}

export async function saveVaultCollection<K extends VaultCollectionName>(
  name: K,
  value: VaultData[K]
): Promise<{ ok: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return saveLocalVaultCollection(name, value);
  }
  return apiRequest(`/api/vault/collection/${name}`, {
    method: 'PUT',
    body: JSON.stringify({ value }),
  });
}

async function fileToOptimizedDataUrl(file: File): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  // Keep GIF/AVIF or files under 3.5MB untouched so animation/original quality stays crisp
  if (file.type === 'image/gif' || file.size <= 3.5 * 1024 * 1024) {
    return rawDataUrl;
  }

  // Downscale very large photos (>3.5MB) smoothly client-side
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2200;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const outMime =
        file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      resolve(canvas.toDataURL(outMime, 0.88));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export async function uploadStandardImage(file: File): Promise<{
  id: string;
  mimeType: string;
  mediaUrl: string;
  fileName: string;
}> {
  const dataUrl = await fileToOptimizedDataUrl(file);
  if ((await detectBackendMode()) === 'browser') {
    const mimeMatch = /^data:(image\/[a-zA-Z0-9+.-]+);base64,/.exec(dataUrl);
    return {
      id: `img_${crypto.randomUUID().replace(/-/g, '')}`,
      mimeType: mimeMatch ? mimeMatch[1].toLowerCase() : file.type || 'image/jpeg',
      mediaUrl: dataUrl,
      fileName: file.name || 'image.jpg',
    };
  }

  const res = await apiRequest<{
    ok: boolean;
    id: string;
    mimeType: string;
    mediaUrl: string;
  }>('/api/vault/media', {
    method: 'POST',
    body: JSON.stringify({
      fileName: file.name || 'image.jpg',
      dataUrl,
    }),
  });
  return {
    id: res.id,
    mimeType: res.mimeType,
    mediaUrl: res.mediaUrl,
    fileName: file.name || 'image.jpg',
  };
}

export async function deleteStandardImage(id: string): Promise<{ ok: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return { ok: true };
  }
  return apiRequest(`/api/vault/media/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function uploadEncryptedDiaryImage(
  dek: CryptoKey,
  file: File
): Promise<DiaryImageRef> {
  if ((await detectBackendMode()) === 'browser') {
    return uploadLocalEncryptedDiaryImage(dek, file);
  }
  const buffer = await file.arrayBuffer();
  const plainBytes = new Uint8Array(buffer);
  const { iv, cipherBase64 } = await encryptBytesWithDek(dek, plainBytes);
  const res = await apiRequest<{ ok: boolean; id: string }>(
    '/api/vault/diary-media',
    {
      method: 'POST',
      body: JSON.stringify({ cipherBase64 }),
    }
  );
  return {
    id: res.id,
    name: file.name || 'diary-image.jpg',
    mimeType: file.type || 'image/jpeg',
    iv,
  };
}

export async function loadDecryptedDiaryImageUrl(
  dek: CryptoKey,
  ref: DiaryImageRef
): Promise<string> {
  if ((await detectBackendMode()) === 'browser') {
    return loadLocalDecryptedDiaryImageUrl(dek, ref);
  }
  const res = await apiRequest<{
    ok: boolean;
    id: string;
    cipherBase64: string;
  }>(`/api/vault/diary-media/${encodeURIComponent(ref.id)}`);
  const plainBytes = await decryptBytesWithDek(dek, ref.iv, res.cipherBase64);
  const copy = new Uint8Array(plainBytes.byteLength);
  copy.set(plainBytes);
  const blob = new Blob([copy.buffer], {
    type: ref.mimeType || 'image/jpeg',
  });
  return URL.createObjectURL(blob);
}

export async function deleteEncryptedDiaryImage(
  id: string
): Promise<{ ok: boolean }> {
  if ((await detectBackendMode()) === 'browser') {
    return deleteLocalEncryptedDiaryImage(id);
  }
  return apiRequest(`/api/vault/diary-media/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDiaryDateLabel(yyyyMmDd: string): {
  weekday: string;
  monthDay: string;
  year: string;
  full: string;
} {
  const [yStr, mStr, dStr] = yyyyMmDd.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!y || !m || !d) {
    return {
      weekday: '',
      monthDay: yyyyMmDd,
      year: '',
      full: yyyyMmDd,
    };
  }
  const dt = new Date(y, m - 1, d);
  return {
    weekday: dt.toLocaleDateString(undefined, { weekday: 'short' }),
    monthDay: dt.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    }),
    year: String(y),
    full: dt.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
  };
}

export function formatShortTimestamp(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function exportVaultJsonBackup(data: VaultData): void {
  const payload = {
    app: 'My Vault',
    exportedAt: new Date().toISOString(),
    note: 'Diary entries remain encrypted with AES-256-GCM inside diaryEntries alongside diaryKeyMeta.',
    data,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `my-vault-backup-${getTodayLocalDate()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function extensionFromMimeType(mimeType?: string): string {
  const clean = (mimeType || '').toLowerCase();
  if (clean.includes('png')) return 'png';
  if (clean.includes('webp')) return 'webp';
  if (clean.includes('gif')) return 'gif';
  if (clean.includes('svg')) return 'svg';
  if (clean.includes('avif')) return 'avif';
  return 'jpg';
}

export function buildImageDownloadName(
  rawName?: string,
  mimeType?: string,
  fallbackBase = 'vault-image'
): string {
  const ext = extensionFromMimeType(mimeType);
  const cleaned = (rawName || '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-');
  if (!cleaned) {
    return `${fallbackBase}.${ext}`;
  }
  if (/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(cleaned)) {
    return cleaned;
  }
  return `${cleaned}.${ext}`;
}

export async function downloadImageAsset(
  url: string,
  rawName?: string,
  mimeType?: string
): Promise<void> {
  const fileName = buildImageDownloadName(rawName, mimeType);
  if (url.startsWith('data:') || url.startsWith('blob:')) {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }

  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) {
    throw new Error('Failed to download image.');
  }
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = buildImageDownloadName(rawName, blob.type || mimeType);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
  }
}
