# Puerta única de arranque — plan de implementación

> **Para quien lo ejecute:** usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans. Los pasos usan casillas `- [ ]`.

**Objetivo:** que el arranque de la aplicación deje de depender de 13 scripts sueltos que se coordinan por avisos globales, de modo que un script no pueda bloquear a otro sin que una prueba lo detecte antes de producción.

**Arquitectura:** un módulo pequeño `puerta-arranque.js` (se carga el primero) guarda como **datos** qué llamadas de lectura puede hacer el arranque antes de validar la instalación. La barrera de seguridad consulta esa lista en vez de llevarla escrita en una expresión regular. Un contrato de arranque fija el orden de carga, el único dueño de cada aviso compartido y la clasificación de cada llamada del arranque. Una prueba de ejecución arranca los scripts reales **con la barrera activa** (como producción, no como QA).

**Tecnología:** JavaScript de navegador sin build, pruebas Node (`tests/rediseno/*.mjs`), jsdom para las pruebas de ejecución (como `tests/plataforma/p06-arranque-plataforma-runtime.mjs`).

**Origen:** incidencia de producción 29–30/11/2026 (`docs/rediseno/REGISTRO_AVANCE_CIERRE_PR225_PR226.md`, entradas «Hotfix #230…» y «PR #231 (H-54)») y el análisis de arquitectura de esta conversación.

## Restricciones globales

- **Sin cambio de comportamiento visible.** Cada tarea termina con la batería sin BD completa en verde (`NODE_ACTIVE_FAIL=0`, `INFRA_FAIL=0`, `ARBOL_LIMPIO_TRAS_EJECUCION=1`) antes de subir.
- **La barrera sigue fallando cerrada.** Si `puerta-arranque.js` no carga, la barrera no permite ningún RPC (solo `auth`, GET/HEAD/OPTIONS como hoy).
- **No se toca el candado de `owner-bootstrap-prelock.js`** (el getter `bootstrapListo && syncSolicitada` de `__instalacionSyncPermitida`). Se pone a prueba, no se reescribe.
- **CSP:** `script-src 'self'` — el módulo nuevo es del mismo origen, sin inline.
- **Un PR por tarea, a `release`, fusión con merge commit, sin borrar la rama.** Cada PR se verifica en producción con la sesión del usuario antes de abrir el siguiente.
- Convención de CI: cada contrato nuevo se añade a `tests/ci/manifiesto_clasificacion.json`, `.github/scripts/validar-manifiesto-ci.mjs` (INVENTORY, COUNTS, node) y `.github/workflows/puerta-ci-release.yml` (texto «N entradas: M activas»), en el mismo commit.
- Todo fichero nuevo publicable se añade a la lista de `.github/scripts/build-netlify-publish.mjs` (líneas ~73-79) y a las listas `allowed=` de los workflows `hotfix-*.yml` que apliquen; si no, no se publica.

## Revisión: modos de fallo que ninguna tarea cubre por sí sola

1. **La validación de la instalación nunca llega** (sin red, servidor lento): la app debe quedarse bloqueada con mensaje claro y sin bucle de recargas. *Prueba en la Tarea 3.*
2. **`puerta-arranque.js` no carga** (404, caché, CSP): la barrera debe seguir cerrada y no abrir la app sin protección. *Prueba en la Tarea 2.*
3. **Versiones mezcladas en caché** (barrera nueva con `edge-auth-patch.js` viejo): subir el `?v=` de los scripts tocados. *Comprobación en la Tarea 2.*
4. **Nombre parecido** (`mfa_politica_leer_y_escribir`, `x_mfa_politica_leer`) no debe quedar permitido. *Ya cubierto por H-54 B5; la Tarea 2 lo conserva.*
5. **QA ≠ producción**: en Deploy Preview la barrera está apagada (`esPreviewQA`), por eso QA no vio el fallo. *Toda prueba de arranque corre con `esPreviewQA=false`. Tareas 1 y 3.*

---

### Tarea 1: Contrato de arranque (sin cambiar comportamiento)

Fija el estado actual para que cualquier cambio futuro de orden, de dueño o de llamada nueva falle en CI.

**Ficheros:**
- Crear: `tests/rediseno/h55-arranque-contrato.mjs`
- Crear: `tests/rediseno/fixtures/arranque-rpc.json`
- Modificar: manifiesto/validador/workflow de CI (ver restricciones)

**Interfaces:**
- Produce: `arranque-rpc.json` = `{ "<nombre_rpc>": { "clase": "permitida_en_barrera" | "tras_validar" | "canal_bootstrap", "script": "<fichero>" } }`. Las Tareas 2 y 3 lo leen.

- [ ] **Paso 1: escribir el contrato.** Aserciones, todas leyendo los ficheros reales:
  - `ORDEN_ARRANQUE` = los 13 `<script src>` previos a `fuente.js` en `index.html`, en este orden exacto: `owner-bootstrap-prelock.js, reset-pruebas-preview.js, index-storage-bootstrap.js, server-authority-storage-bridge.js, appcc-authority-storage-bridge.js, index-loader.js, pm12-conteo-estados-v1.js, pm12-stock-atomico-v1.js, pm12-p09-historial-informes-movil-v1.js, edge-auth-patch.js, ui-context-bridge.js, plataforma-panel.js, owner-bootstrap-post-reset.js`.
  - Dueños de los avisos compartidos (quién escribe `window.__X =`): `__instalacionSyncPermitida` → solo `owner-bootstrap-prelock.js` (define) y `edge-auth-patch.js`/`owner-bootstrap-post-reset.js` (piden); `__modoPruebasQA` → solo `reset-pruebas-preview.js`; `__nubeActiva` → `index-storage-bootstrap.js` y `fuente.js`. Un escritor nuevo falla.
  - Cada `.rpc("<nombre>")` de los 13 scripts existe como clave en `arranque-rpc.json`. Una llamada sin clasificar falla con el nombre del RPC y el fichero.
- [ ] **Paso 2: clasificar los RPC.** Rellenar `arranque-rpc.json`. Ya conocidos: `obtener_generacion_instalacion`, `obtener_contexto_operativo`, `mfa_politica_leer` → `permitida_en_barrera`. Por decidir leyendo el código: `pm11_listar_empleados_modo`, `pm13_resolver_cargo_permiso`, `p2_server_authority_capabilities`, `obtener_contexto_instalacion_ui`, `guardar_contexto_instalacion_ui`, `abc_productos_guardar_lista`, `registrar_auditoria`. Para cada uno se anota si el código puede llamarlo **antes** de validar; si sí y no está permitido, **no se arregla en esta tarea**: se abre un hallazgo en el registro (es el mismo fallo que H-54 en otro RPC).
- [ ] **Paso 3: ejecutar** `node tests/rediseno/h55-arranque-contrato.mjs`. Esperado: `H55_ARRANQUE_CONTRATO=PASS`.
- [ ] **Paso 4: probar que detecta.** Con una copia de `index.html` con dos scripts intercambiados (variable `H55_INDEX`), el contrato falla. Esperado: `FAIL`.
- [ ] **Paso 5: batería completa y commit.** `git commit -m "test(arranque): contrato de orden, dueños y llamadas del arranque (H-55)"`.

**Resultado esperado de la tarea:** código de producción sin tocar; el riesgo queda medido (cuántos RPC del arranque están sin clasificar o en riesgo).

---

### Tarea 2: La lista de lecturas permitidas pasa a ser un dato

**Ficheros:**
- Crear: `puerta-arranque.js`
- Modificar: `index.html` (primer `<script>`, antes de `owner-bootstrap-prelock.js`), `reset-pruebas-preview.js:136-138` (`rpcLecturaPermitido`), `.github/scripts/build-netlify-publish.mjs`, `?v=` de `reset-pruebas-preview.js`
- Crear: `tests/rediseno/h56-arranque-lista-lecturas-contract.mjs`

**Interfaces:**
- Produce, en `window.LaArranque` (objeto congelado):
  - `registrarLecturaPermitida(nombre: string): void` — acepta solo `/^[a-z][a-z0-9_]*$/`; si no, lanza `Error("RPC_NO_VALIDO")`.
  - `rpcLecturaPermitido(pathname: string): boolean` — `true` solo para `/rest/v1/rpc/<nombre>` (con `/` final opcional, sin distinguir mayúsculas) de un nombre registrado.
  - `instalacionValidada(): boolean` — `window.__instalacionSyncPermitida === true`.
- Consume: nada. Registra de serie `obtener_generacion_instalacion`, `obtener_contexto_operativo`, `mfa_politica_leer` (los tres de hoy).

- [ ] **Paso 1: escribir el contrato `h56`.** Casos con el código real: (a) los tres RPC de serie pasan por la barrera; (b) `crear_venta`, `mfa_politica_guardar`, `mfa_politica_leer_y_escribir`, `x_mfa_politica_leer` siguen bloqueados; (c) **si `window.LaArranque` no existe, la barrera bloquea los tres RPC** (modo cerrado) y sigue dejando pasar `auth` y GET; (d) `registrarLecturaPermitida("Mal Nombre")` lanza; (e) `LaArranque` está congelado (`Object.isFrozen`).
- [ ] **Paso 2: ejecutar y ver que falla** (no existe el módulo). Esperado: `FAIL`.
- [ ] **Paso 3: crear `puerta-arranque.js`** con la interfaz anterior (IIFE, sin dependencias, `Object.freeze`).
- [ ] **Paso 4: la barrera consulta el módulo.** `rpcLecturaPermitido(pathname)` devuelve `!!(window.LaArranque && window.LaArranque.rpcLecturaPermitido(pathname))`. Se elimina la expresión regular con los tres nombres. Subir los `?v=` de los scripts tocados.
- [ ] **Paso 5: añadir `puerta-arranque.js`** a `index.html` (primero), a la lista de publicación y a `ORDEN_ARRANQUE` del contrato `h55` (ahora 14 scripts).
- [ ] **Paso 6: ejecutar** `h54`, `h55`, `h56` y `tests/hotfix-barrera-reset-local.mjs` (su aserción sobre la expresión regular se actualiza para comprobar el comportamiento, no el texto). Esperado: todo `PASS`.
- [ ] **Paso 7: batería completa, PR, verificación en producción** (abrir con la sesión del usuario: sin pantalla de verificación; consola sin `POST_RESET_BARRIER_BLOCKED` en el arranque). Commit: `refactor(arranque): lista de lecturas permitidas como dato (H-56)`.

**Vuelta atrás:** revertir el merge; la barrera vuelve a la expresión regular anterior.

---

### Tarea 3: Prueba de ejecución del arranque con la barrera activa

La red de seguridad que habría detectado el fallo de hoy.

**Ficheros:**
- Crear: `tests/rediseno/h57-arranque-produccion-runtime.mjs`
- Referencia de patrón: `tests/plataforma/p06-arranque-plataforma-runtime.mjs` (jsdom, `CFG6_UI_DEPS`).

**Interfaces:**
- Consume: `arranque-rpc.json` (Tarea 1), `LaArranque` (Tarea 2).

- [ ] **Paso 0 (exploración, 1 hora máxima):** comprobar si `owner-bootstrap-prelock.js`, `reset-pruebas-preview.js`, `puerta-arranque.js` y `edge-auth-patch.js` se pueden ejecutar juntos en jsdom con un `fetch` simulado. Si no, la prueba se limita a la comprobación estática de la Tarea 1 y se anota por qué.
- [ ] **Paso 1: escribir la prueba.** Host `chic-entremet-9107cf.netlify.app` (no preview), sesión simulada de Propietario, `fetch` simulado que registra cada llamada a Supabase. Aserciones: (a) **ninguna llamada de clase `permitida_en_barrera` es rechazada** con `POST_RESET_BARRIER_BLOCKED` durante el arranque; (b) la comprobación del segundo factor termina **sin** pasar por el aviso de bloqueo; (c) una llamada de escritura hecha antes de validar **sí** es rechazada; (d) con el servidor de validación caído, la app queda bloqueada y el número de recargas de página es 0 o 1 (sin bucle).
- [ ] **Paso 2: demostrar que detecta el fallo de hoy.** Con `H57_RESET` apuntando a la copia anterior a H-54 (`git show 3509d901:reset-pruebas-preview.js`), el punto (b) falla. Esperado: `FAIL`.
- [ ] **Paso 3: ejecutar con el código actual.** Esperado: `H57_ARRANQUE_PRODUCCION_RUNTIME=PASS`.
- [ ] **Paso 4: batería completa y commit.** `test(arranque): arranque real con la barrera activa (H-57)`.

---

### Tarea 4: Los hallazgos de la Tarea 1

Solo se ejecuta si la Tarea 1 encontró RPC del arranque que la barrera bloquea antes de validar.

- [ ] **Paso 1:** por cada RPC afectado, escribir primero su caso en `h57` (falla), luego registrarlo con `LaArranque.registrarLecturaPermitida("<nombre>")` desde el script que lo usa **solo si es de lectura y no escribe**. Los que escriben no se permiten: se esperan a `instalacionValidada()`.
- [ ] **Paso 2:** batería completa, un PR por RPC o por grupo coherente, verificación en producción.

---

## Orden y criterios de parada

1 → 2 → 3 → (4 si hace falta). La Tarea 1 no cambia producción: si sus resultados muestran que no hay más RPC en riesgo y el contrato basta, se puede **parar tras la 3** y dejar la partición del código (mejora 1) para un plan aparte.

**No incluido a propósito:** reescribir el candado de `prelock`, fusionar scripts, tocar `fuente.js`, cargar por pantallas (mejoras 1 y 3 del análisis).
