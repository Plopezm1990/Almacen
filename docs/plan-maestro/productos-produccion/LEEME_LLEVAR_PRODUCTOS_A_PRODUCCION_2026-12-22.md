# Llevar a producción lo hecho en Productos (paquete del 22/12/2026)

> **Estado:** preparado y ensayado. **No se ha tocado producción** (solo lecturas). Cada paso en producción necesita la autorización expresa del propietario. Se empieza después de la publicación de la noche del 22 al 23/12 (F1, F3 y D-28b).

**Aplicado el 23/12/2026** con la autorización del propietario (P1 el 22/12; P2, P3 y P4 el 23/12).
- **P1:** la huella pasa de `2ffe5a02…` a `0a74d9ab…`. Los permisos y la función de 4 argumentos no cambian. Se aplicó nada más confirmar que la publicación de la noche había salido bien. La tarea programada de las 09:13 quedó desactivada.
- **P2:** disparador, función de registro y función de lectura con las mismas huellas que en QA. La tabla no se lee directamente y empieza vacía.
- **P3:** espacio privado de 512 KB, solo JPEG y WebP. Las 4 reglas y la función tienen las mismas huellas que en QA, y `anon` no puede usarla.
- **P4:** PR 282 a `main`, PR 283 de sincronización (sin cambios de archivos) y PR 284 a `release`. Las 40 comprobaciones del PR 284 pasaron. Producción sirve `fuente.js?v=inventario-f1-inv01-20261222` y la pantalla de entrada carga bien. La consola muestra un aviso de CSP por un script incrustado. **Revisado el 23/12:** viene de la insignia «Powered by Netlify» (`iframe#nl-badge-frame`), que Netlify mete en la página al servirla. Nuestra regla `script-src 'self'` bloquea su script, así que la insignia no se dibuja. No es código del programa y no afecta a nada. No se debe relajar la regla para dejarla pasar. Para quitar el aviso, se desactiva la insignia en Netlify (Project configuration → General → Powered by Netlify badge), si el plan lo permite.

Detalle de cada cambio: `docs/plan-maestro/AUDITORIA_PRODUCTOS_2026-12-22.md`.

## 1. Qué lleva

| Paso | Qué | Migración | Por qué |
|---|---|---|---|
| P1 | Arreglo del guardado de productos | `20261222210000_productos_guardar_lista_remoto_correcto.sql` | Producción tiene el mismo fallo que QA: el servidor puede rechazar un cambio (por ejemplo, de precio) y la pantalla parece que ha guardado. Es lo más urgente. |
| P2 | Historial de cambios de precio y coste | `20261222200000_producto_precio_historial.sql` | Apunta cada cambio de precio de venta, coste e IVA (antes, después, cuándo y quién). |
| P3 | Espacio privado para las fotos de producto | `20261222220000_producto_fotos.sql` | Espacio `productos-fotos` con reglas por empresa y local. |
| P4 | Publicar la pantalla | rama de trabajo → PR a main → PR main→release | F2, F4–F6, V1–V8, sección 4 (archivar, duplicar, stock bajo, ordenar, historial, foto), aviso de rechazo con «Descartar mi cambio» y sin campos vacíos nuevos. |

Orden recomendado: P1 → P2 → P3 → P4. La pantalla aguanta sin P2 y P3: sin P2 dice «El historial de precios aún no está activado en este servidor» y sin P3 la foto no se puede subir y lo dice. Aun así, conviene aplicar el servidor antes de publicar.

## 2. Comprobado en producción (22/12, solo lectura)

- La función de guardado de 6 argumentos tiene la huella que espera P1: `2ffe5a0244ed39881c66ab1bc8825d33`. Permisos: `{postgres=X/postgres,authenticated=X/postgres}`.
- La de 4 argumentos tiene la huella `ef94da557d5c3d4cc8c671a97827e3b4`, igual que en QA.
- `private.plataforma_kv_permitido` tiene la huella `0a5d920cb6ef11bba93b844ab5025900`, igual que en QA. Las reglas de las fotos y el historial dependen de ella.
- No existen la tabla ni la función del historial, ni la función de las fotos.
- No hay ningún espacio de archivos (Storage) ni reglas sobre `storage.objects`.
- `almacen_kv` tiene 4 disparadores (`abc_productos_solo_rpc`, `almacen_kv_actualizar_fecha`, `pm05_zz_plataforma_f4_kv_empresa_trg`, `pm07_bootstrap_stock_desde_productos_kv`) y una sola fila de productos. P2 añade `producto_precio_historial_trg`.
- Storage tiene los mismos 11 disparadores que QA, donde crear el espacio por SQL funcionó.
- Última migración aplicada: `20261221225910`.

## 3. Ensayo

Cada migración tiene su prueba PGlite. Las tres ensayan también deshacer, deshacer dos veces y volver a aplicar:

| Paso | Prueba | Qué se fija además del deshacer |
|---|---|---|
| P1 | `tests/rediseno/productos-guardar-lista-remoto-pglite-contract.mjs` | Con las funciones reales del repositorio (la anterior queda con la huella de producción): el caso del agua ya no se rechaza, el stock del equipo no se cuela, el stock mínimo en piso se guarda y los conflictos reales siguen saltando. |
| P2 | `tests/rediseno/producto-precio-historial-pglite-contract.mjs` | Apunta los cambios de precio, coste e IVA, no apunta los que no cambian y solo se lee con permiso. |
| P3 | `tests/rediseno/producto-fotos-pglite-contract.mjs` | Editor sube, cambia y quita; quien solo lee ve; otra empresa u otro local no; rutas mal formadas rechazadas. |

Las tres migraciones están aplicadas en QA desde el 22/12 y probadas en el navegador con la cuenta de pruebas (QA-A2): guardado, historial, foto en «Editar producto», lista, TPV y etiquetas.

## 4. Cómo se aplica cada paso (con autorización)

Con la herramienta de migraciones de Supabase (`apply_migration`), pasando el archivo tal cual pero **sin las líneas `begin;` y `commit;`**, porque la herramienta ya abre su propia transacción. Nombres: `productos_guardar_lista_remoto_correcto`, `producto_precio_historial` y `producto_fotos`. Nada de `db push` ni `migration repair`.

Cada migración comprueba antes cómo está producción y se para sin cambiar nada si no es lo esperado (`ABC_P3C_REMOTO_PREFLIGHT`, `PRECIO_HISTORIAL_PREFLIGHT_FALLO`, `PRODUCTO_FOTOS_PREFLIGHT_FALLO`).

Comprobación después de cada paso (solo lectura):

- P1: la huella de la función de 6 argumentos pasa a `0a74d9abbd33269801732da9abc6c801` (igual que QA) y los permisos no cambian.
- P2: existen la tabla, `abc_producto_precio_historial` y el disparador. Huellas en QA: disparador `61a4287a847db3cf860165598c80778f`, lectura `612b8bc5dd8d9c802a60edc863824153`.
- P3: espacio `productos-fotos` privado, de 512 KB, solo JPEG y WebP; las 4 reglas `productos_fotos_*`; `private.producto_foto_ruta_permitida` con la huella de QA `a561ddf6c7e355edc025a3fb5ff1d292`, que `anon` no puede ejecutar.

## 5. Deshacer

Los archivos de esta carpeta los genera `armar_paquete.py`. Cada uno se niega si el paso no está aplicado:

- `DESHACER_P1_GUARDADO.sql`: vuelve a poner la función anterior. Antes comprueba que la actual es la del arreglo, y después que ha quedado la huella `2ffe5a02…`.
- `DESHACER_P2_HISTORIAL.sql`: quita el disparador, las funciones y la tabla. **Se pierde lo apuntado en el historial.**
- `DESHACER_P3_FOTOS.sql`: quita las 4 reglas y la función. Se niega si ya hay fotos guardadas. El espacio no se puede borrar con SQL (Supabase lo impide con `protect_delete`): si se quiere quitar, se borra desde el panel de Supabase (Storage). Para volver a aplicar P3 hay que borrarlo antes.
- P4: se vuelve a la versión anterior de la web.

## 6. Publicar la pantalla (P4)

**Preparado el 23/12:** PR 282 (rama `claude/publicar-inventario-productos`) abierto hacia `main`,
**sin fusionar**. Lleva también el programa de la fase 1 del inventario, cuyas migraciones ya están
en producción. Comprobaciones del PR en verde, batería local con 432 bien (solo falla la de Netlify,
como siempre) y PGlite 45 de 45. Producción comprobada el 23/12 (solo lectura): P1, P2 y P3 siguen
sin aplicar y sus comprobaciones previas coinciden.

Después de la publicación de esta noche, la rama de trabajo solo lleva, respecto a main, lo de Productos y la documentación.

Pasos:
1. PR de la rama a main.
2. PR de main a release, con todas las comprobaciones en verde (también `p2-p06` y `gate-final`).
3. Fusionar cada uno solo con autorización.
4. Comprobar que producción sirve `fuente.js?v=productos-fotos-etiquetas-20261222` (o la marca que tenga entonces).
