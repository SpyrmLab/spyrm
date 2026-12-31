# Spyrm · Primeros pasos

[Guía en inglés](../../README.md) · [Seguridad](../../SECURITY.md)

## Clasifica mensajes en el navegador

1. [Abre el entrenador en el navegador](https://spyrmlab.github.io/spyrm/) o descarga [spyrm-offline.html](https://github.com/SpyrmLab/spyrm/releases/download/v0.30.0/spyrm-offline.html) y abre el archivo sin conexión. Elige **Español** en el menú superior.
2. Deja los ejemplos en inglés tal como están. Selecciona **CPU** y pulsa **Entrenar modelo**.
3. En **Prueba tu modelo**, escribe primero `Can you track my package?` y después `Please refund my jacket`. Deberías ver `Delivery` (envíos) y `Returns` (devoluciones), respectivamente.

Prueba también con `Where is the moon?`. En la prueba con CPU, el modelo eligió `Delivery` aunque la pregunta no encaja en ninguna categoría. Cambia algunos ejemplos por mensajes propios, vuelve a entrenar el modelo y compara los resultados.

Con **Descargar HTML** guardas el clasificador en un archivo que funciona sin conexión. También puedes guardar el modelo en JSON. Ambos archivos pueden contener palabras de los ejemplos. Evita compartirlos si usaste datos privados.

## Guarda tus pruebas y comprueba las fuentes

La [versión preliminar de escritorio](../desktop.md) conserva el historial de experimentos. En [Echo Library](../library.md) puedes buscar en un PDF y comprobar el pasaje citado. Para generar respuestas, instala un modelo de lenguaje por separado. Consulta la [guía de configuración de la GPU](../accelerators.md).

## Ejecuta el código fuente

Necesitas Git y Node.js 22 o posterior. Abre una terminal en una carpeta que aún no contenga una subcarpeta llamada `spyrm`.

```sh
git clone https://github.com/SpyrmLab/spyrm.git
cd spyrm
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

Busca `"route": "releases"` en el resultado. El modelo sugiere un destino y no ejecuta comandos. Para repetir el entrenamiento, cambia `runs/first` por una ruta nueva en ambos [comandos de la CLI](../cli.md).

Desde la carpeta `spyrm`, ejecuta `npm start` y abre `http://127.0.0.1:4937/` en el navegador. Para detener el servidor, pulsa `Ctrl+C` en la terminal.
