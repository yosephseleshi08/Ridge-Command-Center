import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Download,
  FileText,
  ImagePlus,
  Lightbulb,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { ThoughtItem } from '../types/vault';
import {
  deleteStandardImage,
  downloadImageAsset,
  formatShortTimestamp,
  uploadStandardImage,
} from '../services/vaultApi';
import { richHtmlToPlainText, sanitizeRichHtml } from '../services/richText';
import { RichTextDocument } from './RichTextDocument';
import { RichTextEditor } from './RichTextEditor';

interface ThoughtsSectionProps {
  thoughts: ThoughtItem[];
  onSaveThoughts: (next: ThoughtItem[]) => Promise<void>;
  focusedThoughtId?: string | null;
}

type ThoughtViewMode =
  | { type: 'overview' }
  | { type: 'detail'; thoughtId: string }
  | { type: 'editor'; thoughtId?: string };

export function getThoughtDisplayTitle(item: ThoughtItem): string {
  const trimmed = item.title.trim();
  if (trimmed) return trimmed;

  const plain = richHtmlToPlainText(item.content);
  if (plain) {
    const words = plain.split(/\s+/).filter(Boolean);
    const preview = words.slice(0, 6).join(' ');
    const capped =
      preview.length > 52 ? `${preview.slice(0, 49).trimEnd()}...` : preview;
    if (words.length > 6 && !capped.endsWith('...')) {
      return `${capped}...`;
    }
    return capped;
  }

  if (item.imageName) return item.imageName;
  return 'Untitled Thought';
}

export const ThoughtsSection: React.FC<ThoughtsSectionProps> = ({
  thoughts,
  onSaveThoughts,
  focusedThoughtId,
}) => {
  const [view, setView] = useState<ThoughtViewMode>({ type: 'overview' });
  const [thoughtSearch, setThoughtSearch] = useState('');

  // Editor state
  const [editorSessionKey, setEditorSessionKey] = useState('init');
  const [title, setTitle] = useState('');
  const [editorInitialHtml, setEditorInitialHtml] = useState('');
  const [contentHtml, setContentHtml] = useState('');
  const [existingImage, setExistingImage] = useState<{
    id: string;
    url: string;
    name: string;
  } | null>(null);
  const [newImageFile, setNewImageFile] = useState<{
    file: File;
    previewUrl: string;
  } | null>(null);
  const [imageNameDraft, setImageNameDraft] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    name: string;
  } | null>(null);

  // Open detail view automatically when triggered via Global Search
  useEffect(() => {
    if (!focusedThoughtId) return;
    const exists = thoughts.some((t) => t.id === focusedThoughtId);
    if (exists) {
      setConfirmDeleteId(null);
      setView({ type: 'detail', thoughtId: focusedThoughtId });
    }
  }, [focusedThoughtId, thoughts]);

  const activeThought = useMemo(() => {
    if (view.type !== 'detail') return null;
    return thoughts.find((t) => t.id === view.thoughtId) ?? null;
  }, [view, thoughts]);

  const filteredThoughts = useMemo(() => {
    const q = thoughtSearch.trim().toLowerCase();
    if (!q) return thoughts;
    return thoughts.filter((item) => {
      const displayTitle = getThoughtDisplayTitle(item).toLowerCase();
      const plain = richHtmlToPlainText(item.content).toLowerCase();
      const dateStr = formatShortTimestamp(item.createdAt).toLowerCase();
      return (
        displayTitle.includes(q) || plain.includes(q) || dateStr.includes(q)
      );
    });
  }, [thoughts, thoughtSearch]);

  const cleanupDraftImage = () => {
    if (newImageFile) {
      URL.revokeObjectURL(newImageFile.previewUrl);
    }
  };

  const openNewEditor = () => {
    cleanupDraftImage();
    setEditorSessionKey(`new-thought-${Date.now()}`);
    setTitle('');
    setEditorInitialHtml('');
    setContentHtml('');
    setExistingImage(null);
    setNewImageFile(null);
    setImageNameDraft('');
    setError(null);
    setConfirmDeleteId(null);
    setView({ type: 'editor' });
  };

  const openEditThought = (item: ThoughtItem) => {
    cleanupDraftImage();
    const sanitizedInitial = sanitizeRichHtml(item.content);
    const fallback = getThoughtDisplayTitle(item);
    const prefilledTitle =
      item.title.trim() || (fallback !== 'Untitled Thought' ? fallback : '');

    setEditorSessionKey(`edit-thought-${item.id}-${Date.now()}`);
    setTitle(prefilledTitle);
    setEditorInitialHtml(sanitizedInitial);
    setContentHtml(sanitizedInitial);
    setExistingImage(
      item.imageId && item.imageUrl
        ? {
            id: item.imageId,
            url: item.imageUrl,
            name: item.imageName || 'image',
          }
        : null
    );
    setNewImageFile(null);
    setImageNameDraft(item.imageName || '');
    setError(null);
    setConfirmDeleteId(null);
    setView({ type: 'editor', thoughtId: item.id });
  };

  const openThoughtDetail = (thoughtId: string) => {
    setConfirmDeleteId(null);
    setView({ type: 'detail', thoughtId });
  };

  const handleSelectImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    cleanupDraftImage();
    setExistingImage(null);
    setNewImageFile({
      file,
      previewUrl: URL.createObjectURL(file),
    });
    setImageNameDraft(file.name || 'thought-image.jpg');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    const sanitizedHtml = sanitizeRichHtml(contentHtml);
    const plainText = richHtmlToPlainText(sanitizedHtml);

    if (!trimmedTitle) {
      setError('Enter a title for this thought.');
      return;
    }

    if (!plainText && !existingImage && !newImageFile) {
      setError('Write thought content or attach an image before saving.');
      return;
    }

    setSaving(true);
    try {
      let imageId = existingImage?.id;
      let imageUrl = existingImage?.url;
      let imageName = existingImage
        ? imageNameDraft.trim() || existingImage.name
        : undefined;

      if (newImageFile) {
        const uploaded = await uploadStandardImage(newImageFile.file);
        imageId = uploaded.id;
        imageUrl = uploaded.mediaUrl;
        imageName = imageNameDraft.trim() || uploaded.fileName;
      }

      const now = Date.now();
      const editingId = view.type === 'editor' ? view.thoughtId : undefined;
      let targetThoughtId: string;
      let next: ThoughtItem[];

      if (editingId) {
        targetThoughtId = editingId;
        const prevItem = thoughts.find((t) => t.id === editingId);
        if (prevItem?.imageId && prevItem.imageId !== imageId) {
          await deleteStandardImage(prevItem.imageId).catch(() => undefined);
        }

        next = thoughts.map((t) =>
          t.id === editingId
            ? {
                ...t,
                title: trimmedTitle,
                content: sanitizedHtml,
                imageId,
                imageUrl,
                imageName,
                updatedAt: now,
              }
            : t
        );
      } else {
        targetThoughtId = `th_${crypto.randomUUID()}`;
        const created: ThoughtItem = {
          id: targetThoughtId,
          title: trimmedTitle,
          content: sanitizedHtml,
          imageId,
          imageUrl,
          imageName,
          createdAt: now,
          updatedAt: now,
        };
        next = [created, ...thoughts];
      }

      await onSaveThoughts(next);
      cleanupDraftImage();
      setNewImageFile(null);

      // Exit Edit Mode, hide toolbar, and show formatted Read Mode
      setView({ type: 'detail', thoughtId: targetThoughtId });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save thought.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteThought = async (item: ThoughtItem) => {
    if (item.imageId) {
      await deleteStandardImage(item.imageId).catch(() => undefined);
    }
    const next = thoughts.filter((t) => t.id !== item.id);
    await onSaveThoughts(next);
    setConfirmDeleteId(null);
    setView({ type: 'overview' });
  };

  return (
    <div className="space-y-6">
      {/* ================================================================= */}
      {/* OVERVIEW: LIST THOUGHTS BY TITLE ONLY                             */}
      {/* ================================================================= */}
      {view.type === 'overview' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                Thoughts
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Capture fleeting ideas, notes, and personal reflections anytime.
              </p>
            </div>

            <button
              type="button"
              onClick={openNewEditor}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Thought</span>
            </button>
          </div>

          {thoughts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <Lightbulb className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No thoughts saved yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Capture an idea, quote, or reminder whenever inspiration
                strikes.
              </p>
              <button
                type="button"
                onClick={openNewEditor}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add Thought</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm min-w-[200px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={thoughtSearch}
                    onChange={(e) => setThoughtSearch(e.target.value)}
                    placeholder="Filter thoughts..."
                    className="w-full pl-9 pr-8 py-2 rounded-lg text-sm bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                  />
                  {thoughtSearch && (
                    <button
                      type="button"
                      onClick={() => setThoughtSearch('')}
                      aria-label="Clear thoughts filter"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {filteredThoughts.length}{' '}
                  {filteredThoughts.length === 1 ? 'thought' : 'thoughts'}
                </p>
              </div>

              {filteredThoughts.length === 0 ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                  No thoughts match your filter.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredThoughts.map((item) => {
                    const displayTitle = getThoughtDisplayTitle(item);
                    const isHighlighted = focusedThoughtId === item.id;
                    return (
                      <button
                        key={item.id}
                        id={`thought-card-${item.id}`}
                        type="button"
                        onClick={() => openThoughtDetail(item.id)}
                        className={`text-left rounded-xl bg-white dark:bg-[#131720] border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-sm hover:border-slate-300 dark:hover:border-slate-700 flex flex-col justify-between gap-3 ${
                          isHighlighted
                            ? 'border-slate-500 dark:border-slate-400'
                            : 'border-slate-200 dark:border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 break-words">
                            {displayTitle}
                          </h2>
                          <FileText className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                        </div>

                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {formatShortTimestamp(item.createdAt)}
                        </p>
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
      {/* READ MODE: THOUGHT DETAIL VIEW (NO TOOLBAR VISIBLE)               */}
      {/* ================================================================= */}
      {view.type === 'detail' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteId(null);
                setView({ type: 'overview' });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Thoughts</span>
            </button>

            <button
              type="button"
              onClick={openNewEditor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Thought</span>
            </button>
          </div>

          {!activeThought ? (
            <div className="p-10 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
              Thought not found.
            </div>
          ) : (
            <article className="space-y-5">
              {/* Thought Header Card */}
              <div className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 break-words">
                      {getThoughtDisplayTitle(activeThought)}
                    </h1>
                    <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{formatShortTimestamp(activeThought.createdAt)}</span>
                      {activeThought.updatedAt > activeThought.createdAt + 1000 && (
                        <>
                          <span aria-hidden="true" className="mx-1.5">
                            ·
                          </span>
                          <span>
                            Edited {formatShortTimestamp(activeThought.updatedAt)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditThought(activeThought)}
                      aria-label="Edit thought"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteId(
                          confirmDeleteId === activeThought.id
                            ? null
                            : activeThought.id
                        )
                      }
                      aria-label="Delete thought"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {confirmDeleteId === activeThought.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60">
                    <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                      Permanently delete this thought?
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDeleteThought(activeThought)}
                        className="px-3 py-1 rounded-md text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 transition-colors"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-3 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Paper / Document Box (Read Mode — NO Toolbar Visible) */}
              {richHtmlToPlainText(activeThought.content).length > 0 && (
                <div className="rounded-xl bg-white dark:bg-[#161B26] border border-slate-200/90 dark:border-slate-700/80 shadow-sm dark:shadow-none px-6 py-6 sm:px-9 sm:py-8">
                  <RichTextDocument content={activeThought.content} />
                </div>
              )}

              {/* Optional Attached Image */}
              {activeThought.imageUrl && (
                <div className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Attached Image
                  </h2>
                  <div className="max-w-md rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]">
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxImage({
                          url: activeThought.imageUrl!,
                          name:
                            activeThought.imageName ||
                            getThoughtDisplayTitle(activeThought),
                        })
                      }
                      className="block w-full aspect-[4/3] bg-slate-100 dark:bg-slate-900 overflow-hidden"
                    >
                      <img
                        src={activeThought.imageUrl}
                        alt={
                          activeThought.imageName ||
                          getThoughtDisplayTitle(activeThought)
                        }
                        className="w-full h-full object-cover hover:scale-[1.02] transition-transform"
                      />
                    </button>
                    <div className="px-3 py-2.5 flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800">
                      <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {activeThought.imageName || 'Attached image'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadImageAsset(
                            activeThought.imageUrl!,
                            activeThought.imageName ||
                              getThoughtDisplayTitle(activeThought)
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </article>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* EDIT MODE: WORD-STYLE RICH-TEXT TOOLBAR + THOUGHT EDITOR          */}
      {/* ================================================================= */}
      {view.type === 'editor' && (
        <form
          onSubmit={handleSave}
          className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  cleanupDraftImage();
                  setNewImageFile(null);
                  if (view.thoughtId) {
                    setView({ type: 'detail', thoughtId: view.thoughtId });
                  } else {
                    setView({ type: 'overview' });
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{view.thoughtId ? 'Back to Thought' : 'Thoughts'}</span>
              </button>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {view.thoughtId ? 'Edit Thought' : 'New Thought'}
              </h2>
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="thought-title-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Title
            </label>
            <input
              id="thought-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              placeholder="Enter thought title..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Content
            </span>
            <RichTextEditor
              editorKey={editorSessionKey}
              initialContent={editorInitialHtml}
              placeholder="Write your thought, idea, or formatted notes..."
              ariaLabel="Thought content editor"
              onChange={setContentHtml}
            />
          </div>

          <div className="space-y-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors">
              <ImagePlus className="w-4 h-4" />
              <span>Attach Image (optional)</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleSelectImage}
                className="hidden"
              />
            </label>

            {(newImageFile || existingImage) && (
              <div className="w-64 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0D12]">
                <div className="relative aspect-[4/3] bg-slate-100 dark:bg-slate-900">
                  <img
                    src={newImageFile ? newImageFile.previewUrl : existingImage?.url}
                    alt={imageNameDraft || 'Thought attachment'}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      cleanupDraftImage();
                      setNewImageFile(null);
                      setExistingImage(null);
                      setImageNameDraft('');
                    }}
                    aria-label="Remove attached image"
                    className="absolute top-1.5 right-1.5 p-1 rounded-full bg-slate-950/75 text-white hover:bg-rose-600 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="p-2 border-t border-slate-200/80 dark:border-slate-800">
                  <input
                    type="text"
                    value={imageNameDraft}
                    onChange={(e) => setImageNameDraft(e.target.value)}
                    placeholder="Image download name..."
                    aria-label="Attached image download name"
                    className="w-full px-2.5 py-1.5 rounded-md text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-slate-400"
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                cleanupDraftImage();
                setNewImageFile(null);
                if (view.thoughtId) {
                  setView({ type: 'detail', thoughtId: view.thoughtId });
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
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-60 transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* IMAGE LIGHTBOX                                                    */}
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
                void downloadImageAsset(lightboxImage.url, lightboxImage.name);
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
            alt={lightboxImage.name || 'Thought image'}
            className="max-w-full max-h-[88vh] rounded-lg shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
