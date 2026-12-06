import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardCheck,
  FileUp,
  GripVertical,
  HelpCircle,
  Pencil,
  Plus,
  Settings,
} from 'lucide-react';
import type { QuestionItem } from '../types/vault';
import {
  parseMarkdownQuestions,
  readMarkdownFile,
  type ParsedQuestionDraft,
} from '../services/markdownImport';
import { MarkdownImportModal } from './MarkdownImportModal';
import { QuestionEditorModal } from './QuestionEditorModal';

interface QuestionsSectionProps {
  questions: QuestionItem[];
  onSaveQuestions: (next: QuestionItem[], immediate?: boolean) => void;
  focusedQuestionId?: string | null;
}

type QuestionsSubPage = 'workspace' | 'editor';

export const QuestionsSection: React.FC<QuestionsSectionProps> = ({
  questions,
  onSaveQuestions,
  focusedQuestionId,
}) => {
  const [subPage, setSubPage] = useState<QuestionsSubPage>('workspace');
  const [workspaceQuestionId, setWorkspaceQuestionId] = useState<string | null>(
    null
  );
  const [editorModalQuestionId, setEditorModalQuestionId] = useState<
    string | null
  >(null);

  // Editor creation & markdown import state
  const [creatingQuestion, setCreatingQuestion] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    items: ParsedQuestionDraft[];
  } | null>(null);

  // HTML5 drag-and-drop state (used in Workspace list and Editor grid)
  const [draggedQuestionId, setDraggedQuestionId] = useState<string | null>(
    null
  );
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);

  useEffect(() => {
    if (focusedQuestionId) {
      const exists = questions.some((q) => q.id === focusedQuestionId);
      if (exists) {
        setSubPage('workspace');
        setWorkspaceQuestionId(focusedQuestionId);
      }
    }
  }, [focusedQuestionId, questions]);

  useEffect(() => {
    if (
      workspaceQuestionId &&
      !questions.some((q) => q.id === workspaceQuestionId)
    ) {
      setWorkspaceQuestionId(null);
    }
  }, [questions, workspaceQuestionId]);

  useEffect(() => {
    if (
      editorModalQuestionId &&
      !questions.some((q) => q.id === editorModalQuestionId)
    ) {
      setEditorModalQuestionId(null);
    }
  }, [questions, editorModalQuestionId]);

  const activeWorkspaceQuestion = useMemo(
    () => questions.find((q) => q.id === workspaceQuestionId) ?? null,
    [questions, workspaceQuestionId]
  );

  const activeEditorQuestion = useMemo(
    () => questions.find((q) => q.id === editorModalQuestionId) ?? null,
    [questions, editorModalQuestionId]
  );

  const handleCreateQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const now = Date.now();
    const item: QuestionItem = {
      id: `q_${crypto.randomUUID()}`,
      title,
      answered: false,
      showAnswer: true,
      showDescription: true,
      answer: '',
      description: '',
      createdAt: now,
      updatedAt: now,
    };
    onSaveQuestions([item, ...questions], true);
    setNewTitle('');
    setCreatingQuestion(false);
    setEditorModalQuestionId(item.id);
  };

  const updateQuestion = (
    id: string,
    patch: Partial<QuestionItem>,
    immediate: boolean
  ) => {
    const next = questions.map((q) =>
      q.id === id ? { ...q, ...patch, updatedAt: Date.now() } : q
    );
    onSaveQuestions(next, immediate);
  };

  const handleDeleteQuestion = (id: string) => {
    const next = questions.filter((q) => q.id !== id);
    onSaveQuestions(next, true);
  };

  const handleMarkdownFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await readMarkdownFile(file);
      const parsed = parseMarkdownQuestions(text);
      setImportPreview({
        fileName: file.name,
        items: parsed,
      });
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Could not read Markdown file.'
      );
    } finally {
      input.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!importPreview) return;
    const selectedItems = importPreview.items.filter((item) => item.selected);
    if (selectedItems.length === 0) return;

    const now = Date.now();
    const createdQuestions: QuestionItem[] = selectedItems.map((draft, idx) => ({
      id: `q_${crypto.randomUUID()}`,
      title: draft.title,
      answered: false,
      showAnswer: true,
      showDescription: true,
      answer: '',
      description: draft.description,
      createdAt: now + idx,
      updatedAt: now + idx,
    }));

    onSaveQuestions([...createdQuestions, ...questions], true);
    setImportPreview(null);
  };

  // Drag-and-drop handlers
  const handleDragStart = (e: React.DragEvent, questionId: string) => {
    setDraggedQuestionId(questionId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', questionId);
  };

  const handleDragOver = (
    e: React.DragEvent,
    targetId: string,
    axis: 'vertical' | 'horizontal' = 'vertical'
  ) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!draggedQuestionId || draggedQuestionId === targetId) {
      if (dropTarget) setDropTarget(null);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position =
      axis === 'vertical'
        ? e.clientY < rect.top + rect.height / 2
          ? 'above'
          : 'below'
        : e.clientX < rect.left + rect.width / 2
          ? 'above'
          : 'below';

    if (
      dropTarget?.id !== targetId ||
      dropTarget?.position !== position
    ) {
      setDropTarget({ id: targetId, position });
    }
  };

  const handleDrop = (
    e: React.DragEvent,
    targetId: string,
    axis: 'vertical' | 'horizontal' = 'vertical'
  ) => {
    e.preventDefault();
    const sourceId = draggedQuestionId || e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === targetId) {
      setDraggedQuestionId(null);
      setDropTarget(null);
      return;
    }

    const fromIndex = questions.findIndex((q) => q.id === sourceId);
    const targetIndex = questions.findIndex((q) => q.id === targetId);
    if (fromIndex === -1 || targetIndex === -1) {
      setDraggedQuestionId(null);
      setDropTarget(null);
      return;
    }

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position =
      axis === 'vertical'
        ? e.clientY < rect.top + rect.height / 2
          ? 'above'
          : 'below'
        : e.clientX < rect.left + rect.width / 2
          ? 'above'
          : 'below';

    const updated = [...questions];
    const [moved] = updated.splice(fromIndex, 1);
    const adjustedTargetIndex = updated.findIndex((q) => q.id === targetId);
    const insertAt =
      position === 'above' ? adjustedTargetIndex : adjustedTargetIndex + 1;
    updated.splice(insertAt, 0, moved);

    onSaveQuestions(updated, true);
    setDraggedQuestionId(null);
    setDropTarget(null);
  };

  const handleDragEnd = () => {
    setDraggedQuestionId(null);
    setDropTarget(null);
  };

  const answeredCount = questions.filter((q) => q.answered).length;

  return (
    <div className="space-y-6">
      {/* Top Header + Workspace / Editor Sub-Navigation Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Questions
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {subPage === 'workspace'
              ? 'Focus on researching, answering, and ordering your questions.'
              : 'Add, edit, configure, reorder, and delete your questions.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Questions sub-pages"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'workspace'}
            onClick={() => setSubPage('workspace')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              subPage === 'workspace'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardCheck className="w-4 h-4" />
            <span>Workspace</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'editor'}
            onClick={() => setSubPage('editor')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              subPage === 'editor'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>Editor</span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SUB-PAGE 1: WORKSPACE (The Daily Driver)                              */}
      {/* ===================================================================== */}
      {subPage === 'workspace' && (
        <>
          {questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <HelpCircle className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No questions available yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Switch to the Editor tab to add or import your first question.
              </p>
              <button
                type="button"
                onClick={() => setSubPage('editor')}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
              >
                <Settings className="w-4 h-4" />
                <span>Go to Editor</span>
              </button>
            </div>
          ) : activeWorkspaceQuestion ? (
            /* Focused View of a Single Question */
            <div className="bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setWorkspaceQuestionId(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Questions</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateQuestion(
                      activeWorkspaceQuestion.id,
                      { answered: !activeWorkspaceQuestion.answered },
                      true
                    )
                  }
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    activeWorkspaceQuestion.answered
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {activeWorkspaceQuestion.answered ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <Circle className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {activeWorkspaceQuestion.answered
                      ? 'Answered'
                      : 'Unanswered'}
                  </span>
                </button>
              </div>

              <h2 className="text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100 break-words">
                {activeWorkspaceQuestion.title}
              </h2>

              {/* Yellow Description Box (first) */}
              {activeWorkspaceQuestion.showDescription && (
                <div className="rounded-xl p-4 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/90 dark:border-amber-800/60 space-y-2">
                  <label
                    htmlFor={`workspace-desc-${activeWorkspaceQuestion.id}`}
                    className="block text-xs font-semibold tracking-wide text-amber-800 dark:text-amber-300"
                  >
                    Description / Explanation
                  </label>
                  <textarea
                    id={`workspace-desc-${activeWorkspaceQuestion.id}`}
                    value={activeWorkspaceQuestion.description}
                    onChange={(e) =>
                      updateQuestion(
                        activeWorkspaceQuestion.id,
                        { description: e.target.value },
                        false
                      )
                    }
                    onBlur={() =>
                      updateQuestion(activeWorkspaceQuestion.id, {}, true)
                    }
                    rows={3}
                    placeholder="Add background context, links, or explanation..."
                    className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white/90 dark:bg-[#0B0D12]/85 border border-amber-200 dark:border-amber-900/60 text-slate-900 dark:text-slate-100 placeholder:text-amber-700/40 dark:placeholder:text-amber-300/35 focus:outline-none focus:border-amber-500 resize-y"
                  />
                </div>
              )}

              {/* Green Answer Box (second) */}
              {activeWorkspaceQuestion.showAnswer && (
                <div className="rounded-xl p-4 bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-800/60 space-y-2">
                  <label
                    htmlFor={`workspace-answer-${activeWorkspaceQuestion.id}`}
                    className="block text-xs font-semibold tracking-wide text-emerald-800 dark:text-emerald-300"
                  >
                    My Answer
                  </label>
                  <textarea
                    id={`workspace-answer-${activeWorkspaceQuestion.id}`}
                    value={activeWorkspaceQuestion.answer}
                    onChange={(e) =>
                      updateQuestion(
                        activeWorkspaceQuestion.id,
                        { answer: e.target.value },
                        false
                      )
                    }
                    onBlur={() =>
                      updateQuestion(activeWorkspaceQuestion.id, {}, true)
                    }
                    rows={5}
                    placeholder="Write your answer or findings here..."
                    className="w-full px-3.5 py-2.5 rounded-lg text-sm bg-white/90 dark:bg-[#0B0D12]/85 border border-emerald-200 dark:border-emerald-900/60 text-slate-900 dark:text-slate-100 placeholder:text-emerald-700/40 dark:placeholder:text-emerald-300/35 focus:outline-none focus:border-emerald-500 resize-y"
                  />
                </div>
              )}

              {!activeWorkspaceQuestion.showAnswer &&
                !activeWorkspaceQuestion.showDescription && (
                  <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Answer and Description boxes are hidden for this question.
                  </p>
                )}
            </div>
          ) : (
            /* Clean Draggable List of Questions */
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <span>
                  {answeredCount} of {questions.length} answered
                </span>
                {questions.length > 1 && <span>Drag questions to reorder</span>}
              </div>

              <div className="space-y-2.5">
                {questions.map((q) => {
                  const isDragging = draggedQuestionId === q.id;
                  const showDropAbove =
                    dropTarget?.id === q.id && dropTarget.position === 'above';
                  const showDropBelow =
                    dropTarget?.id === q.id && dropTarget.position === 'below';

                  return (
                    <div
                      key={q.id}
                      draggable
                      onDragStart={(e) => handleDragStart(e, q.id)}
                      onDragOver={(e) => handleDragOver(e, q.id, 'vertical')}
                      onDrop={(e) => handleDrop(e, q.id, 'vertical')}
                      onDragEnd={handleDragEnd}
                      onClick={() => setWorkspaceQuestionId(q.id)}
                      className={`rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 p-4 shadow-xs transition-colors flex items-center justify-between gap-3 cursor-pointer group ${
                        isDragging ? 'opacity-45' : ''
                      } ${
                        showDropAbove
                          ? 'border-t-2 border-t-slate-900 dark:border-t-slate-100'
                          : ''
                      } ${
                        showDropBelow
                          ? 'border-b-2 border-b-slate-900 dark:border-b-slate-100'
                          : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <span
                          aria-hidden="true"
                          title="Drag to reorder"
                          onClick={(e) => e.stopPropagation()}
                          className="text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateQuestion(
                              q.id,
                              { answered: !q.answered },
                              true
                            );
                          }}
                          aria-label={
                            q.answered
                              ? `Mark "${q.title}" as unanswered`
                              : `Mark "${q.title}" as answered`
                          }
                          className={`shrink-0 transition-colors ${
                            q.answered
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                          }`}
                        >
                          {q.answered ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm sm:text-base font-medium truncate ${
                              q.answered
                                ? 'text-slate-500 dark:text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {q.title}
                          </p>
                          {(q.answer.trim() || q.description.trim()) && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {q.answer.trim() || q.description.trim()}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-medium border ${
                            q.answered
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                              : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {q.answered ? 'Answered' : 'Unanswered'}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* SUB-PAGE 2: EDITOR (Management)                                       */}
      {/* ===================================================================== */}
      {subPage === 'editor' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 tabular-nums">
              {questions.length}{' '}
              {questions.length === 1 ? 'Question' : 'Questions'} · Drag or
              click any card to edit
            </p>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                id="questions-md-file-input"
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                onChange={(e) => void handleMarkdownFileChange(e)}
                className="sr-only"
              />
              <label
                htmlFor="questions-md-file-input"
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileUp className="w-4 h-4" />
                <span>Import .md</span>
              </label>

              <button
                type="button"
                onClick={() => setCreatingQuestion(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Question</span>
              </button>
            </div>
          </div>

          {importError && (
            <div className="px-4 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{importError}</span>
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {creatingQuestion && (
            <form
              onSubmit={handleCreateQuestion}
              className="flex flex-wrap items-center gap-2 p-4 rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-xs"
            >
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                autoFocus
                placeholder="Write a question to investigate..."
                className="flex-1 min-w-[220px] px-3.5 py-2 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingQuestion(false);
                    setNewTitle('');
                  }}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {questions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <HelpCircle className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No questions stored yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Add a question manually or import questions from a Markdown file.
              </p>
              <button
                type="button"
                onClick={() => setCreatingQuestion(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add Question</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {questions.map((q) => {
                const isDragging = draggedQuestionId === q.id;
                const showDropBefore =
                  dropTarget?.id === q.id && dropTarget.position === 'above';
                const showDropAfter =
                  dropTarget?.id === q.id && dropTarget.position === 'below';

                return (
                  <div
                    key={q.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, q.id)}
                    onDragOver={(e) => handleDragOver(e, q.id, 'horizontal')}
                    onDrop={(e) => handleDrop(e, q.id, 'horizontal')}
                    onDragEnd={handleDragEnd}
                    onClick={() => setEditorModalQuestionId(q.id)}
                    className={`rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 p-5 shadow-xs transition-colors flex flex-col justify-between gap-4 cursor-pointer group ${
                      isDragging ? 'opacity-45' : ''
                    } ${
                      showDropBefore
                        ? 'ring-2 ring-slate-900/40 dark:ring-slate-100/40'
                        : ''
                    } ${
                      showDropAfter
                        ? 'ring-2 ring-slate-900/40 dark:ring-slate-100/40'
                        : ''
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            aria-hidden="true"
                            title="Drag to reorder"
                            onClick={(e) => e.stopPropagation()}
                            className="mt-0.5 text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                          >
                            <GripVertical className="w-4 h-4" />
                          </span>
                          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 break-words">
                            {q.title}
                          </h3>
                        </div>

                        <span className="p-1.5 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:bg-slate-100 dark:group-hover:bg-slate-800 shrink-0 transition-colors">
                          <Pencil className="w-3.5 h-3.5" />
                        </span>
                      </div>

                      {q.description.trim() && (
                        <p className="text-xs text-amber-800/90 dark:text-amber-300/80 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/70 dark:border-amber-800/40 rounded-lg px-2.5 py-1.5 line-clamp-2">
                          {q.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          q.answered
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {q.answered ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Circle className="w-3.5 h-3.5" />
                        )}
                        <span>{q.answered ? 'Answered' : 'Unanswered'}</span>
                      </span>

                      <span className="text-slate-400 dark:text-slate-500">
                        {q.answer.trim() ? 'Has answer' : 'No answer yet'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Editor Modal */}
      <QuestionEditorModal
        question={activeEditorQuestion}
        onClose={() => setEditorModalQuestionId(null)}
        onUpdateQuestion={updateQuestion}
        onDeleteQuestion={handleDeleteQuestion}
      />

      {/* Markdown Import Preview Modal */}
      <MarkdownImportModal
        mode="questions"
        isOpen={Boolean(importPreview)}
        fileName={importPreview?.fileName ?? ''}
        questions={importPreview?.items ?? []}
        onToggleQuestion={(itemId) =>
          setImportPreview((prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.map((item) =>
                    item.id === itemId
                      ? { ...item, selected: !item.selected }
                      : item
                  ),
                }
              : null
          )
        }
        onToggleAll={(selected) =>
          setImportPreview((prev) =>
            prev
              ? {
                  ...prev,
                  items: prev.items.map((item) => ({ ...item, selected })),
                }
              : null
          )
        }
        onConfirm={handleConfirmImport}
        onClose={() => setImportPreview(null)}
      />
    </div>
  );
};
