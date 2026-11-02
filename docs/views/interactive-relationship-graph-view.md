---
created_by: jared
created_on: "2026-11-01T23:53:00-05:00"
id: 605e5555-5555-4555-8555-555555555505
mode: global
modified_by: jared
modified_on: "2026-11-01T23:53:00-05:00"
related_features:
  - 072e48a6-b19f-4e7a-82f3-7890123456a1
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
rendered_by_components:
  - 903c3333-3333-4333-8333-333333333303
  - 906f6666-6666-4666-8666-666666666606
status: draft
title: Interactive Relationship Graph View
---

# Interactive Relationship Graph View

## Overview

The **Interactive Relationship Graph View** visualizes the project's relational structure at both the **Schema (Table ER)** level and the **Document** level.

## Capabilities

1. **Graph Level Switcher**:
   - **Schema ER View**: Renders each table (`<model>`) as a card showing its properties and draws directed edges for every `x-schemor-ref` property (`1:1` single reference vs. `1:n` reference list).
   - **Document Graph View**: Renders individual documents as nodes color-coded by table, with edges representing active UUID references between documents.
2. **Filtering & Ego-Graph Focus**:
   - Toggle visibility of specific tables on the canvas.
   - **Focus on Document**: Center the graph on a chosen document and display 1-hop or 2-hop incoming and outgoing neighbors.
3. **Interactive Navigation**:
   - Hovering a node highlights its immediate incoming and outgoing edges.
   - Clicking a node opens a quick-preview side card or navigates directly to that document/schema.

