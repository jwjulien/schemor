import type {
  ProjectConfig,
  ProjectSnapshot,
  TableInfo,
} from "../types";

export const mockProjectConfig: ProjectConfig = {
  name: "Schemor Test Suite",
  schema_version: 1,
  shared_properties: {
    status: {
      default_on_new_tables: true,
      schema: {
        type: "string",
        enum: ["draft", "planned", "in-progress", "completed"],
        default: "draft",
      },
    },
    priority: {
      default_on_new_tables: false,
      schema: {
        type: "string",
        enum: ["high", "medium", "low"],
        default: "medium",
      },
    },
  },
};

export const mockFeaturesTable: TableInfo = {
  name: "features",
  format: "md",
  schema_path: "/project/features/features.schema.json",
  schema: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "features",
    type: "object",
    "x-schemor-format": "md",
    additionalProperties: false,
    required: [
      "body",
      "created_by",
      "created_on",
      "id",
      "modified_by",
      "modified_on",
      "status",
      "title",
    ],
    properties: {
      id: {
        type: "string",
        format: "uuid",
        readOnly: true,
        "x-schemor-system": true,
      },
      title: {
        type: "string",
        minLength: 1,
        "x-schemor-system": true,
      },
      created_on: {
        type: "string",
        format: "date-time",
        readOnly: true,
        "x-schemor-system": true,
      },
      created_by: {
        type: "string",
        readOnly: true,
        "x-schemor-system": true,
      },
      modified_on: {
        type: "string",
        format: "date-time",
        readOnly: true,
        "x-schemor-system": true,
      },
      modified_by: {
        type: "string",
        readOnly: true,
        "x-schemor-system": true,
      },
      status: {
        type: "string",
        enum: ["draft", "planned", "in-progress", "completed"],
        default: "draft",
        "x-schemor-shared": "status",
      },
      depends_on: {
        type: "array",
        items: { type: "string", format: "uuid" },
        uniqueItems: true,
        "x-schemor-ref": "features",
      },
      body: {
        type: "string",
        default: "",
      },
    },
  },
  documents: [
    {
      model: "features",
      filename: "schema-editor.md",
      path: "/project/features/schema-editor.md",
      format: "md",
      id: "11111111-1111-4111-8111-111111111111",
      title: "Schema Editor",
      expected_filename: "schema-editor.md",
      data: {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Schema Editor",
        status: "in-progress",
        depends_on: [],
        created_by: "jared",
        created_on: "2026-11-01T10:00:00Z",
        modified_by: "jared",
        modified_on: "2026-11-02T10:00:00Z",
        body: "# Schema Editor\n\nVisual schema builder with migrations.",
      },
      issues: [],
      referenced_by: [
        {
          source_model: "requirements",
          source_doc_id: "33333333-3333-4333-8333-333333333333",
          source_title: "Property Rename Migration",
          source_filename: "property-rename-migration.md",
          property: "feature_id",
          is_list: false,
        },
      ],
    },
    {
      model: "features",
      filename: "markdown-rendering.md",
      path: "/project/features/markdown-rendering.md",
      format: "md",
      id: "22222222-2222-4222-8222-222222222222",
      title: "Markdown Rendering",
      expected_filename: "markdown-rendering.md",
      data: {
        id: "22222222-2222-4222-8222-222222222222",
        title: "Markdown Rendering",
        status: "draft",
        depends_on: ["11111111-1111-4111-8111-111111111111"],
        created_by: "jared",
        created_on: "2026-11-01T12:00:00Z",
        modified_by: "jared",
        modified_on: "2026-11-01T12:00:00Z",
        body: "# Markdown Rendering\n\n> [!IMPORTANT] Renders Mermaid diagrams.\n\n```mermaid\nflowchart LR\n  A --> B\n```",
      },
      issues: [
        {
          id: "features::markdown-rendering.md::req::priority",
          model: "features",
          filename: "markdown-rendering.md",
          doc_id: "22222222-2222-4222-8222-222222222222",
          doc_title: "Markdown Rendering",
          property: "priority",
          category: "schema",
          message: "Required property 'priority' is missing or empty.",
        },
      ],
      referenced_by: [],
    },
  ],
  error_count: 1,
  orphaned_images: [],
};

export const mockRequirementsTable: TableInfo = {
  name: "requirements",
  format: "md",
  schema_path: "/project/requirements/requirements.schema.json",
  schema: {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "requirements",
    type: "object",
    "x-schemor-format": "md",
    additionalProperties: false,
    required: [
      "body",
      "created_by",
      "created_on",
      "feature_id",
      "id",
      "modified_by",
      "modified_on",
      "title",
    ],
    properties: {
      id: {
        type: "string",
        format: "uuid",
        readOnly: true,
        "x-schemor-system": true,
      },
      title: {
        type: "string",
        minLength: 1,
        "x-schemor-system": true,
      },
      created_on: {
        type: "string",
        format: "date-time",
        readOnly: true,
        "x-schemor-system": true,
      },
      created_by: {
        type: "string",
        readOnly: true,
        "x-schemor-system": true,
      },
      modified_on: {
        type: "string",
        format: "date-time",
        readOnly: true,
        "x-schemor-system": true,
      },
      modified_by: {
        type: "string",
        readOnly: true,
        "x-schemor-system": true,
      },
      feature_id: {
        type: "string",
        format: "uuid",
        "x-schemor-ref": "features",
      },
      body: {
        type: "string",
        default: "",
      },
    },
  },
  documents: [
    {
      model: "requirements",
      filename: "property-rename-migration.md",
      path: "/project/requirements/property-rename-migration.md",
      format: "md",
      id: "33333333-3333-4333-8333-333333333333",
      title: "Property Rename Migration",
      expected_filename: "property-rename-migration.md",
      data: {
        id: "33333333-3333-4333-8333-333333333333",
        title: "Property Rename Migration",
        feature_id: "11111111-1111-4111-8111-111111111111",
        created_by: "jared",
        created_on: "2026-11-01T11:00:00Z",
        modified_by: "jared",
        modified_on: "2026-11-01T11:00:00Z",
        body: "Renaming a property updates all documents.",
      },
      issues: [],
      referenced_by: [],
    },
  ],
  error_count: 0,
  orphaned_images: [],
};

export const mockSnapshotWithIssues: ProjectSnapshot = {
  root_path: "/project",
  config: mockProjectConfig,
  tables: [mockFeaturesTable, mockRequirementsTable],
  issues: [
    {
      id: "features::raw-note.md::sys::id",
      model: "features",
      filename: "raw-note.md",
      doc_title: "Raw Note",
      property: "id",
      category: "external-file-drift",
      message:
        "Missing system field 'id' (can be auto-populated via Adopt & Normalize).",
    },
    ...mockFeaturesTable.documents[1].issues,
    {
      id: "requirements::broken-req.md::ref::feature_id::99999999-9999-4999-8999-999999999999",
      model: "requirements",
      filename: "broken-req.md",
      doc_title: "Broken Requirement",
      property: "feature_id",
      category: "reference",
      message:
        "Dangling reference in 'feature_id': UUID '99999999-9999-4999-8999-999999999999' does not exist in table 'features'.",
      target_model: "features",
      dangling_uuid: "99999999-9999-4999-8999-999999999999",
    },
  ],
  orphaned_images: [
    {
      model: "features",
      filename: "unused-screenshot.png",
      relative_path: "images/unused-screenshot.png",
      absolute_path: "/project/features/images/unused-screenshot.png",
      size_bytes: 24576,
    },
  ],
};

