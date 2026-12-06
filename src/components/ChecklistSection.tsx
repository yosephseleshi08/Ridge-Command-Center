import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ClipboardCheck,
  FileUp,
  GripVertical,
  ListChecks,
  Pencil,
  Plus,
  Settings,
} from 'lucide-react';
import type { ChecklistCollection, ChecklistTask } from '../types/vault';
import {
  parseMarkdownChecklists,
  readMarkdownFile,
  type ParsedChecklistDraft,
} from '../services/markdownImport';
import { MarkdownImportModal } from './MarkdownImportModal';
import { ChecklistEditorModal } from './ChecklistEditorModal';

interface ChecklistSectionProps {
  checklists: ChecklistCollection[];
  onSaveChecklists: (next: ChecklistCollection[], immediate?: boolean) => void;
  focusedChecklistId?: string | null;
}

type ChecklistSubPage = 'workspace' | 'editor';

export const ChecklistSection: React.FC<ChecklistSectionProps> = ({
  checklists,
  onSaveChecklists,
  focusedChecklistId,
}) => {
  const [subPage, setSubPage] = useState<ChecklistSubPage>('workspace');
  const [workspaceChecklistId, setWorkspaceChecklistId] = useState<
    string | null
  >(null);
  const [editorModalChecklistId, setEditorModalChecklistId] = useState<
    string | null
  >(null);

  // Editor creation & markdown import state
  const [creatingList, setCreatingList] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    checklists: ParsedChecklistDraft[];
  } | null>(null);

  // Workspace HTML5 drag-and-drop state (tasks)
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);

  // Checklist list/grid HTML5 drag-and-drop state
  const [draggedChecklistId, setDraggedChecklistId] = useState<string | null>(
    null
  );
  const [checklistDropTarget, setChecklistDropTarget] = useState<{
    id: string;
    position: 'above' | 'below';
  } | null>(null);

  useEffect(() => {
    if (focusedChecklistId) {
      const exists = checklists.some((c) => c.id === focusedChecklistId);
      if (exists) {
        setSubPage('workspace');
        setWorkspaceChecklistId(focusedChecklistId);
      }
    }
  }, [focusedChecklistId, checklists]);

  useEffect(() => {
    if (
      workspaceChecklistId &&
      !checklists.some((c) => c.id === workspaceChecklistId)
    ) {
      setWorkspaceChecklistId(null);
    }
  }, [checklists, workspaceChecklistId]);

  useEffect(() => {
    if (
      editorModalChecklistId &&
      !checklists.some((c) => c.id === editorModalChecklistId)
    ) {
      setEditorModalChecklistId(null);
    }
  }, [checklists, editorModalChecklistId]);

  const activeWorkspaceChecklist = useMemo(
    () => checklists.find((c) => c.id === workspaceChecklistId) ?? null,
    [checklists, workspaceChecklistId]
  );

  const activeEditorChecklist = useMemo(
    () => checklists.find((c) => c.id === editorModalChecklistId) ?? null,
    [checklists, editorModalChecklistId]
  );

  // Shared state mutations (instantly syncs both Workspace & Editor + persists)
  const updateChecklistTasks = (
    checklistId: string,
    updater: (tasks: ChecklistTask[]) => ChecklistTask[],
    immediate = true
  ) => {
    const next = checklists.map((list) =>
      list.id === checklistId
        ? { ...list, tasks: updater(list.tasks), updatedAt: Date.now() }
        : list
    );
    onSaveChecklists(next, immediate);
  };

  const handleCreateChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newListTitle.trim();
    if (!title) return;
    const now = Date.now();
    const created: ChecklistCollection = {
      id: `chk_${crypto.randomUUID()}`,
      title,
      tasks: [],
      createdAt: now,
      updatedAt: now,
    };
    onSaveChecklists([created, ...checklists], true);
    setNewListTitle('');
    setCreatingList(false);
    setEditorModalChecklistId(created.id);
  };

  const handleRenameChecklist = (id: string, title: string) => {
    const next = checklists.map((list) =>
      list.id === id ? { ...list, title, updatedAt: Date.now() } : list
    );
    onSaveChecklists(next, true);
  };

  const handleDeleteChecklist = (id: string) => {
    const next = checklists.filter((list) => list.id !== id);
    onSaveChecklists(next, true);
  };

  const handleAddTask = (checklistId: string, title: string) => {
    const task: ChecklistTask = {
      id: `task_${crypto.randomUUID()}`,
      title,
      completed: false,
      createdAt: Date.now(),
    };
    updateChecklistTasks(checklistId, (tasks) => [...tasks, task], true);
  };

  const handleToggleTask = (checklistId: string, taskId: string) => {
    updateChecklistTasks(
      checklistId,
      (tasks) =>
        tasks.map((t) =>
          t.id === taskId ? { ...t, completed: !t.completed } : t
        ),
      true
    );
  };

  const handleRenameTask = (
    checklistId: string,
    taskId: string,
    title: string
  ) => {
    updateChecklistTasks(
      checklistId,
      (tasks) =>
        tasks.map((t) => (t.id === taskId ? { ...t, title } : t)),
      true
    );
  };

  const handleDeleteTask = (checklistId: string, taskId: string) => {
    updateChecklistTasks(
      checklistId,
      (tasks) => tasks.filter((t) => t.id !== taskId),
      true
    );
  };

  const handleReorderTasks = (
    checklistId: string,
    reorderedTasks: ChecklistTask[]
  ) => {
    updateChecklistTasks(checklistId, () => reorderedTasks, true);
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
      const parsed = parseMarkdownChecklists(text, file.name);
      setImportPreview({
        fileName: file.name,
        checklists: parsed,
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
    const selectedDrafts = importPreview.checklists.filter(
      (c) =>
        c.selected &&
        c.title.trim().length > 0 &&
        c.tasks.some((t) => t.selected)
    );
    if (selectedDrafts.length === 0) return;

    const baseTime = Date.now();
    const createdCollections: ChecklistCollection[] = selectedDrafts.map(
      (draft, listIdx) => {
        const listTime = baseTime + listIdx * 100;
        const selectedTasks = draft.tasks.filter((t) => t.selected);
        return {
          id: `chk_${crypto.randomUUID()}`,
          title: draft.title.trim(),
          tasks: selectedTasks.map((t, taskIdx) => ({
            id: `task_${crypto.randomUUID()}`,
            title: t.title,
            completed: t.completed,
            createdAt: listTime + taskIdx,
          })),
          createdAt: listTime,
          updatedAt: listTime,
        };
      }
    );

    onSaveChecklists([...createdCollections, ...checklists], true);
    setImportPreview(null);
    if (createdCollections.length === 1) {
      setEditorModalChecklistId(createdCollections[0].id);
    }
  };

  // Workspace drag-and-drop handlers
  const handleWorkspaceDragStart = (e: React.DragEvent, taskId: string) => {
    setDraggedTaskId(taskId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleWorkspaceDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!draggedTaskId || draggedTaskId === targetId) {
      if (dropTarget) setDropTarget(null);
      return;
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';
    if (
      dropTarget?.id !== targetId ||
      dropTarget?.position !== position
    ) {
      setDropTarget({ id: targetId, position });
    }
  };

  const handleWorkspaceDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!activeWorkspaceChecklist) return;
    const sourceId = draggedTaskId || e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === targetId) {
      setDraggedTaskId(null);
      setDropTarget(null);
      return;
    }

    const fromIndex = activeWorkspaceChecklist.tasks.findIndex(
      (t) => t.id === sourceId
    );
    const targetIndex = activeWorkspaceChecklist.tasks.findIndex(
      (t) => t.id === targetId
    );
    if (fromIndex === -1 || targetIndex === -1) {
      setDraggedTaskId(null);
      setDropTarget(null);
      return;
    }

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const position = e.clientY < rect.top + rect.height / 2 ? 'above' : 'below';

    const updated = [...activeWorkspaceChecklist.tasks];
    const [moved] = updated.splice(fromIndex, 1);
    const adjustedTargetIndex = updated.findIndex((t) => t.id === targetId);
    const insertAt =
      position === 'above' ? adjustedTargetIndex : adjustedTargetIndex + 1;
    updated.splice(insertAt, 0, moved);

    handleReorderTasks(activeWorkspaceChecklist.id, updated);
    setDraggedTaskId(null);
    setDropTarget(null);
  };

  const handleWorkspaceDragEnd = () => {
    setDraggedTaskId(null);
    setDropTarget(null);
  };

  // Checklist drag-and-drop handlers (Workspace list & Editor grid)
  const handleChecklistDragStart = (
    e: React.DragEvent,
    checklistId: string
  ) => {
    setDraggedChecklistId(checklistId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', checklistId);
  };

  const handleChecklistDragOver = (
    e: React.DragEvent,
    targetId: string,
    axis: 'vertical' | 'horizontal'
  ) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!draggedChecklistId || draggedChecklistId === targetId) {
      if (checklistDropTarget) setChecklistDropTarget(null);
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
      checklistDropTarget?.id !== targetId ||
      checklistDropTarget?.position !== position
    ) {
      setChecklistDropTarget({ id: targetId, position });
    }
  };

  const handleChecklistDrop = (
    e: React.DragEvent,
    targetId: string,
    axis: 'vertical' | 'horizontal'
  ) => {
    e.preventDefault();
    const sourceId =
      draggedChecklistId || e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === targetId) {
      setDraggedChecklistId(null);
      setChecklistDropTarget(null);
      return;
    }

    const fromIndex = checklists.findIndex((c) => c.id === sourceId);
    const targetIndex = checklists.findIndex((c) => c.id === targetId);
    if (fromIndex === -1 || targetIndex === -1) {
      setDraggedChecklistId(null);
      setChecklistDropTarget(null);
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

    const updated = [...checklists];
    const [moved] = updated.splice(fromIndex, 1);
    const adjustedTargetIndex = updated.findIndex((c) => c.id === targetId);
    const insertAt =
      position === 'above' ? adjustedTargetIndex : adjustedTargetIndex + 1;
    updated.splice(insertAt, 0, moved);

    onSaveChecklists(updated, true);
    setDraggedChecklistId(null);
    setChecklistDropTarget(null);
  };

  const handleChecklistDragEnd = () => {
    setDraggedChecklistId(null);
    setChecklistDropTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Top Header + Workspace / Editor Sub-Navigation Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Checklist
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {subPage === 'workspace'
              ? 'Focus on checking off tasks and dragging them into order.'
              : 'Create, rename, organize, and delete your checklists.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Checklist sub-pages"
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
          {checklists.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <ListChecks className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No checklists available yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Switch to the Editor tab to create or import your first checklist.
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
          ) : activeWorkspaceChecklist ? (
            /* Focused Task View for the selected checklist */
            <div className="bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 rounded-xl shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setWorkspaceChecklistId(null)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>All Checklists</span>
                </button>

                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                  {
                    activeWorkspaceChecklist.tasks.filter((t) => t.completed)
                      .length
                  }{' '}
                  / {activeWorkspaceChecklist.tasks.length} completed
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                    {activeWorkspaceChecklist.title}
                  </h2>
                  {activeWorkspaceChecklist.tasks.length > 1 && (
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      Drag tasks to reorder
                    </span>
                  )}
                </div>

                {activeWorkspaceChecklist.tasks.length > 0 && (
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{
                        width: `${Math.round(
                          (activeWorkspaceChecklist.tasks.filter(
                            (t) => t.completed
                          ).length /
                            activeWorkspaceChecklist.tasks.length) *
                            100
                        )}%`,
                      }}
                    />
                  </div>
                )}
              </div>

              {activeWorkspaceChecklist.tasks.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    This checklist has no tasks yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubPage('editor');
                      setEditorModalChecklistId(activeWorkspaceChecklist.id);
                    }}
                    className="text-xs font-medium text-slate-700 dark:text-slate-300 underline underline-offset-2"
                  >
                    Add tasks in Editor
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {activeWorkspaceChecklist.tasks.map((task) => {
                    const isDragging = draggedTaskId === task.id;
                    const showDropAbove =
                      dropTarget?.id === task.id &&
                      dropTarget.position === 'above';
                    const showDropBelow =
                      dropTarget?.id === task.id &&
                      dropTarget.position === 'below';

                    return (
                      <li
                        key={task.id}
                        draggable
                        onDragStart={(e) => handleWorkspaceDragStart(e, task.id)}
                        onDragOver={(e) => handleWorkspaceDragOver(e, task.id)}
                        onDrop={(e) => handleWorkspaceDrop(e, task.id)}
                        onDragEnd={handleWorkspaceDragEnd}
                        className={`py-3.5 px-2 -mx-2 rounded-lg flex items-center gap-3 select-none transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/30 ${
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
                        <span
                          aria-hidden="true"
                          title="Drag to reorder"
                          className="text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>

                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={task.completed}
                          aria-label={`Mark "${task.title}" as ${
                            task.completed ? 'incomplete' : 'completed'
                          }`}
                          onClick={() =>
                            handleToggleTask(
                              activeWorkspaceChecklist.id,
                              task.id
                            )
                          }
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            task.completed
                              ? 'bg-emerald-600 border-emerald-600 text-white dark:bg-emerald-500 dark:border-emerald-500'
                              : 'bg-white dark:bg-[#0B0D12] border-slate-300 dark:border-slate-700 hover:border-slate-500 dark:hover:border-slate-500'
                          }`}
                        >
                          {task.completed && (
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                          )}
                        </button>

                        <span
                          onClick={() =>
                            handleToggleTask(
                              activeWorkspaceChecklist.id,
                              task.id
                            )
                          }
                          className={`flex-1 text-sm cursor-pointer break-words transition-colors ${
                            task.completed
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {task.title}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            /* Clean Draggable List of Checklists */
            <div className="space-y-3">
              {checklists.length > 1 && (
                <div className="flex justify-end">
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    Drag checklists to reorder
                  </span>
                </div>
              )}

              <div className="space-y-2.5">
                {checklists.map((list) => {
                  const totalCount = list.tasks.length;
                  const doneCount = list.tasks.filter((t) => t.completed).length;
                  const pct =
                    totalCount > 0
                      ? Math.round((doneCount / totalCount) * 100)
                      : 0;
                  const isDragging = draggedChecklistId === list.id;
                  const showDropAbove =
                    checklistDropTarget?.id === list.id &&
                    checklistDropTarget.position === 'above';
                  const showDropBelow =
                    checklistDropTarget?.id === list.id &&
                    checklistDropTarget.position === 'below';

                  return (
                    <div
                      key={list.id}
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => handleChecklistDragStart(e, list.id)}
                      onDragOver={(e) =>
                        handleChecklistDragOver(e, list.id, 'vertical')
                      }
                      onDrop={(e) =>
                        handleChecklistDrop(e, list.id, 'vertical')
                      }
                      onDragEnd={handleChecklistDragEnd}
                      onClick={() => setWorkspaceChecklistId(list.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setWorkspaceChecklistId(list.id);
                        }
                      }}
                      className={`w-full text-left rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 p-4 sm:p-5 shadow-xs transition-colors flex items-center justify-between gap-3 cursor-pointer group ${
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
                      <span
                        aria-hidden="true"
                        title="Drag to reorder"
                        onClick={(e) => e.stopPropagation()}
                        className="text-slate-300 dark:text-slate-600 hover:text-slate-500 dark:hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-4 h-4" />
                      </span>

                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-base font-medium text-slate-900 dark:text-slate-100 truncate">
                            {list.title}
                          </p>
                          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {totalCount === 0
                              ? 'No tasks'
                              : `${doneCount} / ${totalCount} done`}
                          </span>
                        </div>

                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 transition-all duration-200"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0 transition-colors" />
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
              {checklists.length}{' '}
              {checklists.length === 1 ? 'Checklist' : 'Checklists'} · Drag or
              click any card to edit
            </p>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                id="checklist-md-file-input"
                type="file"
                accept=".md,.markdown,.txt,text/markdown,text/plain"
                onChange={(e) => void handleMarkdownFileChange(e)}
                className="sr-only"
              />
              <label
                htmlFor="checklist-md-file-input"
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
                onClick={() => setCreatingList(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>New Checklist</span>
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

          {creatingList && (
            <form
              onSubmit={handleCreateChecklist}
              className="flex flex-wrap items-center gap-2 p-4 rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-xs"
            >
              <input
                type="text"
                value={newListTitle}
                onChange={(e) => setNewListTitle(e.target.value)}
                autoFocus
                placeholder="Checklist title (e.g., Weekend Groceries, Packing List)"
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
                    setCreatingList(false);
                    setNewListTitle('');
                  }}
                  className="px-3 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {checklists.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-800 bg-white/70 dark:bg-[#131720]/60 p-12 text-center">
              <ListChecks className="w-9 h-9 mx-auto mb-3 text-slate-400 dark:text-slate-500" />
              <h2 className="text-base font-medium text-slate-900 dark:text-slate-100 mb-1">
                No checklists yet
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mb-5">
                Create a checklist from scratch or import one from a Markdown file.
              </p>
              <button
                type="button"
                onClick={() => setCreatingList(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Create Checklist</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {checklists.map((list) => {
                const totalCount = list.tasks.length;
                const doneCount = list.tasks.filter((t) => t.completed).length;
                const pct =
                  totalCount > 0
                    ? Math.round((doneCount / totalCount) * 100)
                    : 0;
                const isDragging = draggedChecklistId === list.id;
                const isDropTarget = checklistDropTarget?.id === list.id;

                return (
                  <div
                    key={list.id}
                    role="button"
                    tabIndex={0}
                    draggable
                    onDragStart={(e) => handleChecklistDragStart(e, list.id)}
                    onDragOver={(e) =>
                      handleChecklistDragOver(e, list.id, 'horizontal')
                    }
                    onDrop={(e) =>
                      handleChecklistDrop(e, list.id, 'horizontal')
                    }
                    onDragEnd={handleChecklistDragEnd}
                    onClick={() => setEditorModalChecklistId(list.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setEditorModalChecklistId(list.id);
                      }
                    }}
                    className={`text-left rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 p-5 shadow-xs transition-colors flex flex-col justify-between gap-4 cursor-pointer group ${
                      isDragging ? 'opacity-45' : ''
                    } ${
                      isDropTarget
                        ? 'ring-2 ring-slate-900/40 dark:ring-slate-100/40'
                        : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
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
                          {list.title}
                        </h3>
                      </div>

                      <span className="p-1.5 rounded-lg text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 group-hover:bg-slate-100 dark:group-hover:bg-slate-800 shrink-0 transition-colors">
                        <Pencil className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    <div className="w-full space-y-2">
                      <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {totalCount} {totalCount === 1 ? 'task' : 'tasks'}
                        </span>
                        <span>
                          {totalCount === 0
                            ? 'Empty'
                            : `${doneCount} completed`}
                        </span>
                      </div>

                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-200"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Editor Modal */}
      <ChecklistEditorModal
        checklist={activeEditorChecklist}
        onClose={() => setEditorModalChecklistId(null)}
        onRenameChecklist={handleRenameChecklist}
        onAddTask={handleAddTask}
        onToggleTask={handleToggleTask}
        onRenameTask={handleRenameTask}
        onDeleteTask={handleDeleteTask}
        onReorderTasks={handleReorderTasks}
        onDeleteChecklist={handleDeleteChecklist}
      />

      {/* Markdown Import Preview Modal */}
      <MarkdownImportModal
        mode="checklist"
        isOpen={Boolean(importPreview)}
        fileName={importPreview?.fileName ?? ''}
        checklists={importPreview?.checklists ?? []}
        onChangeChecklistTitle={(checklistId, title) =>
          setImportPreview((prev) =>
            prev
              ? {
                  ...prev,
                  checklists: prev.checklists.map((c) =>
                    c.id === checklistId ? { ...c, title } : c
                  ),
                }
              : null
          )
        }
        onToggleChecklist={(checklistId) =>
          setImportPreview((prev) =>
            prev
              ? {
                  ...prev,
                  checklists: prev.checklists.map((c) =>
                    c.id === checklistId
                      ? { ...c, selected: !c.selected }
                      : c
                  ),
                }
              : null
          )
        }
        onToggleTask={(checklistId, taskId) =>
          setImportPreview((prev) =>
            prev
              ? {
                  ...prev,
                  checklists: prev.checklists.map((c) =>
                    c.id === checklistId
                      ? {
                          ...c,
                          tasks: c.tasks.map((t) =>
                            t.id === taskId
                              ? { ...t, selected: !t.selected }
                              : t
                          ),
                        }
                      : c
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
                  checklists: prev.checklists.map((c) => ({
                    ...c,
                    selected,
                    tasks: c.tasks.map((t) => ({ ...t, selected })),
                  })),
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
