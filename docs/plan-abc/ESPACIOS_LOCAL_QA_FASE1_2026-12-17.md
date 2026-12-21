# Espacios por local — implementación inicial para QA

Fecha: 17/12/2026  
Rama: `codex/espacios-locales-qa-20261217-v2`  
Base: `release` en `75fd97b644394991acaf5e0018d314ad2d93f52f`

## Objetivo de esta fase

Permitir que cada empresa configure, dentro de cada local, plantas o pisos y espacios con nombre propio. Un espacio puede representar un almacén, una zona de venta o una zona de preparación. La configuración es independiente por empresa y local; no se han usado nombres fijos de una empresa concreta.

La fase prepara la estructura y la pantalla de administración, pero todavía no cambia el consumo autoritativo de stock de las ventas. Las RPC heredadas siguen siendo la fuente de las operaciones actuales hasta completar la integración de salidas, entradas, traspasos, cocina, devoluciones y cierres.

## Entregado

- Migración `20261217065626_espacios_locales_estructura.sql`.
- La migración quedó limitada a estructura, restricciones, RLS y RPC; no copia datos de ningún local automáticamente.
- Carga QA separada y acotada a `QA-EMP-A / QA-A2` en `supabase/qa-only/espacios-locales/01_cargar_compatibilidad_qa_a2.sql`, ejecutada solo en el proyecto QA tras la autorización expresa.
- Tablas `local_plantas`, `local_espacios` y `stock_espacio_saldo`.
- Índices de ámbito y nombres activos únicos por empresa y local.
- RLS de lectura por empresa/local y escrituras directas revocadas para usuarios autenticados.
- Vista `stock_estado_espacio` con `security_invoker`.
- RPC protegidas para crear, editar, desactivar y eliminar espacios, además de crear, editar y desactivar plantas.
- Mapeo inicial compatible: `almacen` pasa a `Almacén general` y `piso` a `Piso de venta`.
- Estado local persistente en `almacen_kv` mediante las claves `plantasLocales` y `espaciosLocales`.
- Presentación inicial compatible en la interfaz para locales sin espacios configurados; la creación persistente de espacios heredados no se ejecuta automáticamente para todos los locales.
- Pantalla `Locales → Espacios` con alta, edición, desactivación, reactivación y eliminación de espacios personalizados.
- Creación de plantas o pisos con nombres elegidos por el propietario, edición, desactivación y reactivación, bloqueando la desactivación si todavía tienen espacios activos.
- En modo sincronizado, la pantalla intenta hidratar plantas y espacios desde `local_plantas` y `local_espacios` dentro del ámbito empresa/local autorizado. Si esas tablas todavía no existen en el entorno, conserva el respaldo local y no genera avisos ni escrituras automáticas.
- Prueba estática `tests/espacios/estructura-contract.mjs`, registrada en el manifiesto CI.

## Decisiones de seguridad

- La migración se aplicó únicamente al proyecto QA `qjqorixtkilwsndqayyx`; no se aplicó a producción.
- La carga inicial no se ejecuta desde la migración: el script QA usa los identificadores explícitos `QA-EMP-A / QA-A2` y `ON CONFLICT DO NOTHING`, y quedó seguida del preflight de igualdad.
- La pantalla conserva la barrera técnica actual de gestión de stock (`private.pm07_puede_gestionar_stock()`). La sustitución completa por permisos de cargos personalizados debe hacerse antes de activar el espacio como fuente autoritativa del stock.
- No se permite escritura directa en las tablas desde el cliente; las altas y cambios pasan por RPC con comprobación de empresa y local.
- Los espacios iniciales heredados se pueden desactivar, pero no se ofrecen para eliminación desde la interfaz.

## Limitaciones conocidas y siguiente fase

1. `stock_espacio_saldo` está preparado y recibe el saldo inicial, pero las ventas todavía consumen el modelo heredado `stock_ubicacion`.
2. Falta integrar una asignación de espacio en productos, entradas, conteos, traspasos, producción, cocina, anulaciones, devoluciones y mermas.
3. Falta persistir el desglose por espacio en los movimientos para que una reversión restaure exactamente el espacio original.
4. Falta cerrar la autorización con el resolver de cargos personalizados antes de habilitar la operación para cargos no propietarios.
5. La verificación de igualdad del piloto QA-A2 ya se ejecutó por empresa, local, producto y cubeta heredada; el resultado fue `ok=true` y cero diferencias. Antes de ampliar el piloto a otros locales habrá que repetirla con un alcance explícito.
6. La migración de producción debe esperar a un PR posterior, con activación gradual y plan de reversión documentado.

## Evidencia ejecutada en la rama

- `node --check source-recovery/fuente-recuperado.js` — correcto.
- `node tests/espacios/estructura-contract.mjs` — correcto.
- El manifiesto y el validador CI están actualizados para una entrada adicional: 451 pruebas, 434 contratos activos.
- La paridad exacta entre `fuente.js` y `source-recovery/fuente-recuperado.js` pasa mediante `python -I source-recovery/recuperar_candidato.py --check`.
- El preview QA de la rama permitió abrir `Gestión → Organización → Locales de la empresa → Espacios`, ver los espacios iniciales y abrir el formulario de creación de planta sin escribir en el servidor.
- Se ha preparado el preflight de igualdad [ESPACIOS_LOCAL_QA_PREFLIGHT_IGUALDAD_2026-12-17.sql](./ESPACIOS_LOCAL_QA_PREFLIGHT_IGUALDAD_2026-12-17.sql). Es de solo lectura y compara por empresa, local, producto y cubeta heredada antes de activar la integración de stock.
- El preflight se ejecutó en QA-A2 con `set transaction read only` y `rollback`: `ok=true`, `cubetas_esperadas=32`, `cubetas_heredadas=32` y `diferencias=0`.
- QA-A1 quedó sin filas en las tres tablas nuevas y sus totales heredados permanecieron iguales a la fotografía previa. El local real de QA-A2 se llama actualmente `Local recuperado`; la protección de la carga usa los IDs de empresa/local, no un nombre editable.
- La migración de endurecimiento administrativo se aplicó en QA y quedó registrada como `20261217212326`; la consulta posterior confirmó las tres funciones con sus firmas esperadas y mantuvo QA-A1 en cero filas nuevas y QA-A2 en 2 espacios y 32 saldos.

## Registro de la iteración administrativa

La revisión de la primera pantalla detectó dos huecos que se han cerrado sin ampliar el alcance de stock:

1. Las plantas creadas solo podían aparecer, pero no editarse ni reactivarse desde la interfaz.
2. La hidratación arrancaba únicamente desde `almacen_kv`, por lo que la configuración persistida en el servidor no se recuperaba al cambiar de dispositivo.

La corrección añade las acciones administrativas y una lectura opcional, acotada a los `empresa_id` y `local_id` ya conocidos por la sesión. La lectura no sustituye todavía a la migración ni a la fuente autoritativa de stock: ante una tabla ausente, una respuesta no autorizada o un error de red se mantiene el estado local.

La auditoría técnica posterior detectó cuatro casos de borde y se corrigieron en la rama:

1. La pantalla de locales no estaba pasando `actualizarPlantaLocal` al gestor de espacios; ahora la edición y la reactivación de plantas usan la acción correcta.
2. Editar un espacio sin planta envía una instrucción explícita para quitar la relación, sin confundirla con “mantener la planta actual”.
3. La reactivación de un espacio inicial desactivado vuelve a estar disponible; la eliminación sigue protegida para los espacios heredados.
4. El servidor rechaza desactivar una planta que conserva espacios activos y elimina las filas de saldo a cero antes de eliminar un espacio sin existencias.

Estos cambios están en `20261217180000_espacios_locales_admin_hardening.sql`. Se aplicaron únicamente en el proyecto QA; Supabase los registró allí como `20261217212326 / espacios_locales_admin_hardening`. Producción no se toca.

## Criterio de cierre de esta fase

Esta fase se considera técnicamente preparada para revisión cuando el build completo y el CI de la rama pasen, el preview permita abrir un local de QA y administrar sus espacios, y la carga acotada tenga un preflight `ok=true` sin modificar producción. Esos criterios ya se cumplen para QA-A2; la integración autoritativa del stock queda expresamente fuera de esta fase.
