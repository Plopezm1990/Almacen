# 42 · Prueba en QA de Q19, Q22 y Q29

Fecha: 01/01/2027. Estado: las tres migraciones están **aplicadas en QA** y **probadas en QA-A2** con la cuenta de
pruebas. Las tres funcionan. Falta publicarlo, y eso necesita permiso. Producción no se ha tocado.

La prueba sacó cuatro fallos nuevos, del Q31 al Q34. Q31, Q32 y Q33 ya están arreglados en la rama
([43 Arreglos Q31, Q32 y Q33](43_ARREGLOS_Q31_Q32_Q33.md)), y Q34 también ([45](45_ARREGLO_Q34_ENCARGO.md)).

## En una frase

Fichar guarda la hora del local, un segundo turno del mismo día tiene su propio arqueo y la señal de un encargo se
puede devolver en partes. Al arrancar se siguen guardando productos en el servidor sin cambios (Q31).

## Qué se aplicó en QA

Se aplicaron las tres migraciones, una detrás de otra, con el texto exacto del repositorio:

| Migración | Fichero | Comprobación posterior |
|---|---|---|
| Q19 · hora del local al fichar | `20270101130000_q19_fichaje_hora_local.sql` | Las huellas de las tres funciones de fichar coinciden con las del paquete |
| Q22 · un arqueo por sesión y día | `20270101140000_q22_arqueo_por_sesion.sql` | La huella de la función coincide con la esperada |
| Q29 · devolver parte de la señal | `20270101150000_q29_devolucion_parcial_senal.sql` | Todo bien; la devolución entera sigue igual |

Antes se sacó una foto de QA para comparar. QA-A1 no cambió.

## Cómo se probó

- La cuenta de pruebas se reactivó dos veces: primero como Cajero/a, con su ficha de empleado, para fichar; después
  como Propietario, para la caja y los encargos.
- Todo en QA-A2, en un navegador real, pulsando los botones de la pantalla.
- Ninguna petición a producción y ningún error de página.

## Q19 · Fichar con la hora del local: funciona

- Se fichó la salida a las 16:53 (hora de Madrid). El servidor la guarda como 15:53 UTC y la pantalla enseña 16:53.
- Después, entrada a las 16:54 y salida a las 16:55. Las dos salen bien en el registro horario.
- Una entrada de la prueba de Q18, guardada con la hora antigua en UTC, quedó cerrada con la salida de las 16:53.

## Q22 · Dos turnos el mismo día: funciona

- Por la mañana ya había una sesión de caja cerrada en QA-A2 con su arqueo.
- Se abrió otra sesión con 50 € de fondo y se movió dinero con los encargos (ver Q29).
- «Guardar arqueo» funcionó: **dos arqueos activos el mismo día en QA-A2**, uno por cada sesión. Antes de Q22, el
  segundo chocaba con el primero.
- El efectivo esperado salió bien: 56,00 €.
- Cierre completo: iniciar cierre, cierre provisional, comprobar y finalizar. Se contaron 56,00 € y la diferencia
  fue 0. La sesión quedó cerrada del todo.

## Q29 · Devolver parte de la señal: funciona

Con dos encargos de prueba (total 28 €, señal de 10 € en efectivo):

1. **Primer encargo.** Se devolvieron 4 €. La tarjeta pasa a «Señal cobrada 6,00 € · pendiente 22,00 €».
   Después se canceló sin reembolsar: los 6 € se quedan como señal perdida.
2. **Segundo encargo.** Se devolvieron 3 €. Quedan 7,00 €. Al cancelarlo, la ventana dice «Este encargo tenía
   7,00 € cobrados», ya con la parte devuelta descontada. Con «Reembolsar ahora» se devuelven los 7 €.

En la caja de la sesión quedó todo apuntado:

| Movimiento | Importe |
|---|---|
| Fondo inicial | +50,00 € |
| Señal del primer encargo | +10,00 € |
| Devolución parcial | −4,00 € |
| Señal del segundo encargo | +10,00 € |
| Devolución parcial | −3,00 € |
| Devolución del resto al cancelar | −7,00 € |
| **Efectivo esperado** | **56,00 €** |

## Fallos nuevos

| Nº | Qué pasa | Gravedad |
|---|---|---|
| Q31 | Al arrancar se siguen guardando los productos en el servidor aunque no cambien | Media |
| Q32 | Las horas del registro horario salen con punto: «5.58 h» | Baja |
| Q33 | Dos fichajes en el mismo minuto dan un aviso que confunde | Baja |
| Q34 | Al crear un encargo, el programa lo envía dos veces | Baja |

### Q31 · Se guardan productos al arrancar sin cambios

- Unos 9 segundos después de entrar, el programa guarda la lista de productos en el servidor. Como Propietario, dos
  o tres veces.
- No cambia nada en el servidor: el stock, los movimientos y las listas quedaron iguales. Pero es trabajo de más y
  puede pisar cambios de otro equipo.
- Causa: al arrancar, el programa junta en cada producto el stock que manda el servidor y unos campos suyos. Después
  compara esa lista con la guardada, y nunca es igual. El arreglo Q28 solo tapaba otro camino.
- Hace falta una prueba en rojo y el arreglo en el programa. No toca el servidor.

### Q32 · Horas con punto

- El registro horario enseña «5.58 h» o «0.02 h». En España se escribe «5,58 h», o mejor «5 h 35 min».

### Q33 · Aviso que confunde con dos fichajes en el mismo minuto

- La regla del servidor no deja fichar dos veces en el mismo minuto. Es a propósito.
- Pero la pantalla dice «Ficha primero la entrada», que no es el problema. Debería decir algo como «Espera un
  minuto para volver a fichar».

### Q34 · El encargo se envía dos veces

- Al crear un encargo se envía dos veces seguidas. La segunda la rechaza el servidor porque ya existe.
- No hace daño: queda un solo encargo y una sola señal. Pero ensucia el registro de errores.

### Otra cosa vista, que está bien

- Al cancelar con una parte ya devuelta, el programa prueba primero la devolución entera. El servidor la rechaza y
  el programa devuelve solo lo que queda. Está hecho así a propósito en Q29, y el resultado es correcto.

## Cómo quedó QA

Foto final comparada con la de antes:

| Qué | Cambio | Por qué |
|---|---|---|
| QA-A1 (stock, movimientos, pagos, caja, arqueos) | Ninguno | No se tocó |
| Stock y movimientos de QA-A2 | Ninguno | La prueba no movió stock |
| Fichajes | +3 | Salida, entrada y salida de Q19 |
| Arqueos de QA-A2 | +1 | El del segundo turno (Q22) |
| Movimientos de caja de QA-A2 | +6 | Fondo, dos señales y tres devoluciones |
| Sesiones de caja abiertas en QA-A2 | 0 | La de la prueba quedó cerrada del todo |
| Encargos de QA-A2 | +2 | Los dos encargos de prueba, cancelados |
| Pagos de encargos de QA-A2 | +5 | Dos señales y tres devoluciones |
| Listas de la empresa | Cambian | Se guardaron los encargos |

- Es lo normal de una prueba y no se borra.
- La cuenta de pruebas está **desactivada otra vez**: bloqueada, con una contraseña al azar que nadie conoce, sin
  sesiones abiertas y con su ficha de empleado inactiva.
- La contraseña y la sesión del navegador ya no están en este equipo.

## Lo que queda (necesita tu permiso)

- ~~Ver en QA los arreglos de Q31, Q32 y Q33~~: hecho en el [44](44_PRUEBA_QA_Q31_Q32_Q33.md). Q34 está arreglado en la rama ([45](45_ARREGLO_Q34_ENCARGO.md)).
- Publicar el programa y llevar a producción las migraciones Q18, Q19, Q22 y Q29, además de la de Cocina.
