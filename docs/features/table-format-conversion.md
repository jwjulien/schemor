---
created_by: jared
created_on: "2026-11-01T23:35:00-05:00"
depends_on:
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - 7c9e6679-7425-40de-944b-e07fc1f90ae7
id: d4fb1573-8e6c-4b4d-bfc0-4567890123de
modified_by: jared
modified_on: "2026-11-01T23:35:00-05:00"
priority: medium
status: draft
title: Table Format Conversion
---

# Table Format Conversion

## Overview

As a data model evolves, a user may start a table in `.json` or `.yaml` format and later decide that its documents need rich Markdown prose (`.md`), or vice versa. Schemor supports converting a table's storage format (`x-schemor-format`) seamlessly across all existing documents in that directory.

## Conversion Rules

```mermaid
flowchart TD
    Start["User changes x-schemor-format on <model>.schema.json"] --> CheckMD{"Target format == md?"}
    CheckMD -->|Yes| EnsureBody["Ensure 'body' string property exists in schema (default: '')"]
    CheckMD -->|No| Rewrite["Serialize each document to new format (.json or .yaml)"]
    EnsureBody --> RewriteMD["Write YAML frontmatter + Markdown body to <slug>.md"]
    Rewrite --> Cleanup["Delete old <slug>.<old-ext> files after successful write"]
    RewriteMD --> Cleanup
```

### 1. Converting from `.json` / `.yaml` to `.md`
- If the schema does not already have a `body` (`string`) property, Schemor automatically adds `body` (with default `""`) to `<model>.schema.json`.
- If the schema already had a `body` string property, its contents become the Markdown body text below the YAML frontmatter `---` delimiter, and all remaining properties are written as alphabetically sorted YAML frontmatter.
- Writes `<title-slug>.md` for every document and removes the old `.json`/`.yaml` files.

### 2. Converting from `.md` to `.json` / `.yaml`
- Preserves the `body` content as a regular `"body"` string property inside the resulting `.json` or `.yaml` document so no prose data is ever lost.
- Writes `<title-slug>.json` or `<title-slug>.yaml` with alphabetically sorted keys and removes the old `.md` files.

### 3. Converting between `.json` and `.yaml`
- Directly re-serializes each document into the target format with alphabetically sorted keys and removes the previous extension's files.

