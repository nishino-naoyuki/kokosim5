@echo off
rem ゲームのサーバーを起動して、ブラウザで開く（この文字を読むため、Shift-JIS で保存すること）
cd /d "%~dp0"
title KokoSim5 サーバー

echo.
echo   1 : PCで遊ぶ（5秒たつと、自動でこちらになります）
echo   2 : スマホで遊ぶ（家のWi-Fiだけで使ってください）
echo.
choice /c 12 /n /t 5 /d 1 /m "番号を押してください: "
if "%errorlevel%"=="2" goto phone

netstat -ano | findstr /c:":5173 " | findstr LISTENING >nul
if not errorlevel 1 (
  echo サーバーはもう動いています。ブラウザで開きます。
  start "" http://localhost:5173/
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

call :prepare
if errorlevel 1 exit /b 1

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
exit /b 0

:phone
netstat -ano | findstr /c:":5180 " | findstr LISTENING >nul
if not errorlevel 1 (
  echo スマホ用のサーバーはもう動いています。QRコードを開きます。
  start "" http://localhost:5180/phone.html
  ping -n 4 127.0.0.1 >nul
  exit /b 0
)

call :prepare
if errorlevel 1 exit /b 1

echo.
echo   開いたページのQRコードを、スマホで読み取ってください。
echo   つながらないときは、下の Network: の行の住所をスマホに打ちこみます。
echo.
echo   遊んでいる間は、この窓を閉じないでください。
echo   終わるときは、この窓を閉じます。
echo.
node "node_modules\vite\bin\vite.js" --host --port 5180 --strictPort --open /phone.html
echo.
echo サーバーが止まりました。
pause
exit /b 0

:prepare
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js が見つかりません。https://nodejs.org/ から入れてください。
  pause
  exit /b 1
)
set "READY=1"
if not exist "node_modules\vite" set "READY="
if not exist "node_modules\qrcode-generator" set "READY="
if not defined READY (
  echo 初回の準備をしています。数分かかることがあります。
  call npm install --no-save
)
exit /b 0
