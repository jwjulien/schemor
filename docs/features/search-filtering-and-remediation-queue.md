---
created_by: jared
created_on: "2026-11-01T23:35:00-05:00"
depends_on:
  - 3f2504e0-4f89-41d3-9a0c-0305e82c3301
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
id: f61d3795-a08e-4d6f-91e2-6789012345f0
modified_by: jared
modified_on: "2026-11-01T23:35:00-05:00"
priority: medium
status: draft
title: Search Filtering and Remediation Queue
---

# Search Filtering and Remediation Queue

## Overview

As tables grow to dozens or hundreds of documents, users need fast ways to find records, filter by property values, and rapidly resolve validation errors introduced by schema changes or external edits.

## Key Capabilities

### 1. Table Search & Property Filtering
- **Instant Search Bar**: Filters the current table's document list by `title` and full-text content (`body` and string properties).
- **Quick Filter Chips**:
  - **Validation Status**: `All`, `Valid Only`, `Invalid Only (N)`.
  - **Enum & Boolean Facets**: Filter by any `enum` property (e.g., `status: draft`, `priority: high`) or `boolean` property.
  - **Relationship Filter**: Filter documents that reference (or are not yet referencing) a specific target document.
- **Sorting**: Sort the document list by `title` (A–Z / Z–A), `modified_on` (Newest / Oldest), `created_on`, or custom numeric/enum fields.

### 2. Guided "Fix Next" Remediation Queue
When a schema update (such as adding a required property without a default) or external edit causes validation errors across multiple documents:
- Clicking **"Resolve N Issues"** enters the **Remediation Queue** workflow:
  1. Opens the first invalid document and scrolls directly to the first invalid field with a clear explanation of the violation.
  2. Provides a **"Save & Next Invalid (`1 of N`)"** primary action button (and keyboard shortcut) that saves the fix and immediately loads the next broken document until `0` errors remain.

### 3. Bulk Property Assignment
- From the document list or Validation Panel, users can multi-select documents (or select all documents failing a specific missing-field/enum rule) and apply a single property value across all selected files in one batch operation.

