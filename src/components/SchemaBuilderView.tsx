import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import {
  Plus,
  Trash2,
  Save,
  Code,
  Share2,
  ArrowRight,
  Lock,
  Edit3,
  AlertTriangle,
  CheckCircle2,
  Layers,
} from "lucide-solid";
import type {
  ProjectConfig,
  PropertyMigrationOp,
  TableInfo,
} from "../types";

export type PropertyKind =
  | "string"
  | "markdown"
  | "enum"
  | "number"
  | "integer"
  | "boolean"
  | "date-time"
  | "image"
  | "ref-single"
  | "ref-list"
  | "string-list";

interface EditablePropertyRow {
  uiId: string;
  originalKey: string | null;
  key: string;
  kind: PropertyKind;
  required: boolean;
  defaultValue: string;
  description: string;
  enumValues: string; // comma-separated
  refTarget: string;
  sharedKey: string | null;
  minLength: string;
  maxLength: string;
  minimum: string;
  maximum: string;
}

const SYSTEM_FIELD_SET = new Set([
  "id",
  "title",
  "created_on",
  "created_by",
  "modified_on",
  "modified_by",
]);

function inferPropertyKind(key: string, def: Record<string, any>): PropertyKind {
  if (def["x-schemor-ref"]) {
    return def.type === "array" ? "ref-list" : "ref-single";
  }
  if (def["x-schemor-media"] === "image") return "image";
  if (def["x-schemor-multiline"] === "markdown" || key === "body") {
    return "markdown";
  }
  if (Array.isArray(def.enum)) return "enum";
  if (def.type === "string" && def.format === "date-time") return "date-time";
  if (def.type === "boolean") return "boolean";
  if (def.type === "integer") return "integer";
  if (def.type === "number") return "number";
  if (def.type === "array") return "string-list";
  return "string";
}

function rowToJsonSchemaProperty(row: EditablePropertyRow): Record<string, any> {
  const out: Record<string, any> = {};
  if (row.description.trim()) {
    out.description = row.description.trim();
  }
  if (row.sharedKey) {
    out["x-schemor-shared"] = row.sharedKey;
  }

  switch (row.kind) {
    case "string":
      out.type = "string";
      if (row.minLength.trim() !== "" && !isNaN(Number(row.minLength))) {
        out.minLength = Number(row.minLength);
      }
      if (row.maxLength.trim() !== "" && !isNaN(Number(row.maxLength))) {
        out.maxLength = Number(row.maxLength);
      }
      if (row.defaultValue !== "") out.default = row.defaultValue;
      break;

    case "markdown":
      out.type = "string";
      if (row.key !== "body") {
        out["x-schemor-multiline"] = "markdown";
      }
      out.default = row.defaultValue;
      break;

    case "enum": {
      out.type = "string";
      const opts = row.enumValues
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      out.enum = opts.length > 0 ? opts : ["option-1"];
      if (row.defaultValue.trim()) {
        out.default = row.defaultValue.trim();
      } else if (out.enum.length > 0) {
        out.default = out.enum[0];
      }
      break;
    }

    case "number":
    case "integer":
      out.type = row.kind;
      if (row.minimum.trim() !== "" && !isNaN(Number(row.minimum))) {
        out.minimum = Number(row.minimum);
      }
      if (row.maximum.trim() !== "" && !isNaN(Number(row.maximum))) {
        out.maximum = Number(row.maximum);
      }
      if (row.defaultValue.trim() !== "" && !isNaN(Number(row.defaultValue))) {
        out.default = Number(row.defaultValue);
      }
      break;

    case "boolean":
      out.type = "boolean";
      if (row.defaultValue === "true") out.default = true;
      if (row.defaultValue === "false") out.default = false;
      break;

    case "date-time":
      out.type = "string";
      out.format = "date-time";
      if (row.defaultValue.trim()) out.default = row.defaultValue.trim();
      break;

    case "image":
      out.type = "string";
      out["x-schemor-media"] = "image";
      if (row.defaultValue.trim()) out.default = row.defaultValue.trim();
      break;

    case "ref-single":
      out.type = "string";
      out.format = "uuid";
      out["x-schemor-ref"] = row.refTarget || "";
      break;

    case "ref-list":
      out.type = "array";
      out.items = { format: "uuid", type: "string" };
      out.uniqueItems = true;
      out["x-schemor-ref"] = row.refTarget || "";
      break;

    case "string-list":
      out.type = "array";
      out.items = { type: "string" };
      break;
  }

  return out;
}

interface SchemaBuilderViewProps {
  table: TableInfo;
  allTables: TableInfo[];
  projectConfig: ProjectConfig;
  onSaveSchema: (
    model: string,
    schema: Record<string, any>,
    migrations: PropertyMigrationOp[]
  ) => Promise<void>;
  onRenameTable: (oldModel: string, newModel: string) => Promise<void>;
  onDeleteTable: (model: string, force: boolean) => Promise<void>;
  onPromoteSharedProperty: (key: string, propSchema: Record<string, any>) => Promise<void>;
}

export function SchemaBuilderView(props: SchemaBuilderViewProps) {
  const [format, setFormat] = createSignal<string>("md");
  const [rows, setRows] = createSignal<EditablePropertyRow[]>([]);
  const [deletedOriginalKeys, setDeletedOriginalKeys] = createSignal<string[]>([]);
  const [showRawJson, setShowRawJson] = createSignal(false);
  const [editingTableName, setEditingTableName] = createSignal(false);
  const [newTableName, setNewTableName] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [statusMsg, setStatusMsg] = createSignal<string | null>(null);
  const [errorMsg, setErrorMsg] = createSignal<string | null>(null);
  const [confirmDeleteTable, setConfirmDeleteTable] = createSignal(false);

  // Sync editor rows whenever the active table changes
  createEffect(() => {
    const tbl = props.table;
    setFormat(tbl.format || "md");
    setNewTableName(tbl.name);
    setEditingTableName(false);
    setDeletedOriginalKeys([]);
    setErrorMsg(null);

    const schemaProps = tbl.schema?.properties || {};
    const reqSet = new Set<string>(
      Array.isArray(tbl.schema?.required) ? tbl.schema.required : []
    );

    const loadedRows: EditablePropertyRow[] = [];
    Object.entries(schemaProps).forEach(([key, rawDef], idx) => {
      if (SYSTEM_FIELD_SET.has(key)) return;
      const def = (rawDef || {}) as Record<string, any>;
      const kind = inferPropertyKind(key, def);
      loadedRows.push({
        uiId: `prop-${tbl.name}-${idx}-${key}`,
        originalKey: key,
        key,
        kind,
        required: reqSet.has(key),
        defaultValue:
          def.default !== undefined && def.default !== null
            ? String(def.default)
            : "",
        description: def.description || "",
        enumValues: Array.isArray(def.enum) ? def.enum.join(", ") : "",
        refTarget: def["x-schemor-ref"] || props.allTables[0]?.name || "",
        sharedKey: def["x-schemor-shared"] || null,
        minLength: def.minLength !== undefined ? String(def.minLength) : "",
        maxLength: def.maxLength !== undefined ? String(def.maxLength) : "",
        minimum: def.minimum !== undefined ? String(def.minimum) : "",
        maximum: def.maximum !== undefined ? String(def.maximum) : "",
      });
    });

    setRows(loadedRows);
  });

  const updateRow = (
    uiId: string,
    updater: (r: EditablePropertyRow) => EditablePropertyRow
  ) => {
    setRows((prev) => prev.map((r) => (r.uiId === uiId ? updater(r) : r)));
  };

  const addBlankProperty = () => {
    const idx = rows().length + 1;
    setRows((prev) => [
      ...prev,
      {
        uiId: `new-${Date.now()}-${idx}`,
        originalKey: null,
        key: `field_${idx}`,
        kind: "string",
        required: false,
        defaultValue: "",
        description: "",
        enumValues: "draft, active, archived",
        refTarget: props.allTables[0]?.name || props.table.name,
        sharedKey: null,
        minLength: "",
        maxLength: "",
        minimum: "",
        maximum: "",
      },
    ]);
  };

  const addSharedPropertyToTable = (sharedKey: string) => {
    const sharedDef = props.projectConfig.shared_properties?.[sharedKey];
    if (!sharedDef) return;
    if (rows().some((r) => r.key === sharedKey)) {
      setErrorMsg(`Property '${sharedKey}' already exists on this table.`);
      return;
    }
    const def = sharedDef.schema || {};
    const kind = inferPropertyKind(sharedKey, def);
    setRows((prev) => [
      ...prev,
      {
        uiId: `shared-${Date.now()}-${sharedKey}`,
        originalKey: null,
        key: sharedKey,
        kind,
        required: true,
        defaultValue:
          def.default !== undefined && def.default !== null
            ? String(def.default)
            : "",
        description: def.description || "",
        enumValues: Array.isArray(def.enum) ? def.enum.join(", ") : "",
        refTarget: def["x-schemor-ref"] || props.allTables[0]?.name || "",
        sharedKey,
        minLength: def.minLength !== undefined ? String(def.minLength) : "",
        maxLength: def.maxLength !== undefined ? String(def.maxLength) : "",
        minimum: def.minimum !== undefined ? String(def.minimum) : "",
        maximum: def.maximum !== undefined ? String(def.maximum) : "",
      },
    ]);
  };

  const removePropertyRow = (row: EditablePropertyRow) => {
    if (row.originalKey) {
      const affectedCount = props.table.documents.filter(
        (d) => d.data && d.data[row.originalKey!] !== undefined
      ).length;
      if (
        affectedCount > 0 &&
        !window.confirm(
          `Remove property '${row.originalKey}'? Upon saving the schema, this field will be stripped from ${affectedCount} existing document(s) in '${props.table.name}'.`
        )
      ) {
        return;
      }
      setDeletedOriginalKeys((prev) => [...prev, row.originalKey!]);
    }
    setRows((prev) => prev.filter((r) => r.uiId !== row.uiId));
  };

  const pendingMigrations = createMemo<PropertyMigrationOp[]>(() => {
    const ops: PropertyMigrationOp[] = [];
    for (const delKey of deletedOriginalKeys()) {
      ops.push({ op: "delete_property", name: delKey });
    }
    for (const r of rows()) {
      if (r.originalKey && r.originalKey !== r.key.trim() && r.key.trim()) {
        ops.push({
          op: "rename_property",
          from: r.originalKey,
          to: r.key.trim(),
        });
      }
    }
    return ops;
  });

  const constructedSchema = createMemo<Record<string, any>>(() => {
    const properties: Record<string, any> = {
      id: {
        format: "uuid",
        readOnly: true,
        type: "string",
        "x-schemor-system": true,
      },
      title: {
        minLength: 1,
        type: "string",
        "x-schemor-system": true,
      },
      created_on: {
        format: "date-time",
        readOnly: true,
        type: "string",
        "x-schemor-system": true,
      },
      created_by: {
        readOnly: true,
        type: "string",
        "x-schemor-system": true,
      },
      modified_on: {
        format: "date-time",
        readOnly: true,
        type: "string",
        "x-schemor-system": true,
      },
      modified_by: {
        readOnly: true,
        type: "string",
        "x-schemor-system": true,
      },
    };

    const requiredSet = new Set<string>(Array.from(SYSTEM_FIELD_SET));

    for (const r of rows()) {
      const cleanKey = r.key.trim();
      if (!cleanKey || SYSTEM_FIELD_SET.has(cleanKey)) continue;
      properties[cleanKey] = rowToJsonSchemaProperty(r);
      if (r.required) {
        requiredSet.add(cleanKey);
      }
    }

    if (format() === "md") {
      if (!properties.body) {
        properties.body = {
          default: "",
          description: "Markdown body content.",
          type: "string",
        };
      }
      requiredSet.add("body");
    }

    const sortedProps: Record<string, any> = {};
    Object.keys(properties)
      .sort()
      .forEach((k) => {
        sortedProps[k] = properties[k];
      });

    return {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      additionalProperties: false,
      properties: sortedProps,
      required: Array.from(requiredSet).sort(),
      title: props.table.name,
      type: "object",
      "x-schemor-format": format(),
    };
  });

  const handleSave = async () => {
    setErrorMsg(null);
    setStatusMsg(null);

    // Check for empty or duplicate property keys
    const seen = new Set<string>();
    for (const r of rows()) {
      const k = r.key.trim();
      if (!k) {
        setErrorMsg("All properties must have a non-empty key name.");
        return;
      }
      if (SYSTEM_FIELD_SET.has(k)) {
        setErrorMsg(`'${k}' is a reserved system property name.`);
        return;
      }
      if (seen.has(k)) {
        setErrorMsg(`Duplicate property key '${k}'.`);
        return;
      }
      seen.add(k);
    }

    setSaving(true);
    try {
      await props.onSaveSchema(
        props.table.name,
        constructedSchema(),
        pendingMigrations()
      );
      setStatusMsg(
        `Saved ${props.table.name}.schema.json and applied data migrations.`
      );
      setTimeout(() => setStatusMsg(null), 3500);
    } catch (e: any) {
      setErrorMsg(String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleRenameSubmit = async () => {
    const target = newTableName().trim();
    if (!target || target === props.table.name) {
      setEditingTableName(false);
      return;
    }
    try {
      await props.onRenameTable(props.table.name, target);
      setEditingTableName(false);
    } catch (e: any) {
      setErrorMsg(String(e));
    }
  };

  const availableSharedKeys = createMemo(() =>
    Object.keys(props.projectConfig.shared_properties || {})
  );

  return (
    <div class="flex h-full flex-col overflow-hidden bg-slate-950">
      {/* Header Bar */}
      <div class="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 bg-slate-900/60 px-6 py-4">
        <div class="flex items-center gap-3">
          <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
            <Layers class="h-5 w-5" />
          </div>
          <div>
            <div class="flex items-center gap-2">
              <Show
                when={editingTableName()}
                fallback={
                  <>
                    <h2 class="text-lg font-semibold text-slate-100">
                      {props.table.name}
                    </h2>
                    <span class="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-400">
                      /{props.table.name}/{props.table.name}.schema.json
                    </span>
                    <button
                      onClick={() => setEditingTableName(true)}
                      class="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                      title="Rename Table & Update x-schemor-ref Links"
                    >
                      <Edit3 class="h-3.5 w-3.5" />
                    </button>
                  </>
                }
              >
                <div class="flex items-center gap-2">
                  <input
                    type="text"
                    value={newTableName()}
                    onInput={(e) => setNewTableName(e.currentTarget.value)}
                    class="rounded border border-indigo-500 bg-slate-900 px-2.5 py-1 text-sm text-slate-100 focus:outline-none"
                  />
                  <button
                    onClick={handleRenameSubmit}
                    class="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => {
                      setNewTableName(props.table.name);
                      setEditingTableName(false);
                    }}
                    class="rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                </div>
              </Show>
            </div>
            <p class="text-xs text-slate-400">
              Mode 1: Schema &amp; Model Definition — {props.table.documents.length}{" "}
              document(s) in table
            </p>
          </div>
        </div>

        <div class="flex items-center gap-3">
          {/* Format Selector */}
          <div class="flex items-center rounded-lg border border-slate-800 bg-slate-950 p-1">
            <span class="px-2 text-xs font-medium text-slate-400">Format:</span>
            {(["md", "yaml", "json"] as const).map((fmt) => (
              <button
                onClick={() => setFormat(fmt)}
                class={`rounded-md px-2.5 py-1 text-xs font-medium uppercase transition ${
                  format() === fmt
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                .{fmt}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowRawJson(!showRawJson())}
            class={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              showRawJson()
                ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-300"
                : "border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Code class="h-3.5 w-3.5" />
            JSON Schema
          </button>

          <button
            onClick={() => setConfirmDeleteTable(true)}
            class="flex items-center gap-1.5 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-900/40"
          >
            <Trash2 class="h-3.5 w-3.5" />
            Delete Table
          </button>

          <button
            onClick={handleSave}
            disabled={saving()}
            class="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            <Save class="h-3.5 w-3.5" />
            {saving() ? "Saving..." : "Save Schema & Migrate"}
          </button>
        </div>
      </div>

      {/* Format Change / Pending Migrations Banner */}
      <Show
        when={
          format() !== props.table.format || pendingMigrations().length > 0
        }
      >
        <div class="flex flex-wrap items-center gap-4 border-b border-amber-500/30 bg-amber-950/30 px-6 py-2.5 text-xs text-amber-200">
          <div class="flex items-center gap-1.5 font-semibold text-amber-300">
            <AlertTriangle class="h-4 w-4" />
            Pending Data Migrations on Save:
          </div>
          <Show when={format() !== props.table.format}>
            <span class="rounded bg-amber-500/20 px-2 py-0.5">
              Convert {props.table.documents.length} file(s) from{" "}
              <strong>.{props.table.format}</strong> <ArrowRight class="inline h-3 w-3" />{" "}
              <strong>.{format()}</strong>
            </span>
          </Show>
          <For each={pendingMigrations()}>
            {(op) => (
              <span class="rounded bg-amber-500/20 px-2 py-0.5 font-mono">
                {op.op === "rename_property"
                  ? `Rename '${op.from}' → '${op.to}'`
                  : `Strip deleted field '${op.name}'`}
              </span>
            )}
          </For>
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

      {/* Main Content Split */}
      <div class="flex flex-1 overflow-hidden">
        <div class="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Locked System Fields Summary */}
          <div class="rounded-xl border border-slate-800/90 bg-slate-900/40 p-4">
            <div class="flex items-center justify-between mb-2">
              <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Lock class="h-3.5 w-3.5 text-slate-500" />
                Automatic System Fields (Included on Every Table)
              </div>
              <span class="text-xs text-slate-500">
                Managed automatically by Schemor
              </span>
            </div>
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {[
                { k: "id", t: "uuid (PK)" },
                { k: "title", t: "string → slug" },
                { k: "created_on", t: "date-time" },
                { k: "created_by", t: "string" },
                { k: "modified_on", t: "date-time" },
                { k: "modified_by", t: "string" },
              ].map((sys) => (
                <div class="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2">
                  <div class="font-mono text-xs font-semibold text-slate-200">
                    {sys.k}
                  </div>
                  <div class="text-[11px] text-slate-500">{sys.t}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Custom Properties Section */}
          <div class="space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="text-sm font-semibold text-slate-200">
                Custom Model Properties ({rows().length})
              </h3>
              <div class="flex items-center gap-2">
                <Show when={availableSharedKeys().length > 0}>
                  <select
                    onChange={(e) => {
                      const val = e.currentTarget.value;
                      if (val) {
                        addSharedPropertyToTable(val);
                        e.currentTarget.value = "";
                      }
                    }}
                    class="rounded-lg border border-indigo-500/40 bg-indigo-950/30 px-3 py-1.5 text-xs font-medium text-indigo-200 focus:outline-none"
                  >
                    <option value="">+ Add Shared Property...</option>
                    <For each={availableSharedKeys()}>
                      {(sk) => <option value={sk}>{sk}</option>}
                    </For>
                  </select>
                </Show>

                <button
                  onClick={addBlankProperty}
                  class="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700"
                >
                  <Plus class="h-3.5 w-3.5" />
                  Add Property
                </button>
              </div>
            </div>

            <div class="space-y-3">
              <For each={rows()}>
                {(row) => (
                  <div class="rounded-xl border border-slate-800 bg-slate-900/60 p-4 transition hover:border-slate-700">
                    <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                      {/* Property Key */}
                      <div class="md:col-span-3">
                        <label class="block text-[11px] font-medium text-slate-400 mb-1">
                          Property Key
                          <Show
                            when={
                              row.originalKey &&
                              row.originalKey !== row.key.trim()
                            }
                          >
                            <span class="ml-1.5 text-amber-400">
                              (was: {row.originalKey})
                            </span>
                          </Show>
                        </label>
                        <input
                          type="text"
                          value={row.key}
                          disabled={format() === "md" && row.key === "body"}
                          onInput={(e) =>
                            updateRow(row.uiId, (r) => ({
                              ...r,
                              key: e.currentTarget.value,
                            }))
                          }
                          class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                        />
                      </div>

                      {/* Kind Selector */}
                      <div class="md:col-span-3">
                        <label class="block text-[11px] font-medium text-slate-400 mb-1">
                          Data Type / Relationship
                        </label>
                        <select
                          value={row.kind}
                          disabled={format() === "md" && row.key === "body"}
                          onChange={(e) =>
                            updateRow(row.uiId, (r) => ({
                              ...r,
                              kind: e.currentTarget.value as PropertyKind,
                            }))
                          }
                          class="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none disabled:opacity-60"
                        >
                          <option value="string">String (Text)</option>
                          <option value="markdown">Markdown Prose</option>
                          <option value="enum">Enum (Fixed Choices)</option>
                          <option value="boolean">Boolean (Toggle)</option>
                          <option value="integer">Integer</option>
                          <option value="number">Number (Float)</option>
                          <option value="date-time">Date / Time (ISO)</option>
                          <option value="image">Image Attachment (/images/)</option>
                          <option value="ref-single">
                            Single Reference (1:1 / n:1 UUID)
                          </option>
                          <option value="ref-list">
                            Reference List (1:n / n:n UUID[])
                          </option>
                          <option value="string-list">
                            String Array (Tags)
                          </option>
                        </select>
                      </div>

                      {/* Contextual Configuration: Enum values, Reference target, or Default Value */}
                      <div class="md:col-span-4">
                        <Show when={row.kind === "enum"}>
                          <label class="block text-[11px] font-medium text-slate-400 mb-1">
                            Enum Options (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={row.enumValues}
                            onInput={(e) =>
                              updateRow(row.uiId, (r) => ({
                                ...r,
                                enumValues: e.currentTarget.value,
                              }))
                            }
                            placeholder="draft, planned, in-progress, completed"
                            class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                          />
                        </Show>

                        <Show
                          when={
                            row.kind === "ref-single" || row.kind === "ref-list"
                          }
                        >
                          <label class="block text-[11px] font-medium text-indigo-300 mb-1">
                            Target Table (x-schemor-ref)
                          </label>
                          <select
                            value={row.refTarget}
                            onChange={(e) =>
                              updateRow(row.uiId, (r) => ({
                                ...r,
                                refTarget: e.currentTarget.value,
                              }))
                            }
                            class="w-full rounded-lg border border-indigo-500/50 bg-indigo-950/30 px-2.5 py-1.5 text-xs text-indigo-200 focus:border-indigo-400 focus:outline-none"
                          >
                            <For each={props.allTables}>
                              {(t) => <option value={t.name}>{t.name}</option>}
                            </For>
                          </select>
                        </Show>

                        <Show
                          when={
                            row.kind !== "enum" &&
                            row.kind !== "ref-single" &&
                            row.kind !== "ref-list"
                          }
                        >
                          <label class="block text-[11px] font-medium text-slate-400 mb-1">
                            Default Value (auto-fills on required migration)
                          </label>
                          <input
                            type="text"
                            value={row.defaultValue}
                            onInput={(e) =>
                              updateRow(row.uiId, (r) => ({
                                ...r,
                                defaultValue: e.currentTarget.value,
                              }))
                            }
                            placeholder="Optional default..."
                            class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                          />
                        </Show>
                      </div>

                      {/* Required Toggle & Actions */}
                      <div class="md:col-span-2 flex items-center justify-end gap-2 pt-5">
                        <label class="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={row.required}
                            disabled={format() === "md" && row.key === "body"}
                            onChange={(e) =>
                              updateRow(row.uiId, (r) => ({
                                ...r,
                                required: e.currentTarget.checked,
                              }))
                            }
                            class="rounded border-slate-700 bg-slate-900 text-indigo-600 focus:ring-indigo-500"
                          />
                          Required
                        </label>

                        <button
                          onClick={() =>
                            props.onPromoteSharedProperty(
                              row.key.trim(),
                              rowToJsonSchemaProperty(row)
                            )
                          }
                          title="Save/Promote as Shared Project Property in schemor.json"
                          class={`rounded p-1.5 transition ${
                            row.sharedKey
                              ? "text-indigo-400 bg-indigo-500/15"
                              : "text-slate-500 hover:bg-slate-800 hover:text-slate-300"
                          }`}
                        >
                          <Share2 class="h-3.5 w-3.5" />
                        </button>

                        <Show when={!(format() === "md" && row.key === "body")}>
                          <button
                            onClick={() => removePropertyRow(row)}
                            title="Delete Property"
                            class="rounded p-1.5 text-slate-500 hover:bg-rose-950/50 hover:text-rose-400"
                          >
                            <Trash2 class="h-3.5 w-3.5" />
                          </button>
                        </Show>
                      </div>
                    </div>

                    {/* Second row: Description + Enum Default / Constraints */}
                    <div class="mt-2.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                      <div class="md:col-span-8">
                        <input
                          type="text"
                          value={row.description}
                          onInput={(e) =>
                            updateRow(row.uiId, (r) => ({
                              ...r,
                              description: e.currentTarget.value,
                            }))
                          }
                          placeholder="Property description (helps AI tools & form tooltips)..."
                          class="w-full rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1 text-xs text-slate-300 focus:border-slate-700 focus:outline-none"
                        />
                      </div>
                      <div class="md:col-span-4 flex items-center justify-end gap-2">
                        <Show when={row.kind === "enum"}>
                          <input
                            type="text"
                            value={row.defaultValue}
                            onInput={(e) =>
                              updateRow(row.uiId, (r) => ({
                                ...r,
                                defaultValue: e.currentTarget.value,
                              }))
                            }
                            placeholder="Default enum option"
                            class="w-full rounded border border-slate-800 bg-slate-950/60 px-2.5 py-1 text-xs text-slate-300"
                          />
                        </Show>
                        <Show when={row.sharedKey}>
                          <span class="rounded bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300 border border-indigo-500/30">
                            Shared: {row.sharedKey}
                          </span>
                        </Show>
                      </div>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </div>
        </div>

        {/* Collapsible Raw JSON Schema Preview */}
        <Show when={showRawJson()}>
          <div class="w-96 border-l border-slate-800 bg-slate-900/80 flex flex-col overflow-hidden">
            <div class="border-b border-slate-800 px-4 py-3 text-xs font-semibold text-slate-300 flex items-center justify-between">
              <span>{props.table.name}.schema.json Preview</span>
              <span class="font-mono text-[11px] text-slate-500">
                Draft 2020-12
              </span>
            </div>
            <pre class="flex-1 overflow-auto p-4 font-mono text-xs text-indigo-200/90 leading-relaxed">
              {JSON.stringify(constructedSchema(), null, 2)}
            </pre>
          </div>
        </Show>
      </div>

      {/* Delete Table Modal */}
      <Show when={confirmDeleteTable()}>
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div class="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <h3 class="text-base font-semibold text-slate-100 mb-2">
              Delete Table '{props.table.name}'?
            </h3>
            <p class="text-xs text-slate-400 mb-4 leading-relaxed">
              This will permanently delete{" "}
              <code class="text-slate-200">/{props.table.name}/</code> and all{" "}
              {props.table.documents.length} document(s) inside it. If other
              tables reference this table via{" "}
              <code class="text-indigo-300">x-schemor-ref</code>, you can choose
              whether to block or force-remove those referencing properties.
            </p>
            <div class="flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteTable(false)}
                class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  try {
                    await props.onDeleteTable(props.table.name, false);
                    setConfirmDeleteTable(false);
                  } catch (e: any) {
                    if (
                      window.confirm(
                        `${String(e)}\n\nForce delete and strip referencing schema properties?`
                      )
                    ) {
                      await props.onDeleteTable(props.table.name, true);
                      setConfirmDeleteTable(false);
                    }
                  }
                }}
                class="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Delete Table
              </button>
            </div>
          </div>
        </div>
      </Show>
    </div>
  );
}

