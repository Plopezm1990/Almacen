# Avance de la fase 6 de inventario

Plan: [23_PLAN_FASE_6.md](23_PLAN_FASE_6.md).

| Entrega | Qué es | Estado |
|---|---|---|
| 1 | Reposición que resta lo ya pedido (INV-26) | Hecha en la rama. Prueba `tests/inventario/f6e1-reposicion-runtime.mjs` en verde. Sin migración. |
| 2 | Resumen diario al móvil | Hecha en la rama: migración, función `avisos-diarios` y pantalla, con sus pruebas en verde. Sin aplicar en QA ni desplegar (necesita autorización). |
| 3 | Lector de códigos en iPhone y Android (INV-34) | Hecha en la rama. Prueba `tests/inventario/f6e3-lector-codigos-runtime.mjs` en verde y comprobación en Chromium con cámara falsa. Sin migración. Falta probarlo en un iPhone y un Android de verdad. |

## Entrega 1: reposición

- «Pide ya» ahora resta lo pendiente de los pedidos abiertos (lo pedido menos lo recibido) y lo reservado para
  encargos que se entregan antes de la próxima entrega del proveedor.
- Un producto con pedido abierto ya no desaparece: si lo pedido llega a tiempo, sale en la tarjeta nueva
  «Ya pedido, cubre». Si no llega, sale en «Pide ya» solo con lo que falta.
- Cada fila explica la cuenta en una frase. Ejemplo: «Gastas 2 kg al día. Hasta la entrega (3 días) y 7 días
  más: 20 kg. Tienes 4 kg. Faltan 16 kg: 3 cajas de 6 kg (18 kg).»
- Versión del programa en la rama: `fuente.js?v=f6e1-20270101`.
- Batería: todas las pruebas en verde después de añadir la versión nueva a las listas de versiones.
- Marcha atrás: volver al commit anterior del programa. No toca la base de datos.

## Entrega 2: resumen diario al móvil

Qué hace:

- Un aviso al día por local con lo que está bajo mínimo (recuento y hasta 3 nombres), los lotes caducados y los
  que caducan en 3 días o menos, y las mermas por aprobar. Si no hay nada, no llega nada.
- Lo encienden el Propietario o el Encargado en la portada «Hoy», tarjeta «Resumen diario al móvil», con la hora
  (de Madrid). Está apagado por defecto. Llega a los móviles donde se activaron los avisos en Más → Notificaciones,
  y solo a Propietarios y Encargados de ese local.
- Si se enciende después de la hora elegida, el aviso de ese día sale en la siguiente vuelta.

Cómo funciona:

- Migración `supabase/migrations/20270102100000_f6_avisos_diarios.sql`. Deshacer:
  `supabase/production-migrations/inventario-fase6/R26_deshacer_f6_avisos_diarios.sql`.
- Tabla `inv_avisos_diarios` (nadie con sesión la lee directamente). Pantalla: `inv_avisos_diarios_leer` y
  `inv_avisos_diarios_guardar`, con la comprobación de local y de cargo en el servidor.
- Tarea programada `inv-avisos-diarios` cada hora, en el minuto 7. Solo llama a la función si hay algún local
  pendiente.
- La clave del aviso se crea en Vault (`inv_avisos_diarios_token`). La dirección de la función se guarda a mano en
  Vault en cada entorno (`inv_avisos_diarios_url`). Sin ella, la tarea no llama a nada (`SIN_CONFIGURAR`).
- Función `supabase/functions/avisos-diarios` sin JWT. Pasa la clave a la base, que la comprueba antes de dar
  ningún dato. Usa el mismo filtro de destinatarios que `enviar-notificacion`.

Pruebas:

- `tests/inventario/f6e2-avisos-diarios-pglite-contract.mjs`: permisos, resumen, hora de Madrid, un envío por
  local y día, tarea programada, aplicar dos veces y deshacer. Se comprobó con 8 cambios a propósito en la
  migración: la prueba los caza todos.
- `tests/inventario/f6e2-avisos-diarios-funcion-contract.mjs`: la función con una base y un envío falsos.
- `tests/inventario/f6e2-resumen-diario-ui-runtime.mjs`: la tarjeta de la portada montada con React.
- Versión del programa en la rama: `fuente.js?v=f6e2-20270101`.

Para llevarlo a QA (necesita autorización):

1. Aplicar la migración.
2. Desplegar `avisos-diarios` sin JWT.
3. Guardar en Vault `inv_avisos_diarios_url` con la dirección de la función de QA.
4. Encender el resumen en QA-A2 y comprobar el envío.

## Entrega 3: lector de códigos en iPhone y Android (INV-34)

Qué cambia para quien escanea:

- Antes, en iPhone (Safari) y en Firefox salía «hoy solo funciona en Chrome para Android» y había que escribir el
  código a mano.
- Ahora el lector abre la cámara en cualquier navegador que la deje usar. Si el navegador trae su propio lector y lee
  EAN-13 (Chrome en Android), se usa ese. Si no, el programa carga su lector de respaldo.
- Para no leer mal: los EAN-13, EAN-8, UPC-A y UPC-E tienen que tener bien el dígito de control, y el mismo código
  tiene que salir dos veces seguidas. Al leerlo, el móvil vibra (si puede).
- Si la cámara no se puede usar, los avisos dicen por qué (sin https, sin permiso, navegador sin cámara, lector no
  preparado) y se puede escribir el código a mano, como antes.

Cómo funciona:

- Lector de respaldo: ZXing (`@zxing/library` 0.23.0, licencia Apache 2.0), guardado en
  `vendor/zxing/zxing-library-0.23.0.min.js` con su licencia al lado. Pesa 362 KB (unos 108 KB comprimido al
  servirlo). Solo se descarga la primera vez que hace falta, y después queda en la copia sin red de la app.
- No se pide nada a otros servidores: la política de seguridad de la web (`script-src 'self'`) no cambia.
- Se leen unos 6 fotogramas por segundo en un lienzo de 960 px como mucho, para no cargar el móvil.

Pruebas:

- `tests/inventario/f6e3-lector-codigos-runtime.mjs` (24 comprobaciones): la huella y la licencia de la biblioteca;
  la biblioteca real lee un EAN-13 y un EAN-8 dibujados por la prueba y no lee un EAN-13 con el dígito de control malo
  ni inventa un código en una imagen vacía; el dígito de control de los cuatro tipos; las dos lecturas iguales; y que
  la copia legible del programa es idéntica. Se comprobó con 4 cambios a propósito en el programa: la prueba los caza
  todos.
- Chromium con una cámara falsa que enseña un EAN-13, con el componente real del lector:
  - sin lector del navegador: carga ZXing desde el propio programa y lee el código en menos de medio segundo;
  - con un código con el dígito de control malo: en 10 segundos no da ninguna lectura;
  - con lector del navegador: lo usa y no descarga ZXing.
- Versión del programa en la rama: `fuente.js?v=f6e3-20270101`.

Lo que falta: probarlo en un iPhone y en un Android de verdad, con un producto con código de barras. Aquí no hay
teléfonos. Se puede hacer en la vista previa de la rama o en QA, sin escribir nada: basta con abrir el lector desde
cualquier buscador de producto.
