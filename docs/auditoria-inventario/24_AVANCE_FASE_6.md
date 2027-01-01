# Avance de la fase 6 de inventario

Plan: [23_PLAN_FASE_6.md](23_PLAN_FASE_6.md).

| Entrega | Qué es | Estado |
|---|---|---|
| 1 | Reposición que resta lo ya pedido (INV-26) | Hecha en la rama. Prueba `tests/inventario/f6e1-reposicion-runtime.mjs` en verde. Sin migración. |
| 2 | Resumen diario al móvil | En curso |
| 3 | Lector de códigos en iPhone y Android | Pendiente |

## Entrega 1: reposición

- «Pide ya» ahora resta lo pendiente de los pedidos abiertos (lo pedido menos lo recibido) y lo reservado para
  encargos que se entregan antes de la próxima entrega del proveedor.
- Un producto con pedido abierto ya no desaparece: si lo pedido llega a tiempo, sale en la tarjeta nueva
  «Ya pedido, cubre». Si no llega, sale en «Pide ya» solo con lo que falta.
- Cada fila explica la cuenta en una frase. Ejemplo: «Gastas 2 kg al día. Hasta la entrega (3 días) y 7 días
  más: 20 kg. Tienes 4 kg. Faltan 16 kg: 3 cajas de 6 kg (18 kg).»
- Versión del programa en la rama: `fuente.js?v=f6e1-20270101`.
- Batería: todas las pruebas en verde después de añadir la versión nueva a las listas de versiones.
- Marcha atrás: volver al commit anterior del programa. No toca la base de datos.
