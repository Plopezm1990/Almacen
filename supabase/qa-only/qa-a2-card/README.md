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
- Exige `private.la_usuario_activo() IS TRUE`, también en reintentos: perfil y
  empleado activos y política MFA vigente.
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

## Barrera conservadora de efectos y concurrencia

Solo usar en una ventana QA con trabajadores de pago detenidos y sin solicitudes
externas en vuelo. No hay garantía demostrada de ausencia de deadlocks ni se ha
modificado el protocolo compartido.

El trabajador de `20260924003000_abc_f2_m04c_outbox_persistente.sql` reclama con
`FOR UPDATE SKIP LOCKED`, incrementa `attempt_count` y registra `last_attempt_at`.
La RPC exige el efecto existente `pago-intento:<UUID>`, de tipo `PROVIDER_COBRO`,
empresa/local y comando inicial coincidentes. Lo toma con `FOR UPDATE NOWAIT` y
mantiene el bloqueo hasta el fin de la transacción: un reclamador que respete ese
protocolo no puede tomarlo durante la simulación. Si falta, falla cerrado.

Solo admite PENDIENTE nunca reclamado: contador cero, sin fecha de intento ni
marcas de lock, lease o trabajador. Rechaza EN_PROCESO incluso con lease caducado,
ERROR, ABANDONADO y PENDIENTE previamente reclamado. Un replay admite COMPLETADO
únicamente con el intento ya resuelto por este simulador y sin reclamaciones.
No borrar ni reiniciar esas marcas para superar la barrera: un timeout externo
no demuestra que el proveedor no recibió la petición.

Orden canónico: operación -> intento -> pago -> cuenta/ventas -> efecto.
Anticipar el bloqueo del efecto invierte ese orden; NOWAIT solo evita esperar al
adquirirlo, no elimina ciclos posteriores. Se limita `lock_timeout` a 250 ms durante
la resolución y auditoría y se restaura al terminar. Conflictos, timeouts y deadlocks
abortan y revierten toda la llamada; no se capturan para continuar ni se reintentan
automáticamente. Es una barrera conservadora, no un protocolo general para convivir
con trabajadores activos. Tampoco cancela una llamada externa ya enviada.

## Despliegue manual QA (no ejecutado)

1. Abrir **el proyecto `qjqorixtkilwsndqayyx`** en el panel Supabase y verificar el
   identificador visible. No usar `supabase db push`, ni copiar a `migrations`.
   Abortar si no puede verificarse exactamente ese destino; el SQL no identifica
   el servidor. No ejecutar mediante una conexión implícita de la CLI. Detener los
   trabajadores de pago y comprobar que no quedan solicitudes externas en vuelo.
   No limpiar leases ni contadores para forzar el ensayo.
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
   select to_regprocedure('private.la_usuario_activo()');
   select estado, attempt_count, last_attempt_at, locked_at, lease_until,
          worker_ref is not null as tiene_worker
   from public.efectos_pendientes
   where empresa_id='QA-EMP-A' and local_id='QA-A2' and tipo='PROVIDER_COBRO';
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
Los controles de usuario y MFA se cargan de la migración
`20261115120000_mfa_politica_opcional.sql`. Se prueban perfil/empleado inactivo,
MFA aal1/aal2, estados y marcas del efecto, replay, restauración de lock_timeout
y rollback de pago/efecto ante fallo tardío de auditoría.
Los helpers de reservas/aplicación y finalización del efecto son dobles de prueba: comprueba que se delega
correctamente; no demuestra la integridad del esquema vivo ni concurrencia entre
conexiones PostgreSQL. Esas comprobaciones requieren el ensayo QA del paso 5.

Las pruebas son manuales y propias de este paquete; no se ha modificado el inventario
de CI ni se afirma que se ejecuten automáticamente en PR #244.

Resultado local verificado el 11/12/2026: **65/65 PASS**.
No se han probado NOWAIT/SKIP LOCKED entre conexiones ni deadlocks en PostgreSQL
real; PGlite no demuestra esas propiedades de concurrencia. No se ha aplicado el SQL ni ejecutado un pago remoto.

Referencias revisadas: las funciones QA-A1 versionadas en `supabase/qa-only/funciones/`,
la migración `20260927203000_abc_f3_a08_2_payment_interlock.sql`,
[funciones y privilegios Supabase](https://supabase.com/docs/guides/database/functions)
y [changelog](https://supabase.com/changelog.md).

## Reembolso con tarjeta simulado (H-27b, 13/12/2026)

`reembolso-instalar.sql` crea `public.abc_qa_a2_resolver_reembolso`. Para quitarla está `reembolso-desinstalar.sql`. Ya está instalada en QA desde el 13/12/2026.

**Qué hace:**
- Hace de proveedor para un reembolso con tarjeta **aprobado y pendiente** de QA-A2.
- Llama al resolvedor canónico `abc_resolver_reembolso`, que completa el efecto `PROVIDER_REEMBOLSO`.

**Llamada:**

```js
await supabase.rpc('abc_qa_a2_resolver_reembolso', {
  p_empresa_id: 'QA-EMP-A', p_local_id: 'QA-A2', p_reembolso_id: reembolso.id,
  p_importe: 0.99, p_resultado: 'CONFIRMADO', p_motivo: null   // o 'RECHAZADO' con motivo
});
```

**Barreras:**
- Las mismas que la de cobro: JWT de QA, QA-EMP-A / QA-A2, Propietario activo, EUR, máximo 5,00 € e importe exacto.
- Además:
  - solo reembolsos de cobros que hizo **este** simulador (intento CONFIRMADO de `QA_A2_SIMULADO_TARJETA`);
  - el reembolso debe estar aprobado;
  - el efecto no puede haberlo tocado ningún trabajador.
- Repetir con el mismo resultado no duplica nada.

**Prueba local:**
`A09_PGLITE_PACKAGE_ROOT=tests/f3/a09/node_modules/@electric-sql/pglite node supabase/qa-only/qa-a2-card/tests/reembolso-contract.mjs`
