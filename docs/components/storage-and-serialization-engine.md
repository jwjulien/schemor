---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on_components: []
id: 901a1111-1111-4111-8111-111111111101
implements_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - b2d9f351-6c4a-4f2b-9dae-2345678901bc
  - d4fb1573-8e6c-4b4d-bfc0-4567890123de
layer: rust-backend
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
status: draft
title: Storage and Serialization Engine
---

# Storage and Serialization Engine

## Overview

The **Storage and Serialization Engine** is the foundational Rust backend module in Tauri responsible for all filesystem reads and writes across project settings (`schemor.json`), user settings (`%APPDATA%/schemor/settings.json`), table schemas (`<model>.schema.json`), documents (`.json`, `.yaml`, `.md`), and image assets (`/<model>/images/`).

## Responsibilities

1. **Deterministic Key Ordering**:
   - Uses `BTreeMap` / sorted map representations in Rust before serializing any JSON or YAML structure so keys are guaranteed to be written in strict alphabetical order on disk.
2. **Multi-Format Document Codec**:
   - **JSON (`.json`)**: Pretty-printed (2-space indent) JSON with sorted keys and trailing newline.
   - **YAML (`.yaml`)**: Sorted YAML mappings via `serde_yaml`.
   - **Markdown (`.md`)**: Splits/merges the `body` string property from the remaining properties; serializes remaining properties as sorted YAML frontmatter enclosed in `---` delimiters followed by the Markdown `body`.
3. **Slug Generation & Atomic File Renaming**:
   - Computes `<title-slug>.<ext>` from the document's `title` field.
   - When updating an existing document whose `title` has changed, writes the new `<new-slug>.<ext>` file and removes the old `<old-slug>.<ext>` file.
4. **Image Asset Storage**:
   - Copies or writes uploaded/pasted image bytes into `/<model>/images/<sanitized-name>.<ext>` and returns the relative path (`images/<sanitized-name>.<ext>`).

