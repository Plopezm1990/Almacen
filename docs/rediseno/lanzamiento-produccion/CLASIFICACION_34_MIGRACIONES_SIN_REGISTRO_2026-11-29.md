# Clasificación de las 34 migraciones de `release` sin registro en producción · 29/11/2026

Método: para cada archivo se extrajeron los objetos que crea (funciones, tablas, índices, políticas, disparadores, columnas) y se comprobó su existencia en producción (solo lectura, 29/11/2026); se cruzó con lo que llama la interfaz (`fuente.js` de `release` y de #225) y se ensayó el resultado en la copia local con el esquema de producción.
**Límite:** «los objetos existen» no prueba que el cuerpo de cada función sea el mismo que el del archivo; solo que no hay nada que crear.

## Por qué importa
`supabase db push --include-all` aplica **todo archivo local sin registro**. Si no se reparan las 29 que no deben aplicarse, intentaría aplicar las 34 y fallaría o retrocedería funciones nuevas con versiones antiguas.

## A · Ya aplicadas en producción sin registro (todos sus objetos existen) → solo registrar (19)
`20261108170000` a02_cerrar_y_sellar_venta_fiscal · `20261101094000` a10_assignment_without_historical_requeue · `20261027130000` c07d_c05_reconcile · `20261027133000` c07d_chain_hardening · `20261027143000` c07d_checkout_emit_qa · `20261027163000` c07d_d2_3_frontend_config_status · `20261027152000` c07d_d2_adapter_scope_fix · `20261027150000` c07d_d2_emission_config · `20261027151000` c07d_d2_emission_config_fix · `20261027162000` c07d_d2_emission_config_indexes · `20261027161000` c07d_d2_emission_resolver_lock_fix · `20261027160000` c07d_d2_emission_wiring · `20261027150403` c07d_d3_pilot_sandbox · `20261027135000` c07d_entity_fk_index · `20261027131500` c07d_fiscal_chain_queue · `20261027134500` c07d_fk_indexes · `20261110210000` n02_legacy_infrastructure_parity · `20261110220000` n02_remaining_infrastructure_parity · `20261009140000` plataforma_f4_colecciones_por_empresa.

## B · Aplicar: la interfaz la necesita y producción no la tiene (1)
- `20261028170000` **pm10_recepcion_stock_atomica**: crea `registrar_entrada_stock`; la interfaz de `release` y la de #225 la llaman (recepción de mercancía) y en producción no existe.

## C · DECIDIDO el 29/11/2026: se aplica la delegación fiscal multiempresa (4)
`20261027110000` delegacion · `20261027111500` delegacion_accept · `20261027113000` representacion_read · `20261027114500` delegacion_lifecycle_checks. Ninguna de sus tablas ni funciones existe en producción y la interfaz llama a `abc_fiscal_guardar_representacion`, `abc_fiscal_invitar_asesoria`, `abc_fiscal_listar_delegaciones`, `abc_fiscal_revocar_delegacion` y `abc_fiscal_leer_representacion`. **Decisión del usuario: aplicarlas** (son aditivas y se ensayaron sin errores).

## D · No aplicar (registrar como aplicadas para que `db push` las salte) (9)
- `20261111220000` a04_server_employee_session: **superada** por `m01_employee_session_rpc` ya aplicada (las funciones de sesión de empleado de producción no usan `pm11_registrar_auditoria`); aplicarla las retrocedería.
- `20261101093000` a10_disable_auto_route_requeue y `20261028180000` a10_requeue_blocked_routes: la segunda crea lo que la primera borra; los objetos no existen en producción: efecto neto cero.
- `20261029190000`, `20261029200000` y `20261102100000` (modo de preparación, `requiere_preparacion`): la interfaz no usa nada de esto (0 usos en `release` ni en #225) y la columna no existe en producción. Se decide con producto cuando se quiera el modo de preparación.
- `20261107220000` issue190_qa_storage_local_isolation y `20261015041000` qa_revoke_authenticated_empresas_locales: solo QA (su cabecera dice que el privilegio «no existe en producción»).
- `20261110200000` n02_context_acl_parity: solo grants; su cabecera dice que producción ya está así (no verificado).

## E · Decisión de seguridad aparte (1)
- `20261017185011` pm13_p05_empleados_rls_gate: sustituye la política de lectura de `empleados` (`pm11_empleados_select_gestion`, que usa `private.pm11_puede_ver_personal`) por una basada en el cargo `PM13_PERSONAL_CONSULTAR`. La aplicación ya lo exige en su adaptador de almacenamiento. **Recomendado no aplicarla ahora**: cambia quién puede leer empleados por la API de datos y no se ha probado por rol. Anotarla como endurecimiento pendiente.

## Corrección importante: la CLI compara por versión, no por nombre
Las 34 anteriores son las que **no constan por nombre**. Pero `db push` mira la **versión**: en total hay **102 versiones locales sin registro** en producción (otras migraciones constan con otra marca de tiempo, por ejemplo `abc_d09_d11_economic_snapshot`: archivo `20261029210000`, producción `20261030064814`). De esas 102, **25 se aplican** (las 20 nuevas, la recepción de stock y las 4 de delegación fiscal) y **77 hay que reparar**.

## Plan de lanzamiento resultante (ensayado en copia local)
1. **Paso 0:** las 4 b06 a mano (ver `README.md`).
2. **Reparar historial:** `supabase migration repair --status applied` con las **77 versiones** siguientes (las 29 de A, D y E más 48 que constan en producción con otra marca de tiempo; calculadas contra el historial real el 29/11/2026 y a recalcular el día del lanzamiento): `20261009120000 20261009130000 20261009140000 20261009150000 20261009160000 20261009170000 20261009180000 20261011170000 20261014123000 20261015041000 20261015060000 20261016120000 20261016121308 20261016122410 20261016130000 20261016140000 20261017120000 20261017130000 20261017140000 20261017150000 20261017160000 20261017185011 20261017193000 20261017200000 20261017210000 20261018120000 20261018130000 20261018140000 20261019220000 20261019223000 20261020120000 20261020140000 20261020170000 20261022130000 20261022140000 20261022150000 20261026175245 20261026182012 20261027130000 20261027131500 20261027133000 20261027134500 20261027135000 20261027143000 20261027150000 20261027150403 20261027151000 20261027152000 20261027160000 20261027161000 20261027162000 20261027163000 20261027200000 20261028180000 20261028190000 20261028193000 20261029190000 20261029200000 20261029210000 20261030130000 20261030143000 20261031120000 20261031150000 20261031170000 20261101093000 20261101094000 20261102100000 20261107220000 20261108100000 20261108170000 20261108193000 20261109120000 20261110200000 20261110210000 20261110220000 20261110230000 20261111220000`.
   *Nota:* en el ensayo se simuló el historial con todas las versiones de `release` salvo las 25 que se aplican, que es lo que produce esta reparación; la lista de 77 es la cantidad exacta que falta hoy.
3. **Versión duplicada `20261029200000`: RESUELTA en una rama aparte** (`fix/migracion-version-duplicada-20261029`, commit `eb988e59`, con base `rediseno/f0-base-qa`): `abc_p3c_contexto_productos_production_fix` pasa a `20261029204415`, la versión que registró producción, sin cambios de contenido, y se ajustan las dos referencias de pruebas (`f7-preflight-static-contract` y `p3c-client-contract`). Batería 354/354, árbol limpio, sin versiones repetidas. Falta fusionarla antes del lanzamiento (cambia la cabeza de #225 y obliga a repetir su puerta). La versión `20261029200000` queda solo para `abc_f3_a10_preparation_mode_prod_candidate`, que se repara como aplicada.
4. **`supabase db push --include-all`:** aplica las 20 nuevas más B y C: **25 migraciones** (las 20 + recepción de stock + 4 de delegación fiscal), tal como se ensayó.

## Resultado del ensayo
228 archivos locales (208 de `release` + 20), historial simulado de 202 versiones, esquema de producción más b06. Tras resolver la duplicada, la CLI aplicó 25 migraciones (las 20, la recepción de stock y la delegación fiscal) sin errores. Informe `01` 12/12 `YA_APLICADA`; privilegios sobrantes 0; de todas las funciones que llama la interfaz de #225 solo faltan las 3 de QA (`abc_preparar_ticket_fiscal_qa`, `abc_qa_confirmar_pago_simulado`, `abc_qa_rechazar_pago_simulado`).

## Qué NO cubre
Comportamiento con datos reales; los cuerpos de las funciones de A (solo existencia); la vuelta atrás de B y C; ni quién usa la pantalla de delegación fiscal.
