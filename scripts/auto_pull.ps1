# GitHub の main に新しいものがあれば、このPCに取り込む。「自動更新の設定.bat」が5分ごとに呼ぶ。
# 手元の作業を壊さないよう、次のときは何もしない：main 以外のブランチ／保存していない変更がある／ゲームのサーバーが動いている
# 結果は、このフォルダーの auto_pull.log に残る（Git には入らない）。この文字を読むため、BOM付きUTF-8 で保存すること
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$env:GIT_TERMINAL_PROMPT = '0'
$logFile = Join-Path $root 'auto_pull.log'
# 同じ結果が続くときは、1行だけ残す
function Log($text) {
  $last = if (Test-Path -LiteralPath $logFile) { Get-Content -LiteralPath $logFile -Tail 1 -Encoding UTF8 } else { '' }
  if (-not "$last".EndsWith($text)) { Add-Content -LiteralPath $logFile -Encoding UTF8 -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm'), $text) }
}

if ((git branch --show-current) -ne 'main') { exit 0 }
# 遊んでいる最中に取り込むと、画面が読み直されて試合が途切れる
$ports = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port }
if (($ports -contains 5173) -or ($ports -contains 5180)) { exit 0 }

git fetch --quiet origin main
if ($LASTEXITCODE -ne 0) { Log 'GitHub につながりませんでした'; exit 1 }
if ([int](git rev-list --count HEAD..origin/main) -eq 0) { exit 0 }
if (git status --porcelain --untracked-files=no) { Log '手元に保存していない変更があるので、取り込みませんでした'; exit 0 }

$before = git rev-parse HEAD
git merge --quiet --ff-only origin/main
if ($LASTEXITCODE -ne 0) { Log '手元だけのコミットか、同じ名前のファイルがあるので、取り込めませんでした'; exit 1 }
Log ("取り込みました： " + (git rev-parse --short HEAD))

# 使う部品が変わったときだけ、入れ直す
if (git diff --name-only $before HEAD -- package-lock.json) {
  npm ci
  if ($LASTEXITCODE -ne 0) { Log '部品の入れ直しに失敗しました。npm install をしてください'; exit 1 }
}
