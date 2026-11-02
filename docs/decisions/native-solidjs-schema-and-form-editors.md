---
created_by: jared
created_on: "2026-11-01T23:41:00-05:00"
decision_status: accepted
id: 801a2b3c-4d5e-4f6a-8b7c-9d0e1f2a3b4c
modified_by: jared
modified_on: "2026-11-01T23:41:00-05:00"
related_features:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
  - a1c8e240-5b3f-4e1a-8c9d-1234567890ab
  - c3ea0462-7d5b-4a3c-aebf-3456789012cd
title: Native SolidJS Schema and Form Editors
---

# Native SolidJS Schema and Form Editors

## Context

Initially, we considered integrating **JSONJoy Schema Editor** (for Mode 1 schema authoring) and **JSON Forms** (for Mode 2 data entry) inside our **SolidJS** frontend via a React-to-Solid wrapper.

However, as our core requirements solidified, several limitations of wrapping third-party React schema/form libraries became clear:
1. **Schema Evolution & Rename Migrations**: When a user renames a property in the schema editor, Schemor must automatically rename that key across all existing documents on disk. Off-the-shelf JSON Schema editors emit an anonymous JSON Schema diff, making it impossible to distinguish *"renamed `desc` to `description`"* from *"deleted `desc` and added `description`"*.
2. **Relational Reference Pickers & Bidirectional Views**: Schemor requires first-class single-reference (`1:1`) and list-reference (`1:n`) controls that resolve target UUIDs to human-readable `title` values, plus inline *"Referenced By"* reverse-relationship panels.
3. **Shared Project Properties**: Schemor supports reusable column definitions in `schemor.json` (`x-schemor-shared`) that need native integration in the schema builder.
4. **Rich Markdown, Mermaid & Image Paste**: Mode 2 requires seamless switching between rendered HTML (with Mermaid diagrams and `/<model>/images/` asset resolution) and Markdown editing.
5. **Framework Friction**: Embedding React and two heavy React UI trees inside a SolidJS + Tailwind v4 application introduces unnecessary bundle bloat, styling clashes, and state-synchronization complexity.

## Decision

We will build **native SolidJS components** for both the **Schema Editor** (Mode 1) and the **Dynamic Document Form / Renderer** (Mode 2), styled directly with Tailwind CSS v4.

## Consequences

- **Positive**:
  - Full control over property identity in the Schema Editor so property renames, deletions, and default value migrations execute deterministically across all files in a table.
  - Seamless, reactive SolidJS UI for relational reference pickers, validation error queues, shared project properties, and Markdown/Mermaid previews.
  - Zero React runtime overhead; unified Tailwind v4 styling across the entire application.
- **Negative / Trade-offs**:
  - We are responsible for building and maintaining our own schema property editor rows and form field widgets rather than delegating basic input rendering to an external library.

