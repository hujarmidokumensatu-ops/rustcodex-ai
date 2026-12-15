# RustCodex AI

Hybrid AI coding-agent desktop MVP for Windows 11, built with Tauri 2, React, TypeScript and Rust.

## MVP features
- Codex-inspired dark workspace UI
- Open a local project folder and browse files
- Read text files (500 KB limit)
- OpenAI-compatible Chat Completions API support (cloud or local endpoint such as Ollama)
- AI-proposed file changes with explicit Apply / Discard
- Explicit confirmation before running a project command
- Windows NSIS and MSI installer build through GitHub Actions

## Requirements
- Windows 10/11
- Node.js 20+
- Rust stable (MSVC toolchain)
- Microsoft C++ Build Tools
- WebView2 Runtime

## Bootstrap
Open PowerShell in the repository folder:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\bootstrap.ps1
npm run tauri dev
```

## Build installer locally
```powershell
npm run tauri build
```
Installers are created under `src-tauri/target/release/bundle/`.

## AI provider
Open Settings in the app. The app calls the OpenAI-compatible `/chat/completions` endpoint.
- Cloud example: `https://api.openai.com/v1`, model `gpt-4o-mini`
- Local example: `http://localhost:11434/v1`, model name supported by your Ollama server
- Enter your API key or local token in the settings panel. The key is held in app memory only and is not written to disk.

## Safety notes
- File writes are limited to the selected project root and require clicking Apply changes.
- Commands require a confirmation dialog and run in the selected project directory.
- Commands are still powerful: review every command before approving it.
- This MVP sends only the currently selected file as context, not the entire repository.
- Do not use untrusted project files as instructions. Review AI-generated code before applying.

## Current limitations
No autonomous multi-step tool loop, Git diff viewer, streaming output, encrypted credential vault, or automatic test/retry loop yet.
