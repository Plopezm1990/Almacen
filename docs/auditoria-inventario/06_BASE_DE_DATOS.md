# 06 · Base de datos

```mermaid
erDiagram
  STOCK_OPERACIONES ||--o{ MOVIMIENTOS_STOCK : genera
  MOVIMIENTOS_STOCK |o--o| MOVIMIENTOS_STOCK : "revierte a"
  STOCK_UBICACION }o..o{ MOVIMIENTOS_STOCK : "sin relación declarada"
  ALMACEN_KV }o..o{ STOCK_UBICACION : "producto_id, sin relación declarada"
  PROVEEDORES_EMPRESA }o..o{ ALBARANES_EMPRESA : "dentro del JSON"
```

## Tablas

| Tabla | Bien | Problema |
|---|---|---|
| `stock_ubicacion` | Clave empresa + local + producto; impide negativos | Sin claves foráneas; el mínimo no se puede actualizar desde la ficha |
| `movimientos_stock` | Signos comprobados, reverso único, índice por producto y fecha | Falta saldo inicial; diez tipos, ninguno para producción o consumo interno |
| `stock_operaciones` | Impide repetir una operación | Contenido en JSON difícil de auditar |
| `abc_stock_lineas` | Estados reservada, consumida, merma, revertida, cancelada | Sin receta |
| `almacen_kv` | Sencillo | Catálogo entero en una fila; máximo 2.000 |
| `albaranes_empresa`, `facturas_directas_empresa` | Protegidas por cargo | Líneas y lotes dentro de JSON |

## Coherencia entre QA y producción

Se comparó la huella del cuerpo de las 43 funciones de stock, mermas y devoluciones: **las 43 son idénticas en QA y producción** (22/12/2026). Los fallos existen, por tanto, en las dos. Producción contiene hoy 11 productos, 9 movimientos y 1 albarán.

## Asesor de Supabase (QA, 22/12/2026)

- 193 claves foráneas sin índice en todo el proyecto; 16 avisos afectan a tablas de catálogo, stock o conteos. Es informativo: hay que medir antes de crear índices.
- 22 índices sin uso; no conviene borrarlos con tan poco tráfico.

## Modelo recomendado (por etapas)

```mermaid
erDiagram
  PRODUCTO ||--o{ PRODUCTO_LOCAL : "precio, mínimo, decimales"
  PRODUCTO ||--o{ PRODUCTO_PROVEEDOR : "formato, precio, fecha"
  PRODUCTO ||--o{ RECETA_LINEA : "ingrediente"
  RECETA_VERSION ||--|{ RECETA_LINEA : contiene
  PRODUCTO_LOCAL ||--o{ LOTE_SALDO : "lote, caducidad, cantidad"
  ORDEN_PRODUCCION }o--|| RECETA_VERSION : usa
  MOVIMIENTO }o--o| LOTE_SALDO : afecta
```

Orden: primero nuevos tipos de movimiento (fases 1 y 2), después recetas y lotes, y al final el catálogo. Cada paso conserva lo anterior y tiene marcha atrás.
