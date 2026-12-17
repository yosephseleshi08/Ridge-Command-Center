import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  GitBranch,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { PromptItem } from '../types/vault';
import { hexToRgba } from '../services/promptUtils';

type StorageFilter = 'all' | 'flow' | 'standalone';

interface PromptStorageViewProps {
  prompts: PromptItem[];
  highlightedPromptId?: string | null;
  onOpenCreate: () => void;
  onOpenEdit: (prompt: PromptItem) => void;
  onToggleInFlow: (id: string) => void;
  onDeletePrompt: (id: string) => void;
}

export const PromptStorageView: React.FC<PromptStorageViewProps> = ({
  prompts,
  highlightedPromptId,
  onOpenCreate,
  onOpenEdit,
  onToggleInFlow,
  onDeletePrompt,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<StorageFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const flowCount = useMemo(
    () => prompts.filter((p) => p.inFlow).length,
    [prompts]
  );
  const standaloneCount = prompts.length - flowCount;

  const filteredPrompts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return prompts.filter((p) => {
      if (filter === 'flow' && !p.inFlow) return false;
      if (filter === 'standalone' && p.inFlow) return false;
      if (!q) return true;
      return p.title.toLowerCase().includes(q);
    });
  }, [prompts, filter, searchQuery]);

  const handleCopyBody = async (e: React.MouseEvent, item: PromptItem) => {
    e.stopPropagation();
    if (!item.body.trim()) return;
    try {
      await navigator.clipboard.writeText(item.body);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Search, Filter Tabs, New Prompt */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter prompts by title..."
              className="w-full pl-9 pr-8 py-2 rounded-lg text-sm bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear title filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Filter storage prompts"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#131720] border border-slate-200 dark:border-slate-800"
          >
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All ({prompts.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('flow')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === 'flow'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              In Flow ({flowCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('standalone')}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === 'standalone'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Standalone ({standaloneCount})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Prompt</span>
        </button>
      </div>

      {/* Empty States */}
      {prompts.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
          <FileText className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
          <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
            No prompts stored yet
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
            Save standalone prompts here by title, or toggle any prompt into the
            Flow canvas.
          </p>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>New Prompt</span>
          </button>
        </div>
      ) : filteredPrompts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No prompts match your current filter.
        </div>
      ) : (
        /* Title-Only Library Grid */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredPrompts.map((item) => {
            const isHighlighted = highlightedPromptId === item.id;
            const isDeleting = confirmDeleteId === item.id;
            const isCopied = copiedId === item.id;

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenEdit(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenEdit(item);
                  }
                }}
                className={`rounded-xl bg-white dark:bg-[#131720] border p-4 shadow-xs transition-colors cursor-pointer group flex flex-col justify-between gap-3 ${
                  isHighlighted
                    ? 'border-indigo-500 dark:border-indigo-400'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                {/* Title Row ONLY (No body preview) */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: item.color,
                        boxShadow: item.inFlow
                          ? `0 0 8px ${hexToRgba(item.color, 0.55)}`
                          : undefined,
                      }}
                    />
                    <h3 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {item.body.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => void handleCopyBody(e, item)}
                        aria-label={`Copy ${item.title}`}
                        title="Copy prompt text"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        {isCopied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(isDeleting ? null : item.id);
                      }}
                      aria-label={`Delete ${item.title}`}
                      title="Delete prompt"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {isDeleting ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60"
                  >
                    <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                      Delete prompt?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeletePrompt(item.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-0.5 rounded text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-0.5 rounded text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  /* In Flow vs Standalone Status + Toggle */
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <span className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <GitBranch className="w-3 h-3 shrink-0" />
                      <span>{item.inFlow ? 'In Flow' : 'Standalone'}</span>
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleInFlow(item.id);
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                        item.inFlow
                          ? 'bg-indigo-500/10 border-indigo-500/35 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/20'
                          : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {item.inFlow ? 'Remove from Flow' : 'Add to Flow'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
