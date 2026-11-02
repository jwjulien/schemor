---
created_by: jared
created_on: "2026-11-01T23:41:00-05:00"
decision_status: accepted
id: 803c4d5e-6f7a-4b8c-ad9e-1f2a3b4c5d6e
modified_by: jared
modified_on: "2026-11-01T23:41:00-05:00"
related_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
title: Direct Filesystem Storage Without Cache in v1
---

# Direct Filesystem Storage Without Cache in v1

## Context

Because documents are stored as individual `.json`, `.yaml`, or `.md` files on disk and referenced by internal UUID `id`s, we considered whether to maintain a persistent local SQLite or index cache file to accelerate lookups and relational queries.

## Decision

For the initial version (v1) of Schemor, we will **not** use an intermediate on-disk cache or SQLite database. Instead, the Tauri backend will read, parse, validate, and write the plain-text files directly on the filesystem, sorting keys alphabetically on every write.

## Consequences

- **Positive**:
  - Zero cache invalidation bugs when switching Git branches, pulling changes, or running AI tools that modify files directly on disk.
  - Dramatically simpler v1 architecture with the filesystem serving as the single source of truth.
  - For typical architecture, documentation, and domain-modeling projects (dozens to low thousands of small text files), local SSD reads in Rust take only a few milliseconds.
- **Negative / Trade-offs**:
  - If a future project grows to tens of thousands of documents, we may later introduce an optional in-memory or SQLite index as a transparent optimization without changing the on-disk file format.

