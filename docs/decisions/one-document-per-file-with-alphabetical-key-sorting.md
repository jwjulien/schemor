---
created_by: jared
created_on: "2026-11-01T23:53:00-05:00"
decision_status: accepted
id: 806f7a8b-9c0d-4e1f-9a2b-4c5d6e7f8091
modified_by: jared
modified_on: "2026-11-01T23:53:00-05:00"
related_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - d4fb1573-8e6c-4b4d-bfc0-4567890123de
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
title: One Document Per File with Alphabetical Key Sorting
---

# One Document Per File with Alphabetical Key Sorting

## Context

Traditional embedded databases (SQLite) or monolithic single-file JSON/YAML stores cause severe friction in Git-based collaborative and AI-assisted workflows:
- Binary database files cannot be diffed or merged in Git pull requests.
- Storing an entire table as a single large `.json` or `.yaml` array causes frequent merge conflicts when two branches add or edit records simultaneously.
- Non-deterministic key ordering in serialized JSON/YAML produces noisy diffs even when field values have not changed.

## Decision

1. **Directory = Table, File = Row**: Each model ("table") resides in its own subdirectory (`/<model>/`), and each document ("row") is saved as an individual plain-text file (`.json`, `.yaml`, or `.md` with YAML frontmatter).
2. **Deterministic Alphabetical Key Sorting**: Every JSON object and YAML mapping written by Schemor sorts its keys in strict alphabetical order (`a` → `z`).

## Consequences

- **Positive**:
  - Adding, editing, or deleting different documents on separate Git branches merges cleanly with zero conflict.
  - Editing the same document on two branches produces minimal, line-accurate Git diffs because key order is 100% deterministic.
  - AI coding assistants can scan, grep, read, and write individual documents directly using standard file tools without needing custom database drivers.
- **Negative / Trade-offs**:
  - Project operations that touch an entire table (such as renaming a schema property) require reading and rewriting each document file in that directory.

