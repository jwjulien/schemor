---
category: migration
created_by: jared
created_on: "2026-11-01T23:52:00-05:00"
feature_id: 7c9e6679-7425-40de-944b-e07fc1f90ae7
id: 705e5555-6666-4777-8888-999999999905
modified_by: jared
modified_on: "2026-11-01T23:52:00-05:00"
priority: medium
status: draft
title: Table Rename and Delete Integrity
---

# Table Rename and Delete Integrity

## Rule

Renaming or deleting an entire table (`<model>`) must preserve schema-level referential integrity across the project.

## Acceptance Criteria

1. **Table Rename**: Renaming `<old-model>` to `<new-model>`:
   - Renames the directory `/<old-model>/` to `/<new-model>/`.
   - Renames `/<new-model>/<old-model>.schema.json` to `/<new-model>/<new-model>.schema.json` and updates its root `"title"` property.
   - Scans all other `<other>.schema.json` files in the project and updates any property with `"x-schemor-ref": "<old-model>"` to `"x-schemor-ref": "<new-model>"`.
2. **Table Deletion**: Attempting to delete `<model>` when another table's schema contains `"x-schemor-ref": "<model>"` is blocked by default, listing the referencing schemas/properties unless the user explicitly confirms removing those referencing schema properties and deleting `/<model>/`.

