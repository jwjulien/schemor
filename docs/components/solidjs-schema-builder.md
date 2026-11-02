---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on_components:
  - 902b2222-2222-4222-8222-222222222202
id: 905e5555-5555-4555-8555-555555555505
implements_features:
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - c3ea0462-7d5b-4a3c-aebf-3456789012cd
  - d4fb1573-8e6c-4b4d-bfc0-4567890123de
layer: solid-frontend
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
status: draft
title: SolidJS Schema Builder
---

# SolidJS Schema Builder

## Overview

The **SolidJS Schema Builder** is the frontend component powering Mode 1 (Schema / Model Definition). It provides an intuitive visual interface for defining tables, properties, constraints, relationships, and shared project properties without hand-editing raw JSON Schema.

## Responsibilities

1. **Tracked Property Identity**:
   - Assigns an internal UI tracking key to each existing property loaded from `<model>.schema.json` so that editing a property's name generates an explicit `RenameProperty` migration command rather than a destructive delete + add.
2. **Relational & Shared Property Controls**:
   - Provides dedicated property type selectors for **Single Reference (`1:1`)** and **Reference List (`1:n`)** with a dropdown of available project tables.
   - Integrates with `schemor.json` to pre-populate default shared properties on new tables and insert shared properties with one click.
3. **Migration Confirmation Modals**:
   - Displays a summary of pending migrations (property renames, property deletions affecting `N` documents, or format conversions) before committing schema changes to disk.

