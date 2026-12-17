# VERI*FACTU propio — Fase 2: cadena oficial en QA — plan de implementación

> **Para agentes:** SUB-SKILL OBLIGATORIA: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Objetivo:** cada registro fiscal C07-D de emisión genera, en el mismo momento y en el servidor, su registro VERI*FACTU con los datos que pide la AEAT y la huella oficial encadenada por obligado.

**Arquitectura:** una tabla nueva, `public.abc_verifactu_registros`, en relación 1:1 con `public.abc_c07d_registros_fiscales`. La rellena un disparador `AFTER INSERT` que lee el documento C05, la venta, sus líneas y la entidad fiscal. La fórmula de la huella en SQL debe dar el mismo resultado que `fiscal/verifactu/huella.mjs` (fase 1). La prueba lo comprueba con los ejemplos oficiales y con las filas generadas.

**Tecnología:** PostgreSQL (Supabase), PL/pgSQL, `pg_catalog.sha256` (sin pgcrypto), PGlite para las pruebas.

**Especificación:** `docs/plan-maestro/QR_FISCAL_REAL_AEAT_ESPECIFICACION_2026-10-27.md` §4; `docs/superpowers/plans/2026-12-17-verifactu-fase1-nucleo.md` (hoja de ruta, fase 2); especificación oficial de la huella v0.1.2.

## Decisiones de diseño

1. **Tabla aparte, sin tocar los registros C07-D.** `abc_c07d_registros_fiscales` es inmutable y ya tiene 82 filas en QA. Su hash interno se mantiene como está. La huella oficial vive en la tabla nueva.
2. **Sin relleno histórico.** La cadena oficial de cada obligado empieza con el primer registro emitido después de la migración. Las 82 filas antiguas no se tocan.
3. **Cadena por obligado:** `(empresa_id, entidad_fiscal_id)`, con bloqueo consultivo y `secuencia` propia. Solo forman parte de la cadena las filas `ENCADENADO`.
4. **Si faltan datos, la fila queda `BLOQUEADO` con un motivo** y la venta no se interrumpe. Esto vale para QA: en producción la puerta de la fase 6 impedirá activar una empresa sin datos completos. Motivos posibles:
   - `SIN_NIF`
   - `VENTA_NO_ENCONTRADA`
   - `SIN_LINEAS`
   - `TIPO_IVA_NO_SOPORTADO` (porcentaje ausente o 0 %)
   - `DESGLOSE_DEMASIADO_GRANDE` (más de 12 tipos)
   - `TOTALES_INCOHERENTES` (la suma de bases y cuotas se aleja del total de la venta en más de 0,01)
   - `SERIE_DEMASIADO_LARGA` (más de 60 caracteres)
   - `ERROR_INTERNO:<SQLSTATE>` (cualquier error inesperado)
5. **Valores que se registran:**
   - `TipoFactura`: `F2` (ticket simplificado).
   - Desglose: `ClaveRegimen 01`, `CalificacionOperacion S1`, agrupado por porcentaje de IVA.
   - `NumSerieFactura`: `codigo_serie || '-' || lpad(numero, 6, '0')`, la forma de la venta rápida. Es la autoridad del servidor; la fase 4 hará que el ticket imprima exactamente este valor.
   - `FechaExpedicionFactura`: `emitido_at` del documento, en Europe/Madrid.
   - `FechaHoraHusoGenRegistro`: `created_at` del registro C07-D, en Europe/Madrid y con su desfase horario.
6. **Seguridad:**
   - RLS activado y sin políticas.
   - Sin permisos para `anon` ni `authenticated`.
   - Funciones en `private` con `search_path = ''`.
   - Filas inmutables: un disparador rechaza `UPDATE` y `DELETE`.

## Tareas

### Tarea 1: Migración y contrato PGlite

**Archivos:** crear `supabase/migrations/20261218200000_abc_verifactu_f2_cadena_oficial_qa.sql` y `tests/rediseno/verifactu-f2-cadena-pglite-contract.mjs`; modificar el manifiesto de la CI (entorno `pglite`).

**Interfaces que produce (SQL):**
- `private.abc_verifactu_importe(numeric) → text`: dos decimales con punto; `-0.00` se convierte en `0.00`.
- `private.abc_verifactu_fecha_hora_huso(timestamptz) → text` (`YYYY-MM-DDThh:mm:ss±hh:mm`, Europe/Madrid).
- `private.abc_verifactu_cadena_alta(nif, numserie, fecha, tipo, cuota, importe, huella_anterior, fecha_hora) → text`.
- `private.abc_verifactu_huella(text) → text`: SHA-256 en hexadecimal y mayúsculas.
- `private.abc_verifactu_registrar_alta()`: el disparador.
- `private.abc_verifactu_verificar_cadena(empresa text, entidad uuid) → jsonb` `{ok, encadenados, primera_rotura}`.

- [ ] **Escribir la prueba que falla.** Primero sobre las funciones puras y después sobre un andamio con las columnas reales de QA:
  1. Los 3 ejemplos oficiales de la AEAT con `abc_verifactu_cadena_alta` y `abc_verifactu_huella`.
  2. `abc_verifactu_importe`: `-0.004 → 0.00`, `1234.5 → 1234.50`, `-5 → -5.00`.
  3. `abc_verifactu_fecha_hora_huso` en invierno, en verano y en el cambio de hora.
  4. Primera emisión de una venta con IVA al 10 % y al 21 %: fila `ENCADENADO`, `secuencia 1`, huella anterior vacía y desglose de 2 líneas.
  5. Segunda emisión: encadena con la huella de la primera.
  6. Una entidad sin NIF da `BLOQUEADO`/`SIN_NIF`, no rompe la cadena de la siguiente y la venta se registra igual.
  7. Una línea al 0 % da `TIPO_IVA_NO_SOPORTADO`.
  8. Inmutabilidad: `UPDATE` y `DELETE` se rechazan.
  9. `verificar_cadena`: `ok` en una cadena sana; detecta una rotura simulada en una copia.
  10. Paridad con la fase 1: para cada fila `ENCADENADO`, `cadenaHuellaAlta` y `calcularHuella` (JS) dan la misma cadena y huella, y `construirRegistroAlta` con esos datos pasa el XSD oficial.
  11. Seguridad: `authenticated` no puede leer la tabla.
  12. La migración aplicada dos veces no falla.
- [ ] **Verla fallar** (la migración no existe).
- [ ] **Escribir la migración.**
- [ ] **Ejecutar la prueba:** todas en verde y con salida 0.
- [ ] **Manifiesto, validador y commit.**

### Tarea 2: Documentación, batería y petición para aplicar en QA

- [ ] Documento `docs/plan-maestro/D6_VERIFACTU_PROPIO_FASE2_2026-12-17.md` y fila de la matriz.
- [ ] Batería completa en local.
- [ ] Commit y push. **Aplicar en QA solo con la autorización expresa de Pedro.** Después de aplicarla:
  - comprobar en QA que hay 0 filas nuevas hasta la próxima venta;
  - que la huella de QA-A1 no ha cambiado;
  - y los avisos de seguridad del proyecto.

## Foco de revisión

1. Una venta con descuento: la base y la cuota de las líneas ya llevan el descuento aplicado, y el total de la venta debe cuadrar.
2. Dos emisiones a la vez del mismo obligado: el bloqueo consultivo garantiza una cadena lineal.
3. Un error inesperado dentro del disparador no debe impedir cobrar en QA.
4. Un `numero` muy largo o una serie con caracteres especiales.
5. Una venta en otra moneda (no EUR): la AEAT espera euros. Se bloquea con `MONEDA_NO_EUR`.
