---
category: data-integrity
created_by: jared
created_on: "2026-11-01T23:52:00-05:00"
feature_id: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d
id: 706f6666-7777-4888-8999-aaaaaaaaaa06
modified_by: jared
modified_on: "2026-11-01T23:52:00-05:00"
priority: high
status: draft
title: Document Delete Protection and Cascade Confirmation
---

# Document Delete Protection and Cascade Confirmation

## Rule

Deleting a document in Schemor must never leave dangling UUID references in other documents across the project.

## Acceptance Criteria

1. Before deleting document `D` with primary key `D.id`, Schemor checks all documents in every table whose schema contains an `x-schemor-ref` targeting `D`'s table.
2. If one or more documents reference `D.id` (either as a single UUID string or an element in a UUID array), the delete operation is blocked and a modal lists every referencing document and property.
3. From the blocking modal, the user may cancel or explicitly confirm cleanup (removing `D.id` from referencing array/optional fields or cascading deletion of dependent records).

