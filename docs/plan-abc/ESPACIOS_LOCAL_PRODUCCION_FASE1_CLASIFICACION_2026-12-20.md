# Espacios por local — clasificación para promoción a producción

Estado: fase 1 en curso. Este documento no autoriza aplicar migraciones ni
activar ningún local en producción.

## Alcance comprobado

El PR #260 incorpora dieciocho migraciones de espacios/locales. La lista se
compara contra el commit base de `release` integrado en `2c35175b` y queda
limitada a los archivos cuyo nombre contiene `espacios_locales`.

## Clasificación

| Orden | Migración | Tipo | Estado para producción | Motivo |
|---:|---|---|---|---|
| 1 | `20261217065626_espacios_locales_estructura.sql` | Estructura | Pendiente de adaptación | Crea plantas, espacios, saldos y RPC administrativas. Su cabecera dice “QA primero”. |
| 2 | `20261217180000_espacios_locales_admin_hardening.sql` | Administración | Pendiente de adaptación | Endurece editar, desactivar, reactivar y eliminar. Su cabecera dice “QA primero”. |
| 3 | `20261217230000_espacios_locales_stock_nucleo.sql` | Ledger espacial | Pendiente de adaptación | Crea movimientos, asignaciones y activación; declara que las RPC heredadas siguen siendo autoritativas. |
| 4 | `20261218100000_espacios_locales_writer_adapters.sql` | Escritores | Pendiente de adaptación | Añade entradas/salidas y cambia el comportamiento cuando un local pasa a `ACTIVO`. |
| 5 | `20261218130000_espacios_locales_cubeta_compatibilidad.sql` | Compatibilidad | Pendiente de adaptación | Relaciona espacios con cubetas heredadas; no activa escritores por sí sola. |
| 6 | `20261218150000_espacios_locales_traspaso_proyeccion.sql` | Traspasos | Pendiente de adaptación | Proyecta `ALMACEN`/`VENTA`; rechaza otras cubetas por diseño. |
| 7 | `20261218170000_espacios_locales_inventario_pm12.sql` | Inventario PM12 | QA / no promover aún | La cabecera indica que se prepara en QA y no conecta todavía la interfaz. |
| 8 | `20261218180000_espacios_locales_cancelacion_pm12.sql` | Cancelación PM12 | QA / no promover aún | La cabecera indica “QA primero” y que no se conecta aún a la interfaz. |
| 9 | `20261218200000_espacios_locales_pm12_legacy_guard.sql` | Protección legado | Pendiente de compatibilidad | Puede bloquear el recorrido agregado antiguo cuando existe activación espacial. |
| 10 | `20261218201000_espacios_locales_pm12_inventario_hardening.sql` | Endurecimiento PM12 | Pendiente de preflight | Reconstruye una función desde su definición actual; exige que la firma y el texto esperado existan. |
| 11 | `20261218210000_espacios_locales_ventas_reversos.sql` | Ventas/reversos | Pendiente de compatibilidad | Sustituye RPC compartidas y añade un trigger de devolución espacial. La propia cabecera dice “QA primero”. |
| 12 | `20261218220000_espacios_locales_cierres_diagnostico.sql` | Diagnóstico | Candidato, no aprobado | Es de solo lectura, pero depende de tablas y funciones nuevas. |
| 13 | `20261218230000_espacios_locales_pm12_documento_hardening.sql` | Documentos PM12 | QA / no promover aún | La cabecera indica “QA primero”. Sustituye cierre y cancelación documental. |
| 14 | `20261218240000_espacios_locales_pm12_documento_coordination.sql` | Coordinación PM12 | QA / no promover aún | Instala triggers sobre `stock_operaciones`; falta demostrar aislamiento del recorrido heredado. |
| 15 | `20261218250000_espacios_locales_pm12_p0_incremental.sql` | Incremental PM12 | Bloqueada hasta revisión | Su cabecera dice expresamente “No aplicar a ningún entorno hasta completar la revisión y autorización”. |
| 16 | `20261218260000_espacios_locales_pm12_permisos_cargos.sql` | Permisos | Bloqueada hasta revisión | Cambia el catálogo común de cargos y permisos; su cabecera limita la ventana a QA y exige revisión/autorización. |
| 17 | `20261221100000_espacios_locales_produccion_compatibilidad.sql` | Corrección hacia delante | En validación controlada | Corrige convivencia heredado/espacial, eliminación segura y diagnóstico; no activa locales ni carga saldos. |
| 18 | `20261221110000_espacios_locales_eliminar_planta_segura.sql` | Corrección hacia delante | En validación controlada | Permite eliminar solo plantas nuevas, inactivas y nunca utilizadas; protege plantas históricas, espacios asociados y deja auditoría. |
| 19 | `20261221120000_espacios_locales_eliminar_planta_auth_guard.sql` | Endurecimiento de seguridad | En validación controlada | Rechaza explícitamente sesiones anónimas o inactivas antes de consultar la planta y exige el permiso con semántica `IS NOT TRUE`. |
| 20 | `20261221130000_espacios_locales_revertir_venta_refuerzo_b3.sql` | Corrección hacia delante | En validación controlada | Recupera en `revertir_venta_stock` el refuerzo «B3» que ya tiene producción: repetir una anulación exige la misma venta y su movimiento (`reverso_incompleto`), y un `ingresoUnitario` no numérico ya no hace fallar la anulación. No toca la parte espacial. |
| 21 | `20261221140000_espacios_locales_venta_espacial_saldo_sin_id.sql` | Corrección hacia delante | En validación controlada | Prueba autenticada en QA-A2 en ACTIVO: toda venta fallaba con `record "v_venta" has no field "id"` porque `private.pm12_registrar_venta_espacial` comprobaba una columna `id` que `stock_espacio_saldo` no tiene. Cambia solo esa línea (comprueba `producto_id`). |
| 22 | `20261221150000_espacios_locales_pm12_cierre_hora_utc.sql` | Corrección hacia delante | En validación controlada | `pm12_cerrar_conteo` guardaba `cerradoEn` como «…+00:00»; el identificador del ajuste llevaba «+» y `pm08_validar_operation_id` lo rechazaba, así que aplicar ajustes de un conteo cerrado fallaba siempre con `operation_id_invalido`. Guarda la hora en UTC con «Z». |
| 23 | `20261221160000_espacios_locales_traspaso_resultado_confirmado.sql` | Corrección hacia delante | En validación controlada | `trasladar_stock_espacio` no rellenaba `resultado_confirmado` y el diagnóstico del cierre de caja contaba cada traspaso interno como «operación espacial incompleta» (falsa alarma). Añade solo esa anotación. |

## Hallazgos de la comparación con producción

El preflight de solo lectura sobre el proyecto de producción
`flqercbgpgmmfaakrwkc` confirmó:

- No existen todavía las tablas `local_plantas`, `local_espacios`,
  `stock_espacio_saldo`, `stock_espacio_activacion` ni sus tablas auxiliares.
- Sí existe stock heredado (`stock_ubicacion`) y hay datos operativos reales.
- Existe una empresa y un local productivos, con pedidos, ventas y registros de
  stock; no se puede tratar la base como vacía.
- No aparece ninguna migración registrada con nombre de espacios/locales.
- Existen funciones y permisos PM13 que la migración de permisos reutilizaría,
  por lo que hay que comparar definiciones y efectos antes de sobrescribirlos.

## Regla de promoción

Ninguna de las dieciocho migraciones se considera todavía apta para aplicarse
directamente en producción. Para avanzar hay que convertir esta clasificación
en dos paquetes verificables:

1. **Paquete de estructura segura**, sin activar escritores ni cambiar permisos
   heredados.
2. **Paquete de activación controlada**, con compatibilidad, pruebas de un local
   y rollback probado.

La fusión queda bloqueada hasta que ambos paquetes tengan preflight, pruebas y
rollback documentados. Este documento es evidencia de la fase 1, no una orden
de despliegue.

## Reejecución del preflight — 2026-12-20

El SQL de preflight se corrigió para ser válido antes de que existan las tablas
espaciales: no referencia directamente `stock_espacio_activacion` cuando la
tabla no está instalada. Se ejecutó de nuevo en producción
(`flqercbgpgmmfaakrwkc`) en transacción de solo lectura y terminó correctamente.

Resultado relevante:

- `activacion_table_exists = false`;
- `activacion_snapshot = NO_INSTALADA: no se puede activar ningún local espacial`;
- `stock_operaciones` registradas: 9;
- 9 operaciones históricas no tienen un campo de estado en su `payload` y 0
  tienen un estado no final conocido; por tanto, no se presume que estén
  abiertas y deberán revisarse por `operation_id` durante la ventana real;
- no se hicieron escrituras, no se aplicaron migraciones y no se activó ningún
  local;
- el inventario del paquete ya incluye las 23 migraciones, incluida
  `20261221100000`, la eliminación segura `20261221110000` y su guardia
  autenticada `20261221120000`.

La ausencia de la tabla espacial es el estado esperado antes de la ventana de
estructura; no constituye autorización para instalarla.

## Reejecución independiente del preflight — 2026-12-20

Se volvió a ejecutar una consulta de solo lectura contra producción
(`flqercbgpgmmfaakrwkc`) después de actualizar el PR. El resultado actual es:

- `local_plantas`, `local_espacios`, `stock_espacio_saldo` y
  `stock_espacio_activacion`: no instaladas;
- `crear_planta_local(text,text,text,text)` y
  `eliminar_planta_local(text)`: no existen en producción;
- migraciones registradas cuyo nombre contiene `espacios_locales`: `0`;
- filas de stock heredado en `stock_ubicacion`: `11`;
- operaciones registradas en `stock_operaciones`: `9`.

La consulta no realizó escrituras. Confirma que el PR aún no ha sido promovido
a producción y que la base productiva contiene datos heredados que obligan a
mantener la barrera de compatibilidad y el rollback documentado.
