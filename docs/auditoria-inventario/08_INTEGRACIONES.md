# 08 · Integraciones

| Módulo | Conexión con inventario | Estado |
|---|---|---|
| TPV | Reserva, consumo y reverso en servidor | Existe; probado en parte (S17–S19) |
| Cocina | El stock se consume al empezar a preparar o al cobrar | Existe; las mermas no suman (INV-19) |
| Encargos | Entrega | Defectuoso (INV-05) |
| Compras | Albarán | Existe; falla la anulación y la recepción directa (INV-03, INV-04) |
| Proveedores | Plazo y reparto en sugerencias | Existe |
| Escandallos | Coste y margen | Existe; no descuentan (INV-13) |
| Producción | Ingredientes y elaborados | Defectuoso (INV-01) |
| Facturación y pagos | Factura ligada a albaranes; evita doble deuda | Existe; no simulado |
| Contabilidad externa | Exportación de inventario o compras | Falta |
| Informes | ABC, rotación | Incompleto (INV-17) |
| Empleados y cargos | Permisos | Incompleto (INV-15) |
| Locales | Traspasos | Existe (S20) |
| Delivery (plataformas externas) | — | No verificado en esta auditoría |
| Administración de la plataforma | Aislamiento por empresa | Existe |

## Qué ocurre en cada caso

| Situación | Resultado |
|---|---|
| Venta | Descuenta el producto vendido, primero del piso de venta y luego del almacén |
| Dos cajas a la vez | Correcto: no vende lo que no hay |
| Misma venta enviada otra vez | Correcto: descuenta una vez |
| Anular una venta directa | Correcto: repone una vez; la segunda se rechaza |
| Anular un tique completo del TPV | Función distinta; no simulada aquí |
| Cancelar una línea ya preparada | El servidor distingue reponer y merma (código) |
| Cambiar un pedido abierto | Ajusta la reserva por línea (código, no simulado) |
| Producto sin fila de stock | Se vende sin descontar ni avisar (código) |
| Elaborado producido hoy | Puede rechazarse por falta de stock (S06) |

## Regla para no contar dos veces

```mermaid
flowchart TD
  V[Se vende un producto] --> Q{¿Cómo se prepara?}
  Q -->|Se fabrica antes| A[Descuenta el elaborado]
  Q -->|Al momento| B[Descuenta ingredientes de la receta]
  Q -->|Se compra hecho| C[Descuenta el producto]
  P[Producción] --> D[Descuenta ingredientes y suma elaborado]
  A -.-> D
```

Cada producto tiene una sola forma. Así, los ingredientes de un churro fabricado por la mañana no vuelven a descontarse al venderlo.
