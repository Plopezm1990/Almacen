# D6 · VERI*FACTU propio — Fase 1: núcleo sin conexión — 17/12/2026

**Estado:** terminada en la rama `claude/determined-noether-ezmebw`. Sin PR.
**Qué no se ha tocado:** ni QA, ni producción, ni la AEAT, ni ningún certificado. No hay conexiones de red en el código nuevo.
**Plan:** [docs/superpowers/plans/2026-12-17-verifactu-fase1-nucleo.md](../superpowers/plans/2026-12-17-verifactu-fase1-nucleo.md)

## 1. La decisión

El 17/12/2026 el propietario elige la **opción B**: un adaptador VERI*FACTU propio de L&A Suite, que envía los registros directamente a la AEAT. **No se facturará a ningún negocio real hasta que el programa esté completo.**

Así, el calendario legal no condiciona el trabajo. El RDL 43/2026 (BOE del 25/11/2026) fija el 6/10/2028, pendiente de convalidación. Si decae, vuelven el 1/1/2027 y el 1/7/2027.

Comprobación de producción del 17/12, solo con consultas de lectura:

- El esquema C07-D está aplicado: 7 tablas y 47 funciones fiscales.
- No hay ninguna configuración de emisión, adaptador, serie, documento emitido, registro ni elemento en la cola.
- La única entidad fiscal es simulada y no tiene NIF.

Producción sigue cerrada por defecto.

## 2. Qué se ha construido

Son módulos puros en `fiscal/verifactu/`, sin dependencias. Funcionan igual en Node (pruebas) y en Deno (el futuro worker del servidor).

| Módulo | Qué hace | Prueba |
|---|---|---|
| `aeat/` + `esquemas.mjs` | Copias exactas de los XSD y del WSDL oficiales, con el sha256 en `FUENTES.md`. `validarConXsd` (solo para pruebas) valida con `xmllint` sin red | `tests/fiscal/verifactu-esquemas-contract.mjs` (3) |
| `huella.mjs` | Cadena y huella SHA-256 de alta y de anulación según la especificación oficial v0.1.2. Fecha con huso de Madrid | `tests/fiscal/verifactu-huella-contract.mjs` (11) |
| `registro-xml.mjs` | `RegistroAlta` (F1, F2, R5), `RegistroAnulacion` y el envío `RegFactuSistemaFacturacion` completo, en el orden exacto del XSD | `tests/fiscal/verifactu-registro-xml-contract.mjs` (15) |
| `transporte.mjs` | Las cuatro direcciones del WSDL, congeladas. Producción bloqueada salvo permiso explícito. Sobre SOAP 1.1 | `tests/fiscal/verifactu-transporte-contract.mjs` (7) |
| `respuesta.mjs` | Lee la respuesta de la AEAT y la convierte en ACCEPTED, ACCEPTED_WITH_ERRORS, REJECTED o UNKNOWN. Clasifica los fallos de red y limpia los mensajes | `tests/fiscal/verifactu-respuesta-contract.mjs` (13) |

## 3. Pruebas y resultados

- **Huella:** se reproducen exactamente los tres ejemplos oficiales de la AEAT:
  - `3C464DAF…8F12F60` (primer alta);
  - `F7B94CFD…802A2B97` (alta encadenada);
  - `177547C0…88F90C68` (anulación).

  El resultado es el mismo con las zonas horarias UTC, Madrid, Nueva York y Tokio, y en los cambios de hora de marzo y octubre.
- **XML:** los envíos generados pasan el XSD oficial `SuministroLR.xsd`. Se comprobó que la validación detecta los errores: con `CuotaTotal` e `ImporteTotal` cambiados de orden, o con `TipoHuella` igual a `02`, el XSD rechaza el XML. Los casos cubiertos son:
  - un F2 con IVA al 10 % y al 21 %;
  - un encadenamiento de dos registros;
  - una anulación;
  - nombres con `&`, `<`, `"`, `ñ` y acentos;
  - importes negativos y cero.
- **Bloqueos:**
  - más de 1000 registros por envío;
  - un envío vacío;
  - registros de dos obligados distintos en el mismo envío;
  - el entorno de producción;
  - un importe mal formado, incluido `-0.00`;
  - más de 12 líneas de IVA;
  - fechas imposibles (31-02) y una `FechaHoraHusoGenRegistro` sin huso o mal formada (añadido en la revisión final).
- **Respuesta:** 9 respuestas de ejemplo. Las 6 válidas pasan el XSD oficial `RespuestaSuministro.xsd`. Una respuesta HTML, truncada, vacía, con un estado desconocido o sin líneas da siempre `UNKNOWN`, nunca aceptado ni rechazado.
- **Manifiesto de la CI:** 5 pruebas nuevas activas (455 en total, 438 activas). `validar-manifiesto-ci.mjs` pasa.
- **Batería local completa:** 380 pruebas; solo falla `tests/netlify-publish-boundary.mjs`, el fallo esperado de siempre porque necesita Tailwind (§6).

## 4. Lo que la fase 1 no hace

- No envía nada a la AEAT, ni siquiera al entorno de pruebas (fase 3).
- No cambia la base de datos. La cadena C07-D de QA sigue calculando su hash con el snapshot completo; la fórmula oficial llegará en la fase 2.
- No genera el QR en el ticket (fase 4).
- La identidad del fabricante (`SISTEMA_INFORMATICO_LA_SUITE`) lleva marcadores: «PENDIENTE FABRICANTE» y el NIF `00000000T`. Se completa en la fase 6, con la declaración responsable. Mientras tanto, el envío solo admite el entorno `PRUEBAS`.

## 5. Siguientes fases

| Fase | Qué | Qué hace falta del propietario |
|---|---|---|
| 2 | Cadena oficial en QA: los registros guardan los campos AEAT y la huella oficial | Autorizar la migración en QA |
| 3 | Envío al entorno de pruebas de la AEAT con certificado (mTLS), cola idempotente y tiempos de espera | Un certificado de pruebas, guardado por él como secreto del servidor |
| 4 | QR cotejable en pantalla, PDF e impresora | Una impresora física |
| 5 | Anulación, subsanación, incidencias y exportación | — |
| 6 | Producción: declaración responsable y activación empresa por empresa con doble confirmación | Firma y datos de la primera empresa real |

## 6. Batería local

Ejecución del 17/12/2026 sobre `47b63b7`: 380 pruebas (las 375 de la batería anterior más las 5 nuevas). Único fallo: `tests/netlify-publish-boundary.mjs`, que es el fallo esperado porque necesita Tailwind instalado. La CI de GitHub se comprobará al subir la rama.
