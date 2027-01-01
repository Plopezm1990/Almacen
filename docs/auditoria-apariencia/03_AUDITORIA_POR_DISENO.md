# 03 · Auditoría por diseño

Los 9 diseños, uno a uno. Medido en Chromium con datos inventados.

## Cómo leer los números

- Texto normal: 4,5:1 o más.
- Texto grande, iconos y bordes de campos: 3:1 o más.
- «Marca frente a error»: cuanto más cerca de 1, más se confunden.

## Contraste de los colores base

| Diseño | Texto / fondo | Texto flojo / tarjeta | Enlace / tarjeta | Texto del botón | Borde del campo | Foco | Tarjeta / fondo | Marca / error |
|---|---|---|---|---|---|---|---|---|
| Oliva | 14,26 | 6,97 | 6,44 | 11,14 | 3,62 | 12,22 | 1,09 | 1,06 |
| Claro | 14,34 | 6,80 | 7,26 | 11,79 | 3,95 | 8,19 | 1,06 | 1,03 |
| Pulso | 17,39 | 9,34 | 11,02 | 12,45 | 5,02 | 13,20 | 1,12 | 1,16 |
| Patio | 13,56 | 7,80 | 6,87 | 10,14 | 4,21 | 6,70 | 1,03 | 1,07 |
| Rumbo | 14,55 | 7,12 | 8,15 | 12,76 | 4,23 | 8,22 | 1,08 | 1,10 |
| Sello | 14,88 | 7,18 | 5,37 | 10,19 | 3,38 | 5,37 | 1,09 | 1,36 |
| Órbita | 15,84 | 5,70 | 7,06 | 5,28 | 3,76 | 8,38 | 1,11 | 1,32 |
| Ascua | 15,65 | 8,41 | 7,00 | 9,43 | 3,66 | 9,79 | 1,03 | 1,06 |
| Pase | 14,63 | 6,45 | 8,79 | 14,39 | 3,44 | 8,03 | 1,11 | 1,12 |

**Lectura.** Los colores base aprueban en los nueve. Los fallos vienen de colores escritos a mano en las pantallas, del rótulo del menú y del parecido entre marca y error.

La columna «Marca / error» solo mide la diferencia de claridad. El tono también cuenta: verde y rojo con la misma claridad se distinguen por el tono, salvo con daltonismo. En Órbita, Ascua y Patio se parecen las dos cosas.

## Uno a uno

### Oliva

Verde y dorado, con menú oscuro. Serio y tranquilo.

- **Lo bueno:** El de aspecto más clásico. Se lee bien.
- **A mejorar:** rótulo «OPERACIÓN» del menú (AP-14); facturas de compra, tarjeta «Total del mes» (AP-02); inicio en ordenador (AP-94); título del Inicio (AP-108); cabecera en ordenador (AP-92).
- **Capturas:** [Inicio 1440](capturas/dashboard_oliva_1440_propietario.png) · [Inicio 820](capturas/dashboard_oliva_820_propietario.png) · [Inicio 390](capturas/dashboard_oliva_390_propietario.png) · [TPV 1440](capturas/venta_oliva_1440_propietario.png) · [TPV 390](capturas/venta_oliva_390_propietario.png) · [Productos 390](capturas/productos_oliva_390_propietario.png) · [Facturas 390](capturas/facturas_oliva_390_propietario.png)

### Claro

Blanco y azul.

- **Lo bueno:** El más limpio de todos y el mejor para mucha luz.
- **A mejorar:** rótulo «OPERACIÓN» del menú (AP-14); facturas de compra, tarjeta «Total del mes» (AP-02); nombre del local en el menú (AP-51); verde fijo en botones elegidos (AP-37); inicio en ordenador (AP-94).
- **Capturas:** [Inicio 1440](capturas/dashboard_claro_1440_propietario.png) · [Inicio 820](capturas/dashboard_claro_820_propietario.png) · [Inicio 390](capturas/dashboard_claro_390_propietario.png) · [TPV 1440](capturas/venta_claro_1440_propietario.png) · [TPV 390](capturas/venta_claro_390_propietario.png) · [Productos 390](capturas/productos_claro_390_propietario.png) · [Facturas 390](capturas/facturas_claro_390_propietario.png)

### Pulso

Oscuro y con más cifras (cinco en el Inicio).

- **Lo bueno:** Buen contraste. Bueno para poca luz.
- **A mejorar:** calendario y reloj de los campos de fecha (AP-17); casillas de Descuentos y cortesías (AP-48); verde fijo en botones elegidos (AP-37); inicio en ordenador (AP-94).
- **Capturas:** [Inicio 1440](capturas/dashboard_pulso_1440_propietario.png) · [Inicio 820](capturas/dashboard_pulso_820_propietario.png) · [Inicio 390](capturas/dashboard_pulso_390_propietario.png) · [TPV 1440](capturas/venta_pulso_1440_propietario.png) · [TPV 390](capturas/venta_pulso_390_propietario.png) · [Productos 390](capturas/productos_pulso_390_propietario.png) · [Facturas 390](capturas/facturas_pulso_390_propietario.png)

### Patio

Crema y marrón.

- **Lo bueno:** Cálido. Es el que menos separa los bloques.
- **A mejorar:** rótulo «OPERACIÓN» del menú (AP-14); facturas de compra, tarjeta «Total del mes» (AP-02); color de marca igual al color de error (AP-38); título del Inicio (AP-108); separación entre tarjeta y fondo (AP-109).
- **Capturas:** [Inicio 1440](capturas/dashboard_patio_1440_propietario.png) · [Inicio 820](capturas/dashboard_patio_820_propietario.png) · [Inicio 390](capturas/dashboard_patio_390_propietario.png) · [TPV 1440](capturas/venta_patio_1440_propietario.png) · [TPV 390](capturas/venta_patio_390_propietario.png) · [Productos 390](capturas/productos_patio_390_propietario.png) · [Facturas 390](capturas/facturas_patio_390_propietario.png)

### Rumbo

Lila, con buscador propio.

- **Lo bueno:** El título del Inicio está bien colocado: a la izquierda.
- **A mejorar:** facturas de compra, tarjeta «Total del mes» (AP-02); verde fijo en botones elegidos (AP-37); separación entre tarjeta y fondo (AP-109); inicio en ordenador (AP-94).
- **Capturas:** [Inicio 1440](capturas/dashboard_rumbo_1440_propietario.png) · [Inicio 820](capturas/dashboard_rumbo_820_propietario.png) · [Inicio 390](capturas/dashboard_rumbo_390_propietario.png) · [TPV 1440](capturas/venta_rumbo_1440_propietario.png) · [TPV 390](capturas/venta_rumbo_390_propietario.png) · [Productos 390](capturas/productos_rumbo_390_propietario.png) · [Facturas 390](capturas/facturas_rumbo_390_propietario.png)

### Sello

Verde botella con títulos de letra clásica.

- **Lo bueno:** Elegante. Muy parecido a Oliva.
- **A mejorar:** rótulo «OPERACIÓN» del menú (AP-14); facturas de compra, tarjeta «Total del mes» (AP-02); inicio en ordenador (AP-94); título del Inicio (AP-108).
- **Capturas:** [Inicio 1440](capturas/dashboard_sello_1440_propietario.png) · [Inicio 820](capturas/dashboard_sello_820_propietario.png) · [Inicio 390](capturas/dashboard_sello_390_propietario.png) · [TPV 1440](capturas/venta_sello_1440_propietario.png) · [TPV 390](capturas/venta_sello_390_propietario.png) · [Productos 390](capturas/productos_sello_390_propietario.png) · [Facturas 390](capturas/facturas_sello_390_propietario.png)

### Órbita

Carbón y coral. Es el que sale si no se elige.

- **Lo bueno:** La cabecera más corta y el menú mejor ordenado.
- **A mejorar:** color de marca igual al color de error (AP-38); subidas y bajadas en Resultados (AP-39); calendario y reloj de los campos de fecha (AP-17); portada decorativa (AP-95); barra de abajo del móvil (AP-44); menú «Más» del móvil (AP-63); «0,00%» en rojo (AP-104).
- **Capturas:** [Inicio 1440](capturas/dashboard_orbita_1440_propietario.png) · [Inicio 820](capturas/dashboard_orbita_820_propietario.png) · [Inicio 390](capturas/dashboard_orbita_390_propietario.png) · [TPV 1440](capturas/venta_orbita_1440_propietario.png) · [TPV 390](capturas/venta_orbita_390_propietario.png) · [Productos 390](capturas/productos_orbita_390_propietario.png) · [Facturas 390](capturas/facturas_orbita_390_propietario.png)

### Ascua

Rojo, naranja y crema.

- **Lo bueno:** Con carácter. Su color de marca es casi el rojo de error.
- **A mejorar:** color de marca igual al color de error (AP-38); rótulo «OPERACIÓN» del menú (AP-14); facturas de compra, tarjeta «Total del mes» (AP-02); verde fijo en botones elegidos (AP-37); portada decorativa (AP-95); separación entre tarjeta y fondo (AP-109).
- **Capturas:** [Inicio 1440](capturas/dashboard_ascua_1440_propietario.png) · [Inicio 820](capturas/dashboard_ascua_820_propietario.png) · [Inicio 390](capturas/dashboard_ascua_390_propietario.png) · [TPV 1440](capturas/venta_ascua_1440_propietario.png) · [TPV 390](capturas/venta_ascua_390_propietario.png) · [Productos 390](capturas/productos_ascua_390_propietario.png) · [Facturas 390](capturas/facturas_ascua_390_propietario.png)

### Pase

Para el servicio: plano de sala y cola.

- **Lo bueno:** La mejor idea de portada. Hoy enseña huecos si no hay datos.
- **A mejorar:** facturas de compra, tarjeta «Total del mes» (AP-02); portada decorativa (AP-95); cabecera en ordenador (AP-92).
- **Capturas:** [Inicio 1440](capturas/dashboard_pase_1440_propietario.png) · [Inicio 820](capturas/dashboard_pase_820_propietario.png) · [Inicio 390](capturas/dashboard_pase_390_propietario.png) · [TPV 1440](capturas/venta_pase_1440_propietario.png) · [TPV 390](capturas/venta_pase_390_propietario.png) · [Productos 390](capturas/productos_pase_390_propietario.png) · [Facturas 390](capturas/facturas_pase_390_propietario.png)

## Las seis paletas

Se midieron con el ajuste automático puesto.

| Paleta | Texto / fondo | Enlace / tarjeta | Texto del botón | Borde / tarjeta | Marca / error |
|---|---|---|---|---|---|
| Bosque | 10,30 | 4,78 | 5,13 | 3,28 | 1,52 |
| Café tostado | 10,85 | 4,56 | 4,73 | 3,23 | 1,88 |
| Azul y ámbar | 13,21 | 7,22 | 6,59 | 3,10 | 1,23 |
| Amatista | 11,35 | 4,53 | 4,68 | 3,33 | 1,97 |
| Granada | 13,47 | 4,77 | 7,56 | 3,13 | 1,78 |
| Ascua | 9,43 | 4,83 | 4,82 | 3,17 | 1,24 |

Las seis se leen. Cinco son oscuras y solo una es clara. Propuesta: añadir dos o tres claras, porque la mayoría de locales trabaja con luz. Es una mejora, no un fallo, y no cuenta como hallazgo.

## Los hallazgos de este documento

| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| AP-02 | Facturas de compra, tarjeta «Total del mes» | Oliva, Claro, Patio, Rumbo, Sello, Ascua, Pase | Todos | Propietario | Base, IVA y Total se escriben en blanco sobre una tarjeta casi blanca. No se ven. | Es la cifra más importante de la pantalla. | Contraste 1,01-1,02:1 en cifras y 2,12-2,16:1 en rótulos. capturas/facturas_claro_390_propietario.png. fuente.js:131639, con `C2.chrome`, `#fff` y `#9CB6A9` escritos a mano. | Crítica | Usar los colores comunes: fondo `--c-surface`, cifras `--c-ink`, rótulos `--c-ink-soft`. | 1 |
| AP-14 | Rótulo «OPERACIÓN» del menú | Oliva, Claro, Patio, Sello, Ascua | 820, 1440 | Todos | El texto se ve flojo: no llega a 4,5:1. | En una barra con poca luz se pierde. | axe `color-contrast`. Medido: Ascua 3,94; Oliva 4,11; Claro 4,32; Sello 4,36; Patio 4,48. 91 medidas por diseño. | Alta | Subir la opacidad del rótulo hasta 4,5:1 o más en los cinco diseños. | 1 |
| AP-17 | Calendario y reloj de los campos de fecha | Órbita, Pulso | Todos | Todos | El icono del calendario es negro sobre fondo negro. | No se ve que se puede abrir el calendario. | capturas/facturas_orbita_1440_propietario.png, capturas/auditoria_orbita_390_propietario.png. No existe `color-scheme` en el CSS, en el JS ni en index.html. | Alta | `color-scheme: dark` en los diseños oscuros y `light` en los claros. También arregla barras de desplazamiento y listas. | 1 |
| AP-22 | Cabecera en el móvil | Todos | 390, 720×450 | Todos | Ocupa 164 px en Claro y 112 px en Órbita. Con zoom al 200 % quedan unos 270 px útiles de 450. | El trabajo empieza a mitad de pantalla. | Medido en 45 pantallas. Con zoom 200 %: cabecera 112 px y barra 65 px. | Alta | Una sola línea de 56 px: empresa, buscar (icono) y perfil. Avisos y Apariencia, dentro del perfil. Esconderla al bajar. | 8 |
| AP-36 | Tablet en vertical | Todos | 820 | Todos | El menú ocupa 264 de 820 px. Se aprietan los títulos y se cortan los filtros. | La tablet es el equipo más normal en sala. | capturas/dashboard_claro_820_propietario.png, capturas/productos_orbita_820_propietario.png, capturas/conteo_orbita_820_propietario.png. | Alta | A 820 px, menú plegado con iconos y nombre debajo (88 px). | 6 |
| AP-37 | Verde fijo en botones elegidos | Todos menos Órbita (en Recetas, también Órbita) | Todos | Todos | «Sala / restaurante», «Todos», «Todas» y «A ingresar en Hacienda» salen en verde #123B2D aunque la empresa sea azul o granate. | La marca de la empresa no llega. Parece un error. | capturas/venta_ascua_390_propietario.png, capturas/fichas_orbita_390_propietario.png. Medido en TPV, Libro de IVA, Productos, Saldo y Recetas. la-apariencia.css:2320-2321 busca el texto «#123B2D», pero el navegador lo guarda como `rgb(18, 59, 45)`. | Alta | Cambiar `C2.chrome` por `var(--c-accent-fill)` y el texto por `var(--c-on-accent)` en fuente.js:124523, 126857, 128245, 128257, 131639, 139631, 121986 y 122028. El menú oscuro fijo fue una decisión (comentario en `C2`) y se respeta: esto solo toca botones y tarjetas del contenido. | 4 |
| AP-38 | Color de marca igual al color de error | Los nueve; peor en Órbita, Ascua y Patio | Todos | Todos | El detalle y el error se parecen mucho: 1,03-1,37:1 entre sí. En Órbita, un buen margen, «Trabajando» y «Dado de entrada» salen en coral, como los errores. | El color deja de avisar. | Órbita #FF8E7D frente a #FFB5A9; Ascua #9C3425 frente a #A31D1D; Patio #963C2E frente a #9C2937. capturas/direccion_orbita_390_propietario.png. | Alta | Cifras normales en color de texto. Verde, bien; ámbar, ojo; rojo, mal. Todo error lleva icono y palabra. | 6 |
| AP-39 | Subidas y bajadas en Resultados | Órbita | Todos | Propietario | «+766,71 € vs. 1–26 nov» sale en coral, el mismo color que «−387,29 €». | Una buena noticia parece mala. | capturas/resultados_orbita_390_propietario.png. | Alta | Verde con «▲» si mejora, rojo con «▼» si empeora. En gastos, al revés. | 1,5 |
| AP-40 | Editor: avisa poco de los colores malos | Todos | 390, 1440 | Propietario | Si el color elegido se confunde con el rojo de error, dice «Todo se lee bien». | La empresa elige un color que luego confunde. | Probado con #C00000 como detalle: ningún aviso. `revisarContraste` (la-apariencia.js:269) mira colores ya corregidos. capturas/editor_orbita_1440_propietario.png. | Alta | Aviso: «Tu color se parece al rojo de los errores. Prueba uno más oscuro o más azul.» Con botón «Usar el parecido». | 5 |
| AP-41 | Editor: tarjetas de estilo | Todos | Todos | Propietario | Los 9 estilos se eligen por nombre y una frase. No hay color ni miniatura. | Hay que probar los 9 para saber cuál gusta. | capturas/editor_orbita_1440_propietario.png. | Alta | Miniatura de 120×72 px con menú, tarjeta y botón reales de cada diseño. | 5 |
| AP-48 | Casillas de Descuentos y cortesías | Órbita, Pulso | Todos | Propietario | Las casillas sin marcar son cuadros blancos de 44 px. Llaman más que las marcadas. | Se lee al revés: parece activo lo que no lo está. | capturas/descuentos_orbita_390_propietario.png. | Media | Casilla de 24 px con zona táctil de 44 px, fondo `--c-surface` y borde `--c-border-control`. | 2 |
| AP-51 | Nombre del local en el menú | Claro | 820, 1440 | Todos | «Local Centro · Cafetería Demo, S.L.» queda debajo del botón «». | Se lee cortado. | capturas/dashboard_claro_1440_propietario.png, capturas/cocina-con-comandas_claro_820_propietario.png. | Media | Reservar 52 px a la derecha y cortar con «…». | 0,5 |
| AP-62 | Menú «Más» del móvil | Todos menos Órbita | 390 | Propietario | Es una lista de unas 35 pantallas en dos columnas, muy larga. | Hay que leer mucho para encontrar algo. | capturas/menu-mas_claro_390_propietario.png. | Media | Buscador arriba, las 4 últimas usadas y los grupos plegados. | 5 |
| AP-63 | Menú «Más» del móvil | Órbita | 390 | Todos | Llegar a Productos pide 3 o 4 toques: Más → Inventario → Productos. | En una tarea repetida cansa. | capturas/menu-mas_orbita_390_propietario.png. | Media | Enseñar arriba las 4 pantallas más usadas de esa persona. | 3 |
| AP-76 | Etiquetas de estado | Todos | Todos | Todos | El fondo de la chapa se hace con `color + "22"`. Con una variable CSS eso no es un color válido y se queda sin fondo. | Unas chapas tienen fondo y otras no. | fuente.js:122417 y fuente.js:134730. `var(--c-red)22` no es CSS válido. | Media | Usar las parejas suaves (`--c-red-soft`, `--c-amber-soft`, `--c-green-soft`). | 2 |
| AP-86 | Colores escritos a mano en pantallas | Todos | Todos | Propietario | Saldo de almacén y Reconciliación usan beige, tinta y verdes propios (#16a34a, #d97706, #dc2626). | No cambian con la empresa ni con el modo oscuro. | 245 colores escritos a mano en la parte del programa de fuente.js. Medidas en saldo y diagnóstico. | Media | Cambiarlos por `--c-green`, `--c-amber`, `--c-red` y `--c-surface`. Una prueba que no deje añadir más. | 10 |
| AP-92 | Cabecera en ordenador | Todos menos Órbita | 1440 | Todos | La marca se repite en el menú y en la cabecera. La cabecera tiene dos filas (unos 120 px). | Se pierde sitio y parece un descuido. | capturas/dashboard_oliva_1440_propietario.png frente a capturas/dashboard_orbita_1440_propietario.png (una fila, 74 px). | Media | Una sola fila como en Órbita, con el local, el buscador, Avisos y perfil. | 5 |
| AP-93 | Gráfica «Pulso de ventas» | Órbita | Todos | Propietario | Siete barras sin hora, sin importe y sin decir qué son. El total es la suma de esas siete ventas. | Parece la venta del día y no lo es. | capturas/dashboard_orbita_1440_propietario.png. `.slice(-7)` en fuente.js:122504-122507. | Media | «Ventas de hoy por horas», con el importe de hoy y la comparación con el mismo día de la semana pasada. | 6 |
| AP-94 | Inicio en ordenador | Oliva, Claro, Pulso, Patio, Rumbo, Sello | 1440 | Propietario | Hay tres o cinco cifras arriba y el resto de la pantalla vacío. | La portada no dice cómo va el día. | capturas/dashboard_claro_1440_propietario.png, capturas/dashboard_rumbo_1440_propietario.png. | Media | Añadir a todos «Ventas de hoy», «Por hacer» y «Caja», con la misma pieza que ya usa «Hoy en el almacén». | 12 |
| AP-95 | Portada decorativa | Órbita, Ascua, Pase | Todos | Todos | «El turno, en movimiento.» con un planeta; en Ascua, un círculo vacío con «—»; en Pase, «Sin estado confirmado». | Ocupa el mejor sitio y no dice nada útil. | capturas/dashboard_orbita_390_propietario.png, capturas/dashboard_ascua_1440_propietario.png, capturas/dashboard_pase_1440_propietario.png. | Media | Titular con datos: «Vas por 1.030,80 €. 3 mesas abiertas.» El adorno, detrás y pequeño. | 8 |
| AP-108 | Título del Inicio | Oliva, Claro, Pulso, Patio, Sello | 820, 1440 | Propietario | El título queda centrado entre el nombre del local y los botones. En Patio, los botones se apilan a la derecha. | Se ve desalineado con el resto. | capturas/dashboard_patio_1440_propietario.png, capturas/dashboard_oliva_1440_propietario.png. | Baja | Título a la izquierda, local debajo y botones a la derecha en una fila. | 2 |
| AP-109 | Separación entre tarjeta y fondo | Patio, Ascua, Rumbo | Todos | Todos | La tarjeta casi no se separa del fondo: 1,04-1,08:1. | Los bloques se funden en pantallas baratas. | Medido con los colores de cada diseño: Patio 1,04; Ascua 1,04; Rumbo 1,08. | Baja | Borde de 1 px con `--c-divider` a 1,5:1 o más en todos. | 1 |
