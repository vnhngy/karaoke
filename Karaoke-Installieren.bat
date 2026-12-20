@echo off
rem Karaoke als App einrichten: Symbol auf dem Desktop und im Startmenue.
rem Startet Karaoke als eigenes Chrome-Fenster ohne Adressleiste, mit eigenem Profil.
rem Die YouTube-Premium-Anmeldung bleibt in diesem Profil gespeichert (keine Werbung).
title Karaoke einrichten
set "CH=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CH%" set "CH=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CH%" set "CH=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CH%" (
  echo Google Chrome wurde nicht gefunden. Bitte zuerst Chrome installieren: https://www.google.com/chrome/
  pause
  exit /b 1
)
set "KDIR=%LocalAppData%\Karaoke"
if not exist "%KDIR%" mkdir "%KDIR%"
echo Lade Karaoke-Symbol ...
curl.exe -s -L -o "%KDIR%\karaoke.ico" "https://vnhngy.github.io/karaoke/karaoke.ico"
if not exist "%KDIR%\karaoke.ico" powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing 'https://vnhngy.github.io/karaoke/karaoke.ico' -OutFile $env:KDIR'\karaoke.ico' } catch {}"
set "KICON=%KDIR%\karaoke.ico"
if not exist "%KICON%" set "KICON=%CH%"
set "KARGS=--app=https://vnhngy.github.io/karaoke/?app=1 --user-data-dir="%LocalAppData%\KaraokeChrome" --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --window-size=1440,880"
echo Lege Verknuepfungen an ...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$targets = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'));" ^
  "foreach ($d in $targets) { $s = $ws.CreateShortcut((Join-Path $d 'Karaoke.lnk')); $s.TargetPath = $env:CH; $s.Arguments = $env:KARGS; $s.IconLocation = $env:KICON + ',0'; $s.WorkingDirectory = $env:KDIR; $s.Description = 'Karaoke (werbefrei mit YouTube Premium)'; $s.Save() }"
if errorlevel 1 (
  echo Die Verknuepfung konnte nicht angelegt werden.
  pause
  exit /b 1
)
echo.
echo Fertig! Auf dem Desktop und im Startmenue gibt es jetzt "Karaoke".
echo Beim ersten Start: Einstellungen oeffnen, "Bei YouTube anmelden" klicken und mit Premium anmelden.
echo Die Anmeldung bleibt danach gespeichert.
echo.
start "" "%CH%" --app=https://vnhngy.github.io/karaoke/?app=1 --user-data-dir="%LocalAppData%\KaraokeChrome" --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --window-size=1440,880
timeout /t 8 >nul
