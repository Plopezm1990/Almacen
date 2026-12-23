# 01 · Resumen ejecutivo

Auditoría del módulo de Inventario de L&A Suite. 22/12/2026. No se ha cambiado el programa ni ningún dato real.

## Conclusión en una frase

**El inventario todavía no está listo para un negocio real.** La parte de ventas, traspasos y albaranes normales es sólida, pero seis operaciones diarias dan por hecho algo que después se pierde o se calcula mal.

## Qué pasa, en palabras sencillas

El programa guarda el stock en dos sitios: en tu aparato y en el servidor. Manda el del servidor. Algunas pantallas solo cambian el de tu aparato. Dicen «hecho», pero al recargar la cifra vuelve a la de antes.

| Lo que haces | Lo que debería pasar | Lo que pasa hoy |
|---|---|---|
| Produces 190 churros con 10 kg de harina | Bajan 10 kg y suben 190 churros | Al recargar, ni bajan ni suben |
| Recibes 12,5 kg de chocolate | Entran 12,5 kg | Lo rechaza: el producto no admite decimales y la pantalla no deja cambiarlo |
| Te equivocas en un albarán y lo anulas | La mercancía sale | Se queda dentro; al repetirlo, entra dos veces |
| Recibes un pedido «sin albarán» | Entra la mercancía | El pedido se cierra, pero no entra nada |
| Entregas un encargo | Baja el stock | No baja |
| Cuentas con el local abierto | El conteo corrige | El conteo borra las ventas hechas desde que contaste |

La pantalla que debería avisar de estos descuadres (Reconciliación) responde siempre «todo correcto».

Preparé una jornada ficticia de churrería con 25 situaciones, usando el código real del programa. **7 salieron bien y 18 mal.** Elegí a propósito los puntos dudosos: no significa que falle el 72 % del programa.

## Lo que ya funciona bien

- 50 ventas a la vez con 30 unidades: se venden 30 y se rechazan 20. Nunca queda en negativo.
- La misma venta enviada 20 veces se descuenta una sola vez.
- Anular una venta repone el stock una sola vez.
- Traspaso entre locales, compra por cajas y sacos, y reintento de un albarán tras un corte.
- Conteo ciego, lectura de albaranes con foto, avisos de cambio de precio, control de alérgenos y cruce pedido–albarán.

## Notas (0 a 10)

| Área | Nota | Por qué |
|---|---:|---|
| Funcionalidad | 6 | Muchas funciones; faltan receta en la venta, retirada por lote e importación |
| Diseño visual | 6 | Coherente en general; quedan pantallas con otro estilo |
| Experiencia de usuario | 5 | Formularios de 16 a 25 campos; mensajes técnicos |
| Facilidad de uso | 5 | Nombres distintos para lo mismo; selectores sin buscador |
| Rendimiento | No evaluable | Solo medido con pocos datos |
| Arquitectura | 4 | Dos fuentes de stock; un archivo de 140.640 líneas |
| Base de datos | 6 | Motor de stock bueno; catálogo en una sola lista |
| Seguridad | 6 | Acceso aislado por empresa; permisos por cargo mejorables |
| Escalabilidad | 4 | Máximo de 2.000 productos por empresa |
| Automatización | 4 | Hay lectura con IA y sugerencias simples |
| Integraciones | 4 | TPV bien; producción, encargos y aceite sin conectar |
| Fiabilidad | 3 | Seis operaciones confirman algo que no se conserva o se calcula mal |
| Control financiero | 4 | Coste alterable por un fallo de red; sin consumo teórico |
| Adaptación a hostelería | 5 | Bien pensado; fallan kilos y producción |
| Preparación para comercialización | 3 | No debe venderse sin la fase 1 |

**Media de las 14 áreas evaluadas: 4,6.** Alcanzable: **8 a 8,5**, si se completan las fases 1 a 5, tres locales piloto cuadran sus conteos durante 8 semanas y se prueba con volumen real.

## Las 15 preguntas

1. **¿Está preparado para un negocio real?** No, hasta cerrar la fase 1. En producción hay 11 productos y ninguna orden de producción guardada, así que ese fallo no ha causado daño todavía.
2. **¿Se puede confiar en las cantidades?** En productos por unidades que solo se compran con albarán, se venden y se traspasan, sí. En materias primas, elaborados, aceite y encargos, no.
3. **¿Hay errores que cuesten dinero?** Sí: albaranes que entran dos veces, coste cambiado al fallar la red, gasto creado por un ajuste que no se conserva y pérdidas que el conteo oculta.
4. **¿Qué falta que sea imprescindible?** Decimales, producción real, corregir albaranes, descuento de receta, lotes con retirada e importación de productos.
5. **¿Qué sobra?** Reconciliación mientras no calcule, uno de los dos formularios de merma y el borrado de albaranes confirmados.
6. **¿Qué hace perder tiempo?** Altas largas, listas sin buscador, crear productos uno a uno y repetir lo que se perdió.
7. **¿Qué cambiaría como propietario?** La portada: qué me falta, qué caduca, cuánto he perdido y cuánto vale lo que tengo.
8. **¿Como director técnico?** Una sola fuente de stock. Ninguna pantalla cambia cifras sin confirmación del servidor.
9. **¿Como director de diseño?** Tareas cortas, cifras grandes y las mismas palabras en todas partes.
10. **¿Vale para 10, 50 o 100 locales?** 10: al límite, por el máximo de productos. 50 y 100: no con el catálogo actual.
11. **¿Qué lo diferencia?** TPV, fiscalidad, inventario, freidoras y control sanitario españoles en un mismo programa, con lectura de albaranes por foto. Es una ventaja posible, no demostrada: no he usado los programas de la competencia.
12. **¿Qué necesita para ser premium?** Fiabilidad demostrada, consumo teórico frente a real, comparación de proveedores y previsión explicada.
13. **¿Primera intervención y por qué?** «Lo que se confirma, se queda»: INV-04, INV-02, INV-01, INV-03, INV-05 e INV-06. Sin eso, cualquier informe o IA trabaja con datos falsos.
14. **¿Puntuación global actual?** 4,6.
15. **¿Puntuación alcanzable y con qué condiciones?** 8 a 8,5, con las condiciones indicadas en las notas. Es una estimación.

**¿Hay que rehacerlo?** No. El motor del servidor es bueno; hay que conectar a él lo que falta.

## Límites de esta auditoría

- Las pantallas se vieron en la zona de pruebas con un Propietario. No se recorrieron con cada cargo.
- No se midió el rendimiento con muchos datos ni se probó en teléfonos físicos.
- La competencia se ha comparado con sus webs oficiales, no usando sus programas.
- La normativa es orientativa y debe confirmarla un asesor sanitario.
