---
created_by: jared
created_on: "2026-11-01T23:22:00-05:00"
depends_on: []
id: 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
modified_by: jared
modified_on: "2026-11-01T23:22:00-05:00"
priority: high
status: draft
title: Project and Settings
---

# Project and Settings

## Overview

A Schemor database is rooted in a **Project Directory** on the local filesystem. Configuration is split cleanly between **Project Settings** (shared via Git with all collaborators) and **User Settings** (stored in the OS roaming profile for individual preferences).

## Project Directory Layout

- The project root contains `schemor.json` and one subdirectory per model ("table"):
  - `<project-root>/schemor.json`
  - `<project-root>/<model>/<model>.schema.json`
  - `<project-root>/<model>/<title-slug>.<json|yaml|md>`

## Requirements

### 1. Project Initialization & Opening
- Users can **Open Existing Project** (selecting a directory containing `schemor.json`) or **Initialize New Project** in an empty/existing folder.
- On project load, Schemor scans immediate subdirectories for `<model>/<model>.schema.json` files to discover all tables in the project.
- External filesystem changes (such as switching Git branches or AI tools editing files on disk) can be picked up via a **Reload Project** action or filesystem watcher so stale in-memory state never overwrites external edits.

### 2. Project Settings (`schemor.json`)
- Stored in `<project-root>/schemor.json` with alphabetically sorted keys.
- Tracks project-level metadata:
  - `name`: Human-readable project name.
  - `schema_version`: Integer version of the Schemor project specification (`1`).

### 3. User Settings (Roaming AppData)
- Stored in the user's OS roaming data directory (`%APPDATA%/schemor/settings.json`).
- Tracks user-specific preferences:
  - `author`: Identifier written to `created_by` and `modified_by` fields (initialized automatically from `git config user.name` or the OS username on first run, and editable by the user).
  - `recent_projects`: List of recently opened project directory paths for quick switching.
  - `theme`: UI appearance preference (`light`, `dark`, `system`).
  - `window_state`: Last window size and position.

