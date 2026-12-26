# Entrega «Cargo Cocina» (AP-56)

Fecha: 26/12/2026. Estado: **hecha en la rama** `claude/determined-noether-ezmebw` y **aplicada en QA** (migración y tres funciones de servidor). Falta probarla en QA-A2 y llevarla a producción. Cada paso necesita permiso.

El propietario eligió la opción **A**: un cargo «Cocina» de verdad, como entrega aparte (ver la sección AP-56 de [18 Entrega 2D](18_ENTREGA_2D.md)).

## Qué puede hacer el cargo «Cocina»

| Puede | No puede |
|---|---|
| Ver Inicio, Cocina, Producción, Recepción, Conteo (inventario ciego), Mermas y Registro horario | Ver TPV, Caja, Devoluciones, Aceite, Pedidos, Productos, Proveedores ni nada de dinero |
| Ver, reimprimir y preparar comandas (empezar y marcar como preparada) | Servir, cobrar, cambiar o cancelar pedidos |
| Registrar producción | Anular producción |
| Recibir mercancía (con albarán o sin él) | Deshacer una recepción ni cambiar el coste |
| Registrar mermas. Por encima del límite quedan pendientes | Aprobar o rechazar mermas |
| Contar. Cerrar un conteo si su cargo personalizado lo permite | Ajustar el stock tras el conteo |
| Fichar su propia entrada y salida | Corregir fichajes de otros |
| Tener cuenta propia y doble factor | Gestionar personal o cargos |

- La barra de abajo del móvil muestra: **Inicio, Cocina, Producción, Fichaje** y «Más».
- Sus permisos son **fijos**. No sale en «Permisos por cargo» y no se puede ampliar desde allí.
- Si el Propietario le asigna un **cargo personalizado**, las pantallas salen de ese cargo, como para los demás.
- «Churrero/a» sigue retirado. El aviso de cargos retirados propone ahora Cocina como sustituto.
- Recibe los avisos de **stock bajo, lote caducado y lote a punto de caducar**. No recibe los de caja.

## Servidor (migración)

`supabase/migrations/20261231100000_ap56_cargo_cocina.sql`:

- **No copia funciones enteras.** Lee la definición viva de cada función, cambia solo unas frases y comprueba cuántas veces aparece cada frase. Si una función no es la esperada, se para antes de cambiar nada (`AP56_SIN_COINCIDENCIA`). Se puede aplicar dos veces sin efecto.
- Las doce funciones que toca eran **idénticas en QA y en producción** el 26/12/2026 (misma huella md5).
- Cambios:
  1. El perfil acepta el cargo «Cocina» (`perfiles_rol_check`).
  2. Guarda nueva `private.coc_puede_operar_stock_cocina()`: la de siempre (Propietario y Encargado) más Cocina. Nadie de fuera puede llamarla.
  3. Producción, mermas y las dos recepciones usan esa guarda.
  4. Comandas: Cocina puede ver, reimprimir, empezar y terminar la preparación.
  5. Datos del equipo: pedidos, conteos, albaranes, catálogo de proveedores y órdenes de producción.
  6. Cargos personalizados, doble factor, contexto de trabajo (como Churrero/a) y cuentas de empleado conocen el cargo.
  7. Pantallas de Cocina sin cargo personalizado: las siete de arriba.
- **No cambia:** vender, caja, aceite, anular producción, aprobar mermas, ajustar stock ni «Permisos por cargo».

Paquete para QA y producción: `supabase/production-migrations/cargo-cocina/` (comprobación previa, comprobación posterior, deshacer y README).

## Programa

`fuente.js` y su espejo `source-recovery/fuente-recuperado.js`, con los mismos cambios:

- pantallas de Cocina (`ROLES_EMPLEADO`) y barra del móvil (`TAB_PRIORITIES_MOVIL`);
- doble factor (`CARGOS_MFA` y su política);
- «Crear cuenta de acceso» ofrece «Cocina»;
- aviso de cargos retirados.

`edge-auth-patch.js` y su copia dentro de `fuente.js` (el espejo no la tiene):

- `CLAVES_COCINA`: las mismas claves que permite el servidor;
- Cocina lee proveedores y fichas de producción del contexto, solo para leer.

`index.html`: versiones nuevas `fuente.js?v=ap56-20261226` y `edge-auth-patch.js?v=ap56-cargo-cocina-20261226`.

## Funciones de servidor (edge)

Hay que **volver a desplegarlas** (con permiso):

- `crear-cuenta-empleado` y `qa-crear-empleado`: aceptan el cargo «Cocina».
- `enviar-notificacion`: los avisos de stock y lotes llegan también a Cocina.

## Pruebas

- **Nueva, PGlite:** `tests/rediseno/ap56-cargo-cocina-pglite-contract.mjs` (85 comprobaciones):
  - carga las doce funciones reales desde las migraciones del repositorio y comprueba que son idénticas a QA y producción;
  - ejecuta la comprobación previa, aplica la migración, ejecuta la comprobación posterior;
  - solo cambian las frases previstas; aplicarla dos veces no cambia nada; los permisos no cambian;
  - guarda, comandas, datos del equipo, cargos personalizados y pantallas, cargo por cargo;
  - con una función distinta, se para y no cambia nada;
  - deshacer: se niega con cuentas Cocina, devuelve el texto exacto de cada función, y se puede volver a aplicar.
- Se comprobó que la prueba detecta errores: quitar Mermas, dejar entrar a Cajero/a por la guarda o dejar cobrar a Cocina la hacen fallar.
- **Nueva, Node:** `tests/rediseno/ap56-cargo-cocina-pantalla-contract.mjs` (49 comprobaciones). Ejecuta el código real de las listas de cargos y de la barrera del navegador. Comprueba que las claves del navegador son las mismas que las del servidor.
- **Pruebas antiguas al día:**
  - `cfg6-ui-runtime`: la lista de alta incluye Cocina;
  - `f7-preflight-static-contract`: la migración AP-56 va en su propio paquete;
  - `f1-pm5-tpv-correcciones-contract`: acepta la versión nueva de `edge-auth-patch.js`;
  - 17 pruebas aceptan la versión `ap56-20261226` de `fuente.js`.
- **Chromium (modo local, datos inventados):** una persona con cargo Cocina ve justo Panel general, Cocina y comandas, Producción, Recepción de mercancía, Inventario ciego, Mermas y Registro horario. En el móvil la barra es Inicio, Cocina, Producción, Fichaje, Más. Sin errores en la consola.
- Batería: 550 pruebas, todas bien.
- Manifiesto: 604 pruebas, 584 activas, 484 de Node, 66 de PGlite.

## Pasos que faltan (cada uno con permiso)

1. ~~**QA:** comprobación previa, aplicar la migración en QA, comprobación posterior.~~ Hecho el 26/12/2026. Todo bien. Los permisos de las 12 funciones no cambiaron.
2. ~~**QA:** desplegar las tres funciones de servidor.~~ Hecho el 26/12/2026. Se desplegó lo que ya había en QA más «Cocina», porque lo desplegado no era igual a la rama. Detalle en el README del paquete.
3. **QA-A2:** crear una cuenta «Cocina» de pruebas y probar: menú, comandas, producción, recepción, merma con límite, conteo, fichar. Comprobar que no puede vender ni abrir caja. Después, cambiarle el cargo y deshacer lo que no deba quedar.
4. **Producción:** comprobación previa (solo lectura), aplicar, comprobación posterior, desplegar las funciones de servidor y publicar el programa. Antes hay que decidir qué versión de cada función de servidor va a producción (ver el README del paquete).

## Horas

16 a 20 horas de una persona de desarrollo, estimadas, con la prueba incluida. Hecho hasta aquí: unas 13. Quedan unas 3 a 5 (prueba en QA-A2 y producción).
