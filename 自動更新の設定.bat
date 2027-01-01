@echo off
rem GitHub の新しいものを、5分ごとに自動でこのPCに取り込む設定（この文字を読むため、Shift-JIS で保存すること）
cd /d "%~dp0"
title KokoSim5 自動更新の設定

echo.
echo   1 : 自動更新を始める
echo   2 : 自動更新をやめる
echo.
choice /c 12 /n /m "番号を押してください: "
if "%errorlevel%"=="2" goto off

schtasks /create /f /sc minute /mo 5 /tn "KokoSim5 auto pull" /tr "conhost.exe --headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"%~dp0scripts\auto_pull.ps1\""
if errorlevel 1 (
  echo 設定できませんでした。
  pause
  exit /b 1
)
echo.
echo いまの分を取り込みます。
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\auto_pull.ps1"
echo.
echo 終わりました。これからは、PCが動いている間、5分ごとに取り込みます。
echo 結果は、このフォルダーの auto_pull.log に残ります。
pause
exit /b 0

:off
schtasks /delete /f /tn "KokoSim5 auto pull"
pause
