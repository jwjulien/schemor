import { batch, createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import {
  Plus,
  Search,
  Save,
  Trash2,
  Eye,
  Edit3,
  Columns,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Copy,
  Image as ImageIcon,
  Wand2,
  ArrowRight,
  Link2,
  CheckSquare,
  ChevronDown,
  FolderOpen,
  RotateCcw,
  X,
} from "lucide-solid";
import { api } from "../api";
import { formatFieldTitle } from "../utils/formatFieldTitle";
import { MarkdownRenderer } from "./MarkdownRenderer";
import type {
  DocumentRecord,
  IncomingReference,
  TableInfo,
} from "../types";

const SYSTEM_FIELDS = new Set([
  "id",
  "title",
  "created_on",
  "created_by",
  "modified_on",
  "modified_by",
]);

function clientSlugify(title: string): string {
  const s = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "untitled";
}

interface DocumentEditorViewProps {
  projectRoot: string;
  table: TableInfo;
  allTables: TableInfo[];
  selectedFilename: string | null;
  onSelectDocument: (model: string, filename: string | null) => void;
  onSaveDocument: (
    model: string,
    originalFilename: string | null,
    data: Record<string, any>
  ) => Promise<string>;
  onDeleteDocument: (
    model: string,
    filename: string,
    mode: "strip" | "cascade" | null
  ) => Promise<void>;
  onAdoptDocument: (model: string, filename: string) => Promise<void>;
  onBatchUpdateProperty: (
    model: string,
    filenames: string[],
    property: string,
    value: any
  ) => Promise<void>;
  remediationQueueActive: boolean;
  onExitRemediationQueue: () => void;
  onRegisterNavigationGuard?: (
    guard: ((proceed: () => void) => void) | null
  ) => void;
}

export function DocumentEditorView(props: DocumentEditorViewProps) {
  const [searchQuery, setSearchQuery] = createSignal("");
  const [filterValidity, setFilterValidity] = createSignal<"all" | "invalid">(
    "all"
  );
  const [enumFilterProp, setEnumFilterProp] = createSignal<string>("");
  const [enumFilterVal, setEnumFilterVal] = createSignal<string>("");
  const [sortBy, setSortBy] = createSignal<"title" | "modified">("title");

  // Bulk selection state
  const [bulkMode, setBulkMode] = createSignal(false);
  const [selectedBulkFiles, setSelectedBulkFiles] = createSignal<Set<string>>(
    new Set()
  );
  const [bulkProperty, setBulkProperty] = createSignal("");
  const [bulkValue, setBulkValue] = createSignal("");

  // Active document editing state
  const [isCreatingNew, setIsCreatingNew] = createSignal(false);
  const [formData, setFormData] = createSignal<Record<string, any>>({});
  const [viewMode, setViewMode] = createSignal<"browse" | "split" | "edit">(
    "browse"
  );
  const [dirty, setDirty] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);
  const [statusMsg, setStatusMsg] = createSignal<string | null>(null);
  const [copiedId, setCopiedId] = createSignal(false);
  const [docActionsMenuOpen, setDocActionsMenuOpen] = createSignal(false);
  const [pendingNavigation, setPendingNavigation] = createSignal<
    (() => void) | null
  >(null);
  let docActionsMenuRef: HTMLDivElement | undefined;

  const guardNavigation = (proceed: () => void) => {
    if (pendingNavigation()) {
      return;
    }
    if (!dirty()) {
      proceed();
      return;
    }
    setDocActionsMenuOpen(false);
    setPendingNavigation(() => proceed);
  };

  createEffect(() => {
    props.onRegisterNavigationGuard?.(guardNavigation);
    onCleanup(() => {
      props.onRegisterNavigationGuard?.(null);
    });
  });

  createEffect(() => {
    if (!dirty()) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    onCleanup(() => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    });
  });

  createEffect(() => {
    if (!pendingNavigation()) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving()) {
        setPendingNavigation(null);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    onCleanup(() => {
      document.removeEventListener("keydown", handleKeyDown);
    });
  });

  createEffect(() => {
    if (!docActionsMenuOpen()) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        docActionsMenuRef &&
        !docActionsMenuRef.contains(e.target as Node)
      ) {
        setDocActionsMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDocActionsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    onCleanup(() => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    });
  });

  // Delete blocked modal state
  const [deleteBlockedRefs, setDeleteBlockedRefs] = createSignal<
    IncomingReference[] | null
  >(null);

  // Pending prefilled data when jumping from "Add Related <Child>"
  const [prefillNextNewDoc, setPrefillNextNewDoc] = createSignal<Record<
    string,
    any
  > | null>(null);

  // Lookup map of all documents across the project by UUID -> { model, title, filename }
  const uuidLookup = createMemo(() => {
    const map = new Map<
      string,
      { model: string; title: string; filename: string }
    >();
    for (const t of props.allTables) {
      for (const d of t.documents) {
        if (d.id) {
          map.set(d.id, {
            model: t.name,
            title: d.title || d.filename,
            filename: d.filename,
          });
        }
      }
    }
    return map;
  });

  // Discover tables whose schema has an `x-schemor-ref` pointing to the current table
  const childTableLinks = createMemo(() => {
    const links: Array<{
      childTable: string;
      property: string;
      isList: boolean;
    }> = [];
    for (const t of props.allTables) {
      const schemaProps = t.schema?.properties || {};
      for (const [propKey, propDef] of Object.entries(schemaProps)) {
        const def = (propDef || {}) as Record<string, any>;
        if (def["x-schemor-ref"] === props.table.name) {
          links.push({
            childTable: t.name,
            property: propKey,
            isList: def.type === "array",
          });
        }
      }
    }
    return links;
  });

  // Enum properties on the current table (for quick facet filtering)
  const enumPropertiesOnTable = createMemo(() => {
    const schemaProps = props.table.schema?.properties || {};
    const out: Array<{ key: string; title: string; options: string[] }> = [];
    for (const [k, rawDef] of Object.entries(schemaProps)) {
      const def = (rawDef || {}) as Record<string, any>;
      if (Array.isArray(def.enum)) {
        out.push({
          key: k,
          title: formatFieldTitle(k, def.title),
          options: def.enum.map(String),
        });
      }
    }
    return out;
  });

  // Filtered and sorted documents list
  const filteredDocuments = createMemo(() => {
    const q = searchQuery().trim().toLowerCase();
    const validity = filterValidity();
    const eProp = enumFilterProp();
    const eVal = enumFilterVal();

    const list = props.table.documents.filter((doc) => {
      if (validity === "invalid" && doc.issues.length === 0) return false;
      if (eProp && eVal && String(doc.data?.[eProp] || "") !== eVal) {
        return false;
      }
      if (q) {
        const inTitle = (doc.title || "").toLowerCase().includes(q);
        const inFile = doc.filename.toLowerCase().includes(q);
        const inBody = String(doc.data?.body || "")
          .toLowerCase()
          .includes(q);
        if (!inTitle && !inFile && !inBody) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy() === "modified") {
        const ma = String(a.data?.modified_on || "");
        const mb = String(b.data?.modified_on || "");
        return mb.localeCompare(ma);
      }
      return (a.title || a.filename).localeCompare(b.title || b.filename);
    });
  });

  const activeDoc = createMemo<DocumentRecord | null>(() => {
    if (isCreatingNew()) return null;
    const fname = props.selectedFilename;
    if (!fname) return null;
    return props.table.documents.find((d) => d.filename === fname) || null;
  });

  // Exit draft mode whenever an external navigation selects a concrete document
  createEffect(() => {
    const fname = props.selectedFilename;
    if (fname && !prefillNextNewDoc()) {
      setIsCreatingNew(false);
    }
  });

  // Initialize formData when activeDoc or isCreatingNew changes
  createEffect(() => {
    const doc = activeDoc();
    setDocActionsMenuOpen(false);
    if (doc) {
      setIsCreatingNew(false);
      setFormData(JSON.parse(JSON.stringify(doc.data || {})));
      setDirty(false);
      setErrorMsg(null);
      if (props.remediationQueueActive) {
        setViewMode("edit");
      }
    } else if (
      !isCreatingNew() &&
      !prefillNextNewDoc() &&
      props.table.documents.length > 0 &&
      !props.selectedFilename
    ) {
      props.onSelectDocument(
        props.table.name,
        props.table.documents[0].filename
      );
    }
  });

  const startNewDocument = (prefill?: Record<string, any>) => {
    const defaults: Record<string, any> = {
      title: "",
    };
    const schemaProps = props.table.schema?.properties || {};
    for (const [k, rawDef] of Object.entries(schemaProps)) {
      if (SYSTEM_FIELDS.has(k)) continue;
      const def = (rawDef || {}) as Record<string, any>;
      if (def.default !== undefined) {
        defaults[k] = JSON.parse(JSON.stringify(def.default));
      } else if (def.type === "array") {
        defaults[k] = [];
      } else if (def.type === "boolean") {
        defaults[k] = false;
      } else {
        defaults[k] = "";
      }
    }
    if (props.table.format === "md" && defaults.body === undefined) {
      defaults.body = "# Overview\n\n";
    }
    if (prefill) {
      Object.assign(defaults, prefill);
    }
    setIsCreatingNew(true);
    setFormData(defaults);
    setViewMode("split");
    setDirty(true);
    setErrorMsg(null);
    if (props.selectedFilename !== null) {
      props.onSelectDocument(props.table.name, null);
    }
  };

  // Apply prefill if navigated from "+ Add Related <ChildTable>"
  createEffect(() => {
    const prefill = prefillNextNewDoc();
    if (prefill && prefill.__targetTable === props.table.name) {
      const copy = { ...prefill };
      delete copy.__targetTable;
      setPrefillNextNewDoc(null);
      startNewDocument(copy);
    }
  });

  const updateField = (key: string, value: any) => {
    setFormData((prev) => ({
      ...prev,
      [key]: value,
    }));
    setDirty(true);
  };

  const invalidDocsInTable = createMemo(() =>
    props.table.documents.filter((d) => d.issues.length > 0)
  );

  const handleSave = async (
    stepToNextInvalid = false,
    options?: { skipSelectOnSave?: boolean }
  ): Promise<boolean> => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const origFile = isCreatingNew() ? null : activeDoc()?.filename || null;
      const savedFilename = await props.onSaveDocument(
        props.table.name,
        origFile,
        formData()
      );
      setIsCreatingNew(false);
      setDirty(false);

      if (stepToNextInvalid) {
        const remaining = props.table.documents.filter(
          (d) => d.filename !== savedFilename && d.issues.length > 0
        );
        if (remaining.length > 0) {
          props.onSelectDocument(props.table.name, remaining[0].filename);
          setStatusMsg(
            `Saved! Advanced to next invalid document (${remaining.length} remaining).`
          );
        } else {
          props.onExitRemediationQueue();
          props.onSelectDocument(props.table.name, savedFilename);
          setStatusMsg("All validation issues in this table are resolved!");
        }
      } else {
        if (!options?.skipSelectOnSave) {
          props.onSelectDocument(props.table.name, savedFilename);
        }
        setStatusMsg(`Saved ${savedFilename}`);
      }
      setTimeout(() => setStatusMsg(null), 3000);
      return true;
    } catch (e: any) {
      setErrorMsg(String(e));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const navigateToDocument = (model: string, filename: string | null) => {
    if (
      !isCreatingNew() &&
      model === props.table.name &&
      filename === props.selectedFilename
    ) {
      return;
    }
    guardNavigation(() => {
      setIsCreatingNew(false);
      props.onSelectDocument(model, filename);
    });
  };

  const handleConfirmDiscardAndNavigate = () => {
    const action = pendingNavigation();
    batch(() => {
      setPendingNavigation(null);
      setIsCreatingNew(false);
      const doc = activeDoc();
      if (doc) {
        setFormData(JSON.parse(JSON.stringify(doc.data || {})));
      }
      setDirty(false);
      setErrorMsg(null);
      action?.();
    });
  };

  const handleConfirmSaveAndNavigate = async () => {
    const action = pendingNavigation();
    const ok = await handleSave(false, { skipSelectOnSave: true });
    setPendingNavigation(null);
    if (ok) {
      action?.();
    }
  };

  const handleAttemptDelete = async () => {
    const doc = activeDoc();
    if (!doc) return;
    if (doc.referenced_by.length > 0) {
      setDeleteBlockedRefs(doc.referenced_by);
      return;
    }
    if (!window.confirm(`Delete '${doc.title || doc.filename}'?`)) return;
    try {
      await props.onDeleteDocument(props.table.name, doc.filename, null);
    } catch (e: any) {
      setErrorMsg(String(e));
    }
  };

  const handleRevealInExplorer = async (filePath: string) => {
    setErrorMsg(null);
    try {
      await api.revealInExplorer(filePath);
    } catch (e: any) {
      setErrorMsg(String(e));
    }
  };

  const handleDiscardChanges = () => {
    const doc = activeDoc();
    if (!doc) return;
    setFormData(JSON.parse(JSON.stringify(doc.data || {})));
    setDirty(false);
    setErrorMsg(null);
    setStatusMsg("Discarded unsaved changes.");
    setTimeout(() => setStatusMsg(null), 3000);
  };

  // Handle clipboard paste of images into the Markdown body editor
  const handleMarkdownPaste = async (e: ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) return;
        const ext = file.type.split("/")[1] || "png";
        const suggested = `${clientSlugify(
          formData().title || "image"
        )}-pasted`;

        const reader = new FileReader();
        reader.onload = async () => {
          const b64 = String(reader.result || "");
          try {
            const relPath = await api.uploadModelImage(
              props.projectRoot,
              props.table.name,
              suggested,
              ext,
              b64
            );
            const currentBody = String(formData().body || "");
            const snippet = `\n![${suggested}](${relPath})\n`;
            updateField("body", currentBody + snippet);
            setStatusMsg(`Saved pasted image to /${props.table.name}/${relPath}`);
            setTimeout(() => setStatusMsg(null), 3000);
          } catch (err: any) {
            setErrorMsg(String(err));
          }
        };
        reader.readAsDataURL(file);
        return;
      }
    }
  };

  const handleImageFileSelect = (targetPropKey: string, isMarkdownBody: boolean) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/svg+xml,image/gif";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const parts = file.name.split(".");
      const ext = parts.length > 1 ? parts.pop()! : "png";
      const baseName = parts.join(".");

      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const relPath = await api.uploadModelImage(
            props.projectRoot,
            props.table.name,
            baseName,
            ext,
            String(reader.result || "")
          );
          if (isMarkdownBody) {
            const current = String(formData()[targetPropKey] || "");
            updateField(
              targetPropKey,
              `${current}\n![${baseName}](${relPath})\n`
            );
          } else {
            updateField(targetPropKey, relPath);
          }
          setStatusMsg(`Uploaded image to /${props.table.name}/${relPath}`);
          setTimeout(() => setStatusMsg(null), 3000);
        } catch (err: any) {
          setErrorMsg(String(err));
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  // Custom properties on schema (excluding system fields and `body` which is rendered in the prose section)
  const customProperties = createMemo(() => {
    const schemaProps = props.table.schema?.properties || {};
    const reqSet = new Set<string>(
      Array.isArray(props.table.schema?.required)
        ? props.table.schema.required
        : []
    );
    return Object.entries(schemaProps)
      .filter(([key]) => !SYSTEM_FIELDS.has(key) && key !== "body")
      .map(([key, def]) => ({
        key,
        def: (def || {}) as Record<string, any>,
        required: reqSet.has(key),
      }));
  });

  const hasBodyProperty = createMemo(() => {
    const schemaProps = props.table.schema?.properties || {};
    return props.table.format === "md" || Boolean(schemaProps.body);
  });

  const computedSlugFilename = createMemo(() => {
    const t = String(formData().title || "").trim();
    const ext =
      props.table.format === "yaml"
        ? "yaml"
        : props.table.format === "md"
          ? "md"
          : "json";
    return `${clientSlugify(t)}.${ext}`;
  });

  return (
    <div class="flex h-full min-w-0 overflow-hidden bg-slate-950">
      {/* Left Pane: Document Browser List */}
      <div class="flex w-60 lg:w-72 xl:w-80 shrink-0 flex-col border-r border-slate-800 bg-slate-900/50">
        {/* Table Title & New Button */}
        <div class="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div>
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-semibold capitalize text-slate-100">
                {props.table.name}
              </h2>
              <span class="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                .{props.table.format}
              </span>
            </div>
            <p class="text-[11px] text-slate-400">
              {filteredDocuments().length} of {props.table.documents.length}{" "}
              documents
            </p>
          </div>
          <div class="flex items-center gap-1.5">
            <button
              onClick={() => {
                setBulkMode(!bulkMode());
                setSelectedBulkFiles(new Set<string>());
              }}
              title="Toggle Bulk Selection / Batch Edit"
              class={`rounded-lg border p-1.5 text-xs transition ${bulkMode()
                ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                : "border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200"
                }`}
            >
              <CheckSquare class="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => guardNavigation(() => startNewDocument())}
              class="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus class="h-3.5 w-3.5" />
              New
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div class="space-y-2 border-b border-slate-800 p-3">
          <div class="relative">
            <Search class=" absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={searchQuery()}
              onInput={(e) => setSearchQuery(e.currentTarget.value)}
              placeholder={`Search ${props.table.name}...`}
              class="w-full rounded-lg border border-slate-800 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div class="flex items-center gap-1.5">
            <button
              onClick={() =>
                setFilterValidity(
                  filterValidity() === "all" ? "invalid" : "all"
                )
              }
              class={`rounded-md px-2 py-1 text-[11px] font-medium transition ${filterValidity() === "invalid"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "bg-slate-800/80 text-slate-400 hover:text-slate-200"
                }`}
            >
              Invalid ({invalidDocsInTable().length})
            </button>

            <Show when={enumPropertiesOnTable().length > 0}>
              <select
                value={
                  enumFilterProp() && enumFilterVal()
                    ? `${enumFilterProp()}::${enumFilterVal()}`
                    : ""
                }
                onChange={(e) => {
                  const val = e.currentTarget.value;
                  if (!val) {
                    setEnumFilterProp("");
                    setEnumFilterVal("");
                  } else {
                    const [p, v] = val.split("::");
                    setEnumFilterProp(p);
                    setEnumFilterVal(v);
                  }
                }}
                class="flex-1 rounded-md border border-slate-800 bg-slate-950 px-2 py-1 text-[11px] text-slate-300 focus:outline-none"
              >
                <option value="">All Status / Enums</option>
                <For each={enumPropertiesOnTable()}>
                  {(ep) => (
                    <optgroup label={ep.title}>
                      <For each={ep.options}>
                        {(opt) => (
                          <option value={`${ep.key}::${opt}`}>
                            {ep.title}: {opt}
                          </option>
                        )}
                      </For>
                    </optgroup>
                  )}
                </For>
              </select>
            </Show>

            <select
              value={sortBy()}
              onChange={(e) =>
                setSortBy(e.currentTarget.value as "title" | "modified")
              }
              class="rounded-md border border-slate-800 bg-slate-950 px-1.5 py-1 text-[11px] text-slate-400 focus:outline-none"
            >
              <option value="title">A–Z</option>
              <option value="modified">Recent</option>
            </select>
          </div>
        </div>

        {/* Bulk Update Bar */}
        <Show when={bulkMode()}>
          <div class="border-b border-indigo-500/30 bg-indigo-950/30 p-3 space-y-2">
            <div class="flex items-center justify-between text-[11px] font-medium text-indigo-300">
              <span>{selectedBulkFiles().size} selected</span>
              <button
                onClick={() => {
                  const all = new Set(
                    filteredDocuments().map((d) => d.filename)
                  );
                  setSelectedBulkFiles(all);
                }}
                class="underline hover:text-indigo-200"
              >
                Select All
              </button>
            </div>
            <select
              value={bulkProperty()}
              onChange={(e) => setBulkProperty(e.currentTarget.value)}
              class="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
            >
              <option value="">Choose property to set...</option>
              <For each={customProperties()}>
                {(cp) => (
                  <option value={cp.key} title={cp.key}>
                    {formatFieldTitle(cp.key, cp.def.title)}
                  </option>
                )}
              </For>
            </select>
            <div class="flex gap-1.5">
              <input
                type="text"
                value={bulkValue()}
                onInput={(e) => setBulkValue(e.currentTarget.value)}
                placeholder="New value..."
                class="flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
              />
              <button
                disabled={
                  !bulkProperty() || selectedBulkFiles().size === 0
                }
                onClick={async () => {
                  await props.onBatchUpdateProperty(
                    props.table.name,
                    Array.from(selectedBulkFiles()),
                    bulkProperty(),
                    bulkValue()
                  );
                  setBulkMode(false);
                  setSelectedBulkFiles(new Set<string>());
                }}
                class="rounded bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                Apply
              </button>
            </div>
          </div>
        </Show>

        {/* Document Items List */}
        <div class="flex-1 overflow-y-auto divide-y divide-slate-800/60">
          <For
            each={filteredDocuments()}
            fallback={
              <div class="p-6 text-center text-xs text-slate-500">
                No documents match the current filter.
              </div>
            }
          >
            {(doc) => {
              const isSelected = () =>
                !isCreatingNew() && props.selectedFilename === doc.filename;
              return (
                <div
                  onClick={() => {
                    if (bulkMode()) {
                      const next = new Set(selectedBulkFiles());
                      if (next.has(doc.filename)) next.delete(doc.filename);
                      else next.add(doc.filename);
                      setSelectedBulkFiles(next);
                      return;
                    }
                    navigateToDocument(props.table.name, doc.filename);
                  }}
                  class={`group cursor-pointer px-4 py-3 transition ${isSelected()
                    ? "bg-indigo-600/15 border-l-2 border-l-indigo-500"
                    : "hover:bg-slate-800/50"
                    }`}
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <Show when={bulkMode()}>
                        <input
                          type="checkbox"
                          checked={selectedBulkFiles().has(doc.filename)}
                          onChange={() => { }}
                          class="rounded border-slate-700 bg-slate-900 text-indigo-600"
                        />
                      </Show>
                      <span class="truncate text-xs font-semibold text-slate-100">
                        {doc.title || doc.filename}
                      </span>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRevealInExplorer(doc.path);
                        }}
                        class="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-0.5 text-slate-400 hover:bg-slate-700/70 hover:text-indigo-300 transition"
                        title={`Reveal ${doc.filename} in File Explorer`}
                        aria-label={`Reveal ${doc.filename} in File Explorer`}
                      >
                        <FolderOpen class="h-3 w-3" />
                      </button>
                      <Show when={doc.issues.length > 0}>
                        <span
                          title={`${doc.issues.length} validation issue(s)`}
                          class="flex items-center gap-1 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 border border-amber-500/30 shrink-0"
                        >
                          <AlertTriangle class="h-2.5 w-2.5" />
                          {doc.issues.length}
                        </span>
                      </Show>
                    </div>
                  </div>

                  <div class="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span class="truncate font-mono">{doc.filename}</span>
                    <div class="flex items-center gap-1 shrink-0">
                      <Show when={doc.data?.status}>
                        <span class="rounded bg-slate-800 px-1.5 py-0.2 text-[10px] text-slate-300">
                          {String(doc.data.status)}
                        </span>
                      </Show>
                      <Show when={doc.data?.decision_status}>
                        <span class="rounded bg-emerald-950/60 border border-emerald-700/40 px-1.5 py-0.2 text-[10px] text-emerald-300">
                          {String(doc.data.decision_status)}
                        </span>
                      </Show>
                    </div>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </div>

      {/* Right Pane: Document Viewer & Dynamic Form Editor */}
      <div class="@container flex flex-1 min-w-0 flex-col overflow-hidden">
        <Show
          when={activeDoc() || isCreatingNew()}
          fallback={
            <div class="flex flex-1 flex-col items-center justify-center p-12 text-center text-slate-500">
              <p class="text-sm mb-3">
                Select a document from the left sidebar or create a new one.
              </p>
              <button
                onClick={() => startNewDocument()}
                class="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                <Plus class="h-4 w-4" />
                Create First Document in {props.table.name}
              </button>
            </div>
          }
        >
          {/* Remediation Queue Banner */}
          <Show when={props.remediationQueueActive}>
            <div class="flex items-center justify-between border-b border-amber-500/40 bg-amber-950/40 px-6 py-2.5 text-xs text-amber-200">
              <div class="flex items-center gap-2">
                <AlertTriangle class="h-4 w-4 text-amber-400" />
                <span>
                  <strong>Guided Remediation Queue Active</strong> —{" "}
                  {invalidDocsInTable().length} invalid document(s) remaining in{" "}
                  <code class="font-mono">{props.table.name}</code>.
                </span>
              </div>
              <div class="flex items-center gap-2">
                <button
                  onClick={() => handleSave(true)}
                  class="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Save &amp; Next Invalid
                  <ArrowRight class="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={props.onExitRemediationQueue}
                  class="rounded p-1 text-amber-300 hover:bg-amber-900/40"
                >
                  <X class="h-4 w-4" />
                </button>
              </div>
            </div>
          </Show>

          {/* Document Top Action Bar */}
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/60 px-6 py-3">
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="font-mono text-xs text-indigo-400">
                  /{props.table.name}/{computedSlugFilename()}
                </span>
                <Show
                  when={
                    !isCreatingNew() &&
                    activeDoc() &&
                    activeDoc()!.filename !== computedSlugFilename()
                  }
                >
                  <span class="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                    Will rename from {activeDoc()!.filename} on save
                  </span>
                </Show>
                <Show when={dirty()}>
                  <span class="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                    Unsaved changes
                  </span>
                </Show>
              </div>

              {/* System Metadata Pills */}
              <Show when={!isCreatingNew() && activeDoc()}>
                <div class="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(activeDoc()!.id);
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 1500);
                    }}
                    class="flex items-center gap-1 font-mono text-slate-400 hover:text-slate-200"
                    title="Click to copy immutable UUIDv4 primary key"
                  >
                    <Copy class="h-3 w-3" />
                    {copiedId() ? "Copied UUID!" : activeDoc()!.id}
                  </button>
                  <span>
                    Created by{" "}
                    <strong class="text-slate-300">
                      {String(activeDoc()!.data?.created_by || "—")}
                    </strong>
                  </span>
                  <span>
                    Modified{" "}
                    <strong class="text-slate-300">
                      {String(activeDoc()!.data?.modified_on || "—").slice(
                        0,
                        19
                      )}
                    </strong>{" "}
                    by{" "}
                    <strong class="text-slate-300">
                      {String(activeDoc()!.data?.modified_by || "—")}
                    </strong>
                  </span>
                </div>
              </Show>
            </div>

            {/* Mode Switcher (Browse / Split / Edit) & Save/Delete */}
            <div class="flex items-center gap-2.5">
              <Show when={hasBodyProperty()}>
                <div class="flex items-center rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                  <button
                    onClick={() => setViewMode("browse")}
                    class={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${viewMode() === "browse"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                      }`}
                  >
                    <Eye class="h-3.5 w-3.5" />
                    Browse
                  </button>
                  <button
                    onClick={() => setViewMode("split")}
                    class={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${viewMode() === "split"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                      }`}
                  >
                    <Columns class="h-3.5 w-3.5" />
                    Split
                  </button>
                  <button
                    onClick={() => setViewMode("edit")}
                    class={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${viewMode() === "edit"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                      }`}
                  >
                    <Edit3 class="h-3.5 w-3.5" />
                    Edit
                  </button>
                </div>
              </Show>

              {/* Save Document Split Button + Disk Actions Dropdown */}
              <div
                ref={docActionsMenuRef}
                class="relative inline-flex items-stretch"
              >
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  disabled={saving() || !dirty()}
                  title={
                    !dirty()
                      ? "No unsaved changes"
                      : saving()
                        ? "Saving document..."
                        : "Save Document"
                  }
                  class={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold shadow-sm transition ${!isCreatingNew() && activeDoc()
                    ? "rounded-l-lg"
                    : "rounded-lg"
                    } ${dirty()
                      ? "bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50"
                      : "cursor-not-allowed border border-slate-700 bg-slate-800/70 text-slate-500"
                    }`}
                >
                  <Save class="h-3.5 w-3.5" />
                  {saving() ? "Saving..." : "Save Document"}
                </button>

                <Show when={!isCreatingNew() && activeDoc()}>
                  <button
                    type="button"
                    onClick={() =>
                      setDocActionsMenuOpen(!docActionsMenuOpen())
                    }
                    aria-haspopup="menu"
                    aria-expanded={docActionsMenuOpen()}
                    aria-label="More document actions"
                    title="More document actions"
                    class={`flex items-center justify-center rounded-r-lg px-2 py-1.5 shadow-sm transition ${dirty()
                      ? "border-l border-indigo-500/60 bg-indigo-600 text-white hover:bg-indigo-500"
                      : "border border-l-0 border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                      }`}
                  >
                    <ChevronDown class="h-3.5 w-3.5" />
                  </button>

                  <Show when={docActionsMenuOpen()}>
                    <div
                      role="menu"
                      class="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-lg border border-slate-700 bg-slate-900 py-1 shadow-xl"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        disabled={saving() || !dirty()}
                        onClick={() => {
                          setDocActionsMenuOpen(false);
                          handleDiscardChanges();
                        }}
                        class={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs transition ${dirty() && !saving()
                          ? "text-amber-300 hover:bg-amber-950/50 hover:text-amber-200"
                          : "cursor-not-allowed text-slate-600"
                          }`}
                        title={
                          !dirty()
                            ? "No unsaved changes"
                            : "Revert edits and restore the version saved on disk"
                        }
                      >
                        <RotateCcw class="h-3.5 w-3.5" />
                        Discard Changes
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDocActionsMenuOpen(false);
                          handleRevealInExplorer(activeDoc()!.path);
                        }}
                        class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
                        title="Reveal Document in File Explorer"
                      >
                        <FolderOpen class="h-3.5 w-3.5 text-indigo-400" />
                        Reveal in File Explorer
                      </button>
                      <div class="my-1 border-t border-slate-800" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setDocActionsMenuOpen(false);
                          handleAttemptDelete();
                        }}
                        class="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-950/60 hover:text-rose-200"
                        title="Delete Document (Protected by Referential Integrity)"
                      >
                        <Trash2 class="h-3.5 w-3.5" />
                        Delete Document
                      </button>
                    </div>
                  </Show>
                </Show>
              </div>
            </div>
          </div>

          {/* Validation Issues Alert on Current Document */}
          <Show
            when={
              !isCreatingNew() &&
              activeDoc() &&
              activeDoc()!.issues.length > 0
            }
          >
            <div class="border-b border-amber-500/30 bg-amber-950/25 px-6 py-3">
              <div class="flex items-center justify-between mb-1.5">
                <span class="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <AlertTriangle class="h-4 w-4" />
                  {activeDoc()!.issues.length} Validation Issue(s) on This
                  Document
                </span>
                <button
                  onClick={() =>
                    props.onAdoptDocument(
                      props.table.name,
                      activeDoc()!.filename
                    )
                  }
                  class="flex items-center gap-1 rounded bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/30 border border-amber-500/40"
                >
                  <Wand2 class="h-3.5 w-3.5" />
                  Adopt &amp; Normalize File
                </button>
              </div>
              <ul class="space-y-1 text-xs text-amber-200/90 list-disc pl-5">
                <For each={activeDoc()!.issues}>
                  {(iss) => (
                    <li>
                      <Show when={iss.property}>
                        <code class="mr-1.5 rounded bg-amber-950 px-1.5 py-0.5 font-mono text-amber-300">
                          {iss.property}
                        </code>
                      </Show>
                      {iss.message}
                    </li>
                  )}
                </For>
              </ul>
            </div>
          </Show>

          <Show when={statusMsg()}>
            <div class="flex items-center gap-2 border-b border-emerald-500/30 bg-emerald-950/30 px-6 py-2 text-xs text-emerald-300">
              <CheckCircle2 class="h-4 w-4" />
              {statusMsg()}
            </div>
          </Show>

          <Show when={errorMsg()}>
            <div class="flex items-center justify-between border-b border-rose-500/40 bg-rose-950/40 px-6 py-2 text-xs text-rose-200">
              <span>{errorMsg()}</span>
              <button
                onClick={() => setErrorMsg(null)}
                class="text-rose-300 underline"
              >
                Dismiss
              </button>
            </div>
          </Show>

          {/* Main Scrollable Document Area */}
          <div class="flex-1 min-w-0 overflow-y-auto p-4 @lg:p-6 space-y-5 @lg:space-y-6">
            {/* Title Input & Structured Properties Card */}
            <div class="rounded-xl border border-slate-800 bg-slate-900/50 p-4 @lg:p-5 space-y-4">
              <div class="min-w-0">
                <label class="block text-xs font-semibold text-slate-300 mb-1">
                  Document Title <span class="text-rose-400">*</span>
                  <span class="ml-2 font-normal text-slate-500 break-all">
                    (Syncs 1:1 with filename{" "}
                    <code class="font-mono text-indigo-300">
                      {computedSlugFilename()}
                    </code>
                    )
                  </span>
                </label>
                <input
                  type="text"
                  value={String(formData().title || "")}
                  onInput={(e) => updateField("title", e.currentTarget.value)}
                  placeholder="Enter a unique document title..."
                  class="w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-medium text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {/* Dynamic Custom Schema Fields */}
              <Show when={customProperties().length > 0}>
                  <div class="grid grid-cols-1 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4 gap-4 pt-2 border-t border-slate-800/80">
                    <For each={customProperties()}>
                      {(prop) => {
                        const refTarget = () =>
                          prop.def["x-schemor-ref"] as string | undefined;
                        const isArrayRef = () =>
                          Boolean(refTarget()) && prop.def.type === "array";
                        const isSingleRef = () =>
                          Boolean(refTarget()) && prop.def.type === "string";
                        const isImageField = () =>
                          prop.def["x-schemor-media"] === "image";
                        const isMarkdownField = () =>
                          prop.def["x-schemor-multiline"] === "markdown";

                        const targetTableDocs = createMemo(() => {
                          const target = refTarget();
                          if (!target) return [];
                          return (
                            props.allTables.find((t) => t.name === target)
                              ?.documents || []
                          );
                        });

                        const availableArrayRefDocs = createMemo(() => {
                          const raw = formData()[prop.key];
                          const linkedIds = new Set<string>(
                            Array.isArray(raw) ? (raw as string[]) : []
                          );
                          return targetTableDocs().filter(
                            (tdoc) => !linkedIds.has(tdoc.id)
                          );
                        });

                        const fieldTitle = () =>
                          formatFieldTitle(prop.key, prop.def.title);

                        const fieldSpanClass = () => {
                          if (isMarkdownField()) return "min-w-0 col-span-full";
                          if (isArrayRef()) {
                            return "min-w-0 @xl:col-span-2 @4xl:col-span-3 @6xl:col-span-2";
                          }
                          if (isSingleRef()) return "min-w-0 @xl:col-span-2";
                          return "min-w-0";
                        };

                        return (
                            <div class={fieldSpanClass()}>
                              <label class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs font-medium text-slate-300 mb-1">
                                <span class="flex flex-wrap items-center gap-y-0.5 min-w-0">
                                  <span title={prop.key}>
                                    {fieldTitle()}
                                    <Show when={prop.required}>
                                      <span class="ml-1 text-rose-400">*</span>
                                    </Show>
                                  </span>
                                  <Show when={refTarget()}>
                                    <span class="ml-2 rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300 border border-indigo-500/30">
                                      ref → {refTarget()}
                                    </span>
                                  </Show>
                                </span>
                                <Show when={prop.def.description}>
                                  <span
                                    class="text-[11px] font-normal text-slate-500 truncate max-w-full @lg:max-w-xs"
                                    title={prop.def.description}
                                  >
                                    {prop.def.description}
                                  </span>
                                </Show>
                              </label>

                              {/* 1. Enum Select */}
                              <Show when={Array.isArray(prop.def.enum)}>
                                <select
                                  value={String(formData()[prop.key] ?? "")}
                                  onChange={(e) =>
                                    updateField(prop.key, e.currentTarget.value)
                                  }
                                  class="w-full min-w-0 max-w-full truncate rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                                >
                                  <option value="">-- Select {fieldTitle()} --</option>
                                  <For each={prop.def.enum as string[]}>
                                    {(opt) => <option value={opt}>{opt}</option>}
                                  </For>
                                </select>
                              </Show>

                              {/* 2. Single Reference (1:1 / n:1 UUID) */}
                              <Show when={isSingleRef()}>
                                <div class="flex items-center gap-2 min-w-0">
                                  <select
                                    value={String(formData()[prop.key] ?? "")}
                                    onChange={(e) =>
                                      updateField(prop.key, e.currentTarget.value)
                                    }
                                    class="min-w-0 flex-1 w-full max-w-full truncate rounded-lg border border-indigo-500/40 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                                  >
                                    <option value="">
                                      -- Select {refTarget()} document --
                                    </option>
                                    <For each={targetTableDocs()}>
                                      {(tdoc) => (
                                        <option value={tdoc.id}>
                                          {tdoc.title || tdoc.filename} (
                                          {tdoc.filename})
                                        </option>
                                      )}
                                    </For>
                                  </select>
                                  <Show
                                    when={
                                      formData()[prop.key] &&
                                      uuidLookup().has(String(formData()[prop.key]))
                                    }
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const target = uuidLookup().get(
                                          String(formData()[prop.key])
                                        );
                                        if (target) {
                                          navigateToDocument(
                                            target.model,
                                            target.filename
                                          );
                                        }
                                      }}
                                      class="shrink-0 flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-2.5 py-1.5 text-xs text-indigo-300 hover:bg-indigo-900/50"
                                      title="Jump to referenced document"
                                    >
                                      <ExternalLink class="h-3.5 w-3.5" />
                                      Open
                                    </button>
                                  </Show>
                                </div>
                              </Show>

                              {/* 3. Reference List (1:n / n:n UUID[]) */}
                              <Show when={isArrayRef()}>
                                <div class="min-w-0 rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2">
                                  <div class="flex flex-wrap gap-1.5 min-w-0">
                                    <For
                                      each={
                                        Array.isArray(formData()[prop.key])
                                          ? (formData()[prop.key] as string[])
                                          : []
                                      }
                                      fallback={
                                        <span class="text-xs text-slate-500">
                                          No {refTarget()} linked yet.
                                        </span>
                                      }
                                    >
                                      {(refUuid) => {
                                        const resolved = () =>
                                          uuidLookup().get(refUuid);
                                        return (
                                          <span
                                            class={`inline-flex max-w-full items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs ${resolved()
                                              ? "border-indigo-500/40 bg-indigo-950/40 text-indigo-200"
                                              : "border-rose-500/50 bg-rose-950/50 text-rose-200"
                                              }`}
                                          >
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const r = resolved();
                                                if (r) {
                                                  navigateToDocument(
                                                    r.model,
                                                    r.filename
                                                  );
                                                }
                                              }}
                                              class="min-w-0 hover:underline font-medium flex items-center gap-1"
                                            >
                                              <span class="truncate">
                                                {resolved()
                                                  ? resolved()!.title
                                                  : `Dangling UUID: ${refUuid.slice(
                                                    0,
                                                    8
                                                  )}...`}
                                              </span>
                                              <Show when={resolved()}>
                                                <ExternalLink class="h-3 w-3 shrink-0 opacity-70" />
                                              </Show>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const current: string[] =
                                                  Array.isArray(formData()[prop.key])
                                                    ? formData()[prop.key]
                                                    : [];
                                                updateField(
                                                  prop.key,
                                                  current.filter(
                                                    (id) => id !== refUuid
                                                  )
                                                );
                                              }}
                                              class="shrink-0 text-slate-400 hover:text-rose-300"
                                            >
                                              <X class="h-3 w-3" />
                                            </button>
                                          </span>
                                        );
                                      }}
                                    </For>
                                  </div>

                                  <select
                                    onChange={(e) => {
                                      const val = e.currentTarget.value;
                                      if (!val) return;
                                      const current: string[] = Array.isArray(
                                        formData()[prop.key]
                                      )
                                        ? formData()[prop.key]
                                        : [];
                                      if (!current.includes(val)) {
                                        updateField(prop.key, [...current, val]);
                                      }
                                      e.currentTarget.value = "";
                                    }}
                                    class="w-full min-w-0 max-w-full truncate rounded border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 focus:outline-none"
                                  >
                                    <option value="">
                                      + Link a document from '{refTarget()}'...
                                    </option>
                                    <For each={availableArrayRefDocs()}>
                                      {(tdoc) => (
                                        <option value={tdoc.id}>
                                          {tdoc.title || tdoc.filename} (
                                          {tdoc.filename})
                                        </option>
                                      )}
                                    </For>
                                  </select>
                                </div>
                              </Show>

                              {/* 4. Boolean Toggle */}
                              <Show when={prop.def.type === "boolean"}>
                                <label class="inline-flex items-center gap-2 pt-1 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(formData()[prop.key])}
                                    onChange={(e) =>
                                      updateField(prop.key, e.currentTarget.checked)
                                    }
                                    class="h-4 w-4 rounded border-slate-700 bg-slate-950 text-indigo-600"
                                  />
                                  <span class="text-xs text-slate-300">
                                    {formData()[prop.key] ? "True" : "False"}
                                  </span>
                                </label>
                              </Show>

                              {/* 5. Number / Integer */}
                              <Show
                                when={
                                  prop.def.type === "number" ||
                                  prop.def.type === "integer"
                                }
                              >
                                <input
                                  type="number"
                                  step={prop.def.type === "integer" ? "1" : "any"}
                                  value={formData()[prop.key] ?? ""}
                                  onInput={(e) => {
                                    const v = e.currentTarget.value;
                                    updateField(
                                      prop.key,
                                      v === "" ? null : Number(v)
                                    );
                                  }}
                                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                                />
                              </Show>

                              {/* 6. Image Attachment Field */}
                              <Show when={isImageField()}>
                                <div class="space-y-2 min-w-0">
                                  <div class="flex gap-2 min-w-0">
                                    <input
                                      type="text"
                                      value={String(formData()[prop.key] ?? "")}
                                      onInput={(e) =>
                                        updateField(prop.key, e.currentTarget.value)
                                      }
                                      placeholder="images/diagram.png"
                                      class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleImageFileSelect(prop.key, false)
                                      }
                                      class="shrink-0 flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                                    >
                                      <ImageIcon class="h-3.5 w-3.5" />
                                      Upload
                                    </button>
                                  </div>
                                  <Show when={formData()[prop.key]}>
                                    <img
                                      src={api.resolveModelAssetUrl(
                                        props.projectRoot,
                                        props.table.name,
                                        String(formData()[prop.key])
                                      )}
                                      alt={fieldTitle()}
                                      class="max-h-40 rounded border border-slate-800 object-contain"
                                    />
                                  </Show>
                                </div>
                              </Show>

                              {/* 7. Plain StringArray (non-reference) */}
                              <Show
                                when={
                                  prop.def.type === "array" && !isArrayRef()
                                }
                              >
                                <input
                                  type="text"
                                  value={
                                    Array.isArray(formData()[prop.key])
                                      ? formData()[prop.key].join(", ")
                                      : ""
                                  }
                                  onInput={(e) =>
                                    updateField(
                                      prop.key,
                                      e.currentTarget.value
                                        .split(",")
                                        .map((s) => s.trim())
                                        .filter(Boolean)
                                    )
                                  }
                                  placeholder="Comma-separated items..."
                                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100"
                                />
                              </Show>

                              {/* 8. Markdown Text Property (non-body) */}
                              <Show when={isMarkdownField()}>
                                <Show
                                  when={viewMode() !== "browse"}
                                  fallback={
                                    <div class="rounded-lg border border-slate-800 bg-slate-950/60 p-4">
                                      <MarkdownRenderer
                                        markdown={String(
                                          formData()[prop.key] || ""
                                        )}
                                        projectRoot={props.projectRoot}
                                        model={props.table.name}
                                      />
                                    </div>
                                  }
                                >
                                  <textarea
                                    rows={4}
                                    value={String(formData()[prop.key] ?? "")}
                                    onInput={(e) =>
                                      updateField(prop.key, e.currentTarget.value)
                                    }
                                    class="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                                  />
                                </Show>
                              </Show>

                              {/* 9. Default String / Date-Time Input */}
                              <Show
                                when={
                                  prop.def.type === "string" &&
                                  !Array.isArray(prop.def.enum) &&
                                  !isSingleRef() &&
                                  !isImageField() &&
                                  !isMarkdownField()
                                }
                              >
                                <input
                                  type="text"
                                  value={String(formData()[prop.key] ?? "")}
                                  onInput={(e) =>
                                    updateField(prop.key, e.currentTarget.value)
                                  }
                                  placeholder={
                                    prop.def.format === "date-time"
                                      ? "YYYY-MM-DDTHH:mm:ssZ"
                                      : ""
                                  }
                                  class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                                />
                              </Show>
                            </div>
                            );
                    }}
                          </For>
                </div>
              </Show>
            </div>

            {/* Markdown Body Section (Browse / Split / Edit with Mermaid & Image Upload) */}
            <Show when={hasBodyProperty()}>
              <div class="rounded-xl border border-slate-800 bg-slate-900/50 overflow-hidden">
                <div class="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5">
                  <div class="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <span>Markdown Document Body</span>
                    <span class="rounded bg-slate-800 px-2 py-0.5 font-normal text-[11px] text-slate-400">
                      Supports GFM + Mermaid Diagrams + /images/
                    </span>
                  </div>
                  <Show when={viewMode() !== "browse"}>
                    <button
                      type="button"
                      onClick={() => handleImageFileSelect("body", true)}
                      class="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                      title="Upload image to /<model>/images/ and insert Markdown link (or paste image with Ctrl+V)"
                    >
                      <ImageIcon class="h-3.5 w-3.5 text-indigo-400" />
                      Insert Image (/{props.table.name}/images/)
                    </button>
                  </Show>
                </div>

                <div
                  class={
                    viewMode() === "split"
                      ? "grid grid-cols-1 @2xl:grid-cols-2 divide-y @2xl:divide-y-0 @2xl:divide-x divide-slate-800"
                      : ""
                  }
                >
                  <Show
                    when={viewMode() === "edit" || viewMode() === "split"}
                  >
                    <div class="flex flex-col">
                      <textarea
                        rows={18}
                        value={String(formData().body ?? "")}
                        onInput={(e) =>
                          updateField("body", e.currentTarget.value)
                        }
                        onPaste={handleMarkdownPaste}
                        placeholder="Write Markdown prose here... Paste screenshots directly with Ctrl+V or add ```mermaid diagram blocks."
                        class="w-full flex-1 bg-slate-950 p-5 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none resize-y"
                      />
                    </div>
                  </Show>

                  <Show
                    when={viewMode() === "browse" || viewMode() === "split"}
                  >
                    <div class="p-6 bg-slate-950/40 overflow-x-auto">
                      <MarkdownRenderer
                        markdown={String(formData().body || "")}
                        projectRoot={props.projectRoot}
                        model={props.table.name}
                      />
                    </div>
                  </Show>
                </div>
              </div>
            </Show>

            {/* Bidirectional Relationships: Incoming References ("Referenced By") & Inline Creation */}
            <Show when={!isCreatingNew() && activeDoc()}>
              <div class="rounded-xl border border-slate-800 bg-slate-900/40 p-5 space-y-3">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <Link2 class="h-4 w-4 text-indigo-400" />
                    Referenced By ({activeDoc()!.referenced_by.length} Incoming
                    Links)
                  </div>

                  {/* Inline "+ Add Related <ChildTable>" shortcuts */}
                  <div class="flex flex-wrap items-center gap-2">
                    <For each={childTableLinks()}>
                      {(link) => (
                        <button
                          onClick={() => {
                            const docId = activeDoc()!.id;
                            const prefill: Record<string, any> = {
                              __targetTable: link.childTable,
                              [link.property]: link.isList ? [docId] : docId,
                            };
                            guardNavigation(() => {
                              setPrefillNextNewDoc(prefill);
                              props.onSelectDocument(link.childTable, null);
                            });
                          }}
                          class="flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-950/30 px-2.5 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-900/40"
                        >
                          <Plus class="h-3 w-3" />
                          New {link.childTable} ({link.property})
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <Show
                  when={activeDoc()!.referenced_by.length > 0}
                  fallback={
                    <p class="text-xs text-slate-500">
                      No other documents in the project currently reference this
                      document's UUID.
                    </p>
                  }
                >
                  <div class="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-3 gap-2.5">
                    <For each={activeDoc()!.referenced_by}>
                      {(incoming) => (
                        <button
                          onClick={() =>
                            navigateToDocument(
                              incoming.source_model,
                              incoming.source_filename
                            )
                          }
                          class="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-left transition hover:border-indigo-500/50 hover:bg-slate-900"
                        >
                          <div class="min-w-0">
                            <div class="truncate text-xs font-semibold text-slate-200">
                              {incoming.source_title}
                            </div>
                            <div class="text-[11px] text-slate-500 font-mono">
                              {incoming.source_model}.{incoming.property}
                            </div>
                          </div>
                          <ExternalLink class="h-3.5 w-3.5 text-slate-500 shrink-0 ml-2" />
                        </button>
                      )}
                    </For>
                  </div>
                </Show>
              </div>
            </Show>
          </div>
        </Show>
      </div>

      {/* Unsaved Changes Navigation Guard Modal */}
      <Show when={pendingNavigation()}>
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unsaved-changes-dialog-title"
            class="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div class="flex items-center gap-2 text-amber-400">
              <AlertTriangle class="h-5 w-5 shrink-0" />
              <h3
                id="unsaved-changes-dialog-title"
                class="text-base font-semibold text-slate-100"
              >
                Unsaved Changes
              </h3>
            </div>
            <p class="text-xs text-slate-300 leading-relaxed">
              You have unsaved changes in{" "}
              <strong>
                {String(
                  formData().title ||
                  activeDoc()?.title ||
                  activeDoc()?.filename ||
                  "this document"
                )}
              </strong>
              . What would you like to do before leaving?
            </p>
            <div class="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving()}
                onClick={() => setPendingNavigation(null)}
                class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving()}
                onClick={handleConfirmDiscardAndNavigate}
                class="rounded-lg border border-amber-500/40 bg-amber-950/50 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-900/50 disabled:opacity-50"
              >
                Discard
              </button>
              <button
                type="button"
                disabled={saving()}
                onClick={handleConfirmSaveAndNavigate}
                class="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Save class="h-3.5 w-3.5" />
                {saving() ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      </Show>

      {/* Referential Integrity Delete Blocked Modal */}
      <Show when={deleteBlockedRefs()}>
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div class="w-full max-w-lg rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4">
            <div class="flex items-center gap-2 text-amber-400">
              <AlertTriangle class="h-5 w-5" />
              <h3 class="text-base font-semibold text-slate-100">
                Deletion Blocked by Referential Integrity
              </h3>
            </div>
            <p class="text-xs text-slate-300 leading-relaxed">
              <strong>{activeDoc()?.title}</strong> is currently referenced by{" "}
              <strong>{deleteBlockedRefs()!.length}</strong> document(s). To
              prevent dangling UUID references in your repository, choose how to
              proceed:
            </p>
            <div class="max-h-44 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-3 space-y-1.5">
              <For each={deleteBlockedRefs()!}>
                {(r) => (
                  <div class="flex items-center justify-between text-xs text-slate-300">
                    <span class="font-medium">{r.source_title}</span>
                    <span class="font-mono text-[11px] text-indigo-300">
                      {r.source_model}/{r.source_filename} ({r.property})
                    </span>
                  </div>
                )}
              </For>
            </div>
            <div class="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteBlockedRefs(null)}
                class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancel (Keep Document)
              </button>
              <button
                onClick={async () => {
                  const doc = activeDoc();
                  if (!doc) return;
                  setDeleteBlockedRefs(null);
                  await props.onDeleteDocument(
                    props.table.name,
                    doc.filename,
                    "strip"
                  );
                }}
                class="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500"
              >
                Strip References &amp; Delete
              </button>
              <button
                onClick={async () => {
                  const doc = activeDoc();
                  if (!doc) return;
                  setDeleteBlockedRefs(null);
                  await props.onDeleteDocument(
                    props.table.name,
                    doc.filename,
                    "cascade"
                  );
                }}
                class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Cascade Delete Dependent Docs
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}
