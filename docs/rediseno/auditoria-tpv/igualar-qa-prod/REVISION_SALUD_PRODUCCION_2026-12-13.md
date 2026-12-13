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
