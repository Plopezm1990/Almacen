# Ensayo para igualar QA y producción · 2026-12-12

> **Estado (2026-12-12):** **B3, B4 y B5 aplicados en QA**, **B8 y B5 en QA y producción** y **B1 y B2 aplicados en producción** (12/12), todo con autorización del propietario. El programa se publicó el 13/12 (PR #246 en `release`). B5 se aplicó en producción el 13/12: la huella de permisos de los 66 objetos de B5 es ahora la misma en QA y en producción (`77bf581e…`). B6 y B7 se **aplicaron en producción el 13/12**: ver la sección «B6 y B7 para producción». Detalle de B1 y B2: `PLAN_PRODUCCION_B1_B2_2026-12-12.md`.
> En producción solo se ha aplicado B8. Para cada bloque pendiente hace falta autorización expresa.

## Cómo se ha hecho

1. Se extrajo, sólo con lecturas, la estructura completa de los dos proyectos: 480 funciones en producción y 538 en QA, además de tablas, columnas, restricciones, índices, disparadores, políticas y permisos.
2. Se montaron dos copias locales en PostgreSQL 17:
   - `prod_copia`: idéntica a producción en las 480 funciones (mismo texto exacto), tablas, índices, políticas y permisos;
   - `qa_copia`: la de QA, con la misma fidelidad.
3. Se decidió, objeto por objeto, qué versión es la buena. No siempre gana QA:
   - **los arreglos de TPV y caja y las funciones nuevas** son mejores en QA;
   - **las funciones base** (permisos, stock, encargos, auditoría) están más reforzadas en producción. QA tiene versiones anteriores.
4. Se generaron 7 bloques SQL (`B1`…`B7`) y se ensayaron:
   - en la copia de producción: B1, B2, B5, B6 y B7;
   - en la copia de QA: B3, B4 y B5.
5. Resultado: **todos los bloques se aplican sin error**. Después, las dos copias son iguales salvo lo que debe ser distinto (ver «Diferencias que quedan a propósito»). El detalle está en `resultado_ensayo_diferencias_restantes.json`.

Cada bloque va dentro de `begin … commit`. Si algo falla al aplicarlo, no se aplica nada de ese bloque.

## Los bloques

| Bloque | Dónde se aplica | Qué hace | Riesgo |
|---|---|---|---|
| **B1** TPV y caja | producción | Lleva a producción los arreglos de caja F5 (cierre provisional v2, finalizar/reabrir cierre, ensayo de cierre con sesión, cerrar cuenta sellando la venta), F1-06 (la venta rápida no manda a cocina), BIZUM, la cocina a10c (validar rutas antes de enviar), el conteo de cierre, las tarifas por horario, el bloqueo de datos de tarjeta (b10) y la lectura de caja por capacidad. Añade las columnas `session_id` (documentos), `requiere_preparacion` (catálogo) y `revision` (conciliaciones). | Medio: cambia el TPV en vivo. Hay que aplicarlo con la versión de la app de esta rama. |
| **B2** Funciones nuevas | producción | Proveedores de pago (b07), liquidaciones y disputas (b09), vales regalo, QR fiscal, ticket por correo, grupos de opciones, tipo de negocio, plano de sala, conteo de cierres (pm12) y vínculos de empleados (pm11, que sustituyen las políticas antiguas de prefiltros). Crea 10 tablas nuevas. | Medio: sobre todo por pm11 (empleados y prefiltros). |
| **B3** Base reforzada | QA | QA recibe las versiones de producción de 23 funciones base (`la_rol`, `la_tiene_empresa`, `la_tiene_local`, validaciones pm07/pm08, stock, encargos, auditoría, devolución de venta…). También recibe 3 funciones que sólo tenía producción (auditoría de 3 y 6 datos, reencolar comandas), las claves a `auth.users`, los índices que faltaban y la identidad de `movimientos_stock`. | Bajo: sólo QA. |
| **B4** Nombres | QA | Renombra en QA índices, políticas y restricciones que son lo mismo que en producción con otro nombre (`pm07_*` pasa a `pm12_prod_*`, etc.). | Muy bajo. |
| **B5** Permisos | los dos | Cada rol se queda con los permisos que tiene en **los dos** entornos (lo más restrictivo): se quitan permisos `MAINTAIN` sobrantes y `service_role` donde producción no lo tiene. Las excepciones son `prefiltros_candidatos` y `membresias_usuario`, que siguen a QA porque van con B2. | Bajo. |
| **B6** Comentarios | producción (opcional) | 110 funciones con el mismo código y distintos comentarios. No cambia ningún comportamiento. | Nulo. |
| **B7** Legado | producción (opcional) | Borra `anular_venta_tpv`, `descontar_stock` y `descontar_stock_carrito`. Sólo puede ejecutarlas el usuario interno `postgres`, no están en el repo y la app no las usa. | Bajo; es un borrado. |

Orden recomendado:
1. B3 y B4 en QA.
2. Repetir las pruebas de QA-A2.
3. B5 en QA.
4. Ya en producción, con autorización: B1 y B2 juntos con el despliegue de la app, después B5, y por último B6 y B7 si se quieren.

## Decisiones que conviene revisar

- **Devolución de venta (`registrar_devolucion_venta_pm09`): gana producción.** La versión de QA rechaza cualquier reembolso dentro de la devolución (`reembolso_devolucion_separado`), pero la app todavía lo envía en la misma llamada. Si se llevara la versión de QA, en producción fallarían las devoluciones con reembolso.
- **Dos fusiones** (código de QA con una protección de producción):
  - `abc_catalogo_guardar_productos`: la versión de QA actualiza la clave `productos` de `almacen_kv` **sin filtrar por empresa**. Se devuelve el filtro `empresa_id = p_empresa_id` que tiene producción. En producción hoy hay una sola fila `productos`, pero con más empresas sería un fallo grave.
  - `abc_reabrir_cierre_provisional`: se mantiene el permiso específico `ABC_CIERRE_REABRIR` de producción, en vez del genérico `ABC_CAJA_OPERAR`. Ese permiso ya existe en el catálogo de capacidades de los dos entornos.
- **Empleados:** la política `pm11_empleados_select_gestion` (producción) se sustituye por `pm13_empleados_select_consulta` (QA, por permisos de cargo). Revisar que los encargados que hoy ven el personal en producción siguen viéndolo.
- **Cocina:** producción usaba «reencolar comandas bloqueadas» (a10b). Con B1 pasa a «validar rutas antes de enviar» (a10c), como QA. La función de reencolar se conserva en los dos entornos, sin uso.

## Comprobaciones con datos reales (sólo lectura)

En **producción**, todas a 0, así que los bloques B1, B2 y B5 no chocarían con los datos:
- precios con más de 8 decimales;
- eventos, efectos, intentos de pago o reembolsos sin datos o con datos de tarjeta;
- auditoría con usuario inexistente;
- perfiles con empleado vacío, inexistente o repetido;
- grupos u opciones con nombre repetido.

En **QA**, todas a 0, así que B3 no chocaría:
- movimientos u operaciones de stock con usuario inexistente;
- membresías incoherentes o repetidas.

## Diferencias que quedan a propósito

- **Sólo en QA:** las herramientas de prueba (`abc_qa_*`, `abc_simular_*`, `abc_preparar_*_qa`, `qa_ping`, `obtener_contexto_operativo_p1_qa_anterior`, `abc_qa_c04_propietario`), `pm05_scope_almacen_kv` y su disparador (sólo para pruebas `qa_pm04`), la tabla `pm29_res` (resultados de ensayos) y las 4 políticas de almacenamiento `qa_storage_*`. Esto incluye el simulador de tarjeta, que sigue sólo en QA.
- **Sólo en producción:** la tabla de respaldo `private.pm27_prod_recovery_20260914`.
- Permisos del esquema `public`: el mismo contenido en distinto orden.

## Archivos

- `B1_…sql` a `B7_…sql`: los bloques, generados desde las definiciones vivas.
- `clasificacion_funciones.json`: qué se ha decidido para cada función distinta.
- `resultado_ensayo_diferencias_restantes.json`: lo que queda distinto tras el ensayo.
- `herramientas/`: los scripts usados para extraer, reconstruir, comparar, generar y ensayar. Usan rutas de trabajo temporales y se dejan como referencia.

No se usan `db push`, `migration repair` ni reaplicaciones automáticas. Estos bloques no son migraciones del repo: si se autorizan, se aplicarán uno a uno y se volverá a comparar en vivo al terminar cada uno.

## Registro de aplicación en QA (2026-12-12)

Antes de empezar se comprobó que las 28 funciones que toca B3 seguían en QA igual que en la copia del ensayo.

**Cómo se aplicó**, cada parte en una transacción propia:
1. B3, parte de estructura: identidad de `movimientos_stock`, claves a `auth.users`, comprobaciones de membresías y 6 índices.
2. B4: cambios de nombre.
3. B3, funciones: en 4 grupos.

Dos intentos se cancelaron sin aplicar nada, porque Supabase pidió confirmación (el bloque contenía `drop` o `delete`) y nadie respondió a tiempo. Se repitieron con la confirmación del propietario.

**Comprobación final:** las 28 funciones tienen en QA exactamente el mismo texto que en producción. Las 2 fusiones tienen el texto previsto: comparación por md5, 28 de 28. Tres funciones de producción usan saltos de línea de Windows, y se aplicaron conservándolos para que el texto coincida.

No se han tocado datos; QA-A1 sigue intacta.

**Para deshacer:** `DESHACER_B3_B4_qa.sql`, probado en la copia local. Devuelve las funciones y los nombres anteriores de QA. La identidad de `movimientos_stock` se deja como está, porque funciona igual que la secuencia anterior.

**Siguiente paso recomendado:** repetir las pruebas de QA-A2 y, después, B5 en QA.

## B6 y B7 para producción (aplicado el 13/12)

- **Aplicado en producción el 13/12** con autorización del propietario: texto subido en 9 trozos con md5 comprobado (total `ecd9baaf…`, 249540 caracteres), candados ANTES y DESPUÉS correctos. Comprobado después (solo lectura): funciones `3858e93c…` / 527, las 3 funciones antiguas ya no existen, permisos de B5 `77bf581e…` (igual que QA), datos intactos (1 empresa, 2 membresías activas, 1 empleado). Queda borrar el esquema temporal `igualar_tmp` (sin uso, sin permisos para nadie).

- Comparación de hoy entre QA y producción (solo lectura): el **código** de todas las funciones comunes ya es igual. Quedan:
  - 110 funciones que solo difieren en comentarios y saltos de línea (en QA algunas llevan finales de línea Windows, CR) → B6;
  - 3 funciones antiguas que solo están en producción (`anular_venta_tpv`, `descontar_stock`, `descontar_stock_carrito`) → B7;
  - 14 funciones que solo están en QA y se quedan allí: las de prueba (`abc_qa_*`, `abc_simular_*`, `*_qa`) y tres históricas (`pm05_scope_almacen_kv`, `qa_ping`, `private.obtener_contexto_operativo_p1_qa_anterior`).
- `APLICAR_B6_B7_produccion.sql`: B6 + B7 en una transacción, con candado de huella antes (producción tras B5, 530 funciones) y después (la ensayada, 527 funciones, `3858e93c…`).
- `DESHACER_B6_B7_produccion.sql`: devuelve las 113 funciones a como estaban el 13/12 tras B5, también con candados.
- Ensayo en la copia fiel de producción: aplicar → deshacer → aplicar, todo correcto; repetir aplicar lo para el candado; permisos de B5 sin cambios (`77bf581e…`); tras aplicar, todas las funciones comunes quedan letra por letra iguales que en QA.
- B7: nada depende de esas 3 funciones; las referencias del repositorio comprueban antes si existen o crean las suyas en bases temporales de prueba.
- Los dos archivos llevan CR a propósito (protegidos en `.gitattributes`). Hay que enviarlos tal cual: al aplicarlos se suben por trozos con comprobación md5, como B2.

