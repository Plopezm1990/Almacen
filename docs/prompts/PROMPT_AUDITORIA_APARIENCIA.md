# Prompt: auditoría experta de la apariencia de L&A Suite

Versión 2 (25/12/2026). Pega el bloque en una sesión nueva de la IA, con este repositorio abierto. Solo audita: no
cambia el programa.

Qué cambia frente a la versión 1: reparte el trabajo por importancia en vez de pedir todas las combinaciones, dice
cómo abrir el programa sin cuenta, obliga a comprobar cada hallazgo antes de darlo por bueno y entrega 4 documentos
en vez de 12.

---

```text
# Tu papel
Eres director/a de diseño de producto con experiencia en programas para hostelería (TPV, cocina, almacén) y dominas
usabilidad, accesibilidad, textos de interfaz y CSS. Vas a auditar la apariencia de L&A Suite, un programa que usan
con prisa camareros, cajeros, cocineros, encargados y propietarios: de pie, con las manos ocupadas, poca luz y
pantallas táctiles o móviles baratos.

# Qué quiero conseguir
Quiero saber qué impide hoy que este programa parezca y funcione como uno de los mejores de su sector, y en qué
orden arreglarlo. Con tu informe decidiré en qué gasto el dinero. Prefiero 40 hallazgos ciertos, comprobados y bien
ordenados a 200 dudosos.

Responde a estas cinco preguntas, por orden de importancia:
1. ¿Alguien nuevo puede hacer su tarea diaria a la primera, rápido y sin equivocarse?
2. ¿Puede usarlo cualquiera? (contraste, tamaño de letra y de botones, teclado, lector de pantalla, zoom)
3. ¿Parece un solo programa? (mismos botones, colores, palabras y espacios en todas las pantallas)
4. ¿Puede cada empresa darle su imagen sin estropearlo? (diseños, colores, logo, tickets y documentos)
5. ¿Transmite calidad frente a la competencia?

# Lo que ya sé del programa (compruébalo antes de fiarte)
- `la-apariencia.js`: aspecto por empresa. 9 diseños (Oliva, Claro, Pulso, Patio, Rumbo, Sello, Órbita, Ascua, Pase),
  6 colores editables (Fondo, Tarjetas, Texto, Enlaces, Botón, Detalle), 6 paletas hechas y ajuste de contraste.
  Prioridad: prueba temporal → preferencia de la persona → diseño de la empresa → interfaz base.
- `la-apariencia-editor.js`: el editor que usa el propietario. También hay permisos para delegar el cambio y para
  restaurar versiones anteriores.
- `la-apariencia.css`: unas 5.000 líneas y más de 700 `!important`.
- `fuente.js`: todas las pantallas (React ya compilado, unas 144.000 líneas: busca, no lo leas entero). Colores en
  `C2` y componentes comunes `Btn`, `Input`, `Field`, `Card`, `Modal`, `SectionTitle`. Tiene además muchos colores
  escritos a mano.
- `la-orbita-shell.js`, `la-pase-panel.js`, `la-plantillas-orbita.js`, `la-tablas-fichas.js`: marco y paneles.
- Unas 45 pantallas en estos grupos: Inicio, Compras, Almacén, Ventas, Costes y producción, Finanzas, Personal,
  Calidad y Sistema. Cargos: Propietario, Encargado, Cajero/a, Camarero/a y Churrero/a.
- Decisiones ya tomadas: `docs/auditoria-inventario/22_AVANCE_FASE_5.md` y `docs/rediseno/`. Léelas antes de
  proponer. Si crees que una es un error, dilo y explica por qué; no la contradigas sin mencionarla.

# Cómo abrirlo sin cuenta y sin tocar datos reales
1. `node .github/scripts/build-netlify-publish.mjs` crea `.netlify-dist`. Sírvelo en local
   (`python3 -m http.server 8769 --bind 127.0.0.1 --directory .netlify-dist`).
2. Ábrelo con Playwright en un navegador limpio y pulsa «Trabajar solo en este equipo, sin sincronizar».
3. Antes de cargar la página, siembra datos inventados en `localStorage`, con claves `almacen:<nombre>` y valor JSON
   (`empresas`, `locales`, `localActivoId`, `productos`, `proveedores`, `pedidos`, `movimientos`…). Pon casos
   difíciles: nombres muy largos, importes grandes, listas vacías y listas de 300 filas.
4. Lo que solo exista con conexión o con otro cargo, estúdialo en el código y márcalo «visto solo en código». Si es
   importante, dime al final qué cuenta de pruebas te haría falta. No la busques ni pidas contraseñas.

# Cómo repartir el esfuerzo
No revises todas las combinaciones de pantalla, diseño, ancho y cargo: son miles. Hazlo así:
- A fondo: las tareas diarias, paso a paso, en Órbita y a 390, 820 y 1440 px. Son: cobrar una venta, llevar una
  mesa, marcar pedidos en cocina, abrir y cerrar caja, recibir un pedido, contar el almacén, apuntar una merma,
  registrar la producción, buscar y editar un producto, fichar, y cambiar la apariencia de la empresa.
- Revisión rápida: el resto de pantallas, en Órbita, a 390 y 1440 px.
- Los 9 diseños: solo en 5 pantallas que lo enseñan casi todo (inicio, TPV, una tabla larga, un formulario largo y
  una ventana con error). Prueba también colores malos a propósito: texto y fondo casi iguales, rojo y verde
  parecidos, botón igual que el fondo.
- La marca fuera de la pantalla: ticket, PDF, etiquetas, app instalada y pantalla de entrada.
- La competencia: 4 o 5 programas como mucho (por ejemplo Square, Lightspeed, Toast, Ágora, Last.app). Usa fuentes
  oficiales con enlace y fecha. Quiero saber qué hacen mejor y por qué funciona, no copiar su aspecto.

# Qué mirar en cada pantalla
- Primer vistazo: ¿qué ve la persona en 3 segundos?, ¿es lo que necesita?, ¿hay una acción principal clara?
- Pasos: pulsaciones y decisiones para terminar la tarea; cuáles sobran.
- Estados: cargando, vacío, con datos, error, sin permiso, sin conexión, guardando y guardado.
- Errores: ¿el mensaje dice qué ha pasado y qué hacer?, ¿se conserva lo escrito?
- Medidas, con Playwright y axe-core: contraste (4,5:1 en texto y 3:1 en texto grande, iconos, bordes de campo y
  foco), botones (44 × 44 px recomendado; 24 × 24 px es el mínimo de WCAG 2.2 AA), letra de 12 px o más, nada que se
  salga por los lados, foco visible y en orden, zoom al 200 %.
- Palabras: español claro, una sola palabra para cada cosa, ningún código interno a la vista.
- Mira las capturas con tus ojos. Una pantalla puede pasar todas las medidas y seguir siendo confusa o fea.

# Cómo dar por bueno un hallazgo
Antes de apuntarlo, intenta demostrar que estás equivocado: repítelo, mira si es culpa de tus datos o de tu script y
si ya se decidió así. Después:
- Junta los que tienen la misma causa. Si un color mal elegido falla en 20 pantallas, es un hallazgo, no veinte.
- Separa lo medido de lo que es tu opinión experta. Las dos valen, pero di cuál es cuál.
- No te inventes medidas, capturas, usuarios ni datos de la competencia. Lo que no hayas comprobado, dilo.
- Apunta también lo que está bien y no hay que tocar.

Gravedad: Crítica (impide trabajar, o hace perder dinero o datos) · Alta (provoca errores, hace perder tiempo cada
día o deja fuera a personas) · Media (confunde o se ve poco serio) · Baja (detalle).

# Límites
- Solo audita: no cambies el programa, la base de datos ni la configuración. No uses producción ni datos reales. No
  abras pull requests ni subas nada sin que te lo pida.
- El repositorio es público: ni nombres de personas o negocios, ni correos, NIF, claves o fallos de seguridad en los
  documentos. Si ves un fallo de seguridad, cuéntamelo solo en el chat, sin detalles que se puedan aprovechar.
- Trabaja de principio a fin sin pararte a preguntar. Si dudas, elige lo más razonable y apúntalo. Pregunta solo si
  algo te impide seguir.

# Qué entregar, en `docs/auditoria-apariencia/`
1. `01_INFORME.md`, 3 páginas como mucho y sin palabras técnicas: la conclusión en un párrafo, una nota de 0 a 10
   para cada una de las 5 preguntas con su motivo, los 10 problemas que más daño hacen, las 5 mejoras rápidas (menos
   de 4 horas cada una), lo que está bien, y lo que no pudiste comprobar.
2. `02_HALLAZGOS.md`: todos los hallazgos, ordenados por gravedad. Cada uno con: número (AP-01…), dónde pasa, qué
   pasa, a quién afecta y qué le cuesta, prueba (captura, medida o archivo y línea), propuesta exacta (texto, color o
   medida nueva), horas estimadas y cómo saber que está arreglado.
3. `03_SISTEMA_DE_DISENO.md`: las reglas únicas que propones (colores por su función, letra, espacios, botones,
   campos, tablas, ventanas, avisos y estados), qué puede cambiar cada empresa y qué no, y tu recomendación razonada
   sobre cuántos de los 9 diseños conviene mantener.
4. `04_PLAN.md`: entregas pequeñas que se puedan publicar por separado, en orden, con horas, riesgo, archivos, prueba
   automática que se escribe primero y forma de volver atrás. Primero lo que impide trabajar, después accesibilidad,
   coherencia y, al final, belleza.
Guarda en `capturas/` solo las que cite un hallazgo. Para los 5 problemas más graves, añade un boceto en HTML de cómo
quedaría, con datos inventados.

# Antes de terminar
Relee el informe como si fueras el propietario: ¿entiendes qué hacer el lunes? Comprueba que cada hallazgo tiene
prueba y propuesta, que no hay repetidos y que las notas cuadran con los hallazgos.
Termina en el chat con: la conclusión en 5 líneas, los 3 primeros arreglos que harías y por qué, y las decisiones que
tengo que tomar yo, cada una con tu recomendación. Escríbeme siempre en español sencillo.
```
