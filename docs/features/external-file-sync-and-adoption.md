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

### 3. Duplicate UUID Detection (Copy-Paste Healing)
- If a user duplicates a file in Windows Explorer or VS Code to use as a template, both files will contain the same `id` UUID in their contents.
- Schemor flags duplicate `id` collisions immediately and offers a one-click fix to assign a new UUIDv4 to the newer/copied file.

