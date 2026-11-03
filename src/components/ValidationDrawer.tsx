import { createMemo, createSignal, For, Show } from "solid-js";
import {
  X,
  AlertTriangle,
  CheckCircle2,
  Wand2,
  ArrowRight,
  Trash2,
  Link2Off,
  FileWarning,
  Image as ImageIcon,
} from "lucide-solid";
import type {
  OrphanedImage,
  ProjectSnapshot,
  ValidationIssue,
} from "../types";

interface ValidationDrawerProps {
  open: boolean;
  snapshot: ProjectSnapshot;
  onClose: () => void;
  onAdoptAll: () => Promise<void>;
  onAdoptSingle: (model: string, filename: string) => Promise<void>;
  onStartRemediationQueue: (model: string, firstFilename: string) => void;
  onJumpToDocument: (model: string, filename: string) => void;
  onResolveDanglingRef: (
    model: string,
    filename: string,
    property: string,
    danglingUuid: string,
    replacementUuid: string | null
  ) => Promise<void>;
  onDeleteOrphanedImages: (paths: string[]) => Promise<void>;
}

export function ValidationDrawer(props: ValidationDrawerProps) {
  const [replacementMap, setReplacementMap] = createSignal<
    Record<string, string>
  >({});

  const adoptableIssues = createMemo(() =>
    props.snapshot.issues.filter(
      (i) =>
        [
          "external-file-drift",
          "duplicate-id",
          "slug-mismatch",
          "unsorted-keys",
        ].includes(i.category) ||
        (i.category === "parse-error" &&
          i.message.includes("Git merge conflict markers"))
    )
  );

  const schemaIssues = createMemo(() =>
    props.snapshot.issues.filter(
      (i) =>
        i.category === "schema" ||
        (i.category === "parse-error" &&
          !i.message.includes("Git merge conflict markers"))
    )
  );

  const referenceIssues = createMemo(() =>
    props.snapshot.issues.filter((i) => i.category === "reference")
  );

  const getTargetTableDocs = (targetModel?: string | null) => {
    if (!targetModel) return [];
    return (
      props.snapshot.tables.find((t) => t.name === targetModel)?.documents || []
    );
  };

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
        <div class="flex h-full w-full max-w-2xl flex-col border-l border-slate-800 bg-slate-900 shadow-2xl">
          {/* Header */}
          <div class="flex items-center justify-between border-b border-slate-800 px-6 py-4">
            <div class="flex items-center gap-2.5">
              <Show
                when={
                  props.snapshot.issues.length > 0 ||
                  props.snapshot.orphaned_images.length > 0
                }
                fallback={<CheckCircle2 class="h-5 w-5 text-emerald-400" />}
              >
                <AlertTriangle class="h-5 w-5 text-amber-400" />
              </Show>
              <div>
                <h2 class="text-base font-semibold text-slate-100">
                  Project Validation &amp; Health Center
                </h2>
                <p class="text-xs text-slate-400">
                  {props.snapshot.issues.length} validation issue(s) •{" "}
                  {props.snapshot.orphaned_images.length} orphaned image(s)
                </p>
              </div>
            </div>
            <button
              onClick={props.onClose}
              class="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
            >
              <X class="h-5 w-5" />
            </button>
          </div>

          {/* Body */}
          <div class="flex-1 overflow-y-auto p-6 space-y-6">
            <Show
              when={
                props.snapshot.issues.length === 0 &&
                props.snapshot.orphaned_images.length === 0
              }
            >
              <div class="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-8 text-center">
                <CheckCircle2 class="mx-auto h-10 w-10 text-emerald-400 mb-3" />
                <h3 class="text-sm font-semibold text-emerald-200">
                  All Tables &amp; Documents Are 100% Valid
                </h3>
                <p class="mt-1 text-xs text-emerald-300/80">
                  Every document conforms to its JSON Schema, all UUID
                  references resolve cleanly, filenames match title slugs, and
                  all keys are sorted alphabetically.
                </p>
              </div>
            </Show>

            {/* 1. External / AI File Drift & Hygiene */}
            <Show when={adoptableIssues().length > 0}>
              <div class="rounded-xl border border-indigo-500/30 bg-slate-950/70 p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-300">
                    <Wand2 class="h-4 w-4" />
                    External / Hand-Edited File Drift ({adoptableIssues().length}
                    )
                  </div>
                  <button
                    onClick={props.onAdoptAll}
                    class="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    <Wand2 class="h-3.5 w-3.5" />
                    Adopt &amp; Normalize All Files
                  </button>
                </div>
                <p class="text-xs text-slate-400">
                  Automatically populates missing system fields (UUID{" "}
                  <code>id</code>, timestamps), assigns new UUIDs to duplicated
                  files, syncs <code>&lt;title-slug&gt;.&lt;ext&gt;</code>{" "}
                  filenames, and sorts YAML/JSON keys alphabetically.
                </p>
                <div class="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-900/60">
                  <For each={adoptableIssues()}>
                    {(iss) => (
                      <div class="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <div class="min-w-0">
                          <div class="font-mono text-indigo-300">
                            {iss.model}/{iss.filename}
                          </div>
                          <div class="text-slate-300">{iss.message}</div>
                        </div>
                        <button
                          onClick={() =>
                            props.onAdoptSingle(iss.model, iss.filename)
                          }
                          class="shrink-0 rounded bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                        >
                          Normalize
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* 2. JSON Schema Validation Violations */}
            <Show when={schemaIssues().length > 0}>
              <div class="rounded-xl border border-amber-500/30 bg-slate-950/70 p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <FileWarning class="h-4 w-4" />
                    Schema Validation Violations ({schemaIssues().length})
                  </div>
                  <button
                    onClick={() => {
                      const first = schemaIssues()[0];
                      if (first) {
                        props.onStartRemediationQueue(
                          first.model,
                          first.filename
                        );
                        props.onClose();
                      }
                    }}
                    class="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    Start "Fix Next" Queue
                    <ArrowRight class="h-3.5 w-3.5" />
                  </button>
                </div>
                <div class="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-900/60">
                  <For each={schemaIssues()}>
                    {(iss: ValidationIssue) => (
                      <div class="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                        <div class="min-w-0">
                          <div class="font-semibold text-slate-200">
                            {iss.doc_title || iss.filename}{" "}
                            <span class="font-mono font-normal text-slate-400">
                              ({iss.model}/{iss.filename})
                            </span>
                          </div>
                          <div class="text-amber-200/90 mt-0.5">
                            <Show when={iss.property}>
                              <code class="mr-1.5 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-amber-300">
                                {iss.property}
                              </code>
                            </Show>
                            {iss.message}
                          </div>
                        </div>
                        <button
                          onClick={() => {
                            props.onJumpToDocument(iss.model, iss.filename);
                            props.onClose();
                          }}
                          class="shrink-0 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                        >
                          Open &amp; Fix
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* 3. Dangling UUID References */}
            <Show when={referenceIssues().length > 0}>
              <div class="rounded-xl border border-rose-500/30 bg-slate-950/70 p-4 space-y-3">
                <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-300">
                  <Link2Off class="h-4 w-4" />
                  Dangling UUID References ({referenceIssues().length})
                </div>
                <div class="divide-y divide-slate-800/80 rounded-lg border border-slate-800 bg-slate-900/60">
                  <For each={referenceIssues()}>
                    {(iss) => {
                      const candidates = () =>
                        getTargetTableDocs(iss.target_model);
                      return (
                        <div class="p-3.5 space-y-2 text-xs">
                          <div class="flex items-center justify-between">
                            <span class="font-semibold text-slate-200">
                              {iss.model}/{iss.filename} →{" "}
                              <code class="font-mono text-rose-300">
                                {iss.property}
                              </code>
                            </span>
                            <span class="font-mono text-[11px] text-slate-500">
                              Missing UUID: {iss.dangling_uuid}
                            </span>
                          </div>
                          <div class="flex flex-wrap items-center gap-2">
                            <select
                              value={replacementMap()[iss.id] || ""}
                              onChange={(e) =>
                                setReplacementMap((prev) => ({
                                  ...prev,
                                  [iss.id]: e.currentTarget.value,
                                }))
                              }
                              class="flex-1 rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
                            >
                              <option value="">
                                -- Re-point to existing '{iss.target_model}'
                                document --
                              </option>
                              <For each={candidates()}>
                                {(c) => (
                                  <option value={c.id}>
                                    {c.title} ({c.filename})
                                  </option>
                                )}
                              </For>
                            </select>
                            <button
                              disabled={!replacementMap()[iss.id]}
                              onClick={() =>
                                props.onResolveDanglingRef(
                                  iss.model,
                                  iss.filename,
                                  iss.property!,
                                  iss.dangling_uuid!,
                                  replacementMap()[iss.id]
                                )
                              }
                              class="rounded bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                            >
                              Re-point
                            </button>
                            <button
                              onClick={() =>
                                props.onResolveDanglingRef(
                                  iss.model,
                                  iss.filename,
                                  iss.property!,
                                  iss.dangling_uuid!,
                                  null
                                )
                              }
                              class="rounded bg-rose-700/80 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-600"
                            >
                              Remove Broken Ref
                            </button>
                          </div>
                        </div>
                      );
                    }}
                  </For>
                </div>
              </div>
            </Show>

            {/* 4. Orphaned Images in /<model>/images/ */}
            <Show when={props.snapshot.orphaned_images.length > 0}>
              <div class="rounded-xl border border-slate-700 bg-slate-950/70 p-4 space-y-3">
                <div class="flex items-center justify-between">
                  <div class="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    <ImageIcon class="h-4 w-4 text-slate-400" />
                    Orphaned Images ({props.snapshot.orphaned_images.length})
                  </div>
                  <button
                    onClick={() =>
                      props.onDeleteOrphanedImages(
                        props.snapshot.orphaned_images.map(
                          (o) => o.absolute_path
                        )
                      )
                    }
                    class="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                    Delete All Orphans
                  </button>
                </div>
                <div class="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-slate-900/60">
                  <For each={props.snapshot.orphaned_images}>
                    {(img: OrphanedImage) => (
                      <div class="flex items-center justify-between px-3.5 py-2 text-xs">
                        <div>
                          <span class="font-mono text-slate-200">
                            /{img.model}/{img.relative_path}
                          </span>
                          <span class="ml-2 text-slate-500">
                            ({(img.size_bytes / 1024).toFixed(1)} KB)
                          </span>
                        </div>
                        <button
                          onClick={() =>
                            props.onDeleteOrphanedImages([img.absolute_path])
                          }
                          class="text-rose-400 hover:underline"
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>
          </div>
        </div>
      </div>
    </Show>
  );
}

