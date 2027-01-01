# Prueba en QA-A2 de las fases 1 a 5 · 01/01/2027

Se probaron en QA-A2 las entregas 1A a 5E, tal como están en la rama. Se usó la cuenta de pruebas y
se sirvió el programa construido (`.netlify-dist`) en un navegador automático. No se tocaron QA-A1 ni
producción. En producción solo se hicieron lecturas con recuentos.

## En una frase

El programa funciona en QA-A2 con datos de verdad. Salieron 19 fallos de pantalla: los 19 están
arreglados con su prueba y la batería pasa entera (570 de 570). Queda un fallo de servidor (Q18): un
empleado con cuenta propia no puede fichar. El arreglo está aplicado y probado en QA
([37 Arreglo Q18](37_ARREGLO_Q18_FICHA_PROPIA.md)): la ficha llega y la entrada se ficha. La prueba destapó tres
fallos más de fichar (Q19 a Q21), arreglados en la rama ([38](38_ARREGLO_Q19_Q20_Q21_FICHAR.md)); falta QA.

## Qué se probó

| Parte | Cómo | Resultado |
|---|---|---|
| 45 pantallas a 1440, 820 y 390 px | Lectura, axe, teclado, menús, apariencia, entrada, sin red | Bien, con Q1 a Q10 y los dos de sin red |
| TPV | Venta rápida en efectivo, ticket, móvil, pedido sin terminar, error 500 | Bien, con Q11 |
| Cocina | Comandas y tiempos de espera | Bien, con Q12 |
| Caja | Abrir con 50 €, vender, arqueo, cierre provisional, comprobar, finalizar | Bien, con Q13 a Q16 |
| Cargos | Propietario, Cocina, Cajero/a y Encargado en QA-A2 | Bien, salvo fichar (Q18) |
| Almacén en el móvil | Inventario ciego, Recepción, Producción, Mermas a 390 px | Bien, con Q17 |
| Merma por encima del límite | Ya probada en QA-A2 el 23/12/2026 (aprobar y rechazar) | No se repitió |

## Fallos arreglados

Todos en `fuente.js` y su espejo, con la prueba vista fallar antes del arreglo
(`tests/rediseno/qaf-hallazgos-qa-contract.mjs`, `qaf-arranque-sin-red-contract.mjs` y
`qaf-mfa-sin-red-contract.mjs`).

| Nº | Qué pasaba | Qué hace ahora |
|---|---|---|
| Q1 | «Subiendo…» con contraste 2,99:1 | Ámbar oscuro, 5:1 |
| Q2 | Reportes en el móvil daba un error al abrir | Abre sin error |
| Q3 | Historial de conteos con «producto(s)» y fecha en inglés | «1 producto», «21 dic 2026», letra de 12 px |
| Q4 | Fechas como «2026-12-21» en Conteo, Personal, Traspasos, Historial y Auditoría | Fechas en español |
| Q5 | Traspasos con decimales de sobra | «3 unidades», miles con punto |
| Q6 | Errores del sistema con claves internas | Nombres que se entienden |
| Q7 | Turnos: el botón «Hoy» no decía qué hace | «Hoy, ir a esta semana» para el lector |
| Q8 | Menú «Más» con botones pequeños y avisos mudos | 48 px y «Inventario ciego, 2 avisos» |
| Q9 | Turnos: los días tenían un nombre distinto del que se ve (axe) | El día completo va en texto para el lector |
| Q10 | Reportes en Órbita: cajas blancas con el número casi blanco (axe) | Colores del diseño |
| Q11 | Un fallo del servidor enseñaba el código técnico al cajero | «El servidor no ha podido terminar la operación…» |
| Q12 | Espera de la comanda en minutos enormes | En horas y días |
| Q13 | Discrepancias del arqueo con claves internas | Nombre del producto y zona: «Agua 50 cl (QA) (piso de venta): −5» |
| Q14 | Estado del cierre como «CIERRE_PROVISIONAL» | «Cierre provisional», «Lista para cerrar» |
| Q15 | Historial de arqueos con fecha en inglés | «1 ene 2027 · Activo» |
| Q16 | Tras cerrar la caja, la lista seguía diciendo que estaba abierta | Se vuelve a leer sola; sin caja abierta pide abrirla, sin rojo |
| Q17 | Resultado del inventario ciego con «2026-12-21» | «21 dic 2026» en pantalla y «21/12/2026» en PDF y WhatsApp |
| Sin red 1 | Al abrir sin red, «Instalación bloqueada… Failed to fetch» | «Sin conexión con el servidor», no se ha perdido nada, «Volver a intentarlo» |
| Sin red 2 | Sin red, el segundo factor esperaba sin fin y culpaba al servidor | Dice que falta la conexión; la barrera sigue cerrada igual |

## Cargos en QA-A2

Cada cargo ve lo suyo. Si abre otra pantalla, vuelve al panel.

| Cargo | Menú | Barra del móvil | Pantallas que abre |
|---|---|---|---|
| Propietario | Todo | Inicio, Sala, Caja, Resultados, Más | Las 45 |
| Cocina | Inicio, Operación, Gestión, Servicio, Compras, Inventario, Paneles | Inicio, Cocina, Producción, Fichaje, Más | Panel, Cocina, Recepción, Inventario ciego, Producción, Mermas, Fichaje |
| Cajero/a | Inicio, Operación, Gestión, Servicio, Caja y fiscalidad, Paneles | Inicio, TPV, Caja, Fichaje, Más | Panel, TPV, Cocina, Caja, Devoluciones, Fichaje |
| Encargado | Sin Sistema | Inicio, Sala, Cocina, Fichaje, Más | 16 pantallas, sin Mermas ni Resumen de almacén |

0 errores y 0 peticiones a producción en las cuatro.

### Q18 · Un empleado con cuenta propia no puede fichar (arreglado y aplicado en QA; quedan Q19 a Q21)

- **Qué se ve:** en Registro horario sale «Todavía no hay empleados» y «No encontramos tu ficha de
  empleado». Falta el botón grande de fichar.
- **Por qué:** desde PM-11 los empleados se guardan en su tabla. La función de servidor que da el
  contexto del empleado todavía los busca en el sitio antiguo, que está vacío en QA y en producción.
  Además, el programa solo enseña la ficha propia si el cargo puede ver Personal.
- **A quién afecta:** en producción hay 1 cuenta de empleado (solo recuento). Fichar en un equipo
  compartido con el código del empleado sí funciona.
- **Arreglo:** hecho en la rama el 01/01/2027: una migración que lee la ficha propia de la tabla de
  empleados y un cambio en el programa para que la ficha propia no dependa de Personal. Con prueba
  PGlite y su deshacer ([37 Arreglo Q18](37_ARREGLO_Q18_FICHA_PROPIA.md)). Aplicada y probada en QA el mismo día.

### Dos avisos sobre cargos

- **Cargo sin ficha de empleado:** si la cuenta tiene cargo pero no está unida a una ficha de
  empleado, el programa sale vacío y no dice por qué. Hay que avisar: «Tu cuenta no está unida a una
  ficha de empleado de este local. Pídele al propietario que la una.» Hecho en la rama como Q23
  ([40](40_ARREGLO_Q23_AVISOS_Y_TEXTOS.md)).
- **Encargado sin Mermas:** de serie, el servidor no deja al Encargado ver Mermas. La aprobación por
  encima del límite solo sirve si el propietario se la activa en Permisos por cargo. Es una decisión
  tuya, no un fallo.

## Observaciones que no se arreglan ahora

- Dos tarjetas a la vez cuando falta la red al entrar. Arreglado en la rama (Q25, [41](41_ARREGLOS_Q24_A_Q30.md)).
- La cabecera «INSTALACIÓN INICIAL» en la primera carga. Arreglado en la rama (Q23, [40](40_ARREGLO_Q23_AVISOS_Y_TEXTOS.md)).
- Al arrancar el programa escribe algunas listas en el servidor aunque no haya cambios. Arreglado en la rama (Q28, [41](41_ARREGLOS_Q24_A_Q30.md)).
- El ticket de QA lleva «qr_fiscal_qa_only / NO_VERIFACTU»: es lo esperado en QA.
- «enviar-notificacion» responde 400 en QA.
- Errores antiguos en la lista de errores del sistema.
- Operación y Gestión, en el menú, por debajo de 48 px. Arreglado en la rama: miden 48 px (Q26, [41](41_ARREGLOS_Q24_A_Q30.md)).
- El borrador del TPV queda en el navegador tras recargar (2 aguas en el navegador de prueba). Es a propósito:
  el pedido sin terminar se guarda 24 horas y se borra si entra otra cuenta (Q27, [41](41_ARREGLOS_Q24_A_Q30.md)).
- Un solo arqueo por día y local: en un segundo turno, «Guardar arqueo» no guarda. El cierre de la
  sesión sí guarda su conteo. Arreglado en la rama como Q22 ([39](39_ARREGLO_Q22_ARQUEO_POR_SESION.md)): un
  arqueo por sesión de caja y día. Falta aplicarlo en QA.
- El servidor escribe «La sesion tiene conteo…» sin tilde. Arreglado en la rama: el programa pone la tilde (Q23).
- Caja y el historial de arqueos no tienen exportar. Inventario ciego sí (PDF y WhatsApp). Arreglado en la
  rama: «Exportar CSV» en los dos (Q24, [41](41_ARREGLOS_Q24_A_Q30.md)).
- Sin contexto, el mensaje «revisa el acceso» no dice qué falta. Arreglado en la rama (Q23).

## Datos que quedan en QA-A2

Son datos de prueba y se quedan:

- Dos sesiones de caja cerradas (a003a139 y 5c1e9054), con fondo de 50 €.
- Cuatro ventas rápidas de agua de 0,99 €.
- Un arqueo de −2,97 € con nota.
- Tres cierres (c9939e7b reabierto, 118e5b71 y ff800840).
- Guardados del catálogo al arrancar.

La sesión 42a7063b de QA-A1 no se tocó.

Para probar los cargos se unió un momento la cuenta de pruebas a una ficha de empleado de prueba ya
dada de baja (qaf1cajero20261212). Al acabar se quitó la unión y la ficha volvió a baja.

## Al terminar

- La cuenta de pruebas volvió a Propietario con todos los locales y después se desactivó: acceso
  cerrado hasta 2100, contraseña cambiada por una al azar, perfil y permiso de empresa inactivos y
  sesiones borradas.
- La contraseña se borró del equipo de trabajo.

### Foto de QA antes y después

| Dato | Antes | Después | |
|---|---|---|---|
| Existencias de QA-A1 | cabe32fb… | cabe32fb… | Igual |
| Movimientos de QA-A1 | 1.588 | 1.588 | Igual |
| Registros de QA-A1 | 899 | 899 | Igual |
| Pagos de QA-A1 | 98 | 98 (misma huella) | Igual |
| Sesión 42a7063b de QA-A1 | Cierre provisional | Cierre provisional | Igual |
| Datos de la empresa guardados en el servidor | 3d6dca3d… | 3d6dca3d… | Igual |
| Albaranes, lotes y fichajes | 11, 4 y 10 | 11, 4 y 10 | Igual |
| Apariencia | Órbita, revisión 42 | Órbita, revisión 42 | Igual |
| Movimientos de QA-A2 | 120 | 124 | Las 4 ventas de agua |
| Pagos de QA-A2 | 64 | 68 | Los 4 cobros de esas ventas |
| Existencias de QA-A2 | 7780a61a… | a89c54a6… | 4 aguas menos |
| Último movimiento | 1890 | 1895 | 1891 y 1893 a 1895 son las ventas; el 1892 es la venta que falló a propósito (error 500) y no se guardó |
