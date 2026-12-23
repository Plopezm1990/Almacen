# 07 · Seguridad y permisos

Este repositorio es público. Aquí solo aparece la parte general; el detalle de INV-15 se entrega al propietario por separado.

## Resultado

| Control | Estado |
|---|---|
| Separación por empresa y local | Correcta en las reglas leídas |
| Acceso sin iniciar sesión a funciones de stock | Bloqueado en las revisadas |
| Escritura directa en tablas de stock | Bloqueada: solo mediante funciones |
| Cargo exigido en entradas, salidas y conteos | Sí: Propietario y Encargado |
| Cargo exigido en todas las escrituras de compras y catálogo | **Incompleto** (INV-15) |
| Costes visibles solo para quien los necesita | **Incompleto** |
| Registro de quién hizo cada movimiento | Se guarda; no se muestra |
| Contraseñas filtradas conocidas | La comprobación está desactivada en QA. Producción: no verificado |
| Funciones con privilegios elevados | 311 avisos en el proyecto. Es el diseño elegido; cada una debe comprobar permisos. Solo se han revisado las de este documento |

## Matriz de permisos: hoy

Según `ROLES_EMPLEADO` y las reglas del servidor. No se ha iniciado sesión con cada cargo. El propietario puede ajustar pantallas por cargo. Cocina no es un cargo: se accede con los existentes.

| Acción | Propietario | Encargado | Cajero/a | Camarero/a |
|---|:-:|:-:|:-:|:-:|
| Vender | ✅ | ✅ | ✅ | ✅ |
| Ver productos y stock | ✅ | ✅ | Pantalla no | Pantalla no |
| Crear y editar productos | ✅ | ✅ | Pantalla no | Pantalla no |
| Recibir albarán | ✅ | ✅ | ❌ | ❌ |
| Contar | ✅ | ✅ | Pantalla no | Pantalla no |
| Aplicar conteo | ✅ | ✅ | ❌ | ❌ |
| Merma o salida | ✅ | ✅ | ❌ | ❌ |
| Traspasar | ✅ | ✅ | Pantalla no | Pantalla no |

«Pantalla no» = no aparece en su menú; no se ha comprobado qué respondería el servidor. Churrero/a, Básico y Estándar están retirados para altas nuevas.

## Matriz recomendada

| Acción | Propietario | Encargado | Cocina | Cajero/a | Camarero/a |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver costes y márgenes | ✅ | Configurable | ❌ | ❌ | ❌ |
| Producir | ✅ | ✅ | ✅ | ❌ | ❌ |
| Registrar merma | ✅ | ✅ | ✅ hasta un límite | ❌ | ❌ |
| Aprobar merma alta | ✅ | Configurable | ❌ | ❌ | ❌ |
| Contar a ciegas | ✅ | ✅ | ✅ | Configurable | ❌ |
| Aplicar conteo | ✅ | ✅ (otra persona) | ❌ | ❌ | ❌ |
| Anular albarán | ✅ | ✅ con motivo | ❌ | ❌ | ❌ |
| Cambiar proveedor | ✅ | ✅ | ❌ | ❌ | ❌ |
| Bloquear un lote | ✅ | ✅ | Solo avisar | ❌ | ❌ |

## Fraude y errores internos

Principio recomendado: **quien cuenta no aprueba su propio ajuste**. En un local con una sola persona se permite, pero queda señalado.
