# KaraPro-Server (Cloudflare, kostenloser Tarif)

Adresse: https://karapro.karapro.workers.dev, Stand der Liederliste: `/stand`.

- `src/raum.js` Nachrichtenkanal je Raum, `src/db.js` Schlüssel, Räume, Codes, `src/lib.js` Liederliste mit Suche und Auffrischen.
- Bauen: `npx esbuild src/index.js --bundle --minify --format=esm --charset=utf8 --external:cloudflare:workers --outfile=karapro.js`
- Lokal: `npx wrangler dev`. Veröffentlichen: `npx wrangler deploy` oder `karapro.js` über die Cloudflare-Schnittstelle hochladen.
- Gratis-Grenzen: 100.000 Anfragen, 5 Mio. gelesene und 100.000 geschriebene Zeilen am Tag, 5 GB. Darum liegen rund 150 Lieder in einer Zeile.
- Nichts Geheimes hier ablegen: das Repo ist öffentlich.
