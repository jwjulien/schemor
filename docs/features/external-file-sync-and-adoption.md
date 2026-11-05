---
created_by: jared
created_on: "2026-11-01T23:35:00-05:00"
depends_on:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
id: e50c2684-9f7d-4c5e-80d1-5678901234ef
modified_by: jared
modified_on: "2026-11-01T23:35:00-05:00"
priority: medium
status: draft
title: External File Sync and Adoption
---

# External File Sync and Adoption

## Overview

Because a core goal of Schemor is enabling **Git workflows** (branching, merging, rebasing) and **AI agents** that read and author files directly on disk, Schemor must gracefully handle changes made outside the application while it is running or between sessions.

## Key Capabilities

### 1. Filesystem Watcher & Live Reload
- Uses a background file watcher on the active Project Directory to detect when `.schema.json` or document files are created, modified, renamed, or deleted externally (e.g., via `git checkout`, `git pull`, or an AI coding assistant).
- **Clean State**: If the currently viewed document has no unsaved edits in Schemor, it reloads automatically on external change.
- **Unsaved Edit Protection**: If the user has unsaved changes in the active form when the underlying file changes on disk, Schemor alerts the user with options to **Keep My Edits**, **Reload from Disk**, or view the difference.

### 2. Adopting AI-Authored or Hand-Created Files
When an AI agent or human creates a new file directly on disk (for example, dropping `new-idea.md` into `docs/features/` with only a `title` and Markdown prose), it may lack Schemor's required system fields (`id`, `created_on`, `created_by`, `modified_on`, `modified_by`) or schema defaults (`status`, `priority`).
- Schemor detects partial/unadopted files and provides a one-click **"Adopt & Normalize"** action (individually or project-wide) that:
  1. Generates a fresh UUIDv4 `id` (if missing).
  2. Populates missing `created_on`, `created_by`, `modified_on`, and `modified_by` fields.
  3. Applies schema `default` values for omitted required properties.
  4. Aligns the filename with `<title-slug>.<ext>` (or derives `title` from the filename if `title` was omitted).
  5. Re-serializes the file with alphabetically sorted keys.

### 3. Duplicate UUID Detection (Copy-Paste Healing) vs. Cross-Branch Title Renames
- If a user duplicates a file in Windows Explorer or VS Code to use as a template (`filename != expected_filename`), both files will contain the same `id` UUID in their contents. Schemor flags duplicate `id` collisions immediately and offers a one-click fix to assign a new UUIDv4 to the copied file.
- Conversely, if two branches in Git independently rename vs. edit the same document and leave both `old-slug.<ext>` and `new-slug.<ext>` on disk with the exact same `id` and `created_on` (where each filename matches its own internal `title` slug), **Adopt & Normalize** recognizes them as pre-rename and post-rename versions of the same logical document, structurally 3-way merges their properties into the newer renamed file, and removes the stale pre-rename file.

### 4. Structural 3-Way Git Conflict Resolution & Cross-Branch Lineage Healing
When merging Git branches (`git merge`), line-based diffs can produce conflict markers or cross-branch schema drift even when edits are logically compatible. **Adopt & Normalize** automatically resolves:
- **Intra-file Git conflict markers (`<<<<<<<` / `=======` / `>>>>>>>`)**: Parses `ours`, `theirs`, and the Git stage-1 merge base (`:1:<path>`), auto-resolving `modified_on`/`modified_by` to the latest timestamp, JSON trailing-comma additions, adjacent YAML/frontmatter keys, 3-way set unions on `x-schemor-ref` UUID arrays, and 3-way Markdown `body` prose via `git merge-file -p`.
- **`add/add` same-title filename collisions**: When two branches independently create two *different* documents (distinct UUIDs) with the same `<title-slug>.<ext>` filename, Schemor keeps `ours` at `<slug>.<ext>` and disambiguates `theirs` into `<slug>-2.<ext>` (`"title": "<Title> 2"`), preserving both UUIDs and all incoming references.
- **Cross-branch property & table renames (`x-schemor-renamed-from`)**: Migrates documents authored on older branches that still use a pre-rename property key or remain stranded in a pre-rename `<old-model>/` directory.

