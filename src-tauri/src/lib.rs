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
    use serde_json::json;
    use std::path::Path;
    use tempfile::tempdir;

    #[test]
    fn test_dogfood_docs_directory_is_100_percent_valid() {
        let docs_path = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap().join("docs");
        let snapshot = scan_project(&docs_path).expect("Failed to scan docs/ directory");

        assert_eq!(snapshot.tables.len(), 5, "Expected 5 tables in docs/");
        assert!(
            snapshot.issues.is_empty(),
            "Expected 0 validation issues in docs/, but found: {:#?}",
            snapshot.issues
        );
    }

    #[test]
    fn test_lifecycle_migrations_references_and_formats() {
        let dir = tempdir().unwrap();
        let root = dir.path();

        // 1. Initialize project & create `lists` table in JSON format
        create_table(root, "lists", "json", &[]).unwrap();
        let f1 = save_document(
            root,
            "lists",
            None,
            json!({ "title": "Sprint Backlog" }),
            "jared",
        )
        .unwrap();
        assert_eq!(f1, "sprint-backlog.json");

        // 2. Rename title -> verifies file rename & old file cleanup
        let snap1 = scan_project(root).unwrap();
        let list_doc = &snap1.tables[0].documents[0];
        let list_id = list_doc.id.clone();
        let mut updated_data = list_doc.data.clone();
        updated_data["title"] = json!("Active Sprint");

        let f2 = save_document(root, "lists", Some(&f1), updated_data, "jared").unwrap();
        assert_eq!(f2, "active-sprint.json");
        assert!(!root.join("lists").join(&f1).exists());
        assert!(root.join("lists").join(&f2).exists());

        // 3. Create `items` table with reference to `lists`
        create_table(root, "items", "md", &[]).unwrap();
        let items_schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "checked": { "type": "boolean", "default": false },
                "parent_id": { "type": "string", "format": "uuid", "x-schemor-ref": "lists" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["checked", "parent_id", "body"]
        });
        save_table_schema(root, "items", items_schema, &[]).unwrap();

        let item_file = save_document(
            root,
            "items",
            None,
            json!({
                "title": "Build Schema Editor",
                "checked": false,
                "parent_id": list_id,
                "body": "# Details\nImplement SolidJS schema editor."
            }),
            "jared",
        )
        .unwrap();
        assert_eq!(item_file, "build-schema-editor.md");

        // 4. Verify delete protection blocks deleting the referenced `list`
        let del_res = delete_document(root, "lists", &f2, None, "jared");
        assert!(del_res.is_err());
        assert!(del_res.unwrap_err().contains("REFERENCED_BLOCK"));

        // 5. Property Rename Migration on `items` (`checked` -> `is_completed`)
        let migrated_schema = json!({
            "x-schemor-format": "md",
            "properties": {
                "is_completed": { "type": "boolean", "default": false },
                "parent_id": { "type": "string", "format": "uuid", "x-schemor-ref": "lists" },
                "body": { "type": "string", "default": "" }
            },
            "required": ["is_completed", "parent_id", "body"]
        });
        save_table_schema(
            root,
            "items",
            migrated_schema,
            &[PropertyMigrationOp::RenameProperty {
                from: "checked".to_string(),
                to: "is_completed".to_string(),
            }],
        )
        .unwrap();

        let snap2 = scan_project(root).unwrap();
        assert!(snap2.issues.is_empty());
        let item_table = snap2.tables.iter().find(|t| t.name == "items").unwrap();
        assert_eq!(
            item_table.documents[0].data.get("is_completed"),
            Some(&json!(false))
        );
        assert!(item_table.documents[0].data.get("checked").is_none());

        // 6. Table Format Conversion (`lists` from `json` to `yaml`)
        let lists_yaml_schema = json!({
            "x-schemor-format": "yaml",
            "properties": {},
            "required": []
        });
        save_table_schema(root, "lists", lists_yaml_schema, &[]).unwrap();
        assert!(root.join("lists").join("active-sprint.yaml").exists());
        assert!(!root.join("lists").join("active-sprint.json").exists());
    }
}

