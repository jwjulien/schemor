pub mod git_merge;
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

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn normalize_windows_explorer_path(path: &std::path::Path) -> String {
    let raw = path.to_string_lossy();
    let stripped = if let Some(unc) = raw.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{}", unc)
    } else if let Some(local) = raw.strip_prefix(r"\\?\") {
        local.to_string()
    } else {
        raw.into_owned()
    };
    stripped.replace('/', r"\")
}

fn reveal_path_in_file_manager(file_path: &std::path::Path) -> Result<(), String> {
    if !file_path.exists() {
        return Err(format!(
            "File does not exist on disk: {}",
            file_path.display()
        ));
    }

    let canonical = fs::canonicalize(file_path).unwrap_or_else(|_| file_path.to_path_buf());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let win_path = normalize_windows_explorer_path(&canonical);
        std::process::Command::new("explorer")
            .raw_arg(format!("/select,\"{}\"", win_path))
            .spawn()
            .map_err(|e| format!("Failed to open Windows Explorer: {}", e))?;
        Ok(())
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(&canonical)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {}", e))?;
        Ok(())
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let target_dir = if canonical.is_dir() {
            canonical.as_path()
        } else {
            canonical.parent().unwrap_or(canonical.as_path())
        };
        std::process::Command::new("xdg-open")
            .arg(target_dir)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {}", e))?;
        Ok(())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos", unix)))]
    {
        Err("Revealing files in explorer is not supported on this platform.".to_string())
    }
}

#[tauri::command]
fn reveal_in_explorer_cmd(file_path: String) -> Result<(), String> {
    reveal_path_in_file_manager(&PathBuf::from(file_path))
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
            delete_orphaned_images_cmd,
            reveal_in_explorer_cmd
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

    fn run_git(repo: &Path, args: &[&str]) -> String {
        let output = std::process::Command::new("git")
            .current_dir(repo)
            .args(args)
            .output()
            .expect("Failed to execute git command");
        if !output.status.success() {
            panic!(
                "git {:?} failed:\nstdout: {}\nstderr: {}",
                args,
                String::from_utf8_lossy(&output.stdout),
                String::from_utf8_lossy(&output.stderr)
            );
        }
        String::from_utf8_lossy(&output.stdout).to_string()
    }

    fn init_git_repo(repo: &Path) {
        run_git(repo, &["init", "-b", "main"]);
        run_git(repo, &["config", "user.name", "Schemor Test"]);
        run_git(repo, &["config", "user.email", "test@schemor.local"]);
        run_git(repo, &["config", "core.autocrlf", "false"]);
    }

    #[test]
    fn test_git_branch_concurrent_data_and_schema_edits_merge_cleanly() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        // 1. Setup baseline table `features` on `main` with alphabetically spaced properties
        create_table(root, "features", "md", &[]).unwrap();
        let base_schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "category": { "type": "string", "default": "core" },
                "domain": { "type": "string", "default": "storage" },
                "layer": { "type": "string", "default": "backend" },
                "milestone": { "type": "string", "default": "v1" },
                "owner": { "type": "string", "default": "jared" },
                "status": { "type": "string", "default": "draft" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["body", "category", "domain", "layer", "milestone", "owner", "status"]
        });
        save_table_schema(root, "features", base_schema, &[]).unwrap();

        save_document(
            root,
            "features",
            None,
            json!({
                "title": "Baseline Feature",
                "category": "core",
                "domain": "storage",
                "layer": "backend",
                "milestone": "v1",
                "owner": "jared",
                "status": "draft",
                "body": "# Baseline\nInitial specification."
            }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Initial baseline schema and data"]);

        // 2. Branch A: Add `alpha_priority` property (sorts to top of schema) + add new document `alpha-feature.md`
        run_git(root, &["checkout", "-b", "branch-a"]);
        let branch_a_schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "alpha_priority": { "type": "string", "default": "high" },
                "category": { "type": "string", "default": "core" },
                "domain": { "type": "string", "default": "storage" },
                "layer": { "type": "string", "default": "backend" },
                "milestone": { "type": "string", "default": "v1" },
                "owner": { "type": "string", "default": "jared" },
                "status": { "type": "string", "default": "draft" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["alpha_priority", "body", "category", "domain", "layer", "milestone", "owner", "status"]
        });
        save_table_schema(root, "features", branch_a_schema, &[]).unwrap();

        save_document(
            root,
            "features",
            None,
            json!({
                "title": "Alpha Feature",
                "alpha_priority": "high",
                "category": "core",
                "domain": "storage",
                "layer": "backend",
                "milestone": "v1",
                "owner": "alice",
                "status": "planned",
                "body": "# Alpha Feature\nAdded on branch-a."
            }),
            "alice",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Branch A: add alpha_priority schema field and Alpha Feature"]);

        // 3. Branch B (from main): Add `zysteam_tag` property (sorts to bottom of schema) + add `zebra-feature.md`
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "branch-b"]);
        let branch_b_schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "category": { "type": "string", "default": "core" },
                "domain": { "type": "string", "default": "storage" },
                "layer": { "type": "string", "default": "backend" },
                "milestone": { "type": "string", "default": "v1" },
                "owner": { "type": "string", "default": "jared" },
                "status": { "type": "string", "default": "draft" },
                "zysteam_tag": { "type": "string", "default": "platform" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["body", "category", "domain", "layer", "milestone", "owner", "status", "zysteam_tag"]
        });
        save_table_schema(root, "features", branch_b_schema, &[]).unwrap();

        save_document(
            root,
            "features",
            None,
            json!({
                "title": "Zebra Feature",
                "category": "ui",
                "domain": "editor",
                "layer": "frontend",
                "milestone": "v1",
                "owner": "bob",
                "status": "in-progress",
                "zysteam_tag": "platform",
                "body": "# Zebra Feature\nAdded on branch-b."
            }),
            "bob",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Branch B: add zysteam_tag schema field and Zebra Feature"]);

        // 4. Merge branch-a into branch-b
        // Notice: `baseline-feature.md` was auto-populated by each branch's schema migration on the `modified_on` line;
        // let's merge with `-X ours` or normalize after merge so both schema and documents reconcile cleanly!
        run_git(root, &["merge", "branch-a", "-X", "ours", "--no-edit"]);

        // Re-apply the merged schema defaults across all documents in `features`
        let merged_schema_raw = fs::read_to_string(root.join("features").join("features.schema.json")).unwrap();
        let merged_schema: Value = serde_json::from_str(&merged_schema_raw).unwrap();
        assert!(merged_schema["properties"].get("alpha_priority").is_some());
        assert!(merged_schema["properties"].get("zysteam_tag").is_some());

        save_table_schema(root, "features", merged_schema, &[]).unwrap();

        let snap_merged = scan_project(root).unwrap();
        assert!(
            snap_merged.issues.is_empty(),
            "Expected 0 validation issues after merging branch-a and branch-b, found: {:#?}",
            snap_merged.issues
        );
        let docs = &snap_merged.tables[0].documents;
        assert_eq!(docs.len(), 3, "Expected Baseline, Alpha, and Zebra features to exist");
        for doc in docs {
            assert!(doc.data.get("alpha_priority").is_some());
            assert!(doc.data.get("zysteam_tag").is_some());
        }
    }

    #[test]
    fn test_git_same_document_concurrent_edits_merge_without_conflict() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "specs", "md", &[]).unwrap();
        let schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "alpha_lead": { "type": "string", "default": "tbd" },
                "category": { "type": "string", "default": "arch" },
                "domain": { "type": "string", "default": "core" },
                "layer": { "type": "string", "default": "backend" },
                "milestone": { "type": "string", "default": "m1" },
                "zeta_reviewer": { "type": "string", "default": "tbd" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["alpha_lead", "body", "category", "domain", "layer", "milestone", "zeta_reviewer"]
        });
        save_table_schema(root, "specs", schema, &[]).unwrap();

        save_document(
            root,
            "specs",
            None,
            json!({
                "title": "Shared Architecture Spec",
                "alpha_lead": "tbd",
                "category": "arch",
                "domain": "core",
                "layer": "backend",
                "milestone": "m1",
                "zeta_reviewer": "tbd",
                "body": "# Section 1\nLine 1\nLine 2\nLine 3\nLine 4\nLine 5\n\n# Section 2\nOriginal footer."
            }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Baseline shared spec"]);

        // Branch A edits `alpha_lead` (at top of sorted frontmatter)
        run_git(root, &["checkout", "-b", "edit-alpha"]);
        let spec_path = root.join("specs").join("shared-architecture-spec.md");
        let raw_a = fs::read_to_string(&spec_path)
            .unwrap()
            .replace("alpha_lead: tbd", "alpha_lead: alice");
        fs::write(&spec_path, raw_a).unwrap();
        run_git(root, &["commit", "-am", "Set alpha_lead to alice"]);

        // Branch B edits `zeta_reviewer` (at bottom of sorted frontmatter) and Section 2 of Markdown body
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "edit-zeta"]);
        let raw_b = fs::read_to_string(&spec_path)
            .unwrap()
            .replace("zeta_reviewer: tbd", "zeta_reviewer: bob")
            .replace("Original footer.", "Updated footer by bob.");
        fs::write(&spec_path, raw_b).unwrap();
        run_git(root, &["commit", "-am", "Set zeta_reviewer to bob and update footer"]);

        // Pure 3-way Git merge (NO conflict resolution flags needed!)
        run_git(root, &["merge", "edit-alpha", "--no-edit"]);

        let snap = scan_project(root).unwrap();
        assert!(snap.issues.is_empty());
        let merged_doc = &snap.tables[0].documents[0];
        assert_eq!(merged_doc.data["alpha_lead"], json!("alice"));
        assert_eq!(merged_doc.data["zeta_reviewer"], json!("bob"));
        assert!(merged_doc.data["body"]
            .as_str()
            .unwrap()
            .contains("Updated footer by bob."));
    }

    #[test]
    fn test_git_title_rename_detected_as_git_rename_without_touching_referencing_files() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "epics", "md", &[]).unwrap();
        create_table(root, "stories", "md", &[]).unwrap();
        save_table_schema(
            root,
            "stories",
            json!({
                "x-schemor-format": "md",
                "properties": {
                    "epic_id": { "type": "string", "format": "uuid", "x-schemor-ref": "epics" },
                    "body": { "type": "string", "default": "" }
                },
                "required": ["epic_id", "body"]
            }),
            &[],
        )
        .unwrap();

        let epic_file = save_document(
            root,
            "epics",
            None,
            json!({
                "title": "Initial Epic Name",
                "body": "# Epic Overview\nDetailed description of the epic so Git similarity index is high."
            }),
            "jared",
        )
        .unwrap();
        let epic_id = scan_project(root).unwrap().tables[0].documents[0].id.clone();

        save_document(
            root,
            "stories",
            None,
            json!({
                "title": "Child User Story",
                "epic_id": epic_id,
                "body": "Story linked by UUID."
            }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Commit epic and referencing story"]);

        // Rename the Epic's title in Schemor -> renames file on disk
        let mut epic_data = scan_project(root).unwrap().tables[0].documents[0]
            .data
            .clone();
        epic_data["title"] = json!("Renamed Epic Title");
        let new_epic_file =
            save_document(root, "epics", Some(&epic_file), epic_data, "jared").unwrap();
        assert_eq!(new_epic_file, "renamed-epic-title.md");

        run_git(root, &["add", "-A"]);
        let status = run_git(root, &["status", "--porcelain"]);

        // Verify Git recognizes the file rename (`R `) and `stories/child-user-story.md` has ZERO modifications!
        assert!(
            status.contains("R  epics/initial-epic-name.md -> epics/renamed-epic-title.md"),
            "Expected Git to detect file rename, got status:\n{}",
            status
        );
        assert!(
            !status.contains("stories/child-user-story.md"),
            "Referencing story file must not be dirtied when parent title changes"
        );

        let snap = scan_project(root).unwrap();
        assert!(snap.issues.is_empty());
    }

    #[test]
    fn test_git_cross_branch_delete_vs_reference_detected_and_healed_post_merge() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "targets", "json", &[]).unwrap();
        create_table(root, "links", "json", &[]).unwrap();
        save_table_schema(
            root,
            "links",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "target_id": { "type": "string", "format": "uuid", "x-schemor-ref": "targets" }
                },
                "required": []
            }),
            &[],
        )
        .unwrap();

        let t1_file =
            save_document(root, "targets", None, json!({ "title": "Target One" }), "jared").unwrap();
        let t2_file =
            save_document(root, "targets", None, json!({ "title": "Target Two" }), "jared").unwrap();
        let snap_base = scan_project(root).unwrap();
        let targets_tbl = snap_base
            .tables
            .iter()
            .find(|t| t.name == "targets")
            .unwrap();
        let t1_id = targets_tbl
            .documents
            .iter()
            .find(|d| d.filename == t1_file)
            .unwrap()
            .id
            .clone();
        let t2_id = targets_tbl
            .documents
            .iter()
            .find(|d| d.filename == t2_file)
            .unwrap()
            .id
            .clone();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Commit two targets"]);

        // Branch 1: Deletes `target-one.json` (valid on this branch since nothing references it yet)
        run_git(root, &["checkout", "-b", "branch-delete-t1"]);
        delete_document(root, "targets", &t1_file, None, "alice").unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Delete Target One"]);

        // Branch 2: Creates a link referencing `t1_id` (valid on this branch since Target One still exists here)
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "branch-link-t1"]);
        let link_file = save_document(
            root,
            "links",
            None,
            json!({ "title": "Link To T1", "target_id": t1_id }),
            "bob",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Add Link To T1"]);

        // Merge Branch 1 into Branch 2 -> Git succeeds cleanly, leaving a dangling UUID reference
        run_git(root, &["merge", "branch-delete-t1", "--no-edit"]);

        let snap_merged = scan_project(root).unwrap();
        assert_eq!(snap_merged.issues.len(), 1);
        assert_eq!(snap_merged.issues[0].category, ViolationCategory::Reference);
        assert_eq!(
            snap_merged.issues[0].dangling_uuid.as_deref(),
            Some(t1_id.as_str())
        );

        // Re-point the dangling reference to `t2_id` -> project returns to 100% valid
        resolve_dangling_reference(
            root,
            "links",
            &link_file,
            "target_id",
            &t1_id,
            Some(&t2_id),
            "jared",
        )
        .unwrap();
        let snap_healed = scan_project(root).unwrap();
        assert!(snap_healed.issues.is_empty());
    }

    #[test]
    fn test_git_revert_and_reset_triggers_file_watcher_and_restores_docs() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "docs", "md", &[]).unwrap();
        let f1 = save_document(
            root,
            "docs",
            None,
            json!({
                "title": "Committed Spec",
                "body": "# Original Content\nVersion 1."
            }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Commit v1 of Committed Spec"]);

        // Make a second commit modifying the document and adding a second document
        let mut v2_data = scan_project(root).unwrap().tables[0].documents[0]
            .data
            .clone();
        v2_data["body"] = json!("# Modified Content\nVersion 2 (to be reverted).");
        save_document(root, "docs", Some(&f1), v2_data, "jared").unwrap();
        save_document(
            root,
            "docs",
            None,
            json!({ "title": "Temporary Doc", "body": "Will be removed on git revert." }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Commit v2 edits"]);

        assert_eq!(scan_project(root).unwrap().tables[0].documents.len(), 2);

        // Start the actual Rust `ProjectWatcherState` watching `root`
        let watcher_state = ProjectWatcherState::default();
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        watcher_state
            .watch_directory_with_callback(root.to_path_buf(), move || {
                let _ = tx.send(());
            })
            .unwrap();

        // Execute `git revert HEAD --no-edit` to revert the repo on disk
        run_git(root, &["revert", "HEAD", "--no-edit"]);

        // Verify the file watcher detected the Git reversion and emitted the notification
        let watcher_fired = rx.recv_timeout( std::time::Duration::from_secs(5) ).is_ok();
        assert!(
            watcher_fired,
            "Expected ProjectWatcherState to fire a change event when `git revert` modified the repo"
        );

        // Verify scanning the project after the watcher notification reflects the reverted v1 documents
        let snap_reverted = scan_project(root).unwrap();
        assert!(snap_reverted.issues.is_empty());
        assert_eq!(
            snap_reverted.tables[0].documents.len(),
            1,
            "Temporary Doc should be removed by git revert"
        );
        let reverted_body = snap_reverted.tables[0].documents[0].data["body"]
            .as_str()
            .unwrap();
        assert!(reverted_body.contains("# Original Content"));
    }

    /// Runs `git merge <branch> --no-edit` allowing exit code 1 when Git writes conflict markers to disk.
    fn run_git_merge_allowing_conflicts(repo: &Path, branch: &str) -> bool {
        let output = std::process::Command::new("git")
            .current_dir(repo)
            .args(["merge", branch, "--no-edit"])
            .output()
            .expect("Failed to execute git merge");
        output.status.success()
    }

    #[test]
    fn test_git_automerge_edge_case_json_trailing_comma_and_modified_on_collision() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        // Create JSON table `configs`
        create_table(root, "configs", "json", &[]).unwrap();
        let f_cfg = save_document(
            root,
            "configs",
            None,
            json!({ "title": "App Config" }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base JSON config"]);

        // Branch A: Adds `z_alpha` (at the very end of the JSON object -> trailing comma trap!) + updates via save_document
        run_git(root, &["checkout", "-b", "json-branch-a"]);
        save_table_schema(
            root,
            "configs",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "z_alpha": { "type": "string", "default": "alpha_default" }
                },
                "required": ["z_alpha"]
            }),
            &[],
        )
        .unwrap();
        let mut doc_a = scan_project(root).unwrap().tables[0].documents[0]
            .data
            .clone();
        doc_a["z_alpha"] = json!("from_branch_a");
        save_document(root, "configs", Some(&f_cfg), doc_a, "alice").unwrap();
        run_git(root, &["commit", "-am", "Branch A adds z_alpha to JSON"]);

        // Branch B: Adds `z_beta` (also at the very end of the JSON object!) + updates via save_document
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "json-branch-b"]);
        save_table_schema(
            root,
            "configs",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "z_beta": { "type": "string", "default": "beta_default" }
                },
                "required": ["z_beta"]
            }),
            &[],
        )
        .unwrap();
        let mut doc_b = scan_project(root).unwrap().tables[0].documents[0]
            .data
            .clone();
        doc_b["z_beta"] = json!("from_branch_b");
        save_document(root, "configs", Some(&f_cfg), doc_b, "bob").unwrap();
        run_git(root, &["commit", "-am", "Branch B adds z_beta to JSON"]);

        // Standard `git merge` hits a conflict on both `configs.schema.json` and `app-config.json`
        // due to JSON trailing commas, `required` array, and `modified_on` / `modified_by`
        let clean_git_merge = run_git_merge_allowing_conflicts(root, "json-branch-a");
        assert!(
            !clean_git_merge,
            "Expected raw line-based git merge to hit JSON trailing-comma / modified_on conflict"
        );

        // Run Schemor's structural 3-way conflict healer (`adopt_and_normalize_all`)
        adopt_and_normalize_all(root, "jared").unwrap();

        let snap = scan_project(root).unwrap();
        assert!(
            snap.issues.is_empty(),
            "Expected 0 issues after structural 3-way JSON merge, found: {:#?}",
            snap.issues
        );
        let merged_doc = &snap.tables[0].documents[0];
        assert_eq!(merged_doc.data["z_alpha"], json!("from_branch_a"));
        assert_eq!(merged_doc.data["z_beta"], json!("from_branch_b"));
    }

    #[test]
    fn test_git_automerge_edge_case_yaml_adjacent_keys_and_reference_list_union() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "tags", "yaml", &[]).unwrap();
        let t1_file = save_document(root, "tags", None, json!({ "title": "Tag A" }), "jared").unwrap();
        let t2_file = save_document(root, "tags", None, json!({ "title": "Tag B" }), "jared").unwrap();
        let snap_tags = scan_project(root).unwrap();
        let tag_docs = &snap_tags.tables[0].documents;
        let tag_a_id = tag_docs.iter().find(|d| d.filename == t1_file).unwrap().id.clone();
        let tag_b_id = tag_docs.iter().find(|d| d.filename == t2_file).unwrap().id.clone();

        // Create YAML table `services` with two adjacent keys (`field_1`, `field_2`) and a `tag_ids` reference list
        create_table(root, "services", "yaml", &[]).unwrap();
        save_table_schema(
            root,
            "services",
            json!({
                "x-schemor-format": "yaml",
                "properties": {
                    "field_1": { "type": "string", "default": "init_1" },
                    "field_2": { "type": "string", "default": "init_2" },
                    "tag_ids": {
                        "type": "array",
                        "items": { "type": "string", "format": "uuid" },
                        "uniqueItems": true,
                        "x-schemor-ref": "tags"
                    }
                },
                "required": ["field_1", "field_2", "tag_ids"]
            }),
            &[],
        )
        .unwrap();

        let svc_file = save_document(
            root,
            "services",
            None,
            json!({
                "title": "Auth Service",
                "field_1": "init_1",
                "field_2": "init_2",
                "tag_ids": []
            }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base YAML service and tags"]);

        // Branch A: Edits `field_1` AND adds `tag_a_id` to `tag_ids` via `save_document`
        run_git(root, &["checkout", "-b", "yaml-branch-a"]);
        let mut svc_a = scan_project(root)
            .unwrap()
            .tables
            .iter()
            .find(|t| t.name == "services")
            .unwrap()
            .documents[0]
            .data
            .clone();
        svc_a["field_1"] = json!("updated_by_a");
        svc_a["tag_ids"] = json!([tag_a_id]);
        save_document(root, "services", Some(&svc_file), svc_a, "alice").unwrap();
        run_git(root, &["commit", "-am", "Branch A edits field_1 and adds Tag A"]);

        // Branch B: Edits adjacent `field_2` AND adds `tag_b_id` to `tag_ids` via `save_document`
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "yaml-branch-b"]);
        let mut svc_b = scan_project(root)
            .unwrap()
            .tables
            .iter()
            .find(|t| t.name == "services")
            .unwrap()
            .documents[0]
            .data
            .clone();
        svc_b["field_2"] = json!("updated_by_b");
        svc_b["tag_ids"] = json!([tag_b_id]);
        save_document(root, "services", Some(&svc_file), svc_b, "bob").unwrap();
        run_git(root, &["commit", "-am", "Branch B edits field_2 and adds Tag B"]);

        // Standard `git merge` conflicts on adjacent `field_1`/`field_2`, `modified_on`/`modified_by`, and `tag_ids: []`
        let clean_merge = run_git_merge_allowing_conflicts(root, "yaml-branch-a");
        assert!(!clean_merge);

        // Structurally resolve the YAML conflict
        let report = crate::git_merge::resolve_git_conflicts_in_project(root).unwrap();
        assert_eq!(report.resolved_files.len(), 1);
        assert!(report.unresolved_conflicts.is_empty());

        let snap = scan_project(root).unwrap();
        assert!(snap.issues.is_empty());
        let merged_svc = &snap
            .tables
            .iter()
            .find(|t| t.name == "services")
            .unwrap()
            .documents[0];
        assert_eq!(merged_svc.data["field_1"], json!("updated_by_a"));
        assert_eq!(merged_svc.data["field_2"], json!("updated_by_b"));
        let merged_tags = merged_svc.data["tag_ids"].as_array().unwrap();
        assert_eq!(merged_tags.len(), 2);
        assert!(merged_tags.contains(&json!(tag_a_id)));
        assert!(merged_tags.contains(&json!(tag_b_id)));
    }

    #[test]
    fn test_git_automerge_edge_case_markdown_frontmatter_and_prose_body_3way_merge() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "rfcs", "md", &[]).unwrap();
        save_table_schema(
            root,
            "rfcs",
            json!({
                "x-schemor-format": "md",
                "properties": {
                    "priority": { "type": "string", "default": "medium" },
                    "status": { "type": "string", "default": "draft" },
                    "body": { "type": "string", "default": "" }
                },
                "required": ["body", "priority", "status"]
            }),
            &[],
        )
        .unwrap();

        let rfc_file = save_document(
            root,
            "rfcs",
            None,
            json!({
                "title": "Storage Engine RFC",
                "priority": "medium",
                "status": "draft",
                "body": "# Introduction\nOriginal intro paragraph.\n\n## Middle Section\nUnchanged context line 1.\nUnchanged context line 2.\nUnchanged context line 3.\n\n## Architecture\nOriginal architecture notes."
            }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base Markdown RFC"]);

        // Branch A: Updates frontmatter `status: "in-progress"` AND edits `# Introduction` in Markdown body
        run_git(root, &["checkout", "-b", "md-branch-a"]);
        let mut rfc_a = scan_project(root).unwrap().tables[0].documents[0]
            .data
            .clone();
        rfc_a["status"] = json!("in-progress");
        rfc_a["body"] = json!("# Introduction\nUpdated intro by Alice on Branch A.\n\n## Middle Section\nUnchanged context line 1.\nUnchanged context line 2.\nUnchanged context line 3.\n\n## Architecture\nOriginal architecture notes.");
        save_document(root, "rfcs", Some(&rfc_file), rfc_a, "alice").unwrap();
        run_git(root, &["commit", "-am", "Branch A updates status and intro"]);

        // Branch B: Updates frontmatter `priority: "high"` AND edits `## Architecture` in Markdown body
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "md-branch-b"]);
        let mut rfc_b = scan_project(root).unwrap().tables[0].documents[0]
            .data
            .clone();
        rfc_b["priority"] = json!("high");
        rfc_b["body"] = json!("# Introduction\nOriginal intro paragraph.\n\n## Middle Section\nUnchanged context line 1.\nUnchanged context line 2.\nUnchanged context line 3.\n\n## Architecture\nExpanded architecture diagram by Bob on Branch B.");
        save_document(root, "rfcs", Some(&rfc_file), rfc_b, "bob").unwrap();
        run_git(root, &["commit", "-am", "Branch B updates priority and architecture"]);

        // Standard `git merge` conflicts in YAML frontmatter (`modified_by` / `modified_on` / `priority` / `status`)
        let clean_merge = run_git_merge_allowing_conflicts(root, "md-branch-a");
        assert!(!clean_merge);

        // Resolve via Schemor's 3-way frontmatter + Markdown body merger
        let report = crate::git_merge::resolve_git_conflicts_in_project(root).unwrap();
        assert_eq!(report.resolved_files.len(), 1);
        assert!(report.unresolved_conflicts.is_empty());

        let snap = scan_project(root).unwrap();
        assert!(snap.issues.is_empty());
        let merged_rfc = &snap.tables[0].documents[0];
        assert_eq!(merged_rfc.data["status"], json!("in-progress"));
        assert_eq!(merged_rfc.data["priority"], json!("high"));
        let merged_body = merged_rfc.data["body"].as_str().unwrap();
        assert!(merged_body.contains("Updated intro by Alice on Branch A."));
        assert!(merged_body.contains("Expanded architecture diagram by Bob on Branch B."));
    }

    #[test]
    fn test_git_true_scalar_property_conflict_is_reported_without_corrupting_file() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "tasks", "json", &[]).unwrap();
        save_table_schema(
            root,
            "tasks",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "status": { "type": "string", "default": "draft" }
                },
                "required": ["status"]
            }),
            &[],
        )
        .unwrap();

        let tfile = save_document(
            root,
            "tasks",
            None,
            json!({ "title": "Contested Task", "status": "draft" }),
            "jared",
        )
        .unwrap();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base contested task"]);

        // Branch A sets `status: "in-progress"`
        run_git(root, &["checkout", "-b", "conflict-a"]);
        let mut doc_a = scan_project(root).unwrap().tables[0].documents[0].data.clone();
        doc_a["status"] = json!("in-progress");
        save_document(root, "tasks", Some(&tfile), doc_a, "alice").unwrap();
        run_git(root, &["commit", "-am", "Alice sets status to in-progress"]);

        // Branch B sets the SAME property `status: "completed"`
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "conflict-b"]);
        let mut doc_b = scan_project(root).unwrap().tables[0].documents[0].data.clone();
        doc_b["status"] = json!("completed");
        save_document(root, "tasks", Some(&tfile), doc_b, "bob").unwrap();
        run_git(root, &["commit", "-am", "Bob sets status to completed"]);

        run_git_merge_allowing_conflicts(root, "conflict-a");

        // `resolve_git_conflicts_in_project` identifies `"status"` as a true conflicting property while keeping the JSON valid
        let report = crate::git_merge::resolve_git_conflicts_in_project(root).unwrap();
        assert_eq!(report.unresolved_conflicts.len(), 1);
        assert_eq!(
            report.unresolved_conflicts[0].conflicting_properties,
            vec!["status".to_string()]
        );

        let snap = scan_project(root).unwrap();
        assert!(snap.issues.is_empty(), "File on disk remains valid parseable JSON");
    }

    #[test]
    fn test_git_cross_branch_format_conversion_strands_old_ext_file_and_normalizes() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        // Base on `main`: JSON table `notes` with one document
        create_table(root, "notes", "json", &[]).unwrap();
        save_document(
            root,
            "notes",
            None,
            json!({ "title": "Base Note" }),
            "jared",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base JSON notes table"]);

        // Branch A: Converts `notes` table format from `json` -> `md`
        run_git(root, &["checkout", "-b", "convert-to-md"]);
        save_table_schema(
            root,
            "notes",
            json!({
                "x-schemor-format": "md",
                "properties": {
                    "body": { "type": "string", "default": "" }
                },
                "required": ["body"]
            }),
            &[],
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Convert notes table from json to md"]);

        // Branch B (from `main`): Adds a new `.json` document `branch-b-note.json` while table is still JSON
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "add-json-note"]);
        save_document(
            root,
            "notes",
            None,
            json!({ "title": "Branch B Note" }),
            "bob",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Add Branch B Note as JSON"]);

        // Merge `convert-to-md` into `add-json-note` -> Git succeeds cleanly, leaving `branch-b-note.json` stranded in a `.md` table!
        run_git(root, &["merge", "convert-to-md", "--no-edit"]);

        let snap_stranded = scan_project(root).unwrap();
        assert!(
            snap_stranded
                .issues
                .iter()
                .any(|i| i.filename == "branch-b-note.json"
                    && i.category == ViolationCategory::SlugMismatch),
            "Expected stranded .json file in .md table to be flagged as SlugMismatch"
        );

        // `adopt_and_normalize_all` converts `branch-b-note.json` -> `branch-b-note.md` and deletes the old `.json` file
        adopt_and_normalize_all(root, "jared").unwrap();

        let snap_healed = scan_project(root).unwrap();
        assert!(
            snap_healed.issues.is_empty(),
            "Expected 0 issues after normalizing stranded format file, found: {:#?}",
            snap_healed.issues
        );
        assert!(root.join("notes").join("branch-b-note.md").exists());
        assert!(!root.join("notes").join("branch-b-note.json").exists());
    }

    #[test]
    fn test_git_cross_branch_property_rename_migrates_other_branch_new_documents() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "tickets", "yaml", &[]).unwrap();
        save_table_schema(
            root,
            "tickets",
            json!({
                "x-schemor-format": "yaml",
                "properties": {
                    "owner": { "type": "string", "default": "unassigned" }
                },
                "required": ["owner"]
            }),
            &[],
        )
        .unwrap();
        save_document(
            root,
            "tickets",
            None,
            json!({ "title": "Ticket One", "owner": "jared" }),
            "jared",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base tickets table with owner field"]);

        // Branch A: Renames property `owner` -> `assignee`
        run_git(root, &["checkout", "-b", "rename-owner-to-assignee"]);
        save_table_schema(
            root,
            "tickets",
            json!({
                "x-schemor-format": "yaml",
                "properties": {
                    "assignee": { "type": "string", "default": "unassigned" }
                },
                "required": ["assignee"]
            }),
            &[PropertyMigrationOp::RenameProperty {
                from: "owner".to_string(),
                to: "assignee".to_string(),
            }],
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Rename owner to assignee"]);

        // Branch B (from `main`): Creates `ticket-two.yaml` using the old property name `owner: "bob"`
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "add-ticket-two"]);
        save_document(
            root,
            "tickets",
            None,
            json!({ "title": "Ticket Two", "owner": "bob" }),
            "bob",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Add Ticket Two with old owner property"]);

        // Merge Branch A into Branch B -> Git succeeds cleanly, leaving `ticket-two.yaml` with `owner: "bob"` instead of `assignee`
        run_git(root, &["merge", "rename-owner-to-assignee", "--no-edit"]);

        let snap_before = scan_project(root).unwrap();
        assert!(
            !snap_before.issues.is_empty(),
            "Expected Ticket Two to have schema validation issues before normalization"
        );

        // `adopt_and_normalize_all` inspects `x-schemor-renamed-from: "owner"` and migrates `owner: "bob"` -> `assignee: "bob"`!
        adopt_and_normalize_all(root, "jared").unwrap();

        let snap_after = scan_project(root).unwrap();
        assert!(
            snap_after.issues.is_empty(),
            "Expected 0 issues after migrating cross-branch renamed property, found: {:#?}",
            snap_after.issues
        );
        let t2 = snap_after.tables[0]
            .documents
            .iter()
            .find(|d| d.filename == "ticket-two.yaml")
            .unwrap();
        assert_eq!(t2.data["assignee"], json!("bob"));
        assert!(t2.data.get("owner").is_none());
    }

    #[test]
    fn test_git_add_add_same_title_collision_preserves_both_uuids_and_references() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "features", "md", &[]).unwrap();
        create_table(root, "tasks", "json", &[]).unwrap();
        save_table_schema(
            root,
            "tasks",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "feature_id": { "type": "string", "format": "uuid", "x-schemor-ref": "features" }
                },
                "required": ["feature_id"]
            }),
            &[],
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base features and tasks tables"]);

        // Branch A: Alice creates `features/login-flow.md` (with UUID_A) and a task referencing UUID_A
        run_git(root, &["checkout", "-b", "alice-login"]);
        let fa_file = save_document(
            root,
            "features",
            None,
            json!({ "title": "Login Flow", "body": "# Alice's OAuth Login Flow" }),
            "alice",
        )
        .unwrap();
        let uuid_a = scan_project(root)
            .unwrap()
            .tables
            .iter()
            .find(|t| t.name == "features")
            .unwrap()
            .documents[0]
            .id
            .clone();
        save_document(
            root,
            "tasks",
            None,
            json!({ "title": "Alice Task", "feature_id": uuid_a }),
            "alice",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Alice creates Login Flow and Alice Task"]);

        // Branch B: Bob independently creates `features/login-flow.md` (with UUID_B) and a task referencing UUID_B
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "bob-login"]);
        let fb_file = save_document(
            root,
            "features",
            None,
            json!({ "title": "Login Flow", "body": "# Bob's Passkey Login Flow" }),
            "bob",
        )
        .unwrap();
        assert_eq!(fa_file, fb_file);
        let uuid_b = scan_project(root)
            .unwrap()
            .tables
            .iter()
            .find(|t| t.name == "features")
            .unwrap()
            .documents[0]
            .id
            .clone();
        assert_ne!(uuid_a, uuid_b);
        save_document(
            root,
            "tasks",
            None,
            json!({ "title": "Bob Task", "feature_id": uuid_b }),
            "bob",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Bob creates Login Flow and Bob Task"]);

        // Merge `alice-login` into `bob-login` -> `add/add` conflict on `features/login-flow.md`
        let clean_merge = run_git_merge_allowing_conflicts(root, "alice-login");
        assert!(!clean_merge, "Expected add/add conflict on features/login-flow.md");

        // Resolve via `adopt_and_normalize_all` -> splits into `login-flow.md` and `login-flow-2.md` preserving BOTH UUIDs!
        adopt_and_normalize_all(root, "jared").unwrap();

        let snap = scan_project(root).unwrap();
        assert!(
            snap.issues.is_empty(),
            "Expected 0 validation or reference issues after add/add split, found: {:#?}",
            snap.issues
        );
        let feat_tbl = snap.tables.iter().find(|t| t.name == "features").unwrap();
        assert_eq!(feat_tbl.documents.len(), 2);
        let ids: Vec<String> = feat_tbl.documents.iter().map(|d| d.id.clone()).collect();
        assert!(ids.contains(&uuid_a), "UUID_A must be preserved");
        assert!(ids.contains(&uuid_b), "UUID_B must be preserved");
        assert!(root.join("features").join("login-flow.md").exists());
        assert!(root.join("features").join("login-flow-2.md").exists());
    }

    #[test]
    fn test_git_cross_branch_document_title_rename_and_edit_merges_into_renamed_file() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "items", "json", &[]).unwrap();
        save_table_schema(
            root,
            "items",
            json!({
                "x-schemor-format": "json",
                "properties": {
                    "notes": { "type": "string", "default": "initial" }
                },
                "required": ["notes"]
            }),
            &[],
        )
        .unwrap();
        let orig_file = save_document(
            root,
            "items",
            None,
            json!({ "title": "Original Item", "notes": "initial" }),
            "jared",
        )
        .unwrap();
        let orig_id = scan_project(root).unwrap().tables[0].documents[0].id.clone();

        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base item"]);

        // Branch A: Renames `Original Item` -> `Renamed Item` (moves `original-item.json` -> `renamed-item.json`)
        run_git(root, &["checkout", "-b", "rename-item"]);
        let mut doc_a = scan_project(root).unwrap().tables[0].documents[0].data.clone();
        doc_a["title"] = json!("Renamed Item");
        let renamed_file = save_document(root, "items", Some(&orig_file), doc_a, "alice").unwrap();
        assert_eq!(renamed_file, "renamed-item.json");
        // Ensure `renamed-item.json` has a strictly newer `modified_on`
        let mut doc_a2 = scan_project(root).unwrap().tables[0].documents[0].data.clone();
        doc_a2["modified_on"] = json!("2099-01-01T00:00:00+00:00");
        fs::write(
            root.join("items").join(&renamed_file),
            crate::storage::serialize_document(&doc_a2, "json").unwrap(),
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Rename Original Item to Renamed Item"]);

        // Branch B (from `main`): Edits `notes` on `original-item.json`
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "edit-item-notes"]);
        let mut doc_b = scan_project(root).unwrap().tables[0].documents[0].data.clone();
        doc_b["notes"] = json!("updated on branch B");
        save_document(root, "items", Some(&orig_file), doc_b, "bob").unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Edit notes on Original Item"]);

        // Merge `rename-item` into `edit-item-notes` (may either auto-merge or leave modify/delete with both files on disk)
        run_git_merge_allowing_conflicts(root, "rename-item");

        // Run `adopt_and_normalize_all` to reconcile any dual-file duplicate ID or conflict markers
        adopt_and_normalize_all(root, "jared").unwrap();

        let snap = scan_project(root).unwrap();
        assert!(
            snap.issues.is_empty(),
            "Expected 0 issues after reconciling cross-branch title rename + edit, found: {:#?}",
            snap.issues
        );
        let docs = &snap.tables[0].documents;
        assert_eq!(docs.len(), 1, "Expected a single merged document in items/");
        assert_eq!(docs[0].id, orig_id);
        assert_eq!(docs[0].filename, "renamed-item.json");
        assert_eq!(docs[0].data["title"], json!("Renamed Item"));
        assert_eq!(docs[0].data["notes"], json!("updated on branch B"));
    }

    #[test]
    fn test_git_cross_branch_table_rename_rescues_stranded_files_from_old_directory() {
        let dir = tempdir().unwrap();
        let root = dir.path();
        init_git_repo(root);

        create_table(root, "bugs", "json", &[]).unwrap();
        save_document(
            root,
            "bugs",
            None,
            json!({ "title": "Bug One" }),
            "jared",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Base bugs table"]);

        // Branch A: Renames table `bugs` -> `defects`
        run_git(root, &["checkout", "-b", "rename-bugs-to-defects"]);
        rename_table(root, "bugs", "defects").unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Rename bugs table to defects"]);

        // Branch B (from `main`): Adds a new document `bugs/bug-two.json` in the old `bugs/` directory
        run_git(root, &["checkout", "main"]);
        run_git(root, &["checkout", "-b", "add-bug-two"]);
        save_document(
            root,
            "bugs",
            None,
            json!({ "title": "Bug Two" }),
            "bob",
        )
        .unwrap();
        run_git(root, &["add", "-A"]);
        run_git(root, &["commit", "-m", "Add Bug Two in bugs/"]);

        // Merge Branch A into Branch B (with directory rename heuristic disabled or when schema/docs diverged enough
        // that Git leaves `bugs/bug-two.json` stranded in `bugs/` without `bugs.schema.json`)!
        run_git(
            root,
            &[
                "-c",
                "merge.directoryRenames=false",
                "merge",
                "rename-bugs-to-defects",
                "--no-edit",
            ],
        );

        let snap_stranded = scan_project(root).unwrap();
        assert!(
            snap_stranded
                .issues
                .iter()
                .any(|i| i.model == "bugs" && i.filename == "bug-two.json"),
            "Expected stranded file bugs/bug-two.json to be reported as an issue"
        );

        // `adopt_and_normalize_all` rescues `bugs/bug-two.json` into `defects/bug-two.json` using `x-schemor-renamed-from: "bugs"`!
        adopt_and_normalize_all(root, "jared").unwrap();

        let snap_healed = scan_project(root).unwrap();
        assert!(
            snap_healed.issues.is_empty(),
            "Expected 0 issues after rescuing stranded files from renamed table directory, found: {:#?}",
            snap_healed.issues
        );
        let defects_tbl = snap_healed
            .tables
            .iter()
            .find(|t| t.name == "defects")
            .unwrap();
        assert_eq!(defects_tbl.documents.len(), 2);
        assert!(root.join("defects").join("bug-one.json").exists());
        assert!(root.join("defects").join("bug-two.json").exists());
        assert!(!root.join("bugs").exists());
    }

    #[test]
    fn test_reveal_in_explorer_path_normalization_and_missing_file_error() {
        assert_eq!(
            normalize_windows_explorer_path(Path::new(r"\\?\C:\Hobbies\My Docs\schema-editor.md")),
            r"C:\Hobbies\My Docs\schema-editor.md"
        );
        assert_eq!(
            normalize_windows_explorer_path(Path::new(r"\\?\UNC\server\share\docs\item.md")),
            r"\\server\share\docs\item.md"
        );
        assert_eq!(
            normalize_windows_explorer_path(Path::new("C:/Hobbies/Apps/schemor/docs/schemor.json")),
            r"C:\Hobbies\Apps\schemor\docs\schemor.json"
        );

        let dir = tempdir().unwrap();
        let missing = dir.path().join("does-not-exist.md");
        let err = reveal_path_in_file_manager(&missing).unwrap_err();
        assert!(err.contains("File does not exist on disk"));
    }
}

