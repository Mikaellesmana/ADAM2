# Rebuilds the MMseqs2 index that Sequence Search uses, from the current
# PostgreSQL database. Run it after importing a new database release:
#
#   powershell -ExecutionPolicy Bypass -File deploy\rebuild_sequence_index.ps1
#
# The current index is kept as seq_db_prev (replacing any older backup). To
# roll back, run with -Restore. The web server reads the index on every search,
# so no restart is needed.

param(
  [string]$ToolsDir = "/opt/adam",   # SEARCH_TOOLS_DIR in amp-portal/src/server/.env
  [switch]$Restore
)

$ErrorActionPreference = "Stop"
$serverDir = Join-Path $PSScriptRoot "..\amp-portal\src\server"
$dbDir = "$ToolsDir/adam_db"
$mmseqs = "$ToolsDir/mmseqs/bin/mmseqs"
# Every file an MMseqs2 sequence database consists of.
$suffixes = "", ".dbtype", ".index", ".lookup", ".source", "_h", "_h.dbtype", "_h.index"

function Invoke-Wsl([string]$script) {
  $tmp = New-TemporaryFile
  [IO.File]::WriteAllText($tmp, ($script -replace "`r", ""), (New-Object Text.UTF8Encoding($false)))
  $wslPath = (wsl -e wslpath -a ($tmp.FullName -replace '\\', '/')).Trim()
  wsl -e bash $wslPath
  $code = $LASTEXITCODE
  Remove-Item $tmp
  if ($code -ne 0) { throw "WSL step failed (exit $code)" }
}

function Move-Db([string]$from, [string]$to) {
  ($suffixes | ForEach-Object { "mv -f '$from$_' '$to$_'" }) -join "`n"
}

if ($Restore) {
  Invoke-Wsl @"
set -e
cd $dbDir
test -f seq_db_prev.index
$(Move-Db "seq_db" "seq_db_failed")
$(Move-Db "seq_db_prev" "seq_db")
echo "Restored: `$(wc -l < seq_db.index) sequences"
"@
  return
}

$fasta = Join-Path $env:TEMP "adam2_seq_index.fasta"
Write-Host "Exporting sequences from the database..."
node (Join-Path $serverDir "export_seq_fasta.js") $fasta
if ($LASTEXITCODE -ne 0) { throw "Export failed" }
$fastaWsl = (wsl -e wslpath -a ($fasta -replace '\\', '/')).Trim()

Write-Host "Building the MMseqs2 database..."
Invoke-Wsl @"
set -e
mkdir -p $dbDir/build
cd $dbDir/build
rm -f seq_db_new seq_db_new.* seq_db_new_h seq_db_new_h.*
$mmseqs createdb '$fastaWsl' seq_db_new > createdb.log 2>&1
test "`$(wc -l < seq_db_new.index)" -eq "`$(wc -l < seq_db_new_h.index)"
cd $dbDir
$(Move-Db "seq_db" "seq_db_prev")
$(Move-Db "build/seq_db_new" "seq_db")
echo "Sequence Search index: `$(wc -l < seq_db.index) sequences (previous: `$(wc -l < seq_db_prev.index))"
"@
Remove-Item $fasta
