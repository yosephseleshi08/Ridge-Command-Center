import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileArchive, FileText, X } from 'lucide-react';
import type { QuestionItem } from '../types/vault';
import {
  buildQuestionsMarkdown,
  downloadIndividualQuestionsZip,
  downloadMarkdownFile,
  downloadSingleQuestionMarkdown,
  sanitizeFileName,
} from '../services/markdownExport';
import { getTodayLocalDate } from '../services/vaultApi';

export interface QuestionExportInitialScope {
  scope: 'all' | 'phase' | 'single';
  phaseKey?: string;
  questionId?: string;
}

interface QuestionExportModalProps {
  isOpen: boolean;
  questions: QuestionItem[];
  categories: string[];
  hasUncategorized: boolean;
  initialScope?: QuestionExportInitialScope | null;
  onClose: () => void;
}

const UNCATEGORIZED_KEY = '__UNCATEGORIZED__';

export const QuestionExportModal: React.FC<QuestionExportModalProps> = ({
  isOpen,
  questions,
  categories,
  hasUncategorized,
  initialScope,
  onClose,
}) => {
  const phaseOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string; count: number }> =
      categories.map((cat) => ({
        key: cat,
        label: cat,
        count: questions.filter((q) => q.category?.trim() === cat).length,
      }));
    if (hasUncategorized) {
      opts.push({
        key: UNCATEGORIZED_KEY,
        label: 'General',
        count: questions.filter((q) => !q.category?.trim()).length,
      });
    }
    return opts;
  }, [categories, hasUncategorized, questions]);

  const [scope, setScope] = useState<'all' | 'phase' | 'single'>('all');
  const [selectedPhase, setSelectedPhase] = useState<string>('');
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('');
  const [bundleFormat, setBundleFormat] = useState<'single-md' | 'zip-md'>(
    'single-md'
  );
  const [includeDescription, setIncludeDescription] = useState(true);
  const [includeAnswer, setIncludeAnswer] = useState(true);
  const [includeStatus, setIncludeStatus] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (initialScope) {
      setScope(
        initialScope.scope === 'phase' && phaseOptions.length === 0
          ? 'all'
          : initialScope.scope
      );
      if (initialScope.phaseKey) {
        setSelectedPhase(initialScope.phaseKey);
      } else if (phaseOptions.length > 0) {
        setSelectedPhase(phaseOptions[0].key);
      }
      if (initialScope.questionId) {
        setSelectedQuestionId(initialScope.questionId);
      } else if (questions.length > 0) {
        setSelectedQuestionId(questions[0].id);
      }
    } else {
      setScope('all');
      setSelectedPhase(phaseOptions[0]?.key ?? '');
      setSelectedQuestionId(questions[0]?.id ?? '');
    }
    setBundleFormat('single-md');
    setExporting(false);
  }, [isOpen, initialScope, phaseOptions, questions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const targetQuestions = useMemo(() => {
    if (scope === 'all') return questions;
    if (scope === 'phase') {
      if (selectedPhase === UNCATEGORIZED_KEY) {
        return questions.filter((q) => !q.category?.trim());
      }
      return questions.filter((q) => q.category?.trim() === selectedPhase);
    }
    const found = questions.find((q) => q.id === selectedQuestionId);
    return found ? [found] : [];
  }, [scope, selectedPhase, selectedQuestionId, questions]);

  if (!isOpen) return null;

  const activePhaseLabel =
    selectedPhase === UNCATEGORIZED_KEY ? 'General' : selectedPhase;

  const handleExport = async () => {
    if (targetQuestions.length === 0) return;
    setExporting(true);
    const options = {
      includeDescription,
      includeAnswer,
      includeStatus,
    };

    try {
      const dateStr = getTodayLocalDate();

      if (scope === 'single') {
        downloadSingleQuestionMarkdown(targetQuestions[0], options);
      } else if (bundleFormat === 'zip-md') {
        const baseName =
          scope === 'phase'
            ? `questions-${sanitizeFileName(activePhaseLabel, 'phase')}-${dateStr}`
            : `questions-all-${dateStr}`;
        await downloadIndividualQuestionsZip(
          targetQuestions,
          baseName,
          options,
          scope === 'all'
        );
      } else {
        const docTitle =
          scope === 'phase'
            ? activePhaseLabel || 'Questions'
            : 'Questions Export';
        const fileName =
          scope === 'phase'
            ? `questions-${sanitizeFileName(activePhaseLabel, 'phase')}-${dateStr}.md`
            : `questions-all-${dateStr}.md`;
        const md = buildQuestionsMarkdown(
          targetQuestions,
          docTitle,
          options,
          scope === 'all'
        );
        downloadMarkdownFile(md, fileName);
      }
      onClose();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="question-export-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2
            id="question-export-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            Export Questions to Markdown
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Scope Selector */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              What to export
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setScope('all')}
                className={`px-3 py-2.5 rounded-lg text-xs font-medium border text-left transition-colors ${
                  scope === 'all'
                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <div className="font-semibold">All Questions</div>
                <div className="opacity-75 tabular-nums mt-0.5">
                  {questions.length}{' '}
                  {questions.length === 1 ? 'question' : 'questions'}
                </div>
              </button>

              {phaseOptions.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScope('phase')}
                  className={`px-3 py-2.5 rounded-lg text-xs font-medium border text-left transition-colors ${
                    scope === 'phase'
                      ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                      : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="font-semibold">By Phase</div>
                  <div className="opacity-75 tabular-nums mt-0.5">
                    {phaseOptions.length}{' '}
                    {phaseOptions.length === 1 ? 'phase' : 'phases'}
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => setScope('single')}
                className={`px-3 py-2.5 rounded-lg text-xs font-medium border text-left transition-colors ${
                  scope === 'single'
                    ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                    : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-600'
                }`}
              >
                <div className="font-semibold">Single Question</div>
                <div className="opacity-75 mt-0.5">1 .md file</div>
              </button>
            </div>
          </div>

          {/* Phase Dropdown */}
          {scope === 'phase' && phaseOptions.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="export-phase-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Select Phase / Category
              </label>
              <select
                id="export-phase-select"
                value={selectedPhase}
                onChange={(e) => setSelectedPhase(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
              >
                {phaseOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Single Question Dropdown */}
          {scope === 'single' && (
            <div className="space-y-1.5">
              <label
                htmlFor="export-question-select"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                Select Question
              </label>
              <select
                id="export-question-select"
                value={selectedQuestionId}
                onChange={(e) => setSelectedQuestionId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
              >
                {questions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.category?.trim()
                      ? `[${q.category.trim()}] ${q.title}`
                      : q.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* File Format (All / Phase) */}
          {scope !== 'single' && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                File format
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBundleFormat('single-md')}
                  className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors ${
                    bundleFormat === 'single-md'
                      ? 'bg-slate-50 dark:bg-[#0B0D12] border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100'
                      : 'bg-white dark:bg-[#131720] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <FileText className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold">Single .md file</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Combined into one Markdown file
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setBundleFormat('zip-md')}
                  className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors ${
                    bundleFormat === 'zip-md'
                      ? 'bg-slate-50 dark:bg-[#0B0D12] border-slate-900 dark:border-slate-100 text-slate-900 dark:text-slate-100'
                      : 'bg-white dark:bg-[#131720] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <FileArchive className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-semibold">
                      Individual .md files
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      One .md per question in a .zip
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Content Options */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Include in Markdown
            </p>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-200">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeDescription}
                  onChange={(e) => setIncludeDescription(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Description</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeAnswer}
                  onChange={(e) => setIncludeAnswer(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Answer</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStatus}
                  onChange={(e) => setIncludeStatus(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Status</span>
              </label>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]/60 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {targetQuestions.length}{' '}
            {targetQuestions.length === 1 ? 'question' : 'questions'} ready
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={exporting || targetQuestions.length === 0}
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              <span>
                {exporting
                  ? 'Exporting...'
                  : scope !== 'single' && bundleFormat === 'zip-md'
                    ? 'Export .zip'
                    : 'Export .md'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
