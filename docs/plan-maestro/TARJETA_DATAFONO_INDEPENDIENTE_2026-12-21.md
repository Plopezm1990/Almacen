# Cobro con tarjeta con el datáfono del negocio (21/12/2026)

Decisiones D20 (datáfono independiente, resultado declarado y cuadre manual), D22 (solo con conexión) y D23 (proveedor conectado, más adelante).

**Estado:** hecho y aplicado en QA. Con autorización del propietario (21/12): migración aplicada en producción y PR 274 fusionado en `main`. Publicado en producción el 22/12 (PR 275, `release` = `10d6d8d4`; Netlify lista a las 01:10 de Madrid).

## Qué pasaba

«Tarjeta» dejaba el pago pendiente a la espera de un proveedor que no existe. En QA se resolvía con un simulador; en producción no había forma de completarlo y además impedía cerrar la caja.

## Cómo funciona ahora

1. En el TPV se elige «Tarjeta». Aparece «Cobra €X en el datáfono».
2. Se cobra en el datáfono, que no está conectado al programa.
3. Se pulsa «Cobrado en el datáfono» o «No se ha cobrado» (este pide confirmación). El número de operación del comprobante es opcional.
4. Si la cuenta queda pagada, se cierra y se emite el ticket sin más pasos, como en efectivo.

Vale para la venta rápida, la Sala y el pago mixto. Si se recarga la página a mitad, el cobro sigue pendiente y se puede confirmar.

**Devoluciones:** una devolución de tarjeta ya aprobada muestra «Devuelto en el datáfono» o «No se ha devuelto». Solo se admite si el cobro original se confirmó con el datáfono.

**Arqueo:** «Tarjeta: cuadre con el datáfono» dice cuánto debe marcar el datáfono y compara con el total que se escriba. Es una comprobación en pantalla: **el total escrito no se guarda**.

## Reglas del servidor

Migración `20261221180000_abc_datafono_independiente.sql`. No cambia ninguna función existente.

| Función | Quién puede |
|---|---|
| `abc_datafono_resolver_cobro` | Quien puede cobrar (incluido Cajero/a) |
| `abc_datafono_resolver_reembolso` | Quien puede confirmar devoluciones (Encargado y Propietario) |
| `abc_datafono_resumen_dia` | Quien puede operar la caja |

- Es una **declaración**, no una comprobación: se guarda como `DATAFONO_INDEPENDIENTE`, `verificado=false`, con la persona, el terminal y el día.
- Repetir no duplica; decir después lo contrario se rechaza.
- No se guardan datos de tarjeta: se rechaza cualquier texto con 13 o más dígitos.
- No sirve si hay una incidencia abierta o si un proveedor conectado ya ha tocado el cobro.
- El día del cuadre es el de la declaración, no el de la venta.

## Pruebas

- Servidor (PGlite, esquema real): `tests/rediseno/datafono-independiente-pglite-contract.mjs`.
- Pantalla (código real en jsdom): `tests/cfg/datafono-ui-runtime.mjs`.
- Navegador, QA-A2, 21/12, cuenta de pruebas de Claude:

| Recorrido | Resultado |
|---|---|
| Venta rápida de €0,99, cobrada | Cuenta cerrada y ticket emitido |
| Venta rápida, «No se ha cobrado», seguir en Sala y cobrar en efectivo | Correcto |
| Mixto: €0,50 en efectivo y €0,49 con tarjeta, recargando a mitad | Cobro recuperado, cuenta cerrada y ticket emitido |
| Devolución de €0,40 | Confirmada |
| Arqueo: cobrado €1,48, devuelto €0,40, debe marcar €1,08 | Correcto; con €1,08 cuadra y con €2,00 avisa de €0,92 |
| Cierre: esperado €51,49, contado €51,49 | Diferencia €0,00, caja cerrada |

QA-A1 no se ha tocado (huella igual antes y después).

Corregido durante la prueba: el carrito conservaba los productos tras empezar el cobro (podían venderse dos veces), el aviso «no ha cobrado» seguía visible en Sala y el simulador de QA salía antes que el datáfono en las devoluciones (este último cambio se ha comprobado con pruebas automáticas, no en el navegador).

## Revisión de experto (21/12)

Revisado el cambio entero (servidor, pantalla y pruebas) en lugar de Codex, a petición del propietario.

- **Corregido:** si otro equipo resolvía el mismo cobro mientras esta pantalla esperaba, o se perdía la respuesta, la venta rápida se quedaba esperando. Ahora, si la declaración falla, se lee el estado real del servidor y se sigue con él.
- **Comprobado sin cambios:** permisos (solo `authenticated`; Cajero/a cobra pero no devuelve), funciones con `search_path` vacío, bloqueo contra dos pulsaciones, nada de datos de tarjeta y ninguna función existente modificada.
- **Aceptado:** «pendientes» del cuadre cuenta todos los cobros con tarjeta sin confirmar del local, no solo los del día. Es lo prudente: cualquiera de ellos impide cerrar la caja.

## Límites

- Si alguien marca «Cobrado» sin haber cobrado, el programa no lo detecta: se ve en el cuadre con el datáfono.
- Los recuadros «Tarjeta» y «Efectivo» de «Otras ventas» del arqueo son informativos y no incluyen estas ventas; el dato bueno de tarjeta es el del cuadre.
- No se ha probado con un datáfono físico ni, en el navegador, con el rol Cajero/a (sí en la prueba del servidor).

## Producción (21/12)

1. Comprobado antes, solo leyendo: producción tenía las mismas dependencias que QA y ninguna función del datáfono.
2. Migración aplicada con `apply_migration`. Las cuatro funciones quedan idénticas a QA, con los mismos permisos.
3. PR 274 fusionado en `main` (`a2a78afe`).
4. PR 275 (`main → release`): 34 comprobaciones correctas y 4 neutras. Fusionado el 22/12 y publicado por Netlify sin errores.
