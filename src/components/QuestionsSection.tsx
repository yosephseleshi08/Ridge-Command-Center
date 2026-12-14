import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCheck,
  Eye,
  FileCode2,
  FileDown,
  FileUp,
  GripVertical,
  HelpCircle,
  Layers,
  Maximize2,
  PenLine,
  Pencil,
  Plus,
  Settings,
} from 'lucide-react';
import type { QuestionItem } from '../types/vault';
import { downloadSingleQuestionMarkdown } from '../services/markdownExport';
import {
  parseMarkdownQuestions,
  readMarkdownFile,
  type ParsedQuestionDraft,
} from '../services/markdownImport';
import { MarkdownContent } from './MarkdownContent';
import { MarkdownImportModal } from './MarkdownImportModal';
import { QuestionAnswerModal } from './QuestionAnswerModal';
import { QuestionEditorModal } from './QuestionEditorModal';
import {
  QuestionExportModal,
  type QuestionExportInitialScope,
} from './QuestionExportModal';

interface QuestionsSectionProps {
  questions: QuestionItem[];
  onSaveQuestions: (next: QuestionItem[], immediate?: boolean) => void;
  focusedQuestionId?: string | null;
}

type QuestionsSubPage = 'workspace' | 'editor';

const ALL_CATEGORIES = '__ALL__';
const UNCATEGORIZED_KEY = '__UNCATEGORIZED__';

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
  const [answerModalQuestionId, setAnswerModalQuestionId] = useState<
    string | null
  >(null);
  const [answerViewMode, setAnswerViewMode] = useState<'preview' | 'edit'>(
    'preview'
  );
  const [selectedCategory, setSelectedCategory] =
    useState<string>(ALL_CATEGORIES);

  // Editor creation & markdown import state
  const [creatingQuestion, setCreatingQuestion] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    items: ParsedQuestionDraft[];
  } | null>(null);
  const [exportModalScope, setExportModalScope] =
    useState<QuestionExportInitialScope | null>(null);

  // HTML5 drag-and-drop state (used in Workspace list and Editor grid)
  const [draggedQuestionId, setDraggedQuestionId] = useState<string | null>(
    null
  );
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);

  // Scroll restoration when entering/exiting a focused question in Workspace
  const savedScrollYRef = useRef<number | null>(null);
  const lastFocusedQuestionIdRef = useRef<string | null>(null);
  const shouldRestoreScrollRef = useRef(false);
  const questionRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const q of questions) {
      const cat = q.category?.trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        ordered.push(cat);
      }
    }
    return ordered;
  }, [questions]);

  const hasUncategorized = useMemo(
    () =>
      categories.length > 0 && questions.some((q) => !q.category?.trim()),
    [categories.length, questions]
  );

  useEffect(() => {
    if (selectedCategory === ALL_CATEGORIES) return;
    if (selectedCategory === UNCATEGORIZED_KEY) {
      if (!hasUncategorized) setSelectedCategory(ALL_CATEGORIES);
      return;
    }
    if (!categories.includes(selectedCategory)) {
      setSelectedCategory(ALL_CATEGORIES);
    }
  }, [categories, hasUncategorized, selectedCategory]);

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

  useEffect(() => {
    setAnswerViewMode('preview');
  }, [workspaceQuestionId]);

  useEffect(() => {
    if (
      answerModalQuestionId &&
      !questions.some((q) => q.id === answerModalQuestionId)
    ) {
      setAnswerModalQuestionId(null);
    }
  }, [questions, answerModalQuestionId]);

  const activeWorkspaceQuestion = useMemo(
    () => questions.find((q) => q.id === workspaceQuestionId) ?? null,
    [questions, workspaceQuestionId]
  );

  const activeEditorQuestion = useMemo(
    () => questions.find((q) => q.id === editorModalQuestionId) ?? null,
    [questions, editorModalQuestionId]
  );

  const activeAnswerModalQuestion = useMemo(
    () => questions.find((q) => q.id === answerModalQuestionId) ?? null,
    [questions, answerModalQuestionId]
  );

  const filteredQuestions = useMemo(() => {
    if (selectedCategory === ALL_CATEGORIES) return questions;
    if (selectedCategory === UNCATEGORIZED_KEY) {
      return questions.filter((q) => !q.category?.trim());
    }
    return questions.filter((q) => q.category?.trim() === selectedCategory);
  }, [questions, selectedCategory]);

  const groupedQuestions = useMemo(() => {
    if (categories.length === 0) return null;
    if (selectedCategory !== ALL_CATEGORIES) {
      const label =
        selectedCategory === UNCATEGORIZED_KEY ? 'General' : selectedCategory;
      return [{ key: selectedCategory, label, items: filteredQuestions }];
    }

    const groupMap = new Map<string, QuestionItem[]>();
    for (const q of questions) {
      const cat = q.category?.trim() || UNCATEGORIZED_KEY;
      const bucket = groupMap.get(cat);
      if (bucket) {
        bucket.push(q);
      } else {
        groupMap.set(cat, [q]);
      }
    }

    return Array.from(groupMap.entries()).map(([key, items]) => ({
      key,
      label: key === UNCATEGORIZED_KEY ? 'General' : key,
      items,
    }));
  }, [categories.length, filteredQuestions, questions, selectedCategory]);

  const orderedWorkspaceQuestions = useMemo(
    () =>
      groupedQuestions
        ? groupedQuestions.flatMap((g) => g.items)
        : filteredQuestions,
    [groupedQuestions, filteredQuestions]
  );

  const activeWorkspaceIndex = useMemo(
    () =>
      activeWorkspaceQuestion
        ? orderedWorkspaceQuestions.findIndex(
            (q) => q.id === activeWorkspaceQuestion.id
          )
        : -1,
    [orderedWorkspaceQuestions, activeWorkspaceQuestion]
  );

  const prevWorkspaceQuestion =
    activeWorkspaceIndex > 0
      ? orderedWorkspaceQuestions[activeWorkspaceIndex - 1]
      : null;
  const nextWorkspaceQuestion =
    activeWorkspaceIndex >= 0 &&
    activeWorkspaceIndex < orderedWorkspaceQuestions.length - 1
      ? orderedWorkspaceQuestions[activeWorkspaceIndex + 1]
      : null;

  const openWorkspaceQuestion = (id: string) => {
    savedScrollYRef.current = window.scrollY;
    lastFocusedQuestionIdRef.current = id;
    shouldRestoreScrollRef.current = false;
    setWorkspaceQuestionId(id);
  };

  const navigateWorkspaceQuestion = (id: string) => {
    // User stepped to another question directly; returning to list should reveal that question
    savedScrollYRef.current = null;
    lastFocusedQuestionIdRef.current = id;
    shouldRestoreScrollRef.current = false;
    setWorkspaceQuestionId(id);
  };

  const closeWorkspaceQuestion = () => {
    shouldRestoreScrollRef.current = true;
    setWorkspaceQuestionId(null);
  };

  useLayoutEffect(() => {
    if (subPage !== 'workspace') return;

    if (workspaceQuestionId) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }

    if (shouldRestoreScrollRef.current) {
      shouldRestoreScrollRef.current = false;
      if (savedScrollYRef.current !== null) {
        window.scrollTo({
          top: savedScrollYRef.current,
          behavior: 'instant' as ScrollBehavior,
        });
        savedScrollYRef.current = null;
      } else if (lastFocusedQuestionIdRef.current) {
        const rowEl = questionRowRefs.current[lastFocusedQuestionIdRef.current];
        rowEl?.scrollIntoView({
          block: 'center',
          behavior: 'instant' as ScrollBehavior,
        });
      }
    }
  }, [workspaceQuestionId, subPage]);

  const handleCreateQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    const now = Date.now();
    const defaultCategory =
      selectedCategory !== ALL_CATEGORIES &&
      selectedCategory !== UNCATEGORIZED_KEY
        ? selectedCategory
        : undefined;
    const item: QuestionItem = {
      id: `q_${crypto.randomUUID()}`,
      title,
      category: defaultCategory,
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
    const next = questions.map((q) => {
      if (q.id !== id) return q;
      const merged: QuestionItem = {
        ...q,
        ...patch,
        updatedAt: Date.now(),
      };
      if (patch.answer !== undefined && patch.answered === undefined) {
        merged.answered = patch.answer.trim().length > 0;
      }
      return merged;
    });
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
      category: draft.category?.trim() || undefined,
      answered: false,
      showAnswer: true,
      showDescription: true,
      answer: '',
      description: draft.description,
      createdAt: now + idx,
      updatedAt: now + idx,
    }));

    onSaveQuestions([...createdQuestions, ...questions], true);
    setSelectedCategory(ALL_CATEGORIES);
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
    const targetQuestion = questions.find((q) => q.id === targetId);
    if (fromIndex === -1 || !targetQuestion) {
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
    const [rawMoved] = updated.splice(fromIndex, 1);
    const moved: QuestionItem =
      categories.length > 0 && rawMoved.category !== targetQuestion.category
        ? {
            ...rawMoved,
            category: targetQuestion.category,
            updatedAt: Date.now(),
          }
        : rawMoved;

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

  const isQuestionAnswered = (q: QuestionItem) =>
    q.answered || q.answer.trim().length > 0;

  const answeredCount = filteredQuestions.filter(isQuestionAnswered).length;

  const renderCategoryFilterBar = () => {
    if (categories.length === 0) return null;

    return (
      <div
        role="group"
        aria-label="Filter questions by phase or category"
        className="flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => setSelectedCategory(ALL_CATEGORIES)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
            selectedCategory === ALL_CATEGORIES
              ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
              : 'bg-white dark:bg-[#131720] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          All ({questions.length})
        </button>

        {categories.map((cat) => {
          const count = questions.filter(
            (q) => q.category?.trim() === cat
          ).length;
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors max-w-full truncate ${
                active
                  ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                  : 'bg-white dark:bg-[#131720] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
              title={cat}
            >
              {cat} ({count})
            </button>
          );
        })}

        {hasUncategorized && (
          <button
            type="button"
            onClick={() => setSelectedCategory(UNCATEGORIZED_KEY)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              selectedCategory === UNCATEGORIZED_KEY
                ? 'bg-slate-900 dark:bg-slate-100 border-slate-900 dark:border-slate-100 text-white dark:text-slate-900'
                : 'bg-white dark:bg-[#131720] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            General ({questions.filter((q) => !q.category?.trim()).length})
          </button>
        )}
      </div>
    );
  };

  const renderWorkspaceQuestionRow = (q: QuestionItem) => {
    const isDragging = draggedQuestionId === q.id;
    const showDropAbove =
      dropTarget?.id === q.id && dropTarget.position === 'above';
    const showDropBelow =
      dropTarget?.id === q.id && dropTarget.position === 'below';

    return (
      <div
        key={q.id}
        ref={(el) => {
          questionRowRefs.current[q.id] = el;
        }}
        role="button"
        tabIndex={0}
        draggable
        onDragStart={(e) => handleDragStart(e, q.id)}
        onDragOver={(e) => handleDragOver(e, q.id, 'vertical')}
        onDrop={(e) => handleDrop(e, q.id, 'vertical')}
        onDragEnd={handleDragEnd}
        onClick={() => openWorkspaceQuestion(q.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openWorkspaceQuestion(q.id);
          }
        }}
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

          {(() => {
            const answered = isQuestionAnswered(q);
            const hasSavedText = q.answer.trim().length > 0;
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!hasSavedText) {
                    updateQuestion(q.id, { answered: !q.answered }, true);
                  }
                }}
                title={
                  hasSavedText
                    ? 'Answered automatically from your saved answer'
                    : undefined
                }
                aria-label={
                  answered
                    ? `Question "${q.title}" is answered`
                    : `Mark "${q.title}" as answered`
                }
                className={`shrink-0 transition-colors ${
                  answered
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400'
                }`}
              >
                {answered ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <Circle className="w-5 h-5" />
                )}
              </button>
            );
          })()}

          <div className="min-w-0 flex-1">
            <p
              className={`text-sm sm:text-base font-medium truncate ${
                isQuestionAnswered(q)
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
              isQuestionAnswered(q)
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {isQuestionAnswered(q) ? 'Answered' : 'Unanswered'}
          </span>
          <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors" />
        </div>
      </div>
    );
  };

  const renderEditorQuestionCard = (q: QuestionItem) => {
    const isDragging = draggedQuestionId === q.id;
    const showDropBefore =
      dropTarget?.id === q.id && dropTarget.position === 'above';
    const showDropAfter =
      dropTarget?.id === q.id && dropTarget.position === 'below';

    return (
      <div
        key={q.id}
        role="button"
        tabIndex={0}
        draggable
        onDragStart={(e) => handleDragStart(e, q.id)}
        onDragOver={(e) => handleDragOver(e, q.id, 'horizontal')}
        onDrop={(e) => handleDrop(e, q.id, 'horizontal')}
        onDragEnd={handleDragEnd}
        onClick={() => setEditorModalQuestionId(q.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setEditorModalQuestionId(q.id);
          }
        }}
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
              isQuestionAnswered(q)
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {isQuestionAnswered(q) ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <Circle className="w-3.5 h-3.5" />
            )}
            <span>{isQuestionAnswered(q) ? 'Answered' : 'Unanswered'}</span>
          </span>

          <span className="text-slate-400 dark:text-slate-500">
            {q.answer.trim() ? 'Has answer' : 'No answer yet'}
          </span>
        </div>
      </div>
    );
  };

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
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={closeWorkspaceQuestion}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All Questions</span>
                  </button>

                  {orderedWorkspaceQuestions.length > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!prevWorkspaceQuestion}
                        onClick={() =>
                          prevWorkspaceQuestion &&
                          navigateWorkspaceQuestion(prevWorkspaceQuestion.id)
                        }
                        aria-label="Previous question"
                        title="Previous question"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={!nextWorkspaceQuestion}
                        onClick={() =>
                          nextWorkspaceQuestion &&
                          navigateWorkspaceQuestion(nextWorkspaceQuestion.id)
                        }
                        aria-label="Next question"
                        title="Next question"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadSingleQuestionMarkdown(activeWorkspaceQuestion)
                    }
                    title="Export this question as a Markdown (.md) file"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0D12] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>Export .md</span>
                  </button>

                  {(() => {
                    const answered = isQuestionAnswered(activeWorkspaceQuestion);
                    const hasSavedText =
                      activeWorkspaceQuestion.answer.trim().length > 0;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          if (!hasSavedText) {
                            updateQuestion(
                              activeWorkspaceQuestion.id,
                              { answered: !activeWorkspaceQuestion.answered },
                              true
                            );
                          }
                        }}
                        title={
                          hasSavedText
                            ? 'Marked answered automatically from your answer'
                            : undefined
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                          answered
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300'
                            : 'bg-slate-50 dark:bg-[#0B0D12] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {answered ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Circle className="w-3.5 h-3.5" />
                        )}
                        <span>{answered ? 'Answered' : 'Unanswered'}</span>
                      </button>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-1.5">
                {activeWorkspaceQuestion.category?.trim() && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <Layers className="w-3.5 h-3.5" />
                    <span>{activeWorkspaceQuestion.category.trim()}</span>
                  </p>
                )}
                <h2 className="text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100 break-words">
                  {activeWorkspaceQuestion.title}
                </h2>
              </div>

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
                <div className="rounded-xl p-4 bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/90 dark:border-emerald-800/60 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold tracking-wide text-emerald-800 dark:text-emerald-300">
                        My Answer
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700/80 dark:text-emerald-300/75">
                        <FileCode2 className="w-3 h-3" />
                        <span>Markdown &amp; Text</span>
                      </span>
                    </div>

                    {activeWorkspaceQuestion.answer.trim() && (
                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          role="group"
                          aria-label="Answer display mode"
                          className="inline-flex items-center p-0.5 rounded-lg bg-white/85 dark:bg-[#0B0D12]/80 border border-emerald-200 dark:border-emerald-800/70"
                        >
                          <button
                            type="button"
                            onClick={() => setAnswerViewMode('preview')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              answerViewMode === 'preview'
                                ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                                : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setAnswerViewMode('edit')}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              answerViewMode === 'edit'
                                ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                                : 'text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/40'
                            }`}
                          >
                            <PenLine className="w-3.5 h-3.5" />
                            <span>Edit MD</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setAnswerModalQuestionId(activeWorkspaceQuestion.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Full Box</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {activeWorkspaceQuestion.answer.trim() ? (
                    answerViewMode === 'edit' ? (
                      <div className="space-y-2">
                        <textarea
                          id={`workspace-answer-${activeWorkspaceQuestion.id}`}
                          aria-label="Edit Markdown or plain text answer"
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
                          rows={12}
                          placeholder="Paste or edit Markdown (.md) or plain text here..."
                          className="w-full px-3.5 py-3 rounded-lg text-sm font-mono leading-relaxed bg-white/95 dark:bg-[#0B0D12]/90 border border-emerald-200 dark:border-emerald-900/60 text-slate-900 dark:text-slate-100 placeholder:text-emerald-700/40 dark:placeholder:text-emerald-300/35 focus:outline-none focus:border-emerald-500 resize-y"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              updateQuestion(
                                activeWorkspaceQuestion.id,
                                {},
                                true
                              );
                              setAnswerViewMode('preview');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Save &amp; Preview</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg bg-white/95 dark:bg-[#0B0D12]/90 border border-emerald-200/90 dark:border-emerald-900/60 p-4 sm:p-5">
                        <MarkdownContent
                          content={activeWorkspaceQuestion.answer}
                        />
                      </div>
                    )
                  ) : (
                    <div className="rounded-lg border border-dashed border-emerald-300/90 dark:border-emerald-800/70 bg-white/75 dark:bg-[#0B0D12]/60 p-6 text-center space-y-3">
                      <p className="text-xs sm:text-sm text-emerald-900/75 dark:text-emerald-200/75">
                        No answer written yet. Open the full answer workspace to
                        write or paste Markdown (.md) or plain text.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setAnswerModalQuestionId(activeWorkspaceQuestion.id)
                        }
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white transition-colors shadow-xs"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Answer</span>
                      </button>
                    </div>
                  )}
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
            /* Clean Draggable List of Questions (Grouped by Phase when categorized) */
            <div className="space-y-4">
              {renderCategoryFilterBar()}

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <div className="flex flex-wrap items-center gap-3">
                  <span>
                    {answeredCount} of {filteredQuestions.length} answered
                  </span>
                  {filteredQuestions.length > 1 && (
                    <span className="text-slate-400 dark:text-slate-500">
                      Drag questions to reorder
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setExportModalScope(
                      selectedCategory !== ALL_CATEGORIES
                        ? { scope: 'phase', phaseKey: selectedCategory }
                        : { scope: 'all' }
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Export .md</span>
                </button>
              </div>

              {groupedQuestions ? (
                <div className="space-y-6">
                  {groupedQuestions.map((group) => {
                    const groupAnswered =
                      group.items.filter(isQuestionAnswered).length;
                    return (
                      <section key={group.key} className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-800/80">
                          <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2 min-w-0">
                            <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                            <span className="truncate">{group.label}</span>
                          </h2>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {groupAnswered}/{group.items.length} answered
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExportModalScope({
                                  scope: 'phase',
                                  phaseKey: group.key,
                                })
                              }
                              title={`Export ${group.label} as Markdown`}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              <span>Export .md</span>
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2.5">
                          {group.items.map(renderWorkspaceQuestionRow)}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredQuestions.map(renderWorkspaceQuestionRow)}
                </div>
              )}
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
              {filteredQuestions.length}{' '}
              {filteredQuestions.length === 1 ? 'Question' : 'Questions'} · Drag
              or click any card to edit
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

              {questions.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setExportModalScope(
                      selectedCategory !== ALL_CATEGORIES
                        ? { scope: 'phase', phaseKey: selectedCategory }
                        : { scope: 'all' }
                    )
                  }
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <FileDown className="w-4 h-4" />
                  <span>Export .md</span>
                </button>
              )}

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

          {questions.length > 0 && renderCategoryFilterBar()}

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
          ) : groupedQuestions ? (
            <div className="space-y-6">
              {groupedQuestions.map((group) => (
                <section key={group.key} className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80 dark:border-slate-800/80">
                    <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2 min-w-0">
                      <Layers className="w-4 h-4 text-slate-400 shrink-0" />
                      <span className="truncate">{group.label}</span>
                    </h2>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {group.items.length}{' '}
                        {group.items.length === 1 ? 'question' : 'questions'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExportModalScope({
                            scope: 'phase',
                            phaseKey: group.key,
                          })
                        }
                        title={`Export ${group.label} as Markdown`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>Export .md</span>
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {group.items.map(renderEditorQuestionCard)}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredQuestions.map(renderEditorQuestionCard)}
            </div>
          )}
        </div>
      )}

      {/* Editor Modal */}
      <QuestionEditorModal
        question={activeEditorQuestion}
        existingCategories={categories}
        disableEscape={Boolean(answerModalQuestionId)}
        onOpenFullAnswer={
          activeEditorQuestion
            ? () => setAnswerModalQuestionId(activeEditorQuestion.id)
            : undefined
        }
        onClose={() => setEditorModalQuestionId(null)}
        onUpdateQuestion={updateQuestion}
        onDeleteQuestion={handleDeleteQuestion}
      />

      {/* Full Answer Markdown / Text Modal */}
      <QuestionAnswerModal
        question={activeAnswerModalQuestion}
        onClose={() => setAnswerModalQuestionId(null)}
        onSaveAnswer={updateQuestion}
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
        onToggleCategory={(categoryLabel) =>
          setImportPreview((prev) => {
            if (!prev) return null;
            const inCategory = prev.items.filter(
              (item) => (item.category?.trim() || 'General') === categoryLabel
            );
            const allSelected =
              inCategory.length > 0 && inCategory.every((item) => item.selected);
            const nextSelected = !allSelected;
            return {
              ...prev,
              items: prev.items.map((item) =>
                (item.category?.trim() || 'General') === categoryLabel
                  ? { ...item, selected: nextSelected }
                  : item
              ),
            };
          })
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

      {/* Markdown Export Modal */}
      <QuestionExportModal
        isOpen={Boolean(exportModalScope)}
        questions={questions}
        categories={categories}
        hasUncategorized={hasUncategorized}
        initialScope={exportModalScope}
        onClose={() => setExportModalScope(null)}
      />
    </div>
  );
};
