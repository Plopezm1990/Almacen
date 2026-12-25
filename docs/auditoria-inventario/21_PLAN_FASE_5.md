# Plan de la fase 5 del inventario: rediseño de la interfaz

Preparado el 25/12/2026. Concreta la fase 5 de
[13_PLAN_DE_IMPLEMENTACION.md](13_PLAN_DE_IMPLEMENTACION.md#fase-5--rediseño-de-la-interfaz) con lo que hay hoy en el
código y en las bases (solo lectura). El avance está en
[22_AVANCE_FASE_5.md](22_AVANCE_FASE_5.md).

**Objetivo:** que las tareas de cada día (dar de alta, contar, recibir, producir y saber qué hacer hoy) sean cortas y
claras.

**Tamaño:** 6 entregas. Cada una se publica sola, con su autorización. El plan general calculaba de 85 a 128 horas de
trabajo de una persona; una parte ya está hecha.

## Antes: la fase 4 no está terminada

Faltan dos entregas de la fase 4, sin empezar:
- **5 · Lotes con saldo y retirada** ([INV-14](11_ERRORES_Y_RIESGOS.md#inv-14));
- **6 · Comparador de proveedores** ([INV-27](11_ERRORES_Y_RIESGOS.md#inv-27)).

La fase 5 depende de las fases 1 y 2, no de ellas, así que puede empezar ya. Solo la portada (entrega 5) sale mejor con
los lotes hechos: sin ellos, «caduca pronto» es una estimación.

## Punto de partida (25/12/2026)

La auditoría es del 22/12. Esto es lo que sigue igual y lo que ya cambió:

| Hallazgo | Hoy | Qué falta |
|---|---|---|
| [INV-21](11_ERRORES_Y_RIESGOS.md#inv-21) Códigos internos a la vista | Arreglado en la fase 4: Panel, Resumen e Historial usan el mismo traductor, y un código desconocido sale en palabras | Un barrido que lo compruebe en todas las pantallas |
| [INV-24](11_ERRORES_Y_RIESGOS.md#inv-24) Nombres distintos | Sigue: 58 textos dicen «costo». «Fichas de costo» en el menú y «Fichas de coste y recetas» en la pestaña; «Traspasos» y «Traspasos de stock»; «Etiquetas y catálogo» y «Etiquetas de producto» | Un nombre por cosa |
| [INV-23](11_ERRORES_Y_RIESGOS.md#inv-23) Texto pequeño | 254 usos de tamaños menores de 12 px en las pantallas de inventario y compras. La apariencia ya los reúne en dos valores: 11 px (los de 11 px o menos) y 12 px (los de 11,5) | Subir el de 11 a 12 px y revisar lo que quede fuera |
| [INV-32](11_ERRORES_Y_RIESGOS.md#inv-32) Detalles visuales | «Correctos» ya sale en verde y las entradas y salidas se distinguen | Avisos de lista vacía, cabecera de Traspasos y casillas de Etiquetas: volver a mirarlos |
| [INV-33](11_ERRORES_Y_RIESGOS.md#inv-33) Selector y unidad | Sigue: hay al menos 10 desplegables de producto sin buscador y la unidad es texto libre | Todo |
| [INV-22](11_ERRORES_Y_RIESGOS.md#inv-22) Formularios largos | Sigue: «Nuevo producto» tiene 5 bloques y más de 20 campos, todos a la vista | Todo |

### Un problema real en producción: los kilos sin decimales

Los 11 productos usan cinco formas de escribir la unidad: `ud` (4), `unidad` (3), `KGR` (2), `kg` (1) y `CA` (1).

- El programa no reconoce `KGR` como kilos, así que no propone decimales.
- **Los tres productos que se cuentan en kilos están configurados sin decimales**: 0,5 kg se rechaza.
- «Fusionar» se niega entre `KGR` y `kg`, y entre `ud` y `unidad`, porque las ve distintas.

Por eso las unidades van primero. Mientras tanto se puede corregir a mano, en la ficha de cada producto: «¿Se cuenta
con decimales?».

En QA hay 6 formas: `unidad` (343), `ud` (45), `kg` (22), `litro` (11), `botella` (1) y `l` (1).

## Las 6 entregas

| # | Entrega | Hallazgos | Tamaño | Riesgo | Toca la base |
|---|---|---|---|---|---|
| 1 | Unidades: una lista cerrada | INV-33 (unidad) | Pequeño | Medio | Sí: la función de «Fusionar» |
| 2 | Nombres, tamaños y detalles | INV-21, 23, 24, 32 | Pequeño | Bajo | No |
| 3 | Un solo selector de producto | INV-33 (selector) | Mediano | Bajo | No |
| 4 | Formularios cortos | INV-22 | Mediano | Medio | No |
| 5 | Portada «Hoy» | Documento 12 | Grande | Medio | Quizá una lectura nueva |
| 6 | Contar, recibir y producir, paso a paso | Documento 04 | Grande | Medio | No |

El plan general empezaba por los textos. Cambio el orden solo en esto: las unidades pasan delante porque afectan hoy a
las cantidades.

### Entrega 1 · Unidades

- **Qué.** La unidad se elige de una lista: unidad, kg, g, litro, ml, caja, botella, paquete, saco, bote. «Otra…» sigue
  permitiendo escribir.
- **Equivalencias.** `ud`, `uds` y `unidad` son lo mismo; `KGR`, `kgs`, `kilo` y `kg`, también. Valen para la pantalla,
  importar CSV, leer albaranes y «Fusionar». `CA` parece «caja»: se propone, no se cambia sola.
- **Los productos que ya existen no se cambian solos.** Productos avisa: «3 productos en kilos no admiten decimales
  [Revisar]». Se enseña el cambio de cada uno y lo confirma el Propietario o el Encargado.
- **Sin convertir cantidades.** De gramos a kilos cambiaría el stock: queda fuera.
- **Hecho cuando.** Un albarán con `KGR` entra en kilos con decimales, y `KGR` se fusiona con `kg`.

### Entrega 2 · Nombres, tamaños y detalles

- **Un glosario**, con una prueba que falla si vuelve un nombre retirado:

| Se usa | Deja de usarse en pantalla |
|---|---|
| Coste | Costo |
| Recetas y costes | Fichas de costo, Fichas de coste y recetas |
| Pedidos a proveedor | Pedidos, Pedidos de compra |
| Traspasos | Traspasos de stock |
| Etiquetas | Etiquetas y catálogo, Etiquetas de producto |

- El título de cada pantalla coincide con su pestaña. Los nombres internos (`costo` en los datos) no se tocan.
- **Tamaños:** nada por debajo de 12 px. El valor es común a todo el programa, así que también cambia el TPV: se
  comparan capturas de TPV, cocina y caja antes de publicar. Los tickets impresos no cambian.
- **Detalles:** lista vacía con explicación y botón, no con aspecto de error; misma cabecera en Traspasos; casillas de
  Etiquetas con el estilo del resto; dos cifras por fila en el móvil.
- **Hecho cuando.** Medido en 390, 820 y 1.440 px: 0 textos menores de 12 px, 0 códigos internos y 0 «costo».

### Entrega 3 · Un solo selector de producto

- **Qué.** Una pieza única: escribir para buscar (nombre, código o EAN, sin contar acentos), escanear y últimos usados.
  Se maneja también con el teclado.
- **Dónde.** Mermas, traspasos, pedidos, albaranes, recetas, devoluciones y ajuste entre productos. Una pantalla cada
  vez.
- **Límite.** El escáner sigue dependiendo del navegador; se arregla en la fase 6
  ([INV-34](11_ERRORES_Y_RIESGOS.md#inv-34)).
- **Hecho cuando.** Con 200 productos se encuentra uno en 3 segundos o menos.

### Entrega 4 · Formularios cortos

- **Nuevo producto:** a la vista nombre, tipo, unidad, precio y stock inicial. Compra, alérgenos, almacén y foto quedan
  en secciones que se abren. «Guardar y crear otro».
- **Alérgenos:** cerrados, pero la sección dice siempre si están sin revisar. Es información de seguridad y no puede
  quedar escondida.
- **Editar producto, albarán y receta:** las mismas secciones, y la barra de guardar no tapa ningún campo. Si hay un
  error en una sección cerrada, se abre y lo señala.
- **Hecho cuando.** Un producto básico se crea en menos de 40 segundos, y se guarda lo mismo que hoy.

### Entrega 5 · Portada «Hoy»

- **Qué.** El Resumen de almacén pasa a decir qué hay que hacer: qué se acaba, qué caduca y qué llega hoy, cada cosa con
  su botón. Debajo, valor del stock, merma de la semana y diferencia del último conteo.
- **Cada cargo ve lo suyo:** Propietario, dinero y aprobaciones; Encargado, pedir, recibir y contar; Cocina, producir y
  merma. Sin costes para quien no los ve hoy.
- **Sin inventar datos.** «Se acaba pronto» usa el consumo real y los días de reparto del proveedor. Si no hay consumo
  suficiente, lo dice. «Caduca pronto» sale como estimado hasta tener INV-14.
- **Hecho cuando.** Cinco personas dicen qué harían en menos de 10 segundos.

### Entrega 6 · Contar, recibir y producir

- **Contar:** en el móvil, un producto cada vez, por zona, con teclado grande y progreso. Sigue sin enseñar la cantidad
  esperada.
- **Recibir:** lo pedido frente a lo que llega, línea a línea, con «falta algo».
- **Producir:** las recetas habituales con − y +, y lo que gastan.
- Solo cambia la pantalla: usan las mismas funciones del servidor.
- **Hecho cuando.** Contar 30 productos lleva menos de 10 minutos; registrar la producción del día, menos de 20 segundos.

## Qué no entra

- **El menú de 7 grupos del documento 12.** Las áreas y pestañas actuales (Órbita) las aprobó el propietario el
  25/11/2026. Cambiarlas otra vez obligaría a reaprenderlas.
- Mapa de almacén con asignación múltiple, y unir Facturas y Cuentas por pagar: después, si hacen falta.
- Avisos automáticos y sugerencia de pedido: fase 6.

## Cómo se hace y se vuelve atrás

- Primero la prueba que falla; después el código; batería completa; QA-A2 en el navegador; producción solo con
  autorización, entrega por entrega. QA-A1 no se toca.
- **Entregas 1 a 4:** se vuelve a la versión anterior del programa.
- **Entregas 5 y 6:** botón «Usar la vista anterior» durante un mes, guardado en cada equipo.
- Si alguna entrega necesita base de datos, lleva su paquete con comprobación previa, posterior y «deshacer», como en la
  fase 4.
- Accesibilidad: teclado, foco visible, controles de 44 px y nunca solo color.

## Decisiones del propietario

1. **Orden.** Recomendado: entregas 1 a 4 → lotes (INV-14) → 5 y 6 → comparador de proveedores (INV-27).
   Alternativa: terminar antes la fase 4.
2. **Pruebas con personas.** Los objetivos de tiempo necesitan cinco personas reales. Sin ellas se mide el recorrido
   en el navegador (pasos, campos y toques), que no demuestra que se entienda.
3. **Glosario** de la entrega 2, sobre todo «Recetas y costes». **Decidido el 25/12/2026:** «Recetas y costes» y el resto de la tabla tal cual.
