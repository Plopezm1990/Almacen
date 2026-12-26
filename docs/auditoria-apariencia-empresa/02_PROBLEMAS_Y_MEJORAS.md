# Problemas y mejoras

**Cómo leerlo.** «Medido» es algo que he visto o medido en el programa abierto. «Solo en código» no se ha podido probar. Las horas son el tamaño del trabajo para una persona experta, con sus pruebas; son una estimación. Los números de línea son del 26-12-2026.

Las capturas se hicieron con datos inventados y no se publican en el repositorio.

| Importancia | Fichas |
|---|---|
| Crítica | A01–A03 |
| Alta | A04–A17 |
| Media | A18–A28 |
| Baja | A29–A33 |

---

## Crítica

### A01 · El diseño y los colores no llegan al programa
- **Qué pasa:** al guardar un diseño distinto de Órbita, una paleta o colores propios, solo cambia el menú lateral. Fondo, tarjetas, botones y enlaces quedan en los de Oliva.
- **Dónde:** todas las pantallas. `fuente.js:109230-109277` vuelve a poner los colores de Oliva en el contenedor principal (`fuente.js:109196`) y ganan a los elegidos. Órbita sin paleta se salva por una excepción en `la-apariencia.css:2508`.
- **A quién afecta:** a cualquier empresa que cambie algo.
- **Prueba (medido):** con fondo amarillo `#FFF200` y botón rosa `#FF00AA`, la página tiene esos valores, pero el contenido sigue con fondo `#F7F2E8` y botón `#123B2D`. Igual en 6 de 6 combinaciones con paleta o colores propios y en los 3 diseños probados por separado (Pulso, Ascua, Claro), también después de recargar.
- **Intento de desmentirlo:** recargué, cambié el orden y medí cada nivel de la página. Siempre igual.
- **Solución:** cuando haya apariencia de empresa, el contenedor debe heredar los colores de la página y no volver a declararlos. Simulado en el navegador: el color llegó a 18 de 18 pantallas.
- **Horas:** 4. Debe salir junto con A02 y A04.
- **Arreglado cuando:** con esos colores llamativos, el fondo y el botón medidos dentro de Inicio, TPV, Cocina, Caja y Productos son los elegidos (o su versión corregida).

### A02 · Se pueden guardar colores que no dejan leer nada, ni la ventana para arreglarlo
- **Qué pasa:** con texto casi igual que el fondo, el programa avisa y lo guarda. La ventana usa esos mismos colores y se queda casi en blanco. Con el botón igual que el fondo ni siquiera avisa.
- **Dónde:** `la-apariencia.js:139` (solo corrige enlaces y bordes), `la-apariencia.js:160` (avisa y no impide), `la-apariencia.js:436`; estilos de la ventana en `la-apariencia-editor.js:20-75`.
- **A quién afecta:** al propietario que prueba colores y a todo su equipo.
- **Prueba (medido):** texto `#FAFAFA` sobre `#FFFFFF`: contraste 1,04:1, guardado aceptado. Botón `#FFFFFF` sobre `#FFFFFF`: contraste 1:1, cero avisos, guardado aceptado. En 6 de 6 combinaciones malas se guardó.
- **Solución:** 1) la ventana usa colores fijos propios: fondo `#F4F5F7`, tarjeta `#FFFFFF`, texto `#1C2126`, botón `#1F4E8C`. 2) El propietario elige un solo color; el programa pone el texto, y oscurece o aclara el color lo justo: botón 3:1 con el fondo, su texto y los enlaces 4,5:1. 3) Los colores ya guardados pasan por la misma corrección al leerse. Texto: «Hemos oscurecido un poco tu color para que los botones se distingan bien. Tu logo no cambia.»
- **Horas:** 8.
- **Arreglado cuando:** una prueba recorre 4.096 colores en cada estilo y ninguno baja de esos mínimos. La maqueta ya lo cumple en sus 16.384 combinaciones.

### A03 · El diseño Rumbo deja Inicio vacío
- **Qué pasa:** al elegir Rumbo, Inicio no muestra nada.
- **Dónde:** `fuente.js:122355` no tiene portada para Rumbo y no hay otra de reserva.
- **A quién afecta:** a toda la empresa que elija Rumbo.
- **Prueba (medido):** 0 letras en la zona principal a 390 y a 1440 px, también tras recargar. Los otros ocho tienen contenido.
- **Solución:** todo diseño sin portada usa la de Claro. Después, retirar Rumbo (A18).
- **Horas:** 1.
- **Arreglado cuando:** los 9 identificadores, y uno inventado, muestran portada con contenido.

---

## Alta

### A04 · Los avisos y otros colores de las paletas no contrastan
- **Qué pasa:** al elegir paleta, los colores de error, aviso y correcto siguen siendo los del diseño. Un diseño claro con paleta oscura deja rojo oscuro sobre oscuro. **Hoy no se ve porque el color no llega (A01); aparecerá al arreglarlo.**
- **Dónde:** `la-apariencia.js:239` (no cambia esos colores) y `la-apariencia.css:2125-2260` (faltan los verdes en casi todos los diseños).
- **A quién afecta:** a todos, y más a quien ve mal o no distingue rojo y verde.
- **Prueba (medido, 9 diseños × 7 opciones = 63):** error sobre tarjeta por debajo de 4,5:1 en 37 de 63 (peor 1,38); aviso, 37 de 63 (peor 1,18); texto suave, 36 de 63 (peor 3,72); botón frente a tarjeta por debajo de 3:1 en 27 de 63 (peor 1,61); sin verde propio en 49 de 63.
- **Solución:** dos juegos fijos. Sobre claro: error `#A32620` en `#FCE9E7`, aviso `#7A4B00` en `#FFF3DC`, correcto `#17663A` en `#E5F4EB`. Sobre oscuro: `#FFB5A9` en `#472420`, `#FFCE89` en `#42321A`, `#8FE0B0` en `#1E3A2B`. Siempre con icono y palabra. El texto suave se calcula hasta 4,5:1.
- **Horas:** 5.
- **Arreglado cuando:** las 63 combinaciones pasan todos los mínimos.

### A05 · La ventana marca Oliva cuando se está usando Órbita
- **Qué pasa:** si la empresa nunca eligió, se ve Órbita pero la ventana marca Oliva. Pulsar «Aplicar a la empresa» sin tocar nada cambia todo.
- **Dónde:** `la-apariencia-editor.js:392`.
- **A quién afecta:** a todo propietario que entra por primera vez.
- **Prueba (medido):** estado real `orbita`, opción marcada «Oliva».
- **Solución:** empezar con lo que se está viendo, y dejar «Usar en toda la empresa» apagado mientras no haya cambios.
- **Horas:** 1.
- **Arreglado cuando:** en una empresa nueva, la opción marcada es la que se ve y el botón está apagado.

### A06 · «Colores originales» no devuelve los originales
- **Qué pasa:** después de usar una paleta, «Colores originales» sigue mostrando los de esa paleta.
- **Dónde:** `la-apariencia.js:630` lee los colores que hay puestos en ese momento, no los del diseño.
- **A quién afecta:** a quien quiere arrepentirse.
- **Prueba (medido):** con Granada puesta, al elegir Claro y «Colores originales» salen `#1A0F2E` y `#3B1B4F`; los de Claro son `#F6F8FC` y `#FFFFFF`.
- **Solución:** guardar los colores de cada estilo en una lista fija y leerlos de ahí.
- **Horas:** 2.
- **Arreglado cuando:** el resultado es el mismo antes y después de probar cualquier paleta.

### A07 · La vista previa no enseña el programa y además se equivoca de color
- **Qué pasa:** es un dibujo con dos tarjetas, sin menú, sin avisos y con el título «L&A Suite - Panel». Su botón sale negro cuando es verde.
- **Dónde:** `la-apariencia-editor.js:232-260`; el negro viene de `la-apariencia.css:2314`, que cambia por su cuenta cualquier `#123B2D`.
- **A quién afecta:** a quien decide mirando la vista previa.
- **Prueba (medido):** botón elegido `#123B2D`; botón pintado `#15171B`.
- **Solución:** vista previa con tres pantallas (Inicio, Caja, Ticket), el nombre y el logo del negocio, y los mismos cálculos que el programa. Quitar esa regla de la vista previa.
- **Horas:** 8.
- **Arreglado cuando:** los colores medidos en la vista previa y en el programa después de guardar son iguales.

### A08 · Cuesta encontrar la opción
- **Qué pasa:** no está en el menú. El buscador no la conoce. En la apariencia de fábrica, el botón es solo un dibujo de paleta.
- **Dónde:** `la-orbita-shell.js:776`, `fuente.js:122021` y la lista de pantallas del buscador.
- **A quién afecta:** a quien entra por primera vez.
- **Prueba (medido):** buscar «apariencia», «colores», «logo» e «imagen» responde «No hay pantallas que coincidan».
- **Solución:** añadir «Apariencia de la empresa» en Organización y al buscador, con las palabras apariencia, colores, logo, imagen, tema, diseño y marca. Mantener el botón, con su texto, en ordenador y tableta.
- **Horas:** 3.
- **Arreglado cuando:** esas siete palabras llevan a la ventana a 390 y 1440 px.

### A09 · Con el teclado, cada elección te devuelve al principio
- **Qué pasa:** al elegir una opción, la ventana se vuelve a dibujar y se pierde el sitio. El selector de color desaparece de la página al mover el color.
- **Dónde:** `la-apariencia-editor.js:173` y la función que redibuja la ventana.
- **A quién afecta:** a quien usa teclado o lector de pantalla, y a quien arrastra en el selector de color.
- **Prueba (medido):** tras pulsar Intro en «Pulso», el foco está en la página y el siguiente tabulador va a «Oliva». Al cambiar el color, el selector ya no está en la página. No probé a arrastrar con el selector del sistema.
- **Solución:** dibujar los controles una vez y cambiar solo colores y marcas, como hace la maqueta.
- **Horas:** 4, dentro de la ventana nueva.
- **Arreglado cuando:** tras elegir con el teclado, el foco sigue en esa opción.

### A10 · Se pierde lo elegido sin avisar
- **Qué pasa:** cerrar, pulsar fuera o pulsar Escape borra los cambios sin preguntar. Si otra persona guardó antes, hay que cerrar y empezar de cero.
- **Dónde:** `la-apariencia-editor.js:483` y `:435`.
- **A quién afecta:** a quien está a mitad de elegir.
- **Prueba (medido):** cambié el botón a rojo, pulsé fuera y al volver a abrir no estaba. Con servidor simulado, el choque pide «Vuelve a cargar».
- **Solución:** preguntar «Tienes cambios sin guardar» con «Seguir aquí» y «Salir sin guardar». Pulsar fuera no cierra. En el choque: «Ana cambió la apariencia hace un momento. Tus cambios siguen aquí. ¿Quieres poner los tuyos?» y el botón «Usar los míos».
- **Horas:** 3.
- **Arreglado cuando:** ninguna de las tres salidas pierde cambios sin preguntar y el choque se resuelve sin volver a elegir.

### A11 · Se pide demasiado: seis colores a mano y paletas sin muestra
- **Qué pasa:** el propietario ve 38 controles, seis colores con nombre poco claro y paletas que son solo un nombre, sin enseñar el color.
- **Dónde:** `la-apariencia-editor.js:100-225`.
- **A quién afecta:** a quien no sabe de diseño, que es el caso normal.
- **Prueba:** 38 controles y 6 paletas sin muestra (medido). Que sea demasiado es opinión experta.
- **Solución:** tres pasos: logo, estilo y un color. El resto lo calcula el programa. Ver `03_PROPUESTA.html`.
- **Horas:** 12.
- **Arreglado cuando:** 4 de 5 propietarios lo terminan en menos de 5 minutos sin ayuda.

### A12 · El logo del negocio no aparece donde importa y se sube en otro sitio
- **Qué pasa:** el menú y la cabecera llevan siempre el logo de L&A Suite. El ticket lleva el nombre, pero no el logo. Para subirlo hay que ir a Locales de la empresa → Ficha de empresa.
- **Dónde:** menú `fuente.js:121871` y `:121896`; ticket `fuente.js:135953`; subida `fuente.js:127415`.
- **A quién afecta:** al propietario, al equipo y a sus clientes.
- **Prueba:** con logo puesto, en Inicio la única imagen es la de L&A Suite (medido). El ticket, solo en código. El logo sí sale en el PDF de inventario, Reportes, Resultados y la carta de alérgenos.
- **Solución:** el logo es el paso 1 de la ventana y usa el mismo dato que la ficha. Sale en el menú sobre un recuadro blanco, y abajo «Con L&A Suite». En el ticket, en gris, 40 mm de ancho como mucho, siempre **debajo** del código QR fiscal, que no se toca.
- **Horas:** 10.
- **Arreglado cuando:** con logo se ve en menú y ticket; sin logo se ve el nombre; el QR sigue igual.

### A13 · El PDF de inventario deforma el logo
- **Qué pasa:** estira cualquier logo a una medida fija. Uno cuadrado sale más del doble de ancho.
- **Dónde:** `fuente.js:101266-101270`, medida fija 516 × 220.
- **A quién afecta:** a todo negocio con un logo que no tenga justo esa forma.
- **Prueba (medido):** generé el PDF con un círculo dentro de un cuadrado y salió un óvalo, 2,35 veces más ancho que alto.
- **Solución:** encajar el logo en 103 × 44 puntos respetando su forma.
- **Horas:** 1,5.
- **Arreglado cuando:** con logos 1:1, 4:1 y 1:3, el ancho y el alto conservan su proporción.

### A14 · Los demás equipos no ven el cambio
- **Qué pasa:** los equipos ya abiertos siguen con la apariencia vieja hasta que se recargan.
- **Dónde:** `la-apariencia.js:720`: vigila si cambia la empresa o la persona, no la apariencia.
- **A quién afecta:** a negocios con varios equipos o locales.
- **Prueba:** con servidor simulado, otro equipo cambió a Pulso y este seguía en Patio a los 6 segundos. En el código no hay ninguna otra lectura periódica.
- **Solución:** volver a leer al regresar a la ventana del programa y cada 60 segundos si está visible. No cambiar nada mientras hay un cobro en marcha.
- **Horas:** 4.
- **Arreglado cuando:** un segundo equipo cambia en menos de un minuto, y no durante un cobro.

### A15 · Sin conexión, o al arrancar, vuelve la apariencia de fábrica
- **Qué pasa:** la apariencia guardada en el servidor no se copia en el equipo. Si el servidor no responde, sale Órbita. También puede verse un instante en cada arranque.
- **Dónde:** `la-apariencia.js:379` (lee una copia que nunca se escribe al guardar en el servidor).
- **A quién afecta:** a locales con mala conexión.
- **Prueba:** con el servidor simulado caído, la lectura no devuelve nada. El instante al arrancar, solo en código.
- **Solución:** guardar en el equipo la última apariencia confirmada, por empresa, y ponerla antes de pintar.
- **Horas:** 3.
- **Arreglado cuando:** sin conexión se ve la última guardada, y nunca la de otra empresa.

### A16 · Textos sin tildes ni eñes y con palabras técnicas
- **Qué pasa:** «Disenno base», «Boton», «Tamanno», «Movil», «codigos HEX», «revision 4», «contrato de servidor… no esta desplegado en este entorno».
- **Dónde:** `la-apariencia-editor.js:119, 192, 249, 349, 421-448`; `la-apariencia.js:28-58`.
- **A quién afecta:** a todos los propietarios.
- **Prueba (medido):** leídos en pantalla.
- **Solución, textos definitivos:**

| Ahora | Nuevo |
|---|---|
| Disenno base | Estilo |
| Paleta / Colores | Color de tu marca |
| Importar codigos, codigos HEX | (se quita) |
| Probar en la suite | Probar en el programa |
| Aplicar a la empresa | Usar en toda la empresa |
| Restaurar apariencia anterior | Ver cambios anteriores |
| Apariencia aplicada a la empresa. Revision 4… | Listo. Toda la empresa usa ya esta apariencia. |
| Guardado como revision 2, pero SOLO en este navegador… | Guardado solo en este equipo. Inicia sesión para usarlo en toda la empresa. |
| El servidor ha rechazado el cambio: tu cargo no puede… | Puedes mirar y probar, pero solo el propietario puede cambiar la apariencia de la empresa. |
| No se ha podido guardar. El servidor no ha confirmado… | No se ha guardado porque no hay conexión. Tus cambios siguen aquí. |
| Quien puede cambiar la apariencia | Quién puede cambiar la apariencia |

- **Horas:** 3.
- **Arreglado cuando:** una prueba busca esas palabras en los textos y no encuentra ninguna.

### A17 · En el móvil no se ve el resultado mientras eliges
- **Qué pasa:** la vista previa está al final, después de todos los controles.
- **Dónde:** `la-apariencia-editor.js`, estilos para pantalla estrecha.
- **A quién afecta:** a quien usa móvil o tableta en vertical.
- **Prueba (medido):** a 390 px la vista previa empieza en 1.470 px y solo se ven 528 a la vez. A 820 px también queda fuera (1.097 de 756).
- **Solución:** vista previa pequeña fija arriba, de 212 px de alto, y los pasos debajo.
- **Horas:** 3, dentro de la ventana nueva.
- **Arreglado cuando:** a 390 y 820 px se ve al elegir estilo y color.

---

## Media

### A18 · Nueve diseños son demasiados y varios son casi iguales
- **Qué pasa:** cambian el color, la letra de los títulos y las cifras de la portada; la estructura es la misma. Oliva y Sello son casi iguales.
- **Dónde:** `la-apariencia.js:28`, `la-apariencia.css:2125-2260`, `la-orbita-shell.js:71`.
- **A quién afecta:** a quien tiene que decidir.
- **Prueba:** los 9 vistos en Inicio, TPV y Productos a 1440 px, y 8 a 390 px. Cuáles sobran es opinión experta.
- **Solución:** dejar cuatro: Noche, Claro, Cálido y Clásico. Tabla de cambios en `01_INFORME.md`. Los nombres antiguos se siguen entendiendo al leer.
- **Horas:** 6.
- **Arreglado cuando:** se ofrecen 4 y una empresa con un diseño antiguo ve el nuevo sin error.

### A19 · No se puede volver a la original ni ver cambios antiguos
- **Qué pasa:** «Restaurar» solo alterna entre las dos últimas. No hay «volver a la original». El servidor guarda todo el historial, pero nadie lo enseña.
- **Dónde:** `la-apariencia.js:522`; tabla `apariencia_revisiones` en `20261113090000_rediseno_apariencia_empresa.sql`, sin forma de leerla.
- **A quién afecta:** a quien se arrepiente tarde.
- **Prueba (medido):** restaurar dos veces vuelve al punto de partida. El historial, solo en código.
- **Solución:** botón «Volver a la apariencia original» y lista de los últimos 10 cambios con miniatura, fecha y nombre. Necesita una lectura nueva en el servidor, solo para quien puede cambiarla.
- **Horas:** 6.
- **Arreglado cuando:** se recupera un cambio de hace tres guardados y otra empresa no puede leerlo.

### A20 · Ascua y Pase enseñan códigos internos
- **Qué pasa:** la portada muestra el código de la empresa y del local en vez de sus nombres.
- **Dónde:** `la-pase-panel.js:164` y `:208`.
- **A quién afecta:** a todo el equipo.
- **Prueba (medido):** se lee «EMP-DEMO · LOC-DEMO».
- **Solución:** mostrar «Local Centro · Cafetería Demo, S.L.», como los demás diseños.
- **Horas:** 1. Se ahorra si se retiran (A18).
- **Arreglado cuando:** ningún código aparece en la portada.

### A21 · El botón «Oscuro» no hace nada en la apariencia de fábrica
- **Qué pasa:** se pulsa y la pantalla no cambia.
- **Dónde:** `fuente.js:121247`.
- **A quién afecta:** al equipo, en el TPV.
- **Prueba (medido):** fondo `#17191C` y texto `#F1F3F6` antes y después.
- **Solución:** quitarlo. El claro u oscuro lo decide el estilo.
- **Horas:** 1.
- **Arreglado cuando:** no queda ningún botón que no haga nada.

### A22 · El mensaje de «todo bien» parece un error
- **Qué pasa:** sale en una caja rojiza con borde coral.
- **Dónde:** `la-apariencia-editor.js:56`.
- **A quién afecta:** a quien acaba de elegir bien.
- **Prueba (medido):** borde `#FF4B32`, fondo `#342727`.
- **Solución:** verde fijo: `#17663A` sobre `#E5F4EB`, con «✓».
- **Horas:** 0,5.
- **Arreglado cuando:** el mensaje es verde en todos los estilos.

### A23 · El botón «Apariencia» sale en la pantalla de entrada
- **Qué pasa:** se ofrece antes de iniciar sesión, cuando no hay empresa a la que aplicarlo.
- **Dónde:** `la-apariencia-editor.js:519`.
- **A quién afecta:** a todo el que entra.
- **Prueba (medido):** visible a 1440 px sin haber entrado.
- **Solución:** mostrarlo solo dentro del programa.
- **Horas:** 0,5.
- **Arreglado cuando:** no aparece en la entrada.

### A24 · Un logo blanco no se vería en el papel y nadie avisa
- **Qué pasa:** la ficha enseña el logo sobre fondo oscuro, así que parece correcto; los informes se imprimen sobre blanco.
- **Dónde:** `fuente.js:127320` y `:127477`; informes `fuente.js:126061` y `:129500`.
- **A quién afecta:** a negocios con logo blanco y fondo transparente.
- **Prueba:** subí uno y se aceptó sin aviso (medido). Que desaparezca en el papel, por el código.
- **Solución:** detectarlo y decir: «Tu logo es blanco. En el ticket no se vería: sube también una versión oscura.»
- **Horas:** 2.
- **Arreglado cuando:** el aviso sale con un logo blanco y no con los demás.

### A25 · Los documentos salen siempre con el verde y oro de L&A
- **Qué pasa:** el PDF de inventario y los informes no usan el color del negocio.
- **Dónde:** `fuente.js:101258`, `fuente.js:109401-109420`, `fuente.js:135324`.
- **A quién afecta:** a quien entrega documentos a terceros.
- **Prueba:** PDF generado con cabecera verde (medido); el resto, solo en código.
- **Solución:** cabecera blanca con el logo y una línea del color del negocio, ya corregido para fondo blanco. Los tickets siguen en blanco y negro.
- **Horas:** 4.
- **Arreglado cuando:** el PDF lleva el color del negocio y se lee en blanco y negro.

### A26 · La prueba se pierde al recargar y no deja guardar
- **Qué pasa:** la barra de prueba solo ofrece «Editar apariencia» y «Salir». Al recargar, la prueba desaparece sin decirlo.
- **Dónde:** `la-apariencia-editor.js:401` y `la-apariencia.js` (se borra al salir de la página).
- **A quién afecta:** a quien recorre el programa antes de decidir.
- **Prueba (medido):** barra de 97 px a 390 px; tras recargar, apariencia de fábrica.
- **Solución:** barra de una línea: «Estás probando · Usar en toda la empresa · Salir». Que aguante una recarga.
- **Horas:** 2.
- **Arreglado cuando:** se puede guardar desde la barra y la prueba sigue tras recargar.

### A27 · Letra de 11 px
- **Qué pasa:** las descripciones de los diseños son demasiado pequeñas.
- **Dónde:** `la-apariencia-editor.js`, estilo `.la-ed-opcion small`.
- **A quién afecta:** a quien ve peor.
- **Prueba (medido):** 10 textos a 11 px.
- **Solución:** 13 px como mínimo en la ventana.
- **Horas:** 0,5.
- **Arreglado cuando:** ningún texto baja de 12 px.

### A28 · En Claro no se lee el nombre del local en el menú
- **Qué pasa:** el nombre sale gris oscuro sobre azul oscuro.
- **Dónde:** cabecera del menú de Claro, `fuente.js:121506`.
- **A quién afecta:** a quien use Claro.
- **Prueba (medido):** `#4F5B55` sobre `#182D56`: 1,91:1.
- **Solución:** texto blanco, como en los demás.
- **Horas:** 0,5.
- **Arreglado cuando:** supera 4,5:1.

---

## Baja

### A29 · Al cambiar de Claro a Rumbo o Ascua se ven dos menús, uno encima de otro
- **Dónde:** `la-orbita-shell.js`, al cambiar de estructura de menú. **Afecta a:** quien prueba varios diseños seguidos.
- **Prueba (medido):** los dos menús a la vez; desaparece al recargar y no pasa si se viene de Órbita.
- **Solución:** quitar el menú viejo antes de poner el nuevo. **Horas:** 1. **Arreglado cuando:** tras cualquier cambio hay un solo menú.

### A30 · Las paletas guardadas no se pueden borrar y se quedan en ese navegador
- **Dónde:** `la-apariencia.js:590`. **Afecta a:** quien guarda paletas.
- **Prueba (medido):** no hay botón para borrar. Que solo se guarden en el navegador, en código.
- **Solución:** quitar esta función; la sustituyen el color único y el historial. **Horas:** 0,5. **Arreglado cuando:** la ventana ya no la ofrece.

### A31 · La esfera morada de la portada no sigue el color del negocio
- **Dónde:** adornos de la portada de Órbita en `la-apariencia.css`. **Afecta a:** quien use Noche con su color.
- **Prueba (medido):** sigue morada con colores amarillo y rosa; dos puntos de adorno tienen color fijo.
- **Solución:** pintarla con el color del negocio, muy suave. **Horas:** 1. **Arreglado cuando:** cambia con el color.

### A32 · La etiqueta «Producción» no dice nada al propietario
- **Dónde:** `la-orbita-shell.js:681`. **Afecta a:** todos; en hostelería, además, se confunde con la producción de cocina.
- **Prueba (medido):** visible en la cabecera a los tres anchos.
- **Solución:** no mostrar nada en el programa normal; mantener «QA» en pruebas. **Horas:** 0,5. **Arreglado cuando:** solo aparece en pruebas.

### A33 · Sello y Ascua piden una letra que no se carga
- **Dónde:** `la-apariencia.css:2206` y `:2236` piden «Source Serif 4». **Afecta a:** quien use Sello o Ascua.
- **Prueba (medido):** esa letra no está entre las cargadas; se ve la de reserva, distinta en cada equipo.
- **Solución:** usar la letra con remate que el programa ya trae para Órbita, o Georgia a propósito. **Horas:** 0,5. **Arreglado cuando:** se ve igual en todos los equipos.

---

## Pistas del encargo: confirmadas o descartadas

| Pista | Resultado |
|---|---|
| Textos sin tildes ni eñes | Confirmada (A16) |
| Palabras técnicas | Confirmada (A16) |
| Letra de 11 px | Confirmada (A27) |
| Vista previa que es un dibujo | Confirmada, y con un color equivocado (A07) |
| Logo separado de los colores | Confirmada (A12) |

## Lo que miré y no es un problema

- **Una sola imagen para toda la empresa.** Un equipo puede trabajar en varios locales y se confundiría. Solo haría falta una imagen por local con marcas distintas.
- **La app instalada se llama L&A Suite.** Es el nombre del programa. Cambiarlo por negocio es caro y complica las actualizaciones.
- **La consola de administración no cambia de color.** Es de L&A Suite, no del negocio.
- **Letra al 200 %.** En una ventana de 720 × 450 px nada se sale de lado y se puede llegar a todo.

## Visto de paso, fuera de este encargo

En modo local, TPV y Arqueo de caja muestran un mensaje interno en inglés («Cannot read properties of null…») en lugar de explicar que falta conexión.
