# Spyrm · Premiers pas

[Guide complet en anglais](../../README.md) · [Sécurité](../../SECURITY.md)

Ouvrez **spyrm-offline.html** dans un navigateur récent. Modifiez les groupes d’exemples, entraînez le modèle et essayez une phrase inédite. Enregistrez les poids en JSON ou exportez un outil HTML utilisable hors ligne.

Pour conserver vos essais, choisissez l’[application de bureau en préversion](../desktop.md). Le laboratoire de langue et ses modèles demandent une installation séparée.

Pour poser une question sur un PDF, ouvrez [Echo Library](../library.md) et vérifiez le passage cité. Vous pouvez aussi [choisir un GPU](../accelerators.md) et inviter une personne à essayer un modèle.

## Depuis le code source

Avec Node.js 22 ou une version ultérieure, exécutez ces commandes à la racine du projet. Choisissez un nouveau dossier de sortie.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

La réponse attendue est `releases`. Essayez ensuite une question hors sujet. Le classifieur peut se tromper. Il ne déclenche aucune action.

Pour ouvrir l’interface, lancez `npm start`, puis accédez au [laboratoire local](http://127.0.0.1:4937/). Arrêtez le serveur avec Ctrl+C. Un export peut révéler le vocabulaire de vos exemples. Gardez les données privées sur votre appareil.
