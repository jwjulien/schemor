---
category: data-integrity
created_by: jared
created_on: "2026-11-02T22:40:00-05:00"
feature_id: e50c2684-9f7d-4c5e-80d1-5678901234ef
id: 707a7777-7777-4777-8777-777777777707
modified_by: jared
modified_on: "2026-11-02T22:40:00-05:00"
priority: high
status: completed
title: Structural Git Conflict Resolution and Cross Branch Reconciliation
---

# Structural Git Conflict Resolution and Cross Branch Reconciliation

## Specification

When a Schemor project is version-controlled with Git and branches are merged (`git merge`), the backend must be able to reconcile both intra-file conflict markers and cross-branch schema/file drift without data loss or broken UUID references.

## Acceptance Criteria

1. **Intra-File Structural 3-Way Merge**:
   - Concurrent edits to different properties of the same `.json`, `.yaml`, `.md`, or `.schema.json` file across two branches must auto-resolve cleanly even when `modified_on`/`modified_by`, JSON trailing commas, or adjacent alphabetically sorted keys cause line-based Git conflicts.
   - Concurrent additions of target UUIDs to an `x-schemor-ref` array property must merge via 3-way set union.
   - Concurrent edits to non-overlapping sections of a `.md` document's `body` must merge via 3-way text merge alongside frontmatter property merging.
   - True scalar conflicts (both branches modifying the same property to different values) must be reported in `unresolved_conflicts` while keeping the file syntactically valid on disk.
2. **`add/add` Filename Collision Preservation**:
   - If two branches independently create different documents (with distinct UUID `id`s) that resolve to the same `<title-slug>.<ext>` filename, conflict resolution must split them into `<slug>.<ext>` and `<slug>-2.<ext>` (`"title": "<Title> 2"`), preserving both UUIDs and all incoming `x-schemor-ref` links.
3. **Cross-Branch Format Conversion Normalization**:
   - If Branch A converts a table's `x-schemor-format` (e.g., `json` → `md`) while Branch B adds a file in the old format (`.json`), `scan_project` must flag the mismatch and `adopt_and_normalize_all` must convert the stranded file to the new format and remove the old file.
4. **Cross-Branch Property & Table Rename Lineage (`x-schemor-renamed-from`)**:
   - Renaming a property (`RenameProperty`) must record `"x-schemor-renamed-from": "<old-key>"` on the property schema so documents merged from branches using `<old-key>` have their values migrated to `<new-key>`.
   - Renaming a table (`rename_table`) must record `"x-schemor-renamed-from": "<old-model>"` on the root schema so documents merged into a stranded `<old-model>/` directory are automatically moved into `<new-model>/`.
5. **Cross-Branch Document Title Rename + Edit Reconciliation**:
   - If one branch renames a document's `title` (`old-slug.<ext>` → `new-slug.<ext>`) while another branch edits `old-slug.<ext>`, leaving both files on disk with the same UUID `id` and `created_on` where each matches its own title slug, `adopt_and_normalize_all` must 3-way merge their properties into the newer renamed file and delete the stale pre-rename file.

