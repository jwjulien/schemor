---
created_by: jared
created_on: "2026-11-01T23:41:00-05:00"
decision_status: accepted
id: 804d5e6f-7a8b-4c9d-be0f-2a3b4c5d6e7f
modified_by: jared
modified_on: "2026-11-01T23:41:00-05:00"
related_features:
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - c3ea0462-7d5b-4a3c-aebf-3456789012cd
title: Standalone JSON Schema with x-schemor Extensions
---

# Standalone JSON Schema with x-schemor Extensions

## Context

Standard JSON Schema (Draft 2020-12) defines data types and validation constraints (`type`, `required`, `enum`, `format`, etc.), but does not have built-in keywords for:
- Which on-disk file format a table uses (`json`, `yaml`, or `md`).
- Which target table a foreign-key UUID property references (`lists`, `features`, etc.).
- Whether a property is a locked Schemor system property (`id`, `created_on`, etc.) or linked to a shared project property in `schemor.json`.

We evaluated either storing this metadata in a separate sidecar file per table or embedding custom `x-schemor-*` extension keywords directly inside `/<model>/<model>.schema.json`.

## Decision

We will keep a single `/<model>/<model>.schema.json` file per table and use standard-compliant `x-schemor-*` extension properties inside the JSON Schema:
- `"x-schemor-format": "json" | "yaml" | "md"` (on the root schema object)
- `"x-schemor-ref": "<target-model>"` (on a single UUID property or array of UUIDs)
- `"x-schemor-system": true` (on system-managed properties)
- `"x-schemor-shared": "<shared-property-key>"` (on properties linked to `schemor.json`)
- `"x-schemor-multiline": "markdown"` (on string properties that should render as Markdown)
- `"x-schemor-media": "image"` (on string properties referencing `/<model>/images/*`)
- `"x-schemor-renamed-from": "<previous-name>"` (on a renamed property definition or root table schema to record lineage for cross-branch Git reconciliation)

## Consequences

- **Positive**:
  - Every table has a single, self-contained schema file (`/<model>/<model>.schema.json`) that AI agents and developers can read to understand both validation rules and relational links immediately.
  - Compliant with the JSON Schema specification: third-party JSON Schema validators ignore unknown `x-*` extension keywords while still validating all standard constraints (`type`, `required`, `enum`, `format`, `additionalProperties`).
- **Negative / Trade-offs**:
  - Schemor's backend/frontend validator must perform an additional pass beyond standard JSON Schema validation to verify `x-schemor-ref` target existence and `title` slug uniqueness.

