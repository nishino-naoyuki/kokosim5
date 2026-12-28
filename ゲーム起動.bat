@echo off
rem ゲームのサーバーを起動して、ブラウザで開く（この文字を読むため、Shift-JIS で保存すること）
cd /d "%~dp0"
title KokoSim5 サーバー

netstat -ano | findstr /c:":5173 " | findstr LISTENING >nul
if not errorlevel 1 (
  echo サーバーはもう動いています。ブラウザで開きます。
  start "" http://localhost:5173/
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js が見つかりません。https://nodejs.org/ から入れてください。
  pause
  exit /b 1
)

if not exist "node_modules\vite" (
  echo 初回の準備をしています。数分かかることがあります。
  call npm install
)

echo.
echo   ゲーム本体        http://localhost:5173/
echo   デバッグ用ページ  http://localhost:5173/debug.html
echo.
echo   遊んでいる間は、この窓を閉じないでください。
echo   終わるときは、この窓を閉じます。
echo.
node "node_modules\vite\bin\vite.js" --port 5173 --strictPort --open
echo.
echo サーバーが止まりました。
pause
