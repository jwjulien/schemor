use crate::models::{ProjectConfig, UserSettings};
use base64::Engine;
use serde_json::{Map, Value};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Recursively sorts all object keys in a `serde_json::Value` in strict alphabetical order.
pub fn sort_json_value(value: &Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut sorted_keys: Vec<&String> = map.keys().collect();
            sorted_keys.sort();
            let mut new_map = Map::new();
            for k in sorted_keys {
                if let Some(v) = map.get(k) {
                    new_map.insert(k.clone(), sort_json_value(v));
                }
            }
            Value::Object(new_map)
        }
        Value::Array(arr) => Value::Array(arr.iter().map(sort_json_value).collect()),
        _ => value.clone(),
    }
}

/// Checks whether all object keys at every nesting level in `value` are already sorted alphabetically.
pub fn are_keys_sorted(value: &Value) -> bool {
    match value {
        Value::Object(map) => {
            let keys: Vec<&String> = map.keys().collect();
            for pair in keys.windows(2) {
                if pair[0] > pair[1] {
                    return false;
                }
            }
            map.values().all(are_keys_sorted)
        }
        Value::Array(arr) => arr.iter().all(are_keys_sorted),
        _ => true,
    }
}

/// Converts a `serde_yaml::Value` into a `serde_json::Value` while preserving key order from disk.
pub fn yaml_to_json_preserving_order(yaml_val: serde_yaml::Value) -> Result<Value, String> {
    match yaml_val {
        serde_yaml::Value::Null => Ok(Value::Null),
        serde_yaml::Value::Bool(b) => Ok(Value::Bool(b)),
        serde_yaml::Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Ok(Value::Number(i.into()))
            } else if let Some(u) = n.as_u64() {
                Ok(Value::Number(u.into()))
            } else if let Some(f) = n.as_f64() {
                serde_json::Number::from_f64(f)
                    .map(Value::Number)
                    .ok_or_else(|| "Invalid float in YAML".to_string())
            } else {
                Err("Unsupported number in YAML".to_string())
            }
        }
        serde_yaml::Value::String(s) => Ok(Value::String(s)),
        serde_yaml::Value::Sequence(seq) => {
            let mut vec = Vec::with_capacity(seq.len());
            for item in seq {
                vec.push(yaml_to_json_preserving_order(item)?);
            }
            Ok(Value::Array(vec))
        }
        serde_yaml::Value::Mapping(mapping) => {
            let mut map = Map::new();
            for (k, v) in mapping {
                let key_str = match k {
                    serde_yaml::Value::String(s) => s,
                    other => serde_yaml::to_string(&other)
                        .unwrap_or_default()
                        .trim()
                        .to_string(),
                };
                map.insert(key_str, yaml_to_json_preserving_order(v)?);
            }
            Ok(Value::Object(map))
        }
        serde_yaml::Value::Tagged(tagged) => yaml_to_json_preserving_order(tagged.value),
    }
}

/// Sanitizes a document title into a safe lowercase filename slug (`a-z0-9-`).
pub fn slugify_title(title: &str) -> String {
    let mut slug = String::with_capacity(title.len());
    let mut prev_hyphen = false;

    for ch in title.chars() {
        if ch.is_ascii_alphanumeric() {
            slug.push(ch.to_ascii_lowercase());
            prev_hyphen = false;
        } else if !prev_hyphen && !slug.is_empty() {
            slug.push('-');
            prev_hyphen = true;
        }
    }

    while slug.ends_with('-') {
        slug.pop();
    }

    if slug.is_empty() {
        "untitled".to_string()
    } else {
        slug
    }
}

pub fn format_extension(format: &str) -> &'static str {
    match format {
        "yaml" | "yml" => "yaml",
        "md" | "markdown" => "md",
        _ => "json",
    }
}

/// Parses a document file (`.json`, `.yaml`/`.yml`, or `.md` with YAML frontmatter) into a `Value::Object`.
/// Returns `(parsed_object, keys_were_sorted)`.
pub fn read_document_file(path: &Path) -> Result<(Value, bool), String> {
    let raw = fs::read_to_string(path)
        .map_err(|e| format!("Failed to read {}: {}", path.display(), e))?;
    if crate::git_merge::has_git_conflict_markers(&raw) {
        return Err(format!(
            "Git merge conflict markers detected in {} (can be structurally auto-merged via Adopt & Normalize).",
            path.display()
        ));
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    match ext.as_str() {
        "json" => {
            let val: Value = serde_json::from_str(&raw)
                .map_err(|e| format!("Invalid JSON in {}: {}", path.display(), e))?;
            if !val.is_object() {
                return Err(format!("Root of {} must be a JSON object", path.display()));
            }
            let sorted = are_keys_sorted(&val);
            Ok((val, sorted))
        }
        "yaml" | "yml" => {
            let yaml_val: serde_yaml::Value = serde_yaml::from_str(&raw)
                .map_err(|e| format!("Invalid YAML in {}: {}", path.display(), e))?;
            let val = yaml_to_json_preserving_order(yaml_val)?;
            if !val.is_object() {
                return Err(format!("Root of {} must be a YAML mapping", path.display()));
            }
            let sorted = are_keys_sorted(&val);
            Ok((val, sorted))
        }
        "md" | "markdown" => parse_markdown_frontmatter(&raw, path),
        other => Err(format!("Unsupported file extension '.{}'", other)),
    }
}

fn parse_markdown_frontmatter(raw: &str, path: &Path) -> Result<(Value, bool), String> {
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
            let body_start = end_idx + 5; // skip "\n---\n"
            let body_part = if body_start <= after_open.len() {
                after_open[body_start..].trim_start_matches('\n').to_string()
            } else {
                String::new()
            };

            let yaml_val: serde_yaml::Value = if yaml_part.trim().is_empty() {
                serde_yaml::Value::Mapping( Default::default() )
            } else {
                serde_yaml::from_str(yaml_part)
                    .map_err(|e| format!("Invalid YAML frontmatter in {}: {}", path.display(), e))?
            };

            let mut obj_val = yaml_to_json_preserving_order(yaml_val)?;
            let sorted = are_keys_sorted(&obj_val);
            if let Some(map) = obj_val.as_object_mut() {
                map.insert("body".to_string(), Value::String(body_part));
                Ok((sort_json_value(&obj_val), sorted))
            } else {
                Err(format!(
                    "Frontmatter in {} must be a YAML mapping",
                    path.display()
                ))
            }
        } else {
            // No closing frontmatter delimiter; treat entire file as body
            let mut map = Map::new();
            map.insert("body".to_string(), Value::String(normalized));
            Ok((Value::Object(map), true))
        }
    } else {
        // Markdown file without frontmatter (e.g., created externally by an AI or user)
        let mut map = Map::new();
        map.insert("body".to_string(), Value::String(normalized));
        Ok((Value::Object(map), false))
    }
}

/// Serializes a document `Value::Object` into `.json`, `.yaml`, or `.md` with alphabetically sorted keys.
pub fn serialize_document(data: &Value, format: &str) -> Result<String, String> {
    let sorted = sort_json_value(data);
    match format {
        "json" => {
            let mut s = serde_json::to_string_pretty(&sorted)
                .map_err(|e| format!("JSON serialization error: {}", e))?;
            s.push('\n');
            Ok(s)
        }
        "yaml" | "yml" => {
            let s = serde_yaml::to_string(&sorted)
                .map_err(|e| format!("YAML serialization error: {}", e))?;
            Ok(s)
        }
        "md" | "markdown" => {
            let obj = sorted
                .as_object()
                .ok_or_else(|| "Document data must be a JSON object".to_string())?;
            let mut frontmatter_map = Map::new();
            let mut body_text = String::new();

            for (k, v) in obj {
                if k == "body" {
                    body_text = v.as_str().unwrap_or("").to_string();
                } else {
                    frontmatter_map.insert(k.clone(), v.clone());
                }
            }

            let yaml_frontmatter = serde_yaml::to_string(&Value::Object(frontmatter_map))
                .map_err(|e| format!("YAML frontmatter serialization error: {}", e))?;

            let mut out = String::new();
            out.push_str("---\n");
            out.push_str(yaml_frontmatter.trim_end());
            out.push_str("\n---\n\n");
            out.push_str(body_text.trim_end());
            out.push('\n');
            Ok(out)
        }
        other => Err(format!("Unsupported format '{}'", other)),
    }
}

/// Writes any JSON value (`schemor.json` or `<model>.schema.json`) with alphabetically sorted keys.
pub fn write_sorted_json_file(path: &Path, value: &Value) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory {}: {}", parent.display(), e))?;
    }
    let sorted = sort_json_value(value);
    let mut text = serde_json::to_string_pretty(&sorted)
        .map_err(|e| format!("Failed to serialize JSON: {}", e))?;
    text.push('\n');
    fs::write(path, text).map_err(|e| format!("Failed to write {}: {}", path.display(), e))
}

pub fn load_project_config(project_root: &Path) -> Result<ProjectConfig, String> {
    let config_path = project_root.join("schemor.json");
    if !config_path.exists() {
        let default_name = project_root
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Schemor Project")
            .to_string();
        let cfg = ProjectConfig {
            name: default_name,
            schema_version: 1,
            shared_properties: BTreeMap::new(),
        };
        save_project_config(project_root, &cfg)?;
        return Ok(cfg);
    }

    let raw = fs::read_to_string(&config_path)
        .map_err(|e| format!("Failed to read schemor.json: {}", e))?;
    serde_json::from_str(&raw).map_err(|e| format!("Invalid schemor.json: {}", e))
}

pub fn save_project_config(project_root: &Path, config: &ProjectConfig) -> Result<(), String> {
    let config_path = project_root.join("schemor.json");
    let val = serde_json::to_value(config)
        .map_err(|e| format!("Failed to serialize project config: {}", e))?;
    write_sorted_json_file(&config_path, &val)
}

fn user_settings_path() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("schemor").join("settings.json")
}

fn detect_default_author() -> String {
    if let Ok(output) = Command::new("git").args(["config", "user.name"]).output() {
        if output.status.success() {
            let name = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !name.is_empty() {
                return name;
            }
        }
    }
    std::env::var("USERNAME")
        .or_else(|_| std::env::var("USER"))
        .unwrap_or_else(|_| "user".to_string())
}

pub fn detect_default_docs_project() -> Option<String> {
    let cwd = std::env::current_dir().ok()?;
    let candidates = [
        cwd.join("docs"),
        cwd.parent().map(|p| p.join("docs")).unwrap_or_default(),
    ];
    for candidate in candidates {
        if candidate.join("schemor.json").exists() {
            return Some(candidate.to_string_lossy().to_string());
        }
    }
    None
}

pub fn load_user_settings() -> UserSettings {
    let path = user_settings_path();
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(mut settings) = serde_json::from_str::<UserSettings>(&raw) {
            if settings.author.trim().is_empty() {
                settings.author = detect_default_author();
            }
            if settings.recent_projects.is_empty() {
                if let Some(default_proj) = detect_default_docs_project() {
                    settings.recent_projects.push(default_proj);
                }
            }
            return settings;
        }
    }

    let mut recent = Vec::new();
    if let Some(default_proj) = detect_default_docs_project() {
        recent.push(default_proj);
    }

    let settings = UserSettings {
        author: detect_default_author(),
        recent_projects: recent,
        theme: "dark".to_string(),
    };
    let _ = save_user_settings(&settings);
    settings
}

pub fn save_user_settings(settings: &UserSettings) -> Result<(), String> {
    let path = user_settings_path();
    let val = serde_json::to_value(settings)
        .map_err(|e| format!("Failed to serialize user settings: {}", e))?;
    write_sorted_json_file(&path, &val)
}

/// Saves an image (from base64 data or source path) into `<project_root>/<model>/images/<sanitized-name>.<ext>`
/// and returns its relative path `"images/<filename>"`.
pub fn save_model_image_bytes(
    project_root: &Path,
    model: &str,
    suggested_name: &str,
    extension: &str,
    base64_data: &str,
) -> Result<String, String> {
    let images_dir = project_root.join(model).join("images");
    fs::create_dir_all(&images_dir)
        .map_err(|e| format!("Failed to create images directory: {}", e))?;

    let clean_base = slugify_title(suggested_name);
    let clean_ext = extension.trim_start_matches('.').to_ascii_lowercase();
    let clean_ext = if clean_ext.is_empty() {
        "png".to_string()
    } else {
        clean_ext
    };

    let raw_b64 = base64_data
        .split_once(',')
        .map(|(_, b)| b)
        .unwrap_or(base64_data);
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(raw_b64.trim())
        .map_err(|e| format!("Invalid base64 image payload: {}", e))?;

    let mut candidate_name = format!("{}.{}", clean_base, clean_ext);
    let mut counter = 1usize;
    while images_dir.join(&candidate_name).exists() {
        counter += 1;
        candidate_name = format!("{}-{}.{}", clean_base, counter, clean_ext);
    }

    let dest = images_dir.join(&candidate_name);
    fs::write(&dest, bytes).map_err(|e| format!("Failed to save image: {}", e))?;

    Ok(format!("images/{}", candidate_name))
}

