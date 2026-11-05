---
created_by: jared
created_on: "2026-11-02T22:40:00-05:00"
decision_status: accepted
id: 808b8c9d-0e1f-4a2b-8c3d-5e6f7a8b9012
modified_by: jared
modified_on: "2026-11-02T22:40:00-05:00"
related_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - d4fb1573-8e6c-4b4d-bfc0-4567890123de
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
title: Structural Three Way Git Merge and Rename Lineage
---

# Structural Three Way Git Merge and Rename Lineage

## Context

While storing one document per file with deterministic alphabetical key sorting (`a` → `z`) eliminates many Git merge conflicts, testing real multi-branch Git workflows across `.json`, `.yaml`, `.md`, and `.schema.json` revealed several edge cases where standard line-based `git merge` still fails or produces inconsistent repository state:

1. **System Audit Timestamp Collisions**: Every save updates `modified_on` and `modified_by`, causing line-level conflicts whenever two branches edit the same document—even if they modified completely different fields.
2. **JSON Trailing Commas & Adjacent Sorted Keys**: Adding new properties at the end of a `.json` object modifies the preceding line to add a trailing comma `,`, and editing alphabetically adjacent keys in `.yaml` or `.md` frontmatter triggers adjacent-line conflicts.
3. **Reference Array Collisions**: Concurrently adding different UUIDs to an empty `[]` or single-line `x-schemor-ref` list collides on the same lines.
4. **`add/add` Same-Title Collisions**: Two branches independently creating a document with the same `title` produce an `add/add` file conflict with two distinct UUIDs (`ours.id != theirs.id`); naively picking one side breaks incoming UUID references created on the other branch.
5. **Cross-Branch Schema, Format & Table Renames**: When one branch renames a property, converts a table's format, renames a document's title, or renames a table directory while another branch adds or edits documents using the pre-change structure, Git merges can leave behind unmigrated property keys, wrong-extension files, duplicate-UUID file pairs, or stranded files in a schemaless `<old-model>/` directory.

## Decision

1. **Structural 3-Way Git Merge Engine (`git_merge.rs`)**:
   - Reconstruct `ours`, `theirs`, and the Git stage-1 ancestor (`:1:<rel_path>`) from conflicted `.json`, `.yaml`, `.md`, and `.schema.json` files and perform a structural 3-way merge:
     - Auto-resolve `modified_on`/`modified_by` to the newer ISO-8601 timestamp.
     - Merge string arrays (`x-schemor-ref` UUID lists, `required`) via 3-way set union.
     - Merge Markdown `body` prose via 3-way `git merge-file -p`.
     - Disambiguate `add/add` collisions with distinct UUIDs into `<slug>.<ext>` and `<slug>-2.<ext>` (`"title": "<Title> 2"`) so both UUIDs and their incoming references survive.
2. **Schema Rename Lineage (`x-schemor-renamed-from`)**:
   - Persist `"x-schemor-renamed-from"` on renamed property definitions and renamed root table schemas (`<model>.schema.json`) so post-merge normalization (`adopt_and_normalize_all`) can automatically migrate pre-rename property values and rescue stranded files from `<old-model>/` directories.
3. **Dual-File Title Rename Reconciliation**:
   - Distinguish between copy-pasted template files (`filename != expected_filename`) and cross-branch document title renames (where both `old-slug.<ext>` and `new-slug.<ext>` share the same `id` and `created_on` and match their own title slugs), 3-way merging the latter into the renamed file.

## Consequences

- **Positive**:
  - Branches that concurrently edit schemas, frontmatter, JSON/YAML fields, reference arrays, and Markdown bodies can be reconciled automatically with zero data loss and zero broken UUID references.
  - Rename lineage is self-contained inside `<model>.schema.json` using a standard-compliant `x-schemor-*` extension keyword.
- **Negative / Trade-offs**:
  - Adds a dedicated conflict-resolution and lineage-reconciliation pass to `adopt_and_normalize_all` and `adopt_and_normalize_document`.

