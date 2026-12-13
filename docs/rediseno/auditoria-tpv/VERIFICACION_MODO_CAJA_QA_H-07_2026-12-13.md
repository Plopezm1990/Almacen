# Comprobación del modo caja en QA con sesión (H-07, parte «aplicación») · 13/12/2026

Hasta ahora, las correcciones del modo caja (H-08 a H-13) solo se habían visto en el navegador en
`localhost` y sin sesión real. Esta prueba las mira en QA, con sesión real, y las compara con la
[referencia oficial «doble banda»](../REFERENCIA_MODO_CAJA_DOBLE_BANDA_2026-11-26.md). Esa
referencia tiene imágenes para [ordenador](../referencias/modo-caja-doble-banda/a-ordenador.png),
[tablet](../referencias/modo-caja-doble-banda/a-tablet.png) y
[móvil](../referencias/modo-caja-doble-banda/a-movil.png).

## Cómo se hizo

- **Dónde:** vista previa `deploy-preview-252`, que apunta a QA y lleva el mismo `fuente.js` que
  `release` tras el PR #252.
- **Empresa, local y terminal:** empresa QA-EMP-A, local «Local recuperado» (QA-A2) y terminal
  «QA PR244 terminal válido 20261210».
- **Entrada:** cuenta de pruebas Propietario de QA (`pm07.smoke@qa.invalid`), con una contraseña
  temporal aleatoria. Al acabar se cambió por otra que nadie conoce y se borraron los archivos
  locales. QA-A1 no se tocó.
- **Navegador:** Chromium automático, «Modo caja» y «Venta rápida».
- **Tamaños:** 1440 × 900, 1024 × 768, 390 × 844 y 320 × 640.
- **Qué se midió en cada tamaño:**
  - si la página se desplaza (`scrollWidth`/`scrollHeight` comparados con la ventana);
  - qué botones visibles tienen fondo naranja `rgb(255,75,50)` y de qué color es su texto;
  - dónde está «Salir del modo caja»;
  - las flechas de las categorías;
  - si queda algún botón con emoji.
- **Servidor:** no se guardó nada. Tras la prueba, en QA-A2 hay 0 cuentas, pedidos, comandas y
  efectos creados en la última hora.

## Resultado

| Comprobación | 1440 | 1024 | 390 | 320 | Referencia |
|---|---|---|---|---|---|
| Doble banda: catálogo arriba, cuenta abajo y cobro pegado a la cuenta | Sí | Sí | Sí | Sí | Cumple |
| La página no se desplaza (ancho y alto iguales a la ventana) | 1440/900 | 1024/768 | 390/844 | 320/640 | Cumple |
| Productos por página | 15 (todos caben) | 8 (página 1 de 2) | 4 (página 1 de 4) | 4 | Cumple («en móvil, cuatro»; H-11) |
| Categorías por páginas con flechas de 44 × 44 px (H-09) | Caben todas, sin flechas | Sí; «anterior» desactivada en la primera página | Sí | Sí | Cumple |
| «Salir del modo caja» visible (H-10) | x = 1296 | x = 880 | x = 12, la primera | x = 12 | Cumple |
| Texto oscuro sobre el naranja (H-08) | `rgb(23,25,28)` | igual | igual | igual | Cumple |
| Sin botón de tema con emoji (H-13) | 0 | 0 | 0 | 0 | Cumple |
| Acción naranja con el ticket vacío (H-12) | «Cobrar» neutro | igual | igual | igual | Cumple |
| Acción naranja con una línea (H-01) | «F9 · Guardar pedido €0,99», 64 px | 64 px | 56 px | — | Cumple: una sola acción naranja |

Capturas en `evidencias/h07-modo-caja-qa-2026-12-13/`:

- `1-vacio-*`: las cuatro medidas con el ticket vacío.
- `2-una-linea-*`: ordenador, tablet y móvil con una línea en el ticket.
- `3-guardar-sin-sesion-de-caja-1440.png`.
- `4-contador-recortado-ampliado.png`.

## Diferencias encontradas

1. **H07-V1 · El contador de unidades de la tarjeta salía recortado. Corregido y publicado (PR #253).**
   - **Qué pasaba:** al tocar un producto, el círculo naranja con la cantidad aparece en la
     esquina de la tarjeta. En modo caja la tarjeta corta lo que sobresale
     (`overflow: hidden`, `la-apariencia.css` línea 269), y el círculo estaba colocado medio
     fuera. Además mostraba la cantidad con dos decimales («1,00») en un círculo fijo de
     22 px. Resultado: se leía «1,0», cortado. Se ve en la captura 4 y en `2-una-linea-*`.
   - **Corrección:** en modo caja de Órbita, el círculo va dentro de la tarjeta (`top-1 right-1`).
     Crece con el texto (`minWidth` 22 y relleno) y muestra la cantidad sin decimales forzados:
     «1», «2», «1,5». Para eso se añade `cantidadTarjetaTpv` y se deja de usar el formato de
     importes. Fuera del modo caja solo cambia el formato de la cifra.
   - **Archivos:** `fuente.js` y su espejo `source-recovery/fuente-recuperado.js`.
   - **Prueba:** casos H07-V1 en `tests/rediseno/tpv-caja-orbita-contract.mjs`. Fallan con el
     código anterior.
   - **Visto en la vista previa del PR #253 con sesión de QA-A2** (13/12): con 2 unidades, el
     contador muestra «2», mide 22 × 22 px y queda entero dentro de la tarjeta a 1440, 1024, 390 y
     320 px (capturas `5-contador-corregido-pr253-*`). **Publicado en producción con el PR #253 (13/12);** el `fuente.js` servido coincide con `release`.
2. **Modo y categoría activos en naranja.** La referencia los dibuja en gris y deja el naranja
   solo para «Cobrar». En QA, «Venta rápida» (o «Sala / restaurante») y «Todos» salen en naranja
   con texto oscuro.
   - No son acciones, sino marcas de selección. La regla «una sola acción naranja por vista» se
     sigue cumpliendo.
   - Es una diferencia de aspecto respecto de la imagen, no de funcionamiento. Se anota como
     **decisión visual (D-H07-1)**: dejarlo así o pasar la selección a gris como en la
     referencia.
3. **«Cobrar» en naranja con una cuenta con saldo: sigue sin verse en QA.** Para tener saldo
   hay que guardar el pedido. QA-A2 no tiene ninguna sesión de caja abierta (la última,
   `e47042fe`, está CERRADA_FINAL), así que «Guardar» avisa «Este terminal no tiene una sesión
   de caja abierta» y no guarda (captura 3).
   - Verlo exige abrir una sesión de caja en QA-A2, cobrar 0,99 € y volver a cerrarla con
     arqueo.
   - Además, si el pedido genera comandas de cocina, el cierre se bloquea (F2-03), porque QA no
     tiene ningún trabajador de cocina.
   - No se ha hecho. Sigue como límite de H-01/H-12.

## D-H07-1 · decisión y corrección (13/12/2026)

- **Decisión:** pasar a gris el modo y la categoría elegidos en el modo caja, como en la referencia.
- **Cambio:**
  - `la-apariencia.css`: una regla nueva dentro del bloque Órbita + caja. Gana a la regla general
    de Órbita por especificidad. La marca de caché pasa a `qa-orbita-shell-v101-20261213`, con su
    huella en `p01-capas-y-migraciones`.
  - `fuente.js` y su espejo: la categoría activa usa `FONDO_SELECCION_CAJA_TPV` y
    `BORDE_SELECCION_CAJA_TPV`, con el color de texto normal. Conserva la franja izquierda con el
    color de la categoría.
  - Fuera del modo caja no cambia nada.
- **Prueba:** casos D-H07-1 en `tests/rediseno/tpv-caja-orbita-contract.mjs`. Fallan con el código
  anterior. `ola3-modo-caja-contract` se ha actualizado (B16).
- **Visto en la vista previa del PR #254 con sesión de QA-A2** (13/12):
  - A 1440, 1024 y 390 px, «Venta rápida» y «Todos» salen en gris (fondo ≈ `rgb(61,64,69)`, texto
    `rgb(241,243,246)`, borde gris). La categoría conserva su franja naranja a la izquierda.
  - Con el ticket vacío no hay ningún botón naranja. Con una línea, solo «F9 · Guardar pedido».
  - En el TPV normal, fuera del modo caja, «Todos» sigue en naranja `rgb(255,75,50)`.
  - Capturas `6-seleccion-gris-*`. No se guardó nada en el servidor; la cuenta de pruebas vuelve
    a tener una contraseña desconocida.
  - **Publicado en producción con el PR #254 (13/12).** El `fuente.js` y el `la-apariencia.css` servidos
    coinciden con `release`, y la página carga la marca `v101-20261213`.

## Lo que esto cambia en la matriz

- **H-08, H-09, H-10, H-11 y H-13:** ya no tienen el límite «no se vieron en la vista previa con
  sesión». Se han visto en QA con sesión, a los cuatro tamaños. Sigue sin haber una comparación
  píxel a píxel con la referencia: la comparación es de estructura y de las medidas de la tabla.
- **H-07 · aplicación:** sigue «Corregido y probado», ahora con esta prueba. Quedan dos pendientes
  propios: el contador H07-V1 (corregido y publicado con el PR #253) y la decisión visual D-H07-1 (gris, publicada con el PR #254).
- **H-07 · maqueta externa:** sin cambios. Pendiente como tarea documental T-DOC-01.
