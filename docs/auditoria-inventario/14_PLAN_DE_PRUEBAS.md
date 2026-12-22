# 14 · Plan de pruebas

## Simulación realizada: una churrería ficticia

22/12/2026, con datos inventados y una base de datos local. **No se usó ni QA ni producción.**

**Qué era real:** las funciones de pantalla extraídas de `fuente.js` y las funciones de stock del servidor, con la misma huella que en QA y producción.

**Qué era simulado:** permisos, zonas de almacén, bloqueos auxiliares, el guardado del catálogo (escritura directa) y la red. No se usó el navegador. En S25 el servidor local no tenía `registrar_encargo`; por eso se comprobó aparte, leyendo la función de QA, que no toca el stock.

| Caso | Situación | Esperado | Real | Resultado | Hallazgo |
|---|---|---|---|---|---|
| S01 | Entran 4 sacos de 25 kg de harina | 100 kg en pantalla y en servidor | confirmado; pantalla 100, servidor 100 | ✅ |  |
| S02 | Bebida comprada por caja: 2 cajas de 24 | 48 unidades | confirmado; servidor 48 | ✅ |  |
| S03 | Entran 12,5 kg de chocolate (producto creado desde la app en «kg») | 12,5 kg | ERROR: No se pudo confirmar la recepción en servidor: precision_cantidad_excedida; pantalla 0, servidor 0 | ❌ | INV-02 |
| S04 | Merma de 250 g de chocolate (0,25 kg) | salen 0,25 kg | ERROR cantidad_invalida | ❌ | INV-02 |
| S05 | Producir 190 churros con 10 kg de harina y recargar | harina 90, churros 190 | Tras sincronizar: harina 100, churros 0; la orden queda guardada | ❌ | INV-01 |
| S06 | Vender 6 churros de los 190 recién producidos | venta correcta | venta directa: ERROR stock_insuficiente | ❌ | INV-01 |
| S07 | Vender un producto con receta descuenta sus ingredientes | baja el ingrediente | Al vender solo cambia el producto vendido | ❌ | INV-13 |
| S08 | Cambio de aceite: 25 L (1 garrafa) y recargar | aceite 5 | registrado; justo después 5, tras sincronizar 6; registro de aceite guardado: 1 | ❌ | INV-07 |
| S09 | Ajuste entre productos (−5 harina, +10 agua) y recargar | harina −5, agua +10 y se mantiene | aceptado; justo después 95,57; tras sincronizar 100,47; gasto económico creado: 1 (2 €) | ❌ | INV-08 |
| S10 | «Recibir sin albarán» un pedido de 24 aguas y recargar | 71 | recibido; llamadas al servidor: 0; justo después 71; servidor 47; tras sincronizar 47; pedido queda «Recibido» | ❌ | INV-04 |
| S11 | Anular un albarán de 48 aguas y recargar | 47 | justo después 47; servidor 95; tras sincronizar 95 | ❌ | INV-03 |
| S12 | Corregir ese albarán a 1 caja y volver a confirmarlo | 71 | ERROR: El mismo albarán no puede confirmarse con contenido distinto.; servidor 95 | ❌ | INV-03 |
| S13 | El usuario se rinde y crea un albarán nuevo con la caja correcta | 71 | confirmado; servidor 119 (sobran 48) | ❌ | INV-03 |
| S14 | Eliminar un albarán confirmado y recargar | 119 (o impedirlo) | El albarán desaparece y el stock sigue en 143 | ❌ | INV-03 |
| S15 | Se corta la conexión al confirmar un albarán con precio 9 € | ni stock ni coste cambian | ERROR: No se pudo confirmar la recepción en servidor: sin red; coste 0.25 → 1.5075 (tras sincronizar 1.5075); stock en pantalla 167, tras sincronizar 143 | ❌ | INV-11 |
| S16 | Reintentar el mismo albarán con conexión | entra una sola vez: 167 | confirmado; servidor 167 | ✅ |  |
| S17 | La misma venta enviada dos veces (doble pulsación o reintento) | 164 | ok / repetida; servidor 164 | ✅ |  |
| S18 | Vender más de lo que hay | se rechaza y no queda negativo | ERROR stock_insuficiente | ✅ |  |
| S19 | Anular una venta, y anularla otra vez | vuelve a 167 una sola vez | ok; 167; segunda: venta_stock_ya_revertida; servidor 167 | ✅ |  |
| S20 | Traspasar 10 aguas al otro local | origen 157, destino 10 | ok; origen 157, destino 10 | ✅ |  |
| S21 | Cambiar el stock mínimo de 0 a 30 en la ficha y recargar | 30 | justo después 30; tras sincronizar 0 | ❌ | INV-12 |
| S22 | Suma de movimientos = stock (producto creado con stock inicial 6) | iguales | movimientos 0, stock 6 | ❌ | INV-10 |
| S23 | Reconciliación detecta ese descuadre | lo señala | Responde «OK, diferencia 0» | ❌ | INV-09 |
| S24 | Contar 157 aguas (correcto), vender 5 y después aplicar el conteo | queda 152 | aplicado; ajuste que se envía: +5 → quedaría 157 | ❌ | INV-06 |
| S25 | Entregar un encargo de 8 aguas y recargar | 144 | Entregado; tras sincronizar vuelve a 152 | ❌ | INV-05 |

**7 de 25 correctos.** Los casos se eligieron buscando fallos; no son una muestra al azar.

### Concurrencia (PostgreSQL 17 real, local)

| Prueba | Resultado |
|---|---|
| 50 ventas simultáneas con 30 unidades | ✅ 30 aceptadas, 20 rechazadas, stock 0 |
| La misma venta 20 veces a la vez | ✅ Un solo descuento |

### Cómo repetirla

Requiere Node, `acorn` (ruta en la variable `ACORN` si no está instalado en el proyecto) y las dependencias de `tests/f3/a09`.

```bash
node docs/auditoria-inventario/simulacion/jornada.mjs
```

`base.mjs` y `cliente.cjs` son sus piezas. `conc.sh` necesita PostgreSQL 17 y se incluye como referencia: depende de una base temporal ya preparada.

## Lo pedido que no se ha simulado

| Situación | Motivo | Cuándo |
|---|---|---|
| Recepción parcial y mercancía defectuosa de principio a fin | Solo se leyó el código | Antes de cerrar la fase 1 |
| Devolución de cliente y a proveedor | Solo se leyó el código | Fase 1 |
| Producto caducado con su lote | No hay saldo por lote | Fase 4 |
| Desayuno con varios ingredientes | La función no existe (S07) | Fase 4 |
| Cambio de un pedido abierto en el TPV | Solo se leyó el código | Fase 1 |
| Dos personas contando a la vez | No simulado | Fase 1 |
| Todos los cargos en pantalla | Una sola cuenta de pruebas | Fase 1 |
| Teléfonos reales, impresora y lector | No disponibles aquí | Fase 8 |

## Pruebas por fase

| Nivel | Qué | Cuándo |
|---|---|---|
| Unidad | Conversiones, costes, redondeos | Cada cambio |
| Base de datos | Función, permiso por cargo, repetición, reverso | Cada migración |
| Ida y vuelta | Hacer → sincronizar → comprobar, en **cada** operación | Cada entrega |
| Concurrencia | Ventas, conteo y recepción a la vez | Fases 1, 2 y 4 |
| Navegador | Recorridos completos con cada cargo | Cada fase |
| Carga | 2.000 y 5.000 productos; 100.000 movimientos | Fases 4 y 8 |
| Personas | 5 usuarios, tareas con cronómetro | Fase 5 |
| Piloto | 3 locales, 8 semanas | Fase 8 |

## Criterios para dar el módulo por bueno

- Los 25 casos en verde y los no simulados, añadidos.
- Suma de movimientos = stock en el 100 % de los productos, comprobado cada noche.
- Ningún hallazgo P0 o P1 abierto.
- Diferencia de conteo explicada por movimientos registrados en el piloto.
- Una retirada de lote simulada resuelta en menos de 5 minutos.
