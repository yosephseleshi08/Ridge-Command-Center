import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Copy,
  FileText,
  GripVertical,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  KanbanPromptItem,
  ListPromptItem,
  PromptColumn,
  PromptVaultData,
} from '../types/vault';
import { formatShortTimestamp } from '../services/vaultApi';

export type PromptsSubPage = 'kanban' | 'list';

export interface PromptFocusTarget {
  id: string;
  subPage: PromptsSubPage;
  nonce: number;
}

interface PromptsSectionProps {
  prompts: PromptVaultData;
  onSavePrompts: (next: PromptVaultData, immediate?: boolean) => void;
  focusTarget?: PromptFocusTarget | null;
}

interface KanbanModalState {
  mode: 'create' | 'view' | 'edit';
  promptId?: string;
  columnId: string;
  name: string;
  body: string;
}

interface ListEditorState {
  mode: 'create' | 'edit';
  promptId?: string;
  name: string;
  body: string;
}

const ORDINAL_WORDS = [
  'First',
  'Second',
  'Third',
  'Fourth',
  'Fifth',
  'Sixth',
  'Seventh',
  'Eighth',
  'Ninth',
  'Tenth',
  'Eleventh',
  'Twelfth',
  'Thirteenth',
  'Fourteenth',
  'Fifteenth',
  'Sixteenth',
  'Seventeenth',
  'Eighteenth',
  'Nineteenth',
  'Twentieth',
];

function formatOrdinal(n: number): string {
  if (n >= 1 && n <= ORDINAL_WORDS.length) {
    return ORDINAL_WORDS[n - 1];
  }
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
}

function getNextColumnTitle(existingColumns: PromptColumn[]): string {
  const existingTitles = new Set(
    existingColumns.map((c) => c.title.trim().toLowerCase())
  );
  let idx = existingColumns.length + 1;
  while (existingTitles.has(formatOrdinal(idx).toLowerCase())) {
    idx += 1;
  }
  return formatOrdinal(idx);
}

export const PromptsSection: React.FC<PromptsSectionProps> = ({
  prompts,
  onSavePrompts,
  focusTarget,
}) => {
  const [subPage, setSubPage] = useState<PromptsSubPage>('kanban');
  const [filterQuery, setFilterQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // =========================================================================
  // Kanban Subpage State
  // =========================================================================
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [editingColumnTitle, setEditingColumnTitle] = useState('');
  const [confirmDeleteColumnId, setConfirmDeleteColumnId] = useState<
    string | null
  >(null);

  const [kanbanModal, setKanbanModal] = useState<KanbanModalState | null>(null);
  const [kanbanModalError, setKanbanModalError] = useState<string | null>(null);
  const [confirmDeleteKanbanId, setConfirmDeleteKanbanId] = useState<
    string | null
  >(null);

  // Kanban card drag-and-drop state
  const [draggedCardId, setDraggedCardId] = useState<string | null>(null);
  const [cardDropTarget, setCardDropTarget] = useState<{
    cardId: string;
    position: 'above' | 'below';
  } | null>(null);
  const [columnDropTargetId, setColumnDropTargetId] = useState<string | null>(
    null
  );

  // =========================================================================
  // List Subpage State
  // =========================================================================
  const [selectedListPromptId, setSelectedListPromptId] = useState<
    string | null
  >(null);
  const [listEditor, setListEditor] = useState<ListEditorState | null>(null);
  const [listEditorError, setListEditorError] = useState<string | null>(null);
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(
    null
  );

  // List drag-and-drop state
  const [draggedListId, setDraggedListId] = useState<string | null>(null);
  const [listDropTarget, setListDropTarget] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);

  // Sync deep-link focus from Global Search
  useEffect(() => {
    if (!focusTarget) return;
    setSubPage(focusTarget.subPage);
    if (focusTarget.subPage === 'kanban') {
      const card = prompts.kanbanPrompts.find((p) => p.id === focusTarget.id);
      if (card) {
        setKanbanModalError(null);
        setConfirmDeleteKanbanId(null);
        setKanbanModal({
          mode: 'view',
          promptId: card.id,
          columnId: card.columnId,
          name: card.name,
          body: card.body,
        });
      }
    } else {
      const item = prompts.listPrompts.find((p) => p.id === focusTarget.id);
      if (item) {
        setListEditor(null);
        setConfirmDeleteListId(null);
        setSelectedListPromptId(item.id);
      }
    }
  }, [focusTarget, prompts.kanbanPrompts, prompts.listPrompts]);

  // Keep selectedListPromptId valid if list items change
  useEffect(() => {
    if (
      selectedListPromptId &&
      !prompts.listPrompts.some((p) => p.id === selectedListPromptId)
    ) {
      setSelectedListPromptId(null);
    }
  }, [prompts.listPrompts, selectedListPromptId]);

  const handleCopyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1600);
    } catch {
      // Clipboard API unavailable
    }
  };

  // =========================================================================
  // Kanban Column Handlers
  // =========================================================================
  const handleAddOrdinalColumn = (): PromptColumn => {
    const col: PromptColumn = {
      id: `col_${crypto.randomUUID()}`,
      title: getNextColumnTitle(prompts.columns),
      createdAt: Date.now(),
    };
    onSavePrompts(
      {
        ...prompts,
        columns: [...prompts.columns, col],
      },
      true
    );
    return col;
  };

  const handleSaveColumnRename = (columnId: string) => {
    const title = editingColumnTitle.trim();
    if (title) {
      onSavePrompts(
        {
          ...prompts,
          columns: prompts.columns.map((c) =>
            c.id === columnId ? { ...c, title } : c
          ),
        },
        true
      );
    }
    setEditingColumnId(null);
    setEditingColumnTitle('');
  };

  const handleDeleteColumn = (columnId: string) => {
    onSavePrompts(
      {
        ...prompts,
        columns: prompts.columns.filter((c) => c.id !== columnId),
        kanbanPrompts: prompts.kanbanPrompts.filter(
          (p) => p.columnId !== columnId
        ),
      },
      true
    );
    setConfirmDeleteColumnId(null);
  };

  // =========================================================================
  // Kanban Prompt Handlers
  // =========================================================================
  const openCreateKanbanPrompt = (columnId?: string) => {
    let targetColId = columnId || prompts.columns[0]?.id;
    if (!targetColId) {
      const createdCol = handleAddOrdinalColumn();
      targetColId = createdCol.id;
    }
    setKanbanModalError(null);
    setConfirmDeleteKanbanId(null);
    setKanbanModal({
      mode: 'create',
      columnId: targetColId,
      name: '',
      body: '',
    });
  };

  const openViewKanbanPrompt = (card: KanbanPromptItem) => {
    setKanbanModalError(null);
    setConfirmDeleteKanbanId(null);
    setKanbanModal({
      mode: 'view',
      promptId: card.id,
      columnId: card.columnId,
      name: card.name,
      body: card.body,
    });
  };

  const handleSaveKanbanModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!kanbanModal) return;
    const name = kanbanModal.name.trim();
    const body = kanbanModal.body.trim();
    if (!name) {
      setKanbanModalError('Enter a name for this prompt.');
      return;
    }
    if (!body) {
      setKanbanModalError('Enter the prompt body.');
      return;
    }

    const now = Date.now();
    if (kanbanModal.mode === 'create') {
      const created: KanbanPromptItem = {
        id: `kp_${crypto.randomUUID()}`,
        columnId: kanbanModal.columnId,
        name,
        body: kanbanModal.body.trim(),
        createdAt: now,
        updatedAt: now,
      };
      onSavePrompts(
        {
          ...prompts,
          kanbanPrompts: [...prompts.kanbanPrompts, created],
        },
        true
      );
      setKanbanModal(null);
    } else if (kanbanModal.promptId) {
      onSavePrompts(
        {
          ...prompts,
          kanbanPrompts: prompts.kanbanPrompts.map((p) =>
            p.id === kanbanModal.promptId
              ? {
                  ...p,
                  columnId: kanbanModal.columnId,
                  name,
                  body: kanbanModal.body.trim(),
                  updatedAt: now,
                }
              : p
          ),
        },
        true
      );
      setKanbanModal({
        ...kanbanModal,
        mode: 'view',
        name,
        body: kanbanModal.body.trim(),
      });
    }
  };

  const handleMoveKanbanPromptColumn = (
    promptId: string,
    targetColumnId: string
  ) => {
    const now = Date.now();
    onSavePrompts(
      {
        ...prompts,
        kanbanPrompts: prompts.kanbanPrompts.map((p) =>
          p.id === promptId ? { ...p, columnId: targetColumnId, updatedAt: now } : p
        ),
      },
      true
    );
    setKanbanModal((prev) =>
      prev && prev.promptId === promptId
        ? { ...prev, columnId: targetColumnId }
        : prev
    );
  };

  const handleDeleteKanbanPrompt = (promptId: string) => {
    onSavePrompts(
      {
        ...prompts,
        kanbanPrompts: prompts.kanbanPrompts.filter((p) => p.id !== promptId),
      },
      true
    );
    setConfirmDeleteKanbanId(null);
    setKanbanModal(null);
  };

  // Kanban Drag-and-Drop Handlers
  const handleCardDragStart = (e: React.DragEvent, cardId: string) => {
    setDraggedCardId(cardId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', cardId);
  };

  const handleCardDragOver = (e: React.DragEvent, targetCardId: string) => {
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (!draggedCardId || draggedCardId === targetCardId) {
      if (cardDropTarget) setCardDropTarget(null);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
    if (
      cardDropTarget?.cardId !== targetCardId ||
      cardDropTarget?.position !== position
    ) {
      setCardDropTarget({ cardId: targetCardId, position });
    }
  };

  const handleCardDropOnCard = (
    e: React.DragEvent,
    targetCard: KanbanPromptItem
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = draggedCardId || e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === targetCard.id) {
      setDraggedCardId(null);
      setCardDropTarget(null);
      setColumnDropTargetId(null);
      return;
    }

    const fromIndex = prompts.kanbanPrompts.findIndex((p) => p.id === sourceId);
    if (fromIndex === -1) {
      setDraggedCardId(null);
      setCardDropTarget(null);
      setColumnDropTargetId(null);
      return;
    }

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';

    const updated = [...prompts.kanbanPrompts];
    const [rawMoved] = updated.splice(fromIndex, 1);
    const moved: KanbanPromptItem = {
      ...rawMoved,
      columnId: targetCard.columnId,
      updatedAt: Date.now(),
    };
    const adjustedTargetIdx = updated.findIndex((p) => p.id === targetCard.id);
    const insertAt =
      position === 'above' ? adjustedTargetIdx : adjustedTargetIdx + 1;
    updated.splice(insertAt, 0, moved);

    onSavePrompts({ ...prompts, kanbanPrompts: updated }, true);
    setDraggedCardId(null);
    setCardDropTarget(null);
    setColumnDropTargetId(null);
  };

  const handleColumnDragOver = (e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedCardId && columnDropTargetId !== columnId) {
      setColumnDropTargetId(columnId);
    }
  };

  const handleColumnDrop = (e: React.DragEvent, columnId: string) => {
    e.preventDefault();
    const sourceId = draggedCardId || e.dataTransfer.getData('text/plain');
    if (!sourceId) {
      setDraggedCardId(null);
      setCardDropTarget(null);
      setColumnDropTargetId(null);
      return;
    }

    const fromIndex = prompts.kanbanPrompts.findIndex((p) => p.id === sourceId);
    if (fromIndex === -1) {
      setDraggedCardId(null);
      setCardDropTarget(null);
      setColumnDropTargetId(null);
      return;
    }

    const updated = [...prompts.kanbanPrompts];
    const [rawMoved] = updated.splice(fromIndex, 1);
    const moved: KanbanPromptItem = {
      ...rawMoved,
      columnId,
      updatedAt: Date.now(),
    };
    updated.push(moved);

    onSavePrompts({ ...prompts, kanbanPrompts: updated }, true);
    setDraggedCardId(null);
    setCardDropTarget(null);
    setColumnDropTargetId(null);
  };

  const handleCardDragEnd = () => {
    setDraggedCardId(null);
    setCardDropTarget(null);
    setColumnDropTargetId(null);
  };

  // =========================================================================
  // List Prompt Handlers
  // =========================================================================
  const normalizedFilter = filterQuery.trim().toLowerCase();

  const filteredKanbanPrompts = useMemo(() => {
    if (!normalizedFilter) return prompts.kanbanPrompts;
    return prompts.kanbanPrompts.filter(
      (p) =>
        p.name.toLowerCase().includes(normalizedFilter) ||
        p.body.toLowerCase().includes(normalizedFilter)
    );
  }, [prompts.kanbanPrompts, normalizedFilter]);

  const filteredListPrompts = useMemo(() => {
    if (!normalizedFilter) return prompts.listPrompts;
    return prompts.listPrompts.filter(
      (p) =>
        p.name.toLowerCase().includes(normalizedFilter) ||
        p.body.toLowerCase().includes(normalizedFilter)
    );
  }, [prompts.listPrompts, normalizedFilter]);

  const selectedListPrompt = useMemo(
    () =>
      prompts.listPrompts.find((p) => p.id === selectedListPromptId) ?? null,
    [prompts.listPrompts, selectedListPromptId]
  );

  const selectedListIndex = useMemo(
    () =>
      selectedListPrompt
        ? filteredListPrompts.findIndex((p) => p.id === selectedListPrompt.id)
        : -1,
    [filteredListPrompts, selectedListPrompt]
  );

  const prevListPrompt =
    selectedListIndex > 0 ? filteredListPrompts[selectedListIndex - 1] : null;
  const nextListPrompt =
    selectedListIndex >= 0 &&
    selectedListIndex < filteredListPrompts.length - 1
      ? filteredListPrompts[selectedListIndex + 1]
      : null;

  const openCreateListPrompt = () => {
    setListEditorError(null);
    setConfirmDeleteListId(null);
    setListEditor({ mode: 'create', name: '', body: '' });
  };

  const openEditListPrompt = (item: ListPromptItem) => {
    setListEditorError(null);
    setConfirmDeleteListId(null);
    setListEditor({
      mode: 'edit',
      promptId: item.id,
      name: item.name,
      body: item.body,
    });
  };

  const handleSaveListEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!listEditor) return;
    const name = listEditor.name.trim();
    const body = listEditor.body.trim();
    if (!name) {
      setListEditorError('Enter a name for this prompt.');
      return;
    }
    if (!body) {
      setListEditorError('Enter the prompt body.');
      return;
    }

    const now = Date.now();
    if (listEditor.mode === 'create') {
      const created: ListPromptItem = {
        id: `lp_${crypto.randomUUID()}`,
        name,
        body,
        createdAt: now,
        updatedAt: now,
      };
      onSavePrompts(
        {
          ...prompts,
          listPrompts: [created, ...prompts.listPrompts],
        },
        true
      );
      setListEditor(null);
      setSelectedListPromptId(created.id);
    } else if (listEditor.promptId) {
      onSavePrompts(
        {
          ...prompts,
          listPrompts: prompts.listPrompts.map((p) =>
            p.id === listEditor.promptId
              ? { ...p, name, body, updatedAt: now }
              : p
          ),
        },
        true
      );
      setListEditor(null);
    }
  };

  const handleDeleteListPrompt = (id: string) => {
    onSavePrompts(
      {
        ...prompts,
        listPrompts: prompts.listPrompts.filter((p) => p.id !== id),
      },
      true
    );
    setConfirmDeleteListId(null);
    if (selectedListPromptId === id) {
      setSelectedListPromptId(null);
    }
  };

  // List Drag-and-Drop Reorder Handlers
  const handleListDragStart = (e: React.DragEvent, id: string) => {
    setDraggedListId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleListDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!draggedListId || draggedListId === targetId) {
      if (listDropTarget) setListDropTarget(null);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
    if (
      listDropTarget?.id !== targetId ||
      listDropTarget?.position !== position
    ) {
      setListDropTarget({ id: targetId, position });
    }
  };

  const handleListDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    const sourceId = draggedListId || e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === targetId) {
      setDraggedListId(null);
      setListDropTarget(null);
      return;
    }

    const fromIndex = prompts.listPrompts.findIndex((p) => p.id === sourceId);
    const targetIndex = prompts.listPrompts.findIndex((p) => p.id === targetId);
    if (fromIndex === -1 || targetIndex === -1) {
      setDraggedListId(null);
      setListDropTarget(null);
      return;
    }

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';

    const updated = [...prompts.listPrompts];
    const [moved] = updated.splice(fromIndex, 1);
    const adjustedTargetIdx = updated.findIndex((p) => p.id === targetId);
    const insertAt =
      position === 'above' ? adjustedTargetIdx : adjustedTargetIdx + 1;
    updated.splice(insertAt, 0, moved);

    onSavePrompts({ ...prompts, listPrompts: updated }, true);
    setDraggedListId(null);
    setListDropTarget(null);
  };

  const handleListDragEnd = () => {
    setDraggedListId(null);
    setListDropTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Top Header + Subpage Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Prompts
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {subPage === 'kanban'
              ? 'Store and organize system prompts across Kanban columns.'
              : 'Keep a clean list of prompts — click any name to view its body.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Prompt storage views"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'kanban'}
            onClick={() => setSubPage('kanban')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              subPage === 'kanban'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Columns3 className="w-4 h-4" />
            <span>Kanban</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'list'}
            onClick={() => setSubPage('list')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              subPage === 'list'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <List className="w-4 h-4" />
            <span>List</span>
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* SUBPAGE 1: KANBAN PROMPT SYSTEM                                     */}
      {/* =================================================================== */}
      {subPage === 'kanban' && (
        <div className="space-y-4">
          {/* Kanban Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                {prompts.columns.length}{' '}
                {prompts.columns.length === 1 ? 'column' : 'columns'}
                <span aria-hidden="true" className="mx-1.5">
                  ·
                </span>
                {prompts.kanbanPrompts.length}{' '}
                {prompts.kanbanPrompts.length === 1 ? 'prompt' : 'prompts'}
              </p>

              {prompts.kanbanPrompts.length > 0 && (
                <div className="relative flex-1 max-w-xs min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={filterQuery}
                    onChange={(e) => setFilterQuery(e.target.value)}
                    placeholder="Filter Kanban prompts..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleAddOrdinalColumn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131720] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Add Column</span>
              </button>

              <button
                type="button"
                onClick={() => openCreateKanbanPrompt()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>New Prompt</span>
              </button>
            </div>
          </div>

          {/* Kanban Board (2 columns per row vertically) */}
          {prompts.columns.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <Columns3 className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No Kanban columns yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Add your first column to organize prompts in a Kanban system.
              </p>
              <button
                type="button"
                onClick={() => handleAddOrdinalColumn()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add Column</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              {prompts.columns.map((column) => {
                const cards = filteredKanbanPrompts.filter(
                  (p) => p.columnId === column.id
                );
                const totalInCol = prompts.kanbanPrompts.filter(
                  (p) => p.columnId === column.id
                ).length;
                const isColumnDropTarget = columnDropTargetId === column.id;
                const isEditingTitle = editingColumnId === column.id;

                return (
                  <section
                    key={column.id}
                    onDragOver={(e) => handleColumnDragOver(e, column.id)}
                    onDrop={(e) => handleColumnDrop(e, column.id)}
                    className={`w-full rounded-xl bg-slate-100/75 dark:bg-[#10141C] border p-3.5 flex flex-col gap-3 transition-colors ${
                      isColumnDropTarget
                        ? 'border-slate-500 dark:border-slate-400'
                        : 'border-slate-200/90 dark:border-slate-800'
                    }`}
                  >
                    {/* Column Header */}
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      {isEditingTitle ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveColumnRename(column.id);
                          }}
                          className="flex items-center gap-1.5 flex-1 min-w-0"
                        >
                          <input
                            type="text"
                            value={editingColumnTitle}
                            onChange={(e) =>
                              setEditingColumnTitle(e.target.value)
                            }
                            onBlur={() => handleSaveColumnRename(column.id)}
                            autoFocus
                            className="flex-1 min-w-0 px-2 py-1 rounded-md text-sm font-semibold bg-white dark:bg-[#131720] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                        </form>
                      ) : (
                        <div className="flex items-baseline gap-2 min-w-0">
                          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {column.title}
                          </h2>
                          <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                            {cards.length}
                          </span>
                        </div>
                      )}

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openCreateKanbanPrompt(column.id)}
                          aria-label={`Add prompt to ${column.title}`}
                          title="Add prompt to column"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingColumnId(column.id);
                            setEditingColumnTitle(column.title);
                          }}
                          aria-label={`Rename ${column.title}`}
                          title="Rename column"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/80 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDeleteColumnId(
                              confirmDeleteColumnId === column.id
                                ? null
                                : column.id
                            )
                          }
                          aria-label={`Delete ${column.title}`}
                          title="Delete column"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {confirmDeleteColumnId === column.id && (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60">
                        <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                          {totalInCol > 0
                            ? `Delete column and ${totalInCol} prompt${totalInCol === 1 ? '' : 's'}?`
                            : 'Delete this column?'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDeleteColumn(column.id)}
                            className="px-2.5 py-1 rounded-md text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteColumnId(null)}
                            className="px-2 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Cards */}
                    <div className="space-y-2.5 min-h-[60px]">
                      {cards.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-slate-300/80 dark:border-slate-800 py-6 px-3 text-center">
                          <p className="text-xs text-slate-400 dark:text-slate-500">
                            {normalizedFilter
                              ? 'No matching prompts'
                              : 'Drop a prompt here or click +'}
                          </p>
                        </div>
                      ) : (
                        cards.map((card) => {
                          const isDragging = draggedCardId === card.id;
                          const showDropAbove =
                            cardDropTarget?.cardId === card.id &&
                            cardDropTarget.position === 'above';
                          const showDropBelow =
                            cardDropTarget?.cardId === card.id &&
                            cardDropTarget.position === 'below';
                          const isCopied = copiedId === card.id;

                          return (
                            <div
                              key={card.id}
                              role="button"
                              tabIndex={0}
                              draggable
                              onDragStart={(e) =>
                                handleCardDragStart(e, card.id)
                              }
                              onDragOver={(e) => handleCardDragOver(e, card.id)}
                              onDrop={(e) => handleCardDropOnCard(e, card)}
                              onDragEnd={handleCardDragEnd}
                              onClick={() => openViewKanbanPrompt(card)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  openViewKanbanPrompt(card);
                                }
                              }}
                              className={`rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 p-3.5 shadow-xs transition-colors cursor-pointer group space-y-2 ${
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
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-1.5 min-w-0">
                                  <span
                                    aria-hidden="true"
                                    onClick={(e) => e.stopPropagation()}
                                    className="mt-0.5 text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                  </span>
                                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 break-words">
                                    {card.name}
                                  </h3>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleCopyPrompt(card.id, card.body);
                                  }}
                                  aria-label={`Copy ${card.name}`}
                                  title="Copy prompt body"
                                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors"
                                >
                                  {isCopied ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>

                              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 line-clamp-3 break-words pl-5">
                                {card.body}
                              </p>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Quick Add inside Column */}
                    <button
                      type="button"
                      onClick={() => openCreateKanbanPrompt(column.id)}
                      className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-white/80 dark:hover:bg-[#131720] border border-transparent hover:border-slate-200 dark:hover:border-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add prompt</span>
                    </button>
                  </section>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* SUBPAGE 2: LIST PROMPT STORAGE (Click Name -> View Stored Body)     */}
      {/* =================================================================== */}
      {subPage === 'list' && (
        <div className="space-y-4">
          {/* Toolbar (shown when viewing the list, or always above editor/list) */}
          {!selectedListPrompt && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {prompts.listPrompts.length}{' '}
                  {prompts.listPrompts.length === 1 ? 'prompt' : 'prompts'}
                  {prompts.listPrompts.length > 1 && (
                    <>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span>Click a name to view its prompt</span>
                    </>
                  )}
                </p>

                {prompts.listPrompts.length > 0 && (
                  <div className="relative flex-1 max-w-xs min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={filterQuery}
                      onChange={(e) => setFilterQuery(e.target.value)}
                      placeholder="Filter prompts..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </div>
                )}
              </div>

              {!listEditor && (
                <button
                  type="button"
                  onClick={openCreateListPrompt}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Prompt</span>
                </button>
              )}
            </div>
          )}

          {/* Create / Edit Prompt Form (List Subpage) */}
          {listEditor && (
            <form
              onSubmit={handleSaveListEditor}
              className="rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {listEditor.mode === 'create'
                    ? 'New List Prompt'
                    : 'Edit Prompt'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setListEditor(null);
                    setListEditorError(null);
                  }}
                  aria-label="Close prompt editor"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="list-prompt-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Prompt Name
                </label>
                <input
                  id="list-prompt-name"
                  type="text"
                  value={listEditor.name}
                  onChange={(e) =>
                    setListEditor((prev) =>
                      prev ? { ...prev, name: e.target.value } : null
                    )
                  }
                  autoFocus
                  placeholder="Give this prompt a clear name..."
                  className="w-full px-3.5 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="list-prompt-body"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Prompt Body
                </label>
                <textarea
                  id="list-prompt-body"
                  value={listEditor.body}
                  onChange={(e) =>
                    setListEditor((prev) =>
                      prev ? { ...prev, body: e.target.value } : null
                    )
                  }
                  rows={8}
                  placeholder="Write or paste the prompt text here..."
                  className="w-full px-3.5 py-3 rounded-lg text-sm font-mono leading-relaxed bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 resize-y"
                />
              </div>

              {listEditorError && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {listEditorError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setListEditor(null);
                    setListEditorError(null);
                  }}
                  className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Prompt</span>
                </button>
              </div>
            </form>
          )}

          {/* Focused Prompt View (when user clicks a prompt name in the list) */}
          {selectedListPrompt && !listEditor ? (
            <div className="bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedListPromptId(null);
                      setConfirmDeleteListId(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>All Prompts</span>
                  </button>

                  {filteredListPrompts.length > 1 && (
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!prevListPrompt}
                        onClick={() =>
                          prevListPrompt &&
                          setSelectedListPromptId(prevListPrompt.id)
                        }
                        aria-label="Previous prompt"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={!nextListPrompt}
                        onClick={() =>
                          nextListPrompt &&
                          setSelectedListPromptId(nextListPrompt.id)
                        }
                        aria-label="Next prompt"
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
                      void handleCopyPrompt(
                        selectedListPrompt.id,
                        selectedListPrompt.body
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                  >
                    {copiedId === selectedListPrompt.id ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Prompt</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditListPrompt(selectedListPrompt)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDeleteListId(
                        confirmDeleteListId === selectedListPrompt.id
                          ? null
                          : selectedListPrompt.id
                      )
                    }
                    aria-label="Delete prompt"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {confirmDeleteListId === selectedListPrompt.id && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60">
                  <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                    Delete &ldquo;{selectedListPrompt.name}&rdquo;?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleDeleteListPrompt(selectedListPrompt.id)
                      }
                      className="px-3 py-1 rounded-md text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
                    >
                      Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteListId(null)}
                      className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <h2 className="text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100 break-words">
                  {selectedListPrompt.name}
                </h2>
                <p className="text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                  Updated {formatShortTimestamp(selectedListPrompt.updatedAt)}
                </p>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
                <pre className="text-sm font-mono leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                  {selectedListPrompt.body}
                </pre>
              </div>
            </div>
          ) : !listEditor && prompts.listPrompts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <FileText className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No prompts in this list yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Add a prompt with its name and body, then click any name to open
                its full prompt.
              </p>
              <button
                type="button"
                onClick={openCreateListPrompt}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>New Prompt</span>
              </button>
            </div>
          ) : !listEditor && filteredListPrompts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131720] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No prompts match &ldquo;{filterQuery}&rdquo;.
            </div>
          ) : (
            !listEditor && (
              <div className="space-y-2.5">
                {filteredListPrompts.map((item) => {
                  const isDragging = draggedListId === item.id;
                  const showDropAbove =
                    listDropTarget?.id === item.id &&
                    listDropTarget.position === 'above';
                  const showDropBelow =
                    listDropTarget?.id === item.id &&
                    listDropTarget.position === 'below';
                  const isCopied = copiedId === item.id;

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => handleListDragStart(e, item.id)}
                      onDragOver={(e) => handleListDragOver(e, item.id)}
                      onDrop={(e) => handleListDrop(e, item.id)}
                      onDragEnd={handleListDragEnd}
                      onClick={() => {
                        setConfirmDeleteListId(null);
                        setSelectedListPromptId(item.id);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setConfirmDeleteListId(null);
                          setSelectedListPromptId(item.id);
                        }
                      }}
                      className={`w-full text-left rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 p-4 shadow-xs transition-colors flex items-center justify-between gap-3 cursor-pointer group ${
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

                        <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.name}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleCopyPrompt(item.id, item.body);
                          }}
                          aria-label={`Copy ${item.name}`}
                          title="Copy prompt"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* KANBAN PROMPT VIEW / CREATE / EDIT MODAL                            */}
      {/* =================================================================== */}
      {kanbanModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs"
          onClick={() => setKanbanModal(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {kanbanModal.mode === 'create'
                  ? 'New Kanban Prompt'
                  : kanbanModal.mode === 'edit'
                    ? 'Edit Kanban Prompt'
                    : kanbanModal.name}
              </h2>

              <div className="flex items-center gap-1.5 shrink-0">
                {kanbanModal.mode === 'view' && kanbanModal.promptId && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyPrompt(
                          kanbanModal.promptId!,
                          kanbanModal.body
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                    >
                      {copiedId === kanbanModal.promptId ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setKanbanModal((prev) =>
                          prev ? { ...prev, mode: 'edit' } : null
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDeleteKanbanId(
                          confirmDeleteKanbanId === kanbanModal.promptId
                            ? null
                            : kanbanModal.promptId!
                        )
                      }
                      aria-label="Delete prompt"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setKanbanModal(null)}
                  aria-label="Close prompt modal"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {kanbanModal.mode === 'view' ? (
              <div className="p-5 space-y-4">
                {confirmDeleteKanbanId === kanbanModal.promptId &&
                  kanbanModal.promptId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60">
                      <span className="text-xs font-medium text-rose-700 dark:text-rose-300">
                        Delete this prompt?
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleDeleteKanbanPrompt(kanbanModal.promptId!)
                          }
                          className="px-3 py-1 rounded-md text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKanbanId(null)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="kanban-move-column"
                    className="text-xs font-medium text-slate-500 dark:text-slate-400"
                  >
                    Column
                  </label>
                  <select
                    id="kanban-move-column"
                    value={kanbanModal.columnId}
                    onChange={(e) => {
                      if (kanbanModal.promptId) {
                        handleMoveKanbanPromptColumn(
                          kanbanModal.promptId,
                          e.target.value
                        );
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                  >
                    {prompts.columns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-xl bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 p-4 sm:p-5">
                  <pre className="text-sm font-mono leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
                    {kanbanModal.body}
                  </pre>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSaveKanbanModal} className="p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <label
                      htmlFor="kanban-prompt-name"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Prompt Name
                    </label>
                    <input
                      id="kanban-prompt-name"
                      type="text"
                      value={kanbanModal.name}
                      onChange={(e) =>
                        setKanbanModal((prev) =>
                          prev ? { ...prev, name: e.target.value } : null
                        )
                      }
                      autoFocus
                      placeholder="Prompt name..."
                      className="w-full px-3.5 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="kanban-prompt-column"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                    >
                      Column
                    </label>
                    <select
                      id="kanban-prompt-column"
                      value={kanbanModal.columnId}
                      onChange={(e) =>
                        setKanbanModal((prev) =>
                          prev ? { ...prev, columnId: e.target.value } : null
                        )
                      }
                      className="w-full px-3 py-2.5 rounded-lg text-sm bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
                    >
                      {prompts.columns.map((col) => (
                        <option key={col.id} value={col.id}>
                          {col.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="kanban-prompt-body"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    Prompt Body
                  </label>
                  <textarea
                    id="kanban-prompt-body"
                    value={kanbanModal.body}
                    onChange={(e) =>
                      setKanbanModal((prev) =>
                        prev ? { ...prev, body: e.target.value } : null
                      )
                    }
                    rows={9}
                    placeholder="Write or paste the prompt text here..."
                    className="w-full px-3.5 py-3 rounded-lg text-sm font-mono leading-relaxed bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 resize-y"
                  />
                </div>

                {kanbanModalError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                    {kanbanModalError}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      if (kanbanModal.mode === 'edit' && kanbanModal.promptId) {
                        const original = prompts.kanbanPrompts.find(
                          (p) => p.id === kanbanModal.promptId
                        );
                        if (original) {
                          setKanbanModal({
                            mode: 'view',
                            promptId: original.id,
                            columnId: original.columnId,
                            name: original.name,
                            body: original.body,
                          });
                          setKanbanModalError(null);
                          return;
                        }
                      }
                      setKanbanModal(null);
                    }}
                    className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                  >
                    <Check className="w-4 h-4" />
                    <span>Save Prompt</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
