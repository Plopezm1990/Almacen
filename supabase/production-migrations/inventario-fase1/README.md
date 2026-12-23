# Fase 1 del inventario: paquete para producción

Preparado el 22/12/2026. **Aplicado en producción el 23/12/2026**, con la autorización expresa del
propietario: las cinco migraciones en orden; la comprobación previa y la posterior salieron bien
(detalle en `docs/auditoria-inventario/16_AVANCE_FASE_1.md`). Ningún `db push` ni `migration repair`: cada migración se aplica
tal cual, una a una, con su nombre.

Las migraciones son las mismas que ya están aplicadas en QA, sin cambiar ni una línea. Cada una lleva
su propia comprobación previa (falla sin tocar nada si la base no es la esperada o si ya se aplicó) y
se ejecuta en una sola transacción.

## Orden y huellas

| Paso | Migración (en `supabase/migrations/`) | md5 del archivo | Deshacer |
|---|---|---|---|
| 1 | `20261222230000_inv15_proveedores_permisos.sql` | `7cde767c17432b0ba3955d0f7cd16b1a` | `R15_deshacer_inv15_proveedores.sql` |
| 2 | `20261222231000_inv02_cantidades_producto.sql` | `419a598f7205ab0c9341f2a2f24afcb9` | `R02_deshacer_inv02_cantidades.sql` |
| 3 | `20261222232000_inv03_revertir_recepcion.sql` | `17f4ef0833ad6822257f08de43f5e129` | `R03_deshacer_inv03_anular_albaran.sql` |
| 4 | `20261222233000_inv06_conteo_ventas_intermedias.sql` | `64a7dd32659854755603cb115e115e43` | `R06_deshacer_inv06_conteo.sql` |
| 5 | `20261222234000_inv01_produccion_servidor.sql` | `8f162588841423509e32a6c17a456988` | `R01_deshacer_inv01_produccion.sql` |

Para deshacer, en orden inverso (R01 → R06 → R03 → R02 → R15), y solo lo que se haya aplicado.

## Antes de aplicar

1. Ejecutar `PREFLIGHT_solo_lectura.sql` en producción (solo lectura). Todas las casillas deben salir
   `true`, y `dependencias` debe dar estas huellas, iguales a las de QA:

   | Función | md5(prosrc) |
   |---|---|
   | `private.la_tiene_empresa(text)` | `afddf00c5ce81ae557941c9ba8422d2f` |
   | `private.la_tiene_local(text,text)` | `4680742059ea1f14bc4d1c74cb01ca9b` |
   | `private.pm06_puede_gestionar_finanzas()` | `0ec2944f22067d9b3c3b958f61e51fa3` |
   | `private.pm07_puede_gestionar_stock()` | `f77ca13ac76a75e905cea4c364283dce` |
   | `private.pm07_validar_cantidad(numeric,boolean,smallint)` | `e1e593e1172170a91fcc9dba34cb3719` |
   | `private.pm08_validar_operation_id(text)` | `1e4956ac94379c0c7b4ce40155b37e8a` |

2. Comprobar la huella de QA-A1 en QA (debe seguir en 98 pagos) y anotar el número de operaciones de
   stock de producción, para compararlo después.

## Después de aplicar

Ejecutar `POSTFLIGHT_solo_lectura.sql` (solo lectura): todas las filas deben dar `ok = true`. Las
huellas esperadas son las de QA después de aplicar las mismas migraciones.

## Programa (código)

- **Primero las migraciones, después el programa.** Las migraciones no rompen el programa que hay hoy
  en producción:
  - INV-15 solo impide cambiar proveedores a quien no es Propietario o Encargado;
  - INV-06 trata los conteos sin `contadoEn` igual que antes;
  - INV-01, INV-02 e INV-03 añaden funciones que el programa actual no usa.
- Al revés no sirve: el programa nuevo con la base antigua no podría producir, anular albaranes
  confirmados ni guardar los decimales (avisaría sin cambiar el stock).
- La rama de trabajo lleva además el trabajo de Productos aún sin publicar (su paquete P1–P3 en
  `docs/`). Publicar el programa saca las dos cosas juntas, así que conviene hacerlo cuando las
  migraciones de Productos también estén en producción.
- Publicación: PR de la rama a `main`, luego `main` → `release`. Comprobar que la página pide
  `fuente.js?v=` con la versión nueva.

## Ensayo

Cada migración y su «deshacer» se ensayan en las pruebas PGlite de `tests/inventario/`:
- la migración se aplica;
- aplicarla otra vez falla en la comprobación previa;
- el «deshacer» deja la base como estaba (en INV-06, con la misma huella que tiene hoy producción,
  `2723d312…`);
- el «deshacer» se niega si la migración no está instalada;
- la migración se puede volver a aplicar.

`R01` se niega además si ya hay producciones registradas en el servidor. En ese caso se corrige hacia
delante, no se deshace.

La comprobación previa se ejecutó en producción el 22/12/2026, solo leyendo: todo `true`, y las seis
dependencias, las columnas y los disparadores de las tablas afectadas, idénticos a QA.
