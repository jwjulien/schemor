---
created_by: jared
created_on: "2026-11-01T23:53:00-05:00"
id: 603c3333-3333-4333-8333-333333333303
mode: data-entry
modified_by: jared
modified_on: "2026-11-01T23:53:00-05:00"
related_features:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - a1c8e240-5b3f-4e1a-8c9d-1234567890ab
  - b2d9f351-6c4a-4f2b-9dae-2345678901bc
  - f61d3795-a08e-4d6f-91e2-6789012345f0
rendered_by_components:
  - 901a1111-1111-4111-8111-111111111101
  - 906f6666-6666-4666-8666-666666666606
status: draft
title: Document Browser and Editor View
---

# Document Browser and Editor View

## Overview

The **Document Browser and Editor View** is the primary workspace in Mode 2 (**Data Entry**). It combines a searchable, filterable document list pane with a rich document viewer/editor pane that supports both structured form inputs and rendered Markdown with Mermaid diagrams.

## Two-Pane Layout

1. **Left Document List Pane**:
   - **Search Input**: Instant filtering by `title` and body text.
   - **Filter Bar**: Filter by `All` / `Invalid Only`, plus quick dropdowns for `enum` and `boolean` properties (e.g., `status`, `priority`) and sort order (`title`, `modified_on`, `created_on`).
   - **Document Rows**: Shows each document's `title`, `<title-slug>.<ext>` subtitle, key status pills, and validation warning icon if invalid.
   - **"+ New Document" Button** and **Bulk Selection Mode** (for batch property assignment).
2. **Right Document Detail Pane (Browse vs. Edit Toggle)**:
   - **Header**: Displays `title`, computed `<title-slug>.<ext>` badge, read-only system metadata (`id` with copy button, `created_by`/`on`, `modified_by`/`on`), **Browse / Edit / Split** view toggle, and **Save** / **Delete** actions.
   - **Structured Properties Section**: Renders schema properties (`enum` selects, toggles, searchable single/multi-reference pickers with jump-to-document links).
   - **Prose / Markdown Section**:
     - In **Browse Mode**: Renders `body` (and Markdown text fields) as clean HTML with interactive **Mermaid diagrams**, syntax-highlighted code blocks, GFM tables/alerts, and `/<model>/images/` inline images.
     - In **Edit / Split Mode**: Markdown editor with toolbar, clipboard image paste (`Ctrl+V` → saves to `/<model>/images/`), and live side-by-side HTML/Mermaid preview.
   - **Incoming References ("Referenced By") Footer Panel**:
     - Groups all documents across the project that reference the current document's `id`, with one-click navigation and **"+ Add Related `<Model>`"** buttons.

