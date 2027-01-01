# 35 · Entrega 5E · Partir fuente.js

Fecha: 01/01/2027. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con el programa construido igual que para publicar. No se tocó QA ni producción. No hay migraciones.

Hallazgo: AP-91 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Entrada lista antes de 2 s con 4G. La app instalada arranca sin red». El backlog añadía: «Quitar código sin uso y separar lo pesado (PDF, lectura de códigos, gráficas) para cargarlo al usarlo».

| Lo pedido | Resultado | Cómo se midió |
|---|---|---|
| Entrada lista antes de 2 s con 4G | **Sí: 1,78 s** (antes 2,42 s), medido por el navegador | Móvil de 390 × 844, 4G de 9 Mb/s con 150 ms de espera, procesador 4 veces más lento, sin caché. Mediana de 5 cargas. Es el momento en que aparece el botón «Entrar» |
| La app instalada arranca sin red | **Sí.** Sin conexión abre la pantalla de entrada en 0,13 s | Primera visita con red, se corta la red y se recarga. Chromium de verdad, con el trabajador (`sw.js`) registrado |
| Separar lo pesado para cargarlo al usarlo | Hecho para PDF y Excel, que eran lo pesado. Salen a `fuente-documentos.js` | La prueba nueva lo comprueba |
| Quitar código sin uso | Hecho: React, React-DOM y su planificador iban en su versión de **desarrollo**. Ahora van en la de producción, la misma versión (18.3.1) | La prueba nueva lo comprueba |

La misma carga, medida desde fuera (Playwright, desde que se pide la página hasta que la herramienta ve el botón), baja de 2,61 s a 2,11 s. Esa cifra suma unos 0,3 s que no son del programa: lo que tarda en llegar la primera respuesta y lo que tarda la herramienta en mirar. Por eso la medida que vale es la del navegador. Las dos se hicieron igual antes y después.

Lectura de códigos y gráficas: se buscaron. El programa no lleva librería de lectura de códigos (usa el lector que trae el navegador, `BarcodeDetector`, y los lectores que escriben como un teclado) ni de gráficas (las dibuja con su propio código). No hay nada que separar.

### Peso

| Archivo | Antes | Ahora |
|---|---|---|
| `fuente.js` | 7.344.825 bytes (1.493.185 comprimido) | 4.332.828 bytes (929.488 comprimido) |
| `fuente-documentos.js` (nuevo, se baja después) | — | 2.152.227 bytes (454.309 comprimido) |
| Todo lo que baja hasta la entrada | 1.730 KB | 1.174 KB |

Comprimido con gzip -9, como lo sirve Netlify.

## Qué se arregla

### 1. PDF y Excel fuera de la entrada

Antes, para ver la pantalla de entrada había que bajar también las librerías que hacen PDF (jsPDF, autoTable y las que usan) y Excel (SheetJS). Eran unos 2 MB que nadie usa al entrar.

Ahora van en `fuente-documentos.js`:

- `fuente.js` lo pide la primera vez que se exporta o se imprime un PDF o un Excel (conteo, Excel general, Excel de informes, PDF por WhatsApp). Si ya estaba bajado, no se nota.
- Además se baja solo en un rato libre, 3 segundos después de cargar la página. Así, cuando alguien pulsa «Exportar», ya está. Si el equipo tiene activado el «Ahorro de datos», no se baja hasta que se use.
- Si no hay conexión y el archivo no estaba, sale el aviso «No se pudo preparar el archivo. Revisa la conexión y vuelve a intentarlo.» y no se queda colgado. El siguiente intento lo vuelve a pedir.

### 2. React de producción

El programa llevaba React en modo desarrollo: más código (avisos para programadores) y más lento al pintar. Se cambió por la versión de producción oficial, la misma versión. No cambia nada de lo que se ve; la pantalla se pinta antes.

### 3. Arranque sin red

`sw.js` (el trabajador que ya recibía los avisos) ahora también guarda una copia del programa:

- Al abrir la app: primero la red. Sin red, la copia.
- Archivos con versión (`?v=…`): salen de la copia. Cada publicación cambia la versión, así que nunca se sirve un archivo viejo. Al llegar una versión nueva, la vieja se borra de la copia.
- En la primera visita la página carga antes de que el trabajador mande. Por eso la página le pasa la lista de archivos que cargó y él los guarda. La segunda vez ya abre sin red.
- Nunca guarda datos: no toca Supabase ni otras webs, ni las funciones de Netlify, ni nada que no sea leer. La copia solo lleva el programa.
- Se registra al cargar la página, no solo en la pantalla de avisos.

## Cambios que se ven

- La pantalla de entrada sale antes, sobre todo en móviles y con mala cobertura.
- La app instalada abre sin conexión. Sin red no puede entrar ni guardar en el servidor, pero abre y enseña la pantalla de entrada (antes salía la página de error del navegador).
- La primera exportación a PDF o Excel puede tardar un poco más si se hace en los 3 primeros segundos o con «Ahorro de datos». Después, igual que antes.

## Archivos

- `fuente.js`: sin las librerías de PDF y Excel; React de producción; cargador `cargarDocumentos5E`, precarga en rato libre y registro del trabajador. Las 3 funciones que hacen PDF o Excel esperan al cargador.
- `source-recovery/fuente-recuperado.js` (espejo): los mismos cambios en la parte de la app.
- `fuente-documentos.js` (nuevo): las librerías de PDF y Excel, sin cambios en su código.
- `sw.js`: copia para arrancar sin red.
- `index.html`: versión `fuente.js?v=ap5e-20270101`.
- `.github/scripts/build-netlify-publish.mjs`: publica `fuente-documentos.js`.
- `_headers`: `fuente-documentos.js` sin caché larga (como `fuente.js`).
- Pruebas nuevas: `tests/rediseno/ap5e-partir-fuente-contract.mjs` y `tests/rediseno/ap5e-documentos-runtime.mjs`.

## Pruebas

- Las dos pruebas nuevas se escribieron antes del cambio y fallaron (38 puntos la primera). Ahora pasan enteras.
- `ap5e-partir-fuente-contract`: las librerías no están en `fuente.js`; `fuente-documentos.js` existe y solo exporta lo que usa la app; pesos máximos; React de producción; el cargador reintenta si falla; las funciones de PDF y Excel esperan; el aviso sin red; la precarga; el trabajador y su registro; la página le pasa los archivos; publicación y cabeceras.
- `ap5e-documentos-runtime`: importa `fuente-documentos.js` de verdad y hace un PDF con tabla (empieza por `%PDF-`) y un Excel (empieza por `PK`). Prueba el cargador con una descarga falsa que falla y luego va bien. Simula el trabajador: guarda, sirve sin red, no toca Supabase ni lo que no es leer, no guarda errores, borra versiones viejas y guarda los archivos que le pasa la página.
- Chromium con el programa construido: la entrada sale sin errores en la consola. `fuente-documentos.js` no se pide antes de la entrada; se baja solo hacia los 4,8 s. El arranque sin red funciona (34 archivos en la copia).
- Al probar el arranque sin red en Chromium salió un fallo que la simulación no veía: en la primera visita solo se guardaban 2 archivos, porque la página cargó antes de que el trabajador mandara. Se arregló pasándole la lista (con prueba nueva antes del arreglo).
- La primera batería dio 40 fallos, todos de pruebas que ya había. Se corrigieron así:
  - 21 vigilan que `index.html` pida una versión nueva de `fuente.js`: aceptan también `ap5e-20270101`.
  - 18 montan el espejo con sustitutos de jsPDF y Excel pasados como parámetros, y chocaban con las variables nuevas del cargador. Se arregló en el programa, no en las pruebas: las variables van con `var` y sin valor inicial, que admite el sustituto. Una comprobación nueva del contrato (C11) lo vigila. Una de estas 18 también vigilaba la versión y la acepta ya.
  - 1 cortaba el código en `function exportarExcelGeneral(`, que ahora es `async function`: la marca incluye el `async`.
- Batería completa: 567 de 567 pasan (las 565 de antes y las 2 nuevas), y las 8 pruebas de documentos también.

## Lo que no cubre

- Lo que queda en `fuente.js` es la app y las librerías que hacen falta al entrar (React y Supabase). Partir la propia app por pantallas (que Informes o Configuración bajen al abrirlas) haría la entrada aún más rápida, pero pide rehacer cómo se construye `fuente.js`. No hacía falta para llegar a 2 s.
- Sin red la app abre, pero no puede entrar si la sesión no estaba guardada, ni guardar en el servidor. Lo que ya hacía el modo local sin conexión sigue igual.
- Los botones de exportar (PDF de conteo, Excel, PDF por WhatsApp) no se pulsaron en Chromium: piden una sesión con datos. Lo cubren las pruebas (el módulo hace un PDF y un Excel de verdad, y el cargador espera y reintenta). Se comprobará en QA.
- La medida es de laboratorio (este equipo con la red y el procesador frenados). En QA se puede repetir con un móvil real.

## Horas

Previstas: 24. Hechas: unas 26, con las pruebas, el arreglo de la primera visita sin red y el cambio a React de producción.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. Los equipos que ya tengan el trabajador nuevo lo cambian solos por el de la versión anterior al abrir la app (el navegador compara `sw.js` en cada visita). No hay migraciones ni datos nuevos.

## Siguiente paso

La fase 5 queda entera en la rama. Lo siguiente es probarla en QA-A2 (las 5 entregas juntas) y, con permiso, publicarla.
