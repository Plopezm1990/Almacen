# Cargo técnico «Cocina» (AP-56) · Paquete para QA y producción

Añade el cargo «Cocina»: ve Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Registro horario.
Puede registrar producción, recibir mercancía, registrar mermas y preparar comandas. No vende ni toca la caja.
Detalle: `docs/auditoria-apariencia/19_ENTREGA_CARGO_COCINA.md`.

La migración **no copia funciones enteras**: cambia frases concretas en la definición viva y comprueba cuántas veces
aparece cada una. Si algo no es lo esperado, se para sin cambiar nada (`AP56_SIN_COINCIDENCIA`).

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_AP56_cargo_cocina_solo_lectura.sql` | `56ba5d9c2d14f68ba3bd71eba41fa752` |
| 2. Migración | `supabase/migrations/20261231100000_ap56_cargo_cocina.sql` | `a9bdeb37ea7b13a9686838511bed4f03` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_AP56_cargo_cocina_solo_lectura.sql` | `cfee8dbda83dd66fdade1df0a9ee7ad1` |
| 4. Funciones de servidor | `crear-cuenta-empleado`, `qa-crear-empleado` (solo QA), `enviar-notificacion` | — |
| 5. Programa | PR de la rama a `main` y después `main` → `release` | versión `ap56-20261226` |

La prueba `tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs` ejecuta la comprobación previa y la posterior en
PGlite con las funciones reales, y saca las huellas de la posterior.

## Deshacer

| Archivo | md5 | Qué hace |
|---|---|---|
| `RAP56_deshacer_ap56_cargo_cocina.sql` | `6449ac7b94a5f0b57a58b824ce66dd7a` | Devuelve las doce funciones a su texto exacto, quita «Cocina» del perfil y borra la guarda. |

- Si la migración no está, se para con `AP56_DESHACER:no_instalada`.
- Si hay cuentas con el cargo «Cocina», se para con `AP56_DESHACER:hay_cuentas_cocina`. Antes, cambiarles el cargo en Personal.
- Después de deshacer, volver a desplegar la versión anterior de las tres funciones de servidor y del programa.
  Si no, se puede elegir «Cocina» al crear una cuenta y el servidor lo rechazará.

## Antes de aplicar

Ejecutar `PREFLIGHT_AP56_cargo_cocina_solo_lectura.sql`. Tienen que salir a `true`:

- `cocina_no_aplicada`: la guarda todavía no existe.
- `funciones_iguales_a_las_esperadas`: las doce funciones son las mismas que en QA y producción el 26/12/2026.
- `check_perfiles_sin_cocina`: el perfil aún no acepta «Cocina».
- `ninguna_membresia_cocina`.

`funciones_distintas` tiene que salir vacío. Si sale algo, **no aplicar**: alguien cambió esa función después del 26/12.

## Aplicar

Con `apply_migration` (nombre `ap56_cargo_cocina`). No usar `db push` ni `migration repair`.

## Después de aplicar

Ejecutar `POSTFLIGHT_AP56_cargo_cocina_solo_lectura.sql`. Tienen que salir a `true`:

- `guarda_cocina_instalada` (con su huella);
- `guarda_no_ejecutable_desde_fuera`;
- `funciones_cambiadas_como_se_espera`;
- `check_perfiles_con_cocina`.

`funciones_distintas` vacío. `perfiles_cocina` y `membresias_cocina` a 0 (nadie tiene aún el cargo).

## Estado

| Entorno | Estado |
|---|---|
| QA | Pendiente (necesita permiso) |
| Producción | Pendiente (necesita permiso) |
