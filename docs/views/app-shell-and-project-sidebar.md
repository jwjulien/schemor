---
created_by: jared
created_on: "2026-11-01T23:53:00-05:00"
id: 601a1111-1111-4111-8111-111111111101
mode: global
modified_by: jared
modified_on: "2026-11-01T23:53:00-05:00"
related_features:
  - 1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - e50c2684-9f7d-4c5e-80d1-5678901234ef
rendered_by_components:
  - 901a1111-1111-4111-8111-111111111101
  - 903c3333-3333-4333-8333-333333333303
  - 904d4444-4444-4444-8444-444444444404
status: draft
title: App Shell and Project Sidebar
---

# App Shell and Project Sidebar

## Overview

The **App Shell and Project Sidebar** provides the persistent navigation frame across Schemor, allowing users to switch projects, select tables, toggle between application modes (**Data Entry**, **Schema Definition**, and **Relationship Graph**), and monitor project-wide validation health.

## Layout Structure

```mermaid
flowchart LR
    subgraph Shell["Schemor Window Shell"]
        TopBar["Top Bar: Project Switcher | Mode Switcher (Data / Schema / Graph) | Health Badge | Settings"]
        Sidebar["Left Sidebar: Tables List (with doc counts & error badges) + '+ New Table'"]
        Main["Main Workspace Area (Active Mode View)"]
    end
    TopBar --> Sidebar
    Sidebar --> Main
```

## Key Elements

1. **Top Navigation Bar**:
   - **Project Selector**: Displays the active project name (`schemor.json`) with a dropdown to open recent projects, open another folder, or initialize a new project.
   - **Primary Mode Switcher**: Segmented control switching between:
     - **Data Entry (Mode 2)**
     - **Schema Editor (Mode 1)**
     - **Relationship Graph**
   - **Project Health Status Badge**: Shows green (`All Valid`) or amber/red (`N Issues`) and opens the **Validation and Health Drawer** when clicked.
   - **Project & User Settings Button**: Opens configuration for `shared_properties` in `schemor.json` and roaming user preferences (`author`, `theme`).
2. **Left Table Sidebar**:
   - Lists all discovered tables (`/<model>/`) alphabetically.
   - Shows total document count and an error badge on any table containing invalid or unadopted documents.
   - Includes a **"+ New Table"** button at the bottom.

