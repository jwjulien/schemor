---
created_by: jared
created_on: "2026-11-01T23:22:00-05:00"
depends_on:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
id: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
modified_by: jared
modified_on: "2026-11-01T23:22:00-05:00"
priority: medium
status: draft
title: Relationships and Integrity
---

# Relationships and Integrity

## Overview

Schemor supports relational modeling (`1:1`, `1:n`, `n:n`) across flat-file directories using internal document UUIDv4 `id` values. Because references use the internal `id` rather than filenames, renaming a document's `title` (and file) never invalidates references.

## Reference Primitives

1. **Single Reference (`1:1` / `n:1`)**: A string property holding a single target document's `id`.
2. **Reference List (`1:n` / `n:n`)**: An array property holding multiple target document `id` values. Many-to-many (`n:n`) relationships occur naturally when multiple documents reference overlapping target `id`s.

## Bidirectional Navigation & Inline Creation

- **Outgoing References**: Rendered in the document form as searchable dropdowns/tags displaying the target documents' `title` values (rather than raw UUIDs), with a one-click button to jump to the referenced document or **Create New `<Target>`** inline.
- **Incoming References ("Referenced By")**: When viewing a document (e.g., a `list`), Schemor scans models that have an `x-schemor-ref` pointing to the current model and displays an inline panel of all incoming documents referencing this document's `id`, along with an **"Add Related `<Child>`"** shortcut that pre-populates the reference back to the current document.

## Referential Integrity on Delete

- Deleting a document must never leave dangling UUID references in the project.
- When a user attempts to delete a document:
  1. Schemor checks all documents across the project for any single or list reference containing the target document's `id`.
  2. **Blocked by Default**: If references exist, Schemor blocks the deletion and lists the exact documents and fields referencing it.
  3. **Confirmed Cleanup / Cascade**: The user may optionally confirm an explicit action to either strip the reference from referencing documents (if optional/list) or cascade-delete dependent child documents.

## Relationship Graph View

- Provides a visual diagram of the project's models (schema-level ER diagram) and optionally document-level dependency graphs (such as feature dependencies).

