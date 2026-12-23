# Avance de la fase 3 del inventario: informes y control de mermas

Empezada el 23/12/2026. Nada de esta fase está en producción. La migración de INV-28 está aplicada
en QA (23/12/2026); las demás tareas son solo de pantalla.

Objetivo: que los informes digan la verdad (hora local, valor sin coste, mermas de cocina) y que
toda merma tenga responsable y, si es grande, aprobación
([13_PLAN_DE_IMPLEMENTACION.md](13_PLAN_DE_IMPLEMENTACION.md)).

| Tarea | Qué cambia | Estado | Pruebas |
|---|---|---|---|
| [INV-20](11_ERRORES_Y_RIESGOS.md#inv-20) | La fecha y la hora de cada movimiento de stock se muestran en hora de Madrid, no en la del servidor (UTC). | Solo pantalla | Pantalla (invierno, verano, medianoche, cambios de hora, fin de año) |
| [INV-18](11_ERRORES_Y_RIESGOS.md#inv-18) | Un producto con stock y sin coste ya no vale «0,00 €»: se dice «Sin coste» y cuántos productos no suman en el valor. | Solo pantalla | Pantalla (saldo, panel, informes, ABC) |
| [INV-19](11_ERRORES_Y_RIESGOS.md#inv-19) | El informe de Mermas suma también la merma de cocina (comandas), con su origen, su cantidad real y su valor a coste o «Sin coste». | Solo pantalla | Pantalla |
| [INV-28](11_ERRORES_Y_RIESGOS.md#inv-28) | Una sola entrada para la merma, con una sola lista de motivos, responsable visible y aprobación del Propietario por encima de un límite. | Migraciones `20261224100000_inv28_merma_aprobacion` y `20261224100100_inv28_lectura_pendientes` aplicadas en QA y en producción el 23/12 | PGlite (42), pantalla y navegador en QA-A2 |

## INV-20: hora local

**Antes.** Los movimientos de stock cortaban el texto de la fecha del servidor, que está en UTC.
Una venta a las 00:30 de Madrid salía con la fecha del día anterior y una hora de diferencia
(dos en verano).

**Ahora.** Al leer los movimientos, la fecha y la hora se calculan en `Europe/Madrid`. Si el
movimiento trae su fecha económica (`fechaOperacion`), se respeta esa.

**Queda fuera.** La caja (movimientos y arqueos) y el APPCC también cortan la hora UTC. Se anota
para una tarea aparte.

## INV-18: «Sin coste»

**Antes.** Un producto sin coste sumaba 0 en el valor del inventario. Un almacén con todo sin
coste valía «0,00 €», como si estuviera vacío.

**Ahora.**

- Saldo del almacén: la tarjeta de valor dice «Sin coste» si no hay ningún coste conocido, y una
  nota indica cuántos productos con stock no tienen coste. Las celdas de coste e importe dicen
  «Sin coste».
- Panel e informes: la misma regla, con aviso cuando falta algún coste.
- ABC: los productos sin coste se señalan; si ningún producto tiene valor, se conservan las
  unidades y la rotación en vez de ponerlas a 0.

## INV-19: mermas de cocina

**Antes.** La merma de una comanda (MERMA_COMANDA) no salía en el informe de Mermas: su cantidad
en el libro es 0 y no tenía coste propio.

**Ahora.** El informe usa la cantidad real de la línea y el coste del producto. Cada fila dice si
viene del almacén o de cocina. El filtro por motivo tiene «Cocina». Si no hay coste, la fila dice
«Sin coste» y el total indica cuántas mermas no suman. La regla general de «qué es merma» no
cambia, para no alterar lotes ni resultados.

## INV-28: merma con responsable y aprobación

**Antes.** La merma se registraba desde dos formularios (Productos → «Registrar salida» y Mermas)
con listas de motivos distintas. El servidor guardaba quién la hacía, pero la pantalla no lo
mostraba. No había ningún control por importe.

**Ahora.**

- **Una sola lista de motivos** para los dos formularios, y solo con motivos que acepta el
  servidor.
- **Una sola entrada en el servidor**: `inv28_registrar_merma`. Las salidas antiguas ya no se
  pueden llamar desde el navegador, para que nadie se salte el límite.
- **Responsable visible**: el movimiento guarda el nombre de quien registró la merma y, si hubo
  aprobación, quién la pidió y quién la aprobó. Mermas lo muestra en cada fila: «por Ana» o «por
  Ana · aprobó Luis».
- **Límite por empresa** (`inv28_limite_merma`): solo el Propietario lo fija o lo quita, desde el
  panel «Aprobación de mermas» en Mermas. Sin límite, todo funciona como antes.
- **Aprobación**: si quien registra la merma no es el Propietario y el importe pasa del límite, la
  merma queda **pendiente** y el stock no cambia. El importe se calcula con el coste del producto
  en el servidor (si el navegador manda uno mayor, se usa ese), así que mandar coste 0 no sirve
  para esquivar el límite. El Propietario la aprueba (sale el stock) o la rechaza con motivo.
- Las mermas del Propietario y las que no pasan del límite se registran al momento.
- En locales con stock por espacios, la merma usa la salida por espacios y queda marcada como
  merma (antes esa salida no lo hacía y no salía en el informe).

**Permisos.**

| Acción | Propietario | Encargado | Cajero/a y demás |
|---|---|---|---|
| Registrar merma | Sí, sin aprobación | Sí; por encima del límite queda pendiente | No |
| Ver mermas pendientes y el límite | Sí | Sí | No |
| Fijar o quitar el límite | Sí | No | No |
| Aprobar o rechazar | Sí | No | No |

**Marcha atrás.**
[R28_deshacer_inv28_merma_aprobacion.sql](../../supabase/production-migrations/inventario-fase3/R28_deshacer_inv28_merma_aprobacion.sql).
No se ejecuta si queda alguna merma pendiente; conserva los movimientos ya hechos y devuelve las
salidas antiguas al navegador.

**A tener en cuenta al publicar.** Como las salidas antiguas dejan de poder llamarse, un navegador
con la versión anterior de la aplicación no podrá registrar mermas hasta que recargue. La
publicación lleva un cambio de versión para que recargue solo.

## Aplicación en QA (23/12/2026)

Comprobado después de aplicarla, solo lectura:

- `inv28_registrar_merma`, `inv28_resolver_merma` e `inv28_fijar_limite_merma`: authenticated sí,
  anon no.
- Las tres salidas antiguas ya no las puede llamar authenticated.
- Las dos tablas nuevas tienen RLS, sin filas.
- No se ha fijado ningún límite: hasta que el Propietario lo fije, las mermas se registran como
  antes.

### Fallo encontrado en el navegador y corregido

Con mermas pendientes en QA-A2, el panel no las mostraba. La regla de lectura de
`inv28_mermas_pendientes` llamaba a `private.pm07_puede_gestionar_stock()`, que el rol
authenticated no puede ejecutar (ni en QA ni en producción; comprobado solo lectura). La lectura
fallaba con «permission denied». La prueba PGlite no lo vio porque daba ese permiso a todas las
funciones privadas.

- La prueba PGlite ahora quita ese permiso, como en QA y producción. Con eso falló (12a y 12b).
- Corrección en una migración aparte, `20261224100100_inv28_lectura_pendientes.sql`: función
  `private.inv28_puede_ver_mermas(empresa, local)` (security definer, solo responde sí o no) y la
  regla de lectura la usa. La migración original no se toca porque ya estaba en QA.
- El «deshacer» `R28` también quita la función nueva.
- Aplicada en QA (versión `20261223153431`). La prueba PGlite pasa entera (42 comprobaciones).

### Prueba en el navegador en QA-A2 (23/12/2026)

Con la cuenta de pruebas, reactivada solo para la prueba. Al croissant de QA-A2 se le puso un coste
de 1,20 € (los productos de QA tenían coste 0) y se le devolvió a 0 al final.

| Paso | Resultado |
|---|---|
| Propietario fija el límite en 2 € | El panel dice «Las mermas de más de 2,00 € que registre el Encargado esperan tu aprobación». |
| Propietario registra 1 croissant (1,20 €) | Se registra al momento; la fila muestra «por Claude pruebas visuales QA» y 1,20 €. Las mermas de cocina sin coste aparecen con «Sin coste» y la nota «4 mermas sin coste: no suman». |
| Encargado pide 5 (6 €) y 4 (4,80 €) | Quedan pendientes y el stock no cambia. Una de 1 (1,20 €) se registra al momento. Ver la nota de abajo. |
| Propietario ve las pendientes | Tras la corrección: «Croissant (QA) 5 unidad · Caducidad · Pedida por … 6,00 € Pendiente de aprobar», con Aprobar y Rechazar. |
| Rechaza la de 4 con motivo | Queda RECHAZADA con el motivo; el stock no cambia. |
| Aprueba la de 5 | Queda APROBADA; el stock baja de 148 a 143; la fila muestra «por … · aprobó …» y 6,00 €. |
| Quita el límite | El panel vuelve a «Sin límite: todas las mermas se registran al momento». |

**Nota sobre el paso del Encargado.** Para hacer de Encargado se cambió el cargo de la cuenta de
pruebas (solo esa cuenta) a Encargado de QA-A2. Con ese cargo la configuración de permisos de
QA-EMP-A no le muestra el módulo de Inventario, así que las tres mermas del Encargado se
registraron llamando a `inv28_registrar_merma` con su sesión (como authenticated), no desde la
pantalla. El aviso de «pendiente» en la pantalla está cubierto por la prueba de pantalla. La
cuenta volvió a Propietario con todos los locales.

Al final: cuenta desactivada otra vez (sin sesiones), 0 límites, 0 pendientes abiertas, coste del
croissant a 0. QA-A1 igual: mismos movimientos (1588) y stock, mismo catálogo fuera de QA-A2, 98
pagos. Producción no se ha tocado (0 llamadas). Las capturas se quedan fuera del repositorio.

## Siguiente

- Versión de caché cambiada a `inventario-f3-20261223` (index.html y su prueba).
- Paquete para producción preparado en
  [inventario-fase3](../../supabase/production-migrations/inventario-fase3/README.md): orden, huellas,
  comprobación previa y posterior (solo lectura) y «deshacer». La comprobación previa ya se ha
  ejecutado en producción (solo lectura): dependencias y columnas iguales a QA, INV-28 sin aplicar.

## Publicación en producción (23/12/2026)

Con la autorización expresa del propietario («Publicar fase 3»).

1. Comprobación previa (solo lectura): todo como en QA. Las 9 huellas de las funciones de las que
   depende y las columnas, iguales; INV-28 sin aplicar; 9 operaciones y 9 movimientos.
2. Migraciones aplicadas una a una, con su nombre: `inv28_merma_aprobacion` (versión
   `20261223163034`) e `inv28_lectura_pendientes` (versión `20261223163056`).
3. Programa: PR 288 (rama → `main`) y PR 289 (`main` → `release`), justo después de las migraciones.
   PR 290 sincroniza `release` en `main`, sin cambios de archivos.
4. Comprobación posterior (solo lectura): las 22 filas salen bien. Las 7 huellas de las funciones
   nuevas son iguales a QA. anon no puede ejecutar ninguna; authenticated, solo las que debe. Las
   tres salidas antiguas, cerradas. RLS activo en las dos tablas, con la regla de lectura nueva.
   0 pendientes, 0 límites, y 9 operaciones y 9 movimientos, igual que antes.
5. La web de producción pide `fuente.js?v=inventario-f3-20261223` y el archivo que sirve es idéntico
   al del repositorio.

Ningún negocio tiene límite de merma todavía: hasta que el Propietario lo fije, las mermas se
registran al momento, como antes. QA-A1 no se ha tocado.
