# 05 · Auditoría técnica

## Causa raíz de los fallos graves

Hay dos motores de stock. El antiguo (`crearMotorStock`, línea 111772) cambia la memoria del navegador. El nuevo son funciones de servidor. La sincronización (`sincronizarStockPm07`, 102251) sustituye la cifra local por la del servidor. Todo lo que no se migró al motor nuevo se pierde: producción, aceite, encargos, ajuste entre productos, anulación de albarán y recepción directa.

**No hace falta reconstruir.** Hace falta completar la migración y prohibir el motor local cuando hay conexión.

## Resultados por tema

| Tema | Resultado |
|---|---|
| Errores silenciosos | El tipo más grave: operación aceptada que después desaparece. También: sin fila de stock, la venta continúa sin descontar ni avisar (`abc_stock_consumir_linea`, código) |
| Concurrencia en ventas | Buena. PostgreSQL 17: 50 simultáneas sobre 30 → 30 aceptadas, 20 rechazadas, stock 0 |
| Repetición de envíos | Buena. 20 envíos iguales a la vez → 1 descuento |
| Concurrencia en conteos | Defectuosa (INV-06) |
| Decimales | El servidor usa `numeric(18,6)`: correcto. El navegador calcula costes con coma flotante y redondea a 4 decimales |
| Orden de operaciones | Albarán: primero cambia lo local y luego pregunta al servidor (INV-11) |
| Volumen | Descarga de 2.000 movimientos (INV-17); catálogo completo en cada guardado (INV-16) |
| Horarios | UTC sin convertir (INV-20) |
| Sin conexión | Desigual (INV-29) |
| Notificaciones | El aviso de stock bajo lo lanza el navegador. Las ventas que solo pasan por el servidor no lo disparan (código, no probado) |
| Pruebas existentes | Muy amplias (última batería: 426 correctas y 1 fallo esperado; 40 de 40 en PGlite), pero prueban cada pieza, no «hacer, recargar y comprobar» |
| Deuda | `fuente.js`: 140.640 líneas, con copia espejo que hay que mantener igual |

## Lo que no se debe tocar sin motivo

Bloqueo por fila, identificador único por operación, comparación del contenido repetido, control de unidades y reservas.

## Regla técnica propuesta

1. Con conexión, ninguna pantalla usa el motor local.
2. Toda operación lleva identificador único y devuelve el saldo resultante.
3. La pantalla muestra «hecho» solo con respuesta del servidor.
4. Cada operación de stock tiene una prueba «hacer → sincronizar → comprobar».

## Rendimiento

**No evaluable.** Las pantallas de QA cargaron sin errores ni peticiones fallidas, con pocos productos. Antes de comercializar hay que medir con 2.000 productos y 100.000 movimientos.
