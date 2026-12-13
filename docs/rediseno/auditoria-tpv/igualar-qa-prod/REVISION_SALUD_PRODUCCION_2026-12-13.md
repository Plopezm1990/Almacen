# Revisión de salud de producción tras B1–B8 (13/12, solo lectura)

## Resultado general
- Postgres: sin errores internos en las últimas 24 h.
- Avisos de seguridad de Supabase: nada grave.
  - 65 tablas con RLS y sin políticas: es a propósito (se accede solo por funciones).
  - Funciones SECURITY DEFINER ejecutables por usuarios con sesión: es a propósito (es la API). Ninguna es ejecutable por `anon`.
  - `private.abc_apariencia_colores_validos` sin `search_path` fijo: aviso menor (función IMMUTABLE sin acceso a tablas). Mismo estado en QA.
  - «Leaked password protection» desactivado: se activa en el panel de Supabase (Authentication → Policies/Passwords). Es un ajuste del propietario.
- Avisos de rendimiento: solo INFO (184 claves ajenas sin índice, 138 índices sin uso). Con el volumen actual no hace falta tocar nada.

## Hallazgo importante: la lista de productos no se guarda desde el 9/12
- `almacen_kv` clave `productos` (empresa `empresa-034b3c08b4f4ae9b`, 11 productos): última escritura buena el **2026-12-09 22:49 UTC**.
- Desde entonces, `abc_productos_guardar_lista` rechaza cada guardado completo (HTTP 400). Vistos el 12/12 15:27 y el 13/12 06:15:
  1. `abc_productos_conflicto_alta:pm10-recepcion-albaran:mxgpsraa50nr44:producto-auto:0`.
     El dispositivo cree que da de alta ese producto (no está en su «base» guardada), pero en la nube ya existe con un contenido distinto.
  2. `abc_productos_cambio_contexto_no_admitido:pm10-recepcion-albaran:factura-albaran:mv5tixkxej43iu:0:8550916306:producto-auto:0`.
     En la nube ese producto no tiene `empresaId` (dato antiguo). El dispositivo le añade el de su empresa, y la función lo trata como cambio de empresa.
- **Causa del bloqueo permanente:**
  - El cliente (`index-storage-bootstrap.js`, `guardarBloque`) guarda la base en `almacen__productos_base_pendiente_p3c` y solo la renueva cuando un guardado sale bien.
  - Si la función rechaza, el siguiente intento manda la misma base y el mismo contenido, y vuelve a fallar.
  - Como la función es «todo o nada», ningún otro cambio de productos de ese dispositivo llega a la nube.
- **Mientras tanto:** los cambios siguen en el navegador de ese dispositivo (localStorage). **No hay que borrar los datos del navegador** de ese equipo.
- No lo causaron B1–B8: el fallo ya ocurre antes y la lógica de la función no se ha cambiado (B6 solo tocó comentarios).

## Arreglo propuesto (pendiente de autorización)
1. Función `abc_productos_guardar_lista`, en QA primero: no tratar como cambio de contexto que se rellene un `empresaId` vacío con la empresa de la propia lista.
2. Cliente: ante `abc_productos_conflicto_*` o `cambio_contexto_no_admitido`:
   - leer la lista actual de la nube;
   - rehacer la base con ella;
   - reintentar una sola vez;
   - si vuelve a fallar, avisar en pantalla en lugar de reintentar en silencio para siempre.
3. Probarlo en QA con este mismo caso, y después aplicarlo en producción y publicar la web, con autorización.

## Arreglo preparado y probado en QA (13/12)

- **Servidor**: `supabase/migrations/20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql`.
  Un producto antiguo sin `empresaId` ya puede recibir el de su propia lista; cambiar a otra empresa o cambiar de local sigue rechazado.
  - Aplicado **solo en QA**. Huella de la función: antes `9aa23219591e98d136b3470d678d7a59`, después `ef94da557d5c3d4cc8c671a97827e3b4`. Los permisos no cambian.
  - Prueba `tests/p3/productos-empresaid-heredado-contract.sql` en QA: `2:OK 1:OK 2b:OK 3:OK 4:OK`. Antes del arreglo, el caso 1 fallaba igual que en producción.
- **Web** (`index-storage-bootstrap.js`): si la nube rechaza el guardado porque la copia del dispositivo está desfasada, la web lee la lista actual de la nube, le aplica encima los cambios del dispositivo y reintenta **una sola vez**.
  - Si los dos lados cambiaron el mismo campo, se queda el del dispositivo y queda apuntado en «Errores del sistema».
  - Si el reintento también falla, el guardado sigue pendiente como antes.
  - Prueba: `tests/p3/p3c-client-contract.mjs` OK.
- (Actualizado: la migración ya está aplicada en producción; ver abajo.) Hacían falta dos autorizaciones: (1) aplicar la migración (comprobar la huella antes `9aa232…` y después `ef94da…`); (2) publicar la web.
- Mientras tanto, **no borrar los datos del navegador** del dispositivo que guarda productos: allí están los cambios pendientes.

## Aplicado en producción (13/12, con autorización)

- Aplicado en un solo bloque con candados: comprobación de la huella antes (`9aa232…`) y después (`ef94da…`), más los permisos; si algo no cuadraba, se deshacía todo. Antes se ensayó en la copia local de producción, donde una segunda pasada quedó bloqueada por el candado, como debía.
- Comprobado después: núcleo `ef94da557d5c3d4cc8c671a97827e3b4`, envoltorio sin cambios (`2ffe5a02…`), 527 funciones, 2 membresías activas. La lista sigue con 11 productos.
- La lista aún tiene fecha del 9/12 y es lo esperado: el dispositivo atascado también choca con un conflicto de «alta» que solo arregla la web nueva. **Falta publicar la web.**
- **Web publicada el 13/12 a las 07:14 UTC** (PR #247 fusionado en `release`; deploy de Netlify `6b1e45e2…`). La web en línea sirve `index-storage-bootstrap.js?v=productos-rebase-20261213`. Queda comprobar que la lista de productos de producción vuelve a guardarse cuando el dispositivo abra la web nueva.

## Resuelto (13/12, 07:33 UTC)

- El móvil afectado recargó la web nueva ya dentro de su local. Primer intento rechazado por `conflicto_alta` (400), la web leyó la lista de la nube y el reintento se guardó (200).
- Lista de productos de producción actualizada a las 07:33:53 UTC: 11 productos, todos con `empresaId` y `localId`.
- Pendiente menor: tras caducar la sesión o iniciar sesión, la cola pendiente se intenta subir antes de conocer el local, se salta y no se reintenta hasta recargar.
  - **Arreglado y publicado (13/12, PR #248, deploy de Netlify `6b1e5113…`):** `index-storage-bootstrap.js` vigila cuándo se publica la empresa y el local y, si hay pendientes de ese contexto, vuelve a pasar la cola una vez. Además la cola ya no puede correr dos veces a la vez (evita subir dos veces lo mismo). Prueba en `tests/p3/p3c-client-contract.mjs`, que falla sin el arreglo; pasan también `p1-denied-keys-solo-local`, `h57-arranque-produccion-runtime` y las pruebas que arrancan la página completa.

## Estado final de la revisión (13/12)

| Hallazgo | Estado |
|---|---|
| Lista de productos sin guardarse desde el 9/12 | Resuelto y publicado (servidor + web) |
| Pendientes que no se subían tras iniciar sesión | Resuelto y publicado (PR #248) |
| Protección contra contraseñas filtradas (aviso de Supabase) | Aplazado a propósito: solo existe en el plan Pro (de pago) y la organización está en el plan gratuito. Activarlo si algún día se contrata Pro. La verificación en dos pasos ya está en uso. |
| `abc_apariencia_colores_validos` sin `search_path` fijo | Aviso menor sin riesgo real (función sin acceso a tablas). No tocado. |
| Avisos de rendimiento (índices) | Solo informativos; no hace falta actuar con el volumen actual. |
| Avisos de seguridad restantes (RLS sin políticas, funciones `security definer`) | Son por diseño; ninguna función ejecutable por anónimos. |
