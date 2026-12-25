# Avance de la fase 5 del inventario

Empezada el 25/12/2026. Plan: [21_PLAN_FASE_5.md](21_PLAN_FASE_5.md).

| Entrega | Tarea | Qué cambia | Estado |
|---|---|---|---|
| 1 | [INV-33](11_ERRORES_Y_RIESGOS.md#inv-33) (unidad) | La unidad se elige de una lista; las formas equivalentes se tratan como la misma; aviso para revisar los productos antiguos | Programada y probada en local. **La migración no está aplicada en ninguna base y el programa no está publicado** |
| 2 a 6 | | | Sin empezar |

## Entrega 1 · INV-33: unidades

**Antes.** La unidad era texto libre. `KGR` no se reconocía como kilos, y los productos creados desde un pedido, un
conteo o un albarán nunca recibían decimales, ni siquiera con `kg`. «Fusionar» y los traspasos comparaban la unidad
letra a letra.

**Ahora, en el programa:**

- **Lista cerrada**: unidad, kg, g, litro, ml, caja, botella, paquete, saco y bote. «Otra…» permite escribir. Está en
  Nuevo producto, Editar, Pedidos, Inventario ciego y Albaranes. «Unidad del contenido» tiene su propia lista, con cl.
- **Equivalencias**: `ud`, `uds` y `unidad`; `KGR`, `kgs`, `kilo` y `kg`; `l`, `lt` y `litro`. Valen al importar CSV,
  leer albaranes, traspasar y fusionar.
- **Decimales**: un producto nuevo en kilos o litros los admite, venga de donde venga, salvo que se desmarque. Los gramos y ml siguen
  igual.
- **Lo antiguo no cambia solo.** Productos avisa: «2 productos en kilos o litros no admiten decimales · 1 producto con
  una unidad poco clara [Revisar]». La ventana enseña cada cambio («KGR → kg», «Decimales: No → Sí»). `CA → caja` sale
  sin marcar. «Dejar como está» lo recuerda y no vuelve a preguntar.
- **El stock no se convierte ni se toca.** El cambio se confirma en el servidor antes de verse como hecho.

**En la base**, la migración `20261228100000_inv33_unidades_equivalentes.sql` cambia «Fusionar»:

- compara las unidades por su equivalencia, así que `KGR` se fusiona con `kg` y `ud` con `unidad`;
- se niega con `destino_sin_decimales` si una cantidad con decimales fuese a entrar en un producto que no los admite.

Se deshace con `supabase/production-migrations/inventario-fase5/R33_deshacer_inv33_unidades_equivalentes.sql`.

### Orden y efectos al publicar

- El programa funciona sin la migración: solo «Fusionar» seguiría negándose entre formas distintas.
- Después de aplicarla, el POSTFLIGHT de la entrega 3 de la fase 4 dará una huella distinta en
  `inv35_fusionar_productos`. Es lo esperado.
- Falta el paquete de producción (README, PREFLIGHT y POSTFLIGHT). Se prepara después de probar en QA.

### Pruebas

- `tests/inventario/inv33-unidades-ui-runtime.mjs`: reglas, altas, CSV, albarán, selector y revisión.
- `tests/inventario/inv33-unidades-pglite-contract.mjs`: la fusión en la base, 110 formas de escribir la unidad con el
  mismo resultado en el programa y en el servidor, deshacer y volver a aplicar.
- Las dos se vieron fallar antes de programar.
- Navegador (Chromium, programa construido como en Netlify, sin conexión, datos inventados), a 1280 px; la ventana de
  revisión, también a 390 px. Se cambiaron dos productos, un tercero sin marcar quedó igual y el stock no varió.
  Al dar de alta desde un pedido aparece la lista.
- Batería completa de pruebas sin base real: 535 de 535 en verde.
- Sin probar todavía: el programa completo contra QA, con cuenta y permisos reales.
