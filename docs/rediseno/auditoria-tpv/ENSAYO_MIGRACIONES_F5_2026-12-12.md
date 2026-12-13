# Ensayo de las migraciones F5 en una copia (12/12/2026)

Continúa la [Fase 0](CIERRE_FASE_0_TPV_2026-12-12.md), filas P-01 y P-02 de la [matriz](MATRIZ_ESTADO_TPV_2026-12-12.md).

**Qué se ha hecho:**
- Lecturas `SELECT` en producción y en QA.
- Un ensayo completo en una base PostgreSQL local y efímera (PGlite) que reproduce las funciones afectadas de producción tal como están hoy.

**Qué no se ha hecho:**
- No se ha escrito nada en producción ni en QA.
- No se ha creado ningún proyecto ni rama de Supabase.
- No se ha fusionado ningún PR.
- No se ha añadido nada a `supabase/migrations`.

## 1. Resultado en una frase

Las cinco migraciones F5 se pueden aplicar en producción, **pero no solas**:
- `20261130180000` le quitaría a la reapertura de cierres el permiso configurable `ABC_CIERRE_REABRIR`, y cualquier Cajero/a podría reabrir.
- A-02 tal cual borraría la corrección H-48.

Lo evitan dos migraciones pequeñas, ya en el repositorio desde el 12/12: P2 = `20261212100000` y P1 = `20261212110000` (§5 bis). El ensayo comprueba los dos riesgos, las dos correcciones, la repetición y la vuelta atrás.

## 2. Qué es la «copia» y por qué así

| Opción | Reproduce producción | Coste | Estado |
|---|---|---|---|
| **A. Ensayo local (hecho)**. Andamio con las columnas reales de producción más las definiciones vivas de producción de las funciones reescritas, comprobadas byte a byte con `md5(prosrc)` | Las funciones y tablas que tocan F5 y A-02. El resto son dobles | Ninguno | **Hecho: 71/71** |
| B. Rama de Supabase (*branching*) | **No**. Una rama se construye con las migraciones del repositorio, no con el estado vivo. Arrastraría justo la deriva que hay que evitar (H-48, pieza 5, las 31 migraciones de release que faltan) | De pago por hora | Descartada |
| C. «Restaurar en un proyecto nuevo» desde una copia de seguridad de producción | Sí: esquema, datos, permisos y RLS idénticos | Un proyecto más mientras dure el ensayo | **Recomendada como ensayo general**, con autorización. Se lanza desde el panel de Supabase (Database → Backups). Se borra después |
| D. Reactivar `ytavvyusrmwandchjyei` («P2-R03 validation») | No: es una foto antigua, no la producción de hoy | Un proyecto activo | Descartada |

La opción A demuestra la lógica de las migraciones. Lo que no cubre es lo que depende del resto de la base real (RLS, otras funciones, datos de verdad). Eso es lo que añadiría C.

## 3. Comprobaciones previas en producción (solo lectura)

| Comprobación | Resultado |
|---|---|
| Objetos que exigen los *preflight* de 130000, 140000, 150000, 160000, 180000 y A-02 (`tpv_zonas`, `tpv_mesas`, `caja_*`, `abc_eventos`, `abc_config_puede_configurar`, `abc_config_dia_evento`, `abc_tiene_capacidad`, `abc_operacion_*`, `abc_c04_bloqueos_cierre`, `ventas_fiscales.estado/locked_at`) | **Todos presentes** |
| Columnas que escriben las migraciones (`caja_conteos.denominaciones`, `tpv_mesas.notas`, etc.) | Presentes, con los mismos nombres |
| Disparadores en `caja_operaciones` | Solo `g1_operation_id_global`; el nuevo no choca |
| Sesiones de caja vivas (ABIERTA, EN_CIERRE, CIERRE_PROVISIONAL) | **0**, así que nada queda a medias al cambiar las funciones |
| `abc_cerrar_cuenta_pagada` en producción | **Exactamente** el texto de A-02 sin el bloque de sellado y con el parche H-48 (md5 `d3d3834e…`, comprobado) |
| `abc_reabrir_cierre_provisional` en producción | Exige `ABC_CIERRE_REABRIR` (pieza 5; por defecto solo Propietario) |
| `abc_confirmar_cierre_provisional` (v1) en producción | Ya exige terminal vinculado; F5 no la toca |
| Diferencias de caja (pieza 2) | Ni producción ni QA llevan esa lógica dentro de `finalizar`; 150000/180000 no quitan nada de eso |

Las definiciones de antes quedan guardadas en [`ensayo-f5/prod-antes/`](ensayo-f5/prod-antes/), con sus permisos (`authenticated` solo). Son la vuelta atrás.

## 4. Hallazgos del ensayo

### E-1 · 180000 abre la reapertura de cierres a cualquier Cajero/a (requiere corrección)

`20261130180000` reescribe entera `abc_reabrir_cierre_provisional` para añadir la comprobación de terminal. Al hacerlo, cambia `ABC_CIERRE_REABRIR` por `ABC_CAJA_OPERAR`, que tienen Propietario, Encargado y Cajero/a.

Consecuencias:
- Cualquier Cajero/a podría reabrir un cierre provisional.
- La casilla «Reabrir cierre» de Configuración → Permisos dejaría de servir.

El documento de la migración no lo menciona y el informe de promoción F5 tampoco.

**QA ya está así.** Su función actual comprueba `ABC_CAJA_OPERAR`. Las pruebas de QA no lo detectaron.

- Prueba: pasos `0.` (en producción hoy el Cajero/a no puede), `2.[RIESGO 180000]` (con 180000 sí puede) y `3.` (con P2 vuelve a no poder; el Propietario sí puede, y solo desde un terminal vinculado).
- Corrección: [P2 = `20261212100000`](../../../supabase/migrations/20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql). Parchea la definición viva justo detrás de 180000. Conserva la comprobación de terminal. Es idempotente y falla en voz alta. Sirve igual para QA.

### E-2 · A-02 tal cual borra H-48 (requiere corrección)

`20261108170000` reescribe entera `abc_cerrar_cuenta_pagada` con el texto anterior a H-48. Aplicarla en producción haría que una cuenta con una tarjeta RECHAZADA, ya cobrada con otro pago, volviera a no poder cerrarse (`cuenta_pago_no_resuelto`).

- Prueba: paso `4a.[RIESGO A-02]`.
- Corrección: [P1 = `20261212110000`](../../../supabase/migrations/20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql). Añade a la función viva solo lo que aporta A-02.
- El resultado es **idéntico** a la función de QA (A-02 + H-48), comparado por md5.
- La cuenta del caso H-48 se cierra y su venta fiscal queda CERRADA y sellada.
- P1 **no** sella las 8 ventas ABIERTA que ya hay en producción. Eso es una corrección de datos aparte y necesita decisión.

### E-3 · QA no es el «después» exacto de producción (a tener en cuenta)

QA tiene además dos migraciones que redefinen `abc_obtener_conteo_cierre` (añaden `operating_day` a la respuesta):
- `abc_f5_c04_final_hardening`, excluida de la promoción por sus permisos;
- `abc_f5_c04_qa_reader_execute`.

La web de release solo lee `.conteo`, así que no le afecta. Pero significa que lo probado en QA no es exactamente lo que quedará en producción. Esa es otra razón para el ensayo general C.

Las otras 9 funciones quedan idénticas a las de QA tras el ensayo.

## 5. Orden propuesto para producción (cuando se autorice)

1. Volver a leer en producción `md5(prosrc)` de las tres funciones de §3 y confirmar que no hay sesiones vivas. Si algo ha cambiado, parar.
2. `20261129130000` · configuración de sala sin sesión.
3. `20261129140000` · arqueo por denominaciones (v2 + recuperar conteo).
4. `20261129150000` · liberar terminales auxiliares.
5. `20261129160000` · congelar movimientos tras el conteo.
6. `20261130180000` · autoridad del terminal.
7. **P2 = `20261212100000`** · inmediatamente después de 180000 y en la misma transacción. Si 180000 se repite alguna vez, hay que repetir P2 detrás (paso `5.` del ensayo).
8. **P1 = `20261212110000`** · A-02 como parche vivo. **No** aplicar el archivo `20261108170000` tal cual.
9. Comprobaciones posteriores: las del paso `1.` del ensayo traducidas a `SELECT`, más los informes 01 y 04.

Cada paso se aplica como SQL revisado, uno a uno. **Sin `db push`, sin `migration repair` y sin reaplicaciones automáticas.** El historial de migraciones de producción no se «iguala».

## 5 bis. P1 y P2 como migraciones (hecho el 12/12/2026)

| | Migración | Contrato (falla con el código anterior) |
|---|---|---|
| P2 | [`20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql`](../../../supabase/migrations/20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql) | [`e1-reabrir-cierre-exige-permiso-pglite-contract.mjs`](../../../tests/rediseno/e1-reabrir-cierre-exige-permiso-pglite-contract.mjs): 14/14 |
| P1 | [`20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql`](../../../supabase/migrations/20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql) | [`e2-a02-sellado-sobre-h48-pglite-contract.mjs`](../../../tests/rediseno/e2-a02-sellado-sobre-h48-pglite-contract.mjs): 14/14 |

- Las dos son parches de la definición viva, idempotentes, y fallan en voz alta si la forma esperada no está.
- En QA, P1 no cambia nada (A-02 ya está). P2 sí corregiría la reapertura de QA. Aplicarla en QA necesita autorización.
- En una base reconstruida desde el repositorio, P1 tampoco cambia nada y P2 corrige 180000.
- Están registradas en el manifiesto de CI (439 archivos, 422 contratos activos, 20 de PGlite) y en las exclusiones justificadas de la foto F7.
- El ensayo (`ensayo-f5-migraciones-pglite.mjs`) ya aplica estos archivos y no las propuestas.
- Comprobado en local: la batería PGlite de CI (20/20), el validador del manifiesto y el contrato estático F7.
- La batería Node sin base de datos da 21 fallos. Todos se deben a que aquí no hay dependencias de interfaz (`CFG6_UI_DEPS`) ni carpeta de publicación compilada. Ninguno toca migraciones ni estos archivos.
- **No se han aplicado en ninguna base remota.**

## 6. Vuelta atrás

[`ensayo-f5/vuelta-atras-f5.sql`](ensayo-f5/vuelta-atras-f5.sql) más las tres definiciones de `prod-antes/`. El ensayo lo comprueba (paso `6.`):
- las tres funciones vuelven a ser idénticas a producción, con los mismos permisos;
- las 8 funciones nuevas y el disparador desaparecen;
- no se borra ningún dato (zonas, mesas y conteos se quedan).

**Límite:** las ventas fiscales que P1 haya sellado siguen selladas.

**Ojo:** tras volver atrás, la web publicada seguiría llamando a las funciones F5. Volver atrás en la base implica volver atrás también en Netlify, o aceptar el fallo de P-01.

## 7. Cómo repetirlo

```bash
(cd tests/f3/a09 && npm ci)
```

```bash
node tests/rediseno/ensayo-f5-migraciones-pglite.mjs
```

Resultado del 12/12/2026: **71 comprobaciones OK, 0 fallos** (`ENSAYO OK`).

## 8. Fuera de este ensayo

- Las otras 25 migraciones de release que faltan por nombre en producción (C07-D del 27/10, A-10, paridad n02, a04, issue190). No se han verificado objeto a objeto. Antes de cualquier publicación hace falta la misma revisión.
- MFA (P-03) y emisión fiscal (P-04): siguen siendo decisiones D3 y D6.

## 9. Siguiente paso

Hace falta decidir una de dos:
- **(C)** autorizar el ensayo general en un proyecto restaurado desde la copia de seguridad de producción y borrado después;
- dar por bueno el ensayo local y llevar P1 y P2 (ya preparadas como migraciones) a un PR hacia `release`.

Nada de eso se hará sin autorización expresa. Tampoco la aplicación en producción.
