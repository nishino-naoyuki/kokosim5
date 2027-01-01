# GitHub の main に新しいものがあれば、このPCに取り込む。「ゲーム起動.bat」が起動の前に、「自動更新の設定.bat」が5分ごとに呼ぶ。
# 手元の作業を壊さないよう、次のときは何もしない：main 以外のブランチ／ゲームのサーバーが動いている／同じファイルを手元でも変えている（git が断る）
# 部品（node_modules）には触らない。入れ直しは「ゲーム起動.bat」が、起動の前に行う
# 結果は、このフォルダーの auto_pull.log に残る（Git には入らない）。この文字を読むため、BOM付きUTF-8 で保存すること
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$env:GIT_TERMINAL_PROMPT = '0'
$logFile = Join-Path $root 'auto_pull.log'
# 同じ結果が続くときは、1行だけ残す
function Log($text) {
  Write-Host $text
  $last = if (Test-Path -LiteralPath $logFile) { Get-Content -LiteralPath $logFile -Tail 1 -Encoding UTF8 } else { '' }
  if (-not "$last".EndsWith($text)) { Add-Content -LiteralPath $logFile -Encoding UTF8 -Value ("{0}  {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm'), $text) }
}

$branch = git branch --show-current
if ($branch -ne 'main') { Log "main ではなく $branch を開いているので、取り込みませんでした"; exit 0 }
# 遊んでいる最中に取り込むと、画面が読み直されて試合が途切れる
$ports = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port }
if (($ports -contains 5173) -or ($ports -contains 5180)) { Write-Host 'ゲームが動いているので、取り込みませんでした。黒い窓を閉じてから、もう一度開いてください'; exit 0 }

git fetch --quiet origin main
if ($LASTEXITCODE -ne 0) { Log 'GitHub につながりませんでした'; exit 1 }
if ([int](git rev-list --count HEAD..origin/main) -eq 0) { Write-Host ('最新です： ' + (git rev-parse --short HEAD)); exit 0 }
# package-lock.json は、部品を入れるときに npm が書き換えることがある。部品の指定（package.json）を変えていなければ、元に戻してよい
git diff --quiet HEAD -- package.json
if ($LASTEXITCODE -eq 0) { git checkout --quiet HEAD -- package-lock.json }

git merge --quiet --ff-only origin/main
if ($LASTEXITCODE -ne 0) { Log '手元だけのコミットか、手元で変えた同じファイルがあるので、取り込めませんでした'; exit 1 }
Log ("取り込みました： " + (git rev-parse --short HEAD))
