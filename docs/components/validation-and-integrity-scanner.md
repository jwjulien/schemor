---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on_components:
  - 901a1111-1111-4111-8111-111111111101
id: 903c3333-3333-4333-8333-333333333303
implements_features:
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - b2d9f351-6c4a-4f2b-9dae-2345678901bc
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
  - f61d3795-a08e-4d6f-91e2-6789012345f0
layer: rust-backend
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
status: draft
title: Validation and Integrity Scanner
---

# Validation and Integrity Scanner

## Overview

The **Validation and Integrity Scanner** evaluates project health across all tables and documents, checking JSON Schema compliance, cross-document UUID references, filename/slug synchronization, and orphaned media assets.

## Responsibilities

1. **JSON Schema Draft 2020-12 Validation**:
   - Validates every document's parsed JSON representation against its table's `<model>.schema.json`, reporting structured field-level errors (`property_path`, `message`, `violation_kind`).
2. **Referential Integrity & Delete Guard**:
   - Builds an in-memory map of all document UUIDs (`id` → `(model, title, filename)`) during scan.
   - Flags any single or array `x-schemor-ref` value that points to a non-existent UUID.
   - Computes incoming references (`ReferencedBy`) for any document and blocks document deletion if incoming references exist (unless cascade/cleanup is confirmed).
3. **External Edit & File Hygiene Detection**:
   - Detects missing system fields (`id`, `created_on`, `created_by`, `modified_on`, `modified_by`).
   - Detects duplicate UUID `id` values caused by copy-pasting files on disk.
   - Detects filename drift where the on-disk filename does not match `<title-slug>.<ext>`.
   - Detects orphaned files in `/<model>/images/` not referenced by any document in `/<model>/`.
4. **Remediation & Adoption Actions**:
   - Executes one-click **Adopt & Normalize**, **Batch Property Assignment**, and **Dangling Reference Cleanup** commands.

