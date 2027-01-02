# Prueba local de base de datos de CUADRA PRO

La fixture `la-suite-baseline-relevante.sql` representa, sin filas ni secretos, los objetos existentes de La Suite que las migraciones CUADRA PRO consultan directamente: empresas, locales, empleados, perfiles, membresías y las comprobaciones PM11/MFA usadas para autorizar. Se contrastó con el esquema alojado mediante introspección de solo lectura el 30/12/2026.

Esta prueba no aplica las 90 migraciones del repositorio ni reconstruye todo La Suite. La historia de creación del esquema base no está en este checkout. La fixture sirve para probar cambios CUADRA PRO en PostgreSQL con la forma actual de sus dependencias y no debe copiarse a QA o producción.

## Orden de ejecución

1. Crear una base vacía, desechable y dentro de un Supabase local que ya tenga el esquema `auth` y los roles `anon` y `authenticated`.
2. Ejecutar `la-suite-baseline-relevante.sql`.
3. Aplicar, en orden por nombre, los cinco archivos `supabase/migrations/20261230*.sql`.
4. Ejecutar `assertions.sql`.
5. Añadir recorridos con usuarios sintéticos para lectura/escritura autorizada, local ajeno, usuario inactivo, MFA, revisiones concurrentes y persistencia.

No se deben ejecutar estos archivos contra la base alojada. En la verificación registrada, el proyecto local con Supabase Auth/PostgREST reales se probó aparte con una fixture mínima; la base de esquema relevante usó `auth.uid()`/`auth.jwt()` locales para verificar los helpers exactos y las RPC bajo el rol `authenticated`.

