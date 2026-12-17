import React, { useCallback, useEffect, useState } from 'react';
import { Layers, Network } from 'lucide-react';
import type { FlowPosition, PromptItem } from '../types/vault';
import { getNextDefaultFlowPosition } from '../services/promptUtils';
import { PromptFlowCanvas } from './PromptFlowCanvas';
import { PromptStorageView } from './PromptStorageView';
import {
  PromptEditorModal,
  type PromptDraftPayload,
} from './PromptEditorModal';

export type PromptsSubPage = 'flow' | 'storage';

export interface PromptFocusTarget {
  id: string;
  subPage: PromptsSubPage;
  nonce: number;
}

interface PromptsSectionProps {
  prompts: PromptItem[];
  onSavePrompts: (next: PromptItem[], immediate?: boolean) => void;
  focusTarget?: PromptFocusTarget | null;
}

export const PromptsSection: React.FC<PromptsSectionProps> = ({
  prompts,
  onSavePrompts,
  focusTarget,
}) => {
  const [subPage, setSubPage] = useState<PromptsSubPage>('flow');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPromptId, setEditingPromptId] = useState<string | null>(null);
  const [modalDefaultInFlow, setModalDefaultInFlow] = useState(true);
  const [pendingCreatePos, setPendingCreatePos] =
    useState<FlowPosition | null>(null);
  const [flowFocusRequest, setFlowFocusRequest] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const [highlightedStorageId, setHighlightedStorageId] = useState<
    string | null
  >(null);
  const [isFlowFullscreen, setIsFlowFullscreen] = useState(false);

  const editingPrompt = editingPromptId
    ? prompts.find((p) => p.id === editingPromptId) ?? null
    : null;

  useEffect(() => {
    if (!isFlowFullscreen || subPage !== 'flow' || modalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFlowFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFlowFullscreen, subPage, modalOpen]);

  // Deep-link from Global Search
  useEffect(() => {
    if (!focusTarget) return;
    setSubPage(focusTarget.subPage);
    if (focusTarget.subPage === 'flow') {
      setHighlightedStorageId(null);
      setFlowFocusRequest({ id: focusTarget.id, nonce: focusTarget.nonce });
    } else {
      setHighlightedStorageId(focusTarget.id);
      const found = prompts.find((p) => p.id === focusTarget.id);
      if (found) {
        setEditingPromptId(found.id);
        setModalDefaultInFlow(found.inFlow);
        setPendingCreatePos(null);
        setModalOpen(true);
      }
    }
  }, [focusTarget, prompts]);

  const openCreateModal = useCallback(
    (defaultInFlow: boolean, initialPos?: FlowPosition) => {
      setEditingPromptId(null);
      setModalDefaultInFlow(defaultInFlow);
      setPendingCreatePos(initialPos ?? null);
      setModalOpen(true);
    },
    []
  );

  const openEditModal = useCallback((prompt: PromptItem) => {
    setEditingPromptId(prompt.id);
    setModalDefaultInFlow(prompt.inFlow);
    setPendingCreatePos(null);
    setModalOpen(true);
  }, []);

  const handleSavePrompt = useCallback(
    (draft: PromptDraftPayload, existingId?: string) => {
      const now = Date.now();
      if (!existingId) {
        const newPrompt: PromptItem = {
          id: `pr_${crypto.randomUUID()}`,
          title: draft.title,
          body: draft.body,
          color: draft.color,
          inFlow: draft.inFlow,
          flowPosition:
            pendingCreatePos ?? getNextDefaultFlowPosition(prompts),
          connections: [],
          createdAt: now,
          updatedAt: now,
        };
        onSavePrompts([newPrompt, ...prompts], true);
        setPendingCreatePos(null);
        return;
      }

      const existing = prompts.find((p) => p.id === existingId);
      if (!existing) return;

      const movedToFlow = !existing.inFlow && draft.inFlow;
      const removedFromFlow = existing.inFlow && !draft.inFlow;

      const nextPrompts = prompts.map((p) => {
        if (p.id === existingId) {
          return {
            ...p,
            title: draft.title,
            body: draft.body,
            color: draft.color,
            inFlow: draft.inFlow,
            flowPosition: movedToFlow
              ? getNextDefaultFlowPosition(prompts)
              : p.flowPosition,
            connections: removedFromFlow ? [] : p.connections,
            updatedAt: now,
          };
        }
        if (removedFromFlow && p.connections.includes(existingId)) {
          return {
            ...p,
            connections: p.connections.filter((tid) => tid !== existingId),
            updatedAt: now,
          };
        }
        return p;
      });

      onSavePrompts(nextPrompts, true);
    },
    [prompts, pendingCreatePos, onSavePrompts]
  );

  const handleDeletePrompt = useCallback(
    (id: string) => {
      const now = Date.now();
      const next = prompts
        .filter((p) => p.id !== id)
        .map((p) =>
          p.connections.includes(id)
            ? {
                ...p,
                connections: p.connections.filter((tid) => tid !== id),
                updatedAt: now,
              }
            : p
        );
      onSavePrompts(next, true);
    },
    [prompts, onSavePrompts]
  );

  const handleToggleInFlow = useCallback(
    (id: string) => {
      const target = prompts.find((p) => p.id === id);
      if (!target) return;

      const now = Date.now();
      const nextInFlow = !target.inFlow;

      const next = prompts.map((p) => {
        if (p.id === id) {
          return {
            ...p,
            inFlow: nextInFlow,
            flowPosition: nextInFlow
              ? getNextDefaultFlowPosition(prompts)
              : p.flowPosition,
            connections: nextInFlow ? p.connections : [],
            updatedAt: now,
          };
        }
        if (!nextInFlow && p.connections.includes(id)) {
          return {
            ...p,
            connections: p.connections.filter((tid) => tid !== id),
            updatedAt: now,
          };
        }
        return p;
      });

      onSavePrompts(next, true);
    },
    [prompts, onSavePrompts]
  );

  const handleMoveNode = useCallback(
    (id: string, position: FlowPosition) => {
      const now = Date.now();
      const next = prompts.map((p) =>
        p.id === id ? { ...p, flowPosition: position, updatedAt: now } : p
      );
      onSavePrompts(next, true);
    },
    [prompts, onSavePrompts]
  );

  const handleChangeColor = useCallback(
    (id: string, color: string) => {
      const now = Date.now();
      const next = prompts.map((p) =>
        p.id === id ? { ...p, color, updatedAt: now } : p
      );
      onSavePrompts(next, true);
    },
    [prompts, onSavePrompts]
  );

  const handleConnectNodes = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      const source = prompts.find((p) => p.id === sourceId && p.inFlow);
      const target = prompts.find((p) => p.id === targetId && p.inFlow);
      if (!source || !target) return;
      if (source.connections.includes(targetId)) return;

      const now = Date.now();
      const next = prompts.map((p) =>
        p.id === sourceId
          ? {
              ...p,
              connections: [...p.connections, targetId],
              updatedAt: now,
            }
          : p
      );
      onSavePrompts(next, true);
    },
    [prompts, onSavePrompts]
  );

  const handleRemoveConnection = useCallback(
    (sourceId: string, targetId: string) => {
      const now = Date.now();
      const next = prompts.map((p) =>
        p.id === sourceId && p.connections.includes(targetId)
          ? {
              ...p,
              connections: p.connections.filter((tid) => tid !== targetId),
              updatedAt: now,
            }
          : p
      );
      onSavePrompts(next, true);
    },
    [prompts, onSavePrompts]
  );

  return (
    <div className="space-y-4">
      {/* Top Header + [Flow] [Storage] Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Prompts
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {subPage === 'flow'
              ? 'Design visual prompt systems with draggable nodes and directional connections.'
              : 'Browse all saved prompts by title — toggle any prompt into or out of Flow.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Prompts view switcher"
          className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'flow'}
            onClick={() => setSubPage('flow')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              subPage === 'flow'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Network className="w-4 h-4" />
            <span>Flow</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subPage === 'storage'}
            onClick={() => {
              setIsFlowFullscreen(false);
              setSubPage('storage');
            }}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
              subPage === 'storage'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Storage</span>
          </button>
        </div>
      </div>

      {/* Sub-page 1: Flow Canvas */}
      {subPage === 'flow' && (
        <PromptFlowCanvas
          prompts={prompts}
          focusNodeRequest={flowFocusRequest}
          isFullscreen={isFlowFullscreen}
          onToggleFullscreen={() => setIsFlowFullscreen((v) => !v)}
          onCreatePrompt={(pos) => openCreateModal(true, pos)}
          onEditPrompt={openEditModal}
          onMoveNode={handleMoveNode}
          onChangeColor={handleChangeColor}
          onToggleStandalone={handleToggleInFlow}
          onDeletePrompt={handleDeletePrompt}
          onConnectNodes={handleConnectNodes}
          onRemoveConnection={handleRemoveConnection}
        />
      )}

      {/* Sub-page 2: Storage Library */}
      {subPage === 'storage' && (
        <PromptStorageView
          prompts={prompts}
          highlightedPromptId={highlightedStorageId}
          onOpenCreate={() => openCreateModal(false)}
          onOpenEdit={openEditModal}
          onToggleInFlow={handleToggleInFlow}
          onDeletePrompt={handleDeletePrompt}
        />
      )}

      {/* Shared Prompt Create / Edit Modal */}
      <PromptEditorModal
        isOpen={modalOpen}
        prompt={editingPrompt}
        allPrompts={prompts}
        defaultInFlow={modalDefaultInFlow}
        onClose={() => {
          setModalOpen(false);
          setEditingPromptId(null);
          setPendingCreatePos(null);
        }}
        onSave={handleSavePrompt}
        onDelete={handleDeletePrompt}
        onRemoveConnection={handleRemoveConnection}
      />
    </div>
  );
};
