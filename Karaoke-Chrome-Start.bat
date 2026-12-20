@echo off
rem Startet Karaoke als eigenes Fenster in Google Chrome (eigenes Profil, Anmeldung bleibt gespeichert)
set "CH=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CH%" set "CH=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CH%" set "CH=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%CH%" (
  echo Google Chrome wurde nicht gefunden.
  pause
  exit /b
)
start "" "%CH%" --app="https://vnhngy.github.io/karaoke/?app=1" --user-data-dir="%LocalAppData%\KaraokeChrome" --autoplay-policy=no-user-gesture-required --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --window-size=1440,880
