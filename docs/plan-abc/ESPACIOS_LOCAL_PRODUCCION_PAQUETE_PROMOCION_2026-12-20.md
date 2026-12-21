# Espacios por local — paquete de promoción controlada

Estado: **paquete productivo extraído y ensayado en una copia de producción (21/12/2026); no autorizado para producción**.

Este documento convierte la clasificación de las migraciones del PR #260 en
un orden de promoción verificable. No se debe ejecutar `supabase db push`, una
fusión ni un despliegue de producción basándose solo en este documento.

## Puerta crítica: separación ejecutable

**Actualización 21/12/2026 — cerrada a falta de revisión y autorización.** Existe la
ruta productiva separada en `supabase/production-migrations/espacios-locales/`
(tramos T01–T03, rollback R01–R03, preparación P01), con contrato CI, historial con
`production_replacement` y ensayo completo de instalación, rollback y reinstalación
sobre una copia fiel de producción. Detalle y resultados:
[paquete y ensayo](ESPACIOS_LOCAL_PRODUCCION_PAQUETE_ENSAYO_2026-12-21.md). Los
originales se mantienen como historial de QA, igual que en C07-D (ver ese documento).

Texto original de la puerta (17–20/12):

La tabla de clasificación S/C/O/P es documentación y no cambia la selección que
haría un `supabase db push`: las migraciones siguen físicamente bajo
`supabase/migrations`. Varias llevan cabecera `QA primero` o `No aplicar a
ningún entorno hasta completar la revisión`, y QA ya las tiene registradas con
versiones históricas distintas a sus nombres del repositorio.

Por tanto, el PR no se considera todavía listo para producción. Antes de
fusionarlo hay que preparar una ruta productiva ejecutable y separada:

1. archivar los 19 originales como histórico QA sin cambiar su contenido ni su
   huella;
2. extraer las definiciones finales a migraciones productivas nuevas, en un
   orden que respete sus dependencias;
3. crear una barrera CI/ejecutor que solo acepte ese paquete, valide el proyecto
   destino y aborte ante archivos inesperados;
4. relacionar cada archivo original con su versión aplicada en QA y con la
   migración productiva que lo sustituye, sin usar `migration repair` para
   fingir que el esquema está instalado;
5. ensayar instalación y recuperación desde una base representativa antes de
   considerar la fusión.

Mover archivos sin resolver el historial de Supabase tampoco cerraría esta
puerta. Hasta que exista esa ruta, la clasificación sirve como inventario y
criterio de revisión, pero no como autorización ni paquete de despliegue.

La primera tabla de correspondencia se ha registrado en
`ESPACIOS_LOCAL_HISTORIAL_CONCILIACION_2026-12-20.json`. Contiene las 23
huellas SHA-256 del repositorio y las versiones realmente registradas en QA
(`qjqorixtkilwsndqayyx`). Las sustituciones productivas siguen sin asignarse a
propósito: ese campo solo se rellenará después de extraer y probar el paquete
final, no para dar por conciliado el historial de forma anticipada.

## Regla de separación

El PR contiene migraciones necesarias para construir y probar la funcionalidad
en QA, pero no todas son una orden de aplicación directa en producción. La
promoción se trata como cuatro paquetes con puertas independientes:

| Paquete | Contenido | Se puede ejecutar en producción ahora |
|---|---|---|
| S — estructura | `20261217065626_espacios_locales_estructura`, `20261217180000_espacios_locales_admin_hardening`, `20261217230000_espacios_locales_stock_nucleo` | No; requiere revisión de nombres, RLS, grants y colisiones con el esquema productivo. |
| C — compatibilidad | `20261218130000_espacios_locales_cubeta_compatibilidad`, `20261218200000_espacios_locales_pm12_legacy_guard`, `20261218201000_espacios_locales_pm12_inventario_hardening`, `20261218220000_espacios_locales_cierres_diagnostico`, `20261221100000_espacios_locales_produccion_compatibilidad`, `20261221110000_espacios_locales_eliminar_planta_segura`, `20261221120000_espacios_locales_eliminar_planta_auth_guard` | Solo después de que S esté instalada y el preflight confirme las firmas que reemplaza. |
| O — operación | `20261218100000_espacios_locales_writer_adapters`, `20261218150000_espacios_locales_traspaso_proyeccion`, `20261218170000_espacios_locales_inventario_pm12`, `20261218180000_espacios_locales_cancelacion_pm12`, `20261218210000_espacios_locales_ventas_reversos`, `20261218230000_espacios_locales_pm12_documento_hardening`, `20261218240000_espacios_locales_pm12_documento_coordination`, `20261218250000_espacios_locales_pm12_p0_incremental`, `20261221130000_espacios_locales_revertir_venta_refuerzo_b3`, `20261221140000_espacios_locales_venta_espacial_saldo_sin_id`, `20261221150000_espacios_locales_pm12_cierre_hora_utc`, `20261221160000_espacios_locales_traspaso_resultado_confirmado` | No; necesita regresión autenticada del legado, ventas, reversos, inventario y cierres. |
| P — permisos | `20261218260000_espacios_locales_pm12_permisos_cargos` | No; se aplica por separado y solo tras comparar el catálogo real de cargos/permisos de producción. |

La compatibilidad `20261221100000` es una migración correctiva hacia delante.
No activa ningún local, no crea saldos ni elimina movimientos. Aun así, no se
puede ejecutar antes de S porque su preflight exige las tablas espaciales.

## Orden de la ventana futura

**Corrección 21/12/2026:** el orden ejecutable es el de los tramos `T01 → T02 → T03`
(cronológico, el mismo de QA). Aplicar P al final, como sugería el orden S→C→O→P de
abajo, revertiría las correcciones `20261221150000`/`160000`. Los pasos de verificación
siguen valiendo, ahora después de cada tramo.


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
- Clasificación de las 23 migraciones: [fase 1](ESPACIOS_LOCAL_PRODUCCION_FASE1_CLASIFICACION_2026-12-20.md).
- Compatibilidad instalada y verificada solo en QA: [fase 2](ESPACIOS_LOCAL_PRODUCCION_FASE2_COMPATIBILIDAD_QA_2026-12-20.md).
- Rollback y recuperación: [procedimiento](ESPACIOS_LOCAL_PRODUCCION_ROLLBACK_2026-12-20.md).
- Prueba autenticada con QA-A2 en ACTIVO y sus cuatro correcciones: [prueba](ESPACIOS_LOCAL_QA_ACTIVO_PRUEBA_AUTENTICADA_2026-12-21.md).
- Revisión de producción solo lectura y estado de la promoción: [revisión](ESPACIOS_LOCAL_PRODUCCION_REVISION_SOLO_LECTURA_2026-12-21.md).
- QA-A2 quedó PREPARADO, con planta/espacio de ensayo desactivados, 0
  movimientos de ensayo y QA-A1 sin filas nuevas.
- Paquete productivo separado y ensayo en copia de producción: [paquete y ensayo](ESPACIOS_LOCAL_PRODUCCION_PAQUETE_ENSAYO_2026-12-21.md).
- Producción no ha recibido migraciones ni escrituras de este objetivo.

## Estado de preparación

El PR está técnicamente preparado para revisión y para generar la ventana de
promoción, pero **no se declara todavía listo para aplicar a producción**: la
separación es ahora explícita y verificable, pero faltan la revisión final de
las definiciones productivas que reemplazan O/P y la autorización de la
ventana. Esta distinción evita que un merge se interprete como una aplicación
automática de las migraciones.
