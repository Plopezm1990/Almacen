# Espacios por local — paquete productivo (PR 260)

Ruta productiva separada de `supabase/migrations/`. Nada de esta carpeta se aplica
solo: cada archivo necesita la autorización expresa del propietario, y ningún
`db push` lo recoge.

| Archivo | Qué es |
|---|---|
| `T01_estructura.sql` | Tramo 1: plantas, espacios, saldos espaciales y núcleo de stock (3 migraciones originales). |
| `T02_operacion_permisos.sql` | Tramo 2: operación coordinada, inventario PM12, ventas/reversos, cierres y permisos por cargo (13). |
| `T03_correcciones_produccion.sql` | Tramo 3: compatibilidad con producción y correcciones de la prueba en ACTIVO (7). |
| `R03_…`, `R02_…`, `R01_…` | Rollback de cada tramo, solo antes de preparar ningún local; se aplica en orden inverso. |
| `P01_preparar_local.sql` | Prepara UN local (queda en PREPARADO, 0 descuadres). Parametrizado; no activa. |
| `generar-paquete.mjs` | Genera T01–T03 a partir de los 23 originales; `--check` comprueba que están al día. |
| `guardas.json` | Objetos que exige y crea cada tramo y huella `md5(prosrc)` de cada función, para pre/postflight. |

## Reglas

- Orden obligatorio: `T01 → T02 → T03`. Es el orden cronológico real, el mismo que QA.
  No es el orden literal S→C→O→P de la clasificación: `20261218260000` (permisos)
  define funciones que `20261221150000`/`160000` corrigen después; aplicarlo al final
  desharía esas correcciones.
- Cada tramo es **una sola transacción**: preflight (forma de la base y «no aplicado
  antes»), los originales sin cambiar ni una línea salvo sus `begin;`/`commit;`, y
  postflight (cuerpo exacto de cada función, RLS activo, nada ejecutable por `anon`).
  Si algo falla, no queda nada aplicado.
- Antes de cada tramo se repite el preflight de solo lectura
  `docs/plan-abc/ESPACIOS_LOCAL_PRODUCCION_PREFLIGHT_2026-12-20.sql`.
- Los rollback se niegan si hay cualquier dato espacial, si el tramo no está instalado
  o si el tramo siguiente sigue instalado. Con un local ya preparado o activo, la
  recuperación es hacia delante (`docs/plan-abc/ESPACIOS_LOCAL_PRODUCCION_ROLLBACK_2026-12-20.md`).
- Los originales siguen en `supabase/migrations/` como historial de QA, con su huella
  intacta (mismo criterio que la variante productiva de C07-D). El contrato
  `tests/espacios/paquete-produccion-contract.mjs` impide que el paquete y los
  originales se separen.

Evidencia del ensayo: `docs/plan-abc/ESPACIOS_LOCAL_PRODUCCION_PAQUETE_ENSAYO_2026-12-21.md`.
