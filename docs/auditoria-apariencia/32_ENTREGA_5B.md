# 32 · Entrega 5B · Escalas de letra, espacio y forma

Fecha: 31/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgo: AP-88 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Contador de medidas fuera de escala. Capturas antes y después».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Letra en el programa | 1.439 tamaños fuera de la escala en `fuente.js`: 1.419 clases (de 8,5 a 26 px, 17 tamaños) y 20 tamaños en línea | 0. Solo quedan los seis pasos: 12, 14, 16, 20, 28 y 40 | `tests/rediseno/ap5b-escalas-contract.mjs`, en `fuente.js` y en su espejo. No cuenta los PDF (van en puntos de papel) ni la pieza del QR tributario |
| Letra en la hoja | 59 tamaños sueltos en px, 47 valores distintos | 0 fuera de escala. Todos usan `--t-1` … `--t-6` | La misma prueba (C1). Solo se deja que un `clamp()` pase de 40 px por arriba: los titulares que crecen con la pantalla |
| Redondeo | 86 redondeos en px, 38 valores distintos | 0 en px. Tres nombres: pequeño (8 px), el del diseño y redondo | C2 |
| Sombras | 34 sombras distintas | 2: una para menús y otra para ventanas. Las tarjetas ya no llevan sombra. Quedan 10 efectos que no son sombras (foco, brillo, línea interior) | C3 |
| Espacios | 209 espacios fuera de la escala 4 · 8 · 12 · 16 · 24 · 32 | 37, y la prueba no deja que suban | C4. Los 37 son rayas de 1 y 2 px y huecos que reservan el alto de una barra fija |
| Capturas antes y después | — | 45 pantallas × 3 diseños (Oliva, Órbita, Pulso) × 2 anchos (1440 y 390), antes y después | Ninguna pantalla nueva con barra lateral. Ningún botón ni campo nuevo fuera de la pantalla. 0 errores en la consola |

Tamaños de letra distintos que se ven en esas 270 pantallas: antes 17, ahora 10. Los que quedan fuera de la escala vienen de piezas que no dibuja esta hoja: 15 px de la-pase.css, 26 y 24 px de la portada de Pulso y 44 px de la cifra grande de Órbita. Son cosa de la 5C y la 5D.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-88 Escalas | `la-apariencia.css` tiene ahora en `:root` las escalas del documento 10: letra (`--t-1` 12 · `--t-2` 14 · `--t-3` 16 · `--t-4` 20 · `--t-5` 28 · `--t-6` 40), espacio (`--e-1` … `--e-6`), redondeo (`--r-pequeno`, `--r-normal`, `--r-redondo`) y sombra (`--sombra-menu`, `--sombra-ventana`). Los nombres de antes (`--la-type-*`, `--la-space-*`, `--la-radius-*`, `--la-shadow-*`) siguen, pero apuntan a la escala. Así, el código que ya los usaba no cambia. |
| | El redondeo normal es el de cada diseño (`--la-radio`, de 8 a 15 px). Antes la raíz lo volvía a poner en 10 px y tapaba el del diseño. |
| | En `fuente.js` y su espejo, cada tamaño se lleva al paso más cercano: 8,5 a 12,5 → 12; 13, 13,5 y 15 → 14; 17 y 18 → 16; 19 y 22 → 20; 24 y 26 → 28. Son 1.419 clases y 20 tamaños en línea en cada archivo. |
| | Cuatro reglas de la hoja dependían de una clase de tamaño concreta. Ahora usan una clase propia: `la-menu-texto` (el texto del menú que se oculta al plegarlo), `la-chapa-fina` (las chapas de Cocina), `la-tpv-ticket-titulo` (título del carrito) y la de las tarjetas de Cocina. |

## Cambios que se ven

- La letra apenas cambia. Los títulos de sección pasan de 18 a 16 px y los grandes de 24 a 20 px. Las cifras importantes pasan de 30 a 28 px. El texto de 13 px sube a 14.
- En Cocina: el plato sigue a 20 px y la nota pasa de 18 a 16 px. Con «Letra grande», el plato sube a 28 px y la nota a 20 px.
- Las tarjetas ya no llevan sombra. Los menús y las ventanas sí, cada uno con la suya.
- Cada diseño muestra su propio redondeo. Antes la raíz lo dejaba en 10 px en casi todos.
- Capturas: [Inicio en Órbita, antes y después](capturas/ap5b-antes-despues-inicio_orbita_1440_propietario.png) y [Saldo en Oliva, antes y después](capturas/ap5b-antes-despues-saldo_oliva_1440_propietario.png). La de la izquierda es la de antes.

## Archivos

- `la-apariencia.css`: escalas en `:root`, nombres de antes apuntando a ellas, reglas de las clases de tamaño y todas las medidas sueltas llevadas a la escala.
- `fuente.js` y `source-recovery/fuente-recuperado.js`: tamaños en la escala y tres clases nuevas (`la-menu-texto`, `la-chapa-fina`, `la-tpv-ticket-titulo`). Cambios idénticos en los dos.
- `index.html`: versiones `?v=ap5b-20261231` del programa y de la hoja.
- Pruebas:
  - nueva: `tests/rediseno/ap5b-escalas-contract.mjs`;
  - 23 pruebas aceptan la versión nueva y `p01` tiene la huella nueva de la hoja;
  - 25 pruebas antiguas buscaban un tamaño o un espacio concreto (por ejemplo `text-[10.5px]` o `gap: 10px`). Ahora buscan el paso de la escala. No se quitó ninguna comprobación;
  - `verifactu-f3-cola-envio-pglite` exportaba el periodo fijo de 2026. Falló al pasar a 2027 en Madrid (no por esta entrega). Ahora usa el año en curso.

## Pruebas

- La prueba nueva se escribió antes del arreglo y falló con 46 comprobaciones en rojo. Ahora pasa entera.
- La primera vuelta de la batería encontró 25 pruebas que buscaban el tamaño literal. Una de ellas, `apar4-logo-runtime`, avisó de que el cambio automático había tocado la pieza del QR tributario. Esa pieza está congelada: se devolvió a como estaba y la prueba nueva no la cuenta.
- Batería completa: 563 de 563, después de retocar esas pruebas.
- Chromium, antes y después: 270 pantallas sin barra lateral nueva, sin controles nuevos fuera de la pantalla y sin errores en la consola.

## Lo que no cubre

- La pieza del QR tributario conserva sus tamaños de 9 y 10 px en el código. En pantalla se leen a 12, como antes.
- Los PDF siguen con sus tamaños en puntos.
- Quedan 37 espacios fuera de la escala (rayas finas y altos de barras fijas). La prueba no deja que suban.
- `la-pase.css` y los estilos en línea de algunas portadas (Pulso, Órbita) aún tienen tamaños propios. Se tratan en la 5C (CSS sin uso) y la 5D (estilos en línea a clases).
- El titular de la portada de Órbita crece con la pantalla hasta 73 px. Se deja así a propósito.

## Horas

Previstas: 20. Hechas: unas 16, con las pruebas.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos nuevos.

## Siguiente paso

La 5C: borrar el CSS sin uso (AP-89).
