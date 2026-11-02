---
created_by: jared
created_on: "2026-11-01T23:35:00-05:00"
depends_on:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - a1c8e240-5b3f-4e1a-8c9d-1234567890ab
id: b2d9f351-6c4a-4f2b-9dae-2345678901bc
modified_by: jared
modified_on: "2026-11-01T23:35:00-05:00"
priority: medium
status: draft
title: Image Attachments and Media
---

# Image Attachments and Media

## Overview

Users can attach images to documents and embed images directly into Markdown prose. All images belonging to a table are stored in an `images/` subdirectory inside that table's directory (`/<model>/images/`).

## Storage Structure

```text
<project-root>/
└── <model>/
    ├── <model>.schema.json
    ├── <title-slug>.md
    └── images/
        └── <sanitized-image-name>.png
```

Storing images inside `/<model>/images/` and referencing them via relative paths (`images/<filename>`) ensures that:
1. Images are tracked cleanly in Git alongside the table's documents.
2. Markdown files render their images out-of-the-box in GitHub, GitLab, VS Code Markdown Preview, and Schemor itself without proprietary path syntax.

## Key Capabilities

### 1. Seamless Image Upload & Insertion
- **Clipboard Paste (`Ctrl+V`)**: Pasting an image from the clipboard into the Markdown editor prompts for an optional filename/caption, saves the image to `/<model>/images/<slug>.png`, and inserts `![caption](images/<slug>.png)` at the cursor.
- **Drag-and-Drop / File Picker**: Dragging image files (`.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`, `.gif`) onto a document or clicking **Insert Image** copies the file into `/<model>/images/` (preventing overwrites on name collisions) and inserts the relative reference.
- **Schema Image Properties**: Schema properties can also be configured as an image attachment field (`"x-schemor-media": "image"`), storing the relative path `"images/<filename>"` and showing an inline thumbnail preview.

### 2. Asset Hygiene & Orphan Detection
- In the **Validation & Health Panel**, Schemor scans `/<model>/images/` and identifies **orphaned images** (files in `/<model>/images/` not referenced by any document in `/<model>/`), offering a one-click cleanup option so unused screenshots do not bloat the Git repository.

