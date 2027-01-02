# 25 · Preparar la publicación del resumen diario (fase 6, entrega 2)

Fecha: 02/01/2027. Estado: **aplicado en producción el 02/01/2027** (ver «Aplicación en producción»). No se ha tocado QA-A1.

Plan: [23](23_PLAN_FASE_6.md). Avance y prueba en QA: [24](24_AVANCE_FASE_6.md).
Paquete: `supabase/production-migrations/inventario-fase6/` (README con todas las huellas).

## En una frase

El resumen diario está listo para producción. La previa sale bien en producción. En la copia local de producción las
dos migraciones se aplican, se repiten, se deshacen y se vuelven a aplicar sin problemas, y las siete funciones quedan
iguales byte a byte que en QA.

## Qué se publica

El programa no cambia. La versión publicada (`fuente.js?v=f4fix-20270102`, PR 328 y 329) ya trae la tarjeta «Resumen
diario al móvil». Sin las migraciones no sale, y así lo comprobaron las pruebas (`f6e2-resumen-diario-ui-runtime`). En
cuanto estén puestas, la tarjeta sale en la portada «Hoy» a Propietarios y Encargados, apagada.

Esta publicación es solo del servidor:

| Pieza | Qué trae | Dónde se probó |
|---|---|---|
| Migración `20270102100000_f6_avisos_diarios.sql` (md5 `e9937c91ca9846752714ed079c8da67f`) | Tabla de configuración, siete funciones, clave del aviso en Vault y tarea cada hora | QA el 02/01/2027 |
| Arreglo `20270102120000_f6_avisos_diarios_local_activo.sql` (md5 `ea7dd67c2c362d1bd4adf66dba3ae94b`) | La base solo da el resumen de locales activos de su empresa | QA el 02/01/2027 |
| Función `avisos-diarios` (`verify_jwt` false) | Envía el aviso con web push a Propietarios y Encargados del local | QA el 02/01/2027, versión 2 |
| Clave de Vault `inv_avisos_diarios_url` | Dirección de la función de producción. Se pone a mano | QA el 02/01/2027 |

## Orden

1. Previa: `PREFLIGHT_F6_avisos_diarios_solo_lectura.sql`. Todo `true`. Si no, se para ahí.
2. Migración `20270102100000_f6_avisos_diarios.sql`, tal cual y con su nombre.
3. Arreglo `20270102120000_f6_avisos_diarios_local_activo.sql`, tal cual y con su nombre.
4. Posterior: `POSTFLIGHT_F6_avisos_diarios_solo_lectura.sql`. Todo `true`, con las huellas del README.
   `direccion_puesta` sale `no`.
5. Desplegar `avisos-diarios` en producción con `verify_jwt` false y sus tres archivos: `index.ts`, `nucleo.mjs` y
   `../_shared/tenant-scope.js`.
6. Guardar en Vault `inv_avisos_diarios_url` con la dirección de la función de producción
   (`…/functions/v1/avisos-diarios` del proyecto de producción).
7. Comprobar:
   - La posterior otra vez: `direccion_puesta` = `si`.
   - `select private.inv_avisos_diarios_barrido()` da `NADA`. Nadie ha encendido el resumen todavía, así que no llama
     a nada ni envía nada.
   - Una llamada a la función sin clave responde 401 «Falta la clave del aviso.» y no toca la base.

Reglas: nada de `db push` ni `migration repair`. Cada paso en producción, con autorización. Nada de DDL por
`execute_sql`: las migraciones van con `apply_migration`.

Entre el paso 3 y el 6 la tarea corre y responde `SIN_CONFIGURAR`: no llama a nada. Es inofensivo.

## Comprobación previa en producción (solo lectura, 02/01/2027)

| Comprobación | Resultado |
|---|---|
| pg_net, pg_cron y Vault con sus funciones (`http_post`, `schedule`, `unschedule`, `create_secret`) | `true` (pg_cron 1.6.4, pg_net 0.20.4, Vault 0.3.1) |
| Tablas de Vault y de cron | `true` |
| Tablas de inventario que lee (`stock_estado`, `inv14_lotes`, `inv28_mermas_pendientes`, `almacen_kv`) | `true` |
| Las 18 columnas que lee, con el tipo esperado | `true` |
| `private.la_tiene_local`, `private.la_rol` y `auth.uid` | `true` |
| Roles `anon`, `authenticated` y `service_role` | `true` |
| Tabla de suscripciones push | `true` |
| Aún no hay tabla, funciones, tarea ni claves del resumen | `true` |
| Tareas programadas | 1 (la de VERI*FACTU, no se toca) |
| Suscripciones push | 1 |
| Última migración | `20270102105618` (F4-H1) |
| Función `avisos-diarios` | no existe todavía |
| `enviar-notificacion` (usa los mismos secretos VAPID) | desplegada |

Permisos por defecto de las funciones nuevas en `public`: iguales en QA y en producción (solo `postgres`). Por eso las
huellas de permisos de QA sirven para producción.

`service_role` no puede leer `public.locales` en producción, igual que en QA. Por eso existe el arreglo: la función no
lee esa tabla y lo comprueba la base. No se le da ese permiso.

La posterior se pasó también en QA (solo lectura): todo `true`, con las siete huellas del README y
`direccion_puesta` = `si`.

## Ensayo en la copia local de producción (02/01/2027)

Sobre la copia local (PostgreSQL 17) tal como está producción hoy, con la migración de lotes (`inv14`) añadida porque
la copia no la tenía. La copia no trae Vault y su pg_cron es de mentira, así que para el ensayo se añadieron un Vault
mínimo (tabla `vault.secrets`, vista `vault.decrypted_secrets`, `vault.create_secret`) y un `cron.schedule` que, como el
real, reemplaza la tarea si ya existe. También una tarea y tres claves con los nombres que tiene producción, para ver que
no se tocan. Sin datos de negocio.

| Comprobación | Resultado |
|---|---|
| Previa | toda a `true` |
| Aplicar las dos | a la primera, unos 100 ms en total |
| Posterior | toda a `true`, con las siete huellas de QA; `direccion_puesta` = `no` |
| Previa con el paquete puesto | avisa (4 columnas a `false`) |
| El arreglo sin la migración | se niega (`F6_AVISOS_LOCAL_PREFLIGHT_FALLO:falta_20270102100000_f6_avisos_diarios`) y no cambia nada |
| Repetir las dos | sin errores; la clave del aviso es la misma; estructura y datos iguales |
| Barrido sin dirección | `SIN_CONFIGURAR` |
| Barrido con dirección y sin locales encendidos | `NADA` |
| Deshacer (`R26_deshacer_f6_avisos_diarios.sql`) | la copia vuelve a ser igual que antes: estructura, datos y nombres de claves; la previa vuelve a pasar |
| Deshacer dos veces, y sin el paquete | sin errores; igual que antes |
| Volver a aplicar tras deshacer | posterior toda a `true` |
| Qué cambia | 1 tabla nueva, 7 funciones nuevas, 1 tarea, 1 clave. La tarea y las claves que ya había siguen igual |

Lo único que no vuelve atrás al deshacer es el contador de números de tarea de cron (`cron.job_jobid_seq`), como pasa
siempre con los contadores. La comparación lo ignora.

Script y registro (no van al repositorio): `ensayo.sh`, `stubs.sql` y `ensayo.log` en el espacio de trabajo de la sesión.

## Si algo sale mal

- Previa con algo en `false`: no se aplica nada.
- Falla la migración o el arreglo: cada una va en una transacción y no deja nada a medias.
- Posterior con algo en `false`: pasar `R26_deshacer_f6_avisos_diarios.sql`, que quita la tarea, las siete funciones,
  la tabla y las dos claves. El programa sigue como hoy: la tarjeta deja de salir.
- La función da error: se puede dejar. Sin la tabla y sin la clave no envía nada. O borrarla aparte.
- Nadie recibe nada hasta que un Propietario o un Encargado encienda el resumen en su local.

## Prueba que ata este plan al paquete

`tests/inventario/pubf6-paquete-avisos-diarios-contract.mjs`:

- El README lleva la huella de la previa, la posterior, el deshacer, las dos migraciones y los tres archivos de la
  función, y las siete huellas esperadas.
- La previa y la posterior solo leen, y no leen el valor de ninguna clave.
- En PGlite, con lo que tiene producción: la previa pasa; tras las dos migraciones la posterior pasa con las huellas de
  QA; la previa ya no pasa; tras el deshacer la previa vuelve a pasar y la posterior no. Sin el arreglo, la posterior
  no pasa.
- Este documento nombra las dos migraciones con su huella, la previa, la posterior, el deshacer, la función sin JWT y
  la clave de Vault que se pone a mano.

## Aplicación en producción (02/01/2027)

Con autorización del propietario («Aplicar en producción»). Pasos en el orden del plan:

| Paso | Resultado |
|---|---|
| 1. Previa (otra vez, justo antes) | Todo `true`. 1 tarea programada, 1 suscripción push. Última migración `20270102105618`. |
| 2. `20270102100000_f6_avisos_diarios.sql` | Aplicada tal cual. Queda como `20270102120828 f6_avisos_diarios`. |
| 3. `20270102120000_f6_avisos_diarios_local_activo.sql` | Aplicada tal cual. Queda como `20270102120851 f6_avisos_diarios_local_activo`. |
| 4. Posterior | Todo `true`, con las siete huellas de QA. `direccion_puesta` = `no`, `locales_configurados` = 0, 2 tareas programadas. |
| 5. Función `avisos-diarios` | Desplegada, versión 1, `verify_jwt` false. Los tres archivos desplegados son los del repositorio. |
| 6. `inv_avisos_diarios_url` en Vault | Creada con la dirección de la función de producción. |
| 7. Comprobaciones | `direccion_puesta` = `si`. Barrido: `NADA` (ningún local lo ha encendido; no llama a nada, cola de pg_net vacía). Llamada sin clave: 401 «Falta la clave del aviso.». Con clave falsa: 401 «Clave del aviso no válida.» (esto dice también que las claves VAPID están puestas: sin ellas daría 500). GET: 405. |

El programa publicado no ha cambiado. La tarjeta «Resumen diario al móvil» ya puede leer y guardar su configuración.

## Después de producción

- La rama lleva por delante de `main` el arreglo de la función, la migración del arreglo, las pruebas y los documentos.
  El programa no cambia. Conviene llevarlos a `main` con una PR, con autorización aparte.
- Prueba en pantalla en QA-A2 de la tarjeta: sigue pendiente (necesita la cuenta de pruebas).
- Prueba con un móvil de verdad: la hace el propietario, encendiendo el resumen en su local.
