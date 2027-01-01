@echo off
rem ゲームのサーバーを起動して、ブラウザで開く（この文字を読むため、Shift-JIS で保存すること）
cd /d "%~dp0"
title KokoSim5 サーバー

rem 先に GitHub の新しいものを取り込む。この bat も新しくなることがあるので、かっこの中で取り込んでから開き直す
if not "%~1"=="ready" (
  echo 新しい版があるか確かめています...
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "scripts\auto_pull.ps1"
  call "%~f0" ready
  exit /b
)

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
rem 部品が欠けていれば全部入れ直し、使う部品が変わっていれば足りない分だけ入れる
set "INSTALL="
fc /b "package-lock.json" "node_modules\.kokosim5-lock" >nul 2>nul
if errorlevel 1 set "INSTALL=install --no-save"
if not exist "node_modules\vite\bin\vite.js" set "INSTALL=ci"
if not defined INSTALL exit /b 0

echo 部品の準備をしています。数分かかることがあります。この窓を閉じずにお待ちください。
call npm %INSTALL%
if errorlevel 1 goto prepare_failed
if not exist "node_modules\vite\bin\vite.js" goto prepare_failed
copy /y "package-lock.json" "node_modules\.kokosim5-lock" >nul
exit /b 0

:prepare_failed
echo.
echo 部品の準備に失敗しました。ゲームのほかの窓を閉じ、OneDrive の同期を一時停止してから、もう一度開いてください。
pause
exit /b 1
