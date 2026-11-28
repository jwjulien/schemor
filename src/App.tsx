import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { listen } from "@tauri-apps/api/event";
import {
  Database,
  FolderOpen,
  Layers,
  FileText,
  GitBranch,
  AlertTriangle,
  CheckCircle2,
  Settings,
  RefreshCw,
  Plus,
  ChevronLeft,
  ChevronRight,
} from "lucide-solid";
import { api } from "./api";
import {
  canNavigateBack,
  canNavigateForward,
  createHistoryState,
  pruneHistory,
  pushHistoryLocation,
  renameDocumentInHistory,
  renameTableInHistory,
  stepHistoryBack,
  stepHistoryForward,
  type NavigationHistoryState,
} from "./utils/navigationHistory";
import { SchemaBuilderView } from "./components/SchemaBuilderView";
import { DocumentEditorView } from "./components/DocumentEditorView";
import { ValidationDrawer } from "./components/ValidationDrawer";
import { RelationshipGraphView } from "./components/RelationshipGraphView";
import { NewTableModal, SettingsModal } from "./components/Modals";
import type {
  AppMode,
  ProjectConfig,
  ProjectSnapshot,
  PropertyMigrationOp,
  TableInfo,
  UserSettings,
} from "./types";

export default function App() {
  const [userSettings, setUserSettings] = createSignal<UserSettings>({
    author: "jared",
    recent_projects: [],
    theme: "dark",
  });
  const [snapshot, setSnapshot] = createSignal<ProjectSnapshot | null>(null);
  const [activeMode, setActiveMode] = createSignal<AppMode>("data");
  const [selectedTableName, setSelectedTableName] = createSignal<string | null>(
    null
  );
  const [selectedFilename, setSelectedFilename] = createSignal<string | null>(
    null
  );
  const [remediationQueueActive, setRemediationQueueActive] =
    createSignal(false);

  // Modals & Drawers
  const [healthDrawerOpen, setHealthDrawerOpen] = createSignal(false);
  const [newTableModalOpen, setNewTableModalOpen] = createSignal(false);
  const [settingsModalOpen, setSettingsModalOpen] = createSignal(false);
  const [externalSyncNotice, setExternalSyncNotice] = createSignal(false);
  const [loadingError, setLoadingError] = createSignal<string | null>(null);
  const [navHistory, setNavHistory] = createSignal<NavigationHistoryState>(
    createHistoryState()
  );

  const currentHistoryEntry = createMemo(() => {
    const h = navHistory();
    return h.index >= 0 ? h.entries[h.index] : null;
  });

  const isViewingUnsavedDraft = createMemo(
    () =>
      activeMode() === "data" &&
      selectedFilename() === null &&
      currentHistoryEntry() !== null
  );

  const canGoBack = createMemo(
    () => isViewingUnsavedDraft() || canNavigateBack(navHistory())
  );
  const canGoForward = createMemo(() => canNavigateForward(navHistory()));

  let documentNavigationGuard: ((proceed: () => void) => void) | null = null;
  const guardDocumentNavigation = (proceed: () => void) => {
    if (documentNavigationGuard) {
      documentNavigationGuard(proceed);
    } else {
      proceed();
    }
  };

  const recordDocumentVisit = (model: string, filename: string | null) => {
    if (!filename) return;
    setNavHistory((prev) => pushHistoryLocation(prev, { model, filename }));
  };

  const selectDocument = (
    model: string,
    filename: string | null,
    options?: { recordHistory?: boolean; mode?: AppMode }
  ) => {
    if (options?.mode) {
      setActiveMode(options.mode);
    }
    setSelectedTableName(model);
    setSelectedFilename(filename);
    if (options?.recordHistory !== false) {
      recordDocumentVisit(model, filename);
    }
  };

  const navigateBack = () => {
    if (!snapshot() || !canGoBack()) return;
    const wasDraft = isViewingUnsavedDraft();
    guardDocumentNavigation(() => {
      if (wasDraft) {
        const h = navHistory();
        const result =
          selectedFilename() !== null
            ? stepHistoryBack(h)
            : { state: h, target: h.index >= 0 ? h.entries[h.index] : null };
        if (!result.target) return;
        setNavHistory(result.state);
        selectDocument(result.target.model, result.target.filename, {
          recordHistory: false,
          mode: "data",
        });
        return;
      }
      const { state, target } = stepHistoryBack(navHistory());
      if (!target) return;
      setNavHistory(state);
      selectDocument(target.model, target.filename, {
        recordHistory: false,
        mode: "data",
      });
    });
  };

  const navigateForward = () => {
    if (!snapshot() || !canGoForward()) return;
    guardDocumentNavigation(() => {
      const { state, target } = stepHistoryForward(navHistory());
      if (!target) return;
      setNavHistory(state);
      selectDocument(target.model, target.filename, {
        recordHistory: false,
        mode: "data",
      });
    });
  };

  const activeTable = createMemo<TableInfo | null>(() => {
    const snap = snapshot();
    if (!snap || snap.tables.length === 0) return null;
    const target = selectedTableName();
    return (
      snap.tables.find((t) => t.name === target) || snap.tables[0] || null
    );
  });

  const applySnapshot = (
    snap: ProjectSnapshot,
    preferTable?: string | null,
    preferFile?: string | null,
    options?: { resetHistory?: boolean }
  ) => {
    setSnapshot(snap);
    const tableTarget =
      preferTable !== undefined ? preferTable : selectedTableName();
    const resolvedTable =
      snap.tables.find((t) => t.name === tableTarget) ||
      snap.tables.find((t) => t.name === "features") ||
      snap.tables[0] ||
      null;

    if (options?.resetHistory) {
      setNavHistory(createHistoryState());
    } else {
      const validKeys = new Set<string>();
      for (const t of snap.tables) {
        for (const d of t.documents) {
          validKeys.add(`${t.name}::${d.filename}`);
        }
      }
      setNavHistory((prev) => pruneHistory(prev, validKeys));
    }

    if (resolvedTable) {
      setSelectedTableName(resolvedTable.name);
      const fileTarget =
        preferFile !== undefined ? preferFile : selectedFilename();
      const resolvedFile =
        resolvedTable.documents.find((d) => d.filename === fileTarget)
          ?.filename ||
        resolvedTable.documents[0]?.filename ||
        null;
      setSelectedFilename(resolvedFile);
      recordDocumentVisit(resolvedTable.name, resolvedFile);
    } else {
      setSelectedTableName(null);
      setSelectedFilename(null);
    }
  };

  const loadProjectByPath = async (path: string) => {
    setLoadingError(null);
    try {
      const isDifferentProject = snapshot()?.root_path !== path;
      const snap = await api.openProject(path);
      applySnapshot(snap, undefined, undefined, {
        resetHistory: isDifferentProject,
      });
      const updatedUser = await api.getUserSettings();
      setUserSettings(updatedUser);
    } catch (e: any) {
      setLoadingError(String(e));
    }
  };

    onMount(() => {
      let unlistenFn: (() => void) | null = null;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          navigateBack();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          navigateForward();
        }
      };
      const handleMouseDown = (e: MouseEvent) => {
        if (e.button === 3 || e.button === 4) {
          e.preventDefault();
        }
      };
      const handleMouseUp = (e: MouseEvent) => {
        if (e.button === 3) {
          e.preventDefault();
          navigateBack();
        } else if (e.button === 4) {
          e.preventDefault();
          navigateForward();
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      window.addEventListener("mousedown", handleMouseDown);
      window.addEventListener("mouseup", handleMouseUp);

      onCleanup(() => {
        if (unlistenFn) unlistenFn();
        window.removeEventListener("keydown", handleKeyDown);
        window.removeEventListener("mousedown", handleMouseDown);
        window.removeEventListener("mouseup", handleMouseUp);
      });

      // Listen for external filesystem changes from Rust notify watcher
          listen("project:files-changed", async () => {
            const current = snapshot();
            if (!current) return;
            const refreshed = await api.reloadProject(current.root_path);
            applySnapshot(refreshed);
            setExternalSyncNotice(true);
            setTimeout(() => setExternalSyncNotice(false), 3000);
          })
            .then((unlisten) => {
              unlistenFn = unlisten;
            })
            .catch(() => {
              // Ignore if running in browser preview without Tauri event loop
            });

        (async () => {
          try {
            const usr = await api.getUserSettings();
            setUserSettings(usr);
            if (usr.recent_projects.length > 0) {
              await loadProjectByPath(usr.recent_projects[0]);
            }
          } catch (e: any) {
            setLoadingError(
              `Unable to connect to Tauri backend (${String(
                e
              )}). Launch with 'npm run tauri dev'.`
            );
          }
        })();
      });

    const handleBrowseProjectDirectory = async () => {
      const picked = await api.pickProjectDirectory();
      if (picked) {
        await loadProjectByPath(picked);
      }
    };

    const totalHealthCount = createMemo(() => {
      const snap = snapshot();
      if (!snap) return 0;
      return snap.issues.length + snap.orphaned_images.length;
    });

    return (
      <div class="flex h-screen w-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
        {/* Top Application Bar */}
        <header class="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900 px-4">
          {/* Left: Brand & Project Selector */}
          <div class="flex items-center gap-3">
            <div class="flex items-center gap-2">
              <div class="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 font-bold text-white shadow-inner">
                <Database class="h-4 w-4" />
              </div>
              <span class="text-sm font-bold tracking-tight text-slate-100">
                Schemor
              </span>
            </div>

            <div class="h-5 w-px bg-slate-800" />

            {/* Active Project Dropdown + Open Folder */}
            <div class="flex items-center gap-1.5">
              <Show when={userSettings().recent_projects.length > 0}>
                <select
                  value={snapshot()?.root_path || ""}
                  onChange={(e) => {
                    const nextPath = e.currentTarget.value;
                    if (nextPath && nextPath !== snapshot()?.root_path) {
                      e.currentTarget.value = snapshot()?.root_path || "";
                      guardDocumentNavigation(() =>
                        loadProjectByPath(nextPath)
                      );
                    }
                  }}
                  class="max-w-xs truncate rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none"
                >
                  <For each={userSettings().recent_projects}>
                    {(projPath) => (
                      <option value={projPath}>
                        {snapshot()?.root_path === projPath
                          ? `${snapshot()!.config.name} (${projPath})`
                          : projPath}
                      </option>
                    )}
                  </For>
                </select>
              </Show>

              <button
                onClick={() =>
                  guardDocumentNavigation(() => handleBrowseProjectDirectory())
                }
                class="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-slate-100"
                title="Open or Initialize a Project Folder"
              >
                <FolderOpen class="h-3.5 w-3.5 text-indigo-400" />
                Open Folder...
              </button>

              <Show when={snapshot()}>
                <div class="flex items-center rounded-lg border border-slate-800 bg-slate-950 overflow-hidden">
                  <button
                    type="button"
                    onClick={navigateBack}
                    disabled={!canGoBack()}
                    class="p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                    title="Back (Alt+Left)"
                    aria-label="Back"
                  >
                    <ChevronLeft class="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={navigateForward}
                    disabled={!canGoForward()}
                    class="border-l border-slate-800 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                    title="Forward (Alt+Right)"
                    aria-label="Forward"
                  >
                    <ChevronRight class="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  onClick={() =>
                    guardDocumentNavigation(async () => {
                      const snap = await api.reloadProject(
                        snapshot()!.root_path
                      );
                      applySnapshot(snap);
                    })
                  }
                  class="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                  title="Reload Project from Disk"
                >
                  <RefreshCw class="h-3.5 w-3.5" />
                </button>
              </Show>
            </div>

            <Show when={externalSyncNotice()}>
              <span class="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300 border border-indigo-500/30">
                Synced external disk changes
              </span>
            </Show>
          </div>

          {/* Center: Primary Mode Switcher (Data Entry | Schema Definition | Relationship Graph) */}
          <Show when={snapshot()}>
            <div class="flex items-center rounded-xl border border-slate-800 bg-slate-950 p-1">
              <button
                onClick={() => setActiveMode("data")}
                class={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${activeMode() === "data"
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                <FileText class="h-3.5 w-3.5" />
                Data Entry
              </button>
              <button
                onClick={() => {
                  if (activeMode() !== "schema") {
                    guardDocumentNavigation(() => setActiveMode("schema"));
                  }
                }}
                class={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${activeMode() === "schema"
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                <Layers class="h-3.5 w-3.5" />
                Schema Editor
              </button>
              <button
                onClick={() => {
                  if (activeMode() !== "graph") {
                    guardDocumentNavigation(() => setActiveMode("graph"));
                  }
                }}
                class={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold transition ${activeMode() === "graph"
                    ? "bg-indigo-600 text-white shadow"
                    : "text-slate-400 hover:text-slate-200"
                  }`}
              >
                <GitBranch class="h-3.5 w-3.5" />
                Relationship Graph
              </button>
            </div>
          </Show>

          {/* Right: Project Health Badge & Settings */}
          <div class="flex items-center gap-2">
            <Show when={snapshot()}>
              <button
                onClick={() => setHealthDrawerOpen(true)}
                class={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${totalHealthCount() > 0
                    ? "border-amber-500/40 bg-amber-950/40 text-amber-300 hover:bg-amber-900/50"
                    : "border-emerald-500/30 bg-emerald-950/30 text-emerald-300 hover:bg-emerald-900/40"
                  }`}
              >
                <Show
                  when={totalHealthCount() > 0}
                  fallback={<CheckCircle2 class="h-3.5 w-3.5" />}
                >
                  <AlertTriangle class="h-3.5 w-3.5" />
                </Show>
                {totalHealthCount() > 0
                  ? `${totalHealthCount()} Validation Issue(s)`
                  : "Project Valid"}
              </button>

              <button
                onClick={() => setSettingsModalOpen(true)}
                class="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
                title="Project & User Settings (schemor.json Shared Properties)"
              >
                <Settings class="h-3.5 w-3.5" />
                Settings
              </button>
            </Show>
          </div>
        </header>

        {/* Main Workspace Area */}
        <div class="flex flex-1 overflow-hidden">
          <Show
            when={snapshot()}
            fallback={
              <div class="flex flex-1 flex-col items-center justify-center p-12 text-center">
                <Database class="h-12 w-12 text-indigo-400 mb-4" />
                <h1 class="text-xl font-bold text-slate-100 mb-2">
                  Welcome to Schemor Editor
                </h1>
                <p class="max-w-md text-xs text-slate-400 mb-6 leading-relaxed">
                  Open a project directory containing <code>schemor.json</code>{" "}
                  (or any folder to initialize a new flat-file relational
                  database).
                </p>
                <Show when={loadingError()}>
                  <div class="mb-4 max-w-lg rounded-lg border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
                    {loadingError()}
                  </div>
                </Show>
                <button
                  onClick={handleBrowseProjectDirectory}
                  class="flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg hover:bg-indigo-500"
                >
                  <FolderOpen class="h-4 w-4" />
                  Open Project Directory...
                </button>
              </div>
            }
          >
            {/* Left Tables Sidebar */}
            <aside class="flex w-56 shrink-0 flex-col border-r border-slate-800 bg-slate-900/80">
              <div class="flex items-center justify-between border-b border-slate-800 px-4 py-3">
                <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Tables ({snapshot()!.tables.length})
                </span>
                <button
                  onClick={() => setNewTableModalOpen(true)}
                  class="flex items-center gap-1 rounded bg-indigo-600/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-300 hover:bg-indigo-600/30 border border-indigo-500/30"
                >
                  <Plus class="h-3 w-3" />
                  Table
                </button>
              </div>

              <div class="flex-1 overflow-y-auto p-2 space-y-1">
                <For each={snapshot()!.tables}>
                  {(tbl) => {
                    const isSelected = () =>
                      activeTable()?.name === tbl.name &&
                      activeMode() !== "graph";
                    return (
                      <button
                        onClick={() => {
                          if (
                            activeMode() === "data" &&
                            activeTable()?.name === tbl.name &&
                            selectedFilename() !== null
                          ) {
                            return;
                          }
                          guardDocumentNavigation(() => {
                            selectDocument(
                              tbl.name,
                              tbl.documents[0]?.filename || null,
                              {
                                mode:
                                  activeMode() === "graph"
                                    ? "data"
                                    : undefined,
                              }
                            );
                          });
                        }}
                        class={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${isSelected()
                            ? "bg-indigo-600 text-white font-semibold shadow-sm"
                            : "text-slate-300 hover:bg-slate-800/70"
                          }`}
                      >
                        <div class="flex items-center gap-2 min-w-0">
                          <span class="truncate capitalize">{tbl.name}</span>
                          <span
                            class={`rounded px-1 py-0.2 font-mono text-[9px] uppercase ${isSelected()
                                ? "bg-indigo-700 text-indigo-100"
                                : "bg-slate-800 text-slate-400"
                              }`}
                          >
                            {tbl.format}
                          </span>
                        </div>

                        <div class="flex items-center gap-1.5 shrink-0">
                          <Show when={tbl.error_count > 0}>
                            <span class="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-slate-950">
                              {tbl.error_count}
                            </span>
                          </Show>
                          <span
                            class={`text-[11px] ${isSelected() ? "text-indigo-200" : "text-slate-500"
                              }`}
                          >
                            {tbl.documents.length}
                          </span>
                        </div>
                      </button>
                    );
                  }}
                </For>
              </div>

              {/* Author / Footer Info */}
              <div class="border-t border-slate-800 px-4 py-2.5 text-[11px] text-slate-500 flex items-center justify-between">
                <span class="truncate">
                  Author:{" "}
                  <strong class="text-slate-300">
                    {userSettings().author}
                  </strong>
                </span>
                <span class="font-mono text-[10px]">v1</span>
              </div>
            </aside>

            {/* Active Workspace View */}
            <main class="flex-1 overflow-hidden">
              <Show when={activeMode() === "graph"}>
                <RelationshipGraphView
                  tables={snapshot()!.tables}
                  onOpenTableSchema={(model) => {
                    setSelectedTableName(model);
                    setActiveMode("schema");
                  }}
                  onOpenDocument={(model, filename) => {
                    selectDocument(model, filename, { mode: "data" });
                  }}
                />
              </Show>

              <Show when={activeMode() !== "graph" && activeTable()}>
                <Show when={activeMode() === "schema"}>
                  <SchemaBuilderView
                    table={activeTable()!}
                    allTables={snapshot()!.tables}
                    projectConfig={snapshot()!.config}
                    onSaveSchema={async (
                      model: string,
                      schema: Record<string, any>,
                      migrations: PropertyMigrationOp[]
                    ) => {
                      const snap = await api.saveSchemaWithMigrations(
                        snapshot()!.root_path,
                        model,
                        schema,
                        migrations
                      );
                      applySnapshot(snap, model);
                    }}
                    onRenameTable={async (oldModel: string, newModel: string) => {
                      const snap = await api.renameExistingTable(
                        snapshot()!.root_path,
                        oldModel,
                        newModel
                      );
                      setNavHistory((prev) =>
                        renameTableInHistory(prev, oldModel, newModel)
                      );
                      applySnapshot(snap, newModel);
                    }}
                    onDeleteTable={async (model: string, force: boolean) => {
                      const snap = await api.deleteExistingTable(
                        snapshot()!.root_path,
                        model,
                        force
                      );
                      applySnapshot(snap);
                    }}
                    onPromoteSharedProperty={async (
                      key: string,
                      propSchema: Record<string, any>
                    ) => {
                      const cfg: ProjectConfig = JSON.parse(
                        JSON.stringify(snapshot()!.config)
                      );
                      if (!cfg.shared_properties) cfg.shared_properties = {};
                      const cleanSchema = { ...propSchema };
                      delete cleanSchema["x-schemor-shared"];
                      cfg.shared_properties[key] = {
                        default_on_new_tables: true,
                        schema: cleanSchema,
                      };
                      const snap = await api.saveProjectSettings(
                        snapshot()!.root_path,
                        cfg
                      );
                      applySnapshot(snap, activeTable()!.name);
                    }}
                  />
                </Show>

                <Show when={activeMode() === "data"}>
                  <DocumentEditorView
                    projectRoot={snapshot()!.root_path}
                    table={activeTable()!}
                    allTables={snapshot()!.tables}
                    selectedFilename={selectedFilename()}
                    onSelectDocument={(model, filename) => {
                      selectDocument(model, filename);
                    }}
                    onSaveDocument={async (model, origFile, data) => {
                      const res = await api.saveDocument(
                        snapshot()!.root_path,
                        model,
                        origFile,
                        data,
                        userSettings().author
                      );
                      if (origFile && origFile !== res.saved_filename) {
                        setNavHistory((prev) =>
                          renameDocumentInHistory(
                            prev,
                            model,
                            origFile,
                            res.saved_filename
                          )
                        );
                      }
                      applySnapshot(res.snapshot, model, res.saved_filename);
                      return res.saved_filename;
                    }}
                    onDeleteDocument={async (model, filename, mode) => {
                      const snap = await api.deleteDocument(
                        snapshot()!.root_path,
                        model,
                        filename,
                        mode,
                        userSettings().author
                      );
                      applySnapshot(snap, model, null);
                    }}
                    onAdoptDocument={async (model, filename) => {
                      const snap = await api.adoptDocument(
                        snapshot()!.root_path,
                        model,
                        filename,
                        userSettings().author
                      );
                      applySnapshot(snap, model);
                    }}
                    onBatchUpdateProperty={async (
                      model,
                      filenames,
                      property,
                      value
                    ) => {
                      const snap = await api.batchUpdateProperty(
                        snapshot()!.root_path,
                        model,
                        filenames,
                        property,
                        value,
                        userSettings().author
                      );
                      applySnapshot(snap, model);
                    }}
                    remediationQueueActive={remediationQueueActive()}
                    onExitRemediationQueue={() =>
                      setRemediationQueueActive(false)
                    }
                    onRegisterNavigationGuard={(guard) => {
                      documentNavigationGuard = guard;
                    }}
                  />
                </Show>
              </Show>
            </main>
          </Show>
        </div>

        {/* Validation & Health Drawer */}
        <Show when={snapshot()}>
          <ValidationDrawer
            open={healthDrawerOpen()}
            snapshot={snapshot()!}
            onClose={() => setHealthDrawerOpen(false)}
            onAdoptAll={async () => {
              const snap = await api.adoptAllDocuments(
                snapshot()!.root_path,
                userSettings().author
              );
              applySnapshot(snap);
            }}
            onAdoptSingle={async (model, filename) => {
              const snap = await api.adoptDocument(
                snapshot()!.root_path,
                model,
                filename,
                userSettings().author
              );
              applySnapshot(snap, model);
            }}
            onStartRemediationQueue={(model, firstFilename) => {
              guardDocumentNavigation(() => {
                selectDocument(model, firstFilename, { mode: "data" });
                setRemediationQueueActive(true);
              });
            }}
            onJumpToDocument={(model, filename) => {
              if (
                activeMode() === "data" &&
                activeTable()?.name === model &&
                selectedFilename() === filename
              ) {
                return;
              }
              guardDocumentNavigation(() => {
                selectDocument(model, filename, { mode: "data" });
              });
            }}
            onResolveDanglingRef={async (
              model,
              filename,
              property,
              danglingUuid,
              replacementUuid
            ) => {
              const snap = await api.resolveDanglingRef(
                snapshot()!.root_path,
                model,
                filename,
                property,
                danglingUuid,
                replacementUuid,
                userSettings().author
              );
              applySnapshot(snap, model, filename);
            }}
            onDeleteOrphanedImages={async (paths) => {
              const snap = await api.deleteOrphanedImages(
                snapshot()!.root_path,
                paths
              );
              applySnapshot(snap);
            }}
          />

          <NewTableModal
            open={newTableModalOpen()}
            projectConfig={snapshot()!.config}
            onClose={() => setNewTableModalOpen(false)}
            onCreate={async (modelName, format, selectedShared) => {
              const snap = await api.createNewTable(
                snapshot()!.root_path,
                modelName,
                format,
                selectedShared
              );
              applySnapshot(snap, modelName.toLowerCase());
              setActiveMode("schema");
            }}
          />

          <SettingsModal
            open={settingsModalOpen()}
            projectConfig={snapshot()!.config}
            userSettings={userSettings()}
            onClose={() => setSettingsModalOpen(false)}
            onSaveProjectConfig={async (cfg) => {
              const snap = await api.saveProjectSettings(
                snapshot()!.root_path,
                cfg
              );
              applySnapshot(snap);
            }}
            onSaveUserSettings={async (usr) => {
              const saved = await api.updateUserSettings(usr);
              setUserSettings(saved);
            }}
          />
        </Show>
      </div>
    );
  }

