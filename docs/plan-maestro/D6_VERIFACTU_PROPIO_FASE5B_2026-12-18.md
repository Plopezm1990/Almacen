# D6 · VERI*FACTU propio: fase 5b, incidencias y exportación (18/12/2026)

**Estado:** el código y las pruebas están terminados en la rama `claude/determined-noether-ezmebw`.

- La migración se aplicó en QA el 18/12 (versión registrada `20261218111221`).
- La versión 7 de `verifactu-worker-qa` está desplegada en QA.
- La prueba en el navegador funcionó: la AEAT de pruebas aceptó un reenvío tras un corte simulado, y la exportación descargó un XML válido según el esquema oficial.
- No se ha tocado producción.

Antecedentes: [fase 5](D6_VERIFACTU_PROPIO_FASE5_2026-12-18.md).

## 1. Qué resuelve

Hasta ahora, si la AEAT no respondía (corte de conexión, servicio caído), los registros quedaban pendientes y nada avisaba. Tampoco había forma de sacar los registros del programa. La fase 5b añade:

- **Incidencias:** los registros que no se pudieron enviar a tiempo quedan marcados. El programa reintenta con esperas crecientes y el envío lleva la marca de incidencia que pide la AEAT.
- **Avisos:** el panel «VERI*FACTU (pruebas)» y el TPV indican cuántos registros faltan por enviar.
- **Exportación:** el panel descarga los registros de un periodo en el XML oficial y un resumen en CSV.

## 2. Fuentes

- Orden HAC/1177/2024, texto consolidado del BOE:
  - **Art. 16.4:** si no se puede remitir, hay que reenviar «en cuanto sea posible, respetando el orden temporal». Se reintenta «periódicamente, al menos una vez cada hora». La incidencia se marca en el campo del anexo (en el XSD, `Cabecera/RemisionVoluntaria/Incidencia` = S). El usuario debe ver un aviso «indicando cuántos faltan por remitir» mientras quede alguno.
  - **Art. 16.2:** control de flujo de 60 s y como máximo 1000 registros por envío.
  - **Art. 3:** los artículos 8 (conservación y exportación) y 9 (registro de eventos) no se aplican mientras el sistema funcione como VERI*FACTU. Aun así, el art. 8.3 obliga al obligado a conservar los registros, y por eso se ofrece la exportación.
  - **Art. 17.3:** la renuncia a VERI*FACTU usa `FechaFinVeriFactu`. Queda fuera de esta fase.
- AEAT, documento «Validaciones y errores»: `Incidencia` y `FechaFinVeriFactu` solo se admiten en sistemas verificables.
- AEAT, preguntas frecuentes de VERI*FACTU: no hay un plazo fijo; se reintenta periódicamente con `Incidencia` S.

## 3. Diseño

- **Marca por registro.** `abc_verifactu_envio_estado` tiene dos columnas nuevas: `incidencia` y `incidencia_desde`. Una restricción las mantiene coherentes: hay fecha si y solo si hay marca. Un registro se marca en tres casos:
  - el envío falla entero con un error que se puede reintentar o con un resultado desconocido;
  - un envío queda abandonado (más de 5 minutos sin respuesta);
  - el barrido encuentra registros pendientes desde hace más de 5 minutos con el envío automático activo. No marca nada si la AEAT pidió esperar: ningún fallo seguido, envíos no detenidos y `no_antes_de` en el futuro.
- **Esperas crecientes.** `abc_verifactu_flujo.fallos_seguidos` cuenta los fallos seguidos. La espera es `least(60 · 2^fallos_seguidos, 900)` segundos, es decir, de 1 a 15 minutos, por debajo de la hora que exige la orden. Vuelve a 0 cuando la AEAT responde registro a registro. Un rechazo del envío entero no la cambia.
- **Lotes sin mezclas.** Un lote nunca mezcla registros con y sin incidencia: se corta en el primer cambio y se respeta el orden de la cadena. El lote devuelve `incidencia`, y el trabajador solo escribe `<RemisionVoluntaria><Incidencia>S</Incidencia></RemisionVoluntaria>` si ese valor es exactamente `true`.
- **Historial.** La marca se conserva después de que la AEAT acepte el registro, para saber que salió con incidencia. Los avisos solo cuentan los registros que siguen pendientes.
- **Exportación sin efectos.** Solo lee: no usa el certificado, no toca la cola y no envía nada a la AEAT. Requiere el permiso `ABC_EMISOR_CAMBIAR`.

## 4. Piezas

### Migración `20261219170000_abc_verifactu_f5b_incidencias_exportacion_qa.sql`

- Comprobación previa: exige que las fases anteriores estén aplicadas.
- Columnas `incidencia` e `incidencia_desde` en la cola, y `fallos_seguidos` en el flujo.
- Se redefinen:
  - `abc_verifactu_qa_registrar_resultado`: marca las incidencias y calcula la espera;
  - `abc_verifactu_qa_reclamar_lote`: corta el lote por marca y la devuelve;
  - `abc_verifactu_qa_barrido`: marca los pendientes atrasados;
  - `abc_verifactu_qa_estado_local`: añade `fallos_seguidos`, la marca de cada fila y el resumen `con_incidencia` / `incidencia_desde`.
- Funciones nuevas, solo para usuarios autenticados:
  - `abc_verifactu_qa_aviso_incidencia(empresa, local)` para el TPV. La puede usar quien tenga `ABC_COBRO_INICIAR`, `ABC_CAJA_OPERAR` o `ABC_EMISOR_CAMBIAR`.
  - `abc_verifactu_qa_exportar(empresa, local, desde, hasta, parte)`. Admite como máximo 366 días, solo registros encadenados, en orden de cadena y en partes de 1000. Motivos de rechazo: `SIN_PERMISO`, `PERIODO_INVALIDO`, `SIN_ENTIDAD_FISCAL`, `SIN_REGISTROS`, `PARTE_INEXISTENTE`.
- Permisos: reclamar y registrar siguen siendo solo de `service_role`. El barrido no se puede llamar desde fuera.

### Módulos compartidos (versión 7 del trabajador)

- `registro-xml.mjs`: `construirEnvio` acepta `incidencia` (solo booleano; si no, da `VF_MARCA_INVALIDA`) y escribe `RemisionVoluntaria` después de `ObligadoEmision`.
- `trabajador.mjs`: nuevo `prepararExportacion(parte)`. Devuelve el XML `RegFactuSistemaFacturacion` sin sobre SOAP, comprueba el orden y las huellas, y admite varios registros de la misma factura (por ejemplo, un alta y su anulación).
- `verifactu-worker-qa`: nuevo modo `EXPORTAR`. Llama a la función de exportación con la sesión del usuario, así que los permisos los decide la base de datos.

### Pantallas

- **Panel:**
  - un aviso «Incidencia: faltan N registros por enviar a la AEAT» con la fecha desde la que hay incidencia;
  - una etiqueta «Con incidencia» en cada fila afectada;
  - la sección «Exportar» con fechas y el botón «Descargar XML y resumen», que descarga una parte por cada 1000 registros y el CSV (separador `;`, con BOM).
- **TPV (Venta rápida):** `AvisoVerifactuTpv` consulta cada 60 s y muestra «VERI*FACTU: incidencia en el envío a la AEAT. Faltan N registros por enviar. Se reintenta automáticamente; puedes seguir cobrando.» Si la función no existe (por ejemplo, en producción), no muestra nada.

## 5. Pruebas

- Contrato de XML: 21 pruebas en verde.
- Contrato del trabajador: 18 pruebas en verde. Incluyen la cabecera con incidencia y una exportación con alta, subsanación y anulación, validadas contra el XSD oficial, y el rechazo de una huella alterada.
- PGlite (`verifactu-f3-cola-envio-pglite-contract.mjs`), sección 13, unas 37 comprobaciones:
  - marca y espera creciente;
  - vuelta a 0;
  - lote cortado por marca;
  - barrido que respeta la espera pedida por la AEAT;
  - envío abandonado;
  - aviso del TPV y sus permisos;
  - exportación: permisos, periodo, partes, orden y motivos de rechazo;
  - privilegios.
- Contratos estáticos del trabajador y del panel: 9 y 8 pruebas en verde. El preflight de F7 excluye la migración nueva, como las anteriores de D6.
- Batería completa: 409 ficheros. Fallan dos:
  - `tests/netlify-publish-boundary.mjs`, que falla siempre en este entorno;
  - `tests/cfg/cfg6e-ui-runtime.mjs`, que pasaba sus 77 comprobaciones pero no terminaba porque el aviso del TPV seguía consultando. La prueba ahora desmonta el TPV al acabar y termina en unos 5 s. El componente ya limpiaba su temporizador al desmontarse.

## 6. Prueba en el navegador contra la AEAT de pruebas (18/12/2026)

QA-A2 se cambió temporalmente a la entidad de pruebas, con el envío automático desactivado.

1. Se creó un registro pendiente: una subsanación de `VF-PRUEBAS-000001` (registro n.º 7).
2. Se simuló un corte desde la consola de QA: se reclamó el lote y se registró un error 503 de envío. El registro quedó con incidencia, `fallos_seguidos` = 1 y espera de 60 s.
3. El panel mostró el aviso «Incidencia: faltan 1 registro por enviar…» y la etiqueta «Con incidencia».
4. En Venta rápida apareció el aviso del TPV con el número de registros pendientes.
5. Tras la espera, «Enviar a la AEAT (pruebas)» reenvió el registro con la marca de incidencia. La AEAT respondió **Correcto** en 1,5 s, CSV `A-26TAD23JDEAE7E`. El aviso desapareció y `fallos_seguidos` volvió a 0.
6. «Descargar XML y resumen» (del 01/12 al 18/12) descargó el XML con los 7 registros (6 altas y 1 anulación), que valida contra `SuministroLR.xsd`, y el CSV, donde solo el registro n.º 7 aparece con incidencia S.

La tabla de envíos no guarda el XML enviado. Que la marca salió en el reenvío se comprueba por dos vías: el lote reclamado llevaba `incidencia` = true (sección 13 de PGlite) y el trabajador escribe la marca cuando la recibe (contrato del trabajador).

El vídeo y las capturas se entregaron por el chat. No se guardan en el repositorio porque muestran datos reales del obligado.

## 7. Estado de QA al terminar

- QA-A2 volvió a su entidad normal.
- La cadena de la entidad de pruebas se verifica bien con 7 registros.
- Cola: 7 registros aceptados (2 con el aviso 2004), ninguno pendiente.
- Flujo limpio: sin envío en curso, no detenido y `fallos_seguidos` = 0.
- El envío automático está desactivado.
- La huella de QA-A1 no ha cambiado (`…bae0/98`).

## 8. Pendiente

- Renuncia a VERI*FACTU (`FechaFinVeriFactu`, art. 17.3). Va con la fase 6.
- El terminal «QA terminal A2» tiene un id que no es un UUID válido (ver la fase 3c, §10).
- El barrido `verifactu-qa-barrido` sigue programado en QA (ver la fase 4, §5). Ahora también marca incidencias.
- Borrar los secretos `VERIFACTU_QA_CERT_PEM` y `VERIFACTU_QA_KEY_PEM` cuando terminen las pruebas. Lo hace el propietario.
- Fase 6: declaración responsable y paso a producción. Necesita autorización expresa. Diseño: [fase 6](D6_VERIFACTU_PROPIO_FASE6_DISENO_2026-12-18.md).
