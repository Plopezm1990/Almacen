# 02 · Mapa del sistema de apariencia

Cómo funciona hoy. Leído en el código el 26/12/2026, versión `2d36e4ef`.

## En una frase

Cada empresa elige un diseño y seis colores. El programa los ajusta para que se lean y los aplica a todas las pantallas.

## Quién manda

| Orden | Qué | Estado |
|---|---|---|
| 1 | Prueba temporal («Probar en el programa») | Hecho. Solo la ve quien prueba. Aguanta una recarga. |
| 2 | Preferencia personal | **No existe.** Solo está en el comentario de `la-apariencia.js:8`. Ver AP-79. |
| 3 | Diseño de la empresa | Hecho. Se guarda en el servidor con la clave `apariencia`. |
| 4 | Interfaz base | Si la empresa no eligió, se usa Órbita. Si falla la carga, se usa la base. |

## Los archivos

| Archivo | Qué hace | Tamaño |
|---|---|---|
| `la-apariencia.js` | Motor. Lee, corrige, aplica y guarda los colores. | 1.123 líneas, 50 KB |
| `la-apariencia-editor.js` | Ventana «Apariencia de la empresa». | 1.071 líneas, 60 KB |
| `la-apariencia.css` | Todos los diseños y casi todo el aspecto. | 257 KB (43 KB comprimido) |
| `la-pase.css` y `la-pase-panel.js` | Portadas de Pase y Ascua con datos de sala. | 14 KB y 667 líneas |
| `la-orbita-shell.js` | Cabecera, menú y barra de abajo del móvil. | 51 KB |
| `la-plantillas-orbita.js` | Pone marcas para que el CSS sepa qué es cada bloque. | 154 líneas |
| `la-tablas-fichas.js` | Convierte tablas en fichas en el móvil. | 122 líneas |
| `dashboard-premium-v2.js` | Detalle plegable del Inicio. | 237 líneas |
| `tailwind.generated.css` | Clases de colocación. | 20 KB |
| `fuente.js` | El programa. Colores en `C2` (línea 101183). | 7,25 MB |

## Los colores

La empresa cambia seis. El motor calcula el resto.

| Campo del editor | Variable | De aquí salen |
|---|---|---|
| Fondo | `--c-bg` | El modo claro u oscuro. Con `--c-accent`, sale `--c-accent-soft` |
| Tarjetas | `--c-surface` | — |
| Texto | `--c-ink` | `--c-ink-soft` |
| Enlaces | `--c-accent` | `--c-focus-ring` y `--c-accent-soft` |
| Botón | `--c-accent-fill` | `--c-on-accent`. En modo claro, también el menú (`--c-chrome`) |
| Detalle | `--c-divider` | `--c-line` y `--c-border-control`, subidos a 3:1 |

- El motor pone 25 variables en `<html>` (`la-apariencia.js:367`).
- Los colores de estado (rojo, ámbar y verde) son fijos: uno para claro y otro para oscuro (`la-apariencia.js:141`). Está bien así.
- Para el papel hay un color aparte, `--la-color-papel`, con 4,5:1 sobre blanco.
- El verde `#123B2D` (`C2.chrome`) es fijo a propósito para el menú y las cabeceras oscuras. Pero se ha colado en botones y tarjetas del contenido. Ver AP-37 y AP-02.

## El ajuste automático

`resolverColores` (`la-apariencia.js:197`) corrige así:

- Texto y enlaces: 4,5:1 como mínimo.
- Botones y bordes de campos: 3:1 como mínimo.
- Tarjetas y fondo: siempre los dos claros o los dos oscuros.

Se probaron cinco juegos de colores malos: todo gris, rojo y verde, amarillo, tonos medios y negro. **Los cinco se pudieron leer.** Lo que falta es avisar cuando el color se confunde con un error. Ver AP-40.

## Letra, redondeo y espacios

| Diseño | Modo | Letra | Títulos | Redondeo |
|---|---|---|---|---|
| Oliva | Claro | IBM Plex Sans | IBM Plex Sans | 12 px |
| Claro | Claro | IBM Plex Sans | IBM Plex Sans | 10 px |
| Pulso | Oscuro | IBM Plex Sans | IBM Plex Sans | 8 px |
| Patio | Claro | IBM Plex Sans | IBM Plex Sans | 14 px |
| Rumbo | Claro | IBM Plex Sans | IBM Plex Sans | 12 px |
| Sello | Claro | IBM Plex Sans | Source Serif 4 | 10 px |
| Órbita | Oscuro | Inter | Inter | 14 px |
| Ascua | Claro | Inter | Source Serif 4 | 14 px |
| Pase | Claro | Inter | Inter | 15 px |

Inter y Source Serif 4 van dentro del programa. IBM Plex Sans se pide a Google. Ver AP-87.

## El editor, paso a paso

1. Logo (y versión para el papel).
2. Estilo: los 9 diseños.
3. Color de tu marca: un color y el programa propone el resto.
4. Ajustar cada color: los seis campos y las seis paletas.
5. Pegar o guardar colores (en este equipo).
6. Cambios anteriores: los 10 últimos.

Lleva vista previa de Inicio, Caja y Ticket. Pregunta antes de cerrar con cambios. Si dos personas guardan a la vez, avisa y deja usar los propios.

## Guardado y otros equipos

- Se guarda en el servidor. Los demás equipos miran cada 30 segundos.
- Cada equipo recuerda la última apariencia de cada empresa y la pinta al arrancar.
- Si el servidor falla, sigue la última conocida. Si no hay ninguna, la base.
- El reparto entre dos equipos lo prueba `tests/rediseno/apar5-equipos-runtime.mjs`, con un servidor simulado. Con dos aparatos de verdad: **sin comprobar en esta auditoría**.

## Qué componentes usa cada pantalla

Las 45 pantallas usan las mismas piezas de `fuente.js`.

| Pieza | Línea | Dónde se usa |
|---|---|---|
| `SectionTitle` | 122151 | Título de casi todas las pantallas |
| `Card` | 122148 | Todas |
| `Btn` | 122154 | Todas |
| `Input` y `Field` | 122195 y 122243 | Formularios |
| `Empty` | 122384 | Listas vacías |
| `Pill2` | 122417 | Chapas de estado. Ver AP-76 |
| `Modal` | 124892 | Ventanas. Ver AP-01 |
| `SelectorProductoF5E3` | — | Mermas, Traspasos, Pedidos, Albaranes, Recetas y Devoluciones |

Excepciones con aspecto propio: Inicio (una portada por diseño), Hoy en el almacén, Cocina, TPV, la entrada y la consola de la plataforma.

## Decisiones ya tomadas que se respetan

- Se mantienen los 9 diseños y los 6 colores.
- Nada por debajo de 12 px en pantalla.
- Un solo selector de producto.
- Portada «Hoy» en Inventario.
- Glosario aprobado (`22_AVANCE_FASE_5.md`).
- Menú lateral oscuro.

Ninguna propuesta de esta auditoría deshace una de estas.
