# F5 · Preparación de promoción a `release` — 2026-12-01

## Estado

Esta rama prepara un PR nuevo contra `release`. No se ha fusionado, desplegado ni
modificado Supabase de producción. La rama remota reservada para el PR es
`promocion/f5-c04-release-20261201`.

- Base de producción: `release` en `b92732efcd42fe85e9605a32a0be94ce55beaaf5`.
- Rama local de trabajo: `promotion/f5-c04-release-20261201-safe`.
- QA de referencia: `rediseno/f0-base-qa` y sus fusiones de #228 y #239.
- La rama curada se construyó desde `release` y selecciona únicamente los cambios
  de operación de salas, arqueo, cierre C04, conciliación y terminales que tienen
  contratos revisables.

## Decisión sobre cargos y permisos

Las tres migraciones nuevas de cargos quedan fuera de esta promoción y se llevarán
en un PR independiente posterior:

1. `20261129100000_abc_f6_cargos_propietario_permisos_libres.sql`.
2. `20261129110000_abc_f6_cargos_nombres_navegacion_excepciones.sql`.
3. `20261129120000_abc_f6_cargos_estado_eliminacion.sql`.

También quedan fuera los contratos PM13 p24/p25 y la implementación QA que depende
de `pm13_listar_pantallas_efectivas` o de las nuevas RPC de ciclo de vida. Las
migraciones PM13 históricas que ya formaban parte de `release` no se eliminan ni se
modifican: esta decisión solo evita promocionar cambios nuevos de cargos.

## Migraciones incluidas y orden

Las migraciones siguientes son aditivas, se ejecutan después de sus preflight y
deben conservar este orden:

1. `20261129130000_abc_f6_sala_configuracion_sin_sesion.sql` — permite preparar
   salas y mesas antes de abrir la primera caja.
2. `20261129140000_abc_f5_c04_denominaciones_arqueo.sql` — persiste el desglose
   autoritativo de billetes y monedas del arqueo.
3. `20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql` — libera todos
   los terminales vinculados al cerrar una sesión.
4. `20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql` — congela
   movimientos posteriores a un conteo provisional hasta reabrir y repetirlo.
5. `20261130180000_abc_f5_s_c04_terminal_authority.sql` — exige que el terminal
   que finaliza o reabre siga vinculado a la sesión.

La migración `20261130190000_abc_f5_c04_final_hardening.sql` queda excluida. Astra
detectó que crea `private.abc_puede_leer_caja`, modifica cinco políticas RLS y
retira EXECUTE a `authenticated` sin volver a concederlo de forma completa. No se
promoverá hasta corregir sus grants y añadir pruebas RLS ejecutadas como
`authenticated`.

## QA-only, Supabase y seguridad de despliegue

- No se incluye ninguna concesión temporal de Supabase QA.
- No se consulta ni modifica Supabase de producción durante esta preparación.
- No se incluye el cambio de reconocimiento de ramas de despliegue QA ni se amplía
  la CSP de producción.
- Las comprobaciones que acceden a una base real se ejecutan únicamente sobre
  PostgreSQL efímero o QA autorizado; nunca sobre producción.
- Los encabezados de las cinco migraciones incluidas describen ahora que son
  candidatos revisados para `release`; no quedan instrucciones contradictorias de
  «no aplicar a producción» en el SQL promovido.

## Verificaciones ejecutadas

- Paridad de fuentes: `python -I source-recovery/recuperar_candidato.py --check` —
  `SOURCE_RECOVERY_CHECK=PASS`.
- Inventario CI: `total_inventory=430`, `active_contract=413`; el validador del
  manifiesto pasa.
- Preflight estático F7: pasa con 70 migraciones, 156 objetos, 13 huellas, 83
  funciones reemplazadas y 28 tablas.
- Contratos C01/C02/C03/C04, PM08, CSP y reset de preview: pasan.
- Auditoría funcional/responsive: C03 `24/24`, H38/H24 `67/67` y H61 de
  impresión `PASS`; se cubren móvil, tablet y escritorio mediante runtime y
  contratos estáticos existentes.
- Revisión de seguridad: la producción no entra en modo QA, las peticiones al
  Supabase productivo quedan bloqueadas desde Preview, no hay cambios de CSP ni
  de reconocimiento de hosts de despliegue, y las migraciones de cargos están
  ausentes de la diferencia contra `release`.
- PostgreSQL efímero: pendiente de ejecutar en CI. El cliente `pg` está instalado,
  pero en este entorno no hay servidor en `127.0.0.1:5432` y Docker no está
  disponible. No se sustituye esta prueba por una falsa aprobación.

El PR se dejará abierto, con CI verde y listo para revisión; no se fusionará
automáticamente. La verificación PostgreSQL y el estado verde de todos los jobs
son condición previa para declarar completados los ocho puntos.
