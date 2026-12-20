# D6 · VERI*FACTU propio: paso 6a, QR tributario del ticket (18/12/2026)

**Estado:** el código y las pruebas están terminados en la rama `claude/determined-noether-ezmebw`.

- La migración se aplicó en QA el 18/12 (versión registrada `20261218132434`).
- La prueba en el navegador funcionó: el QR del ticket se lee bien y el cotejo de la AEAT de pruebas encontró la factura.
- No se ha tocado producción.

Antecedentes: [diseño de la fase 6](D6_VERIFACTU_PROPIO_FASE6_DISENO_2026-12-18.md), [fase 5b](D6_VERIFACTU_PROPIO_FASE5B_2026-12-18.md).

## 1. Qué resuelve

Hasta ahora el ticket usaba el QR del simulador antiguo (serie TPV), que no estaba unido al registro VERI*FACTU. Con el paso 6a, el QR se construye con los datos del registro que se envió a la AEAT:

- mismo NIF del emisor;
- misma serie y número;
- misma fecha de expedición;
- mismo importe total.

Así, quien escanee el QR puede comprobar en la sede de la AEAT que la factura existe.

## 2. Fuentes

- Orden HAC/1177/2024:
  - **Arts. 20 y 21:** el QR mide entre 30 y 40 mm y sigue la norma ISO/IEC 18004:2015 con corrección de errores de nivel M.
  - La leyenda es «VERI*FACTU» o «Factura verificable en la sede electrónica de la AEAT».
- Especificación del QR de la AEAT (v0.5.0):
  - URL de pruebas `https://prewww2.aeat.es/wlpl/TIKE-CONT/ValidarQR`.
  - Cuatro parámetros codificados en UTF-8: `nif`, `numserie`, `fecha` (DD-MM-AAAA) e `importe` (con punto). `formato` e `idioma` nunca van dentro del QR.
  - El QR va al principio de la factura, con «QR tributario:» encima y la leyenda justo debajo, en una letra no menor que la del resto.
  - El margen blanco alrededor es de 2 mm como mínimo.

## 3. Diseño

- **Módulo `fiscal/qr/aeat-qr.mjs`:**
  - `AEAT_QR_ENDPOINTS` guarda las dos URL, la de pruebas y la de producción.
  - `buildVerifactuTicketQr` valida los cuatro datos y devuelve la URL de pruebas con sus rótulos.
  - Hoy rechaza el entorno de producción (`QR_PRODUCCION_BLOQUEADA`). Se abrirá en el paso 6d, junto con el trabajador de producción.
- **Función `abc_verifactu_qa_qr_ticket(empresa, local, venta fiscal)`:**
  - Solo lectura.
  - Exige permiso de cobro, de caja o de emisor en ese local.
  - Busca el documento de la venta y su registro de alta original: tras una subsanación, el QR sigue siendo el de la factura original.
  - Devuelve NIF, número, fecha, importe, estado del envío y si la factura está anulada.
  - No devuelve la huella ni datos de la cadena.
  - Si la venta no tiene registro VERI*FACTU encadenado, responde `SIN_DOCUMENTO`, `SIN_REGISTRO` o `NO_VERIFACTU`.
- **Ticket (`fuente.js`):**
  - El componente `QrVerifactuTicket` es lo primero de la zona de impresión.
  - Muestra «QR tributario:», el QR y «VERI*FACTU», con la misma letra (12 px, negrita).
  - En pruebas añade «Entorno de pruebas de la AEAT · sin validez fiscal». Si la factura está anulada, lo avisa.
  - El QR mide 35 mm en pantalla y al imprimir, con un margen de 4 módulos.
  - Cuando hay QR VERI*FACTU, se oculta el QR del simulador antiguo.
  - Si la venta no es VERI*FACTU, no se muestra nada nuevo y el ticket queda como antes.
- **Impresión:** espera hasta 4 s a que el QR termine de prepararse antes de abrir el diálogo de impresión.
- **Ambos caminos:** la venta rápida y la reimpresión desde el historial pasan el id de la venta fiscal al ticket.

## 4. Pruebas

| Prueba | Resultado |
|---|---|
| `tests/fiscal/aeat-qr-contract.mjs`: URL desde el registro, producción bloqueada, entradas inválidas, lectura de la matriz dibujada con jsQR | 11/11 |
| `tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs`, §14: datos exactos, sin huella, anulada, subsanada, sin registro, otro local, anónimo, emisor, idempotente, cadena válida (15 comprobaciones) | PASS |
| `tests/fiscal/verifactu-qr-ticket-static-contract.mjs` (nueva): sincronía de las fuentes, orden de los rótulos, QR lo primero, 35 mm, espera de impresión, los dos caminos y fallo sin romper el ticket | 8/8 |
| Pruebas del QR que ya existían (ticket, matriz, vista previa, hardware) | Sin cambios, todas pasan |
| Batería completa | 409; solo falla la esperada `tests/netlify-publish-boundary.mjs` |

## 5. Prueba real en QA y en la AEAT de pruebas

La caja física activa de QA-A2 tenía una sesión abierta por otra sesión de trabajo. Para no tocarla, la prueba no hizo una venta nueva: usó una factura VERI*FACTU ya aceptada.

1. TPV → «Ver historial completo» → venta de la factura `VF-PRUEBAS-000002` (aceptada por la AEAT de pruebas el 18/12) → «Ver ticket / reimprimir».
2. El ticket muestra lo primero «QR tributario:», el QR y «VERI*FACTU».
   - Mide 35 mm en pantalla y también al imprimir.
   - Se ocultó el QR del simulador antiguo.
3. Se leyó el QR desde la imagen de la pantalla con jsQR, como haría un móvil. El contenido es idéntico a la URL esperada: `numserie=VF-PRUEBAS-000002&fecha=18-12-2026&importe=0.99`.
4. Con la URL leída se consultó el cotejo de la AEAT de pruebas, que respondió «Encontrada» (resultado `00`) con la misma serie, fecha e importe.
5. La factura anulada `VF-PRUEBAS-000004` mostró su QR con el aviso de anulada.

La función de QA se aplicó sin cambiar datos. El estado de QA tras la prueba:

- QA-A2 tiene activa su entidad normal.
- El envío automático está desactivado.
- La cadena de la entidad de pruebas se verifica bien con 7 registros.
- La huella de QA-A1 no ha cambiado (`…bae0/98`).

## 6. Pendiente

- Paso 6b: declaración responsable. Necesita la decisión 1 del diseño (productor: persona física o sociedad).
- El QR de producción se abre en el paso 6d.
- Lo pendiente de la [fase 5b](D6_VERIFACTU_PROPIO_FASE5B_2026-12-18.md) sigue igual.
