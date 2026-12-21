# Día de trabajo al abrir la caja: lo decide el servidor (21/12/2026)

Estado: **hecho en el programa y en una migración sin aplicar**. Aplicarla en QA y publicarla espera autorización.

## El fallo (comprobado en QA-A2 el 21/12)

`abc_abrir_sesion_caja` guardaba como día de trabajo el que mandaba el navegador (`p_operating_day`), sin comprobarlo. El navegador lo sacaba de su propio reloj y su propia zona horaria (`todayISO()`).

Prueba hecha con la cuenta de pruebas de QA, con el navegador en una zona horaria 12 horas por detrás:

| Qué | Día guardado |
|---|---|
| Caja abierta a las 10:18 del 21/12 en Madrid | **20/12** (el del navegador) |
| Pedido guardado en esa misma caja | 21/12 (el del servidor) |

Consecuencias vistas:

- La caja y sus pedidos quedan en días distintos.
- En la hora de Madrid, el TPV ya no reconoce esa caja como suya: enseña «Abrir fondo» con la caja ocupada y no deja retomar cuentas.
- Un equipo con la hora o la zona mal puede abrir la caja en el día equivocado, y el fondo y el arqueo quedan en ese día.

La caja de la prueba se cerró cuadrada (50 € esperados, 50 € contados) y sin ventas.

El resto de operaciones (pedidos, cobros y cierres) ya usaban el día del servidor (`abc_obtener_dia_operativo_local`, que aplica la zona y la hora de corte del local). La apertura era la excepción.

## El arreglo

**En el servidor** (migración `20261221100000_abc_apertura_caja_dia_servidor.sql`):

- La función es la misma que hay hoy en producción y en QA (md5 `c3d3fffb18c342d24842ed4c8168fac0`, comprobado en las dos el 21/12, solo lectura en producción).
- Se le añade una comprobación. El servidor calcula el día con `private.abc_resolver_operating_day_contexto` y, si no coincide con el enviado, rechaza con `operating_day_cliente_no_autoritativo`. Es el mismo error que ya usan otras operaciones, y la pantalla ya tiene su mensaje: «El día operativo lo determina el servidor; recarga el TPV antes de continuar.».
- La comprobación va **después** de la repetición idempotente: reintentar una apertura ya hecha devuelve su resultado aunque el día haya cambiado.
- No cambia nada más: ni permisos, ni tablas, ni las demás funciones.

**En el navegador** (`fuente.js` y su copia de recuperación):

- Antes de abrir, pide el día al servidor con `abc_obtener_dia_operativo_local` y manda ese, no el del reloj del equipo.
- Si el servidor no devuelve un día válido, no abre (`operating_day_servidor_ausente`). El mensaje de ese error pasa a decir «no se ha guardado la operación», porque ya no sale solo al guardar pedidos.

Orden seguro: el cambio del navegador funciona con el servidor de ahora y con el nuevo. La migración, sola, rechazaría a un navegador antiguo **solo** cuando su reloj dé otro día, que es justo el caso que hay que impedir.

## Pruebas

- Nueva: `tests/rediseno/dia-apertura-caja-servidor-pglite-contract.mjs`, con 22 comprobaciones que pasan:
  - la migración es la función de producción más la comprobación, y nada más;
  - con el día del servidor la caja se abre, y el fondo y el evento llevan ese día;
  - con otro día se rechaza y no se guarda nada;
  - el reintento de una apertura ya hecha sigue funcionando;
  - el navegador pide el día al servidor antes de abrir.
- Siguen pasando: P06 (propina), CFG1, CFG2, el preflight F7 (con la migración nueva en su lista) y el límite de publicación de Netlify.

## Pendiente

1. Autorización para aplicar la migración en QA y repetir la prueba del navegador con la zona horaria cambiada. Debe salir el mensaje y no abrirse la caja.
2. Después, publicarla en producción con su propia autorización.
