# Cierre de la Fase 0 · estado real de producción y de QA · 12/12/2026

**Autorización:** el usuario autorizó la Fase 0 el 12/12/2026 («Autorizo la fase 0»): leer el estado de producción con los informes de solo lectura.

**Qué se hizo.** Solo consultas `SELECT` y lecturas de catálogo (`pg_proc`, `pg_get_functiondef`, `information_schema`, `supabase_migrations.schema_migrations`) mediante el conector de Supabase, más la lectura del despliegue de producción de Netlify. **No se escribió nada** en producción, en QA ni en Netlify. No se usó `db push`, `migration repair` ni ninguna reaplicación.

| Entorno | Proyecto |
|---|---|
| Producción | `flqercbgpgmmfaakrwkc` («L&A Suite», `ACTIVE_HEALTHY`) |
| QA | `qjqorixtkilwsndqayyx` («L&A Suite QA», `ACTIVE_HEALTHY`) |
| Web de producción | Netlify `chic-entremet-9107cf`, contexto `production`, deploy `6b13e7b8b79f395ef8f56ac5`, commit `fe58d221` (cabeza de `release`), publicado el 05/12/2026 |

## 1. Resultado en una frase

**Las correcciones de la auditoría ya están en producción, en la base de datos y en la web.** Pero la web publicada llama a funciones de la promoción F5 que la base de producción no tiene. La política de segundo factor no se ha dado de alta en ninguna empresa de producción. Y hay una diferencia real en `abc_cerrar_cuenta_pagada` (A-02).

## 2. Migraciones de la auditoría en producción (informe 04)

Las 20 migraciones de #225/#226 (`20261024070000` … `20261128160000`) figuran en el historial de producción **con el mismo número que en el repositorio** y su objeto existe: estado `APLICADA` en las 20.

Privilegios (segunda consulta del informe 04): **0 filas sobrantes**. `encargos_empresa` y `pagos_encargo` solo tienen políticas `SELECT` y `stock_estado` solo da `SELECT` a `authenticated`. Existe el disparador `mfa_politica_empresa_nueva_trg` en `public.empresas`.

## 3. Parches vivos (informe 01, ampliado con H-49 y H-50 y con las correcciones de la revisión de #226)

Las 17 comprobaciones salen `YA_APLICADA`, sin ninguna `DERIVA` ni `FALTA_FUNCION`. Están puestos: la emisión por capacidad de cobro y la marca de transacción, los tres primitivos de numeración, `VENTAS_SIN_DOCUMENTO` condicionado a la emisión VALIDADA o ACTIVA, la clasificación BLOQUEADO del ensayo C12, cancelar pedido (H-21, H-49 y H-50), la venta rápida, los pagos rechazados en el cierre de cuenta, la contraseña inicial pendiente y «Cerrar cuentas sin actividad» con autorización por capacidad del local y H-50.

### Comparación de definiciones con QA (criterio P2-SEC: equivalencia viva, no nombres)

| Función | QA vs producción |
|---|---|
| `abc_cancelar_pedido`, `abc_c07d_emitir_checkout`, `abc_c04_bloqueos_cierre`, `abc_c04_listar_ventas_sin_documento`, `abc_reembolsos_por_venta`, `pm11_finalizar_creacion_cuenta_empleado`, `la_usuario_activo`, `abc_mover_cantidad_linea_cuenta`, `abc_abrir_sesion_caja`, cargos (`pm13_p05_rol_alcanza`, `pm13_listar_pantallas_efectivas`, `abc_eliminar_cargo`) | **Idénticas** (mismo md5) |
| `abc_cerrar_cuentas_sin_actividad`, `abc_completar_venta_rapida` | **Equivalentes**: solo cambian los comentarios (md5 igual quitando comentarios y espacios) |
| `abc_cerrar_cuenta_pagada` | **Diferencia real.** QA tiene el bloque «A-02: cerrar y sellar la venta fiscal» (escribe `ventas_fiscales.estado` y `locked_at`); producción no. La migración `20261108170000_a02_cerrar_y_sellar_venta_fiscal` está en el repositorio y **no consta en el historial de producción**. En producción las 8 ventas fiscales están ABIERTA y sin sellar |

## 4. Migraciones de `release` que la base de producción no tiene

Se compararon por nombre las migraciones del repositorio desde el 20/10. **31 no constan** en el historial de producción. Según el criterio P2-SEC, que falte el nombre no demuestra que falte el objeto. Se comprobaron por objeto las del TPV:

| Migración | En producción | Efecto |
|---|---|---|
| `20261129130000_abc_f6_sala_configuracion_sin_sesion` | **Falta** (`abc_config_crear_zona` no existe) | La web publicada llama a `abc_config_listar_plano_sala`, `abc_config_crear_zona` y `abc_config_crear_mesa` |
| `20261129140000_abc_f5_c04_denominaciones_arqueo` | **Falta** (`abc_obtener_conteo_cierre` y `abc_confirmar_cierre_provisional_v2` no existen) | La web publicada las llama en el cierre provisional por denominaciones y al recuperar el conteo |
| `20261129150000_abc_f5_c04_liberar_terminales_auxiliares` | Función presente, **definición distinta** de la de QA | Producción tiene la versión anterior de `abc_finalizar_cierre_sesion_caja` |
| `20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo` | **Falta** (`private.abc_c04_guard_movimiento_post_conteo`) | Sin congelación de movimientos tras el conteo provisional |
| `20261130180000_abc_f5_s_c04_terminal_authority` | Funciones presentes, **definición distinta** de la de QA | Sin la autoridad del terminal al finalizar o reabrir |
| `20261108170000_a02_cerrar_y_sellar_venta_fiscal` | **Falta** (ver §3) | Las ventas fiscales no se sellan al cerrar la cuenta |
| 25 más (C07-D del 27/10, A-10 de cocina, `n02_*_parity`, `a04_server_employee_session`, `issue190_*`) | Sin verificar por objeto | Fuera del alcance del TPV de esta fase; varias pueden estar aplicadas con otro nombre (por ejemplo `abc_f7_c07d_production_infrastructure_verified` o `n02_reconcile_deployed_db_functions`) |

Las tres migraciones de cargos (#242) están aplicadas en producción con otras marcas de tiempo (`20261201223955`, `20261201224449` y `20261201224502`), y su definición es idéntica a la de QA.

## 5. Segundo factor (informe 02)

- Producción tiene **1 empresa activa**, con **1 Propietario activo** y **0 factores verificados**.
- `private.mfa_politica` no tiene **ninguna fila**: hoy **no se exige segundo factor a nadie** en producción. La guarda `private.la_usuario_activo()` delega en `private.mfa_exigida_para_uid`, igual que en QA.
- **Riesgo para D3:** si se da de alta la política «Propietario exige segundo factor» antes de que ese Propietario inscriba un factor, se quedaría sin acceso. Primero hay que inscribir el factor y después dar de alta la política.

## 6. Emisión fiscal y uso real (informe 03)

- **Ninguna configuración de emisión** en `private.abc_c07d_emision_config`. El bloqueo `VENTAS_SIN_DOCUMENTO` no rige y no se emiten documentos.
- `abc_preparar_ticket_fiscal_qa` no existe en producción, que es lo correcto. Tampoco existe ninguna función de QA (`abc_qa_*`, vale regalo, ticket por correo, simuladores) ni `abc_qa_a2_resolver_tarjeta`.
- Uso: 0 ventas cobradas y 0 sesiones de caja en los últimos 30 días; la última actividad es del 30/10/2026. Hay 8 cuentas CERRADAS, 8 checkouts COMPLETADO, 1 sesión CERRADA_FINAL, 0 cuentas abiertas, 1 local activo y 2 membresías activas.

## 7. QA hoy (cifras actuales; sustituyen a las de noviembre)

| Dato | Valor el 12/12/2026 |
|---|---|
| Cuentas abiertas QA-A1 / QA-A2 | **82** / **2** |
| Sesión de caja no cerrada | QA-A1 `42a7063b…` en `CIERRE_PROVISIONAL` (no se toca) |
| Ventas cobradas sin documento en QA-A1 | 17 |
| Efectos pendientes en QA-A1 | 11 `KITCHEN_COMANDA` y 6 `KITCHEN_COMANDA_CANCELACION` |
| Efectos pendientes en QA-A2 | 0 |
| `QA-EMP-A`, `QA-A1` y `QA-A2` | **Activos**: los documentos de noviembre dicen que se dejaron en `activo = false`; hoy están activos |
| Cuentas de prueba `qa-aud-*` con membresía activa | 0 |

## 8. Lo que cambia en la matriz

1. **Nueva fila «requiere corrección», la más urgente:** la web de producción (`fe58d221`) llama a cuatro funciones que la base de producción no tiene (configuración de sala y cierre por denominaciones). Hoy apenas tiene impacto, porque no hay actividad desde el 30/10, pero la configuración de sala y el cierre provisional por denominaciones fallarían en producción.
2. **Nueva fila «requiere corrección»:** A-02 (sellado de la venta fiscal) no está en producción.
3. **H-17 / D3 pasa a ser la primera decisión de producción:** no hay política de segundo factor y el Propietario no tiene factor inscrito.
4. **H-38b / D6:** en producción no hay emisión configurada; el bloqueo y el botón no actúan hasta que se configure.
5. Las filas H-04, H-18, H-38, H-21, H-48, H-49, H-50, H-28 y H-35 quedan comprobadas también en producción a nivel de definición (no de uso).

## 9. Siguiente paso recomendado

Decidir cómo alinear la base de producción con la web publicada, siempre con autorización específica:

- **(a)** Aplicar a producción, una a una y verificando cada una, las migraciones F5 que faltan (`20261129130000`, `140000`, `150000`, `160000` y `20261130180000`), y estudiar aparte A-02. Antes hay que leer en producción la definición viva de cada función que parchean (informe 05) y ensayarlas en una copia con el esquema de producción.
- **(b)** O dejar la base como está y volver a publicar en Netlify el despliegue anterior a la promoción F5. Esto revertiría también la navegación de #243.

Recomendación: **(a)**, con el ensayo previo en una copia. Ninguna de las dos se ejecuta sin tu orden.
