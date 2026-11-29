# Lectura de producción (solo lectura) · 29/11/2026

Autorizada por el usuario en el chat el 29/11/2026 («Hazlo, tú tienes el conector de Supabase, te autorizo»), limitada a los informes de solo lectura `01` y `04` y a una consulta sobre el historial de migraciones.
Proyecto de producción `flqercbgpgmmfaakrwkc`. **No se escribió nada**: solo `SELECT` sobre el catálogo y `supabase_migrations.schema_migrations`.
Los guiones `01` y `04` se ejecutaron sin su `begin read only;`/`rollback;` (el conector devuelve solo el resultado de la última sentencia): son un único `SELECT` cada uno.

## 01 · Deriva de funciones: 12 de 12 `LISTA_PARA_MIGRAR`
Cada función que parchean las migraciones contiene su ancla **exactamente una vez** y ninguna lleva ya el texto del parche (`antes = 1`, `despues = 0`). No hay `DERIVA` ni `FALTA_FUNCION`:
`abc_c04_bloqueos_cierre`, `abc_transicionar_linea_operativa`, `abc_c07d_emitir_checkout` (2 comprobaciones), `abc_c07d_estado_configuracion_emision`, `abc_c07d_registrar_documento_fiscal`, `abc_cancelar_pedido`, `abc_cerrar_cuenta_pagada`, `abc_ensayar_cierre_sesion_caja`, `abc_reservar_numero_documental`, `abc_resolver_emision_documental`, `pm11_finalizar_creacion_cuenta_empleado`.
Huellas `md5` de las definiciones actuales (base de la vuelta atrás, junto al volcado `05` de justo antes de migrar): ver el resultado completo en el registro de avance de esta fecha.

## 04 · Estado de las 20 migraciones
- **Ninguna consta en el historial por nombre.** Historial de producción: 183 migraciones, la última `20261112111632` (`b02_errores_sistema_fecha_idx`); sin versiones duplicadas; `m03_server_aal2_gate` consta aplicada (`20261112092325`).
- **PENDIENTE (objeto no existe, 1–6, 8, 10, 12, 16, 18, 19, 20):** son las que crean objetos nuevos. En particular las tres que en QA salían `SOLO_OBJETO` (`rediseno_apariencia_empresa`, `rediseno_apariencia_delegaciones`, `rediseno_org33_tarifas_horario`) **no existen en producción**: el riesgo de reaplicarlas era propio de QA.
- **`SOLO_OBJETO` (7, 9, 11, 13, 14, 15, 17):** parchean funciones o tablas que ya existían, por eso el «objeto» existe; el estado fino es el del informe 01 (todas listas para migrar).
- **Privilegios que debe quitar la 14:** hoy salen 3 filas, todas de `authenticated` sobre `clientes_empresa` (`REFERENCES`, `TRIGGER`, `TRUNCATE`). `anon` no tiene ninguna y no hay escritura de `anon`/`authenticated` sobre `encargos_empresa` ni `pagos_encargo`. Tras migrar deben salir 0 filas.

## Consecuencias
- **Bloqueo de deriva descartado** para las 12 anclas: ninguna migración de parche debería fallar con `ESTRUCTURA_NO_ENCONTRADA` o `GUARDA_NO_ENCONTRADA`.
- **Orden de versiones:** la migración 1 (`20261024070000`, `t6_propina_efectivo`) es **anterior** a la última del historial (`20261112111632`). Para el CLI de Supabase eso exige `db push --include-all` (o aplicarla por separado); es un comportamiento del CLI que hay que confirmar en el ensayo.
- **Reconciliación del historial:** no hay nada que reconciliar en producción para estas 20 (ninguna está registrada ni a medias); el problema de las 3 `SOLO_OBJETO` era solo de QA.
- **Lo que esta lectura NO prueba:** que las 20 migraciones apliquen en orden sobre el esquema de producción (dependencias de las 13 que crean objetos, sintaxis, orden). Eso sigue requiriendo el ensayo sobre una copia (D2, opción B).
