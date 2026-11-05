---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on_components:
  - 901a1111-1111-4111-8111-111111111101
id: 902b2222-2222-4222-8222-222222222202
implements_features:
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - c3ea0462-7d5b-4a3c-aebf-3456789012cd
  - d4fb1573-8e6c-4b4d-bfc0-4567890123de
layer: rust-backend
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
status: draft
title: Schema and Migration Engine
---

# Schema and Migration Engine

## Overview

The **Schema and Migration Engine** manages table definitions (`/<model>/<model>.schema.json`) and executes automated data migrations across existing documents whenever a schema is modified.

## Responsibilities

1. **System Field Enforcement**:
   - Guarantees that every `<model>.schema.json` includes the standard system properties (`id`, `title`, `created_on`, `created_by`, `modified_on`, `modified_by`) and, when `x-schemor-format` is `md`, a `body` string property.
2. **Property-Level Data Migrations**:
   - Accepts explicit migration operations alongside schema saves:
     - `RenameProperty { from, to }`: Rewrites all documents in `/<model>/`, moving the value from `from` to `to`, re-sorting keys, and recording `"x-schemor-renamed-from": "<from>"` on the property definition in `<model>.schema.json` so documents merged later from other Git branches can be automatically migrated.
     - `DeleteProperty { name }`: Strips `name` from all documents in `/<model>/`.
     - `PopulateDefault { name, value }`: Writes `value` into any document in `/<model>/` missing `name` when a new required property with a default is added.
3. **Table-Level Operations**:
   - **Format Conversion**: Converts all documents in `/<model>/` when `x-schemor-format` changes between `json`, `yaml`, and `md`.
   - **Table Rename**: Renames `/<old-model>/` to `/<new-model>/`, renames `<new-model>.schema.json`, records `"x-schemor-renamed-from": "<old-model>"` on the root schema object for cross-branch Git rescue, and updates all `"x-schemor-ref": "<old-model>"` references across other table schemas in the project.
   - **Shared Property Propagation**: Updates linked properties (`"x-schemor-shared"`) across all table schemas when `shared_properties` in `schemor.json` is modified.

