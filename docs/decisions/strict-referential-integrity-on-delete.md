---
created_by: jared
created_on: "2026-11-01T23:41:00-05:00"
decision_status: accepted
id: 805e6f7a-8b9c-4d0e-8f1a-3b4c5d6e7f80
modified_by: jared
modified_on: "2026-11-01T23:41:00-05:00"
related_features:
  - 6fa459ea-ee8a-4ca4-894e-db77e160355e
  - 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
title: Strict Referential Integrity on Delete
---

# Strict Referential Integrity on Delete

## Context

In a flat-file relational database, deleting a file on disk whose UUID is still referenced by other documents in the project creates dangling references and an inconsistent model.

## Decision

1. **Block by Default**: Schemor will not allow a user to delete a document while any other document in the project references its `id` (either in a single reference field or a reference list). When deletion is attempted, the UI displays all incoming references blocking the action.
2. **Explicit Cascade / Cleanup Option**: If the user still wishes to proceed from the blocking dialog, they must explicitly confirm whether to strip the reference from referencing documents (when allowed by the schema) or cascade-delete dependent child documents.
3. **External Delete Recovery**: If a referenced file is deleted outside of Schemor (e.g., via `git rm` or file explorer), the Validation & Health Panel flags the dangling UUID reference and provides a guided action to remove or re-point it.

## Consequences

- **Positive**:
  - Guarantees that normal usage inside Schemor can never leave orphaned or broken relationships across tables.
  - Gives the user full visibility into the blast radius before deleting any record.
- **Negative / Trade-offs**:
  - Deleting a document requires scanning all tables that have an `x-schemor-ref` pointing to the document's model to verify no incoming references exist.

