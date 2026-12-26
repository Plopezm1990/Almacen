# 23 · Entrega 3B · Mensajes y ayudas

Fecha: 26/12/2026. Estado: hecha en la rama `claude/determined-noether-ezmebw`. Falta probarla en QA y publicarla. Cada paso necesita permiso.

Todo se midió en este equipo, con datos inventados («Café Demo»). No se tocó QA ni producción. No hay migraciones: cambian la pantalla (`fuente.js` y su copia legible) y la hoja `la-apariencia.css`.

Hallazgos: AP-34, AP-65, AP-66, AP-67, AP-68, AP-69 y AP-100 ([12 Backlog](12_BACKLOG_PRIORIZADO.md)).

## Resultado frente a lo pedido

El plan pedía: «Lista de palabras prohibidas en pantalla: 0 casos. Un error desconocido sale traducido».

| Lo pedido | Antes | Ahora | Cómo se midió |
|---|---|---|---|
| Palabras prohibidas en pantalla | 12 pantallas con alguna | 0 | Chromium, 45 pantallas, Órbita a 1440 y 390 px y Claro a 1440 px |
| Un error desconocido sale traducido | Salía tal cual: «No se pudo completar la operación. (No hay una sesión sincronizada.)» | «No se ha guardado. Inicia sesión para cambiar esto.» Un error raro dice «Algo ha fallado. No se ha guardado. Vuelve a intentarlo…» | Prueba nueva (T1 a T13) |
| Textos largos al principio de la pantalla | 26 pantallas con párrafos de 3 a 8 líneas (a 390 px) | 18 tienen ahora una frase y «Cómo funciona»; las demás se acortaron o se quitaron | Prueba nueva (H1 a H6) y captura |

La lista de palabras prohibidas que se buscó: «caché», «Kardex», «sincroniz…», «proyección interna», «snapshot», «REVERSO», códigos como «SIN_REEMBOLSO» o «espaciosLocales», «… cargados.», «contexto activo», «respuesta confirmada», «legadas», «No hay una sesión sincronizada» y textos técnicos como «Cannot read», «undefined», «TypeError» o «Failed to fetch».

En las tres pasadas no hubo errores en la consola.

## Qué se arregla

| Hallazgo | Qué se hizo |
|---|---|
| AP-34 Errores | Un solo traductor (`traducirErrorAP3B`). Cada mensaje dice qué ha pasado, si se ha guardado y qué hacer. Ejemplos: «Sin conexión con el servidor. No se ha guardado. Revisa la conexión y vuelve a intentarlo.» y «Tu cargo no puede hacer esto. No se ha guardado. Pídeselo al propietario.». Un mensaje ya escrito para la tienda pasa tal cual. Un error que no se conoce sale como «Algo ha fallado…» y su texto técnico se guarda en «Errores del sistema», no en la pantalla. Lo usan Configuración, los avisos de caja y reembolsos, y 14 pantallas más que antes enseñaban el texto técnico. |
| AP-65 Aviso vacío | Un aviso vacío ya no ocupa sitio ni tiene fondo, en cualquier pantalla (antes solo en Fichar). |
| AP-66 Palabras de la tienda | «Corregir caché» pasa a «Corregir existencias». «Kardex» pasa a «Movimientos». Fuera «sincronizar» de los textos («Usar solo en este equipo», «sin subir al servidor», «inicia sesión»). Fuera «proyección interna» y «snapshot». Cocina sin conexión: «Sin conexión. No llegan comandas nuevas. Avisa en sala.». Producción: «De esta receta sale 1 unidad.». Pedidos: «Pide ya: se acaba antes de que llegue el proveedor». |
| AP-67 «Cómo funciona» | Una pieza nueva (`AyudaAP3B`): una frase corta y el botón «Cómo funciona». Al tocarlo se abre el texto largo. El equipo recuerda que ya se leyó: el punto que marca «sin leer» desaparece. Está en 18 pantallas: Albaranes, Pagos, Mapa del almacén, Recetas, Producción, Mermas, Etiquetas, Diagnóstico, Personal, Registro horario, APPCC, Aceite, Tesorería, Estacionalidad, Auditoría, Notificaciones, Errores del sistema y Libro de IVA. |
| AP-68 Avisos de carga | Fuera «Empleados cargados.» y «Fichajes cargados.». Solo se avisa mientras carga o si falla. Vacío: «Todavía no hay empleados.». |
| AP-69 Códigos internos | Libro de IVA: «Las devoluciones sin reembolso quedan pendientes de revisar con tu gestoría.» y «Cada venta cuenta en su fecha, con el IVA de ese día.». En Diagnóstico, los datos se nombran con palabras («locales», no «espaciosLocales»). |
| AP-100 Por local o por empresa | «Panel general, Resultados y Libro de IVA se ven por local. El resto, por empresa.». Y se quita la frase de Panel de dirección «Cómo va el negocio, sin entrar en diez pantallas…», que no decía nada. |

Otros textos del documento 06 que también cambian: «Solo el propietario puede cambiar esto.», «¿Entras con PIN? Pide que abran el programa en este equipo.», «No sabemos qué caja es este equipo. Elígela en Configuración.» y «Faltan datos de coste de algunos empleados. Complétalos en Personal.».

## Cambios que se ven

- **Albaranes en el móvil (Órbita):** captura `capturas/ap3b-albaranes_orbita_390_propietario.png`. Antes, seis líneas de explicación. Ahora, «Copia el albarán tal y como viene en el papel.» y «Cómo funciona».
- **Diagnóstico en el ordenador (Claro):** captura `capturas/ap3b-diagnostico_claro_1440_propietario.png`. El botón dice «Corregir existencias».

## Archivos

- `fuente.js` y `source-recovery/fuente-recuperado.js`: los mismos cambios en las dos.
  - Piezas nuevas: `REGLAS_ERROR_AP3B`, `pareceTextoTiendaAP3B`, `traducirErrorAP3B` y `AyudaAP3B`.
  - Cambian `configMensajeError`, `mensajeErrorPM08`, `mensajeErrorReembolsoB08`, `EstadoCargaDatosPM12`, `NOMBRES_COLECCION_AVISO_F101` y los textos de unas 30 pantallas.
- `la-apariencia.css`: regla para el aviso vacío (AP-65).
- `index.html`: pide `fuente.js?v=ap3b-20261226` y `la-apariencia.css?v=ap3b-20261226`.
- `.github/scripts/validar-manifiesto-ci.mjs` y `tests/ci/manifiesto_clasificacion.json`:
  - 609 archivos en el inventario;
  - 588 pruebas activas;
  - 488 pruebas activas de Node;
  - 15 utilidades.

## Pruebas

- Prueba nueva: `tests/rediseno/ap3b-mensajes-ayudas-contract.mjs`. Se escribió primero y falló (27 fallos).
  - T: traductor de errores. Comprueba también que el texto técnico se manda a «Errores del sistema».
  - M: avisos de carga.
  - H: «Cómo funciona» (se abre, dice si está abierto y recuerda que se leyó).
  - X: textos del documento 06.
  - C: aviso vacío.
  - Ahora pasa entera.
- Pruebas antiguas actualizadas: 10 esperaban el texto viejo («Kardex —», «Coste de personal incompleto», «proyección interna», el error con paréntesis…). Se cambió lo que esperan, no el programa, porque el cambio de texto es justo lo que pide esta entrega. Una prueba de Recetas monta ahora también la pieza «Cómo funciona».
- Se actualizaron las pruebas que vigilan la versión de `fuente.js` y de `la-apariencia.css`.
- Batería: las 554 pruebas activas de Node y PGlite, en verde.

## Lo que no cubre

- Los textos ya guardados en la base de datos no cambian (por ejemplo, el motivo de una corrección antigua que dice «la caché decía…»). Lo nuevo se guarda con el texto nuevo.
- Quedan pantallas con sus propios mensajes de error bien escritos (Recetas, Lotes, Mermas, Aceite…). No se tocan: ya dicen qué pasó y qué hacer.
- «Ves los últimos registros. Cargar todos» en Auditoría va en la entrega 3D (AP-103).
- Hay que mirarlo en QA-A2 con datos de verdad, sobre todo un error real sin conexión y la pantalla «Errores del sistema».

## Horas

Previstas: 21. Hechas: unas 20, con las pruebas. Queda 1 para la prueba en QA-A2.

## Cómo se vuelve atrás

Se deshace el cambio de esta entrega y se publica la versión anterior. No hay migraciones ni datos que tocar. Lo que el equipo recuerda de «Cómo funciona» se guarda en el navegador (`la-ayuda-leida:…`) y no molesta si se vuelve atrás.

## Siguiente paso

1. Entrega 3C: botones y filtros.
2. Probar en QA-A2 (con permiso), junto con lo que falta de la 1A a la 3A y el cargo «Cocina».
3. Publicar (con permiso).
