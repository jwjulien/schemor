---
created_by: jared
created_on: "2026-11-01T23:51:00-05:00"
depends_on_components:
  - 901a1111-1111-4111-8111-111111111101
  - 903c3333-3333-4333-8333-333333333303
id: 906f6666-6666-4666-8666-666666666606
implements_features:
  - 072e48a6-b19f-4e7a-82f3-7890123456a1
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - a1c8e240-5b3f-4e1a-8c9d-1234567890ab
  - b2d9f351-6c4a-4f2b-9dae-2345678901bc
  - f61d3795-a08e-4d6f-91e2-6789012345f0
layer: solid-frontend
modified_by: jared
modified_on: "2026-11-01T23:51:00-05:00"
status: draft
title: SolidJS Dynamic Form and Markdown Renderer
---

# SolidJS Dynamic Form and Markdown Renderer

## Overview

The **SolidJS Dynamic Form and Markdown Renderer** powers Mode 2 (Data Entry & Browsing), generating reactive forms from any table's JSON Schema and rendering Markdown fields with Mermaid diagrams and local images.

## Responsibilities

1. **Schema-Driven Field Widgets**:
   - Dynamically maps JSON Schema property definitions (`string`, `number`, `integer`, `boolean`, `enum`, `date-time`, `array`, `object`, `x-schemor-ref`, `x-schemor-multiline`, `x-schemor-media`) to accessible SolidJS form inputs with inline validation feedback.
2. **Relational Pickers & Reverse Lookup Panel**:
   - Resolves UUID references to human-readable document `title`s in searchable single-select and multi-select comboboxes.
   - Renders the **"Referenced By"** section at the bottom of a document view with inline navigation and **"Create Related"** actions.
3. **Markdown, Mermaid & Image Pipeline**:
   - Renders `.md` `body` fields and Markdown string properties into HTML using a GFM parser, syntax highlighter, and **Mermaid.js** SVG renderer.
   - Handles clipboard image paste (`Ctrl+V`) and drag-and-drop image uploads into `/<model>/images/`.

