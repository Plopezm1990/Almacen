# Plan de arreglos

Entregas pequeñas, en orden. Cada una empieza con una prueba automática que falla y termina con ella pasando. Las horas son el tamaño del trabajo para una persona experta; son una estimación.

**Total: unas 82 horas.** Las entregas 1 y 2 (24,5 horas) ya arreglan lo grave.

| Entrega | Qué consigue | Horas | Riesgo |
|---|---|---|---|
| 1 | El color llega a todo y siempre se lee · **hecha en la rama, sin publicar** ([avance](05_AVANCE.md)) | 18 | Medio |
| 2 | La ventana dice la verdad · **hecha en la rama, sin publicar** ([avance](05_AVANCE.md)) | 6,5 | Bajo |
| 3 | Ventana nueva · **hecha en la rama, sin publicar** ([avance](05_AVANCE.md)) | 28 | Medio |
| 4 | El logo, donde importa · **hecha en la rama, sin publicar** ([avance](05_AVANCE.md)) | 17,5 | Medio |
| 5 | Llega a todos los equipos y se puede volver atrás · **hecha en la rama, sin publicar** ([avance](05_AVANCE.md)) | 11,5 | Medio |

Se hace todo en la rama de trabajo. Se prueba en QA y se publica solo con autorización del propietario, entrega por entrega.

---

## Entrega 1 · El color llega a todo y siempre se lee · 18 h
- **Estado:** hecha en la rama, sin publicar. Medidas y diferencias con este plan en [05_AVANCE.md](05_AVANCE.md). La prueba quedó en un solo archivo, `tests/rediseno/apar1-apariencia-color-contract.mjs`; la medición en navegador se hizo con Chromium fuera de la CI.
- **Arregla:** A01, A02 (corrección automática y ventana siempre legible), A03 y A04. **Deben salir juntas:** con A01 sola, los avisos dejarían de leerse en 37 de 63 combinaciones.
- **Archivos:** `fuente.js` y su copia en `source-recovery/`, `la-apariencia.js`, `la-apariencia.css`, `la-apariencia-editor.js`.
- **Prueba primero:** `tests/rediseno/apar1-color-llega-runtime.mjs`. Abre el programa con fondo amarillo y botón rosa y mide esos colores dentro de Inicio, TPV, Cocina, Caja y Productos. Hoy falla. `tests/rediseno/apar1-contraste-contract.mjs`: 63 combinaciones de fábrica y 4.096 colores propios contra los mínimos; hoy falla. Y los 9 diseños con portada.
- **Riesgo:** medio. Una empresa que ya guardó un diseño verá de golpe el cambio completo. Antes de publicar hay que contar cuántas hay (solo el número) y avisarlas.
- **Volver atrás:** publicar la versión anterior. No toca la base de datos ni lo guardado.
- **Aceptación:** capturas a 390, 820 y 1440 px con un color llamativo y con Órbita, que debe quedar igual que hoy.

## Entrega 2 · La ventana dice la verdad · 6,5 h
- **Estado:** hecha en la rama, sin publicar. Medidas y diferencias con este plan en [05_AVANCE.md](05_AVANCE.md). A28 ya salió en la entrega 1. Para A33 se trae «Source Serif 4» con el programa en vez de Georgia, que no está en todos los equipos.
- **Arregla:** A05, A06, A21, A22, A23, A28, A32, A33.
- **Archivos:** `la-apariencia-editor.js`, `la-apariencia.js`, `la-apariencia.css`, `la-orbita-shell.js`, `fuente.js` y su copia.
- **Prueba primero:** `tests/rediseno/apar2-ventana-honesta-runtime.mjs`: lo marcado es lo que se ve; «Colores originales» no depende de lo probado antes; no hay botón de apariencia en la entrada.
- **Riesgo:** bajo.
- **Volver atrás:** publicar la versión anterior.

## Entrega 3 · Ventana nueva · 28 h
- **Estado:** hecha en la rama, sin publicar. Por decisión del propietario se mantienen los 9 diseños (A18 no se hace; A20 sí) y los seis colores (A11 queda en muestras y pasos; A30 se arregla con «Borrar»). Medidas y diferencias en [05_AVANCE.md](05_AVANCE.md).
- **Arregla:** A07, A08, A09, A10, A11, A16, A17, A18, A26, A27, A29 y A30. Las horas son menores que la suma de las fichas porque se escribe una sola vez.
- **Archivos:** `la-apariencia-editor.js` (se reescribe siguiendo `03_PROPUESTA.html`), `la-apariencia.js`, `la-orbita-shell.js`, buscador y menú en `fuente.js` y su copia.
- **Cómo se guarda:** igual que ahora, con los seis colores que el servidor ya admite, calculados desde uno. No hace falta cambiar la base de datos.
- **Prueba primero:** `tests/rediseno/apar3-ventana-runtime.mjs`: elegir y guardar solo con teclado sin perder el sitio; cerrar con cambios pregunta; choque sin perder lo elegido; vista previa igual al programa; se encuentra con las siete palabras; textos sin palabras prohibidas; letra de 12 px o más; 390, 820 y 1440 px.
- **Riesgo:** medio, por los diseños que se retiran.
- **Volver atrás:** los diseños antiguos siguen reconocidos, así que publicar la versión anterior los recupera.
- **Aceptación:** 5 propietarios, y que 4 terminen en menos de 5 minutos sin ayuda.

## Entrega 4 · El logo, donde importa · 17,5 h
- **Arregla:** A12, A13, A24 y A25.
- **Archivos:** `fuente.js` y su copia (menú, ticket, PDF, informes, preparación del logo), `la-apariencia-editor.js`.
- **Prueba primero:** `tests/rediseno/apar4-logo-runtime.mjs`: logos cuadrado, apaisado, alto y blanco; proporción intacta en el PDF; logo en menú y ticket; el QR fiscal conserva su sitio y su tamaño de 35 mm.
- **Riesgo:** medio. El ticket es un documento fiscal: el logo no puede mover ni achicar el QR. Hay que probarlo en una impresora real de 80 mm.
- **Volver atrás:** publicar la versión anterior. El logo guardado no cambia.
- **Estado:** hecha en la rama, sin publicar. La versión para el papel y el aviso del logo blanco están también en la ficha de empresa. Se arregló además un guion antiguo que tapaba el logo del negocio en el menú lateral. Falta ver el ticket con una venta real en QA-A2 y en una impresora de 80 mm. Medidas en [05_AVANCE.md](05_AVANCE.md).

## Entrega 5 · Llega a todos los equipos y se puede volver atrás · 11,5 h
- **Arregla:** A14, A15 y el historial de A19 (el botón de «volver a la original» sale en la entrega 3, por eso aquí son menos horas). A31 cabe aquí.
- **Archivos:** `la-apariencia.js`, `la-apariencia-editor.js`, `la-apariencia.css` y una migración nueva que solo lee el historial.
- **Prueba primero:** `tests/rediseno/apar5-equipos-runtime.mjs` (dos equipos, sin conexión, cobro en marcha, cambio de empresa) y `tests/rediseno/apar5-historial-pglite-contract.mjs` (solo lee quien puede cambiarla y solo su empresa).
- **Riesgo:** medio, porque añade una lectura en el servidor. Primero en QA.
- **Volver atrás:** archivo de deshacer que quita solo esa lectura; el historial no se toca.
- **Estado:** hecha en la rama, sin publicar. Probada en QA-A2 el 26/12/2026, con la migración del historial aplicada en QA (no en producción). La caja avisa de un cobro en marcha (un cambio pequeño en `fuente.js`). Medidas y diferencias en [05_AVANCE.md](05_AVANCE.md). Paquete para producción preparado y ensayado (`supabase/production-migrations/apariencia/`); falta autorización para aplicarlo y publicar.

## A20
Desaparece al retirar Ascua y Pase en la entrega 3. Si el propietario prefiere conservarlos, se arregla en la entrega 2 (1 hora más).

## Después, solo si se pide
Tamaño de letra y claro u oscuro por persona, e imagen por local para empresas con marcas distintas. Sin estimar.
