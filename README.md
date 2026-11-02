# Schemor Editor

Schemor is a schema-aware, git-friendly data model editor that allows you to define data schemas and edit the documents that conform to them.

## Core Goals

- **Git-First Data Storage**: Uses a one-document-per-file strategy with deterministic (alphabetically sorted) key ordering and human-readable slug filenames to make branching, diffing, and merging data effortless.
- **AI-Friendly**: Stores data and schemas in plain, self-describing text formats so AI tools can rapidly scan, understand, and manipulate project data with zero ambiguity.
- **Relational Flat-File Database**: Treats directories as tables and individual files as rows, complete with schema validation and bulletproof cross-document relationships (`1:1`, `1:n`, `n:n`) powered by internal UUID primary keys.
- **Rich Documentation & Prose**: Renders Markdown fields and `.md` document bodies into clean HTML with extensions like **Mermaid diagrams** and local image attachments (`/<model>/images/`).
- **Dogfooding Architecture & Modeling**: Built initially to model domains, software architectures, and Schemor's own documentation (`docs/`).

---

## Tech Stack & Architecture Decisions

- **Runtime / Shell**: **Tauri** (Windows desktop target initially; potential web target in the future).
- **Frontend Framework**: **SolidJS** with **TypeScript (TSX)**.
- **Styling**: **Tailwind CSS v4**.
- **Schema & Form Editors**: Native **SolidJS** schema builder and dynamic form renderer, providing first-class support for relational reference pickers, schema rename/delete migrations, shared project properties, and Markdown/Mermaid rendering without React wrapper overhead.
- **Storage Engine (v1)**: Direct filesystem I/O without an intermediate cache layer, keeping the initial implementation simple and transparent on disk.

---

## Project Layout & Storage Architecture

A **Project Directory** serves as the root of a Schemor database. Inside the project root, each model ("table") lives in its own subdirectory alongside its schema and optional `images/` folder:

```text
<project-root>/
├── schemor.json                  # Project-level config & shared property definitions
├── lists/
│   ├── lists.schema.json         # JSON Schema defining a "list" document
│   ├── images/                   # Attached images referenced by documents in "lists"
│   └── <title-slug>.json|yaml|md # Individual data documents ("rows")
└── items/
    ├── items.schema.json
    ├── images/
    └── <title-slug>.json|yaml|md
```

### Supported Document Formats

Each model can store its documents on disk in one of three plain-text formats (and convert between them at any time):

1. **JSON (`.json`)**: One document per `.json` file, formatted with alphabetically sorted keys.
2. **YAML (`.yaml` / `.yml`)**: One document per `.yaml` file, with alphabetically sorted keys.
3. **Markdown with Frontmatter (`.md`)**: The `body` property of the document is mapped to the Markdown body text, while all remaining properties are stored in YAML frontmatter with alphabetically sorted keys.

### System Fields, Primary Keys & Filenames

Every document table automatically includes a standard set of system properties:

- `id` (`string`, UUIDv4): Immutable primary key generated on creation. Used as the target for all cross-document references so relationships never break when titles or filenames change.
- `title` (`string`): Human-readable title of the document, used to derive the on-disk filename (`<title-slug>.<ext>`).
- `created_on` (`string`, ISO-8601 datetime): Timestamp when the document was created.
- `created_by` (`string`): Identifier/name of the user who created the document.
- `modified_on` (`string`, ISO-8601 datetime): Timestamp when the document was last modified.
- `modified_by` (`string`): Identifier/name of the user who last modified the document.

#### Filename Synchronization
- Documents are saved as `<title-slug>.<ext>` (sanitized for safe cross-platform file access).
- When a document's `title` is modified, Schemor automatically renames the file on disk to match the new slug and cleans up the old file, keeping the filename and title strictly 1:1 in sync without affecting any UUID-based relationships.

---

## Application Modes

Schemor operates in two primary modes:

### Mode 1: Schema / Model Definition
- Create and edit document models ("tables") and their custom properties (system fields are managed automatically).
- Reuse **Shared Project Properties** defined in `schemor.json` (e.g., standard `status` enums, priority levels, or target dates) as defaults on new tables or via one-click insertion.
- Writes standard JSON Schema (with lightweight metadata extensions for storage format and model references) to `/<model>/<model>.schema.json`.
- **Automated Schema Migrations**:
  - **Renaming a property**: Automatically renames the property key across all existing documents in that model directory.
  - **Removing a property**: Prompts for confirmation, then strips that field from all existing documents in the model directory.
  - **Adding a property**:
    - *Optional property*: Existing documents remain untouched until explicitly edited.
    - *Required property with default value*: Automatically populates the default value across all existing documents.
    - *Required property without default value*: Flags existing documents with validation errors until the user provides a value for each document.

### Mode 2: Data Entry & Browsing
- Dynamically generates a data entry and browsing UI from `/<model>/<model>.schema.json`.
- **Markdown & Mermaid Rendering**: Renders Markdown text fields and `.md` document `body` content as formatted HTML when browsing, including **Mermaid diagrams**, syntax-highlighted code blocks, GFM tables, and embedded images.
- **Image Attachments (`/<model>/images/`)**: Supports attaching/pasting images into documents and Markdown prose, saving files directly under the table's `images/` subdirectory with relative paths so they work seamlessly in both Schemor and Git/VS Code previews.
- Automatically manages system metadata (`id`, `created_on`, `created_by`, `modified_on`, `modified_by`) and syncs `<title-slug>.<ext>` filenames on save.
- Highlights any documents that currently fail schema validation and provides a guided remediation queue.
- Surfaces incoming and outgoing relationships so related documents can be navigated or created inline.

---

## Relationships & Referential Integrity

### Modeling References
All relational patterns (`1:1`, `1:n`, `n:n`) are built from two simple primitive property types that store target document `id` (UUIDv4) values:
1. **Single Reference (`1:1` / `n:1`)**: A property holding a single target document UUID (`string`).
2. **Reference List (`1:n` / `n:n`)**: A property holding an array of target document UUIDs (`string[]`).
   - Many-to-many (`n:n`) relationships emerge naturally when multiple documents reference the same target UUIDs.

### Referential Integrity on Delete
- Deleting a document never leaves the database in an inconsistent state with dangling references.
- By default, a document **cannot be deleted** while any other document in the project references its `id` (the UI displays the blocking references).
- Optionally, after an explicit confirmation prompt, the user may choose to cascade the deletion or clean up the connecting references.

---

## Configuration & Settings

- **Project Settings (`<project-root>/schemor.json`)**: Version-controlled settings shared by all collaborators on the repository, including **Shared Property Definitions** (reusable columns and default table properties).
- **User Settings (`%APPDATA%/...`)**: Stored in the OS user roaming data directory for personal preferences not tied to the project (e.g., author name for `created_by`/`modified_by`, recent projects, UI theme, window geometry).

---

## Dogfooded Documentation (`docs/`)

Schemor dogfoods its own relational data format in `docs/` ([schemor.json](file:///c:/Hobbies/Apps/schemor/docs/schemor.json)) across five interconnected tables:
- **Features (`docs/features/`)**: High-level user-facing capabilities conforming to [features.schema.json](file:///c:/Hobbies/Apps/schemor/docs/features/features.schema.json).
- **Requirements (`docs/requirements/`)**: Granular, testable behavioral rules and edge cases linked to their parent feature via [requirements.schema.json](file:///c:/Hobbies/Apps/schemor/docs/requirements/requirements.schema.json).
- **Components (`docs/components/`)**: Rust backend and SolidJS frontend architectural modules linked to the features they implement via [components.schema.json](file:///c:/Hobbies/Apps/schemor/docs/components/components.schema.json).
- **Views (`docs/views/`)**: UI screen layouts and user interaction flows linked to features and backing components via [views.schema.json](file:///c:/Hobbies/Apps/schemor/docs/views/views.schema.json).
- **Decisions (`docs/decisions/`)**: Architecture Decision Records (ADRs) recording key design decisions and linking to the features they govern via [decisions.schema.json](file:///c:/Hobbies/Apps/schemor/docs/decisions/decisions.schema.json).
