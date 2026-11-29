# Ensayo de migraciones (D2, opción B) · 29/11/2026

Ensayo **local** (Docker + CLI de Supabase), sin coste y sin tocar producción: partió de un **volcado de solo esquema** de producción (`flqercbgpgmmfaakrwkc`, sacado con la CLI ya autenticada y autorizado por el usuario), cargado en un Postgres 17 local. El volcado y las copias de trabajo quedan fuera del repositorio.

## Fidelidad de la copia
- Carga del volcado: 0 errores; 132 tablas, 436 funciones, 103 políticas (como producción; el volcado no trae datos).
- Informe `01` sobre la copia: 12 de 12 `LISTA_PARA_MIGRAR`, y las **11 huellas `md5` de las funciones son idénticas a las leídas en producción** (`abc_c04_bloqueos_cierre 1788bf91…`, `abc_transicionar_linea_operativa 3de83015…`, `abc_c07d_emitir_checkout e4f92656…`, y el resto).
- Un detalle que se comprobó antes: reproducir `release` desde cero **no es posible** (la primera migración ya falla por `schema "private" does not exist`); las migraciones dan por hecha una base que existía en producción. Por eso se necesita el volcado.

## Resultado de las 20 migraciones nuevas (cada una en su transacción, en orden)
- **19 de 20 aplican sin errores** (2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20).
- **La 1 (`20261024070000_t6_propina_efectivo`) falla**: `T6_PROPINA_PREFLIGHT_FALLO: dependencias ausentes`. Exige `public.abc_cobros_no_venta`, que **no existe en producción** aunque la migración que la crea (`20260930100000_abc_f4_b06_non_sale_receipts`) **conste aplicada en su historial**. Lo mismo ocurre con otras tablas y funciones de las migraciones b06 (anticipos), b07 y b09 (proveedores y liquidaciones de cobro online).
- Con las 4 migraciones b06 aplicadas antes (`20260930100000`, `…103000`, `…110000`, `…120000`), **la 1 pasa**; y `20261028170000_pm10_recepcion_stock_atomica` también aplica.
- Tras aplicar todo: informe `01` → 12 de 12 `YA_APLICADA`; privilegios sobrantes de la migración 14 → 0 filas.

## Hallazgos que cambian el plan de lanzamiento
1. **`db push` abortaría en la primera migración.** Cada migración va en su transacción y la CLI se detiene al primer error: con la 1 fallando no se aplicaría ninguna de las 20. Hay que decidir: (a) aplicar a mano las migraciones b06 que faltan (su historial ya consta, así que `db push` no las reaplica) o (b) sacar la 1 del lanzamiento y comprobar que la tecla de propina no se ofrece en producción (la interfaz de #226 llama a `abc_registrar_propina_efectivo`).
2. **34 de las 208 migraciones de `release` no constan en el historial de producción**, es decir, el lanzamiento real es mayor que las 20 nuevas. Entre ellas, `pm10_recepcion_stock_atomica` (crea `registrar_entrada_stock`, que la interfaz llama y producción no tiene), la familia `abc_f7_c07d_*` de configuración fiscal, `abc_f3_a10*` de modo de preparación, `abc_fiscal_multiempresa_delegacion*`, `n02_*`, `a02_cerrar_y_sellar_venta_fiscal`, `a04_server_employee_session`, `plataforma_f4_colecciones_por_empresa`, `pm13_p05_empleados_rls_gate`, `issue190_qa_storage_local_isolation` y `qa_revoke_authenticated_empresas_locales_20261015`. Algunas pueden ser intencionales (solo QA o resueltas por `supabase/production-migrations`); hay que clasificarlas una a una.
3. **Tres funciones que llama la interfaz solo existen en QA por diseño** (`abc_preparar_ticket_fiscal_qa`, `abc_qa_confirmar_pago_simulado`, `abc_qa_rechazar_pago_simulado`): hay que confirmar que en producción no se ofrecen (ver D6, camino de producción del QR fiscal).

## Qué NO cubre este ensayo
- Solo comprueba definiciones y que cada migración aplica; **no ejecuta pruebas de comportamiento ni datos reales**.
- Las 34 migraciones sin registro no se ensayaron como conjunto (solo se probaron las 4 b06 y `pm10_recepcion_stock_atomica`).
- No se ensayó la vuelta atrás.
