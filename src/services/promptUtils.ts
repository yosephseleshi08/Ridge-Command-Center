import type { FlowPosition, PromptItem } from '../types/vault';

export interface PromptColorOption {
  label: string;
  hex: string;
}

export const PROMPT_COLOR_PALETTE: PromptColorOption[] = [
  { label: 'Indigo', hex: '#6366f1' },
  { label: 'Cyan', hex: '#06b6d4' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Amber', hex: '#f59e0b' },
  { label: 'Rose', hex: '#f43f5e' },
  { label: 'Violet', hex: '#8b5cf6' },
  { label: 'Slate', hex: '#64748b' },
];

export const DEFAULT_FLOW_COLOR = '#6366f1';
export const DEFAULT_STANDALONE_COLOR = '#64748b';

interface LegacyKanbanPrompt {
  id?: unknown;
  columnId?: unknown;
  name?: unknown;
  body?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface LegacyListPrompt {
  id?: unknown;
  name?: unknown;
  body?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

interface LegacyPromptVault {
  columns?: Array<{ id?: unknown }>;
  kanbanPrompts?: LegacyKanbanPrompt[];
  listPrompts?: LegacyListPrompt[];
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function sanitizePosition(pos: unknown, fallbackIndex = 0): FlowPosition {
  if (
    pos &&
    typeof pos === 'object' &&
    typeof (pos as { x?: unknown }).x === 'number' &&
    Number.isFinite((pos as { x: number }).x) &&
    typeof (pos as { y?: unknown }).y === 'number' &&
    Number.isFinite((pos as { y: number }).y)
  ) {
    return {
      x: (pos as { x: number }).x,
      y: (pos as { y: number }).y,
    };
  }
  const col = fallbackIndex % 3;
  const row = Math.floor(fallbackIndex / 3);
  return {
    x: 80 + col * 280,
    y: 80 + row * 150,
  };
}

export function getNextDefaultFlowPosition(existingPrompts: PromptItem[]): FlowPosition {
  const flowItems = existingPrompts.filter((p) => p.inFlow);
  if (flowItems.length === 0) {
    return { x: 140, y: 120 };
  }
  const col = flowItems.length % 3;
  const row = Math.floor(flowItems.length / 3);
  let x = 140 + col * 280;
  let y = 120 + row * 140;

  // Nudge slightly if another node sits near the exact coordinates
  while (
    flowItems.some(
      (p) => Math.abs(p.flowPosition.x - x) < 40 && Math.abs(p.flowPosition.y - y) < 40
    )
  ) {
    x += 36;
    y += 36;
  }
  return { x, y };
}

export function normalizePromptCollection(raw: unknown): PromptItem[] {
  const now = Date.now();
  let items: PromptItem[] = [];

  if (Array.isArray(raw)) {
    items = raw
      .filter((entry): entry is Record<string, unknown> =>
        Boolean(entry && typeof entry === 'object')
      )
      .map((entry, idx) => {
        const id =
          typeof entry.id === 'string' && entry.id.trim()
            ? entry.id.trim()
            : `pr_${idx}_${now}`;
        const title =
          typeof entry.title === 'string'
            ? entry.title
            : typeof entry.name === 'string'
              ? entry.name
              : 'Untitled Prompt';
        const body = typeof entry.body === 'string' ? entry.body : '';
        const inFlow = typeof entry.inFlow === 'boolean' ? entry.inFlow : false;
        const color = isHexColor(entry.color)
          ? entry.color.trim()
          : inFlow
            ? DEFAULT_FLOW_COLOR
            : DEFAULT_STANDALONE_COLOR;
        const flowPosition = sanitizePosition(entry.flowPosition, idx);
        const rawConnections = Array.isArray(entry.connections)
          ? entry.connections.filter(
              (c): c is string => typeof c === 'string' && c.trim().length > 0
            )
          : [];
        const createdAt =
          typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt)
            ? entry.createdAt
            : now;
        const updatedAt =
          typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt)
            ? entry.updatedAt
            : createdAt;

        return {
          id,
          title,
          body,
          color,
          inFlow,
          flowPosition,
          connections: Array.from(new Set(rawConnections)),
          createdAt,
          updatedAt,
        };
      });
  } else if (raw && typeof raw === 'object') {
    // Migrate legacy { columns, kanbanPrompts, listPrompts } format if present
    const legacy = raw as LegacyPromptVault;
    const columnOrder = new Map<string, number>();
    if (Array.isArray(legacy.columns)) {
      legacy.columns.forEach((col, i) => {
        if (typeof col?.id === 'string') {
          columnOrder.set(col.id, i);
        }
      });
    }

    const migrated: PromptItem[] = [];
    const seenIds = new Set<string>();

    if (Array.isArray(legacy.kanbanPrompts)) {
      const perColCounts = new Map<string, number>();
      legacy.kanbanPrompts.forEach((kp, idx) => {
        const id =
          typeof kp?.id === 'string' && kp.id.trim()
            ? kp.id.trim()
            : `pr_k_${idx}_${now}`;
        if (seenIds.has(id)) return;
        seenIds.add(id);

        const colId = typeof kp?.columnId === 'string' ? kp.columnId : '';
        const colIdx = columnOrder.get(colId) ?? 0;
        const rowIdx = perColCounts.get(colId) ?? 0;
        perColCounts.set(colId, rowIdx + 1);

        const createdAt =
          typeof kp?.createdAt === 'number' ? kp.createdAt : now;
        const updatedAt =
          typeof kp?.updatedAt === 'number' ? kp.updatedAt : createdAt;

        migrated.push({
          id,
          title:
            typeof kp?.name === 'string' && kp.name.trim()
              ? kp.name.trim()
              : 'Untitled Prompt',
          body: typeof kp?.body === 'string' ? kp.body : '',
          color: DEFAULT_FLOW_COLOR,
          inFlow: true,
          flowPosition: {
            x: 100 + colIdx * 280,
            y: 100 + rowIdx * 130,
          },
          connections: [],
          createdAt,
          updatedAt,
        });
      });
    }

    if (Array.isArray(legacy.listPrompts)) {
      legacy.listPrompts.forEach((lp, idx) => {
        const id =
          typeof lp?.id === 'string' && lp.id.trim()
            ? lp.id.trim()
            : `pr_l_${idx}_${now}`;
        if (seenIds.has(id)) return;
        seenIds.add(id);

        const createdAt =
          typeof lp?.createdAt === 'number' ? lp.createdAt : now;
        const updatedAt =
          typeof lp?.updatedAt === 'number' ? lp.updatedAt : createdAt;

        migrated.push({
          id,
          title:
            typeof lp?.name === 'string' && lp.name.trim()
              ? lp.name.trim()
              : 'Untitled Prompt',
          body: typeof lp?.body === 'string' ? lp.body : '',
          color: DEFAULT_STANDALONE_COLOR,
          inFlow: false,
          flowPosition: { x: 140, y: 120 },
          connections: [],
          createdAt,
          updatedAt,
        });
      });
    }

    items = migrated;
  }

  // Enforce invariant: connections only exist between valid inFlow prompts, no self-links
  const inFlowIds = new Set(items.filter((p) => p.inFlow).map((p) => p.id));
  return items.map((item) => ({
    ...item,
    connections: item.inFlow
      ? item.connections.filter(
          (targetId) => targetId !== item.id && inFlowIds.has(targetId)
        )
      : [],
  }));
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) {
    return `rgba(99, 102, 241, ${alpha})`;
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(99, 102, 241, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
