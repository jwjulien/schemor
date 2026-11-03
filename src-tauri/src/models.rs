use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SharedPropertyDef {
    pub default_on_new_tables: bool,
    pub schema: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectConfig {
    pub name: String,
    pub schema_version: u32,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub shared_properties: BTreeMap<String, SharedPropertyDef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserSettings {
    pub author: String,
    pub recent_projects: Vec<String>,
    pub theme: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum ViolationCategory {
    Schema,
    Reference,
    ExternalFileDrift,
    DuplicateId,
    SlugMismatch,
    UnsortedKeys,
    ParseError,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationIssue {
    pub id: String,
    pub model: String,
    pub filename: String,
    pub doc_id: Option<String>,
    pub doc_title: Option<String>,
    pub property: Option<String>,
    pub category: ViolationCategory,
    pub message: String,
    pub target_model: Option<String>,
    pub dangling_uuid: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IncomingReference {
    pub source_model: String,
    pub source_doc_id: String,
    pub source_title: String,
    pub source_filename: String,
    pub property: String,
    pub is_list: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentRecord {
    pub model: String,
    pub filename: String,
    pub path: String,
    pub format: String,
    pub id: String,
    pub title: String,
    pub expected_filename: String,
    pub data: Value,
    pub issues: Vec<ValidationIssue>,
    pub referenced_by: Vec<IncomingReference>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrphanedImage {
    pub model: String,
    pub filename: String,
    pub relative_path: String,
    pub absolute_path: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableInfo {
    pub name: String,
    pub format: String,
    pub schema_path: String,
    pub schema: Value,
    pub documents: Vec<DocumentRecord>,
    pub error_count: usize,
    pub orphaned_images: Vec<OrphanedImage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectSnapshot {
    pub root_path: String,
    pub config: ProjectConfig,
    pub tables: Vec<TableInfo>,
    pub issues: Vec<ValidationIssue>,
    pub orphaned_images: Vec<OrphanedImage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum PropertyMigrationOp {
    RenameProperty { from: String, to: String },
    DeleteProperty { name: String },
}

