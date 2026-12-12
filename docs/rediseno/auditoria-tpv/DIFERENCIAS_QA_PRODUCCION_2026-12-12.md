# Diferencias entre QA y producción · 12/12/2026

Comparación **solo de lectura** de las dos bases. QA es `qjqorixtkilwsndqayyx` y producción es `flqercbgpgmmfaakrwkc`. La foto se tomó el 12/12/2026 a las 15:50 UTC, después de aplicar F1-06 en QA. En producción no se ha cambiado nada.

## Resumen

| Qué | QA | Producción | Iguales | Distintas | Solo en QA | Solo en producción |
|---|---|---|---|---|---|---|
| Funciones (`public` y `private`) | 538 | 480 | 437 | **37** | **64** | **6** |
| Tablas (`public` y `private`) | 157 | 147 | 146 | (no comparadas columna a columna) | **11** | **1** |
| Migraciones registradas | 305 | 211 | | | | |

Una función cuenta como «igual» cuando su definición coincide **sin tener en cuenta comentarios ni espacios**. Sin esa limpieza salían 147 distintas; 110 de ellas solo tienen distinto un comentario o los espacios.

Los historiales de migraciones no se pueden comparar uno a uno. Cada base registra las migraciones con la hora en que se aplicaron, no con el nombre del archivo del repositorio. Por eso se compara lo que hay de verdad en la base, no el historial.

## 1. Lo que debe seguir siendo distinto

Herramientas de prueba que **solo deben existir en QA**: el simulador de tarjeta se instaló únicamente en QA y no está en las migraciones de producción.

`abc_qa_a2_resolver_tarjeta`, `abc_qa_confirmar_pago_simulado`, `abc_qa_rechazar_pago_simulado`, `abc_qa_cancelar_pago_cierre`, `abc_qa_compensar_efecto_cierre`, `abc_qa_listar_pendientes_cierre`, `private.abc_qa_c04_propietario`, `abc_preparar_ticket_fiscal_qa`, `abc_preparar_bizum_qa`, `qa_ping`, `private.obtener_contexto_operativo_p1_qa_anterior`, `abc_simular_impresion_ticket`, `abc_simular_apertura_cajon`.

Las tablas `public.pm29_res` (QA) y `private.pm27_prod_recovery_20260914` (producción) parecen restos de trabajos puntuales. Hay que mirarlas antes de decidir nada.

## 2. Solo en QA: funciones nuevas que producción todavía no tiene (51)

- **TPV y caja (F5, ensayado):**
  - `abc_confirmar_cierre_provisional_v2`, `abc_obtener_conteo_cierre`, `private.abc_c04_guard_movimiento_post_conteo`, `private.abc_puede_leer_caja`;
  - ruta de cocina (a10c): `private.abc_a10_producto_requiere_preparacion`, `private.abc_a10_validar_rutas_envio`, `private.abc_a10_requiere_preparacion`.
- **Sala:** `abc_config_listar_plano_sala`, `abc_config_crear_zona`, `abc_config_actualizar_zona`, `abc_config_crear_mesa`, `abc_config_actualizar_mesa`.
- **Opciones de producto y tarifas:** `abc_guardar_grupo_opciones`, `abc_guardar_opcion`, `abc_vincular_grupo_producto`, `private.abc_tarifa_horario_vigente`.
- **Vales regalo:** `abc_emitir_vale_regalo`, `abc_consultar_vale_regalo`, `abc_confirmar_pago_vale_regalo` (tabla `abc_vales_regalo`).
- **Proveedor de pagos y liquidaciones (B07/B09/B10):**
  - `abc_b07_procesar_evento`, `abc_b07_obtener_configuracion`, `private.abc_b07_payload_sin_tarjeta`;
  - `abc_b09_importar_liquidacion`, `abc_b09_vincular_linea`, `abc_b09_resolver_disputa`, `private.abc_b09_*` (3), `private.abc_b10_payload_sin_datos_tarjeta`;
  - tablas `abc_b07_*` y `abc_b09_*`.
- **Ticket por correo y QR fiscal:** `abc_datos_ticket_correo`, `abc_registrar_ticket_correo_enviado` (tabla `abc_fiscal_qr_documentos`).
- **Tipo de negocio:** `abc_obtener_tipo_negocio`, `abc_guardar_tipo_negocio`.
- **Empleados y cuentas (PM-11):**
  - `pm11_vincular_cuenta_empleado`, `pm11_desvincular_cuenta_empleado`, `pm11_anonimizar_empleado`;
  - `pm11_crear_prefiltro_candidato`, `pm11_eliminar_prefiltro_candidato`;
  - `pm11_previsualizar_migracion_empleados_legacy`, `pm11_migrar_empleados_legacy`;
  - `private.pm11_*` (7), `registrar_auditoria` (9 argumentos).
- **Inventario (PM-12) y otros:** `pm12_cerrar_conteo`, `pm12_listar_cierres` (tabla `pm12_conteo_cierres`), `pm05_scope_almacen_kv`.

## 3. Solo en producción (6)

`anular_venta_tpv(text,text)`, `descontar_stock(text,numeric,text,jsonb)`, `descontar_stock_carrito(jsonb,text)`, `registrar_auditoria(text,text,text)`, `registrar_auditoria(text,text,text,text,text,text)`, `private.abc_a10_reencolar_bloqueadas(text,text,text,uuid)`.

Las cinco primeras parecen funciones antiguas que QA ya retiró. `abc_a10_reencolar_bloqueadas` es de cocina y hay que mirarla.

## 4. Distintas de verdad (37)

**TPV y caja.** La mayoría son correcciones de la auditoría que QA ya tiene y producción no (F5, ensayado en `ENSAYO_MIGRACIONES_F5_2026-12-12.md`):

`abc_cerrar_cuenta_pagada`, `abc_confirmar_cierre_provisional`, `abc_ensayar_cierre_sesion_caja`, `abc_finalizar_cierre_sesion_caja`, `abc_reabrir_cierre_provisional`, `abc_iniciar_cobro`, `abc_enviar_pedido`, `abc_completar_venta_rapida`, `private.abc_a10_procesar_transiciones_linea`, `abc_asignar_producto_estacion`, `abc_c07d_estado_cuenta`, `abc_catalogo_guardar_productos`, `private.abc_calcular_linea_tpv`, `private.abc_c05_guard_documento`.

**Base de la aplicación.** Stock, encargos, facturas, auditoría, permisos e instalación:

- **Stock y ventas:** `registrar_venta_stock`, `registrar_venta_stock_carrito`, `registrar_entrada_stock`, `revertir_venta_stock`, `trasladar_stock_interno`, `trasladar_stock_entre_locales`, `registrar_devolucion_venta_pm09`.
- **Encargos:** `registrar_encargo`, `registrar_pago_encargo`, `revertir_pago_encargo`.
- **Auditoría:** `registrar_auditoria` (8 argumentos).
- **Instalación y ajustes:** `obtener_estado_instalacion`, `rls_auto_enable`.
- **Funciones internas:**
  - `private.g1_claim_operation_id`;
  - `private.la_rol`, `private.la_tiene_empresa`, `private.la_tiene_local`;
  - `private.pm06_total_factura`, `private.pm07_validar_cantidad`, `private.pm14_total_encargo`;
  - `private.pm08_bloquear_operation_id`, `private.pm08_validar_dinero`, `private.pm08_validar_operation_id`.

**No está claro cuál de las dos es la buena en la base.** Producción tuvo una recuperación en septiembre (`pm27_prod_recovery_20260914`) que QA quizá no tiene. Antes de tocar cualquiera de estas hay que comparar el texto y decidir, función por función, qué versión se queda.

## 5. Qué hace falta para igualarlas

Casi todo lo que falta **va de QA a producción**, y eso es **publicar en producción**. Las reglas del proyecto lo prohíben sin autorización específica. Además no se pueden usar `db push`, `migration repair` ni reaplicaciones automáticas.

Plan propuesto:

1. Ensayar en una copia el paso de cada bloque, como se hizo con F5.
2. Aplicar en producción bloque a bloque, con autorización para cada bloque.
3. Mirar a mano las 23 funciones «base» y las 6 que solo están en producción, para que no se pierda ningún arreglo hecho directamente en producción.

**Actualización 2026-12-12:** los pasos 1 y 3 están hechos. El ensayo completo, los 7 bloques y las decisiones están en [`igualar-qa-prod/LEEME_ENSAYO_IGUALAR_QA_PRODUCCION_2026-12-12.md`](igualar-qa-prod/LEEME_ENSAYO_IGUALAR_QA_PRODUCCION_2026-12-12.md). No se ha aplicado nada todavía.
