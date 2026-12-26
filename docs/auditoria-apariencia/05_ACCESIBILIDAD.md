# 05 · Accesibilidad

Objetivo: WCAG 2.2, nivel AA. Medido con axe-core 4.14.1, teclado y ventanas estrechas.

**Una prueba automática no demuestra que el programa cumpla.** Encuentra parte de los fallos. Falta la prueba con personas.

## Resultado de axe

1.575 pruebas. Ninguna falta «critical». Cuatro reglas «serious».

| Regla | Pruebas con fallo | Pantallas | Qué es | Criterio | Hallazgo |
|---|---|---|---|---|---|
| `label-content-name-mismatch` | 1.575 | 45 | El nombre no contiene el texto que se ve | 2.5.3 (A) | AP-13, AP-45 |
| `color-contrast` | 461 | 45 | Rótulo del menú y Facturas | 1.4.3 (AA) | AP-14, AP-02 |
| `scrollable-region-focusable` | 96 | 3 | Zona sin acceso con teclado | 2.1.1 (A) | AP-15 |
| `aria-prohibited-attr` | 2 | 1 | Bloque vacío con nombre | 4.1.2 (A) | AP-96 |

Entrada y editor: sin faltas graves. Solo dos avisos moderados de zonas de página.

## Teclado

45 pantallas en Órbita (390 y 1440) y Claro (1440).

| Medida | Resultado |
|---|---|
| Foco visible | En todos los controles |
| Foco tapado | 0 casos |
| Pulsaciones antes del contenido, Órbita 1440 | 11 de media, 19 como máximo. Ver AP-16 |
| Pulsaciones antes del contenido, Órbita 390 | 1 |
| Saltos raros en el orden | 8, 23 y 11. Ver AP-47 |

## Zoom

| Prueba | Resultado |
|---|---|
| 200 % en 1440 px (equivale a 720×450) | Sin desborde. Quedan unos 270 px útiles de 450. Ver AP-22 |
| 320 px de ancho | Sin desborde en las 45. El TPV y el Saldo tienen un desplazamiento interno pequeño |
| 410×590 | Sin desborde |

## Contraste

Los colores base aprueban en los nueve diseños (tabla en el documento 03). Fallan el rótulo del menú, la tarjeta de Facturas y los iconos de calendario en oscuro.

## Táctil

- Mínimo de WCAG 2.2 (24×24 px): se cumple en las 45 pantallas.
- Recomendado aquí (44×44 px): se cumple salvo «Ver» en dos pantallas, por 2 o 3 px de ancho.
- Con guantes, en Cocina y TPV conviene 56 px en la acción principal.

## Movimiento

El CSS ya respeta «reducir movimiento» (`prefers-reduced-motion`).

## Lector de pantalla

**Sin comprobar con un lector real** (NVDA, VoiceOver o TalkBack). Solo se miraron nombres, funciones y estados. Haría falta un equipo con Windows, un iPhone y un Android, y las 7 tareas diarias.

## La norma: ¿obliga a este programa?

| Norma | Qué dice | ¿Aplica? |
|---|---|---|
| [WCAG 2.2](https://www.w3.org/TR/WCAG22/) (W3C, versión del 12/12/2024) | Las reglas técnicas | Es la referencia que se usa aquí. No es una ley |
| [EN 301 549 v4.1.1](https://accessible-eu-centre.ec.europa.eu/content-corner/news/european-accessibility-standard-en-301-549-has-been-updated-2026-09-07_en) (07/09/2026) | Adopta WCAG 2.2 | Todavía no es la referencia legal. Hasta que se cite en el Diario Oficial sigue la v3.2.1, con WCAG 2.1 AA |
| [Ley 11/2023](https://www.boe.es/buscar/act.php?id=BOE-A-2023-11022) (España) | Desde el 28/06/2025, obliga a ciertos productos y a servicios que se prestan a los consumidores, como el comercio electrónico | Ver abajo |

**Nuestra lectura, no es un consejo legal:**

- El programa lo usan los empleados, no los consumidores. No aparece de forma directa en la lista de la ley (artículo 2).
- Sí podría aplicar si se añade una tienda en internet, una carta con pedido del cliente, un terminal de pago o un quiosco de autoservicio.
- El artículo 3.3 deja fuera a las microempresas que prestan servicios.
- **Sin comprobar:** la definición exacta de microempresa y los plazos de adaptación. Tiene que confirmarlo un abogado.

Aunque no obligue, conviene cumplir: hay empleados con baja visión, y muchos clientes grandes lo piden en sus compras.

## Los hallazgos, con su criterio

| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) | WCAG |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AP-02 | Facturas de compra, tarjeta «Total del mes» | Oliva, Claro, Patio, Rumbo, Sello, Ascua, Pase | Todos | Propietario | Base, IVA y Total se escriben en blanco sobre una tarjeta casi blanca. No se ven. | Es la cifra más importante de la pantalla. | Contraste 1,01-1,02:1 en cifras y 2,12-2,16:1 en rótulos. capturas/facturas_claro_390_propietario.png. fuente.js:131639, con `C2.chrome`, `#fff` y `#9CB6A9` escritos a mano. | Crítica | Usar los colores comunes: fondo `--c-surface`, cifras `--c-ink`, rótulos `--c-ink-soft`. | 1 | 1.4.3 (AA) |
| AP-03 | TPV, modo Sala | Todos | 390 | Camarero/a, Cajero/a | El primer producto sale en el píxel 635 de 844 en Claro (583 en Órbita). Solo se ven enteros 2 productos. | Tomar nota con el móvil obliga a desplazarse antes de empezar. | capturas/venta_claro_390_propietario.png. Medido con el navegador: cabecera 164 px, «Modo de venta» y buscador encima. | Crítica | En el móvil: cabecera de una línea (56 px), modo de venta como dos pestañas de 44 px y buscador con lupa. El primer producto, antes del píxel 260. | 14 | — |
| AP-06 | Letra de la comanda | Todos | Todos | Cocina | Todo va a 12 px, también el plato y la nota «Sin tomate». La cantidad va detrás del nombre. | A un metro no se lee. La nota puede ser una alergia. | Medido: 12 px a 390 y 820. capturas/cocina-con-comandas_claro_820_propietario.png. | Crítica | Plato «2 × Bocadillo de jamón» a 20 px y negrita. Nota a 18 px con fondo ámbar. Botón de letra grande. | 5 | — |
| AP-10 | Barra de abajo del móvil | Todos menos Órbita | 390 | Todos | Se queda encendida la pestaña anterior. Ejemplo: Sala → Más → Productos deja «Sala» encendida. | La persona cree estar en otra pantalla. El lector de pantalla también se lo dice mal. | capturas/barra-inferior-equivocada_claro_390_propietario.png. la-orbita-shell.js:112-152: si la ruta no es una de las 5 conocidas, sale sin limpiar la marca. | Alta | Si la pantalla no está en la barra, quitar todas las marcas y encender «Más». | 2 | 4.1.2 (A) |
| AP-13 | Botón de perfil y buscador de la cabecera | Todos | Todos | Todos | El nombre que oye el lector («Perfil») no contiene lo que se ve («AV»). Al buscador le pasa igual a 1440. | Quien usa la voz dice lo que ve y el botón no responde. | axe: `label-content-name-mismatch` (serious) en las 45 pantallas y los 9 diseños, 1.215 de 1.575 medidas. | Alta | Perfil: `aria-label="AV, perfil"`. Buscador: `aria-label="Buscar en la suite, Ctrl K"`. | 1 | 2.5.3 (A) |
| AP-14 | Rótulo «OPERACIÓN» del menú | Oliva, Claro, Patio, Sello, Ascua | 820, 1440 | Todos | El texto se ve flojo: no llega a 4,5:1. | En una barra con poca luz se pierde. | axe `color-contrast`. Medido: Ascua 3,94; Oliva 4,11; Claro 4,32; Sello 4,36; Patio 4,48. 91 medidas por diseño. | Alta | Subir la opacidad del rótulo hasta 4,5:1 o más en los cinco diseños. | 1 | 1.4.3 (AA) |
| AP-15 | Mapa de almacén, Estacionalidad y Panel de dirección | Todos | Todos | Propietario | Hay zonas que se desplazan y no se alcanzan con el teclado. | Con teclado no se puede leer lo de abajo. | axe: `scrollable-region-focusable` (serious), 96 medidas, 3 pantallas. | Alta | Poner `tabindex="0"`, `role="region"` y un nombre a la zona. O quitar el desplazamiento interno. | 2 | 2.1.1 (A) |
| AP-16 | Inicio de cada pantalla | Todos | 1440 | Todos | Hay que pulsar Tab 11 veces de media (máximo 19) antes de llegar al contenido en Órbita. No hay «Saltar al contenido». | Quien usa teclado repite esos pasos en cada pantalla. | Recorrido con Tab en 45 pantallas. No aparece «saltar al» en fuente.js, la-*.js ni index.html. | Alta | Primer enlace de la página: «Saltar al contenido», visible al recibir el foco. | 2 | 2.4.1 (A) |
| AP-17 | Calendario y reloj de los campos de fecha | Órbita, Pulso | Todos | Todos | El icono del calendario es negro sobre fondo negro. | No se ve que se puede abrir el calendario. | capturas/facturas_orbita_1440_propietario.png, capturas/auditoria_orbita_390_propietario.png. No existe `color-scheme` en el CSS, en el JS ni en index.html. | Alta | `color-scheme: dark` en los diseños oscuros y `light` en los claros. También arregla barras de desplazamiento y listas. | 1 | 1.4.11 (AA) |
| AP-18 | App instalada | — | Tablet, móvil | Todos | La app instalada queda fija en vertical. | Una tablet en soporte horizontal no gira. | `manifest.json`: `"orientation": "portrait"`. | Alta | Quitar `orientation` o poner `any`. | 0,5 | 1.3.4 (AA) |
| AP-22 | Cabecera en el móvil | Todos | 390, 720×450 | Todos | Ocupa 164 px en Claro y 112 px en Órbita. Con zoom al 200 % quedan unos 270 px útiles de 450. | El trabajo empieza a mitad de pantalla. | Medido en 45 pantallas. Con zoom 200 %: cabecera 112 px y barra 65 px. | Alta | Una sola línea de 56 px: empresa, buscar (icono) y perfil. Avisos y Apariencia, dentro del perfil. Esconderla al bajar. | 8 | — |
| AP-28 | Sin conexión | Todos | Todos | Todos | Al cortar la red no sale ningún aviso, ni en Cocina ni en el TPV. | Se sigue trabajando sin saber que las comandas no llegan. | Se cortó la red del navegador con el servidor simulado: 0 textos sobre la conexión. capturas/sin-conexion_orbita_390_propietario.png. Con cuenta real: sin comprobar. | Alta | Franja fija: «Sin conexión. Puedes mirar, pero no se guarda.» Al volver: «Conexión recuperada.» | 5 | 4.1.3 (AA) |
| AP-38 | Color de marca igual al color de error | Los nueve; peor en Órbita, Ascua y Patio | Todos | Todos | El detalle y el error se parecen mucho: 1,03-1,37:1 entre sí. En Órbita, un buen margen, «Trabajando» y «Dado de entrada» salen en coral, como los errores. | El color deja de avisar. | Órbita #FF8E7D frente a #FFB5A9; Ascua #9C3425 frente a #A31D1D; Patio #963C2E frente a #9C2937. capturas/direccion_orbita_390_propietario.png. | Alta | Cifras normales en color de texto. Verde, bien; ámbar, ojo; rojo, mal. Todo error lleva icono y palabra. | 6 | 1.4.1 (A) en riesgo |
| AP-45 | Botones del menú con número | Órbita | 820, 1440 | Propietario | El nombre accesible no incluye el número que se ve (Reconciliación, Inventario ciego, Pedidos, Encargos). | El lector no dice que hay 9 avisos. | axe: `label-content-name-mismatch` en los botones con número. | Media | Nombre: «Reconciliación de stock, 9 avisos». | 1 | 2.5.3 (A) |
| AP-46 | Título de la pestaña y encabezado principal | Todos | Todos | Todos | El título del navegador siempre es «L&A Suite». Ninguna pantalla tiene encabezado de nivel 1. | El lector de pantalla no anuncia el cambio de pantalla. Con varias pestañas no se distinguen. | 1.575 medidas: título «L&A Suite» y 0 `h1` en todas. | Media | Título «Productos · Café Demo · L&A Suite». El nombre de la pantalla, en `h1`. Al cambiar de pantalla, llevar el foco a ese `h1`. | 4 | 2.4.2 (A) en riesgo |
| AP-47 | Orden del foco | Todos | 390, 1440 | Todos | El foco da saltos: 8 en Órbita 1440, 23 en Órbita 390, 11 en Claro 1440. Ejemplo: «Ir al cierre…» → «Fecha». | Con teclado se pierde el hilo. | Recorrido con Tab en 45 pantallas. El orden del código no sigue el de la vista en cabeceras y fichas. | Media | Ordenar el código como se lee y quitar `order` de CSS en botones. Primero Caja, Productos y Reconciliación. | 5 | 2.4.3 (A) en riesgo |
| AP-49 | Botones desactivados | Todos | Todos | Todos | Van a opacidad 0,45 y casi no se leen. No dicen qué falta. | En «Abrir sesión de caja» no se sabe por qué no deja. | capturas/caja_orbita_390_propietario.png («Abrir sesión de caja»). | Media | Texto a 3:1 como mínimo y una línea debajo: «Elige una caja para abrir la sesión.» | 4 | (1.4.3 no lo exige) |
| AP-50 | Alto contraste de Windows | Todos | Todos | Todos | El botón activo («Sala / restaurante», «Todos») se ve igual que los demás. | Se pierde qué modo está elegido. | capturas/contraste-forzado_claro_820_propietario.png. No hay ninguna regla `forced-colors`. | Media | Marcar el activo con borde de 3 px o una señal, no solo con el fondo. Regla `forced-colors` corta. | 2 | 1.4.1 (A) en riesgo |
| AP-80 | Preferencias de contraste y letra | Todos | Todos | Todos | No hay modo de más contraste ni letra grande. | Poca luz, vista cansada y tablets lejos. | No hay `prefers-contrast` en el código. El zoom del navegador sí funciona (ver 05). | Media | «Letra grande» por equipo: 16 px de base y 20 px en Cocina. | 6 | — |
| AP-96 | Bloque de accesos del Inicio | Órbita | 390, 1440 | Churrero/a | Se pinta un bloque vacío con nombre accesible y sin función. | El lector anuncia algo que no existe. | axe: `aria-prohibited-attr` (serious), 2 medidas. `.la-panel-accesos`. | Baja | No pintar el bloque si no hay accesos. Si los hay, `role="group"`. | 0,5 | 4.1.2 (A) |

«En riesgo» quiere decir que depende de cómo se interprete o que hace falta una persona que lo pruebe.
