---
created_by: jared
created_on: "2026-11-01T23:35:00-05:00"
depends_on:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
id: c3ea0462-7d5b-4a3c-aebf-3456789012cd
modified_by: jared
modified_on: "2026-11-01T23:35:00-05:00"
priority: medium
status: draft
title: Shared Project Properties
---

# Shared Project Properties

## Overview

Many projects reuse common columns across multiple tables—for example, a standard `status` enum (`draft`, `planned`, `in-progress`, `completed`), a `priority` enum (`high`, `medium`, `low`), or a milestone target date.

Schemor allows defining **Shared Project Properties** inside `<project-root>/schemor.json` so users can define a property's schema once and apply it consistently across tables.

## Storage in `schemor.json`

Shared property definitions live under `shared_properties` in `schemor.json`:

```json
{
  "name": "Schemor Documentation",
  "schema_version": 1,
  "shared_properties": {
    "priority": {
      "default_on_new_tables": true,
      "schema": {
        "default": "medium",
        "enum": ["high", "medium", "low"],
        "type": "string"
      }
    },
    "status": {
      "default_on_new_tables": true,
      "schema": {
        "default": "draft",
        "enum": ["draft", "planned", "in-progress", "completed"],
        "type": "string"
      }
    }
  }
}
```

## Key Capabilities

### 1. Default Columns on New Table Creation
- Any shared property marked with `"default_on_new_tables": true` is automatically pre-selected when creating a new table in the Schema Editor (with checkboxes allowing the user to opt out for specific tables).

### 2. One-Click Insertion on Existing Tables
- In the Schema Editor, users can click **"Add Shared Property"** to pick from any property defined in `schemor.json` rather than recreating its type, enum values, and defaults by hand.
- Users can also promote an existing property on a table into a **Shared Project Property** with one click.

### 3. Self-Contained Table Schemas & Sync
- To keep every `/<model>/<model>.schema.json` file 100% standalone for external validators and AI tools, Schemor writes the full property definition into `<model>.schema.json` along with `"x-schemor-shared": "<property-key>"`.
- When a shared property's definition is updated in Project Settings (`schemor.json`), Schemor automatically updates all table schemas linked via `"x-schemor-shared"` and runs standard schema validation/migration across affected tables.

