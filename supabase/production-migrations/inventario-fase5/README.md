# Inventario · fase 5 · paquetes para producción

Cada entrega de la fase 5 que cambia la base trae aquí su comprobación previa, su comprobación posterior y su
«deshacer». La migración en sí está en `supabase/migrations/` y se aplica tal cual, con su nombre. Nada de
`db push` ni `migration repair`.

Plan y avance: `docs/auditoria-inventario/21_PLAN_FASE_5.md` y `docs/auditoria-inventario/22_AVANCE_FASE_5.md`.

## Entrega 1 · Paquete para producción

**Estado: la migración está aplicada en producción desde el 25/12/2026, con la autorización del propietario.
La comprobación posterior da 16 de 16. El programa se publicó el mismo día, con la misma autorización (PR 303 a
`main` y PR 304 a `release`); la web sirve `fuente.js?v=inv33p1-20261225` e
`inventario-motor-stock-v1.js?v=inv37p1-20261225`.**

El paquete lleva dos arreglos:
- **INV-33 (unidades).** Una migración: «Fusionar» trata como la misma las formas equivalentes de una unidad
  (`KGR` y `kg`, `ud` y `unidad`). Si el stock que se mueve tiene decimales y el producto que se queda no los
  admite, se niega con `destino_sin_decimales`. No cambia tablas, permisos ni datos, y no convierte cantidades.
  El resto del cambio va en el programa: lista cerrada de unidades, equivalencias y aviso «Revisar».
- **INV-37 (aviso rojo al recibir un albarán).** Solo programa, en el motor de stock. El apunte de la entrada se
  sube al historial con su empresa, y el apunte provisional se quita cuando el servidor ya tiene la recepción.
  No toca la base.

### Orden y huellas

| Paso | Archivo | md5 | Versión en QA |
|---|---|---|---|
| 0 | `PREFLIGHT_E1_unidades_solo_lectura.sql` (solo lectura) | `164fbd1d1dd88efffe81479cc7e50af2` | — |
| 1 | `supabase/migrations/20261228100000_inv33_unidades_equivalentes.sql` | `576f93d9ef9c618e6dd69b236b64e1eb` | `20261225063609` · producción `20261225074924` |
| 2 | `POSTFLIGHT_E1_unidades_solo_lectura.sql` (solo lectura) | `fd343b2f7fdfbfbfa4158504a2f3934a` | — |
| 3 | Publicar el programa: PR de la rama a `main`, después `main` → `release` | — | publicado el 25/12/2026 (PR 304) |

Deshacer, solo si hace falta:

| Archivo | md5 |
|---|---|
| `R33_deshacer_inv33_unidades_equivalentes.sql` | `b8e7878fb7aa9a4a2c13ba81b3606e38` |

El «deshacer» deja «Fusionar» exactamente como en INV-35b y quita la función de equivalencias. Se niega si la
migración no está puesta (`INV33_DESHACER:no_instalada`). Las fusiones hechas entre medias no se deshacen.

### Antes de aplicar

`PREFLIGHT_E1_unidades_solo_lectura.sql` en producción. Deben salir a `true` `inv33_no_aplicada`,
`fusionar_inv35b` y `dependencias`. Anotar `fusiones`, `operaciones` y `movimientos`.

Comprobado en producción el 25/12/2026 (solo lectura): INV-33 no está; «Fusionar» tiene la huella de INV-35b
(`aa736e1426d6b38ecd48fc6491abc3f5`), con permisos del dueño, ejecutable con sesión iniciada y no sin ella;
0 fusiones, 9 operaciones y 9 movimientos de stock.

### Aplicar

La migración, sola. Vuelve a comprobarse a sí misma y falla sin cambiar nada si la base no es la esperada
(`INV33_PREFLIGHT:ya_aplicada`, `INV33_PREFLIGHT:funcion_distinta`), y al final comprueba la huella nueva
(`INV33_POSTFLIGHT`).

### Después de aplicar

`POSTFLIGHT_E1_unidades_solo_lectura.sql`. Las 16 filas deben dar `ok = true`:
- huella y permisos de las 2 funciones, iguales a QA;
- «Fusionar» sigue con permisos del dueño;
- 11 formas de escribir una unidad dan la forma común esperada (`KGR` → `kg`, vacía → `unidad`, `docena` se
  queda igual).

Los recuentos del final deben ser iguales a los de la previa, salvo trabajo hecho entre medias.

**Aviso esperado:** después de esta migración, el `POSTFLIGHT_E3_catalogo_solo_lectura.sql` de la fase 4 da
otra huella en `inv35_fusionar_productos`. Es lo esperado: esta entrega la sustituye.

### Programa (código)

**Primero la migración, después el programa.** Los dos órdenes funcionan, pero así nunca hay un momento en que
la pantalla ofrezca fusionar `KGR` con `kg` y el servidor lo rechace:
- el programa de hoy con la base nueva funciona igual: llama a «Fusionar» con los mismos datos y solo encuentra
  menos rechazos;
- el programa nuevo sin la base funciona, pero «Fusionar» se seguiría negando entre formas distintas de la
  misma unidad (`unidades_distintas`).

El programa no llama a ninguna función nueva del servidor. Desde `release`, solo cambian `fuente.js` (INV-33) y
`inventario-motor-stock-v1.js` (INV-37). La publicación cambia la versión de caché para que los navegadores
recarguen. Comprobar que la página pide `fuente.js?v=inv33p1-20261225` y
`inventario-motor-stock-v1.js?v=inv37p1-20261225`.

Al abrir Productos con el programa nuevo puede salir el aviso «… productos en kilos o litros no admiten
decimales · … productos con una unidad poco clara [Revisar]». No cambia nada solo: cada cambio lo confirma el
Propietario en la ventana de revisión. El stock no se convierte.

### Ensayo en la copia local de producción (25/12/2026)

Se usó un PostgreSQL 17 local, montado con el esquema de producción tal como quedó tras la entrega 3. Antes del
ensayo se comparó con producción (solo lectura):
- 672 funciones y 188 tablas en las dos;
- iguales en el cuerpo de cada función, sin contar comentarios ni espacios;
- iguales en si se ejecutan con permisos del dueño y en quién puede ejecutarlas sin sesión y con ella;
- «Fusionar», idéntica byte a byte.

Los datos del ensayo son ficticios.

| Comprobación | Resultado |
|---|---|
| Comprobación previa sin el paquete | todo `true` |
| Aplicar la migración | sin error, 44 ms |
| Comprobación posterior | **16 de 16** |
| Comprobación previa con el paquete puesto | avisa: `inv33_no_aplicada` y `fusionar_inv35b` a `false` |
| Aplicar dos veces | rechazado (`INV33_PREFLIGHT:ya_aplicada`), sin cambios |
| Deshacer → volver a aplicar | estructura (`pg_dump`) idéntica a la de antes y a la de después en cada vuelta |
| Deshacer sin el paquete | rechazado (`INV33_DESHACER:no_instalada`), sin cambios |
| Huellas tras aplicar | las mismas que en QA |

La comprobación posterior también da 16 de 16 en QA, donde la migración está aplicada desde el 25/12/2026.
Cómo se comporta «Fusionar» con cada unidad lo prueba `tests/inventario/inv33-unidades-pglite-contract.mjs`: 110
formas de escribir la unidad, deshacer y volver a aplicar.

Prueba que ata el paquete a la migración, sin base de datos: `tests/inventario/inv33-paquete-produccion-contract.mjs`.

### Aplicación en producción (25/12/2026)

Con la autorización del propietario. La migración se envió tal cual está en el repositorio, con su nombre.

| Momento | Resultado |
|---|---|
| Comprobación previa, justo antes | todo `true`; 0 fusiones, 9 operaciones y 9 movimientos de stock |
| `inv33_unidades_equivalentes` | aplicada a la primera, versión `20261225074924` |
| Comprobación posterior | **16 de 16**. Recuentos sin cambios: 0 fusiones, 9 operaciones y 9 movimientos |
| Avisos de seguridad de Supabase | nada nuevo. La función de equivalencias no sale; «Fusionar» sigue en el aviso habitual de las funciones que se pueden llamar con sesión iniciada, como antes. Es a propósito: comprueba el rol y el local |
