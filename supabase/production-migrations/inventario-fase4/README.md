# Fase 4 del inventario: paquetes para producción

Cada entrega que toca la base tiene aquí su comprobación previa y posterior (solo lectura) y su
«deshacer». Nada de `db push` ni `migration repair`: cada migración se aplica tal cual, una a una,
con su nombre, y solo con la autorización expresa del propietario.

Las entregas 1 (INV-25) y 2 (INV-31) no tocan la base.

## Entrega 3, paso 1 · Catálogo en tabla (INV-16)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223193711`; comprobación posterior correcta) y en producción el 25/12/2026 (versión `20261225054236`).**

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226100000_inv16_catalogo_tablas.sql` | `a717ea86cf7f0b207fcd82584fc98d63` |
| Deshacer | `R16_deshacer_inv16_catalogo_tablas.sql` | `2b7f8fc636c7bcc4b15d31cb4c3681e8` |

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
`almacen_kv`. Solo vale mientras ninguna pantalla lea la tabla. Se niega (`INV16_DESHACER:paso2_instalado`)
si el paso 2 sigue puesto: primero `R16B`.

## Entrega 3, paso 2 · Lectura doble (INV-16)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223200847`; comprobación posterior y prueba en el navegador correctas) y en producción el 25/12/2026 (versión `20261225054318`).** Requiere el paso 1.

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226110000_inv16_lectura_doble.sql` | `b8cc1f2efc8e19553d3572264b050bd2` |
| Deshacer | `R16B_deshacer_inv16_lectura_doble.sql` | `8ce6942025a0adb1c79881132ac29763` |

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
espejo y la comparación como en el paso 1. La pantalla sigue funcionando sin la función. Se niega si siguen
puestos el paso 3a (`paso3a_instalado`: el 3a lee la columna `orden`) o el 4a (`paso4a_instalado`: el 4a cambió
el espejo para que no borre productos con stock). Primero `R16C` y `R30`.

## Entrega 3, paso 3a · Leer el catálogo de la tabla (INV-16)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223202853`; interruptores apagados) y en producción el 25/12/2026 (versión `20261225054351`; interruptores apagados).** Requiere los pasos 1 y 2. La pantalla necesita además la versión de `fuente.js` `inventario-f4e3c-20261223` o posterior.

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

## Entrega 3, paso 4a · El stock no puede apuntar a un producto que no existe (INV-30)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223211945`) y en producción el 25/12/2026 (versión `20261225054434`; allí sin huérfanas, las tres claves quedaron validadas).**
Requiere los pasos 1 y 2. La pantalla necesita la versión de `fuente.js` `inventario-f4e4a-20261223` o posterior para explicar el rechazo.

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226130000_inv30_claves_stock_producto.sql` | `db2accf8207d28b8ae23fcee833fbd39` |
| Deshacer | `R30_deshacer_inv30_claves_stock_producto.sql` | `b4d82f94094b9415637463f589882ff7` |

### Qué cambia en la base

- **Claves foráneas** `(empresa_id, producto_id)` hacia `catalogo_productos`, con `ON DELETE RESTRICT`,
  en `stock_ubicacion`, `stock_espacio_saldo` y `stock_producto_espacios`. Más un índice en cada
  tabla para esa pareja.
  - Se crean `NOT VALID`. Las filas viejas no se revisan ni se tocan, y las huérfanas se pueden
    seguir actualizando. Ninguna fila nueva puede apuntar a un producto que no está en el catálogo.
  - Donde no hay huérfanas, la migración valida la clave entera (solo lee). En producción se espera
    que se validen las tres.
- **El espejo de la lista** (`private.inv16_espejar_catalogo`) ya no borra de la tabla un producto
  que aún tiene stock. Lo deja y apunta la incidencia `quitado_con_stock:N`. Así, guardar la lista
  nunca falla por las claves. La comparación lista/tabla lo señala, y la lectura de la tabla
  (paso 3a) vuelve a la lista.
- **Informe interno** `private.inv30_huerfanos()`: filas que apuntan a un producto que no está en el
  catálogo, por tabla, empresa y local. Incluye el historial, solo para informar.

**Comprobación previa:** que existan los pasos 1 y 2 y el espejo del paso 2 (huella `290460…`), y
que la migración no esté ya aplicada.

**Comprobación posterior:** que existan las tres claves y que lista y tabla sigan coincidiendo.

### Comprobar huérfanas

```sql
select * from private.inv30_huerfanos() order by tabla, empresa_id, local_id;
select conname, convalidated from pg_constraint where conname like 'inv30\_%';
```

## Entrega 3, paso 4b · Productos repetidos: aviso y «Fusionar» (INV-35)

**Estado: aplicado en QA el 23/12/2026 (versión `20261223215109`) y en producción el 25/12/2026 (versión `20261225054535`).** El aviso (4b-1) es solo de pantalla. La
fusión (4b-2) necesita esta migración y la versión de `fuente.js` `inventario-f4e4b2-20261223` o
posterior.

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226140000_inv35_fusionar_productos.sql` | `b28e2bfa19eabda2e3aa0b395c48473c` |
| Deshacer | `R35_deshacer_inv35_fusionar_productos.sql` | `15f3018ffc3c607df7f5065193699499` |

### Qué cambia en la base

- **Tipo nuevo** `FUSION_PRODUCTOS` en `stock_operaciones` y `movimientos_stock`.
- **Tabla** `public.inv35_productos_fusionados`: qué se fusionó con qué, cuándo, quién, cuánto stock
  y por qué. La web la lee si tiene acceso al local y no puede escribir en ella.
- **Función** `public.inv35_fusionar_productos(operación, empresa, local, origen, destino, motivo)`.
  - Solo Propietario o Encargado.
  - En una sola operación:
    - pasa el stock del origen al destino, con dos movimientos;
    - deja el origen eliminado en la lista, con `fusionadoEn`;
    - quita el origen del TPV de ese local.
  - Es idempotente.
  - No fusiona:
    - si las unidades son distintas;
    - en locales con stock por espacios;
    - si el origen se usa en recetas, pedidos pendientes, encargos pendientes o freidoras.

**Comprobación previa:** que no esté ya aplicada y que los tipos de movimiento sean los esperados
(los de INV-08).

**Deshacer:** quita la función. Si no se ha hecho ninguna fusión, quita también la tabla y el tipo.
Si se ha hecho alguna, los conserva como historial. Las fusiones hechas no se deshacen.

## Entrega 3, paso 4c · Albaranes y facturas ligados a su proveedor (INV-30)

**Estado: aplicado en QA el 24/12/2026 (versión `20261224043228`; comprobación posterior y prueba en el navegador correctas) y en producción el 25/12/2026 (versión `20261225054607`).** Necesita la versión de `fuente.js`
`inventario-f4e4c1-20261223` y la de `index-storage-bootstrap.js` `inv30c-20261223`, o posteriores.
**En producción, publicar esa pantalla antes de aplicar la migración:** la pantalla vieja borra
proveedores con albaranes, y con la clave ese borrado fallaría.

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261226150000_inv30b_albaranes_proveedores.sql` | `7cdd1d3cff24e197aefa8c4d2608f6bb` |
| Deshacer | `R30b_deshacer_inv30b_albaranes_proveedores.sql` | `0f4866864a22a6621c5bfc8a89211f70` |

### Qué cambia en la base

- **Claves foráneas** `(proveedor_id, empresa_id)` hacia `proveedores_empresa (id, empresa_id)`,
  con `ON DELETE RESTRICT`, en `albaranes_empresa` y `facturas_directas_empresa`:
  - ningún albarán ni factura directa puede apuntar a un proveedor que no existe o que es de otra
    empresa;
  - no se puede borrar un proveedor que tiene albaranes o facturas directas;
  - sin proveedor (`null`) sigue valiendo.
- **Restricción única** `(id, empresa_id)` en `proveedores_empresa`. El id ya era único; la clave
  compuesta la necesita.
- **Índices** en `(proveedor_id, empresa_id)` de las dos tablas, para que borrar un proveedor no
  recorra las tablas enteras.
- **Función** `public.inv30_proveedor_en_uso(empresa, proveedor)`: cuántos albaranes y facturas
  directas usan el proveedor en toda la empresa (todos los locales). La pantalla la consulta antes
  de ofrecer «Eliminar». Solo para quien tiene la empresa; `anon` no puede llamarla.
- Si una tabla tiene filas que apuntan a un proveedor inexistente, su clave se crea sin revisarlas
  (`NOT VALID`) y esas filas se pueden seguir editando. Si no las tiene, la clave se valida. En QA y
  en producción no hay ninguna (comprobado el 23/12/2026, solo lectura).

**Comprobación previa:** que existan las tres tablas y `private.la_tiene_empresa`, y que la
migración no esté ya aplicada.

**Comprobación posterior:** que existan las tres restricciones y la función.

**Deshacer:** quita las claves, los índices, la restricción única y la función. No toca datos. La
pantalla sigue sin dejar eliminar un proveedor en uso, aunque la base ya no lo impida.

```sql
select conname, convalidated from pg_constraint where conname like 'inv30\_%proveedor%';
```

## Entrega 3, paso 4d · «Fusionar» respeta las recetas del servidor (INV-35b)

**Estado: aplicado en QA el 25/12/2026 (versión `20261225052041`; comprobación posterior correcta) y en producción el 25/12/2026
(versión `20261225054700`).** Requiere el paso 4b (INV-35) y las recetas del servidor (entrega 4, paso 1). No necesita cambios en la pantalla: la publicada ya explica el rechazo
(«Antes de fusionar, cambia «…» por el que se queda en: recetas»).

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261227130000_inv35b_fusionar_recetas_servidor.sql` | `bfdc5cbf79c47edc1100fd2bd0da877f` |
| Deshacer | `R35b_deshacer_inv35b_fusionar_recetas_servidor.sql` | `568f2bf78832cf5578fc1de2ee9f78b4` |

### Por qué

INV-35 se hizo antes que las recetas del servidor y solo miraba las fichas de coste que guarda la pantalla.
Si un producto era ingrediente de una receta del servidor:
- «Fusionar» lo dejaba fusionar;
- la receta seguía apuntando al producto fusionado;
- al vender el plato, ese ingrediente salía como faltante y el stock del producto que se queda no bajaba.

En QA y en producción hay 0 recetas, así que no ha pasado nunca.

### Qué cambia en la base

- Solo la función `public.inv35_fusionar_productos`. Ahora se niega con `producto_en_uso:recetas` si el origen
  es el plato o un ingrediente de una receta del servidor, de cualquier local de la empresa. Todo lo demás es
  idéntico a INV-35.
- Para fusionar un producto que está en una receta: cambiarlo antes en la receta (o borrar la receta) y fusionar
  después.

**Comprobación previa (dentro de la migración):** que INV-35 esté puesta con la huella exacta de QA y que existan
las recetas del servidor (`falta_inv35`, `falta_inv13`, `funcion_distinta`, `ya_aplicada`).

**Deshacer:** devuelve la función exacta de INV-35. Para quitar también INV-35, después `R35`.

**Límite conocido, sin arreglar:** si el producto que se queda es un plato con receta «al momento», el stock que
se le pasa queda en el plato y la venta no lo gasta. No afecta a las ventas ni a los ingredientes.

Prueba: `tests/inventario/inv35b-fusionar-recetas-pglite-contract.mjs`.

## Entrega 3 · Paquete para producción

**Estado: las siete migraciones están aplicadas en producción desde el 25/12/2026, con la autorización del
propietario. La comprobación posterior da 37 de 37 y los interruptores de lectura de la tabla siguen apagados.**
Antes se preparó y se ensayó en una copia local de producción, y las siete están también en QA (la séptima,
INV-35b, se aplicó allí el mismo 25/12/2026). El programa ya estaba publicado desde el 24/12/2026.

El paquete son siete migraciones, cada una tal cual está en el repositorio, una a una y con su nombre:
- las seis de la entrega 3, sin cambiar ni una línea respecto a las aplicadas en QA el 23 y el 24/12/2026;
- INV-35b (paso 4d), nueva.

**Los interruptores de lectura de la tabla quedan apagados en todos los locales** (paso 3a): la pantalla sigue
leyendo la lista de siempre. Encender uno es otra decisión, local a local y con autorización.

### Orden y huellas

| Paso | Archivo | md5 | Versión en QA | Versión en producción |
|---|---|---|---|---|
| 0 | `PREFLIGHT_E3_catalogo_solo_lectura.sql` (solo lectura) | `606edf5e1dcf531b3ff2b6c23306fd68` | — | — |
| 1 | `supabase/migrations/20261226100000_inv16_catalogo_tablas.sql` | `a717ea86cf7f0b207fcd82584fc98d63` | `20261223193711` | `20261225054236` |
| 2 | `supabase/migrations/20261226110000_inv16_lectura_doble.sql` | `b8cc1f2efc8e19553d3572264b050bd2` | `20261223200847` | `20261225054318` |
| 3 | `supabase/migrations/20261226120000_inv16_lectura_tabla.sql` | `b7afb179cb998926fea8792e589ce9d7` | `20261223202853` | `20261225054351` |
| 4 | `supabase/migrations/20261226130000_inv30_claves_stock_producto.sql` | `db2accf8207d28b8ae23fcee833fbd39` | `20261223211945` | `20261225054434` |
| 5 | `supabase/migrations/20261226140000_inv35_fusionar_productos.sql` | `b28e2bfa19eabda2e3aa0b395c48473c` | `20261223215109` | `20261225054535` |
| 6 | `supabase/migrations/20261226150000_inv30b_albaranes_proveedores.sql` | `7cdd1d3cff24e197aefa8c4d2608f6bb` | `20261224043228` | `20261225054607` |
| 7 | `supabase/migrations/20261227130000_inv35b_fusionar_recetas_servidor.sql` | `bfdc5cbf79c47edc1100fd2bd0da877f` | `20261225052041` | `20261225054700` |
| 8 | `POSTFLIGHT_E3_catalogo_solo_lectura.sql` (solo lectura) | `7bd2d368d52058b34794a9c94ccbe218` | — | — |

**El paso 4 va antes que el 6.** Si el 6 se aplicara primero, entraría, pero después el 4 se negaría
(`INV30_PREFLIGHT:ya_aplicada`, porque ve una clave `inv30_`) y habría que deshacer el 6. En el orden de la tabla
no pasa.

Deshacer, en este orden y solo si hace falta:

| Archivo | md5 |
|---|---|
| `R35b_deshacer_inv35b_fusionar_recetas_servidor.sql` | `568f2bf78832cf5578fc1de2ee9f78b4` |
| `R30b_deshacer_inv30b_albaranes_proveedores.sql` | `0f4866864a22a6621c5bfc8a89211f70` |
| `R35_deshacer_inv35_fusionar_productos.sql` | `15f3018ffc3c607df7f5065193699499` |
| `R30_deshacer_inv30_claves_stock_producto.sql` | `b4d82f94094b9415637463f589882ff7` |
| `R16C_deshacer_inv16_lectura_tabla.sql` | `82cb26cc8d9ea8e31380d0c3ce94f277` |
| `R16B_deshacer_inv16_lectura_doble.sql` | `8ce6942025a0adb1c79881132ac29763` |
| `R16_deshacer_inv16_catalogo_tablas.sql` | `2b7f8fc636c7bcc4b15d31cb4c3681e8` |

Cada uno se niega si no está puesto lo que quita. `R16` se niega además si sigue puesto el paso 2, y `R16B` si
siguen puestos el 3a o el 4a. Estas dos protecciones se añadieron el 25/12/2026, al ensayar el paquete: antes `R16`
fallaba con un error poco claro y `R16B` se aplicaba, dejaba la lectura del 3a sin la columna `orden` y devolvía el
espejo antiguo, el que borra productos con stock. `R35` conserva la tabla y el tipo de movimiento si ya se ha hecho
alguna fusión.

### Antes de aplicar

`PREFLIGHT_E3_catalogo_solo_lectura.sql` en producción:
- deben salir a `true` `entrega3_no_aplicada`, `dependencias`, `recetas_servidor` y `tipos_movimiento`;
- deben salir a 0 `ids_repetidos`, `productos_sin_id`, `listas_que_no_son_lista`, `stock_huerfano`,
  `proveedor_id_repetido` y `proveedor_mal_ligado`;
- anotar `productos_en_listas`, `operaciones` y `movimientos`.

Comprobado en producción el 25/12/2026 (solo lectura): todo `true` y todos los ceros; 1 empresa con catálogo y 11
productos en su lista; 0 locales con stock por espacios; 0 recetas; 9 operaciones y 9 movimientos. Con 0 huérfanas,
las tres claves del paso 4 quedarán validadas.

### Aplicar

Las siete, en orden y sin esperar entre ellas (en la copia tardó cada una menos de una décima de segundo). Cada
una vuelve a comprobarse a sí misma y falla sin cambiar nada si la base no es la esperada (`INV16_PREFLIGHT`,
`INV16B_PREFLIGHT`, `INV16C_PREFLIGHT`, `INV30_PREFLIGHT`, `INV35_PREFLIGHT`, `INV30B_PREFLIGHT`,
`INV35B_PREFLIGHT`). Si una falla, no seguir:
- las anteriores se pueden dejar puestas, porque el programa publicado ya sabe usarlas;
- si la que falla es la 7, quitar también la 5 con `R35`, para no dejar «Fusionar» sin mirar las recetas;
- o quitarlas todas con sus «deshacer», en el orden de arriba.

### Después de aplicar

`POSTFLIGHT_E3_catalogo_solo_lectura.sql`. Las 37 filas deben dar `ok = true`:
- huella, permisos y `security definer` de las 9 funciones, iguales a las de las migraciones (las de la entrega 3,
  también iguales a QA);
- las 5 tablas nuevas con RLS y sin escritura para la web (`inv35_productos_fusionados`, solo lectura con sesión);
- las 6 claves `inv30_`, creadas y validadas;
- la lista y la tabla coinciden (0 diferencias y tantas filas como productos), 0 incidencias del espejo y el
  disparador activo;
- 0 interruptores de lectura de la tabla encendidos, 0 huérfanas, `FUSION_PRODUCTOS` en los dos tipos y 0
  fusiones.

Los recuentos del final deben ser los de la previa, salvo uso entre medias, y `filas_en_tabla` igual a
`productos_en_listas`.

### Programa (código)

**Ya está publicado y no hace falta publicar nada más.** La web de producción sirve `fuente.js?v=inv13p8-20261224`
e `index-storage-bootstrap.js?v=inv16f-20261224` (comprobado el 25/12/2026), que llevan las pantallas de la entrega
3 (publicadas el 24/12/2026 con la entrega 4, PR 299). Así se cumple también lo que pide el paso 4c: la pantalla que
no borra proveedores en uso va antes que su migración.

Hoy, sin la base, esas pantallas usan lo de siempre. Con el paquete:
- cargar el catálogo deja de dar el error de «función no encontrada» en cada carga: la función existe y, con el
  interruptor apagado, devuelve la lista de siempre;
- «Eliminar proveedor» pregunta al servidor si el proveedor tiene albaranes o facturas en cualquier local;
- «Fusionar con otro…» se ofrece a Propietario y Encargado, en vez de decir que todavía no está disponible.

### Ensayo en la copia local de producción (25/12/2026)

La misma copia del ensayo de la entrega 4, en el estado de producción de hoy (con las recetas), y datos ficticios
parecidos a los de producción:
- 1 empresa con 11 productos en su lista: uno sin local, uno eliminado y dos repetidos;
- stock sin huérfanas;
- 2 proveedores, con un albarán y una factura directa.

| Comprobación | Resultado |
|---|---|
| Las 7 migraciones sobre la copia | aplicadas a la primera, entre 45 y 65 ms cada una |
| Comprobación previa | todo `true` y los ceros sin el paquete; avisa (`false`) con el paquete puesto |
| Comprobación posterior | 37/37 con el paquete; sin INV-35b falla la huella de `inv35_fusionar_productos`; sin el paquete, da error |
| Instalar → deshacer todo → reinstalar | estructura (`pg_dump`) y datos **idénticos** en cada vuelta (salvo la hora en que se copió cada producto a la tabla) |
| Deshacer paso a paso, de `R35b` a `R16` | cada uno deja la base idéntica al estado anterior |
| Repetir una migración | las siete rechazadas (`ya_aplicada`), sin cambios |
| Aplicar fuera de orden | rechazado (`falta_el_paso_1`, `falta_el_paso_2`, `falta_inv35`), sin cambios; la excepción del 6 antes que el 4 está explicada arriba |
| Un «deshacer» sin lo que quita, o con lo de encima puesto | rechazado (`no_instalada`, `paso2_instalado`, `paso3a_instalado`, `paso4a_instalado`), sin cambios |
| Uso después del paquete | ver abajo |

Uso después del paquete, en la copia:
- la lectura con el interruptor apagado devuelve los 11 productos de la lista;
- añadir un producto a la lista lo copia a la tabla: 0 diferencias y 0 incidencias;
- con una receta guardada y encendida (solo en la copia), un plato gasta 1 pan y 0,05 kg de queso;
- «Fusionar» se niega con el pan de la receta (`producto_en_uso:recetas`) y fusiona el pan repetido en él;
- la venta siguiente gasta el pan que se queda, sin faltantes.

Pruebas sin base de datos que atan el paquete a las migraciones: `tests/inventario/inv16-paquete-produccion-contract.mjs`.
Cada paso tiene además su prueba PGlite.

### INV-35b en QA (25/12/2026)

Con la autorización del propietario. La migración se envió tal cual está en el repositorio.

| Momento | Resultado |
|---|---|
| Comprobación previa, justo antes | la función de «Fusionar» tenía la huella que espera la migración; recetas del servidor presentes; 0 recetas; 1 fusión de la prueba del 23/12 |
| `inv35b_fusionar_recetas_servidor` | aplicada a la primera, versión `20261225052041` |
| Comprobación posterior del paquete | 32 de 37. Las 9 funciones, con la huella y los permisos esperados |

Los 5 «no» son los conocidos de QA y no tienen que ver con INV-35b. En producción no se darán (su comprobación
previa dio 0 huérfanas y 0 fusiones):
- QA tiene 63 filas de stock que apuntan a productos que no están en el catálogo (59 + 2 + 2). Por eso allí las
  tres claves del stock se crearon sin validar (paso 4a, 23/12/2026): son tres «no», más el de las huérfanas;
- la fusión de la prueba en el navegador del paso 4b.

### Aplicación en producción (25/12/2026)

Con la autorización del propietario. Cada migración se envió tal cual está en el repositorio, con su nombre,
y se comprobó antes de pasar a la siguiente.

| Momento | Resultado |
|---|---|
| Comprobación previa, justo antes | igual que la de la mañana: todo `true` y todos los ceros; 1 empresa con 11 productos; 0 locales con stock por espacios; 0 recetas; 9 operaciones y 9 movimientos |
| `inv16_catalogo_tablas` | aplicada a la primera, versión `20261225054236`. 11 filas en la tabla, 0 diferencias, 0 incidencias y el espejo activo |
| `inv16_lectura_doble` | aplicada a la primera, versión `20261225054318`. Las 11 filas con su posición, 0 diferencias; la lectura doble, igual que en QA |
| `inv16_lectura_tabla` | aplicada a la primera, versión `20261225054351`. La lectura, igual que en QA; 0 interruptores y sin acceso sin sesión |
| `inv30_claves_stock_producto` | aplicada a la primera, versión `20261225054434`. Las tres claves del stock, validadas (0 huérfanas) |
| `inv35_fusionar_productos` | aplicada a la primera, versión `20261225054535`. `FUSION_PRODUCTOS` en los dos tipos; 0 fusiones; la función, la que espera INV-35b |
| `inv30b_albaranes_proveedores` | aplicada a la primera, versión `20261225054607`. Las tres claves de proveedores, validadas |
| `inv35b_fusionar_recetas_servidor` | aplicada a la primera, versión `20261225054700` |
| Comprobación posterior | **37 de 37**. Recuentos sin cambios: 9 operaciones, 9 movimientos y 11 filas en la tabla (= 11 productos en la lista) |
| Avisos de seguridad de Supabase | ningún error. De la entrega 3, solo los avisos habituales: las 4 funciones públicas se pueden llamar con sesión iniciada, como otras 317 (es a propósito: cada una comprueba el permiso, la empresa o el local), y `catalogo_productos` tiene RLS sin reglas, que es lo buscado: la web no la lee ni la escribe |

Desde ahora, cargar el catálogo usa `inv16_catalogo_leer` (con el interruptor apagado devuelve la lista de
siempre), «Eliminar proveedor» pregunta si está en uso y «Fusionar con otro…» se ofrece a Propietario y
Encargado. Leer el catálogo de la tabla (paso 3a) sigue apagado en todos los locales: encender uno es otra decisión.

## Entrega 4, paso 1 · Recetas en el servidor e interruptor por local (INV-13)

**Estado: aplicado en QA el 24/12/2026 (versión `20261224132438`; comprobación posterior correcta) y en producción el 24/12/2026 (versión `20261224210153`).**

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261227100000_inv13_recetas_servidor.sql` | `ebcbfa1bc5e350e9d4fe16324674d3d7` |
| Deshacer | `R13_deshacer_inv13_recetas_servidor.sql` | `f3fb20b9c1f1733e1bda136ef7e54c03` |

### Qué cambia en la base

- Tabla `public.inv13_recetas`: una receta por producto y local, con modo (`FABRICADO`, «se fabrica
  antes», o `AL_MOMENTO`, «se prepara al momento»), rendimiento, ingredientes con su cantidad,
  versión y ficha de la que sale. Todos los del local la leen; nadie la escribe desde la web.
- Tabla `public.inv13_recetas_local`: el interruptor por local. Sin fila está apagado.
- `public.inv13_guardar_receta` y `public.inv13_borrar_receta`: Propietario o Encargado con acceso
  al local. Al guardar se comprueba:
  - los datos;
  - un solo nivel: un plato «al momento» no lleva otro plato «al momento»;
  - que otra ficha no pise la receta del mismo producto.

  Guardar lo mismo no cambia la versión. La respuesta dice qué ingredientes aún no tienen stock en
  el local.
- `public.inv13_activar_recetas`: solo el Propietario. No se enciende en locales con stock por
  espacios.

**Nada de lo que usa el programa de hoy cambia.** Ninguna venta consulta todavía estas tablas (eso
llega en el paso 3) y ninguna pantalla las usa (paso 2).

**Comprobación previa:** que no esté aplicada y que existan `stock_ubicacion`,
`stock_espacio_activacion`, `private.la_tiene_local`, `private.la_rol`, `private.la_usuario_activo` y
`private.pm07_puede_gestionar_stock`. La propia migración lo comprueba y falla si algo no cuadra.

**Deshacer:** quita las dos tablas y las tres funciones. No toca el stock ni las fichas de coste.
- Se niega si algún local tiene el interruptor encendido.
- Se niega si está aplicado el paso 3 (`INV13_DESHACER:paso3_instalado`): antes hay que deshacer ese paso
  con `R13b`. Esta comprobación se añadió con el paso 3; el archivo cambia de huella, la migración no.

```sql
select to_regclass('public.inv13_recetas') recetas, to_regclass('public.inv13_recetas_local') interruptor,
  (select count(*) from public.inv13_recetas_local where activo) locales_encendidos;
```

## Entrega 4, paso 3 · Al vender bajan los ingredientes (INV-13)

**Estado: aplicado en QA el 24/12/2026 (versión `20261224154844`; comprobación posterior correcta) y en producción el 24/12/2026 (versión `20261224210354`).**

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261227110000_inv13b_recetas_venta.sql` | `42ebfbdc434f54de062017d469a280d8` |
| Deshacer | `R13b_deshacer_inv13b_recetas_venta.sql` | `b539a8e7285671c7b0ab7ead523ba7f1` |

Necesita el paso 1. Solo actúa en un local con el interruptor encendido, sin stock por espacios, y en
productos cuya receta dice «se prepara al momento». En todo lo demás la venta sigue exactamente como hoy.

### Qué cambia al vender en el TPV

- **Barra y para llevar:** al confirmar la línea bajan los ingredientes, no el producto.
- **Mesa y terraza:** el producto no se reserva. Los ingredientes bajan al empezar a prepararlo.
- **Nunca se impide cobrar** (opción A). Si un ingrediente no llega, baja hasta cero y lo que falta
  queda en `public.inv13_faltantes`. También queda ahí el ingrediente que el local no lleva o que no
  se puede usar.
- **Ingredientes que se cuentan por unidades:** al vender se redondea hacia arriba a lo que el
  ingrediente admite (medio huevo baja un huevo). La copia de la venta guarda la cantidad exacta y la
  redondeada.
- **Anular antes de preparar** devuelve lo que se tomó y anula los faltantes de esa venta.
- **Cancelar después de preparar** no devuelve stock: apunta cada ingrediente como merma.
- La anulación y la merma usan lo que se tomó en la venta. Da igual que después se cambie la receta
  o se apague el interruptor.

### Qué queda en la base

- Una operación `CONSUMO_INTERNO` del plato por línea. Guarda la copia de la receta usada y, por
  ingrediente, lo que se necesitaba, se tomó y faltó.
- Un movimiento `CONSUMO_INTERNO` por ingrediente tomado, con motivo `RECETA_AL_VENDER`. No lleva
  línea, pedido ni precio: la pantalla no lo cuenta como venta ni como ticket. El resumen de consumo
  (INV-17) y el recuento sí lo cuentan, como cualquier salida.
- `public.inv13_guardar_receta` rechaza (`cantidad_indivisible`) una receta «al momento» cuyo
  ingrediente se gastaría en una cantidad que no se puede contar (por ejemplo, 0,75 huevos por venta).
  La pantalla lo explica y dice cómo arreglarlo.

### Qué no cambia

- La entrega de encargos y la «Salida» manual con motivo «Venta» siguen bajando el propio producto.
- Una venta con receta no se puede devolver ni anular desde el historial antiguo: esas funciones
  solo aceptan ventas del propio producto (`venta_no_encontrada`). Se anula desde el TPV.
- Si un local pasa a llevar el stock por espacios después de vender con receta, anular esas ventas
  solo corrige el stock del local, no el de cada espacio.

**Comprobación previa:** la propia migración comprueba que no esté aplicada, que esté el paso 1, que
existan las tablas y funciones que usa, y que las cuatro funciones de venta del TPV y la de guardar
receta sean exactamente las de hoy (huella `md5(prosrc)`, igual en QA y en producción el 24/12/2026).
Si algo no cuadra, falla sin cambiar nada (`INV13B_PREFLIGHT:…`).

**Deshacer:** deja las cuatro funciones de venta y la de guardar receta exactamente como estaban, y
quita la tabla de faltantes y las funciones nuevas. No toca el stock, las recetas ni el interruptor.
- Se niega si está aplicado el paso 4 (`INV13B_DESHACER:paso4_instalado`): antes hay que deshacer ese
  paso con `R13c`. Esta comprobación se añadió con el paso 4; el archivo cambia de huella, la migración no.
- Se niega si ya hay ventas con receta (`INV13B_DESHACER:hay_ventas_con_receta`): con las funciones
  de antes no se podrían anular. Antes hay que decidir qué hacer con ellas.

```sql
select to_regclass('public.inv13_faltantes') faltantes,
  to_regprocedure('private.inv13_receta_venta(text,text,text)') funcion,
  (select count(*) from public.stock_operaciones where tipo = 'CONSUMO_INTERNO' and payload->>'origen' = 'INV13_RECETA') ventas_con_receta,
  (select count(*) from public.inv13_faltantes where estado = 'PENDIENTE') faltantes_pendientes;
```

## Entrega 4, paso 4 · La venta con receta se ve en tickets, resultados y caja (INV-13)

**Estado: aplicado en QA el 24/12/2026 (versión `20261224163632`; comprobación posterior correcta) y en producción el 24/12/2026 (versión `20261224210505`).**

| Paso | Archivo | md5 |
|---|---|---|
| Migración | `supabase/migrations/20261227120000_inv13c_recetas_venta_importe.sql` | `fdb840e3e4d3968e6723ce078817a6d5` |
| Deshacer | `R13c_deshacer_inv13c_recetas_venta_importe.sql` | `d947a24c598e904e37ce1d6d4fe68985` |

Necesita el paso 3. **Por qué hace falta:** con el paso 3, la venta con receta solo deja los
movimientos de los ingredientes. La pantalla saca de los movimientos `VENTA` el importe de los
tickets, de «Resultados», del panel y del desglose de la caja por medio de pago, así que esas ventas
se cobraban pero no aparecían en ninguno de esos sitios.

### Qué cambia en la base

Solo se reescriben las tres funciones internas de receta del paso 3. No cambian las funciones de
venta del TPV, la tabla de faltantes, las tablas de recetas ni los permisos.
- `private.inv13_consumir_receta_linea`: además de los ingredientes, el plato deja un movimiento
  `VENTA` con los mismos datos que cualquier venta del TPV (línea, pedido, precio, IVA e importe), más
  `origen = INV13_RECETA`, `conReceta` y la versión de la receta. **No mueve el stock del plato**
  (todas las diferencias a cero). Va dentro de la misma operación `CONSUMO_INTERNO`, así que las
  devoluciones antiguas, que buscan una operación `VENTA`, siguen respondiendo «venta no encontrada».
- `private.inv13_revertir_receta_linea`: anular antes de preparar devuelve los ingredientes, como en el
  paso 3, y deja un `REVERSO` del plato ligado a su venta, también sin stock.
- `private.inv13_merma_receta_linea`: cancelar después de preparar apunta como merma solo los
  ingredientes. El informe de mermas valora cada movimiento: con el plato contaría dos veces.
- Las ventas hechas con el paso 3, que no tienen venta del plato, se anulan y se merman igual que antes.

### Qué cambia en la pantalla (va con el mismo paquete web)

- El motor de stock lee la venta del plato como venta (cuenta en tickets, «Resultados», panel y caja)
  pero sin restar stock del plato.
- Historial de producto: «Venta con receta · plato · faltaron X» en cada ingrediente, y «· con receta
  (bajan los ingredientes)» en la venta del plato.
- Devoluciones: una venta con receta no se puede devolver al stock (sus ingredientes ya se gastaron).
  No sale en la lista; un aviso explica que el dinero se devuelve con «Reembolso económico».
- Resumen de almacén: aviso «Faltó al vender con receta» con los faltantes pendientes de los últimos
  7 días, agrupados por ingrediente, con la causa y un botón a «Inventario ciego». Solo aparece con
  la nube y el paso 3 aplicados; sin la tabla de faltantes no muestra nada.

**Comprobación previa:** la propia migración comprueba que no esté aplicada, que esté el paso 3 y que
las tres funciones de receta sean exactamente las del paso 3 (huella `md5(prosrc)` de QA, 24/12/2026).
Si algo no cuadra, falla sin cambiar nada (`INV13C_PREFLIGHT:…`).

**Deshacer:** deja las tres funciones exactamente como en el paso 3. No toca el stock, los movimientos,
los faltantes, las recetas ni el interruptor.
- Se niega si no está aplicado (`INV13C_DESHACER:no_instalada`).
- Se niega si ya hay ventas del plato con receta (`INV13C_DESHACER:hay_ventas_con_importe`): las
  funciones del paso 3 tratarían esa venta como un ingrediente al anularla.
- Orden para quitar toda la entrega: `R13c`, después `R13b`, después `R13`. Cada uno se niega si el
  siguiente paso sigue puesto.

```sql
select md5(p.prosrc) = '40b78ca27f41fe8fb70e6ba372cc2f16' paso4_aplicado,
  (select count(*) from public.movimientos_stock where tipo = 'VENTA' and datos->>'origen' = 'INV13_RECETA') ventas_plato_con_receta,
  (select count(*) from public.movimientos_stock where tipo = 'REVERSO' and datos->>'conReceta' = 'true') anulaciones_plato_con_receta
from pg_proc p where p.oid = to_regprocedure('private.inv13_consumir_receta_linea(public.pedido_lineas,text,text,jsonb)');
```

## Entrega 4 · Paquete para producción

**Estado: las tres migraciones están aplicadas en producción desde el 24/12/2026, con la autorización del
propietario. La comprobación posterior da 31 de 31 y el interruptor sigue apagado. El programa (paso 5) se
publicó el mismo día, con otra autorización: PR 298, 300 y 301 a `main` y PR 299 a `release`.**
Antes se preparó y se ensayó en una copia local de producción. Nada de `db push` ni `migration repair`: cada
migración se aplica tal cual, una a una, con su nombre.

El paquete son las tres migraciones de la entrega, sin cambiar ni una línea respecto a las que están
aplicadas en QA, más la publicación del programa. **El interruptor de recetas queda apagado en todos los
locales**: hasta que el Propietario lo encienda en Fichas, vender funciona exactamente como hoy.

### Orden y huellas

| Paso | Archivo | md5 | Versión en QA | Versión en producción |
|---|---|---|---|---|
| 0 | `PREFLIGHT_E4_recetas_solo_lectura.sql` (solo lectura) | `2e6636d8f9c9618f67e3582d3979c6a3` | — | — |
| 1 | `supabase/migrations/20261227100000_inv13_recetas_servidor.sql` | `ebcbfa1bc5e350e9d4fe16324674d3d7` | `20261224132438` | `20261224210153` |
| 2 | `supabase/migrations/20261227110000_inv13b_recetas_venta.sql` | `42ebfbdc434f54de062017d469a280d8` | `20261224154844` | `20261224210354` |
| 3 | `supabase/migrations/20261227120000_inv13c_recetas_venta_importe.sql` | `fdb840e3e4d3968e6723ce078817a6d5` | `20261224163632` | `20261224210505` |
| 4 | `POSTFLIGHT_E4_recetas_solo_lectura.sql` (solo lectura) | `6007f213dba2d61220f297b8d6f5a085` | — | — |
| 5 | Publicar el programa: PR de la rama a `main`, después `main` → `release` | — | — | publicado el 24/12/2026 (PR 299); la web sirve `fuente.js?v=inv13p8-20261224` |

Deshacer, en este orden y solo si hace falta:

| Archivo | md5 |
|---|---|
| `R13c_deshacer_inv13c_recetas_venta_importe.sql` | `d947a24c598e904e37ce1d6d4fe68985` |
| `R13b_deshacer_inv13b_recetas_venta.sql` | `b539a8e7285671c7b0ab7ead523ba7f1` |
| `R13_deshacer_inv13_recetas_servidor.sql` | `f3fb20b9c1f1733e1bda136ef7e54c03` |

Cada uno se niega si el paso siguiente sigue puesto, si ya hay ventas con receta o si algún local tiene el
interruptor encendido (detalle en las secciones de los pasos 1, 3 y 4).

### Antes de aplicar

`PREFLIGHT_E4_recetas_solo_lectura.sql` en producción. Deben salir a `true` `entrega4_no_aplicada`,
`dependencias` y las cuatro funciones de venta (`venta_consumir`, `venta_reservar`, `venta_revertir`,
`venta_merma`). Anotar `operaciones`, `movimientos` y `lineas_stock`.

Comprobado en producción el 24/12/2026 (solo lectura): todo a `true`; las cuatro funciones de venta tienen
la huella que espera el paso 2; 0 locales con stock por espacios; 0 empresas con fichas de coste; 9
operaciones, 9 movimientos y 8 líneas de stock. Producción tampoco tiene nada de la entrega 3.

### Aplicar

Las tres migraciones, en orden y sin esperar entre ellas. Cada una vuelve a comprobarse a sí misma y falla
sin cambiar nada si la base no es la esperada (`INV13_PREFLIGHT`, `INV13B_PREFLIGHT`, `INV13C_PREFLIGHT`).
Si una falla, no seguir: las anteriores se pueden dejar puestas (con el interruptor apagado no cambian
nada) o quitarse con su «deshacer».

### Después de aplicar

`POSTFLIGHT_E4_recetas_solo_lectura.sql`. Las 31 filas deben dar `ok = true`:
- huella y permisos de las 12 funciones, iguales a QA;
- las 3 tablas con RLS y solo lectura para `authenticated`;
- 0 locales con el interruptor encendido, 0 recetas, 0 faltantes y 0 ventas con receta.

Los recuentos del final deben ser iguales a los de la previa, salvo ventas hechas entre medias.

### Programa (código)

**Primero las migraciones, después el programa.**
- El programa de hoy con la base nueva vende igual: con el interruptor apagado las ventas, anulaciones y
  mermas dejan exactamente lo mismo (comprobado en el ensayo).
- Al revés no: el programa nuevo sin la base daría error al guardar una receta en Fichas.

La publicación cambia la versión de caché para que los navegadores recarguen. Comprobar que la página
pide `fuente.js?v=inv13p8-20261224` y `inventario-motor-stock-v1.js?v=inv13p7-20261224`.

**El programa lleva también las pantallas de la entrega 3, que en producción no tiene sus migraciones.**
Están hechas para funcionar sin ellas:
- la lectura del catálogo y su comprobación doble vuelven a la lista de siempre y no muestran nada;
- «Eliminar proveedor» decide con lo que ve la pantalla;
- «Fusionar productos» dice que todavía no está disponible y deja de ofrecerse.

Se comprobó cruzando todas las funciones y tablas que llama el programa con las de producción. Solo faltan
las tres de recetas, que llegan con este paquete, y las cuatro de la entrega 3, que se portan como se ha
dicho.

### Ensayo en la copia local de producción (24/12/2026)

Esquema de producción extraído en solo lectura y montado en un PostgreSQL 17 local. Al compararlo con
producción:
- tablas, columnas, políticas, disparadores y permisos de funciones son idénticos;
- las funciones son idénticas salvo comentarios en 45 ajenas a la venta, y las cuatro de venta son
  idénticas byte a byte;
- `pg_cron` y `pg_net` se sustituyen por esquemas mínimos.

Los datos del ensayo son ficticios.

| Comprobación | Resultado |
|---|---|
| Las 3 migraciones sobre la copia | aplicadas, sin error |
| Venta de hoy (consumir, repetir, anular, repetir) antes y después del paquete, con el interruptor apagado | stock, líneas, movimientos y operaciones **idénticos** |
| Venta con receta, interruptor encendido (solo en la copia) | bajan los ingredientes, no el plato; anular los devuelve; repetir no descuenta dos veces |
| Instalar → deshacer → reinstalar | estructura (`pg_dump`) y datos **idénticos** en cada vuelta |
| Deshacer paso a paso (R13c, R13b, R13) | cada paso deja la base idéntica al estado anterior |
| Repetir una migración o aplicarla fuera de orden | rechazado (`ya_aplicada`, `falta_paso1`, `falta_paso3`), sin cambios |
| Un «deshacer» fuera de orden, con ventas con receta o con el interruptor encendido | rechazado (`paso3_instalado`, `paso4_instalado`, `no_instalada`, `hay_ventas_con_importe`, `hay_ventas_con_receta`, `recetas_activas`) |
| Comprobación previa | todo `true` sin el paquete; avisa (`false`) con el paquete puesto |
| Comprobación posterior | 31/31 con el paquete; en QA, 29/31 (los dos «no» son los faltantes y las ventas de la prueba del paso 5) |

Prueba que ata el paquete a las migraciones (sin base de datos): `tests/inventario/inv13-paquete-produccion-contract.mjs`.

### Aplicación en producción (24/12/2026)

Con la autorización del propietario. Cada migración se envió tal cual está en el repositorio, con su nombre,
y se comprobó antes de pasar a la siguiente.

| Momento | Resultado |
|---|---|
| Comprobación previa, justo antes | todo `true`; 0 locales con stock por espacios; 9 operaciones, 9 movimientos y 8 líneas de stock |
| `inv13_recetas_servidor` | aplicada a la primera, versión `20261224210153`. Las 3 funciones nuevas, iguales que en QA; 0 recetas y 0 interruptores; la venta, sin tocar |
| `inv13b_recetas_venta` | aplicada a la primera, versión `20261224210354`. Las 4 funciones de venta y la de guardar receta, iguales que en QA; 0 faltantes |
| `inv13c_recetas_venta_importe` | aplicada a la primera, versión `20261224210505` |
| Comprobación posterior | **31 de 31**. Recuentos sin cambios: 9 operaciones, 9 movimientos y 8 líneas de stock |
| Avisos de seguridad de Supabase | nada nuevo salvo el aviso habitual de que las 3 funciones públicas de recetas se pueden llamar con sesión iniciada, como otras 314. Es a propósito: cada una comprueba el rol y el local |

Antes de publicar el programa, nadie usaba estas funciones. Ya está publicado (24/12/2026), pero con el
interruptor apagado se vende igual hasta que el Propietario lo encienda en Fichas. Detalle de la publicación
en `docs/auditoria-inventario/20_AVANCE_FASE_4.md`, «Publicación del programa».

## Entrega 5 · Paquete para producción

**Estado: la migración está aplicada en producción desde el 25/12/2026, con la autorización del propietario.
La comprobación posterior da 36 de 36. El programa se publicó el mismo día, con otra autorización: PR 312 a
`main` y PR 313 a `release`.**
Antes se preparó y se ensayó en una copia local de producción.
Nada de `db push` ni `migration repair`: la migración se aplica tal cual, con su nombre.

El paquete es una sola migración, sin cambiar ni una línea respecto a la que está aplicada en QA, más la
publicación del programa. No hay interruptor: en cuanto se aplica, el servidor lleva el saldo de cada lote.
Los movimientos de stock, los albaranes y el stock no cambian; los lotes son un registro aparte y, si el
reparto fallara, el movimiento sigue adelante y el fallo queda en `private.inv14_errores`.

**Los lotes ya recibidos se crean al aplicar como «estimado»**, con la misma cuenta que hacía el programa
(lo recibido menos las mermas de ese lote, y nunca más que el stock). En producción hoy es 1 lote.

### Orden y huellas

| Paso | Archivo | md5 | Versión en QA | Versión en producción |
|---|---|---|---|---|
| 0 | `PREFLIGHT_E5_lotes_solo_lectura.sql` (solo lectura) | `d35c78602a5c953eead5d919db0ed42f` | — | — |
| 1 | `supabase/migrations/20261229100000_inv14_lotes.sql` | `2fe1ee1de8fdc45fecd97a58f8f0b488` | `20261225181203` | `20261225184557` |
| 2 | `POSTFLIGHT_E5_lotes_solo_lectura.sql` (solo lectura) | `83e6593ca6fb86de27276cd6e3a147a8` | — | — |
| 3 | Publicar el programa: PR de la rama a `main`, después `main` → `release` | — | — | publicado el 25/12/2026 (PR 313); la web sirve `fuente.js?v=inv14l1-20261225` |

Deshacer, solo si hace falta:

| Archivo | md5 |
|---|---|
| `R14_deshacer_inv14_lotes.sql` | `1241ae4c445336aadc3573ed436fbd14` |

Quita los disparadores, las 14 funciones y las 3 tablas. No toca movimientos, albaranes ni stock; se pierde
el saldo y el historial de cada lote (al volver a aplicar se crean otra vez como «estimado»). Se niega si no
está aplicada (`INV14_DESHACER:no_aplicada`) o si hay algún lote bloqueado (`INV14_DESHACER:lotes_bloqueados`):
una retirada en curso no se borra sin decidirlo.

### Antes de aplicar

`PREFLIGHT_E5_lotes_solo_lectura.sql` en producción. Deben salir a `true` `entrega5_no_aplicada` y
`dependencias`, y `disparadores_inv14` a 0. Anotar `lineas_con_lote` (los lotes que creará la carga
inicial), `operaciones` y `movimientos`.

Comprobado en producción el 25/12/2026 (solo lectura): no aplicada, dependencias presentes, 0 disparadores;
1 albarán confirmado con 1 línea con lote (sin caducidad, sin entrada de stock en el servidor y sin mermas
de ese lote); 9 operaciones y 9 movimientos. Las tablas, columnas y disparadores que toca la migración y las
funciones de stock que la rodean son las mismas que en la copia local (30 de 32 huellas iguales; las 2 de
venta solo cambian en espacios y comentarios).

### Aplicar

La migración vuelve a comprobarse a sí misma y falla sin cambiar nada si la base no es la esperada
(`INV14_PREFLIGHT:falta_tabla`, `faltan_funciones` o `ya_aplicada`).

### Después de aplicar

`POSTFLIGHT_E5_lotes_solo_lectura.sql`. Las 36 filas deben dar `ok = true`:
- huella y permisos de las 14 funciones, iguales a QA (las 3 públicas para `authenticated`, ninguna para `anon`);
- las 3 tablas con RLS y sin permisos para la web (la pantalla usa las funciones);
- los 2 disparadores activos;
- 0 errores de reparto, 0 lotes bloqueados y los lotes de la carga inicial «estimado».

Los recuentos del final: `lotes` igual a `lineas_con_lote` de la previa (1), 0 consumos, y operaciones y
movimientos iguales a la previa, salvo lo hecho entre medias. En QA la posterior da 35 de 36: la que falta
es la de «estimado», porque allí están los lotes que creó la prueba en QA-A2.

### Programa (código)

**Primero la migración, después el programa.**
- El programa de hoy con la base nueva funciona igual: los disparadores no cambian lo que guardan las
  recepciones, ventas, mermas y anulaciones (comprobado en el ensayo con las funciones de producción).
- El programa nuevo sin la base no se rompe: las caducidades vuelven a la estimación de siempre, pero buscar
  y bloquear un lote darían aviso. Por eso va después.

La publicación cambia la versión de caché para que los navegadores recarguen. Comprobar que la página pide
`fuente.js?v=inv14l1-20261225`. Ese programa lleva también las entregas 2 a 4 de la fase 5, que no necesitan
nada de la base.

### Ensayo en la copia local de producción (25/12/2026)

Misma copia que en la entrega 1 de la fase 5 (estructura de producción con INV-33, montada en PostgreSQL
17), sin datos de producción. Los datos del ensayo son ficticios y reproducen el caso de producción: un
albarán confirmado con una línea con lote y sin entrada de stock en el servidor. Script:
`ensayo14.sh` (en el área de trabajo de la sesión, no en el repositorio).

| Comprobación | Resultado |
|---|---|
| Comprobación previa sin el paquete | `true`, `true`, 0 disparadores, 1 línea con lote |
| Aplicar | sin error, 52 ms; movimientos, operaciones, stock y albaranes **idénticos** |
| Carga inicial | 1 lote, «estimado», saldo = lo recibido (5), sin entrada en el servidor |
| Comprobación posterior | **36 de 36** |
| Comprobación previa con el paquete puesto | avisa (`false`, 2 disparadores) |
| Aplicar dos veces | rechazado (`INV14_PREFLIGHT:ya_aplicada`), estructura sin cambios |
| Deshacer → volver a aplicar | estructura (`pg_dump`) y datos **idénticos** en cada vuelta |
| Deshacer sin el paquete / con un lote bloqueado | rechazado (`no_aplicada`, `lotes_bloqueados`), sin cambios |
| Deshacer después de usarlo | quita las 3 tablas; los movimientos se quedan |
| El programa con la base nueva, como usuario autenticado y con las funciones de producción | entrada de stock + albarán con 2 lotes (6 y 4); venta de 3 sale del que caduca antes (queda 1); bloquear sin motivo se niega (`motivo_requerido`) y con motivo se bloquea; merma de 2 del lote bloqueado; buscar el lote da su proveedor, saldo y destino; anular otro albarán anula su lote; 0 errores; stock 5 = saldo de lotes 5 |
| `anon` | no puede usar las funciones (`permission denied`) |

Prueba que ata el paquete a la migración (sin base de datos): `tests/inventario/inv14-paquete-produccion-contract.mjs`.

### Aplicación en producción (25/12/2026)

Con la autorización del propietario. La migración se envió tal cual está en el repositorio, con su nombre.

| Momento | Resultado |
|---|---|
| Comprobación previa, justo antes | todo `true`, 0 disparadores; 1 albarán confirmado con 1 línea con lote; 9 operaciones, 9 movimientos |
| `inv14_lotes` | aplicada a la primera, versión `20261225184557` |
| Comprobación posterior | **36 de 36**: las 14 funciones iguales que en QA, permisos, tablas, disparadores y 0 errores |
| Carga inicial | 1 lote «estimado», sin entrada en el servidor; su saldo es el stock que hay hoy del producto (menor que lo recibido: la carga nunca deja más en lotes que en stock) |
| Datos | operaciones (9), movimientos (9), albaranes (1) y stock (misma huella) **sin cambios** |
| Avisos de seguridad de Supabase | solo los esperados: las 3 tablas tienen RLS sin políticas (a propósito: nadie las lee directamente) y las 3 funciones públicas se pueden llamar con sesión iniciada, como las demás; cada una comprueba el local y el rol |

El programa publicado hoy no usa las funciones nuevas; los lotes se van llevando en el servidor con cada
movimiento. La pantalla de lotes llega al publicar `fuente.js?v=inv14l1-20261225`.
