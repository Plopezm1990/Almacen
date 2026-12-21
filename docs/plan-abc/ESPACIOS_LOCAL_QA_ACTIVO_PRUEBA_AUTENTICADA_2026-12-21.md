# Espacios por local — prueba autenticada con QA-A2 en ACTIVO

Fecha: 2026-12-21  
Proyecto: `qjqorixtkilwsndqayyx` (QA). Producción no se ha tocado.  
Local: `QA-EMP-A / QA-A2` (`Local recuperado`). QA-A1 no se ha tocado.  
Cuenta: cuenta de pruebas de QA con rol Propietario de QA-EMP-A, reactivada
solo para esta prueba y desactivada al terminar (bloqueada hasta 2100, con una
contraseña aleatoria que nadie conoce, sin sesiones abiertas y con la membresía
y el perfil inactivos).  
Pantalla: compilación local de la rama del PR 260, contra QA.

## Preparación

1. QA-A2 estaba en `PREPARADO` y no tenía ningún movimiento espacial.
2. Los saldos espaciales no coincidían con los heredados (por ejemplo, el
   agua tenía 110/6 en espacios y 104/5 en `stock_ubicacion`). Además, la tabla
   de cubetas estaba vacía. Se ejecutó el script de QA
   `supabase/qa-only/espacios-locales/03_sincronizar_y_cubetas_qa_a2.sql`. Ese
   script se detiene si el local no está en `PREPARADO` o si ya tiene
   movimientos espaciales. Copia almacén → `almacen-general` y piso →
   `piso-venta`, y da de alta las dos cubetas (`ALMACEN` y `VENTA`, origen
   `HEREDADO`). Resultado: 0 descuadres y 2 cubetas.
3. Se activó el local con una actualización directa (no existe una RPC de
   activación): `ACTIVO`, versión 4, apertura
   `qa-pr260-claude-activacion-20261221`.
4. Se abrió la caja de QA-A2 con un fondo de 50 €.

## Resultados

| Prueba | Cómo | Resultado |
| --- | --- | --- |
| Venta rápida en efectivo (2 aguas) | Pantalla | Primero falló: «No se ha cobrado nada» y `record "v_venta" has no field "id"`. Tras la corrección 1: correcta. Descuenta 2 del piso y los dos modelos coinciden (104/3). |
| Pedido de barra | Pantalla | «Guardar pedido» no mueve stock. «Enviar a preparación» descuenta 1 del piso. Al cancelar el pedido, la línea queda como MERMA, como está previsto tras enviarla a cocina. Los dos modelos coinciden (104/2). |
| Venta de 3 aguas y su anulación | RPC desde la sesión real | La venta toma 2 del piso y 1 del almacén. La anulación devuelve cada unidad a su espacio y no falla con `ingresoUnitario` no numérico (refuerzo B3). Repetirla devuelve `replayed`, y una segunda anulación de la misma venta da `venta_stock_ya_revertida`. 0 descuadres. |
| Traspaso almacén → piso (1 agua) | Pantalla | Primero falló: «No se pudo confirmar el traspaso con el servidor». Tras la corrección 4: correcto, con 103/3 en los dos modelos y movimientos −1/+1. |
| Inventario ciego por espacio | Pantalla | Bloqueado con el aviso «El catálogo local no contiene todos los productos de este espacio». Ver «Pendientes». |
| Cierre, repetición y cancelación de un conteo | RPC | Correcto. |
| Aplicar el ajuste de un conteo (caña −1 en piso) | Motor de la pantalla (`__pm12StockAtomico`) | Primero falló con `operation_id_invalido`. Tras la corrección 2: aplicado (50 → 49 en los dos modelos); repetirlo devuelve `replayed`; la cancelación lo revierte (49 → 50) en el modelo heredado y en el espacial. |
| Diagnóstico de stock del cierre de caja | RPC | Sin discrepancias, pero contaba 1 «operación espacial incompleta»: era el traspaso. Tras la corrección 3, un traspaso nuevo deja su resultado y no aparece. El traspaso anterior a la corrección sigue contándose (es informativo). |
| Cierre de caja | Pantalla | Efectivo esperado 51,98 €, contado 53,00 €. Se registró el motivo de la diferencia, el Propietario la aprobó y el cierre llegó a `CERRADA_FINAL`. |

Al final: 0 descuadres entre `stock_espacio_saldo` y `stock_ubicacion` en
QA-A2. QA-A2 volvió a `PREPARADO`, versión 5, sin apertura ni activador. Las
filas de cubetas se mantienen porque no tienen efecto en `PREPARADO`. QA-A1 no
ha cambiado: 98 pagos con la misma huella
(`269370974a89161a8d59534938d4bae0`), sesiones de caja y efectos iguales, y sin
modelo espacial.

## Correcciones

Las tres migraciones están aplicadas solo en QA. Las tres tienen un contrato
automático.

1. `20261221140000_espacios_locales_venta_espacial_saldo_sin_id.sql`
   (QA `20261221015947`). `private.pm12_registrar_venta_espacial` comprobaba
   `v_venta.id`, pero `stock_espacio_saldo` no tiene columna `id`: toda venta
   en `ACTIVO` fallaba. Solo cambia esa línea. Contrato:
   `tests/espacios/venta-espacial-saldo-sin-id-pglite-contract.mjs`.
2. `20261221150000_espacios_locales_pm12_cierre_hora_utc.sql`
   (QA `20261221021558`). `pm12_cerrar_conteo` guardaba `cerradoEn` como
   «…+00:00». El identificador del ajuste
   (`pm12-ajuste-conteo:<id>:<cerradoEn>`) llevaba «+», y
   `pm08_validar_operation_id` no lo admite. Ahora la hora va en UTC con «Z»
   (como `Date.toISOString()`). La columna y la auditoría no cambian. Un
   documento ya cerrado con «+00:00» daría `operation_id_conflict` si se
   repitiera su cierre. Contrato: `tests/espacios/qa-activo-correcciones-contract.mjs`,
   que ejecuta la validación real de pm08.
3. `20261221160000_espacios_locales_traspaso_resultado_confirmado.sql`
   (QA `20261221022620`). `trasladar_stock_espacio` no rellenaba
   `resultado_confirmado`, así que el diagnóstico del cierre daba una falsa
   alarma. Solo se añade esa anotación. `registrar_movimiento_stock_espacio`
   no se toca: está desactivada (`ruta_coordinada_requerida`). Contrato: el
   mismo de la corrección 2.
4. Pantalla (`fuente.js` y `source-recovery/fuente-recuperado.js`): el
   traspaso enviaba `origen.id`/`destino.id`, pero la consulta de cubetas solo
   devuelve `espacio_id` y `cubeta`. Ahora envía `espacio_id`. Lo comprueba
   `tests/espacios/estructura-contract.mjs`.

## Pendientes y avisos

- **Inventario ciego desde la pantalla**: `QA-PROD-A-AGUA` tiene stock en
  QA-A2 (8/2) pero no está en el catálogo de QA-A2, y la pantalla se niega a
  contar. Es un dato de QA, pero puede pasar en producción. Antes de activar un
  local hay que comprobar que todo producto con stock del local está en su
  catálogo. La guarda es más estricta de lo necesario, porque la lista de
  productos ya filtra por catálogo; no se ha cambiado.
- **Devoluciones**: las de ventas hechas en `ACTIVO` se rechazan por diseño
  (`devolucion_venta_espacial_no_soportada`).
- **Escritores heredados**: traslados entre locales, mermas, recepciones,
  producción y otros todavía no conocen los espacios. En `ACTIVO` pueden
  descuadrar los dos modelos. El diagnóstico del cierre lo detectaría.
- **Activación**: no existe una RPC. En producción hará falta, por local y en
  el momento de activar, un script de carga que copie los saldos, dé de alta
  las cubetas y compruebe el catálogo (como el script 03 de QA).
