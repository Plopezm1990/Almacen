# Avance de la fase 6 de inventario

Plan: [23_PLAN_FASE_6.md](23_PLAN_FASE_6.md).

| Entrega | Qué es | Estado |
|---|---|---|
| 1 | Reposición que resta lo ya pedido (INV-26) | Hecha en la rama. Prueba `tests/inventario/f6e1-reposicion-runtime.mjs` en verde. Sin migración. |
| 2 | Resumen diario al móvil | Hecha en la rama. En QA (02/01/2027): migración y arreglo aplicados, función desplegada y prueba del servidor de punta a punta en verde. Falta la prueba en pantalla en QA-A2. En producción (02/01/2027, [25](25_PREPARAR_PUBLICACION_F6.md)): migración y arreglo aplicados, función desplegada sin JWT y dirección en Vault; posterior en verde, barrido «NADA» y llamada sin clave 401. Nadie lo ha encendido todavía. |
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

### Prueba en QA (02/01/2027)

Lo que se hizo, con permiso del propietario:

1. Comprobación previa (solo lectura): pg_cron, pg_net y Vault instalados; la tabla no existía; ninguna clave en
   Vault.
2. Migración aplicada. En el historial de QA quedan dos versiones: `f6_avisos_diarios` y
   `f6_avisos_diarios_texto_igual_al_repo`. La segunda repone un comentario que se perdió al copiar la primera,
   para que el texto sea igual al del repositorio.
3. Comprobación posterior: las 7 funciones tienen el mismo texto que el archivo (misma huella). Todas son
   `security definer` con `search_path` vacío. Permisos: anónimo, nada; con sesión, solo `leer` y `guardar`;
   `service_role`, solo `reclamar` y `resultado`. La tabla no se puede leer con sesión. Tarea `inv-avisos-diarios`
   activa a las `7 * * * *`. Clave en Vault de 64 caracteres.
4. Función `avisos-diarios` desplegada sin JWT (versión 1), con el mismo texto que la rama.
5. Dirección de la función guardada en Vault (`inv_avisos_diarios_url`).

Barreras comprobadas:

- La función responde 405 a un GET, 401 sin clave y 401 con una clave falsa.
- Sin sesión, con la clave pública: `leer`, `guardar`, `reclamar`, `resultado` y la tabla dan «permiso denegado».

Prueba del servidor de punta a punta (sin la pantalla):

- Se encendió el resumen de QA-A2 a mano en la tabla. El resumen salió bien: 2 productos bajo mínimo.
- La tarea llamó a la función y la función respondió 200. Una segunda vuelta no volvió a llamar (un envío al día).
- No llegó a ningún móvil: en QA nadie de esa empresa tiene avisos activados. Era lo esperado.
- **Fallo encontrado:** el resultado guardado decía `LOCAL_INACTIVO`, y QA-A2 está activo. La causa: la función
  leía la tabla `locales` con `service_role`, y `service_role` no tiene permiso de lectura sobre esa tabla (ni en
  QA ni en producción). La consulta fallaba y la función lo tomaba como «inactivo».
- Se borró la fila de la prueba. QA queda con la migración, la tarea, las dos claves de Vault y la función.

El arreglo:

- No se da a `service_role` permiso para leer `locales`: abriría más de lo que hace falta.
- Migración nueva `supabase/migrations/20270102120000_f6_avisos_diarios_local_activo.sql`: la base, que sí puede
  leer `locales`, solo da el resumen de locales activos y de su misma empresa. La tarea programada tampoco llama
  por locales así. Los permisos no cambian.
- La función ya no lee `locales`.
- El mismo deshacer R26 lo quita todo.
- Pruebas: la PGlite tiene ahora la tabla `locales`, con un local cerrado y otro de otra empresa (comprobaciones
  10a a 10d). La de la función comprueba que no lee `locales`. Se comprobó con 3 cambios a propósito en la
  migración nueva: la prueba los caza todos.

Arreglo en QA (02/01/2027, con permiso del propietario):

1. Comprobación previa: las dos funciones tenían todavía el texto de antes; tabla vacía, tarea activa, dos claves.
2. Migración `f6_avisos_diarios_local_activo` aplicada (versión `20270102114627` en el historial de QA).
3. Comprobación posterior: las dos funciones tienen la misma huella que el archivo, siguen `security definer` con
   `search_path` vacío, y los permisos no cambiaron (`reclamar` solo para `service_role`; la tarea, para nadie).
4. Antes de desplegar se miró qué tablas puede leer `service_role`: solo le falta `locales`. Puede leer
   `suscripciones_push`, `perfiles` y `membresias_usuario`, que son las que sigue usando la función.
5. Función `avisos-diarios` desplegada de nuevo sin JWT (versión 2), con el mismo texto que la rama.
6. Prueba de punta a punta con tres filas de prueba:
   - QA-A2 (activo): la tarea llamó a la función (200, 1 local). Resultado guardado sin `LOCAL_INACTIVO`:
     0 destinatarios, porque nadie de esa empresa tiene avisos activados en QA.
   - QA-B1 (cerrado) y una fila de la empresa A con el local QA-B1 (de otra empresa): no se enviaron ni se
     marcaron.
   - Una segunda vuelta de la tarea no llamó a nada (`NADA`).
7. Se borraron las tres filas. QA queda con la tabla vacía, la tarea activa y las dos claves.

Lo que falta en QA: la prueba en pantalla en QA-A2 (encender la tarjeta y elegir la hora). No se hizo: para
entrar hace falta reactivar la cuenta de pruebas, y el control de seguridad de esta sesión no lo dejó. Tampoco
se probó la llegada a un móvil: haría falta un móvil con los avisos activados en QA.

### Fallo que ya existía en `enviar-notificacion`

`supabase/functions/enviar-notificacion/index.ts` hace la misma lectura de `locales` cuando el aviso lleva un
local. Por el mismo motivo, en QA y en producción falla y responde 400 «Local de notificación no válido». Los avisos
sin local no tienen este problema. No se ha cambiado. El arreglo sería parecido: que una función de la base
compruebe el local.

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
