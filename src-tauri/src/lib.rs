use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::{path::{Component, Path, PathBuf}, process::Stdio, time::Duration};
use tokio::process::Command;
use walkdir::WalkDir;

#[derive(Serialize)]
struct FileEntry { name: String, path: String, is_dir: bool }

fn checked_root(root: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(root).canonicalize().map_err(|e| e.to_string())?;
    if !path.is_dir() { return Err("Project root is not a directory".into()); }
    Ok(path)
}
fn safe_target(root: &Path, relative: &str) -> Result<PathBuf, String> {
    let rel = Path::new(relative);
    if rel.as_os_str().is_empty() || rel.is_absolute() || rel.components().any(|c| matches!(c, Component::ParentDir | Component::RootDir | Component::Prefix(_))) {
        return Err("Invalid relative path".into());
    }
    let target = root.join(rel);
    if target.exists() {
        let canonical_target = target.canonicalize().map_err(|e| e.to_string())?;
        if !canonical_target.starts_with(root) { return Err("Path escapes project directory".into()); }
    }
    if let Some(parent) = target.parent() {
        let mut existing = parent.to_path_buf();
        while !existing.exists() {
            if !existing.pop() { return Err("Invalid parent path".into()); }
        }
        let canonical = existing.canonicalize().map_err(|e| e.to_string())?;
        if !canonical.starts_with(root) { return Err("Path escapes project directory".into()); }
    }
    Ok(target)
}

#[tauri::command]
fn list_project_files(root: String) -> Result<Vec<FileEntry>, String> {
    let base = checked_root(&root)?;
    let mut out = Vec::new();
    for entry in WalkDir::new(&base).follow_links(false).max_depth(5).into_iter().filter_map(Result::ok) {
        if entry.path() == base { continue; }
        let rel = entry.path().strip_prefix(&base).map_err(|e| e.to_string())?;
        if rel.components().any(|c| [".git", "node_modules", "target", "dist"].iter().any(|skip| c.as_os_str() == *skip)) { continue; }
        if entry.file_type().is_file() || entry.file_type().is_dir() {
            out.push(FileEntry { name: entry.file_name().to_string_lossy().into_owned(), path: rel.to_string_lossy().replace('\\', "/"), is_dir: entry.file_type().is_dir() });
        }
        if out.len() >= 1500 { break; }
    }
    out.sort_by(|a,b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    Ok(out)
}

#[tauri::command]
fn read_project_file(root: String, relative_path: String) -> Result<String, String> {
    let base = checked_root(&root)?;
    let target = safe_target(&base, &relative_path)?.canonicalize().map_err(|e| e.to_string())?;
    if !target.starts_with(&base) { return Err("Path escapes project directory".into()); }
    let meta = std::fs::metadata(&target).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > 512_000 { return Err("Only files up to 500 KB can be opened".into()); }
    std::fs::read_to_string(target).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_project_file(root: String, relative_path: String, content: String) -> Result<(), String> {
    let base = checked_root(&root)?;
    let target = safe_target(&base, &relative_path)?;
    if let Some(parent) = target.parent() { std::fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    let parent = target.parent().ok_or("Invalid path")?.canonicalize().map_err(|e| e.to_string())?;
    if !parent.starts_with(&base) { return Err("Path escapes project directory".into()); }
    std::fs::write(target, content).map_err(|e| e.to_string())
}

#[derive(Serialize)]
struct ChatRequest { model: String, messages: Vec<ChatMessage>, temperature: f32 }
#[derive(Serialize, Deserialize, Clone)]
struct ChatMessage { role: String, content: String }
#[derive(Deserialize)]
struct ChatResponse { choices: Vec<Choice> }
#[derive(Deserialize)]
struct Choice { message: ChatMessage }

#[tauri::command]
async fn ask_ai(base_url: String, api_key: String, model: String, messages: Vec<ChatMessage>) -> Result<String, String> {
    if api_key.trim().is_empty() || model.trim().is_empty() { return Err("API key/token and model are required".into()); }
    let url = format!("{}/chat/completions", base_url.trim().trim_end_matches('/'));
    let body = ChatRequest { model, messages, temperature: 0.2 };
    let client = Client::builder().timeout(Duration::from_secs(120)).build().map_err(|e| e.to_string())?;
    let response = client.post(url).bearer_auth(api_key).json(&body).send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let raw = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() { return Err(format!("AI provider returned {}: {}", status, raw.chars().take(1500).collect::<String>())); }
    let parsed: ChatResponse = serde_json::from_str(&raw).map_err(|e| format!("Invalid AI response: {} — {}", e, raw.chars().take(500).collect::<String>()))?;
    parsed.choices.into_iter().next().map(|c| c.message.content).ok_or("AI returned no message".into())
}

#[tauri::command]
async fn run_project_command(root: String, command: String) -> Result<String, String> {
    let base = checked_root(&root)?;
    if command.trim().is_empty() { return Err("Command is empty".into()); }
    let mut cmd = if cfg!(windows) {
        let mut c = Command::new("powershell.exe"); c.args(["-NoProfile", "-NonInteractive", "-Command", &command]); c
    } else {
        let mut c = Command::new("sh"); c.args(["-lc", &command]); c
    };
    let output = cmd.current_dir(base).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .kill_on_drop(true).output();
    let result = tokio::time::timeout(Duration::from_secs(90), output).await.map_err(|_| "Command timed out after 90 seconds".to_string())?.map_err(|e| e.to_string())?;
    let mut text = String::from_utf8_lossy(&result.stdout).to_string();
    text.push_str(&String::from_utf8_lossy(&result.stderr));
    if text.len() > 30_000 { text.truncate(30_000); text.push_str("\n[output truncated]"); }
    Ok(format!("Exit code: {:?}\n{}", result.status.code(), text))
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![list_project_files, read_project_file, write_project_file, ask_ai, run_project_command])
        .run(tauri::generate_context!())
        .expect("error while running RustCodex AI");
}
