# Espacios por local — paquete de promoción controlada

Estado: **preparado para revisión, no autorizado para producción**.

Este documento convierte la clasificación de las migraciones del PR #260 en
un orden de promoción verificable. No se debe ejecutar `supabase db push`, una
fusión ni un despliegue de producción basándose solo en este documento.

## Regla de separación

El PR contiene migraciones necesarias para construir y probar la funcionalidad
en QA, pero no todas son una orden de aplicación directa en producción. La
promoción se trata como cuatro paquetes con puertas independientes:

| Paquete | Contenido | Se puede ejecutar en producción ahora |
|---|---|---|
| S — estructura | `20261217065626_espacios_locales_estructura`, `20261217180000_espacios_locales_admin_hardening`, `20261217230000_espacios_locales_stock_nucleo` | No; requiere revisión de nombres, RLS, grants y colisiones con el esquema productivo. |
| C — compatibilidad | `20261218130000_espacios_locales_cubeta_compatibilidad`, `20261218200000_espacios_locales_pm12_legacy_guard`, `20261218201000_espacios_locales_pm12_inventario_hardening`, `20261218220000_espacios_locales_cierres_diagnostico`, `20261220100000_espacios_locales_produccion_compatibilidad`, `20261220110000_espacios_locales_eliminar_planta_segura`, `20261220120000_espacios_locales_eliminar_planta_auth_guard` | Solo después de que S esté instalada y el preflight confirme las firmas que reemplaza. |
| O — operación | `20261218100000_espacios_locales_writer_adapters`, `20261218150000_espacios_locales_traspaso_proyeccion`, `20261218170000_espacios_locales_inventario_pm12`, `20261218180000_espacios_locales_cancelacion_pm12`, `20261218210000_espacios_locales_ventas_reversos`, `20261218230000_espacios_locales_pm12_documento_hardening`, `20261218240000_espacios_locales_pm12_documento_coordination`, `20261218250000_espacios_locales_pm12_p0_incremental` | No; necesita regresión autenticada del legado, ventas, reversos, inventario y cierres. |
| P — permisos | `20261218260000_espacios_locales_pm12_permisos_cargos` | No; se aplica por separado y solo tras comparar el catálogo real de cargos/permisos de producción. |

La compatibilidad `20261220100000` es una migración correctiva hacia delante.
No activa ningún local, no crea saldos ni elimina movimientos. Aun así, no se
puede ejecutar antes de S porque su preflight exige las tablas espaciales.

## Orden de la ventana futura

1. Congelar el commit y obtener el preflight de producción en solo lectura.
2. Capturar funciones, triggers, RLS, grants, historial y conteos de la hoja
   de rollback.
3. Aplicar S en una ventana controlada, sin activar ningún local.
4. Verificar esquema, RLS, grants, funciones y datos; abortar si cambia una
   huella no prevista.
5. Aplicar C y verificar que PREPARADO, PAUSADO y el recorrido heredado siguen
   separados correctamente.
6. Aplicar O y ejecutar la batería autenticada sobre un único local de ensayo.
7. Aplicar P solo después de comprobar el catálogo real de cargos y permisos.
8. Activar un solo local únicamente con autorización independiente y ejecutar
   el postflight. QA-A1 nunca forma parte de este recorrido.

## Puertas de aborto

La promoción se detiene si ocurre cualquiera de estas condiciones:

- el preflight encuentra una migración ya aplicada con otra versión o una
  firma de función distinta de la capturada;
- hay sesiones de caja, cuentas, pedidos, ventas u operaciones abiertas en el
  local candidato;
- aparece una fila de QA, una empresa/local ajena o una activación inesperada;
- un trigger afecta a documentos heredados sin `modeloStock = ESPACIOS`;
- el recorrido heredado queda bloqueado en PREPARADO o cambia en PAUSADO sin
  el error explícito previsto;
- los contratos, el CI o la auditoría visual en 1440/1024/390 fallan;
- no existe una captura recuperable de las definiciones anteriores.

## Evidencia actual del PR

- Preflight de producción solo lectura: [SQL](ESPACIOS_LOCAL_PRODUCCION_PREFLIGHT_2026-12-20.sql).
- Clasificación de las 19 migraciones: [fase 1](ESPACIOS_LOCAL_PRODUCCION_FASE1_CLASIFICACION_2026-12-20.md).
- Compatibilidad instalada y verificada solo en QA: [fase 2](ESPACIOS_LOCAL_PRODUCCION_FASE2_COMPATIBILIDAD_QA_2026-12-20.md).
- Rollback y recuperación: [procedimiento](ESPACIOS_LOCAL_PRODUCCION_ROLLBACK_2026-12-20.md).
- QA-A2 quedó PREPARADO, con planta/espacio de ensayo desactivados, 0
  movimientos de ensayo y QA-A1 sin filas nuevas.
- Producción no ha recibido migraciones ni escrituras de este objetivo.

## Estado de preparación

El PR está técnicamente preparado para revisión y para generar la ventana de
promoción, pero **no se declara todavía listo para aplicar a producción**: la
separación es ahora explícita y verificable, pero faltan la revisión final de
las definiciones productivas que reemplazan O/P y la autorización de la
ventana. Esta distinción evita que un merge se interprete como una aplicación
automática de las migraciones.
