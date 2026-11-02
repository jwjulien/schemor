---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on:
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
id: 072e48a6-b19f-4e7a-82f3-7890123456a1
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
priority: medium
status: draft
title: Relationship Graph View
---

# Relationship Graph View

## Overview

Schemor provides an interactive visual graph view to inspect how tables and individual documents relate to one another across the project.

## Graph Modes

### 1. Schema-Level Entity-Relationship (ER) Graph
- Visualizes every table (`<model>`) in the project as a node showing its properties and types.
- Draws directed edges for every `x-schemor-ref` property:
  - Single reference (`1:1` / `n:1`) edges vs. Reference list (`1:n` / `n:n`) edges.
- Clicking a table node opens that table in the Schema Editor or Document Browser.

### 2. Document-Level Relationship Graph
- Visualizes individual documents as nodes labeled by their `title` and colored/grouped by their table (`features`, `requirements`, `components`, `views`, `decisions`).
- Supports filtering the graph to:
  - A specific subset of tables (e.g., only `features` and `requirements`).
  - A **Neighborhood / Ego Graph** centered on the currently selected document (1 or 2 hops of incoming and outgoing references).
- Clicking any document node navigates directly to that document in the editor.

