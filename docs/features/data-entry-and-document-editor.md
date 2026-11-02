---
created_by: jared
created_on: "2026-11-01T23:22:00-05:00"
depends_on:
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
id: 3f2504e0-4f89-41d3-9a0c-0305e82c3301
modified_by: jared
modified_on: "2026-11-01T23:22:00-05:00"
priority: high
status: draft
title: Data Entry and Document Editor
---

# Data Entry and Document Editor

## Overview

Mode 2 of Schemor dynamically renders a data entry and browsing interface for each model based on `/<model>/<model>.schema.json`.

## Document Browsing, Search & Filtering

- **Table Sidebar & Document List**: Lists all documents in the selected model directory using their `title` (plus key status badges such as validation errors).
- **Quick Search & Filtering**:
  - Filter documents by `title` or full-text search.
  - Filter by `enum` or `boolean` properties, or filter to show **Invalid Documents Only**.

## Dynamic Form Generation

- Renders appropriate SolidJS form controls for each schema property:
  - Text inputs, numeric inputs, toggles/checkboxes, date pickers, and enum select dropdowns.
  - Searchable single-select and multi-select reference pickers for properties with `x-schemor-ref`.
  - Rich/split Markdown editor for the `body` field when a model uses the `md` storage format.
- Displays read-only system metadata (`id`, `created_on`, `created_by`, `modified_on`, `modified_by`) in a compact header/footer panel.

## Deterministic Saving & Filename Synchronization

- **Slug Filename Sync (`<title-slug>.<ext>`)**:
  - Sanitizes the document's `title` into a lowercase, hyphen-separated filename slug (`a-z0-9-`).
  - Validates that the `title` and resulting slug do not collide with another document in the same table.
  - If an existing document's `title` changes, Schemor writes the new `<new-slug>.<ext>` file and deletes the old `<old-slug>.<ext>` file atomically so the filename and title never drift out of sync.
- **Deterministic Key Sorting**:
  - All JSON objects and YAML frontmatter/documents are serialized with keys sorted strictly alphabetically to guarantee minimal, conflict-free Git diffs.
- **Automatic Audit Metadata**:
  - Sets `id` (UUIDv4), `created_on`, and `created_by` on creation.
  - Updates `modified_on` and `modified_by` on every save.

