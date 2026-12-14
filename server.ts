import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_ROOT = path.resolve(__dirname, '.my-vault-data');
const VAULT_FILE = path.join(DATA_ROOT, 'vault.json');
const AUTH_FILE = path.join(DATA_ROOT, 'auth.json');
const MEDIA_DIR = path.join(DATA_ROOT, 'media');
const ENCRYPTED_DIARY_MEDIA_DIR = path.join(DATA_ROOT, 'encrypted-diary-media');

const SESSION_COOKIE_NAME = 'mv_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SESSION_SECRET =
  process.env.VAULT_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const ALLOWED_IMAGE_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

interface AuthRecord {
  salt: string;
  passwordHash: string;
  createdAt: number;
}

interface MediaMetaRecord {
  id: string;
  fileName: string;
  mimeType: string;
  diskName: string;
}

interface PromptVaultStore {
  columns: unknown[];
  kanbanPrompts: unknown[];
  listPrompts: unknown[];
}

interface VaultStore {
  checklists: unknown[];
  questions: unknown[];
  prompts: PromptVaultStore;
  diaryEntries: unknown[];
  diaryKeyMeta: unknown | null;
  images: unknown[];
  thoughts: unknown[];
  mediaIndex: Record<string, MediaMetaRecord>;
}

const DEFAULT_PROMPT_COLUMNS = [
  { id: 'col_first', title: 'First', createdAt: 1 },
  { id: 'col_second', title: 'Second', createdAt: 2 },
];

const DEFAULT_VAULT_STORE: VaultStore = {
  checklists: [],
  questions: [],
  prompts: {
    columns: DEFAULT_PROMPT_COLUMNS,
    kanbanPrompts: [],
    listPrompts: [],
  },
  diaryEntries: [],
  diaryKeyMeta: null,
  images: [],
  thoughts: [],
  mediaIndex: {},
};

function ensureDirectories(): void {
  fs.mkdirSync(DATA_ROOT, { recursive: true });
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  fs.mkdirSync(ENCRYPTED_DIARY_MEDIA_DIR, { recursive: true });
}

function atomicWriteJson(filePath: string, data: unknown): void {
  ensureDirectories();
  const tmp = `${filePath}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, filePath);
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readVaultStore(): VaultStore {
  const raw = readJsonFile<Partial<VaultStore>>(VAULT_FILE, {});
  const rawPrompts =
    raw.prompts && typeof raw.prompts === 'object'
      ? (raw.prompts as Partial<PromptVaultStore>)
      : null;

  return {
    checklists: Array.isArray(raw.checklists) ? raw.checklists : [],
    questions: Array.isArray(raw.questions) ? raw.questions : [],
    prompts: {
      columns:
        rawPrompts && Array.isArray(rawPrompts.columns)
          ? rawPrompts.columns
          : DEFAULT_PROMPT_COLUMNS,
      kanbanPrompts:
        rawPrompts && Array.isArray(rawPrompts.kanbanPrompts)
          ? rawPrompts.kanbanPrompts
          : [],
      listPrompts:
        rawPrompts && Array.isArray(rawPrompts.listPrompts)
          ? rawPrompts.listPrompts
          : [],
    },
    diaryEntries: Array.isArray(raw.diaryEntries) ? raw.diaryEntries : [],
    diaryKeyMeta: raw.diaryKeyMeta ?? null,
    images: Array.isArray(raw.images) ? raw.images : [],
    thoughts: Array.isArray(raw.thoughts) ? raw.thoughts : [],
    mediaIndex:
      raw.mediaIndex && typeof raw.mediaIndex === 'object' ? raw.mediaIndex : {},
  };
}

function isValidSafeId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{4,80}$/.test(id);
}

function resolveInsideDir(baseDir: string, fileName: string): string | null {
  const resolved = path.resolve(baseDir, fileName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64).toString('hex');
}

function verifyPasswordHash(password: string, record: AuthRecord): boolean {
  const candidate = crypto.scryptSync(password, record.salt, 64);
  const stored = Buffer.from(record.passwordHash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function createSignedSessionToken(): string {
  const payloadObj = {
    sid: crypto.randomUUID(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySignedSessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      exp?: number;
    };
    return typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https'
  );
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'HttpOnly', 'Path=/', 'Max-Age=0'];
  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function isAuthenticated(req: Request): boolean {
  const cookies = parseCookies(req.headers.cookie);
  return verifySignedSessionToken(cookies[SESSION_COOKIE_NAME]);
}

function verifyCsrf(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function requireVaultAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthenticated(req)) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!verifyCsrf(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  next();
}

async function startServer(): Promise<void> {
  ensureDirectories();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/status', (req: Request, res: Response) => {
    const envPasscode = (process.env.VAULT_PASSCODE || '').trim();
    const storedAuth = readJsonFile<AuthRecord | null>(AUTH_FILE, null);
    const needsSetup = !envPasscode && !storedAuth;
    const authenticated = isAuthenticated(req);
    res.json({
      needsSetup,
      authenticated,
      envPasscodeActive: Boolean(envPasscode),
    });
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const envPasscode = (process.env.VAULT_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(409).json({
        error: 'Passcode is managed via VAULT_PASSCODE environment variable.',
      });
      return;
    }
    const existing = readJsonFile<AuthRecord | null>(AUTH_FILE, null);
    if (existing) {
      res.status(409).json({ error: 'Vault password is already configured.' });
      return;
    }

    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 6) {
      res
        .status(400)
        .json({ error: 'Choose a vault password with at least 6 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const record: AuthRecord = {
      salt,
      passwordHash: hashPassword(password, salt),
      createdAt: Date.now(),
    };
    atomicWriteJson(AUTH_FILE, record);

    const token = createSignedSessionToken();
    setSessionCookie(req, res, token);
    res.json({ ok: true, authenticated: true });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Enter your vault password.' });
      return;
    }

    const envPasscode = (process.env.VAULT_PASSCODE || '').trim();
    if (envPasscode) {
      if (!verifyEnvPasscode(password, envPasscode)) {
        res.status(401).json({ error: 'Incorrect vault password.' });
        return;
      }
    } else {
      const storedAuth = readJsonFile<AuthRecord | null>(AUTH_FILE, null);
      if (!storedAuth) {
        res.status(400).json({ error: 'Vault password has not been set up yet.' });
        return;
      }
      if (!verifyPasswordHash(password, storedAuth)) {
        res.status(401).json({ error: 'Incorrect vault password.' });
        return;
      }
    }

    const token = createSignedSessionToken();
    setSessionCookie(req, res, token);
    res.json({ ok: true, authenticated: true });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post(
    '/api/auth/change-password',
    requireVaultAuth,
    (req: Request, res: Response) => {
      const envPasscode = (process.env.VAULT_PASSCODE || '').trim();
      if (envPasscode) {
        res.status(409).json({
          error: 'Password is controlled by VAULT_PASSCODE in server environment.',
        });
        return;
      }

      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      const storedAuth = readJsonFile<AuthRecord | null>(AUTH_FILE, null);
      if (!storedAuth || !verifyPasswordHash(currentPassword, storedAuth)) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (newPassword.length < 6) {
        res
          .status(400)
          .json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      const salt = crypto.randomBytes(16).toString('hex');
      atomicWriteJson(AUTH_FILE, {
        salt,
        passwordHash: hashPassword(newPassword, salt),
        createdAt: Date.now(),
      });

      res.json({ ok: true });
    }
  );

  // Vault Data Routes
  app.get('/api/vault/data', requireVaultAuth, (_req: Request, res: Response) => {
    const store = readVaultStore();
    res.json({
      checklists: store.checklists,
      questions: store.questions,
      prompts: store.prompts,
      diaryEntries: store.diaryEntries,
      diaryKeyMeta: store.diaryKeyMeta,
      images: store.images,
      thoughts: store.thoughts,
    });
  });

  app.put(
    '/api/vault/collection/:name',
    requireVaultAuth,
    (req: Request, res: Response) => {
      const name = String(req.params.name || '');
      const allowedArrayCols = new Set([
        'checklists',
        'questions',
        'diaryEntries',
        'images',
        'thoughts',
      ]);

      if (
        name !== 'diaryKeyMeta' &&
        name !== 'prompts' &&
        !allowedArrayCols.has(name)
      ) {
        res.status(400).json({ error: 'Invalid collection name.' });
        return;
      }

      const store = readVaultStore();
      if (name === 'diaryKeyMeta') {
        const val = req.body?.value;
        if (val !== null && typeof val !== 'object') {
          res.status(400).json({ error: 'Invalid diaryKeyMeta payload.' });
          return;
        }
        store.diaryKeyMeta = val;
      } else if (name === 'prompts') {
        const val = req.body?.value as Partial<PromptVaultStore> | undefined;
        if (
          !val ||
          typeof val !== 'object' ||
          !Array.isArray(val.columns) ||
          !Array.isArray(val.kanbanPrompts) ||
          !Array.isArray(val.listPrompts)
        ) {
          res.status(400).json({ error: 'Invalid prompts payload.' });
          return;
        }
        store.prompts = {
          columns: val.columns,
          kanbanPrompts: val.kanbanPrompts,
          listPrompts: val.listPrompts,
        };
      } else {
        const items = req.body?.value;
        if (!Array.isArray(items)) {
          res.status(400).json({ error: 'Collection payload must be an array.' });
          return;
        }
        (store as unknown as Record<string, unknown>)[name] = items;
      }

      atomicWriteJson(VAULT_FILE, store);
      res.json({ ok: true });
    }
  );

  // Standard Image File Upload & Retrieval (Gallery & Thoughts)
  app.post('/api/vault/media', requireVaultAuth, (req: Request, res: Response) => {
    const fileName =
      typeof req.body?.fileName === 'string'
        ? req.body.fileName.slice(0, 180)
        : 'image.jpg';
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';

    const match = /^data:(image\/[a-zA-Z0-9+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(
      dataUrl
    );
    if (!match) {
      res.status(400).json({ error: 'Invalid image payload.' });
      return;
    }

    const mimeType = match[1].toLowerCase();
    if (!ALLOWED_IMAGE_MIME.has(mimeType)) {
      res
        .status(400)
        .json({ error: 'Unsupported image format. Use PNG, JPG, WebP, GIF, or AVIF.' });
      return;
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      res.status(400).json({ error: 'Image size must be between 1B and 15MB.' });
      return;
    }

    const id = `img_${crypto.randomUUID().replace(/-/g, '')}`;
    const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/gif' ? 'gif' : 'jpg';
    const diskName = `${id}.${ext}`;
    const diskPath = resolveInsideDir(MEDIA_DIR, diskName);
    if (!diskPath) {
      res.status(400).json({ error: 'Invalid storage path.' });
      return;
    }

    fs.writeFileSync(diskPath, buffer);

    const store = readVaultStore();
    store.mediaIndex[id] = { id, fileName, mimeType, diskName };
    atomicWriteJson(VAULT_FILE, store);

    res.json({
      ok: true,
      id,
      mimeType,
      mediaUrl: `/api/vault/media/${id}`,
    });
  });

  app.get('/api/vault/media/:id', requireVaultAuth, (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    if (!isValidSafeId(id)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }

    const store = readVaultStore();
    const meta = store.mediaIndex[id];
    if (!meta) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }

    const diskPath = resolveInsideDir(MEDIA_DIR, meta.diskName);
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Media file missing.' });
      return;
    }

    res.setHeader('Content-Type', meta.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(diskPath);
  });

  app.delete('/api/vault/media/:id', requireVaultAuth, (req: Request, res: Response) => {
    const id = String(req.params.id || '');
    if (!isValidSafeId(id)) {
      res.status(400).json({ error: 'Invalid media ID.' });
      return;
    }

    const store = readVaultStore();
    const meta = store.mediaIndex[id];
    if (meta) {
      const diskPath = resolveInsideDir(MEDIA_DIR, meta.diskName);
      if (diskPath && fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
      delete store.mediaIndex[id];
      atomicWriteJson(VAULT_FILE, store);
    }

    res.json({ ok: true });
  });

  // Encrypted Diary Media Routes (Server stores opaque AES-256-GCM ciphertext only)
  app.post(
    '/api/vault/diary-media',
    requireVaultAuth,
    (req: Request, res: Response) => {
      const id =
        typeof req.body?.id === 'string' && isValidSafeId(req.body.id)
          ? req.body.id
          : `dimg_${crypto.randomUUID().replace(/-/g, '')}`;
      const cipherBase64 =
        typeof req.body?.cipherBase64 === 'string' ? req.body.cipherBase64 : '';

      if (!cipherBase64 || !/^[A-Za-z0-9+/=]+$/.test(cipherBase64)) {
        res.status(400).json({ error: 'Invalid encrypted media payload.' });
        return;
      }

      const buf = Buffer.from(cipherBase64, 'base64');
      if (buf.length === 0 || buf.length > 20 * 1024 * 1024) {
        res.status(400).json({ error: 'Encrypted media size out of range.' });
        return;
      }

      const diskPath = resolveInsideDir(ENCRYPTED_DIARY_MEDIA_DIR, `${id}.enc`);
      if (!diskPath) {
        res.status(400).json({ error: 'Invalid encrypted media path.' });
        return;
      }

      fs.writeFileSync(diskPath, buf);
      res.json({ ok: true, id });
    }
  );

  app.get(
    '/api/vault/diary-media/:id',
    requireVaultAuth,
    (req: Request, res: Response) => {
      const id = String(req.params.id || '');
      if (!isValidSafeId(id)) {
        res.status(400).json({ error: 'Invalid encrypted media ID.' });
        return;
      }

      const diskPath = resolveInsideDir(ENCRYPTED_DIARY_MEDIA_DIR, `${id}.enc`);
      if (!diskPath || !fs.existsSync(diskPath)) {
        res.status(404).json({ error: 'Encrypted media not found.' });
        return;
      }

      const buf = fs.readFileSync(diskPath);
      res.json({ ok: true, id, cipherBase64: buf.toString('base64') });
    }
  );

  app.delete(
    '/api/vault/diary-media/:id',
    requireVaultAuth,
    (req: Request, res: Response) => {
      const id = String(req.params.id || '');
      if (!isValidSafeId(id)) {
        res.status(400).json({ error: 'Invalid encrypted media ID.' });
        return;
      }

      const diskPath = resolveInsideDir(ENCRYPTED_DIARY_MEDIA_DIR, `${id}.enc`);
      if (diskPath && fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
      res.json({ ok: true });
    }
  );

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build artifacts not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`My Vault server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start My Vault server:', err);
  process.exit(1);
});
