---
created_by: jared
created_on: "2026-11-01T23:41:00-05:00"
decision_status: accepted
id: 802b3c4d-5e6f-4a7b-9c8d-0e1f2a3b4c5d
modified_by: jared
modified_on: "2026-11-01T23:41:00-05:00"
related_features:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
title: Slug Filenames with Internal UUID Keys
---

# Slug Filenames with Internal UUID Keys

## Context

We needed a file naming and primary key strategy that satisfies two potentially conflicting goals:
1. **Human & Git Readability**: When browsing files in a code editor, terminal, or Git pull request, filenames like `550e8400-e29b-41d4-a716-446655440000.md` are opaque and difficult for humans to navigate.
2. **Bulletproof Relational References**: If documents reference each other by filename or title, renaming a document's title would break references across the database or require noisy multi-file commits on every title tweak.

## Decision

1. **System Properties on Every Document**: Every table automatically includes five read-only system metadata fields (`id`, `created_on`, `created_by`, `modified_on`, `modified_by`) and a required `title` field.
2. **Internal UUIDv4 Primary Key (`id`)**: All cross-document relationships (`1:1` single references and `1:n` reference lists) store the target document's internal `id` (UUIDv4).
3. **Human-Readable Slug Filename (`<title-slug>.<ext>`)**: On disk, each document's filename is derived from its `title` as a sanitized lowercase slug (`<title-slug>.<ext>`).
4. **Automatic Rename Sync**: Whenever a document's `title` is updated in Schemor, the application writes the updated `<new-title-slug>.<ext>` file and deletes the stale `<old-title-slug>.<ext>` file so the filename and `title` remain strictly 1:1 in sync.

## Consequences

- **Positive**:
  - Clean, readable filenames in Git, file explorers, and AI context windows (e.g., `docs/features/schema-editor.md`).
  - Zero broken links when renaming a document's `title`, because all relational references point to the immutable UUID `id` inside the document.
  - Git naturally detects `<old-slug>.<ext>` → `<new-slug>.<ext>` as a file rename.
- **Negative / Trade-offs**:
  - `title` (and its resulting slug) must be unique within a given table directory to prevent filename collisions.
  - Resolving a UUID reference requires scanning or indexing the target directory's documents rather than computing a direct `<uuid>.<ext>` file path.

