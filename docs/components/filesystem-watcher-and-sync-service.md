---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on_components:
  - 901a1111-1111-4111-8111-111111111101
  - 903c3333-3333-4333-8333-333333333303
id: 904d4444-4444-4444-8444-444444444404
implements_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
layer: rust-backend
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
status: draft
title: Filesystem Watcher and Sync Service
---

# Filesystem Watcher and Sync Service

## Overview

The **Filesystem Watcher and Sync Service** monitors the active Project Directory for external file creations, modifications, renames, and deletions (such as Git branch checkouts or AI agent edits) and keeps the SolidJS frontend synchronized.

## Responsibilities

1. **Debounced Directory Watching**:
   - Uses the Rust `notify` crate to watch `<project-root>` recursively while ignoring temporary/hidden files (`.git/`, swap files) and self-triggered writes from Schemor's own save operations.
2. **Frontend Change Notifications**:
   - Emits structured Tauri events (`project:files-changed`) to the SolidJS frontend so clean views auto-refresh and dirty editors prompt the user before overwriting external changes.

