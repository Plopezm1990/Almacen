# 44 · Prueba en QA de Q31, Q32 y Q33

Fecha: 01/01/2027. Dónde: QA-A2, con la cuenta de pruebas y el programa de la rama `claude/determined-noether-ezmebw`
servido en este equipo. No se tocó QA-A1 ni producción. No se publicó nada.

Los arreglos están en [43 Arreglos Q31, Q32 y Q33](43_ARREGLOS_Q31_Q32_Q33.md).

## En una frase

Los tres arreglos funcionan en QA. Para Q31 hizo falta un segundo arreglo, que ya está hecho y probado.

| Nº | Qué se miró | Resultado |
|---|---|---|
| Q31 | Arrancar sin tocar nada no guarda los productos en el servidor | Bien, tras el segundo arreglo |
| Q31 | Editar un producto sí lo guarda | Bien: sale un guardado |
| Q32 | Horas del historial del registro horario | Bien: «5 h 35 min» y «1 min» |
| Q33 | Fichar la salida en el mismo minuto que la entrada | Bien: «Ya fichaste a las 18:06. Espera al minuto siguiente y vuelve a fichar.» |

## Cómo se hizo

1. Foto de partida de QA: stock, movimientos, pagos, caja, arqueos, encargos, fichajes y listas guardadas.
2. Se reactivó la cuenta de pruebas como Propietario, con una contraseña nueva al azar que solo estuvo en este equipo.
3. Q31 se miró como Propietario. El navegador anotaba cada llamada de escritura y la bloqueaba, así que esta parte
   no escribió nada en QA.
4. La cuenta pasó a Cajero/a con su ficha de empleado, en QA-A2. Q32 y Q33 se miraron así. Fichar sí escribió en QA.
5. Al terminar, la cuenta volvió a Propietario y se desactivó: bloqueada, contraseña cambiada al azar, perfil y
   membresía inactivos, ficha inactiva y sesiones borradas. La contraseña se borró de este equipo.
6. Foto final y comparación con la de partida.

## Q31 · Productos al arrancar

**Primer intento.** Con el primer arreglo aún salía un guardado de productos a los 9–13 segundos de entrar. Llevaba
las listas vacías. La causa: la carga del equipo apuntaba como guardada una lista vacía, y el catálogo del servidor
llegaba después y parecía un cambio.

**Segundo arreglo.** El catálogo que llega del servidor se marca como ya guardado (ver el 43). Con él, en unos 70
segundos de uso (arranque, Productos, Registro horario y portada) no salió ningún guardado de productos. No hubo
errores de página ni llamadas a producción.

**Comprobación al revés.** Se cambió el nombre de un producto de QA y se pulsó «Guardar cambios». Salió un guardado,
como debe. Estaba bloqueado, así que no cambió nada en QA; por eso salió el aviso «Un cambio no se ha podido guardar
(catálogo de productos)», que es lo esperado en esta prueba.

## Q32 · Horas en horas y minutos

El historial del registro horario enseña «5 h 35 min» y «1 min». Ya no sale «5.58 h».

## Q33 · Dos fichajes en el mismo minuto

- Entrada a las 18:06 (hora de Madrid): se guardó.
- Salida en ese mismo minuto: el servidor la rechazó, como debe. La pantalla dijo «Ya fichaste a las 18:06. Espera
  al minuto siguiente y vuelve a fichar.», bajo el botón «Fichar salida». Ya no sale «Ficha primero la entrada».
- Salida a las 18:07: se guardó.

## Cómo quedó QA

Todo igual que en la foto de partida, salvo dos fichajes nuevos de la cuenta de pruebas (la entrada y la salida). El
fichaje rechazado no se guardó.

- QA-A1: stock, movimientos, pagos, caja y arqueos sin cambios.
- QA-A2: stock, movimientos, pagos, caja, arqueos y encargos sin cambios. Ninguna sesión de caja abierta.
- Lista de productos guardada de la empresa: sin cambios (sigue con la fecha del 25/12/2026).
- Cuenta de pruebas: desactivada y sin sesiones.

## Pruebas del programa

- El segundo arreglo de Q31 tiene su prueba (casos 12 a 19 de `tests/rediseno/q31-productos-arranque-runtime.mjs`).
  Se vio fallar antes del arreglo.
- La prueba de PM-07 se ajustó: sigue exigiendo que el contexto ponga el catálogo del servidor.
- La batería completa pasa entera: 586 de 586.

## Lo que queda (necesita tu permiso)

- Q34: arreglado ([45](45_ARREGLO_Q34_ENCARGO.md)) y visto en QA ([46](46_PRUEBA_QA_Q34.md)).
- Publicar el programa y llevar a producción las migraciones de Cocina, Q18, Q19, Q22 y Q29.
