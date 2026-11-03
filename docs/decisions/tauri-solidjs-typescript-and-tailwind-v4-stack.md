---
created_by: jared
created_on: 2026-11-01T23:53:00-05:00
decision_status: accepted
id: 807a8b9c-0d1e-4f2a-8b3c-5d6e7f8091a2
modified_by: Jared Julien
modified_on: 2026-11-02T19:07:34.734939200-05:00
related_features:
- 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
- 3f2504e0-4f89-41d3-9a0c-0305e82c3301
- 7c9e6679-7425-40de-944b-e07fc1f90ae7
- a1c8e240-5b3f-4e1a-8c9d-1234567890ab
title: Tauri SolidJS TypeScript and Tailwind v4 Stack
---

# Tauri SolidJS TypeScript and Tailwind v4 Stack

## Context

Schemor needs direct, high-performance access to the local filesystem (reading/writing project directories, watching files, managing roaming `%APPDATA%` settings) paired with a fast, responsive desktop UI on Windows (with a path to web deployment in the future).

## Decision

We will build Schemor using:
- **Tauri (Rust backend)**: Lightweight native desktop shell, direct filesystem I/O, JSON/YAML/Markdown serialization, schema validation, and file watching without Electron's memory footprint.
- **SolidJS + TypeScript (TSX)**: Fine-grained reactivity without Virtual DOM overhead for snappy form rendering, schema editing, and graph navigation.
- **Tailwind CSS v4**: Utility-first styling for consistent, themeable UI components.

## Consequences

- **Positive**:
  - Small binary size, instant startup, and native Rust speed for scanning and migrating flat-file directories.
  - Clean separation between the Rust storage/validation backend and the reactive SolidJS UI layer, making a future web-hosted backend straightforward to swap in.
- **Negative / Trade-offs**:
  - Requires maintaining typed IPC command contracts between Rust and TypeScript.
