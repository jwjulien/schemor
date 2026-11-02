---
category: serialization
created_by: jared
created_on: "2026-11-01T23:52:00-05:00"
feature_id: 3f2504e0-4f89-41d3-9a0c-0305e82c3301
id: 701a1111-2222-4333-8444-555555555501
modified_by: jared
modified_on: "2026-11-01T23:52:00-05:00"
priority: high
status: draft
title: Alphabetical Key Sorting on Serialization
---

# Alphabetical Key Sorting on Serialization

## Rule

Whenever Schemor writes a `.json`, `.yaml`, or `.md` (YAML frontmatter) document, `schemor.json`, or `<model>.schema.json` file to disk, all object/mapping keys at every nesting level **must** be sorted in strict ASCII/lexicographical order (`a` → `z`).

## Acceptance Criteria

1. Saving a document in `.json` format orders all top-level and nested object keys alphabetically.
2. Saving a document in `.yaml` format or `.md` YAML frontmatter orders all mapping keys alphabetically, while preserving array element order.
3. In `.md` format, the `body` property is omitted from the YAML frontmatter mapping and written verbatim after the closing `---` frontmatter delimiter.

