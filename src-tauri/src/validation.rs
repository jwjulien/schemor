use crate::models::{
    DocumentRecord, IncomingReference, OrphanedImage, ProjectSnapshot, TableInfo, ValidationIssue,
    ViolationCategory,
};
use crate::storage::{
    format_extension, load_project_config, read_document_file, serialize_document, slugify_title,
};
use chrono::Local;
use regex::Regex;
use serde_json::{Map, Value};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::Path;
use uuid::Uuid;

pub const SYSTEM_FIELDS: [&str; 6] = [
    "id",
    "title",
    "created_on",
    "created_by",
    "modified_on",
    "modified_by",
];

/// Scans the entire project directory and returns a complete `ProjectSnapshot`.
pub fn scan_project(project_root: &Path) -> Result<ProjectSnapshot, String> {
    if !project_root.exists() {
        return Err(format!(
            "Project directory does not exist: {}",
            project_root.display()
        ));
    }

    let config = load_project_config(project_root)?;

    let mut model_dirs: Vec<String> = Vec::new();
    let mut stranded_issues: Vec<ValidationIssue> = Vec::new();
    let entries = fs::read_dir(project_root)
        .map_err(|e| format!("Failed to read project root: {}", e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if !name.starts_with('.') {
                    let schema_file = path.join(format!("{}.schema.json", name));
                    if schema_file.exists() {
                        model_dirs.push(name.to_string());
                    } else if let Ok(sub_entries) = fs::read_dir(&path) {
                        // Check for stranded document files in a directory without `<name>.schema.json`
                        // (e.g., left behind after a cross-branch table rename)
                        for sub in sub_entries.flatten() {
                            let sp = sub.path();
                            if sp.is_file() {
                                let Some(fname) = sp.file_name().and_then(|n| n.to_str()) else {
                                    continue;
                                };
                                let ext = sp
                                    .extension()
                                    .and_then(|e| e.to_str())
                                    .unwrap_or("")
                                    .to_ascii_lowercase();
                                if matches!(ext.as_str(), "json" | "yaml" | "yml" | "md" | "markdown")
                                    && !fname.ends_with(".schema.json")
                                    && !fname.ends_with(".uischema.json")
                                {
                                    stranded_issues.push(ValidationIssue {
                                        id: format!("{}::{}::stranded_table_file", name, fname),
                                        model: name.to_string(),
                                        filename: fname.to_string(),
                                        doc_id: None,
                                        doc_title: Some(fname.to_string()),
                                        property: None,
                                        category: ViolationCategory::ExternalFileDrift,
                                        message: format!(
                                            "Stranded document '{}' in directory '{}' which has no {}.schema.json.",
                                            fname, name, name
                                        ),
                                        target_model: None,
                                        dangling_uuid: None,
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    model_dirs.sort();
    stranded_issues.sort_by(|a, b| a.id.cmp(&b.id));

    let mut tables: Vec<TableInfo> = Vec::new();
    // Track all seen UUIDs across the project to detect duplicate IDs
    let mut id_occurrences: HashMap<String, Vec<(String, String)>> = HashMap::new();
    // Map (model, doc_id) -> (title, filename)
    let mut model_doc_ids: HashMap<String, HashSet<String>> = HashMap::new();

    for model in &model_dirs {
        let model_dir = project_root.join(model);
        let schema_path = model_dir.join(format!("{}.schema.json", model));
        let schema_raw = fs::read_to_string(&schema_path)
            .map_err(|e| format!("Failed to read {}: {}", schema_path.display(), e))?;
        let schema: Value = serde_json::from_str(&schema_raw)
            .map_err(|e| format!("Invalid schema JSON in {}: {}", schema_path.display(), e))?;

        let format = schema
            .get("x-schemor-format")
            .and_then(|v| v.as_str())
            .unwrap_or("json")
            .to_string();
        let expected_ext = format_extension(&format);

        let mut docs: Vec<DocumentRecord> = Vec::new();
        let mut doc_entries: Vec<_> = fs::read_dir(&model_dir)
            .map_err(|e| format!("Failed to read {}: {}", model_dir.display(), e))?
            .flatten()
            .collect();
        doc_entries.sort_by_key(|e| e.file_name());

        let mut table_ids = HashSet::new();

        for doc_entry in doc_entries {
            let doc_path = doc_entry.path();
            if doc_path.is_dir() {
                continue;
            }
            let filename = match doc_path.file_name().and_then(|n| n.to_str()) {
                Some(f) => f.to_string(),
                None => continue,
            };
            if filename.ends_with(".schema.json")
                || filename.ends_with(".uischema.json")
                || filename.starts_with('.')
            {
                continue;
            }

            let ext = doc_path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if !matches!(ext.as_str(), "json" | "yaml" | "yml" | "md" | "markdown") {
                continue;
            }

            match read_document_file(&doc_path) {
                Ok((data, keys_sorted)) => {
                    let id = data
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let title = data
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();

                    let fallback_title = if title.is_empty() {
                        doc_path
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("untitled")
                            .to_string()
                    } else {
                        title.clone()
                    };

                    let expected_filename =
                        format!("{}.{}", slugify_title(&fallback_title), expected_ext);

                    let mut issues = Vec::new();

                    if !keys_sorted {
                        issues.push(ValidationIssue {
                            id: format!("{}::{}::unsorted", model, filename),
                            model: model.clone(),
                            filename: filename.clone(),
                            doc_id: if id.is_empty() { None } else { Some(id.clone()) },
                            doc_title: Some(fallback_title.clone()),
                            property: None,
                            category: ViolationCategory::UnsortedKeys,
                            message: "Object/frontmatter keys on disk are not sorted alphabetically."
                                .to_string(),
                            target_model: None,
                            dangling_uuid: None,
                        });
                    }

                    if !id.is_empty() {
                        id_occurrences
                            .entry(id.clone())
                            .or_default()
                            .push((model.clone(), filename.clone()));
                        table_ids.insert(id.clone());
                    }

                    docs.push(DocumentRecord {
                        model: model.clone(),
                        filename,
                        path: doc_path.to_string_lossy().to_string(),
                        format: format.clone(),
                        id,
                        title,
                        expected_filename,
                        data,
                        issues,
                        referenced_by: Vec::new(),
                    });
                }
                Err(parse_err) => {
                    let issue = ValidationIssue {
                        id: format!("{}::{}::parse", model, filename),
                        model: model.clone(),
                        filename: filename.clone(),
                        doc_id: None,
                        doc_title: Some(filename.clone()),
                        property: None,
                        category: ViolationCategory::ParseError,
                        message: parse_err,
                        target_model: None,
                        dangling_uuid: None,
                    };
                    docs.push(DocumentRecord {
                        model: model.clone(),
                        filename: filename.clone(),
                        path: doc_path.to_string_lossy().to_string(),
                        format: format.clone(),
                        id: String::new(),
                        title: filename.clone(),
                        expected_filename: filename,
                        data: Value::Object(Map::new()),
                        issues: vec![issue],
                        referenced_by: Vec::new(),
                    });
                }
            }
        }

        model_doc_ids.insert(model.clone(), table_ids);

        tables.push(TableInfo {
            name: model.clone(),
            format,
            schema_path: schema_path.to_string_lossy().to_string(),
            schema,
            documents: docs,
            error_count: 0,
            orphaned_images: Vec::new(),
        });
    }

    // Second pass: schema validation, system fields, duplicate IDs, slug sync, and reference checks
    let mut incoming_map: HashMap<(String, String), Vec<IncomingReference>> = HashMap::new();

    for table in &mut tables {
        let model = table.name.clone();
        let schema = &table.schema;

        let mut expected_slug_counts: HashMap<String, usize> = HashMap::new();
        for doc in &table.documents {
            *expected_slug_counts
                .entry(doc.expected_filename.clone())
                .or_insert(0) += 1;
        }

        for doc in &mut table.documents {
            // Skip further validation if file failed to parse
            if doc
                .issues
                .iter()
                .any(|i| i.category == ViolationCategory::ParseError)
            {
                continue;
            }

            let doc_title_opt = if doc.title.is_empty() {
                Some(doc.filename.clone())
            } else {
                Some(doc.title.clone())
            };
            let doc_id_opt = if doc.id.is_empty() {
                None
            } else {
                Some(doc.id.clone())
            };

            // 1. Check System Fields presence & UUID validity
            for sys_field in SYSTEM_FIELDS {
                let val_str = doc
                    .data
                    .get(sys_field)
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if val_str.is_empty() {
                    doc.issues.push(ValidationIssue {
                        id: format!("{}::{}::sys::{}", model, doc.filename, sys_field),
                        model: model.clone(),
                        filename: doc.filename.clone(),
                        doc_id: doc_id_opt.clone(),
                        doc_title: doc_title_opt.clone(),
                        property: Some(sys_field.to_string()),
                        category: ViolationCategory::ExternalFileDrift,
                        message: format!(
                            "Missing system field '{}' (can be auto-populated via Adopt & Normalize).",
                            sys_field
                        ),
                        target_model: None,
                        dangling_uuid: None,
                    });
                } else if sys_field == "id" && Uuid::parse_str(val_str).is_err() {
                    doc.issues.push(ValidationIssue {
                        id: format!("{}::{}::sys::invalid_uuid", model, doc.filename),
                        model: model.clone(),
                        filename: doc.filename.clone(),
                        doc_id: doc_id_opt.clone(),
                        doc_title: doc_title_opt.clone(),
                        property: Some("id".to_string()),
                        category: ViolationCategory::ExternalFileDrift,
                        message: format!("System field 'id' ('{}') is not a valid UUID.", val_str),
                        target_model: None,
                        dangling_uuid: None,
                    });
                }
            }

            // 2. Check Duplicate IDs
            if !doc.id.is_empty() {
                if let Some(locs) = id_occurrences.get(&doc.id) {
                    if locs.len() > 1 {
                        let others: Vec<String> = locs
                            .iter()
                            .filter(|(m, f)| !(m == &model && f == &doc.filename))
                            .map(|(m, f)| format!("{}/{}", m, f))
                            .collect();
                        doc.issues.push(ValidationIssue {
                            id: format!("{}::{}::dup_id", model, doc.filename),
                            model: model.clone(),
                            filename: doc.filename.clone(),
                            doc_id: doc_id_opt.clone(),
                            doc_title: doc_title_opt.clone(),
                            property: Some("id".to_string()),
                            category: ViolationCategory::DuplicateId,
                            message: format!(
                                "Duplicate UUID '{}' also used in: {}.",
                                doc.id,
                                others.join(", ")
                            ),
                            target_model: None,
                            dangling_uuid: None,
                        });
                    }
                }
            }

            // 3. Check Filename vs Title Slug Sync & Collisions
            if doc.filename != doc.expected_filename {
                doc.issues.push(ValidationIssue {
                    id: format!("{}::{}::slug_mismatch", model, doc.filename),
                    model: model.clone(),
                    filename: doc.filename.clone(),
                    doc_id: doc_id_opt.clone(),
                    doc_title: doc_title_opt.clone(),
                    property: Some("title".to_string()),
                    category: ViolationCategory::SlugMismatch,
                    message: format!(
                        "Filename '{}' does not match title slug '{}'.",
                        doc.filename, doc.expected_filename
                    ),
                    target_model: None,
                    dangling_uuid: None,
                });
            }

            if expected_slug_counts
                .get(&doc.expected_filename)
                .copied()
                .unwrap_or(0)
                > 1
            {
                doc.issues.push(ValidationIssue {
                    id: format!("{}::{}::slug_collision", model, doc.filename),
                    model: model.clone(),
                    filename: doc.filename.clone(),
                    doc_id: doc_id_opt.clone(),
                    doc_title: doc_title_opt.clone(),
                    property: Some("title".to_string()),
                    category: ViolationCategory::SlugMismatch,
                    message: format!(
                        "Multiple documents in '{}' resolve to the same slug filename '{}'.",
                        model, doc.expected_filename
                    ),
                    target_model: None,
                    dangling_uuid: None,
                });
            }

            // 4. Validate against JSON Schema & x-schemor-ref
            validate_document_against_schema(
                &model,
                &doc.filename,
                &doc_id_opt,
                &doc_title_opt,
                &doc.data,
                schema,
                &model_doc_ids,
                &mut doc.issues,
                &mut incoming_map,
            );
        }

        // Scan /<model>/images/ for orphaned images
        table.orphaned_images = scan_orphaned_images(project_root, &model, &table.documents);
    }

    // Attach `referenced_by` and compute error counts
    let mut all_issues = stranded_issues;
    let mut all_orphans = Vec::new();

    for table in &mut tables {
        let mut table_errors = 0usize;
        for doc in &mut table.documents {
            if !doc.id.is_empty() {
                if let Some(refs) = incoming_map.remove(&(table.name.clone(), doc.id.clone())) {
                    doc.referenced_by = refs;
                }
            }
            table_errors += doc.issues.len();
            all_issues.extend(doc.issues.clone());
        }
        table.error_count = table_errors;
        all_orphans.extend(table.orphaned_images.clone());
    }

    Ok(ProjectSnapshot {
        root_path: project_root.to_string_lossy().to_string(),
        config,
        tables,
        issues: all_issues,
        orphaned_images: all_orphans,
    })
}

#[allow(clippy::too_many_arguments)]
fn validate_document_against_schema(
    model: &str,
    filename: &str,
    doc_id: &Option<String>,
    doc_title: &Option<String>,
    data: &Value,
    schema: &Value,
    model_doc_ids: &HashMap<String, HashSet<String>>,
    issues: &mut Vec<ValidationIssue>,
    incoming_map: &mut HashMap<(String, String), Vec<IncomingReference>>,
) {
    let data_obj = match data.as_object() {
        Some(o) => o,
        None => return,
    };

    let props = schema.get("properties").and_then(|p| p.as_object());
    let required_list: HashSet<String> = schema
        .get("required")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();

    // Check required custom fields (system fields are already checked in step 1)
    for req_field in &required_list {
        if SYSTEM_FIELDS.contains(&req_field.as_str()) {
            continue;
        }
        let missing = match data_obj.get(req_field) {
            None | Some(Value::Null) => true,
            Some(Value::String(s)) if req_field != "body" && s.trim().is_empty() => true,
            _ => false,
        };
        if missing {
            issues.push(ValidationIssue {
                id: format!("{}::{}::req::{}", model, filename, req_field),
                model: model.to_string(),
                filename: filename.to_string(),
                doc_id: doc_id.clone(),
                doc_title: doc_title.clone(),
                property: Some(req_field.clone()),
                category: ViolationCategory::Schema,
                message: format!("Required property '{}' is missing or empty.", req_field),
                target_model: None,
                dangling_uuid: None,
            });
        }
    }

    // Check additionalProperties: false
    let disallow_additional = schema
        .get("additionalProperties")
        .and_then(|v| v.as_bool())
        .map(|b| !b)
        .unwrap_or(false);

    if disallow_additional {
        if let Some(props_map) = props {
            for key in data_obj.keys() {
                if !props_map.contains_key(key) && key != "body" {
                    issues.push(ValidationIssue {
                        id: format!("{}::{}::additional::{}", model, filename, key),
                        model: model.to_string(),
                        filename: filename.to_string(),
                        doc_id: doc_id.clone(),
                        doc_title: doc_title.clone(),
                        property: Some(key.clone()),
                        category: ViolationCategory::Schema,
                        message: format!(
                            "Property '{}' is not defined in {}.schema.json.",
                            key, model
                        ),
                        target_model: None,
                        dangling_uuid: None,
                    });
                }
            }
        }
    }

    let Some(props_map) = props else {
        return;
    };

    for (prop_name, prop_schema) in props_map {
        let Some(val) = data_obj.get(prop_name) else {
            continue;
        };
        if val.is_null() {
            continue;
        }

        // 1. Type check
        if let Some(expected_type) = prop_schema.get("type").and_then(|t| t.as_str()) {
            let type_ok = match expected_type {
                "string" => val.is_string(),
                "boolean" => val.is_boolean(),
                "number" => val.is_number(),
                "integer" => val.as_i64().is_some() || val.as_u64().is_some(),
                "array" => val.is_array(),
                "object" => val.is_object(),
                _ => true,
            };
            if !type_ok {
                issues.push(ValidationIssue {
                    id: format!("{}::{}::type::{}", model, filename, prop_name),
                    model: model.to_string(),
                    filename: filename.to_string(),
                    doc_id: doc_id.clone(),
                    doc_title: doc_title.clone(),
                    property: Some(prop_name.clone()),
                    category: ViolationCategory::Schema,
                    message: format!(
                        "Property '{}' expected type '{}', but found incompatible value.",
                        prop_name, expected_type
                    ),
                    target_model: None,
                    dangling_uuid: None,
                });
                continue;
            }
        }

        // 2. Enum check
        if let Some(enum_vals) = prop_schema.get("enum").and_then(|e| e.as_array()) {
            if !enum_vals.contains(val) {
                let allowed: Vec<String> = enum_vals
                    .iter()
                    .map(|v| v.as_str().unwrap_or(&v.to_string()).to_string())
                    .collect();
                issues.push(ValidationIssue {
                    id: format!("{}::{}::enum::{}", model, filename, prop_name),
                    model: model.to_string(),
                    filename: filename.to_string(),
                    doc_id: doc_id.clone(),
                    doc_title: doc_title.clone(),
                    property: Some(prop_name.clone()),
                    category: ViolationCategory::Schema,
                    message: format!(
                        "Property '{}' has invalid value {}. Allowed values: [{}].",
                        prop_name,
                        val,
                        allowed.join(", ")
                    ),
                    target_model: None,
                    dangling_uuid: None,
                });
            }
        }

        // 3. String constraints
        if let Some(s) = val.as_str() {
            if !SYSTEM_FIELDS.contains(&prop_name.as_str()) {
                if let Some(min_len) = prop_schema.get("minLength").and_then(|v| v.as_u64()) {
                    if (s.chars().count() as u64) < min_len {
                        issues.push(ValidationIssue {
                            id: format!("{}::{}::minlen::{}", model, filename, prop_name),
                            model: model.to_string(),
                            filename: filename.to_string(),
                            doc_id: doc_id.clone(),
                            doc_title: doc_title.clone(),
                            property: Some(prop_name.clone()),
                            category: ViolationCategory::Schema,
                            message: format!(
                                "Property '{}' must be at least {} characters.",
                                prop_name, min_len
                            ),
                            target_model: None,
                            dangling_uuid: None,
                        });
                    }
                }
                if let Some(max_len) = prop_schema.get("maxLength").and_then(|v| v.as_u64()) {
                    if (s.chars().count() as u64) > max_len {
                        issues.push(ValidationIssue {
                            id: format!("{}::{}::maxlen::{}", model, filename, prop_name),
                            model: model.to_string(),
                            filename: filename.to_string(),
                            doc_id: doc_id.clone(),
                            doc_title: doc_title.clone(),
                            property: Some(prop_name.clone()),
                            category: ViolationCategory::Schema,
                            message: format!(
                                "Property '{}' must be at most {} characters.",
                                prop_name, max_len
                            ),
                            target_model: None,
                            dangling_uuid: None,
                        });
                    }
                }
                if let Some(pattern) = prop_schema.get("pattern").and_then(|v| v.as_str()) {
                    if let Ok(re) = Regex::new(pattern) {
                        if !re.is_match(s) {
                            issues.push(ValidationIssue {
                                id: format!("{}::{}::pattern::{}", model, filename, prop_name),
                                model: model.to_string(),
                                filename: filename.to_string(),
                                doc_id: doc_id.clone(),
                                doc_title: doc_title.clone(),
                                property: Some(prop_name.clone()),
                                category: ViolationCategory::Schema,
                                message: format!(
                                    "Property '{}' does not match required pattern '{}'.",
                                    prop_name, pattern
                                ),
                                target_model: None,
                                dangling_uuid: None,
                            });
                        }
                    }
                }
            }
        }

        // 4. Number constraints
        if let Some(num) = val.as_f64() {
            if let Some(min_val) = prop_schema.get("minimum").and_then(|v| v.as_f64()) {
                if num < min_val {
                    issues.push(ValidationIssue {
                        id: format!("{}::{}::min::{}", model, filename, prop_name),
                        model: model.to_string(),
                        filename: filename.to_string(),
                        doc_id: doc_id.clone(),
                        doc_title: doc_title.clone(),
                        property: Some(prop_name.clone()),
                        category: ViolationCategory::Schema,
                        message: format!("Property '{}' must be >= {}.", prop_name, min_val),
                        target_model: None,
                        dangling_uuid: None,
                    });
                }
            }
            if let Some(max_val) = prop_schema.get("maximum").and_then(|v| v.as_f64()) {
                if num > max_val {
                    issues.push(ValidationIssue {
                        id: format!("{}::{}::max::{}", model, filename, prop_name),
                        model: model.to_string(),
                        filename: filename.to_string(),
                        doc_id: doc_id.clone(),
                        doc_title: doc_title.clone(),
                        property: Some(prop_name.clone()),
                        category: ViolationCategory::Schema,
                        message: format!("Property '{}' must be <= {}.", prop_name, max_val),
                        target_model: None,
                        dangling_uuid: None,
                    });
                }
            }
        }

        // 5. Relational References (x-schemor-ref)
        if let Some(target_model) = prop_schema.get("x-schemor-ref").and_then(|v| v.as_str()) {
            let target_ids = model_doc_ids.get(target_model);

            if let Some(single_ref) = val.as_str() {
                let trimmed = single_ref.trim();
                if !trimmed.is_empty() {
                    let exists = target_ids
                        .map(|set| set.contains(trimmed))
                        .unwrap_or(false);
                    if !exists {
                        issues.push(ValidationIssue {
                            id: format!(
                                "{}::{}::ref::{}::{}",
                                model, filename, prop_name, trimmed
                            ),
                            model: model.to_string(),
                            filename: filename.to_string(),
                            doc_id: doc_id.clone(),
                            doc_title: doc_title.clone(),
                            property: Some(prop_name.clone()),
                            category: ViolationCategory::Reference,
                            message: format!(
                                "Dangling reference in '{}': UUID '{}' does not exist in table '{}'.",
                                prop_name, trimmed, target_model
                            ),
                            target_model: Some(target_model.to_string()),
                            dangling_uuid: Some(trimmed.to_string()),
                        });
                    } else if let Some(src_id) = doc_id {
                        incoming_map
                            .entry((target_model.to_string(), trimmed.to_string()))
                            .or_default()
                            .push(IncomingReference {
                                source_model: model.to_string(),
                                source_doc_id: src_id.clone(),
                                source_title: doc_title
                                    .clone()
                                    .unwrap_or_else(|| filename.to_string()),
                                source_filename: filename.to_string(),
                                property: prop_name.clone(),
                                is_list: false,
                            });
                    }
                }
            } else if let Some(ref_array) = val.as_array() {
                for item in ref_array {
                    if let Some(ref_uuid) = item.as_str() {
                        let trimmed = ref_uuid.trim();
                        if trimmed.is_empty() {
                            continue;
                        }
                        let exists = target_ids
                            .map(|set| set.contains(trimmed))
                            .unwrap_or(false);
                        if !exists {
                            issues.push(ValidationIssue {
                                id: format!(
                                    "{}::{}::ref::{}::{}",
                                    model, filename, prop_name, trimmed
                                ),
                                model: model.to_string(),
                                filename: filename.to_string(),
                                doc_id: doc_id.clone(),
                                doc_title: doc_title.clone(),
                                property: Some(prop_name.clone()),
                                category: ViolationCategory::Reference,
                                message: format!(
                                    "Dangling reference in '{}': UUID '{}' does not exist in table '{}'.",
                                    prop_name, trimmed, target_model
                                ),
                                target_model: Some(target_model.to_string()),
                                dangling_uuid: Some(trimmed.to_string()),
                            });
                        } else if let Some(src_id) = doc_id {
                            incoming_map
                                .entry((target_model.to_string(), trimmed.to_string()))
                                .or_default()
                                .push(IncomingReference {
                                    source_model: model.to_string(),
                                    source_doc_id: src_id.clone(),
                                    source_title: doc_title
                                        .clone()
                                        .unwrap_or_else(|| filename.to_string()),
                                    source_filename: filename.to_string(),
                                    property: prop_name.clone(),
                                    is_list: true,
                                });
                        }
                    }
                }
            }
        }
    }
}

fn scan_orphaned_images(
    project_root: &Path,
    model: &str,
    documents: &[DocumentRecord],
) -> Vec<OrphanedImage> {
    let images_dir = project_root.join(model).join("images");
    if !images_dir.exists() || !images_dir.is_dir() {
        return Vec::new();
    }

    let doc_blobs: Vec<String> = documents
        .iter()
        .map(|d| serde_json::to_string(&d.data).unwrap_or_default())
        .collect();

    let mut orphans = Vec::new();
    if let Ok(entries) = fs::read_dir(&images_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if fname.starts_with('.') {
                continue;
            }
            let rel_path = format!("images/{}", fname);
            let is_referenced = doc_blobs
                .iter()
                .any(|blob| blob.contains(&rel_path) || blob.contains(fname));
            if !is_referenced {
                let size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
                orphans.push(OrphanedImage {
                    model: model.to_string(),
                    filename: fname.to_string(),
                    relative_path: rel_path,
                    absolute_path: path.to_string_lossy().to_string(),
                    size_bytes,
                });
            }
        }
    }
    orphans.sort_by(|a, b| a.filename.cmp(&b.filename));
    orphans
}

/// Adopts and normalizes a single file on disk (populates missing system fields, resolves duplicate UUIDs,
/// injects schema defaults for missing required fields, sorts keys alphabetically, and renames file to match title slug).
pub fn adopt_and_normalize_document(
    project_root: &Path,
    model: &str,
    filename: &str,
    author: &str,
) -> Result<String, String> {
    let _ = crate::git_merge::resolve_git_conflicts_in_project(project_root);
    let snapshot = scan_project(project_root)?;
    let table = snapshot
        .tables
        .iter()
        .find(|t| t.name == model)
        .ok_or_else(|| format!("Table '{}' not found", model))?;

    let mut used_ids: HashSet<String> = HashSet::new();
    for t in &snapshot.tables {
        for d in &t.documents {
            if !(t.name == model && d.filename == filename) && !d.id.is_empty() {
                used_ids.insert(d.id.clone());
            }
        }
    }

    let doc_path = project_root.join(model).join(filename);
    let (mut data, _) = read_document_file(&doc_path)?;
    let map = data
        .as_object_mut()
        .ok_or_else(|| "Document must be an object".to_string())?;

    let now = Local::now().to_rfc3339();
    let author_name = if author.trim().is_empty() {
        "user"
    } else {
        author.trim()
    };

    // 1. Ensure valid and unique UUIDv4 `id`
    let current_id = map
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    if current_id.is_empty()
        || Uuid::parse_str(&current_id).is_err()
        || used_ids.contains(&current_id)
    {
        map.insert("id".to_string(), Value::String(Uuid::new_v4().to_string()));
    }

    // 2. Ensure `title`
    let current_title = map
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let final_title = if current_title.is_empty() {
        let stem = doc_path
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("Untitled")
            .replace(['-', '_'], " ");
        let mut chars = stem.chars();
        let titled = match chars.next() {
            None => "Untitled".to_string(),
            Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
        };
        map.insert("title".to_string(), Value::String(titled.clone()));
        titled
    } else {
        current_title
    };

    // 3. Ensure audit timestamps & author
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
    if map
        .get("modified_on")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .is_empty()
    {
        map.insert("modified_on".to_string(), Value::String(now));
    }
    if map
        .get("modified_by")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .is_empty()
    {
        map.insert(
            "modified_by".to_string(),
            Value::String(author_name.to_string()),
        );
    }

    // 4. Migrate any cross-branch renamed properties (`x-schemor-renamed-from`) and populate defaults for missing properties from schema
    if let Some(props) = table.schema.get("properties").and_then(|p| p.as_object()) {
        for (prop_key, prop_def) in props {
            if let Some(old_key) = prop_def
                .get("x-schemor-renamed-from")
                .and_then(|v| v.as_str())
            {
                if let Some(old_val) = map.remove(old_key) {
                    if !map.contains_key(prop_key) {
                        map.insert(prop_key.clone(), old_val);
                    }
                }
            }
            if !map.contains_key(prop_key) {
                if let Some(def_val) = prop_def.get("default") {
                    map.insert(prop_key.clone(), def_val.clone());
                } else if prop_def.get("type").and_then(|t| t.as_str()) == Some("array") {
                    map.insert(prop_key.clone(), Value::Array(Vec::new()));
                }
            }
        }
    }

    if table.format == "md" && !map.contains_key("body") {
        map.insert("body".to_string(), Value::String(String::new()));
    }

    // 5. Write with sorted keys & sync filename slug
    let ext = format_extension(&table.format);
    let new_filename = format!("{}.{}", slugify_title(&final_title), ext);
    let new_path = project_root.join(model).join(&new_filename);

    let serialized = serialize_document(&data, &table.format)?;
    fs::write(&new_path, serialized)
        .map_err(|e| format!("Failed to write normalized document: {}", e))?;

    if new_filename != filename && doc_path.exists() {
        let _ = fs::remove_file(&doc_path);
    }

    Ok(new_filename)
}

/// Normalizes all documents in the project that have Git conflict markers, ExternalFileDrift, DuplicateId, SlugMismatch, or UnsortedKeys issues,
/// rescues stranded files from cross-branch table/title renames, and populates missing required schema defaults across all tables.
pub fn adopt_and_normalize_all(project_root: &Path, author: &str) -> Result<usize, String> {
    let merge_report = crate::git_merge::resolve_git_conflicts_in_project(project_root)?;
    let mut count = merge_report.resolved_files.len();

    // 1. Rescue stranded files left in `<old_model>/` after a cross-branch table rename (`x-schemor-renamed-from`)
    if let Ok(entries) = fs::read_dir(project_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let Some(model_name) = path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            let schema_path = path.join(format!("{}.schema.json", model_name));
            if !schema_path.exists() {
                continue;
            }
            if let Ok(raw) = fs::read_to_string(&schema_path) {
                if let Ok(schema_val) = serde_json::from_str::<Value>(&raw) {
                    if let Some(old_model) = schema_val
                        .get("x-schemor-renamed-from")
                        .and_then(|v| v.as_str())
                    {
                        let old_dir = project_root.join(old_model);
                        let old_schema = old_dir.join(format!("{}.schema.json", old_model));
                        if old_dir.exists() && old_dir.is_dir() && !old_schema.exists() {
                            if let Ok(old_entries) = fs::read_dir(&old_dir) {
                                for old_entry in old_entries.flatten() {
                                    let old_file = old_entry.path();
                                    if old_file.is_file() {
                                        if let Some(fname) =
                                            old_file.file_name().and_then(|n| n.to_str())
                                        {
                                            let dest = path.join(fname);
                                            if !dest.exists() {
                                                let _ = fs::rename(&old_file, &dest);
                                                count += 1;
                                            }
                                        }
                                    }
                                }
                            }
                            let _ = fs::remove_dir(&old_dir);
                        }
                    }
                }
            }
        }
    }

    // 2. Reconcile cross-branch document title renames where both `old-slug.<ext>` and `new-slug.<ext>`
    // exist in the same table with the exact same UUID `id` and `created_on`, and each filename matches its own title slug.
    let pre_snap = scan_project(project_root)?;
    for table in &pre_snap.tables {
        let mut by_id: HashMap<String, Vec<&DocumentRecord>> = HashMap::new();
        for doc in &table.documents {
            if !doc.id.is_empty() {
                by_id.entry(doc.id.clone()).or_default().push(doc);
            }
        }
        for (_id, group) in by_id {
            if group.len() == 2 {
                let d0 = group[0];
                let d1 = group[1];
                let c0 = d0
                    .data
                    .get("created_on")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let c1 = d1
                    .data
                    .get("created_on")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let both_match_own_slug = d0.filename == d0.expected_filename
                    && d1.filename == d1.expected_filename
                    && d0.title != d1.title;

                if !c0.is_empty() && c0 == c1 && both_match_own_slug {
                    // Determine which document has the newer `modified_on` timestamp (or keep `d1` if equal)
                    let m0 = d0
                        .data
                        .get("modified_on")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let m1 = d1
                        .data
                        .get("modified_on")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let (older, newer) = if m0 > m1 { (d1, d0) } else { (d0, d1) };

                    let (mut merged_obj, _) = crate::git_merge::merge_json_objects_3way(
                        None,
                        &newer.data,
                        &older.data,
                        "",
                    );
                    if let Some(map) = merged_obj.as_object_mut() {
                        map.insert("title".to_string(), Value::String(newer.title.clone()));
                    }
                    let serialized = serialize_document(&merged_obj, &table.format)?;
                    let newer_path = project_root.join(&table.name).join(&newer.filename);
                    let older_path = project_root.join(&table.name).join(&older.filename);
                    fs::write(&newer_path, serialized)
                        .map_err(|e| format!("Failed to write merged renamed doc: {}", e))?;
                    let _ = fs::remove_file(&older_path);
                    let _ = std::process::Command::new("git")
                        .current_dir(project_root)
                        .args([
                            "rm",
                            "-f",
                            &format!("{}/{}", table.name, older.filename),
                        ])
                        .output();
                    let _ = std::process::Command::new("git")
                        .current_dir(project_root)
                        .args(["add", &format!("{}/{}", table.name, newer.filename)])
                        .output();
                    count += 1;
                }
            }
        }
    }

    let snapshot = scan_project(project_root)?;
    let mut targets: BTreeMap<(String, String), ()> = BTreeMap::new();

    for issue in &snapshot.issues {
        if matches!(
            issue.category,
            ViolationCategory::ExternalFileDrift
                | ViolationCategory::DuplicateId
                | ViolationCategory::SlugMismatch
                | ViolationCategory::UnsortedKeys
                | ViolationCategory::Schema
        ) {
            targets.insert((issue.model.clone(), issue.filename.clone()), ());
        }
    }

    for (model, filename) in targets.keys() {
        let path = project_root.join(model).join(filename);
        if path.exists() {
            adopt_and_normalize_document(project_root, model, filename, author)?;
            count += 1;
        }
    }
    Ok(count)
}

