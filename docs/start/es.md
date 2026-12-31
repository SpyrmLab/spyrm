# Spyrm · Primeros pasos

[Guía completa en inglés](../../README.md) · [Seguridad](../../SECURITY.md)

Para clasificar tus propios mensajes, abre **spyrm-offline.html** en un navegador reciente. Edita los grupos de ejemplos, entrena el modelo y prueba una frase que no hayas usado antes. Guarda el resultado en JSON o como una herramienta HTML que funciona sin conexión.

Para conservar el historial, abre la [vista previa de escritorio](../desktop.md). La instalación del laboratorio de idiomas y sus modelos es independiente.

Para consultar un PDF, abre [Echo Library](../library.md) y revisa el fragmento citado. También puedes [elegir una GPU](../accelerators.md) e invitar a otra persona a probar un modelo.

## Desde el código fuente

Usa Node.js 22 o posterior. Ejecuta los comandos en la carpeta del proyecto con una carpeta de salida nueva.

```sh
node cli.mjs train tools --out runs/first
node cli.mjs predict runs/first "Show me the release notes"
```

La ruta esperada es `releases`. Prueba también una consulta que no tenga relación con el tema. El clasificador puede equivocarse. No ejecuta herramientas.

Para abrir la interfaz, ejecuta `npm start` y visita [el laboratorio local](http://127.0.0.1:4937/). Cierra el servidor con Ctrl+C. Los modelos exportados pueden contener palabras de tus ejemplos. No compartas datos privados.
