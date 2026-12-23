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
