# Spyrm · Erste Schritte

[Englische Anleitung](../../README.md) · [Sicherheit](../../SECURITY.md)

Öffne **spyrm-offline.html** in einem aktuellen Browser. Ändere die Beispielgruppen, trainiere das Modell und teste einen neuen Satz. Speichere die Gewichte als JSON oder exportiere ein HTML-Werkzeug für den Offlinebetrieb.

Mit der [Desktop-Vorschau](../desktop.md) bleiben deine Versuche gespeichert. Das Sprachlabor und die zugehörigen Modelle richtest du separat ein.

Öffne [Echo Library](../library.md), stelle eine Frage zu einer PDF-Datei und prüfe die zitierte Stelle. Du kannst auch [eine GPU auswählen](../accelerators.md) und jemanden einladen, ein Modell zu testen.

## Aus dem Quellcode starten

Verwende Node.js 22 oder neuer. Führe die Befehle im Projektverzeichnis aus und wähle einen neuen Ausgabeordner.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Die erwartete Kategorie ist `releases`. Probiere auch eine fachfremde Frage aus. Die Zuordnung kann falsch sein. Das Modell führt keine Werkzeuge aus.

Starte die Oberfläche mit `npm start` und öffne das [lokale Labor](http://127.0.0.1:4937/). Strg+C beendet den Server. Exporte können Wörter aus deinen Beispielen enthalten. Schütze deine privaten Daten.
