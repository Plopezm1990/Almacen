# 33 · Entrega 5C · Borrar CSS sin uso

Fecha: 31/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgo: AP-89 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Capturas iguales en 45 pantallas × 9 diseños × 3 anchos, ventanas e impresión».

| Lo pedido | Resultado | Cómo se midió |
|---|---|---|
| Capturas iguales en 45 × 9 × 3 | Iguales en las 1.215 combinaciones | En cada pantalla se guardó una «huella»: los estilos calculados de cada elemento (color, fondo, letra, espacios, bordes, sombra, tamaño, posición, rejilla…). Se comparó antes y después del borrado. Salieron 4 distintas. Al repetirlas dos veces con cada versión, las 4 salen iguales: eran ruido de la medida, no del borrado |
| Impresión | Igual en las 27 probadas | Saldo, Venta e Inicio en los 9 diseños, con el modo de impresión del navegador |
| Ventanas | Iguales por construcción | Solo se borró CSS que no puede aplicarse nunca (ver abajo). Eso vale para cualquier ventana, ancho o estado, aunque no se haya abierto |
| Errores | 0 errores en la consola | Las mismas pasadas |

## Qué se arregla

La medida de la auditoría decía que en las 45 pantallas recorridas se usa el 49,9 % de `la-apariencia.css`. Pero «no se usó en el recorrido» no quiere decir «sobra». Casi todo ese resto pinta estados que el recorrido no abrió: errores, avisos sin conexión, ventanas, cargos, otros anchos o el modo de caja. Borrarlo por esa medida rompería esos estados.

Por eso se borró solo lo que se puede demostrar que nunca se aplica:

| Qué | Cuánto | Por qué nunca se aplica |
|---|---|---|
| Reglas cuyo selector pide algo que el programa ya no pinta | 22 reglas enteras y 25 selectores dentro de otras 20 reglas | Piden una clase, un id o un atributo que no aparece en ningún archivo del programa. Se tuvieron en cuenta los nombres que el programa arma por partes (por ejemplo `la-ui-button-${variant}`): esos cuentan como vivos |
| Declaraciones pisadas siempre | 17 | Más abajo, el mismo selector, en el mismo `@media`, vuelve a declarar la misma propiedad con la misma importancia. La de abajo gana siempre. No se tocaron los respaldos para navegadores antiguos (`dvh`, `color-mix`, `clamp`…) |

Lo borrado, por piezas:

- El directorio antiguo del menú de espacios de Órbita (flecha, filas y elementos del directorio), que el menú actual ya no pinta.
- Piezas de una biblioteca que nunca se llegó a usar: `la-ui-pagination`, `la-ui-confirmation`, `la-ui-dropdown`, `la-ui-filter`, `la-ui-tooltip`, `la-ui-panel`, `la-ui-divider` y dos tamaños de icono.
- Los colores de Reconciliación que la 5A pasó a colores del tema: ya no hay `#16a34a`, `#d97706` ni `#dc2626` en el programa.
- Dos reglas del arqueo que apuntaban a «Billetes y monedas en euros». El 29/11 esa pieza pasó a pestañas («Billetes» y «Monedas»), con un panel que ya trae sus columnas (2, 3 y 5). La regla vieja no tenía a qué aplicarse.
- Clases sueltas que ya no existen: `.rounded-sm`, `.rounded-2xl`, `la-volver-modulos`, el icono antiguo del buscador de la cabecera, la marca de QA y `la-orbita-sidebar-colapsada`.

`la-pase.css` no tiene nada que se pueda demostrar sin uso: todas sus reglas apuntan a piezas que existen.

## Cambios que se ven

Ninguno. Es lo que se pedía: la hoja pesa menos y es más fácil de leer, y la pantalla queda igual.

| Medida | Antes | Ahora |
|---|---|---|
| `la-apariencia.css` | 294.393 bytes, 1.313 reglas, 4.381 declaraciones | 288.990 bytes, 1.290 reglas, 4.306 declaraciones |
| Selectores que piden algo que no existe | 50 | 0 |

## Archivos

- `la-apariencia.css`: lo borrado arriba.
- `index.html`: versión `?v=ap5c-20261231` de la hoja.
- Pruebas: la nueva `tests/rediseno/ap5c-css-sin-uso-contract.mjs`, que no deja volver a meter selectores muertos y pone un tope al peso de la hoja. 23 pruebas aceptan la versión nueva y `p01` tiene la huella nueva de la hoja.
- Cuatro pruebas antiguas pedían justo lo que se borró. Se cambiaron para que pidan lo que de verdad se pinta, y ninguna afloja:
  - `componentes-orbita`: las cinco piezas sin uso ya no se exigen. Si vuelven a la hoja, la prueba pide que el programa las use.
  - `movil-recorridos-orbita`: los filtros y la paginación se comprueban por las reglas que sí se aplican (`[aria-label*="Filtro"]` y `nav[aria-label*="paginación"]`).
  - `tpv-caja-orbita`: la banda de cuenta y cobro se comprueba en la versión que gana, la que deja hueco al pedido sin terminar (AP-52). Además, la prueba vigila que la banda vieja no vuelva.
  - `inv32-detalles`: el verde de inventario se comprueba con el selector `rgb(22, 163, 74)`. El de `#16a34a` nunca casaba, porque el navegador guarda los colores del atributo `style` como `rgb()`.

## Pruebas

- La prueba nueva se escribió antes del borrado y falló: 50 selectores muertos y la hoja por encima del tope. Ahora pasa entera.
- Huellas de estilos: 1.215 pantallas y 27 impresiones, antes y después, iguales.
- Batería completa: 564 de 564. La primera pasada dio 560: fallaron las cuatro pruebas de arriba. Después del cambio, las cuatro pasan.

## Lo que no cubre

- No se borró CSS por la sola razón de que el recorrido no lo usara. Esa parte necesita, regla a regla, abrir el estado que pinta (error, ventana, cargo, ancho). Se hará al ordenar la hoja en capas (5D), que es cuando se juntan los 153 selectores repetidos.
- `tailwind.generated.css` sale de las clases que aparecen en `fuente.js`. Encoge solo cuando el programa deja de usar clases. Eso es la 5E.

## Horas

Previstas: 14. Hechas: unas 8, con las pruebas.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos nuevos.

## Siguiente paso

La 5D: capas en el CSS (AP-90).
