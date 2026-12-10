# Simulador de tarjeta exclusivo QA-A2

Paquete independiente del PR #244, basado en `origin/release` (`12f8fac5`).
Solo contiene archivos nuevos. No modifica funciones A1, cliente, manifiestos,
documentos existentes ni migraciones. No se ha ejecutado en ningún servidor.

## Contrato del cliente

RPC nueva: `public.abc_qa_a2_resolver_tarjeta`.

```js
const { data, error } = await supabase.rpc('abc_qa_a2_resolver_tarjeta', {
  p_empresa_id: 'QA-EMP-A',
  p_local_id: 'QA-A2',
  p_intento_id: intento.id,
  p_importe: 0.99,
  p_resultado: 'CONFIRMADO',
  p_motivo: null
});
```

Para rechazo: `p_resultado: 'RECHAZADO'`, `p_motivo: 'Ensayo de tarjeta rechazada'`.
Importe debe ser el importe exacto del intento y del pago también en el rechazo.
No admite cancelación, autorización parcial, Bizum, efectivo ni resultado desconocido.
Para repetir un rechazo se envía el mismo motivo exacto. Cambiarlo produce conflicto
de operación. Después de un rechazo, un nuevo cobro usa un nuevo intento canónico.

El cliente debe haber creado checkout, pago TARJETA e intento PENDIENTE mediante
las rutas existentes. Esta RPC no crea ventas, sesiones ni reservas. Una aprobación
devuelve el resultado real del resolvedor más `qa_simulado`, `resultado`,
`provider_code` y `provider_reference`. No inventa `checkout_estado=COMPLETADO`:
un pago parcial de un checkout puede dejarlo pendiente. La aplicación debe recargar
el checkout después de resolver. El límite es **por intento**, no por checkout ni
por usuario/día; no usar fraccionamiento para eludir el presupuesto del ensayo.

## Barreras y resolución

- JWT autenticado cuyo emisor exacto es
  `https://qjqorixtkilwsndqayyx.supabase.co/auth/v1`; rechazo cerrado si falta o difiere.
  PostgREST valida la firma. Un usuario con control SQL privilegiado puede falsear
  claims de sesión: esta comprobación no protege frente al administrador de la BD.
- Empresa `QA-EMP-A`, local activo `QA-A2`, membresía activa `Propietario` con ese
  local o todos los locales. No usa roles técnicos heredados ni `user_metadata`.
- Intento, pago, checkout y operación inicial pertenecen a la misma empresa/local.
- Medio solo TARJETA. EUR en intento, moneda de pago, moneda de venta y checkout.
- Importe finito, positivo, exacto, con máximo dos decimales y máximo 5,00 €.
- No se apropia de intentos de otro proveedor ni de estados inciertos/autorizados.
- `abc_resolver_intento` aplica/libera reservas, registra resolución, actualiza el
  checkout y completa el efecto canónico de pago. No hay UPDATE directo de pagos.
- Confirmación simula autorización/captura/liquidación por el mismo importe.
  No se llama a un banco ni se mueve dinero real. No emite documentos fiscales,
  procesa cocina, cierra cuentas ni cierra sesiones de caja.
- Operación y referencia deterministas por intento, bloqueo advisory transaccional
  entre llamadas del simulador, más bloqueos propios del resolvedor. Misma petición
  devuelve resultado canónico sin duplicar aplicación ni auditoría; resultado o motivo
  diferente no reescribe lo anterior.
- Evento adicional `QA_A2_TARJETA_SIMULADA` con actor original, terminal, día operativo,
  importe, moneda, intención, pago, checkout y motivo. No almacena PAN/CVV ni secretos.
  Si resolución o auditoría falla, toda la llamada revierte.
- Función SECURITY DEFINER necesaria para invocar el resolvedor restringido,
  `search_path=''`, objetos cualificados, EXECUTE solo a `authenticated`;
  revocado de PUBLIC, anon y service_role.

## Despliegue manual QA (no ejecutado)

1. Abrir **el proyecto `qjqorixtkilwsndqayyx`** en el panel Supabase y verificar el
   identificador visible. No usar `supabase db push`, ni copiar a `migrations`.
   Confirmar que el cliente autenticado usa ese proyecto; con otro issuer fallará.
2. Leer el esquema vivo y comparar con las dependencias del archivo. Guardar evidencia
   de la definición A1 antes y después; la instalación no debe cambiarla:

   ```sql
   select md5(pg_get_functiondef(
     'public.abc_qa_confirmar_pago_simulado(text,text,uuid,numeric)'::regprocedure
   )) as hash_simulador_a1;
   select to_regprocedure('public.abc_resolver_intento(text,text,text,uuid,text,text,text,numeric,numeric,numeric,jsonb)');
   select id, empresa_id, activo from public.locales
     where empresa_id='QA-EMP-A' and id='QA-A2';
   select to_regprocedure('public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)');
   ```

3. Ejecutar `instalar.sql` completo en SQL Editor de **QA verificado** como administrador.
   Es transaccional y usa CREATE, no CREATE OR REPLACE: si existe, falla para evitar
   sobrescribir una implementación ajena. Incluye revocaciones, grant y recarga PostgREST.
   El archivo no descubre el proyecto desde PostgreSQL: la selección del destino
   corresponde al operador; el issuer es una defensa adicional en cada llamada RPC.
4. Verificar permisos y definición, y comparar hash de A1:

   ```sql
   select r, has_function_privilege(r,
     'public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)', 'EXECUTE')
   from unnest(array['anon','authenticated','service_role']) r;
   -- Esperado: false, true, false.
   select pg_get_functiondef(
     'public.abc_qa_a2_resolver_tarjeta(text,text,uuid,numeric,text,text)'::regprocedure);
   ```

5. Ensayo autenticado solo QA-A2: crear intento de 0,99 € por flujo habitual,
   confirmar, repetir idéntico, comprobar una sola aplicación económica y una sola
   auditoría. Con otro intento probar rechazo y reintento; debe liberar sus reservas.
   Probar 5,01 €, moneda ajena y QA-A1: rechazo sin eventos nuevos. Registrar UUIDs,
   resultado, importes y estado de checkout. No falsear JWT ni usar service_role
   para saltarse las pruebas de autorización. Estas pruebas remotas están pendientes.
6. Inspeccionar eventos por `operation_id='qa.a2.tarjeta.' || <UUID>` y comprobar que
   no quedan efectos de pago pendientes del intento; cocina/fiscalidad tienen su
   flujo independiente. Ejecutar los asesores de seguridad de Supabase tras instalar.

Retirada: ejecutar `desinstalar.sql` en el mismo proyecto. Quita únicamente la RPC;
no borra pagos, auditorías ni documentos, ni revierte operaciones económicas previas.

## Pruebas locales

Dependencia aislada y fijada: `@electric-sql/pglite@0.5.8`. Ejemplo PowerShell:

```powershell
npm install --prefix "$env:TEMP/qa-a2-card-tests" --no-audit --no-fund @electric-sql/pglite@0.5.8
$env:A09_PGLITE_PACKAGE_ROOT = "$env:TEMP/qa-a2-card-tests/node_modules/@electric-sql/pglite"
node supabase/qa-only/qa-a2-card/tests/contract.mjs
```

Ejecuta la función PL/pgSQL real y el cuerpo de `abc_resolver_intento` leído de la
migración vigente, con esquema mínimo y dependencias instrumentadas. Cubre éxito,
rechazo, reintentos, propietario distinto, ACL, ámbito, monedas, precisión/importes,
proveedor ajeno, estados incompatibles y rollback ante fallo canónico.
Los helpers de reservas/aplicación son dobles de prueba: comprueba que se delega
correctamente; no demuestra la integridad del esquema vivo ni concurrencia entre
conexiones PostgreSQL. Esas comprobaciones requieren el ensayo QA del paso 5.

Las pruebas son manuales y propias de este paquete; no se ha modificado el inventario
de CI ni se afirma que se ejecuten automáticamente en PR #244.

Resultado local verificado el 10/12/2026: **44/44 PASS**, Node 24.19.0,
PGlite 0.5.8. No se ha aplicado el SQL ni ejecutado un pago remoto.

Referencias revisadas: las funciones QA-A1 versionadas en `supabase/qa-only/funciones/`,
la migración `20260927203000_abc_f3_a08_2_payment_interlock.sql`,
[funciones y privilegios Supabase](https://supabase.com/docs/guides/database/functions)
y [changelog](https://supabase.com/changelog.md).
