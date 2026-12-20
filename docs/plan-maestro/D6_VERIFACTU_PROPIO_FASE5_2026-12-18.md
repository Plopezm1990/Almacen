# D6 · VERI*FACTU propio: fase 5, subsanación y anulaciones (18/12/2026)

**Estado:** el código y las pruebas están terminados en la rama `claude/determined-noether-ezmebw`.

- La migración se aplicó en QA el 18/12 (versión registrada `20261218105118`).
- La versión 6 de `verifactu-worker-qa` está desplegada en QA.
- La prueba en el navegador funcionó: la AEAT de pruebas aceptó una subsanación y una anulación.
- No se ha tocado producción.

Antecedentes: [fase 4](D6_VERIFACTU_PROPIO_FASE4_2026-12-18.md).

## 1. Qué resuelve

Hasta la fase 4, un registro rechazado o aceptado con errores no se podía corregir, y una factura no se podía anular. La fase 5 añade dos acciones en el panel «VERI*FACTU (pruebas)»:

- **Subsanar**: vuelve a enviar los datos de una factura para corregir el registro.
- **Anular**: comunica a la AEAT que la factura queda anulada.

Ninguna de las dos cambia importes. Si hay que cambiar un importe, hace falta una factura rectificativa, que no forma parte de esta fase.

## 2. Reglas de la AEAT

La fuente es el documento oficial «Validaciones y errores» de VERI*FACTU (versión 1.2.2, anexo 6).

**Altas:**

| Operación | `Subsanacion` | `RechazoPrevio` | Cuándo |
|---|---|---|---|
| Alta normal | N u omitido | N u omitido | Primer envío |
| Alta de subsanación | S | N u omitido | El registro ya existe en la AEAT |
| Alta por rechazo | S | X | El original fue rechazado y no existe en la AEAT |
| Alta por rechazo de subsanación | S | S | La subsanación anterior fue rechazada |

`RechazoPrevio` X o S exige `Subsanacion` S.

**Anulaciones:**

| Operación | `SinRegistroPrevio` | `RechazoPrevio` |
|---|---|---|
| Anulación normal | — | — |
| Anulación por rechazo | — | S |
| Anulación sin registro previo | S | — |
| Las dos cosas | S | S |

En una anulación, `RechazoPrevio` solo admite S o N.

El aviso 2004 (fecha y hora de generación) no obliga a subsanar.

## 3. Diseño

- Cada subsanación o anulación es un **registro nuevo** de la cadena: tiene huella propia, su propia fecha y hora de generación, y se encadena al último registro. Los registros anteriores no se modifican.
- El servidor decide las marcas. La función privada `private.abc_verifactu_qa_operativa` mira el historial de la factura y calcula qué se puede hacer y con qué marcas. El navegador no las elige.
- Solo se puede actuar sobre el **último** registro de una factura, y solo cuando todos sus registros tienen ya una respuesta final de la AEAT.
- Motivos por los que una acción no está disponible: `NO_ENCONTRADO`, `HAY_UN_REGISTRO_POSTERIOR`, `ESPERANDO_RESPUESTA`, `NIF_CAMBIADO`, `ANULADA`.
- Una subsanación copia los importes del último alta de la factura y el nombre legal actual de la entidad.
- Un lote nunca lleva dos registros de la misma factura. El trabajador también lo comprueba (`VF_FACTURA_REPETIDA_EN_LOTE`).
- El reintento de rechazados de la fase 3b solo reinicia registros que siguen siendo el último de su factura.
- Si la AEAT responde que una anulación está duplicada porque la factura ya estaba anulada, cuenta como aceptada.
- Cada acción guarda quién la pidió y el motivo escrito por el usuario (de 3 a 200 caracteres). Requiere el permiso `ABC_EMISOR_CAMBIAR`.

## 4. Piezas

### Migración `20261219160000_abc_verifactu_f5_subsanacion_anulacion_qa.sql`

- `abc_verifactu_registros`:
  - `registro_id` admite nulo (una acción no nace de una venta);
  - columnas nuevas `subsanacion`, `rechazo_previo`, `sin_registro_previo`, `registro_corregido_id`, `motivo_usuario` y `solicitado_por`;
  - restricciones: tipo ALTA o ANULACION; datos completos según el tipo; origen (venta o corrección, nunca las dos); seguimiento obligatorio en las acciones; marcas válidas.
- Funciones:
  - `private.abc_verifactu_cadena_anulacion` (huella de anulación);
  - `private.abc_verifactu_verificar_cadena`, que ahora entiende los dos tipos;
  - `private.abc_verifactu_qa_operativa` y `private.abc_verifactu_qa_crear_seguimiento`;
  - públicas `abc_verifactu_qa_subsanar` y `abc_verifactu_qa_anular`, solo para usuarios autenticados.
- Se redefinen `abc_verifactu_qa_reclamar_lote`, `abc_verifactu_qa_reintentar_rechazados` y `abc_verifactu_qa_estado_local`. El panel sigue sin recibir la cadena, el desglose ni la huella completa.

### Módulos compartidos (versión 6 del trabajador)

- `registro-xml.mjs`: escribe las marcas de alta y de anulación en el orden del esquema. Rechaza combinaciones no válidas (`VF_MARCA_INVALIDA`). Las marcas no cambian la huella.
- `trabajador.mjs`: construye altas y anulaciones según `tipo_registro`.
- `respuesta.mjs`: trata la anulación duplicada como aceptada.

### Panel

Cada fila muestra el tipo de registro, las marcas y el motivo. Los botones «Subsanar» y «Anular» solo aparecen cuando el servidor lo permite. Antes de enviar, una caja de confirmación pide el motivo. La anulación avisa de que no devuelve el dinero ni cambia el cobro.

## 5. Pruebas

- Contratos de XML, trabajador y respuesta: 20, 16 y 14 pruebas en verde. Las altas de subsanación y las anulaciones se validan contra el XSD oficial.
- PGlite (`verifactu-f3-cola-envio-pglite-contract.mjs`), sección 12, unas 40 comprobaciones:
  - marcas de cada caso;
  - permisos y motivo;
  - corte por factura en el lote;
  - integración con el trabajador y una AEAT simulada;
  - subsanación rechazada → `RechazoPrevio` S;
  - `NIF_CAMBIADO`;
  - anulación normal, por rechazo y sin registro previo;
  - restricciones, inmutabilidad, privilegios e idempotencia.
- Contrato estático del panel: 7 pruebas en verde.
- Batería completa: todo en verde salvo `tests/netlify-publish-boundary.mjs`, que falla siempre en este entorno.

## 6. Prueba en el navegador contra la AEAT de pruebas (18/12/2026)

QA-A2 se cambió temporalmente a la entidad de pruebas, con el envío automático desactivado.

1. **Subsanación** de `VF-PRUEBAS-000003`, que estaba aceptada con el aviso 2004. Se creó el registro n.º 5 con `Subsanacion` S. La AEAT respondió **Correcto** en 1,54 s, CSV `A-ERZKL3NYP4E4MU`.
2. **Anulación** de `VF-PRUEBAS-000004`, tras la espera de 60 s entre envíos. Se creó el registro n.º 6. La AEAT respondió **Correcto** en 1,23 s, CSV `A-RPLT4VWYJ3ATPZ`.
3. Después, `VF-PRUEBAS-000004` ya no ofrece ninguna acción.

El vídeo y las capturas se entregaron por el chat. No se guardan en el repositorio porque muestran datos reales del obligado.

## 7. Estado de QA al terminar

- QA-A2 volvió a su entidad normal.
- La cadena de la entidad de pruebas se verifica bien con 6 registros.
- No quedan sesiones abiertas.
- El envío automático está desactivado.
- La huella de QA-A1 no ha cambiado (`…bae0/98`).

## 8. Pendiente

- Incidencias (envíos que no se pudieron hacer a tiempo) y exportación de registros: hecho en la [fase 5b](D6_VERIFACTU_PROPIO_FASE5B_2026-12-18.md).
- El terminal «QA terminal A2» tiene un id que no es un UUID válido (ver la fase 3c, §10).
- El barrido `verifactu-qa-barrido` sigue programado en QA (ver la fase 4, §5).
- Borrar los secretos `VERIFACTU_QA_CERT_PEM` y `VERIFACTU_QA_KEY_PEM` cuando terminen las pruebas. Lo hace el propietario.
- Fase 6: declaración responsable y paso a producción. Necesita autorización expresa.
