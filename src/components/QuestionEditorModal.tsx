import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Eye,
  FileDown,
  Maximize2,
  PenLine,
  Trash2,
  X,
} from 'lucide-react';
import type { QuestionItem } from '../types/vault';
import { downloadSingleQuestionMarkdown } from '../services/markdownExport';
import { MarkdownContent } from './MarkdownContent';

interface QuestionEditorModalProps {
  question: QuestionItem | null;
  existingCategories?: string[];
  disableEscape?: boolean;
  onOpenFullAnswer?: () => void;
  onClose: () => void;
  onUpdateQuestion: (
    id: string,
    patch: Partial<QuestionItem>,
    immediate: boolean
  ) => void;
  onDeleteQuestion: (id: string) => void;
}

export const QuestionEditorModal: React.FC<QuestionEditorModalProps> = ({
  question,
  existingCategories = [],
  disableEscape = false,
  onOpenFullAnswer,
  onClose,
  onUpdateQuestion,
  onDeleteQuestion,
}) => {
  const [draftTitle, setDraftTitle] = useState('');
  const [draftCategory, setDraftCategory] = useState('');
  const [answerMode, setAnswerMode] = useState<'edit' | 'preview'>('edit');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (question) {
      setDraftTitle(question.title);
      setDraftCategory(question.category ?? '');
      setAnswerMode('edit');
      setConfirmDelete(false);
    }
  }, [question?.id]);

  useEffect(() => {
    if (question) {
      setDraftTitle(question.title);
      setDraftCategory(question.category ?? '');
    }
  }, [question?.title, question?.category, question]);

  useEffect(() => {
    if (!question || disableEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [question, disableEscape, onClose]);

  if (!question) return null;

  const commitTitle = () => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setDraftTitle(question.title);
      return;
    }
    if (trimmed !== question.title) {
      onUpdateQuestion(question.id, { title: trimmed }, true);
    }
  };

  const commitCategory = () => {
    const trimmed = draftCategory.trim();
    const current = (question.category ?? '').trim();
    if (trimmed !== current) {
      onUpdateQuestion(
        question.id,
        { category: trimmed || undefined },
        true
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-editor-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          commitTitle();
          commitCategory();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Modal Header: Edit Question Title, Phase/Category & Status */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="editor-question-title"
              id="question-editor-modal-title"
              className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400"
            >
              Edit Question
            </label>

            <div className="flex items-center gap-2">
              {(() => {
                const hasSavedText = question.answer.trim().length > 0;
                const effectiveAnswered = question.answered || hasSavedText;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (!hasSavedText) {
                        onUpdateQuestion(
                          question.id,
                          { answered: !question.answered },
                          true
                        );
                      }
                    }}
                    title={
                      hasSavedText
                        ? 'Marked answered automatically from your answer'
                        : undefined
                    }
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                      effectiveAnswered
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                        : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {effectiveAnswered ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <Circle className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {effectiveAnswered ? 'Answered' : 'Unanswered'}
                    </span>
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => downloadSingleQuestionMarkdown(question)}
                title="Export this question as .md"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Export .md</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  commitTitle();
                  commitCategory();
                  onClose();
                }}
                aria-label="Close question editor"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              id="editor-question-title"
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              onBlur={commitTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitTitle();
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              placeholder="Question title"
              className="flex-1 px-3.5 py-2 rounded-lg text-base font-semibold bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
            {draftTitle.trim() !== question.title &&
              draftTitle.trim().length > 0 && (
                <button
                  type="button"
                  onClick={commitTitle}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Title</span>
                </button>
              )}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="editor-question-category"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0"
            >
              Phase / Category
            </label>
            <input
              id="editor-question-category"
              type="text"
              list="question-categories-list"
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value)}
              onBlur={commitCategory}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitCategory();
                  (e.currentTarget as HTMLInputElement).blur();
                }
              }}
              placeholder="Optional (e.g. Phase 1: Strategy & Positioning)"
              className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
            {existingCategories.length > 0 && (
              <datalist id="question-categories-list">
                {existingCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            )}
          </div>
        </div>

        {/* Modal Body: Box Visibility + Description (first) & Answer (second) */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Visible Boxes Controls */}
          <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Visible Boxes:
            </span>

            <button
              type="button"
              role="switch"
              aria-checked={question.showDescription}
              onClick={() =>
                onUpdateQuestion(
                  question.id,
                  { showDescription: !question.showDescription },
                  true
                )
              }
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
            >
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Description Box
              </span>
              <span
                className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                  question.showDescription
                    ? 'bg-amber-500 justify-end'
                    : 'bg-slate-300 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={question.showAnswer}
              onClick={() =>
                onUpdateQuestion(
                  question.id,
                  { showAnswer: !question.showAnswer },
                  true
                )
              }
              className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
            >
              <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                Answer Box
              </span>
              <span
                className={`w-8 h-4.5 rounded-full p-0.5 transition-colors flex items-center ${
                  question.showAnswer
                    ? 'bg-emerald-600 justify-end'
                    : 'bg-slate-300 dark:bg-slate-700 justify-start'
                }`}
              >
                <span className="w-3.5 h-3.5 rounded-full bg-white shadow-xs" />
              </span>
            </button>
          </div>

          {/* Yellow Description Box */}
          {question.showDescription && (
            <div className="rounded-xl p-3.5 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/90 dark:border-amber-800/60 space-y-1.5">
              <label
                htmlFor={`modal-desc-${question.id}`}
                className="block text-xs font-semibold tracking-wide text-amber-800 dark:text-amber-300"
              >
                Description / Explanation
              </label>
              <textarea
                id={`modal-desc-${question.id}`}
                value={question.description}
                onChange={(e) =>
                  onUpdateQuestion(
                    question.id,
                    { description: e.target.value },
                    false
                  )
                }
                onBlur={() => onUpdateQuestion(question.id, {}, true)}
                rows={4}
                placeholder="Add background context, links, or explanation..."
                className="w-full px-3 py-2 rounded-lg text-sm bg-white/85 dark:bg-[#0B0D12]/80 border border-amber-200 dark:border-amber-900/60 text-slate-900 dark:text-slate-100 placeholder:text-amber-700/40 dark:placeholder:text-amber-300/35 focus:outline-none focus:border-amber-500 resize-y"
              />
            </div>
          )}

          {/* Green Answer Box */}
          {question.showAnswer && (
            <div className="rounded-xl p-3.5 bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-800/60 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`modal-answer-${question.id}`}
                  className="block text-xs font-semibold tracking-wide text-emerald-800 dark:text-emerald-300"
                >
                  My Answer (Markdown / Text)
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Modal answer mode"
                    className="inline-flex items-center p-0.5 rounded-md bg-white/85 dark:bg-[#0B0D12]/80 border border-emerald-200 dark:border-emerald-800/70"
                  >
                    <button
                      type="button"
                      onClick={() => setAnswerMode('edit')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        answerMode === 'edit'
                          ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                          : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                      }`}
                    >
                      <PenLine className="w-3 h-3" />
                      <span>Edit MD</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnswerMode('preview')}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                        answerMode === 'preview'
                          ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                          : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>Preview</span>
                    </button>
                  </div>

                  {onOpenFullAnswer && (
                    <button
                      type="button"
                      onClick={onOpenFullAnswer}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>
                        {question.answer.trim() ? 'Full Box' : 'Add Answer'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {answerMode === 'preview' ? (
                <div className="rounded-lg bg-white/90 dark:bg-[#0B0D12]/85 border border-emerald-200 dark:border-emerald-900/60 p-3 min-h-[108px]">
                  {question.answer.trim() ? (
                    <MarkdownContent content={question.answer} />
                  ) : (
                    <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                      No answer yet.
                    </p>
                  )}
                </div>
              ) : (
                <textarea
                  id={`modal-answer-${question.id}`}
                  value={question.answer}
                  onChange={(e) =>
                    onUpdateQuestion(
                      question.id,
                      { answer: e.target.value },
                      false
                    )
                  }
                  onBlur={() => onUpdateQuestion(question.id, {}, true)}
                  rows={6}
                  placeholder="Write or paste Markdown (.md) or plain text findings here..."
                  className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-white/85 dark:bg-[#0B0D12]/80 border border-emerald-200 dark:border-emerald-900/60 text-slate-900 dark:text-slate-100 placeholder:text-emerald-700/40 dark:placeholder:text-emerald-300/35 focus:outline-none focus:border-emerald-500 resize-y"
                />
              )}
            </div>
          )}
        </div>

        {/* Modal Footer: Delete Question & Done */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Question</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                Permanently delete this question?
              </span>
              <button
                type="button"
                onClick={() => {
                  onDeleteQuestion(question.id);
                  onClose();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 transition-colors"
              >
                Delete Permanently
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              commitTitle();
              commitCategory();
              onClose();
            }}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors ml-auto"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
