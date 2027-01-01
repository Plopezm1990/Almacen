# 06 · Textos y glosario

Reglas para escribir en el programa:

- Frases cortas. Una idea por frase.
- Botones con verbo: «Abrir caja», no «OK».
- Palabras de un bar, no de un ordenador.
- Un nombre por cosa, siempre el mismo.
- Un error dice tres cosas: qué pasó, si se guardó algo y qué hacer.

## Un nombre por pantalla

Cada pantalla tiene hoy hasta cuatro nombres, según se mire el menú, el título, el buscador o la barra. Ver AP-31.

| Hoy se lee | Nombre propuesto |
|---|---|
| TPV · Punto de venta · Sala | **TPV** |
| Cocina · Cocina y comandas | **Cocina** |
| Caja · Arqueo de caja | **Caja** |
| Recepción · Recepción de mercancía | **Recepción** |
| Facturas · Facturas de compra | **Facturas de compra** |
| Devoluciones · Devoluciones de clientes | **Devoluciones** (hay de clientes y a proveedores) |
| Control sanitario · Control sanitario APPCC · Control sanitario (APPCC) | **Control sanitario (APPCC)** |
| Aceite de freidoras · Freidoras y aceite | **Aceite de freidoras** |
| Buscar · Búsqueda global · Buscar en todo el programa · Buscar en la suite | **Buscar** |
| Resultados · Resultados por periodo | **Resultados** |
| Locales · Locales de la empresa · Empresas y locales | **Empresas y locales** |
| Respaldos · Respaldos y puntos guardados | **Copias de seguridad** |
| Configuración · Configuración del local | **Configuración** |
| Resumen de almacén · Hoy en el almacén | **Hoy en el almacén** |

El glosario ya aprobado (Coste, Recetas y costes, Pedidos a proveedor, Traspasos y Etiquetas) no cambia.

## Palabras que hay que cambiar

| Hoy | Propuesta | Dónde |
|---|---|---|
| Cannot read properties of null (reading 'from') | Estás trabajando solo en este equipo. Para abrir una caja, inicia sesión. | Caja, TPV |
| No se pudo completar la operación. (No hay una sesión sincronizada.) | No se ha guardado. Inicia sesión para cambiar esto. | Configuración |
| La cocina enruta comandas por estación mediante el servidor. No mueve stock, no cobra ni emite fiscalidad. | (quitar) | Cocina |
| ⚠ Cocina necesita conexión con el servidor; no se ha registrado ningún cambio local. | Sin conexión. No llegan comandas nuevas. Avisa en sala. | Cocina |
| Hay comandas sin ruta de preparación. Configura el producto y la estación activa arriba… | Hay platos sin estación. Avisa al encargado. | Cocina |
| Pedido 000000000030 · 2026-12-26T11:51:52.933Z | Mesa 4 · hace 6 min | Cocina |
| PEDIDO · PENDIENTE · ALTA | Nueva | Cocina |
| Todas las cajas activas tienen una sesión en curso. | La caja ya está abierta. Puedes vender. | Caja, TPV |
| La sesión es la caja operativa del turno. El arqueo que aparece debajo es el cierre y contado diario; son pasos distintos. | Cuenta el dinero que hay en el cajón y escríbelo. | Caja |
| El cierre de la sesión de caja del turno… se hace en Cocina y comandas, en la gestión avanzada. | (quitar al mover el cierre a Caja) | Caja |
| No se pudo consultar el terminal de este navegador. | No sabemos qué caja es este equipo. Elígela en Configuración. | TPV |
| El producto no está disponible todavía en el catálogo TPV del servidor. | Este producto aún no se puede vender. Prueba en un minuto. | TPV |
| Borrador local activo · 2 línea(s) · se conserva 24 h… | Tienes un pedido sin terminar. Seguir · Vaciar | TPV |
| F2 · Escanea un código de barras o busca por nombre… | Busca o escanea | TPV en móvil |
| Corregir caché | Corregir existencias | Reconciliación |
| Si no coinciden, algo desincronizó la caché… | Si no coinciden, pulsa «Corregir existencias». | Reconciliación |
| Kardex | Movimientos | Productos |
| Punto de pedido: se te va a agotar antes de que llegue | Pide ya: se acaba antes de que llegue el proveedor | Pedidos |
| La receta rinde 1 unidad(es) de base. | De esta receta sale 1 unidad. | Producción |
| Empleados cargados. · Fichajes cargados. | (quitar) | Personal, Registro horario |
| No hay empleados en el contexto activo (respuesta confirmada). | Todavía no hay empleados. | Personal |
| Coste de personal incompleto: hay fichas legadas o datos de coste/fechas insuficientes. | Faltan datos de coste de algunos empleados. Completar | Resultados |
| La vista local es limitada; carga el registro del servidor por paginas. | Ves los últimos registros. Cargar todos | Auditoría |
| … SIN_REEMBOLSO queda pendiente de criterio/documentación fiscal. | Las devoluciones sin reembolso quedan pendientes de revisar con tu gestoría. | Libro de IVA |
| Ventas y REVERSO usan su snapshot histórico… | Cada venta cuenta en su fecha, con el IVA de ese día. | Libro de IVA |
| espaciosLocales | Locales | Aviso de guardado |
| Cómo va el negocio, sin entrar en diez pantallas distintas — reutiliza los mismos números… | (quitar) | Panel de dirección |
| La separación por local ya está activa en… | Panel general, Resultados y Libro de IVA se ven por local. El resto, por empresa. | Empresas y locales |
| Estas reglas se aplican al servidor y requieren una sesión autenticada de Propietario. | Solo el propietario puede cambiar esto. | Descuentos |
| 77 unidad vendidas | 77 unidades vendidas | Reportes |
| El acceso de empleados con PIN se abre dentro de la aplicación… | ¿Entras con PIN? Pide que abran el programa en este equipo. | Entrada |
| Trabajar solo en este equipo, sin sincronizar | Otras opciones → Usar solo en este equipo | Entrada |

## Cómo escribir números y fechas

| Dato | Hoy | Desde ahora |
|---|---|---|
| Dinero | €2,50 | 2,50 € |
| Dinero negativo | €-289,84 | −289,84 € |
| Miles | €1066,53 | 1.066,53 € |
| Porcentaje | 0,00% | 0 % |
| Fecha en listas | 2026-12-26 | 26 dic 2026 |
| Fecha en papeles | 2026-12-26 | 26/12/2026 |
| Semana | 2026-12-21 a 2026-12-27 | 21-27 dic |
| Plural | 1 producto(s) | 1 producto |

## Los hallazgos de este documento

| Id | Pantalla o pieza | Diseño | Ancho | Cargo | Qué pasa | Por qué importa | Prueba | Gravedad | Propuesta | Esfuerzo (h) |
|---|---|---|---|---|---|---|---|---|---|---|
| AP-05 | Cocina y comandas | Todos | Todos | Cocina, Camarero/a | La comanda enseña «Pedido 000000000030 · 2026-12-26T11:51:52.933Z», sin mesa y sin minutos de espera. | La cocina necesita saber qué, para qué mesa y desde cuándo. | capturas/cocina-con-comandas_orbita_1440_propietario.png. fuente.js:140690-140730. | Crítica | Cabecera: «Mesa 4 · hace 6 min». Ámbar a los 10 min y rojo a los 15, configurables. El código, en el detalle. | 12 |
| AP-12 | Caja y TPV en modo local | Todos | Todos | Propietario, Cajero/a | Se lee «Cannot read properties of null (reading 'from')». | Es un mensaje de programador, en inglés, en la pantalla de caja. | capturas/caja_orbita_390_propietario.png, capturas/venta_oliva_1440_propietario.png. Visto en las dos pantallas y los 9 diseños. | Alta | No pedir cajas al servidor en modo local. Texto: «Estás trabajando solo en este equipo. Para abrir una caja, inicia sesión.» | 2 |
| AP-24 | Elegir caja | Todos | Todos | Cajero/a | Dice «Selecciona una caja» y debajo «Todas las cajas activas tienen una sesión en curso.» con color de error. | Parece un fallo, pero todo está bien. | capturas/caja-con-sesion_orbita_1440_propietario.png. fuente.js:133082. | Alta | Si solo hay una caja, elegirla sola. Texto en color neutro: «La caja ya está abierta. Puedes vender.» | 2 |
| AP-27 | Textos y estados de Cocina | Todos | Todos | Cocina | «La cocina enruta comandas por estación mediante el servidor. No mueve stock, no cobra ni emite fiscalidad.» Y «PEDIDO», «PENDIENTE», «ALTA» en mayúsculas. | Son palabras del sistema, no de una cocina. | capturas/cocina_orbita_390_propietario.png, capturas/cocina-con-comandas_orbita_390_propietario.png. | Alta | Quitar la frase. Estados: «Nueva», «En marcha», «Lista». «ALTA» no se enseña; una anulación dice «ANULADO». | 2 |
| AP-31 | Nombres de las pantallas | Todos | Todos | Todos | La misma pantalla tiene varios nombres: «TPV», «Punto de venta» y «Sala»; «Cocina» y «Cocina y comandas»; «Facturas» y «Facturas de compra»; «Locales» y «Empresas y locales». | Cuesta encontrar y cuesta explicar por teléfono. | fuente.js:109195-109241 frente a `AREAS_ORBITA` en fuente.js:121451-121462. Hay 14 casos en el documento 06. | Alta | Un nombre por pantalla, en una sola lista que usan el menú, el título, el buscador y la barra. Tabla en el documento 06. | 6 |
| AP-32 | Importes | Todos | Todos | Todos | Conviven «€2,50», «2,50 €», «€-289,84» y «€1066,53» sin punto de miles. | En España se escribe «2,50 €». El signo tras el € se lee mal. | «€» delante en 19 pantallas; detrás en Resultados, Reportes y Hoy en el almacén. capturas/direccion_orbita_390_propietario.png, capturas/tesoreria_orbita_390_propietario.png. | Alta | Una sola función con `Intl.NumberFormat("es-ES")`: «−289,84 €», «1.066,53 €». | 5 |
| AP-33 | Fechas | Todos | Todos | Todos | Salen como «2026-12-26» en Encargos, Turnos, Pedidos, Albaranes, Mermas, Devoluciones, Libro de IVA y el ticket. | Es formato de ordenador. | 10 pantallas de 45 más el ticket. capturas/turnos_orbita_390_propietario.png, capturas/pedidos_orbita_390_propietario.png. | Alta | «26 dic 2026» en listas, «Lunes 21» en turnos y «26/12/2026» en tickets y papeles. | 4 |
| AP-34 | Errores inesperados que llegan a la pantalla | Todos | Todos | Todos | Los fallos se enseñan tal como llegan. También aparece «No se pudo completar la operación. (No hay una sesión sincronizada.)». | Quien trabaja no sabe qué hacer. | capturas/configuracion_orbita_390_propietario.png y capturas/caja_orbita_390_propietario.png. | Alta | Un traductor único de errores: qué pasó, si se guardó algo y qué hacer. El detalle técnico, solo en «Errores del sistema». | 8 |
| AP-42 | «Trabajar solo en este equipo, sin sincronizar» | — | Todos | Todos | Está justo debajo de «Entrar», muy visible. | Un empleado puede entrar ahí por error y trabajar sin guardar en la nube. | capturas/entrada_base_390_sin-cuenta.png. | Alta | Moverlo a «Otras opciones» y pedir confirmación: «Lo que hagas no llegará a los demás equipos.» | 2 |
| AP-43 | Etiquetas: alérgenos | Todos | Papel A4 | Propietario | La pantalla promete alérgenos. Si el producto no los tiene revisados, la etiqueta no dice nada. | Quien compra puede entender que no lleva. | capturas/impresion-etiquetas_claro_a4_propietario.png; texto «Cada uno saca su nombre, precio y alérgenos». | Alta | Antes de imprimir: «3 productos no tienen los alérgenos revisados. Revisar». En la etiqueta: «Pregunte por los alérgenos». | 4 |
| AP-52 | Aviso «Borrador local activo» | Todos | Todos | Camarero/a, Cajero/a | Sale siempre con el carrito lleno: «2 línea(s) · se conserva 24 h desde la última modificación · caduca 27/12/2026, 13:06:46». | Ocupa sitio y mete ruido en cada venta. | capturas/tpv-con-producto_orbita_1440_propietario.png. | Media | Enseñarlo solo al volver con un pedido a medias: «Tienes un pedido sin terminar. Seguir · Vaciar». | 2 |
| AP-53 | Aviso «Hay comandas sin ruta de preparación…» | Todos | Todos | Cocina | Enseña a quien cocina un problema que solo arregla el encargado. | Asusta y no se puede resolver ahí. | capturas/cocina-con-comandas_orbita_390_propietario.png. | Media | Para cocina: «Avisa al encargado: hay platos sin estación.» Para encargado: botón «Elegir estación». | 2 |
| AP-55 | Abrir caja | Todos | Todos | Cajero/a | Cuatro líneas explican la diferencia entre «sesión» y «arqueo» antes del primer campo. | Se lee con prisa y no se entiende. | capturas/caja_orbita_390_propietario.png. | Media | Título «Abrir caja». Ayuda: «Cuenta el dinero que hay en el cajón y escríbelo.» Botón «Abrir caja». | 2 |
| AP-56 | Cargo de cocina | Todos | Todos | Cocina | No existe un cargo «Cocina». El más parecido es «Churrero/a», que ya está retirado. | Una cocina nueva no tiene un cargo con su nombre. | fuente.js:101407 y `ROLES_RETIRADOS` en fuente.js:101423. | Media | Cargo «Cocina»: Inicio, Cocina, Producción, Recepción, Conteo, Mermas y Fichar. | 4 |
| AP-61 | Producción | Todos | 390 | Cocina, Churrero/a | Si la receta no tiene producto de venta, el aviso manda a otra pantalla que Cocina no puede abrir. | La persona se queda parada. | capturas/produccion_orbita_390_churrero.png. Pantallas del cargo: fuente.js:101407. | Media | Texto por cargo. Cocina: «Esta receta no está lista. Avisa al encargado.» Encargado: botón «Crear producto de venta». | 2 |
| AP-64 | Plurales con paréntesis | Todos | Todos | Todos | «1 producto(s)», «1 pedido(s) registrados», «unidad(es)», «77 unidad vendidas». | Suena a programa sin acabar. | 13 pantallas de 45 con «(s)» o «(es)». | Media | Una función de plural: «1 producto», «2 productos». | 3 |
| AP-66 | Palabras técnicas | Todos | Todos | Todos | «caché», «Corregir caché», «Kardex», «enruta», «sincronización», «fichas legadas», «proyección interna», «registro del servidor por paginas». | Quien lleva un bar no las usa. | capturas/diagnostico_orbita_390_propietario.png, capturas/auditoria_orbita_390_propietario.png, capturas/resultados_orbita_390_propietario.png. | Media | «Corregir caché» → «Corregir existencias». El resto, en la tabla del documento 06. | 4 |
| AP-67 | Texto fijo de ayuda | Todos | 390 | Todos | Al menos 15 pantallas empiezan con un párrafo de 3 a 8 líneas que no se puede cerrar. | La primera vez ayuda. A partir de la segunda, estorba. | capturas/diagnostico_orbita_390_propietario.png (8 líneas), capturas/albaranes_orbita_390_propietario.png (7), capturas/pagos_orbita_390_propietario.png (8). | Media | Una frase corta y «Cómo funciona», que se abre al tocar. Recordar que ya se leyó. | 6 |
| AP-68 | «Empleados cargados.» y «Fichajes cargados.» | Órbita, Pulso | Todos | Todos | Son avisos fijos con fondo rojizo que dicen que todo va bien. | Parece un error y no aporta nada. | capturas/personal_orbita_390_propietario.png, capturas/fichaje_orbita_390_propietario.png. | Media | Quitarlos. Solo avisar mientras carga o si falla. | 1 |
| AP-69 | Códigos internos a la vista | Todos | Todos | Propietario | En Libro de IVA se lee «SIN_REEMBOLSO». En otros avisos aparece «espaciosLocales». | Es un código del programa. | Búsqueda de códigos en el texto de 45 pantallas: 1 caso en Libro de IVA. «espaciosLocales» sale en un aviso de guardado. fuente.js guarda la frase del Libro de IVA tal cual. | Media | «Las devoluciones sin reembolso quedan pendientes de revisar con tu gestoría.» «Locales». | 1 |
| AP-81 | Pantalla de entrada | — | Todos | Todos | No hay botón para ver la contraseña. En el móvil no sale ninguna marca. El texto del PIN es técnico: «el servidor exige una sesión iniciada para comprobarlo». | Es la primera impresión y se escribe con prisa. | capturas/entrada_base_390_sin-cuenta.png, capturas/entrada_base_1440_sin-cuenta.png. | Media | Botón «Ver» de 44 px. Marca pequeña arriba. Texto: «¿Entras con PIN? Pide que abran el programa en este equipo.» | 3 |
| AP-83 | Textos internos del ticket | — | Papel 80 mm | Cajero/a | Salen «TICKET / RECIBO INTERNO», «ID operación: …» y «Documento interno del TPV · pendiente de numeración fiscal». | El cliente lee cosas que no son para él. | capturas/ticket-reimpreso-primera-fila_claro_80mm_propietario.png. | Media | Con VERI*FACTU activo: «Factura simplificada» y su número. Mientras tanto, una línea: «Recibo sin validez fiscal». Revisar con el gestor. | 2 |
| AP-97 | Atajos «F2» y «F9» | Todos | 390, 820 | Todos | Se enseñan atajos de teclado en móviles y tablets. | No hay teclas F. Roban sitio al texto del buscador, que sale cortado. | capturas/venta_orbita_390_propietario.png («F2 · Escanea un código de barras o busca por no…»). | Baja | Enseñarlos solo con ratón (`pointer: fine`). Texto móvil: «Busca o escanea». | 1 |
| AP-100 | Texto de Empresas y locales | Todos | Todos | Propietario | «La separación por local ya está activa en… El resto de módulos mantiene de momento la vista conjunta». | Cuenta el estado del desarrollo, no ayuda. | capturas/locales_orbita_390_propietario.png. | Baja | «Panel general, Resultados y Libro de IVA se ven por local. El resto, por empresa.» | 0,5 |
| AP-103 | Orden de Auditoría y Respaldos | Todos | Todos | Propietario | En Auditoría, un aviso y un botón salen antes del título. | Se ve descolocado. | capturas/auditoria_orbita_390_propietario.png. | Baja | Título primero. Aviso: «Ves los últimos registros. Cargar todos». | 1 |
| AP-105 | PDF de la hoja de conteo | — | Papel A4 | Encargado | Pone «Empresa completa» donde la pantalla dice «Todo el local», y la fecha como 2026-12-26. | Dos nombres para lo mismo. | fuente.js:101317 y siguientes, frente al texto de pantalla (zona de fuente.js:125814). Leído en el código; el PDF no se generó. | Baja | «Todo el local» y «26/12/2026». | 0,5 |
