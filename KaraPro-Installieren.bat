@echo off
rem KaraPro als App einrichten: Symbol auf dem Desktop und im Startmenue.
rem Startet KaraPro als eigenes Chrome-Fenster ohne Adressleiste, mit eigenem Profil.
rem Die YouTube-Premium-Anmeldung bleibt in diesem Profil gespeichert (keine Werbung).
title KaraPro einrichten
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
echo Lade KaraPro-Symbol ...
rem Neuer Dateiname, damit Windows nicht das alte, zwischengespeicherte Symbol zeigt
del /q "%KDIR%\karaoke.ico" "%KDIR%\karapro-2.ico" "%KDIR%\karapro-3.ico" >nul 2>&1
curl.exe -s -L -o "%KDIR%\karapro-3.ico" "https://vnhngy.github.io/karaoke/karapro-windows.ico?v=3"
if not exist "%KDIR%\karapro-3.ico" powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing 'https://vnhngy.github.io/karaoke/karapro-windows.ico?v=3' -OutFile $env:KDIR'\karapro-3.ico' } catch {}"
set "KICON=%KDIR%\karapro-3.ico"
if not exist "%KICON%" set "KICON=%CH%"
set "KARGS=--app=https://vnhngy.github.io/karaoke/?app=1 --user-data-dir="%LocalAppData%\KaraokeChrome" --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --window-size=1440,880 --start-fullscreen"
echo Lege Verknuepfungen an ...
rem Die Windows-App legt ihr Symbol auch als "KaraPro" ab. Damit man beide unterscheiden kann:
rem Chrome-Fenster = "KaraPro ohne Werbung", Windows-App = "KaraPro Windows-App (mit Werbung)".
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop'; $ws = New-Object -ComObject WScript.Shell;" ^
  "$targets = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'));" ^
  "foreach ($d in $targets) { $s = $ws.CreateShortcut((Join-Path $d 'KaraPro ohne Werbung.lnk')); $s.TargetPath = $env:CH; $s.Arguments = $env:KARGS; $s.IconLocation = $env:KICON + ',0'; $s.WorkingDirectory = $env:KDIR; $s.Description = 'KaraPro (werbefrei mit YouTube Premium)'; $s.Save();" ^
  "$o = Join-Path $d 'KaraPro.lnk'; if (Test-Path $o) { $t = $ws.CreateShortcut($o).TargetPath; if ($t -like '*karaoke-desktop*') { Move-Item -Force $o (Join-Path $d 'KaraPro Windows-App (mit Werbung).lnk') } elseif ($t -like '*chrome.exe') { Remove-Item $o } } }"
if errorlevel 1 (
  echo Die Verknuepfung konnte nicht angelegt werden.
  pause
  exit /b 1
)
rem Symbol-Speicher von Windows auffrischen
ie4uinit.exe -show >nul 2>&1
echo.
echo Fertig! Auf dem Desktop und im Startmenue gibt es jetzt "KaraPro ohne Werbung".
echo Beim ersten Start: Einstellungen oeffnen, "Bei YouTube anmelden" klicken und mit Premium anmelden.
echo Die Anmeldung bleibt danach gespeichert.
echo.
start "" "%CH%" --app=https://vnhngy.github.io/karaoke/?app=1 --user-data-dir="%LocalAppData%\KaraokeChrome" --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --window-size=1440,880 --start-fullscreen
timeout /t 8 >nul
