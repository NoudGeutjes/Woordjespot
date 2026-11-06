# Woordjespot

Woordjes oefenen met punten, een spaarpot, prijzen en een samen-pot.
Mobiele web-app (PWA) op https://woordjespot.nl, gehost via GitHub Pages.

- `index.html`, `app.js`, `js/`, `app.css` – de app (geen build-stap; zie CLAUDE.md voor wat waar staat)
- `vendor/supabase.js` – Supabase-bibliotheek (v2.117.3)
- `supabase/schema.sql` – database-opzet: draai in Supabase → SQL Editor
- `sw.js`, `manifest.webmanifest`, `icons/` – installeerbaar op het beginscherm

Gezinnen: een ouder maakt een account en een gezin; kinderen doen mee met de gezinscode en een eigen geheime code (4 cijfers, zelf gekozen)
(anonieme sessie, geen account). Alle gegevens zijn per gezin afgeschermd met Row Level Security.

Bij elke wijziging ook de uitleg-wizard (`tourSteps` in `app.js`) bijwerken; zie `CLAUDE.md`.
