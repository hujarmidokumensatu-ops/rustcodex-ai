$ErrorActionPreference = "Stop"
Write-Host "=== RustCodex AI Bootstrap ===" -ForegroundColor Cyan
function Require-Command($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "$name not found. $hint" }
}
Require-Command "node" "Install Node.js LTS from https://nodejs.org/"
Require-Command "npm" "Install Node.js LTS from https://nodejs.org/"
Require-Command "cargo" "Install Rust from https://rustup.rs/"
$node = (node --version)
$cargo = (cargo --version)
Write-Host "Node: $node"
Write-Host "Rust: $cargo"
Write-Host "Installing frontend dependencies..."
npm install
Write-Host "Bootstrap complete. Run: npm run tauri dev" -ForegroundColor Green
