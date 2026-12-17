import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Check,
  Copy,
  LocateFixed,
  Maximize2,
  Minimize2,
  Palette,
  Pencil,
  Plus,
  Route,
  Trash2,
  Unlink,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { FlowPosition, PromptItem } from '../types/vault';
import { PROMPT_COLOR_PALETTE, hexToRgba } from '../services/promptUtils';

type HandleSide = 'top' | 'right' | 'bottom' | 'left';

interface EdgeDescriptor {
  sourceId: string;
  targetId: string;
  sourceColor: string;
  targetColor: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  path: string;
  midX: number;
  midY: number;
}

interface NodeSize {
  width: number;
  height: number;
}

interface DragNodeState {
  nodeId: string;
  startClientX: number;
  startClientY: number;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
  moved: boolean;
}

interface PanState {
  startClientX: number;
  startClientY: number;
  originPanX: number;
  originPanY: number;
}

interface ConnectDragState {
  sourceId: string;
  startX: number;
  startY: number;
  startSide: HandleSide;
  cursorX: number;
  cursorY: number;
}

interface PromptFlowCanvasProps {
  prompts: PromptItem[];
  focusNodeRequest?: { id: string; nonce: number } | null;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onCreatePrompt: (initialPos?: FlowPosition) => void;
  onEditPrompt: (prompt: PromptItem) => void;
  onMoveNode: (id: string, position: FlowPosition) => void;
  onChangeColor: (id: string, color: string) => void;
  onToggleStandalone: (id: string) => void;
  onDeletePrompt: (id: string) => void;
  onConnectNodes: (sourceId: string, targetId: string) => void;
  onRemoveConnection: (sourceId: string, targetId: string) => void;
}

const DEFAULT_NODE_WIDTH = 224;
const DEFAULT_NODE_HEIGHT = 56;
const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.0;

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

function getHandlePoint(
  pos: FlowPosition,
  size: NodeSize,
  side: HandleSide
): { x: number; y: number; nx: number; ny: number } {
  switch (side) {
    case 'left':
      return { x: pos.x, y: pos.y + size.height / 2, nx: -1, ny: 0 };
    case 'right':
      return {
        x: pos.x + size.width,
        y: pos.y + size.height / 2,
        nx: 1,
        ny: 0,
      };
    case 'top':
      return { x: pos.x + size.width / 2, y: pos.y, nx: 0, ny: -1 };
    case 'bottom':
      return {
        x: pos.x + size.width / 2,
        y: pos.y + size.height,
        nx: 0,
        ny: 1,
      };
  }
}

function pickBestSides(
  srcPos: FlowPosition,
  srcSize: NodeSize,
  tgtPos: FlowPosition,
  tgtSize: NodeSize
): { srcSide: HandleSide; tgtSide: HandleSide } {
  const srcCx = srcPos.x + srcSize.width / 2;
  const srcCy = srcPos.y + srcSize.height / 2;
  const tgtCx = tgtPos.x + tgtSize.width / 2;
  const tgtCy = tgtPos.y + tgtSize.height / 2;

  const dx = tgtCx - srcCx;
  const dy = tgtCy - srcCy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { srcSide: 'right', tgtSide: 'left' }
      : { srcSide: 'left', tgtSide: 'right' };
  }
  return dy >= 0
    ? { srcSide: 'bottom', tgtSide: 'top' }
    : { srcSide: 'top', tgtSide: 'bottom' };
}

function buildBezierEdge(
  x1: number,
  y1: number,
  nx1: number,
  ny1: number,
  x2: number,
  y2: number,
  nx2: number,
  ny2: number,
  perpOffset = 0
): { path: string; midX: number; midY: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  const curvature = Math.min(180, Math.max(48, dist * 0.45));

  // Perpendicular offset separates reciprocal edges (A->B and B->A)
  let px = 0;
  let py = 0;
  if (perpOffset !== 0 && dist > 1) {
    px = (-dy / dist) * perpOffset;
    py = (dx / dist) * perpOffset;
  }

  const c1x = x1 + nx1 * curvature + px;
  const c1y = y1 + ny1 * curvature + py;
  const c2x = x2 + nx2 * curvature + px;
  const c2y = y2 + ny2 * curvature + py;

  // Midpoint at t = 0.5 on cubic Bezier
  const midX = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;

  return {
    path: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
    midX,
    midY,
  };
}

export const PromptFlowCanvas: React.FC<PromptFlowCanvasProps> = ({
  prompts,
  focusNodeRequest,
  isFullscreen = false,
  onToggleFullscreen,
  onCreatePrompt,
  onEditPrompt,
  onMoveNode,
  onChangeColor,
  onToggleStandalone,
  onDeletePrompt,
  onConnectNodes,
  onRemoveConnection,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 40, y: 40 });
  const [zoom, setZoom] = useState<number>(1);
  const [nodeSizes, setNodeSizes] = useState<Record<string, NodeSize>>({});

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<{
    sourceId: string;
    targetId: string;
  } | null>(null);
  const [hoveredEdgeKey, setHoveredEdgeKey] = useState<string | null>(null);

  const [colorPickerNodeId, setColorPickerNodeId] = useState<string | null>(
    null
  );
  const [confirmDeleteNodeId, setConfirmDeleteNodeId] = useState<string | null>(
    null
  );
  const [copiedNodeId, setCopiedNodeId] = useState<string | null>(null);
  const [showFlowTrace, setShowFlowTrace] = useState<boolean>(false);

  const [dragNode, setDragNode] = useState<DragNodeState | null>(null);
  const [panDrag, setPanDrag] = useState<PanState | null>(null);
  const [connectDrag, setConnectDrag] = useState<ConnectDragState | null>(null);
  const [dropTargetNodeId, setDropTargetNodeId] = useState<string | null>(null);

  const flowPrompts = useMemo(
    () => prompts.filter((p) => p.inFlow),
    [prompts]
  );

  // Measure rendered node dimensions so connection handles & arrowheads stay exact
  useEffect(() => {
    const observers: ResizeObserver[] = [];
    flowPrompts.forEach((p) => {
      const el = nodeRefs.current.get(p.id);
      if (!el) return;
      const updateSize = () => {
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        if (w > 0 && h > 0) {
          setNodeSizes((prev) => {
            const cur = prev[p.id];
            if (cur && cur.width === w && cur.height === h) return prev;
            return { ...prev, [p.id]: { width: w, height: h } };
          });
        }
      };
      updateSize();
      if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(updateSize);
        ro.observe(el);
        observers.push(ro);
      }
    });
    return () => {
      observers.forEach((ro) => ro.disconnect());
    };
  }, [flowPrompts]);

  // Clear stale selection if a node or edge is removed
  useEffect(() => {
    if (selectedNodeId && !flowPrompts.some((p) => p.id === selectedNodeId)) {
      setSelectedNodeId(null);
      setColorPickerNodeId(null);
      setConfirmDeleteNodeId(null);
    }
    if (selectedEdge) {
      const src = flowPrompts.find((p) => p.id === selectedEdge.sourceId);
      const exists =
        src &&
        src.connections.includes(selectedEdge.targetId) &&
        flowPrompts.some((p) => p.id === selectedEdge.targetId);
      if (!exists) {
        setSelectedEdge(null);
      }
    }
  }, [flowPrompts, selectedNodeId, selectedEdge]);

  // Delete selected edge on Delete / Backspace key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (selectedEdge) {
        e.preventDefault();
        onRemoveConnection(selectedEdge.sourceId, selectedEdge.targetId);
        setSelectedEdge(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedEdge, onRemoveConnection]);

  // Focus & center specific node when navigated from global search
  useEffect(() => {
    if (!focusNodeRequest) return;
    const node = flowPrompts.find((p) => p.id === focusNodeRequest.id);
    if (!node) return;
    setSelectedNodeId(node.id);
    setSelectedEdge(null);

    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const size = nodeSizes[node.id] ?? {
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
      };
      setPan({
        x: rect.width / 2 - (node.flowPosition.x + size.width / 2) * zoom,
        y: rect.height / 2 - (node.flowPosition.y + size.height / 2) * zoom,
      });
    }
  }, [focusNodeRequest, flowPrompts, nodeSizes, zoom]);

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number): FlowPosition => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [pan, zoom]
  );

  // Effective positions include live node drag so arrows reroute smoothly
  const effectivePositions = useMemo(() => {
    const map = new Map<string, FlowPosition>();
    flowPrompts.forEach((p) => {
      if (dragNode && dragNode.nodeId === p.id) {
        map.set(p.id, { x: dragNode.currentX, y: dragNode.currentY });
      } else {
        map.set(p.id, p.flowPosition);
      }
    });
    return map;
  }, [flowPrompts, dragNode]);

  // Compute all directional edges between inFlow nodes
  const edges = useMemo<EdgeDescriptor[]>(() => {
    const inFlowMap = new Map(flowPrompts.map((p) => [p.id, p]));
    const list: EdgeDescriptor[] = [];

    for (const source of flowPrompts) {
      const srcPos = effectivePositions.get(source.id);
      if (!srcPos) continue;
      const srcSize = nodeSizes[source.id] ?? {
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
      };

      for (const targetId of source.connections) {
        if (targetId === source.id) continue;
        const target = inFlowMap.get(targetId);
        if (!target) continue;
        const tgtPos = effectivePositions.get(targetId);
        if (!tgtPos) continue;
        const tgtSize = nodeSizes[targetId] ?? {
          width: DEFAULT_NODE_WIDTH,
          height: DEFAULT_NODE_HEIGHT,
        };

        const { srcSide, tgtSide } = pickBestSides(
          srcPos,
          srcSize,
          tgtPos,
          tgtSize
        );
        const startPt = getHandlePoint(srcPos, srcSize, srcSide);
        const endPt = getHandlePoint(tgtPos, tgtSize, tgtSide);

        const isReciprocal = target.connections.includes(source.id);
        const perpOffset = isReciprocal ? 22 : 0;

        const { path, midX, midY } = buildBezierEdge(
          startPt.x,
          startPt.y,
          startPt.nx,
          startPt.ny,
          endPt.x,
          endPt.y,
          endPt.nx,
          endPt.ny,
          perpOffset
        );

        list.push({
          sourceId: source.id,
          targetId,
          sourceColor: source.color,
          targetColor: target.color,
          startX: startPt.x,
          startY: startPt.y,
          endX:
            startPt.x === endPt.x && startPt.y === endPt.y
              ? endPt.x + 1
              : endPt.x,
          endY: endPt.y,
          path,
          midX,
          midY,
        });
      }
    }

    return list;
  }, [flowPrompts, effectivePositions, nodeSizes]);

  const uniqueEdgeColors = useMemo(() => {
    const set = new Set<string>();
    edges.forEach((e) => {
      set.add(e.sourceColor.toLowerCase());
      set.add(e.targetColor.toLowerCase());
    });
    return Array.from(set);
  }, [edges]);

  // Live preview edge while dragging a connection handle
  const previewEdgePath = useMemo(() => {
    if (!connectDrag) return null;
    const dx = connectDrag.cursorX - connectDrag.startX;
    const dy = connectDrag.cursorY - connectDrag.startY;
    let nx1 = 1;
    let ny1 = 0;
    if (connectDrag.startSide === 'left') {
      nx1 = -1;
      ny1 = 0;
    } else if (connectDrag.startSide === 'top') {
      nx1 = 0;
      ny1 = -1;
    } else if (connectDrag.startSide === 'bottom') {
      nx1 = 0;
      ny1 = 1;
    }
    const nx2 = Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? -1 : 1) : 0;
    const ny2 = Math.abs(dx) < Math.abs(dy) ? (dy >= 0 ? -1 : 1) : 0;
    return buildBezierEdge(
      connectDrag.startX,
      connectDrag.startY,
      nx1,
      ny1,
      connectDrag.cursorX,
      connectDrag.cursorY,
      nx2,
      ny2
    ).path;
  }, [connectDrag]);

  // Fit or reset view cleanly
  const handleFitView = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || flowPrompts.length === 0) {
      setZoom(1);
      setPan({ x: 40, y: 40 });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    flowPrompts.forEach((p) => {
      const size = nodeSizes[p.id] ?? {
        width: DEFAULT_NODE_WIDTH,
        height: DEFAULT_NODE_HEIGHT,
      };
      minX = Math.min(minX, p.flowPosition.x);
      minY = Math.min(minY, p.flowPosition.y);
      maxX = Math.max(maxX, p.flowPosition.x + size.width);
      maxY = Math.max(maxY, p.flowPosition.y + size.height);
    });

    const contentW = Math.max(100, maxX - minX);
    const contentH = Math.max(80, maxY - minY);
    const padding = 80;
    const fitZoom = clampZoom(
      Math.min(
        1.15,
        (rect.width - padding * 2) / contentW,
        (rect.height - padding * 2) / contentH
      )
    );

    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    setZoom(fitZoom);
    setPan({
      x: rect.width / 2 - cx * fitZoom,
      y: rect.height / 2 - cy * fitZoom,
    });
  }, [flowPrompts, nodeSizes]);

  const zoomAroundCenter = useCallback(
    (factor: number) => {
      const rect = containerRef.current?.getBoundingClientRect();
      const nextZoom = clampZoom(Number((zoom * factor).toFixed(2)));
      if (!rect || nextZoom === zoom) {
        setZoom(nextZoom);
        return;
      }
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const worldX = (cx - pan.x) / zoom;
      const worldY = (cy - pan.y) / zoom;
      setZoom(nextZoom);
      setPan({
        x: cx - worldX * nextZoom,
        y: cy - worldY * nextZoom,
      });
    },
    [pan, zoom]
  );

  // Wheel zoom toward mouse cursor
  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const deltaFactor = e.deltaY < 0 ? 1.1 : 0.9;
      const nextZoom = clampZoom(Number((zoom * deltaFactor).toFixed(3)));
      if (nextZoom === zoom) return;

      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const worldX = (mouseX - pan.x) / zoom;
      const worldY = (mouseY - pan.y) / zoom;

      setZoom(nextZoom);
      setPan({
        x: mouseX - worldX * nextZoom,
        y: mouseY - worldY * nextZoom,
      });
    },
    [pan, zoom]
  );

  // Global window pointer move / up listeners during active canvas interactions
  useEffect(() => {
    if (!dragNode && !panDrag && !connectDrag) return;

    const findNodeAtPoint = (pt: FlowPosition, excludeId: string): string | null => {
      for (const p of flowPrompts) {
        if (p.id === excludeId) continue;
        const pos = effectivePositions.get(p.id) ?? p.flowPosition;
        const size = nodeSizes[p.id] ?? {
          width: DEFAULT_NODE_WIDTH,
          height: DEFAULT_NODE_HEIGHT,
        };
        const pad = 10;
        if (
          pt.x >= pos.x - pad &&
          pt.x <= pos.x + size.width + pad &&
          pt.y >= pos.y - pad &&
          pt.y <= pos.y + size.height + pad
        ) {
          return p.id;
        }
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (dragNode) {
        const dx = (e.clientX - dragNode.startClientX) / zoom;
        const dy = (e.clientY - dragNode.startClientY) / zoom;
        const moved =
          dragNode.moved ||
          Math.abs(e.clientX - dragNode.startClientX) > 3 ||
          Math.abs(e.clientY - dragNode.startClientY) > 3;
        setDragNode((prev) =>
          prev
            ? {
                ...prev,
                currentX: Math.round(prev.originX + dx),
                currentY: Math.round(prev.originY + dy),
                moved,
              }
            : null
        );
      } else if (panDrag) {
        setPan({
          x: panDrag.originPanX + (e.clientX - panDrag.startClientX),
          y: panDrag.originPanY + (e.clientY - panDrag.startClientY),
        });
      } else if (connectDrag) {
        const pt = screenToCanvas(e.clientX, e.clientY);
        setConnectDrag((prev) =>
          prev ? { ...prev, cursorX: pt.x, cursorY: pt.y } : null
        );
        setDropTargetNodeId(findNodeAtPoint(pt, connectDrag.sourceId));
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (dragNode) {
        if (dragNode.moved) {
          onMoveNode(dragNode.nodeId, {
            x: dragNode.currentX,
            y: dragNode.currentY,
          });
        }
        setDragNode(null);
      }
      if (panDrag) {
        setPanDrag(null);
      }
      if (connectDrag) {
        const pt = screenToCanvas(e.clientX, e.clientY);
        const targetId =
          findNodeAtPoint(pt, connectDrag.sourceId) ?? dropTargetNodeId;
        if (targetId && targetId !== connectDrag.sourceId) {
          onConnectNodes(connectDrag.sourceId, targetId);
        }
        setConnectDrag(null);
        setDropTargetNodeId(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [
    dragNode,
    panDrag,
    connectDrag,
    dropTargetNodeId,
    zoom,
    screenToCanvas,
    flowPrompts,
    effectivePositions,
    nodeSizes,
    onMoveNode,
    onConnectNodes,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // Only pan when clicking empty canvas background
    const target = e.target as HTMLElement;
    if (target.closest('[data-flow-node="true"]')) return;
    if (target.closest('[data-flow-overlay="true"]')) return;
    if (target.closest('[data-flow-edge="true"]')) return;

    setSelectedNodeId(null);
    setSelectedEdge(null);
    setColorPickerNodeId(null);
    setConfirmDeleteNodeId(null);

    setPanDrag({
      startClientX: e.clientX,
      startClientY: e.clientY,
      originPanX: pan.x,
      originPanY: pan.y,
    });
  };

  const handleStartConnect = (
    e: React.PointerEvent,
    node: PromptItem,
    side: HandleSide
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const pos = effectivePositions.get(node.id) ?? node.flowPosition;
    const size = nodeSizes[node.id] ?? {
      width: DEFAULT_NODE_WIDTH,
      height: DEFAULT_NODE_HEIGHT,
    };
    const pt = getHandlePoint(pos, size, side);
    setSelectedNodeId(node.id);
    setSelectedEdge(null);
    setColorPickerNodeId(null);
    setConfirmDeleteNodeId(null);
    setConnectDrag({
      sourceId: node.id,
      startX: pt.x,
      startY: pt.y,
      startSide: side,
      cursorX: pt.x,
      cursorY: pt.y,
    });
  };

  const handleCopyNodePrompt = async (e: React.MouseEvent, node: PromptItem) => {
    e.stopPropagation();
    if (!node.body.trim()) return;
    try {
      await navigator.clipboard.writeText(node.body);
      setCopiedNodeId(node.id);
      window.setTimeout(() => {
        setCopiedNodeId((prev) => (prev === node.id ? null : prev));
      }, 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleNewPromptInViewport = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) {
      onCreatePrompt();
      return;
    }
    const center = {
      x: Math.round((rect.width / 2 - pan.x) / zoom - DEFAULT_NODE_WIDTH / 2),
      y: Math.round((rect.height / 2 - pan.y) / zoom - DEFAULT_NODE_HEIGHT / 2),
    };
    onCreatePrompt(center);
  };

  const gridSpacing = 24 * zoom;

  return (
    <div
      ref={containerRef}
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      className={`${
        isFullscreen
          ? 'fixed inset-0 z-40 w-screen h-screen rounded-none border-0'
          : 'relative w-full h-[calc(100vh-220px)] min-h-[540px] rounded-xl border border-slate-200 dark:border-slate-800'
      } bg-[#0B0D12] overflow-hidden select-none ${
        panDrag ? 'cursor-grabbing' : connectDrag ? 'cursor-crosshair' : 'cursor-grab'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(circle, rgba(148, 163, 184, 0.22) 1px, transparent 1px)',
        backgroundSize: `${gridSpacing}px ${gridSpacing}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
    >
      {/* Top-left Toolbar Overlay */}
      <div
        data-flow-overlay="true"
        className="absolute top-3.5 left-3.5 z-20 flex flex-wrap items-center gap-2.5"
      >
        <button
          type="button"
          onClick={handleNewPromptInViewport}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-950/50 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Prompt</span>
        </button>

        <button
          type="button"
          onClick={() => setShowFlowTrace((v) => !v)}
          aria-pressed={showFlowTrace}
          title="Highlight and animate arrow directions across the flow"
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-all whitespace-nowrap shrink-0 shadow-lg ${
            showFlowTrace
              ? 'bg-indigo-500/20 border-indigo-400 text-indigo-100 shadow-indigo-950/60'
              : 'bg-[#131720]/95 backdrop-blur-sm border-slate-800 text-slate-300 hover:text-white hover:border-slate-700 hover:bg-slate-800/90'
          }`}
        >
          <Route
            className={`w-3.5 h-3.5 ${
              showFlowTrace ? 'text-indigo-300' : 'text-slate-400'
            }`}
          />
          <span>{showFlowTrace ? 'Flow Trace On' : 'Show Flow'}</span>
        </button>

        <div className="px-3 py-1.5 rounded-lg bg-[#131720]/90 backdrop-blur-sm border border-slate-800 text-xs text-slate-300 tabular-nums whitespace-nowrap">
          <span>
            {flowPrompts.length} {flowPrompts.length === 1 ? 'node' : 'nodes'}
          </span>
          <span aria-hidden="true" className="mx-1.5 text-slate-600">
            ·
          </span>
          <span>
            {edges.length} {edges.length === 1 ? 'connection' : 'connections'}
          </span>
        </div>

        {selectedEdge && (
          <div className="px-3 py-1.5 rounded-lg bg-[#131720]/95 backdrop-blur-sm border border-rose-500/40 text-xs text-rose-300 flex items-center gap-2">
            <span>Connection selected</span>
            <button
              type="button"
              onClick={() => {
                onRemoveConnection(
                  selectedEdge.sourceId,
                  selectedEdge.targetId
                );
                setSelectedEdge(null);
              }}
              className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-500 font-medium whitespace-nowrap"
            >
              Remove
            </button>
          </div>
        )}
      </div>

      {/* Top-right Full Screen Control */}
      {onToggleFullscreen && (
        <div
          data-flow-overlay="true"
          className="absolute top-3.5 right-3.5 z-20"
        >
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
            title={
              isFullscreen
                ? 'Exit full screen (Esc)'
                : 'Expand Flow to full page'
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#131720]/95 backdrop-blur-sm border border-slate-800 text-slate-200 hover:text-white hover:border-slate-700 hover:bg-slate-800/90 shadow-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Exit Full Screen</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Full Screen</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Bottom-right Zoom & View Controls */}
      <div
        data-flow-overlay="true"
        className="absolute bottom-3.5 right-3.5 z-20 inline-flex items-center gap-1 p-1 rounded-xl bg-[#131720]/95 backdrop-blur-sm border border-slate-800 shadow-xl"
      >
        <button
          type="button"
          onClick={() => zoomAroundCenter(0.85)}
          aria-label="Zoom out"
          title="Zoom out"
          className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <span className="px-2 text-xs font-medium text-slate-300 tabular-nums min-w-[46px] text-center">
          {Math.round(zoom * 100)}%
        </span>

        <button
          type="button"
          onClick={() => zoomAroundCenter(1.18)}
          aria-label="Zoom in"
          title="Zoom in"
          className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-800 mx-0.5" />

        <button
          type="button"
          onClick={handleFitView}
          aria-label="Reset and fit view"
          title="Reset / Fit view"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          <span>Fit</span>
        </button>
      </div>

      {/* Empty Canvas State */}
      {flowPrompts.length === 0 && (
        <div
          data-flow-overlay="true"
          className="absolute inset-0 flex items-center justify-center pointer-events-none p-6"
        >
          <div className="pointer-events-auto max-w-md w-full rounded-xl bg-[#131720]/95 border border-slate-800 p-6 text-center space-y-3 shadow-2xl">
            <h2 className="text-base font-semibold text-slate-100">
              Visual Prompt Flow
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Add nodes to map how your prompts connect. Drag edge dots between
              nodes to draw arrows, and double-click any node to edit its full
              prompt.
            </p>
            <button
              type="button"
              onClick={handleNewPromptInViewport}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Flow Prompt</span>
            </button>
          </div>
        </div>
      )}

      {/* Transformed World Layer */}
      <div
        className="absolute top-0 left-0 origin-top-left pointer-events-none"
        style={{
          transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
        }}
      >
        {/* SVG Edges Layer */}
        <svg
          className="overflow-visible pointer-events-auto"
          width="1"
          height="1"
        >
          <defs>
            <marker
              id="flow-arrow-default"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#94a3b8" />
            </marker>
            <marker
              id="flow-arrow-active"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7.5"
              markerHeight="7.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#818cf8" />
            </marker>
            <marker
              id="flow-arrow-selected"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="7.5"
              markerHeight="7.5"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#f43f5e" />
            </marker>
            {uniqueEdgeColors.map((hex) => {
              const safeId = hex.replace(/[^a-zA-Z0-9]/g, '');
              return (
                <marker
                  key={safeId}
                  id={`flow-arrow-hex-${safeId}`}
                  viewBox="0 0 10 10"
                  refX="8.5"
                  refY="5"
                  markerWidth="8.5"
                  markerHeight="8.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.2 L 9.5 5 L 0 8.8 z" fill={hex} />
                </marker>
              );
            })}
            {showFlowTrace &&
              edges.map((edge, idx) => (
                <linearGradient
                  key={`grad-${idx}`}
                  id={`flow-edge-grad-${idx}`}
                  gradientUnits="userSpaceOnUse"
                  x1={edge.startX}
                  y1={edge.startY}
                  x2={edge.endX}
                  y2={edge.endY}
                >
                  <stop offset="0%" stopColor={edge.sourceColor} />
                  <stop offset="100%" stopColor={edge.targetColor} />
                </linearGradient>
              ))}
          </defs>

          {edges.map((edge, idx) => {
            const key = `${edge.sourceId}->${edge.targetId}`;
            const isSelected =
              selectedEdge?.sourceId === edge.sourceId &&
              selectedEdge?.targetId === edge.targetId;
            const isHovered = hoveredEdgeKey === key;
            const isNodeHighlighted =
              selectedNodeId === edge.sourceId ||
              selectedNodeId === edge.targetId;

            const safeTargetHex = edge.targetColor
              .toLowerCase()
              .replace(/[^a-zA-Z0-9]/g, '');

            const strokeColor = isSelected
              ? '#f43f5e'
              : showFlowTrace
                ? `url(#flow-edge-grad-${idx})`
                : isHovered || isNodeHighlighted
                  ? '#818cf8'
                  : '#64748b';
            const markerUrl = isSelected
              ? 'url(#flow-arrow-selected)'
              : showFlowTrace
                ? `url(#flow-arrow-hex-${safeTargetHex})`
                : isHovered || isNodeHighlighted
                  ? 'url(#flow-arrow-active)'
                  : 'url(#flow-arrow-default)';

            return (
              <g
                key={key}
                data-flow-edge="true"
                onMouseEnter={() => setHoveredEdgeKey(key)}
                onMouseLeave={() =>
                  setHoveredEdgeKey((prev) => (prev === key ? null : prev))
                }
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedNodeId(null);
                  setColorPickerNodeId(null);
                  setConfirmDeleteNodeId(null);
                  setSelectedEdge({
                    sourceId: edge.sourceId,
                    targetId: edge.targetId,
                  });
                }}
                className="cursor-pointer"
              >
                {/* Wide invisible hit target for easy clicking/hovering */}
                <path
                  d={edge.path}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18}
                />

                {/* Soft Outer Glow Halo when Show Flow is active */}
                {showFlowTrace && !isSelected && (
                  <path
                    d={edge.path}
                    fill="none"
                    stroke={`url(#flow-edge-grad-${idx})`}
                    strokeWidth={8}
                    strokeOpacity={isHovered || isNodeHighlighted ? 0.34 : 0.2}
                    strokeLinecap="round"
                  />
                )}

                {/* Visible Bezier Arrow */}
                <path
                  d={edge.path}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={
                    isSelected || isHovered
                      ? 2.8
                      : showFlowTrace
                        ? 2.5
                        : 2
                  }
                  strokeOpacity={showFlowTrace && !isSelected ? 0.45 : 1}
                  markerEnd={markerUrl}
                  style={{
                    filter: isSelected
                      ? 'drop-shadow(0 0 6px rgba(244, 63, 94, 0.5))'
                      : isHovered || isNodeHighlighted
                        ? 'drop-shadow(0 0 6px rgba(129, 140, 248, 0.45))'
                        : undefined,
                  }}
                />

                {/* Animated Directional Stream & Traveling Pulses (Source -> Target) */}
                {showFlowTrace && !isSelected && (
                  <>
                    <path
                      d={edge.path}
                      fill="none"
                      stroke={`url(#flow-edge-grad-${idx})`}
                      strokeWidth={2.75}
                      strokeDasharray="10 8"
                      strokeLinecap="round"
                    >
                      <animate
                        attributeName="stroke-dashoffset"
                        from="36"
                        to="0"
                        dur="1.15s"
                        repeatCount="indefinite"
                      />
                    </path>

                    <circle r="5.5" fill={edge.sourceColor} opacity="0.4">
                      <animateMotion
                        dur="2s"
                        begin="0s"
                        repeatCount="indefinite"
                        path={edge.path}
                      />
                    </circle>
                    <circle r="3" fill="#ffffff">
                      <animateMotion
                        dur="2s"
                        begin="0s"
                        repeatCount="indefinite"
                        path={edge.path}
                      />
                    </circle>

                    <circle r="5.5" fill={edge.targetColor} opacity="0.38">
                      <animateMotion
                        dur="2s"
                        begin="1s"
                        repeatCount="indefinite"
                        path={edge.path}
                      />
                    </circle>
                    <circle r="2.75" fill="#ffffff">
                      <animateMotion
                        dur="2s"
                        begin="1s"
                        repeatCount="indefinite"
                        path={edge.path}
                      />
                    </circle>
                  </>
                )}
              </g>
            );
          })}

          {/* Live Dragging Preview Arrow */}
          {previewEdgePath && (
            <path
              d={previewEdgePath}
              fill="none"
              stroke="#818cf8"
              strokeWidth={2.5}
              strokeDasharray="6 4"
              markerEnd="url(#flow-arrow-active)"
              className="pointer-events-none"
            />
          )}
        </svg>

        {/* Edge Delete × Buttons (rendered cleanly at midpoint on hover or selection) */}
        {edges.map((edge) => {
          const key = `${edge.sourceId}->${edge.targetId}`;
          const isSelected =
            selectedEdge?.sourceId === edge.sourceId &&
            selectedEdge?.targetId === edge.targetId;
          const isHovered = hoveredEdgeKey === key;
          if (!isSelected && !isHovered) return null;

          return (
            <button
              key={`del-${key}`}
              type="button"
              data-flow-edge="true"
              onMouseEnter={() => setHoveredEdgeKey(key)}
              onMouseLeave={() =>
                setHoveredEdgeKey((prev) => (prev === key ? null : prev))
              }
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveConnection(edge.sourceId, edge.targetId);
                if (isSelected) setSelectedEdge(null);
              }}
              aria-label="Delete connection"
              title="Delete connection"
              style={{
                left: `${edge.midX}px`,
                top: `${edge.midY}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className="pointer-events-auto absolute z-30 w-5 h-5 rounded-full bg-[#131720] border border-rose-500 text-rose-400 hover:bg-rose-600 hover:text-white flex items-center justify-center shadow-md transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          );
        })}

        {/* Prompt Nodes (Title-only) */}
        {flowPrompts.map((node) => {
          const pos = effectivePositions.get(node.id) ?? node.flowPosition;
          const isSelected = selectedNodeId === node.id;
          const isDropTarget = dropTargetNodeId === node.id;
          const isDraggingThis = dragNode?.nodeId === node.id;
          const showColorPicker = colorPickerNodeId === node.id;
          const isConfirmingDelete = confirmDeleteNodeId === node.id;
          const isCopied = copiedNodeId === node.id;

          return (
            <div
              key={node.id}
              data-flow-node="true"
              ref={(el) => {
                if (el) {
                  nodeRefs.current.set(node.id, el);
                } else {
                  nodeRefs.current.delete(node.id);
                }
              }}
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                width: `${DEFAULT_NODE_WIDTH}px`,
                backgroundColor: `color-mix(in srgb, ${node.color} 14%, #131720)`,
                borderColor: isDropTarget
                  ? '#818cf8'
                  : isSelected
                    ? node.color
                    : hexToRgba(node.color, 0.45),
                boxShadow: isDropTarget
                  ? '0 0 0 2px rgba(129, 140, 248, 0.55), 0 12px 30px rgba(0,0,0,0.45)'
                  : isSelected
                    ? `0 0 0 1px ${node.color}, 0 0 24px ${hexToRgba(node.color, 0.3)}, 0 14px 28px rgba(0,0,0,0.45)`
                    : `0 6px 20px rgba(0,0,0,0.35), 0 0 14px ${hexToRgba(node.color, 0.12)}`,
              }}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                const target = e.target as HTMLElement;
                if (target.closest('[data-node-action="true"]')) return;
                if (target.closest('[data-node-handle="true"]')) return;
                e.stopPropagation();

                setSelectedNodeId(node.id);
                setSelectedEdge(null);
                if (colorPickerNodeId && colorPickerNodeId !== node.id) {
                  setColorPickerNodeId(null);
                }
                if (confirmDeleteNodeId && confirmDeleteNodeId !== node.id) {
                  setConfirmDeleteNodeId(null);
                }

                setDragNode({
                  nodeId: node.id,
                  startClientX: e.clientX,
                  startClientY: e.clientY,
                  originX: pos.x,
                  originY: pos.y,
                  currentX: pos.x,
                  currentY: pos.y,
                  moved: false,
                });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEditPrompt(node);
              }}
              className={`pointer-events-auto absolute rounded-xl border px-3.5 py-3 transition-shadow group ${
                isDraggingThis ? 'z-30 cursor-grabbing' : isSelected ? 'z-20 cursor-grab' : 'z-10 cursor-grab'
              }`}
            >
              {/* Selected Node Floating Action Toolbar */}
              {isSelected && (
                <div
                  data-node-action="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 flex items-center gap-0.5 px-1.5 py-1 rounded-lg bg-[#131720] border border-slate-700/90 shadow-xl z-40 whitespace-nowrap"
                >
                  <button
                    type="button"
                    onClick={() => onEditPrompt(node)}
                    aria-label="Edit prompt"
                    title="Edit prompt"
                    className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setColorPickerNodeId(showColorPicker ? null : node.id);
                      setConfirmDeleteNodeId(null);
                    }}
                    aria-label="Change node color"
                    title="Node color"
                    className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    <Palette className="w-3.5 h-3.5" />
                  </button>

                  {node.body.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => void handleCopyNodePrompt(e, node)}
                      aria-label="Copy prompt text"
                      title="Copy prompt text"
                      className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleStandalone(node.id)}
                    aria-label="Move to Storage only"
                    title="Remove from Flow (keep in Storage)"
                    className="p-1.5 rounded-md text-slate-300 hover:text-amber-300 hover:bg-slate-800 transition-colors"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteNodeId(
                        isConfirmingDelete ? null : node.id
                      );
                      setColorPickerNodeId(null);
                    }}
                    aria-label="Delete prompt"
                    title="Delete prompt"
                    className="p-1.5 rounded-md text-slate-300 hover:text-rose-400 hover:bg-rose-950/50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Inline Color Picker Popover */}
              {isSelected && showColorPicker && (
                <div
                  data-node-action="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute bottom-full left-1/2 -translate-x-1/2 mb-12 p-2 rounded-xl bg-[#131720] border border-slate-700 shadow-2xl flex items-center gap-1.5 z-50"
                >
                  {PROMPT_COLOR_PALETTE.map((swatch) => {
                    const active =
                      node.color.toLowerCase() === swatch.hex.toLowerCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => {
                          onChangeColor(node.id, swatch.hex);
                          setColorPickerNodeId(null);
                        }}
                        aria-label={`Color ${swatch.label}`}
                        title={swatch.label}
                        className={`w-5 h-5 rounded-full transition-transform ${
                          active
                            ? 'ring-2 ring-white ring-offset-1 ring-offset-[#131720] scale-110'
                            : 'hover:scale-110'
                        }`}
                        style={{ backgroundColor: swatch.hex }}
                      />
                    );
                  })}

                  <label
                    title="Custom color"
                    className="w-5 h-5 rounded-full border border-dashed border-slate-400 flex items-center justify-center cursor-pointer hover:border-white overflow-hidden"
                  >
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: node.color }}
                    />
                    <input
                      type="color"
                      value={node.color}
                      onChange={(e) => onChangeColor(node.id, e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              )}

              {/* Inline Delete Confirmation */}
              {isSelected && isConfirmingDelete && (
                <div
                  data-node-action="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute bottom-full left-1/2 -translate-x-1/2 mb-12 px-2.5 py-1.5 rounded-xl bg-[#131720] border border-rose-500/60 shadow-2xl flex items-center gap-2 z-50 whitespace-nowrap"
                >
                  <span className="text-xs text-rose-300 font-medium">
                    Delete?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeletePrompt(node.id);
                      setConfirmDeleteNodeId(null);
                    }}
                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
                  >
                    Yes
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteNodeId(null)}
                    className="px-1.5 py-0.5 rounded text-slate-300 hover:bg-slate-800 text-xs"
                  >
                    No
                  </button>
                </div>
              )}

              {/* Node Content: TITLE ONLY (No prompt body shown on node) */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    data-node-action="true"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedNodeId(node.id);
                      setColorPickerNodeId(
                        showColorPicker ? null : node.id
                      );
                      setConfirmDeleteNodeId(null);
                    }}
                    aria-label="Pick node color"
                    title="Change color"
                    className="w-2.5 h-2.5 rounded-full shrink-0 transition-transform hover:scale-125"
                    style={{
                      backgroundColor: node.color,
                      boxShadow: `0 0 8px ${hexToRgba(node.color, 0.7)}`,
                    }}
                  />
                  <span className="text-sm font-medium text-slate-100 leading-snug line-clamp-2 break-words">
                    {node.title}
                  </span>
                </div>

                <button
                  type="button"
                  data-node-action="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditPrompt(node);
                  }}
                  aria-label={`Edit ${node.title}`}
                  title="Edit prompt"
                  className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                >
                  <Pencil className="w-3 h-3" />
                </button>
              </div>

              {/* 4 Edge Connection Handles (Drag from any dot to connect) */}
              {(['right', 'bottom', 'left', 'top'] as HandleSide[]).map(
                (side) => {
                  const sidePosClass =
                    side === 'right'
                      ? 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2'
                      : side === 'left'
                        ? 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2'
                        : side === 'top'
                          ? 'top-0 left-1/2 -translate-x-1/2 -translate-y-1/2'
                          : 'bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2';

                  return (
                    <button
                      key={side}
                      type="button"
                      data-node-handle="true"
                      onPointerDown={(e) => handleStartConnect(e, node, side)}
                      aria-label={`Connect from ${side} edge of ${node.title}`}
                      title="Drag to another node to connect"
                      className={`absolute ${sidePosClass} w-3 h-3 rounded-full border border-[#0B0D12] bg-slate-300 hover:bg-indigo-400 hover:scale-125 transition-all cursor-crosshair ${
                        isSelected || connectDrag
                          ? 'opacity-100'
                          : 'opacity-45 group-hover:opacity-100'
                      }`}
                    />
                  );
                }
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
