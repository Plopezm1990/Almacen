# Fase 2 del inventario: paquete para producción

Preparado el 23/12/2026. **Aplicado en producción el 23/12/2026**, con la autorización expresa del
propietario: las seis migraciones en orden; la comprobación previa y la posterior salieron bien
(detalle en `docs/auditoria-inventario/17_AVANCE_FASE_2.md`). Ningún `db push` ni
`migration repair`: cada migración se aplica tal cual, una a una, con su nombre.

Las migraciones son las mismas que ya están aplicadas en QA, sin cambiar ni una línea. Cada una lleva
su propia comprobación previa (falla sin tocar nada si la base no es la esperada o si ya se aplicó) y
se ejecuta en una sola transacción.

## Orden y huellas

| Paso | Migración (en `supabase/migrations/`) | md5 del archivo | Deshacer (md5) |
|---|---|---|---|
| 1 | `20261223100000_inv10_saldo_inicial.sql` | `b11f1f5ab5a44146bb3fb0d2fe688866` | `R10_deshacer_inv10_saldo_inicial.sql` (`36deb3d9…`) |
| 2 | `20261223110000_inv09_reconciliacion_servidor.sql` | `49c155d42e85027a0824929bd4790644` | `R09_deshacer_inv09_reconciliacion.sql` (`4a261ac1…`) |
| 3 | `20261223120000_inv11_coste_recepcion.sql` | `10363fd5ce6fa7910f9924049302fc20` | `R11_deshacer_inv11_coste_recepcion.sql` (`e34a41d6…`) |
| 4 | `20261223130000_inv07_aceite_servidor.sql` | `560e2c19ac4b4d8a15c49a8bce9aa6d3` | `R07_deshacer_inv07_aceite_servidor.sql` (`d92b2732…`) |
| 5 | `20261223140000_inv08_ajuste_entre_productos.sql` | `412bf7d79c43062559f1301eaae38b66` | `R08_deshacer_inv08_ajuste_entre_productos.sql` (`221a4d66…`) |
| 6 | `20261223150000_inv17_resumen_consumo.sql` | `79691aa1285e403244b3b2391637f650` | `R17_deshacer_inv17_resumen_consumo.sql` (`1d09d004…`) |

El orden importa: INV-10, INV-07 e INV-08 amplían, cada una sobre la anterior, la lista de tipos de
movimiento (`SALDO_INICIAL`, `CONSUMO_INTERNO`, `AJUSTE_ENTRE_PRODUCTOS`). Para deshacer, en orden
inverso (R17 → R08 → R07 → R11 → R09 → R10) y solo lo que se haya aplicado. Si ya hay movimientos de
un tipo nuevo, su «deshacer» quita la función pero deja el tipo en la lista: se corrige hacia delante.

## Qué cambia en la base

- **Solo añade.** Ninguna migración cambia una función que ya exista.
- Funciones nuevas: `inv10_registrar_apertura`, `inv09_reconciliar_stock`, `inv11_aplicar_coste_recepcion`,
  `inv07_registrar_consumo_aceite`, `inv07_anular_consumo_aceite`, `inv08_ajustar_entre_productos` e
  `inv17_resumen_consumo` (para usuarios con sesión, no para `anon`), más dos internas.
- Tabla interna nueva: `private.inv11_costes_recepcion` (no accesible desde la web).
- **Un disparador nuevo**, `inv10_saldo_inicial_alta` en `stock_ubicacion`: cuando una fila de stock nace con
  existencias, deja un movimiento «Saldo inicial». Es el único cambio que actúa también con el programa
  que hay hoy en producción; las filas que nacen a cero no dejan nada.

## Antes de aplicar

Ejecutar `PREFLIGHT_solo_lectura.sql` en producción (solo lectura). Todas las casillas deben salir
`true`, `disparadores_stock_ubicacion` vacío y estas huellas, iguales a las de QA:

| | Valor |
|---|---|
| `tipos_md5` (lista de tipos de la fase 1) | `1d4726d77e413f1fd86444eed60f77e7` |
| `columnas` (7 tablas de stock) | `c43c1a1c6f0175bda0a9dc5ef6b27d13` |
| `private.la_tiene_local(text,text)` | `4680742059ea1f14bc4d1c74cb01ca9b` |
| `private.pm07_puede_gestionar_stock()` | `f77ca13ac76a75e905cea4c364283dce` |
| `private.pm07_validar_cantidad(numeric,boolean,smallint)` | `e1e593e1172170a91fcc9dba34cb3719` |
| `private.pm08_validar_operation_id(text)` | `1e4956ac94379c0c7b4ce40155b37e8a` |
| `private.la_rol()` | `61c6b831d339eaf04ed9c66cefdc5ea6` |
| `private.la_usuario_activo()` | `79e03f522e43343448989dfaeb538855` |
| `private.plataforma_debe_cambiar_password(uuid)` | `31a10e4401966b46806034b8486e1ab8` |

Anotar también `operaciones` y `movimientos` para compararlos después, y comprobar la huella de
QA-A1 en QA.

## Después de aplicar

Ejecutar `POSTFLIGHT_solo_lectura.sql` (solo lectura): las 14 filas deben dar `ok = true` (huellas,
permisos y lista de tipos iguales a QA). El número de operaciones y movimientos no debe cambiar.

## Programa (código)

- **Primero las migraciones, después el programa.** Las migraciones no rompen el programa de hoy:
  añaden funciones que no usa, y el disparador solo añade un movimiento cuando nace stock.
- Al revés no sirve: el programa nuevo con la base antigua no podría registrar el asiento de apertura,
  el aceite ni el ajuste entre productos (avisaría sin cambiar nada), y la reconciliación y la
  rotación volverían a sus cálculos anteriores.
- Después de publicar, los locales cuyo stock se cargó sin movimientos verán en Reconciliación cuántos
  productos no cuadran y el botón «Registrar asiento de apertura». Registrarlo no cambia ninguna cantidad.
- Publicación: PR de la rama a `main`, luego `main` → `release`. Comprobar que la página pide
  `fuente.js?v=inventario-f2-vis-20261223`.

## Ensayo

Cada migración y su «deshacer» se ensayan en las pruebas PGlite de `tests/inventario/`
(`inv10`, `inv09`, `inv11`, `inv07`, `inv08` e `inv17`, `*-pglite-contract.mjs`):
- la migración se aplica;
- aplicarla otra vez falla en la comprobación previa;
- el «deshacer» deja la base como estaba;
- el «deshacer» se niega si la migración no está instalada.

La comprobación previa se ejecutó en producción el 23/12/2026, solo leyendo: todo `true`, las siete
dependencias y las columnas idénticas a QA, sin disparadores en `stock_ubicacion`, 9 operaciones y
9 movimientos. La comprobación posterior se ejecutó en QA: las 14 filas, `ok`.
