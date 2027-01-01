# 08 · Rendimiento y código CSS

## Cuánto tarda en abrir

Hasta ver la pantalla de entrada. Con archivos comprimidos y sin nada guardado de antes. Una medida por caso: sirve para comparar, no como dato exacto.

| Equipo y red | Primer dibujo | Entrada lista |
|---|---|---|
| Ordenador, red local | 0,17 s | 0,9 s |
| Móvil barato (procesador 4 veces más lento), wifi de 20 Mb/s | 0,28 s | 1,6 s |
| Móvil barato, 4G de 9 Mb/s | 0,61 s | 2,7 s |

Está bien. El riesgo está en las redes malas y en cada versión nueva, que obliga a bajar otra vez `fuente.js`.

**Sin comprobar:** el tiempo desde que se entra hasta que salen los datos reales. Hace falta el servidor.

## Cuánto pesa

| Archivo | Tamaño | Comprimido |
|---|---|---|
| `fuente.js` | 7.250.837 B | 1.479.775 B |
| `la-apariencia.css` | 256.964 B | 43.177 B |
| `la-apariencia-editor.js` | 59.759 B | 15.200 B |
| `la-orbita-shell.js` | 50.525 B | 13.904 B |
| `la-apariencia.js` | 50.339 B | 13.859 B |
| `tailwind.generated.css` | 19.633 B | 4.649 B |
| `la-pase.css` | 14.326 B | 3.108 B |

El CSS casi no cuesta tiempo. Ordenarlo es para poder cambiar cosas sin miedo, no para ir más rápido.

## Reglas que no se usaron

Se recorrieron las 45 pantallas en los 9 diseños a 1440 px y en 4 diseños a 390 px, y se abrió el editor.

| Archivo | Usado |
|---|---|
| `la-apariencia.css` | 49,9 % |
| `tailwind.generated.css` | 47,4 % |
| `la-pase.css` | 38,4 % |

**Ojo:** no se midieron las ventanas, la impresión, la tablet ni los datos con servidor. Parte de lo «no usado» sí hace falta. No se debe borrar nada sin comprobarlo.

## Lo que se ha contado en `la-apariencia.css`

| Cosa | Cantidad |
|---|---|
| Bloques de reglas | 1.255 |
| `!important` | 839 |
| `@media` | 71 |
| Colores escritos a mano | 495 (252 distintos) |
| Sombras | 32 |
| Selectores repetidos | 153, en 339 bloques |
| Comentarios | 32 KB |

En la parte del programa de `fuente.js` hay 245 colores escritos a mano y 778 textos con tamaños de 10 a 11,5 px, que el CSS sube a 12.

## Por qué hay tantos `!important`

1. `fuente.js` pone los estilos dentro de cada elemento (`style="…"`).
2. Eso gana a cualquier hoja de estilos.
3. Para cambiarlo desde fuera hace falta `!important`.
4. Y para cambiar ese, otro.

Hay reglas que buscan un color dentro del texto del estilo (`[style*="#123B2D"]`). No funcionan cuando el navegador lo guarda como `rgb(18, 59, 45)`. Por eso queda el verde fijo (AP-37).

## Cómo ordenarlo sin romper nada

1. **Foto de antes.** Guardar capturas de las 45 pantallas en 9 diseños. Ya existe el guion de esta auditoría.
2. **Freno.** Una prueba que cuente colores a mano y `!important` y falle si suben.
3. **Colores.** Cambiar los de `fuente.js` por variables, pantalla a pantalla (AP-86).
4. **Escalas.** Letra, espacios, redondeos y sombras (AP-88).
5. **Capas.** `@layer base, componentes, disenos, impresion`. Primero el envoltorio, sin cambiar reglas (AP-90).
6. **Borrar.** Bloque a bloque, comparando capturas (AP-89).
7. **Partir `fuente.js`** al final, cuando todo lo demás esté firme (AP-91).

Atención con las capas: un `!important` dentro de `@layer` gana al revés que fuera. Hay que hacerlo todo en una entrega y con capturas.

## Los hallazgos de este documento

| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| AP-37 | Verde fijo en botones elegidos | Todos menos Órbita (en Recetas, también Órbita) | Todos | Todos | «Sala / restaurante», «Todos», «Todas» y «A ingresar en Hacienda» salen en verde #123B2D aunque la empresa sea azul o granate. | La marca de la empresa no llega. Parece un error. | capturas/venta_ascua_390_propietario.png, capturas/fichas_orbita_390_propietario.png. Medido en TPV, Libro de IVA, Productos, Saldo y Recetas. la-apariencia.css:2320-2321 busca el texto «#123B2D», pero el navegador lo guarda como `rgb(18, 59, 45)`. | Alta | Cambiar `C2.chrome` por `var(--c-accent-fill)` y el texto por `var(--c-on-accent)` en fuente.js:124523, 126857, 128245, 128257, 131639, 139631, 121986 y 122028. El menú oscuro fijo fue una decisión (comentario en `C2`) y se respeta: esto solo toca botones y tarjetas del contenido. | 4 |
| AP-76 | Etiquetas de estado | Todos | Todos | Todos | El fondo de la chapa se hace con `color + "22"`. Con una variable CSS eso no es un color válido y se queda sin fondo. | Unas chapas tienen fondo y otras no. | fuente.js:122417 y fuente.js:134730. `var(--c-red)22` no es CSS válido. | Media | Usar las parejas suaves (`--c-red-soft`, `--c-amber-soft`, `--c-green-soft`). | 2 |
| AP-86 | Colores escritos a mano en pantallas | Todos | Todos | Propietario | Saldo de almacén y Reconciliación usan beige, tinta y verdes propios (#16a34a, #d97706, #dc2626). | No cambian con la empresa ni con el modo oscuro. | 245 colores escritos a mano en la parte del programa de fuente.js. Medidas en saldo y diagnóstico. | Media | Cambiarlos por `--c-green`, `--c-amber`, `--c-red` y `--c-surface`. Una prueba que no deje añadir más. | 10 |
| AP-87 | Letra IBM Plex Sans | Los seis primeros | Todos | Todos | Se pide a Google en cada arranque. Inter y Source Serif 4 ya van dentro del programa. | Si la red bloquea a Google, cambia la letra y se mueve el texto. Además se envía la IP a un tercero. | index.html:21 (fonts.googleapis.com). `recursos-orbita/` tiene las otras letras en `.woff2`. | Media | Guardar IBM Plex Sans y Mono en el programa, como ya se hizo con las otras. | 2 |
| AP-88 | Escalas sin dueño | Todos | Todos | Todos | Hay unas 25 medidas de letra en el código, unas 30 formas de redondeo, 32 sombras y 252 colores distintos en el CSS. | La misma tarjeta sale distinta según la pantalla. | 778 textos con 10, 10,5, 11 u 11,5 px en fuente.js, que el CSS sube a 12. Redondeos y sombras contados en la-apariencia.css. | Media | Las escalas del documento 10: 6 letras, 6 espacios, 3 redondeos y 2 sombras. | 20 |
| AP-89 | CSS sin usar | Todos | Todos | Todos | La mitad de la-apariencia.css no se usó nunca en la prueba. | Cuesta cambiar algo sin romper otra cosa. | Cobertura en 45 pantallas, 9 diseños a 1440 y 4 a 390: 49,9 % usado (la-apariencia.css), 38,4 % (la-pase.css), 47,4 % (tailwind). Ventanas, impresión y 820 px no entran, así que el sobrante real es menor. | Media | Lista de reglas sin uso, comprobar una a una con capturas antes y después, y borrar por bloques. | 14 |
| AP-90 | `!important` en la-apariencia.css | Todos | Todos | Todos | Hay 839 `!important` y 153 selectores escritos más de una vez (339 bloques). | Cada arreglo obliga a poner otro `!important`. | Contado en el archivo: 256.964 bytes (43.177 comprimido), 1.255 bloques, 71 `@media`. | Media | Ordenar por capas con `@layer` (base, componentes, diseños, impresión) y sacar los estilos en línea de fuente.js a clases. | 30 |
| AP-91 | Archivo principal | Todos | Todos | Todos | fuente.js pesa 7,25 MB (1,48 MB comprimido) y se carga entero, también para un camarero que usa 4 pantallas. | En un móvil barato con 4G la entrada tarda 2,7 s; cada versión nueva se descarga entera. | Medido con compresión: 0,9 s en ordenador; 1,6 s con wifi de 20 Mb/s y CPU ×4; 2,7 s con 4G de 9 Mb/s y CPU ×4. | Media | Quitar código sin uso y separar lo pesado (PDF, lectura de códigos, gráficas) para cargarlo al usarlo. | 24 |
