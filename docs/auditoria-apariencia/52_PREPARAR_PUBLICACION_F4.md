# 52 · Preparar la publicación de los arreglos F4

Fecha: 02/01/2027. Estado: **publicado el 02/01/2027** (ver «Resultado de la publicación» al final). No se ha tocado
QA-A1.

Arreglos: [50](50_ARREGLOS_ENSAYO_F4.md). Prueba en QA-A2: [51](51_PRUEBA_QA_ARREGLOS_F4.md).

## En una frase

La migración F4-H1 está lista para producción. La previa sale bien en producción, y en la copia local de producción
se aplica, se repite, se deshace y se vuelve a aplicar sin problemas. Al terminar, las funciones quedan iguales byte a
byte que en QA.

## Qué se publica

| Pieza | Qué trae | Dónde se probó |
|---|---|---|
| F4-H1 · migración | La venta rápida ya no pide ruta a cocina. Cancelar una línea que nunca llegó a cocina no crea comanda | QA el 02/01/2027 (doc 51) |
| Programa | Todo lo que la rama lleva por delante de `main`: los arreglos F4-H1 a F4-H8 en pantalla y la fase 6 de inventario (ver abajo) | F4: QA-A2 (doc 51). Fase 6: solo en local |

## Orden y huellas

Primero la migración y después el programa.

| Paso | Archivo | md5 |
|---|---|---|
| 1. Comprobación previa | `supabase/production-migrations/f4-venta-rapida-sin-ruta/PREFLIGHT_F4H1_venta_rapida_sin_ruta_solo_lectura.sql` | ver README |
| 2. Migración | `supabase/migrations/20270102110000_f4_h1_venta_rapida_sin_ruta.sql` | `90e40a318373308521477a1ef458c9a2` |
| 3. Comprobación posterior | `supabase/production-migrations/f4-venta-rapida-sin-ruta/POSTFLIGHT_F4H1_venta_rapida_sin_ruta_solo_lectura.sql` | ver README |
| 4. Programa | PR de la rama a `main` y después `main` → `release` | versión `f4fix-20270102` |

- La migración se aplica tal cual está en el repositorio y con su nombre. Nada de `db push` ni `migration repair`.
- La previa va justo antes y la posterior justo después. En las dos, todo debe salir a `true`. Si algo sale mal, se
  para ahí.
- Las huellas de la previa, la posterior y el deshacer están en el README de la carpeta
  `supabase/production-migrations/f4-venta-rapida-sin-ruta/`.

## Comprobación previa en producción (solo lectura, 02/01/2027)

| Comprobación | Resultado |
|---|---|
| La marca de venta rápida y las dos funciones existen | `true` |
| Las dos funciones son las esperadas (`430890be…` y `40efc1af…`, las mismas que tenía QA antes) | `true` |
| F4-H1 aún no está | `true` |
| El disparador de comandas está puesto | `true` |
| Nadie de fuera (anon, authenticated, service_role) puede llamarlas | sí, ya hoy |
| Última migración en producción | `20270101203954` (la publicación del 01/01) |
| F4-H1 y la fase 6 registradas | 0 |

La posterior se pasó también en QA (solo lectura): todo `true`, con las huellas `0b247d58…` y `a4897739…`.

## Ensayo en la copia local de producción (02/01/2027)

Sobre la copia local (PostgreSQL 17) con las cinco migraciones del 01/01 ya puestas, como producción hoy. Datos
ficticios.

| Comprobación | Resultado |
|---|---|
| Previa | toda a `true`, con las huellas de producción |
| Aplicar | a la primera, 200 ms |
| Posterior | toda a `true`, con las huellas de QA (`0b247d58…` y `a4897739…`) |
| Previa con la migración puesta | «no aplicada» sale `false`, como debe |
| Repetir la migración | no hace nada; la base queda idéntica |
| Deshacer | la base queda **idéntica** a la de antes (estructura y datos); la previa vuelve a pasar |
| Deshacer sin la migración puesta | no cambia nada |
| Volver a aplicar tras deshacer | base idéntica a la primera vez |
| Qué cambia | solo las dos funciones (11 líneas del volcado de estructura) |

## Programa (paso 4)

- La rama va 9 commits por delante de `main` y 0 por detrás. `main` lleva 2 commits de documentos que `release` no
  tiene, y `release` tiene un merge que `main` no tiene, como en la publicación anterior.
- `index.html` pide `fuente.js?v=f4fix-20270102`. En producción está `fuente.js?v=q31-20270101`.
- Lo que el programa nuevo pide al servidor ya existe en producción, menos `inv_avisos_diarios_leer` e
  `inv_avisos_diarios_guardar`, que son de la fase 6.
- Sin F4-H1 en el servidor, una venta rápida de productos sin ruta a cocina sigue fallando como hoy en producción,
  con el mismo aviso («Configura la ruta y vuelve a intentarlo»). Por eso la migración va primero.

### La fase 6 de inventario va también en el programa

El programa publica todo lo que hay en la rama. Eso incluye las tres entregas de la fase 6
([24](../auditoria-inventario/24_AVANCE_FASE_6.md)):

| Entrega | Qué se ve en producción con este programa | Probada |
|---|---|---|
| 1 · Reposición que resta lo pedido (INV-26) | «Pide ya» resta lo pendiente de los pedidos abiertos | En local, no en QA-A2 |
| 2 · Resumen diario al móvil | **Nada.** Su migración (`20270102100000_f6_avisos_diarios.sql`) no está ni en QA ni en producción, y sin ella la tarjeta no sale (prueba `f6e2-resumen-diario-ui-runtime`, R2) | En local |
| 3 · Lector de códigos en iPhone y Android (INV-34) | El lector usa ZXing si el navegador no tiene lector propio | En Chromium con cámara falsa; falta un teléfono de verdad |

La migración de la fase 6 y la función `avisos-diarios` **no** van en esta publicación: siguen esperando tu permiso
para QA.

## Si algo sale mal

| Paso | Cómo se deshace |
|---|---|
| Programa | PR de `release` al commit anterior |
| F4-H1 | `supabase/production-migrations/f4-venta-rapida-sin-ruta/RF4H1_deshacer_f4_h1_venta_rapida_sin_ruta.sql` y después la previa, que debe volver a salir toda a `true` |

El deshacer no toca datos. Las comandas que no se crearon mientras estuvo puesta no hacían falta.

## Prueba que ata este plan al paquete

`tests/rediseno/pubf4-paquete-f4h1-contract.mjs` comprueba:
- que el README lleva la huella de la migración, la previa, la posterior y el deshacer;
- que la previa y la posterior solo leen;
- que en PGlite la previa pasa sobre las funciones de producción, la posterior da las huellas de QA y el deshacer
  devuelve la previa;
- que este documento nombra la migración con su huella, sus tres archivos, la versión del programa y la fase 6.

## Resultado de la publicación (02/01/2027)

Con tu permiso («Aplicar y publicar»):

1. **Previa en producción**, repetida justo antes de aplicar: todo `true`, huellas `430890be…` y `40efc1af…`.
2. **Migración aplicada** en producción: `f4_h1_venta_rapida_sin_ruta` (versión `20270102105618` en el historial).
3. **Posterior en producción**: todo `true`. Huellas `0b247d58bd57adce93812b902ee06107` y
   `a4897739cccd3b67c15e2fe5a7c7bee4`, las mismas que en QA. Nadie de fuera puede llamar a las dos funciones.
4. **Programa publicado**:

| Paso | PR | Resultado |
|---|---|---|
| Rama → `main` | Plopezm1990/Almacen#328 | Fusionada (comprobaciones y vista previa de Netlify bien) |
| `release` dentro de `main` | Plopezm1990/Almacen#330 | Fusionada. No cambia ningún archivo |
| `main` → `release` | Plopezm1990/Almacen#329 | Fusionada: 36 comprobaciones bien, 4 neutras (avisos de Netlify), ninguna en rojo |

**Por qué hizo falta la PR 330.** El primer intento de la PR 329 paró en `edge-security` y `p2-p06`. Las dos exigen
que `release` esté entera dentro de lo que se publica (`git merge-base --is-ancestor`), y `release` tenía el commit de
la fusión de la PR 325, que `main` no tenía. La PR 330 lo trajo a `main` sin cambiar ningún archivo. No se quitó ni se
cambió ninguna comprobación.

**Comprobación en producción (solo lectura):**

- Netlify publicó el commit de la PR 329 en producción.
- La web pide `fuente.js?v=f4fix-20270102`, y ese archivo es idéntico byte a byte al del repositorio.
- `vendor/zxing/zxing-library-0.23.0.min.js` responde 200 y es idéntico al del repositorio.
- `index.html` solo difiere en la línea que añade Netlify (su script de la barra de avisos).
- En Chromium, la pantalla de entrada carga sin errores del programa. El único aviso en la consola lo causa ese
  script de Netlify: al bloquearlo, desaparece.

**Lo que no se ha hecho:** la migración de la fase 6 (`20270102100000_f6_avisos_diarios.sql`) y la función
`avisos-diarios` siguen sin aplicarse, en QA y en producción. Mientras tanto, la tarjeta del resumen diario no sale.
