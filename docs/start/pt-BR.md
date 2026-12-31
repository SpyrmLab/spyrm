# Spyrm · Primeiros passos

[Guia em inglês](../../README.md) · [Segurança](../../SECURITY.md)

## Classifique mensagens no navegador

1. [Abra a ferramenta de treinamento no navegador](https://spyrmlab.github.io/spyrm/) ou baixe [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.29.0/spyrm-offline.html) e abra o arquivo sem conexão com a internet. Selecione **Português (Brasil)** no menu superior.
2. Mantenha os exemplos em inglês como estão. Selecione **CPU** e clique em **Treinar modelo**.
3. Em **Teste seu modelo**, digite primeiro `Can you track my package?` e depois `Please refund my jacket`. Os resultados esperados são `Delivery` (entregas) e `Returns` (devoluções), nessa ordem.

Experimente também `Where is the moon?`. No teste com CPU, o modelo escolheu `Delivery` mesmo que a pergunta não se encaixasse em nenhuma das categorias. Troque alguns exemplos por mensagens próprias, treine o modelo de novo e compare os resultados.

Clique em **Baixar HTML** para salvar o classificador em um arquivo que funciona sem internet. Você também pode salvar o modelo em JSON. Os dois arquivos podem conter palavras dos exemplos. Se usou dados privados, evite compartilhar esses arquivos.

## Salve seus testes e confira as fontes

A [versão preliminar para computador](../desktop.md) mantém o histórico dos experimentos. Na [Echo Library](../library.md), você pode pesquisar em um PDF e conferir o trecho citado. Para gerar respostas, instale um modelo de linguagem à parte. Consulte o [guia de configuração da GPU](../accelerators.md).

## Execute o código-fonte

Você precisa do Git e do Node.js 22 ou superior. Abra o terminal em uma pasta que ainda não contenha uma subpasta chamada `spyrm`.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Procure `"route": "releases"` no resultado. O modelo sugere um destino sem executar comandos. Para repetir o treinamento, substitua `runs/first` por um novo caminho nos dois [comandos](../cli.md).

Na pasta `spyrm`, execute `npm start` e abra `http://127.0.0.1:4937/` no navegador. Pressione `Ctrl+C` no terminal para parar o servidor.
