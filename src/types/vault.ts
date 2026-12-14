export type VaultSection =
  | 'checklist'
  | 'questions'
  | 'prompts'
  | 'diary'
  | 'images'
  | 'thoughts';

export type ThemeMode = 'light' | 'dark';

export interface ChecklistTask {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
}

export interface ChecklistCollection {
  id: string;
  title: string;
  tasks: ChecklistTask[];
  createdAt: number;
  updatedAt: number;
}

export interface QuestionItem {
  id: string;
  title: string;
  category?: string;
  answered: boolean;
  showAnswer: boolean;
  showDescription: boolean;
  answer: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface EncryptedBlobPayload {
  iv: string;
  ciphertext: string;
}

export interface DiaryKeyMetadata {
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  wrapIv: string;
  wrappedDek: string;
  recoverySalt: string;
  recoveryWrapIv: string;
  recoveryWrappedDek: string;
  createdAt: number;
}

export interface DiaryImageRef {
  id: string;
  name: string;
  mimeType: string;
  iv: string;
}

export interface DecryptedDiaryPayload {
  title: string;
  content: string;
  images: DiaryImageRef[];
}

export interface DiaryEntryRecord {
  id: string;
  date: string; // YYYY-MM-DD
  colorIndex: number;
  encryptedPayload: EncryptedBlobPayload;
  createdAt: number;
  updatedAt: number;
}

export interface DecryptedDiaryEntry {
  id: string;
  date: string;
  colorIndex: number;
  title: string;
  content: string;
  images: DiaryImageRef[];
  createdAt: number;
  updatedAt: number;
}

export interface VaultImageItem {
  id: string;
  fileName: string;
  mimeType: string;
  mediaUrl: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface ThoughtItem {
  id: string;
  title: string;
  content: string;
  imageId?: string;
  imageUrl?: string;
  imageName?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PromptColumn {
  id: string;
  title: string;
  createdAt: number;
}

export interface KanbanPromptItem {
  id: string;
  columnId: string;
  name: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface ListPromptItem {
  id: string;
  name: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface PromptVaultData {
  columns: PromptColumn[];
  kanbanPrompts: KanbanPromptItem[];
  listPrompts: ListPromptItem[];
}

export interface VaultData {
  checklists: ChecklistCollection[];
  questions: QuestionItem[];
  prompts: PromptVaultData;
  diaryEntries: DiaryEntryRecord[];
  diaryKeyMeta: DiaryKeyMetadata | null;
  images: VaultImageItem[];
  thoughts: ThoughtItem[];
}

export interface AuthStatus {
  needsSetup: boolean;
  authenticated: boolean;
  envPasscodeActive: boolean;
  storageMode?: 'server' | 'browser';
}
