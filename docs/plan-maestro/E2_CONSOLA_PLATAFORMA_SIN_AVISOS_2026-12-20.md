# E2 · Sin avisos «El almacenamiento no respondió a tiempo» en la consola de la plataforma (20/12/2026)

## Qué pasaba

Al abrir la consola de la plataforma, la consola del navegador se llenaba al rato de errores como este:

```
No se pudo cargar <colección> tras varios intentos: Error: El almacenamiento no respondió a tiempo
```

Ya estaba anotado en la fase 6d de VERI*FACTU: también pasaba en `main`. No rompía nada, pero ensuciaba la consola y hacía pensar en un fallo.

## Causa

- La consola de la plataforma (`plataforma-panel.js`) se pinta encima de la aplicación del negocio, que sigue montada por detrás.
- El administrador no pertenece a ningún negocio, así que la barrera de sincronización queda cerrada.
- Aun así, la aplicación de detrás intenta leer cada colección con `loadKey`. Esas lecturas no reciben respuesta.
- Al vencer el plazo, cada una deja un error en la consola y un aviso de «fallo de carga».
- Con la pantalla «Elige tu contraseña» pasa lo mismo.

## Qué cambia

Solo en la pantalla (`fuente.js` y su copia `source-recovery/fuente-recuperado.js`). Sin migración.

- Función nueva `aplicacionTapadaPorPlataformaE2()`. Dice si la aplicación está tapada: mira la clase `la-plataforma-abierta` o los nodos `la-plataforma-root` y `la-plataforma-cambio-root`.
- `loadKey`:
  - Si la aplicación está tapada, no lee, no espera y no avisa: devuelve el valor por defecto.
  - Si el panel se abre mientras una lectura espera, al vencer el plazo devuelve el valor por defecto sin dejar error.
  - Sin panel, todo sigue igual: un fallo real de carga se sigue avisando.
- El valor por defecto no se queda en la aplicación. Al pasar del panel o de la contraseña a la aplicación, la página siempre se recarga («Abrir mi aplicación», «← Plataforma», «Guardar contraseña y entrar» y «Cerrar sesión»), y la aplicación vuelve a cargar con la barrera ya validada.
- Antes, en este mismo caso, las lecturas también acababan devolviendo el valor por defecto, solo que después de esperar y dejando errores. Los datos no cambian.

## Pruebas

La prueba nueva es `tests/rediseno/e2-consola-plataforma-sin-avisos-carga-contract.mjs`. Ejecuta el `loadKey` real con un almacenamiento que nunca responde y comprueba estos casos:

| Caso | Resultado esperado |
|---|---|
| Panel abierto | Sin lectura, sin espera y sin avisos |
| Pantalla de contraseña abierta | Lo mismo |
| Panel abierto mientras la lectura espera | Sin error al vencer el plazo |
| Sin panel | El error y el aviso de siempre |

Además comprueba que el panel usa esos mismos nombres y que recarga la página al pasar a la aplicación. Con el código anterior la prueba falla.

Las pruebas que ya tocaban la carga, los avisos de fallo y el panel de la plataforma siguen pasando: PM16 LA-025, P1 primer arranque, panel P05, multilocal, «fallar cerrado» y ensayo F5.

## Estado

- En el PR 271, sin fusionar.
- Falta verlo con la cuenta real del administrador: abrir la consola, esperar medio minuto y comprobar que la consola del navegador ya no muestra esos errores. Claude no usa esa cuenta.
