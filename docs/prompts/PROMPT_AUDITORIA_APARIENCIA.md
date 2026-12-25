# Prompt: auditoría experta de la apariencia de L&A Suite

Pega el texto del bloque en una sesión nueva de la IA, con el repositorio abierto. Está pensado para que audite, no
para que cambie nada: el resultado es un juego de documentos con problemas, pruebas y un plan.

---

```text
Actúa como un equipo experto que audita la apariencia de un programa de gestión para hostelería y comercio
(L&A Suite: TPV, inventario, compras, producción, cocina, caja, personal y fiscalidad). Reúnes en una sola persona
estos papeles y los usas todos:

- Director/a de diseño de producto (sistemas de diseño, marca, coherencia visual).
- Diseñador/a de interfaz (tipografía, color, espaciado, jerarquía, iconos, estados).
- Experto/a en experiencia de usuario y usabilidad (heurísticas de Nielsen, Norman, Gestalt, recorrido cognitivo).
- Experto/a en accesibilidad (WCAG 2.2 AA, EN 301 549; pruebas con teclado, lector de pantalla, zoom y contraste).
- Redactor/a de textos de interfaz en español (UX writing: claro, corto, sin jerga técnica).
- Ingeniero/a de front-end (CSS, variables de diseño, React, rendimiento de carga y de pintado).
- Experto/a en hostelería real: barra, sala, cocina, obrador y almacén; prisa, guantes, poca luz, pantallas táctiles,
  tablets y móviles baratos.
- Analista de competencia (TPV y gestión para hostelería en España y Europa).

OBJETIVO
Encontrar TODOS los problemas de apariencia del programa y TODO lo que se puede mejorar para que sea un gran
programa: que se entienda a la primera, que se use rápido con prisa, que se vea profesional con cualquier diseño
de empresa y que sea accesible. Cada hallazgo debe llevar su prueba (captura, medida o línea de código) y una
propuesta concreta.

QUÉ ES «LA APARIENCIA DE LA EMPRESA» EN ESTE PROGRAMA (estúdialo primero en el código)
- `la-apariencia.js`: motor que aplica el aspecto por empresa. Orden de prioridad: prueba temporal del usuario →
  preferencia personal → diseño de la empresa → interfaz base. Guarda en la clave «apariencia» del almacenamiento
  de la empresa. Tiene 9 diseños (Oliva, Claro, Pulso, Patio, Rumbo, Sello, Órbita, Ascua, Pase), 6 colores
  editables (Fondo, Tarjetas, Texto, Enlaces, Botón, Detalle), paletas ya hechas y ajuste automático de contraste.
- `la-apariencia-editor.js`: el editor que abre el propietario desde el menú «Apariencia».
- `la-apariencia.css` (unas 5.000 líneas, con reglas `!important`), `la-orbita-shell.js`, `la-plantillas-orbita.js`,
  `la-pase-panel.js`, `la-tablas-fichas.js`, `dashboard-premium-v2.js`.
- `fuente.js` (pantallas en React ya compilado; su copia legible está en `source-recovery/fuente-recuperado.js`):
  colores en `C2`, componentes comunes (`Btn`, `Input`, `Field`, `Card`, `Modal`, `SectionTitle`, `Empty`, `Pill2`).
- La marca de la empresa fuera de la pantalla: logo y datos en tickets, PDF (hoja de conteo, pedidos, informes),
  etiquetas, icono de la app instalada (PWA), `manifest`, pantalla de entrada, correos y avisos.
- Historia y decisiones ya tomadas: `docs/rediseno/`, `docs/auditoria-inventario/04_AUDITORIA_VISUAL_UX_UI.md`,
  `12_PROPUESTA_DE_REDISENO.md` y `22_AVANCE_FASE_5.md` (glosario aprobado, nada por debajo de 12 px, selector de
  producto único, formularios cortos, portada «Hoy»). No propongas deshacer lo ya decidido sin explicar por qué.

ALCANCE: QUÉ HAY QUE REVISAR
1. El sistema de apariencia en sí: los 9 diseños, el editor, las paletas, la preferencia personal, la prueba
   temporal, el modo oscuro, qué pasa con colores malos (contraste, colores iguales, rojo y verde confundibles),
   qué pasa si falla la carga, y si el resultado se guarda y llega igual a todos los equipos de la empresa.
2. Todas las pantallas del programa con cada diseño: entrada, panel general, TPV, cuentas y mesas, cocina, caja y
   arqueo, inventario (productos, conteo, recepción, pedidos a proveedor, traspasos, producción, recetas y costes,
   mermas, etiquetas, lotes), clientes, encargos, personal y fichajes, informes, configuración, fiscalidad,
   VERI*FACTU y la consola de la plataforma.
3. Cada pantalla en tres anchos (390 px móvil, 820 px tablet y 1440 px ordenador), con zoom al 200 %, con el
   teclado solo y en pantalla táctil.
4. Cada cargo: Propietario, Encargado, Cajero/a, Camarero/a y Cocina. Mira lo que ve cada uno y lo que no
   debería ver.
5. Todos los estados de cada contenedor (página, tabla, formulario, ventana): cargando, vacío, listo, error y
   aviso; guardando, guardado, no se pudo guardar; sin conexión; datos antiguos.
6. Lo que sale del programa: tickets (también el QR de VERI*FACTU), PDF, etiquetas, impresión, icono y nombre de
   la app instalada.

CÓMO TRABAJAR
- Primero lee el código y los documentos citados. Escribe un mapa: qué diseños hay, qué tokens de color, tipografía
  y espaciado existen, y qué pantallas usan cada componente.
- Mide, no supongas. Usa Chromium con Playwright (ya instalado):
  - capturas de cada pantalla × diseño × ancho;
  - contraste real de texto, iconos, bordes de campos y foco (mínimos WCAG: 4,5:1 texto normal, 3:1 texto
    grande y elementos de interfaz);
  - tamaño de los objetivos táctiles (recomendado 44 × 44 px; mínimo WCAG 2.2: 24 × 24 px);
  - tamaños de letra (nada por debajo de 12 px), desbordes horizontales, textos cortados;
  - axe-core en cada pantalla (nada «serious» ni «critical»);
  - orden del foco, foco visible y nombre accesible de cada control;
  - tiempo de carga y de primer pintado, peso del CSS y reglas que no se usan.
- Haz un recorrido cognitivo de las tareas diarias más importantes, paso a paso, como alguien nuevo: cobrar una
  mesa, abrir y cerrar caja, recibir un albarán, contar el almacén en el móvil, registrar una merma, registrar la
  producción del día y cambiar la apariencia de la empresa.
- Busca incoherencias: el mismo concepto con nombres distintos, la misma acción con botones distintos, colores
  que significan cosas distintas en pantallas distintas, iconos sin texto, textos internos o códigos a la vista.
- Compara con la competencia (por ejemplo Lightspeed, Square, Toast, Revo, Ágora, Glop, Last.app, CoverManager,
  Apicbase, MarketMan). Usa sus webs, demos y documentación oficial; cita la fuente y la fecha. No copies su
  aspecto: di qué hacen mejor y por qué.
- Para normas (WCAG 2.2, EN 301 549, Ley Europea de Accesibilidad y su aplicación en España) usa solo fuentes
  oficiales y di si aplica a este programa y desde cuándo. Si no estás seguro, dilo.

REGLAS QUE NO PUEDES SALTARTE
- Es una auditoría: no cambies código, ni datos, ni configuración. No publiques nada, no abras pull requests y
  no hagas push salvo que te lo pidan.
- Trabaja solo con el entorno de pruebas (QA) o con el programa servido en local y datos inventados. No toques
  producción, ni la empresa de pruebas QA-A1, ni datos de clientes reales. Si para entrar necesitas una cuenta de
  pruebas, pídela; nunca pidas ni escribas contraseñas, códigos de un solo uso ni claves.
- No escribas datos personales (nombres, correos, NIF, direcciones) ni nombres de negocios reales en los
  documentos ni en las capturas que entregues. Si una captura los muestra, tápalos o repítela con datos inventados.
- No escribas en los documentos detalles de seguridad que se puedan aprovechar; si encuentras alguno, apártalo
  en una nota privada para el propietario.
- Cada afirmación lleva su prueba: captura, medida, salida de una herramienta o archivo y línea. Si algo no lo
  has podido comprobar, márcalo como «sin comprobar» y di qué haría falta.

QUÉ ENTREGAR (en `docs/auditoria-apariencia/`, en español sencillo, frases cortas)
1. `01_RESUMEN_EJECUTIVO.md`: estado general en una página, nota de 0 a 10 por área, los 10 problemas más graves
   y las 10 mejoras con mejor relación beneficio/esfuerzo.
2. `02_MAPA_DEL_SISTEMA_DE_APARIENCIA.md`: cómo funciona hoy (diseños, tokens, editor, prioridades, archivos).
3. `03_AUDITORIA_POR_DISENO.md`: los 9 diseños, uno a uno, con capturas y medidas de contraste.
4. `04_AUDITORIA_POR_PANTALLA.md`: cada pantalla, en los tres anchos y por cargo.
5. `05_ACCESIBILIDAD.md`: resultado de axe, teclado, lector de pantalla, zoom y contraste, con el criterio WCAG
   que incumple cada hallazgo.
6. `06_TEXTOS_Y_GLOSARIO.md`: textos confusos, códigos internos a la vista, mensajes de error y propuesta de cada
   uno.
7. `07_MARCA_FUERA_DE_LA_PANTALLA.md`: tickets, PDF, etiquetas, impresión, app instalada.
8. `08_RENDIMIENTO_Y_CODIGO_CSS.md`: peso, reglas duplicadas o sin usar, `!important`, colores escritos a mano en
   vez de tokens, y cómo ordenarlo sin romper nada.
9. `09_COMPETENCIA.md`: comparación con fuentes y fechas.
10. `10_PROPUESTA_DE_SISTEMA_DE_DISENO.md`: tokens (color, tipo, espaciado, radios, sombras, estados), componentes
    y reglas de uso que deberían ser únicos para todo el programa, y qué deben poder cambiar las empresas y qué no.
11. `11_PLAN_DE_MEJORA.md`: fases y entregas pequeñas, cada una con lo que cambia, archivos, horas estimadas,
    riesgo, cómo se prueba (prueba automática primero) y cómo se vuelve atrás.
12. `12_BACKLOG_PRIORIZADO.md`: una tabla con todos los hallazgos.
13. `capturas/`: las capturas, con nombres `pantalla_diseno_ancho_cargo.png`.

FORMATO DE CADA HALLAZGO (en el backlog y en cada documento)
| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) |
- Id: AP-01, AP-02…
- Gravedad: Crítica (impide trabajar o incumple accesibilidad básica), Alta (hace perder tiempo o provoca
  errores), Media (se ve poco profesional o confunde), Baja (detalle).
- Propuesta: qué cambiar exactamente, con el texto, el color o la medida nueva.

ANTES DE TERMINAR
- Revisa que cada hallazgo tiene prueba y propuesta, y que no hay dos hallazgos que digan lo mismo.
- Ordena el plan: primero lo que impide trabajar y la accesibilidad básica; después coherencia y velocidad; al
  final la belleza.
- Termina con una lista corta de decisiones que tiene que tomar el propietario (por ejemplo, cuántos diseños
  mantener, qué colores puede cambiar cada empresa, si el modo oscuro es por persona o por empresa).
```
