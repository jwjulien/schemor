import { createMemo, createSignal, For, Show } from "solid-js";
import {
  GitBranch,
  Layers,
  ExternalLink,
  Filter,
  Maximize2,
} from "lucide-solid";
import type { TableInfo } from "../types";

interface RelationshipGraphViewProps {
  tables: TableInfo[];
  onOpenTableSchema: (model: string) => void;
  onOpenDocument: (model: string, filename: string) => void;
}

const TABLE_COLORS = [
  { bg: "#1e1b4b", border: "#6366f1", text: "#c7d2fe", accent: "#818cf8" },
  { bg: "#042f2e", border: "#14b8a6", text: "#99f6e4", accent: "#2dd4bf" },
  { bg: "#3b0764", border: "#a855f7", text: "#e9d5ff", accent: "#c084fc" },
  { bg: "#422006", border: "#eab308", text: "#fef08a", accent: "#facc15" },
  { bg: "#4c0519", border: "#f43f5e", text: "#fecdd3", accent: "#fb7185" },
  { bg: "#082f49", border: "#0ea5e9", text: "#bae6fd", accent: "#38bdf8" },
];

export function RelationshipGraphView(props: RelationshipGraphViewProps) {
  const [graphMode, setGraphMode] = createSignal<"schema" | "documents">(
    "schema"
  );
  const [visibleTables, setVisibleTables] = createSignal<Set<string>>(
    new Set(props.tables.map((t) => t.name))
  );
  const [focusDocId, setFocusDocId] = createSignal<string>("");
  const [hoveredId, setHoveredId] = createSignal<string | null>(null);

  const toggleTableVisibility = (name: string) => {
    const next = new Set(visibleTables());
    if (next.has(name)) next.delete(name);
    else next.add(name);
    setVisibleTables(next);
  };

  // Schema ER Nodes & Edges
  const schemaGraph = createMemo(() => {
    const count = props.tables.length || 1;
    const cx = 560;
    const cy = 320;
    const radius = Math.min(230, Math.max(150, count * 42));

    const nodes = props.tables.map((t, idx) => {
      const angle = (2 * Math.PI * idx) / count - Math.PI / 2;
      const x = count === 1 ? cx : cx + radius * Math.cos(angle);
      const y = count === 1 ? cy : cy + radius * Math.sin(angle);
      const color = TABLE_COLORS[idx % TABLE_COLORS.length];
      const schemaProps = Object.entries(t.schema?.properties || {}).map(
        ([k, v]: [string, any]) => ({
          key: k,
          type: v?.["x-schemor-ref"]
            ? v.type === "array"
              ? `ref[] → ${v["x-schemor-ref"]}`
              : `ref → ${v["x-schemor-ref"]}`
            : v?.type || "string",
          isRef: Boolean(v?.["x-schemor-ref"]),
          isSystem: Boolean(v?.["x-schemor-system"]),
        })
      );
      return {
        name: t.name,
        format: t.format,
        docCount: t.documents.length,
        x,
        y,
        color,
        props: schemaProps,
      };
    });

    const nodeMap = new Map(nodes.map((n) => [n.name, n]));
    const edges: Array<{
      id: string;
      from: string;
      to: string;
      property: string;
      isList: boolean;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      isSelf: boolean;
    }> = [];

    for (const t of props.tables) {
      const schemaProps = t.schema?.properties || {};
      for (const [propKey, rawDef] of Object.entries(schemaProps)) {
        const def = (rawDef || {}) as Record<string, any>;
        const target = def["x-schemor-ref"];
        if (target && nodeMap.has(t.name) && nodeMap.has(target)) {
          const srcNode = nodeMap.get(t.name)!;
          const dstNode = nodeMap.get(target)!;
          edges.push({
            id: `${t.name}.${propKey}->${target}`,
            from: t.name,
            to: target,
            property: propKey,
            isList: def.type === "array",
            x1: srcNode.x,
            y1: srcNode.y,
            x2: dstNode.x,
            y2: dstNode.y,
            isSelf: t.name === target,
          });
        }
      }
    }

    return { nodes, edges };
  });

  // Document-Level Nodes & Edges
  const documentGraph = createMemo(() => {
    const activeTables = props.tables.filter((t) =>
      visibleTables().has(t.name)
    );
    const colWidth = 270;
    const rowHeight = 62;

    const allDocNodes: Array<{
      id: string;
      title: string;
      filename: string;
      model: string;
      x: number;
      y: number;
      color: (typeof TABLE_COLORS)[number];
    }> = [];

    activeTables.forEach((t, colIdx) => {
      const tableIdx = props.tables.findIndex((pt) => pt.name === t.name);
      const color = TABLE_COLORS[Math.max(0, tableIdx) % TABLE_COLORS.length];
      t.documents.forEach((doc, rowIdx) => {
        if (!doc.id) return;
        allDocNodes.push({
          id: doc.id,
          title: doc.title || doc.filename,
          filename: doc.filename,
          model: t.name,
          x: 150 + colIdx * colWidth,
          y: 90 + rowIdx * rowHeight,
          color,
        });
      });
    });

    const nodeById = new Map(allDocNodes.map((n) => [n.id, n]));
    const rawEdges: Array<{
      id: string;
      sourceId: string;
      targetId: string;
      property: string;
    }> = [];

    for (const t of activeTables) {
      const schemaProps = t.schema?.properties || {};
      const refProps = Object.entries(schemaProps)
        .filter(([, def]: [string, any]) => Boolean(def?.["x-schemor-ref"]))
        .map(([k]) => k);

      for (const doc of t.documents) {
        if (!doc.id || !nodeById.has(doc.id)) continue;
        for (const rp of refProps) {
          const val = doc.data?.[rp];
          if (typeof val === "string" && nodeById.has(val)) {
            rawEdges.push({
              id: `${doc.id}-${rp}-${val}`,
              sourceId: doc.id,
              targetId: val,
              property: rp,
            });
          } else if (Array.isArray(val)) {
            for (const item of val) {
              if (typeof item === "string" && nodeById.has(item)) {
                rawEdges.push({
                  id: `${doc.id}-${rp}-${item}`,
                  sourceId: doc.id,
                  targetId: item,
                  property: rp,
                });
              }
            }
          }
        }
      }
    }

    // Apply optional 1-hop ego-graph filter if focusDocId is set
    const focused = focusDocId();
    if (!focused || !nodeById.has(focused)) {
      const svgWidth = Math.max(1000, activeTables.length * colWidth + 160);
      const maxRows = Math.max(
        1,
        ...activeTables.map((t) => t.documents.length)
      );
      const svgHeight = Math.max(640, maxRows * rowHeight + 140);
      return {
        nodes: allDocNodes,
        edges: rawEdges.map((e) => ({
          ...e,
          source: nodeById.get(e.sourceId)!,
          target: nodeById.get(e.targetId)!,
        })),
        svgWidth,
        svgHeight,
      };
    }

    const neighborIds = new Set<string>([focused]);
    for (const e of rawEdges) {
      if (e.sourceId === focused) neighborIds.add(e.targetId);
      if (e.targetId === focused) neighborIds.add(e.sourceId);
    }

    const filteredNodes = allDocNodes.filter((n) => neighborIds.has(n.id));
    const filteredEdges = rawEdges
      .filter((e) => neighborIds.has(e.sourceId) && neighborIds.has(e.targetId))
      .map((e) => ({
        ...e,
        source: nodeById.get(e.sourceId)!,
        target: nodeById.get(e.targetId)!,
      }));

    return {
      nodes: filteredNodes,
      edges: filteredEdges,
      svgWidth: Math.max(1000, activeTables.length * colWidth + 160),
      svgHeight: 760,
    };
  });

  return (
    <div class="flex h-full flex-col overflow-hidden bg-slate-950">
      {/* Toolbar */}
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 bg-slate-900/60 px-6 py-3.5">
        <div class="flex items-center gap-3">
          <div class="flex items-center rounded-lg border border-slate-800 bg-slate-950 p-1">
            <button
              onClick={() => setGraphMode("schema")}
              class={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                graphMode() === "schema"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers class="h-3.5 w-3.5" />
              Schema ER Diagram ({props.tables.length} Tables)
            </button>
            <button
              onClick={() => setGraphMode("documents")}
              class={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition ${
                graphMode() === "documents"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <GitBranch class="h-3.5 w-3.5" />
              Document Dependency Graph
            </button>
          </div>
        </div>

        {/* Document Graph Filters */}
        <Show when={graphMode() === "documents"}>
          <div class="flex flex-wrap items-center gap-3">
            <div class="flex items-center gap-1.5 text-xs text-slate-400">
              <Filter class="h-3.5 w-3.5" />
              <span>Tables:</span>
              <For each={props.tables}>
                {(t, idx) => {
                  const color = TABLE_COLORS[idx() % TABLE_COLORS.length];
                  const active = () => visibleTables().has(t.name);
                  return (
                    <button
                      onClick={() => toggleTableVisibility(t.name)}
                      style={{
                        "border-color": active() ? color.border : "#334155",
                        "background-color": active() ? color.bg : "transparent",
                        color: active() ? color.text : "#64748b",
                      }}
                      class="rounded-md border px-2 py-0.5 text-xs font-medium transition"
                    >
                      {t.name} ({t.documents.length})
                    </button>
                  );
                }}
              </For>
            </div>

            <div class="flex items-center gap-1.5">
              <select
                value={focusDocId()}
                onChange={(e) => setFocusDocId(e.currentTarget.value)}
                class="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
              >
                <option value="">All Documents (Full Graph)</option>
                <For each={props.tables}>
                  {(t) => (
                    <optgroup label={t.name}>
                      <For each={t.documents}>
                        {(d) => (
                          <option value={d.id}>
                            Focus 1-Hop: {d.title || d.filename}
                          </option>
                        )}
                      </For>
                    </optgroup>
                  )}
                </For>
              </select>
              <Show when={focusDocId()}>
                <button
                  onClick={() => setFocusDocId("")}
                  class="rounded bg-slate-800 px-2 py-1 text-xs text-slate-300 hover:bg-slate-700"
                >
                  <Maximize2 class="h-3.5 w-3.5" />
                </button>
              </Show>
            </div>
          </div>
        </Show>
      </div>

      {/* Canvas Area */}
      <div class="flex-1 overflow-auto bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:20px_20px]">
        {/* Mode A: Schema ER Diagram */}
        <Show when={graphMode() === "schema"}>
          <svg
            viewBox="0 0 1120 660"
            class="h-full w-full min-w-[960px] min-h-[600px]"
          >
            <defs>
              <marker
                id="er-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#818cf8" />
              </marker>
            </defs>

            {/* Edges */}
            <For each={schemaGraph().edges}>
              {(edge) => {
                if (edge.isSelf) {
                  const nx = edge.x1;
                  const ny = edge.y1 - 70;
                  return (
                    <g>
                      <path
                        d={`M ${nx - 35} ${ny} C ${nx - 75} ${ny - 70}, ${
                          nx + 75
                        } ${ny - 70}, ${nx + 35} ${ny}`}
                        fill="none"
                        stroke="#818cf8"
                        stroke-width="2"
                        stroke-dasharray={edge.isList ? "5,3" : undefined}
                        marker-end="url(#er-arrow)"
                      />
                      <text
                        x={nx}
                        y={ny - 52}
                        text-anchor="middle"
                        fill="#a5b4fc"
                        font-size="11"
                        font-family="monospace"
                      >
                        {edge.property} ({edge.isList ? "1:n" : "1:1"})
                      </text>
                    </g>
                  );
                }

                const midX = (edge.x1 + edge.x2) / 2;
                const midY = (edge.y1 + edge.y2) / 2 - 18;
                return (
                  <g>
                    <path
                      d={`M ${edge.x1} ${edge.y1} Q ${midX} ${midY} ${edge.x2} ${edge.y2}`}
                      fill="none"
                      stroke="#6366f1"
                      stroke-width="2"
                      stroke-dasharray={edge.isList ? "6,3" : undefined}
                      marker-end="url(#er-arrow)"
                      opacity="0.85"
                    />
                    <rect
                      x={midX - 58}
                      y={midY - 11}
                      width="116"
                      height="18"
                      rx="4"
                      fill="#0f172a"
                      stroke="#312e81"
                    />
                    <text
                      x={midX}
                      y={midY + 2}
                      text-anchor="middle"
                      fill="#c7d2fe"
                      font-size="10"
                      font-family="monospace"
                    >
                      {edge.property} ({edge.isList ? "1:n" : "1:1"})
                    </text>
                  </g>
                );
              }}
            </For>

            {/* Table Cards */}
            <For each={schemaGraph().nodes}>
              {(node) => {
                const customProps = node.props.filter((p) => !p.isSystem);
                const cardH = Math.max(96, 48 + customProps.length * 20);
                const cardW = 210;
                return (
                  <g
                    transform={`translate(${node.x - cardW / 2}, ${
                      node.y - cardH / 2
                    })`}
                    class="cursor-pointer"
                    onClick={() => props.onOpenTableSchema(node.name)}
                  >
                    <rect
                      width={cardW}
                      height={cardH}
                      rx="10"
                      fill="#0f172a"
                      stroke={node.color.border}
                      stroke-width="2"
                    />
                    <rect
                      width={cardW}
                      height="32"
                      rx="10"
                      fill={node.color.bg}
                    />
                    <text
                      x="12"
                      y="21"
                      fill={node.color.text}
                      font-size="13"
                      font-weight="bold"
                    >
                      {node.name}
                    </text>
                    <text
                      x={cardW - 12}
                      y="20"
                      text-anchor="end"
                      fill={node.color.accent}
                      font-size="10"
                      font-family="monospace"
                    >
                      .{node.format} ({node.docCount})
                    </text>

                    <For each={customProps}>
                      {(p, idx) => (
                        <g transform={`translate(12, ${48 + idx() * 19})`}>
                          <text
                            x="0"
                            y="0"
                            fill={p.isRef ? "#a5b4fc" : "#cbd5e1"}
                            font-size="11"
                            font-family="monospace"
                          >
                            {p.key}
                          </text>
                          <text
                            x={cardW - 24}
                            y="0"
                            text-anchor="end"
                            fill={p.isRef ? "#818cf8" : "#64748b"}
                            font-size="10"
                            font-family="monospace"
                          >
                            {p.type}
                          </text>
                        </g>
                      )}
                    </For>
                  </g>
                );
              }}
            </For>
          </svg>
        </Show>

        {/* Mode B: Document Dependency Graph */}
        <Show when={graphMode() === "documents"}>
          <svg
            width={documentGraph().svgWidth}
            height={documentGraph().svgHeight}
            class="min-w-full min-h-full"
          >
            <defs>
              <marker
                id="doc-arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#6366f1" />
              </marker>
            </defs>

            {/* Column Headers */}
            <For
              each={props.tables.filter((t) => visibleTables().has(t.name))}
            >
              {(t, idx) => (
                <text
                  x={150 + idx() * 270}
                  y={42}
                  text-anchor="middle"
                  fill="#94a3b8"
                  font-size="12"
                  font-weight="bold"
                >
                  {t.name.toUpperCase()} ({t.documents.length})
                </text>
              )}
            </For>

            {/* Document Edges */}
            <For each={documentGraph().edges}>
              {(edge) => {
                const isHighlighted = () =>
                  !hoveredId() ||
                  hoveredId() === edge.sourceId ||
                  hoveredId() === edge.targetId;
                const x1 = edge.source.x;
                const y1 = edge.source.y;
                const x2 = edge.target.x;
                const y2 = edge.target.y;
                const midX = (x1 + x2) / 2;
                const curveOffset = x1 === x2 ? 55 : 0;
                return (
                  <path
                    d={`M ${x1} ${y1} Q ${midX + curveOffset} ${
                      (y1 + y2) / 2
                    } ${x2} ${y2}`}
                    fill="none"
                    stroke={
                      hoveredId() === edge.sourceId ||
                      hoveredId() === edge.targetId
                        ? "#818cf8"
                        : "#475569"
                    }
                    stroke-width={
                      hoveredId() === edge.sourceId ||
                      hoveredId() === edge.targetId
                        ? "2.2"
                        : "1.2"
                    }
                    opacity={isHighlighted() ? "0.9" : "0.18"}
                    marker-end="url(#doc-arrow)"
                  />
                );
              }}
            </For>

            {/* Document Nodes */}
            <For each={documentGraph().nodes}>
              {(node) => {
                const w = 215;
                const h = 42;
                return (
                  <g
                    transform={`translate(${node.x - w / 2}, ${
                      node.y - h / 2
                    })`}
                    class="cursor-pointer"
                    onMouseEnter={() => setHoveredId(node.id)}
                    onMouseLeave={() => setHoveredId(null)}
                    onClick={() =>
                      props.onOpenDocument(node.model, node.filename)
                    }
                  >
                    <rect
                      width={w}
                      height={h}
                      rx="8"
                      fill={node.color.bg}
                      stroke={
                        hoveredId() === node.id || focusDocId() === node.id
                          ? "#f8fafc"
                          : node.color.border
                      }
                      stroke-width={
                        hoveredId() === node.id || focusDocId() === node.id
                          ? "2.5"
                          : "1.5"
                      }
                    />
                    <text
                      x="10"
                      y="18"
                      fill={node.color.text}
                      font-size="11"
                      font-weight="600"
                    >
                      {node.title.length > 26
                        ? node.title.slice(0, 25) + "…"
                        : node.title}
                    </text>
                    <text
                      x="10"
                      y="32"
                      fill={node.color.accent}
                      font-size="9.5"
                      font-family="monospace"
                    >
                      {node.model}/{node.filename.slice(0, 22)}
                    </text>
                  </g>
                );
              }}
            </For>
          </svg>
        </Show>
      </div>
    </div>
  );
}

