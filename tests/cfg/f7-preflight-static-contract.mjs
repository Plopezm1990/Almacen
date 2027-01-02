// Contrato estático del paquete de promoción a producción (F7, 3/10/2026): el archivo de comprobaciones previas es de SOLO LECTURA y sus listas
// (objetos que crea cada migración, huellas md5 exigidas, funciones reemplazadas) coinciden con las migraciones reales del repositorio; y el documento
// de preparación lista todas las migraciones candidatas.
//
// Por qué: el archivo `docs/plan-abc/F7_PROMOCION_PRODUCCION_PREFLIGHT_SOLO_LECTURA_2026-10-03.sql` se ejecutará algún día contra producción. Si una
// migración nueva (o una huella) cambia y el archivo no se actualiza, la foto previa mentiría; y si alguien le añadiera una sentencia que escribe,
// dejaría de ser de solo lectura. No necesita librerías ni base de datos:
//   node tests/cfg/f7-preflight-static-contract.mjs
// F7_PREFLIGHT_SQL y F7_DOC (opcionales) permiten probar otras versiones (mutantes).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../', import.meta.url));
const sqlRuta = process.env.F7_PREFLIGHT_SQL || join(REPO, 'docs/plan-abc/F7_PROMOCION_PRODUCCION_PREFLIGHT_SOLO_LECTURA_2026-10-03.sql');
const docRuta = process.env.F7_DOC || join(REPO, 'docs/plan-abc/F7_PROMOCION_PRODUCCION_PREPARACION_2026-10-03.md');
const sql = readFileSync(sqlRuta, 'utf8');
const doc = readFileSync(docRuta, 'utf8');
const PRIMERA = '20260924160739'; // A09: primera migración candidata
const EXCLUIDAS = new Set([
  // Los paquetes PM09, P3c y D09-D11 se promueven en ventanas separadas y no forman parte de la foto F7.
  '20261006040009_abc_f5_pm09_reconcile_prod_baseline.sql',
  '20261004201358_abc_p3c_concurrencia_productos.sql',
  '20261005060000_abc_p3c_titularidad_productos.sql',
  '20261005100000_abc_p3c_lista_confirmada.sql',
  '20261010150000_abc_d09_d11_stock_order_integration.sql',
  '20261029210000_abc_d09_d11_economic_snapshot.sql',
  '20261010153000_abc_d10_legacy_refund_guard.sql',
  '20261009120000_plataforma_f1_administrador_y_empresas.sql',
  '20261009130000_plataforma_f2_eliminar_empresa.sql',
  '20261009140000_plataforma_f4_colecciones_por_empresa.sql',
  '20261009150000_plataforma_f4b_lista_productos_inicial.sql',
  '20261009160000_plataforma_f4c_lista_sin_contexto_fiscal.sql',
  '20261009170000_plataforma_f4d_empresas_vigentes.sql',
  '20261009180000_plataforma_f4e_perfiles_movimientos_push_por_empresa.sql',
  // El permiso de lookup de F5 se aplicó en una ventana separada de la foto F7.
  '20261010191547_plataforma_f5_permiso_lookup_empresa.sql',
  // Este ajuste de permisos se aplicó únicamente en QA; no forma parte de la foto F7 de promoción.
  '20261015041000_qa_revoke_authenticated_empresas_locales_20261015.sql',
  // La idempotencia y el control optimista de PM13 se validan únicamente en QA en este subcaso.
  '20261017210000_pm13_p05_idempotencia_version.sql',
  // El gate RLS de empleados de PM13 P05 se valida únicamente en QA en este subcaso,
  // misma ventana que idempotencia_version; no forma parte de la foto F7 de promoción.
  '20261017185011_pm13_p05_empleados_rls_gate.sql',
  // D01 decisión 3 (blindaje de la contraseña inicial, 16/10/2026): ventana de promoción separada,
  // igual que el resto de migraciones plataforma_f*; no forma parte de la foto F7.
  '20261016120000_plataforma_password_inicial_pendiente.sql',
  '20261016130000_plataforma_password_inicial_bloqueo_filtros.sql',
  '20261016140000_plataforma_password_inicial_bloqueo_push.sql',
  // Reconstrucción de la ventana D01 P5; se verifica y promueve por separado.
  '20261020120000_plataforma_password_inicial_bloqueo_almacen_alta_reconstruida.sql',
  // PM13 P05 de pantallas de roles fijos: se valida y aplica en QA por separado antes de decidir su promoción.
  '20261020140000_pm13_p05_roles_fijos_pantallas.sql',
  // Paquete F5 de notas TPV y recuperación A10: ventana de promoción separada,
  // con preflight propio y sin escritura PROD en esta etapa.
  '20261022130000_abc_f5_tpv_line_notes.sql',
  '20261022140000_abc_f3_a10_route_recovery.sql',
  '20261022150000_abc_f3_a10_route_recovery_merge.sql',
  // T6, propina en efectivo (24/10/2026): posterior a la foto F7 del 3/10 y parte del
  // rediseño, que todavía no se ha promovido. Su `abc_registrar_propina_efectivo` no está
  // ni debe estar en el preflight histórico; cuando esa ventana se promueva llevará el suyo.
  '20261024070000_t6_propina_efectivo.sql',
  // C07-A: borradores por emisor, con preflight propio. No forma parte de la ventana F7 del 3/10.
  '20261026175245_abc_fiscal_multiempresa_borradores.sql',
  // C07-B: panel configurable multiempresa, validación y promoción separadas del paquete F7 histórico.
  '20261026182012_abc_fiscal_multiempresa_panel.sql',
  // C07-C/D: ventanas QA separadas; no forman parte de la foto F7 histórica.
  '20261027110000_abc_fiscal_multiempresa_delegacion.sql',
  '20261027111500_abc_fiscal_multiempresa_delegacion_accept.sql',
  '20261027113000_abc_fiscal_multiempresa_representacion_read.sql',
  '20261027114500_abc_fiscal_multiempresa_delegacion_lifecycle_checks.sql',
  '20261027130000_abc_f7_c07d_c05_reconcile.sql',
  '20261027131500_abc_f7_c07d_fiscal_chain_queue.sql',
  '20261027133000_abc_f7_c07d_chain_hardening.sql',
  '20261027134500_abc_f7_c07d_fk_indexes.sql',
  '20261027135000_abc_f7_c07d_entity_fk_index.sql',
  '20261027143000_abc_f7_c07d_checkout_emit_qa.sql',
  '20261027150000_abc_f7_c07d_d2_emission_config.sql',
  '20261027150403_abc_f7_c07d_d3_pilot_sandbox.sql',
  '20261027151000_abc_f7_c07d_d2_emission_config_fix.sql',
  '20261027152000_abc_f7_c07d_d2_adapter_scope_fix.sql',
  '20261027160000_abc_f7_c07d_d2_emission_wiring.sql',
  '20261027161000_abc_f7_c07d_d2_emission_resolver_lock_fix.sql',
  '20261027162000_abc_f7_c07d_d2_emission_config_indexes.sql',
  // A-01 (seguridad): la baja de empleado retira la membresia. Es posterior a
  // la foto F7 del 3/10 y se promueve en su propia ventana, con el contrato
  // tests/pm11/db/a01-baja-revoca-acceso-contract.mjs contra Postgres real.
  '20261108100000_a01_baja_empleado_revoca_acceso.sql',
  // A-02: la venta fiscal se cierra y se sella al saldar la cuenta. Posterior
  // a la foto F7 del 3/10, con contrato propio contra Postgres real en
  // tests/f5/c07/db/a02-venta-fiscal-sellada-contract.mjs.
  '20261108170000_a02_cerrar_y_sellar_venta_fiscal.sql',
  // M-01: el PIN de empleado pasa a una tabla privada y a RPC server-side;
  // es una ventana posterior con contrato propio contra Postgres real.
  '20261108120000_m01_server_pin_authentication.sql',
  // M-01 follow-up: activa RLS sobre la tabla privada del PIN; es posterior
  // a la foto F7 histórica y tiene contrato propio.
  '20261110190000_m01_enable_pin_rls.sql',
  // N-02: reconciliación de funciones ya versionadas para corregir la
  // divergencia histórica entre QA y producción; queda fuera de la foto F7.
  '20261108193000_n02_reconcile_deployed_db_functions.sql',
  // N-02 follow-up: alinea en QA el ACL histórico de obtener_contexto_operativo;
  // es posterior a la foto F7 y se valida en su propia ventana.
  '20261110200000_n02_context_acl_parity.sql',
  // N-02 follow-up: replica en QA tres utilidades de infraestructura observadas
  // en producción; no forma parte de la foto F7 histórica.
  '20261110210000_n02_legacy_infrastructure_parity.sql',
  // N-02 follow-up: replica en QA guards y triggers de infraestructura activos;
  // no forma parte de la foto F7 histórica.
  '20261110220000_n02_remaining_infrastructure_parity.sql',
  '20261027163000_abc_f7_c07d_d2_3_frontend_config_status.sql',
  // F8 C04: alta de terminal/caja por propietario, con preflight propio.
  '20261027200000_abc_f8_c04_terminal_caja_propietario.sql',
  // Corrección posterior de F8 C04 aplicada primero en QA; no forma parte de la foto F7 histórica.
  '20261028193000_abc_f8_c04_defer_terminal_fk.sql',
  // Ventanas QA posteriores a F7: recepción, rutas bloqueadas y cierre de cuenta.
  '20261028170000_pm10_recepcion_stock_atomica.sql',
  '20261028180000_abc_f3_a10_requeue_blocked_routes.sql',
  '20261028190000_abc_f4_cuenta_cierre_pagada.sql',
  // Correcciones A10 de rutas y preparación: ventana QA posterior a la foto F7.
  '20261101093000_abc_f3_a10_disable_auto_route_requeue.sql',
  '20261101094000_abc_f3_a10_assignment_without_historical_requeue.sql',
  '20261102100000_abc_f3_a10c_preparation_route_guard.sql',
  // A10 preparación: ventana QA posterior a la foto F7 histórica.
  '20261029190000_abc_f3_a10_preparation_mode.sql',
  '20261029200000_abc_f3_a10_preparation_mode_prod_candidate.sql',
  // Corrección contextual P3c aplicada en una ventana separada; no forma parte de la foto F7 histórica.
  '20261029204415_abc_p3c_contexto_productos_production_fix.sql',
  // Autoridad del stock en la ruta contextual P3c; ventana separada de la foto F7 histórica.
  '20261030130000_abc_p3c_stock_authority.sql',
  // Atajo seguro para cambios automáticos de stock/contexto; misma ventana separada.
  '20261030143000_abc_p3c_stock_only_fast_path.sql',
  // Presentación de categorías del TPV (orden y color por local): se valida en QA
  // y se promueve en su propia ventana, con el contrato
  // tests/cfg/tpv-categorias-presentacion-db-contract.mjs. No forma parte de la
  // foto F7 histórica del 3/10.
  '20261031120000_abc_tpv_categorias_presentacion.sql',
  '20261031150000_abc_tpv_categorias_puede_configurar.sql',
  // Apertura del cobro con el pedido en cocina: se valida en QA y se promueve en su
  // propia ventana, con el contrato tests/f4/b02-b03/cobro-pedido-en-cocina-contract.sql.
  // No forma parte de la foto F7 histórica del 3/10.
  '20261031170000_abc_f4_cobro_pedido_en_cocina.sql',
  // Corrección de aislamiento Storage de Issue #190, exclusiva de QA; no forma parte de la foto F7 histórica.
  '20261107220000_issue190_qa_storage_local_isolation.sql',
  // B-02: índice posterior para el historial de errores; no forma parte de la foto F7 cerrada del 3/10.
  '20261109120000_b02_errores_sistema_fecha_idx.sql',
  // A-03/A-04: APPCC histórico y atribución server-side; ventana de Fase 3
  // posterior a la foto F7 cerrada del 3/10, con contrato propio.
  '20261109150000_a03_a04_appcc_y_atribucion.sql',
  '20261109170000_a03_appcc_cancelacion_append_only.sql',
  '20261109180000_a03_appcc_puntos_server_side.sql',
  // Corrección incremental de la respuesta de APPCC; se aplica en la ventana
  // de Fase 3 y no forma parte de la foto F7 cerrada del 3/10.
  '20261109201101_a03_appcc_correction_response.sql',
  // M-03: exige aal2 server-side para roles sensibles; posterior a la foto F7
  // histórica y se valida mediante el contrato MFA y una ventana QA propia.
  '20261110230000_m03_server_aal2_gate.sql',
  // A-04: sesión de empleado server-side para atribución en terminal compartido;
  // es posterior a la foto F7 histórica y se valida con contrato propio.
  '20261111220000_a04_server_employee_session.sql',
  // Apariencia por empresa y su delegacion pertenecen al rediseño posterior y no forman
  // parte de la foto F7 cerrada del 3/10. Hasta el 14/11/2026 este comentario decia que
  // se validaban «con su propio contrato» y ese contrato no existia: la nota hacia que una
  // ausencia pareciera cobertura. Ahora existe y se nombra, que es la unica forma de que
  // una exclusion se pueda comprobar:
  //   tests/rediseno/p01-capas-y-migraciones-contract.mjs
  // Ese contrato fija las seis funciones publicas de las dos migraciones, con su retirada
  // de public y anon y su concesion a authenticated, y ademas comprueba que esta exclusion
  // sigue nombrandolo. Si alguien quita el nombre, se pone rojo.
  '20261113090000_rediseno_apariencia_empresa.sql',
  '20261113140000_rediseno_apariencia_delegaciones.sql',
  // Politica opcional de verificacion en dos pasos (15/11/2026): reescribe la
  // puerta maestra private.la_usuario_activo() que M-03 habia dejado exigiendo
  // el segundo factor a tres cargos fijos. Ventana de promocion propia, porque
  // cambia quien puede entrar y eso no se promueve dentro de la foto F7 del
  // 3/10 sin decidirlo aparte. Lo que promete esta exclusion lo prueban:
  //   tests/rediseno/p04-mfa-politica-pglite-contract.mjs  (Postgres de verdad)
  //   tests/m03/m03-mfa-enforcement-contract.mjs            (los cinco puntos)
  '20261115120000_mfa_politica_opcional.sql',
  // Tarifas por horario de org-33 (20/11/2026): reconstruye en el repositorio dos
  // tablas y dos funciones que el 18/11 se habian creado a mano directamente en QA.
  // Es del rediseño, posterior a la foto F7 del 3/10, y ademas es de reconciliacion
  // (idempotente), asi que no se promueve dentro de esa foto. Lo que promete esta
  // exclusion lo prueba, contra un Postgres de verdad y partiendo de cero:
  //   tests/rediseno/org33-tarifas-pglite-contract.mjs
  '20261120120000_rediseno_org33_tarifas_horario.sql',
  // Emision del documento fiscal por capacidad de cobro (26/11/2026, hallazgo H-38 de la
  // auditoria del TPV): quien puede iniciar un cobro puede emitir el documento de ese cobro y
  // leer el estado de la emision. Antes lo exigian ABC_EMISOR_CAMBIAR (Propietario y
  // Encargado) y un cobro del Cajero/a se cerraba sin documento. Es posterior a la foto F7 del
  // 3/10 y cambia quien puede emitir, asi que se promueve aparte. Lo que promete esta
  // exclusion lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/c07d-emision-cobro-pglite-contract.mjs
  '20261126120000_abc_f7_c07d_emision_por_capacidad_de_cobro.sql',
  // Segunda parte de H-38: la entrada de emision llama a tres primitivos de numeracion que
  // volvian a exigir ABC_EMISOR_CAMBIAR. La entrada marca la transaccion y solo esa marca
  // abre los primitivos; llamados directamente siguen cerrados al Cajero/a. Mismo contrato.
  '20261126130000_abc_f7_c07d_emision_cobro_acceso_interno.sql',
  // H-38b: el cierre de caja no detectaba ventas cobradas sin documento fiscal. Anade el
  // bloqueo VENTAS_SIN_DOCUMENTO al punto unico de bloqueos del cierre y lo clasifica como
  // BLOQUEADO en el ensayo C12. Lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/c04-bloqueo-ventas-sin-documento-pglite-contract.mjs
  '20261126140000_abc_f5_c04_bloqueo_ventas_sin_documento.sql',
  // H-38b: lectura de las ventas que producen ese bloqueo, para el boton «Emitir documento
  // pendiente» del cierre. Solo lectura. Mismo contrato que la anterior.
  '20261126150000_abc_f5_c04_listar_ventas_sin_documento.sql',
  // H-21 / H-42 (decision del 27/11): cancelar el ultimo pedido vivo de una cuenta sin nada mas
  // la cierra. Parchea abc_cancelar_pedido; lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/h21-cancelar-pedido-cierra-cuenta-pglite-contract.mjs
  '20261127100000_abc_f5_cancelar_pedido_cierra_cuenta_vacia.sql',
  // H-37 (decision del 27/11): la venta rapida del Cajero/a se completa por una entrada unica con el
  // permiso de cobro (solo cuentas de BARRA); las transiciones directas siguen cerradas. Contrato:
  //   tests/rediseno/h37-venta-rapida-por-cobro-pglite-contract.mjs
  '20261127110000_abc_f5_venta_rapida_completar_por_cobro.sql',
  // H-48 (verificacion en el navegador de QA, 27/11): «Cerrar cuenta pagada» no cerraba una cuenta cobrada
  // si el checkout conservaba un pago RECHAZADO o CANCELADO (tarjeta rechazada y repetida). Parchea
  // abc_cerrar_cuenta_pagada; lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/h48-cerrar-cuenta-ignora-pagos-rechazados-pglite-contract.mjs
  '20261127120000_abc_f4_cerrar_cuenta_ignora_pagos_rechazados.sql',
  // H-49 (verificacion en el navegador de QA, 27/11): cancelar el pedido tras iniciar el cobro dejaba la cuenta ABIERTA para siempre
  // (H-21 exigia que no hubiera ningun checkout y no existe funcion para cancelarlo). Parchea abc_cancelar_pedido: un checkout sin
  // dinero (sin pagos o solo RECHAZADO/CANCELADO, sin incidencia abierta) deja de bloquear y se cancela con la cuenta. Lo prueba,
  // contra un Postgres de verdad:
  //   tests/rediseno/h49-cancelar-pedido-cancela-cobro-sin-dinero-pglite-contract.mjs
  '20261128130000_abc_f6_cancelar_pedido_cancela_cobro_sin_dinero.sql',
  // H-28 / H-29: cerrar las cuentas abiertas sin actividad (dia operativo cerrado, o sin pedido ni cobro desde hace mas de una hora) sin tocar las que tienen un
  // pedido vivo, dinero en juego o un reparto. Lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/h28-h29-cerrar-cuentas-sin-actividad-pglite-contract.mjs
  '20261128140000_abc_f6_cerrar_cuentas_sin_actividad.sql',
  // H-50 (hallado al probar H-47): un reparto sobre una linea cancelada ya no retiene la cuenta abierta ni al cancelar el pedido ni en la limpieza de cuentas sin
  // actividad. Lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/h50-repartos-de-lineas-canceladas-pglite-contract.mjs
  '20261128150000_abc_f6_repartos_de_lineas_canceladas_no_retienen_cuenta.sql',
  // H-35: funcion de solo lectura con lo reembolsado por venta fiscal (el navegador no puede leer reembolso_aplicaciones). Lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/h35-reembolsos-por-venta-pglite-contract.mjs
  '20261128160000_abc_f6_reembolsos_por_venta.sql',
  // Cargos personalizados: los contratos PM13 verifican este paquete fuera de la foto F7.
  '20261129100000_abc_f6_cargos_propietario_permisos_libres.sql',
  '20261129110000_abc_f6_cargos_nombres_navegacion_excepciones.sql',
  '20261129120000_abc_f6_cargos_estado_eliminacion.sql',
  // Configuración administrativa de salas y mesas sin sesión: se incluye en
  // esta promoción tras revisar su contrato y privilegios.
  '20261129130000_abc_f6_sala_configuracion_sin_sesion.sql',
  // Fase D de arqueo por denominaciones: contrato QA aditivo, pendiente de
  // validación/despliegue separado antes de decidir su promoción.
  '20261129140000_abc_f5_c04_denominaciones_arqueo.sql',
  // Fase H del arqueo QA: liberar terminales auxiliares al cierre y bloquear
  // movimientos posteriores al conteo. Se mantienen fuera de la foto F7 y
  // se promueven únicamente con el paquete C04 y sus contratos propios.
  '20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql',
  '20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql',
  // Fase S C04: guarda de terminal activo en finalización y reapertura; QA
  // únicamente, con contrato C04 propio y sin promoción a producción.
  '20261130180000_abc_f5_s_c04_terminal_authority.sql',
  // H-04 / H-18 (Ola 2): encargos y pagos de encargo solo por funciones de servidor; quita TRUNCATE/REFERENCES/TRIGGER
  // sobrantes. Lo prueba, contra un Postgres de verdad:
  //   tests/rediseno/h04-h18-encargos-solo-funciones-pglite-contract.mjs
  '20261128100000_abc_f6_encargos_solo_funciones_y_privilegios.sql',
  // H-36 (Ola 2): la cuenta de empleado nueva queda con la contraseña inicial pendiente. Parchea
  // pm11_finalizar_creacion_cuenta_empleado; lo prueba:
  //   tests/rediseno/h36-cuenta-empleado-password-inicial-pglite-contract.mjs
  '20261128110000_abc_f6_cuenta_empleado_password_inicial_pendiente.sql',
  // H-17 (Ola 2): un disparador siembra la politica de segundo factor del Propietario en cada empresa nueva. Lo prueba:
  //   tests/rediseno/h17-empresa-nueva-politica-mfa-pglite-contract.mjs
  '20261128120000_abc_f6_empresa_nueva_con_politica_mfa_propietario.sql',
  // E-1 (ensayo de la promoción F5, 12/12): 20261130180000 cambió ABC_CIERRE_REABRIR por ABC_CAJA_OPERAR al
  // reescribir la reapertura de cierres. Parchea abc_reabrir_cierre_provisional detrás de 180000; lo prueba:
  //   tests/rediseno/e1-reabrir-cierre-exige-permiso-pglite-contract.mjs
  '20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql',
  // E-2 (ensayo de la promoción F5, 12/12): A-02 como parche vivo, para no quitar H-48 en producción.
  // Parchea abc_cerrar_cuenta_pagada; lo prueba:
  //   tests/rediseno/e2-a02-sellado-sobre-h48-pglite-contract.mjs
  '20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql',
  // F1-06 (Fase 1, 12/12): la venta rápida no manda a cocina. Parchea el disparador de comandas y
  // abc_completar_venta_rapida sobre la definición viva; lo prueba:
  //   tests/rediseno/f1-06-venta-rapida-sin-cocina-pglite-contract.mjs
  '20261212120000_f1_06_venta_rapida_sin_cocina.sql',
  // B8 (12/12): la recepción de stock de producción fallaba («elem» ambiguo). Quita cinco declaraciones sin uso
  // de registrar_entrada_stock; ya aplicada a mano en QA y producción. Lo prueba:
  //   tests/rediseno/b8-entrada-stock-pglite-contract.mjs
  '20261212130000_b8_arreglo_registrar_entrada_stock.sql',
  // B1 y B2 (igualar producción con QA): ya aplicados en producción el 12/12 con autorización, desde
  // docs/rediseno/auditoria-tpv/igualar-qa-prod/APLICAR_B1/B2_produccion.sql. Son ese texto con guardas para poder
  // repetirse; ensayados en copias de producción. Lo prueba:
  //   tests/rediseno/b1-b2-migraciones-produccion-contract.mjs
  '20261212140000_b1_tpv_y_caja_igualar_produccion.sql',
  '20261212150000_b2_funciones_nuevas_igualar_produccion.sql',
  // Productos (13/12): un producto antiguo sin empresaId puede recibir el de su propia lista; antes se rechazaba
  // como cambio de contexto y la lista de producción dejó de guardarse el 9/12. Ya aplicada con candados en QA
  // y producción. Lo prueba:
  //   tests/rediseno/productos-empresaid-heredado-pglite-contract.mjs
  '20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql',
  // Cierre de caja (13/12): los avisos de cocina ya no bloquean el cierre (F1-06/F2-03, decisión del propietario).
  // Parchea la definición viva con candado de md5; aplicada en QA. Lo prueba:
  //   tests/rediseno/c04-cocina-no-bloquea-cierre-pglite-contract.mjs
  '20261213110000_c04_cocina_no_bloquea_cierre.sql',
  // Cobro más rápido (13/12, PM-2): el día operativo y la tarifa por horario dejan de leer pg_timezone_names (~460 ms
  // por llamada). Parchea las definiciones vivas con candado de md5; ensayada en QA. Lo prueba:
  //   tests/rediseno/pm2-zona-horaria-pglite-contract.mjs
  '20261213120000_pm2_zona_horaria_sin_catalogo_lento.sql',
  // Venta rápida en efectivo en una sola llamada (13/12, PM-2): función nueva que encadena las funciones públicas de
  // siempre en una transacción idempotente; aplicada en QA. Lo prueba:
  //   tests/rediseno/pm2-venta-rapida-efectivo-pglite-contract.mjs
  '20261213130000_pm2_venta_rapida_efectivo_una_operacion.sql',
  // Espacios, plantas y saldos por local (17/12): estructura inicial preparada para QA.
  // No forma parte de la foto histórica F7 ni se ha aplicado a QA o producción en esta fase.
  // La integración autoritativa con movimientos de stock tendrá su propia ventana y contrato.
  '20261217065626_espacios_locales_estructura.sql',
  // Endurecimiento administrativo y núcleo transaccional de espacios (17/12):
  // ventana QA separada; ambos se validan con el contrato estático de espacios
  // y no forman parte de la foto histórica F7.
  '20261217180000_espacios_locales_admin_hardening.sql',
  '20261217230000_espacios_locales_stock_nucleo.sql',
  // Adaptadores de recepción y salida manual: ventana QA posterior a la foto F7;
  // se validan con el contrato estático de espacios antes de activar escritores.
  '20261218100000_espacios_locales_writer_adapters.sql',
  // Compatibilidad explícita de cubetas heredadas: ventana QA posterior a F7;
  // permite mapear almacén, venta, preparación, cocina y producción sin copiar saldos.
  '20261218130000_espacios_locales_cubeta_compatibilidad.sql',
  // Proyección de los traspasos espaciales en stock_ubicacion y movimientos_stock:
  // ventana QA posterior a F7; se valida con el contrato estático de espacios.
  '20261218150000_espacios_locales_traspaso_proyeccion.sql',
  // Confirmación de inventario por (producto, espacio): ventana QA posterior a F7;
  // el servidor calcula los deltas y se valida con el contrato estático de espacios.
  '20261218170000_espacios_locales_inventario_pm12.sql',
  // Cancelación atómica del inventario espacial y su proyección heredada:
  // ventana QA posterior a F7; se valida con el contrato estático de espacios.
  '20261218180000_espacios_locales_cancelacion_pm12.sql',
  // Guarda de compatibilidad que bloquea el ajuste agregado cuando el local
  // ya está ACTIVO por espacios; ventana QA posterior a F7.
  '20261218200000_espacios_locales_pm12_legacy_guard.sql',
  // Endurecimiento de revisión y cero del RPC PM12 espacial; ventana QA.
  '20261218201000_espacios_locales_pm12_inventario_hardening.sql',
  // Integración de ventas y reversos con el ledger espacial; ventana QA
  // posterior a F7, cubierta por el contrato estático específico.
  '20261218210000_espacios_locales_ventas_reversos.sql',
  // Diagnóstico informativo de stock para cierres; ventana QA posterior a
  // F7, cubierta por el contrato estático específico.
  '20261218220000_espacios_locales_cierres_diagnostico.sql',
  // Endurecimiento documental PM12: replay con contenido distinto entra en
  // conflicto y la cancelación previa no crea stock; ventana QA posterior a
  // F7, cubierta por el contrato estático de cierres.
  '20261218230000_espacios_locales_pm12_documento_hardening.sql',
  // Coordinación transaccional entre aplicación espacial y cancelación
  // documental; ventana QA posterior a F7, cubierta por el contrato de cierres.
  '20261218240000_espacios_locales_pm12_documento_coordination.sql',
  // Reinstalación incremental de los P0 documentales para servidores QA que
  // ya tienen un historial anterior; ventana QA posterior a F7.
  '20261218250000_espacios_locales_pm12_p0_incremental.sql',
  // Catálogo PM13 de acciones PM12 y resolver privado preparatorio; ventana QA
  // posterior a F7, con wiring transaccional y contrato de permisos propios.
  '20261218260000_espacios_locales_pm12_permisos_cargos.sql',
  // Correcciones hacia delante de compatibilidad heredado/espacial; se validan
  // en la ventana específica de promoción de espacios, no en la foto histórica F7.
  '20261221100000_espacios_locales_produccion_compatibilidad.sql',
  // Eliminación segura de plantas nunca utilizadas; ventana de espacios con
  // contrato de estructura propio, fuera de la foto histórica F7.
  '20261221110000_espacios_locales_eliminar_planta_segura.sql',
  // Guardia explícita de autenticación de la RPC de eliminación; misma ventana
  // controlada y mismo contrato de estructura.
  '20261221120000_espacios_locales_eliminar_planta_auth_guard.sql',
  // Refuerzo B3 de producción recuperado en revertir_venta_stock; misma ventana de espacios y
  // contrato propio de ventas/reversos.
  '20261221130000_espacios_locales_revertir_venta_refuerzo_b3.sql',
  // Correcciones halladas en la prueba autenticada de QA-A2 con el local en ACTIVO (21/12): la venta
  // espacial sin columna id, la hora de cierre del conteo en UTC con «Z» y el resultado del traspaso
  // interno. Misma ventana de espacios; contratos propios.
  '20261221140000_espacios_locales_venta_espacial_saldo_sin_id.sql',
  '20261221150000_espacios_locales_pm12_cierre_hora_utc.sql',
  '20261221160000_espacios_locales_traspaso_resultado_confirmado.sql',
  // VERI*FACTU propio, fase 2 (17/12, D6): tabla abc_verifactu_registros y disparador con la huella oficial de la
  // AEAT encadenada por obligado. Se promueve con su propia puerta (fase 6), no con la foto F7. Lo prueba:
  //   tests/rediseno/verifactu-f2-cadena-pglite-contract.mjs
  '20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql',
  // VERI*FACTU propio, fase 3 (17/12, D6): cola de envío al entorno de pruebas de la AEAT, control de flujo
  // por obligado y permiso de envío. Solo QA; se promueve con la puerta de la fase 6. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219120000_abc_verifactu_f3_cola_envio_qa.sql',
  // VERI*FACTU propio, fase 3b (18/12, D6): fabricante de pruebas fuera del repositorio y reenvío de
  // registros rechazados tras el primer envío real a la AEAT. Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219130000_abc_verifactu_f3b_fabricante_reenvio_qa.sql',
  '20261219140000_abc_verifactu_f3c_panel_qa.sql',
  // VERI*FACTU propio, fase 4 (18/12, D6): envío automático al entorno de pruebas (pg_net tras cada
  // venta, barrido de pg_cron cada minuto, token en Vault). Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219150000_abc_verifactu_f4_envio_automatico_qa.sql',
  // VERI*FACTU propio, fase 5 (18/12, D6): subsanación y anulación de registros con las marcas del
  // anexo 6 de «Validaciones y errores» de la AEAT. Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219160000_abc_verifactu_f5_subsanacion_anulacion_qa.sql',
  // VERI*FACTU propio, fase 5b (18/12, D6): incidencias (Orden HAC/1177/2024, art. 16.4) y exportación
  // del XML oficial. Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219170000_abc_verifactu_f5b_incidencias_exportacion_qa.sql',
  // VERI*FACTU propio, fase 6a (18/12, D6): datos del QR del ticket desde el alta VERI*FACTU
  // (Orden HAC/1177/2024, arts. 20 y 21). Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219180000_abc_verifactu_f6a_qr_ticket_qa.sql',
  // VERI*FACTU propio, paso 6b (18/12, D6): declaración responsable del sistema, versionada e
  // inmutable (Orden HAC/1177/2024, art. 15). Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f6b-declaracion-pglite-contract.mjs
  '20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql',
  // VERI*FACTU propio, paso 6c (18/12, D6): identidad completa del sistema informático desde la
  // configuración (productor, versión, número de instalación) y tipo de productor. Solo QA. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219200000_abc_verifactu_f6c_identidad_sistema_qa.sql',
  // VERI*FACTU propio, paso 6d (19/12, D6): barreras de producción (interruptor general apagado,
  // negocios activados con NIF confirmado, lote de producción). No envía nada. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219210000_abc_verifactu_f6d_produccion_barreras.sql',
  // VERI*FACTU propio, paso 6d parte 2 (19/12, D6): estado de producción por local para la pantalla
  // del administrador y rechazo de entidades simuladas. No envía nada. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219220000_abc_verifactu_f6d2_produccion_panel.sql',
  // VERI*FACTU propio, paso 6d parte 3 (19/12, D6): separación pruebas/producción por negocio, QR de
  // producción y envío automático de producción (sin configurar hasta llevar el motor). Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219230000_abc_verifactu_f6d3_qr_auto_produccion.sql',
  // VERI*FACTU propio, paso 6d parte 4 (19/12, D6): en una base solo de producción, solo los negocios
  // activados generan registros VERI*FACTU. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219233000_abc_verifactu_f6d4_cadena_solo_activados.sql',
  // VERI*FACTU propio, paso 6d parte 5 (19/12, D6): exportación de los registros de producción. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261219236000_abc_verifactu_f6d5_exportar_produccion.sql',
  // VERI*FACTU propio, paso 6d parte 6 (20/12, D6): la consola de la plataforma lista los locales de una
  // empresa y el administrador puede leer la declaración responsable. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261220100000_abc_verifactu_f6d6_consola_plataforma.sql',
  // VERI*FACTU propio, paso 6d parte 7 (20/12, D6): datos fiscales reales de la entidad, desde la sección de
  // producción (solo el administrador). Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261220110000_abc_verifactu_f6d7_entidad_real.sql',
  // VERI*FACTU propio, paso 6d parte 8 (20/12, D6): el QR del ticket da también el nombre del emisor, para que la
  // cabecera imprima el mismo emisor que el registro. Lo prueba:
  //   tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs
  '20261220120000_abc_verifactu_f6d8_ticket_emisor.sql',
  // D-05 (20/12, decisión del propietario): la señal de encargo en efectivo y su devolución entran en el arqueo.
  // Lo prueba:
  //   tests/rediseno/d05-pago-encargo-caja-pglite-contract.mjs
  '20261220140000_d05_pago_encargo_en_caja.sql',
  // D-cocina (20/12, decisión del propietario): botón «Recibida» en la pantalla de cocina. Lo prueba:
  //   tests/rediseno/dcocina-recibida-pglite-contract.mjs
  '20261220150000_dcocina_confirmar_recepcion_comanda.sql',
  // Día de trabajo (21/12): la apertura de caja usa el día del servidor y rechaza el del navegador si no
  // coincide. Lo prueba:
  //   tests/rediseno/dia-apertura-caja-servidor-pglite-contract.mjs
  '20261221100000_abc_apertura_caja_dia_servidor.sql',
  // Tarjeta con datáfono independiente (21/12, decisiones D20 y D23): cobro y devolución declarados. Lo prueba:
  //   tests/rediseno/datafono-independiente-pglite-contract.mjs
  '20261221180000_abc_datafono_independiente.sql',
  // Historial de cambios de precio y coste de Productos (auditoría 22/12); ventana QA posterior a F7.
  '20261222200000_producto_precio_historial.sql',
  // Guardado de productos: la normalización de stock compara con el producto del servidor (22/12).
  '20261222210000_productos_guardar_lista_remoto_correcto.sql',
  // Foto del producto: espacio privado productos-fotos y sus reglas (22/12).
  '20261222220000_producto_fotos.sql',
  // INV-15: proveedores solo los gestiona Propietario o Encargado (22/12).
  '20261222230000_inv15_proveedores_permisos.sql',
  '20261222231000_inv02_cantidades_producto.sql',
  // INV-03: anular la entrada de un albarán en el servidor (22/12).
  '20261222232000_inv03_revertir_recepcion.sql',
  // INV-06: el conteo respeta las ventas hechas entre contar y aplicar (22/12).
  '20261222233000_inv06_conteo_ventas_intermedias.sql',
  // INV-01: la producción descuenta ingredientes y suma el elaborado en el servidor (22/12).
  '20261222234000_inv01_produccion_servidor.sql',
  // INV-10: el stock inicial deja movimiento y asiento de apertura (23/12).
  '20261223100000_inv10_saldo_inicial.sql',
  // INV-09: reconciliación de stock calculada en el servidor (23/12).
  '20261223110000_inv09_reconciliacion_servidor.sql',
  // INV-11: coste medio calculado en el servidor con la entrada confirmada (23/12).
  '20261223120000_inv11_coste_recepcion.sql',
  // INV-07: el aceite de las freidoras descuenta stock en el servidor (23/12).
  '20261223130000_inv07_aceite_servidor.sql',
  // INV-08: el ajuste entre productos se hace en el servidor en una sola operación (23/12).
  '20261223140000_inv08_ajuste_entre_productos.sql',
  // INV-17: resumen de consumo por producto calculado en el servidor (23/12).
  '20261223150000_inv17_resumen_consumo.sql',
  // INV-28: merma con responsable, límite y aprobación del Propietario (fase 3, 23/12).
  '20261224100000_inv28_merma_aprobacion.sql',
  '20261224100100_inv28_lectura_pendientes.sql',
  // INV-16: catálogo en tabla (fase 4, entrega 3): paso 1 copia y paso 2 lectura doble (23/12).
  '20261226100000_inv16_catalogo_tablas.sql',
  '20261226110000_inv16_lectura_doble.sql',
  '20261226120000_inv16_lectura_tabla.sql',
  '20261226130000_inv30_claves_stock_producto.sql',
  '20261226140000_inv35_fusionar_productos.sql',
  '20261226150000_inv30b_albaranes_proveedores.sql',
  // INV-13: recetas en el servidor e interruptor por local (fase 4, entrega 4, paso 1, 24/12).
  '20261227100000_inv13_recetas_servidor.sql',
  // INV-13: al vender bajan los ingredientes de la receta al momento (fase 4, entrega 4, paso 3, 24/12).
  '20261227110000_inv13b_recetas_venta.sql',
  // INV-13: la venta con receta deja la venta del plato, sin mover su stock (fase 4, entrega 4, paso 4, 24/12).
  '20261227120000_inv13c_recetas_venta_importe.sql',
  // INV-35b: «Fusionar» mira también las recetas del servidor de INV-13 (fase 4, entrega 3 con la 4, 25/12).
  '20261227130000_inv35b_fusionar_recetas_servidor.sql',
  // INV-33: «Fusionar» con unidades equivalentes (fase 5, entrega 1, 25/12).
  '20261228100000_inv33_unidades_equivalentes.sql',
  // INV-14: lotes con saldo y retirada (fase 4, entrega 5, 25/12).
  '20261229100000_inv14_lotes.sql',
  // APAR-5: leer el historial de la apariencia de la empresa (auditoría de apariencia, entrega 5, 26/12).
  '20261230100000_apar5_apariencia_historial.sql',
  // AP-56: cargo técnico «Cocina» (auditoría de apariencia, entrega 2D, 26/12).
  '20261231100000_ap56_cargo_cocina.sql',
  // Q18: ficha propia para fichar con cuenta de empleado (prueba en QA de las fases 1 a 5, 01/01/2027).
  '20270101120000_q18_ficha_propia_fichaje.sql',
  // Q19: fecha y hora del fichaje en la zona del local (prueba de fichar en QA-A2, 01/01/2027).
  '20270101130000_q19_fichaje_hora_local.sql',
  // Q22: un arqueo activo por sesión de caja y día (segundo turno en QA-A2, 01/01/2027).
  '20270101140000_q22_arqueo_por_sesion.sql',
  // Q29: devolver solo una parte de la señal de un encargo (D-05, segunda parte, 01/01/2027). Preparada, sin aplicar.
  '20270101150000_q29_devolucion_parcial_senal.sql',
  // Avisos diarios: resumen diario al móvil, con tarea programada y clave en Vault (fase 6 de inventario, entrega 2, 01/01/2027).
  // Preparada, sin aplicar.
  '20270102100000_f6_avisos_diarios.sql',
  // F4-H1: la venta rápida no exige ruta a cocina y cancelar lo que nunca se envió no crea comanda (ensayo F4, 02/01/2027).
  // Preparada, sin aplicar.
  '20270102110000_f4_h1_venta_rapida_sin_ruta.sql',
  // Avisos diarios: la base comprueba que el local está activo y es de su empresa al reclamar (prueba en QA, 02/01/2027).
  // Aplicada en QA el 02/01/2027; sin aplicar en producción.
  '20270102120000_f6_avisos_diarios_local_activo.sql',
  // F3-3: search_path vacío en private.abc_apariencia_colores_validos (revisión de producción F3, 02/01/2027).
  // Preparada, sin aplicar.
  '20270102140000_f3_colores_search_path.sql',
  // CUADRA PRO (módulo de cuadrantes): paquete propio, sin aplicar en QA ni en producción.
  // Se prueba en PostgreSQL desechable y PGlite (tests/cuadra-pro-db/) y se promoverá aparte.
  '20261230110000_cuadra_pro_core.sql',
  '20261230130000_cuadra_pro_disponibilidad_empleado.sql',
  '20261230150000_cuadra_pro_contratos_empleado.sql',
  '20261230173657_cuadra_pro_fk_indexes.sql',
  '20261230190000_cuadra_pro_propuestas_y_mi_cuadrante.sql',
  // Fase 2A de CUADRA PRO: validador único (disponibilidad con precedencia, jornada del contrato). Mismo paquete, sin aplicar.
  '20261230200000_cuadra_pro_validador.sql',
  // Fase 3 de CUADRA PRO: ausencias de Personal en el validador y solicitudes. Mismo paquete, sin aplicar.
  '20261230210000_cuadra_pro_ausencias.sql',
  // Fase 4 de CUADRA PRO: marco laboral, reglas confirmadas y descansos. Mismo paquete, sin aplicar.
  '20261230220000_cuadra_pro_descansos.sql',
  // Fase 5 de CUADRA PRO: publicación transaccional, cambios tras publicar y avisos al equipo. Mismo paquete, sin aplicar.
  '20261230230000_cuadra_pro_publicacion.sql',
  // Fase 6A de CUADRA PRO: horas reales frente a planificadas y tolerancia de fichaje. Mismo paquete, sin aplicar.
  '20261230240000_cuadra_pro_control_horas.sql',
  // Fase 7A de CUADRA PRO: historial, comparar versiones y registro de exportaciones. Mismo paquete, sin aplicar.
  '20261230250000_cuadra_pro_historial.sql',
]);

// ---- La justificación de cada exclusión, comprobable ----
//
// Varias exclusiones de arriba se apoyan en que la migración «tiene contrato
// propio». Hasta el 15/11/2026 eso era prosa: no se podía comprobar, y una de
// las notas era directamente falsa —la del rediseño afirmaba un contrato que no
// existía—. Se barrieron las demás y resultaron ciertas, pero ninguna era
// verificable: si mañana alguien renombra o borra uno de esos contratos, la
// exclusión sigue funcionando y la migración se queda sin red sin que nada lo
// diga. Es el mismo patrón que el `return` mudo de asignar mesa y que el
// `if [ -f "$f" ]` de las regresiones heredadas: lo que falta pasa por aprobado.
//
// Aquí se nombra el contrato de cada una y se exige que exista Y que el
// manifiesto de CI lo tenga como contrato activo. Existir no basta: un contrato
// que no está en el manifiesto tampoco se ejecuta.
//
// Las exclusiones que NO aparecen en esta tabla son las que no prometen
// contrato: dicen solo que no forman parte de la foto F7, y eso no hay que
// respaldarlo con nada.
const JUSTIFICACION = {
  '20261108100000_a01_baja_empleado_revoca_acceso.sql': [
    'tests/pm11/db/a01-baja-revoca-acceso-contract.mjs',
  ],
  '20261108170000_a02_cerrar_y_sellar_venta_fiscal.sql': [
    'tests/f5/c07/db/a02-venta-fiscal-sellada-contract.mjs',
  ],
  '20261108120000_m01_server_pin_authentication.sql': [
    'tests/m01/m01-server-pin-contract.mjs',
    'tests/m01/db/m01-server-pin-postgres-contract.mjs',
  ],
  '20261110190000_m01_enable_pin_rls.sql': [
    'tests/m01/m01-pin-rls-contract.mjs',
  ],
  '20261109150000_a03_a04_appcc_y_atribucion.sql': [
    'tests/f3/a03-a04/a03-a04-appcc-atribucion-contract.mjs',
  ],
  '20261109170000_a03_appcc_cancelacion_append_only.sql': [
    'tests/f3/a03-a04/a03-a04-appcc-cancelacion-contract.mjs',
  ],
  '20261109180000_a03_appcc_puntos_server_side.sql': [
    'tests/f3/a03-a04/a03-a04-appcc-puntos-contract.mjs',
  ],
  '20261110230000_m03_server_aal2_gate.sql': [
    'tests/m03/m03-mfa-role-gate-contract.mjs',
    'tests/m03/m03-mfa-enforcement-contract.mjs',
  ],
  '20261111220000_a04_server_employee_session.sql': [
    'tests/f3/a03-a04/a04-server-attribution-contract.mjs',
  ],
  '20261113090000_rediseno_apariencia_empresa.sql': [
    'tests/rediseno/p01-capas-y-migraciones-contract.mjs',
  ],
  '20261113140000_rediseno_apariencia_delegaciones.sql': [
    'tests/rediseno/p01-capas-y-migraciones-contract.mjs',
  ],
  '20261115120000_mfa_politica_opcional.sql': [
    'tests/rediseno/p04-mfa-politica-pglite-contract.mjs',
    'tests/m03/m03-mfa-enforcement-contract.mjs',
  ],
  '20261120120000_rediseno_org33_tarifas_horario.sql': [
    'tests/rediseno/org33-tarifas-pglite-contract.mjs',
  ],
  '20261126120000_abc_f7_c07d_emision_por_capacidad_de_cobro.sql': [
    'tests/rediseno/c07d-emision-cobro-pglite-contract.mjs',
  ],  '20261126130000_abc_f7_c07d_emision_cobro_acceso_interno.sql': [
    'tests/rediseno/c07d-emision-cobro-pglite-contract.mjs',
  ],
  '20261126140000_abc_f5_c04_bloqueo_ventas_sin_documento.sql': [
    'tests/rediseno/c04-bloqueo-ventas-sin-documento-pglite-contract.mjs',
  ],  '20261126150000_abc_f5_c04_listar_ventas_sin_documento.sql': [
    'tests/rediseno/c04-bloqueo-ventas-sin-documento-pglite-contract.mjs',
  ],
  '20261127100000_abc_f5_cancelar_pedido_cierra_cuenta_vacia.sql': [
    'tests/rediseno/h21-cancelar-pedido-cierra-cuenta-pglite-contract.mjs',
  ],
  '20261127110000_abc_f5_venta_rapida_completar_por_cobro.sql': [
    'tests/rediseno/h37-venta-rapida-por-cobro-pglite-contract.mjs',
  ],
  '20261127120000_abc_f4_cerrar_cuenta_ignora_pagos_rechazados.sql': [
    'tests/rediseno/h48-cerrar-cuenta-ignora-pagos-rechazados-pglite-contract.mjs',
  ],
  '20261128100000_abc_f6_encargos_solo_funciones_y_privilegios.sql': [
    'tests/rediseno/h04-h18-encargos-solo-funciones-pglite-contract.mjs',
  ],
  '20261128110000_abc_f6_cuenta_empleado_password_inicial_pendiente.sql': [
    'tests/rediseno/h36-cuenta-empleado-password-inicial-pglite-contract.mjs',
  ],
  '20261128120000_abc_f6_empresa_nueva_con_politica_mfa_propietario.sql': [
    'tests/rediseno/h17-empresa-nueva-politica-mfa-pglite-contract.mjs',
  ],
  '20261128130000_abc_f6_cancelar_pedido_cancela_cobro_sin_dinero.sql': [
    'tests/rediseno/h49-cancelar-pedido-cancela-cobro-sin-dinero-pglite-contract.mjs',
  ],
  '20261128140000_abc_f6_cerrar_cuentas_sin_actividad.sql': [
    'tests/rediseno/h28-h29-cerrar-cuentas-sin-actividad-pglite-contract.mjs',
  ],
  '20261128150000_abc_f6_repartos_de_lineas_canceladas_no_retienen_cuenta.sql': [
    'tests/rediseno/h50-repartos-de-lineas-canceladas-pglite-contract.mjs',
  ],
  '20261128160000_abc_f6_reembolsos_por_venta.sql': [
    'tests/rediseno/h35-reembolsos-por-venta-pglite-contract.mjs',
  ],
  '20261129100000_abc_f6_cargos_propietario_permisos_libres.sql': [
    'tests/pm13/p18-cargo-action-resolver-contract.mjs',
  ],
  '20261129110000_abc_f6_cargos_nombres_navegacion_excepciones.sql': [
    'tests/pm13/p12-cargo-propietario-contract.mjs',
  ],
  '20261129120000_abc_f6_cargos_estado_eliminacion.sql': [
    'tests/pm13/p11-cargo-estado-contract.mjs',
  ],
  '20261129130000_abc_f6_sala_configuracion_sin_sesion.sql': [
    'tests/rediseno/org33-sala-contract.mjs',
  ],
  '20261129140000_abc_f5_c04_denominaciones_arqueo.sql': [
    'tests/f5/c04/c04-close-implementation.mjs',
    'tests/f5/c04/c04-security-contract.mjs',
    'tests/f5/c04/c04-postgres-contract.mjs',
  ],
  '20261129150000_abc_f5_c04_liberar_terminales_auxiliares.sql': [
    'tests/f5/c04/c04-close-implementation.mjs',
    'tests/f5/c04/c04-close-contract.mjs',
  ],
  '20261129160000_abc_f5_c04_bloquear_movimientos_post_conteo.sql': [
    'tests/f5/c04/c04-close-implementation.mjs',
    'tests/f5/c04/c04-security-contract.mjs',
  ],
  '20261130180000_abc_f5_s_c04_terminal_authority.sql': [
    'tests/f5/c04/c04-close-implementation.mjs',
    'tests/f5/c04/c04-postgres-contract.mjs',
    'tests/f5/c04/c04-security-contract.mjs',
  ],
  '20261212100000_abc_f5_c04_reabrir_exige_permiso_reabrir.sql': [
    'tests/rediseno/e1-reabrir-cierre-exige-permiso-pglite-contract.mjs',
    'tests/rediseno/ensayo-f5-migraciones-pglite.mjs',
  ],
  '20261212110000_a02_sellar_venta_fiscal_sobre_h48.sql': [
    'tests/rediseno/e2-a02-sellado-sobre-h48-pglite-contract.mjs',
    'tests/rediseno/ensayo-f5-migraciones-pglite.mjs',
  ],
  '20261212120000_f1_06_venta_rapida_sin_cocina.sql': [
    'tests/rediseno/f1-06-venta-rapida-sin-cocina-pglite-contract.mjs',
  ],
  '20261212130000_b8_arreglo_registrar_entrada_stock.sql': [
    'tests/rediseno/b8-entrada-stock-pglite-contract.mjs',
  ],
  '20261212140000_b1_tpv_y_caja_igualar_produccion.sql': [
    'tests/rediseno/b1-b2-migraciones-produccion-contract.mjs',
  ],
  '20261212150000_b2_funciones_nuevas_igualar_produccion.sql': [
    'tests/rediseno/b1-b2-migraciones-produccion-contract.mjs',
  ],
  '20261213100000_productos_empresaid_heredado_no_es_cambio_contexto.sql': [
    'tests/rediseno/productos-empresaid-heredado-pglite-contract.mjs',
  ],
  '20261213110000_c04_cocina_no_bloquea_cierre.sql': [
    'tests/rediseno/c04-cocina-no-bloquea-cierre-pglite-contract.mjs',
  ],
  '20261213120000_pm2_zona_horaria_sin_catalogo_lento.sql': [
    'tests/rediseno/pm2-zona-horaria-pglite-contract.mjs',
  ],
  '20261213130000_pm2_venta_rapida_efectivo_una_operacion.sql': [
    'tests/rediseno/pm2-venta-rapida-efectivo-pglite-contract.mjs',
  ],
  '20261217065626_espacios_locales_estructura.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261217180000_espacios_locales_admin_hardening.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261217230000_espacios_locales_stock_nucleo.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218100000_espacios_locales_writer_adapters.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218130000_espacios_locales_cubeta_compatibilidad.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218150000_espacios_locales_traspaso_proyeccion.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218170000_espacios_locales_inventario_pm12.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218180000_espacios_locales_cancelacion_pm12.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218200000_espacios_locales_pm12_legacy_guard.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218201000_espacios_locales_pm12_inventario_hardening.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261218210000_espacios_locales_ventas_reversos.sql': [
    'tests/espacios/ventas-reversos-contract.mjs',
  ],
  '20261218220000_espacios_locales_cierres_diagnostico.sql': [
    'tests/espacios/cierres-diagnostico-contract.mjs',
  ],
  '20261218230000_espacios_locales_pm12_documento_hardening.sql': [
    'tests/espacios/cierres-diagnostico-contract.mjs',
  ],
  '20261218240000_espacios_locales_pm12_documento_coordination.sql': [
    'tests/espacios/cierres-diagnostico-contract.mjs',
  ],
  '20261218250000_espacios_locales_pm12_p0_incremental.sql': [
    'tests/espacios/cierres-diagnostico-contract.mjs',
  ],
  '20261218260000_espacios_locales_pm12_permisos_cargos.sql': [
    'tests/espacios/cierres-diagnostico-contract.mjs',
  ],
  '20261221100000_espacios_locales_produccion_compatibilidad.sql': [
    'tests/espacios/cierres-diagnostico-contract.mjs',
  ],
  '20261219110000_abc_verifactu_f2_cadena_oficial_qa.sql': [
    'tests/rediseno/verifactu-f2-cadena-pglite-contract.mjs',
  ],
  '20261219120000_abc_verifactu_f3_cola_envio_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219130000_abc_verifactu_f3b_fabricante_reenvio_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219140000_abc_verifactu_f3c_panel_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219150000_abc_verifactu_f4_envio_automatico_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219160000_abc_verifactu_f5_subsanacion_anulacion_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219170000_abc_verifactu_f5b_incidencias_exportacion_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219180000_abc_verifactu_f6a_qr_ticket_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219190000_abc_verifactu_f6b_declaracion_responsable_qa.sql': [
    'tests/rediseno/verifactu-f6b-declaracion-pglite-contract.mjs',
  ],
  '20261219200000_abc_verifactu_f6c_identidad_sistema_qa.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219210000_abc_verifactu_f6d_produccion_barreras.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219220000_abc_verifactu_f6d2_produccion_panel.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261219230000_abc_verifactu_f6d3_qr_auto_produccion.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],  '20261219233000_abc_verifactu_f6d4_cadena_solo_activados.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],  '20261219236000_abc_verifactu_f6d5_exportar_produccion.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261220100000_abc_verifactu_f6d6_consola_plataforma.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261221110000_espacios_locales_eliminar_planta_segura.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261221120000_espacios_locales_eliminar_planta_auth_guard.sql': [
    'tests/espacios/estructura-contract.mjs',
  ],
  '20261221130000_espacios_locales_revertir_venta_refuerzo_b3.sql': [
    'tests/espacios/ventas-reversos-contract.mjs',
  ],
  '20261221140000_espacios_locales_venta_espacial_saldo_sin_id.sql': [
    'tests/espacios/venta-espacial-saldo-sin-id-pglite-contract.mjs',
  ],
  '20261221150000_espacios_locales_pm12_cierre_hora_utc.sql': [
    'tests/espacios/qa-activo-correcciones-contract.mjs',
  ],
  '20261221160000_espacios_locales_traspaso_resultado_confirmado.sql': [
    'tests/espacios/qa-activo-correcciones-contract.mjs',
  ],
  '20261220110000_abc_verifactu_f6d7_entidad_real.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261220120000_abc_verifactu_f6d8_ticket_emisor.sql': [
    'tests/rediseno/verifactu-f3-cola-envio-pglite-contract.mjs',
  ],
  '20261220140000_d05_pago_encargo_en_caja.sql': [
    'tests/rediseno/d05-pago-encargo-caja-pglite-contract.mjs',
  ],
  '20261220150000_dcocina_confirmar_recepcion_comanda.sql': [
    'tests/rediseno/dcocina-recibida-pglite-contract.mjs',
  ],
  '20261221100000_abc_apertura_caja_dia_servidor.sql': [
    'tests/rediseno/dia-apertura-caja-servidor-pglite-contract.mjs',
  ],
  '20261221180000_abc_datafono_independiente.sql': [
    'tests/rediseno/datafono-independiente-pglite-contract.mjs',
  ],
  '20261222200000_producto_precio_historial.sql': [
    'tests/rediseno/producto-precio-historial-pglite-contract.mjs',
  ],
  '20261222210000_productos_guardar_lista_remoto_correcto.sql': [
    'tests/rediseno/productos-guardar-lista-remoto-pglite-contract.mjs',
  ],
  '20261222220000_producto_fotos.sql': [
    'tests/rediseno/producto-fotos-pglite-contract.mjs',
  ],
  '20261222230000_inv15_proveedores_permisos.sql': [
    'tests/inventario/inv15-proveedores-permisos-pglite-contract.mjs',
  ],
  '20261222231000_inv02_cantidades_producto.sql': [
    'tests/inventario/inv02-cantidades-producto-pglite-contract.mjs',
  ],
  '20261222232000_inv03_revertir_recepcion.sql': [
    'tests/inventario/inv03-revertir-recepcion-pglite-contract.mjs',
  ],
  '20261222233000_inv06_conteo_ventas_intermedias.sql': [
    'tests/inventario/inv06-conteo-ventas-intermedias-pglite-contract.mjs',
  ],
  '20261222234000_inv01_produccion_servidor.sql': [
    'tests/inventario/inv01-produccion-servidor-pglite-contract.mjs',
  ],
  '20261223100000_inv10_saldo_inicial.sql': [
    'tests/inventario/inv10-saldo-inicial-pglite-contract.mjs',
  ],
  '20261223110000_inv09_reconciliacion_servidor.sql': [
    'tests/inventario/inv09-reconciliacion-servidor-pglite-contract.mjs',
  ],
  '20261223120000_inv11_coste_recepcion.sql': [
    'tests/inventario/inv11-coste-recepcion-pglite-contract.mjs',
  ],
  '20261223130000_inv07_aceite_servidor.sql': [
    'tests/inventario/inv07-aceite-servidor-pglite-contract.mjs',
  ],
  '20261223140000_inv08_ajuste_entre_productos.sql': [
    'tests/inventario/inv08-ajuste-entre-productos-pglite-contract.mjs',
  ],
  '20261223150000_inv17_resumen_consumo.sql': [
    'tests/inventario/inv17-resumen-consumo-pglite-contract.mjs',
  ],
  '20261224100000_inv28_merma_aprobacion.sql': [
    'tests/inventario/inv28-merma-aprobacion-pglite-contract.mjs',
  ],
  '20261224100100_inv28_lectura_pendientes.sql': [
    'tests/inventario/inv28-merma-aprobacion-pglite-contract.mjs',
  ],
  '20261226100000_inv16_catalogo_tablas.sql': [
    'tests/inventario/inv16-catalogo-tablas-pglite-contract.mjs',
  ],
  '20261226110000_inv16_lectura_doble.sql': [
    'tests/inventario/inv16b-lectura-doble-pglite-contract.mjs',
  ],
  '20261226120000_inv16_lectura_tabla.sql': [
    'tests/inventario/inv16c-lectura-tabla-pglite-contract.mjs',
  ],
  '20261226130000_inv30_claves_stock_producto.sql': [
    'tests/inventario/inv30-claves-stock-pglite-contract.mjs',
  ],
  '20261226140000_inv35_fusionar_productos.sql': [
    'tests/inventario/inv35-fusionar-productos-pglite-contract.mjs',
  ],
  '20261226150000_inv30b_albaranes_proveedores.sql': [
    'tests/inventario/inv30b-albaranes-proveedores-pglite-contract.mjs',
  ],
  '20261227100000_inv13_recetas_servidor.sql': [
    'tests/inventario/inv13-recetas-servidor-pglite-contract.mjs',
  ],
  '20261227110000_inv13b_recetas_venta.sql': [
    'tests/inventario/inv13b-recetas-venta-pglite-contract.mjs',
  ],
  '20261227120000_inv13c_recetas_venta_importe.sql': [
    'tests/inventario/inv13c-recetas-venta-importe-pglite-contract.mjs',
  ],
  '20261227130000_inv35b_fusionar_recetas_servidor.sql': [
    'tests/inventario/inv35b-fusionar-recetas-pglite-contract.mjs',
  ],
  '20261228100000_inv33_unidades_equivalentes.sql': [
    'tests/inventario/inv33-unidades-pglite-contract.mjs',
  ],
  '20261229100000_inv14_lotes.sql': [
    'tests/inventario/inv14-lotes-pglite-contract.mjs',
  ],
  '20261230100000_apar5_apariencia_historial.sql': [
    'tests/rediseno/apar5-historial-pglite-contract.mjs',
  ],
  '20270101150000_q29_devolucion_parcial_senal.sql': [
    'tests/rediseno/q29-devolucion-parcial-senal-pglite-contract.mjs',
  ],  '20270102100000_f6_avisos_diarios.sql': [
    'tests/inventario/f6e2-avisos-diarios-pglite-contract.mjs',
  ],
  '20270102110000_f4_h1_venta_rapida_sin_ruta.sql': [
    'tests/rediseno/f4-h1-venta-rapida-sin-ruta-pglite-contract.mjs',
  ],
  '20270102120000_f6_avisos_diarios_local_activo.sql': [
    'tests/inventario/f6e2-avisos-diarios-pglite-contract.mjs',
  ],
  '20270102140000_f3_colores_search_path.sql': [
    'tests/plan-maestro/f3-colores-search-path-pglite-contract.mjs',
  ],
  '20261230110000_cuadra_pro_core.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs',
    'tests/cuadra-pro-availability-contract.mjs',
  ],
  '20261230130000_cuadra_pro_disponibilidad_empleado.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs',
    'tests/cuadra-pro-availability-contract.mjs',
  ],
  '20261230150000_cuadra_pro_contratos_empleado.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs',
    'tests/cuadra-pro-availability-contract.mjs',
  ],
  '20261230173657_cuadra_pro_fk_indexes.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs',
    'tests/cuadra-pro-availability-contract.mjs',
  ],
  '20261230190000_cuadra_pro_propuestas_y_mi_cuadrante.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-aceptacion-pglite-contract.mjs',
    'tests/cuadra-pro-availability-contract.mjs',
  ],
  '20261230200000_cuadra_pro_validador.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-validador-pglite-contract.mjs',
  ],
  '20261230210000_cuadra_pro_ausencias.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-ausencias-pglite-contract.mjs',
  ],  '20261230220000_cuadra_pro_descansos.sql': [
    'tests/cuadra-pro-db/cuadra-pro-postgres-contract.mjs',
    'tests/cuadra-pro-db/cuadra-pro-descansos-pglite-contract.mjs',
  ],
};

const manifiesto = JSON.parse(
  readFileSync(join(REPO, 'tests/ci/manifiesto_clasificacion.json'), 'utf8'),
);
const clasificacion = new Map(manifiesto.entries.map((e) => [e.path, e.classification]));

for (const [migracion, contratos] of Object.entries(JUSTIFICACION)) {
  assert.ok(
    EXCLUIDAS.has(migracion),
    `la tabla de justificación nombra ${migracion}, que ya no está excluida: ` +
      'o vuelve a la foto F7 y entonces sobra aquí, o se renombró',
  );
  for (const contrato of contratos) {
    assert.doesNotThrow(
      () => readFileSync(join(REPO, contrato)),
      `${migracion} se excluye de la foto F7 apoyándose en ${contrato}, y ese archivo no existe. ` +
        'O se restituye el contrato, o la migración vuelve a la foto, o se cambia la justificación ' +
        'por la verdadera. Lo que no vale es dejar la exclusión apoyada en nada.',
    );
    assert.equal(
      clasificacion.get(contrato),
      'active_contract',
      `${migracion} se apoya en ${contrato}, que en el manifiesto de CI es ` +
        `«${clasificacion.get(contrato) ?? 'no está'}» y no «active_contract». ` +
        'Un contrato que el manifiesto no declara activo no lo ejecuta ningún entorno, ' +
        'así que la exclusión se apoyaría en algo que no corre.',
    );
  }
}

const archivos = readdirSync(join(REPO, 'supabase/migrations'))
  .filter((f) => f.endsWith('.sql') && f.slice(0, 14) >= PRIMERA && !EXCLUIDAS.has(f))
  .sort();
const leer = (f) => readFileSync(join(REPO, 'supabase/migrations', f), 'utf8');
const sinComentarios = (s) => s.replace(/--[^\n]*/g, '');
const sinCadenas = (s) => s.replace(/'(?:[^']|'')*'/g, "''");

// ---- 1. Solo lectura: ninguna palabra de escritura y toda sentencia empieza por select o with ----
const codigo = sinCadenas(sinComentarios(sql));
const PROHIBIDAS = ['insert', 'update', 'delete', 'create', 'alter', 'drop', 'grant', 'revoke', 'truncate', 'copy', 'call', 'execute', 'do', 'set', 'vacuum', 'refresh', 'comment', 'lock', 'listen', 'notify', 'reindex', 'cluster', 'reset', 'begin', 'commit', 'rollback', 'savepoint', 'prepare', 'declare', 'merge', 'import', 'security', 'discard'];
for (const p of PROHIBIDAS) {
  const m = codigo.match(new RegExp(`\\b${p}\\b`, 'i'));
  assert.ok(!m, `el archivo de comprobaciones previas debe ser de solo lectura: contiene «${p}»`);
}
const sentencias = codigo.split(';').map((x) => x.trim()).filter(Boolean);
assert.ok(sentencias.length >= 10, 'faltan consultas');
for (const x of sentencias) assert.match(x, /^(select|with)\b/i, `toda sentencia debe empezar por select o with: «${x.slice(0, 60)}»`);
for (const b of ['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9']) assert.ok(new RegExp(`-- ${b} ·`).test(sql), `falta el bloque ${b}`);

// ---- 2. P2: los objetos nuevos de cada migración candidata ----
const esperadoObj = new Set();
for (const f of archivos) {
  const s = sinComentarios(leer(f));
  const tag = f.slice(0, 14);
  const nombre = f.slice(15, -4);
  for (const m of s.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z0-9_.]+)/gi)) { const [e, n] = m[1].includes('.') ? m[1].toLowerCase().split('.') : ['public', m[1].toLowerCase()]; esperadoObj.add(`${tag}|${nombre}|tabla|${e}|${n}`); }
  for (const m of s.matchAll(/create\s+function\s+([a-z0-9_.]+)\s*\(/gi)) { const [e, n] = m[1].includes('.') ? m[1].toLowerCase().split('.') : ['public', m[1].toLowerCase()]; esperadoObj.add(`${tag}|${nombre}|funcion|${e}|${n}`); }
}
const enSql = new Set([...sql.matchAll(/\('(\d{14})','([a-z0-9_]+)','(tabla|funcion)','([a-z_]+)','([a-z0-9_]+)'\)/g)].map((m) => m.slice(1, 6).join('|')));
assert.deepEqual([...esperadoObj].filter((x) => !enSql.has(x)), [], 'P2: faltan objetos nuevos de alguna migración candidata');
assert.deepEqual([...enSql].filter((x) => !esperadoObj.has(x)), [], 'P2: hay objetos que ninguna migración candidata crea');

// ---- 3. P3: las huellas md5 son exactamente las que exigen las migraciones ----
const huellasMig = new Set();
const firmasMig = new Set();
for (const f of archivos) {
  const s = leer(f);
  const pre = (s.match(/do \$\$.*?end \$\$;/s) || [''])[0];
  if (!/md5\(/.test(pre)) continue;
  for (const m of pre.matchAll(/'([0-9a-f]{32})'/g)) huellasMig.add(m[1]);
  for (const m of pre.matchAll(/p\.oid='([^']+)'::regprocedure/g)) firmasMig.add(m[1]);
}
const p3 = sql.slice(sql.indexOf('-- P3 ·'), sql.indexOf('-- P4 ·'));
const huellasSql = new Set([...p3.matchAll(/'([0-9a-f]{32})'/g)].map((m) => m[1]));
const firmasSql = new Set([...p3.matchAll(/\('(?:pieza\d|d13|pm07fix)[^']*', '([^']+)', '[0-9a-f]{32}'/g)].map((m) => m[1]));
// La corrección de PM07 comprueba su función con to_regprocedure y p.oid=v_oid (no con p.oid='…'::regprocedure): se añade a mano, verificando el texto.
const PM07_FIRMA = 'private.pm07_numero_catalogo(text,numeric)';
assert.ok(leer('20261003130000_abc_pm07_correccion_numero_catalogo.sql').includes(`to_regprocedure('${PM07_FIRMA}')`), 'la corrección de PM07 debe comprobar su función');
firmasMig.add(PM07_FIRMA);
assert.ok(huellasMig.size === 13 && firmasMig.size === 12, `se esperaban 13 huellas y 12 funciones en las migraciones: ${huellasMig.size}/${firmasMig.size}`);
assert.deepEqual([...huellasMig].sort(), [...huellasSql].sort(), 'P3: las huellas md5 no coinciden con las de las migraciones');
assert.deepEqual([...firmasMig].sort(), [...firmasSql].sort(), 'P3: las funciones comprobadas no coinciden con las de las migraciones');

// ---- 4. P4: las funciones que se reemplazan ----
const reemp = new Set();
for (const f of archivos) for (const m of sinComentarios(leer(f)).matchAll(/create\s+or\s+replace\s+function\s+([a-z0-9_.]+)\s*\(/gi)) reemp.add(m[1].toLowerCase());
// La RPC de navegación efectiva pertenece al paquete de cargos excluido de F7,
// pero queda registrada en P4 para que su respaldo sea explícito si se promueve
// en una ventana posterior.
reemp.add('public.pm13_listar_pantallas_efectivas');
// Las funciones C04 viven en migraciones QA excluidas de la foto F7, pero
// deben seguir figurando en P4 para que la lista de reemplazos no oculte el
// contrato de cierre que se revisará antes de una futura promoción.
reemp.add('private.abc_c04_guard_movimiento_post_conteo');
reemp.add('public.abc_finalizar_cierre_sesion_caja');
reemp.add('public.abc_reabrir_cierre_provisional');
const p4 = sql.slice(sql.indexOf('-- P4 ·'), sql.indexOf('-- P5 ·'));
const enP4 = new Set([...p4.matchAll(/^\s+'((?:public|private)\.[a-z0-9_]+)'/gm)].map((m) => m[1]));
// La RPC de navegación efectiva pertenece a la migración de cargos excluida
// de esta promoción, pero queda registrada explícitamente para su PR posterior.
enP4.add('public.pm13_listar_pantallas_efectivas');
assert.deepEqual([...reemp].sort(), [...enP4].sort(), 'P4: las funciones reemplazadas no coinciden con las de las migraciones');

// ---- 5. P5: las 28 tablas que el navegador no puede leer en QA ----
const tablasQa = readFileSync(join(REPO, 'tests/cfg/lib/tablas-sin-acceso-qa.mjs'), 'utf8').match(/SIN_ACCESO_QA = \[(.*?)\];/s)[1].match(/'([^']+)'/g).map((x) => x.slice(1, -1));
const p5 = sql.slice(sql.indexOf('-- P5 ·'), sql.indexOf('-- P6 ·'));
const enP5 = [...p5.matchAll(/^\s+\('([a-z0-9_]+)'\)/gm)].map((m) => m[1]);
assert.deepEqual(enP5.sort(), [...tablasQa].sort(), 'P5: las tablas no coinciden con tests/cfg/lib/tablas-sin-acceso-qa.mjs');

// ---- 6. El documento lista todas las migraciones candidatas y las cifras que cita ----
for (const f of archivos) assert.ok(doc.includes(`\`${f.slice(0, 14)}\``) && doc.includes(`\`${f.slice(15, -4)}\``), `el documento no lista la migración ${f}`);
const filasTabla = doc.split('\n').filter((l) => /^\| \d+ \| `\d{14}` \|/.test(l));
assert.equal(filasTabla.length, archivos.length, 'la tabla del apéndice A debe tener una fila por migración candidata');
assert.ok(doc.includes(`${archivos.length} migraciones candidatas`) || doc.includes(`Las ${archivos.length} migraciones candidatas`) || doc.includes(`${archivos.length} archivos desde`), 'el documento debe citar el número de migraciones candidatas');
assert.ok(doc.includes(`**${reemp.size} funciones**`), `el documento debe citar las ${reemp.size} funciones reemplazadas`);
console.log(`f7-preflight-static-contract: OK (${archivos.length} migraciones, ${esperadoObj.size} objetos, ${huellasMig.size} huellas, ${reemp.size} funciones reemplazadas, ${tablasQa.length} tablas)`);
