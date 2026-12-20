# D6 · VERI*FACTU propio — Fase 3: envío al entorno de pruebas de la AEAT — 17/12/2026

**Estado:** código y pruebas terminados en la rama `claude/determined-noether-ezmebw`. Migración y función aplicadas en QA el 18/12 (sección 6). **El mismo día la AEAT de pruebas registró la primera factura enviada por L&A Suite (CSV recibido, sección 9) y se probó el panel en el navegador: venta → panel → envío aceptado sin avisos (sección 10)**, después de corregir el NIF del fabricante (fase 3b). No se ha tocado producción.
**Fase anterior:** [fase 2](D6_VERIFACTU_PROPIO_FASE2_2026-12-17.md) · **Hoja de ruta:** [plan de la fase 1](../superpowers/plans/2026-12-17-verifactu-fase1-nucleo.md)

## 1. Qué resuelve

La fase 2 deja en la base de datos cada registro VERI*FACTU con su huella oficial encadenada. La fase 3 los **envía a la AEAT** (solo al entorno de pruebas) y anota lo que responde, cumpliendo sus reglas:

- un envío lleva registros de **un solo obligado** y como máximo **1000**;
- se envían **en el orden de la cadena**;
- tras cada envío hay que esperar el **`TiempoEsperaEnvio`** que devuelve la AEAT (60 s si no lo da), salvo que ya haya 1000 registros pendientes;
- si no se sabe si un envío llegó, **se reintenta**: si la AEAT ya lo tenía, contesta «duplicado» y se da por aceptado.

## 2. Piezas

| Pieza | Qué hace |
|---|---|
| Migración `20261219120000_abc_verifactu_f3_cola_envio_qa.sql` | Cola por registro (`abc_verifactu_envio_estado`), envíos (`abc_verifactu_envios`) y control de flujo por obligado (`abc_verifactu_flujo`). Funciones para reclamar un lote, anotar el resultado y reanudar, **solo para `service_role`**. Función de permiso `abc_verifactu_qa_autorizar_envio` para personas con sesión y la capacidad `ABC_EMISOR_CAMBIAR`. |
| `fiscal/verifactu/trabajador.mjs` | Núcleo sin conexión: rehace el XML de cada registro con la fase 1, **comprueba que la huella es la misma que guardó la base de datos** (si no, no envía nada) y traduce la respuesta de la AEAT. |
| Función de servidor `verifactu-worker-qa` | Hace el envío con el certificado de cliente (mTLS, `Deno.createHttpClient`). Copias de los módulos en `supabase/functions/_shared/verifactu/`, que una prueba obliga a mantener idénticas. |

### Estados de cada registro

| Estado | Cuándo |
|---|---|
| `PENDIENTE` | Recién encadenado, o el envío no llegó a registrarse (fallo de red antes de enviar, HTTP 5xx, envío rechazado entero). |
| `EN_ENVIO` | Reclamado por el trabajador. |
| `ACEPTADO` / `ACEPTADO_CON_ERRORES` | La AEAT lo registró. Se guarda el CSV del envío. Un duplicado ya registrado como correcto cuenta como aceptado. |
| `RECHAZADO` | La AEAT rechazó ese registro (con su código). No se reenvía solo: la subsanación es la fase 5. |
| `DESCONOCIDO` | No se sabe si llegó (tiempo agotado, respuesta ilegible, línea que falta en la respuesta, 5 minutos sin respuesta del trabajador). Se reintenta. |

### Barreras de seguridad

- La función **solo funciona en el proyecto QA** (comprueba su propia URL) y **solo usa los endpoints de pruebas** del WSDL oficial. No contiene la palabra «PRODUCCION» ni los dominios de producción; una prueba lo vigila.
- Orden fijo: sesión → permiso `ABC_EMISOR_CAMBIAR` en el local → certificado presente → y solo entonces `service_role` y la cola. **Sin certificado no se reclama nada.**
- **El obligado lo decide el servidor** (entidad fiscal del local), nunca el navegador.
- El certificado no aparece en respuestas ni en registros de la función.
- Un rechazo del envío completo (error SOAP, certificado rechazado, HTTP 4xx) **detiene a ese obligado** hasta que una persona lo revise y lo reanude, para no repetir el mismo error cada minuto.

## 3. Pruebas

| Prueba | Resultado |
|---|---|
| `tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs` (PGlite) | 59 comprobaciones: entrada en la cola, orden, límite, un envío a la vez, tiempo de espera, 1000 pendientes, resultados por línea, duplicados, líneas que faltan, fallos del envío completo, detención y reanudación, envío abandonado, permisos, seguridad e idempotencia. Incluye una **integración real base de datos + trabajador** con una AEAT simulada: el XML enviado pasa el XSD oficial y lleva las huellas de la base de datos. |
| `tests/fiscal/verifactu-trabajador-contract.mjs` | 10 pruebas del núcleo con las respuestas de ejemplo (correcto, parcial, duplicado, SOAP Fault, HTML, truncado, errores de red). |
| `tests/fiscal/verifactu-worker-qa-static-contract.mjs` | 7 pruebas: copias idénticas, solo QA y solo pruebas, orden de las barreras, obligado decidido por el servidor, el certificado no sale. |
| `.github/scripts/p2-edge-security/contract.mjs` | Ampliado con la función nueva. |
| Deno 2.9 | `deno check` de la función sin errores; los módulos compartidos reproducen en Deno la huella oficial de la AEAT. |

## 4. Lo que no se ha podido comprobar todavía

- **Que el entorno de funciones de Supabase acepte el certificado de cliente.** Deno lo admite (`Deno.createHttpClient({ cert, key })`), pero no hay documentación de Supabase que lo confirme. Se comprobará con el primer envío. Si no funcionara, la alternativa es mover solo el transporte a una función de Netlify (Node), sin cambiar la cola ni el núcleo.
- **Qué NIF acepta la AEAT en pruebas.** Según la información pública de la AEAT para el SII y lo que cuentan otros desarrolladores, el NIF del obligado debe ser el del titular del certificado (o tener apoderamiento o colaboración social). En QA la entidad fiscal tiene `QA-A2-TEST`, que además la comparten QA-A1 y QA-A2.

## 5. Lo que tiene que hacer el propietario para el primer envío real (nada de esto pasa por el chat)

1. **Elegir el certificado:** el suyo de persona física o el de representante de una entidad (de la FNMT u otro prestador reconocido). Si es un sello de entidad, se usa el endpoint `prewww10` (se configura con `VERIFACTU_QA_TIPO_CERTIFICADO=sello`).
2. **Convertirlo a PEM en su ordenador** (el `.p12`/`.pfx` lleva certificado y clave):
   - `openssl pkcs12 -in certificado.p12 -clcerts -nokeys -out cert.pem`
   - `openssl pkcs12 -in certificado.p12 -nocerts -nodes -out key.pem`
   - Si OpenSSL protesta por el algoritmo del archivo, se añade `-legacy` a las dos órdenes.
3. **Guardarlo como secretos del proyecto QA** en Supabase (Edge Functions → Secrets): `VERIFACTU_QA_CERT_PEM` con el contenido de `cert.pem` y `VERIFACTU_QA_KEY_PEM` con el de `key.pem`. Después, borrar los `.pem` del ordenador.
4. **Decidir la entidad fiscal de pruebas** con el NIF del titular del certificado. Se recomienda una entidad nueva solo para estas pruebas, en lugar de cambiar la de QA-A1/QA-A2.

## 6. Aplicación en QA (18/12/2026, con autorización)

**Migración.** `20261219120000_abc_verifactu_f3_cola_envio_qa.sql` (sha256 `6de4f65c…2249`) aplicada con `apply_migration` tras aceptar la confirmación de Supabase. QA la registra como `20261218063236 abc_verifactu_f3_cola_envio_qa` (la versión la pone el servidor, igual que con la fase 2). Comprobado después:

| Comprobación | Resultado |
|---|---|
| Tablas `abc_verifactu_envios`, `abc_verifactu_envio_estado`, `abc_verifactu_flujo` | Existen, con RLS; 0 permisos para `anon`, `authenticated` y `PUBLIC` |
| Disparador `abc_verifactu_encolar` | Presente; cola vacía (0 registros), como se esperaba |
| Quién puede ejecutar cada función | `reclamar_lote`, `registrar_resultado` y `reanudar`: solo `service_role`. `autorizar_envio`: solo `authenticated`. `encolar` (privada): nadie desde la API |
| QA-A1 | `269370974a89161a8d59534938d4bae0` / 98, sin cambios |
| Avisos de seguridad | Solo los previstos: `rls_enabled_no_policy` (INFO) en las tres tablas nuevas, igual que en la fase 2, y `autorizar_envio` ejecutable por `authenticated`, que es intencionado (comprueba sesión y capacidad dentro) |

**Función.** `verifactu-worker-qa` desplegada en QA (versión 1, `verify_jwt` activo) con `index.ts` y los cinco módulos de `_shared/verifactu/`. El código leído de vuelta desde Supabase es el del repositorio. Comprobado desde fuera, sin ninguna sesión de usuario:

| Petición | Respuesta |
|---|---|
| `OPTIONS` desde el sitio de Netlify | 200 |
| `POST` sin cabecera de autorización | 401 (pasarela de Supabase) |
| `POST` con la clave pública y sin sesión de usuario | 401 «No se pudo verificar la sesión.» (la función arranca y encuentra sus módulos) |
| `POST` con la clave pública y cuerpo vacío | 400 «Se necesitan empresaId, localId y modo AEAT_PRUEBAS.» |
| `POST` desde otro origen | 403 «Origen no permitido.» |

No se ha enviado nada a la AEAT: no hay certificado guardado y la cola está vacía.

## 7. Primer envío real al entorno de pruebas de la AEAT (18/12/2026, con autorización)

**Preparación en QA.** El certificado de pruebas lo guardó el propietario como secretos del proyecto QA (nunca pasó por el chat). Se creó una entidad fiscal de pruebas `f6000000-…-0000000000a2` con el NIF del titular del certificado (no se escribe aquí), su moneda EUR, su serie `VF-PRUEBAS` y su configuración C07-D, todo en QA-A2. QA-A1 no se tocó.

**Venta.** Un agua de 0,99 € en QA-A2 (sesión de caja propia, cerrada después con cierre provisional y definitivo). Para que la venta saliera con la entidad nueva, el producto se cambió de entidad **solo dentro de la transacción** de la venta y se devolvió en la misma transacción. Registro `VF-PRUEBAS-000001`: ENCADENADO, secuencia 1, base 0,90, IVA 10 %, cuota 0,09.

**Entidad de QA-A2.** QA-A2 solo apunta a la entidad de pruebas durante el envío; el resto del tiempo vuelve a «QA Fiscal A2», porque con la entidad nueva las facturas normales del local fallarían (los productos siguen con la entidad antigua).

**Resultado del envío.**

| Comprobación | Resultado |
|---|---|
| Certificado de cliente (mTLS) desde Supabase Edge | **Funciona**: la AEAT aceptó la conexión y respondió en ~4 s |
| Respuesta | HTTP 200, `EstadoEnvio` Incorrecto, `TiempoEsperaEnvio` 60 s; se leyó por líneas |
| Registro | RECHAZADO, código **4109**: «Error en el bloque de SistemaInformatico. El formato del NIF es incorrecto» (NombreRazon «PENDIENTE FABRICANTE») |
| Cola | Envío RESPONDIDO/REJECTED; control de flujo con espera de 60 s; obligado no detenido |
| QA-A1 | `269370974a89161a8d59534938d4bae0` / 98, sin cambios |

**Conclusiones.** Las dos dudas de la sección 4 quedan resueltas a favor: Supabase admite el certificado de cliente, y la AEAT no se quejó del NIF del obligado. Lo único que rechazó es el NIF provisional del fabricante del programa (`00000000T`), que es un marcador. Falta:

1. Poner como fabricante, en pruebas, un NIF real (decisión del propietario) sin tocarlo en el código ni en el repositorio.
2. Permitir reenviar un registro RECHAZADO cuando el fallo se ha corregido (hoy RECHAZADO es definitivo en la cola).

## 8. Fase 3b: fabricante de pruebas y reenvío de rechazados

Migración `20261219130000_abc_verifactu_f3b_fabricante_reenvio_qa.sql` y cambio en `registro-xml.mjs` / `trabajador.mjs` (y sus copias en `_shared`):

| Pieza | Qué hace |
|---|---|
| Tabla `private.abc_verifactu_fabricante_qa` | Una sola fila (entorno PRUEBAS) con el NIF y el nombre del fabricante que se usan en pruebas. Se escribe en QA, **nunca en el repositorio**. RLS activa y sin permisos para `anon`, `authenticated` ni `PUBLIC`. |
| `abc_verifactu_qa_reclamar_lote` | Igual que en la fase 3 y además devuelve `sistema_informatico` con ese fabricante. |
| Trabajador | Pone ese NIF y ese nombre en el bloque `SistemaInformatico`. El resto de la identidad del sistema es fija. El bloque no forma parte de la huella, así que las huellas guardadas no cambian. Sin fila, sigue usando el marcador provisional. |
| `abc_verifactu_qa_reintentar_rechazados` | Devuelve a PENDIENTE los registros RECHAZADOS de un obligado, una vez corregido el motivo. Es una decisión humana: solo `service_role`. |

Pruebas: 2 nuevas en `tests/fiscal/verifactu-trabajador-contract.mjs` (el fabricante aparece en el XML, las huellas no cambian, pasa el XSD; NIF o nombre no válidos se rechazan) y una sección nueva en la prueba PGlite de la fase 3 (fabricante vacío, formato del NIF, flujo completo de un rechazo 4109, permisos, reenvío e idempotencia). Batería completa: 408 pruebas, solo falla la que ya fallaba antes (`tests/netlify-publish-boundary.mjs`).

Aplicación en QA (18/12): migración registrada como `20261218074432`; tabla con RLS y 0 permisos de cliente; las dos funciones solo para `service_role`; función `verifactu-worker-qa` publicada otra vez (versión 4) y leída de vuelta con los módulos nuevos; QA-A1 sin cambios. El fabricante se copió dentro de la base de datos desde la entidad fiscal de pruebas, sin escribirlo a mano.

## 9. Segundo envío: primera factura registrada por la AEAT (18/12/2026, con autorización)

Se reenvió `VF-PRUEBAS-000001` (el registro rechazado en la sección 7), apuntando QA-A2 a la entidad de pruebas solo durante el envío y devolviéndolo después a su entidad normal.

| Comprobación | Resultado |
|---|---|
| Respuesta | HTTP 200 en ~3,4 s; `EstadoEnvio` **ParcialmenteCorrecto**; `TiempoEsperaEnvio` 60 s |
| CSV | **Recibido** (`A-K9NUCDD2LDPX59`): la AEAT ha registrado el envío |
| Registro | **ACEPTADO_CON_ERRORES**, aviso **2004**: «El valor del campo FechaHoraHusoGenRegistro debe ser la fecha actual del sistema de la AEAT, admitiéndose un margen de error de: 240 segundos.» |
| Bloque `SistemaInformatico` | Aceptado: el 4109 ha desaparecido |
| Cola | Envío RESPONDIDO; segundo ciclo «SIN_PENDIENTES»; obligado no detenido; espera de 60 s respetada |
| QA-A2 | Devuelto a su entidad normal justo después del envío |
| QA-A1 | `269370974a89161a8d59534938d4bae0` / 98, sin cambios |

**Por qué el aviso 2004.** El registro se generó al cerrar la venta, unos 30 minutos antes de este envío (el primer intento se rechazó por el fabricante). La AEAT exige que la fecha de generación esté a menos de 240 s de su reloj. Es un aviso, no un rechazo: el registro queda registrado y no hay que hacer nada con él. Lección para la fase 4: el envío tiene que salir enseguida después de generar el registro. Si el envío se retrasa (sin conexión, AEAT caída), los registros se aceptarán con este mismo aviso, que es el comportamiento esperado.

**Con esto la fase 3 queda probada de punta a punta en el entorno de pruebas:** venta en QA → registro con huella oficial → cola → envío con certificado → registro en la AEAT con CSV.

## 10. Fase 3c: panel «VERI*FACTU (pruebas)» y prueba en el navegador (18/12/2026)

**Para qué:** ver en pantalla, sin consola, qué registros VERI*FACTU tiene el local y enviarlos al entorno de pruebas de la AEAT con un botón.

**Piezas:**

- Migración `20261219140000_abc_verifactu_f3c_panel_qa.sql`, aplicada en QA como versión `20261218075527`. Crea la función de solo lectura `public.abc_verifactu_qa_estado_local(empresa, local, límite)`.
  - Exige sesión y la capacidad `ABC_EMISOR_CAMBIAR`. Si falta, responde `SIN_PERMISO`.
  - Devuelve el obligado con el NIF recortado a los 3 últimos caracteres, el control de flujo, los últimos registros con su estado, CSV y aviso, y los 5 últimos envíos.
  - Nunca devuelve la cadena completa, el desglose, la huella completa ni los datos del fabricante.
  - No la puede ejecutar el rol anónimo.
- Panel en Configuración del local → Fiscalidad y AEAT (`VerifactuPanelQa` en `fuente.js` y en la fuente recuperada):
  - Solo aparece en vista previa QA (`modoFiscalQa`).
  - El botón «Enviar a la AEAT (pruebas)» llama únicamente a `verifactu-worker-qa` en modo `AEAT_PRUEBAS`.
  - El botón está desactivado si no hay pendientes, si la AEAT pide esperar (muestra la cuenta atrás) o si el flujo está detenido.
  - Muestra la etiqueta «Sin validez fiscal».
- Pruebas:
  - `tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs`, sección 10: permisos, NIF recortado, campos que no deben salir, orden y resumen.
  - `tests/fiscal/verifactu-panel-qa-static-contract.mjs`.

**Prueba grabada en el navegador** (vista previa servida en local, sin publicar nada; cuenta QA pm07; local QA-A2 apuntando un rato a la entidad de pruebas):

1. Venta rápida de «Agua 50 cl (QA)» por 0,99 € en efectivo. El servidor emitió VF-PRUEBAS-000002 con su huella encadenada.
2. El panel la mostró «Pendiente de enviar» (1 pendiente, 1 aceptado).
3. Tras pulsar «Enviar a la AEAT (pruebas)», la AEAT de pruebas respondió **Correcto**, sin avisos, con CSV `A-FN5KGSFRVEAU6H` y respuesta en 1,4 s. El panel pasó a «Aceptado por la AEAT» y mostró la espera de 60 s que pide la AEAT.

El vídeo y las capturas se entregaron al propietario por el chat. No se guardan en el repositorio porque muestran datos reales del obligado.

**Incidencias encontradas durante la prueba:**

- El terminal de prueba «QA terminal A2» tiene un id que no es un UUID con versión (`c0000000-0000-0000-0000-…`). El TPV se niega a guardar el contexto de la cuenta con ese id y muestra «El contexto guardado de la cuenta o el pedido no es válido». El cobro se registra, pero la factura no llega a emitirse.
  - Para la grabación se usó el terminal «QA PR244 terminal válido».
  - Queda pendiente decidir si se corrige el dato de prueba o si el TPV debe avisar antes de cobrar.
- Un intento anterior de la grabación dejó por ese motivo un cobro de 0,99 € sin factura. Se emitió después, como VF-PRUEBAS-000003, para poder cerrar la caja. Ese registro **sigue pendiente de enviar**. En el próximo envío lo más probable es que la AEAT lo acepte con el aviso 2004, porque ya han pasado más de 240 s desde que se generó.

**Estado de QA al terminar:**

- QA-A2 vuelve a su entidad normal y el producto Agua también.
- La sesión de caja de la prueba está cerrada sin diferencia: 1,98 € contados y esperados.
- No quedan pagos pendientes.
- La huella de QA-A1 no ha cambiado (`…bae0/98`).

## 11. Pasos siguientes

1. El propietario borra los secretos `VERIFACTU_QA_CERT_PEM` y `VERIFACTU_QA_KEY_PEM` cuando ya no se necesiten más pruebas.
2. Fase 4: envío automático justo después de cada venta y avisos en pantalla del estado de la cola. **Hecha y probada en QA el 18/12** ([fase 4](D6_VERIFACTU_PROPIO_FASE4_2026-12-18.md)).
3. Fases 5 y 6: subsanación y anulaciones; declaración responsable y paso a producción.

Producción no se toca en esta fase.
