---
category: migration
created_by: jared
created_on: "2026-11-01T23:52:00-05:00"
feature_id: 6fa459ea-ee8a-4ca4-894e-db77e160355e
id: 703c3333-4444-4555-8666-777777777703
modified_by: jared
modified_on: "2026-11-01T23:52:00-05:00"
priority: high
status: draft
title: Property Rename and Delete Data Migration
---

# Property Rename and Delete Data Migration

## Rule

Modifying existing properties on `/<model>/<model>.schema.json` in the Schema Editor must keep all existing document files in `/<model>/` synchronized with the schema change.

## Acceptance Criteria

1. **Property Rename**: When a user renames property `old_key` to `new_key` in the Schema Editor and saves, Schemor updates every document in `/<model>/` that contains `old_key` so its value is moved to `new_key` and keys are re-sorted alphabetically.
2. **Property Deletion**: When a user removes a property `key` in the Schema Editor, Schemor displays a confirmation dialog stating how many existing documents in `/<model>/` will have `key` stripped; upon confirmation, `key` is removed from `<model>.schema.json` and stripped from every document in `/<model>/`.

