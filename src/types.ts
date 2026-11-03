export interface SharedPropertyDef {
  default_on_new_tables: boolean;
  schema: Record<string, any>;
}

export interface ProjectConfig {
  name: string;
  schema_version: number;
  shared_properties?: Record<string, SharedPropertyDef>;
}

export interface UserSettings {
  author: string;
  recent_projects: string[];
  theme: string;
}

export type ViolationCategory =
  | "schema"
  | "reference"
  | "external-file-drift"
  | "duplicate-id"
  | "slug-mismatch"
  | "unsorted-keys"
  | "parse-error";

export interface ValidationIssue {
  id: string;
  model: string;
  filename: string;
  doc_id?: string | null;
  doc_title?: string | null;
  property?: string | null;
  category: ViolationCategory;
  message: string;
  target_model?: string | null;
  dangling_uuid?: string | null;
}

export interface IncomingReference {
  source_model: string;
  source_doc_id: string;
  source_title: string;
  source_filename: string;
  property: string;
  is_list: boolean;
}

export interface DocumentRecord {
  model: string;
  filename: string;
  path: string;
  format: string;
  id: string;
  title: string;
  expected_filename: string;
  data: Record<string, any>;
  issues: ValidationIssue[];
  referenced_by: IncomingReference[];
}

export interface OrphanedImage {
  model: string;
  filename: string;
  relative_path: string;
  absolute_path: string;
  size_bytes: number;
}

export interface TableInfo {
  name: string;
  format: "json" | "yaml" | "md" | string;
  schema_path: string;
  schema: Record<string, any>;
  documents: DocumentRecord[];
  error_count: number;
  orphaned_images: OrphanedImage[];
}

export interface ProjectSnapshot {
  root_path: string;
  config: ProjectConfig;
  tables: TableInfo[];
  issues: ValidationIssue[];
  orphaned_images: OrphanedImage[];
}

export type PropertyMigrationOp =
  | { op: "rename_property"; from: string; to: string }
  | { op: "delete_property"; name: string };

export interface SaveDocResult {
  saved_filename: string;
  snapshot: ProjectSnapshot;
}

export type AppMode = "data" | "schema" | "graph";

