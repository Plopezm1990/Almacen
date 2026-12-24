# Plan de la fase 4 del inventario: completar funcionalidades

Preparado el 23/12/2026, después de publicar la fase 3. Concreta la fase 4 de
[13_PLAN_DE_IMPLEMENTACION.md](13_PLAN_DE_IMPLEMENTACION.md#fase-4--completar-funcionalidades) con
lo que hay hoy en el código y en las bases (consultas de solo lectura).

**Objetivo:** que el inventario haga lo que un restaurante espera: dar de alta el catálogo de golpe,
crecer a muchos productos y locales, descontar los ingredientes al vender, seguir los lotes y
comparar proveedores.

**Tamaño:** 8 tareas, 260–384 horas. Es la fase de más riesgo del plan, así que va en **6 entregas**.
Cada entrega se publica sola, con su autorización, como las fases 1 a 3: prueba que falla primero →
código → PGlite y pantalla → QA-A2 en el navegador → paquete con comprobaciones de solo lectura y
«deshacer» → producción.

## Punto de partida (23/12/2026)

| Dato | QA | Producción |
|---|---|---|
| Empresas con catálogo (`almacen_kv` → `productos`) | 12 | 1 |
| Productos en el catálogo más grande | 40 | 11 |
| Fichas de coste guardadas | 1 empresa | Ninguna |
| Límite de la lista de productos | 2.000 por empresa (`abc_productos_guardar_lista`) | Igual |
| Recetas en el servidor | No: el navegador manda los ingredientes al producir (INV-01) | Igual |
| Lote en las ventas | No | No |

**Conclusión práctica.** Producción tiene muy pocos datos. Es el mejor momento para cambiar cómo se
guarda el catálogo (entrega 3): la copia a las tablas nuevas es pequeña y fácil de comprobar. Cuantos
más negocios entren, más cara y arriesgada será esa migración.

## Las 6 entregas

| # | Entrega | Tareas | Horas | Riesgo | Toca la caja |
|---|---|---|---|---|---|
| 1 | Importar y exportar productos | [INV-25](11_ERRORES_Y_RIESGOS.md#inv-25) | 20–28 | Bajo | No |
| 2 | Motor de stock en su propio archivo | [INV-31](11_ERRORES_Y_RIESGOS.md#inv-31) | 40–60 | Medio | No |
| 3 | Catálogo en tablas, sin límite de 2.000 | [INV-16](11_ERRORES_Y_RIESGOS.md#inv-16), [INV-30](11_ERRORES_Y_RIESGOS.md#inv-30), [INV-35](11_ERRORES_Y_RIESGOS.md#inv-35) | 104–156 | Alto | Lee el catálogo |
| 4 | Recetas que se descuentan al vender | [INV-13](11_ERRORES_Y_RIESGOS.md#inv-13) | 40–60 | Alto | Sí |
| 5 | Lotes con saldo y retirada | [INV-14](11_ERRORES_Y_RIESGOS.md#inv-14) | 40–56 | Medio | No |
| 6 | Comparador de proveedores | [INV-27](11_ERRORES_Y_RIESGOS.md#inv-27) | 16–24 | Bajo | No |

El orden sigue el plan general: primero lo que no rompe nada (1 y 2), después la base que necesitan
las demás (3), y al final lo que se apoya en ella (4, 5 y 6).

### Entrega 1 · Importar y exportar productos (INV-25)

- **Qué.** En Productos: «Importar» desde CSV o Excel y «Exportar».
  - Antes de guardar, una vista previa fila a fila: nuevas, cambios, duplicadas (mismo nombre o
    EAN) y con error. Cada error se explica en su fila.
  - Importar dos veces el mismo fichero no duplica nada.
  - Columnas: nombre, categoría, unidad, decimales (INV-02), coste, precio, IVA, mínimo, EAN, local.
- **Cómo.** Solo pantalla: guarda por el camino de hoy (`abc_productos_guardar_lista`). Respeta el
  límite de 2.000 hasta la entrega 3 y avisa si el fichero lo pasa.
- **Pruebas.** Fichero con errores, duplicados, decimales con coma, acentos, 300 filas (< 10 min) y
  repetir la importación.
- **Producción.** Solo programa; sin migración.

### Entrega 2 · Motor de stock en su propio archivo (INV-31)

- **Qué.** Sacar de `fuente.js` las funciones de cálculo de stock, como ya se hizo con
  `pm12-stock-atomico-v1.js`. Sin cambiar lo que hacen.
  - Cálculo de cantidades, conversión de unidades, saldo por espacio, sincronización tras cada
    operación y textos de error.
  - Archivo nuevo `inventario-motor-stock-v1.js`, cargado antes de `fuente.js`.
- **Por qué ahora.** Las entregas 3 a 5 cambian justo esas funciones. Con ellas aparte y con sus
  pruebas, cada cambio es más corto y se ve mejor qué se rompe.
- **Pruebas.** Pruebas unitarias del archivo nuevo, más toda la batería, que debe seguir igual.
- **Producción.** Solo programa; sin migración. Marcha atrás: volver a la versión anterior.

### Entrega 3 · Catálogo en tablas (INV-16, INV-30, INV-35)

- **Qué.**
  - Tabla de productos de la empresa y tabla por local (precio, mínimo, activo). Guardar un
    producto ya no reescribe la lista entera.
  - Claves foráneas para que no haya stock de un producto que no existe (INV-30).
  - Aviso de duplicado al crear (por nombre o EAN) y «Fusionar» que junta stock e historial (INV-35).
- **Cómo, en pasos que se pueden parar:**
  1. Tablas nuevas y copia desde `almacen_kv`. Mientras tanto, cada guardado escribe en los dos
     sitios.
  2. Lectura doble: la pantalla lee de los dos y avisa si no coinciden. Así hasta que coincidan en
     todos los locales.
  3. Interruptor por local para leer solo de las tablas.
  4. Al final, `almacen_kv` → `productos` queda solo como copia de seguridad.
     **Cambiado el 24/12/2026 tras medirlo:** no compensa (leer el catálogo de la tabla es el doble de
     lento y habría que cambiar ocho funciones del servidor). El límite real estaba en la copia del
     equipo y se arregló en el paso 5. Detalle en [20_AVANCE_FASE_4.md](20_AVANCE_FASE_4.md).
- **Pruebas.**
  - 5.000 productos.
  - Dos personas editando a la vez productos distintos: ninguna pisa a la otra.
  - Consulta de huérfanos = 0.
  - Caja: el tiempo de venta no empeora.
- **Producción.** Migración con comprobación previa y posterior. «Deshacer» = apagar el
  interruptor (se vuelve a leer `almacen_kv`, que sigue al día).

### Entrega 4 · Recetas que se descuentan al vender (INV-13)

- **Qué.**
  - Cada producto con ficha se marca como «se fabrica antes» (se descuenta al producir, como hoy)
    o «se prepara al momento» (al venderlo se descuentan sus ingredientes).
  - La receta pasa a guardarse en el servidor.
  - La venta guarda una copia de la receta usada, para que cambiar la receta luego no altere ventas
    pasadas.
- **Regla de oro: nunca impedir cobrar.** Si falta un ingrediente, la venta se cobra igual, el
  ingrediente queda en negativo y sale un aviso. Anular la venta repone los ingredientes una sola
  vez. Lo fabricado antes no se descuenta dos veces.
- **Pruebas.**
  - Ventas simultáneas.
  - Anulación y reembolso.
  - Receta cambiada entre la venta y la anulación.
  - Desayuno con varios ingredientes (S07).
  - Medir el tiempo de cobro antes y después.
- **Producción.** Interruptor por local, apagado al publicar. El Propietario lo enciende cuando sus
  fichas estén bien.

### Entrega 5 · Lotes con saldo y retirada (INV-14)

- **Qué.**
  - Saldo real por lote en el servidor; cada salida consume primero lo que antes caduca (FEFO).
  - Buscador «este lote»: proveedor, fecha, cuánto queda y en qué producciones o ventas se usó.
  - «Bloquear lote»: no se puede usar y avisa en caja si se intenta.
- **Pruebas.** Simulacro de retirada: dado un lote, toda su información en menos de 1 minuto.
  Producto con varios lotes y caducidades.
- **Producción.** Migración. Los lotes ya recibidos arrancan con el saldo que se estima hoy, marcado
  como «estimado».

### Entrega 6 · Comparador de proveedores (INV-27)

- **Qué.** Tabla producto–proveedor–precio–fecha, alimentada por cada recepción. Vista comparada
  por unidad útil (€/kg, €/l, €/unidad), aunque uno venda en cajas y otro a granel.
- **Pruebas.** Cajas y kilos distintos; precio que cambia con el tiempo.
- **Producción.** Migración pequeña y pantalla.

## Reglas que se mantienen

- Pruebas primero; QA-A1 no se toca; la prueba en el navegador se hace en QA-A2 con la cuenta de
  pruebas, que se reactiva solo para la prueba y se desactiva al terminar.
- Cada entrega que toque la base lleva su paquete en
  `supabase/production-migrations/inventario-fase4/`, con su comprobación previa y posterior (solo
  lectura) y su «deshacer». Nada de `db push` ni `migration repair`.
- Producción solo con autorización expresa, entrega por entrega.
- La lección de la fase 3: las pruebas PGlite dan a authenticated solo los permisos que tiene en QA y
  producción, para que los fallos de permisos se vean antes de llegar al navegador.

## Decisiones que te tocarán

- **Entrega 4:** confirmar la regla «nunca impedir cobrar» (vender aunque el ingrediente quede en
  negativo, con aviso). La alternativa del informe, calcular el consumo una vez al día, es más barata
  pero no da el stock al momento.
- **Entrega 3:** cuándo encender el interruptor en producción, después de ver que la lectura doble
  coincide.
