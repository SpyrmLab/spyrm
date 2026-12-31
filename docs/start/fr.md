# Spyrm · Premiers pas

[Guide en anglais](../../README.md) · [Sécurité](../../SECURITY.md)

## Trier des messages dans le navigateur

1. [Ouvrez l’outil d’entraînement dans votre navigateur](https://spyrmlab.github.io/spyrm/) ou téléchargez [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-offline.html) et ouvrez le fichier hors ligne. Choisissez **Français** dans le menu en haut de la page.
2. Conservez les exemples en anglais. Sélectionnez **CPU** et cliquez sur **Entraîner le modèle**.
3. Dans **Tester le modèle**, saisissez d’abord `Can you track my package?`, puis `Please refund my jacket`. Vous devriez obtenir `Delivery` (livraison), puis `Returns` (retours).

Essayez aussi `Where is the moon?`. Lors du test sur CPU, le modèle a choisi `Delivery` alors que cette question ne relève d’aucune des deux catégories. Remplacez quelques exemples par vos propres messages, relancez l’entraînement et comparez les résultats.

Cliquez sur **Télécharger HTML** pour enregistrer le classifieur dans un fichier autonome utilisable hors ligne. Vous pouvez aussi enregistrer le modèle au format JSON. Les deux fichiers peuvent contenir des mots tirés de vos exemples. Gardez-les pour vous si vous avez utilisé des données privées.

## Conserver les essais et vérifier les sources

L’[application de bureau en préversion](../desktop.md) conserve l’historique de vos essais. Dans [Echo Library](../library.md), vous pouvez rechercher une information dans un PDF et lire le passage cité. Pour générer des réponses, installez un modèle de langue séparément. Consultez le [guide de configuration du GPU](../accelerators.md).

## Exécuter le code source

Installez Git et Node.js 22 ou une version ultérieure. Ouvrez un terminal dans un dossier qui ne contient pas encore de sous-dossier `spyrm`.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Cherchez `"route": "releases"` dans le résultat. Le modèle suggère une destination sans exécuter de commande. Pour recommencer l’entraînement, remplacez `runs/first` par un nouveau chemin dans les deux [commandes](../cli.md).

Dans le dossier `spyrm`, lancez `npm start`, puis ouvrez `http://127.0.0.1:4937/` dans votre navigateur. Appuyez sur `Ctrl+C` dans le terminal pour arrêter le serveur.
