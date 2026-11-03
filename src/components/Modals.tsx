import { createEffect, createSignal, For, Show } from "solid-js";
import { X, Plus, Trash2, Settings, Layers } from "lucide-solid";
import type { ProjectConfig, SharedPropertyDef, UserSettings } from "../types";

interface NewTableModalProps {
  open: boolean;
  projectConfig: ProjectConfig;
  onClose: () => void;
  onCreate: (
    modelName: string,
    format: string,
    selectedShared: string[]
  ) => Promise<void>;
}

export function NewTableModal(props: NewTableModalProps) {
  const [name, setName] = createSignal("");
  const [format, setFormat] = createSignal<"md" | "yaml" | "json">("md");
  const [selectedShared, setSelectedShared] = createSignal<Set<string>>(
    new Set()
  );
  const [error, setError] = createSignal<string | null>(null);

  createEffect(() => {
    if (props.open) {
      setName("");
      setFormat("md");
      setError(null);
      const defaults = new Set<string>();
      const sp = props.projectConfig.shared_properties || {};
      for (const [k, def] of Object.entries(sp)) {
        if (def.default_on_new_tables) defaults.add(k);
      }
      setSelectedShared(defaults);
    }
  });

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    setError(null);
    if (!name().trim()) {
      setError("Please enter a table name.");
      return;
    }
    try {
      await props.onCreate(
        name().trim(),
        format(),
        Array.from(selectedShared())
      );
      props.onClose();
    } catch (err: any) {
      setError(String(err));
    }
  };

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
        <form
          onSubmit={handleSubmit}
          class="w-full max-w-md rounded-xl border border-slate-800 bg-slate-900 p-6 shadow-2xl space-y-4"
        >
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 text-slate-100 font-semibold text-base">
              <Layers class="h-5 w-5 text-indigo-400" />
              Create New Table / Model
            </div>
            <button
              type="button"
              onClick={props.onClose}
              class="text-slate-400 hover:text-slate-200"
            >
              <X class="h-4 w-4" />
            </button>
          </div>

          <Show when={error()}>
            <div class="rounded border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
              {error()}
            </div>
          </Show>

          <div>
            <label class="block text-xs font-medium text-slate-300 mb-1">
              Table / Directory Name
            </label>
            <input
              type="text"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
              placeholder="e.g. milestones, tasks, components..."
              class="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label class="block text-xs font-medium text-slate-300 mb-1">
              Default Document Storage Format
            </label>
            <div class="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "md", label: "Markdown (.md)" },
                  { id: "yaml", label: "YAML (.yaml)" },
                  { id: "json", label: "JSON (.json)" },
                ] as const
              ).map((fmt) => (
                <button
                  type="button"
                  onClick={() => setFormat(fmt.id)}
                  class={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    format() === fmt.id
                      ? "border-indigo-500 bg-indigo-600/20 text-indigo-200"
                      : "border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <Show
            when={
              Object.keys(props.projectConfig.shared_properties || {}).length >
              0
            }
          >
            <div>
              <label class="block text-xs font-medium text-slate-300 mb-1.5">
                Include Shared Project Properties (from{" "}
                <code>schemor.json</code>)
              </label>
              <div class="space-y-1.5 rounded-lg border border-slate-800 bg-slate-950 p-3">
                <For
                  each={Object.entries(
                    props.projectConfig.shared_properties || {}
                  )}
                >
                  {([key, def]) => (
                    <label class="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
                      <div class="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={selectedShared().has(key)}
                          onChange={(e) => {
                            const next = new Set(selectedShared());
                            if (e.currentTarget.checked) next.add(key);
                            else next.delete(key);
                            setSelectedShared(next);
                          }}
                          class="rounded border-slate-700 bg-slate-900 text-indigo-600"
                        />
                        <span class="font-mono font-medium">{key}</span>
                      </div>
                      <span class="text-[11px] text-slate-500 font-mono">
                        {Array.isArray(def.schema?.enum)
                          ? `enum [${def.schema.enum.join(", ")}]`
                          : def.schema?.type || "string"}
                      </span>
                    </label>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={props.onClose}
              class="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              class="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Create Table
            </button>
          </div>
        </form>
      </div>
    </Show>
  );
}

interface SettingsModalProps {
  open: boolean;
  projectConfig: ProjectConfig;
  userSettings: UserSettings;
  onClose: () => void;
  onSaveProjectConfig: (cfg: ProjectConfig) => Promise<void>;
  onSaveUserSettings: (usr: UserSettings) => Promise<void>;
}

export function SettingsModal(props: SettingsModalProps) {
  const [projectName, setProjectName] = createSignal("");
  const [author, setAuthor] = createSignal("");
  const [sharedProps, setSharedProps] = createSignal<
    Array<{
      key: string;
      defaultOnNew: boolean;
      type: string;
      enumCsv: string;
      defaultVal: string;
    }>
  >([]);
  const [newPropKey, setNewPropKey] = createSignal("");

  createEffect(() => {
    if (props.open) {
      setProjectName(props.projectConfig.name || "");
      setAuthor(props.userSettings.author || "");
      const entries = Object.entries(
        props.projectConfig.shared_properties || {}
      ).map(([k, v]) => ({
        key: k,
        defaultOnNew: Boolean(v.default_on_new_tables),
        type: Array.isArray(v.schema?.enum)
          ? "enum"
          : v.schema?.type || "string",
        enumCsv: Array.isArray(v.schema?.enum) ? v.schema.enum.join(", ") : "",
        defaultVal:
          v.schema?.default !== undefined ? String(v.schema.default) : "",
      }));
      setSharedProps(entries);
    }
  });

  const addSharedRow = () => {
    const k = newPropKey().trim();
    if (!k) return;
    if (sharedProps().some((p) => p.key === k)) return;
    setSharedProps((prev) => [
      ...prev,
      {
        key: k,
        defaultOnNew: true,
        type: "enum",
        enumCsv: "option-1, option-2",
        defaultVal: "option-1",
      },
    ]);
    setNewPropKey("");
  };

  const handleSaveAll = async () => {
    const sharedMap: Record<string, SharedPropertyDef> = {};
    for (const row of sharedProps()) {
      const schema: Record<string, any> = {};
      if (row.type === "enum") {
        schema.type = "string";
        schema.enum = row.enumCsv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        if (row.defaultVal.trim()) schema.default = row.defaultVal.trim();
      } else {
        schema.type = row.type;
        if (row.defaultVal.trim()) schema.default = row.defaultVal.trim();
      }
      sharedMap[row.key] = {
        default_on_new_tables: row.defaultOnNew,
        schema,
      };
    }

    await props.onSaveProjectConfig({
      name: projectName().trim() || "Schemor Project",
      schema_version: props.projectConfig.schema_version || 1,
      shared_properties: sharedMap,
    });

    await props.onSaveUserSettings({
      ...props.userSettings,
      author: author().trim() || "user",
    });

    props.onClose();
  };

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
        <div class="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
          <div class="flex items-center justify-between border-b border-slate-800 px-6 py-4">
            <div class="flex items-center gap-2 text-base font-semibold text-slate-100">
              <Settings class="h-5 w-5 text-indigo-400" />
              Project &amp; User Settings
            </div>
            <button
              onClick={props.onClose}
              class="text-slate-400 hover:text-slate-200"
            >
              <X class="h-5 w-5" />
            </button>
          </div>

          <div class="flex-1 overflow-y-auto p-6 space-y-6">
            {/* User Settings */}
            <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-400">
                User Settings (Roaming Profile — Single User)
              </h3>
              <div>
                <label class="block text-xs font-medium text-slate-300 mb-1">
                  Author Name (<code>created_by</code> /{" "}
                  <code>modified_by</code>)
                </label>
                <input
                  type="text"
                  value={author()}
                  onInput={(e) => setAuthor(e.currentTarget.value)}
                  class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
            </div>

            {/* Project Settings */}
            <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
              <h3 class="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Project Settings (<code>schemor.json</code> — Shared in Git)
              </h3>
              <div>
                <label class="block text-xs font-medium text-slate-300 mb-1">
                  Project Name
                </label>
                <input
                  type="text"
                  value={projectName()}
                  onInput={(e) => setProjectName(e.currentTarget.value)}
                  class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100"
                />
              </div>

              <div class="space-y-2.5 pt-2 border-t border-slate-800">
                <div class="flex items-center justify-between">
                  <div>
                    <div class="text-xs font-semibold text-slate-200">
                      Shared Project Properties
                    </div>
                    <div class="text-[11px] text-slate-400">
                      Define reusable columns once and offer them across all
                      tables.
                    </div>
                  </div>
                  <div class="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newPropKey()}
                      onInput={(e) => setNewPropKey(e.currentTarget.value)}
                      placeholder="New shared key..."
                      class="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={addSharedRow}
                      class="flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Plus class="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                </div>

                <div class="space-y-2">
                  <For each={sharedProps()}>
                    {(sp, idx) => (
                      <div class="rounded-lg border border-slate-800 bg-slate-900 p-3 space-y-2">
                        <div class="flex items-center justify-between">
                          <span class="font-mono text-xs font-semibold text-indigo-300">
                            {sp.key}
                          </span>
                          <div class="flex items-center gap-3">
                            <label class="flex items-center gap-1.5 text-xs text-slate-300">
                              <input
                                type="checkbox"
                                checked={sp.defaultOnNew}
                                onChange={(e) => {
                                  const next = [...sharedProps()];
                                  next[idx()] = {
                                    ...sp,
                                    defaultOnNew: e.currentTarget.checked,
                                  };
                                  setSharedProps(next);
                                }}
                                class="rounded border-slate-700 bg-slate-950 text-indigo-600"
                              />
                              Default on new tables
                            </label>
                            <button
                              onClick={() =>
                                setSharedProps((prev) =>
                                  prev.filter((_, i) => i !== idx())
                                )
                              }
                              class="text-slate-500 hover:text-rose-400"
                            >
                              <Trash2 class="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <select
                            value={sp.type}
                            onChange={(e) => {
                              const next = [...sharedProps()];
                              next[idx()] = {
                                ...sp,
                                type: e.currentTarget.value,
                              };
                              setSharedProps(next);
                            }}
                            class="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                          >
                            <option value="enum">Enum (String options)</option>
                            <option value="string">String</option>
                            <option value="boolean">Boolean</option>
                            <option value="integer">Integer</option>
                          </select>
                          <Show
                            when={sp.type === "enum"}
                            fallback={<div />}
                          >
                            <input
                              type="text"
                              value={sp.enumCsv}
                              onInput={(e) => {
                                const next = [...sharedProps()];
                                next[idx()] = {
                                  ...sp,
                                  enumCsv: e.currentTarget.value,
                                };
                                setSharedProps(next);
                              }}
                              placeholder="draft, planned, completed"
                              class="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-200"
                            />
                          </Show>
                          <input
                            type="text"
                            value={sp.defaultVal}
                            onInput={(e) => {
                              const next = [...sharedProps()];
                              next[idx()] = {
                                ...sp,
                                defaultVal: e.currentTarget.value,
                              };
                              setSharedProps(next);
                            }}
                            placeholder="Default value"
                            class="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200"
                          />
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2 border-t border-slate-800 px-6 py-4">
            <button
              onClick={props.onClose}
              class="rounded-lg bg-slate-800 px-4 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              onClick={handleSaveAll}
              class="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Save Settings &amp; Sync Schemas
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}

