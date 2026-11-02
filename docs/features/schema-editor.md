---
created_by: jared
created_on: "2026-11-01T23:22:00-05:00"
depends_on:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
id: 7c9e6679-7425-40de-944b-e07fc1f90ae7
modified_by: jared
modified_on: "2026-11-01T23:22:00-05:00"
priority: high
status: draft
title: Schema Editor
---

# Schema Editor

## Overview

Mode 1 of Schemor is the **Schema / Model Definition** editor. It provides a native SolidJS visual schema builder that reads and writes standard JSON Schema Draft 2020-12 files at `/<model>/<model>.schema.json`.

## System Properties

Every model automatically includes locked system properties managed by Schemor:
- `id` (`string`, `format: "uuid"`, `readOnly: true`, `"x-schemor-system": true`)
- `title` (`string`, `minLength: 1`, `"x-schemor-system": true`) — drives the `<title-slug>.<ext>` filename.
- `created_on` (`string`, `format: "date-time"`, `readOnly: true`, `"x-schemor-system": true`)
- `created_by` (`string`, `readOnly: true`, `"x-schemor-system": true`)
- `modified_on` (`string`, `format: "date-time"`, `readOnly: true`, `"x-schemor-system": true`)
- `modified_by` (`string`, `readOnly: true`, `"x-schemor-system": true`)

## Model Configuration

- **Model Name**: Lowercase identifier matching the subdirectory name and schema filename (`/<model>/<model>.schema.json`).
- **Storage Format (`x-schemor-format`)**:
  - `json`: Saves documents as `.json`.
  - `yaml`: Saves documents as `.yaml`.
  - `md`: Saves documents as `.md` with YAML frontmatter; automatically ensures a `body` (`string`) property exists on the schema.
- **Format Conversion**: Changing an existing model's storage format converts all existing documents in that directory to the new file extension and removes the old files.
- **Renaming or Deleting a Table**:
  - **Table Rename**: Renaming a model renames `/<old-model>/` to `/<new-model>/`, renames `<new-model>.schema.json`, updates the schema's `title`, and updates any `"x-schemor-ref": "<old-model>"` across all other table schemas in the project.
  - **Table Deletion**: Blocked by default if any other table's schema contains an `x-schemor-ref` pointing to the table, unless the user explicitly confirms removing the referencing schema properties and deleting the table directory.

## Custom Property Types & Constraints

Users can add, rename, reorder, and delete custom properties on a model:
- **Primitives**: `string`, `number`, `integer`, `boolean`
- **String Formats & Enums**: Plain text, multiline/Markdown text, `date`, `date-time`, `uri`, `email`, or fixed `enum` options.
- **Validation Constraints**:
  - `required` (boolean)
  - `default` value
  - `minLength` / `maxLength` / `pattern` (for strings)
  - `minimum` / `maximum` (for numbers/integers)
- **Relational References**:
  - **Single Reference (`1:1` / `n:1`)**: Stored as `{ "type": "string", "format": "uuid", "x-schemor-ref": "<target-model>" }`.
  - **Reference List (`1:n` / `n:n`)**: Stored as `{ "type": "array", "items": { "type": "string", "format": "uuid" }, "uniqueItems": true, "x-schemor-ref": "<target-model>" }`.
- **Arrays & Nested Objects**: Standard JSON Schema `array` of primitives or nested `object` definitions.

