# Apariencia de la empresa · Paquete para producción

Las entregas 1 a 5 de la auditoría de apariencia (`docs/auditoria-apariencia-empresa/`) son casi todas del programa.
Solo la entrega 5 trae algo para el servidor: la función que lee **los últimos 10 cambios de apariencia** de la
empresa (`public.abc_apariencia_historial`), para la lista «Cambios anteriores» de la ventana Apariencia.

La función **solo lee**. No crea tablas, no cambia datos y no toca las otras funciones de apariencia.

## Orden y huellas

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa (solo lectura) | `PREFLIGHT_E5_historial_solo_lectura.sql` | `670126ef67f47e26efa0fc5c2198b841` |
| 2. Migración | `supabase/migrations/20261230100000_apar5_apariencia_historial.sql` | `077b6e9e025b4aa5aa66b1e5a29a3168` |
| 3. Comprobación posterior (solo lectura) | `POSTFLIGHT_E5_historial_solo_lectura.sql` | `3644461fd9cc0053bc9c12da683c2da2` |
| 4. Programa | PR de la rama a `main` y después `main` → `release` | versión `apar5-20261226` |

Huella del cuerpo de la función (igual en el repositorio y en QA): `61eceea32824e7b276dc76856ad3d4ae`.

## Deshacer

| Archivo | md5 | Qué hace |
|---|---|---|
| `RAP5_deshacer_apar5_historial.sql` | `b2626aec604fbc215f1a877ca91732fc` | Borra `public.abc_apariencia_historial(text)`. Si no está, se para con `APAR5_DESHACER:no_aplicada` y no cambia nada. |

Deshacer no borra datos: los cambios guardados siguen en `apariencia_revisiones`. El programa, sin la función,
muestra «Los cambios anteriores todavía no están disponibles.» y todo lo demás sigue igual.

## Antes de aplicar

Ejecutar `PREFLIGHT_E5_historial_solo_lectura.sql`. Tienen que salir a `true`:

- `historial_no_aplicada`: la función todavía no existe.
- `funciones_iguales_a_qa`: las cinco funciones de apariencia de las que depende son las mismas que en QA
  (leer, guardar, restaurar, listar delegaciones y el permiso `private.abc_apariencia_puede_aplicar`).
- `columnas`: las 18 columnas que lee la función existen.

`funciones_distintas` tiene que salir vacío. Anotar los tres recuentos (empresas con apariencia, con diseño propio
y cambios guardados): la migración no los cambia.

Comprobación previa en producción (26/12/2026, solo lectura): las tres a `true`, ninguna función distinta,
**1 empresa con apariencia guardada**, 0 con diseño propio (todas en Órbita sin paleta) y 4 cambios guardados.

Producción guarda el texto de esas cinco funciones con saltos de línea de Windows; QA también. Las huellas de la
comprobación previa son las de producción y QA tal cual.

## Aplicar

Aplicar `supabase/migrations/20261230100000_apar5_apariencia_historial.sql` con `apply_migration`
(nombre `apar5_apariencia_historial`), igual que en QA el 26/12/2026. Es una sola sentencia
`create or replace function` con sus permisos: tarda menos de un segundo y no bloquea tablas.

## Después de aplicar

Ejecutar `POSTFLIGHT_E5_historial_solo_lectura.sql`. Las 10 filas tienen que salir `ok = true`:

1. la función existe;
2. su huella es `61eceea32824e7b276dc76856ad3d4ae`;
3. se ejecuta con los permisos del dueño (`security definer`);
4. solo lee (`stable`);
5. `search_path` vacío;
6. devuelve `jsonb`;
7. sin sesión no se puede llamar;
8. con sesión sí;
9. nadie más tiene permiso;
10. las otras cinco funciones de apariencia no han cambiado.

La fila 100 repite los recuentos: tienen que ser los de la comprobación previa.

En QA (26/12/2026), con la migración ya aplicada: 10 de 10.

## Programa (código)

Orden: **primero la migración, después el programa**. Los dos órdenes funcionan:

- **Migración antes que el programa** (el orden previsto): el programa publicado hoy no llama a la función, así
  que nadie nota nada hasta que se publica el programa nuevo.
- **Programa antes que la migración**: la lista «Cambios anteriores» muestra
  «Los cambios anteriores todavía no están disponibles.». Guardar, volver al anterior y el resto de la ventana
  funcionan igual. En cuanto se aplica la migración, la lista aparece sin publicar nada más.

El programa de las entregas 1 a 5 lleva la versión `apar5-20261226` en `index.html`
(`fuente.js`, `la-apariencia.js`, `la-apariencia.css` y `la-apariencia-editor.js`).

**Aviso a las empresas:** el aspecto de la pantalla cambia con las entregas 1 a 4 (colores que ahora sí llegan,
contraste, ventana Apariencia nueva). Hoy hay 1 empresa con apariencia guardada en producción, sin diseño propio.

## Ensayo en la copia local de producción

Copia local en PostgreSQL 17 con la estructura de producción (`t1`). Las cinco funciones de apariencia de la
copia son las de producción; solo se igualaron los saltos de línea (en una base de ensayo aparte) para que la
comprobación previa diera las mismas huellas. Datos ficticios: una empresa con 4 cambios, como producción
(solo el número), una persona Propietario y una Cajero/a.

| Paso | Resultado |
|---|---|
| Comprobación previa | `true / true / true`, ninguna distinta, recuentos 1 / 0 / 4 |
| Aplicar | sin error, 36 ms; apariencia y cambios guardados sin tocar |
| Comprobación posterior | 10 de 10, recuentos 1 / 0 / 4 |
| Comprobación previa con la migración puesta | `historial_no_aplicada = false` (avisa) |
| Aplicar dos veces | sin error; estructura igual que tras aplicar una vez |
| Deshacer | estructura igual que antes de aplicar, datos iguales |
| Volver a aplicar | estructura igual que tras aplicar |
| Deshacer sin la migración | se para con `APAR5_DESHACER:no_aplicada`, nada cambia |
| La función | la Propietario ve 4 cambios, el vigente arriba y con su nombre; Cajero/a y sin sesión: `apariencia_no_autorizada` |

La prueba `tests/rediseno/apar5-paquete-produccion-contract.mjs` ata este paquete a la migración sin base de
datos (huellas, solo lectura, permisos y orden).

## Aplicación en producción

Autorizada por el propietario y aplicada el 26/12/2026 con `apply_migration` (nombre `apar5_apariencia_historial`).

- Comprobación previa justo antes: `true / true / true`, ninguna función distinta, recuentos 1 / 0 / 4.
- Aplicar: sin error.
- Comprobación posterior: 10 de 10; recuentos 1 / 0 / 4, iguales que antes.
- Programa: PR https://github.com/Plopezm1990/Almacen/pull/322 fusionada en `main`; publicación con
  https://github.com/Plopezm1990/Almacen/pull/323 (`main` → `release`).
