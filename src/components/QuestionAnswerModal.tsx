import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Columns2,
  Eye,
  FileCode2,
  Layers,
  Maximize2,
  Minimize2,
  PenLine,
  X,
} from 'lucide-react';
import type { QuestionItem } from '../types/vault';
import { MarkdownContent } from './MarkdownContent';

type AnswerEditorViewMode = 'write' | 'split' | 'preview';

interface QuestionAnswerModalProps {
  question: QuestionItem | null;
  onClose: () => void;
  onSaveAnswer: (
    id: string,
    patch: Partial<QuestionItem>,
    immediate: boolean
  ) => void;
}

export const QuestionAnswerModal: React.FC<QuestionAnswerModalProps> = ({
  question,
  onClose,
  onSaveAnswer,
}) => {
  const [draftAnswer, setDraftAnswer] = useState('');
  const [viewMode, setViewMode] = useState<AnswerEditorViewMode>('write');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!question) return;
    setDraftAnswer(question.answer);
    // If adding a brand new answer, focus straight into the spacious Write box;
    // if viewing/editing an existing answer on wide screens, Split makes MD + preview effortless
    const hasContent = question.answer.trim().length > 0;
    const isWide = typeof window !== 'undefined' && window.innerWidth >= 1024;
    setViewMode(hasContent && isWide ? 'split' : 'write');
  }, [question?.id]);

  useEffect(() => {
    if (question && (viewMode === 'write' || viewMode === 'split')) {
      const id = window.setTimeout(() => {
        textareaRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(id);
    }
  }, [question?.id, viewMode]);

  useEffect(() => {
    if (!question) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const hasAnswer = draftAnswer.trim().length > 0;
        if (
          draftAnswer !== question.answer ||
          (hasAnswer && !question.answered)
        ) {
          onSaveAnswer(
            question.id,
            { answer: draftAnswer, answered: hasAnswer },
            true
          );
        }
        onClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        const hasAnswer = draftAnswer.trim().length > 0;
        onSaveAnswer(
          question.id,
          { answer: draftAnswer, answered: hasAnswer },
          true
        );
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [question, draftAnswer, onSaveAnswer, onClose]);

  if (!question) return null;

  const hasDraftAnswer = draftAnswer.trim().length > 0;
  const effectiveAnswered = question.answered || hasDraftAnswer;

  const commitAndClose = () => {
    if (
      draftAnswer !== question.answer ||
      (hasDraftAnswer && !question.answered)
    ) {
      onSaveAnswer(
        question.id,
        { answer: draftAnswer, answered: hasDraftAnswer },
        true
      );
    }
    onClose();
  };

  const handleTextareaKeyDown = (
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next =
        draftAnswer.slice(0, start) + '  ' + draftAnswer.slice(end);
      setDraftAnswer(next);
      requestAnimationFrame(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      });
    }
  };

  const lineCount = draftAnswer ? draftAnswer.split('\n').length : 0;
  const wordCount = draftAnswer.trim()
    ? draftAnswer.trim().split(/\s+/).length
    : 0;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-5'
      }`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="full-answer-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          commitAndClose();
        }
      }}
    >
      <div
        className={`flex flex-col bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden transition-all ${
          isFullscreen
            ? 'w-full h-full rounded-none'
            : 'w-full max-w-6xl h-[90vh] rounded-xl'
        }`}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            {question.category?.trim() && (
              <p className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                <Layers className="w-3 h-3 shrink-0" />
                <span className="truncate">{question.category.trim()}</span>
              </p>
            )}
            <h2
              id="full-answer-modal-title"
              className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
              title={question.title}
            >
              {question.title}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Write / Split / Preview toggle */}
            <div
              role="group"
              aria-label="Answer editor view mode"
              className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => setViewMode('write')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  viewMode === 'write'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <PenLine className="w-3.5 h-3.5" />
                <span>Edit MD</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  viewMode === 'split'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                <span>Split</span>
              </button>

              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  viewMode === 'preview'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!hasDraftAnswer) {
                  onSaveAnswer(
                    question.id,
                    { answered: !question.answered },
                    true
                  );
                }
              }}
              title={
                hasDraftAnswer
                  ? 'Marked answered automatically from your answer'
                  : undefined
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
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
              <span>{effectiveAnswered ? 'Answered' : 'Unanswered'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              aria-label={
                isFullscreen ? 'Exit fullscreen' : 'Expand fullscreen'
              }
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={commitAndClose}
              aria-label="Close answer box"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Optional Description Reminder Banner */}
        {question.showDescription && question.description.trim() && (
          <div className="px-4 sm:px-6 py-2.5 bg-amber-50/75 dark:bg-amber-950/20 border-b border-amber-200/80 dark:border-amber-800/50 text-xs text-amber-900 dark:text-amber-200 shrink-0 max-h-24 overflow-y-auto">
            <span className="font-semibold mr-1.5">Description:</span>
            <span className="whitespace-pre-wrap">{question.description}</span>
          </div>
        )}

        {/* Editor / Preview Body */}
        <div
          className={`flex-1 min-h-0 grid ${
            viewMode === 'split'
              ? 'grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800'
              : 'grid-cols-1'
          }`}
        >
          {(viewMode === 'write' || viewMode === 'split') && (
            <div className="flex flex-col min-h-0 bg-white dark:bg-[#0B0D12]">
              <div className="px-4 sm:px-5 py-2 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <FileCode2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Markdown &amp; Plain Text Supported</span>
                </span>
                <span className="tabular-nums">
                  {wordCount} {wordCount === 1 ? 'word' : 'words'} · {lineCount}{' '}
                  {lineCount === 1 ? 'line' : 'lines'}
                </span>
              </div>

              <textarea
                ref={textareaRef}
                aria-label="Full answer editor"
                value={draftAnswer}
                onChange={(e) => setDraftAnswer(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                placeholder={`Paste or write your Markdown (.md) or plain text answer here...\n\nExamples:\n## Key Findings\n- **Point 1:** Supporting detail\n- **Point 2:** Next step\n\n> Notes or quotes render cleanly in Preview.`}
                className="flex-1 w-full h-full p-4 sm:p-6 bg-transparent text-sm leading-relaxed font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none"
              />
            </div>
          )}

          {(viewMode === 'preview' || viewMode === 'split') && (
            <div className="flex flex-col min-h-0 bg-emerald-50/35 dark:bg-emerald-950/10 overflow-y-auto">
              <div className="px-4 sm:px-5 py-2 border-b border-emerald-200/60 dark:border-emerald-800/40 text-[11px] font-semibold tracking-wide text-emerald-800 dark:text-emerald-300 shrink-0">
                Rendered Preview
              </div>

              <div className="p-4 sm:p-6 flex-1">
                {draftAnswer.trim() ? (
                  <MarkdownContent content={draftAnswer} />
                ) : (
                  <p className="text-sm text-slate-400 dark:text-slate-500 italic">
                    Nothing written yet. Paste Markdown or plain text to see it
                    formatted here.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Press <kbd className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-[11px] font-mono">Ctrl/⌘ + Enter</kbd> to save &amp; close
          </p>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={commitAndClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Save Answer</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
