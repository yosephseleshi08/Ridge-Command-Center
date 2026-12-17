import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileLock2,
  FileText,
  ImagePlus,
  KeyRound,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  DecryptedDiaryEntry,
  DecryptedDiaryPayload,
  DiaryEntryRecord,
  DiaryImageRef,
  DiaryKeyMetadata,
} from '../types/vault';
import {
  createDiaryEncryptionSetup,
  decryptJsonWithDek,
  encryptJsonWithDek,
  recoverDiaryWithKey,
  unlockDiaryWithPassphrase,
} from '../services/diaryCrypto';
import {
  deleteEncryptedDiaryImage,
  formatDiaryDateLabel,
  getTodayLocalDate,
  loadDecryptedDiaryImageUrl,
  uploadEncryptedDiaryImage,
} from '../services/vaultApi';
import { richHtmlToPlainText, sanitizeRichHtml } from '../services/richText';
import { RichTextDocument } from './RichTextDocument';
import { RichTextEditor } from './RichTextEditor';

interface DiarySectionProps {
  diaryEntries: DiaryEntryRecord[];
  diaryKeyMeta: DiaryKeyMetadata | null;
  dek: CryptoKey | null;
  onUnlockSuccess: (dek: CryptoKey, updatedMeta?: DiaryKeyMetadata) => void;
  onLockDiary: () => void;
  onSaveEntries: (next: DiaryEntryRecord[]) => Promise<void>;
  onSaveKeyMeta: (meta: DiaryKeyMetadata) => Promise<void>;
  focusedDate?: string | null;
  focusedFileId?: string | null;
  requestUnlockTrigger?: number;
}

type VaultViewMode =
  | { type: 'overview' }
  | { type: 'file-detail'; fileId: string }
  | { type: 'editor'; fileId?: string; defaultDate: string };

const FILE_CARD_ACCENT = [
  'bg-sky-50/70 dark:bg-[#131A27] border-sky-200/80 dark:border-sky-900/50 hover:border-sky-400 dark:hover:border-sky-700',
  'bg-emerald-50/70 dark:bg-[#121D1B] border-emerald-200/80 dark:border-emerald-900/50 hover:border-emerald-400 dark:hover:border-emerald-700',
  'bg-amber-50/70 dark:bg-[#1D1A12] border-amber-200/80 dark:border-amber-900/50 hover:border-amber-400 dark:hover:border-amber-700',
  'bg-indigo-50/70 dark:bg-[#151828] border-indigo-200/80 dark:border-indigo-900/50 hover:border-indigo-400 dark:hover:border-indigo-700',
  'bg-rose-50/70 dark:bg-[#1F151A] border-rose-200/80 dark:border-rose-900/50 hover:border-rose-400 dark:hover:border-rose-700',
  'bg-teal-50/70 dark:bg-[#121D1F] border-teal-200/80 dark:border-teal-900/50 hover:border-teal-400 dark:hover:border-teal-700',
];

function stableCardColorIndex(key: string, fallbackIndex: number): number {
  if (Number.isInteger(fallbackIndex) && fallbackIndex >= 0) {
    return fallbackIndex % FILE_CARD_ACCENT.length;
  }
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return hash % FILE_CARD_ACCENT.length;
}

function extensionFromMime(mimeType: string): string {
  const clean = (mimeType || '').toLowerCase();
  if (clean.includes('png')) return 'png';
  if (clean.includes('webp')) return 'webp';
  if (clean.includes('gif')) return 'gif';
  if (clean.includes('svg')) return 'svg';
  if (clean.includes('avif')) return 'avif';
  return 'jpg';
}

function buildDownloadFileName(
  rawName: string | undefined,
  mimeType: string,
  fallbackBase = 'evidence-image'
): string {
  const ext = extensionFromMime(mimeType);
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

function triggerImageDownload(
  url: string,
  fileName: string | undefined,
  mimeType: string
): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = buildDownloadFileName(fileName, mimeType);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const DiarySection: React.FC<DiarySectionProps> = ({
  diaryEntries,
  diaryKeyMeta,
  dek,
  onUnlockSuccess,
  onLockDiary,
  onSaveEntries,
  onSaveKeyMeta,
  focusedDate,
  focusedFileId,
  requestUnlockTrigger,
}) => {
  const [view, setView] = useState<VaultViewMode>({ type: 'overview' });
  const [pendingAction, setPendingAction] = useState<VaultViewMode | null>(
    null
  );
  const [pendingFocusDate, setPendingFocusDate] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [fileSearch, setFileSearch] = useState('');

  // Setup state
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [generatedRecoveryKey, setGeneratedRecoveryKey] = useState<
    string | null
  >(null);
  const [pendingSetupDek, setPendingSetupDek] = useState<CryptoKey | null>(null);
  const [pendingSetupMeta, setPendingSetupMeta] =
    useState<DiaryKeyMetadata | null>(null);
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);
  const [copiedRecovery, setCopiedRecovery] = useState(false);

  // Unlock / Recovery state
  const [unlockMode, setUnlockMode] = useState<'passphrase' | 'recovery'>(
    'passphrase'
  );
  const [unlockPass, setUnlockPass] = useState('');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [newPassAfterRecovery, setNewPassAfterRecovery] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // All decrypted files in memory while unlocked
  const [decryptedFiles, setDecryptedFiles] = useState<DecryptedDiaryEntry[]>(
    []
  );
  const [decrypting, setDecrypting] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decryptedImgUrls, setDecryptedImgUrls] = useState<
    Record<string, string>
  >({});
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name: string;
    mimeType: string;
  } | null>(null);
  const [confirmDeleteFileId, setConfirmDeleteFileId] = useState<string | null>(
    null
  );
  const [isReadFullscreen, setIsReadFullscreen] = useState(false);

  // Editor state
  const [editorSessionKey, setEditorSessionKey] = useState('init');
  const [editorDate, setEditorDate] = useState(getTodayLocalDate());
  const [editorTitle, setEditorTitle] = useState('');
  const [editorInitialHtml, setEditorInitialHtml] = useState('');
  const [editorContentHtml, setEditorContentHtml] = useState('');
  const [editorExistingImages, setEditorExistingImages] = useState<
    DiaryImageRef[]
  >([]);
  const [editorNewFiles, setEditorNewFiles] = useState<
    Array<{ file: File; previewUrl: string; customName: string }>
  >([]);
  const [savingFile, setSavingFile] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);

  // Lock active view back to overview if user locks vault
  useEffect(() => {
    if (!dek) {
      setView({ type: 'overview' });
      setIsReadFullscreen(false);
      setDecryptedFiles([]);
      setLightboxImage(null);
      setConfirmDeleteFileId(null);
    }
  }, [dek]);

  // Allow Escape key to exit full-screen reading mode when no overlay is open
  useEffect(() => {
    if (
      view.type !== 'file-detail' ||
      !isReadFullscreen ||
      lightboxImage ||
      authModalOpen
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsReadFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [view.type, isReadFullscreen, lightboxImage, authModalOpen]);

  // Decrypt all encrypted file records whenever DEK is unlocked in memory
  useEffect(() => {
    if (!dek) {
      setDecryptedFiles([]);
      setDecrypting(false);
      return;
    }
    if (diaryEntries.length === 0) {
      setDecryptedFiles([]);
      setDecrypting(false);
      return;
    }

    let cancelled = false;
    setDecrypting(true);
    setDecryptError(null);

    const sortedRecords = [...diaryEntries].sort(
      (a, b) => b.updatedAt - a.updatedAt
    );

    Promise.all(
      sortedRecords.map(async (rec) => {
        const payload = await decryptJsonWithDek<DecryptedDiaryPayload>(
          dek,
          rec.encryptedPayload
        );
        return {
          id: rec.id,
          date: rec.date,
          colorIndex: rec.colorIndex,
          title: payload.title || '',
          content: payload.content || '',
          images: Array.isArray(payload.images) ? payload.images : [],
          createdAt: rec.createdAt,
          updatedAt: rec.updatedAt,
        } satisfies DecryptedDiaryEntry;
      })
    )
      .then((items) => {
        if (!cancelled) {
          setDecryptedFiles(items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDecryptError(
            'Unable to decrypt files with the current vault passphrase.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDecrypting(false);
      });

    return () => {
      cancelled = true;
    };
  }, [dek, diaryEntries]);

  // Deep-link from Global Search by file ID or date
  useEffect(() => {
    if (focusedFileId) {
      if (dek) {
        setView({ type: 'file-detail', fileId: focusedFileId });
      } else {
        setPendingAction({ type: 'file-detail', fileId: focusedFileId });
        setAuthModalOpen(true);
      }
      return;
    }
    if (focusedDate) {
      if (dek) {
        const match =
          decryptedFiles.find((f) => f.date === focusedDate) ||
          diaryEntries.find((r) => r.date === focusedDate);
        if (match) {
          setView({ type: 'file-detail', fileId: match.id });
        }
      } else {
        setPendingFocusDate(focusedDate);
        setAuthModalOpen(true);
      }
    }
  }, [focusedFileId, focusedDate, dek, decryptedFiles, diaryEntries]);

  // Resolve pending date-based deep-link right after unlock
  useEffect(() => {
    if (dek && pendingFocusDate) {
      const match = diaryEntries.find((r) => r.date === pendingFocusDate);
      if (match) {
        setView({ type: 'file-detail', fileId: match.id });
      }
      setPendingFocusDate(null);
    }
  }, [dek, pendingFocusDate, diaryEntries]);

  useEffect(() => {
    if (requestUnlockTrigger && requestUnlockTrigger > 0 && !dek) {
      setAuthModalOpen(true);
    }
  }, [requestUnlockTrigger, dek]);

  const activeFile = useMemo(() => {
    if (view.type !== 'file-detail') return null;
    return decryptedFiles.find((f) => f.id === view.fileId) ?? null;
  }, [view, decryptedFiles]);

  // Load & decrypt images attached to the open file or editor
  useEffect(() => {
    if (!dek) return;
    const refs: DiaryImageRef[] = [];
    if (view.type === 'file-detail' && activeFile) {
      refs.push(...activeFile.images);
    } else if (view.type === 'editor') {
      refs.push(...editorExistingImages);
    }

    const missing = refs.filter((r) => !decryptedImgUrls[r.id]);
    if (missing.length === 0) return;

    let cancelled = false;
    for (const ref of missing) {
      loadDecryptedDiaryImageUrl(dek, ref)
        .then((objUrl) => {
          if (cancelled) {
            URL.revokeObjectURL(objUrl);
            return;
          }
          setDecryptedImgUrls((prev) => ({ ...prev, [ref.id]: objUrl }));
        })
        .catch(() => {
          // Ignore individual missing media file
        });
    }

    return () => {
      cancelled = true;
    };
  }, [dek, view, activeFile, editorExistingImages, decryptedImgUrls]);

  // Cleanup all decrypted Object URLs when vault locks
  useEffect(() => {
    if (!dek) {
      setDecryptedImgUrls((prev) => {
        Object.values(prev).forEach((url) => URL.revokeObjectURL(url));
        return {};
      });
    }
  }, [dek]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    if (!q) return decryptedFiles;
    return decryptedFiles.filter((file) => {
      const title = (file.title || 'Untitled File').toLowerCase();
      const plain = richHtmlToPlainText(file.content).toLowerCase();
      const dateFull = formatDiaryDateLabel(file.date).full.toLowerCase();
      return (
        title.includes(q) ||
        plain.includes(q) ||
        file.date.toLowerCase().includes(q) ||
        dateFull.includes(q)
      );
    });
  }, [decryptedFiles, fileSearch]);

  const openEditorForNew = (defaultDate = getTodayLocalDate()) => {
    const nextView: VaultViewMode = { type: 'editor', defaultDate };
    if (!dek) {
      setPendingAction(nextView);
      setAuthModalOpen(true);
      return;
    }
    setEditorSessionKey(`new-${Date.now()}`);
    setEditorDate(defaultDate);
    setEditorTitle('');
    setEditorInitialHtml('');
    setEditorContentHtml('');
    setEditorExistingImages([]);
    setEditorNewFiles([]);
    setEditorError(null);
    setIsReadFullscreen(false);
    setView(nextView);
  };

  const openEditorForExisting = (file: DecryptedDiaryEntry) => {
    const sanitizedInitial = sanitizeRichHtml(file.content);
    setEditorSessionKey(`edit-${file.id}-${Date.now()}`);
    setEditorDate(file.date);
    setEditorTitle(file.title);
    setEditorInitialHtml(sanitizedInitial);
    setEditorContentHtml(sanitizedInitial);
    setEditorExistingImages(file.images);
    setEditorNewFiles([]);
    setEditorError(null);
    setIsReadFullscreen(false);
    setView({ type: 'editor', fileId: file.id, defaultDate: file.date });
  };

  const openFileDetail = (fileId: string) => {
    const nextView: VaultViewMode = { type: 'file-detail', fileId };
    if (!dek) {
      setPendingAction(nextView);
      setAuthModalOpen(true);
      return;
    }
    setConfirmDeleteFileId(null);
    setIsReadFullscreen(false);
    setView(nextView);
  };

  const executePendingOrClose = () => {
    setAuthModalOpen(false);
    if (pendingAction) {
      if (pendingAction.type === 'editor') {
        setEditorSessionKey(`new-${Date.now()}`);
        setEditorDate(pendingAction.defaultDate);
        setEditorTitle('');
        setEditorInitialHtml('');
        setEditorContentHtml('');
        setEditorExistingImages([]);
        setEditorNewFiles([]);
        setEditorError(null);
      }
      setIsReadFullscreen(false);
      setView(pendingAction);
      setPendingAction(null);
    }
  };

  const handleSetupEncryption = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (setupPass.length < 6) {
      setAuthError('Choose a passphrase of at least 6 characters.');
      return;
    }
    if (setupPass !== setupConfirm) {
      setAuthError('Passphrases do not match.');
      return;
    }

    setAuthBusy(true);
    try {
      const { keyMeta, dek: newDek, recoveryKey } =
        await createDiaryEncryptionSetup(setupPass);
      await onSaveKeyMeta(keyMeta);
      setPendingSetupDek(newDek);
      setPendingSetupMeta(keyMeta);
      setGeneratedRecoveryKey(recoveryKey);
      setSetupPass('');
      setSetupConfirm('');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Failed to initialize encryption.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmRecoveryBackup = () => {
    if (!pendingSetupDek || !pendingSetupMeta) return;
    onUnlockSuccess(pendingSetupDek, pendingSetupMeta);
    setPendingSetupDek(null);
    setPendingSetupMeta(null);
    setGeneratedRecoveryKey(null);
    setRecoveryConfirmed(false);
    executePendingOrClose();
  };

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!diaryKeyMeta) return;
    setAuthError(null);
    setAuthBusy(true);

    try {
      if (unlockMode === 'passphrase') {
        const unlockedDek = await unlockDiaryWithPassphrase(
          unlockPass,
          diaryKeyMeta
        );
        onUnlockSuccess(unlockedDek);
        setUnlockPass('');
        executePendingOrClose();
      } else {
        if (newPassAfterRecovery.length < 6) {
          throw new Error(
            'New file passphrase must be at least 6 characters.'
          );
        }
        const { updatedMeta, dek: recoveredDek } = await recoverDiaryWithKey(
          recoveryKeyInput,
          newPassAfterRecovery,
          diaryKeyMeta
        );
        await onSaveKeyMeta(updatedMeta);
        onUnlockSuccess(recoveredDek, updatedMeta);
        setRecoveryKeyInput('');
        setNewPassAfterRecovery('');
        setUnlockMode('passphrase');
        executePendingOrClose();
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Could not unlock Secret File Vault.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSelectEditorImages = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const mapped = files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      customName: file.name || 'evidence-image.jpg',
    }));
    setEditorNewFiles((prev) => [...prev, ...mapped]);
    e.target.value = '';
  };

  const handleRemoveNewEditorFile = (idx: number) => {
    setEditorNewFiles((prev) => {
      const target = prev[idx];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  };

  const handleSaveFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dek) return;
    setEditorError(null);

    const trimmedTitle = editorTitle.trim();
    const sanitizedHtml = sanitizeRichHtml(editorContentHtml);
    const plainText = richHtmlToPlainText(sanitizedHtml);

    if (!trimmedTitle) {
      setEditorError('Enter a title for this file.');
      return;
    }
    if (!editorDate) {
      setEditorError('Please select a record date for this file.');
      return;
    }
    if (
      !plainText &&
      editorExistingImages.length === 0 &&
      editorNewFiles.length === 0
    ) {
      setEditorError('Add file notes or attach at least one image before saving.');
      return;
    }

    setSavingFile(true);
    try {
      const uploadedRefs: DiaryImageRef[] = [];
      for (const item of editorNewFiles) {
        const ref = await uploadEncryptedDiaryImage(dek, item.file);
        uploadedRefs.push({
          ...ref,
          name: item.customName.trim() || ref.name,
        });
      }

      const finalImages = [...editorExistingImages, ...uploadedRefs];
      const payload: DecryptedDiaryPayload = {
        title: trimmedTitle,
        content: sanitizedHtml,
        images: finalImages,
      };
      const encryptedPayload = await encryptJsonWithDek(dek, payload);
      const now = Date.now();

      const editingId = view.type === 'editor' ? view.fileId : undefined;
      let targetFileId: string;
      let nextEntries: DiaryEntryRecord[];

      if (editingId) {
        targetFileId = editingId;
        const original = decryptedFiles.find((d) => d.id === editingId);
        if (original) {
          const keptIds = new Set(finalImages.map((img) => img.id));
          for (const oldImg of original.images) {
            if (!keptIds.has(oldImg.id)) {
              await deleteEncryptedDiaryImage(oldImg.id).catch(() => undefined);
            }
          }
        }

        nextEntries = diaryEntries.map((rec) =>
          rec.id === editingId
            ? {
                ...rec,
                date: editorDate,
                colorIndex: stableCardColorIndex(trimmedTitle, rec.colorIndex),
                encryptedPayload,
                updatedAt: now,
              }
            : rec
        );
      } else {
        targetFileId = `file_${crypto.randomUUID()}`;
        const newRecord: DiaryEntryRecord = {
          id: targetFileId,
          date: editorDate,
          colorIndex: stableCardColorIndex(
            trimmedTitle,
            diaryEntries.length
          ),
          encryptedPayload,
          createdAt: now,
          updatedAt: now,
        };
        nextEntries = [newRecord, ...diaryEntries];
      }

      await onSaveEntries(nextEntries);
      editorNewFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      setEditorNewFiles([]);

      // Exit Edit Mode and open directly in Full Screen Read Mode
      setView({ type: 'file-detail', fileId: targetFileId });
      setIsReadFullscreen(true);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Failed to encrypt and save file.'
      );
    } finally {
      setSavingFile(false);
    }
  };

  const handleDeleteFile = async (file: DecryptedDiaryEntry) => {
    for (const img of file.images) {
      await deleteEncryptedDiaryImage(img.id).catch(() => undefined);
    }
    const next = diaryEntries.filter((e) => e.id !== file.id);
    await onSaveEntries(next);
    setConfirmDeleteFileId(null);
    setIsReadFullscreen(false);
    setView({ type: 'overview' });
  };

  const downloadRecoveryFile = (key: string) => {
    const content = [
      'My Vault — Secret File Vault Recovery Key',
      '==========================================',
      '',
      'Keep this Recovery Key offline in a safe place.',
      'Your Secret File Vault files and evidence are encrypted with AES-256-GCM.',
      'If you forget your File Vault passphrase, you can use this Recovery Key to reset it.',
      'If you lose BOTH your passphrase and this Recovery Key, encrypted files cannot be recovered.',
      '',
      `Recovery Key: ${key}`,
      '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-vault-file-recovery-key.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const renderLockButton = () => {
    if (!diaryKeyMeta) return null;
    return (
      <button
        type="button"
        onClick={() => {
          if (dek) {
            onLockDiary();
          } else {
            setPendingAction(null);
            setAuthModalOpen(true);
          }
        }}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
      >
        {dek ? (
          <>
            <Lock className="w-3.5 h-3.5" />
            <span>Lock File</span>
          </>
        ) : (
          <>
            <Unlock className="w-3.5 h-3.5" />
            <span>Unlock File</span>
          </>
        )}
      </button>
    );
  };

  return (
    <div className="space-y-6">
      {/* ================================================================= */}
      {/* OVERVIEW: LIST FILES BY TITLE                                     */}
      {/* ================================================================= */}
      {view.type === 'overview' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Secret File Vault
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Private, end-to-end encrypted files and evidence.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {renderLockButton()}

              <button
                type="button"
                onClick={() => openEditorForNew(getTodayLocalDate())}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>New File</span>
              </button>
            </div>
          </div>

          {diaryEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <FileLock2 className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                Your Secret File Vault is empty
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5 max-w-md mx-auto">
                Store encrypted business notes, records, and downloadable
                evidence files secured with your private vault key.
              </p>
              <button
                type="button"
                onClick={() => openEditorForNew(getTodayLocalDate())}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>New File</span>
              </button>
            </div>
          ) : !dek ? (
            /* Locked Vault Overview — titles remain encrypted until unlocked */
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-6 sm:p-8 text-center space-y-4 shadow-xs">
                <div className="w-11 h-11 mx-auto rounded-xl bg-slate-100 dark:bg-slate-800/80 flex items-center justify-center text-slate-700 dark:text-slate-200">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Vault Locked
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
                      {diaryEntries.length}
                    </span>{' '}
                    encrypted {diaryEntries.length === 1 ? 'file' : 'files'}{' '}
                    stored. Unlock with your passphrase to view file titles and
                    contents.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingAction(null);
                    setAuthModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <Unlock className="w-4 h-4" />
                  <span>Unlock File</span>
                </button>
              </div>
            </div>
          ) : decryptError ? (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-sm text-rose-700 dark:text-rose-300">
              {decryptError}
            </div>
          ) : decrypting ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Decrypting files...
            </div>
          ) : (
            <div className="space-y-4">
              {decryptedFiles.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 max-w-sm min-w-[200px]">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={fileSearch}
                      onChange={(e) => setFileSearch(e.target.value)}
                      placeholder="Filter files by title or date..."
                      className="w-full pl-9 pr-8 py-2 rounded-lg text-sm bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                    {fileSearch && (
                      <button
                        type="button"
                        onClick={() => setFileSearch('')}
                        aria-label="Clear file filter"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {filteredFiles.length}{' '}
                    {filteredFiles.length === 1 ? 'file' : 'files'}
                  </p>
                </div>
              )}

              {filteredFiles.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  No files match your filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredFiles.map((file) => {
                    const dateLabel = formatDiaryDateLabel(file.date);
                    const accent =
                      FILE_CARD_ACCENT[
                        stableCardColorIndex(
                          file.title || file.date,
                          file.colorIndex
                        )
                      ];
                    const displayTitle = file.title.trim() || 'Untitled File';

                    return (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => openFileDetail(file.id)}
                        className={`text-left rounded-xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-sm flex flex-col justify-between gap-3 ${accent}`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 break-words">
                            {displayTitle}
                          </h2>
                          <FileText className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span>
                            {dateLabel.monthDay}
                            {dateLabel.year ? `, ${dateLabel.year}` : ''}
                          </span>
                          {file.images.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                {file.images.length}{' '}
                                {file.images.length === 1
                                  ? 'evidence image'
                                  : 'evidence images'}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* READ MODE: FILE DETAIL VIEW (NO TOOLBAR VISIBLE)                  */}
      {/* ================================================================= */}
      {view.type === 'file-detail' && (
        <div
          className={
            isReadFullscreen
              ? 'fixed inset-0 z-40 overflow-y-auto bg-[#F8FAFC] dark:bg-[#0B0D12]'
              : ''
          }
        >
          <div
            className={
              isReadFullscreen
                ? 'max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-10 space-y-5'
                : 'space-y-5'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteFileId(null);
                  setIsReadFullscreen(false);
                  setView({ type: 'overview' });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>File Vault</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsReadFullscreen((prev) => !prev)}
                  title={
                    isReadFullscreen
                      ? 'Exit full screen (Esc)'
                      : 'Read in full screen'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  {isReadFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span>Exit Full Screen</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Full Screen</span>
                    </>
                  )}
                </button>

                {renderLockButton()}

                <button
                  type="button"
                  onClick={() => openEditorForNew(getTodayLocalDate())}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New File</span>
                </button>
              </div>
            </div>

            {!activeFile ? (
              <div className="p-10 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
                {decrypting ? 'Decrypting file...' : 'File not found.'}
              </div>
            ) : (
              <article className="space-y-5">
                {/* File Header Card */}
                <div className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0 flex-1">
                      <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 break-words">
                        {activeFile.title.trim() || 'Untitled File'}
                      </h1>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>{formatDiaryDateLabel(activeFile.date).full}</span>
                        {activeFile.images.length > 0 && (
                          <>
                            <span aria-hidden="true" className="mx-1.5">
                              ·
                            </span>
                            <span>
                              {activeFile.images.length}{' '}
                              {activeFile.images.length === 1
                                ? 'attachment'
                                : 'attachments'}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditorForExisting(activeFile)}
                        aria-label="Edit file"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteFileId(
                            confirmDeleteFileId === activeFile.id
                              ? null
                              : activeFile.id
                          )
                        }
                        aria-label="Delete file"
                        className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {confirmDeleteFileId === activeFile.id && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60">
                      <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                        Permanently delete this file and its encrypted attachments?
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleDeleteFile(activeFile)}
                          className="px-3 py-1 rounded-md text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                        >
                          Delete File
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFileId(null)}
                          className="px-3 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Clean Paper / Document Box (Read Mode — NO Toolbar Visible) */}
                {richHtmlToPlainText(activeFile.content).length > 0 && (
                  <div
                    className={`rounded-xl bg-white dark:bg-[#161B26] border border-slate-200/90 dark:border-slate-700/80 shadow-sm dark:shadow-none ${
                      isReadFullscreen
                        ? 'px-6 py-6 sm:px-11 sm:py-10'
                        : 'px-6 py-6 sm:px-9 sm:py-8'
                    }`}
                  >
                    <RichTextDocument content={activeFile.content} />
                  </div>
                )}

                {/* Attached Evidence Images with Visible Download Buttons */}
              {activeFile.images.length > 0 && (
                <div className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-3.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Attached Evidence & Images
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {activeFile.images.map((img) => {
                      const url = decryptedImgUrls[img.id];
                      return (
                        <div
                          key={img.id}
                          className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12] flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              url &&
                              setLightboxImage({
                                url,
                                name: img.name,
                                mimeType: img.mimeType,
                              })
                            }
                            className="aspect-[4/3] w-full bg-slate-100 dark:bg-slate-900 flex items-center justify-center overflow-hidden"
                          >
                            {url ? (
                              <img
                                src={url}
                                alt={img.name}
                                className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                              />
                            ) : (
                              <span className="text-xs text-slate-400">
                                Decrypting...
                              </span>
                            )}
                          </button>

                          <div className="px-3 py-2.5 flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800">
                            <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                              {img.name || 'Evidence image'}
                            </span>

                            <button
                              type="button"
                              disabled={!url}
                              onClick={() =>
                                url &&
                                triggerImageDownload(url, img.name, img.mimeType)
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              </article>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* EDIT MODE: WORD-STYLE RICH-TEXT TOOLBAR + DOCUMENT EDITOR         */}
      {/* ================================================================= */}
      {view.type === 'editor' && (
        <form
          onSubmit={handleSaveFile}
          className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  editorNewFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
                  setEditorNewFiles([]);
                  if (view.fileId) {
                    setView({ type: 'file-detail', fileId: view.fileId });
                  } else {
                    setView({ type: 'overview' });
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{view.fileId ? 'Back to File' : 'File Vault'}</span>
              </button>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {view.fileId ? 'Edit File' : 'New File'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {renderLockButton()}

              <div className="flex items-center gap-2">
                <label
                  htmlFor="secret-file-date"
                  className="text-xs font-medium text-slate-500 dark:text-slate-400"
                >
                  Date
                </label>
                <input
                  id="secret-file-date"
                  type="date"
                  value={editorDate}
                  onChange={(e) => setEditorDate(e.target.value)}
                  required
                  className="px-3 py-1.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="secret-file-title"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              File Title
            </label>
            <input
              id="secret-file-title"
              type="text"
              value={editorTitle}
              onChange={(e) => setEditorTitle(e.target.value)}
              autoFocus
              placeholder="Enter file title (e.g., Vendor Agreement Notes, Incident Evidence #02)..."
              className="w-full px-3.5 py-2.5 rounded-lg text-base font-medium bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Document Content
            </span>
            <RichTextEditor
              editorKey={editorSessionKey}
              initialContent={editorInitialHtml}
              onChange={setEditorContentHtml}
            />
          </div>

          {/* Encrypted Evidence Attachments (with Download + Remove in Edit Mode) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors">
                <ImagePlus className="w-4 h-4" />
                <span>Attach Encrypted Images</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleSelectEditorImages}
                  className="hidden"
                />
              </label>
              <span className="text-xs text-slate-400 dark:text-slate-500">
                Images are encrypted with AES-256-GCM before saving
              </span>
            </div>

            {(editorExistingImages.length > 0 || editorNewFiles.length > 0) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {editorExistingImages.map((img) => {
                  const url = decryptedImgUrls[img.id];
                  return (
                    <div
                      key={img.id}
                      className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12] flex flex-col"
                    >
                      <div className="relative aspect-[4/3] bg-slate-100 dark:bg-slate-900">
                        {url ? (
                          <img
                            src={url}
                            alt={img.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                            Decrypting...
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setEditorExistingImages((prev) =>
                              prev.filter((p) => p.id !== img.id)
                            )
                          }
                          aria-label="Remove image"
                          title="Remove image"
                          className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-950/75 text-white hover:bg-rose-600 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800">
                        <input
                          type="text"
                          value={img.name}
                          onChange={(e) => {
                            const nextName = e.target.value;
                            setEditorExistingImages((prev) =>
                              prev.map((p) =>
                                p.id === img.id ? { ...p, name: nextName } : p
                              )
                            );
                          }}
                          placeholder="Image filename..."
                          aria-label="Evidence image download name"
                          className="min-w-0 flex-1 px-2 py-1 rounded-md text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-slate-400"
                        />
                        <button
                          type="button"
                          disabled={!url}
                          onClick={() =>
                            url &&
                            triggerImageDownload(url, img.name, img.mimeType)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

                {editorNewFiles.map((item, idx) => (
                  <div
                    key={`${item.file.name}-${idx}`}
                    className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12] flex flex-col"
                  >
                    <div className="relative aspect-[4/3] bg-slate-100 dark:bg-slate-900">
                      <img
                        src={item.previewUrl}
                        alt={item.customName || item.file.name}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveNewEditorFile(idx)}
                        aria-label="Remove selected image"
                        title="Remove image"
                        className="absolute top-2 right-2 p-1.5 rounded-full bg-slate-950/75 text-white hover:bg-rose-600 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800">
                      <input
                        type="text"
                        value={item.customName}
                        onChange={(e) => {
                          const nextName = e.target.value;
                          setEditorNewFiles((prev) =>
                            prev.map((entry, i) =>
                              i === idx
                                ? { ...entry, customName: nextName }
                                : entry
                            )
                          );
                        }}
                        placeholder="Image filename..."
                        aria-label="New evidence image download name"
                        className="min-w-0 flex-1 px-2 py-1 rounded-md text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-slate-400"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          triggerImageDownload(
                            item.previewUrl,
                            item.customName || item.file.name,
                            item.file.type
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {editorError && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {editorError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                editorNewFiles.forEach((f) => URL.revokeObjectURL(f.previewUrl));
                setEditorNewFiles([]);
                if (view.fileId) {
                  setView({ type: 'file-detail', fileId: view.fileId });
                } else {
                  setView({ type: 'overview' });
                }
              }}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingFile}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>{savingFile ? 'Encrypting & Saving...' : 'Save File'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* FILE VAULT SETUP / UNLOCK / RECOVERY MODAL                        */}
      {/* ================================================================= */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/55 backdrop-blur-xs"
          onClick={() => {
            if (!generatedRecoveryKey) {
              setAuthModalOpen(false);
              setPendingAction(null);
            }
          }}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            {generatedRecoveryKey ? (
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-5 h-5" />
                  <h2 className="text-base font-semibold">
                    Save Your File Vault Recovery Key
                  </h2>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Your Secret File Vault uses client-side AES-256-GCM
                  encryption. If you ever forget your vault passphrase, this
                  Recovery Key is the{' '}
                  <strong className="text-slate-900 dark:text-slate-200">
                    only way
                  </strong>{' '}
                  to regain access. If both are lost, encrypted files cannot be
                  recovered.
                </p>

                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 font-mono text-xs break-all text-slate-900 dark:text-slate-100 select-all">
                  {generatedRecoveryKey}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedRecoveryKey);
                      setCopiedRecovery(true);
                      setTimeout(() => setCopiedRecovery(false), 2000);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedRecovery ? 'Copied' : 'Copy Key'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadRecoveryFile(generatedRecoveryKey)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download .txt</span>
                  </button>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={recoveryConfirmed}
                    onChange={(e) => setRecoveryConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>
                    I have saved my Recovery Key somewhere safe.
                  </span>
                </label>

                <button
                  type="button"
                  disabled={!recoveryConfirmed}
                  onClick={handleConfirmRecoveryBackup}
                  className="w-full py-2.5 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-40 transition-colors"
                >
                  Continue to File Vault
                </button>
              </div>
            ) : !diaryKeyMeta ? (
              <form onSubmit={handleSetupEncryption} className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      Set Up File Vault Encryption
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalOpen(false);
                      setPendingAction(null);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Create a dedicated passphrase to encrypt your Secret File
                  Vault documents and evidence images locally in your browser.
                </p>

                <div className="space-y-3">
                  <input
                    type="password"
                    value={setupPass}
                    onChange={(e) => setSetupPass(e.target.value)}
                    autoFocus
                    placeholder="Create file vault passphrase (6+ characters)"
                    className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                  />
                  <input
                    type="password"
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    placeholder="Confirm passphrase"
                    className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                  />
                </div>

                {authError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors"
                >
                  {authBusy ? 'Generating Keys...' : 'Enable File Vault Encryption'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleUnlockSubmit} className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {unlockMode === 'passphrase'
                        ? 'Unlock Secret File Vault'
                        : 'Recover File Vault Access'}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalOpen(false);
                      setPendingAction(null);
                      setAuthError(null);
                    }}
                    className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {unlockMode === 'passphrase' ? (
                  <>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Enter your encryption passphrase to view or add files and
                      evidence.
                    </p>
                    <input
                      type="password"
                      value={unlockPass}
                      onChange={(e) => setUnlockPass(e.target.value)}
                      autoFocus
                      placeholder="File vault passphrase"
                      className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </>
                ) : (
                  <>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Paste your backup Recovery Key (MVK-...) and set a new
                      file vault passphrase.
                    </p>
                    <input
                      type="text"
                      value={recoveryKeyInput}
                      onChange={(e) => setRecoveryKeyInput(e.target.value)}
                      autoFocus
                      placeholder="MVK-XXXXXXXX-..."
                      className="w-full px-3.5 py-2.5 rounded-lg text-xs font-mono bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                    <input
                      type="password"
                      value={newPassAfterRecovery}
                      onChange={(e) => setNewPassAfterRecovery(e.target.value)}
                      placeholder="New passphrase (6+ characters)"
                      className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </>
                )}

                {authError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    {authError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors"
                >
                  {authBusy
                    ? 'Unlocking...'
                    : unlockMode === 'passphrase'
                      ? 'Unlock File'
                      : 'Recover & Reset Passphrase'}
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockMode((m) =>
                        m === 'passphrase' ? 'recovery' : 'passphrase'
                      );
                      setAuthError(null);
                    }}
                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 underline underline-offset-2"
                  >
                    {unlockMode === 'passphrase'
                      ? 'Forgot passphrase? Use Recovery Key'
                      : 'Back to passphrase unlock'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* IMAGE LIGHTBOX WITH DOWNLOAD                                      */}
      {/* ================================================================= */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs"
          onClick={() => setLightboxImage(null)}
        >
          <div className="fixed top-4 right-4 flex items-center gap-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerImageDownload(
                  lightboxImage.url,
                  lightboxImage.name,
                  lightboxImage.mimeType
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-white/15 text-white hover:bg-white/25 text-xs font-medium transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download</span>
            </button>

            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
              className="p-2 rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <img
            src={lightboxImage.url}
            alt={lightboxImage.name || 'Evidence attachment'}
            className="max-w-full max-h-[88vh] rounded-lg shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
