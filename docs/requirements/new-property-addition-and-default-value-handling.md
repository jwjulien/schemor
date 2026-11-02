---
category: migration
created_by: jared
created_on: "2026-11-01T23:52:00-05:00"
feature_id: 6fa459ea-ee8a-4ca4-894e-db77e160355e
id: 704d4444-5555-4666-8777-888888888804
modified_by: jared
modified_on: "2026-11-01T23:52:00-05:00"
priority: high
status: draft
title: New Property Addition and Default Value Handling
---

# New Property Addition and Default Value Handling

## Rule

Adding a new property to `<model>.schema.json` behaves deterministically based on whether the property is `required` and whether a `default` value is defined.

## Acceptance Criteria

1. **Optional Property (`required: false`)**: Existing documents in `/<model>/` are not modified on disk and remain valid.
2. **Required Property WITH Default (`required: true`, `default` present)**: Schemor immediately writes the `default` value into every existing document in `/<model>/` where the property is absent, keeping all documents valid.
3. **Required Property WITHOUT Default (`required: true`, no `default`)**: Existing documents in `/<model>/` are not guessed or fabricated; instead, Schemor flags all existing documents missing the property as **Invalid** in the Validation Queue until the user populates the field (individually via the "Save & Next Invalid" queue or via Bulk Property Assignment).

