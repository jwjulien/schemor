---
created_by: jared
created_on: "2026-11-01T23:53:00-05:00"
id: 604d4444-4444-4444-8444-444444444404
mode: modal-dialog
modified_by: jared
modified_on: "2026-11-01T23:53:00-05:00"
related_features:
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - b2d9f351-6c4a-4f2b-9dae-2345678901bc
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
  - f61d3795-a08e-4d6f-91e2-6789012345f0
rendered_by_components:
  - 903c3333-3333-4333-8333-333333333303
status: draft
title: Validation and Health Drawer
---

# Validation and Health Drawer

## Overview

The **Validation and Health Drawer** surfaces all project-wide integrity issues in one place and provides guided workflows to remediate them rapidly.

## Issue Categories & Actions

1. **External / Unadopted Files (`Adopt & Normalize`)**:
   - Lists files missing system fields (`id`, timestamps), files with duplicate copy-pasted `id`s, files with `<title-slug>.<ext>` mismatches, or unsorted keys.
   - Provides a **"Normalize All External Files"** button as well as per-file actions.
2. **JSON Schema Validation Errors**:
   - Lists documents failing required fields, type constraints, or enum rules.
   - **"Start Remediation Queue (`1 of N`)"**: Launches the step-through editor mode with a **"Save & Next Invalid"** button.
   - **"Batch Set Property..."**: Allows assigning a value across all documents missing a specific required property or holding a deprecated enum value.
3. **Dangling UUID References**:
   - Lists any reference field containing a UUID that no longer exists on disk, with quick actions to **Remove Reference** or **Re-point to Document...**.
4. **Orphaned Images (`/<model>/images/`)**:
   - Lists image files in `/<model>/images/` not referenced by any document in `/<model>/`, with a preview thumbnail and **"Delete Selected Orphans"** action.

