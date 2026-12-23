# Fase 4 del inventario: paquetes para producción

Cada entrega que toca la base tiene aquí su comprobación previa y posterior (solo lectura) y su
«deshacer». Nada de `db push` ni `migration repair`: cada migración se aplica tal cual, una a una,
con su nombre, y solo con la autorización expresa del propietario.

Las entregas 1 (INV-25) y 2 (INV-31) no tocan la base.

## Entrega 3, paso 1 · Catálogo en tabla (INV-16)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223193711`; comprobación posterior correcta). No aplicado en producción.**

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226100000_inv16_catalogo_tablas.sql` | `a717ea86cf7f0b207fcd82584fc98d63` |
| Deshacer | `R16_deshacer_inv16_catalogo_tablas.sql` | `3a5763b7d613366ce391b38bd00efcaf` |

Orden: `PREFLIGHT_solo_lectura.sql` → migración → `POSTFLIGHT_solo_lectura.sql`.

### Qué cambia en la base

- Tabla nueva `public.catalogo_productos`: una fila por producto, con el producto entero en `datos`
  y columnas para buscar (local, nombre, EAN, activo, eliminado). Tiene RLS y nadie la lee ni la
  escribe desde la web.
- Tabla interna `private.inv16_espejo_incidencias`, donde se apunta lo que el espejo no pudo copiar.
- Disparador `inv16_catalogo_espejo` en `almacen_kv`. Cuando cambia la lista `productos` de una
  empresa, pone la tabla igual en la misma operación. Nunca impide guardar: si algo falla, lo apunta
  como incidencia y el guardado sigue.
- Funciones internas `private.inv16_espejar_catalogo`, `private.inv16_espejo_almacen_kv` y
  `private.inv16_catalogo_diferencias`. Ni anon ni authenticated pueden ejecutarlas.
- Copia inicial de los catálogos que ya existen. La propia migración comprueba al final que la copia
  coincide; si no coincide, falla y no deja nada.

**No cambia nada de lo que usa el programa de hoy.** La lista sigue mandando y ninguna pantalla lee
la tabla.

### Deshacer

`R16_deshacer_inv16_catalogo_tablas.sql` quita el disparador, las funciones y las dos tablas. No toca
`almacen_kv`. Solo vale mientras ninguna pantalla lea la tabla.

## Entrega 3, paso 2 · Lectura doble (INV-16)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223200847`; comprobación posterior y prueba en el navegador correctas). No aplicado en producción.** Requiere el paso 1.

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226110000_inv16_lectura_doble.sql` | `b8cc1f2efc8e19553d3572264b050bd2` |
| Deshacer | `R16B_deshacer_inv16_lectura_doble.sql` | `7d319baace6c210fce84b780325ee352` |

### Qué cambia en la base

- Columna `orden` en `catalogo_productos` (posición en la lista). El espejo y la comparación la
  tienen en cuenta.
- Función `public.inv16_catalogo_lectura_doble(empresa, local)`, solo para authenticated y con el
  mismo permiso que leer la lista. No devuelve productos, solo el resultado de comparar.
- Tabla interna `private.inv16_lecturas_dobles` con cada comprobación. Nadie la lee desde la web.
- La migración comprueba al final que la copia coincide, orden incluido. Si no coincide, falla y no
  deja nada.

### Deshacer

`R16B_deshacer_inv16_lectura_doble.sql` quita la función, el registro y la columna `orden`, y deja el
espejo y la comparación como en el paso 1. La pantalla sigue funcionando sin la función.

## Entrega 3, paso 3a · Leer el catálogo de la tabla (INV-16)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223202853`; interruptores apagados). No aplicado en producción.** Requiere los pasos 1 y 2. La pantalla necesita además la versión de `fuente.js` `inventario-f4e3c-20261223` o posterior.

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226120000_inv16_lectura_tabla.sql` | `b7afb179cb998926fea8792e589ce9d7` |
| Deshacer | `R16C_deshacer_inv16_lectura_tabla.sql` | `82cb26cc8d9ea8e31380d0c3ce94f277` |

### Qué cambia en la base

- Función `public.inv16_catalogo_leer(empresa, local)`, solo para authenticated y con el mismo
  permiso que leer la lista. Devuelve la lista, o la tabla si el interruptor de ese local está
  encendido.
- Tabla interna `private.inv16_lectura_tabla` (interruptor por empresa y local) y función interna
  `private.inv16_fijar_lectura_tabla`. Nadie las usa desde la web. Al aplicar, todos los
  interruptores quedan apagados.

### Encender y apagar (solo con autorización, local a local)

```sql
select private.inv16_fijar_lectura_tabla('<empresa>', '<local>', true);   -- solo si coinciden
select private.inv16_fijar_lectura_tabla('<empresa>', '<local>', false);  -- marcha atrás inmediata
```
