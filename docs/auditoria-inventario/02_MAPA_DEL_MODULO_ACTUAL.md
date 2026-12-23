# 02 · Mapa del módulo actual

## Pantallas

| Zona | Pantallas | Lógica principal |
|---|---|---|
| Almacén | Resumen, Productos, Historial, Inventario ciego, Saldo, Mapa, Traspasos, Reconciliación, Etiquetas, Fichas, Producción, Mermas | `crearLogicaProductos` 112226, `crearLogicaConteos` 112826, `crearLogicaProduccion` 113388, `crearLogicaTraspasos` 118679 |
| Compras | Proveedores, Pedidos, Recepción, Albaranes, Facturas, Devolución, Pagos | `crearLogicaPedidos` 112673, `crearLogicaAlbaranes` 119025 |
| Relacionadas | TPV, Encargos, Cocina, Aceite, Inicio, Informes | `crearLogicaVenta` 114383, `crearLogicaAceite` 119968 |

Los números son líneas de `fuente.js` el 22/12/2026.

## Dónde vive cada dato

```mermaid
flowchart LR
  subgraph Navegador
    UI[Pantallas] --> ML[Motor local]
  end
  subgraph Servidor
    RPC[Funciones de stock] --> SU[(stock_ubicacion)]
    RPC --> MS[(movimientos_stock)]
    RPC --> SO[(stock_operaciones)]
    KV[(almacen_kv: catálogo, pedidos, fichas, producción)]
    AL[(albaranes, facturas, proveedores)]
  end
  UI -->|venta, albarán, traspaso, salida, conteo, devolución| RPC
  ML -.->|solo documento| KV
  UI --> AL
  SU -->|la sincronización sustituye la cifra local| UI
```

## Qué llega al servidor

| Operación | ¿Mueve el stock del servidor? | Prueba |
|---|---|---|
| Venta TPV, anulación, venta repetida | Sí | S17–S19 |
| Albarán confirmado | Sí | S01, S02, S16 |
| Traspaso entre locales | Sí | S20 |
| Salida manual o merma | Sí, en unidades enteras | S04 (falla con decimales) |
| Conteo | Sí, con error si hay ventas intermedias | S24 |
| Devoluciones de cliente y proveedor | Sí, según el código | No simulado |
| **Producción y su anulación** | **No** | S05 |
| **Anular o eliminar albarán** | **No** | S11, S14 |
| **Recibir sin albarán** | **No** | S10 |
| **Entrega de encargo** | **No** | S25 |
| **Aceite** | **No** | S08 |
| **Ajuste entre productos** | **No** | S09 |

## Recorrido de una producción hoy

```mermaid
sequenceDiagram
  participant U as Usuario
  participant N as Navegador
  participant S as Servidor
  U->>N: Producir 190 churros
  N->>N: harina −10, churros +190
  N->>S: guarda la orden (documento)
  Note over S: el stock no cambia
  S-->>N: sincronización: harina 100, churros 0
```

## Estados del stock

Existen: almacén, piso de venta, total, mínimo y reservado por pedidos abiertos. No existen: máximo, stock de seguridad por producto, en tránsito ni bloqueado por alerta.
