# D6 · VERI*FACTU propio: paso 6d, camino a producción (19/12/2026)

**Estado:** partes 1 (barreras) y 2 (pantalla del administrador) terminadas en la rama `claude/determined-noether-ezmebw` y aplicadas en QA el 19/12.

- Barreras de producción y trabajador de producción: código y pruebas terminados.
- En QA está aplicada la migración y se han probado las barreras. Las 8 funciones instaladas son idénticas al archivo (md5).
- El trabajador de producción **no se ha desplegado** en ningún sitio.
- **No se ha tocado producción.** Solo se leyó su estado, sin cambiar nada.

Antecedentes: [diseño de la fase 6](D6_VERIFACTU_PROPIO_FASE6_DISENO_2026-12-18.md), [paso 6c](D6_VERIFACTU_PROPIO_FASE6C_2026-12-18.md).

## 1. Decisión 2: cómo se firma en producción

El 19/12 el propietario elige **empezar con la opción A**: cada negocio envía con su propio certificado. El programa queda preparado para pasar más adelante a la opción B (colaborador social).

Motivos:

- No hay que hacer ningún trámite con la AEAT para empezar.
- Es el mismo camino que ya funciona en QA con la AEAT de pruebas.
- Un fallo afecta a un solo negocio.

Investigado el 19/12 en las páginas oficiales de la AEAT ([envío por un tercero](D6_VERIFACTU_ENVIO_POR_TERCERO_2026-12-19.md)):

- **Hay una tercera vía, el apoderamiento.** Cada negocio da por internet al propietario un poder específico para enviar los registros de VERI*FACTU, y la plataforma envía con un solo certificado, el del propietario. No exige ser empresa ni firmar un acuerdo con la AEAT. **El programa no necesita cambios**: varios negocios pueden usar la misma referencia de certificado.
- **Colaboración social (opción B):** la AEAT la ofrece a «empresas desarrolladoras de software». Ninguna página dice si una persona física puede firmar el acuerdo; hay que preguntarlo a la AEAT.
- Recomendación: para el primer negocio, apoderamiento, con la opción A como alternativa. Confirmarlo con la AEAT o con un asesor antes del primer negocio real.

## 2. Lo que se encontró en producción (solo lectura, 19/12)

- **No existe nada del motor VERI*FACTU**: ni la cadena, ni la cola, ni el envío, ni la declaración. Tampoco están pg_net ni pg_cron. Sí está Vault.
- La emisión fiscal no está en marcha: no hay ningún registro C07-D, ningún documento emitido y ninguna configuración de emisión. Hay una entidad fiscal y 8 ventas fiscales antiguas (la última, del 30/10).

Por eso el paso 6d no es solo «un trabajador de producción». Hay que llevar a producción el motor entero (fases 2 a 6d), siempre con el interruptor apagado. Como la emisión fiscal no está en marcha, aplicarlo no generaría registros de nadie.

## 3. Parte 1: barreras (hecha)

### 3.1 Módulos

| Pieza | Cambio |
|---|---|
| `registro-xml.mjs` | `construirEnvio` admite `PRODUCCION` solo con `permitirProduccion: true`. Cada registro tiene que llevar la identidad real del productor; con los marcadores del código da `VF_IDENTIDAD_PROVISIONAL`. Cada registro indica `sistemaProvisional`. |
| `trabajador.mjs` | El entorno lo dice el lote del servidor. Un lote de producción exige el permiso del trabajador de producción (`VF_PRODUCCION_BLOQUEADA`) y la identidad real (`VF_IDENTIDAD_PROVISIONAL`). Si falla, no se envía nada. `procesarCiclo` y `prepararExportacion` pasan el permiso. En pruebas no cambia nada. |

### 3.2 Base de datos (migración `20261219210000_abc_verifactu_f6d_produccion_barreras.sql`)

- **Interruptor general**, apagado.
  - Encenderlo exige ser administrador de la plataforma, escribir «ACTIVAR PRODUCCION», un motivo y que exista la declaración responsable vigente de producción.
  - Apagarlo solo pide un motivo.
- **Negocios activados uno a uno.**
  - El administrador escribe a mano el NIF del negocio, que tiene que coincidir con el de su entidad fiscal. También indica la referencia de su certificado.
  - Si después cambia el NIF de la entidad, el negocio deja de enviarse (`NIF_CAMBIADO`).
  - Se puede desactivar en cualquier momento.
- **Registro de eventos:** quién, cuándo y por qué. Repetir una operación no repite el cambio.
- **Lote de producción** (`abc_verifactu_prod_reclamar_lote`, solo el servidor).
  - Comprueba primero el interruptor, el negocio activado, el NIF y la declaración de producción.
  - Si algo falla, **no toca la cola**.
  - Si todo está en orden, usa la cola de siempre y pone la identidad de producción y la referencia del certificado.
- **Estado para el administrador:** muestra solo el final del NIF.
- No guarda datos de ningún negocio ni del productor, ni certificados.

### 3.3 Trabajador de producción `verifactu-worker` (sin desplegar)

Barreras, en este orden:

1. Solo funciona en el proyecto de producción.
2. Solo el modo manual.
3. Sesión del administrador de la plataforma.
4. Permiso de la base de datos: interruptor, negocio, NIF y declaración.
5. Certificado del negocio: secretos del servidor `VERIFACTU_PROD_CERT_PEM_<REF>` y `VERIFACTU_PROD_KEY_PEM_<REF>`. Sin ellos no se toca la cola.
6. Lote: tiene que ser de producción y del mismo certificado.

El certificado nunca sale de la función. Los endpoints salen del catálogo cerrado. El trabajador de pruebas sigue sin saber nada de producción. Entrada nueva en el manifiesto de seguridad de funciones (`platform-admin-only`).

### 3.4 Pruebas

| Prueba | Resultado |
|---|---|
| Módulos VERI*FACTU (incluye 5 pruebas nuevas de la 6d) | 129 correctas |
| PGlite `verifactu-f3-cola-envio-pglite-contract`, sección 16 | PASS. Recorre interruptor, confirmaciones, activación con NIF, envío completo con la identidad declarada (pasa el XSD), NIF cambiado, desactivar, apagar, permisos y repetición de la migración. |
| `verifactu-worker-produccion-static-contract` (nueva) | 6 correctas |
| Contrato de seguridad de funciones (`p2-edge-security`) | OK |
| `f7-preflight-static-contract` y manifiesto de CI (465 pruebas) | OK |

### 3.5 Prueba en QA (19/12)

Dentro de una transacción que se deshizo al final:

- el lote de producción, pedido por el servidor: `PRODUCCION_APAGADA`, sin tocar la cola;
- pm07 (no es administrador): `SIN_PERMISO` al ver el estado, encender, activar un negocio y autorizar un envío;
- permisos: el lote solo para el servidor; tablas cerradas; anon sin acceso.

Después, QA quedó intacto: interruptor apagado, ningún negocio activado, ningún evento, cadena válida (8), QA-A1 intacto. No se usó la cuenta de administrador real.

## 4. Parte 2: pantalla del administrador (hecha)

### 4.1 Base de datos (migración `20261219220000_abc_verifactu_f6d2_produccion_panel.sql`)

- `abc_verifactu_prod_estado_local(empresa, local)` es solo para el administrador. Para la entidad fiscal activa del local devuelve:
  - interruptor e identidad de producción;
  - la entidad, con solo el final del NIF, y si es simulada;
  - si el negocio está activado y con qué referencia de certificado;
  - si podría enviar ya y, si no, por qué;
  - cuántos registros esperan y los 5 últimos cambios.
- **Barrera nueva:** una entidad **simulada** (de pruebas) no se puede activar ni enviar a producción (`ENTIDAD_SIMULADA`). Si una entidad activada vuelve a ser simulada, deja de enviarse. El resto de las funciones de la parte 1 no cambia.

### 4.2 Pantalla (Configuración del local → Fiscalidad y AEAT)

Sección «VERI*FACTU · producción (AEAT real)». No depende del modo de pruebas, pero **solo aparece si el servidor confirma que quien mira es el administrador de la plataforma**. Para cualquier otra persona, o si falla la carga, no se muestra nada.

- Cinco pasos con su estado: declaración de producción, envío real, entidad fiscal, este negocio y «¿puede enviar ya?» con el motivo.
- **Encender:** se escribe «ACTIVAR PRODUCCION» y un motivo; con la frase en minúsculas el botón sigue bloqueado. No se puede encender sin la declaración de producción. **Apagar** solo pide el motivo.
- **Activar este negocio:** se escribe el NIF a mano, la referencia del certificado y un motivo. No se ofrece si la entidad es simulada o no tiene NIF. Si el NIF no coincide, lo dice y no activa nada. **Desactivar** pide un motivo.
- **Enviar a la AEAT (producción):** solo aparece cuando el servidor dice que está todo listo. Exige marcar «Entiendo que se enviarán N registros… a la AEAT real». Llama al trabajador de producción `verifactu-worker`, nunca al de pruebas.
- Cada operación lleva su identificador desde que se abre; repetirla no duplica el cambio.
- **Declaración responsable de producción:** se firma dentro de esta sección, con aviso rojo de que tiene validez legal. No se rellena con los datos de la de pruebas. Al firmarla, la sección se actualiza sola.

### 4.3 Pruebas

| Prueba | Resultado |
|---|---|
| PGlite, sección 17 | PASS: estado del local, NIF oculto, permisos, sin entidad fiscal, entidad simulada, «listo» con certificado, repetición de la migración, cadena válida |
| `verifactu-produccion-panel-static-contract` (nueva) | 8 correctas |
| `verifactu-declaracion-ui-static-contract` (actualizada) | 8 correctas |
| QA: migración aplicada | Las 3 funciones instaladas son idénticas al archivo (md5) |
| QA: pm07 (no es administrador) | `SIN_PERMISO` al ver el estado y al activar; en el navegador **no aparece** la sección de producción |
| Navegador, vista del administrador **simulada** | Respuestas del servidor simuladas en el navegador, sin escribir nada en QA ni llamar a la AEAT; datos ficticios. Firma de producción → encender (la frase en minúsculas se rechaza) → NIF equivocado rechazado → activar → enviar con la casilla → resultado. Encontró un fallo, ya corregido: al firmar, la sección no se actualizaba. |

La vista del administrador no se ha probado con una cuenta real porque en QA no hay ninguna de administrador que se pueda usar. Si el propietario lo autoriza, se puede probar con la cuenta de administrador sin encender nada.

Después de las pruebas, QA quedó intacto: interruptor apagado, ningún negocio activado, ningún evento, nada en envío y QA-A1 sin cambios.

## 5. Parte 3: QR y envío automático de producción (hecha)

### 5.1 Pruebas y producción, separados por negocio

Un negocio activado para producción ya no puede ir a la AEAT de pruebas, aunque el interruptor esté apagado:

- la cola de pruebas lo rechaza (`ENTIDAD_EN_PRODUCCION`);
- el envío automático de pruebas no lo avisa.

El núcleo de la cola no cambia: pasa a `private.abc_verifactu_cola_reclamar_lote`, que solo pueden usar la entrada de pruebas y el lote de producción.

Nueva marca `solo_produccion`, apagada en QA. Al llevar el motor a producción se encenderá allí. Desde ese momento:

- nada irá a pruebas;
- un negocio sin activar no imprimirá QR VERI*FACTU.

Caso a tener en cuenta: si un negocio tiene registros pendientes al activarlo, esos registros irán a producción.

### 5.2 QR del ticket

El entorno del QR sigue al negocio:

| Situación del negocio | QR que se imprime |
|---|---|
| Activado para producción | `www2.agenciatributaria.gob.es` (cotejo real). Sale aunque el interruptor esté apagado un momento, porque sus registros solo pueden ir allí. |
| Activado, pero algo no cuadra (NIF cambiado, entidad simulada, sin declaración) | Ninguno (`PRODUCCION_NO_LISTA`) hasta arreglarlo |
| Sin activar, en una base solo de producción | Ninguno (`SIN_ACTIVAR_PRODUCCION`) |
| Sin activar, en QA | El de pruebas, como hasta ahora |

`fiscal/qr/aeat-qr.mjs` ya admite `PRODUCCION`.

### 5.3 Envío automático de producción

El envío automático es obligatorio y no tiene interruptor propio. Funciona para los negocios listos (interruptor encendido y negocio activado):

- tras cada venta, con un disparador;
- además, con un barrido cada minuto que recoge los reintentos y las esperas de la AEAT.

La base de datos avisa a `verifactu-worker` en modo `AUTOMATICO` con un token que solo está en Vault. El trabajador lo comprueba con `abc_verifactu_prod_validar_auto`, que también exige que el negocio esté listo.

Para avisar hacen falta dos secretos más de Vault: la dirección del trabajador y la clave pública. Se guardarán al llevar el motor a producción. En QA no existen, así que no avisa a nadie.

En QA, el barrido queda programado cada minuto y no hace nada, porque no hay ningún negocio activado.

La pantalla del administrador muestra una fila nueva, «6. Envío automático», y una nota sobre el QR cuando el negocio está activado.

### 5.4 Pruebas

| Prueba | Resultado |
|---|---|
| PGlite, sección 18 | PASS. Cubre: token, permisos, QR de pruebas y de producción, `PRODUCCION_NO_LISTA`, cola de pruebas cerrada para negocios activados, aviso solo con todo configurado, espera de 10 s, barrido, validación del token, lote de producción, interruptor apagado, `solo_produccion`, repetición de la migración y cadena válida. |
| `aeat-qr-contract` | 11 correctas |
| Pruebas `tests/fiscal` | 161 correctas |
| Comprobación de tipos del trabajador (Deno) | OK |
| Contrato de seguridad de funciones (`p2-edge-security`) | OK |
| QA: migración aplicada | Las 14 funciones instaladas son idénticas al archivo (md5). El núcleo de la cola solo lo puede ejecutar el dueño, ni siquiera `service_role`. |
| QA: comprobaciones dentro de una transacción deshecha | Con un negocio activado de prueba: cola de pruebas `ENTIDAD_EN_PRODUCCION`, aviso de pruebas no, aviso de producción no (sin configurar), barrido 0. Sin activar: la cola de pruebas sigue llegando al núcleo, así que el trabajador de QA no cambia. Token equivocado: `TOKEN_NO_VALIDO`. |

En QA, la comprobación previa de la migración falló la primera vez: allí `vault.create_secret` tiene 4 parámetros. Se corrigió la comprobación y se aplicó; no llegó a cambiar nada antes del fallo.

Después, QA quedó intacto: interruptor apagado, ningún negocio activado, ningún evento, nada en envío y QA-A1 sin cambios. El barrido ya se ejecutó sin errores.

## 6. Parte 4: la cadena solo para negocios activados (hecha)

Migración `20261219233000_abc_verifactu_f6d4_cadena_solo_activados.sql`. En una base solo de producción, una venta de un negocio que no está activado no genera registro VERI*FACTU. La cadena de cada negocio empieza con su primera venta después de activarlo.

Así se evita que se acumulen registros pendientes que saldrían de golpe a la AEAT al activar el negocio. Esto cierra el caso que quedaba anotado en el apartado 5.1. En QA no cambia nada.

- PGlite, sección 19: PASS. En QA la venta sigue generando registro; con solo producción y sin activar, no genera; al activar, vuelve a generar y la cadena sigue siendo válida; la migración se puede aplicar dos veces.
- QA: aplicada; la función instalada es idéntica al archivo; QA intacto.

## 7. Parte 5: exportación de los registros de producción (hecha)

El negocio tiene que poder descargar la copia oficial de sus registros: la AEAT puede pedírsela. Hasta ahora eso solo existía en el panel de pruebas.

- **Base de datos** (migración `20261219236000_abc_verifactu_f6d5_exportar_produccion.sql`):
  - `abc_verifactu_prod_exportar` devuelve los registros de un negocio que está o estuvo activado para producción, con la identidad de producción del sistema. La puede pedir quien puede cambiar el emisor fiscal del local, o el administrador.
  - `abc_verifactu_prod_negocio` dice si el negocio está activado, para mostrar la sección.
  - La exportación de pruebas ya no exporta un negocio de producción, porque lo haría con la identidad de pruebas.
- **Trabajador de producción:** modo `EXPORTAR` con la sesión de quien lo pide. No usa certificado ni la clave de servicio y no toca la cola.
- **Pantalla:** sección «VERI*FACTU · tus registros de facturación» en Fiscalidad y AEAT. Solo aparece si el negocio está o estuvo activado. Tiene fechas y descarga el XML oficial (uno por cada 1.000 registros) y un resumen CSV.

Pruebas:

| Prueba | Resultado |
|---|---|
| PGlite, sección 20 | PASS. Cubre: permisos, la de pruebas se niega con negocios de producción, solo los registros desde la activación (en QA) o todos (solo producción), XML de producción que pasa el XSD, sin permiso de producción el módulo no lo construye, negocio nunca activado, repetición. |
| `verifactu-worker-produccion-static-contract` | 7 correctas (nueva: exportar con sesión, sin certificado, sin clave de servicio, sin cola) |
| `verifactu-produccion-panel-static-contract` | 12 correctas (2 nuevas) |
| Comprobación de tipos del trabajador (Deno) y contrato de seguridad | OK |
| QA | Aplicada; las 3 funciones son idénticas al archivo. Con pm07: la sección no aparecería (negocio nunca activado) y la exportación de producción responde `NO_PRODUCCION`. |
| Paquete de producción | Regenerado con la 6d-5 y ensayado otra vez: aplica, la segunda pasada se para, deshacer deja la copia como producción y se puede volver a aplicar. |

## 8. Plan para llevar el motor a producción (preparado y ensayado)

Está en [d6-produccion/LEEME_LLEVAR_MOTOR_A_PRODUCCION_2026-12-19.md](d6-produccion/LEEME_LLEVAR_MOTOR_A_PRODUCCION_2026-12-19.md). Incluye:

- un paquete de una sola transacción, con candados y comprobaciones;
- un archivo para deshacerlo;
- el ensayo en una copia local idéntica a producción;
- los pasos, en orden, que necesitan autorización.

## 8b. Parte 6: la sección de producción en la consola de la plataforma (hecha en la rama y en QA, 20/12)

Por qué: en producción, el administrador de la plataforma no pertenece a ningún negocio. Entra en la consola de la plataforma y no puede abrir «Configuración del local», que es donde estaba la tarjeta de producción. Se decidió el 20/12 («Sí, en la consola»).

Qué cambia:

- **Consola** (`plataforma-panel.js`): cada empresa activa tiene el botón «VERI*FACTU · producción». Abre un diálogo ancho con la lista de locales de la empresa (un selector si hay más de uno). Dentro monta **la misma sección** de la aplicación: «VERI*FACTU · producción (AEAT real)», la declaración responsable de producción y la exportación. Las empresas desactivadas no tienen el botón.
- **Aplicación** (`fuente.js` y su copia recuperada): las tres secciones de producción llaman al servidor por `verifactuProdRpc` / `verifactuProdCliente`. Dentro de la aplicación siguen usando el cliente de siempre. Desde la consola usan un cliente propio, que se pasa al montar (`window.__laVerifactuProduccionMontar`) y se olvida al cerrar.
- **Canal estrecho** (`owner-bootstrap-prelock.js`): la consola no pasa por la barrera de arranque de los negocios. Sus llamadas salen por una lista cerrada, que ahora incluye `plataforma_listar_locales`, las cinco funciones `abc_verifactu_prod_*`, `abc_verifactu_declaracion_leer` / `_firmar` y la función `verifactu-worker`. La consola vuelve a filtrar con su propia lista.
- **Migración** `20261220100000_abc_verifactu_f6d6_consola_plataforma.sql`:
  - `plataforma_listar_locales(empresa)` devuelve identificador, nombre y si está activo, solo al administrador. No devuelve datos de la operativa del negocio.
  - `abc_verifactu_declaracion_leer` también deja leer al administrador. Para los demás, igual que antes.
  - Las funciones que encienden, activan, firman y envían ya exigían ser administrador y no cambian.

Pruebas:

- PGlite, sección 21:
  - sin la tabla de locales la migración falla;
  - lista y aislamiento entre empresas;
  - SIN_PERMISO para quien no es administrador y sin sesión;
  - el administrador lee las declaraciones (puede firmar producción, no pruebas);
  - privilegios, idempotencia y cadena válida.
- `p04` y `p05`: la consola en un navegador simulado, 113 comprobaciones, incluidos el montaje, el cierre y el rechazo de llamadas fuera de la lista.
- Estáticas de la sección de producción, mapa de llamadas de arranque (`h55`), `cfg6` y `f7`.

En QA (20/12):

- Migración aplicada. Huellas: `plataforma_listar_locales` `415d7db755427ae54fed952afc4cd726`, `abc_verifactu_declaracion_leer` `361ff13ceed37f9719e74b73890511fc`.
- Las dos son `security definer` con `search_path` vacío. No las puede ejecutar `anon`. Sin sesión responden SIN_PERMISO.

En el navegador, de forma simulada:

- Se sirvió la rama local con la sesión de pruebas de QA. Las respuestas del administrador se simularon: empresas, locales y producción ficticios. No se escribió nada en QA.
- Resultado:
  - dos botones en dos empresas activas;
  - la sección montada con el local elegido;
  - al cambiar de local se recarga;
  - «Encender» deshabilitado sin la declaración firmada;
  - Escape desmonta;
  - la empresa sin locales muestra el aviso.
- Los avisos «El almacenamiento no respondió a tiempo» que salen en la consola del navegador al rato también salen en `main` sin este cambio. La aplicación del negocio intenta cargar en segundo plano y la barrera lo impide, porque el administrador no tiene negocio. No vienen de esta parte.

Falta, con autorización expresa:

1. Aplicar la migración en producción.
2. Publicar: PR a `main` y después de `main` a `release`.
3. Que el propietario lo compruebe con el administrador real.

## 8c. Parte 7: datos fiscales reales de la entidad (hecha en la rama y en QA, 20/12)

Por qué: toda entidad fiscal nace «simulada (de pruebas)» y el programa no tenía forma de escribir su NIF y su razón social ni de marcarla como real. Una entidad simulada nunca va a producción, así que ningún negocio real podía activarse. El borrador de Fiscalidad del dueño guarda la modalidad y el canal, pero no la razón social ni el NIF.

Qué cambia:

- **Migración** `20261220110000_abc_verifactu_f6d7_entidad_real.sql`:
  - `private.abc_verifactu_nif_valido`: NIF, NIE o CIF con su letra o dígito de control.
  - `public.abc_verifactu_prod_entidad_fiscal(empresa, entidad, real, razón social, NIF, motivo, operación)`: solo el administrador, con motivo y operación única. Con `real` escribe la razón social y el NIF y marca la entidad como real; sin `real` la vuelve a simulada y conserva los datos.
  - Se niega en estos casos:
    - con el negocio activado para producción (OBLIGADO_ACTIVO);
    - con un NIF sin control válido (NIF_INVALIDO) o una razón social vacía (NOMBRE_INVALIDO);
    - si la entidad ya tiene registros encadenados con otro NIF o razón social (ENTIDAD_CON_REGISTROS).
  - Queda en el registro de cambios: ENTIDAD_REAL o ENTIDAD_SIMULADA, con el motivo y sin el NIF completo.
- **Pantalla** (la misma sección, también en la consola):
  - «Datos fiscales reales…», que pasa a «Corregir datos fiscales…» si ya es real, y «Volver a simulada…»; solo con el negocio sin activar.
  - El formulario pide la razón social y el NIF dos veces, y lo comprueba al escribir.
  - Pide también la casilla «El titular del negocio me ha autorizado a facturar en su nombre con este programa» y un motivo.
  - Guardar no activa el negocio ni envía nada.

Pruebas:

- PGlite, sección 22 (17 comprobaciones): NIF buenos y malos; solo el administrador; rechazos; repetición idempotente; cadena protegida; negocio activado; volver a simulada; registro de cambios; permisos.
- Estática de la sección: la comprobación del NIF del navegador da lo mismo que la del servidor.
- `p04`, `f7` y `cfg6`.

En QA (20/12):

- Migración aplicada. El cuerpo de las dos funciones es idéntico al del repositorio (md5 `0e6aebc5…` y `0103b2af…`).
- Sin sesión, SIN_PERMISO. `anon` no puede ejecutarla, y la comprobación del NIF es interna.

En el navegador, simulado:

- Con un NIF con el control mal sale el aviso y no se puede guardar. Sin la casilla de autorización, tampoco.
- Al guardar, la fila 3 pasa a «Real» y «Activar este negocio…» se habilita.

Falta, con autorización: aplicarlo en producción y publicarlo.

Lista general de lo que falta: [PENDIENTE_PARA_EL_100_2026-12-20.md](PENDIENTE_PARA_EL_100_2026-12-20.md).

## 8d. Parte 8 y ensayo A2: el ticket imprime el emisor del registro (hecha en la rama y en QA, 20/12)

**Fallo encontrado al preparar el ensayo A2.** La cabecera del ticket sacaba la razón social y el NIF de la configuración de la empresa. El QR sacaba el NIF del registro VERI*FACTU, es decir, de la entidad fiscal. Un negocio podía imprimir un NIF arriba y otro distinto en el QR.

Qué cambia:

- **Migración** `20261220120000_abc_verifactu_f6d8_ticket_emisor.sql`: `abc_verifactu_qa_qr_ticket` devuelve también `nombre` (la razón social del mismo registro). El resto de la función queda igual.
- **Pantalla** (ticket del TPV):
  - Cuando hay QR, la cabecera imprime la razón social y el NIF del registro, los mismos que van a la AEAT. El documento se titula «FACTURA SIMPLIFICADA».
  - Sin registro VERI*FACTU, la cabecera sigue como antes, con los datos de la configuración.
  - Marcas `data-ticket-razon-social` y `data-ticket-nif` indican el origen («registro» o «configuracion»).

Pruebas:

- PGlite, sección 23 (8 comprobaciones): da el nombre del mismo registro, lo demás igual, sigue sin dar huella ni cadena, sin registro no hay datos, otro local no lo ve, permisos e idempotencia.
- Estática del QR del ticket (9/9) y `p01` de PM-18, ajustada: el NIF de la configuración solo se imprime si es válido; el del registro, siempre, porque el servidor solo encadena NIF válidos.
- `f7` y `cfg6`. Batería completa: 415; solo falla la esperada `tests/netlify-publish-boundary.mjs`.

En QA (20/12): migración aplicada. El cuerpo de la función es idéntico al del repositorio (md5 `f3eca53b…`). Producción sigue con el cuerpo anterior (`0ff36e9c…`, el de 6d-3).

**Ensayo A2 en QA-A2** (20/12; QA-A1 y la caja de Codex sin tocar):

1. La entidad de pruebas del propietario se marcó como real con `abc_verifactu_prod_entidad_fiscal`, con su misma razón social y NIF (los de sus registros). La cuenta de pruebas pm07 tuvo permiso de administrador **solo dentro de esa operación**: se dio y se quitó en la misma transacción, y nunca llegó a quedar guardado. Evento ENTIDAD_REAL.
2. QA-A2 y el producto Agua apuntaron a esa entidad solo durante el ensayo, como en la fase 4.
3. En el navegador, con el envío automático activado: caja abierta, venta rápida de un agua de 0,99 € en efectivo → **VF-PRUEBAS-000005**.
4. La AEAT de pruebas la **aceptó**, con CSV, sin pulsar nada (registro n.º 9 de la cadena de pruebas).
5. Ticket reimpreso desde el historial:
   - la cabecera muestra la razón social y el NIF del registro, y el NIF es el mismo que el del QR;
   - «FACTURA SIMPLIFICADA» y n.º VF-PRUEBAS-000005;
   - el QR va lo primero, mide 35 mm en pantalla y al imprimir, y se lee igual que la URL esperada;
   - el cotejo de la AEAT de pruebas con la URL leída responde «Encontrada» (resultado `00`).
6. Todo se dejó como estaba:
   - envío automático desactivado;
   - caja cerrada (0,99 € contados y esperados);
   - QA-A2 y el Agua con su entidad normal;
   - la entidad de pruebas otra vez simulada (evento ENTIDAD_SIMULADA, versión 3);
   - ningún permiso de administrador nuevo;
   - 0 negocios activados para producción;
   - QA-A1 intacto (`269370974a89161a8d59534938d4bae0/98`).
   - La venta de prueba queda en el historial, como las de las fases anteriores. Anularla generaría otro registro y otro envío a la AEAT sin aportar nada.

Las capturas y el vídeo están solo en el entorno de trabajo, porque muestran los datos reales del obligado.

Producción (20/12, con autorización): migración aplicada. El cuerpo es idéntico al de QA y al del repositorio (`f3eca53b…`); `anon` no puede ejecutarla y `authenticated` sí. Siguen 0 negocios activados y 0 registros. Publicado el 20/12 con autorización (PR 269 a `main` y PR 270 a `release`, `release` `6b2cac57`). El `fuente.js` publicado es idéntico al del repositorio, la página de entrada carga sin errores HTTP y producción sigue con todo apagado (0 entidades reales, 0 negocios activados, 0 registros, 0 envíos). Vuelta atrás: el despliegue anterior, `c861ee0e`.

## 9. Lo que falta del paso 6d

| Parte | Qué | Necesita |
|---|---|---|
| ~~2. Pantalla del administrador~~ | Hecha (apartado 4). | — |
| ~~3. QR de producción~~ | Hecho (apartado 5). | — |
| ~~4. Envío automático de producción~~ | Hecho (apartado 5). | — |
| **5. Llevar el motor a producción** | **Paquete aplicado en producción el 19/12** con autorización, apagado y comprobado (migraciones `verifactu_motor_produccion_preparar` y `verifactu_motor_produccion`; detalle en el LEEME de `d6-produccion`). `verifactu-worker` desplegado en producción el 19/12 (versión 1, código idéntico al del repositorio). Secretos de Vault (dirección y clave pública) guardados el 19/12; envío automático configurado, interruptor apagado. Programa publicado en producción el 20/12 (`release` `220a4246`), con el interruptor apagado. Falta: comprobación con el administrador real. Preparado y ensayado (apartado 8). Versión de producción de las migraciones 2 a 6d-5 (sin la dirección del trabajador de QA), ensayada en una copia local de producción. Activar pg_net y pg_cron. Poner `solo_produccion` a verdadero. Guardar en Vault la dirección de `verifactu-worker` y la clave pública. Desplegar `verifactu-worker`. Todo con el interruptor apagado. | **Autorización expresa del propietario** para cada cosa que se haga en producción |
| **5b. Sección en la consola** | Hecha en la rama y aplicada en QA el 20/12 (apartado 8b). Migración aplicada en producción el 20/12 con autorización (huellas idénticas a QA). Publicada el 20/12 (`release` `8669c971`) y comprobada por el propietario con el administrador real: todo apagado. | **Autorización expresa** |
| **5c. Datos fiscales reales** | Hecho en la rama y aplicado en QA el 20/12 (apartado 8c). Migración aplicada en producción el 20/12 con autorización (cuerpos idénticos a QA). Publicado el 20/12 (`release` `c861ee0e`), con todo apagado. | **Autorización expresa** |
| **5d. Ticket con el emisor del registro** | Hecho en la rama y aplicado en QA el 20/12; ensayo A2 completo en QA (apartado 8d). Migración aplicada en producción el 20/12 con autorización (cuerpo idéntico a QA). Publicado el 20/12 (`release` `6b2cac57`), con todo apagado. | **Autorización expresa** para producción y publicación |
| **6. Antes del primer negocio** | El propietario firma la declaración de producción. El negocio da el poder al propietario (apoderamiento) o el propietario guarda el certificado del negocio como secreto (opción A). Después enciende el interruptor. | Decisión 3 y autorización |
