# Spyrm · クイックスタート

[英語のガイド](../../README.md) · [セキュリティ](../../SECURITY.md)

## ブラウザーでメッセージを分類する

1. [ブラウザーで学習ツールを開きます](https://spyrmlab.github.io/spyrm/)。オフラインで使う場合は [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.28.0/spyrm-offline.html) をダウンロードして開きます。画面上部のメニューで「日本語」を選びます。
2. 英語の例文はそのままにして、**CPU** を選び、「モデルを訓練」を押します。
3. 「モデルを試す」に `Can you track my package?` と入力します。次に、入力内容を `Please refund my jacket` に置き換えます。予測結果は順に `Delivery`（配送）、`Returns`（返品）となるはずです。

続いて `Where is the moon?` を試してみてください。どちらの分類にも当てはまらない質問ですが、CPU でのテストでは `Delivery` と判定されました。例文の一部を自分のメッセージに置き換えて再学習し、結果を比べてみましょう。

「ダウンロード HTML」を押すと、オフラインで使える分類ツールを保存できます。モデルは JSON 形式でも保存できます。どちらのファイルにも例文の単語が含まれる場合があります。機密情報を使った場合は共有を控えてください。

## 実験の履歴を残し、出典を確かめる

[デスクトップ版プレビュー](../desktop.md)では実験の履歴を保存できます。[Echo Library](../library.md) では PDF を検索し、引用された箇所を確認できます。回答の生成には別途言語モデルが必要です。[GPU の設定方法](../accelerators.md)もご覧ください。

## ソースコードから実行する

Git と Node.js 22 以降を用意してください。`spyrm` というフォルダーがまだ存在しない場所でターミナルを開きます。

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

出力に `"route": "releases"` と表示されることを確認します。モデルは振り分け先を提案するだけで、コマンドを実行することはありません。再度学習する場合は、[学習と予測の両方のコマンド](../cli.md)で `runs/first` を新しいパスに変更してください。

`spyrm` フォルダーで `npm start` を実行し、ブラウザーで `http://127.0.0.1:4937/` を開きます。ターミナルで `Ctrl+C` を押すとサーバーが停止します。
