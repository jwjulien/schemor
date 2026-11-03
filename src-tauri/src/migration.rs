use crate::models::{ProjectConfig, PropertyMigrationOp};
use crate::storage::{
    format_extension, load_project_config, read_document_file, save_project_config,
    serialize_document, slugify_title, write_sorted_json_file,
};
use crate::validation::{scan_project, SYSTEM_FIELDS};
use chrono::Local;
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use uuid::Uuid;

/// Ensures that all locked system properties (`id`, `title`, `created_on`, `created_by`, `modified_on`, `modified_by`)
/// and format-specific fields (`body` for `md`) are present on the schema.
pub fn ensure_system_fields_in_schema(schema: &mut Value, model: &str) {
    if !schema.is_object() {
        *schema = json!({});
    }
    let root = schema.as_object_mut().unwrap();

    root.insert(
        "$schema".to_string(),
        Value::String("https://json-schema.org/draft/2020-12/schema".to_string()),
    );
    root.insert("title".to_string(), Value::String(model.to_string()));
    root.insert("type".to_string(), Value::String("object".to_string()));
    root.insert("additionalProperties".to_string(), Value::Bool(false));

    let format = root
        .get("x-schemor-format")
        .and_then(|v| v.as_str())
        .unwrap_or("md")
        .to_string();
    root.insert("x-schemor-format".to_string(), Value::String(format.clone()));

    if !root.get("properties").map(|p| p.is_object()).unwrap_or(false) {
        root.insert("properties".to_string(), Value::Object(Map::new()));
    }

    let props = root
        .get_mut("properties")
        .and_then(|p| p.as_object_mut())
        .unwrap();

    props.insert(
        "id".to_string(),
        json!({
            "format": "uuid",
            "readOnly": true,
            "type": "string",
            "x-schemor-system": true
        }),
    );
    props.insert(
        "title".to_string(),
        json!({
            "minLength": 1,
            "type": "string",
            "x-schemor-system": true
        }),
    );
    props.insert(
        "created_on".to_string(),
        json!({
            "format": "date-time",
            "readOnly": true,
            "type": "string",
            "x-schemor-system": true
        }),
    );
    props.insert(
        "created_by".to_string(),
        json!({
            "readOnly": true,
            "type": "string",
            "x-schemor-system": true
        }),
    );
    props.insert(
        "modified_on".to_string(),
        json!({
            "format": "date-time",
            "readOnly": true,
            "type": "string",
            "x-schemor-system": true
        }),
    );
    props.insert(
        "modified_by".to_string(),
        json!({
            "readOnly": true,
            "type": "string",
            "x-schemor-system": true
        }),
    );

    if format == "md" && !props.contains_key("body") {
        props.insert(
            "body".to_string(),
            json!({
                "default": "",
                "description": "Markdown body content.",
                "type": "string"
            }),
        );
    }

    let valid_prop_keys: HashSet<String> = props.keys().cloned().collect();

    let mut req_set: HashSet<String> = root
        .get("required")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    // Only keep required fields that actually exist in `properties`
    req_set.retain(|k| valid_prop_keys.contains(k));

    for sys in SYSTEM_FIELDS {
        req_set.insert(sys.to_string());
    }
    if format == "md" {
        req_set.insert("body".to_string());
    }

    let mut req_vec: Vec<String> = req_set.into_iter().collect();
    req_vec.sort();
    root.insert(
        "required".to_string(),
        Value::Array(req_vec.into_iter().map(Value::String).collect()),
    );
}

pub fn create_table(
    project_root: &Path,
    model_name: &str,
    format: &str,
    selected_shared_props: &[String],
) -> Result<(), String> {
    let clean_name = slugify_title(model_name);
    if clean_name.is_empty() {
        return Err("Table name cannot be empty".to_string());
    }

    let model_dir = project_root.join(&clean_name);
    let schema_path = model_dir.join(format!("{}.schema.json", clean_name));
    if schema_path.exists() {
        return Err(format!("Table '{}' already exists.", clean_name));
    }

    let config = load_project_config(project_root)?;
    let mut props = Map::new();
    let mut required = Vec::new();

    for prop_key in selected_shared_props {
        if let Some(shared_def) = config.shared_properties.get(prop_key) {
            let mut prop_schema = shared_def.schema.clone();
            if let Some(obj) = prop_schema.as_object_mut() {
                obj.insert(
                    "x-schemor-shared".to_string(),
                    Value::String(prop_key.clone()),
                );
            }
            props.insert(prop_key.clone(), prop_schema);
            required.push(Value::String(prop_key.clone()));
        }
    }

    let mut schema = json!({
        "x-schemor-format": format,
        "properties": props,
        "required": required
    });
    ensure_system_fields_in_schema(&mut schema, &clean_name);
    write_sorted_json_file(&schema_path, &schema)
}

/// Saves a table schema and executes any property migrations, default value injections, and format conversions.
pub fn save_table_schema(
    project_root: &Path,
    model: &str,
    mut new_schema: Value,
    migrations: &[PropertyMigrationOp],
) -> Result<(), String> {
    let model_dir = project_root.join(model);
    let schema_path = model_dir.join(format!("{}.schema.json", model));

    let old_format = if schema_path.exists() {
        let raw = fs::read_to_string(&schema_path).unwrap_or_default();
        serde_json::from_str::<Value>(&raw)
            .ok()
            .and_then(|v| {
                v.get("x-schemor-format")
                    .and_then(|f| f.as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| "json".to_string())
    } else {
        "json".to_string()
    };

    ensure_system_fields_in_schema(&mut new_schema, model);

    // Record property renames (`x-schemor-renamed-from`) in the schema so cross-branch documents can auto-migrate
    if let Some(props) = new_schema.get_mut("properties").and_then(|p| p.as_object_mut()) {
        for op in migrations {
            if let PropertyMigrationOp::RenameProperty { from, to } = op {
                if from != to {
                    if let Some(target_prop) = props.get_mut(to).and_then(|v| v.as_object_mut()) {
                        target_prop.insert(
                            "x-schemor-renamed-from".to_string(),
                            Value::String(from.clone()),
                        );
                    }
                }
            }
        }
    }

    let new_format = new_schema
        .get("x-schemor-format")
        .and_then(|v| v.as_str())
        .unwrap_or("json")
        .to_string();

    write_sorted_json_file(&schema_path, &new_schema)?;

    // Gather required properties that define a `default` value
    let required_set: HashSet<String> = new_schema
        .get("required")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let mut required_defaults: Vec<(String, Value)> = Vec::new();
    if let Some(props) = new_schema.get("properties").and_then(|p| p.as_object()) {
        for (prop_key, prop_def) in props {
            if required_set.contains(prop_key) {
                if let Some(def_val) = prop_def.get("default") {
                    required_defaults.push((prop_key.clone(), def_val.clone()));
                }
            }
        }
    }

    let format_changed = old_format != new_format;
    if migrations.is_empty() && required_defaults.is_empty() && !format_changed {
        return Ok(());
    }

    let new_ext = format_extension(&new_format);
    let entries: Vec<_> = fs::read_dir(&model_dir)
        .map_err(|e| format!("Failed to read {}: {}", model_dir.display(), e))?
        .flatten()
        .collect();

    for entry in entries {
        let doc_path = entry.path();
        if doc_path.is_dir() {
            continue;
        }
        let Some(fname) = doc_path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if fname.ends_with(".schema.json")
            || fname.ends_with(".uischema.json")
            || fname.starts_with('.')
        {
            continue;
        }
        let Ok((mut data, _)) = read_document_file(&doc_path) else {
            continue;
        };
        let Some(map) = data.as_object_mut() else {
            continue;
        };

        let mut modified = format_changed;

        // 1. Apply explicit property rename / delete migrations
        for op in migrations {
            match op {
                PropertyMigrationOp::RenameProperty { from, to } => {
                    if from != to {
                        if let Some(val) = map.remove(from) {
                            map.insert(to.clone(), val);
                            modified = true;
                        }
                    }
                }
                PropertyMigrationOp::DeleteProperty { name } => {
                    if map.remove(name).is_some() {
                        modified = true;
                    }
                }
            }
        }

        // 2. Inject default values for required properties with defaults
        for (req_key, def_val) in &required_defaults {
            if !map.contains_key(req_key) {
                map.insert(req_key.clone(), def_val.clone());
                modified = true;
            }
        }

        if new_format == "md" && !map.contains_key("body") {
            map.insert("body".to_string(), Value::String(String::new()));
            modified = true;
        }

        if modified {
            let stem = doc_path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("untitled");
            let target_filename = format!("{}.{}", stem, new_ext);
            let target_path = model_dir.join(&target_filename);

            let serialized = serialize_document(&data, &new_format)?;
            fs::write(&target_path, serialized)
                .map_err(|e| format!("Failed to write migrated file {}: {}", target_path.display(), e))?;

            if target_path != doc_path && doc_path.exists() {
                let _ = fs::remove_file(&doc_path);
            }
        }
    }

    Ok(())
}

/// Renames a table directory, its schema file, and updates all `x-schemor-ref` references in other schemas.
pub fn rename_table(project_root: &Path, old_model: &str, new_model: &str) -> Result<String, String> {
    let clean_new = slugify_title(new_model);
    if clean_new.is_empty() {
        return Err("New table name cannot be empty".to_string());
    }
    if clean_new == old_model {
        return Ok(clean_new);
    }

    let old_dir = project_root.join(old_model);
    let new_dir = project_root.join(&clean_new);
    if !old_dir.exists() {
        return Err(format!("Table '{}' does not exist", old_model));
    }
    if new_dir.exists() {
        return Err(format!("Table '{}' already exists", clean_new));
    }

    fs::rename(&old_dir, &new_dir)
        .map_err(|e| format!("Failed to rename directory: {}", e))?;

    let old_schema_path = new_dir.join(format!("{}.schema.json", old_model));
    let new_schema_path = new_dir.join(format!("{}.schema.json", clean_new));
    if old_schema_path.exists() {
        let raw = fs::read_to_string(&old_schema_path)
            .map_err(|e| format!("Failed to read schema: {}", e))?;
        let mut schema: Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Invalid schema JSON: {}", e))?;
        ensure_system_fields_in_schema(&mut schema, &clean_new);
        if let Some(root_obj) = schema.as_object_mut() {
            root_obj.insert(
                "x-schemor-renamed-from".to_string(),
                Value::String(old_model.to_string()),
            );
        }
        write_sorted_json_file(&new_schema_path, &schema)?;
        let _ = fs::remove_file(&old_schema_path);
    }

    // Update any x-schemor-ref pointing to old_model across all table schemas in the project
    if let Ok(entries) = fs::read_dir(project_root) {
        for entry in entries.flatten() {
            let dir_path = entry.path();
            if !dir_path.is_dir() {
                continue;
            }
            let Some(tname) = dir_path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let spath = dir_path.join(format!("{}.schema.json", tname));
            if !spath.exists() {
                continue;
            }
            let Ok(raw) = fs::read_to_string(&spath) else {
                continue;
            };
            let Ok(mut schema) = serde_json::from_str::<Value>(&raw) else {
                continue;
            };
            let mut changed = false;
            if let Some(props) = schema.get_mut("properties").and_then(|p| p.as_object_mut()) {
                for prop_def in props.values_mut() {
                    if let Some(obj) = prop_def.as_object_mut() {
                        if obj.get("x-schemor-ref").and_then(|r| r.as_str()) == Some(old_model) {
                            obj.insert(
                                "x-schemor-ref".to_string(),
                                Value::String(clean_new.clone()),
                            );
                            changed = true;
                        }
                    }
                }
            }
            if changed {
                write_sorted_json_file(&spath, &schema)?;
            }
        }
    }

    Ok(clean_new)
}

/// Deletes a table directory, guarded against incoming `x-schemor-ref` references from other tables unless `force == true`.
pub fn delete_table(project_root: &Path, model: &str, force: bool) -> Result<(), String> {
    let snapshot = scan_project(project_root)?;
    let mut referencing_schemas: Vec<(String, String)> = Vec::new();

    for table in &snapshot.tables {
        if table.name == model {
            continue;
        }
        if let Some(props) = table.schema.get("properties").and_then(|p| p.as_object()) {
            for (prop_name, prop_def) in props {
                if prop_def.get("x-schemor-ref").and_then(|r| r.as_str()) == Some(model) {
                    referencing_schemas.push((table.name.clone(), prop_name.clone()));
                }
            }
        }
    }

    if !referencing_schemas.is_empty() && !force {
        let list: Vec<String> = referencing_schemas
            .iter()
            .map(|(t, p)| format!("{}.{}", t, p))
            .collect();
        return Err(format!(
            "Cannot delete table '{}' because it is referenced by: {}. Confirm cascade delete to remove these schema properties.",
            model,
            list.join(", ")
        ));
    }

    if force {
        for (ref_table, ref_prop) in referencing_schemas {
            if let Some(t) = snapshot.tables.iter().find(|t| t.name == ref_table) {
                let mut updated_schema = t.schema.clone();
                if let Some(props) = updated_schema
                    .get_mut("properties")
                    .and_then(|p| p.as_object_mut())
                {
                    props.remove(&ref_prop);
                }
                save_table_schema(
                    project_root,
                    &ref_table,
                    updated_schema,
                    &[PropertyMigrationOp::DeleteProperty { name: ref_prop }],
                )?;
            }
        }
    }

    let model_dir = project_root.join(model);
    if model_dir.exists() {
        fs::remove_dir_all(&model_dir)
            .map_err(|e| format!("Failed to delete table directory: {}", e))?;
    }
    Ok(())
}

/// Saves a single document, enforcing unique `<title-slug>.<ext>` within the table, managing system fields,
/// sorting keys alphabetically, and renaming/cleaning up the old filename if the title changed.
pub fn save_document(
    project_root: &Path,
    model: &str,
    original_filename: Option<&str>,
    mut data: Value,
    author: &str,
) -> Result<String, String> {
    let model_dir = project_root.join(model);
    let schema_path = model_dir.join(format!("{}.schema.json", model));
    let schema_raw = fs::read_to_string(&schema_path)
        .map_err(|e| format!("Failed to read schema for '{}': {}", model, e))?;
    let schema: Value = serde_json::from_str(&schema_raw)
        .map_err(|e| format!("Invalid schema for '{}': {}", model, e))?;

    let format = schema
        .get("x-schemor-format")
        .and_then(|v| v.as_str())
        .unwrap_or("json");
    let ext = format_extension(format);

    let map = data
        .as_object_mut()
        .ok_or_else(|| "Document payload must be a JSON object".to_string())?;

    let title = map
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if title.is_empty() {
        return Err("Document 'title' is required and cannot be empty.".to_string());
    }

    let slug = slugify_title(&title);
    let target_filename = format!("{}.{}", slug, ext);
    let target_path = model_dir.join(&target_filename);

    let is_rename_or_new = match original_filename {
        Some(orig) => !orig.eq_ignore_ascii_case(&target_filename),
        None => true,
    };

    if is_rename_or_new && target_path.exists() {
        return Err(format!(
            "A document with the title slug '{}' already exists in '{}'. Titles must be unique per table.",
            target_filename, model
        ));
    }

    let now = Local::now().to_rfc3339();
    let author_name = if author.trim().is_empty() {
        "user"
    } else {
        author.trim()
    };

    // Preserve or initialize system metadata
    let existing_id = map
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if existing_id.is_empty() || Uuid::parse_str(&existing_id).is_err() {
        map.insert("id".to_string(), Value::String(Uuid::new_v4().to_string()));
    }

    if map
        .get("created_on")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .is_empty()
    {
        map.insert("created_on".to_string(), Value::String(now.clone()));
    }
    if map
        .get("created_by")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .is_empty()
    {
        map.insert(
            "created_by".to_string(),
            Value::String(author_name.to_string()),
        );
    }

    map.insert("modified_on".to_string(), Value::String(now));
    map.insert(
        "modified_by".to_string(),
        Value::String(author_name.to_string()),
    );
    map.insert("title".to_string(), Value::String(title));

    if format == "md" && !map.contains_key("body") {
        map.insert("body".to_string(), Value::String(String::new()));
    }

    let serialized = serialize_document(&data, format)?;
    fs::write(&target_path, serialized)
        .map_err(|e| format!("Failed to save {}: {}", target_path.display(), e))?;

    if let Some(orig) = original_filename {
        if orig != target_filename {
            let old_path = model_dir.join(orig);
            if old_path.exists() && old_path != target_path {
                let _ = fs::remove_file(&old_path);
            }
        }
    }

    Ok(target_filename)
}

/// Deletes a document, enforcing referential integrity across the project.
/// `mode`: `None` (blocks if referenced), `Some("strip")` (removes UUID from referencing fields), or `Some("cascade")` (deletes referencing documents).
pub fn delete_document(
    project_root: &Path,
    model: &str,
    filename: &str,
    mode: Option<&str>,
    author: &str,
) -> Result<(), String> {
    let snapshot = scan_project(project_root)?;
    let table = snapshot
        .tables
        .iter()
        .find(|t| t.name == model)
        .ok_or_else(|| format!("Table '{}' not found", model))?;
    let doc = table
        .documents
        .iter()
        .find(|d| d.filename == filename)
        .ok_or_else(|| format!("Document '{}/{}' not found", model, filename))?;

    if !doc.referenced_by.is_empty() {
        match mode {
            None => {
                let refs_desc: Vec<String> = doc
                    .referenced_by
                    .iter()
                    .map(|r| format!("{}/{} ({})", r.source_model, r.source_title, r.property))
                    .collect();
                return Err(format!(
                    "REFERENCED_BLOCK::Cannot delete '{}' because it is referenced by {} document(s): {}",
                    doc.title,
                    doc.referenced_by.len(),
                    refs_desc.join(", ")
                ));
            }
            Some("strip") => {
                for incoming in &doc.referenced_by {
                    resolve_dangling_reference(
                        project_root,
                        &incoming.source_model,
                        &incoming.source_filename,
                        &incoming.property,
                        &doc.id,
                        None,
                        author,
                    )?;
                }
            }
            Some("cascade") => {
                for incoming in &doc.referenced_by {
                    let ref_path = project_root
                        .join(&incoming.source_model)
                        .join(&incoming.source_filename);
                    if ref_path.exists() {
                        delete_document(
                            project_root,
                            &incoming.source_model,
                            &incoming.source_filename,
                            Some("cascade"),
                            author,
                        )?;
                    }
                }
            }
            Some(other) => return Err(format!("Unsupported delete mode '{}'", other)),
        }
    }

    let doc_path = project_root.join(model).join(filename);
    if doc_path.exists() {
        fs::remove_file(&doc_path)
            .map_err(|e| format!("Failed to delete {}: {}", doc_path.display(), e))?;
    }
    Ok(())
}

/// Removes or replaces a specific UUID in a single-reference or list-reference property on a document.
pub fn resolve_dangling_reference(
    project_root: &Path,
    model: &str,
    filename: &str,
    property: &str,
    target_uuid: &str,
    replacement_uuid: Option<&str>,
    author: &str,
) -> Result<(), String> {
    let doc_path = project_root.join(model).join(filename);
    let (mut data, _) = read_document_file(&doc_path)?;
    let map = data
        .as_object_mut()
        .ok_or_else(|| "Document must be an object".to_string())?;

    if let Some(prop_val) = map.get_mut(property) {
        if prop_val.is_string() {
            if prop_val.as_str() == Some(target_uuid) {
                match replacement_uuid {
                    Some(rep) if !rep.trim().is_empty() => {
                        *prop_val = Value::String(rep.trim().to_string());
                    }
                    _ => {
                        *prop_val = Value::String(String::new());
                    }
                }
            }
        } else if let Some(arr) = prop_val.as_array_mut() {
            if let Some(rep) = replacement_uuid.filter(|s| !s.trim().is_empty()) {
                for item in arr.iter_mut() {
                    if item.as_str() == Some(target_uuid) {
                        *item = Value::String(rep.trim().to_string());
                    }
                }
            } else {
                arr.retain(|item| item.as_str() != Some(target_uuid));
            }
        }
    }

    save_document(project_root, model, Some(filename), data, author)?;
    Ok(())
}

/// Bulk-assigns a property value across multiple documents in a table.
pub fn batch_set_property(
    project_root: &Path,
    model: &str,
    filenames: &[String],
    property: &str,
    value: &Value,
    author: &str,
) -> Result<usize, String> {
    let mut updated = 0usize;
    for filename in filenames {
        let doc_path = project_root.join(model).join(filename);
        if !doc_path.exists() {
            continue;
        }
        let (mut data, _) = read_document_file(&doc_path)?;
        if let Some(map) = data.as_object_mut() {
            map.insert(property.to_string(), value.clone());
            save_document(project_root, model, Some(filename), data, author)?;
            updated += 1;
        }
    }
    Ok(updated)
}

/// Saves `schemor.json` and propagates any updated shared property definitions to linked table schemas.
pub fn update_project_config_and_sync_shared(
    project_root: &Path,
    config: &ProjectConfig,
) -> Result<(), String> {
    save_project_config(project_root, config)?;
    let snapshot = scan_project(project_root)?;

    for table in &snapshot.tables {
        let mut schema = table.schema.clone();
        let mut changed = false;

        if let Some(props) = schema.get_mut("properties").and_then(|p| p.as_object_mut()) {
            for prop_def in props.values_mut() {
                if let Some(shared_key) = prop_def
                    .get("x-schemor-shared")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string())
                {
                    if let Some(shared_def) = config.shared_properties.get(&shared_key) {
                        let mut new_prop_schema = shared_def.schema.clone();
                        if let Some(obj) = new_prop_schema.as_object_mut() {
                            obj.insert(
                                "x-schemor-shared".to_string(),
                                Value::String(shared_key),
                            );
                        }
                        if *prop_def != new_prop_schema {
                            *prop_def = new_prop_schema;
                            changed = true;
                        }
                    }
                }
            }
        }

        if changed {
            save_table_schema(project_root, &table.name, schema, &[])?;
        }
    }

    Ok(())
}

