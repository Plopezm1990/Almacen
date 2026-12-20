# D6 · VERI*FACTU propio — Fase 2: cadena oficial en la base de datos — 17/12/2026

**Estado:** migración y pruebas terminadas en la rama `claude/determined-noether-ezmebw`. **Todavía no está aplicada en QA**: hace falta la autorización expresa del propietario. No se ha tocado producción.
**Plan:** [docs/superpowers/plans/2026-12-17-verifactu-fase2-cadena-qa.md](../superpowers/plans/2026-12-17-verifactu-fase2-cadena-qa.md)
**Fase anterior:** [fase 1](D6_VERIFACTU_PROPIO_FASE1_2026-12-17.md)

## 1. El problema que resuelve

La cadena C07-D de QA calcula su hash sobre un resumen interno del documento (`sha256(hash_anterior || snapshot)`). Ese resumen no contiene el NIF, la fecha, el IVA ni los totales. Por eso **no es la huella que exige la AEAT** y no se puede enviar.

## 2. Qué hace la migración `20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql`

- **Crea una tabla nueva, `public.abc_verifactu_registros`,** con una fila por cada registro C07-D de emisión. Así no se toca la tabla C07-D, que es inmutable y tiene 82 filas en QA.
- **Un disparador rellena esa fila en la misma transacción que la venta.** Lee el documento C05, la venta, sus líneas y la entidad fiscal, y guarda los datos AEAT con este formato:

  | Dato AEAT | Valor que se guarda |
  |---|---|
  | NIF | NIF de la entidad fiscal |
  | Serie y número | `serie-000123` |
  | Fecha de expedición | Fecha de emisión en Madrid |
  | Tipo de factura | `F2` |
  | Desglose | Agrupado por tipo de IVA |
  | Cuota y total | Los de la venta |
  | Fecha y hora con huso | La del registro, en Madrid |
  | Huella | La oficial, encadenada con la anterior del mismo obligado |

- **Si falta algo, la fila queda `BLOQUEADO` con un motivo y la venta sigue adelante.** Los motivos posibles son:
  - `SIN_NIF`
  - `VENTA_NO_ENCONTRADA`
  - `MONEDA_NO_EUR`
  - `SIN_LINEAS`
  - `TIPO_IVA_NO_SOPORTADO`
  - `DESGLOSE_DEMASIADO_GRANDE`
  - `TOTALES_INCOHERENTES`
  - `SERIE_DEMASIADO_LARGA`
  - `ERROR_INTERNO:<código>`

  Una fila bloqueada no ocupa posición en la cadena.
- **Seguridad:**
  - Las filas no se pueden modificar ni borrar.
  - La tabla tiene RLS activado y ninguna política.
  - `anon` y `authenticated` no tienen ningún permiso sobre la tabla ni sobre las funciones.
- **Verificación:** `private.abc_verifactu_verificar_cadena(empresa, entidad)` recalcula toda la cadena e indica la primera posición alterada.
- **Lo que no hace:**
  - No rellena el histórico: la cadena empieza con la primera venta posterior a la migración.
  - No envía nada.
  - No guarda secretos.

## 3. Pruebas

`tests/rediseno/verifactu-f2-cadena-pglite-contract.mjs` aplica la migración en PGlite sobre las columnas reales de QA. Hace **52 comprobaciones, todas en verde**:

- La huella calculada en SQL reproduce los 3 ejemplos oficiales de la AEAT.
- Importes con dos decimales, sin `-0.00`.
- Hora de Madrid en invierno, en verano, en el cambio de hora y en fin de año.
- Dos emisiones encadenadas; varias líneas con el mismo IVA se suman.
- Cada uno de los motivos de bloqueo, y la cadena continúa correctamente después de un bloqueo.
- Un error interno no impide guardar la venta.
- Inmutabilidad, RLS y permisos de `anon` y `authenticated`.
- `verificar_cadena` detecta una alteración.
- La migración se puede aplicar dos veces sin error.
- **Paridad con la fase 1:**
  - para cada fila encadenada, el código JS (`fiscal/verifactu`) calcula la misma cadena y la misma huella;
  - el XML construido con esos datos pasa el XSD oficial de la AEAT.

No se puede probar en PGlite: dos emisiones exactamente simultáneas, porque PGlite tiene una sola conexión. Las protege el bloqueo consultivo por obligado.

## 4. Lo que se ha visto en QA (solo lectura)

- 82 registros C07-D.
- 5 entidades fiscales simuladas, todas con NIF.
- Las líneas de venta guardan `impuesto_pct`, la base y la cuota.
- Simulación en solo lectura sobre las 30 últimas emisiones reales de QA: ninguna quedaría bloqueada por los datos de la venta. Todas tienen venta, son en EUR y tienen líneas con un IVA válido (10 %), sus totales cuadran y la serie más larga tiene 11 caracteres.
  - **Corrección (17/12, tras la prueba de la sección 5):** esa simulación no comprobó el NIF. La entidad fiscal que usan QA-A1 y QA-A2 tiene como identificador `QA-A2-TEST`, que no tiene el formato de un NIF (9 letras o cifras). Por eso, mientras no tenga un NIF válido, todas las emisiones de QA quedan `BLOQUEADO` con motivo `SIN_NIF`. Es lo correcto: la AEAT no aceptaría ese identificador. Esa entidad no se cambia de forma permanente porque también la usa QA-A1.
- La app muestra el número de documento de dos formas:
  - `serie-30` en el cobro normal;
  - `serie-000030` en la venta rápida.

  La fase 2 fija `serie-000030` como el valor del servidor. La fase 4 hará que el ticket y el QR usen exactamente ese valor.

## 5. Aplicación en QA (hecha el 17/12/2026, 22:55 UTC)

Se eligió el momento tras comprobar, solo con lecturas, que en QA no había ventas, pagos ni sesiones desde el 14/12 ni consultas en curso. La única actividad del día eran las migraciones de stock de Codex, que no tocan nada fiscal.

1. Aplicada en QA (`qjqorixtkilwsndqayyx`) con el contenido exacto de la migración de la fase 2 (entonces `20261218200000_…`, hoy `20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql`; el contenido no cambió). QA la registra como `20261217225527 abc_verifactu_f2_cadena_oficial_qa`.
2. Comprobaciones posteriores:
   - Tabla `abc_verifactu_registros` creada, con RLS activo, sin permisos para `anon`, `authenticated` ni `public`, y 0 filas (no hay relleno de histórico).
   - Disparadores presentes: `abc_verifactu_registrar_alta` sobre `abc_c07d_registros_fiscales` y `abc_verifactu_registros_inmutable`, junto a los dos de C07-D que ya existían.
   - 7 funciones `private.abc_verifactu_*`.
   - La huella calculada en QA para el primer ejemplo oficial de la AEAT coincide: `3C464DAF61ACB827C65FDA19F352A4E3BDC2C640E9E9FC4CC058073F38F12F60`.
   - QA-A1 sin cambios: `269370974a89161a8d59534938d4bae0` / 98.
   - Avisos de seguridad: lo único nuevo es el aviso informativo «RLS activo sin políticas» de `abc_verifactu_registros`, que es lo buscado (tabla solo del servidor, igual que las otras 66 que lo tienen). Ninguna función nueva aparece en los avisos.
3. Venta de prueba en QA-A2 (autorizada el 17/12, hecha a las 23:02 UTC). Se hizo **dentro de una sola transacción que se deshace al final**, por dos motivos:
   - En QA-A2 no había ninguna caja abierta: una prueba normal habría dejado una caja abierta y ventas reales.
   - Una venta baja `stock_ubicacion` de QA-A2, pero todavía no el stock por espacio de Codex. Habría roto la comparación entre los dos stocks que Codex dejó con 0 diferencias.

   Pasos, con el mismo usuario y las mismas funciones que usa la app: abrir caja (`abc_abrir_sesion_caja`), venta rápida en efectivo (`abc_venta_rapida_efectivo`) y emisión (`abc_c07d_emitir_checkout`), tres veces (1, 2 y 3 aguas).

   | Venta | NIF de la entidad | Resultado VERI*FACTU |
   |---|---|---|
   | 1 | `QA-A2-TEST` (el actual) | `BLOQUEADO`, motivo `SIN_NIF`; la venta y la emisión se completan igual |
   | 2 | `89890001K` (NIF del ejemplo oficial de la AEAT, puesto solo dentro de la transacción) | `ENCADENADO`, secuencia 1, sin huella anterior, `QA-A2-PR244-000032`, fecha `18-12-2026`, base 1.80, tipo 10.00, cuota 0.18, total 1.98 |
   | 3 | `89890001K` | `ENCADENADO`, secuencia 2; su huella anterior es la de la venta 2 y el bloque «anterior» lleva su NIF, número y fecha; total 2.97 |

   - `verificar_cadena`: `ok`, 2 encadenados, sin rotura.
   - Intentar modificar un registro VERI*FACTU falla con `verifactu_registro_inmutable`.
   - La fecha es la de Madrid (ya era 18/12 allí) con huso `+01:00`.

   Comprobado después de deshacer la transacción: 0 filas VERI*FACTU, 82 registros C07-D, stock del agua en QA-A2 igual (piso 6, almacén 110), 0 cajas abiertas, NIF de la entidad sin cambiar (`QA-A2-TEST`), último número de documento 30, 0 pagos nuevos y QA-A1 intacto (`269370974a89161a8d59534938d4bae0` / 98).

Producción no se toca en esta fase.

## 6. Coordinación con el trabajo de Codex (revisión del 17/12, solo lectura)

Codex trabaja en paralelo en «espacios por local» (rama `codex/espacios-locales-qa-20261217-v2`, PR hacia `release` abierta). En QA ya tiene aplicadas sus cuatro migraciones (registradas como `20261217160001`, `20261217212326`, `20261217215226` y `20261217221147`) y cargados datos de compatibilidad solo en QA-A2.

- **Base de datos: sin solape.** Sus migraciones crean `local_plantas`, `local_espacios`, `stock_espacio_*` y funciones de stock. No tocan `abc_c07d_*`, `ventas_fiscales`, `venta_fiscal_lineas` ni `pagos`. En QA, los únicos disparadores sobre las tablas fiscales son los de C07-D y A09; ninguno es suyo.
- **QA-A1 intacto:** huella `269370974a89161a8d59534938d4bae0` / 98 antes de cualquier paso de esta fase.
- **Efecto sobre sus pruebas visuales:** si Codex emite una venta fiscal en QA-A2 después de aplicar esta migración, el disparador añade una fila en `abc_verifactu_registros`. No cambia la pantalla ni puede impedir la venta (los fallos quedan como `BLOQUEADO`). Crear el disparador bloquea la tabla de registros fiscales solo un instante; el último registro fiscal en QA es del 14/12.
- **Fecha de la migración:** se ha cambiado el nombre a `20261218200000_abc_verifactu_f2_cadena_oficial_qa.sql`, posterior a la última de Codex (`20261218130000_espacios_locales_cubeta_compatibilidad.sql`), para que el historial quede en orden. Si Codex añade migraciones con fecha posterior antes de fusionar, se vuelve a mover esta al final. **18/12:** Codex usó después `20261218200000` para `espacios_locales_pm12_legacy_guard`, así que se renombró otra vez a `20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql` (mismo contenido; en QA la versión registrada la puso el servidor y no cambia).
- **Ensayo de fusión (17/12, copia aparte, sin subir):** al fusionar la rama de Codex sobre esta solo hay conflictos en cuatro archivos, todos de listas y contadores:
  - `tests/cfg/f7-preflight-static-contract.mjs`: se conservan las exclusiones y justificaciones de los dos lados (primero las de Codex, después la de VERI*FACTU).
  - `tests/ci/manifiesto_clasificacion.json`: se conservan las dos entradas nuevas y los contadores pasan a 457 en total, 440 activas y 379 de Node (PGlite se queda en 27).
  - `.github/scripts/validar-manifiesto-ci.mjs` y el comentario de `.github/workflows/puerta-ci-release.yml`: los mismos números.
  - Con esa resolución pasan el validador del manifiesto, el contrato F7 (70 migraciones), el contrato de espacios de Codex y la prueba PGlite de esta fase.
  Si la rama de Codex llega antes a `release`, esta rama fusiona `release` y aplica esa misma resolución. No hay que tocar `fuente.js`.
