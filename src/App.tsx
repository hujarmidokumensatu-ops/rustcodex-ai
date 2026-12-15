import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { Bot, FolderOpen, FileCode2, Send, Settings2, Play, Check, X, Plus, Terminal, Sparkles } from "lucide-react";

type Entry = { name: string; path: string; is_dir: boolean };
type Message = { role: "system" | "user" | "assistant"; content: string };
type Change = { path: string; content: string };
const starter: Message[] = [{ role: "assistant", content: "Halo! Saya RustCodex AI. Pilih folder proyek, atur provider AI, lalu jelaskan pekerjaan coding yang ingin dilakukan." }];

export default function App() {
  const [project, setProject] = useState("");
  const [files, setFiles] = useState<Entry[]>([]);
  const [selected, setSelected] = useState("");
  const [fileText, setFileText] = useState("");
  const [messages, setMessages] = useState<Message[]>(starter);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState("cloud");
  const [baseUrl, setBaseUrl] = useState("https://api.openai.com/v1");
  const [model, setModel] = useState("gpt-4o-mini");
  const [apiKey, setApiKey] = useState("");
  const [pending, setPending] = useState<Change[]>([]);
  const [terminal, setTerminal] = useState("");
  const [command, setCommand] = useState("cargo test");

  const system = useMemo(() => "You are RustCodex, a careful software engineering agent. Analyze the user's request and supplied project files. If code changes are needed, respond with a concise explanation followed by a JSON object on its own line in this exact shape: <RUSTCODEX_CHANGES>{\"changes\":[{\"path\":\"relative/path\",\"content\":\"complete new file content\"}]}</RUSTCODEX_CHANGES>. Only propose files within the opened project. Never claim changes were applied. If no file changes are needed, answer normally.", []);

  async function chooseProject() {
    const path = await open({ directory: true, multiple: false, title: "Pilih folder proyek" });
    if (!path || typeof path !== "string") return;
    setProject(path); setSelected(""); setFileText("");
    try { setFiles(await invoke<Entry[]>("list_project_files", { root: path })); }
    catch (e) { alert(String(e)); }
  }
  async function selectFile(entry: Entry) {
    if (entry.is_dir) return;
    setSelected(entry.path);
    try { setFileText(await invoke<string>("read_project_file", { root: project, relativePath: entry.path })); }
    catch (e) { setFileText("Tidak dapat membaca file: " + String(e)); }
  }
  async function send() {
    if (!prompt.trim() || busy) return;
    if (!project) { alert("Pilih folder proyek terlebih dahulu."); return; }
    if (!apiKey.trim()) { alert("Masukkan API key atau token server lokal pada pengaturan."); return; }
    const userText = prompt.trim(); const next = [...messages, { role: "user" as const, content: userText }];
    setMessages(next); setPrompt(""); setBusy(true);
    try {
      const context = selected && fileText ? "\n\nFile yang sedang dibuka (" + selected + "):\n" + fileText.slice(0, 18000) : "";
      const requestMessages = [...next];
      requestMessages[requestMessages.length - 1] = { role: "user", content: userText + context };
      const answer = await invoke<string>("ask_ai", { baseUrl, apiKey, model, messages: [{ role: "system", content: system }, ...requestMessages] });
      const marker = answer.match(/<RUSTCODEX_CHANGES>([\s\S]*?)<\/RUSTCODEX_CHANGES>/);
      if (marker) {
        try { const parsed = JSON.parse(marker[1]); setPending(Array.isArray(parsed.changes) ? parsed.changes : []); }
        catch { /* malformed proposed patch stays visible as text */ }
      }
      setMessages([...next, { role: "assistant", content: answer.replace(/<RUSTCODEX_CHANGES>[\s\S]*?<\/RUSTCODEX_CHANGES>/, "").trim() || "Saya menyiapkan usulan perubahan. Periksa panel Changes." }]);
    } catch (e) { setMessages([...next, { role: "assistant", content: "Error: " + String(e) }]); }
    finally { setBusy(false); }
  }
  async function applyChanges() {
    if (!project || !pending.length) return;
    try {
      for (const change of pending) await invoke("write_project_file", { root: project, relativePath: change.path, content: change.content });
      setPending([]); setFiles(await invoke<Entry[]>("list_project_files", { root: project }));
      alert("Perubahan berhasil disimpan.");
    } catch (e) { alert("Gagal menerapkan perubahan: " + String(e)); }
  }
  async function runCommand() {
    if (!project || !command.trim()) return;
    if (!confirm("Jalankan perintah ini di folder proyek?\n\n" + command)) return;
    try { setTerminal(await invoke<string>("run_project_command", { root: project, command })); }
    catch (e) { setTerminal(String(e)); }
  }
  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brandIcon"><Bot size={20}/></div><div><b>RustCodex</b><small>AI coding agent</small></div></div>
      <button className="newChat" onClick={() => { setMessages(starter); setPending([]); }}><Plus size={16}/> New task</button>
      <div className="sideLabel">WORKSPACE</div>
      <button className="sideButton" onClick={chooseProject}><FolderOpen size={16}/> Open project</button>
      <div className="projectName" title={project}>{project ? project.split(/[\\/]/).filter(Boolean).pop() : "No project selected"}</div>
      <div className="fileList">{files.map(f => <button key={f.path} className={"fileItem " + (selected === f.path ? "active" : "")} onClick={() => selectFile(f)}><FileCode2 size={14}/><span>{f.path}</span></button>)}</div>
      <div className="sidebarBottom"><span className="onlineDot"/> Ready · Hybrid mode</div>
    </aside>
    <main className="main">
      <header className="topbar"><div><span className="crumb">Workspace</span><span className="muted"> / </span><b>{project ? project.split(/[\\/]/).filter(Boolean).pop() : "Welcome"}</b></div><button className="iconButton" title="Settings" onClick={() => document.getElementById("settings")?.classList.toggle("show")}><Settings2 size={18}/></button></header>
      <section className="content">
        <div className="chatPane">
          <div className="welcome"><div className="spark"><Sparkles size={20}/></div><h1>What are we building?</h1><p>Describe a task. RustCodex can inspect files and propose changes for your approval.</p></div>
          <div className="messages">{messages.map((m,i) => <div className={"message " + m.role} key={i}><div className="avatar">{m.role === "assistant" ? <Bot size={16}/> : "You"}</div><div className="bubble">{m.content}</div></div>)}{busy && <div className="message assistant"><div className="avatar"><Bot size={16}/></div><div className="bubble">Thinking…</div></div>}</div>
          <div className="composer"><textarea value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();void send();}}} placeholder="Ask RustCodex to build, fix, or explain something…" /><div className="composerFoot"><span>{project ? "Project context enabled" : "Open a project to begin"}</span><button className="sendButton" disabled={busy || !prompt.trim()} onClick={()=>void send()}><Send size={16}/>{busy ? "Working" : "Send"}</button></div></div>
        </div>
        <aside className="rightPane">
          <div className="panelTitle"><span>EDITOR</span><span className="muted">{selected || "No file selected"}</span></div>
          <pre className="codeView">{fileText || "Open a project and select a file to inspect its contents."}</pre>
          <div className="panelTitle changesTitle"><span>PROPOSED CHANGES</span><span className="count">{pending.length}</span></div>
          <div className="changes">{pending.length ? pending.map((c,i)=><div className="change" key={i}><FileCode2 size={14}/><span>{c.path}</span></div>) : <p className="empty">No pending changes</p>}</div>
          {pending.length > 0 && <div className="changeActions"><button className="apply" onClick={()=>void applyChanges()}><Check size={15}/> Apply changes</button><button className="reject" onClick={()=>setPending([])}><X size={15}/> Discard</button></div>}
          <div className="panelTitle terminalTitle"><span><Terminal size={14}/> TERMINAL</span></div>
          <div className="terminalControls"><input value={command} onChange={e=>setCommand(e.target.value)} /><button onClick={()=>void runCommand()}><Play size={14}/></button></div>
          <pre className="terminalOutput">{terminal || "Command output will appear here."}</pre>
        </aside>
      </section>
      <section id="settings" className="settings"><div className="settingsHead"><b>AI provider settings</b><button onClick={()=>document.getElementById("settings")?.classList.remove("show")}><X size={16}/></button></div><div className="settingsGrid"><label>Provider<select value={provider} onChange={e=>{setProvider(e.target.value);setBaseUrl(e.target.value==="local"?"http://localhost:11434/v1":"https://api.openai.com/v1");setModel(e.target.value==="local"?"qwen2.5-coder:7b":"gpt-4o-mini");}}><option value="cloud">Cloud API</option><option value="local">Local (Ollama compatible)</option></select></label><label>Base URL<input value={baseUrl} onChange={e=>setBaseUrl(e.target.value)} /></label><label>Model<input value={model} onChange={e=>setModel(e.target.value)} /></label><label>API key / local token<input type="password" value={apiKey} onChange={e=>setApiKey(e.target.value)} placeholder="Not stored after app closes" /></label></div><p className="hint">Uses the OpenAI-compatible Chat Completions endpoint. Local server must be running and reachable.</p></section>
    </main>
  </div>;
}