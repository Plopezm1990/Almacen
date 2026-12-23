# 12 · Propuesta de rediseño

Se conserva la identidad visual y todo lo que funciona. El rediseño va **después** de arreglar los datos (fases 1 y 2).

## Principios

1. **Lo confirmado se queda.** «Guardando…» hasta que responde el servidor; después «Hecho».
2. **Primero la tarea, después el dato.** Cada cifra lleva a una acción.
3. **Lo que falta se dice.** Nunca «0 €» si no hay coste.
4. **Una palabra por cosa.** Coste, albarán, receta, merma.
5. **De pie y con prisa.** Mínimo 12 px; cifras importantes desde 20 px; botones de 44 px.
6. **El color informa.** Rojo: actuar. Ámbar: revisar. Verde: bien. Siempre con texto o icono.

## Menú

```mermaid
flowchart LR
  I[Inventario] --> H[Hoy]
  I --> P[Productos]
  I --> C[Contar]
  I --> M[Mover: traspaso y merma]
  I --> B[Comprar: pedidos, recibir, proveedores]
  I --> R[Producir: recetas y producción]
  I --> A[Análisis: valor, desviación, lotes]
```

De 12 entradas de almacén y 7 de compras a 7 grupos. Los enlaces antiguos deben seguir funcionando.

## Portada: entenderla en menos de 10 segundos

```text
HOY · Local Centro                                   Actualizado 10:42
┌ Por hacer ────────────────────────────────────────────────┐
│ 3 productos se acaban antes de la próxima entrega  [Pedir]│
│ 2 lotes caducan mañana                             [Ver]  │
│ 1 pedido llega hoy                               [Recibir]│
└───────────────────────────────────────────────────────────┘
 Valor del stock     Merma de la semana    Diferencia último conteo
 1.240 €             38 € (1,9 %)          −12 €
 15 sin coste        +8 € que la anterior  21/12
```

El objetivo de 10 segundos hay que comprobarlo con al menos 5 personas: «¿qué harías ahora?».

| Indicador | Cálculo | Aviso | Disponible |
|---|---|---|---|
| Se acaba pronto | (stock − reservado) ÷ consumo medio diario < días hasta la próxima entrega | Rojo si es menos | Tras INV-12 e INV-17 |
| Caduca pronto | Saldo de lotes con fecha ≤ 3 días | Ámbar; rojo si es hoy | Exacto tras INV-14; ahora estimado |
| Valor del stock | Σ stock × coste, solo productos con coste | Número de productos sin coste | Tras fases 1 y 2 |
| Merma | Σ cantidad × coste del periodo ÷ ventas sin IVA | Si supera el límite del local | Tras INV-19 |
| Diferencia de conteo | Σ (contado − teórico al contar) × coste | Por importe | Tras INV-06 |
| Coste de materia prima | (inventario inicial + compras − inventario final) ÷ ventas sin IVA | Comparado con el objetivo | Necesita dos conteos completos |
| Desviación | Consumo real − consumo teórico por recetas | Los 5 mayores en € | Tras INV-13 |

## Qué ve cada perfil

| Perfil | Portada |
|---|---|
| Propietario | Dinero, desviaciones, comparación entre locales, aprobaciones |
| Encargado | Pedir, recibir, contar, caducidades |
| Cocina | Producir hoy, caduca hoy, registrar merma |
| Cajero/a y Camarero/a | Solo «agotado» y «quedan pocos» en el TPV, sin costes |

## Componentes comunes

| Componente | Uso |
|---|---|
| Selector de producto | Búsqueda, escáner y últimos usados; igual en todas partes |
| Campo de cantidad | Teclado numérico, unidad visible, decimales según producto |
| Estado de guardado | Guardando, hecho, no se pudo (con «Reintentar» seguro) |
| Vacío | Qué es, por qué está vacío y un botón |
| Confirmación | Dice qué cambia: «Harina 72,5 → 62,5 kg» |

## Mensajes

| Ahora | Propuesto |
|---|---|
| precision_cantidad_excedida | «Este producto se cuenta en unidades enteras. Activa los decimales en su ficha.» |
| El mismo albarán no puede confirmarse con contenido distinto | «Este albarán ya entró. Anula la entrada y corrígelo.» |
| INICIO_PREPARACION | «En preparación» |
| Histórico sin cobertura congelada | «Conteo antiguo: no se guardó qué productos incluía.» |

## Cómo sabremos que ha mejorado

Las cifras actuales no se han medido con usuarios; hay que medirlas antes de empezar.

| Tarea | Objetivo |
|---|---|
| Crear un producto básico | < 40 s |
| Registrar una merma | < 15 s |
| Registrar la producción del día | < 20 s |
| Contar 30 productos | < 10 min |
| Dar entrada a un albarán de 10 líneas con foto | < 2 min |
