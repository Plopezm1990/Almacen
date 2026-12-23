# Fase 3 del inventario: paquete para producción

Preparado el 23/12/2026. **Aplicado en producción el 23/12/2026**, con la autorización expresa del
propietario: las dos migraciones en orden (versiones `20261223163034` y `20261223163056`); la
comprobación previa y la posterior salieron bien (detalle en
`docs/auditoria-inventario/18_AVANCE_FASE_3.md`). Ningún `db push` ni `migration repair`: cada
migración se aplica tal cual, una a una, con su nombre.

De las cuatro tareas de la fase 3, solo INV-28 toca la base. INV-20, INV-18 e INV-19 son solo
pantalla y llegan con la publicación del programa.

Las dos migraciones son las mismas que ya están aplicadas en QA, sin cambiar ni una línea (QA las
registró con las versiones `20261223152456` y `20261223153431`). Cada una lleva su propia
comprobación previa: falla sin tocar nada si la base no es la esperada o si ya se aplicó.

## Orden y huellas

| Paso | Migración (en `supabase/migrations/`) | md5 del archivo |
|---|---|---|
| 1 | `20261224100000_inv28_merma_aprobacion.sql` | `ce76055796bb909b5023003b6d4a3bdc` |
| 2 | `20261224100100_inv28_lectura_pendientes.sql` | `7383abfb496e91b62780ea628b4821b8` |

El paso 2 corrige la regla de lectura de las mermas pendientes (ver
`docs/auditoria-inventario/18_AVANCE_FASE_3.md`). Hay que aplicar los dos, seguidos: con solo el
paso 1, el panel no muestra las pendientes.

Deshacer: `R28_deshacer_inv28_merma_aprobacion.sql` (md5 `6c3364402ddf13caa659e94a1e520857`). Quita
lo de los dos pasos. No se ejecuta si queda alguna merma pendiente. Conserva los movimientos ya
hechos y devuelve las salidas antiguas al rol authenticated.

## Qué cambia en la base

- Tablas nuevas `inv28_limite_merma` e `inv28_mermas_pendientes`, con RLS. Desde la web solo se
  pueden leer; se escriben con las funciones.
- Funciones nuevas para usuarios con sesión: `inv28_registrar_merma`, `inv28_resolver_merma` e
  `inv28_fijar_limite_merma`. Más cuatro internas; de ellas, solo `inv28_puede_ver_mermas` la puede
  ejecutar authenticated, y solo responde sí o no.
- **Cambia un permiso que usa el programa de hoy**: authenticated deja de poder llamar a
  `registrar_salida_stock` (pública y privada) y a `registrar_salida_stock_espacio`. Las mermas y
  salidas manuales pasan todas por `inv28_registrar_merma`.
- Hasta que el Propietario fije un límite, las mermas se registran como antes, al momento.

## Antes de aplicar

Ejecutar `PREFLIGHT_solo_lectura.sql` en producción (solo lectura; md5
`b646489ad547138edd3dfcac047daeb2`). Deben salir `tablas`, `fase2_aplicada` e `inv28_no_aplicada` a
`true`, y estas huellas, iguales a las de QA (comprobado el 23/12 en los dos):

| | Valor |
|---|---|
| `columnas` (4 tablas) | `87d6cdf3d19976604147f2d04382882f` |
| `private.registrar_salida_stock(...)` | `e87bce466cd70ea20842eb398ecc462c` |
| `public.registrar_salida_stock(...)` | `e15a84cab51fac7c1b8149e8cfb14168` |
| `public.registrar_salida_stock_espacio(...)` | `18544a7633262d17066c6c3f5512a669` |
| `private.la_tiene_local(text,text)` | `4680742059ea1f14bc4d1c74cb01ca9b` |
| `private.la_tiene_empresa(text)` | `afddf00c5ce81ae557941c9ba8422d2f` |
| `private.pm07_puede_gestionar_stock()` | `f77ca13ac76a75e905cea4c364283dce` |
| `private.la_rol()` | `61c6b831d339eaf04ed9c66cefdc5ea6` |
| `private.la_usuario_activo()` | `79e03f522e43343448989dfaeb538855` |
| `private.pm09_bloquear_operation_id_stock(text)` | `66791311ba45df273d0a3b83ad23d4e6` |

En `permisos_salidas`, producción debe dar `true` en las tres salidas (todavía abiertas) y `false`
en `pm07_puede_gestionar_stock`. Anotar `operaciones` y `movimientos`.

## Después de aplicar

Ejecutar `POSTFLIGHT_solo_lectura.sql` (solo lectura; md5 `c4b90e61f098ceec57cf88bf9bec3850`). Las
22 filas deben dar `ok = true`. Huellas de las funciones nuevas, iguales a QA:

| Función | md5 |
|---|---|
| `public.inv28_registrar_merma` | `a242b3b3fd3fe4e4d8df858d4a632116` |
| `public.inv28_resolver_merma` | `c17d1a64d58c61b9859ce7a19236030a` |
| `public.inv28_fijar_limite_merma` | `f8c9c4073c00ad783e14d46207b0de7e` |
| `private.inv28_ejecutar_salida` | `e9882235fe2b78e9b601b08577b332e4` |
| `private.inv28_coste_servidor` | `282427e2f6b52fe29a75223c0e49d8e9` |
| `private.inv28_nombre` | `6883a884bef8af130106b95efe73d876` |
| `private.inv28_puede_ver_mermas` | `9772bea21c9bc7cff02652e39411dad7` |

La regla de lectura de pendientes debe ser `private.inv28_puede_ver_mermas(empresa_id, local_id)`.
Las tres salidas antiguas, cerradas. 0 pendientes abiertas y 0 límites. El número de operaciones y
movimientos, igual que antes.

## Programa (código)

- **Las migraciones y el programa van juntos, en ese orden y sin esperar.** Al cerrar las salidas
  antiguas, el programa de hoy no puede registrar mermas ni salidas manuales hasta que llegue el
  nuevo. Las ventas, recepciones y conteos no se ven afectados.
- Al revés no sirve: el programa nuevo con la base antigua no encontraría `inv28_registrar_merma` y
  no registraría mermas (avisaría sin cambiar nada).
- La publicación cambia la versión de caché para que los navegadores recarguen. Comprobar que la
  página pide `fuente.js?v=inventario-f3-20261223`.
- Publicación: PR de la rama a `main`, luego `main` → `release`.

## Ensayo

`tests/inventario/inv28-merma-aprobacion-pglite-contract.mjs` (PGlite) aplica las dos migraciones
sobre la función real de salidas, sin dar a authenticated permisos de más:
- cada migración se aplica, y no se aplica dos veces;
- límite, pendientes, aprobar y rechazar, permisos por cargo y lectura de pendientes;
- el «deshacer» se niega sin instalar o con pendientes, y después quita todo y conserva los
  movimientos.
