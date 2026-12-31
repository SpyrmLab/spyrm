# Spyrm · Erste Schritte

[Anleitung auf Englisch](../../README.md) · [Sicherheit](../../SECURITY.md)

## Nachrichten im Browser sortieren

1. [Öffne den Trainer im Browser](https://spyrmlab.github.io/spyrm/) oder lade [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-offline.html) herunter und öffne die Datei offline. Wähle oben **Deutsch**.
2. Lass die englischen Beispiele unverändert. Wähle **CPU** und klicke auf **Modell trainieren**.
3. Gib unter **Modell testen** zuerst `Can you track my package?` und dann `Please refund my jacket` ein. Du solltest zunächst `Delivery` (Lieferung) und dann `Returns` (Rücksendung) sehen.

Probiere auch `Where is the moon?` aus. Im CPU-Test landete die Frage unter `Delivery`, obwohl sie zu keiner der beiden Kategorien passt. Ersetze einige Beispiele durch eigene Nachrichten, trainiere erneut und vergleiche die Ergebnisse.

Mit **Download HTML** speicherst du den Klassifikator als eigenständige Datei für den Offlinebetrieb. Du kannst das Modell auch als JSON speichern. Beide Dateien können Wörter aus den Beispielen enthalten. Behalte Exporte mit vertraulichen Daten für dich.

## Experimente speichern und Quellen prüfen

Die [Desktop-Vorschau](../desktop.md) speichert deine Versuche. In [Echo Library](../library.md) kannst du eine PDF-Datei durchsuchen und die zitierte Textstelle nachlesen. Für generierte Antworten brauchst du ein zusätzliches Sprachmodell. Die [GPU-Anleitung](../accelerators.md) erklärt die Einrichtung.

## Mit dem Quellcode arbeiten

Für dieses Beispiel brauchst du Git und Node.js ab Version 22. Öffne ein Terminal in einem Ordner, der noch keinen Unterordner `spyrm` enthält.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Suche in der Ausgabe nach `"route": "releases"`. Das Modell schlägt nur ein Ziel vor. Es führt keine Befehle aus. Wähle beim nächsten Training in beiden [CLI-Befehlen](../cli.md) einen neuen Pfad anstelle von `runs/first`.

Starte die Oberfläche im Ordner `spyrm` mit `npm start`. Öffne anschließend `http://127.0.0.1:4937/` im Browser. Mit `Strg+C` im Terminal beendest du den Server.
