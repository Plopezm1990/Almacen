# 31 · Entrega 5A · Colores y letra propios

Fecha: 31/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones.

Hallazgos: AP-86 y AP-87 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Contador de colores a mano que no puede subir. Arrancar sin Google y ver la misma letra».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Contador de colores a mano | 262 colores escritos a mano en la parte del programa de `fuente.js`. Nada impedía añadir más | 185. Una prueba falla si pasan de 185 | `tests/rediseno/ap5a-colores-letra-contract.mjs` los cuenta en `fuente.js` y en su espejo. No cuenta los de reserva dentro de `var(--…, #…)` ni los comentarios |
| Arrancar sin Google | IBM Plex Sans y Mono se pedían a Google en cada arranque, desde `index.html` y desde un `@import` dentro del programa | Van con el programa, en `recursos-orbita/` | Chromium con Google bloqueado: 0 peticiones a Google. Las seis letras (Sans 400, 500, 600 y 700; Mono 500 y 600) salen como «loaded» |
| La misma letra | Sin Google, la pantalla caía a la letra del sistema | `document.fonts.check('600 16px "IBM Plex Sans"')` y el de Mono dan verdadero. El cuerpo de la página usa «IBM Plex Sans» | Misma pasada de Chromium, diseño Oliva, en Saldo de almacén |

En las pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-87 Letra a Google | Las letras se copiaron del paquete abierto de IBM Plex (licencia OFL, versión 6.0.2), solo con caracteres latinos (incluye €, comillas y guiones). Pesan 132 KB en total. Se declaran en `la-apariencia.css` con `font-display: swap`, igual que Inter y Source Serif 4. Se quitaron la etiqueta `<link>` de `index.html` y el `@import` de `fuente.js`. La política de seguridad (`_headers`) ya no deja cargar estilos ni letras de Google: si alguien vuelve a pedirlas, el navegador lo bloquea. Ya no se envía la IP del local a un tercero en cada arranque. |
| AP-86 Colores a mano | Se cambiaron 77 colores fijos por los colores del tema (los `C2.*`, que siguen a la empresa y al modo oscuro). Lo que cambió está en la tabla siguiente. |

| Dónde | Antes | Ahora |
|---|---|---|
| Reconciliación: cifras «Cuadra», «Falta» y «Diferencia», y el signo de cada movimiento | Verde, ámbar y rojo de Tailwind (`#16a34a`, `#d97706`, `#dc2626`) | `C2.green`, `C2.amber` y `C2.red` |
| Entrevistas: nivel de recomendación y color de la puntuación | Los mismos tres colores fijos | Los mismos tres del tema |
| 22 cajas de error (conflictos al guardar, ventas anuladas, avisos rojos) | Fondo rosa fijo `#FCE8E6` | `C2.redSoft` |
| 9 filtros y botones elegidos (Saldo, Hoja de conteo, Etiquetas, Recetas, Personal…) | Fondo `C2.accent` con texto blanco fijo | Fondo `C2.accentFill` con texto `C2.onAccent`, el par que la 1B dejó con contraste. El borde va igual que el fondo |
| Filtro «Solo stock bajo» | Ámbar con texto blanco fijo | `C2.amberFill` con `C2.onAmber` |
| 2 contadores rojos | Rojo con texto blanco fijo | `C2.redFill` con `C2.onRed` |
| Cabeceras «libro de almacén» (Saldo, Hoja de conteo, registros APPCC) | Verde oscuro con texto `#fff` repetido 7 veces | El verde sigue igual (es fijo a propósito). El texto usa un nombre nuevo, `C2.onChrome` |
| Filas alternas y filas vacías de esas tablas | `#fff` y `#F0F4F1` fijos | `C2.surface` y `C2.bg` |
| Notas grises de la Hoja de conteo | `#6B7A6E` fijo | `C2.inkSoft` |

## Cambios que se ven

- Con una empresa de otro color, los filtros elegidos, los contadores rojos y las cajas de error siguen su color, también en modo oscuro. Antes el rosa y el blanco fijos quedaban encendidos sobre el fondo oscuro.
- La letra es la misma de antes. Ahora no depende de Google: si la red del local bloquea Google, la letra no cambia.
- Captura: [Saldo con Google bloqueado](capturas/ap5a-saldo-sin-google_oliva_1440_propietario.png). La hoja de Saldo es la que se imprime: por eso, en [modo oscuro](capturas/ap5a-saldo-modo-oscuro_orbita_1440_propietario.png), dentro de ella el fondo sigue blanco como el papel. Lo decidió la 4E.

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: colores del tema, `C2.onChrome` y fuera el `@import` de Google. Cambios idénticos en los dos.
- `la-apariencia.css`: seis `@font-face` de IBM Plex.
- `recursos-orbita/ibm-plex-sans-latin-{400,500,600,700}.woff2`, `recursos-orbita/ibm-plex-mono-latin-{500,600}.woff2` y `recursos-orbita/ibm-plex-OFL.txt` (licencia).
- `index.html`: fuera el `<link>` a Google y versiones `?v=ap5a-20261231` del programa y de la hoja.
- `_headers`: la política de seguridad sin Google.
- Pruebas: la nueva `tests/rediseno/ap5a-colores-letra-contract.mjs`; `tests/netlify-publish-boundary.mjs` ahora pide la política sin Google; 23 pruebas aceptan la versión nueva; `p01` tiene la huella nueva de la hoja; `ap4a` acepta `C2.onChrome` en las cabeceras.

## Pruebas

- La prueba nueva se escribió antes del arreglo y falló con 39 comprobaciones en rojo. Ahora pasa entera.
- Batería completa: 562 de 562. En la primera vuelta fallaron 5: cuatro vigilaban el número de versión y una chocó con la construcción de la web que se lanzó a la vez. Se retocaron las cuatro y las cinco pasan.
- Chromium con Google bloqueado: 0 peticiones a Google, seis letras cargadas desde el programa y 0 errores de consola.
- La copia para publicar (`.netlify-dist`) lleva las seis letras y ni `index.html` ni `_headers` nombran a Google.

## Lo que no cubre

- Quedan 185 colores a mano, a propósito: papel e impresión (blanco y grises de tinta), la paleta de colores de categoría que elige el negocio, el cálculo de contraste, el fondo blanco del QR, la cámara, la entrada y las pantallas de error (salen antes de saber la empresa) y la barra lateral antigua, que el CSS ya pinta. El contador no deja que suban.
- El verde oscuro de las cabeceras «libro de almacén» (`C2.chrome`) sigue fijo. Es una decisión del diseño original; cambiarlo es cosa de la 5B o de una decisión del propietario.
- Inter, Source Serif 4 e Instrument Serif ya iban con el programa. No se tocaron.

## Horas

Previstas: 12. Hechas: unas 9, con las pruebas.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos nuevos. Si se vuelve atrás, hay que devolver también Google a la política de seguridad de `_headers`, o la letra caería a la del sistema.

## Siguiente paso

La 5B: escalas de letra, espacio y forma (AP-88).
