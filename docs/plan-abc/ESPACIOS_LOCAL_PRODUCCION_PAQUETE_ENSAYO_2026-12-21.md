# Espacios por local — paquete productivo y ensayo en copia de producción

Fecha: 21/12/2026. Estado: **paquete completo aplicado en producción (T01, T02 y T03); ningún local preparado ni activado**.
Aplicarlo en producción requiere la autorización expresa del propietario, tramo a
tramo.

## Qué se ha construido

Carpeta `supabase/production-migrations/espacios-locales/` (ver su `README.md`):

- **3 tramos atómicos** (`T01`, `T02`, `T03`) generados desde las 23 migraciones del
  repositorio, sin reescribirlas: solo se retiran sus `begin;`/`commit;` sueltos para
  que cada tramo sea una única transacción, con preflight y postflight propios.
- **3 rollback** (`R03`, `R02`, `R01`) generados comparando el estado antes y después
  de cada tramo en la copia.
- **`P01_preparar_local.sql`**: preparación parametrizada de un local en PREPARADO.
- **Contrato CI** `tests/espacios/paquete-produccion-contract.mjs`: falla si un original
  cambia sin regenerar el paquete, si falta o sobra una migración, si se rompe el orden,
  si el SQL ejecutable nombra QA o si el rollback pierde sus guardas.
- **Historial**: cada original tiene ahora `production_replacement` (tramo, archivo y
  rollback) en `ESPACIOS_LOCAL_HISTORIAL_CONCILIACION_2026-12-20.json`.

## Orden: cronológico, no S→C→O→P literal

La clasificación S/C/O/P sigue siendo válida como criterio de revisión, pero no como
orden de ejecución. `20261218260000` (P) redefine `pm12_cerrar_conteo` y
`trasladar_stock_espacio`, y `20261221150000`/`160000` (O) las corrigen después.
Aplicar P al final revertiría las correcciones de la prueba en ACTIVO. Los tramos
siguen el orden cronológico real, que es además el que se aplicó en QA:

| Tramo | Originales | Crea | Cambia funciones existentes |
|---|---|---|---|
| T01 | 3 (estructura, admin, núcleo) | 7 tablas, 1 vista, 1 secuencia, 11 funciones | 0 |
| T02 | 13 (adaptadores … permisos) | 1 tabla, 15 funciones, 2 disparadores, 17 acciones del catálogo PM12 | 18 |
| T03 | 7 (compatibilidad producción … traspaso) | 2 funciones, 1 disparador | 9 |

## Copia local de producción

- Esquema de producción extraído en solo lectura el 21/12 y reconstruido en un
  PostgreSQL 17 local. Comparación contra producción: tablas, columnas, políticas,
  permisos de funciones, disparadores y vistas idénticos; funciones idénticas salvo
  comentarios; `pg_cron`/`pg_net` sustituidos por esquemas mínimos.
- Se copiaron las 11 acciones del catálogo de permisos de producción (configuración,
  no datos de negocio). Producción no tiene ninguna acción `PM12_*` ni permisos
  asignados con ellas.

## Resultados del ensayo

| Comprobación | Resultado |
|---|---|
| Los 3 tramos sobre la copia de producción | aplicados, rc=0 |
| Estado tras los tramos vs. las 23 migraciones originales | `pg_dump` de estructura y huella de datos **idénticos** |
| Estado tras el paquete vs. QA (86 objetos que cambia el paquete) | **86/86 iguales** |
| R03 → R02 → R01 | cada paso deja la base **idéntica** al estado anterior (`pg_dump` + datos) |
| Instalar → deshacer → reinstalar | idéntico en cada vuelta |
| Repetir T01/T02/T03 ya aplicados | rechazado `PREFLIGHT_YA_APLICADO`, sin cambios |
| T02 o T03 sin el tramo anterior | rechazado `PREFLIGHT_FALTA`, sin cambios |
| R01 con T02 instalado / R02 con T03 instalado | rechazado `DESHACER_ANTES_…` |
| Rollback con datos espaciales | rechazado `HAY_DATOS` |
| Batería completa | 19/19 comprobaciones correctas |

Única diferencia con QA fuera del paquete: QA conserva una sobrecarga antigua de 7
argumentos de `private.pm12_registrar_venta_espacial`, resto de su historial de
endurecimiento (v1–v3, no mapeado). Nadie la llama y solo la puede ejecutar
`postgres`; el paquete no la crea. Queda así cerrada la verificación pendiente de
`unmapped_qa_history`.

## Recorrido heredado (sin activar ningún local)

El paquete modifica 10 funciones que producción ya usa. Se ejecutó el mismo recorrido,
como Propietario autenticado sintético, en la copia sin paquete y en la copia con
paquete:

- venta, repetición idempotente, conflicto de `operation_id`, stock insuficiente,
  carrito de 2 productos, reverso, reverso repetido y reverso de carrito;
- consumo de una línea de pedido, consumo repetido, reverso y reverso repetido.

Resultado: **stock, movimientos y operaciones idénticos**. La única diferencia en las
respuestas es un campo informativo nuevo, `"spatial": {"activo": false, …}`.
`abc_consultar_estado_stock_cierre` es nueva en producción (antes no existía).

`pm12_cerrar_conteo` cambia a propósito: producción guarda hoy `cerradoEn` con un `+`
que el identificador de ajuste rechaza (fallo latente; 0 cierres en producción). T03
incluye la corrección.

## P01: preparar un local

En la copia, con un local sintético: rechaza ejecutarse sin parámetros, sin el paquete
o dos veces; prepara 2 espacios, copia 4 saldos, 2 cubetas, PREPARADO y 0 descuadres.
Después, la venta sigue por la ruta heredada con resultados idénticos (`activo: false`)
y los rollback se niegan (`HAY_DATOS`).

Mientras el local está en PREPARADO y sigue vendiendo, el saldo por espacios no se
mueve (lo mismo que se vio en QA-A2). Por eso P01 debe ejecutarse en la misma ventana
que la activación, justo antes, y no días antes.

## Sobre «archivar los originales»

Los 23 originales se quedan en `supabase/migrations/` como historial de QA, con su
huella intacta, igual que se hizo con la variante productiva de C07-D. Moverlos
rompería los contratos que los leen y no cambiaría nada en producción, cuyo historial
ya usa versiones propias. La barrera es doble: `db push` sigue prohibido, y el
contrato CI impide que el paquete y los originales se separen.

## Cómo se aplicaría en producción (requiere autorización)

1. Preflight de solo lectura y capturas de la hoja de rollback.
2. `T01` → verificación → `T02` → verificación → `T03` → verificación, cada uno con
   `apply_migration` y un nombre propio (`espacios_locales_prod_t01_estructura`, …).
   Nunca `db push` ni `migration repair`.
3. Recorrido heredado autenticado en producción, sin activar ningún local.
4. Cualquier local: `P01` y activación, cada uno con su propia autorización.

## Pendiente

- Autorización del propietario para cada tramo.
- Revisión de Codex del paquete y del criterio de no mover los originales.
- La activación (`PREPARADO → ACTIVO`) de un local de producción no tiene script en
  este paquete: es una decisión aparte.

## Aplicación en producción

### T01 · aplicado el 21/12 (autorización expresa del propietario)

- Preflight de solo lectura justo antes: ninguna tabla ni función de T01 existía, todo
  lo requerido existía, sin huellas de QA, y la huella de las 593 funciones era idéntica
  a la captura usada en el ensayo (`29306dbd…`).
- Aplicado con `apply_migration`, nombre `espacios_locales_prod_t01_estructura`,
  versión de producción `20261221081323`. El postflight dentro de la transacción pasó.
- Verificación posterior (solo lectura):
  - las 11 funciones nuevas tienen el `md5(prosrc)` ensayado (11/11);
  - 7/7 tablas con RLS, 7 políticas, la vista `stock_estado_espacio` existe;
  - `anon` no tiene acceso a ninguna tabla ni puede ejecutar ninguna función nueva;
  - 0 filas en las tablas espaciales (ningún local preparado ni activado);
  - las 593 funciones que ya existían siguen con la misma huella (`29306dbd…`);
  - los datos no cambian: stock_ubicacion 11, stock_operaciones 9,
    movimientos_stock 9, catálogo pm13 11.
- Asesor de seguridad: ninguna alerta nueva de RLS. Las RPC públicas nuevas aparecen
  en el aviso genérico «SECURITY DEFINER ejecutable por authenticated», igual que el
  resto de RPC de la aplicación; es lo esperado y cada una comprueba permisos dentro.
- Rollback disponible: `R01_rollback_estructura.sql` (se niega si hay datos espaciales).

### T02 · aplicado el 21/12 (autorización expresa del propietario)

- El texto de T02 ocupa 261145 bytes y no cabe en una sola llamada. Con autorización
  expresa del propietario para este método:
  1. migración `espacios_locales_prod_t02_staging_crear` (versión `20261221083542`):
     tabla temporal `private.espacios_t02_staging` con RLS y sin permisos para nadie;
  2. carga del texto en 6 trozos, comprobando el md5 de cada uno contra el fichero;
  3. migración `espacios_locales_prod_t02_operacion_permisos` (versión `20261221085041`),
     una sola transacción que comprueba bytes y md5 del texto completo
     (`c61f02ec…`), anula solo las líneas `begin;`/`commit;` del envoltorio (la
     migración ya es una transacción), ejecuta el texto y borra la tabla temporal.
  El método se ensayó antes en la copia local: resultado idéntico al ensayo de T02, y un
  trozo manipulado hace fallar la migración sin aplicar nada.
- Preflight de solo lectura justo antes: lo requerido existía, nada de T02 existía,
  604 funciones con la huella posterior a T01, 0 filas espaciales, ninguna caja abierta.
- El postflight dentro de la transacción pasó (md5 de las 33 funciones, RLS, anon).
- Verificación posterior (solo lectura):
  - la tabla temporal ya no existe;
  - `stock_espacio_cubeta_compatibilidad` con RLS, 1 política, sin acceso para `anon`;
  - los 2 disparadores existen; el catálogo pm13 tiene 28 filas (11 + 17 PM12);
  - las 33 funciones de T02 son iguales a las de la copia ensayada;
  - de las 586 funciones que T02 no toca, las únicas diferencias con la copia local son
    las que ya estaban registradas antes del paquete (texto distinto de origen);
  - 0 filas espaciales y datos sin cambios (stock_ubicacion 11, stock_operaciones 9,
    movimientos_stock 9).
- Asesor de seguridad: ninguna alerta nueva de RLS; 8 RPC públicas nuevas en el aviso
  genérico «SECURITY DEFINER ejecutable por authenticated», como estaba previsto.
- Rollback disponible: `R02_rollback_operacion_permisos.sql` (exige deshacer antes T03).

### T03 · aplicado el 21/12 (autorización expresa del propietario)

- Mismo método que T02, ensayado antes en la copia local (estructura y datos idénticos
  al ensayo de T03):
  1. migración `espacios_locales_prod_t03_staging_crear` (versión `20261221085616`);
  2. carga del texto (60538 bytes) en 2 trozos, con el md5 de cada uno comprobado;
  3. migración `espacios_locales_prod_t03_correcciones_produccion` (versión
     `20261221085946`), una sola transacción que comprueba la huella completa
     (`fb6d3710…`), ejecuta el texto y borra la tabla temporal.
- Preflight de solo lectura justo antes: lo requerido existía, nada de T03 existía,
  619 funciones con la huella posterior a T02 y 0 filas espaciales.
- El postflight dentro de la transacción pasó (md5 de las 11 funciones y anon).
- Verificación posterior (solo lectura):
  - la tabla temporal ya no existe;
  - las 11 funciones de T03 son iguales a las de la copia ensayada; 621 funciones en total;
  - existe la columna `local_plantas.tuvo_espacios` y los disparadores
    `pm12_marcar_planta_usada` y `pm12_rechazar_aplicacion_conteo_cancelado`;
  - `anon` no puede ejecutar ninguna RPC del tramo;
  - 0 filas espaciales y datos sin cambios (stock_ubicacion 11, stock_operaciones 9,
    movimientos_stock 9).
- Asesor de seguridad: ninguna alerta nueva de RLS; solo `eliminar_planta_local` se
  añade al aviso genérico «SECURITY DEFINER ejecutable por authenticated», como estaba
  previsto.
- Rollback disponible: `R03_rollback_correcciones_produccion.sql`.

El paquete está completo en producción. Ningún local está preparado ni activado: el
comportamiento de los locales actuales no cambia hasta que se prepare y active uno, que
es un paso aparte con su propia autorización.
