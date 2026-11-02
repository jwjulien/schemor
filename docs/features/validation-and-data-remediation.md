---
created_by: jared
created_on: "2026-11-01T23:22:00-05:00"
depends_on:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
id: 6fa459ea-ee8a-4ca4-894e-db77e160355e
modified_by: jared
modified_on: "2026-11-01T23:22:00-05:00"
priority: high
status: draft
title: Validation and Data Remediation
---

# Validation and Data Remediation

## Overview

Because Schemor schemas evolve over time—and because files may also be created or edited externally via Git merges, text editors, or AI agents—Schemor includes built-in **Schema Migration**, **Project-Wide Validation**, and **Guided Remediation ("Doctor")** workflows.

## 1. Automated Schema Evolution Migrations

When a user modifies `/<model>/<model>.schema.json` in the Schema Editor:
- **Property Rename**: Renaming an existing property in the schema editor automatically renames that key across all existing document files in `/<model>/` and updates their key sort order.
- **Property Deletion**: Removing a property prompts the user for confirmation (showing how many documents contain values for that field), then strips the property from all documents in `/<model>/`.
- **Adding a New Property**:
  - **Optional property**: Existing documents remain untouched until edited.
  - **Required property WITH a `default` value**: Automatically writes the default value into all existing documents in `/<model>/`.
  - **Required property WITHOUT a `default` value**: Existing documents are flagged as **Invalid** in the Validation Queue until the user supplies a value for each document.

## 2. Categories of Validation Violations

Schemor checks every document against three layers of integrity:

### A. JSON Schema Violations
- Missing required fields (e.g., after adding a required field without a default).
- Type mismatches (e.g., a `string` where an `integer` is required) or constraint violations (`enum` value removed from schema, `minLength`, `minimum`, `pattern`).
- Unknown/extra properties when `additionalProperties: false` is set.

### B. Referential Integrity Violations
- **Dangling UUID References**: A single reference or item in a reference list points to a UUID that does not exist in the target model directory (e.g., caused by a `git merge` or external file deletion).

### C. File & System Metadata Violations (External / AI Edit Healing)
- **Missing System Fields**: An AI tool or user creates a new `.md`/`.yaml`/`.json` file on disk with only `title` and `body`, omitting `id` or audit timestamps.
- **Filename / Title Slug Drift**: A document's `title` was edited in an external text editor so its `<title-slug>.<ext>` filename no longer matches `title`.
- **Duplicate Primary Key (`id`)**: A user duplicated a file in their file explorer to use as a template, resulting in two files sharing the same UUID `id`.
- **Title Slug Collision**: Two files in the same model directory have identical `title` slugs.
- **Unsorted Keys / Syntax Errors**: Hand-edited files with unsorted YAML/JSON keys or malformed syntax.

## 3. Guided Remediation Workflows

Rather than forcing users to hunt through folders to fix broken data, Schemor provides a **Validation & Health Panel**:
- **Validation Badges**: Displays error counts on model directories in the sidebar and on individual documents in the document list.
- **"Fix Next" Step-Through Queue**: Opens the first invalid document with offending fields highlighted and a **"Save & Next Invalid"** button to rapidly step through violations.
- **Batch Set Value**: When a schema change introduces a missing required field or removes an `enum` option, allows selecting multiple invalid documents and applying a value in bulk.
- **One-Click "Normalize / Adopt External Files"**:
  - Generates missing `id` (UUIDv4) and `created_*`/`modified_*` system fields for externally authored files.
  - Assigns a new UUIDv4 if a duplicate `id` is detected on a newly copied file.
  - Renames files whose `<title-slug>.<ext>` drifted from their internal `title`.
  - Re-sorts keys alphabetically across all files in the project.
- **Dangling Reference Resolver**: Offers a quick action to either remove a broken UUID reference or re-point it to a valid target document.

