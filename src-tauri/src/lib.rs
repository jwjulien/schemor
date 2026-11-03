pub mod migration;
pub mod models;
pub mod storage;
pub mod validation;
pub mod watcher;

use migration::{
    batch_set_property, create_table, delete_document, delete_table, rename_table,
    resolve_dangling_reference, save_document, save_table_schema,
    update_project_config_and_sync_shared,
};
use models::{ProjectConfig, ProjectSnapshot, PropertyMigrationOp, UserSettings};
use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use storage::{load_user_settings, save_model_image_bytes, save_user_settings};
use tauri::{AppHandle, State};
use validation::{adopt_and_normalize_all, adopt_and_normalize_document, scan_project};
use watcher::ProjectWatcherState;

#[tauri::command]
fn get_user_settings() -> UserSettings {
    load_user_settings()
}

#[tauri::command]
fn update_user_settings(settings: UserSettings) -> Result<UserSettings, String> {
    save_user_settings(&settings)?;
    Ok(settings)
}

#[tauri::command]
fn open_project(
    app: AppHandle,
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
) -> Result<ProjectSnapshot, String> {
    let root = PathBuf::from(&path);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to access project directory '{}': {}", path, e))?;

    let snapshot = scan_project(&root)?;
    let _ = watcher_state.watch_directory(app, root);

    // Record in recent projects
    let mut user_settings = load_user_settings();
    user_settings.recent_projects.retain(|p| p != &path);
    user_settings.recent_projects.insert(0, path);
    user_settings.recent_projects.truncate(10);
    let _ = save_user_settings(&user_settings);

    Ok(snapshot)
}

#[tauri::command]
fn reload_project(path: String) -> Result<ProjectSnapshot, String> {
    scan_project(&PathBuf::from(path))
}

#[tauri::command]
fn save_project_settings(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    config: ProjectConfig,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    update_project_config_and_sync_shared(&root, &config)?;
    scan_project(&root)
}

#[tauri::command]
fn create_new_table(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model_name: String,
    format: String,
    shared_props: Vec<String>,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    create_table(&root, &model_name, &format, &shared_props)?;
    scan_project(&root)
}

#[tauri::command]
fn save_schema_with_migrations(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    schema: Value,
    migrations: Vec<PropertyMigrationOp>,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    save_table_schema(&root, &model, schema, &migrations)?;
    scan_project(&root)
}

#[tauri::command]
fn rename_existing_table(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    old_model: String,
    new_model: String,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    rename_table(&root, &old_model, &new_model)?;
    scan_project(&root)
}

#[tauri::command]
fn delete_existing_table(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    force: bool,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    delete_table(&root, &model, force)?;
    scan_project(&root)
}

#[derive(serde::Serialize)]
pub struct SaveDocResult {
    pub saved_filename: String,
    pub snapshot: ProjectSnapshot,
}

#[tauri::command]
fn save_document_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    original_filename: Option<String>,
    data: Value,
    author: String,
) -> Result<SaveDocResult, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    let saved_filename = save_document(
        &root,
        &model,
        original_filename.as_deref(),
        data,
        &author,
    )?;
    let snapshot = scan_project(&root)?;
    Ok(SaveDocResult {
        saved_filename,
        snapshot,
    })
}

#[tauri::command]
fn delete_document_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    filename: String,
    mode: Option<String>,
    author: String,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    delete_document(&root, &model, &filename, mode.as_deref(), &author)?;
    scan_project(&root)
}

#[tauri::command]
fn adopt_document_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    filename: String,
    author: String,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    adopt_and_normalize_document(&root, &model, &filename, &author)?;
    scan_project(&root)
}

#[tauri::command]
fn adopt_all_documents_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    author: String,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    adopt_and_normalize_all(&root, &author)?;
    scan_project(&root)
}

#[tauri::command]
fn batch_update_property_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    filenames: Vec<String>,
    property: String,
    value: Value,
    author: String,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    batch_set_property(&root, &model, &filenames, &property, &value, &author)?;
    scan_project(&root)
}

#[tauri::command]
fn resolve_dangling_ref_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    filename: String,
    property: String,
    target_uuid: String,
    replacement_uuid: Option<String>,
    author: String,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    resolve_dangling_reference(
        &root,
        &model,
        &filename,
        &property,
        &target_uuid,
        replacement_uuid.as_deref(),
        &author,
    )?;
    scan_project(&root)
}

#[tauri::command]
fn upload_model_image_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    model: String,
    suggested_name: String,
    extension: String,
    base64_data: String,
) -> Result<String, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    save_model_image_bytes(&root, &model, &suggested_name, &extension, &base64_data)
}

#[tauri::command]
fn delete_orphaned_images_cmd(
    watcher_state: State<'_, ProjectWatcherState>,
    path: String,
    absolute_paths: Vec<String>,
) -> Result<ProjectSnapshot, String> {
    watcher_state.suppress_self_writes();
    let root = PathBuf::from(path);
    for img_path in absolute_paths {
        let p = PathBuf::from(img_path);
        if p.exists() && p.starts_with(&root) {
            let _ = fs::remove_file(p);
        }
    }
    scan_project(&root)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(ProjectWatcherState::default())
        .invoke_handler(tauri::generate_handler![
            get_user_settings,
            update_user_settings,
            open_project,
            reload_project,
            save_project_settings,
            create_new_table,
            save_schema_with_migrations,
            rename_existing_table,
            delete_existing_table,
            save_document_cmd,
            delete_document_cmd,
            adopt_document_cmd,
            adopt_all_documents_cmd,
            batch_update_property_cmd,
            resolve_dangling_ref_cmd,
            upload_model_image_cmd,
            delete_orphaned_images_cmd
        ])
        .run(tauri::generate_context!())
        .expect("error while running Schemor Tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{SharedPropertyDef, ViolationCategory};
    use crate::storage::{are_keys_sorted, read_document_file, slugify_title};
    use serde_json::json;
    use std::collections::BTreeMap;
    use std::path::Path;
    use tempfile::tempdir;

    #[test]
    fn test_dogfood_docs_directory_is_100_percent_valid() {
        let docs_path = Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .join("docs");
        let snapshot = scan_project(&docs_path).expect("Failed to scan docs/ directory");

        assert_eq!(snapshot.tables.len(), 5, "Expected 5 tables in docs/");
        assert!(
            snapshot.issues.is_empty(),
            "Expected 0 validation issues in docs/, but found: {:#?}",
            snapshot.issues
        );

        // Verify cross-table incoming references (`referenced_by`) are populated on features
        let features_table = snapshot
            .tables
            .iter()
            .find(|t| t.name == "features")
            .unwrap();
        let schema_editor_doc = features_table
            .documents
            .iter()
            .find(|d| d.filename == "schema-editor.md")
            .unwrap();
        assert!(
            !schema_editor_doc.referenced_by.is_empty(),
            "Expected schema-editor.md to be referenced by requirements, components, views, and decisions"
        );
    }

    #[test]
    fn test_serialization_alphabetical_key_sorting_and_unsorted_detection() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        create_table(root, "notes", "md", &[]).unwrap();
        let schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "zeta": { "type": "string", "default": "z" },
                "alpha": { "type": "string", "default": "a" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["alpha", "zeta", "body"]
        });
        save_table_schema(root, "notes", schema, &[]).unwrap();

        let fname = save_document(
            root,
            "notes",
            None,
            json!({
                "title": "Sorting Check",
                "zeta": "last",
                "alpha": "first",
                "body": "# Markdown Body"
            }),
            "jared",
        )
        .unwrap();

        let (parsed, sorted) = read_document_file(&root.join("notes").join(&fname)).unwrap();
        assert!(sorted, "Serialized file must have alphabetically sorted keys");
        assert!(are_keys_sorted(&parsed));

        // Hand-write an unsorted frontmatter file on disk and verify UnsortedKeys is flagged
        let unsorted_raw = "---\ntitle: Unsorted Doc\nzeta: 1\nalpha: 2\nid: 550e8400-e29b-41d4-a716-446655440000\ncreated_on: \"2026-11-01T00:00:00Z\"\ncreated_by: jared\nmodified_on: \"2026-11-01T00:00:00Z\"\nmodified_by: jared\n---\n\nBody text\n";
        fs::write(root.join("notes").join("unsorted-doc.md"), unsorted_raw).unwrap();

        let snap = scan_project(root).unwrap();
        assert!(snap
            .issues
            .iter()
            .any(|i| i.filename == "unsorted-doc.md"
                && i.category == ViolationCategory::UnsortedKeys));
    }

    #[test]
    fn test_title_slug_uniqueness_and_atomic_file_rename() {
        assert_eq!(slugify_title("  Hello, World! 2026  "), "hello-world-2026");
        assert_eq!(slugify_title("$$$"), "untitled");

        let dir = tempdir().unwrap();
        let root = dir.path();
        create_table(root, "lists", "json", &[]).unwrap();

        let f1 = save_document(
            root,
            "lists",
            None,
            json!({ "title": "My First List" }),
            "jared",
        )
        .unwrap();
        assert_eq!(f1, "my-first-list.json");

        // Attempting to create a second document with the same slug must fail
        let dup_res = save_document(
            root,
            "lists",
            None,
            json!({ "title": "my-first-list!!" }),
            "jared",
        );
        assert!(dup_res.is_err());
        assert!(dup_res.unwrap_err().contains("already exists"));

        // Renaming the existing document's title renames the file and preserves its UUID `id`
        let snap1 = scan_project(root).unwrap();
        let orig_doc = &snap1.tables[0].documents[0];
        let orig_id = orig_doc.id.clone();
        let mut updated = orig_doc.data.clone();
        updated["title"] = json!("Renamed List");

        let f2 = save_document(root, "lists", Some(&f1), updated, "jared").unwrap();
        assert_eq!(f2, "renamed-list.json");
        assert!(!root.join("lists").join(&f1).exists());
        assert!(root.join("lists").join(&f2).exists());

        let snap2 = scan_project(root).unwrap();
        assert_eq!(snap2.tables[0].documents[0].id, orig_id);
    }

    #[test]
    fn test_schema_migrations_rename_delete_and_required_defaults() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        create_table(root, "tasks", "yaml", &[]).unwrap();
        let initial_schema = json!({
            "x-schemor-format": "yaml",
            "properties": {
                "old_field": { "type": "string" },
                "obsolete_field": { "type": "string" }
            },
            "required": ["old_field"]
        });
        save_table_schema(root, "tasks", initial_schema, &[]).unwrap();

        let fname = save_document(
            root,
            "tasks",
            None,
            json!({
                "title": "Task One",
                "old_field": "preserved_value",
                "obsolete_field": "to_be_deleted"
            }),
            "jared",
        )
        .unwrap();

        // 1. Rename `old_field` -> `new_field`, delete `obsolete_field`, and add required `priority` WITH default `"high"`
        let schema_v2 = json!({
            "x-schemor-format": "yaml",
            "properties": {
                "new_field": { "type": "string" },
                "priority": { "type": "string", "enum": ["high", "low"], "default": "high" }
            },
            "required": ["new_field", "priority"]
        });
        save_table_schema(
            root,
            "tasks",
            schema_v2,
            &[
                PropertyMigrationOp::RenameProperty {
                    from: "old_field".to_string(),
                    to: "new_field".to_string(),
                },
                PropertyMigrationOp::DeleteProperty {
                    name: "obsolete_field".to_string(),
                },
            ],
        )
        .unwrap();

        let snap_v2 = scan_project(root).unwrap();
        assert!(snap_v2.issues.is_empty());
        let doc_v2 = &snap_v2.tables[0].documents[0];
        assert_eq!(doc_v2.data.get("new_field"), Some(&json!("preserved_value")));
        assert!(doc_v2.data.get("old_field").is_none());
        assert!(doc_v2.data.get("obsolete_field").is_none());
        assert_eq!(doc_v2.data.get("priority"), Some(&json!("high")));

        // 2. Add a required property `owner` WITHOUT a default -> document must be flagged as Invalid
        let schema_v3 = json!({
            "x-schemor-format": "yaml",
            "properties": {
                "new_field": { "type": "string" },
                "priority": { "type": "string", "enum": ["high", "low"], "default": "high" },
                "owner": { "type": "string" }
            },
            "required": ["new_field", "priority", "owner"]
        });
        save_table_schema(root, "tasks", schema_v3, &[]).unwrap();

        let snap_v3 = scan_project(root).unwrap();
        assert_eq!(snap_v3.issues.len(), 1);
        assert_eq!(snap_v3.issues[0].property.as_deref(), Some("owner"));
        assert_eq!(snap_v3.issues[0].category, ViolationCategory::Schema);

        // 3. Batch update `owner` across documents -> resolves validation issue
        batch_set_property(
            root,
            "tasks",
            &[fname],
            "owner",
            &json!("jared"),
            "jared",
        )
        .unwrap();

        let snap_v4 = scan_project(root).unwrap();
        assert!(snap_v4.issues.is_empty());
    }

    #[test]
    fn test_table_format_conversion_json_md_yaml_roundtrip() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        create_table(root, "articles", "json", &[]).unwrap();
        save_document(
            root,
            "articles",
            None,
            json!({ "title": "Architecture Guide" }),
            "jared",
        )
        .unwrap();
        assert!(root.join("articles").join("architecture-guide.json").exists());

        // Convert json -> md
        save_table_schema(
            root,
            "articles",
            json!({ "x-schemor-format": "md", "properties": {}, "required": [] }),
            &[],
        )
        .unwrap();
        assert!(root.join("articles").join("architecture-guide.md").exists());
        assert!(!root.join("articles").join("architecture-guide.json").exists());

        // Convert md -> yaml
        save_table_schema(
            root,
            "articles",
            json!({ "x-schemor-format": "yaml", "properties": {}, "required": [] }),
            &[],
        )
        .unwrap();
        assert!(root.join("articles").join("architecture-guide.yaml").exists());
        assert!(!root.join("articles").join("architecture-guide.md").exists());
    }

    #[test]
    fn test_table_rename_ref_propagation_and_delete_guard() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        create_table(root, "lists", "json", &[]).unwrap();
        create_table(root, "items", "json", &[]).unwrap();
        save_table_schema(
            root,
            "items",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "list_id": { "type": "string", "format": "uuid", "x-schemor-ref": "lists" }
                },
                "required": []
            }),
            &[],
        )
        .unwrap();

        // Rename `lists` -> `boards` and verify `items.schema.json` updates `x-schemor-ref` to `"boards"`
        rename_table(root, "lists", "boards").unwrap();
        let snap = scan_project(root).unwrap();
        let items_tbl = snap.tables.iter().find(|t| t.name == "items").unwrap();
        assert_eq!(
            items_tbl.schema["properties"]["list_id"]["x-schemor-ref"],
            json!("boards")
        );

        // Deleting `boards` without force must be blocked because `items` references it
        assert!(delete_table(root, "boards", false).is_err());

        // Force deleting `boards` removes `list_id` from `items.schema.json` and deletes `boards/`
        delete_table(root, "boards", true).unwrap();
        let snap_after = scan_project(root).unwrap();
        assert_eq!(snap_after.tables.len(), 1);
    }

    #[test]
    fn test_referential_integrity_delete_block_strip_cascade_and_dangling_resolver() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        create_table(root, "lists", "json", &[]).unwrap();
        create_table(root, "items", "json", &[]).unwrap();
        save_table_schema(
            root,
            "items",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "list_ids": {
                        "type": "array",
                        "items": { "type": "string", "format": "uuid" },
                        "uniqueItems": true,
                        "x-schemor-ref": "lists"
                    }
                },
                "required": []
            }),
            &[],
        )
        .unwrap();

        let l1_file = save_document(root, "lists", None, json!({ "title": "List A" }), "jared").unwrap();
        let l2_file = save_document(root, "lists", None, json!({ "title": "List B" }), "jared").unwrap();
        let snap1 = scan_project(root).unwrap();
        let list_tbl = snap1.tables.iter().find(|t| t.name == "lists").unwrap();
        let l1_id = list_tbl.documents.iter().find(|d| d.filename == l1_file).unwrap().id.clone();
        let l2_id = list_tbl.documents.iter().find(|d| d.filename == l2_file).unwrap().id.clone();

        let item_file = save_document(
            root,
            "items",
            None,
            json!({
                "title": "Item 1",
                "list_ids": [l1_id, l2_id]
            }),
            "jared",
        )
        .unwrap();

        // 1. Default delete (`mode: None`) blocks deletion of `List A`
        assert!(delete_document(root, "lists", &l1_file, None, "jared").is_err());

        // 2. Delete with `mode: Some("strip")` strips `l1_id` from `Item 1` and deletes `List A`
        delete_document(root, "lists", &l1_file, Some("strip"), "jared").unwrap();
        let snap2 = scan_project(root).unwrap();
        assert!(snap2.issues.is_empty());
        let item_doc = &snap2.tables.iter().find(|t| t.name == "items").unwrap().documents[0];
        assert_eq!(item_doc.data["list_ids"], json!([l2_id]));

        // 3. Delete `List B` with `mode: Some("cascade")` -> also deletes `Item 1`
        delete_document(root, "lists", &l2_file, Some("cascade"), "jared").unwrap();
        let snap3 = scan_project(root).unwrap();
        let items_after = &snap3.tables.iter().find(|t| t.name == "items").unwrap().documents;
        assert!(items_after.is_empty(), "Expected Item 1 to be cascade-deleted");
        let _ = item_file;
    }

    #[test]
    fn test_external_file_adoption_duplicate_id_healing_and_shared_properties() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        // Configure shared properties in `schemor.json`
        let mut shared = BTreeMap::new();
        shared.insert(
            "status".to_string(),
            SharedPropertyDef {
                default_on_new_tables: true,
                schema: json!({
                    "type": "string",
                    "enum": ["draft", "published"],
                    "default": "draft"
                }),
            },
        );
        let cfg = ProjectConfig {
            name: "Test Project".to_string(),
            schema_version: 1,
            shared_properties: shared,
        };
        update_project_config_and_sync_shared(root, &cfg).unwrap();

        // Create table with shared property `status`
        create_table(root, "posts", "md", &["status".to_string()]).unwrap();

        // Drop an external raw Markdown file without frontmatter
        fs::write(
            root.join("posts").join("Raw External Idea.md"),
            "# External Idea\nWritten by an AI tool without frontmatter.",
        )
        .unwrap();

        let snap_before = scan_project(root).unwrap();
        assert!(
            !snap_before.issues.is_empty(),
            "Expected raw external file to have drift issues before adoption"
        );

        // Adopt & normalize all files
        let normalized_count = adopt_and_normalize_all(root, "jared").unwrap();
        assert_eq!(normalized_count, 1);

        let snap_after = scan_project(root).unwrap();
        assert!(
            snap_after.issues.is_empty(),
            "Expected 0 issues after Adopt & Normalize All, found: {:#?}",
            snap_after.issues
        );
        assert!(root.join("posts").join("raw-external-idea.md").exists());

        // Copy-paste the file on disk to simulate a duplicate UUID collision
        fs::copy(
            root.join("posts").join("raw-external-idea.md"),
            root.join("posts").join("copied-idea.md"),
        )
        .unwrap();
        let snap_dup = scan_project(root).unwrap();
        assert!(snap_dup
            .issues
            .iter()
            .any(|i| i.category == ViolationCategory::DuplicateId));

        // Healing the copied file assigns a fresh UUIDv4
        adopt_and_normalize_document(root, "posts", "copied-idea.md", "jared").unwrap();
        let snap_healed = scan_project(root).unwrap();
        assert!(
            !snap_healed
                .issues
                .iter()
                .any(|i| i.category == ViolationCategory::DuplicateId),
            "Duplicate ID should be resolved after adoption"
        );
    }

    #[test]
    fn test_image_upload_collision_safety_and_orphan_detection() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        create_table(root, "guides", "md", &[]).unwrap();

        // 1x1 transparent PNG in base64
        let tiny_png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        let rel1 = save_model_image_bytes(root, "guides", "Architecture Diagram", "png", tiny_png).unwrap();
        let rel2 = save_model_image_bytes(root, "guides", "Architecture Diagram", "png", tiny_png).unwrap();

        assert_eq!(rel1, "images/architecture-diagram.png");
        assert_eq!(rel2, "images/architecture-diagram-2.png");

        // Reference only `rel1` in a guide document; `rel2` should be detected as an orphaned image
        save_document(
            root,
            "guides",
            None,
            json!({
                "title": "System Guide",
                "body": format!("Here is the diagram:\n![arch]({})", rel1)
            }),
            "jared",
        )
        .unwrap();

        let snap = scan_project(root).unwrap();
        assert_eq!(snap.orphaned_images.len(), 1);
        assert_eq!(
            snap.orphaned_images[0].relative_path,
            "images/architecture-diagram-2.png"
        );
    }
}

