---
created_by: jared
created_on: "2026-11-02T22:40:00-05:00"
depends_on_components:
  - 901a1111-1111-4111-8111-111111111101
  - 902b2222-2222-4222-8222-222222222202
id: 907a7777-7777-4777-8777-777777777707
implements_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
layer: rust-backend
modified_by: jared
modified_on: "2026-11-02T22:40:00-05:00"
status: completed
title: Structural Git Merge Engine
---

# Structural Git Merge Engine

## Overview

The **Structural Git Merge Engine** (`src-tauri/src/git_merge.rs`) resolves Git merge conflicts across `.json`, `.yaml`, `.md`, and `.schema.json` files by elevating conflict resolution from raw text lines to parsed schema/document structures.

## Responsibilities

1. **Conflict Marker Extraction & Stage-1 Ancestor Recovery**:
   - Detects standard 2-way (`<<<<<<<`, `=======`, `>>>>>>>`) and `diff3` (`|||||||`) conflict markers in project files.
   - Reconstructs `ours` and `theirs` document texts and queries Git's index stage 1 (`git show :1:<rel_path>`) when needed to recover the exact common merge-base ancestor.
2. **Format-Aware 3-Way Property Merge**:
   - Parses `base`, `ours`, and `theirs` in `.json`, `.yaml`, or `.md` (YAML frontmatter + Markdown `body`) and merges them key-by-key:
     - **System Audit Fields**: Automatically resolves `modified_on` and `modified_by` to whichever branch has the latest ISO-8601 timestamp (and `created_on`/`created_by` to the earliest).
     - **JSON Trailing Commas & Adjacent Keys**: Resolves line-level conflicts caused by appending new properties at the end of `.json` objects or editing adjacent alphabetically sorted keys in `.yaml`/`.md` frontmatter.
     - **3-Way Set Union on Reference & Required Arrays**: Merges string arrays (such as `x-schemor-ref` UUID lists and JSON Schema `required` lists) by taking the union of additions from both branches while honoring deletions relative to `base`.
     - **3-Way Markdown Prose Merge**: Invokes `git merge-file -p` on extracted Markdown `body` strings so non-overlapping prose edits merge cleanly even when the frontmatter had a line conflict.
3. **`add/add` Same-Title Collision Disambiguation**:
   - Detects when an `add/add` conflict has no common base and two distinct non-empty UUIDs (`ours.id != theirs.id`), meaning two branches independently created different documents with the same `<title-slug>.<ext>` filename.
   - Keeps `ours` at `<slug>.<ext>` and disambiguates `theirs` into `<slug>-2.<ext>` (`"title": "<Title> 2"`), preserving both documents and both UUIDs so incoming references from both branches remain intact.
4. **True Conflict Reporting**:
   - When both branches modify the exact same scalar user property to incompatible values, preserves valid syntax on disk and reports the conflicting property path in `GitMergeReport::unresolved_conflicts`.

