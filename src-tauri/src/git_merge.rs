use crate::migration::ensure_system_fields_in_schema;
use crate::storage::{
    write_sorted_json_file, write_sorted_json_file, yaml_to_json_preserving_order,
    yaml_to_json_preserving_order,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::collections::BTreeSet;
use std::fs;
use std::path::Path;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileConflictResolution {
    pub relative_path: String,
    pub auto_resolved: bool,
    pub conflicting_properties: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitMergeReport {
    pub resolved_files: Vec<FileConflictResolution>,
    pub unresolved_conflicts: Vec<FileConflictResolution>,
}

/// Checks whether raw file text contains standard Git conflict markers.
pub fn has_git_conflict_markers(raw: &str) -> bool {
    let norm = raw.replace("\r\n", "\n");
    (norm.starts_with("<<<<<<< ") || norm.contains("\n<<<<<<< "))
        && norm.contains("\n=======\n")
        && norm.contains("\n>>>>>>> ")
}

/// Reconstructs `(base_optional, ours, theirs)` full file texts from a file containing Git conflict markers.
/// Supports both standard 2-way markers (`<<<<<<<`, `=======`, `>>>>>>>`) and diff3 3-way markers (`|||||||`).
pub fn extract_conflict_sides(raw: &str) -> Option<(Option<String>, String, String)> {
    if !has_git_conflict_markers(raw) {
        return None;
    }

    let normalized = raw.replace("\r\n", "\n");
    let mut base_lines: Vec<&str> = Vec::new();
    let mut ours_lines: Vec<&str> = Vec::new();
    let mut theirs_lines: Vec<&str> = Vec::new();
    let mut saw_base_marker = false;

    #[derive(PartialEq, Eq)]
    enum State {
        Normal,
        Ours,
        Base,
        Theirs,
    }

    let mut state = State::Normal;

    for line in normalized.lines() {
        match state {
            State::Normal => {
                if line.starts_with("<<<<<<< ") || line == "<<<<<<<" {
                    state = State::Ours;
                } else {
                    base_lines.push(line);
                    ours_lines.push(line);
                    theirs_lines.push(line);
                }
            }
            State::Ours => {
                if line.starts_with("||||||| ") || line == "|||||||" {
                    saw_base_marker = true;
                    state = State::Base;
                } else if line == "=======" {
                    state = State::Theirs;
                } else {
                    ours_lines.push(line);
                }
            }
            State::Base => {
                if line == "=======" {
                    state = State::Theirs;
                } else {
                    base_lines.push(line);
                }
            }
            State::Theirs => {
                if line.starts_with(">>>>>>> ") || line == ">>>>>>>" {
                    state = State::Normal;
                } else {
                    theirs_lines.push(line);
                }
            }
        }
    }

    if state != State::Normal {
        return None;
    }

    let mut ours_out = ours_lines.join("\n");
    ours_out.push('\n');
    let mut theirs_out = theirs_lines.join("\n");
    theirs_out.push('\n');

    let base_out = if saw_base_marker {
        let mut b = base_lines.join("\n");
        b.push('\n');
        Some(b)
    } else {
        None
    };

    Some((base_out, ours_out, theirs_out))
}

/// Parses a document string in `.json`, `.yaml`, or `.md` format into a `Value::Object`.
pub fn parse_document_str(raw: &str, ext: &str) -> Result<Value, String> {
    match ext {
        "json" => serde_json::from_str::<Value>(raw)
            .map_err(|e| format!("Invalid JSON side in merge: {}", e)),
        "yaml" | "yml" => {
            let y: serde_yaml::Value = serde_yaml::from_str(raw)
                .map_err(|e| format!("Invalid YAML side in merge: {}", e))?;
            yaml_to_json_preserving_order(y)
        }
        "md" | "markdown" => {
            let normalized = raw.replace("\r\n", "\n");
            if let Some(after_open) = normalized.strip_prefix("---\n") {
                if let Some(end_idx) = after_open.find("\n---\n").or_else(|| {
                    if after_open.ends_with("\n---") {
                        Some(after_open.len() - 4)
                    } else {
                        None
                    }
                }) {
                    let yaml_part = &after_open[..end_idx];
                    let body_start = end_idx + 5;
                    let body_part = if body_start <= after_open.len() {
                        after_open[body_start..]
                            .trim_start_matches('\n')
                            .to_string()
                    } else {
                        String::new()
                    };
                    let yaml_val: serde_yaml::Value = if yaml_part.trim().is_empty() {
                        serde_yaml::Value::Mapping(Default::default())
                    } else {
                        serde_yaml::from_str(yaml_part)
                            .map_err(|e| format!("Invalid YAML frontmatter in merge: {}", e))?
                    };
                    let mut obj_val = yaml_to_json_preserving_order(yaml_val)?;
                    if let Some(map) = obj_val.as_object_mut() {
                        map.insert("body".to_string(), Value::String(body_part));
                        return Ok(sort_json_value(&obj_val));
                    }
                }
            }
            let mut map = Map::new();
            map.insert("body".to_string(), Value::String(normalized));
            Ok(Value::Object(map))
        }
        other => Err(format!("Unsupported extension '{}'", other)),
    }
}

/// Performs a 3-way text merge on Markdown `body` strings using `git merge-file -p` when available.
fn merge_markdown_body_3way(
    base_body: Option<&str>,
    ours_body: &str,
    theirs_body: &str,
) -> (String, bool) {
    if ours_body == theirs_body {
        return (ours_body.to_string(), false);
    }
    if let Some(b) = base_body {
        if ours_body == b {
            return (theirs_body.to_string(), false);
        }
        if theirs_body == b {
            return (ours_body.to_string(), false);
        }

        // Use a temporary directory and `git merge-file -p` for true 3-way prose merging
        if let Ok(dir) = std::env::temp_dir().canonicalize() {
            let uid = uuid::Uuid::new_v4().to_string();
            let p_base = dir.join(format!("schemor_base_{}.md", uid));
            let p_ours = dir.join(format!("schemor_ours_{}.md", uid));
            let p_theirs = dir.join(format!("schemor_theirs_{}.md", uid));

            let _ = fs::write(&p_base, b);
            let _ = fs::write(&p_ours, ours_body);
            let _ = fs::write(&p_theirs, theirs_body);

            let output = Command::new("git")
                .args([
                    "merge-file",
                    "-p",
                    p_ours.to_str().unwrap_or(""),
                    p_base.to_str().unwrap_or(""),
                    p_theirs.to_str().unwrap_or(""),
                ])
                .output();

            let _ = fs::remove_file(&p_base);
            let _ = fs::remove_file(&p_ours);
            let _ = fs::remove_file(&p_theirs);

            if let Ok(out) = output {
                let merged_text = String::from_utf8_lossy(&out.stdout).to_string();
                let had_conflict = !out.status.success();
                return (merged_text, had_conflict);
            }
        }
    }

    // Fallback when no base is available: if one is a prefix/substring of the other, take the longer one
    if theirs_body.contains(ours_body.trim()) {
        return (theirs_body.to_string(), false);
    }
    if ours_body.contains(theirs_body.trim()) {
        return (ours_body.to_string(), false);
    }

    (ours_body.to_string(), true)
}

/// Performs a 3-way set merge on arrays of strings/primitives (such as UUID reference lists, `required`, or `enum`).
fn merge_string_arrays_3way(
    base_arr: Option<&Vec<Value>>,
    ours_arr: &Vec<Value>,
    theirs_arr: &Vec<Value>,
    sort_elements: bool,
) -> Value {
    let base_set: BTreeSet<String> = base_arr
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let ours_set: BTreeSet<String> = ours_arr
        .iter()
        .filter_map(|v| v.as_str().map(|s| s.to_string()))
        .collect();
    let theirs_set: BTreeSet<String> = theirs_arr
        .iter()
        .filter_map(|v| v.as_str().map(|s| s.to_string()))
        .collect();

    // Start with all items present in either `ours` or `theirs`
    let mut union_items: Vec<String> = Vec::new();
    for item in ours_arr.iter().chain(theirs_arr.iter()) {
        if let Some(s) = item.as_str() {
            if !union_items.contains(&s.to_string()) {
                union_items.push(s.to_string());
            }
        }
    }

    // Remove items that were present in `base` but explicitly deleted in either `ours` or `theirs`
    if base_arr.is_some() {
        union_items.retain(|item| {
            let in_base = base_set.contains(item);
            let removed_in_ours = in_base && !ours_set.contains(item);
            let removed_in_theirs = in_base && !theirs_set.contains(item);
            !(removed_in_ours || removed_in_theirs)
        });
    }

    if sort_elements {
        union_items.sort();
    }

    Value::Array(union_items.into_iter().map(Value::String).collect())
}

/// Structurally 3-way merges two JSON objects (`ours` and `theirs`) against an optional `base` ancestor.
/// Returns `(merged_sorted_value, list_of_conflicting_property_paths)`.
pub fn merge_json_objects_3way(
    base: Option<&Value>,
    ours: &Value,
    theirs: &Value,
    prefix: &str,
) -> (Value, Vec<String>) {
    let empty_map = Map::new();
    let base_map = base.and_then(|v| v.as_object());
    let ours_map = ours.as_object().unwrap_or(&empty_map);
    let theirs_map = theirs.as_object().unwrap_or(&empty_map);

    let mut all_keys: BTreeSet<String> = BTreeSet::new();
    if let Some(bm) = base_map {
        all_keys.extend(bm.keys().cloned());
    }
    all_keys.extend(ours_map.keys().cloned());
    all_keys.extend(theirs_map.keys().cloned());

    let mut merged = Map::new();
    let mut conflicts: Vec<String> = Vec::new();

    // Determine which side has the newer `modified_on` timestamp so `modified_on` and `modified_by` never conflict!
    let ours_mod = ours_map
        .get("modified_on")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let theirs_mod = theirs_map
        .get("modified_on")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    let prefer_theirs_audit = theirs_mod > ours_mod;

    for key in all_keys {
        let prop_path = if prefix.is_empty() {
            key.clone()
        } else {
            format!("{}.{}", prefix, key)
        };

        // System audit fields `modified_on` and `modified_by` auto-resolve to the latest edit
        if key == "modified_on" || key == "modified_by" {
            let chosen = if prefer_theirs_audit {
                theirs_map.get(&key).or_else(|| ours_map.get(&key))
            } else {
                ours_map.get(&key).or_else(|| theirs_map.get(&key))
            };
            if let Some(v) = chosen {
                merged.insert(key, v.clone());
            }
            continue;
        }

        // System audit fields `created_on` and `created_by` auto-resolve to the earliest creation timestamp
        if key == "created_on" || key == "created_by" {
            let chosen = ours_map.get(&key).or_else(|| theirs_map.get(&key));
            if let Some(v) = chosen {
                merged.insert(key, v.clone());
            }
            continue;
        }

        let b_val = base_map.and_then(|m| m.get(&key));
        let o_val = ours_map.get(&key);
        let t_val = theirs_map.get(&key);

        match (b_val, o_val, t_val) {
            (_, Some(o), Some(t)) if o == t => {
                merged.insert(key, o.clone());
            }
            (Some(b), Some(o), Some(t)) if o == b => {
                // Only `theirs` modified this property
                merged.insert(key, t.clone());
            }
            (Some(b), Some(o), Some(t)) if t == b => {
                // Only `ours` modified this property
                merged.insert(key, o.clone());
            }
            (Some(b), Some(o), None) if o == b => {
                // Deleted in `theirs` and unchanged in `ours` -> omit
            }
            (Some(b), None, Some(t)) if t == b => {
                // Deleted in `ours` and unchanged in `theirs` -> omit
            }
            (None, Some(o), None) => {
                // Added in `ours` only
                merged.insert(key, o.clone());
            }
            (None, None, Some(t)) => {
                // Added in `theirs` only
                merged.insert(key, t.clone());
            }
            (_, Some(o), Some(t)) => {
                // Both `ours` and `theirs` added or modified `key` to different values!
                if key == "body" && o.is_string() && t.is_string() {
                    let (merged_body, had_conflict) = merge_markdown_body_3way(
                        b_val.and_then(|v| v.as_str()),
                        o.as_str().unwrap_or(""),
                        t.as_str().unwrap_or(""),
                    );
                    merged.insert(key, Value::String(merged_body));
                    if had_conflict {
                        conflicts.push(prop_path);
                    }
                } else if o.is_object() && t.is_object() {
                    let (sub_merged, sub_conflicts) =
                        merge_json_objects_3way(b_val, o, t, &prop_path);
                    merged.insert(key, sub_merged);
                    conflicts.extend(sub_conflicts);
                } else if let (Some(o_arr), Some(t_arr)) = (o.as_array(), t.as_array()) {
                    let all_strings = o_arr.iter().chain(t_arr.iter()).all(|v| v.is_string());
                    if all_strings {
                        let sort_elems = key == "required";
                        let merged_arr = merge_string_arrays_3way(
                            b_val.and_then(|v| v.as_array()),
                            o_arr,
                            t_arr,
                            sort_elems,
                        );
                        merged.insert(key, merged_arr);
                    } else {
                        merged.insert(key, o.clone());
                        conflicts.push(prop_path);
                    }
                } else {
                    // True scalar property conflict (both branches changed the same field to different values)
                    merged.insert(key, o.clone());
                    conflicts.push(prop_path);
                }
            }
            (_, Some(o), None) => {
                // Modified in `ours` but deleted in `theirs`
                merged.insert(key, o.clone());
                conflicts.push(prop_path);
            }
            (_, None, Some(t)) => {
                // Deleted in `ours` but modified in `theirs`
                merged.insert(key, t.clone());
                conflicts.push(prop_path);
            }
            (_, None, None) => {}
        }
    }

    (sort_json_value(&Value::Object(merged)), conflicts)
}

/// Attempts to query Git's index stage 1 (`:1:<rel_path>`) for the common merge-base content of a conflicted file.
fn query_git_stage1_base(project_root: &Path, file_path: &Path) -> Option<String> {
    let rel = file_path.strip_prefix(project_root).ok()?;
    let rel_slash = rel.to_string_lossy().replace('\\', "/");
    let spec = format!(":1:{}", rel_slash);
    let output = Command::new("git")
        .current_dir(project_root)
        .args(["show", &spec])
        .output()
        .ok()?;
    if output.status.success() {
        Some(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        None
    }
}

/// Scans the entire project for any `.json`, `.yaml`, `.md`, or `.schema.json` files containing Git conflict markers,
/// structurally 3-way merges them, writes the sorted result back to disk, and stages cleanly resolved files.
pub fn resolve_git_conflicts_in_project(project_root: &Path) -> Result<GitMergeReport, String> {
    let mut resolved_files = Vec::new();
    let mut unresolved_conflicts = Vec::new();

    let mut candidate_files = Vec::new();
    if project_root.join("schemor.json").exists() {
        candidate_files.push(project_root.join("schemor.json"));
    }

    if let Ok(entries) = fs::read_dir(project_root) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                if name.starts_with('.') {
                    continue;
                }
                if let Ok(sub_entries) = fs::read_dir(&path) {
                    for sub in sub_entries.flatten() {
                        let sp = sub.path();
                        if sp.is_file() {
                            candidate_files.push(sp);
                        }
                    }
                }
            }
        }
    }

    for file_path in candidate_files {
        let Ok(raw) = fs::read_to_string(&file_path) else {
            continue;
        };
        if !has_git_conflict_markers(&raw) {
            continue;
        }

        let rel_path = file_path
            .strip_prefix(project_root)
            .unwrap_or(&file_path)
            .to_string_lossy()
            .replace('\\', "/");

        let Some((inline_base, ours_str, theirs_str)) = extract_conflict_sides(&raw) else {
            unresolved_conflicts.push(FileConflictResolution {
                relative_path: rel_path,
                auto_resolved: false,
                conflicting_properties: vec!["<malformed-conflict-markers>".to_string()],
            });
            continue;
        };

        let base_str = inline_base.or_else(|| query_git_stage1_base(project_root, &file_path));

        let ext = file_path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("json")
            .to_ascii_lowercase();
        let is_schema = file_path
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| n.ends_with(".schema.json"))
            .unwrap_or(false);

        let ours_val = parse_document_str(&ours_str, &ext)?;
        let theirs_val = parse_document_str(&theirs_str, &ext)?;
        let base_val = base_str
            .as_deref()
            .and_then(|b| parse_document_str(b, &ext).ok());

        // Check for `add/add` collision where two branches independently created two DIFFERENT documents
        // (with distinct non-empty UUID `id`s) that happened to share the same `<title-slug>.<ext>` filename.
        let is_config = file_path.file_name().and_then(|n| n.to_str()) == Some("schemor.json");
        if !is_schema && !is_config && base_val.is_none() {
            let ours_id = ours_val
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let theirs_id = theirs_val
                .get("id")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if !ours_id.is_empty() && !theirs_id.is_empty() && ours_id != theirs_id {
                // Keep `ours_val` at `file_path`
                let ours_sorted = sort_json_value(&ours_val);
                let ours_serialized = serialize_document(&ours_sorted, &ext)?;
                fs::write(&file_path, ours_serialized)
                    .map_err(|e| format!("Failed to write ours file {}: {}", rel_path, e))?;

                // Disambiguate `theirs_val` into `<slug>-2.<ext>` (or next available suffix) so BOTH documents and their UUIDs survive!
                let parent_dir = file_path.parent().unwrap_or(project_root);
                let base_title = theirs_val
                    .get("title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Untitled")
                    .trim()
                    .to_string();
                let mut suffix = 2usize;
                let (new_title, new_path) = loop {
                    let candidate_title = format!("{} {}", base_title, suffix);
                    let candidate_fname = format!("{}.{}", slugify_title(&candidate_title), ext);
                    let candidate_path = parent_dir.join(&candidate_fname);
                    if !candidate_path.exists() {
                        break (candidate_title, candidate_path);
                    }
                    suffix += 1;
                };

                let mut theirs_disambiguated = theirs_val.clone();
                if let Some(t_map) = theirs_disambiguated.as_object_mut() {
                    t_map.insert("title".to_string(), Value::String(new_title));
                }
                let theirs_sorted = sort_json_value(&theirs_disambiguated);
                let theirs_serialized = serialize_document(&theirs_sorted, &ext)?;
                fs::write(&new_path, theirs_serialized)
                    .map_err(|e| format!("Failed to write disambiguated theirs file: {}", e))?;

                let new_rel_path = new_path
                    .strip_prefix(project_root)
                    .unwrap_or(&new_path)
                    .to_string_lossy()
                    .replace('\\', "/");

                let _ = Command::new("git")
                    .current_dir(project_root)
                    .args(["add", &rel_path, &new_rel_path])
                    .output();

                resolved_files.push(FileConflictResolution {
                    relative_path: rel_path,
                    auto_resolved: true,
                    conflicting_properties: Vec::new(),
                });
                resolved_files.push(FileConflictResolution {
                    relative_path: new_rel_path,
                    auto_resolved: true,
                    conflicting_properties: Vec::new(),
                });
                continue;
            }
        }

        let (mut merged_val, conflicts) =
            merge_json_objects_3way(base_val.as_ref(), &ours_val, &theirs_val, "");

        if is_schema {
            let model_name = file_path
                .parent()
                .and_then(|p| p.file_name())
                .and_then(|n| n.to_str())
                .unwrap_or("model");
            ensure_system_fields_in_schema(&mut merged_val, model_name);
            write_sorted_json_file(&file_path, &merged_val)?;
        } else if file_path.file_name().and_then(|n| n.to_str()) == Some("schemor.json") {
            write_sorted_json_file(&file_path, &merged_val)?;
        } else {
            let serialized = serialize_document(&merged_val, &ext)?;
            fs::write(&file_path, serialized)
                .map_err(|e| format!("Failed to write merged file {}: {}", rel_path, e))?;
        }

        if conflicts.is_empty() {
            // Stage cleanly auto-merged file in Git if inside a Git working tree
            let _ = Command::new("git")
                .current_dir(project_root)
                .args(["add", &rel_path])
                .output();

            resolved_files.push(FileConflictResolution {
                relative_path: rel_path,
                auto_resolved: true,
                conflicting_properties: Vec::new(),
            });
        } else {
            unresolved_conflicts.push(FileConflictResolution {
                relative_path: rel_path,
                auto_resolved: false,
                conflicting_properties: conflicts,
            });
        }
    }

    Ok(GitMergeReport {
        resolved_files,
        unresolved_conflicts,
    })
}
