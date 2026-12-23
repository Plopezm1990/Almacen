# Fase 1 del inventario: avance

22/12/2026. Autorizada por el propietario **solo en QA**. El 23/12, con su autorización, se aplicaron en producción las cinco migraciones (ver «Producción», más abajo). El programa se publicó el mismo día.
QA-A1 sigue intacto (98 pagos, misma huella antes y después de cada migración).

## Resumen

| Hallazgo | Qué se ha hecho | Servidor QA | Pruebas |
|---|---|---|---|
| [INV-15](11_ERRORES_Y_RIESGOS.md#inv-15) | Solo Propietario o Encargado crean, cambian o borran proveedores. Los demás cargos pueden volver a guardar la lista sin cambios (la sincronización la reenvía entera). | Migración `20261222230000_inv15_proveedores_permisos` aplicada | PGlite, 15 comprobaciones |
| [INV-04](11_ERRORES_Y_RIESGOS.md#inv-04) | «Recibir sin albarán» da entrada en el servidor (`registrar_entrada_stock`) y solo entonces marca el pedido. Si falla, el pedido no cambia; el reintento no cuenta dos veces. | Sin migración (función existente) | 12 comprobaciones con la lógica real |
| [INV-02](11_ERRORES_Y_RIESGOS.md#inv-02) e [INV-12](11_ERRORES_Y_RIESGOS.md#inv-12) | Casilla «¿Se cuenta con decimales?» en la ficha (se propone sola para kg, g, L, ml). Al editar, los decimales y el mínimo se confirman en el servidor antes de guardar. No deja quitar decimales si el stock los tiene. | Migración `20261222231000_inv02_cantidades_producto` aplicada | PGlite (20) y ficha (22) |
| [INV-05](11_ERRORES_Y_RIESGOS.md#inv-05) | Entregar un encargo descuenta el stock en el servidor en una sola operación (`registrar_venta_stock_carrito_pm09`, también con stock por espacios). Devolverlo revierte esa venta (`revertir_venta_stock_carrito_pm09`); si la entrega es anterior a este cambio, se marca devuelto sin mover stock, porque el del servidor nunca bajó. Si el servidor falla, el encargo no cambia. En modo local se mantiene el motor local. | Sin migración (funciones existentes) | 21 comprobaciones con la lógica real |
| [INV-03](11_ERRORES_Y_RIESGOS.md#inv-03) | «Anular entrada» y «Eliminar» de un albarán confirmado revierten la entrada en el servidor antes de tocar nada en el equipo. Si parte ya se vendió, sin red o sin permiso, el albarán sigue confirmado. Cada anulación sube la revisión del albarán: al reconfirmarlo corregido, el servidor da una entrada nueva. Un albarán antiguo que el servidor no tiene se deja editar sin mover stock. | Migración `20261222232000_inv03_revertir_recepcion` aplicada | PGlite (21) y lógica real (16) |
| [INV-06](11_ERRORES_Y_RIESGOS.md#inv-06) | Al escribir una cantidad, la línea guarda cuándo se contó y el stock de ese momento. El ajuste se calcula contra ese stock: lo vendido o recibido después de contar ya no se deshace. El servidor rehace la cuenta (stock actual menos movimientos posteriores) y, si no coincide, rechaza sin cambiar nada. La diferencia en pantalla usa la misma base. Conteos antiguos y por espacios, igual que antes. | Migración `20261222233000_inv06_conteo_ventas_intermedias` aplicada (cambia `pm12_confirmar_ajuste_stock`; solo se aplica sobre la definición esperada, que es la misma en QA y en producción) | PGlite (13) y lógica real (24) |
| [INV-01](11_ERRORES_Y_RIESGOS.md#inv-01) | «Producir» descuenta los ingredientes y suma el elaborado en el servidor, en una sola operación (todo o nada). Si falta un ingrediente en el servidor, avisa de cuál y no guarda nada. El reintento con los mismos datos no cuenta la producción dos veces. «Anular» y «Rehacer» deshacen la producción en el servidor; si ya se vendió parte de lo producido, lo dice y no anula. Solo Propietario o Encargado. | Migración `20261222234000_inv01_produccion_servidor` aplicada (nuevo tipo de movimiento `PRODUCCION` y dos funciones) | PGlite (24) y lógica real (22) |

Batería completa tras cada paso: 432 pruebas bien en la última. Solo falla `tests/netlify-publish-boundary.mjs`, como antes de empezar (necesita la publicación real).
PGlite: 45 de 45.

## Simulación de un día de trabajo

La simulación de la auditoría se ha vuelto a ejecutar con el programa actual
([resultado](simulacion/resultado-jornada-fase1.txt); el original está en
[resultado-jornada.txt](simulacion/resultado-jornada.txt)).

**Antes: 7 de 25 bien. Ahora: 18 de 25.**

Pasan a estar bien: S03 (12,5 kg de chocolate), S04 (merma de 0,25 kg), S05 y S06 (producir y vender lo producido), S10 (recibir sin albarán),
S11, S12 y S14 (anular, corregir y eliminar albaranes), S21 (stock mínimo), S24 (contar mientras se vende) y S25 (entrega de encargo).

La simulación se ha ajustado para conectar las piezas igual que la app (espera la respuesta del
servidor, pasa las funciones del servidor y crea o edita el producto como la ficha). Sin ese ajuste
seguía llamando a las funciones a la antigua y no medía los cambios.
En S25 aparece un error de `registrar_encargo`: es la copia del documento del encargo, que la base de la simulación no incluye. No afecta al stock.

## Pendiente de la fase 1

Nada: los siete hallazgos de la fase 1 están hechos en QA. Siguen mal 7 casos de la simulación, que
corresponden a hallazgos de fases posteriores: S07 (venta de un producto con receta), S08 (cambio de
aceite), S09 (ajuste entre productos), S13 y S15 (albarán rehecho o con la conexión cortada) y S22 y S23
(stock inicial al crear un producto y su reconciliación).

Para llevarlo a producción hace falta una autorización aparte. El paquete está preparado en
[`supabase/production-migrations/inventario-fase1/`](../../supabase/production-migrations/inventario-fase1/README.md):
orden, huellas, comprobaciones de solo lectura antes y después, y un «deshacer» ensayado para cada
migración. **Aplicado en producción el 23/12** (ver «Producción»).

## Límites conocidos de lo hecho

- **INV-04:** como en la confirmación de albaranes, la recepción necesita conexión con el servidor.
  El cálculo de coste y stock en el equipo se sigue haciendo antes de llamar al servidor (es INV-11,
  fase 2).
- **INV-02:** si otro equipo con la ficha antigua guarda el catálogo, puede volver a escribir el valor
  antiguo de «decimales» en la ficha; el stock del servidor no cambia. La carga desde el servidor ya
  trae los decimales y la precisión, así que se corrige al recargar.
- **INV-03:** con stock por espacios, la anulación se indica pero se hace desde el stock por espacios (función propia que ya existía); la ventana del albarán aún no la llama. Anular no deshace lo recibido en el pedido enlazado (como antes); eliminar sí.
- **INV-01:** los locales con stock por espacios todavía no pueden producir con el servidor (lo indica
  la pantalla). Con conexión ya no se puede producir con ingredientes que falten en el servidor (antes se
  permitía escribiendo «CONFIRMO» y el stock quedaba en negativo solo en el equipo). Las producciones
  anteriores a este cambio se anulan como antes (nunca llegaron al servidor).
- **INV-06:** el conteo por espacios no cambia (tiene su propia base por espacio). Si el equipo no tenía
  el stock al día cuando se contó (por ejemplo, una venta en otro terminal unos segundos antes, todavía sin
  sincronizar), el servidor rechaza el ajuste como antes y hay que volver a contar esas líneas: nunca aplica una
  cifra dudosa. La hora del equipo se usa para saber qué movimientos fueron después; con un reloj muy
  desajustado el servidor también rechaza (se admiten 5 minutos de adelanto).
- **INV-05:** devolver un encargo entregado exige Propietario o Encargado (lo pide la función del
  servidor que revierte ventas).
- No se ha probado todavía en QA con una sesión real de Cajero/a ni de Encargado; las pruebas usan
  PGlite y la lógica real del programa con un servidor simulado.

## Producción

**Migraciones aplicadas el 23/12/2026** con la autorización expresa del propietario, una a una y
en este orden, sin `db push` ni `migration repair`:

1. Comprobación previa (solo lectura): todo correcto. Las seis dependencias coinciden con QA.
   Producción tenía 9 operaciones y 9 movimientos de stock.
2. INV-15 → guardia, regla de borrado y disparador con las huellas de QA.
3. INV-02 → función con la huella y los permisos de QA.
4. INV-03 → igual.
5. INV-06 → `pm12_confirmar_ajuste_stock` pasa de `2723d312…` a `d3bf09e4…`, como en QA.
6. INV-01 → las dos funciones y los dos tipos de movimiento, con las huellas de QA.
7. Comprobación posterior (`POSTFLIGHT_solo_lectura.sql`): las 11 filas salen bien. Siguen 9
   operaciones y 9 movimientos: no se tocó ningún dato.

**Programa: publicado el 23/12/2026** con autorización del propietario, junto con el trabajo de
Productos. Antes se aplicaron en producción las migraciones de Productos P1, P2 y P3. La publicación
fue con el PR 282 a `main`, el PR 283 de sincronización (sin cambios de archivos) y el PR 284 a
`release`.
