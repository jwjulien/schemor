---
created_by: jared
created_on: "2026-11-01T23:53:00-05:00"
id: 602b2222-2222-4222-8222-222222222202
mode: schema-definition
modified_by: jared
modified_on: "2026-11-01T23:53:00-05:00"
related_features:
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - c3ea0462-7d5b-4a3c-aebf-3456789012cd
  - d4fb1573-8e6c-4b4d-bfc0-4567890123de
rendered_by_components:
  - 902b2222-2222-4222-8222-222222222202
  - 905e5555-5555-4555-8555-555555555505
status: draft
title: Schema Builder View
---

# Schema Builder View

## Overview

The **Schema Builder View** is the main workspace when Mode 1 (**Schema Definition**) is active. It allows users to configure the selected table's storage format, manage its properties, link shared project properties, and trigger safe data migrations on save.

## Key Sections

1. **Table Header Bar**:
   - **Table Name (`<model>`)**: Inline rename action (triggers directory + `x-schemor-ref` rename migration).
   - **Storage Format Selector (`x-schemor-format`)**: Segmented selector (`JSON` | `YAML` | `Markdown`). Changing the format displays a notice that existing files will be converted on save.
   - **Delete Table Button**: Protected by the schema referential integrity guard.
2. **Locked System Properties Collapsible Section**:
   - Displays the built-in system properties (`id`, `title`, `created_on`, `created_by`, `modified_on`, `modified_by`) so users and AI schema authors can see the full shape of the table.
3. **Custom Properties List**:
   - Each property row lets the user configure:
     - **Property Key** (tracked by internal identity so edits trigger `RenameProperty` migrations).
     - **Kind Selector**: `Text`, `Markdown Text`, `Number`, `Integer`, `Boolean`, `Enum`, `Date/Time`, `Image Attachment`, `Single Reference (1:1)`, `Reference List (1:n)`, `Array`, or `Object`.
     - **Target Table Picker** (shown when `Single Reference` or `Reference List` is selected).
     - **Required Toggle** and **Default Value Input**.
     - **Constraints Drawer** (`minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `enum` options).
4. **Action Footer / Toolbar**:
   - **"+ Add Property"** and **"+ Add Shared Property"** (from `schemor.json`).
   - **Raw JSON Schema Preview Toggle**: Side-by-side read-only view of the generated `<model>.schema.json`.
   - **"Save Schema & Migrate Data"** button: Summarizes any property renames, deletions, or format conversions before applying them.

