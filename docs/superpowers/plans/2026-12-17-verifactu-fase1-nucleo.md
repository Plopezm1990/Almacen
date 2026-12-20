# VERI*FACTU propio — Fase 1: núcleo sin conexión — plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: usar superpowers:subagent-driven-development o superpowers:executing-plans para ejecutar este plan tarea a tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** construir y probar, sin red, sin certificados y sin tocar ninguna base de datos, las piezas puras del adaptador VERI*FACTU propio: huella oficial, XML del registro, sobre SOAP y lectura de la respuesta de la AEAT.

**Arquitectura:** módulos ESM puros en `fiscal/verifactu/`, sin dependencias, que funcionan igual en Node (pruebas) y en Deno (futuro worker de Supabase). Cada salida se contrasta con los ejemplos oficiales de la AEAT y con sus esquemas XSD, guardados en el repositorio y validados con `xmllint` sin red.

**Tecnología:** JavaScript ESM, Web Crypto (`globalThis.crypto.subtle`), `node:test`, `xmllint` (libxml2).

**Especificación:**
- `docs/plan-maestro/QR_FISCAL_REAL_AEAT_ESPECIFICACION_2026-10-27.md` (modalidad VERI*FACTU, §3.1, §4 y §8).
- `docs/plan-maestro/C07_D2_5_CONTRATO_ADAPTADOR_SANDBOX_2026-10-27.md` (interfaz y respuesta normalizada).
- `docs/plan-maestro/C07D_VARIANTE_PRODUCCION_SEGURA_2026-10-30.md` (reglas de producción).
- Fuentes oficiales AEAT: esquemas `SuministroLR.xsd`, `SuministroInformacion.xsd`, `RespuestaSuministro.xsd`, `SistemaFacturacion.wsdl` y «Especificaciones técnicas para la generación de la huella o hash» v0.1.2.

## Decisión de partida (D6, 17/12/2026)

Pedro elige la **opción B: adaptador VERI*FACTU propio con envío directo a la AEAT**. **No se facturará a ningún negocio real hasta que el programa esté completo.** Por tanto no hay prisa legal. El orden prioriza la exactitud, y la producción queda cerrada hasta la fase 6.

## Hoja de ruta completa (cada fase tendrá su propio plan)

| Fase | Qué produce | Toca | Necesita de Pedro |
|---|---|---|---|
| **1 · Núcleo sin conexión** (este plan) | Huella oficial, XML del registro, sobre SOAP y lectura de la respuesta, probados contra los XSD oficiales | Solo el repositorio | Nada |
| 2 · Cadena oficial en QA | Migración QA: registros C07-D con los campos AEAT (`tipo_factura`, `cuota_total`, `fecha_hora_huso_gen`, `huella_aeat`) y la cadena por obligado y SIF, calculados en el servidor con la fórmula de la fase 1 | Supabase QA | Autorizar la migración en QA |
| 3 · Envío al entorno de pruebas de la AEAT | Worker `verifactu-worker` con mTLS, cola idempotente, control de flujo (`TiempoEsperaEnvio`), clasificación ACCEPTED/REJECTED/UNKNOWN/RETRYABLE | Función del servidor en QA y endpoint `prewww1.aeat.es` | Un certificado electrónico de pruebas guardado por él mismo como secreto del servidor (nunca en el chat) |
| 4 · QR y ticket | QR cotejable con el endpoint de pruebas, rótulo «QR tributario:», mención VERI*FACTU, 30–40 mm, impresión real | Pantalla, PDF e impresora en QA | Impresora física para la prueba |
| 5 · Anulación, subsanación e incidencias | Registro de anulación, `Subsanacion`/`RechazoPrevio`, recuperación tras una respuesta desconocida, exportación | QA | Nada |
| 6 · Puerta de producción | Variante productiva sin datos de QA, declaración responsable del fabricante, activación con doble confirmación por empresa | Producción, con autorización expresa paso a paso | Declaración responsable firmada; datos y certificado de la primera empresa real |

## Restricciones globales

- Ningún módulo de `fiscal/verifactu/` abre conexiones de red, lee ficheros en tiempo de ejecución ni conoce certificados, claves o contraseñas.
- Algoritmo de huella: SHA-256; salida hexadecimal, **en mayúsculas**, de 64 caracteres; entrada codificada en UTF-8 (especificación de la huella, §2 y §5).
- Formato de la cadena de la huella: `nombreCampo=valor` unidos por `&`, en el orden oficial; los espacios al inicio y al final de cada valor se eliminan, y un campo vacío se escribe como `Nombre=` (especificación de la huella, §3).
- `IDVersion` = `1.0`; `TipoHuella` = `01`; `PrimerRegistro` = `S` (enumeraciones del XSD).
- Máximo 1000 `RegistroFactura` por envío (`SuministroLR.xsd`).
- Fechas de expedición en `DD-MM-YYYY`; `FechaHoraHusoGenRegistro` en `YYYY-MM-DDThh:mm:ss±hh:mm`, con el huso de `Europe/Madrid` por defecto.
- Importes con punto decimal y exactamente dos decimales (el mismo criterio que `fiscal/qr/aeat-qr.mjs`).
- Endpoints únicamente del WSDL oficial y fijos en el código; producción se rechaza salvo que se pida de forma explícita (en la fase 1 nunca se pide).
- Los errores llevan `code` con el prefijo `VF_` y mensaje en español, igual que `fail()` en `fiscal/qr/aeat-qr.mjs`.
- Cada prueba nueva se registra en `tests/ci/manifiesto_clasificacion.json` como `active_contract`/`node`, y `node .github/scripts/validar-manifiesto-ci.mjs` debe pasar.
- `xmllint` debe existir en la CI (las imágenes `ubuntu-24.04` traen `libxml2-utils`); si en la primera ejecución de la CI faltara, la Tarea 1 añade `sudo apt-get install -y libxml2-utils` al workflow que ejecuta las pruebas de contrato.
- Commits con los trailers de la sesión; sin PR hasta que Pedro lo pida.

## Foco de revisión

1. **Hora de verano/invierno:** un registro generado el 29/03 o el 25/10 debe llevar el huso correcto (`+01:00` o `+02:00`); un error ahí rompe la huella sin que se note. → prueba en la Tarea 2.
2. **Caracteres especiales en el nombre o la serie** (`&`, `<`, `"`, `ñ`, acentos): el XML debe escaparlos y la huella debe calcularse sobre el valor sin escapar. → prueba en la Tarea 3.
3. **Importes negativos o cero** (abonos, invitaciones): el XSD admite signo (`ImporteSgn12.2Type`); no se deben rechazar ni formatear como `-0.00`. → prueba en la Tarea 3.
4. **Respuesta que no se entiende** (HTML de error, SOAP truncado, 200 vacío): nunca se interpreta como aceptada ni como rechazada; el resultado es `UNKNOWN`. → prueba en la Tarea 5.
5. **Lote con dos obligados distintos:** se bloquea antes de construir el XML. → prueba en la Tarea 3.

---

### Tarea 1: Esquemas oficiales de la AEAT guardados y validables sin red

**Archivos:**
- Crear: `fiscal/verifactu/aeat/SuministroLR.xsd`, `SuministroInformacion.xsd`, `RespuestaSuministro.xsd`, `SistemaFacturacion.wsdl`, `xmldsig-core-schema.xsd` (copias exactas de las URL oficiales; en `SuministroInformacion.xsd` solo se cambia `schemaLocation` del import de xmldsig a `xmldsig-core-schema.xsd`).
- Crear: `fiscal/verifactu/aeat/FUENTES.md` (URL de origen, fecha de descarga, sha256 de cada fichero y la línea exacta cambiada).
- Crear: `fiscal/verifactu/esquemas.mjs`.
- Prueba: `tests/fiscal/verifactu-esquemas-contract.mjs`.
- Modificar: `tests/ci/manifiesto_clasificacion.json`.

**Interfaces:**
- Produce: `RUTA_ESQUEMAS: string` (ruta absoluta de `fiscal/verifactu/aeat/`, resuelta con `import.meta.url`) y `validarConXsd(xml: string, esquema: "SuministroLR.xsd" | "RespuestaSuministro.xsd"): { ok: boolean, errores: string[] }`, que escribe el XML en un fichero temporal y ejecuta `xmllint --nonet --noout --schema`. **Solo para pruebas**; ningún módulo de producción lo importa.

- [ ] **Paso 1: escribir la prueba que falla.** `test("los esquemas oficiales no se han alterado")` compara el sha256 de cada fichero con `FUENTES.md`. `test("compila sin red")` valida un `<x/>` y espera `ok:false` con un error que contenga `No matching global declaration`, no un error de carga. `test("el import de xmldsig es local")` comprueba que `SuministroInformacion.xsd` no contiene `http://www.w3.org/TR/xmldsig-core/`.
- [ ] **Paso 2: ejecutarla y verla fallar.** `node --test tests/fiscal/verifactu-esquemas-contract.mjs` → FAIL (no existe el módulo).
- [ ] **Paso 3: descargar los ficheros, hacer el único cambio de `schemaLocation` y crear `FUENTES.md` y `esquemas.mjs`.**
- [ ] **Paso 4: ejecutar la prueba.** Esperado: PASS 3/3.
- [ ] **Paso 5: registrar la prueba en el manifiesto, ejecutar `node .github/scripts/validar-manifiesto-ci.mjs` (debe pasar) y hacer commit.**

### Tarea 2: Huella oficial y fecha con huso

**Archivos:**
- Crear: `fiscal/verifactu/huella.mjs`.
- Prueba: `tests/fiscal/verifactu-huella-contract.mjs`.
- Modificar: `tests/ci/manifiesto_clasificacion.json`.

**Interfaces:**
- Produce:
  - `cadenaHuellaAlta({ idEmisorFactura, numSerieFactura, fechaExpedicionFactura, tipoFactura, cuotaTotal, importeTotal, huellaAnterior, fechaHoraHusoGenRegistro }): string`
  - `cadenaHuellaAnulacion({ idEmisorFacturaAnulada, numSerieFacturaAnulada, fechaExpedicionFacturaAnulada, huellaAnterior, fechaHoraHusoGenRegistro }): string`
  - `calcularHuella(cadena: string): Promise<string>` (64 caracteres hexadecimales en mayúsculas)
  - `formatearFechaHoraHuso(fecha: Date, zona = "Europe/Madrid"): string`
- Todos los valores son `string`; `huellaAnterior` puede ser `""` o `null` (primer registro).

- [ ] **Paso 1: escribir la prueba que falla con los tres ejemplos oficiales.**

```js
const alta1 = { idEmisorFactura: "89890001K", numSerieFactura: "12345678/G33", fechaExpedicionFactura: "01-01-2024",
  tipoFactura: "F1", cuotaTotal: "12.35", importeTotal: "123.45", huellaAnterior: "", fechaHoraHusoGenRegistro: "2024-01-01T19:20:30+01:00" };
assert.equal(cadenaHuellaAlta(alta1),
  "IDEmisorFactura=89890001K&NumSerieFactura=12345678/G33&FechaExpedicionFactura=01-01-2024&TipoFactura=F1&CuotaTotal=12.35&ImporteTotal=123.45&Huella=&FechaHoraHusoGenRegistro=2024-01-01T19:20:30+01:00");
assert.equal(await calcularHuella(cadenaHuellaAlta(alta1)), "3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60");
// Caso 2: numSerieFactura "12345679/G34", huellaAnterior = la de arriba, fecha "2024-01-01T19:20:35+01:00"
//   → "F7B94CFD8924EDFF273501B01EE5153E4CE8F259766F88CF6ACB8935802A2B97"
// Caso 3 (anulación de 12345679/G34, huellaAnterior = caso 2, "2024-01-01T19:20:40+01:00")
//   → "177547C0D57AC74748561D054A9CEC14B4C4EA23D1BEFD6F2E69E3A388F90C68"
```

  Más: `" 12345678/G33 "` produce la misma cadena que sin espacios; `huellaAnterior: null` equivale a `""`; `formatearFechaHoraHuso(new Date("2026-01-15T10:00:00Z"))` es `"2026-01-15T11:00:00+01:00"` y `formatearFechaHoraHuso(new Date("2026-07-15T10:00:00Z"))` es `"2026-07-15T12:00:00+02:00"`; el cambio de hora (`2026-03-29T00:59:59Z` → `+01:00`, `2026-03-29T01:00:00Z` → `+02:00`); falta un campo obligatorio → error `VF_CAMPO_REQUERIDO`.
- [ ] **Paso 2: ejecutarla y verla fallar.** `node --test tests/fiscal/verifactu-huella-contract.mjs` → FAIL.
- [ ] **Paso 3: implementar en `fiscal/verifactu/huella.mjs`.** `calcularHuella` usa `crypto.subtle.digest("SHA-256", new TextEncoder().encode(cadena))`. `formatearFechaHoraHuso` saca las partes y el desfase con `Intl.DateTimeFormat("en-GB", { timeZone, timeZoneName: "longOffset", hourCycle: "h23", ... })`; `GMT` sin desfase equivale a `+00:00`.
- [ ] **Paso 4: ejecutar la prueba.** Esperado: PASS; y también con `TZ=America/New_York` y `TZ=UTC` (el resultado no depende de la zona de la máquina).
- [ ] **Paso 5: manifiesto, validador y commit.**

### Tarea 3: XML del registro de alta, de anulación y del envío

**Archivos:**
- Crear: `fiscal/verifactu/registro-xml.mjs`.
- Prueba: `tests/fiscal/verifactu-registro-xml-contract.mjs`.
- Modificar: `tests/ci/manifiesto_clasificacion.json`.

**Interfaces:**
- Consume: `cadenaHuellaAlta`, `cadenaHuellaAnulacion`, `calcularHuella` (Tarea 2); `validarConXsd` (Tarea 1, solo en la prueba).
- Produce:
  - `SISTEMA_INFORMATICO_LA_SUITE`: objeto congelado con `nombreRazon`, `nif`, `nombreSistemaInformatico: "L&A Suite"`, `idSistemaInformatico: "LA"`, `version`, `numeroInstalacion`, `tipoUsoPosibleSoloVerifactu: "S"`, `tipoUsoPosibleMultiOT: "S"`, `indicadorMultiplesOT: "S"`. `nombreRazon` y `nif` del fabricante los aporta Pedro en la fase 6; hasta entonces valen `"PENDIENTE FABRICANTE"` y `"00000000T"`, y `construirEnvio` exige `{ entorno: "PRUEBAS" }` mientras sigan así.
  - `construirRegistroAlta(datos): Promise<{ xml: string, huella: string, cadena: string, nifEmisor: string }>`, donde `datos` = `{ obligado: { nombreRazon, nif }, numSerieFactura, fechaExpedicionFactura, tipoFactura: "F1"|"F2"|"R5", descripcionOperacion, desglose: [{ claveRegimen: "01", calificacionOperacion: "S1", tipoImpositivo, baseImponible, cuotaRepercutida }], cuotaTotal, importeTotal, anterior: null | { idEmisorFactura, numSerieFactura, fechaExpedicionFactura, huella }, fechaHoraHusoGenRegistro }`.
  - `construirRegistroAnulacion(datos): Promise<{ xml, huella, cadena, nifEmisor }>`, donde `datos` = `{ factura: { idEmisorFactura, numSerieFactura, fechaExpedicionFactura }, anterior, fechaHoraHusoGenRegistro }`.
  - `construirEnvio({ obligado, registros: Array<{ xml, nifEmisor }>, entorno: "PRUEBAS" }): string` (cada `nifEmisor` debe ser igual a `obligado.nif`), que genera el documento `sum:RegFactuSistemaFacturacion` completo, con `Cabecera/ObligadoEmision` y un `RegistroFactura` por registro.
- Prefijos: `sum` = SuministroLR, `sum1` = SuministroInformacion (las URL exactas de `targetNamespace` de los XSD).

- [ ] **Paso 1: escribir la prueba que falla.**
  - Un F2 de 2 líneas de IVA (10 % y 21 %) envuelto con `construirEnvio` pasa `validarConXsd(xml, "SuministroLR.xsd").ok === true`.
  - El primer registro lleva `<sum1:PrimerRegistro>S</sum1:PrimerRegistro>`; el segundo lleva `RegistroAnterior` con la huella del primero.
  - La huella del XML es igual a `calcularHuella(cadenaHuellaAlta(...))` con los mismos valores.
  - Un nombre `Bar "Peña" & <Cía>` sale escapado en el XML, el XSD lo acepta y la cadena de la huella contiene el texto sin escapar.
  - Un importe `-5.00` y otro `0.00` validan contra el XSD.
  - 1001 registros → `VF_LOTE_DEMASIADO_GRANDE`.
  - Registros de dos NIF distintos → `VF_LOTE_MEZCLADO`.
  - `entorno: "PRODUCCION"` → `VF_PRODUCCION_BLOQUEADA`.
  - Una anulación encadenada valida contra el XSD.
- [ ] **Paso 2: ejecutarla y verla fallar.**
- [ ] **Paso 3: implementar.** Los elementos van en el orden exacto de `RegistroFacturacionAltaType` y `RegistroFacturacionAnulacionType`. Se escapa `& < > " '`. Sin dependencias.
- [ ] **Paso 4: ejecutar la prueba.** Esperado: PASS.
- [ ] **Paso 5: manifiesto, validador y commit.**

### Tarea 4: Sobre SOAP y catálogo de endpoints

**Archivos:**
- Crear: `fiscal/verifactu/transporte.mjs`.
- Prueba: `tests/fiscal/verifactu-transporte-contract.mjs`.
- Modificar: `tests/ci/manifiesto_clasificacion.json`.

**Interfaces:**
- Consume: `construirEnvio` (Tarea 3).
- Produce:
  - `VERIFACTU_ENDPOINTS` (congelado):
    - `PRUEBAS.certificado` = `https://prewww1.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP`
    - `PRUEBAS.sello` = `https://prewww10.aeat.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP`
    - `PRODUCCION.certificado` = `https://www1.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP`
    - `PRODUCCION.sello` = `https://www10.agenciatributaria.gob.es/wlpl/TIKE-CONT/ws/SistemaFacturacion/VerifactuSOAP`
  - `endpointVerifactu(entorno: "PRUEBAS"|"PRODUCCION", tipoCertificado: "certificado"|"sello", opciones = {}): string`. `PRODUCCION` sin `opciones.permitirProduccion === true` → `VF_PRODUCCION_BLOQUEADA`.
  - `envolverSoap(xmlEnvio: string): string`, con sobre SOAP 1.1 (`http://schemas.xmlsoap.org/soap/envelope/`), `Header` vacío y el envío dentro de `Body`.
  - `cabecerasPeticion(): { "Content-Type": "text/xml; charset=utf-8", SOAPAction: "\"\"" }`.

- [ ] **Paso 1: escribir la prueba que falla.** Los cuatro endpoints coinciden con los `location` de `VerifactuSOAP` en `fiscal/verifactu/aeat/SistemaFacturacion.wsdl` (se leen del fichero en la prueba); un entorno desconocido → `VF_ENTORNO_DESCONOCIDO`; `PRODUCCION` sin permiso → `VF_PRODUCCION_BLOQUEADA`; el cuerpo de `envolverSoap` empieza por `<soapenv:Envelope` y contiene el envío íntegro; el módulo no contiene `fetch(` (prueba estática sobre el fichero).
- [ ] **Paso 2: verla fallar.**
- [ ] **Paso 3: implementar.**
- [ ] **Paso 4: PASS.**
- [ ] **Paso 5: manifiesto, validador y commit.**

### Tarea 5: Lectura de la respuesta de la AEAT y resultado normalizado

**Archivos:**
- Crear: `fiscal/verifactu/respuesta.mjs`.
- Crear: `tests/fiscal/fixtures/verifactu/` con `correcto.xml`, `aceptado-con-errores.xml`, `incorrecto.xml`, `duplicado-correcta.xml`, `duplicado-anulada.xml`, `parcialmente-correcto.xml` (2 líneas), `soap-fault.xml`, `html-error.html` y `truncado.xml`. Cada uno es un sobre SOAP escrito a mano; el `RespuestaRegFactuSistemaFacturacion` de los válidos tiene que pasar el XSD.
- Prueba: `tests/fiscal/verifactu-respuesta-contract.mjs`.
- Modificar: `tests/ci/manifiesto_clasificacion.json`.

**Interfaces:**
- Produce:
  - `interpretarRespuesta(texto: string): { estadoEnvio: "Correcto"|"ParcialmenteCorrecto"|"Incorrecto"|null, csv: string|null, tiempoEsperaSegundos: number|null, lineas: Array<{ numSerieFactura, tipoOperacion, estadoRegistro, codigoError, descripcionError, duplicado: null | { estado: "Correcta"|"AceptadaConErrores"|"Anulada", idPeticion } , outcome }>, fault: null | { codigo, mensaje }, outcome }`. Lee las etiquetas por su nombre local, sin depender del prefijo, y sin dependencias.
  - `outcomeLinea(linea)`: `Correcto` → `ACCEPTED`; `AceptadoConErrores` → `ACCEPTED_WITH_ERRORS`; `Incorrecto` con duplicado `Correcta` → `ACCEPTED`; con duplicado `AceptadaConErrores` → `ACCEPTED_WITH_ERRORS`; con duplicado `Anulada` → `REJECTED`; `Incorrecto` sin duplicado → `REJECTED`.
  - `outcome` global: un SOAP Fault → `REJECTED`; un texto que no se puede interpretar (HTML, truncado, vacío) → `UNKNOWN`; en otro caso, el peor de sus líneas.
  - `clasificarFalloTransporte({ httpStatus?: number, errorRed?: "TIMEOUT"|"RESET"|"DNS"|"TLS", enviado: boolean }): "RETRYABLE"|"UNKNOWN"|"REJECTED"`: no enviado → `RETRYABLE`; enviado y sin respuesta (`TIMEOUT`/`RESET`) → `UNKNOWN`; 5xx → `RETRYABLE`; 4xx → `REJECTED`; `TLS` → `REJECTED` (problema de certificado: no se reintenta en bucle).
  - `sanearMensaje(texto: string): string`: quita bloques `-----BEGIN ...-----`, cadenas base64 de 200 caracteres o más y NIF/NIE (`/\b[0-9XYZ]\d{7}[A-Z]\b|\b[A-HJ-NP-SUVW]\d{7}[0-9A-J]\b/`); recorta a 500 caracteres.

- [ ] **Paso 1: escribir la prueba que falla.** Un caso por fixture con el `outcome` esperado de la tabla anterior; `tiempoEsperaSegundos` de `correcto.xml` = 60; `csv` leído; `UNKNOWN` jamás pasa a `ACCEPTED` ni a `REJECTED`; `sanearMensaje` elimina un PEM de ejemplo y el NIF `89890001K`.
- [ ] **Paso 2: verla fallar.**
- [ ] **Paso 3: implementar.**
- [ ] **Paso 4: PASS.**
- [ ] **Paso 5: manifiesto, validador, batería completa (`bateria.sh`: el único fallo esperado sigue siendo `tests/netlify-publish-boundary.mjs`) y commit.**

### Tarea 6: Registro de la decisión y cierre de la fase 1

**Archivos:**
- Modificar: `docs/rediseno/auditoria-tpv/MATRIZ_ESTADO_TPV_2026-12-12.md` (filas P-04 y D6: «Decidido 17/12: opción B; sin facturación real hasta completar el programa; fase 1 en curso o terminada»).
- Crear: `docs/plan-maestro/D6_VERIFACTU_PROPIO_FASE1_2026-12-17.md` (qué se ha construido, pruebas y resultados, fuentes oficiales con sha256, y lo que **no** hace: no hay red, ni certificado, ni base de datos, ni producción).

- [ ] **Paso 1: escribir ambos documentos con los resultados reales de las Tareas 1–5.**
- [ ] **Paso 2: `node .github/scripts/validar-manifiesto-ci.mjs` y batería → mismos resultados que en la Tarea 5.**
- [ ] **Paso 3: commit y push a `claude/determined-noether-ezmebw`.** Sin PR hasta que Pedro lo pida.
