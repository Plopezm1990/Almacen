# 43 · Arreglos Q31, Q32 y Q33

Fecha: 01/01/2027. Estado: hecho, probado en la rama `claude/determined-noether-ezmebw` y visto en QA-A2
([44 Prueba en QA](44_PRUEBA_QA_Q31_Q32_Q33.md)). Solo cambia el programa: no hay migraciones. Falta publicarlo, y
necesita permiso.

No se tocó QA ni producción. En QA solo se leyó un recuento de los campos de los productos guardados.

Los tres fallos salieron en la prueba de QA de Q19, Q22 y Q29 ([42 Prueba en QA](42_PRUEBA_QA_Q19_Q22_Q29.md)).

## En una frase

Al arrancar ya no se vuelven a guardar los productos sin cambios, las horas trabajadas se leen como «5 h 35 min» y,
si alguien ficha dos veces en el mismo minuto, el aviso dice que espere un minuto.

| Nº | Qué pasaba | Qué hace ahora |
|---|---|---|
| Q31 | Al arrancar se guardaban los productos en el servidor sin cambios | No se guardan hasta que alguien cambie algo |
| Q32 | Las horas salían con punto: «5.58 h» | «5 h 35 min» |
| Q33 | Dos fichajes en el mismo minuto daban «Ficha primero la entrada» | «Ya fichaste a las 16:54. Espera al minuto siguiente y vuelve a fichar.» |

## Q31 · No guardar los productos al arrancar sin cambios

**Qué pasaba.** Unos 9 segundos después de entrar, el programa guardaba la lista de productos en el servidor. Como
Propietario, dos o tres veces. Nadie había tocado nada.

**Por qué.** Al arrancar, el programa pide al servidor el stock de cada producto y lo pone en la lista: stock, stock
del piso, si está bajo mínimo y si admite decimales. El guardado automático compara la lista con lo último que
guardó. Como el stock había cambiado, la daba por distinta y la subía entera. El arreglo Q28 fijaba lo último guardado
al cargar, pero este cambio llega después.

**Arreglo.** La comparación del guardado automático ya no mira lo que calcula el servidor:

- No cuentan el stock, el stock del piso, el déficit ni las marcas internas del servidor.
- «Sin decimales» cuenta igual que «0 decimales». «No fraccionable» cuenta igual que no tener el campo.
- Sí cuentan el nombre, el stock mínimo, los decimales y todo lo que cambia una persona.
- Sin servidor («Trabajar solo en este equipo»), el stock sí cuenta, porque allí se guarda en la lista.

Prueba: `tests/rediseno/q31-productos-arranque-runtime.mjs`. Usa la pieza real del programa y copia, tal cual, lo que
hace el motor de stock al arrancar. Si el motor cambia, la prueba lo avisa.

**Segunda causa, vista en QA.** Con el primer arreglo, en QA aún salía un guardado de productos a los 9–13 segundos.
La carga del equipo apuntaba como «guardada» una lista vacía. Después llegaba el catálogo del servidor, y el guardado
automático lo tomaba por un cambio.

**Segundo arreglo.** Cuando el catálogo llega del servidor (al leer el contexto o al recuperar la copia del equipo),
se marca con su firma: ya está guardado. El guardado automático ve la marca y no lo sube. La marca sirve una sola
vez: el siguiente cambio de una persona sí se guarda.

La prueba tiene ocho casos más (del 12 al 19) para esta marca. Antes del arreglo fallaban; ahora pasan. En QA, con el
segundo arreglo, no sale ningún guardado al arrancar, y editar un producto sí lo guarda.

## Q32 · Horas del registro horario en horas y minutos

**Qué pasaba.** El historial del registro horario y el texto para exportar ponían «5.58 h» o «0.02 h». En España no
se usa el punto, y «0,58 h» tampoco se entiende: son 35 minutos.

**Arreglo.** Las horas salen como se dicen: «5 h 35 min», «1 min», «8 h». Igual en el historial y en el texto para
exportar que se entrega a la Inspección de Trabajo.

Prueba: `tests/rediseno/q32-horas-registro-runtime.mjs`.

## Q33 · Aviso claro con dos fichajes en el mismo minuto

**Qué pasaba.** El servidor no deja que una persona fiche dos veces en el mismo minuto. Esa regla está bien. Pero
la pantalla decía «No tienes una entrada abierta. Ficha primero la entrada», y la entrada sí estaba abierta. Al
revés, con la entrada justo después de la salida, decía «Ya tienes una entrada abierta».

**Arreglo.** Si esa persona ya tiene un fichaje en ese mismo minuto, el aviso es: «Ya fichaste a las 16:54. Espera
al minuto siguiente y vuelve a fichar.» Sirve en la lista del Registro horario y en el botón de fichar de la ficha propia.
Con «Trabajar solo en este equipo» antes no salía ningún motivo, y ahora sale este.

Los fichajes anulados no cuentan. Tampoco los de otra persona ni los de otro día.

Prueba: `tests/rediseno/q33-fichaje-mismo-minuto-runtime.mjs`.

## Cómo se comprobó

- Cada prueba se escribió antes que el arreglo y se vio fallar.
- `fuente.js` y su espejo llevan el mismo cambio. `index.html` pide la versión nueva del programa (`q31-20270101`).
- Cuatro pruebas antiguas se ajustaron sin cambiar lo que vigilan:
  - la de Q28 y la de PM-12, que buscaban el texto exacto de la comparación antigua;
  - la de Q20 y Q21, que exige que nunca se enseñe el código del servidor en crudo.
  - con el segundo arreglo, la de PM-07, que exige que el contexto siga poniendo el catálogo del servidor.
- Las listas de versiones aceptadas de las pruebas incluyen la nueva.
- La batería completa pasa entera: 586 de 586. También después del segundo arreglo de Q31.

## Lo que queda (necesita tu permiso)

- Q34: arreglado ([45](45_ARREGLO_Q34_ENCARGO.md)) y visto en QA ([46](46_PRUEBA_QA_Q34.md)).
- Publicar el programa y llevar a producción las migraciones de Cocina, Q18, Q19, Q22 y Q29.
