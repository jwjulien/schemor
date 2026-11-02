---
category: data-integrity
created_by: jared
created_on: "2026-11-01T23:52:00-05:00"
feature_id: 3f2504e0-4f89-41d3-9a0c-0305e82c3301
id: 702b2222-3333-4444-8555-666666666602
modified_by: jared
modified_on: "2026-11-01T23:52:00-05:00"
priority: high
status: draft
title: Title Slug Uniqueness and Filename Sync
---

# Title Slug Uniqueness and Filename Sync

## Rule

A document's filename on disk must always equal `<slugify(title)>.<ext>` within its `/<model>/` directory.

## Acceptance Criteria

1. **Slug Sanitization**: The `title` string is lowercased, non-alphanumeric characters are replaced with hyphens (`-`), consecutive hyphens are collapsed, and leading/trailing hyphens are trimmed.
2. **Collision Prevention**: Creating or renaming a document to a `title` whose slug matches an existing document's slug in the same table is blocked with a validation error before writing to disk.
3. **Atomic Rename on Title Edit**: When an existing document's `title` is changed and saved, Schemor writes the new `<new-slug>.<ext>` file and deletes the old `<old-slug>.<ext>` file so no stale duplicate file remains on disk.
4. **Reference Stability**: Renaming a document's `title` and filename never alters its `id` (UUIDv4), so incoming `x-schemor-ref` references from other documents remain valid without modification.

