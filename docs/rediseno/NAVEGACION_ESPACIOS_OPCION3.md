# Navegación por espacios, opción 3

Estado: en ejecución en QA. No fusionar ni publicar desde este documento.

Plan de referencia ilustrado: `output/plan-opcion-3/PLAN_IMPLEMENTACION.md` en el proyecto de trabajo de ChatGPT. El paquete contiene cuatro figuras: concepto elegido, distribución responsive, flujo de navegación y estados de permisos. La imagen es referencia visual; las rutas reales y este registro son la autoridad.

## Registro de fases

### Fase 0, base y contratos

Estado: terminada.

Fecha: 2026-12-03.

Base registrada:

- Repositorio: `Plopezm1990/Almacen`.
- Rama de trabajo: `codex/navegacion-espacios-opcion-3`.
- Checkout local inicial: `34ee23949abb37b248ea3104833ce56638d7d54a`.
- `release` remoto verificado mediante GitHub: `12f8fac595fd476cd25add17da193d924deaf58b`.
- Comparación remota `release` contra `34ee2394`: el único desfase es el commit de fusión, sin cambios de archivos; el árbol de trabajo es equivalente para iniciar esta rama.
- Estado inicial del checkout: limpio.
- No se modificaron Supabase, migraciones, permisos, dominios, CSP ni producción.

Contratos encontrados:

- `AREAS_ORBITA`, `areaOrbitaDeTab`, `agruparNavegacionOrbita` y `PestanasAreaOrbita` ya describen las diez áreas y sus destinos reales.
- `SidebarGrupos` sigue renderizando el lateral React histórico; `NavInferior` y `BotonItemSheet` controlan la navegación móvil.
- `la-orbita-shell.js` añade y sincroniza la capa visual, compactación, zonas, cabecera, búsqueda y navegación móvil mediante un `MutationObserver`.
- La búsqueda del shell actual obtiene opciones desde botones visibles del DOM; esto no cubre por sí solo un módulo que esté en el espacio no mostrado.
- La prueba de navegación protegida y el comportamiento de devoluciones a proveedor ya están cubiertos por los contratos existentes. Se conservarán.
- `source-recovery/fuente-recuperado.js` mantiene paridad exacta con `fuente.js`.
- La vista de cargos y permisos del PR #242, el selector de locales y el acceso al arqueo estaban presentes en la base; no se reabrirá su lógica en este trabajo.

Línea base ejecutada, todo correcto:

```text
node --check fuente.js
node --check la-orbita-shell.js
python -I source-recovery/recuperar_candidato.py --check
node tests/rediseno/orbita-pestanas-area-contract.mjs
node tests/rediseno/marco-orbita-contract.mjs
node tests/rediseno/marco-orbita-rutas-contract.mjs
node tests/rediseno/movil-recorridos-orbita-contract.mjs
node tests/rediseno/componentes-orbita-contract.mjs
node tests/rediseno/css-orbita-legacy-contract.mjs
node tests/pm13/p24-cargo-navigation-effective-access-contract.mjs
node .github/scripts/validar-manifiesto-ci.mjs
git diff --check
```

Resultados de referencia: paridad de fuentes PASS, 20 rutas Órbita PASS, 38/38 contrato de marco, navegación móvil PASS con controles táctiles de 44 px, P24 de navegación efectiva por cargo PASS, manifiesto CI 432 entradas y 415 activas.

Discrepancias y decisiones antes de editar:

1. El objeto local del commit de fusión de `release` no está en el clon; la comparación mediante GitHub confirma que la rama local usada tiene el mismo árbol que `release` y solo difiere en el commit de merge. La rama nueva parte de ese árbol equivalente.
2. No se añadirá una migración ni se tocará autorización. Los espacios filtrarán grupos ya autorizados; no serán roles.
3. La implementación debe tener un único propietario del estado de navegación. React será propietario del nuevo menú Órbita; el shell dejará de aplicar compactación y selección al nuevo menú mediante un atributo de modo explícito.
4. El cambio de Operación a Gestión solo explorará otro grupo de módulos. No cambiará la pantalla ni descartará formularios. Elegir una pantalla sí usará el guard existente.
5. Se mantendrá el mapa real de `AREAS_ORBITA`, incluyendo `devolucion_proveedor` con `irADevolucionProveedor` y el comportamiento de origen de devolución.

Siguiente fase: construir el modelo puro de espacios y permisos y sus pruebas, antes de conectar las vistas.

### Fase 1, modelo de espacios y permisos

Estado: terminada.

Fecha: 2026-12-03.

Archivos y decisiones:

- `fuente.js`: se añadió `ESPACIOS_ORBITA`, con Operación (Servicio, Caja y fiscalidad, Compras e Inventario) y Gestión (Equipo, Calidad, Informes y Organización). Inicio y Sistema quedan como globales; Todos los módulos se representa como directorio virtual en el modelo.
- `fuente.js`: `crearModeloEspaciosOrbita` deriva módulos y pantallas exclusivamente de los grupos que ya llegan filtrados por permisos. Omite módulos y espacios vacíos y conserva una colección `sinArea`/«Otros» para destinos nuevos.
- `fuente.js`: `resolverDestinoModuloOrbita` usa el destino inicial de `AREAS_ORBITA` solo si está permitido y, si no, la primera pantalla permitida.
- `fuente.js`: `resolverUbicacionOrbita` sincroniza espacio, módulo y pantalla sin cambiar `tab` ni autorizar nada. Mantiene la diferencia entre Devoluciones de cliente y de proveedor.
- La devolución a proveedor se conserva como descriptor `accion: "devolucionProveedor"` con `tab: "devoluciones"`; no se introduce una ruta ficticia ni un callback dentro del modelo.
- `source-recovery/fuente-recuperado.js` y `source-recovery/PM01_EVIDENCIA.json` se regeneraron mediante el procedimiento oficial después de comprometer `fuente.js`.

Prueba añadida:

```text
node tests/rediseno/orbita-espacios-modelo-contract.mjs
REDISENO_ORBITA_ESPACIOS_MODELO=OK
```

Verificaciones de cierre:

```text
python -I source-recovery/recuperar_candidato.py --check       PASS
node --check fuente.js                                         PASS
git diff --check (archivos editados de código, prueba y documento) PASS
```

La prueba ejecuta las funciones reales en `fuente.js` y en el espejo, cubre permisos parciales, módulos vacíos, destino alternativo, Global, Otros, devolución cliente/proveedor, no mutación de grupos y rutas no permitidas. No se modificaron funciones de autorización, base de datos ni Supabase.

### Fase 2, escritorio y shell

Estado: terminada en código; la evidencia visual de medidas y recorridos se consolidará en Fase 6.

Fecha: 2026-12-03.

Archivos y decisiones:

- `fuente.js`: se añadió `SidebarOrbitaEspacios`, propietario React del selector Operación/Gestión, globales, directorio «Todos los módulos», módulos y subpantallas. Los clics de pantalla llaman a `cambiarTabPM15` mediante la prop existente; el descriptor de proveedor llama a `irADevolucionProveedor`.
- `fuente.js`: el módulo activo, la pantalla con `aria-current="page"` y el espacio explorado se derivan de `tab`/`origenDevolucion`. Explorar Operación/Gestión no llama al guard ni cambia la pantalla.
- `fuente.js`: `PestanasAreaOrbita` queda como símbolo de transición sin montar una segunda fila de navegación; las subpantallas viven en el lateral nuevo.
- `la-orbita-shell.js`: detecta `data-la-navegacion="espacios-v1"` y no ejecuta sobre ese lateral `marcarNavegacion`, `marcarZonasSidebar`, `compactarSidebar`, `marcarHerramientasLegadas` ni `prepararToggle`. El camino histórico de otros modos permanece intacto.
- `la-apariencia.css`: el nuevo modo usa las variables 224/72 px en escritorio, 160/72 px en tablet y reserva de lateral cero en móvil. Las reglas están acotadas al atributo del nuevo menú y conservan los tokens del tema.

Prueba de cierre:

```text
node tests/rediseno/orbita-espacios-ui-contract.mjs
REDISENO_ORBITA_ESPACIOS_UI=OK
```

Regresión ejecutada: modelo de espacios, mapa de 20 rutas, marco 38/38, recorridos móviles, componentes, CSS legacy y contrato de pestañas: todo PASS. La comprobación de píxeles y los recorridos reales en ordenador/tablet/móvil quedan deliberadamente para la Fase 6, sobre el preview QA y sin usar producción.

### Fase 3, tablet y móvil

Estado: terminada en código; los recorridos con tamaños reales quedan en la revisión QA de Fase 6.

Fecha: 2026-12-03.

Archivos y decisiones:

- `fuente.js`: `NavInferiorOrbitaEspacios` sustituye el menú «Más» de Órbita. Presenta selector de espacios, globales, módulos permitidos, «Todos los módulos» y una segunda vista de pantallas con «Volver».
- `fuente.js`: explorar un módulo desde el directorio no cambia `tab`; «Abrir módulo» y las pantallas sí pasan por `setTab`/`cambiarTabPM15`, cerrando el modal solo cuando el guard acepta.
- `fuente.js`: la barra inferior conserva los accesos autorizados actuales y sus etiquetas funcionales; el cambio no altera Sala/TPV, Caja ni Resultados.
- `fuente.js` y `la-apariencia.css`: el lateral no reserva espacio en móvil; los controles táctiles tienen 48 px, el modal respeta `100dvh`/safe-area y el selector tablet puede abrir un panel superpuesto de 280 px mientras la columna queda en 72 px.

Prueba de cierre:

```text
node tests/rediseno/orbita-espacios-mobile-contract.mjs
REDISENO_ORBITA_ESPACIOS_MOVIL=OK
```

También pasan el modelo de espacios, el contrato de UI de escritorio y la comprobación de sintaxis. La captura en cada ancho y la prueba con puntero/teclado no se declaran realizadas hasta la Fase 6 sobre preview QA.

### Fase 4, búsqueda, preferencias y casos límite

Estado: terminada en código; la comprobación sobre preview QA se mantiene para Fase 6.

Fecha: 2026-12-03.

Archivos y decisiones:

- `fuente.js`: el menú React publica un puente de catálogo permitido con todos los módulos, globales y «Otros», incluido el espacio que no esté visible. Cada resultado conserva su identificador real y navega mediante el guard existente.
- `la-orbita-shell.js`: la búsqueda usa el puente cuando el menú nuevo está activo y solo usa el catálogo DOM para otros modos. Si el guard rechaza por permisos o formulario pendiente, el diálogo permanece abierto.
- `fuente.js`: la preferencia `la-navegacion-espacios:v1:<ámbito>` guarda espacio explorado y contracción usando el ámbito existente de usuario/empresa/local. JSON corrupto, almacenamiento bloqueado o ausencia de ámbito dejan la navegación operativa en memoria.
- La ruta real y sus permisos tienen prioridad sobre la preferencia: al cambiar usuario/local o abrir una pantalla desde otro acceso, se recalcula la ubicación y no se reutiliza el catálogo anterior.
- No se añadió una consulta, permiso, rol, RPC o migración.

Prueba de cierre:

```text
node tests/rediseno/orbita-espacios-busqueda-preferencias-contract.mjs
REDISENO_ORBITA_BUSQUEDA_PREFERENCIAS=OK
```

También pasan sintaxis, modelo, UI y móvil. Falta completar la matriz práctica con el preview QA y registrar evidencias visuales, que corresponde a Fase 6.

### Fase 5, pruebas y regresiones

Estado: terminada para los contratos y gates locales disponibles. El runner `.sh` sigue sin poder arrancar en este Windows por `bash.exe`, pero se completó la batería Node con sus dependencias UI temporales y con el publish dir generado localmente.

Fecha: 2026-12-03.

Inventario CI actualizado:

- `tests/ci/manifiesto_clasificacion.json`: 436 entradas, 419 activas; Node activo 368. Se dieron de alta los cuatro contratos nuevos de navegación.
- `.github/scripts/validar-manifiesto-ci.mjs`: constantes globales y de Node ajustadas a esos totales.
- `.github/workflows/puerta-ci-release.yml`: comentario del inventario actualizado a `436 entradas: 419 activas`.
- `index.html` y `tests/rediseno/p01-capas-y-migraciones-contract.mjs`: se actualizaron las marcas/huellas cache-busting de `la-apariencia.css` y `la-orbita-shell.js`, que sí cambiaron en esta implementación.

Verificaciones PASS:

```text
python -I source-recovery/recuperar_candidato.py --check
node .github/scripts/validar-manifiesto-ci.mjs
node --check fuente.js
node --check la-orbita-shell.js
node tests/rediseno/orbita-espacios-modelo-contract.mjs
node tests/rediseno/orbita-espacios-ui-contract.mjs
node tests/rediseno/orbita-espacios-mobile-contract.mjs
node tests/rediseno/orbita-espacios-busqueda-preferencias-contract.mjs
node tests/rediseno/p01-capas-y-migraciones-contract.mjs
```

La batería Node completa del manifiesto terminó con `368/368` contratos en verde usando `CFG6_UI_DEPS`, `CFG6E_UI_DEPS` y `CFG_SCOPE_DEPS` apuntando a dependencias temporales, además de `.netlify-dist` generado mediante el build oficial. La reproducción local fue:

```text
$env:CFG6_UI_DEPS='C:\Users\pedro\AppData\Local\Temp\c03-ui-deps'
$env:CFG6E_UI_DEPS=$env:CFG6_UI_DEPS
$env:CFG_SCOPE_DEPS=$env:CFG6_UI_DEPS
node --input-type=module -e "import fs from 'node:fs'; import {spawnSync} from 'node:child_process'; const m=JSON.parse(fs.readFileSync('tests/ci/manifiesto_clasificacion.json','utf8')); const tests=m.entries.filter(e=>e.classification==='active_contract'&&e.environment==='node').map(e=>e.path); const fails=[]; for(const p of tests){const r=spawnSync(process.execPath,[p],{encoding:'utf8',env:process.env}); if(r.status!==0) fails.push({p,status:r.status});} console.log(JSON.stringify({total:tests.length,failed:fails.length,fails},null,2)); process.exitCode=fails.length?1:0;"
NODE_ACTIVE_BATTERY={"total":368,"failed":0,"fails":[]}
```

Durante la primera pasada aparecieron dos contratos de caché con huellas antiguas (`marco-orbita` y `componentes-orbita`); se actualizaron para las marcas reales de `index.html` y ambos pasan ahora. El runner oficial `.sh` no pudo arrancar porque Windows devolvió acceso denegado al `bash.exe` de WindowsApps; el CI remoto sigue siendo la autoridad final.

### Fase 6, preview QA y revisión visual

Estado: terminada.

Fecha: 2026-12-03.

Preview verificado en el mismo SHA de la rama:

- PR: [#243 — navegación por espacios Órbita opción 3](https://github.com/Plopezm1990/Almacen/pull/243).
- Preview QA: [deploy-preview-243--chic-entremet-9107cf.netlify.app](https://deploy-preview-243--chic-entremet-9107cf.netlify.app/).
- Deploy Netlify: estado `ready`, contexto `deploy-preview`, commit `6f0a9024d43573e9167a48260af5ea64d7f62956`, sin coincidencias del escáner de secretos.
- Permalink del deploy comprobado: [deploy `6b1164744c98e5f439783c0b`](https://6b1164744c98e5f439783c0b--chic-entremet-9107cf.netlify.app/).
- Captura automática del deploy: [screenshot del preview](https://d33wubrfki0l68.cloudfront.net/6b1164744c98e5f439783c0b/screenshot_2026-12-03-12-45-56-0000_987jdd9czd04yrrppso798tuq.webp).

Matriz práctica realizada con la sesión QA `pm07.smoke@qa.invalid`, sin acciones de escritura de datos:

| Vista | Evidencia comprobada | Resultado |
|---|---|---|
| Ordenador `1440×900` | Lateral completo; Global; selector Operación/Gestión; subpantallas de Informes; búsqueda global con módulos de ambos espacios | PASS |
| Tablet `1024×768` | Rail compacto de 160 px; colapso a 72 px; apertura del panel superpuesto de 280 px con etiquetas y subpantallas | PASS |
| Tablet vertical `834×1112` | Panel superpuesto, lectura de módulos y ausencia de scroll horizontal | PASS |
| Móvil `390×844` | Sin lateral; cabecera y navegación inferior; «Más» abre el directorio por espacios | PASS |
| Móvil `360×800` y `320×568` | Navegación inferior, modal legible, contenido desplazable verticalmente y sin overflow horizontal | PASS |
| Segunda vista móvil | `Inventario` abre `‹ Volver`, `Abrir módulo` y sus pantallas permitidas | PASS |
| Límites responsive | Consultas CSS de móvil/tablet, overflow horizontal y visibilidad de lateral/barra en `766`, `768`, `1199` y `1200` px | PASS |

Observación no bloqueante: en el rail tablet de 160 px algunas etiquetas largas se acortan visualmente; al abrir el panel superpuesto de 280 px se muestran completas. No se modificó porque la fase pide validar la opción aprobada, no introducir un rediseño adicional.

### Ajuste posterior a Fase 6, acciones de cuenta ya disponibles en AV

Estado: terminado en código y verificado en preview QA.

Motivo: el lateral de espacios estaba mostrando cuatro acciones que ya existen en el menú de perfil AV: `Oscuro`, `Seguridad`, `Modo empleado` y `Cerrar sesión`. Se retiró la duplicación visual sin eliminar la lógica existente.

Implementación:

- `la-apariencia.css`: oculta únicamente `.la-orbita-espacios-tools` cuando está dentro del lateral nuevo con `data-la-navegacion="espacios-v1"`.
- `fuente.js`: conserva montados `BotonTema`, `BotonSeguridadCuenta` y `BotonModoEmpleado`, incluidos sus manejadores, para que el shell pueda reutilizarlos desde AV.
- `la-orbita-shell.js`: no se modifica; el menú AV sigue construyendo sus cuatro acciones y ejecuta los manejadores existentes.
- `tests/rediseno/componentes-orbita-contract.mjs`: comprueba el alcance específico del selector, evita una regla global y protege la presencia de los componentes en el DOM.
- `index.html` y `tests/rediseno/p01-capas-y-migraciones-contract.mjs`: se actualizan la marca y la huella de caché de `la-apariencia.css` a `qa-orbita-shell-v97-20261203` / `cdcb02d7cd807c01`.

Prueba práctica sobre el preview actualizado:

- El lateral de espacios no muestra ninguna de las cuatro acciones; el nodo conserva `display: none` solo en ese lateral.
- El menú AV muestra `Cuenta y seguridad`, `Cambiar tema`, `Modo empleado` y `Cerrar sesión`.
- La comprobación se realizó sobre el commit `6f0a9024d43573e9167a48260af5ea64d7f62956`, deploy `6b1164744c98e5f439783c0b`, sin escritura de datos.

### Ajuste posterior a Fase 6, colapso del lateral y logotipo maestro

Estado: terminado en código y verificado en el preview QA actualizado.

Hallazgo: al contraer el lateral, el `<aside>` reducía su ancho visual, pero la columna del `grid` conservaba el ancho expandido. El selector anterior buscaba `data-la-navegacion-contraida` en un descendiente del `<aside>`; el atributo vive en el propio `<aside>`, por lo que no se activaba y quedaba una franja negra entre el lateral y el contenido.

Corrección:

- `la-apariencia.css`: el estado nuevo usa `aside[data-la-navegacion="espacios-v1"][data-la-navegacion-contraida="true"]` y fija la columna en `72px`.
- `la-apariencia.css`: el camino legacy usa `aside.la-orbita-sidebar.la-orbita-colapsada` y fija la columna en `76px`, evitando que el arreglo dependa de qué ruta de renderizado haya producido el lateral.
- `la-apariencia.css`: el lateral usa el mismo `la-suite-logo.svg` que la cabecera principal. En escritorio expandido usa `128×94`, en tablet `98×80` y en estado contraído `56×48`; se oculta el texto duplicado `L&A Suite` junto al logotipo.
- `tests/rediseno/orbita-espacios-ui-contract.mjs`: protege ambos selectores de columna, impide que vuelva el selector de descendiente incorrecto y fija la proporción del logotipo.
- `index.html` y `tests/rediseno/p01-capas-y-migraciones-contract.mjs`: la hoja pasa a `qa-orbita-shell-v98-20261203`, huella `32c380b9203cbe1e`.

Evidencia QA:

- Commit funcional: `36fa2e2bbc059d66957cc604ec5f3de62f3363bb`.
- Deploy: [deploy `6b117b38c2c39ba0db6efe64`](https://6b117b38c2c39ba0db6efe64--chic-entremet-9107cf.netlify.app/), estado `ready`, contexto `deploy-preview`.
- El navegador sirvió `la-apariencia.css?v=qa-orbita-shell-v98-20261203` y el lateral montó `./la-suite-logo.svg`.
- La verificación práctica se realizó sin escritura de datos. La superficie IAB disponible en esta sesión era móvil; la corrección de escritorio queda además cubierta por el contrato estructural exacto de las columnas `224→72` y `264/248→76`.

### Fase 7, entrega para aprobación

Estado: preparada para revisión; pendiente únicamente de que termine el CI remoto general.

- PR creado como borrador contra `release`; base confirmada por GitHub: `12f8fac595fd476cd25add17da193d924deaf58b`.
- El ajuste posterior de no duplicación visual está incluido en la rama del PR y el preview sigue asociado automáticamente a la revisión #243.
- Deploy Preview de Netlify: verde.
- En el momento de esta actualización, la puerta de CI general sigue `in_progress`; los contratos específicos completados reportan éxito. Hay una ejecución histórica `P2-P06` fallida que no pertenece a esta implementación y no se ha reinterpretado como fallo de navegación.
- No se ha marcado el PR como listo para revisión, no se ha fusionado y no se ha publicado producción.

### Fase 8, publicación

Estado: no autorizada para esta ejecución. El usuario ha pedido detenerse antes de fusionar o publicar.

### Ajuste posterior a Fase 6, viewport fijo y desplazamiento contenido

Estado: terminado en código y comprobado en el nuevo deploy Preview.

Solicitud: toda la suite debe ajustarse al viewport y no debe desplazarse como página completa al usar el cursor o la rueda. El contenido largo sigue siendo accesible mediante desplazamiento dentro de la superficie que lo contiene.

Decisión técnica validada por la auditoría Astra 6.0:

- No se bloquea indiscriminadamente `html`, `body` ni `#root`: el acceso, el buscador, la impresión multipágina y el TPV tienen ciclos de vida y superficies de desplazamiento propios.
- El shell Órbita ya limita la altura a `100dvh`; se refuerza con `min-width: 0`, `max-width: 100vw` y `overscroll-behavior: none` para evitar arrastre del viewport y desbordamiento horizontal.
- El lateral nuevo pasa a ser una columna flex con `overflow: hidden`; su cabecera queda fija y `.la-orbita-espacios-nav` es la única zona vertical desplazable. Esto evita que el lateral completo y la lista compitan por la rueda.
- El panel central mantiene su desplazamiento interno vertical para que Inicio, tablas, arqueo y formularios largos sigan siendo utilizables; se oculta el desbordamiento horizontal accidental y se contiene el desplazamiento al llegar a los límites.
- No se cambia ningún handler, permiso, ruta, dato, migración ni comportamiento de producción.

Archivos y protección:

- `la-apariencia.css`: ajuste de viewport, contención del overscroll y jerarquía de scroll del lateral/panel central.
- `index.html`: caché de la hoja actualizada a `qa-orbita-shell-v99-20261203`.
- `tests/rediseno/orbita-espacios-ui-contract.mjs`: protege la columna flex del lateral, la lista como única zona desplazable, el panel central sin scroll horizontal y el shell contenido en el viewport.
- `tests/rediseno/componentes-orbita-contract.mjs`, `tests/rediseno/marco-orbita-contract.mjs` y `tests/rediseno/p01-capas-y-migraciones-contract.mjs`: actualizan la marca y la huella de caché (`ea4728e95123a96b`).

Criterio de aceptación QA:

1. En ordenador, tablet y móvil `document.documentElement` no debe crecer por encima del viewport ni mostrar scroll global.
2. La rueda sobre la cabecera debe dejar la pantalla quieta; sobre el panel central debe mover solo el contenido central; sobre el lateral debe mover solo la lista de navegación.
3. Al llegar al inicio o al final de una lista, el desplazamiento no debe encadenarse a otra superficie ni mover el viewport.
4. No debe existir overflow horizontal en `1440×900`, `1024×768`, `768×1024`, `390×844` ni `360×800`.
5. Deben seguir accesibles el buscador, el menú AV, el arqueo por denominaciones, tablas anchas mediante su scroll propio, teclado, zoom al 200 % e impresión.

Evidencia live del ajuste:

- Commit: `edc988a46dbc0ddb69ba161f2ce5c08eebf850c1`.
- Deploy Preview: [deploy `6b11d211134e9d5c72aadccd`](https://6b11d211134e9d5c72aadccd--chic-entremet-9107cf.netlify.app/), estado `ready`, commit coincidente y escáner de secretos sin coincidencias.
- CSS servido: `la-apariencia.css?v=qa-orbita-shell-v99-20261203`.
- En móvil `758×678`, el documento permanece en `758×678`, `scrollX=0`, `scrollY=0` y el shell ocupa exactamente el viewport. La rueda sobre la cabecera dejó `window.scrollY=0`; la rueda sobre el panel central movió solo `.la-orbita-main` (`scrollTop=427.2`) y mantuvo `window.scrollY=0`.
- Las comprobaciones estáticas cubren además las reglas de ordenador/tablet: lateral nuevo como flex con cabecera fija y navegación como única zona desplazable; sin overflow horizontal accidental.

La rama permanece en el PR #243, en borrador, sin fusión ni publicación en producción.

## Alcance no negociable

El alcance original excluía rediseñar el panel principal. La aprobación del 04/12/2026 amplía el alcance a compactar su presentación, según el apartado siguiente. Siguen fuera TPV, arqueo, cargos, editor de permisos y la lógica del selector de locales. No cambiar base de datos ni permisos. No eliminar destinos porque no encajen en la ilustración. No fusionar ni publicar en producción sin autorización específica posterior.

## Revisión aprobada 04/12/2026: Inicio compacto y lateral progresivo

Solicitud: reducir los desplazamientos innecesarios y mejorar la distribución del lateral, después de que las capturas del usuario demostraran que contener el scroll no resolvía la densidad visual. No se promete eliminar el desplazamiento de contenido largo o en pantallas bajas.

### A. Base y coordinación — terminada

- Base del PR #243: `release` en `12f8fac595fd476cd25add17da193d924deaf58b`; cabeza inicial `1d365ef3f32b713faec55bc4716a90fb9c0f2f02`; árbol limpio al comenzar.
- Astra 6.0 implementa y verifica el comportamiento del lateral en ambas fuentes; el coordinador integra CSS, caché, contratos, QA y documentación.
- Se conserva el PR en borrador y no se modifica producción ni Supabase.

### B. Implementación — verificada

- Lateral de escritorio de 240 px, contraído de 72 px. Tablet 768–1199 px utiliza rail de 72 px y panel superpuesto de 280 px. Móvil conserva su navegación inferior.
- Una sola lista progresiva: módulos del espacio; al explorar, sus pantallas sustituyen esa lista y aparece «Volver a módulos».
- Inicio directo vuelve a la raíz si el guard acepta. El módulo de pantallas adicionales de Inicio se presenta como «Paneles», sin cambiar identificadores ni destinos. «Todos los módulos» permanece en un pie independiente de la lista.
- Escape cierra el panel tablet y devuelve el foco. La navegación rechazada conserva el panel abierto. El redimensionamiento no altera la preferencia manual de contracción.
- Cabecera de 74 px en escritorio/tablet y 112 px en móvil. Un solo logo visible, contexto, búsqueda, avisos, AV y apariencia accesibles; QA sigue identificado.
- Inicio reduce el bloque decorativo y la tipografía; las tarjetas y el resumen aprovechan mejor el espacio. El contenido largo conserva desplazamiento interno y barras discretas.
- Estilos nuevos limitados a pantalla, al diseño Órbita y al lateral de espacios. Cabecera compacta excluida del modo TPV de caja.
- Caché verificado: CSS `v100`, fuente `v18`.
- La implementación verificada corresponde al commit `6ce0122659812fbcba07354511133746614c86df` y al deploy `6b12a6b813dd810035aac706`, en contexto `deploy-preview`.

### C. Comprobaciones locales — terminada

- 12 contratos de rediseño: modelo, UI, móvil, búsqueda/preferencias, componentes, marco, rutas, capas/migraciones, iconos, propuestas, plantillas y CSS legacy: PASS.
- Pruebas React/DOM reales en bundle y espejo: exploración sin navegación, destinos completos, guard rechazado, devolución de proveedor, permisos/contexto, preferencias, rail, Escape y foco: PASS.
- Contrato PM13 de navegación por cargo: PASS. Paridad oficial de las fuentes: PASS.
- Build de Netlify en contexto deploy-preview y frontera de publicación: PASS.
- No se añaden archivos de prueba al inventario; se amplía el contrato existente.

### D. QA y entrega — revisión visual terminada; entrega a QA

La revisión se realizó mediante IAB sobre el deploy coincidente con el commit de implementación:

- Commit: `6ce0122659812fbcba07354511133746614c86df`.
- Deploy: `6b12a6b813dd810035aac706`, estado `ready`, contexto `deploy-preview`.
- CSS servido: `v100`.
- Fuente servida: `v18`.

Medidas comprobadas:

- `1440×900`: expandido con rail de `240` y panel principal de `1200`; contraído con rail de `72` y panel principal de `1368`, sin hueco al finalizar la transición.
- `1280×720`: expandido con rail de `240` y panel principal de `1040`; el panel principal mide `646` y tiene `scrollHeight=646`; la navegación mide `566` y tiene `scrollHeight=566`.
- `1024×768`: rail de `72`, panel principal de `952`; el contenido mide `694` y tiene `scrollHeight=694`. El panel tablet de `280` se superpone sin mover el panel principal; `Escape` lo cierra y devuelve el foco a «Caja y fiscalidad».
- `768×1024`: rail de `72`, panel principal de `696`; el contenido mide `950` y tiene `scrollHeight=950`.
- `390×844`: documento de `390×844`; panel principal de `667` y `scrollHeight=862`.
- `320×568`: documento de `320×568`; panel principal de `391` y `scrollHeight=862`.

En todos los tamaños revisados no hubo overflow horizontal ni scroll global. En móvil, `PageDown` sobre el panel principal desplazó el contenido (`main=341.6`) manteniendo `windowY=0`. Las capturas fueron inspeccionadas.

Recorridos funcionales comprobados mediante IAB:

- Sidebar de Operación/Gestión, raíz/detalle/volver y «Todos los módulos».
- Búsqueda de «Personal» y «Coste de personal» desde Operación.
- «Más», Caja y subpantallas en móvil.
- En `360×800`, menú AV con sus cuatro opciones y apertura/cierre del editor de Apariencia; no se guardaron cambios de preferencias ni datos.
- Inicio con los datos actuales de QA (una pendiente) en escritorio y tablet; en móvil requiere el desplazamiento interior normal.

Límites de la evidencia: no se afirma una prueba real con zoom al 200 %, impresión ni dispositivos físicos.

Estado de CI y entrega:

- `23/24` workflows del commit aparecen en verde, incluida la puerta general, run `47327352643`.
- `P2-P06`, run `47327352860`, falla en el preflight «Frontera exacta del candidato P06», antes de los contratos. Es una repetición del fallo previo: el log se detiene al comprobar la ascendencia de la base `release`.
- La base debe sincronizarse antes de la fusión. Esa sincronización no se ha realizado en esta corrección visual.
- Por tanto, no se presenta CI como completamente verde ni se oculta este límite. El PR permanece en borrador y no se ha fusionado ni publicado en producción.

### Revisión final de teclado

Astra detectó una pérdida de foco al sustituir la lista de módulos por su detalle en escritorio. La corrección conserva el foco en «Volver a módulos» al explorar explícitamente y lo devuelve al módulo al regresar. Se verifica en ambas fuentes mediante eventos DOM, además del comportamiento tablet existente. La nueva marca de fuente es `qa-orbita-home-v19-espacios-20261204`; la CSS permanece en v100.

Cierre verificado en IAB el 05/12/2026:

- Commit funcional final `4d9294d244ec48dc098182aef679c21ffbed0314`; deploy QA `6b13039b347bb89871cb38c4`, listo. El navegador sirve fuente v19 y CSS v100.
- En escritorio `1280×720`, Enter en «Caja y fiscalidad» enfoca «Volver a módulos»; Enter al volver devuelve el foco a «Caja y fiscalidad».
- En tablet `1024×768`, abrir el módulo y pulsar Escape cierra el panel, devuelve el foco a «Caja y fiscalidad» y mantiene el documento en `1024×768`.
- Restaurado el tamaño normal del navegador y dejado el preview abierto para revisión.
- CI del commit funcional final: `23/24` workflows verdes; puerta general `47396051786` correcta. P2-P06 `47396051828` sigue fallando, por lo que la condición previa a fusión descrita arriba continúa pendiente.
- Implementación, revisión visual y corrección de teclado terminadas para QA. No equivale a aprobación de fusión o producción.

### Sincronización de la base `release` — 05/12/2026

La puerta P2-P06 fallaba antes de ejecutar sus contratos porque el anterior HEAD del PR (`97d81b06`) no descendía del commit de base `release` (`12f8fac5`). Se integró la base mediante el merge `4fbed822ee841ab609920a8c33cb54f248c2e079`, cuyos padres son esos dos commits. El árbol de archivos de `4fbed822` es idéntico al de `97d81b06`: la sincronización corrigió la ascendencia sin alterar la aplicación.

Comprobaciones posteriores: `git merge-base --is-ancestor origin/release HEAD` devolvió 0; los 12 contratos de rediseño, PM13 y paridad fuente/espejo pasaron. El nuevo job P2-P06 `47508140990` terminó en **success**, incluidos sus pasos de PostgreSQL. Queda por cerrar la puerta general del nuevo commit y registrar el estado de todos los workflows tras esta nota. El PR sigue en borrador para revisión QA.
