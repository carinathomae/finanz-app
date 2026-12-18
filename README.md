# Finanzen

Eine kleine Web-App (PWA) für den Überblick über variable Ausgaben: eintragen, nach Kategorien sehen, Monat für Monat.

- Läuft komplett im Browser, Daten bleiben auf dem Gerät (IndexedDB).
- Kein Framework, kein Build-Schritt: reines HTML, CSS und JavaScript-Module.
- Dieses Repository enthält nur den Code. Es enthält keine Finanzdaten.

## Entwickeln

```
npm test
```

Die Tests laufen mit dem eingebauten Test-Runner von Node.js (ab Version 20).

## Veröffentlichung

Jeder Push auf `main` führt die Tests aus und veröffentlicht den Ordner `app/` über GitHub Pages.

## Bildnachweis

Hintergrundbild: Palmen, Foto von [Pexels](https://www.pexels.com/photo/1152359/) (Pexels-Lizenz).
