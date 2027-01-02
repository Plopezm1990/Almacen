# Fase 6 de inventario · Resumen diario al móvil · Paquete para producción

Entrega 2 de la fase 6 (doc `docs/auditoria-inventario/23_PLAN_FASE_6.md`). Un aviso al día por local, a la hora que
elija el Propietario o el Encargado, con lo que hay que mirar: productos bajo mínimo, lotes caducados o a punto de
caducar y mermas por aprobar. Apagado por defecto. Si no hay nada que contar, no se envía nada.

**Estado: aplicado en QA el 02/01/2027, con la prueba del servidor de punta a punta en verde
(`docs/auditoria-inventario/24_AVANCE_FASE_6.md`). Aplicado en producción el 02/01/2027: las dos migraciones, la función `avisos-diarios` (versión 1, sin JWT) y la dirección en Vault.**
Plan de publicación: `docs/auditoria-inventario/25_PREPARAR_PUBLICACION_F6.md`.

## Qué hace

1. `20270102100000_f6_avisos_diarios.sql`: crea la tabla de configuración por local (cerrada a las sesiones), siete
   funciones, la clave del aviso en Vault (`inv_avisos_diarios_token`, aleatoria) y la tarea `inv-avisos-diarios`, que
   corre cada hora en el minuto 7.
2. `20270102120000_f6_avisos_diarios_local_activo.sql`: arreglo salido de la prueba en QA. La base comprueba que el
   local está activo y es de su empresa antes de dar el resumen. Cambia solo `inv_avisos_diarios_reclamar` y
   `inv_avisos_diarios_barrido`. Los permisos no cambian. Necesita la primera: sin ella se niega sin tocar nada.

No cambia ninguna tabla que ya exista ni ningún permiso por cargo. Solo lee `stock_estado`, `inv14_lotes`,
`inv28_mermas_pendientes`, `almacen_kv` y `locales`.

Aparte de las migraciones:

- La función de servidor `avisos-diarios`, sin JWT (`verify_jwt` false): la llama la tarea con la clave del aviso en
  la cabecera `x-avisos-token`, y es la base la que comprueba esa clave. Usa los secretos `VAPID_PUBLIC_KEY` y
  `VAPID_PRIVATE_KEY`, los mismos que ya usa `enviar-notificacion` en producción.
- La clave de Vault `inv_avisos_diarios_url` con la dirección de la función de producción. Se pone a mano. Mientras
  falte, la tarea responde `SIN_CONFIGURAR` y no llama a nada.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_F6_avisos_diarios_solo_lectura.sql` | `16ee7ce5f5d5e67256ee7d53805b0d34` |
| 2. Migración | `supabase/migrations/20270102100000_f6_avisos_diarios.sql` | `e9937c91ca9846752714ed079c8da67f` |
| 3. Arreglo | `supabase/migrations/20270102120000_f6_avisos_diarios_local_activo.sql` | `ea7dd67c2c362d1bd4adf66dba3ae94b` |
| 4. Comprobación posterior (solo lectura) | `POSTFLIGHT_F6_avisos_diarios_solo_lectura.sql` | `df9f173e827b9cdf4cfb6f992d4e9513` |
| 5. Función `avisos-diarios` | `supabase/functions/avisos-diarios/index.ts` | `fc9db299473ab6ab5ab24686c3ea74e0` |
| | `supabase/functions/avisos-diarios/nucleo.mjs` | `7b9fee32fa8e8fff39abb2b6b4c70444` |
| | `supabase/functions/_shared/tenant-scope.js` | `6387d41d13e261016944495bf8c481dc` |
| 6. Dirección en Vault | `inv_avisos_diarios_url` (a mano) | — |
| Deshacer (si hiciera falta) | `R26_deshacer_f6_avisos_diarios.sql` | `8c5a482bfb0dbc6cb8117bfa5e486324` |

En la previa y en la posterior, todas las columnas lógicas deben salir a `true`. En la posterior,
`direccion_puesta` sale `no` hasta el paso 6. Ninguna de las dos lee el valor de una clave: solo sus nombres.

Huellas esperadas después (md5 del cuerpo de cada función, `prosrc`; las mismas que dio QA tras aplicarlas):

| Función | Huella |
|---|---|
| `public.inv_avisos_diarios_leer` | `678a7e2737a1bd3c979f5260f13c94a6` |
| `public.inv_avisos_diarios_guardar` | `ad92ed31ea6e6adf9df797c7efe7ec4f` |
| `private.inv_avisos_resumen_local` | `b0c095d0993602d7fddb12ef1b72fd1b` |
| `private.inv_avisos_clave_valida` | `355414deffaebbe4ecec531977938335` |
| `public.inv_avisos_diarios_reclamar` (arreglo) | `2b3389f3087070d19c617d43d91d0702` |
| `public.inv_avisos_diarios_resultado` | `e8780c885fc7b0c5c78139b90fe5d2e2` |
| `private.inv_avisos_diarios_barrido` (arreglo) | `7d453eb246f21e2e12995188aba2fa6e` |

El deshacer quita la tarea, las siete funciones, la tabla y las dos claves de Vault. Se puede pasar dos veces y sin
el paquete puesto. No toca ninguna otra tabla ni otra tarea ni otra clave.

## Pruebas

- `tests/inventario/f6e2-avisos-diarios-pglite-contract.mjs`: permisos por cargo, resumen, reclamar, locales activos,
  tarea, repetición y deshacer.
- `tests/inventario/f6e2-avisos-diarios-funcion-contract.mjs`: la función de servidor con una base falsa.
- `tests/inventario/pubf6-paquete-avisos-diarios-contract.mjs`: huellas de este README, que la previa y la posterior
  solo leen, y que en PGlite la previa pasa antes, la posterior da las huellas de QA, sin el arreglo no pasa, y el
  deshacer vuelve a la previa.
