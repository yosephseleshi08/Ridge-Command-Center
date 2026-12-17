import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  GitBranch,
  Palette,
  Trash2,
  X,
} from 'lucide-react';
import type { PromptItem } from '../types/vault';
import {
  DEFAULT_FLOW_COLOR,
  DEFAULT_STANDALONE_COLOR,
  PROMPT_COLOR_PALETTE,
  hexToRgba,
} from '../services/promptUtils';

export interface PromptDraftPayload {
  title: string;
  body: string;
  color: string;
  inFlow: boolean;
}

interface PromptEditorModalProps {
  isOpen: boolean;
  prompt: PromptItem | null;
  allPrompts: PromptItem[];
  defaultInFlow: boolean;
  onClose: () => void;
  onSave: (draft: PromptDraftPayload, existingId?: string) => void;
  onDelete?: (id: string) => void;
  onRemoveConnection?: (sourceId: string, targetId: string) => void;
}

export const PromptEditorModal: React.FC<PromptEditorModalProps> = ({
  isOpen,
  prompt,
  allPrompts,
  defaultInFlow,
  onClose,
  onSave,
  onDelete,
  onRemoveConnection,
}) => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [color, setColor] = useState(DEFAULT_FLOW_COLOR);
  const [inFlow, setInFlow] = useState(defaultInFlow);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (prompt) {
      setTitle(prompt.title);
      setBody(prompt.body);
      setColor(prompt.color);
      setInFlow(prompt.inFlow);
    } else {
      setTitle('');
      setBody('');
      setColor(defaultInFlow ? DEFAULT_FLOW_COLOR : DEFAULT_STANDALONE_COLOR);
      setInFlow(defaultInFlow);
    }
    setError(null);
    setConfirmDelete(false);
    setCopied(false);
  }, [isOpen, prompt, defaultInFlow]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const linkedPrompts = useMemo(() => {
    if (!prompt) return { outgoing: [] as PromptItem[], incoming: [] as PromptItem[] };
    const byId = new Map(allPrompts.map((p) => [p.id, p]));
    const outgoing = prompt.connections
      .map((tid) => byId.get(tid))
      .filter((p): p is PromptItem => Boolean(p && p.inFlow));
    const incoming = allPrompts.filter(
      (p) => p.inFlow && p.id !== prompt.id && p.connections.includes(prompt.id)
    );
    return { outgoing, incoming };
  }, [prompt, allPrompts]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    if (!body.trim()) return;
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Enter a title for this prompt.');
      return;
    }
    onSave(
      {
        title: trimmedTitle,
        body: body.trim(),
        color,
        inFlow,
      },
      prompt?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="prompt-editor-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-3 h-3 rounded-full shrink-0"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 10px ${hexToRgba(color, 0.55)}`,
              }}
            />
            <h2
              id="prompt-editor-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {prompt ? 'Edit Prompt' : 'New Prompt'}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {body.trim().length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0D12] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Prompt</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close prompt editor"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Form */}
        <form
          id="prompt-editor-form"
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <label
              htmlFor="prompt-modal-title-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Prompt Title
            </label>
            <input
              id="prompt-modal-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              placeholder="Give this prompt a short, scannable title..."
              className="w-full px-3.5 py-2.5 rounded-lg text-sm font-medium bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="prompt-modal-body-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300"
            >
              Prompt Text
            </label>
            <textarea
              id="prompt-modal-body-input"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={8}
              placeholder="Write or paste the full prompt text here..."
              className="w-full px-3.5 py-3 rounded-lg text-sm font-mono leading-relaxed bg-slate-50 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-slate-600 resize-y"
            />
          </div>

          {/* Node Color & Flow Membership */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-2 rounded-xl p-3.5 bg-slate-50/80 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-slate-400" />
                  <span>Node Color</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400 uppercase">
                  {color}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {PROMPT_COLOR_PALETTE.map((swatch) => {
                  const selected =
                    color.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => setColor(swatch.hex)}
                      aria-label={`Select ${swatch.label} color`}
                      title={swatch.label}
                      className={`w-6 h-6 rounded-full transition-transform flex items-center justify-center ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-[#0B0D12] scale-110'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected && (
                        <Check className="w-3 h-3 text-white stroke-[2.5]" />
                      )}
                    </button>
                  );
                })}

                <label
                  title="Pick custom color"
                  className="w-6 h-6 rounded-full border border-dashed border-slate-400 dark:border-slate-600 flex items-center justify-center cursor-pointer hover:border-slate-700 dark:hover:border-slate-300 overflow-hidden relative"
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    aria-label="Custom color picker"
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2 rounded-xl p-3.5 bg-slate-50/80 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                  <GitBranch className="w-3.5 h-3.5 text-slate-400" />
                  <span>Include in Flow</span>
                </span>

                <button
                  type="button"
                  role="switch"
                  aria-checked={inFlow}
                  onClick={() => setInFlow((v) => !v)}
                  className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    inFlow
                      ? 'bg-indigo-600 justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-4.5 h-4.5 rounded-full bg-white shadow-xs" />
                </button>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {inFlow
                  ? 'Appears as a draggable node on the Flow canvas and in Storage.'
                  : 'Standalone prompt — stored only in the Storage library.'}
              </p>
            </div>
          </div>

          {/* Connections Overview (when editing an existing inFlow prompt) */}
          {prompt &&
            inFlow &&
            (linkedPrompts.outgoing.length > 0 ||
              linkedPrompts.incoming.length > 0) && (
              <div className="rounded-xl p-3.5 bg-slate-50/80 dark:bg-[#0B0D12] border border-slate-200 dark:border-slate-800 space-y-2.5">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Flow Connections
                </p>

                {linkedPrompts.outgoing.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Connects out to
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {linkedPrompts.outgoing.map((target) => (
                        <div
                          key={target.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[180px]">
                            {target.title}
                          </span>
                          {onRemoveConnection && (
                            <button
                              type="button"
                              onClick={() =>
                                onRemoveConnection(prompt.id, target.id)
                              }
                              aria-label={`Disconnect from ${target.title}`}
                              className="p-0.5 text-slate-400 hover:text-rose-500 transition-colors"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {linkedPrompts.incoming.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">
                      Receives from
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {linkedPrompts.incoming.map((source) => (
                        <div
                          key={source.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-white dark:bg-[#131720] border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          <span className="truncate max-w-[180px]">
                            {source.title}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          {onRemoveConnection && (
                            <button
                              type="button"
                              onClick={() =>
                                onRemoveConnection(source.id, prompt.id)
                              }
                              aria-label={`Disconnect from ${source.title}`}
                              className="p-0.5 text-slate-400 hover:text-rose-500 transition-colors"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

          {error && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
              {error}
            </p>
          )}
        </form>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0D12]/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
          {prompt && onDelete ? (
            !confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  Delete prompt?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onDelete(prompt.id);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-rose-600 text-white hover:bg-rose-700 transition-colors whitespace-nowrap"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            )
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="prompt-editor-form"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>{prompt ? 'Save Changes' : 'Create Prompt'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
