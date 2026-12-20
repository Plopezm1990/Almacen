# D6 · VERI*FACTU propio: fase 4, envío automático tras cada venta (18/12/2026)

**Estado:** el código y las pruebas están terminados en la rama `claude/determined-noether-ezmebw`.

- La migración y la versión 5 de `verifactu-worker-qa` se aplicaron en QA el 18/12, con autorización.
- La prueba en el navegador funcionó: una venta del TPV llegó sola a la AEAT de pruebas en unos 1,5 segundos.
- Al terminar, el envío automático quedó **desactivado**.
- No se ha tocado producción.

Antecedentes: [fase 3, 3b y 3c](D6_VERIFACTU_PROPIO_FASE3_2026-12-17.md).

## 1. Qué resuelve

En la fase 3 había que pulsar un botón para enviar cada registro. Si el registro tardaba más de 240 segundos en enviarse, la AEAT lo aceptaba con el aviso 2004, que indica una fecha de generación antigua.

Ahora la base de datos avisa sola al trabajador en tres casos:

- en cuanto se encola un registro;
- cada minuto, si ha quedado alguno pendiente;
- cuando se activa el envío automático desde el panel.

## 2. Piezas

### Migración `20261219150000_abc_verifactu_f4_envio_automatico_qa.sql`

Se aplicó en QA como versión `20261218084822`.

**Comprobación previa:** la migración exige que existan las piezas de la fase 3 y las extensiones `pg_net`, `pg_cron` y Vault. Las funciones de estas extensiones se buscan por nombre, porque en QA `vault.create_secret` tiene 4 argumentos.

**Tabla `private.abc_verifactu_auto_qa`:** guarda un registro por empresa y entidad fiscal.

- Campos: `activo` (por defecto `false`), quién lo cambió y cuándo, y datos del último aviso (fecha, origen `VENTA`, `BARRIDO` o `ACTIVACION`, y el id de la petición).
- Tiene RLS y ningún rol puede leerla directamente.

**Secretos en Vault** (aquí solo se nombran; sus valores no están en el repositorio):

- `verifactu_qa_auto_token` lo genera la migración (64 caracteres hexadecimales) si no existe.
- `verifactu_qa_clave_publica` es la clave pública del proyecto QA, necesaria para que la puerta de Supabase deje pasar la llamada. Se guardó en QA aparte, sin pasar por el repositorio.
- Sin los dos secretos no se puede activar nada: el motivo es `SIN_CONFIGURAR`.

**Funciones privadas:**

- `private.abc_verifactu_qa_avisar` llama con `net.http_post` a `verifactu-worker-qa` en modo `AUTOMATICO` y le pasa la cabecera `x-verifactu-auto`.
  - No vuelve a avisar en menos de 10 segundos.
  - Respeta `no_antes_de` y la detención del flujo.
  - No avisa si hay un envío en curso de menos de 5 minutos.
- El disparador posterior a la inserción en `abc_verifactu_envio_estado` avisa con origen `VENTA`. Si algo falla, lo ignora: **una venta nunca se bloquea por el envío automático**.
- El barrido `private.abc_verifactu_qa_barrido()` se programa con `pg_cron` como `verifactu-qa-barrido`. Se ejecuta cada minuto y no hace nada mientras el envío automático está desactivado.

**Funciones públicas:**

- `public.abc_verifactu_qa_validar_auto(token, empresa, entidad)` solo la puede ejecutar `service_role`.
  - Devuelve `TOKEN_NO_VALIDO` o `DESACTIVADO` cuando no procede enviar.
  - Si procede, devuelve la entidad fiscal que se puede enviar.
- `public.abc_verifactu_qa_auto_estado(empresa, local)` y `public.abc_verifactu_qa_configurar_auto(empresa, local, activo)` son para el panel. Solo las puede usar el rol `authenticated`.
  - Exigen la capacidad `ABC_EMISOR_CAMBIAR`.
  - Para activar, la entidad debe tener un NIF de 9 caracteres.
  - Motivos de rechazo: `SIN_PERMISO`, `SIN_ENTIDAD_FISCAL`, `NIF_NO_VALIDO` y `SIN_CONFIGURAR`.

### Función `verifactu-worker-qa` (versión 5)

- Sigue con `verify_jwt` activado y con la barrera de QA en primer lugar.
- Tiene dos modos:
  - `AEAT_PRUEBAS`: el botón del panel. Se comprueban la sesión del usuario y su permiso.
  - `AUTOMATICO`: el aviso de la base de datos. Exige el token y un id de entidad con formato UUID, y lo valida con `abc_verifactu_qa_validar_auto`. Si no es válido, responde 403 «Aviso automático no autorizado.».
- En los dos modos, la entidad que se envía es la que devuelve el servidor, nunca la del cuerpo de la petición.
- Orden de comprobaciones: sesión o token → permiso → certificado → cola.

### Panel «VERI*FACTU (pruebas)»

- Nuevo bloque «Envío automático: Activado / Desactivado», con la fecha y el origen del último aviso.
- Botón «Activar / Desactivar envío automático». No se puede activar si faltan los secretos.
- Con el envío automático activado, el panel se refresca cada 10 segundos mientras haya pendientes o un envío en curso.
- El navegador nunca ve el token.

## 3. Pruebas

Se cambiaron o añadieron estas pruebas:

- `tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs`, sección 11: 30 comprobaciones con `net`, Vault y `cron` simulados.
  - Permisos y motivos de rechazo.
  - Espera de 10 segundos, `no_antes_de` y envío en curso.
  - Token incorrecto.
  - El disparador no rompe la venta aunque falle el aviso.
  - El barrido.
- `tests/fiscal/verifactu-worker-qa-static-contract.mjs`: orden de las barreras y modo automático.
- `tests/fiscal/verifactu-panel-qa-static-contract.mjs`: funciones RPC que usa el panel, que el token no aparezca y condición de refresco.
- `.github/scripts/p2-edge-security/contract.mjs`: la validación del token va antes del certificado.
- `tests/cfg/f7-preflight-static-contract.mjs`: la migración de la fase 4 aparece en la lista de excluidas, con su justificación.

## 4. Prueba grabada en el navegador (18/12/2026)

La vista previa se sirvió en local, sin publicar nada. Se usó la cuenta QA pm07. El local QA-A2 apuntó durante la prueba a la entidad de pruebas, y se usó el terminal «QA PR244 terminal válido».

1. El panel mostró «Envío automático: Desactivado» y el registro VF-PRUEBAS-000003 pendiente desde la fase 3c.
2. Al activar el envío automático, se envió solo VF-PRUEBAS-000003 (origen `ACTIVACION`). La AEAT lo **aceptó con el aviso 2004**, como se esperaba por su antigüedad, y devolvió el CSV `A-UAC9DZKAW73T2N`.
3. Tras la espera de 60 segundos que pide la AEAT, se hizo una venta rápida en el TPV de «Agua 50 cl (QA)» por 0,99 €, en efectivo.
   - Se emitió VF-PRUEBAS-000004.
   - El disparador avisó al trabajador (origen `VENTA`), que respondió HTTP 200.
   - La AEAT respondió **Correcto, sin avisos**, con el CSV `A-LNS22RHHNRD4FV`.
   - Pasaron unos 1,5 segundos desde la venta hasta la respuesta de la AEAT.
4. El panel mostró el registro como aceptado sin que nadie pulsara nada.
5. Al final se desactivó el envío automático desde el panel.

Una llamada directa con un token falso recibió 403.

El vídeo y las capturas se entregaron por el chat. No se guardan en el repositorio porque muestran datos reales del obligado.

## 5. Estado de QA al terminar

- QA-A2 volvió a su entidad normal, y el producto Agua también.
- La sesión de caja de la prueba está cerrada sin diferencia: 0,99 € contados y esperados.
- No quedan sesiones abiertas ni pagos pendientes.
- La cola VERI*FACTU está vacía.
- El envío automático está desactivado.
- La huella de QA-A1 no ha cambiado (`…bae0/98`).
- El barrido `verifactu-qa-barrido` sigue programado en QA. Cuesta muy poco y no hace nada mientras el envío automático esté desactivado. Para quitarlo: `select cron.unschedule('verifactu-qa-barrido');`.

## 6. Pendiente

- El terminal de prueba «QA terminal A2» tiene un id que no es un UUID válido (ver la fase 3c, §10). Falta decidir si se corrige el dato o si el TPV debe avisar antes de cobrar.
- Borrar los secretos `VERIFACTU_QA_CERT_PEM` y `VERIFACTU_QA_KEY_PEM` cuando terminen las pruebas. Lo hace el propietario.
- Fase 5: subsanación y anulaciones. Hecha: ver [fase 5](D6_VERIFACTU_PROPIO_FASE5_2026-12-18.md).
- Fase 6: declaración responsable y paso a producción. Necesita autorización expresa.
