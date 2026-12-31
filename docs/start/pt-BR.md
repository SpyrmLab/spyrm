# Spyrm · Primeiros passos

[Guia completo em inglês](../../README.md) · [Segurança](../../SECURITY.md)

Abra **spyrm-offline.html** em um navegador atualizado. Edite os grupos de exemplos, treine o modelo e teste uma frase nova. Salve os pesos em JSON ou exporte uma ferramenta HTML para usar sem internet.

Para manter o histórico dos testes, use a [versão preliminar para computador](../desktop.md). O laboratório de linguagem e os modelos adicionais exigem uma instalação separada.

Abra a [Echo Library](../library.md) para fazer perguntas sobre um PDF e consultar o trecho citado. Você também pode [escolher uma GPU](../accelerators.md) e convidar alguém para testar um modelo.

## Usar o código-fonte

Use o Node.js 22 ou mais recente. Execute estes comandos na pasta do projeto e escolha uma nova pasta de saída.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

A categoria esperada é `releases`. Teste também uma pergunta fora do assunto. O classificador pode errar e não executa ferramentas.

Para abrir a interface, execute `npm start` e acesse o [laboratório local](http://127.0.0.1:4937/). Use Ctrl+C para encerrar o servidor. As exportações podem conter palavras dos exemplos. Proteja os seus dados privados.
