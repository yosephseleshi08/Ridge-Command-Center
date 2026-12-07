import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  HelpCircle,
  Upload,
  X,
} from 'lucide-react';
import type {
  ParsedChecklistDraft,
  ParsedQuestionDraft,
} from '../services/markdownImport';

interface ChecklistPreviewProps {
  mode: 'checklist';
  isOpen: boolean;
  fileName: string;
  checklists: ParsedChecklistDraft[];
  onChangeChecklistTitle: (checklistId: string, title: string) => void;
  onToggleChecklist: (checklistId: string) => void;
  onToggleTask: (checklistId: string, taskId: string) => void;
  onToggleAll: (selected: boolean) => void;
  onConfirm: () => void;
  onClose: () => void;
}

interface QuestionsPreviewProps {
  mode: 'questions';
  isOpen: boolean;
  fileName: string;
  questions: ParsedQuestionDraft[];
  onToggleQuestion: (id: string) => void;
  onToggleCategory?: (category: string) => void;
  onToggleAll: (selected: boolean) => void;
  onConfirm: () => void;
  onClose: () => void;
}

type MarkdownImportModalProps = ChecklistPreviewProps | QuestionsPreviewProps;

export const MarkdownImportModal: React.FC<MarkdownImportModalProps> = (
  props
) => {
  const { isOpen, onClose } = props;
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (isOpen) {
      setCollapsedIds({});
    }
  }, [isOpen, props.fileName]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isChecklist = props.mode === 'checklist';

  const totalCount = isChecklist
    ? props.checklists.length
    : props.questions.length;

  const selectedChecklistItems = isChecklist
    ? props.checklists.filter(
        (c) =>
          c.selected &&
          c.title.trim().length > 0 &&
          c.tasks.some((t) => t.selected)
      )
    : [];

  const selectedCount = isChecklist
    ? selectedChecklistItems.length
    : props.questions.filter((q) => q.selected).length;

  const selectedTasksTotal = isChecklist
    ? selectedChecklistItems.reduce(
        (sum, c) => sum + c.tasks.filter((t) => t.selected).length,
        0
      )
    : 0;

  const allSelected = isChecklist
    ? props.checklists.length > 0 &&
      props.checklists.every((c) => c.selected)
    : props.questions.length > 0 &&
      props.questions.every((q) => q.selected);

  const canConfirm = selectedCount > 0;

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Group questions by phase/category if any questions carry a category
  const questionGroups: Array<{
    key: string;
    label: string;
    items: ParsedQuestionDraft[];
  }> = [];
  const hasQuestionCategories =
    !isChecklist && props.questions.some((q) => Boolean(q.category));

  if (!isChecklist && hasQuestionCategories) {
    const groupMap = new Map<string, ParsedQuestionDraft[]>();
    for (const item of props.questions) {
      const catKey = item.category?.trim() || 'General';
      const bucket = groupMap.get(catKey);
      if (bucket) {
        bucket.push(item);
      } else {
        groupMap.set(catKey, [item]);
      }
    }
    for (const [label, items] of groupMap.entries()) {
      questionGroups.push({ key: `cat:${label}`, label, items });
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="md-import-preview-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              {isChecklist ? (
                <CheckSquare className="w-4 h-4" />
              ) : (
                <HelpCircle className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="md-import-preview-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                {isChecklist
                  ? 'Preview Markdown Checklists Import'
                  : 'Preview Markdown Questions Import'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
                <FileText className="w-3 h-3 shrink-0" />
                <span className="truncate">{props.fileName}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close import preview"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {totalCount === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]/60 p-8 text-center space-y-2">
              <Upload className="w-8 h-8 mx-auto text-slate-400 dark:text-slate-500" />
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {isChecklist
                  ? 'No Markdown list items found'
                  : 'No questions or phases found'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {isChecklist
                  ? 'Make sure your .md file uses list syntax such as "- [ ] Item", "- Item", "* Item", or "1. Item". Headers (# / ## / ###) split sections into separate checklists.'
                  : 'Make sure your .md file uses Phase/Category headings with list items underneath, headers (# Question) with text below, or bullet points ending with a question mark (?).'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400 tabular-nums">
                  {isChecklist
                    ? `${selectedCount} of ${totalCount} ${
                        totalCount === 1 ? 'checklist' : 'checklists'
                      } (${selectedTasksTotal} tasks) selected`
                    : `${selectedCount} of ${totalCount} ${
                        totalCount === 1 ? 'question' : 'questions'
                      }${
                        hasQuestionCategories
                          ? ` across ${questionGroups.length} ${
                              questionGroups.length === 1
                                ? 'category'
                                : 'categories'
                            }`
                          : ''
                      } selected`}
                </span>
                <button
                  type="button"
                  onClick={() => props.onToggleAll(!allSelected)}
                  className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:underline underline-offset-2"
                >
                  {allSelected ? 'Deselect All' : 'Select All'}
                </button>
              </div>

              {isChecklist ? (
                <div className="space-y-3">
                  {props.checklists.map((draft) => {
                    const selectedInList = draft.tasks.filter(
                      (t) => t.selected
                    ).length;
                    const isCollapsed = Boolean(collapsedIds[draft.id]);

                    return (
                      <div
                        key={draft.id}
                        className={`rounded-xl border transition-colors overflow-hidden ${
                          draft.selected
                            ? 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0D12]/50'
                            : 'border-slate-200/60 dark:border-slate-800/50 bg-slate-50/25 dark:bg-[#0B0D12]/25 opacity-60'
                        }`}
                      >
                        <div className="px-3.5 py-3 flex items-center gap-2.5 bg-white dark:bg-[#131720] border-b border-slate-100 dark:border-slate-800/80">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={draft.selected}
                            aria-label={`Include checklist ${draft.title}`}
                            onClick={() => props.onToggleChecklist(draft.id)}
                            className={`w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              draft.selected
                                ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                : 'bg-white dark:bg-[#131720] border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {draft.selected && (
                              <Check className="w-3 h-3 stroke-[2.5]" />
                            )}
                          </button>

                          <input
                            type="text"
                            value={draft.title}
                            onChange={(e) =>
                              props.onChangeChecklistTitle(
                                draft.id,
                                e.target.value
                              )
                            }
                            aria-label="Checklist title"
                            className="flex-1 min-w-0 px-2.5 py-1 rounded-md text-sm font-semibold bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                          />

                          <button
                            type="button"
                            onClick={() => toggleCollapse(draft.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 tabular-nums"
                          >
                            <span>
                              {selectedInList}/{draft.tasks.length}
                            </span>
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {!isCollapsed && (
                          <ul className="divide-y divide-slate-100 dark:divide-slate-800/60">
                            {draft.tasks.map((task) => (
                              <li
                                key={task.id}
                                onClick={() =>
                                  props.onToggleTask(draft.id, task.id)
                                }
                                className="px-3.5 py-2 flex items-center gap-3 cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors"
                              >
                                <button
                                  type="button"
                                  role="checkbox"
                                  aria-checked={task.selected}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    props.onToggleTask(draft.id, task.id);
                                  }}
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                    task.selected
                                      ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                      : 'bg-white dark:bg-[#131720] border-slate-300 dark:border-slate-700'
                                  }`}
                                >
                                  {task.selected && (
                                    <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                                  )}
                                </button>

                                <span
                                  className={`text-xs sm:text-sm flex-1 break-words ${
                                    task.selected
                                      ? 'text-slate-800 dark:text-slate-200'
                                      : 'text-slate-400 dark:text-slate-500 line-through'
                                  }`}
                                >
                                  {task.title}
                                </span>

                                {task.completed && (
                                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 shrink-0">
                                    Checked
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : hasQuestionCategories ? (
                <div className="space-y-3">
                  {questionGroups.map((group) => {
                    const selectedInGroup = group.items.filter(
                      (q) => q.selected
                    ).length;
                    const groupAllSelected =
                      selectedInGroup === group.items.length;
                    const isCollapsed = Boolean(collapsedIds[group.key]);

                    return (
                      <div
                        key={group.key}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0B0D12]/50 overflow-hidden"
                      >
                        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 bg-white dark:bg-[#131720] border-b border-slate-100 dark:border-slate-800/80">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {props.onToggleCategory && (
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={groupAllSelected}
                                aria-label={`Toggle category ${group.label}`}
                                onClick={() =>
                                  props.onToggleCategory?.(group.label)
                                }
                                className={`w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                  groupAllSelected
                                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                    : selectedInGroup > 0
                                      ? 'bg-slate-600 dark:bg-slate-400 border-slate-600 dark:border-slate-400 text-white dark:text-slate-900'
                                      : 'bg-white dark:bg-[#131720] border-slate-300 dark:border-slate-700'
                                }`}
                              >
                                {selectedInGroup > 0 && (
                                  <Check className="w-3 h-3 stroke-[2.5]" />
                                )}
                              </button>
                            )}
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {group.label}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleCollapse(group.key)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 tabular-nums"
                          >
                            <span>
                              {selectedInGroup}/{group.items.length}
                            </span>
                            {isCollapsed ? (
                              <ChevronRight className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>

                        {!isCollapsed && (
                          <div className="p-2.5 space-y-2">
                            {group.items.map((item) => (
                              <div
                                key={item.id}
                                onClick={() => props.onToggleQuestion(item.id)}
                                className={`rounded-lg border p-3 cursor-pointer transition-colors space-y-2 ${
                                  item.selected
                                    ? 'bg-white dark:bg-[#131720] border-slate-200 dark:border-slate-800'
                                    : 'bg-white/40 dark:bg-[#131720]/40 border-slate-200/60 dark:border-slate-800/50 opacity-55'
                                }`}
                              >
                                <div className="flex items-start gap-2.5 min-w-0">
                                  <button
                                    type="button"
                                    role="checkbox"
                                    aria-checked={item.selected}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      props.onToggleQuestion(item.id);
                                    }}
                                    className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                      item.selected
                                        ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                        : 'bg-white dark:bg-[#131720] border-slate-300 dark:border-slate-700'
                                    }`}
                                  >
                                    {item.selected && (
                                      <Check className="w-2.5 h-2.5 stroke-[2.5]" />
                                    )}
                                  </button>
                                  <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                                    {item.title}
                                  </p>
                                </div>

                                {item.description && (
                                  <div className="ml-6.5 rounded-lg p-2 bg-amber-50/85 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-800/60">
                                    <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-0.5">
                                      Description (Yellow Box)
                                    </p>
                                    <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                                      {item.description}
                                    </p>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-3">
                  {props.questions.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => props.onToggleQuestion(item.id)}
                      className={`rounded-xl border p-3.5 cursor-pointer transition-colors space-y-2 ${
                        item.selected
                          ? 'bg-slate-50/70 dark:bg-[#0B0D12]/70 border-slate-200 dark:border-slate-800'
                          : 'bg-slate-50/30 dark:bg-[#0B0D12]/30 border-slate-200/60 dark:border-slate-800/50 opacity-60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            role="checkbox"
                            aria-checked={item.selected}
                            onClick={(e) => {
                              e.stopPropagation();
                              props.onToggleQuestion(item.id);
                            }}
                            className={`mt-0.5 w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                              item.selected
                                ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                                : 'bg-white dark:bg-[#131720] border-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {item.selected && (
                              <Check className="w-3 h-3 stroke-[2.5]" />
                            )}
                          </button>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                            {item.title}
                          </p>
                        </div>

                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                          {item.source === 'header' ? 'Header' : 'Question ?'}
                        </span>
                      </div>

                      {item.description && (
                        <div className="ml-7 rounded-lg p-2.5 bg-amber-50/85 dark:bg-amber-950/25 border border-amber-200/90 dark:border-amber-800/60">
                          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 mb-0.5">
                            Description (Yellow Box)
                          </p>
                          <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                            {item.description}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0B0D12]/60 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={props.onConfirm}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-45 disabled:pointer-events-none transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>
              {isChecklist
                ? `Import ${selectedCount} ${
                    selectedCount === 1 ? 'Checklist' : 'Checklists'
                  }`
                : `Import Questions (${selectedCount})`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
