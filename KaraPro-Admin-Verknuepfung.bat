@echo off
rem Legt auf dem Desktop die Verknuepfung "KaraPro Admin" an (Schluessel verwalten).
rem Oeffnet die Admin-Seite als eigenes Chrome-Fenster ohne Adressleiste, im selben Profil wie KaraPro.
title KaraPro Admin einrichten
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
echo Lade Admin-Symbol ...
rem Neuer Dateiname, damit Windows nicht das alte, zwischengespeicherte Symbol zeigt
del /q "%KDIR%\karapro-admin.ico" "%KDIR%\karapro-admin-2.ico" >nul 2>&1
curl.exe -s -L -o "%KDIR%\karapro-admin-3.ico" "https://vnhngy.github.io/karaoke/karapro-admin.ico?v=3"
if not exist "%KDIR%\karapro-admin-3.ico" powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing 'https://vnhngy.github.io/karaoke/karapro-admin.ico?v=3' -OutFile $env:KDIR'\karapro-admin-3.ico' } catch {}"
set "KICON=%KDIR%\karapro-admin-3.ico"
if not exist "%KICON%" set "KICON=%CH%"
set "KARGS=--app=https://vnhngy.github.io/karaoke/?admin=1 --user-data-dir="%LocalAppData%\KaraokeChrome" --window-size=820,900"
echo Lege Verknuepfung an ...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell;" ^
  "$d = [Environment]::GetFolderPath('Desktop');" ^
  "$s = $ws.CreateShortcut((Join-Path $d 'KaraPro Admin.lnk')); $s.TargetPath = $env:CH; $s.Arguments = $env:KARGS; $s.IconLocation = $env:KICON + ',0'; $s.WorkingDirectory = $env:KDIR; $s.Description = 'KaraPro Admin: Schluessel verwalten'; $s.Save()"
if errorlevel 1 (
  echo Die Verknuepfung konnte nicht angelegt werden.
  pause
  exit /b 1
)
rem Symbol-Speicher von Windows auffrischen
ie4uinit.exe -show >nul 2>&1
echo.
echo Fertig! Auf dem Desktop gibt es jetzt "KaraPro Admin".
echo.
start "" "%CH%" --app=https://vnhngy.github.io/karaoke/?admin=1 --user-data-dir="%LocalAppData%\KaraokeChrome" --window-size=820,900
timeout /t 6 >nul
