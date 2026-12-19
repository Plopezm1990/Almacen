# D6 · VERI*FACTU propio: paso 6d, camino a producción (19/12/2026)

**Estado:** parte 1 terminada en la rama `claude/determined-noether-ezmebw` y aplicada en QA el 19/12.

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

Pendiente antes de la opción B: comprobar en las fuentes oficiales si una persona física, como productor, puede firmar el acuerdo de colaboración social.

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

## 4. Lo que falta del paso 6d

| Parte | Qué | Necesita |
|---|---|---|
| **2. Pantalla del administrador** | Ver el estado, encender y apagar con la frase escrita, activar un negocio escribiendo su NIF, desactivarlo, enviar a mano. Firmar la declaración de producción (el servidor ya solo se lo permite al administrador). | Nada nuevo; se prueba en QA sin encender nada |
| **3. QR de producción** | El ticket muestra la dirección de cotejo de producción si el negocio está activado y el interruptor encendido. | Nada nuevo |
| **4. Envío automático de producción** | Igual que el de pruebas (fase 4), con su propio token y su propio barrido, apagado por defecto. | Nada nuevo |
| **5. Llevar el motor a producción** | Versión de producción de las migraciones 2 a 6d (sin la dirección del trabajador de QA y sin el barrido de cada minuto hasta activarlo), ensayada antes en una copia local de producción. Activar pg_net y pg_cron. Desplegar `verifactu-worker`. Todo con el interruptor apagado. | **Autorización expresa del propietario** para cada cosa que se haga en producción |
| **6. Antes del primer negocio** | El propietario firma la declaración de producción, guarda el certificado del negocio como secreto y enciende el interruptor. | Decisión 3 y autorización |
