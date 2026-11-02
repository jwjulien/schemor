---
created_by: jared
created_on: "2026-11-01T23:35:00-05:00"
depends_on:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
id: a1c8e240-5b3f-4e1a-8c9d-1234567890ab
modified_by: jared
modified_on: "2026-11-01T23:35:00-05:00"
priority: high
status: draft
title: Markdown Rendering and Diagrams
---

# Markdown Rendering and Diagrams

## Overview

Schemor supports rich Markdown authoring and HTML rendering for both the `body` property of Markdown (`.md`) documents and any `string` property configured with `"x-schemor-multiline": "markdown"` (even in `.json` or `.yaml` tables).

When browsing documents in Mode 2, Markdown fields are rendered as clean, readable HTML with support for diagrams, syntax highlighting, and embedded local images.

## Rendering Pipeline

```mermaid
flowchart LR
    MD["Raw Markdown Source"] --> GFM["GFM Parser (Tables, Task Lists, Alerts)"]
    GFM --> HL["Code Syntax Highlighter"]
    GFM --> MM["Mermaid Diagram Renderer (SVG)"]
    GFM --> IMG["Relative Image Resolver (/<model>/images/*)"]
    HL --> HTML["Styled HTML Preview"]
    MM --> HTML
    IMG --> HTML
```

## Key Capabilities

### 1. View, Edit & Split Modes
- **Browse / Read View**: Renders Markdown fields directly into styled HTML so users can read specifications and documentation naturally without raw syntax clutter.
- **Edit / Split View**: Provides a clean Markdown editor with formatting shortcuts, live side-by-side preview, and synchronized scrolling.

### 2. Tasteful Markdown Extensions
- **Mermaid Diagrams**: Fenced `mermaid` code blocks (flowcharts, sequence diagrams, ER diagrams, state diagrams, class diagrams) are rendered inline as interactive, theme-aware SVGs.
- **GitHub Flavored Markdown (GFM)**:
  - Tables, task lists (`- [x]`), strikethrough, and autolinks.
  - Admonition / Callout blocks (`> [!NOTE]`, `> [!IMPORTANT]`, `> [!WARNING]`).
- **Code Syntax Highlighting**: Fenced code blocks rendered with language-aware syntax highlighting and a one-click copy button.
- **Relative Image Resolution**: Resolves relative image links (`images/<filename>`) against the current model directory (`/<model>/images/<filename>`) via Tauri's asset protocol.

