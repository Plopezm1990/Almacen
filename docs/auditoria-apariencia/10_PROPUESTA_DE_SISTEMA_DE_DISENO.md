# 10 · Propuesta de sistema de diseño

La idea: **la empresa elige la personalidad y el programa garantiza que se entienda.** Se parte de lo que ya hay. No es un diseño nuevo.

## Quién cambia qué

| Cosa | Empresa | Persona o equipo | Nadie (fijo) |
|---|---|---|---|
| Diseño (los 9) | ✔ | | |
| Los 6 colores y el logo | ✔ | | |
| Claro, oscuro o como el equipo | Puede permitirlo o no | ✔ | |
| Letra grande | | ✔ | |
| Rojo, ámbar y verde de estado | | | ✔ |
| Tamaños de letra, espacios y botones | | | ✔ |
| Sitio de los botones y orden de las pantallas | | | ✔ |
| Textos y nombres | | | ✔ |
| Contraste mínimo | | | ✔ |

## Color

Se mantienen las variables de hoy. Una pantalla solo puede usar estas.

| Para qué | Variable | Regla |
|---|---|---|
| Fondo | `--c-bg` | |
| Tarjeta | `--c-surface` | |
| Texto | `--c-ink` | 4,5:1 o más |
| Texto de apoyo | `--c-ink-soft` | 4,5:1 o más |
| Enlace, marca | `--c-accent` | Nunca en cifras ni en avisos |
| Botón principal y elemento elegido | `--c-accent-fill` con `--c-on-accent` | 3:1 el botón, 4,5:1 su texto |
| Borde de campo | `--c-border-control` | 3:1 o más |
| Línea de separación | `--c-divider` | 1,5:1 o más |
| Foco | `--c-focus-ring` | 3:1 o más, 3 px |
| Bien, ojo, mal | `--c-green`, `--c-amber`, `--c-red` | Siempre con icono y palabra |
| Fondo de aviso | `--c-green-soft`, `--c-amber-soft`, `--c-red-soft` | |

**Qué significa cada color.** Es igual en todas las pantallas:

- Verde: bien, cobrado, recibido, sube lo bueno.
- Ámbar: ojo, falta algo, se retrasa.
- Rojo: mal, error, borrar.
- Color de la empresa: pulsa aquí. Nada más.
- Gris: información.

Regla nueva para el motor: si el color de marca se parece al rojo de error, se avisa y se propone otro. Medida a decidir con pruebas: diferencia de tono y de claridad a la vez, también con daltonismo simulado.

## Letra

| Nombre | Tamaño | Uso |
|---|---|---|
| `--t-1` | 12 px | Notas. Es el mínimo |
| `--t-2` | 14 px | Texto normal y campos |
| `--t-3` | 16 px | Botones principales y listas en el móvil |
| `--t-4` | 20 px | Título de pantalla. Platos en Cocina |
| `--t-5` | 28 px | Cifra importante |
| `--t-6` | 40 px | Total a cobrar |

Pesos: 400, 600 y 700. Cifras siempre con ancho fijo (`tabular-nums`). En iPhone, los campos por debajo de 16 px hacen zoom solos: en el móvil, los campos van a 16 px.

## Espacio, forma y sombra

| Escala | Valores |
|---|---|
| Espacio | 4 · 8 · 12 · 16 · 24 · 32 px |
| Redondeo | Pequeño 8 px · Normal: el del diseño (8 a 15 px) · Redondo |
| Sombra | Ninguna en tarjetas · Una para menús · Una para ventanas |
| Alto de botón | 44 px · 56 px en cobrar, Cocina y fichar |
| Separación entre botones | 8 px · 16 px junto a uno de borrar |

## Piezas únicas

| Pieza | Regla |
|---|---|
| Botón | Cuatro tipos: principal (uno por pantalla), normal, de texto y de borrar. Desactivado: se lee y dice qué falta |
| Campo | Etiqueta arriba, ayuda debajo y error debajo con icono |
| Título de pantalla | `h1`, una acción principal y el resto en «⋯» |
| Lista | Tabla en ordenador, ficha en móvil. Buscar + «Filtros (n)» |
| Chapa de estado | Icono y palabra. Fondo suave y texto del color |
| Aviso | Tipo, qué pasó y qué hacer. Un aviso vacío no se dibuja |
| Lista vacía | Qué es, para qué sirve y un botón |
| Ventana | Título, contenido y pie fijo. Vuelve el foco a donde estaba |
| Dinero | `2,50 €`, una sola función |
| Fecha | `26 dic 2026`, una sola función |

## Estados que toda pantalla debe tener

| Estado | Qué se ve |
|---|---|
| Cargando | La forma de la pantalla en gris, si tarda más de 0,3 s |
| Vacío | La pieza de lista vacía |
| Listo | El contenido y «Actualizado a las…» si son datos vivos |
| Error | Aviso con «Reintentar». Los datos escritos no se pierden |
| Guardando | El botón dice «Guardando…» |
| Guardado | «Guardado», 3 segundos |
| No se pudo guardar | Aviso fijo hasta que se arregle |
| Sin conexión | Franja arriba, en todas las pantallas |

## Reglas para quien programa

1. Ningún color escrito a mano en una pantalla.
2. Ningún `!important` nuevo.
3. Ninguna medida fuera de las escalas.
4. Toda pantalla nueva pasa la prueba de los 9 diseños, tres anchos y axe.
5. Un nombre de pantalla se escribe en un solo sitio.

## Los hallazgos que se apoyan en este sistema

| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| AP-38 | Color de marca igual al color de error | Los nueve; peor en Órbita, Ascua y Patio | Todos | Todos | El detalle y el error se parecen mucho: 1,03-1,37:1 entre sí. En Órbita, un buen margen, «Trabajando» y «Dado de entrada» salen en coral, como los errores. | El color deja de avisar. | Órbita #FF8E7D frente a #FFB5A9; Ascua #9C3425 frente a #A31D1D; Patio #963C2E frente a #9C2937. capturas/direccion_orbita_390_propietario.png. | Alta | Cifras normales en color de texto. Verde, bien; ámbar, ojo; rojo, mal. Todo error lleva icono y palabra. | 6 |
| AP-70 | Botón principal | Todos | Todos | Todos | Hay varios botones principales a la vez: «Cambio de aceite», «Guardar vista», «Abrir ficha», «Reimprimir», «Corregir caché» y cuatro en «Por hacer». | Si todo destaca, nada destaca. | capturas/resumen_almacen_orbita_390_propietario.png, capturas/clientes_orbita_390_propietario.png. | Media | Uno por pantalla o por ventana. En las filas, botón secundario. | 5 |
| AP-79 | Preferencia personal | Todos | Todos | Todos | El código dice que existe una preferencia personal, pero no está hecha. Tampoco se mira si el equipo está en modo oscuro. | Quien trabaja de noche no puede oscurecer su pantalla. | la-apariencia.js:8 es solo un comentario. No hay `prefers-color-scheme` en CSS, JS ni index.html. | Media | Interruptor por equipo: «Claro · Oscuro · Como el equipo». Mantiene la marca. La empresa puede apagarlo. | 14 |
| AP-80 | Preferencias de contraste y letra | Todos | Todos | Todos | No hay modo de más contraste ni letra grande. | Poca luz, vista cansada y tablets lejos. | No hay `prefers-contrast` en el código. El zoom del navegador sí funciona (ver 05). | Media | «Letra grande» por equipo: 16 px de base y 20 px en Cocina. | 6 |
| AP-88 | Escalas sin dueño | Todos | Todos | Todos | Hay unas 25 medidas de letra en el código, unas 30 formas de redondeo, 32 sombras y 252 colores distintos en el CSS. | La misma tarjeta sale distinta según la pantalla. | 778 textos con 10, 10,5, 11 u 11,5 px en fuente.js, que el CSS sube a 12. Redondeos y sombras contados en la-apariencia.css. | Media | Las escalas del documento 10: 6 letras, 6 espacios, 3 redondeos y 2 sombras. | 20 |
