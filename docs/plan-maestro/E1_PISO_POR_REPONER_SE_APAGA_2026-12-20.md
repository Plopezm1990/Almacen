# E1 · El aviso «Piso por reponer» se apaga al reponer (20/12/2026)

Viene de H-15 (auditoría del TPV, decisión E2 del 26/11): si una venta sale del almacén porque el piso de venta no alcanza, el panel de inicio del Propietario y del Encargado muestra «Piso por reponer · <producto> · N servida(s) desde el almacén hoy».

## Qué pasaba

- El aviso solo contaba lo vendido hoy desde el almacén, menos los reversos de esas ventas.
- Un traspaso del almacén al piso no lo descontaba. El aviso seguía encendido todo el día aunque el piso ya estuviera repuesto.

## Causa

- Un traspaso del almacén al piso queda en `movimientos_stock` como `TRASLADO_INTERNO`, con `delta_piso > 0`.
- La pantalla solo leía los movimientos `VENTA` y `REVERSO`, así que nunca veía la reposición.

## Qué cambia

Solo en la pantalla (`fuente.js` y su copia `source-recovery/fuente-recuperado.js`). Sin migración.

- La consulta de hoy lee también `TRASLADO_INTERNO` y la columna `delta_piso`.
- `pisoPorReponerDeMovimientosTpv` recorre los movimientos en orden (por id), producto a producto:
  - **Venta desde el almacén**: suma lo que salió del almacén.
  - **Reverso de esa venta**: lo resta, sin bajar de 0.
  - **Traspaso al piso**: descuenta lo que hubiera por reponer en ese momento, sin bajar de 0.
- Lo que sobra de un traspaso no se guarda para ventas posteriores. Si se repuso antes de vender y la venta aún así salió del almacén, esa venta sigue contando.
- Un traspaso del piso al almacén no cambia nada, porque el déficit solo nace de ventas.
- Los traspasos no se pueden revertir; en el servidor solo se revierten ventas.
- El aviso se recalcula solo después de un traspaso. El traspaso actualiza las existencias del producto, y eso vuelve a pedir los movimientos del día.
- `authenticated` ya podía leer esas filas y esa columna. La política de `movimientos_stock` es por empresa y local, sin filtrar por tipo.

## Pruebas

`tests/rediseno/h15-venta-sin-piso-aviso-y-pendiente-contract.mjs` tiene casos nuevos, C6 a C14:

| Caso | Movimientos del día | Resultado |
|---|---|---|
| C6 | Vendo 2 desde el almacén y repongo 2 | El aviso se apaga |
| C7 | Vendo 3 y repongo 1 | Quedan 2 |
| C8 | Repongo 5 y después vendo 2 que aún salen del almacén | Quedan 2 |
| C9 | Vendo 2, repongo 5 y vendo 1 más | Queda 1 |
| C10 | Traspaso del piso al almacén | No cambia nada |
| C11 | Traspaso de otro producto | No apaga este aviso |
| C12 | Movimientos que llegan desordenados | Se ordenan por id |
| C13 | Revierto una venta ya repuesta | El aviso no se reabre ni queda en negativo |
| C14 | Vendo 1,5 kg y repongo 1 kg | Queda 0,5 kg |

Con el código anterior la prueba falla en C6, C7, C9, C12 y C14, y también en la lectura de los traspasos (D6) y en la comparación con la copia de recuperación (D11). Con el nuevo pasa entera, y las demás pruebas que tocan movimientos de stock también.

## Estado

- En el PR 271, sin fusionar.
- Falta la prueba visual de Codex en QA: como Propietario o Encargado, vender un producto con el piso a 0, ver el aviso en Inicio, hacer un traspaso al piso y comprobar que el aviso baja o desaparece.
