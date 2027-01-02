# Prueba local de base de datos de CUADRA PRO

La fixture `la-suite-baseline-relevante.sql` representa, sin filas ni secretos, los objetos existentes de La Suite que las migraciones CUADRA PRO consultan directamente: empresas, locales, empleados, perfiles, membresías y las comprobaciones PM11/MFA usadas para autorizar. Se contrastó con el esquema alojado mediante introspección de solo lectura el 30/12/2026.

Esta prueba no aplica las 90 migraciones del repositorio ni reconstruye todo La Suite. La historia de creación del esquema base no está en este checkout. La fixture sirve para probar cambios CUADRA PRO en PostgreSQL con la forma actual de sus dependencias y no debe copiarse a QA o producción.

## Ejecución automática (P0, 02/01/2027)

```bash
bash tests/cuadra-pro-db/run-postgres.sh
```

El guion crea un PostgreSQL **desechable** en un directorio temporal (socket Unix propio, sin red), aplica `preludio-local.sql` (roles `anon`/`authenticated`/`service_role`, `auth.users`, `auth.uid()` y `auth.jwt()` locales), la fixture, todas las migraciones CUADRA PRO, `assertions.sql`, `aceptacion-propuesta.sql` (51 casos secuenciales), `aceptacion-concurrente.sql` (13 casos con dos conexiones reales mediante `dblink`) y `validador-fase2.sql` (casos del validador de la fase 2). Al terminar borra el clúster. Con `PG_BIN=/usr/lib/postgresql/16/bin` se elige la versión.

Contratos registrados en el manifiesto de CI:

- `cuadra-pro-postgres-contract.mjs` (entorno `postgres`): lanza el guion y exige 101 casos en verde (incluidos los 37 de la fase 2).
- `cuadra-pro-aceptacion-pglite-contract.mjs` (entorno `pglite`, entra en la batería): los 51 casos secuenciales; la simultaneidad solo se puede probar en PostgreSQL.
- `cuadra-pro-validador-pglite-contract.mjs` (entorno `pglite`, entra en la batería): los casos del validador de la fase 2.

## Orden de ejecución manual

1. Crear una base vacía, desechable y dentro de un Supabase local que ya tenga el esquema `auth` y los roles `anon` y `authenticated`.
2. Ejecutar `la-suite-baseline-relevante.sql`.
3. Aplicar, en orden por nombre, todos los archivos `supabase/migrations/20261230*_cuadra_pro_*.sql`.
4. Ejecutar `assertions.sql`.
5. Ejecutar `aceptacion-propuesta.sql` y, con las variables `socket` y `puerto` de psql, `aceptacion-concurrente.sql`.
6. Añadir recorridos con usuarios sintéticos para lectura/escritura autorizada, local ajeno, usuario inactivo, MFA, revisiones concurrentes y persistencia.

No se deben ejecutar estos archivos contra la base alojada. En la verificación registrada, el proyecto local con Supabase Auth/PostgREST reales se probó aparte con una fixture mínima; la base de esquema relevante usó `auth.uid()`/`auth.jwt()` locales para verificar los helpers exactos y las RPC bajo el rol `authenticated`.

