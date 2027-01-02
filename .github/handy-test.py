"""Startet KaraPro-Handy.apk im Android-Emulator (GitHub) und bedient sie wie ein Gast: Sprache, QR-Scanner mit Kamera-Frage, Code eingeben."""
import re, subprocess, sys, time
def sh(*a): return subprocess.run(('adb',) + a, capture_output=True, timeout=60)
def shot(n): open(f'bilder/{n}.png', 'wb').write(sh('exec-out', 'screencap', '-p').stdout)
def dump():
    sh('shell', 'uiautomator', 'dump', '/sdcard/u.xml')
    return sh('exec-out', 'cat', '/sdcard/u.xml').stdout.decode('utf8', 'replace')
def find(rx, sec=40):
    end, x = time.time() + sec, ''
    while time.time() < end:
        x = dump()
        for m in re.finditer(r'<node[^>]*>', x):
            s = m.group(0); t = re.search(r' text="([^"]*)"', s).group(1) + '|' + re.search(r'content-desc="([^"]*)"', s).group(1)
            if re.search(rx, t):
                a = list(map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', s).groups()))
                return (a[0] + a[2]) // 2, (a[1] + a[3]) // 2
        time.sleep(2)
    shot('fehler'); print('FEHLT', rx); print(re.findall(r' text="([^"]+)"', x)); sys.exit(1)
def tap(p): sh('shell', 'input', 'tap', str(p[0]), str(p[1]))
print(sh('install', '-r', 'KaraPro-Handy.apk').stdout.decode())
sh('shell', 'am', 'start', '-n', 'io.github.vnhngy.karapro.handy/io.github.vnhngy.karapro.remote.MainActivity')
tap(find('^Deutsch', 90)); find('Raum beitreten'); shot('1-start'); print('ok Start und Sprache')
tap(find('QR-Code scannen')); p = find('(?i)while using the app|only this time'); shot('2-kamera-frage'); print('ok Kamera-Frage')
tap(p); find('Halte die Kamera'); time.sleep(5); shot('3-scanner')
if 'nicht erlaubt' in dump(): sys.exit('FEHLT Kamera')
print('ok Scanner offen'); tap(find('Abbrechen')); time.sleep(1)
x = [m for m in re.finditer(r'<node[^>]*class="android.widget.EditText"[^>]*>', dump())][0].group(0)
a = list(map(int, re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', x).groups())); tap(((a[0] + a[2]) // 2, (a[1] + a[3]) // 2)); time.sleep(1)
sh('shell', 'input', 'text', 'ZZZZZZ'); find('Diesen Code gibt es nicht|gilt nicht mehr'); shot('4-falscher-code'); print('ok Code wird beim Server geprüft')
l = sh('logcat', '-d', '-b', 'crash').stdout.decode()
if 'karapro' in l: print(l); sys.exit('ABSTURZ')
print('ok kein Absturz')
